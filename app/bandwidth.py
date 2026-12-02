"""Bandbreedte-meting voor host-interfaces (/sys/class/net) en Docker/Pterodactyl containers."""

from __future__ import annotations

import asyncio
import http.client
import json
import logging
import os
import socket
import time
from collections import deque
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


def _read_sysfs_stats(iface: str) -> tuple[int, int, int, int] | None:
    if not iface:
        return None
    base = f"/sys/class/net/{iface}/statistics"
    try:
        with open(f"{base}/rx_bytes", "r", encoding="utf-8") as f:
            rx_bytes = int(f.read().strip())
        with open(f"{base}/tx_bytes", "r", encoding="utf-8") as f:
            tx_bytes = int(f.read().strip())
        with open(f"{base}/rx_packets", "r", encoding="utf-8") as f:
            rx_pkts = int(f.read().strip())
        with open(f"{base}/tx_packets", "r", encoding="utf-8") as f:
            tx_pkts = int(f.read().strip())
        return (rx_bytes, tx_bytes, rx_pkts, tx_pkts)
    except (OSError, ValueError):
        return None


class InterfaceMonitor:
    """Meet live RX/TX snelheden (bits/sec), interval-bytes en pakketten/sec op INTERFACE_1 en INTERFACE_2."""

    def __init__(self, settings: Settings, db: Database, alert_engine: Any = None) -> None:
        self.settings = settings
        self.db = db
        self.alert_engine = alert_engine
        self.running = False
        self._prev: dict[str, tuple[int, int, int, int, float]] = {}
        self.current: dict[str, dict[str, Any]] = {}
        self._rx_hist: deque[float] = deque(maxlen=60)
        self._tx_hist: deque[float] = deque(maxlen=60)

    def sample_once(self) -> dict[str, dict[str, Any]]:
        now_mono = time.monotonic()
        now_ts = int(time.time())
        ifaces = [self.settings.interface_1]
        if self.settings.interface_2 and self.settings.interface_2 not in ifaces:
            ifaces.append(self.settings.interface_2)

        results: dict[str, dict[str, Any]] = {}
        for iface in ifaces:
            counts = _read_sysfs_stats(iface)
            if counts is None:
                continue
            rx_b, tx_b, rx_p, tx_p = counts
            prev = self._prev.get(iface)
            self._prev[iface] = (rx_b, tx_b, rx_p, tx_p, now_mono)
            if prev is None:
                continue
            prev_rx_b, prev_tx_b, prev_rx_p, prev_tx_p, prev_t = prev
            dt = max(0.2, now_mono - prev_t)
            rx_delta = max(0, rx_b - prev_rx_b)
            tx_delta = max(0, tx_b - prev_tx_b)
            rx_bps = rx_delta * 8.0 / dt
            tx_bps = tx_delta * 8.0 / dt
            rx_pps = max(0.0, (rx_p - prev_rx_p) / dt)
            tx_pps = max(0.0, (tx_p - prev_tx_p) / dt)

            self.db.record_bandwidth(
                now_ts,
                iface,
                rx_bps,
                tx_bps,
                rx_bytes_delta=rx_delta,
                tx_bytes_delta=tx_delta,
                rx_pps=round(rx_pps, 1),
                tx_pps=round(tx_pps, 1),
                interval_sec=round(dt, 2),
            )
            results[iface] = {
                "interface": iface,
                "rx_bps": round(rx_bps, 2),
                "tx_bps": round(tx_bps, 2),
                "rx_bytes_delta": rx_delta,
                "tx_bytes_delta": tx_delta,
                "rx_pps": round(rx_pps, 1),
                "tx_pps": round(tx_pps, 1),
                "interval_sec": round(dt, 2),
                "rx_bytes_total": rx_b,
                "tx_bytes_total": tx_b,
            }

        primary = results.get(self.settings.interface_1)
        if primary is None and results:
            primary = next(iter(results.values()))
        if primary is not None:
            self.db.record_bandwidth(
                now_ts,
                "all",
                primary["rx_bps"],
                primary["tx_bps"],
                rx_bytes_delta=primary["rx_bytes_delta"],
                tx_bytes_delta=primary["tx_bytes_delta"],
                rx_pps=primary["rx_pps"],
                tx_pps=primary["tx_pps"],
                interval_sec=primary["interval_sec"],
            )
            results["all"] = {
                "interface": "all",
                "rx_bps": primary["rx_bps"],
                "tx_bps": primary["tx_bps"],
                "rx_pps": primary["rx_pps"],
                "tx_pps": primary["tx_pps"],
            }
            self._rx_hist.append(primary["rx_bps"])
            self._tx_hist.append(primary["tx_bps"])
            if self.alert_engine and len(self._rx_hist) >= 10:
                avg_rx = sum(self._rx_hist) / len(self._rx_hist)
                avg_tx = sum(self._tx_hist) / len(self._tx_hist)
                self.alert_engine.record_bandwidth_sample(primary["rx_bps"], primary["tx_bps"], avg_rx, avg_tx)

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
                or (labels.get("Service") == "Pterodactyl")
                or "ghcr.io/pterodactyl" in image.lower()
                or (len(name) == 36 and name.count("-") == 4)
            )

            ports: list[str] = []
            seen_ports: set[str] = set()
            for p in c.get("Ports") or []:
                if not isinstance(p, dict):
                    continue
                priv = p.get("PrivatePort")
                pub = p.get("PublicPort")
                ptype = str(p.get("Type") or "tcp")
                if priv is None and pub is None:
                    continue
                if pub is not None and priv is not None:
                    label = f"{pub}->{priv}/{ptype}"
                else:
                    label = f"{priv if priv is not None else pub}/{ptype}"
                if label not in seen_ports:
                    seen_ports.add(label)
                    ports.append(label)

            rx_bytes = 0
            tx_bytes = 0
            rx_bps = 0.0
            tx_bps = 0.0
            cpu_pct = 0.0
            mem_mb = 0.0
            mem_limit_mb = 0.0
            mem_pct = 0.0
            pids = 0
            blk_read_bytes = 0
            blk_write_bytes = 0
            try:
                stats = self._docker_get(f"/containers/{cid}/stats?stream=false")
                net_stats = stats.get("networks") or {}
                for ns in net_stats.values():
                    rx_bytes += int(ns.get("rx_bytes") or 0)
                    tx_bytes += int(ns.get("tx_bytes") or 0)

                cpu_stats = stats.get("cpu_stats") or {}
                precpu_stats = stats.get("precpu_stats") or {}
                cpu_total = int((cpu_stats.get("cpu_usage") or {}).get("total_usage") or 0)
                precpu_total = int((precpu_stats.get("cpu_usage") or {}).get("total_usage") or 0)
                sys_total = int(cpu_stats.get("system_cpu_usage") or 0)
                presys_total = int(precpu_stats.get("system_cpu_usage") or 0)
                cpu_delta = cpu_total - precpu_total
                sys_delta = sys_total - presys_total
                online_cpus = int(
                    cpu_stats.get("online_cpus")
                    or len((cpu_stats.get("cpu_usage") or {}).get("percpu_usage") or [])
                    or 1
                )
                if cpu_delta > 0 and sys_delta > 0:
                    cpu_pct = round((cpu_delta / sys_delta) * online_cpus * 100.0, 1)

                mem_stats = stats.get("memory_stats") or {}
                mem_usage = int(mem_stats.get("usage") or 0)
                mem_limit = int(mem_stats.get("limit") or 0)
                mem_mb = round(mem_usage / (1024 * 1024), 1)
                if mem_limit > 0:
                    mem_limit_mb = round(mem_limit / (1024 * 1024), 1)
                    mem_pct = round((mem_usage / mem_limit) * 100.0, 1)

                pids = int((stats.get("pids_stats") or {}).get("current") or 0)

                blk_entries = (stats.get("blkio_stats") or {}).get("io_service_bytes_recursive") or []
                for entry in blk_entries:
                    if not isinstance(entry, dict):
                        continue
                    op = str(entry.get("op") or "").lower()
                    val = int(entry.get("value") or 0)
                    if op == "read":
                        blk_read_bytes += val
                    elif op == "write":
                        blk_write_bytes += val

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
                    "cpu_pct": cpu_pct,
                    "mem_mb": mem_mb,
                    "mem_limit_mb": mem_limit_mb,
                    "mem_pct": mem_pct,
                    "pids": pids,
                    "blk_read_bytes": blk_read_bytes,
                    "blk_write_bytes": blk_write_bytes,
                    "ports": ports,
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
