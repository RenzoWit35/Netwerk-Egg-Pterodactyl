"""Double NAT, WAN-informatie en interactieve netwerkkaart-topologie."""

from __future__ import annotations

import asyncio
import ipaddress
import json
import logging
import os
import re
import subprocess
import time
import urllib.request
from typing import Any

from .config import Settings, get_interface_ipv4

logger = logging.getLogger("netscope.topology")


def is_cgnat(ip: str) -> bool:
    try:
        addr = ipaddress.IPv4Address(ip)
        return addr in ipaddress.IPv4Network("100.64.0.0/10")
    except ValueError:
        return False


def is_private_ipv4(ip: str) -> bool:
    try:
        addr = ipaddress.IPv4Address(ip)
        return addr.is_private
    except ValueError:
        return False


def _detect_default_gateway() -> str:
    try:
        proc = subprocess.run(
            ["ip", "-4", "route", "show", "default"],
            capture_output=True,
            text=True,
            timeout=2,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout:
            m = re.search(r"default\s+via\s+(\d+\.\d+\.\d+\.\d+)", proc.stdout)
            if m:
                return m.group(1)
    except (FileNotFoundError, subprocess.SubprocessError, OSError):
        pass
    return ""


def _ping_ms(target: str) -> float | None:
    if not target:
        return None
    try:
        proc = subprocess.run(
            ["ping", "-c", "1", "-W", "1", target],
            capture_output=True,
            text=True,
            timeout=2.5,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout:
            m = re.search(r"time[=<]\s*([\d.]+)\s*ms", proc.stdout)
            if m:
                return round(float(m.group(1)), 2)
            return 0.5
    except (FileNotFoundError, subprocess.SubprocessError, OSError, ValueError):
        pass
    return None


def _detect_second_hop_ip() -> str:
    """Gebruik TTL=2 ping naar 1.1.1.1 om de tweede NAT-gateway automatisch te spotten."""
    try:
        proc = subprocess.run(
            ["ping", "-c", "1", "-W", "1", "-t", "2", "1.1.1.1"],
            capture_output=True,
            text=True,
            timeout=2.5,
            check=False,
        )
        combined = (proc.stdout or "") + "\n" + (proc.stderr or "")
        m = re.search(r"From\s+(\d+\.\d+\.\d+\.\d+)\b", combined)
        if m:
            return m.group(1)
    except (FileNotFoundError, subprocess.SubprocessError, OSError):
        pass
    return ""


def _fetch_wan_metadata() -> dict[str, Any]:
    """Haal publiek IP en echte ISP/ASN-gegevens op (offline-safe, nooit verzonnen)."""
    try:
        req = urllib.request.Request("https://ipwho.is/", method="GET")
        with urllib.request.urlopen(req, timeout=3.5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            if data.get("success"):
                conn = data.get("connection") or {}
                return {
                    "public_ip": str(data.get("ip") or ""),
                    "isp": str(conn.get("isp") or conn.get("org") or ""),
                    "asn": f"AS{conn['asn']}" if conn.get("asn") else "",
                }
    except Exception:
        pass
    try:
        req = urllib.request.Request("https://api.ipify.org?format=json", method="GET")
        with urllib.request.urlopen(req, timeout=3.0) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return {"public_ip": str(data.get("ip") or ""), "isp": "", "asn": ""}
    except Exception:
        return {"public_ip": "", "isp": "", "asn": ""}


def _read_iface_mtu(iface: str) -> int | None:
    if not iface:
        return None
    try:
        with open(f"/sys/class/net/{iface}/mtu", "r", encoding="utf-8") as f:
            val = int(f.read().strip())
            return val
    except (OSError, ValueError):
        return None


def _detect_ipv6_status(iface: str) -> str:
    if not iface:
        return "unknown"
    try:
        proc = subprocess.run(
            ["ip", "-6", "-o", "addr", "show", "dev", iface, "scope", "global"],
            capture_output=True,
            text=True,
            timeout=2,
            check=False,
        )
        if proc.returncode == 0:
            return "active" if proc.stdout.strip() else "disabled_or_local"
    except (FileNotFoundError, subprocess.SubprocessError, OSError):
        pass
    return "unknown"


def _detect_vpn_interfaces() -> list[str]:
    vpns: list[str] = []
    try:
        for name in os.listdir("/sys/class/net"):
            if name.startswith(("wg", "tun", "tap", "tailscale")):
                vpns.append(name)
    except OSError:
        pass
    return sorted(vpns)


def classify_nat_mode(hop1_ip: str, hop2_ip: str) -> str:
    """Bepaal single_nat, double_nat, cgnat of unknown op basis van de eerste twee hops."""
    if hop2_ip and is_cgnat(hop2_ip):
        return "cgnat"
    if hop1_ip and hop2_ip and hop1_ip != hop2_ip and is_private_ipv4(hop1_ip) and is_private_ipv4(hop2_ip):
        return "double_nat"
    if hop1_ip and is_private_ipv4(hop1_ip):
        return "single_nat"
    return "unknown"


def run_speedtest_sync() -> dict[str, Any]:
    """Voer een korte echte Cloudflare download/upload-snelheidstest uit op gebruikersverzoek."""
    t_dl_start = time.perf_counter()
    dl_bytes = 0
    try:
        req = urllib.request.Request("https://speed.cloudflare.com/__down?bytes=5000000", method="GET")
        with urllib.request.urlopen(req, timeout=8.0) as resp:
            dl_bytes = len(resp.read())
    except Exception as exc:
        return {"error": str(exc), "download_mbps": None, "upload_mbps": None, "ts": int(time.time())}
    dl_sec = max(0.05, time.perf_counter() - t_dl_start)
    dl_mbps = round((dl_bytes * 8.0) / (dl_sec * 1e6), 2)

    ul_bytes = 2_000_000
    t_ul_start = time.perf_counter()
    ul_mbps: float | None = None
    try:
        payload = b"\x00" * ul_bytes
        req_up = urllib.request.Request("https://speed.cloudflare.com/__up", data=payload, method="POST")
        with urllib.request.urlopen(req_up, timeout=8.0) as resp:
            resp.read()
        ul_sec = max(0.05, time.perf_counter() - t_ul_start)
        ul_mbps = round((ul_bytes * 8.0) / (ul_sec * 1e6), 2)
    except Exception:
        ul_mbps = None

    return {
        "download_mbps": dl_mbps,
        "upload_mbps": ul_mbps,
        "ts": int(time.time()),
        "provider": "Cloudflare Speed Test",
        "error": "",
    }


class TopologyMonitor:
    """Onderhoudt het actuele Double NAT topologie-overzicht, WAN-info en interactieve netwerkgraaf."""

    def __init__(self, settings: Settings, alert_engine: Any = None) -> None:
        self.settings = settings
        self.alert_engine = alert_engine
        self.running = False
        self._public_ip = ""
        self._isp = ""
        self._asn = ""
        self._public_ip_ts = 0.0
        self.last_speedtest: dict[str, Any] | None = None
        self.data: dict[str, Any] = self._build_initial()

    def _build_initial(self) -> dict[str, Any]:
        return {
            "nat_mode": "double_nat" if self.settings.outer_gateway else "single_nat",
            "host_ip": "",
            "interface_1": self.settings.interface_1,
            "interface_2": self.settings.interface_2,
            "local_subnet": self.settings.local_subnet,
            "upstream_subnet": self.settings.upstream_subnet,
            "docker_subnet": self.settings.docker_subnet,
            "inner_gateway": self.settings.inner_gateway,
            "outer_gateway": self.settings.outer_gateway,
            "public_ip": "",
            "isp": "",
            "asn": "",
            "mtu": None,
            "ipv4_status": "unknown",
            "ipv6_status": "unknown",
            "vpn_interfaces": [],
            "dns_servers": list(self.settings.upstream_dns),
            "speedtest": None,
            "updated_at": 0,
            "hops": [],
        }

    def refresh_sync(self) -> dict[str, Any]:
        host_ip = get_interface_ipv4(self.settings.interface_1) or ""
        detected_hop1 = _detect_default_gateway()
        hop1_ip = detected_hop1 or self.settings.inner_gateway
        detected_hop2 = _detect_second_hop_ip()
        hop2_ip = detected_hop2 or self.settings.outer_gateway

        hop1_ms = _ping_ms(hop1_ip)
        hop2_ms = _ping_ms(hop2_ip) if hop2_ip and hop2_ip != hop1_ip else None
        inet_ms = _ping_ms("1.1.1.1")

        now_mono = time.monotonic()
        if not self._public_ip or (now_mono - self._public_ip_ts) > 900.0:
            meta = _fetch_wan_metadata()
            if meta["public_ip"]:
                self._public_ip = meta["public_ip"]
                self._isp = meta["isp"]
                self._asn = meta["asn"]
                self._public_ip_ts = now_mono

        effective_hop2 = hop2_ip if (detected_hop2 or (hop2_ms is not None)) else ""
        nat_mode = classify_nat_mode(hop1_ip, effective_hop2 or self.settings.outer_gateway)
        if nat_mode == "double_nat" and self.alert_engine and hop1_ip and hop2_ip:
            self.alert_engine.on_double_nat_detected(hop1_ip, hop2_ip)

        hops = [
            {
                "id": "host",
                "title": "Wings / NetScope Server",
                "ip": host_ip or "Host",
                "subnet": self.settings.local_subnet,
                "zone": "inner_lan",
                "latency_ms": 0.1,
                "reachable": True,
            },
            {
                "id": "hop1",
                "title": "Hop 1 — Eigen Router (LAN)",
                "ip": hop1_ip or "-",
                "subnet": self.settings.local_subnet,
                "zone": "inner_lan",
                "latency_ms": hop1_ms,
                "reachable": hop1_ms is not None,
            },
        ]
        if hop2_ip and hop2_ip != hop1_ip:
            hops.append(
                {
                    "id": "hop2",
                    "title": "Hop 2 — Modem / Upstream NAT",
                    "ip": hop2_ip,
                    "subnet": self.settings.upstream_subnet,
                    "zone": "outer_nat",
                    "latency_ms": hop2_ms,
                    "reachable": hop2_ms is not None,
                }
            )
        hops.append(
            {
                "id": "internet",
                "title": "Internet / Publiek WAN",
                "ip": self._public_ip or "1.1.1.1",
                "subnet": "WAN",
                "zone": "external",
                "latency_ms": inet_ms,
                "reachable": inet_ms is not None,
            }
        )

        self.data = {
            "nat_mode": nat_mode,
            "host_ip": host_ip,
            "interface_1": self.settings.interface_1,
            "interface_2": self.settings.interface_2,
            "local_subnet": self.settings.local_subnet,
            "upstream_subnet": self.settings.upstream_subnet,
            "docker_subnet": self.settings.docker_subnet,
            "inner_gateway": hop1_ip,
            "outer_gateway": hop2_ip,
            "public_ip": self._public_ip,
            "isp": self._isp,
            "asn": self._asn,
            "mtu": _read_iface_mtu(self.settings.interface_1),
            "ipv4_status": "active" if host_ip else "unknown",
            "ipv6_status": _detect_ipv6_status(self.settings.interface_1),
            "vpn_interfaces": _detect_vpn_interfaces(),
            "dns_servers": list(self.settings.upstream_dns),
            "speedtest": self.last_speedtest,
            "updated_at": int(time.time()),
            "hops": hops,
        }
        return self.data

    async def refresh(self) -> dict[str, Any]:
        return await asyncio.to_thread(self.refresh_sync)

    async def run(self) -> None:
        self.running = True
        while self.running:
            try:
                await self.refresh()
            except Exception as exc:
                logger.debug("TopologyMonitor fout: %s", exc)
            await asyncio.sleep(300)

    def stop(self) -> None:
        self.running = False
