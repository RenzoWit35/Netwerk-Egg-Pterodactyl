"""Double NAT & netwerk-topologiedetectie (Hop 1 router, Hop 2 modem, publiek WAN-IP)."""

from __future__ import annotations

import asyncio
import ipaddress
import json
import logging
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


def _fetch_public_ip() -> str:
    try:
        req = urllib.request.Request("https://api.ipify.org?format=json", method="GET")
        with urllib.request.urlopen(req, timeout=3.0) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return str(data.get("ip") or "")
    except Exception:
        return ""


def classify_nat_mode(hop1_ip: str, hop2_ip: str) -> str:
    """Bepaal single_nat, double_nat, cgnat of unknown op basis van de eerste twee hops."""
    if hop2_ip and is_cgnat(hop2_ip):
        return "cgnat"
    if hop1_ip and hop2_ip and hop1_ip != hop2_ip and is_private_ipv4(hop1_ip) and is_private_ipv4(hop2_ip):
        return "double_nat"
    if hop1_ip and is_private_ipv4(hop1_ip):
        return "single_nat"
    return "unknown"


class TopologyMonitor:
    """Onderhoudt het actuele Double NAT topologie-overzicht."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.running = False
        self._public_ip = ""
        self._public_ip_ts = 0.0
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
            pip = _fetch_public_ip()
            if pip:
                self._public_ip = pip
                self._public_ip_ts = now_mono

        # Als hop2 via config opgegeven is maar niet reageerde én geen private hop2 ontdekt is via TTL=2
        effective_hop2 = hop2_ip if (detected_hop2 or (hop2_ms is not None)) else ""
        nat_mode = classify_nat_mode(hop1_ip, effective_hop2 or self.settings.outer_gateway)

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
