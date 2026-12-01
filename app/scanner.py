"""Multi-subnet apparaatscanner voor Double NAT (Lokaal LAN, Upstream Modem & Docker)."""

from __future__ import annotations

import asyncio
import ipaddress
import logging
import re
import socket
import struct
import subprocess
import time
from typing import Any

from .bandwidth import DockerMonitor
from .config import Settings, classify_subnet
from .database import Database
from .oui_vendors import infer_device_type, lookup_vendor, normalize_mac

logger = logging.getLogger("netscope.scanner")


def _build_ptr_query(ip_str: str) -> bytes | None:
    try:
        addr = ipaddress.IPv4Address(ip_str)
    except ValueError:
        return None
    rev = ".".join(reversed(str(addr).split("."))) + ".in-addr.arpa"
    txid = struct.pack("!H", int(time.time() * 1000) & 0xFFFF)
    header = txid + b"\x01\x00\x00\x01\x00\x00\x00\x00\x00\x00"
    qname = b"".join(bytes([len(p)]) + p.encode("ascii") for p in rev.split(".")) + b"\x00"
    return header + qname + struct.pack("!HH", 12, 1)


def _decode_dns_name_simple(data: bytes, pos: int) -> str:
    labels: list[str] = []
    seen: set[int] = set()
    while pos < len(data):
        if pos in seen:
            break
        seen.add(pos)
        ln = data[pos]
        if ln == 0:
            break
        if (ln & 0xC0) == 0xC0:
            if pos + 1 >= len(data):
                break
            pos = ((ln & 0x3F) << 8) | data[pos + 1]
            continue
        pos += 1
        if pos + ln > len(data):
            break
        labels.append(data[pos : pos + ln].decode("utf-8", errors="replace"))
        pos += ln
    return ".".join(labels).rstrip(".")


def _reverse_dns_via_gateway(ip_str: str, gateway_ip: str) -> str:
    if not gateway_ip:
        return ""
    pkt = _build_ptr_query(ip_str)
    if pkt is None:
        return ""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.settimeout(0.4)
    try:
        sock.sendto(pkt, (gateway_ip, 53))
        resp, _ = sock.recvfrom(1024)
        if len(resp) < 12:
            return ""
        ancount = struct.unpack("!H", resp[6:8])[0]
        if ancount == 0:
            return ""
        # Skip question
        pos = 12
        while pos < len(resp) and resp[pos] != 0:
            if (resp[pos] & 0xC0) == 0xC0:
                pos += 2
                break
            pos += 1 + resp[pos]
        else:
            pos += 1
        pos += 4
        if pos + 12 > len(resp):
            return ""
        # Skip answer name
        if (resp[pos] & 0xC0) == 0xC0:
            pos += 2
        else:
            while pos < len(resp) and resp[pos] != 0:
                pos += 1 + resp[pos]
            pos += 1
        if pos + 10 > len(resp):
            return ""
        rtype, _rclass, _ttl, rdlen = struct.unpack("!HHIH", resp[pos : pos + 10])
        pos += 10
        if rtype == 12 and pos + rdlen <= len(resp):
            return _decode_dns_name_simple(resp, pos)
        return ""
    except OSError:
        return ""
    finally:
        sock.close()


class NetworkScanner:
    """Scant Lokaal LAN (ARP), Upstream Modem NAT (routed nmap) en Docker containers."""

    def __init__(
        self,
        settings: Settings,
        db: Database,
        docker_monitor: DockerMonitor | None = None,
    ) -> None:
        self.settings = settings
        self.db = db
        self.docker_monitor = docker_monitor
        self.running = False
        self.last_scan_ts = 0
        self.last_scan_count = 0
        self._scanning_lock = asyncio.Lock()

    def _read_proc_arp(self) -> list[dict[str, str]]:
        entries: list[dict[str, str]] = []
        try:
            with open("/proc/net/arp", "r", encoding="utf-8") as f:
                lines = f.read().splitlines()[1:]
            for line in lines:
                parts = line.split()
                if len(parts) < 6:
                    continue
                ip, _hw, flags, mac, _mask, dev = parts[:6]
                if flags == "0x0" or mac == "00:00:00:00:00:00":
                    continue
                entries.append({"ip": ip, "mac": normalize_mac(mac), "interface": dev, "vendor": ""})
        except OSError:
            pass
        return entries

    def _run_arp_scan(self, iface: str) -> list[dict[str, str]]:
        if not iface:
            return []
        entries: list[dict[str, str]] = []
        try:
            proc = subprocess.run(
                ["arp-scan", f"--interface={iface}", "--localnet", "-q", "-x"],
                capture_output=True,
                text=True,
                timeout=12,
                check=False,
            )
            if proc.returncode == 0 and proc.stdout:
                for line in proc.stdout.splitlines():
                    parts = line.split("\t")
                    if len(parts) >= 2:
                        ip = parts[0].strip()
                        mac = normalize_mac(parts[1].strip())
                        vendor = parts[2].strip() if len(parts) >= 3 else ""
                        if ip:
                            entries.append({"ip": ip, "mac": mac, "interface": iface, "vendor": vendor})
        except (FileNotFoundError, subprocess.SubprocessError, OSError):
            pass
        return entries

    def _run_nmap_subnet(self, subnet: str) -> list[dict[str, str]]:
        if not subnet:
            return []
        entries: list[dict[str, str]] = []
        for cidr in [s.strip() for s in subnet.split(",") if s.strip()]:
            try:
                net = ipaddress.ip_network(cidr, strict=False)
                if net.num_addresses > 1024:
                    continue
                proc = subprocess.run(
                    ["nmap", "-sn", "-n", "--max-retries", "1", "--host-timeout", "400ms", str(net)],
                    capture_output=True,
                    text=True,
                    timeout=25,
                    check=False,
                )
                if proc.returncode != 0 or not proc.stdout:
                    continue
                current_ip = ""
                for line in proc.stdout.splitlines():
                    m_ip = re.search(r"Nmap scan report for\s+(?:.*\()?(\d+\.\d+\.\d+\.\d+)\)?", line)
                    if m_ip:
                        if current_ip:
                            entries.append({"ip": current_ip, "mac": "", "interface": self.settings.interface_1, "vendor": ""})
                        current_ip = m_ip.group(1)
                        continue
                    m_mac = re.search(r"MAC Address:\s+([0-9A-Fa-f:]{17})\s*(?:\(([^)]+)\))?", line)
                    if m_mac and current_ip:
                        entries.append(
                            {
                                "ip": current_ip,
                                "mac": normalize_mac(m_mac.group(1)),
                                "interface": self.settings.interface_1,
                                "vendor": (m_mac.group(2) or "").strip(),
                            }
                        )
                        current_ip = ""
                if current_ip:
                    entries.append({"ip": current_ip, "mac": "", "interface": self.settings.interface_1, "vendor": ""})
            except (ValueError, FileNotFoundError, subprocess.SubprocessError, OSError):
                continue
        return entries

    def scan_once_sync(self) -> int:
        discovered: dict[str, dict[str, str]] = {}

        for row in self._read_proc_arp():
            discovered[row["ip"]] = row

        arp_rows = self._run_arp_scan(self.settings.interface_1)
        for row in arp_rows:
            discovered[row["ip"]] = row

        # Fallback: als arp-scan niet werkte op LOCAL_SUBNET, gebruik snelle nmap
        if not arp_rows and self.settings.local_subnet:
            for row in self._run_nmap_subnet(self.settings.local_subnet):
                discovered.setdefault(row["ip"], row)

        # Scan upstream modem-subnet (Double NAT hop 2) via routed ICMP/TCP ping
        if self.settings.upstream_subnet and self.settings.upstream_subnet != self.settings.local_subnet:
            for row in self._run_nmap_subnet(self.settings.upstream_subnet):
                discovered.setdefault(row["ip"], row)

        # Voeg bekende gateways altijd toe als ankerpunten voor de UI
        for gw_ip in (self.settings.inner_gateway, self.settings.outer_gateway):
            if gw_ip and gw_ip not in discovered:
                discovered.setdefault(
                    gw_ip,
                    {"ip": gw_ip, "mac": "", "interface": self.settings.interface_1, "vendor": ""},
                )

        # Verrijk en sla alle gevonden apparaten op
        now = int(time.time())
        for ip, info in discovered.items():
            zone, zlabel = classify_subnet(ip, self.settings)
            mac = info.get("mac", "")
            vendor = info.get("vendor") or lookup_vendor(mac)
            if vendor.lower() in ("unknown", "(unknown)"):
                vendor = lookup_vendor(mac)

            hostname = ""
            if zone == "inner_lan":
                hostname = _reverse_dns_via_gateway(ip, self.settings.inner_gateway)
            elif zone == "outer_nat":
                hostname = _reverse_dns_via_gateway(ip, self.settings.outer_gateway)

            if not hostname and ip == self.settings.inner_gateway:
                hostname = "Lokale Router (Gateway)"
            elif not hostname and ip == self.settings.outer_gateway:
                hostname = "Modem / ISP Router"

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
                mac=mac,
                hostname=hostname,
                vendor=vendor,
                device_type=dtype,
                subnet_zone=zone,
                subnet_label=zlabel,
                interface=info.get("interface", ""),
                is_online=1,
                now=now,
            )

        # Voeg Docker / Pterodactyl containers ook als apparaten toe
        if self.docker_monitor and self.docker_monitor.containers:
            for c in self.docker_monitor.containers:
                cip = c.get("ip")
                if not cip:
                    continue
                zone, zlabel = classify_subnet(cip, self.settings)
                self.db.upsert_device(
                    ip=cip,
                    mac=normalize_mac(c.get("mac")),
                    hostname=c.get("name", ""),
                    vendor="Pterodactyl Container" if c.get("is_pterodactyl") else "Docker Container",
                    device_type="docker",
                    subnet_zone=zone,
                    subnet_label=zlabel,
                    interface=self.settings.interface_2 or "docker0",
                    is_online=1,
                    now=now,
                )

        self.db.mark_stale_offline(cutoff_seconds=600)
        self.last_scan_ts = now
        self.last_scan_count = len(discovered)
        return len(discovered)

    async def scan_now(self) -> int:
        async with self._scanning_lock:
            return await asyncio.to_thread(self.scan_once_sync)

    async def run(self) -> None:
        self.running = True
        while self.running:
            try:
                await self.scan_now()
            except Exception as exc:
                logger.debug("NetworkScanner fout: %s", exc)
            await asyncio.sleep(90)

    def stop(self) -> None:
        self.running = False
