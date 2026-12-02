"""Realistische Double NAT demo-dataset voor lokaal testen zonder live capture (DEMO_MODE=true)."""

from __future__ import annotations

import math
import time
from typing import Any

from .app_catalog import identify_app
from .database import Database


def seed_demo_data(db: Database) -> None:
    """Vul de database met representatieve apparaten, apps, DNS-queries, health en meldingen."""
    existing = db.get_devices()
    if existing:
        return

    now = int(time.time())
    demo_devices = [
        ("192.168.50.1", "F0:2F:74:AA:10:01", "gt-ax6000-7960", "ASUS", "router", "inner_lan", "Lokaal LAN", "enp2s0", 1, "wired"),
        ("192.168.50.49", "00:E0:4C:68:12:49", "rw-server", "Realtek", "server", "inner_lan", "Lokaal LAN", "enp2s0", 1, "wired"),
        ("192.168.50.101", "D4:5D:64:11:22:33", "Renzo-Gaming-PC", "ASUS", "desktop", "inner_lan", "Lokaal LAN", "enp2s0", 1, "wired"),
        ("192.168.50.108", "A4:83:E7:44:55:66", "iPhone-van-Renzo", "Apple", "phone", "inner_lan", "Lokaal LAN", "enp2s0", 1, "wireless"),
        ("192.168.50.120", "18:22:7E:77:88:99", "Samsung-QLED-TV", "Samsung", "tv", "inner_lan", "Lokaal LAN", "enp2s0", 1, "wireless"),
        ("192.168.50.135", "28:0D:FC:12:34:56", "PlayStation-5", "Sony PlayStation", "console", "inner_lan", "Lokaal LAN", "enp2s0", 1, "wired"),
        ("192.168.50.142", "00:17:88:99:00:11", "Philips-Hue-Bridge", "Philips Hue", "iot", "inner_lan", "Lokaal LAN", "enp2s0", 1, "wired"),
        ("192.168.50.167", "1C:53:F9:19:AD:FF", "Google-Nest-Hub", "Google", "iot", "inner_lan", "Lokaal LAN", "enp2s0", 0, "wireless"),
        ("192.168.178.1", "90:5C:44:33:44:55", "Ziggo-ConnectBox", "Compal / Ziggo Modem", "modem", "outer_nat", "Modem NAT", "enp2s0", 1, "wired"),
        ("192.168.178.184", "68:05:CA:55:66:77", "Modem-Gast-Laptop", "Intel", "desktop", "outer_nat", "Modem NAT", "enp2s0", 1, "wireless"),
        ("172.18.0.2", "02:42:AC:12:00:02", "mc-survival-01", "Pterodactyl Container", "docker", "docker", "Docker", "pterodactyl0", 1, "docker"),
        ("172.18.0.3", "02:42:AC:12:00:03", "discord-music-bot", "Pterodactyl Container", "docker", "docker", "Docker", "pterodactyl0", 1, "docker"),
    ]
    for ip, mac, host, vendor, dtype, zone, zlabel, iface, online, ctype in demo_devices:
        db.upsert_device(
            ip=ip,
            mac=mac,
            hostname=host,
            vendor=vendor,
            device_type=dtype,
            subnet_zone=zone,
            subnet_label=zlabel,
            interface=iface,
            is_online=online,
            now=now - (450 if online == 0 else 10),
            connection_type=ctype,
        )
    db.mark_stale_offline(cutoff_seconds=1200, recent_seconds=300)

    demo_streams = [
        ("192.168.50.101", "www.youtube.com", 443, "TLS", 4_800_000, "in", "inner_lan", "Lokaal LAN", "sniffer:enp2s0", 14),
        ("192.168.50.101", "discord.com", 443, "TLS", 620_000, "out", "inner_lan", "Lokaal LAN", "dns", 12),
        ("192.168.50.101", "store.steampowered.com", 443, "TLS", 12_400_000, "in", "inner_lan", "Lokaal LAN", "sniffer:enp2s0", 9),
        ("192.168.50.101", "chatgpt.com", 443, "TLS", 340_000, "out", "inner_lan", "Lokaal LAN", "dns", 5),
        ("192.168.50.101", "github.com", 443, "TLS", 520_000, "out", "inner_lan", "Lokaal LAN", "dns", 4),
        ("192.168.50.108", "web.whatsapp.com", 443, "TLS", 185_000, "out", "inner_lan", "Lokaal LAN", "dns", 11),
        ("192.168.50.108", "api.tiktokv.com", 443, "TLS", 3_100_000, "in", "inner_lan", "Lokaal LAN", "dns", 10),
        ("192.168.50.108", "i.instagram.com", 443, "TLS", 1_900_000, "in", "inner_lan", "Lokaal LAN", "dns", 8),
        ("192.168.50.108", "open.spotify.com", 443, "TLS", 940_000, "in", "inner_lan", "Lokaal LAN", "dns", 7),
        ("192.168.50.120", "ichnaea.netflix.com", 443, "TLS", 18_500_000, "in", "inner_lan", "Lokaal LAN", "dns", 13),
        ("192.168.50.120", "www.videoland.com", 443, "TLS", 6_200_000, "in", "inner_lan", "Lokaal LAN", "dns", 6),
        ("192.168.50.120", "www.ziggogo.tv", 443, "TLS", 4_100_000, "in", "inner_lan", "Lokaal LAN", "dns", 4),
        ("192.168.50.135", "gs2.ww.prod.dl.playstation.net", 443, "TLS", 9_400_000, "in", "inner_lan", "Lokaal LAN", "dns", 8),
        ("192.168.50.135", "www.twitch.tv", 443, "TLS", 2_700_000, "in", "inner_lan", "Lokaal LAN", "dns", 5),
        ("192.168.50.142", "api.meethue.com", 443, "TLS", 42_000, "out", "inner_lan", "Lokaal LAN", "dns", 4),
        ("192.168.178.184", "npostart.nl", 443, "TLS", 3_800_000, "in", "outer_nat", "Modem NAT", "sniffer:enp2s0", 6),
        ("192.168.178.184", "doubleclick.net", 443, "TLS", 12_000, "out", "outer_nat", "Modem NAT", "dns", 5),
        ("172.18.0.2", "sessionserver.mojang.com", 443, "TLS", 280_000, "out", "docker", "Docker", "sniffer:pterodactyl0", 9),
        ("172.18.0.3", "gateway.discord.gg", 443, "TLS", 160_000, "out", "docker", "Docker", "sniffer:pterodactyl0", 7),
        ("192.168.50.120", "", 1900, "samsungsdp", 1_400, "out", "inner_lan", "Lokaal LAN", "sniffer:enp2s0", 22),
        ("192.168.50.108", "iphone.local", 5353, "mdns", 680, "out", "inner_lan", "Lokaal LAN", "sniffer:enp2s0", 16),
    ]

    events: list[dict[str, Any]] = []
    dns_rows: list[dict[str, Any]] = []
    for src_ip, dom, port, proto, bsize, direction, zone, zlabel, source, repeat in demo_streams:
        app = identify_app(domain=dom or None, dst_port=port, proto=proto)
        for i in range(repeat):
            ev_ts = now - (i * 95)
            events.append(
                {
                    "ts": ev_ts,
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
                    "direction": direction,
                    "source": source,
                    "subnet_zone": zone,
                    "subnet_label": zlabel,
                }
            )
            if dom and not app["is_noise"]:
                is_nx = (dom == "doubleclick.net" and i == 1)
                dns_rows.append(
                    {
                        "ts": ev_ts,
                        "client_ip": src_ip,
                        "domain": dom,
                        "qtype": "AAAA" if i % 4 == 0 else "A",
                        "dns_server": "1.1.1.1" if i % 3 else "cache",
                        "rcode": "NXDOMAIN" if is_nx else "NOERROR",
                        "response_summary": "NXDOMAIN" if is_nx else "104.16.132.229",
                        "response_ms": round(1.2 if i % 3 == 0 else 13.4 + (i % 6) * 2.1, 1),
                        "cached": (i % 3 == 0),
                        "blocked": False,
                        "app_id": app["id"],
                        "source": "dns",
                    }
                )
    db.record_events_batch(events)
    db.record_dns_batch(dns_rows)

    # 45 minuten bandbreedte-historie met één duidelijke piek voor spike-analyse
    for step in range(90):
        ts = now - ((90 - step) * 30)
        wave = math.sin(step / 6.0)
        spike = 46_000_000 if 60 <= step <= 63 else 0.0
        rx_bps = round(18_500_000 + wave * 9_200_000 + (step % 5) * 1_100_000 + spike, 1)
        tx_bps = round(3_400_000 + math.cos(step / 5.0) * 1_600_000, 1)
        rx_delta = int((rx_bps * 30.0) / 8.0)
        tx_delta = int((tx_bps * 30.0) / 8.0)
        rx_pps = round(rx_bps / 9800.0, 1)
        tx_pps = round(tx_bps / 6400.0, 1)
        db.record_bandwidth(ts, "all", rx_bps, tx_bps, rx_delta, tx_delta, rx_pps, tx_pps, 30.0)
        db.record_bandwidth(ts, "enp2s0", rx_bps, tx_bps, rx_delta, tx_delta, rx_pps, tx_pps, 30.0)
        db.record_bandwidth(
            ts,
            "pterodactyl0",
            round(tx_bps * 0.45, 1),
            round(rx_bps * 0.12, 1),
            int(tx_delta * 0.45),
            int(rx_delta * 0.12),
            round(tx_pps * 0.4, 1),
            round(rx_pps * 0.12, 1),
            30.0,
        )

    # Health samples (laatste 15 min)
    for h_step in range(30):
        hts = now - ((30 - h_step) * 30)
        db.record_health_sample(
            ts=hts,
            online=True,
            latency_ms=round(11.2 + math.sin(h_step / 3.0) * 1.4, 2),
            packet_loss_pct=0.0,
            jitter_ms=round(0.9 + (h_step % 3) * 0.3, 2),
            gateway_ms=0.6,
            dns_ms=round(12.8 + (h_step % 4) * 1.1, 2),
        )

    # Meldingen (onderscheid bevestigd vs opvallend patroon)
    db.create_alert(
        severity="info",
        category="double_nat",
        title="Double NAT configuratie actief",
        description="Er zijn twee opeenvolgende privé-routers gedetecteerd: Hop 1 (192.168.50.1) en Hop 2 (192.168.178.1).",
        device_ip="192.168.178.1",
        evidence={"inner_gateway": "192.168.50.1", "outer_gateway": "192.168.178.1"},
        suggested_action="Voor Pterodactyl game servers: stel port forwarding in op zowel modem als router.",
        is_confirmed=True,
        dedupe_key="demo:double_nat",
        ts=now - 1200,
    )
    db.create_alert(
        severity="warning",
        category="traffic_spike",
        title="Aanhoudende download-piek waargenomen",
        description="Rond minuut 30 steeg het downloadverkeer kortstondig naar ~65 Mbps (Steam & Netflix gelijktijdig actief).",
        device_ip="192.168.50.101",
        evidence={"peak_mbps": 65.4, "avg_mbps": 18.5},
        suggested_action="Klik op de piek in de bandbreedtegrafiek om de actieve apps op dat moment te zien.",
        is_confirmed=False,
        dedupe_key="demo:bw_spike",
        ts=now - 840,
    )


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
            "cpu_pct": 18.4,
            "mem_mb": 3420.5,
            "mem_limit_mb": 8192.0,
            "mem_pct": 41.8,
            "pids": 48,
            "blk_read_bytes": 412_500_000,
            "blk_write_bytes": 1_290_400_000,
            "ports": ["25565->25565/tcp", "25565->25565/udp"],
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
            "cpu_pct": 1.2,
            "mem_mb": 284.2,
            "mem_limit_mb": 1024.0,
            "mem_pct": 27.8,
            "pids": 19,
            "blk_read_bytes": 28_400_000,
            "blk_write_bytes": 14_200_000,
            "ports": ["3000/tcp"],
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
        "isp": "Ziggo (Demo)",
        "asn": "AS9143",
        "mtu": 1500,
        "ipv4_status": "active",
        "ipv6_status": "disabled_or_local",
        "vpn_interfaces": [],
        "dns_servers": ["1.1.1.1", "9.9.9.9"],
        "speedtest": None,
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


def get_demo_system() -> dict[str, Any]:
    now = int(time.time())
    history = [
        {
            "ts": now - ((19 - i) * 15),
            "cpu_pct": round(13.5 + math.sin(i / 2.5) * 3.8 + (i % 3) * 0.6, 1),
            "mem_used_pct": round(34.6 + math.cos(i / 4.0) * 0.8, 1),
        }
        for i in range(20)
    ]
    return {
        "hostname": "rw-server",
        "kernel": "6.8.0-49-generic",
        "os_name": "Ubuntu 24.04.1 LTS",
        "arch": "x86_64",
        "cpu_cores": 8,
        "loadavg": [0.42, 0.38, 0.31],
        "host_uptime_seconds": 1_248_600,
        "cpu_temp_c": 46.5,
        "cpu_pct": 14.2,
        "memory": {
            "total_mb": 32768.0,
            "used_mb": 11420.5,
            "used_pct": 34.9,
            "cached_mb": 6840.2,
            "swap_total_mb": 4096.0,
            "swap_used_mb": 128.4,
            "swap_used_pct": 3.1,
        },
        "disk": {"total_gb": 480.0, "used_gb": 112.4, "used_pct": 23.4},
        "db_size_mb": 2.4,
        "uptime_seconds": 14250,
        "interfaces": [
            {
                "name": "enp2s0",
                "state": "up",
                "speed_mbps": 2500,
                "mtu": 1500,
                "mac": "00:E0:4C:68:12:49",
                "ipv4": "192.168.50.49",
                "rx_bytes": 184_220_500_000,
                "tx_bytes": 62_910_400_000,
                "rx_errors": 0,
                "tx_errors": 0,
                "rx_dropped": 12,
                "tx_dropped": 0,
                "rx_bps": 18_500_000.0,
                "tx_bps": 3_400_000.0,
                "rx_pps": 1880.0,
                "tx_pps": 530.0,
            },
            {
                "name": "pterodactyl0",
                "state": "up",
                "speed_mbps": None,
                "mtu": 1500,
                "mac": "02:42:AC:12:00:01",
                "ipv4": "172.18.0.1",
                "rx_bytes": 24_810_200_000,
                "tx_bytes": 41_330_900_000,
                "rx_errors": 0,
                "tx_errors": 0,
                "rx_dropped": 0,
                "tx_dropped": 0,
                "rx_bps": 1_830_000.0,
                "tx_bps": 4_060_000.0,
                "rx_pps": 410.0,
                "tx_pps": 620.0,
            },
        ],
        "docker": {"enabled": True, "connected": True, "count": 2, "error": ""},
        "scanner": {"last_scan_ts": now, "last_duration_ms": 1840.0, "scan_failures": 0, "last_error": "", "last_count": 12},
        "history": history,
        "api_health": "ok",
    }
