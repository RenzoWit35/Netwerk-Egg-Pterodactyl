"""Netwerkgezondheid (latency, packet loss, jitter) en host-systeemmonitoring."""

from __future__ import annotations

import asyncio
import logging
import os
import re
import shutil
import subprocess
import time
from typing import Any

from .alerts import AlertEngine
from .config import Settings
from .database import Database

logger = logging.getLogger("netscope.health")


def parse_ping_stats(stdout: str) -> dict[str, Any]:
    """Parseer echte latency, packet loss en jitter (mdev) uit Linux ping-output."""
    loss_pct: float | None = None
    latency_ms: float | None = None
    jitter_ms: float | None = None

    m_loss = re.search(r"(\d+(?:\.\d+)?)%\s+packet loss", stdout)
    if m_loss:
        loss_pct = float(m_loss.group(1))

    m_rtt = re.search(
        r"(?:rtt|round-trip)\s+min/avg/max/(?:mdev|stddev)\s*=\s*([\d.]+)/([\d.]+)/([\d.]+)/([\d.]+)\s*ms",
        stdout,
    )
    if m_rtt:
        latency_ms = round(float(m_rtt.group(2)), 2)
        jitter_ms = round(float(m_rtt.group(4)), 2)
    else:
        m_single = re.search(r"time[=<]\s*([\d.]+)\s*ms", stdout)
        if m_single:
            latency_ms = round(float(m_single.group(1)), 2)

    online = (loss_pct is not None and loss_pct < 100.0) or (latency_ms is not None)
    return {
        "online": online,
        "latency_ms": latency_ms,
        "packet_loss_pct": loss_pct,
        "jitter_ms": jitter_ms,
    }


def _run_ping_multi(target: str, count: int = 4) -> dict[str, Any]:
    try:
        proc = subprocess.run(
            ["ping", "-c", str(count), "-i", "0.2", "-W", "1", target],
            capture_output=True,
            text=True,
            timeout=6,
            check=False,
        )
        parsed = parse_ping_stats(proc.stdout or "")
        if proc.returncode != 0 and parsed["packet_loss_pct"] is None:
            parsed["online"] = False
            parsed["packet_loss_pct"] = 100.0
        return parsed
    except (FileNotFoundError, subprocess.SubprocessError, OSError):
        return {"online": None, "latency_ms": None, "packet_loss_pct": None, "jitter_ms": None}


class NetworkHealthMonitor:
    """Meet elke 30s echte WAN-latency, packet loss, jitter, gateway-latency en DNS-responstijd."""

    def __init__(self, settings: Settings, db: Database, alert_engine: AlertEngine) -> None:
        self.settings = settings
        self.db = db
        self.alert_engine = alert_engine
        self.running = False
        self._fail_streak = 0

    def sample_once_sync(self) -> dict[str, Any] | None:
        wan = _run_ping_multi("1.1.1.1", count=4)
        if wan["online"] is None:
            return None

        gw_ms: float | None = None
        if self.settings.inner_gateway:
            gw = _run_ping_multi(self.settings.inner_gateway, count=1)
            gw_ms = gw["latency_ms"]

        # Haal echte gemiddelde DNS-responstijd op uit recente dns_queries (laatste 5 min)
        dns_ms: float | None = None
        since = int(time.time()) - 300
        with self.db._lock:
            row = self.db._conn.execute(
                "SELECT AVG(response_ms) AS avg_ms FROM dns_queries WHERE ts >= ? AND response_ms IS NOT NULL",
                (since,),
            ).fetchone()
            if row and row["avg_ms"] is not None:
                dns_ms = round(float(row["avg_ms"]), 2)

        now = int(time.time())
        online = bool(wan["online"])
        self.db.record_health_sample(
            ts=now,
            online=online,
            latency_ms=wan["latency_ms"],
            packet_loss_pct=wan["packet_loss_pct"],
            jitter_ms=wan["jitter_ms"],
            gateway_ms=gw_ms,
            dns_ms=dns_ms,
        )

        if not online:
            self._fail_streak += 1
            if self._fail_streak == 2:
                self.alert_engine.on_wan_outage(
                    self._fail_streak,
                    f"100% packet loss naar 1.1.1.1 (gateway latency: {gw_ms if gw_ms is not None else 'onbereikbaar'} ms).",
                )
        else:
            self._fail_streak = 0

        return {"ts": now, "online": online, **wan, "gateway_ms": gw_ms, "dns_ms": dns_ms}

    async def run(self) -> None:
        self.running = True
        while self.running:
            try:
                await asyncio.to_thread(self.sample_once_sync)
            except Exception as exc:
                logger.debug("NetworkHealthMonitor fout: %s", exc)
            await asyncio.sleep(30)

    def stop(self) -> None:
        self.running = False


class SystemMonitor:
    """Leest echte host-metrics (CPU, RAM, schijf, interfaces, uptime) zonder waarden te verzinnen."""

    def __init__(
        self,
        settings: Settings,
        db: Database,
        scanner: Any,
        docker_monitor: Any,
        start_ts: float,
    ) -> None:
        self.settings = settings
        self.db = db
        self.scanner = scanner
        self.docker_monitor = docker_monitor
        self.start_ts = start_ts
        self._prev_cpu: tuple[int, int] | None = None

    def _read_cpu_pct(self) -> float | None:
        try:
            with open("/proc/stat", "r", encoding="utf-8") as f:
                first = f.readline().strip()
            parts = first.split()
            if len(parts) < 5 or parts[0] != "cpu":
                return None
            nums = [int(x) for x in parts[1:]]
            idle = nums[3] + (nums[4] if len(nums) > 4 else 0)
            total = sum(nums)
            prev = self._prev_cpu
            self._prev_cpu = (total, idle)
            if prev is None:
                return None
            d_total = total - prev[0]
            d_idle = idle - prev[1]
            if d_total <= 0:
                return None
            return round(((d_total - d_idle) / d_total) * 100.0, 1)
        except OSError:
            return None

    def _read_mem_info(self) -> dict[str, Any]:
        try:
            info: dict[str, int] = {}
            with open("/proc/meminfo", "r", encoding="utf-8") as f:
                for line in f:
                    if ":" not in line:
                        continue
                    k, v = line.split(":", 1)
                    num = int(v.strip().split()[0])
                    info[k] = num
            total_kb = info.get("MemTotal", 0)
            avail_kb = info.get("MemAvailable", info.get("MemFree", 0))
            if total_kb <= 0:
                return {"total_mb": None, "used_mb": None, "used_pct": None}
            used_kb = max(0, total_kb - avail_kb)
            return {
                "total_mb": round(total_kb / 1024.0, 1),
                "used_mb": round(used_kb / 1024.0, 1),
                "used_pct": round((used_kb / total_kb) * 100.0, 1),
            }
        except (OSError, ValueError):
            return {"total_mb": None, "used_mb": None, "used_pct": None}

    def _read_iface_info(self, iface: str) -> dict[str, Any] | None:
        if not iface:
            return None
        base = f"/sys/class/net/{iface}"
        if not os.path.isdir(base):
            return {"name": iface, "state": "missing", "speed_mbps": None, "mtu": None, "mac": None}

        def _read_str(p: str) -> str | None:
            try:
                with open(p, "r", encoding="utf-8") as f:
                    return f.read().strip()
            except OSError:
                return None

        state = _read_str(f"{base}/operstate") or "unknown"
        spd_raw = _read_str(f"{base}/speed")
        speed_mbps: int | None = None
        if spd_raw is not None:
            try:
                val = int(spd_raw)
                if val > 0:
                    speed_mbps = val
            except ValueError:
                pass
        mtu_raw = _read_str(f"{base}/mtu")
        mtu = int(mtu_raw) if (mtu_raw and mtu_raw.isdigit()) else None
        mac = _read_str(f"{base}/address")
        return {
            "name": iface,
            "state": state,
            "speed_mbps": speed_mbps,
            "mtu": mtu,
            "mac": mac,
        }

    def collect(self) -> dict[str, Any]:
        cpu_pct = self._read_cpu_pct()
        mem = self._read_mem_info()

        disk_total_gb: float | None = None
        disk_used_gb: float | None = None
        disk_used_pct: float | None = None
        try:
            target_dir = self.settings.data_dir if os.path.exists(self.settings.data_dir) else "."
            du = shutil.disk_usage(target_dir)
            if du.total > 0:
                disk_total_gb = round(du.total / (1024**3), 2)
                disk_used_gb = round(du.used / (1024**3), 2)
                disk_used_pct = round((du.used / du.total) * 100.0, 1)
        except OSError:
            pass

        db_size_mb: float | None = None
        try:
            if os.path.isfile(self.db.db_path):
                db_size_mb = round(os.path.getsize(self.db.db_path) / (1024**2), 2)
        except OSError:
            pass

        ifaces = []
        for name in [self.settings.interface_1, self.settings.interface_2]:
            if name and not any(x["name"] == name for x in ifaces if x):
                info = self._read_iface_info(name)
                if info:
                    ifaces.append(info)

        return {
            "cpu_pct": cpu_pct,
            "memory": mem,
            "disk": {
                "total_gb": disk_total_gb,
                "used_gb": disk_used_gb,
                "used_pct": disk_used_pct,
            },
            "db_size_mb": db_size_mb,
            "uptime_seconds": int(max(0.0, time.time() - self.start_ts)),
            "interfaces": ifaces,
            "docker": self.docker_monitor.status,
            "scanner": {
                "last_scan_ts": getattr(self.scanner, "last_scan_ts", 0),
                "last_duration_ms": getattr(self.scanner, "last_duration_ms", None),
                "scan_failures": getattr(self.scanner, "scan_failures", 0),
                "last_error": getattr(self.scanner, "last_error", ""),
                "last_count": getattr(self.scanner, "last_scan_count", 0),
            },
            "api_health": "ok",
        }
