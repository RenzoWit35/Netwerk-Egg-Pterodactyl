"""FastAPI-backend en lifecycle manager voor NetScope."""

from __future__ import annotations

import asyncio
import logging
import os
import time
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .app_catalog import list_catalog
from .bandwidth import DockerMonitor, InterfaceMonitor
from .config import Settings, classify_subnet, load_settings
from .database import Database
from .demo import get_demo_containers, get_demo_topology, seed_demo_data
from .dns_monitor import AdGuardSync, DNSForwarder
from .scanner import NetworkScanner
from .sniffer import BoundedDomainCache, PacketSniffer
from .topology import TopologyMonitor

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("netscope")

STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")


class DevicePatch(BaseModel):
    custom_name: str | None = None
    device_type: str | None = None


class NetScopeRuntime:
    """Bundelt alle runtime-componenten en achtergrondtaken."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        db_path = os.path.join(settings.data_dir, "netscope.db")
        self.db = Database(db_path)
        self.domain_cache = BoundedDomainCache(max_size=10000)
        self.event_queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=4096)
        self.ws_clients: set[WebSocket] = set()

        self.docker_monitor = DockerMonitor(settings)
        self.iface_monitor = InterfaceMonitor(settings, self.db)
        self.scanner = NetworkScanner(settings, self.db, docker_monitor=self.docker_monitor)
        self.topology = TopologyMonitor(settings)
        self.sniffer = PacketSniffer(
            settings,
            self.domain_cache,
            self.event_queue,
            mdns_callback=self._on_mdns_hostname,
        )
        self.dns_forwarder = DNSForwarder(settings, self.domain_cache, self.event_queue)
        self.adguard_sync = AdGuardSync(settings, self.event_queue)

        self._tasks: list[asyncio.Task[Any]] = []
        self._running = False

    def _on_mdns_hostname(self, ip: str, hostname: str) -> None:
        if not ip or not hostname:
            return
        zone, zlabel = classify_subnet(ip, self.settings)
        if zone not in ("inner_lan", "outer_nat", "docker"):
            return
        self.db.upsert_device(
            ip=ip,
            hostname=hostname,
            subnet_zone=zone,
            subnet_label=zlabel,
            is_online=1,
        )

    async def _event_writer_loop(self) -> None:
        while self._running:
            batch: list[dict[str, Any]] = []
            try:
                first = await asyncio.wait_for(self.event_queue.get(), timeout=1.0)
                batch.append(first)
                while len(batch) < 200 and not self.event_queue.empty():
                    batch.append(self.event_queue.get_nowait())
            except asyncio.TimeoutError:
                pass
            except asyncio.CancelledError:
                break

            if batch:
                await asyncio.to_thread(self.db.record_events_batch, batch)
                await self._broadcast_ws({"type": "events", "items": batch[-20:]})

    async def _ws_bw_loop(self) -> None:
        while self._running:
            await asyncio.sleep(2)
            if not self.ws_clients:
                continue
            bw = self.iface_monitor.current.get("all") or {"rx_bps": 0.0, "tx_bps": 0.0}
            await self._broadcast_ws(
                {
                    "type": "bandwidth",
                    "ts": int(time.time()),
                    "rx_bps": bw.get("rx_bps", 0.0),
                    "tx_bps": bw.get("tx_bps", 0.0),
                }
            )

    async def _prune_loop(self) -> None:
        while self._running:
            try:
                removed = await asyncio.to_thread(self.db.prune_old_data, self.settings.retention_days)
                if removed:
                    logger.info("Retentie-opruiming: %s oude records verwijderd.", removed)
            except Exception as exc:
                logger.debug("Prune fout: %s", exc)
            await asyncio.sleep(21600)

    async def _broadcast_ws(self, payload: dict[str, Any]) -> None:
        if not self.ws_clients:
            return
        dead: list[WebSocket] = []
        for ws in list(self.ws_clients):
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.ws_clients.discard(ws)

    async def start(self) -> None:
        self._running = True
        if self.settings.demo_mode:
            seed_demo_data(self.db)
            self.topology.data = get_demo_topology()
            self.docker_monitor.containers = get_demo_containers()
            self.docker_monitor.status = {"enabled": True, "connected": True, "count": 2, "error": ""}
            self.iface_monitor.current = {"all": {"interface": "all", "rx_bps": 18_500_000.0, "tx_bps": 3_400_000.0}}
        else:
            await self.dns_forwarder.start()
            self._tasks.extend(
                [
                    asyncio.create_task(self._event_writer_loop(), name="event_writer"),
                    asyncio.create_task(self.sniffer.run(), name="sniffer"),
                    asyncio.create_task(self.adguard_sync.run(), name="adguard_sync"),
                    asyncio.create_task(self.iface_monitor.run(), name="iface_monitor"),
                    asyncio.create_task(self.docker_monitor.run(), name="docker_monitor"),
                    asyncio.create_task(self.scanner.run(), name="scanner"),
                    asyncio.create_task(self.topology.run(), name="topology"),
                    asyncio.create_task(self._ws_bw_loop(), name="ws_bw"),
                    asyncio.create_task(self._prune_loop(), name="prune"),
                ]
            )
        print(f"NetScope is gestart op http://0.0.0.0:{self.settings.web_port}", flush=True)

    async def stop(self) -> None:
        self._running = False
        self.sniffer.stop()
        self.adguard_sync.stop()
        self.iface_monitor.stop()
        self.docker_monitor.stop()
        self.scanner.stop()
        self.topology.stop()
        await self.dns_forwarder.stop()
        for t in self._tasks:
            t.cancel()
        if self._tasks:
            await asyncio.gather(*self._tasks, return_exceptions=True)
        self._tasks.clear()
        self.db.close()


def create_app(settings: Settings | None = None) -> FastAPI:
    cfg = settings or load_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        rt = NetScopeRuntime(cfg)
        app.state.rt = rt
        await rt.start()
        try:
            yield
        finally:
            await rt.stop()

    app = FastAPI(title="NetScope", version="1.0.0", lifespan=lifespan)

    if os.path.isdir(STATIC_DIR):
        app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

    def _rt() -> NetScopeRuntime:
        return app.state.rt

    @app.get("/")
    async def index():
        index_path = os.path.join(STATIC_DIR, "index.html")
        if not os.path.isfile(index_path):
            return JSONResponse({"service": "NetScope", "status": "ok"})
        return FileResponse(index_path, headers={"Cache-Control": "no-cache"})

    @app.get("/api/health")
    async def health():
        rt = _rt()
        return {
            "status": "ok",
            "version": "1.0.0",
            "demo_mode": rt.settings.demo_mode,
            "ts": int(time.time()),
        }

    @app.get("/api/overview")
    async def overview(
        window: int = Query(default=3600, ge=60, le=604800),
        hide_noise: bool = Query(default=True),
    ):
        rt = _rt()
        data = await asyncio.to_thread(rt.db.get_overview, window, hide_noise)
        data["dns_status"] = rt.dns_forwarder.status
        data["adguard_status"] = rt.adguard_sync.status
        data["sniffer_status"] = rt.sniffer.status_by_iface
        data["docker_status"] = rt.docker_monitor.status
        data["topology"] = rt.topology.data
        return data

    @app.get("/api/apps")
    async def list_apps(
        window: int = Query(default=86400, ge=60, le=2592000),
        hide_noise: bool = Query(default=True),
        category: str = Query(default="all"),
        search: str = Query(default=""),
        limit: int = Query(default=100, ge=1, le=500),
    ):
        rt = _rt()
        items = await asyncio.to_thread(rt.db.get_top_apps, window, hide_noise, category, search, limit)
        return {"apps": items, "total": len(items)}

    @app.get("/api/apps/{app_id}")
    async def app_detail(app_id: str, window: int = Query(default=86400, ge=60, le=2592000)):
        rt = _rt()
        return await asyncio.to_thread(rt.db.get_app_detail, app_id, window)

    @app.get("/api/devices")
    async def list_devices(
        zone: str = Query(default="all"),
        search: str = Query(default=""),
    ):
        rt = _rt()
        items = await asyncio.to_thread(rt.db.get_devices, zone, search)
        return {
            "devices": items,
            "total": len(items),
            "last_scan_ts": rt.scanner.last_scan_ts,
        }

    @app.get("/api/devices/{ip}")
    async def device_detail(ip: str, window: int = Query(default=86400, ge=60, le=2592000)):
        rt = _rt()
        res = await asyncio.to_thread(rt.db.get_device_detail, ip, window)
        if res is None:
            raise HTTPException(status_code=404, detail="Apparaat niet gevonden")
        return res

    @app.patch("/api/devices/{ip}")
    async def patch_device(ip: str, body: DevicePatch):
        rt = _rt()
        updated = await asyncio.to_thread(rt.db.update_device_custom, ip, body.custom_name, body.device_type)
        if updated is None:
            raise HTTPException(status_code=404, detail="Apparaat niet gevonden")
        return {"device": updated}

    @app.get("/api/activity")
    async def activity(
        limit: int = Query(default=100, ge=1, le=500),
        hide_noise: bool = Query(default=True),
        app_id: str = Query(default="all"),
        device_ip: str = Query(default="all"),
        search: str = Query(default=""),
        source: str = Query(default="all"),
    ):
        rt = _rt()
        items = await asyncio.to_thread(rt.db.get_activity, limit, hide_noise, app_id, device_ip, search, source)
        return {"events": items, "total": len(items)}

    @app.get("/api/bandwidth")
    async def bandwidth(
        interface: str = Query(default="all"),
        window: int = Query(default=3600, ge=60, le=604800),
    ):
        rt = _rt()
        samples = await asyncio.to_thread(rt.db.get_bandwidth_history, interface, window)
        return {
            "interface": interface,
            "current": rt.iface_monitor.current,
            "samples": samples,
        }

    @app.get("/api/topology")
    async def get_topology():
        return _rt().topology.data

    @app.post("/api/topology/refresh")
    async def refresh_topology():
        rt = _rt()
        if rt.settings.demo_mode:
            return rt.topology.data
        return await rt.topology.refresh()

    @app.post("/api/scan")
    async def trigger_scan():
        rt = _rt()
        if rt.settings.demo_mode:
            return {"scanned": len(rt.db.get_devices()), "demo_mode": True}
        count = await rt.scanner.scan_now()
        return {"scanned": count, "last_scan_ts": rt.scanner.last_scan_ts}

    @app.get("/api/containers")
    async def list_containers():
        rt = _rt()
        return {"status": rt.docker_monitor.status, "containers": rt.docker_monitor.containers}

    @app.get("/api/settings")
    async def get_settings():
        rt = _rt()
        s = rt.settings
        return {
            "config": {
                "web_port": s.web_port,
                "interface_1": s.interface_1,
                "interface_2": s.interface_2,
                "local_subnet": s.local_subnet,
                "upstream_subnet": s.upstream_subnet,
                "docker_subnet": s.docker_subnet,
                "inner_gateway": s.inner_gateway,
                "outer_gateway": s.outer_gateway,
                "enable_dns_monitor": s.enable_dns_monitor,
                "dns_bind_ip": rt.dns_forwarder.status.get("bind_ip") or s.dns_bind_ip,
                "dns_port": s.dns_port,
                "upstream_dns": s.upstream_dns,
                "monitor_docker": s.monitor_docker,
                "adguard_configured": bool(s.adguard_url),
                "retention_days": s.retention_days,
                "default_lang": s.default_lang,
                "demo_mode": s.demo_mode,
            },
            "status": {
                "dns": rt.dns_forwarder.status,
                "adguard": rt.adguard_sync.status,
                "sniffer": rt.sniffer.status_by_iface,
                "docker": rt.docker_monitor.status,
            },
            "catalog_count": len(list_catalog()),
        }

    @app.websocket("/ws/live")
    async def ws_live(websocket: WebSocket):
        rt = _rt()
        await websocket.accept()
        rt.ws_clients.add(websocket)
        try:
            while True:
                # Houd verbinding open; clients sturen optioneel ping
                await websocket.receive_text()
        except WebSocketDisconnect:
            pass
        except Exception:
            pass
        finally:
            rt.ws_clients.discard(websocket)

    return app


app = create_app()
