"""Realistische Double NAT demo-dataset voor lokaal testen zonder live capture (DEMO_MODE=true)."""

from __future__ import annotations

import math
import time
from typing import Any

from .app_catalog import identify_app
from .database import Database


def seed_demo_data(db: Database) -> None:
    """Vul de database met representatieve apparaten, apps en bandbreedte-samples."""
    existing = db.get_devices()
    if existing:
        return

    now = int(time.time())
    demo_devices = [
        ("192.168.50.1", "F0:2F:74:AA:10:01", "gt-ax6000-7960", "ASUS", "router", "inner_lan", "Lokaal LAN", "enp2s0"),
        ("192.168.50.49", "00:E0:4C:68:12:49", "rw-server", "Realtek", "server", "inner_lan", "Lokaal LAN", "enp2s0"),
        ("192.168.50.101", "D4:5D:64:11:22:33", "Renzo-Gaming-PC", "ASUS", "desktop", "inner_lan", "Lokaal LAN", "enp2s0"),
        ("192.168.50.108", "A4:83:E7:44:55:66", "iPhone-van-Renzo", "Apple", "phone", "inner_lan", "Lokaal LAN", "enp2s0"),
        ("192.168.50.120", "18:22:7E:77:88:99", "Samsung-QLED-TV", "Samsung", "tv", "inner_lan", "Lokaal LAN", "enp2s0"),
        ("192.168.50.135", "28:0D:FC:12:34:56", "PlayStation-5", "Sony PlayStation", "console", "inner_lan", "Lokaal LAN", "enp2s0"),
        ("192.168.50.142", "00:17:88:99:00:11", "Philips-Hue-Bridge", "Philips Hue", "iot", "inner_lan", "Lokaal LAN", "enp2s0"),
        ("192.168.178.1", "90:5C:44:33:44:55", "Ziggo-ConnectBox", "Compal / Ziggo Modem", "modem", "outer_nat", "Modem NAT", "enp2s0"),
        ("192.168.178.184", "68:05:CA:55:66:77", "Modem-Gast-Laptop", "Intel", "desktop", "outer_nat", "Modem NAT", "enp2s0"),
        ("172.18.0.2", "02:42:AC:12:00:02", "mc-survival-01", "Pterodactyl Container", "docker", "docker", "Docker", "pterodactyl0"),
        ("172.18.0.3", "02:42:AC:12:00:03", "discord-music-bot", "Pterodactyl Container", "docker", "docker", "Docker", "pterodactyl0"),
    ]
    for ip, mac, host, vendor, dtype, zone, zlabel, iface in demo_devices:
        db.upsert_device(
            ip=ip,
            mac=mac,
            hostname=host,
            vendor=vendor,
            device_type=dtype,
            subnet_zone=zone,
            subnet_label=zlabel,
            interface=iface,
            is_online=1,
            now=now - 10,
        )

    demo_streams = [
        ("192.168.50.101", "www.youtube.com", 443, "TLS", 4_800_000, "inner_lan", "Lokaal LAN", "sniffer:enp2s0", 14),
        ("192.168.50.101", "discord.com", 443, "TLS", 620_000, "inner_lan", "Lokaal LAN", "dns", 12),
        ("192.168.50.101", "store.steampowered.com", 443, "TLS", 12_400_000, "inner_lan", "Lokaal LAN", "sniffer:enp2s0", 9),
        ("192.168.50.101", "chatgpt.com", 443, "TLS", 340_000, "inner_lan", "Lokaal LAN", "dns", 5),
        ("192.168.50.101", "github.com", 443, "TLS", 520_000, "inner_lan", "Lokaal LAN", "dns", 4),
        ("192.168.50.108", "web.whatsapp.com", 443, "TLS", 185_000, "inner_lan", "Lokaal LAN", "dns", 11),
        ("192.168.50.108", "api.tiktokv.com", 443, "TLS", 3_100_000, "inner_lan", "Lokaal LAN", "dns", 10),
        ("192.168.50.108", "i.instagram.com", 443, "TLS", 1_900_000, "inner_lan", "Lokaal LAN", "dns", 8),
        ("192.168.50.108", "open.spotify.com", 443, "TLS", 940_000, "inner_lan", "Lokaal LAN", "dns", 7),
        ("192.168.50.120", "ichnaea.netflix.com", 443, "TLS", 18_500_000, "inner_lan", "Lokaal LAN", "dns", 13),
        ("192.168.50.120", "www.videoland.com", 443, "TLS", 6_200_000, "inner_lan", "Lokaal LAN", "dns", 6),
        ("192.168.50.120", "www.ziggogo.tv", 443, "TLS", 4_100_000, "inner_lan", "Lokaal LAN", "dns", 4),
        ("192.168.50.135", "gs2.ww.prod.dl.playstation.net", 443, "TLS", 9_400_000, "inner_lan", "Lokaal LAN", "dns", 8),
        ("192.168.50.135", "www.twitch.tv", 443, "TLS", 2_700_000, "inner_lan", "Lokaal LAN", "dns", 5),
        ("192.168.50.142", "api.meethue.com", 443, "TLS", 42_000, "inner_lan", "Lokaal LAN", "dns", 4),
        ("192.168.178.184", "npostart.nl", 443, "TLS", 3_800_000, "outer_nat", "Modem NAT", "sniffer:enp2s0", 6),
        ("192.168.178.184", "doubleclick.net", 443, "TLS", 12_000, "outer_nat", "Modem NAT", "dns", 5),
        ("172.18.0.2", "sessionserver.mojang.com", 443, "TLS", 280_000, "docker", "Docker", "sniffer:pterodactyl0", 9),
        ("172.18.0.3", "gateway.discord.gg", 443, "TLS", 160_000, "docker", "Docker", "sniffer:pterodactyl0", 7),
        ("192.168.50.120", "", 1900, "samsungsdp", 1_400, "inner_lan", "Lokaal LAN", "sniffer:enp2s0", 22),
        ("192.168.50.108", "iphone.local", 5353, "mdns", 680, "inner_lan", "Lokaal LAN", "sniffer:enp2s0", 16),
    ]

    events: list[dict[str, Any]] = []
    for src_ip, dom, port, proto, bsize, zone, zlabel, source, repeat in demo_streams:
        app = identify_app(domain=dom or None, dst_port=port, proto=proto)
        for i in range(repeat):
            events.append(
                {
                    "ts": now - (i * 95),
                    "src_ip": src_ip,
                    "dst_ip": "104.16.132.229",
                    "dst_port": port,
                    "proto": proto,
                    "domain": dom,
                    "app_id": app["id"],
                    "app_name": app["name"],
                    "category": app["category"],
                    "is_noise": app["is_noise"],
                    "bytes": bsize // repeat,
                    "source": source,
                    "subnet_zone": zone,
                    "subnet_label": zlabel,
                }
            )
    db.record_events_batch(events)

    # 45 minuten bandbreedte-historie
    for step in range(90):
        ts = now - ((90 - step) * 30)
        wave = math.sin(step / 6.0)
        rx_bps = round(18_500_000 + wave * 9_200_000 + (step % 5) * 1_100_000, 1)
        tx_bps = round(3_400_000 + math.cos(step / 5.0) * 1_600_000, 1)
        db.record_bandwidth(ts, "all", rx_bps, tx_bps)
        db.record_bandwidth(ts, "enp2s0", rx_bps, tx_bps)
        db.record_bandwidth(ts, "pterodactyl0", round(tx_bps * 0.45, 1), round(rx_bps * 0.12, 1))


def get_demo_containers() -> list[dict[str, Any]]:
    return [
        {
            "id": "a1b2c3d4e5f6",
            "name": "mc-survival-01",
            "image": "ghcr.io/pterodactyl/yolks:java_21",
            "state": "running",
            "status": "Up 4 days",
            "ip": "172.18.0.2",
            "mac": "02:42:AC:12:00:02",
            "networks": ["pterodactyl0"],
            "is_pterodactyl": True,
            "rx_bytes": 1_840_220_000,
            "tx_bytes": 4_120_900_000,
            "rx_bps": 1_450_000.0,
            "tx_bps": 3_820_000.0,
            "mem_mb": 3420.5,
        },
        {
            "id": "f6e5d4c3b2a1",
            "name": "discord-music-bot",
            "image": "ghcr.io/pterodactyl/yolks:nodejs_20",
            "state": "running",
            "status": "Up 12 days",
            "ip": "172.18.0.3",
            "mac": "02:42:AC:12:00:03",
            "networks": ["pterodactyl0"],
            "is_pterodactyl": True,
            "rx_bytes": 490_100_000,
            "tx_bytes": 310_400_000,
            "rx_bps": 380_000.0,
            "tx_bps": 240_000.0,
            "mem_mb": 284.2,
        },
    ]


def get_demo_topology() -> dict[str, Any]:
    return {
        "nat_mode": "double_nat",
        "host_ip": "192.168.50.49",
        "interface_1": "enp2s0",
        "interface_2": "pterodactyl0",
        "local_subnet": "192.168.50.0/24",
        "upstream_subnet": "192.168.178.0/24",
        "docker_subnet": "172.18.0.0/16",
        "inner_gateway": "192.168.50.1",
        "outer_gateway": "192.168.178.1",
        "public_ip": "84.105.42.19 (Demo)",
        "updated_at": int(time.time()),
        "hops": [
            {
                "id": "host",
                "title": "Wings / NetScope Server",
                "ip": "192.168.50.49",
                "subnet": "192.168.50.0/24",
                "zone": "inner_lan",
                "latency_ms": 0.1,
                "reachable": True,
            },
            {
                "id": "hop1",
                "title": "Hop 1 — Eigen Router (ASUS GT-AX6000)",
                "ip": "192.168.50.1",
                "subnet": "192.168.50.0/24",
                "zone": "inner_lan",
                "latency_ms": 0.6,
                "reachable": True,
            },
            {
                "id": "hop2",
                "title": "Hop 2 — Modem / Upstream NAT (Ziggo)",
                "ip": "192.168.178.1",
                "subnet": "192.168.178.0/24",
                "zone": "outer_nat",
                "latency_ms": 2.1,
                "reachable": True,
            },
            {
                "id": "internet",
                "title": "Internet / Publiek WAN",
                "ip": "84.105.42.19 (Demo)",
                "subnet": "WAN",
                "zone": "external",
                "latency_ms": 11.4,
                "reachable": True,
            },
        ],
    }
