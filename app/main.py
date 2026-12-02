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

from .alerts import AlertEngine
from .app_catalog import APPS, list_catalog
from .bandwidth import DockerMonitor, InterfaceMonitor
from .config import Settings, classify_subnet, load_settings, resolve_dns_bind_ip
from .database import Database
from .demo import get_demo_containers, get_demo_system, get_demo_topology, seed_demo_data
from .dns_monitor import AdGuardSync, DNSForwarder
from .health import NetworkHealthMonitor, SystemMonitor
from .oui_vendors import infer_device_type, lookup_vendor, normalize_mac
from .scanner import NetworkScanner
from .sniffer import BoundedDomainCache, PacketSniffer
from .topology import TopologyMonitor, run_speedtest_sync

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("netscope")

STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")


class DevicePatch(BaseModel):
    custom_name: str | None = None
    device_type: str | None = None
    notes: str | None = None


class AlertPatch(BaseModel):
    status: str


class AlertBulkUpdate(BaseModel):
    from_status: str = "open"
    to_status: str = "acknowledged"
    severity: str = "all"


class NetScopeRuntime:
    """Bundelt alle runtime-componenten en achtergrondtaken."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.start_ts = time.time()
        db_path = os.path.join(settings.data_dir, "netscope.db")
        self.db = Database(db_path)
        self.alert_engine = AlertEngine(self.db)
        self.domain_cache = BoundedDomainCache(max_size=10000)
        self.event_queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=4096)
        self.dns_queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=4096)
        self.ws_clients: set[WebSocket] = set()
        self._device_name_cache: dict[str, str] = {}
        self._device_name_cache_ts: float = 0.0

        self.docker_monitor = DockerMonitor(settings)
        self.iface_monitor = InterfaceMonitor(settings, self.db, alert_engine=self.alert_engine)
        self.scanner = NetworkScanner(
            settings,
            self.db,
            docker_monitor=self.docker_monitor,
            alert_engine=self.alert_engine,
        )
        self.topology = TopologyMonitor(settings, alert_engine=self.alert_engine)
        self.health_monitor = NetworkHealthMonitor(settings, self.db, self.alert_engine)
        self.system_monitor = SystemMonitor(
            settings,
            self.db,
            self.scanner,
            self.docker_monitor,
            self.start_ts,
            iface_monitor=self.iface_monitor,
        )
        self.sniffer = PacketSniffer(
            settings,
            self.domain_cache,
            self.event_queue,
            mdns_callback=self._on_mdns_hostname,
            alert_engine=self.alert_engine,
            dns_bind_ip=resolve_dns_bind_ip(settings) or "",
        )
        self.dns_forwarder = DNSForwarder(
            settings,
            self.domain_cache,
            self.event_queue,
            dns_queue=self.dns_queue,
            alert_engine=self.alert_engine,
        )
        self.adguard_sync = AdGuardSync(settings, self.event_queue, dns_queue=self.dns_queue)

        self._tasks: list[asyncio.Task[Any]] = []
        self._running = False

    def _refresh_device_name_cache_sync(self) -> None:
        try:
            devs = self.db.get_devices()
            self._device_name_cache = {
                str(d["ip"]): str(d.get("display_name") or d["ip"])
                for d in devs
                if d.get("ip")
            }
            self._device_name_cache_ts = time.monotonic()
        except Exception:
            pass

    def _on_mdns_hostname(self, ip: str, hostname: str, mac: str = "") -> None:
        if not ip or not hostname:
            return
        zone, zlabel = classify_subnet(ip, self.settings)
        if zone not in ("inner_lan", "outer_nat", "docker"):
            return
        clean_mac = normalize_mac(mac) if mac else ""
        vendor = lookup_vendor(clean_mac) if clean_mac else ""
        dtype = infer_device_type(
            hostname=hostname,
            vendor=vendor,
            subnet_zone=zone,
            ip=ip,
            inner_gateway=self.settings.inner_gateway,
            outer_gateway=self.settings.outer_gateway,
        )
        self.db.upsert_device(
            ip=ip,
            mac=clean_mac,
            hostname=hostname,
            vendor=vendor,
            device_type=dtype,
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
                if self.ws_clients:
                    tail = batch[-20:]
                    now_mono = time.monotonic()
                    missing_ip = any(
                        str(ev.get("src_ip") or "") not in self._device_name_cache
                        for ev in tail
                        if ev.get("src_ip")
                    )
                    if (now_mono - self._device_name_cache_ts) > 30.0 or (
                        missing_ip and (now_mono - self._device_name_cache_ts) > 5.0
                    ):
                        await asyncio.to_thread(self._refresh_device_name_cache_sync)
                    enriched_items: list[dict[str, Any]] = []
                    for ev in tail:
                        item = dict(ev)
                        aid = str(item.get("app_id") or "other")
                        meta = APPS.get(aid, APPS["other"])
                        item["color"] = meta["color"]
                        src_ip = str(item.get("src_ip") or "")
                        item["device_name"] = self._device_name_cache.get(src_ip, src_ip)
                        enriched_items.append(item)
                    await self._broadcast_ws({"type": "events", "items": enriched_items})

    async def _dns_writer_loop(self) -> None:
        while self._running:
            batch: list[dict[str, Any]] = []
            try:
                first = await asyncio.wait_for(self.dns_queue.get(), timeout=1.0)
                batch.append(first)
                while len(batch) < 200 and not self.dns_queue.empty():
                    batch.append(self.dns_queue.get_nowait())
            except asyncio.TimeoutError:
                pass
            except asyncio.CancelledError:
                break

            if batch:
                await asyncio.to_thread(self.db.record_dns_batch, batch)

    async def _ws_bw_loop(self) -> None:
        while self._running:
            await asyncio.sleep(2)
            if not self.ws_clients:
                continue
            bw = self.iface_monitor.current.get("all") or {"rx_bps": 0.0, "tx_bps": 0.0, "rx_pps": 0.0, "tx_pps": 0.0}
            await self._broadcast_ws(
                {
                    "type": "bandwidth",
                    "ts": int(time.time()),
                    "rx_bps": bw.get("rx_bps", 0.0),
                    "tx_bps": bw.get("tx_bps", 0.0),
                    "rx_pps": bw.get("rx_pps", 0.0),
                    "tx_pps": bw.get("tx_pps", 0.0),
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
            self.iface_monitor.current = {
                "all": {"interface": "all", "rx_bps": 18_500_000.0, "tx_bps": 3_400_000.0, "rx_pps": 1880.0, "tx_pps": 530.0},
                "enp2s0": {"interface": "enp2s0", "rx_bps": 18_500_000.0, "tx_bps": 3_400_000.0, "rx_pps": 1880.0, "tx_pps": 530.0},
                "pterodactyl0": {"interface": "pterodactyl0", "rx_bps": 1_830_000.0, "tx_bps": 4_060_000.0, "rx_pps": 410.0, "tx_pps": 620.0},
            }
        else:
            await self.dns_forwarder.start()
            if self.dns_forwarder.status.get("bind_ip"):
                self.sniffer.dns_bind_ip = str(self.dns_forwarder.status["bind_ip"])
            self._tasks.extend(
                [
                    asyncio.create_task(self._event_writer_loop(), name="event_writer"),
                    asyncio.create_task(self._dns_writer_loop(), name="dns_writer"),
                    asyncio.create_task(self.sniffer.run(), name="sniffer"),
                    asyncio.create_task(self.adguard_sync.run(), name="adguard_sync"),
                    asyncio.create_task(self.iface_monitor.run(), name="iface_monitor"),
                    asyncio.create_task(self.docker_monitor.run(), name="docker_monitor"),
                    asyncio.create_task(self.scanner.run(), name="scanner"),
                    asyncio.create_task(self.topology.run(), name="topology"),
                    asyncio.create_task(self.health_monitor.run(), name="health_monitor"),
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
        self.health_monitor.stop()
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

    app = FastAPI(title="NetScope", version="2.1.0", lifespan=lifespan)

    if os.path.isdir(STATIC_DIR):
        app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

    def _rt() -> NetScopeRuntime:
        return app.state.rt

    def _scanner_status(rt: NetScopeRuntime) -> dict[str, Any]:
        return {
            "last_scan_ts": getattr(rt.scanner, "last_scan_ts", 0),
            "last_duration_ms": getattr(rt.scanner, "last_duration_ms", None),
            "scan_failures": getattr(rt.scanner, "scan_failures", 0),
            "last_error": getattr(rt.scanner, "last_error", ""),
            "last_count": getattr(rt.scanner, "last_scan_count", 0),
        }

    def _sanitized_config(rt: NetScopeRuntime) -> dict[str, Any]:
        s = rt.settings
        return {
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
        }

    def _pipeline_status(rt: NetScopeRuntime) -> dict[str, Any]:
        return {
            "event_queue_size": rt.event_queue.qsize(),
            "event_queue_max": rt.event_queue.maxsize,
            "dns_queue_size": rt.dns_queue.qsize(),
            "dns_queue_max": rt.dns_queue.maxsize,
            "domain_cache_size": len(rt.domain_cache._data),
            "domain_cache_max": rt.domain_cache._max_size,
            "dns_wire_cache_size": len(rt.dns_forwarder._wire_cache),
            "ws_clients": len(rt.ws_clients),
        }

    def _tasks_status(rt: NetScopeRuntime) -> list[dict[str, Any]]:
        return [
            {
                "name": t.get_name(),
                "running": not t.done(),
                "done": t.done(),
            }
            for t in rt._tasks
        ]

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
            "version": "2.1.0",
            "demo_mode": rt.settings.demo_mode,
            "ts": int(time.time()),
        }

    @app.get("/api/health-metrics")
    async def health_metrics(window: int = Query(default=86400, ge=60, le=2592000)):
        rt = _rt()
        return await asyncio.to_thread(rt.db.get_health_summary, window)

    @app.get("/api/overview")
    async def overview(
        window: int = Query(default=3600, ge=60, le=2592000),
        hide_noise: bool = Query(default=True),
    ):
        rt = _rt()
        data = await asyncio.to_thread(rt.db.get_overview, window, hide_noise)
        data["dns_status"] = rt.dns_forwarder.status
        data["adguard_status"] = rt.adguard_sync.status
        data["sniffer_status"] = rt.sniffer.status_by_iface
        data["docker_status"] = rt.docker_monitor.status
        data["topology"] = rt.topology.data
        data["ts"] = int(time.time())
        return data

    @app.get("/api/apps")
    async def list_apps(
        window: int = Query(default=86400, ge=60, le=2592000),
        hide_noise: bool = Query(default=True),
        category: str = Query(default="all"),
        search: str = Query(default=""),
        sort: str = Query(default="events"),
        limit: int = Query(default=100, ge=1, le=500),
    ):
        rt = _rt()
        items = await asyncio.to_thread(rt.db.get_top_apps, window, hide_noise, category, search, limit, sort)
        summary = await asyncio.to_thread(rt.db.get_apps_summary, window, hide_noise)
        return {
            "apps": items,
            "total": len(items),
            "summary": summary,
            "category_counts": summary["category_counts"],
        }

    @app.get("/api/apps/{app_id}")
    async def app_detail(app_id: str, window: int = Query(default=86400, ge=60, le=2592000)):
        rt = _rt()
        return await asyncio.to_thread(rt.db.get_app_detail, app_id, window)

    @app.get("/api/devices")
    async def list_devices(
        zone: str = Query(default="all"),
        status: str = Query(default="all"),
        search: str = Query(default=""),
    ):
        rt = _rt()
        items = await asyncio.to_thread(rt.db.get_devices, zone, search, status)
        counts = await asyncio.to_thread(rt.db.get_device_counts)
        return {
            "devices": items,
            "total": len(items),
            "counts": counts,
            "last_scan_ts": rt.scanner.last_scan_ts,
        }

    @app.get("/api/devices/{ip}")
    async def device_detail(
        ip: str,
        window: int = Query(default=86400, ge=60, le=2592000),
        hide_noise: bool = Query(default=True),
    ):
        rt = _rt()
        res = await asyncio.to_thread(rt.db.get_device_detail, ip, window, hide_noise)
        if res is None:
            raise HTTPException(status_code=404, detail="Apparaat niet gevonden")
        return res

    @app.get("/api/devices/{ip}/activity")
    async def device_activity(
        ip: str,
        window: int = Query(default=86400, ge=60, le=2592000),
        search: str = Query(default=""),
        app_id: str = Query(default="all"),
        source: str = Query(default="all"),
        hide_noise: bool = Query(default=True),
        bucket_start: int | None = Query(default=None),
        bucket_end: int | None = Query(default=None),
        limit: int = Query(default=50, ge=1, le=500),
        offset: int = Query(default=0, ge=0),
    ):
        rt = _rt()
        return await asyncio.to_thread(
            rt.db.get_device_activity_search,
            ip,
            window,
            search,
            app_id,
            source,
            hide_noise,
            bucket_start,
            bucket_end,
            limit,
            offset,
        )

    @app.get("/api/devices/{ip}/dns")
    async def device_dns(
        ip: str,
        window: int = Query(default=86400, ge=60, le=2592000),
        search: str = Query(default=""),
        rcode: str = Query(default="all"),
        bucket_start: int | None = Query(default=None),
        bucket_end: int | None = Query(default=None),
        limit: int = Query(default=50, ge=1, le=500),
        offset: int = Query(default=0, ge=0),
    ):
        rt = _rt()
        return await asyncio.to_thread(
            rt.db.get_device_dns_search,
            ip,
            window,
            search,
            rcode,
            bucket_start,
            bucket_end,
            limit,
            offset,
        )

    @app.patch("/api/devices/{ip}")
    async def patch_device(ip: str, body: DevicePatch):
        rt = _rt()
        updated = await asyncio.to_thread(
            rt.db.update_device_custom,
            ip,
            body.custom_name,
            body.device_type,
            body.notes,
        )
        if updated is None:
            raise HTTPException(status_code=404, detail="Apparaat niet gevonden")
        rt._device_name_cache[ip] = updated.get("custom_name") or updated.get("hostname") or ip
        return {"device": updated}

    @app.get("/api/activity")
    async def activity(
        limit: int = Query(default=100, ge=1, le=500),
        hide_noise: bool = Query(default=True),
        app_id: str = Query(default="all"),
        device_ip: str = Query(default="all"),
        search: str = Query(default=""),
        source: str = Query(default="all"),
        direction: str = Query(default="all"),
    ):
        rt = _rt()
        items = await asyncio.to_thread(
            rt.db.get_activity, limit, hide_noise, app_id, device_ip, search, source, direction
        )
        summary = await asyncio.to_thread(rt.db.get_activity_summary, 900, hide_noise)
        return {"events": items, "total": len(items), "summary": summary}

    @app.get("/api/history")
    async def history(
        window: int = Query(default=86400, ge=60, le=2592000),
        event_type: str = Query(default="all"),
        search: str = Query(default=""),
    ):
        rt = _rt()
        return await asyncio.to_thread(rt.db.get_historical_activity, window, event_type, search)

    @app.get("/api/bandwidth")
    async def bandwidth(
        interface: str = Query(default="all"),
        window: int = Query(default=3600, ge=60, le=2592000),
    ):
        rt = _rt()
        samples = await asyncio.to_thread(rt.db.get_bandwidth_history, interface, window)
        summary = await asyncio.to_thread(rt.db.get_bandwidth_summary, interface, window)
        return {
            "interface": interface,
            "current": rt.iface_monitor.current,
            "summary": summary,
            "samples": samples,
        }

    @app.get("/api/bandwidth/context")
    async def bandwidth_context(
        ts: int = Query(...),
        window: int = Query(default=60, ge=10, le=3600),
    ):
        rt = _rt()
        return await asyncio.to_thread(rt.db.get_bandwidth_context, ts, window)

    @app.get("/api/dns/analytics")
    async def dns_analytics(
        window: int = Query(default=86400, ge=60, le=2592000),
        device_ip: str = Query(default="all"),
        qtype: str = Query(default="all"),
        rcode: str = Query(default="all"),
        search: str = Query(default=""),
        limit: int = Query(default=100, ge=1, le=500),
        offset: int = Query(default=0, ge=0),
        bucket_start: int | None = Query(default=None),
        bucket_end: int | None = Query(default=None),
    ):
        rt = _rt()
        data = await asyncio.to_thread(
            rt.db.get_dns_analytics,
            window,
            device_ip,
            qtype,
            rcode,
            search,
            limit,
            offset,
            bucket_start,
            bucket_end,
        )
        data["dns_status"] = rt.dns_forwarder.status
        data["adguard_status"] = rt.adguard_sync.status
        return data

    @app.get("/api/alerts")
    async def alerts(
        status: str = Query(default="all"),
        severity: str = Query(default="all"),
        limit: int = Query(default=100, ge=1, le=500),
        category: str = Query(default="all"),
        search: str = Query(default=""),
    ):
        rt = _rt()
        items = await asyncio.to_thread(rt.db.get_alerts, status, severity, limit, category, search)
        counts = await asyncio.to_thread(rt.db.get_open_alert_counts)
        summary = await asyncio.to_thread(rt.db.get_alert_summary)
        rules = [
            {
                "id": "new_device",
                "category": "new_device",
                "severity": "info",
                "is_confirmed": True,
                "enabled": True,
                "baseline_ready": bool(rt.alert_engine.baseline_ready),
                "threshold": "Nieuw apparaat buiten Docker na baseline-scan",
                "cooldown_seconds": 86400,
            },
            {
                "id": "ip_conflict",
                "category": "ip_conflict",
                "severity": "warning",
                "is_confirmed": True,
                "enabled": True,
                "baseline_ready": True,
                "threshold": "MAC-adres gewijzigd op bekend IP-adres",
                "cooldown_seconds": 3600,
            },
            {
                "id": "wan_outage",
                "category": "wan_outage",
                "severity": "critical",
                "is_confirmed": True,
                "enabled": True,
                "baseline_ready": True,
                "threshold": "2 opeenvolgende mislukte WAN-pings (1.1.1.1)",
                "cooldown_seconds": 900,
            },
            {
                "id": "double_nat",
                "category": "double_nat",
                "severity": "info",
                "is_confirmed": True,
                "enabled": True,
                "baseline_ready": True,
                "threshold": "2 opeenvolgende privé-router hops gedetecteerd",
                "cooldown_seconds": 604800,
            },
            {
                "id": "dns_anomaly",
                "category": "dns_anomaly",
                "severity": "warning",
                "is_confirmed": False,
                "enabled": True,
                "baseline_ready": True,
                "threshold": ">= 25 NXDOMAIN queries per client binnen 5 min",
                "cooldown_seconds": 1800,
            },
            {
                "id": "port_scan_pattern",
                "category": "port_scan_pattern",
                "severity": "warning",
                "is_confirmed": False,
                "enabled": True,
                "baseline_ready": True,
                "threshold": ">= 20 unieke doelpoorten binnen 60s naar 1 host",
                "cooldown_seconds": 1800,
            },
            {
                "id": "traffic_spike",
                "category": "traffic_spike",
                "severity": "info",
                "is_confirmed": False,
                "enabled": True,
                "baseline_ready": True,
                "threshold": "3x opeenvolgend > 5x gem. (min 25 Mbps DL / 15 Mbps UL)",
                "cooldown_seconds": 1800,
            },
        ]
        return {"alerts": items, "counts": counts, "summary": summary, "rules": rules}

    @app.post("/api/alerts/bulk")
    async def bulk_alerts(body: AlertBulkUpdate):
        rt = _rt()
        if body.to_status not in ("open", "acknowledged", "resolved", "dismissed"):
            raise HTTPException(status_code=400, detail="Ongeldige doelstatus")
        if body.from_status not in ("open", "acknowledged", "resolved", "dismissed", "all", "active"):
            raise HTTPException(status_code=400, detail="Ongeldige bronstatus")
        updated = await asyncio.to_thread(
            rt.db.bulk_update_alerts, body.from_status, body.to_status, body.severity
        )
        counts = await asyncio.to_thread(rt.db.get_open_alert_counts)
        return {"updated": updated, "counts": counts}

    @app.patch("/api/alerts/{alert_id}")
    async def patch_alert(alert_id: int, body: AlertPatch):
        rt = _rt()
        updated = await asyncio.to_thread(rt.db.update_alert_status, alert_id, body.status)
        if updated is None:
            raise HTTPException(status_code=404, detail="Melding niet gevonden of ongeldige status")
        return {"alert": updated}

    @app.get("/api/topology")
    async def get_topology():
        return _rt().topology.data

    @app.post("/api/topology/refresh")
    async def refresh_topology():
        rt = _rt()
        if rt.settings.demo_mode:
            return rt.topology.data
        return await rt.topology.refresh()

    @app.post("/api/wan/speedtest")
    async def trigger_speedtest():
        rt = _rt()
        if rt.settings.demo_mode:
            res = {"download_mbps": 412.6, "upload_mbps": 42.1, "ts": int(time.time()), "provider": "Demo Speed Test", "error": ""}
            rt.topology.last_speedtest = res
            rt.topology.data["speedtest"] = res
            return res
        res = await asyncio.to_thread(run_speedtest_sync)
        if not res.get("error"):
            rt.topology.last_speedtest = res
            rt.topology.data["speedtest"] = res
        return res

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

    @app.get("/api/system")
    async def get_system():
        rt = _rt()
        if rt.settings.demo_mode:
            return get_demo_system()
        return await asyncio.to_thread(rt.system_monitor.collect)

    @app.get("/api/settings")
    async def get_settings():
        rt = _rt()
        db_stats = await asyncio.to_thread(rt.db.get_db_stats)
        scanner_st = _scanner_status(rt)
        return {
            "version": "2.1.0",
            "config": _sanitized_config(rt),
            "status": {
                "dns": rt.dns_forwarder.status,
                "adguard": rt.adguard_sync.status,
                "sniffer": rt.sniffer.status_by_iface,
                "docker": rt.docker_monitor.status,
                "scanner": scanner_st,
            },
            "scanner": scanner_st,
            "db_stats": db_stats,
            "pipeline": _pipeline_status(rt),
            "tasks": _tasks_status(rt),
            "catalog_count": len(list_catalog()),
        }

    @app.post("/api/maintenance/prune")
    async def maintenance_prune():
        rt = _rt()
        pruned = await asyncio.to_thread(rt.db.prune_old_data, rt.settings.retention_days)
        db_stats = await asyncio.to_thread(rt.db.get_db_stats)
        return {
            "pruned": pruned,
            "retention_days": rt.settings.retention_days,
            "db_stats": db_stats,
        }

    @app.get("/api/diagnostics/export")
    async def diagnostics_export():
        rt = _rt()
        db_stats = await asyncio.to_thread(rt.db.get_db_stats)
        health_summary = await asyncio.to_thread(rt.db.get_health_summary, 86400)
        alert_counts = await asyncio.to_thread(rt.db.get_open_alert_counts)
        device_counts = await asyncio.to_thread(rt.db.get_device_counts)
        system_info = (
            get_demo_system()
            if rt.settings.demo_mode
            else await asyncio.to_thread(rt.system_monitor.collect)
        )
        scanner_st = _scanner_status(rt)
        return {
            "exported_at": int(time.time()),
            "version": "2.1.0",
            "config": _sanitized_config(rt),
            "status": {
                "dns": rt.dns_forwarder.status,
                "adguard": rt.adguard_sync.status,
                "sniffer": rt.sniffer.status_by_iface,
                "docker": rt.docker_monitor.status,
                "scanner": scanner_st,
            },
            "pipeline": _pipeline_status(rt),
            "tasks": _tasks_status(rt),
            "db_stats": db_stats,
            "system": system_info,
            "health": health_summary,
            "topology": rt.topology.data,
            "alert_counts": alert_counts,
            "device_counts": device_counts,
        }

    @app.websocket("/ws/live")
    async def ws_live(websocket: WebSocket):
        rt = _rt()
        await websocket.accept()
        rt.ws_clients.add(websocket)
        try:
            while True:
                await websocket.receive_text()
        except WebSocketDisconnect:
            pass
        except Exception:
            pass
        finally:
            rt.ws_clients.discard(websocket)

    return app


app = create_app()
