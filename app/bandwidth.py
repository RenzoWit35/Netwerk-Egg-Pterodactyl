"""Bandbreedte-meting voor host-interfaces (/sys/class/net) en Docker/Pterodactyl containers."""

from __future__ import annotations

import asyncio
import http.client
import json
import logging
import os
import socket
import time
from typing import Any

from .config import Settings
from .database import Database

logger = logging.getLogger("netscope.bandwidth")


class _UnixHTTPConnection(http.client.HTTPConnection):
    """HTTP-verbinding over een Linux Unix domain socket (zoals /var/run/docker.sock)."""

    def __init__(self, socket_path: str, timeout: float = 4.0) -> None:
        super().__init__("localhost", timeout=timeout)
        self.socket_path = socket_path

    def connect(self) -> None:
        sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        sock.settimeout(self.timeout)
        sock.connect(self.socket_path)
        self.sock = sock


def _read_sysfs_bytes(iface: str) -> tuple[int, int] | None:
    if not iface:
        return None
    rx_path = f"/sys/class/net/{iface}/statistics/rx_bytes"
    tx_path = f"/sys/class/net/{iface}/statistics/tx_bytes"
    try:
        with open(rx_path, "r", encoding="utf-8") as f:
            rx = int(f.read().strip())
        with open(tx_path, "r", encoding="utf-8") as f:
            tx = int(f.read().strip())
        return (rx, tx)
    except (OSError, ValueError):
        return None


class InterfaceMonitor:
    """Meet live RX/TX snelheden (in bits/sec) op INTERFACE_1 en INTERFACE_2."""

    def __init__(self, settings: Settings, db: Database) -> None:
        self.settings = settings
        self.db = db
        self.running = False
        self._prev: dict[str, tuple[int, int, float]] = {}
        self.current: dict[str, dict[str, Any]] = {}

    def sample_once(self) -> dict[str, dict[str, Any]]:
        now_mono = time.monotonic()
        now_ts = int(time.time())
        ifaces = [self.settings.interface_1]
        if self.settings.interface_2 and self.settings.interface_2 not in ifaces:
            ifaces.append(self.settings.interface_2)

        results: dict[str, dict[str, Any]] = {}
        for iface in ifaces:
            counts = _read_sysfs_bytes(iface)
            if counts is None:
                continue
            rx, tx = counts
            prev = self._prev.get(iface)
            self._prev[iface] = (rx, tx, now_mono)
            if prev is None:
                continue
            prev_rx, prev_tx, prev_t = prev
            dt = max(0.2, now_mono - prev_t)
            # Converteer byte-delta naar bits per seconde (bps)
            rx_bps = max(0.0, (rx - prev_rx) * 8.0 / dt)
            tx_bps = max(0.0, (tx - prev_tx) * 8.0 / dt)
            self.db.record_bandwidth(now_ts, iface, rx_bps, tx_bps)
            results[iface] = {
                "interface": iface,
                "rx_bps": round(rx_bps, 2),
                "tx_bps": round(tx_bps, 2),
                "rx_bytes_total": rx,
                "tx_bytes_total": tx,
            }

        # Gebruik primaire interface als 'all' (voorkomt dubbeltelling met docker-bridge pterodactyl0)
        primary = results.get(self.settings.interface_1)
        if primary is None and results:
            primary = next(iter(results.values()))
        if primary is not None:
            self.db.record_bandwidth(now_ts, "all", primary["rx_bps"], primary["tx_bps"])
            results["all"] = {
                "interface": "all",
                "rx_bps": primary["rx_bps"],
                "tx_bps": primary["tx_bps"],
            }

        self.current = results
        return results

    async def run(self) -> None:
        self.running = True
        while self.running:
            try:
                await asyncio.to_thread(self.sample_once)
            except Exception as exc:
                logger.debug("InterfaceMonitor fout: %s", exc)
            await asyncio.sleep(2)

    def stop(self) -> None:
        self.running = False


class DockerMonitor:
    """Leest live Docker/Pterodactyl container-status en netwerkverkeer via docker.sock (read-only)."""

    def __init__(self, settings: Settings, socket_path: str = "/var/run/docker.sock") -> None:
        self.settings = settings
        self.socket_path = socket_path
        self.running = False
        self.containers: list[dict[str, Any]] = []
        self._prev_net: dict[str, tuple[int, int, float]] = {}
        self.status: dict[str, Any] = {
            "enabled": settings.monitor_docker,
            "connected": False,
            "count": 0,
            "error": "",
        }

    def _docker_get(self, path: str) -> Any:
        conn = _UnixHTTPConnection(self.socket_path, timeout=4.0)
        try:
            conn.request("GET", path)
            resp = conn.getresponse()
            raw = resp.read()
            if resp.status >= 400:
                raise RuntimeError(f"Docker API HTTP {resp.status}")
            return json.loads(raw.decode("utf-8"))
        finally:
            conn.close()

    def poll_once(self) -> list[dict[str, Any]]:
        if not self.settings.monitor_docker:
            self.status = {"enabled": False, "connected": False, "count": 0, "error": "Uitgeschakeld"}
            return []
        if not os.path.exists(self.socket_path):
            self.status = {
                "enabled": True,
                "connected": False,
                "count": 0,
                "error": "Docker socket niet gemount (/var/run/docker.sock)",
            }
            return []

        raw_list = self._docker_get("/containers/json?all=0")
        now_mono = time.monotonic()
        items: list[dict[str, Any]] = []

        for c in raw_list:
            cid = str(c.get("Id") or "")[:12]
            names = c.get("Names") or []
            name = (names[0] if names else cid).lstrip("/")
            image = str(c.get("Image") or "")
            state = str(c.get("State") or "running")
            status_text = str(c.get("Status") or "")
            labels = c.get("Labels") or {}

            nets = (c.get("NetworkSettings") or {}).get("Networks") or {}
            ip_addr = ""
            mac_addr = ""
            net_names = list(nets.keys())
            for net_name, net_info in nets.items():
                if net_info.get("IPAddress"):
                    ip_addr = str(net_info["IPAddress"])
                    mac_addr = str(net_info.get("MacAddress") or "")
                    if "pterodactyl" in net_name.lower():
                        break

            is_ptero = (
                "pterodactyl" in " ".join(net_names).lower()
                or "Service" in labels and labels.get("Service") == "Pterodactyl"
                or "ghcr.io/pterodactyl" in image.lower()
                or len(name) == 36 and name.count("-") == 4
            )

            rx_bytes = 0
            tx_bytes = 0
            rx_bps = 0.0
            tx_bps = 0.0
            mem_mb = 0.0
            try:
                stats = self._docker_get(f"/containers/{cid}/stats?stream=false")
                net_stats = stats.get("networks") or {}
                for ns in net_stats.values():
                    rx_bytes += int(ns.get("rx_bytes") or 0)
                    tx_bytes += int(ns.get("tx_bytes") or 0)
                mem_usage = int((stats.get("memory_stats") or {}).get("usage") or 0)
                mem_mb = round(mem_usage / (1024 * 1024), 1)
                prev = self._prev_net.get(cid)
                self._prev_net[cid] = (rx_bytes, tx_bytes, now_mono)
                if prev is not None:
                    dt = max(0.5, now_mono - prev[2])
                    rx_bps = max(0.0, (rx_bytes - prev[0]) * 8.0 / dt)
                    tx_bps = max(0.0, (tx_bytes - prev[1]) * 8.0 / dt)
            except Exception:
                pass

            items.append(
                {
                    "id": cid,
                    "name": name,
                    "image": image,
                    "state": state,
                    "status": status_text,
                    "ip": ip_addr,
                    "mac": mac_addr,
                    "networks": net_names,
                    "is_pterodactyl": is_ptero,
                    "rx_bytes": rx_bytes,
                    "tx_bytes": tx_bytes,
                    "rx_bps": round(rx_bps, 2),
                    "tx_bps": round(tx_bps, 2),
                    "mem_mb": mem_mb,
                }
            )

        items.sort(key=lambda x: (not x["is_pterodactyl"], -(x["rx_bps"] + x["tx_bps"]), x["name"]))
        self.containers = items
        self.status = {"enabled": True, "connected": True, "count": len(items), "error": ""}
        return items

    async def run(self) -> None:
        self.running = True
        while self.running:
            try:
                await asyncio.to_thread(self.poll_once)
            except Exception as exc:
                self.status = {"enabled": True, "connected": False, "count": 0, "error": str(exc)}
                logger.debug("DockerMonitor fout: %s", exc)
            await asyncio.sleep(10)

    def stop(self) -> None:
        self.running = False
