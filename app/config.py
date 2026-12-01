"""Configuratie en subnet-classificatie voor NetScope (inclusief Double NAT)."""

from __future__ import annotations

import ipaddress
import os
import re
import socket
import subprocess
from dataclasses import dataclass, field


def _parse_bool(val: str | None, default: bool = False) -> bool:
    if val is None or val.strip() == "":
        return default
    return val.strip().lower() in {"1", "true", "yes", "ja", "on", "y"}


def _parse_int(val: str | None, default: int) -> int:
    if val is None or val.strip() == "":
        return default
    try:
        return int(val.strip())
    except ValueError:
        return default


def _parse_csv(val: str | None, default: list[str]) -> list[str]:
    if val is None or val.strip() == "":
        return list(default)
    items = [item.strip() for item in val.split(",") if item.strip()]
    return items or list(default)


def _parse_networks(spec: str) -> list[ipaddress._BaseNetwork]:
    nets: list[ipaddress._BaseNetwork] = []
    for part in (spec or "").split(","):
        part = part.strip()
        if not part:
            continue
        try:
            nets.append(ipaddress.ip_network(part, strict=False))
        except ValueError:
            continue
    return nets


@dataclass
class Settings:
    """Applicatie-instellingen geladen uit environment variables."""

    web_port: int = 3001
    data_dir: str = "/data"
    interface_1: str = "enp2s0"
    interface_2: str = "pterodactyl0"
    local_subnet: str = "192.168.50.0/24"
    upstream_subnet: str = "192.168.178.0/24"
    docker_subnet: str = "172.18.0.0/16"
    inner_gateway: str = "192.168.50.1"
    outer_gateway: str = "192.168.178.1"
    enable_dns_monitor: bool = True
    dns_bind_ip: str = "auto"
    dns_port: int = 53
    upstream_dns: list[str] = field(default_factory=lambda: ["1.1.1.1", "9.9.9.9"])
    monitor_docker: bool = True
    adguard_url: str = ""
    adguard_auth: str = ""
    retention_days: int = 30
    default_lang: str = "nl"
    demo_mode: bool = False

    # Vooraf geparste netwerken voor snelle IP-classificatie
    _local_nets: list[ipaddress._BaseNetwork] = field(default_factory=list, repr=False)
    _upstream_nets: list[ipaddress._BaseNetwork] = field(default_factory=list, repr=False)
    _docker_nets: list[ipaddress._BaseNetwork] = field(default_factory=list, repr=False)

    def __post_init__(self) -> None:
        self._local_nets = _parse_networks(self.local_subnet)
        self._upstream_nets = _parse_networks(self.upstream_subnet)
        self._docker_nets = _parse_networks(self.docker_subnet)
        if self.default_lang not in {"nl", "en"}:
            self.default_lang = "nl"


def load_settings() -> Settings:
    """Laad configuratie vanuit omgevingsvariabelen."""
    return Settings(
        web_port=_parse_int(os.getenv("WEB_PORT"), 3001),
        data_dir=os.getenv("DATA_DIR", "/data").strip() or "/data",
        interface_1=os.getenv("INTERFACE_1", "enp2s0").strip() or "enp2s0",
        interface_2=os.getenv("INTERFACE_2", "pterodactyl0").strip(),
        local_subnet=os.getenv("LOCAL_SUBNET", "192.168.50.0/24").strip(),
        upstream_subnet=os.getenv("UPSTREAM_SUBNET", "192.168.178.0/24").strip(),
        docker_subnet=os.getenv("DOCKER_SUBNET", "172.18.0.0/16").strip(),
        inner_gateway=os.getenv("INNER_GATEWAY", "192.168.50.1").strip(),
        outer_gateway=os.getenv("OUTER_GATEWAY", "192.168.178.1").strip(),
        enable_dns_monitor=_parse_bool(os.getenv("ENABLE_DNS_MONITOR"), True),
        dns_bind_ip=os.getenv("DNS_BIND_IP", "auto").strip() or "auto",
        dns_port=_parse_int(os.getenv("DNS_PORT"), 53),
        upstream_dns=_parse_csv(os.getenv("UPSTREAM_DNS"), ["1.1.1.1", "9.9.9.9"]),
        monitor_docker=_parse_bool(os.getenv("MONITOR_DOCKER"), True),
        adguard_url=os.getenv("ADGUARD_URL", "").strip().rstrip("/"),
        adguard_auth=os.getenv("ADGUARD_AUTH", "").strip(),
        retention_days=max(1, _parse_int(os.getenv("RETENTION_DAYS"), 30)),
        default_lang=(os.getenv("DEFAULT_LANG", "nl").strip().lower() or "nl"),
        demo_mode=_parse_bool(os.getenv("DEMO_MODE"), False),
    )


def classify_subnet(ip: str, settings: Settings) -> tuple[str, str]:
    """Classificeer een IP-adres naar zijn Double NAT-zone en leesbaar label."""
    if not ip:
        return ("external", "Internet")
    # Strip eventuele IPv6 zone-index (bijv. fe80::1%eth0)
    clean_ip = ip.split("%", 1)[0].strip()
    try:
        addr = ipaddress.ip_address(clean_ip)
    except ValueError:
        return ("external", "Internet")

    for net in settings._local_nets:
        if addr.version == net.version and addr in net:
            return ("inner_lan", "Lokaal LAN")

    for net in settings._upstream_nets:
        if addr.version == net.version and addr in net:
            return ("outer_nat", "Modem NAT")

    for net in settings._docker_nets:
        if addr.version == net.version and addr in net:
            return ("docker", "Docker")

    if addr.is_link_local or addr.is_multicast or addr.is_loopback:
        return ("link_local", "Link-Local")

    # Standaard Docker bridge 172.17.0.0/16 ook als docker herkennen als het niet in andere zones valt
    if isinstance(addr, ipaddress.IPv4Address):
        default_docker = ipaddress.IPv4Network("172.17.0.0/16")
        if addr in default_docker:
            return ("docker", "Docker")

    return ("external", "Internet")


def get_interface_ipv4(iface: str) -> str | None:
    """Bepaal het primaire IPv4-adres van een netwerkinterface op de host."""
    if not iface:
        return None

    # 1. Probeer `ip -4 -o addr show dev <iface>` op Linux
    try:
        proc = subprocess.run(
            ["ip", "-4", "-o", "addr", "show", "dev", iface],
            capture_output=True,
            text=True,
            timeout=2,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout:
            match = re.search(r"\binet\s+(\d+\.\d+\.\d+\.\d+)/\d+", proc.stdout)
            if match:
                return match.group(1)
    except (FileNotFoundError, subprocess.SubprocessError, OSError):
        pass

    # 2. Probeer Linux SIOCGIFADDR ioctl
    try:
        import fcntl
        import struct

        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            ifreq = struct.pack("256s", iface.encode("utf-8")[:15])
            res = fcntl.ioctl(sock.fileno(), 0x8915, ifreq)  # SIOCGIFADDR
            return socket.inet_ntoa(res[20:24])
        finally:
            sock.close()
    except Exception:
        return None


def resolve_dns_bind_ip(settings: Settings) -> str | None:
    """Bepaal het exacte IP waarop de ingebouwde DNS-monitor moet luisteren."""
    if not settings.enable_dns_monitor:
        return None
    bind = (settings.dns_bind_ip or "auto").strip()
    if bind.lower() != "auto":
        return bind
    return get_interface_ipv4(settings.interface_1)
