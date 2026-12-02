"""Uitgebreide unit- en integratietests voor NetScope."""

from __future__ import annotations

import asyncio
import json
import os
import re
import socket
import sqlite3
import struct
import time
from pathlib import Path

from fastapi.testclient import TestClient

from app.alerts import AlertEngine
from app.app_catalog import APPS, identify_app
from app.config import Settings, classify_subnet
from app.database import Database
from app.health import SystemMonitor, parse_ping_stats
from app.main import create_app
from app.oui_vendors import infer_device_type, lookup_vendor, normalize_mac
from app.scanner import parse_nbstat_response
from app.sniffer import (
    BoundedDomainCache,
    PacketSniffer,
    parse_dhcp_hostname,
    parse_dns_details,
    parse_dns_packet,
    parse_http_host,
    parse_ip_packet,
    parse_tls_client_hello_sni,
)
from app.topology import classify_nat_mode


ROOT_DIR = Path(__file__).resolve().parent.parent


def _build_tls_client_hello(server_name: str) -> bytes:
    name_bytes = server_name.encode("ascii")
    sni_entry = b"\x00" + struct.pack("!H", len(name_bytes)) + name_bytes
    sni_list = struct.pack("!H", len(sni_entry)) + sni_entry
    sni_ext = struct.pack("!HH", 0x0000, len(sni_list)) + sni_list
    extensions = struct.pack("!H", len(sni_ext)) + sni_ext

    body = (
        b"\x03\x03"  # TLS 1.2 ClientHello version
        + (b"\xAA" * 32)  # Random
        + b"\x00"  # Session ID len 0
        + struct.pack("!HH", 2, 0x1301)  # 1 cipher suite
        + b"\x01\x00"  # 1 compression method (null)
        + extensions
    )
    hs_header = b"\x01" + len(body).to_bytes(3, "big")
    hs = hs_header + body
    return b"\x16\x03\x01" + struct.pack("!H", len(hs)) + hs


def _build_dns_response_with_pointer(domain: str, ip_str: str) -> bytes:
    txid = b"\x12\x34"
    flags = b"\x81\x80"
    counts = struct.pack("!HHHH", 1, 1, 0, 0)
    qname = b"".join(bytes([len(p)]) + p.encode("ascii") for p in domain.split(".")) + b"\x00"
    question = qname + struct.pack("!HH", 1, 1)
    # Answer verwijst met compressie-pointer 0xC00C naar offset 12 (question name)
    answer = b"\xc0\x0c" + struct.pack("!HHIH", 1, 1, 60, 4) + socket.inet_aton(ip_str)
    return txid + flags + counts + question + answer


def _build_ipv4_udp(src_ip: str, dst_ip: str, sport: int, dport: int, payload: bytes) -> bytes:
    udp_len = 8 + len(payload)
    udp_hdr = struct.pack("!HHHH", sport, dport, udp_len, 0)
    total_len = 20 + udp_len
    ip_hdr = struct.pack(
        "!BBHHHBBH4s4s",
        0x45,
        0,
        total_len,
        1,
        0,
        64,
        17,
        0,
        socket.inet_aton(src_ip),
        socket.inet_aton(dst_ip),
    )
    return ip_hdr + udp_hdr + payload


def test_app_catalog_coverage_and_identification() -> None:
    assert len(APPS) >= 65
    assert identify_app(domain="rr3---sn-4g5e6nsz.googlevideo.com")["id"] == "youtube"
    assert identify_app(domain="www.videoland.com")["id"] == "videoland"
    assert identify_app(domain="start.npostart.nl")["id"] == "npostart"
    assert identify_app(domain="www.ziggogo.tv")["id"] == "ziggogo"
    assert identify_app(domain="mijn.ing.nl")["id"] == "dutchbanks"
    assert identify_app(domain="gateway.discord.gg")["id"] == "discord"
    assert identify_app(domain="pagead2.googlesyndication.com")["id"] == "ads_trackers"
    assert identify_app(domain="iphone.local", proto="mdns")["is_noise"] is True
    assert identify_app(proto="samsungsdp")["is_noise"] is True
    assert identify_app(dst_port=25565)["id"] == "minecraft"
    assert identify_app(dst_port=32400)["id"] == "plex"
    assert identify_app(dst_port=41641)["id"] == "tailscale"


def test_tls_sni_parser() -> None:
    hello = _build_tls_client_hello("api.discord.com")
    assert parse_tls_client_hello_sni(hello) == "api.discord.com"
    assert parse_tls_client_hello_sni(b"\x16\x03\x01\x00\x05\x01\x00") is None
    assert parse_tls_client_hello_sni(b"GET / HTTP/1.1\r\n") is None


def test_dns_packet_parser_with_compression_and_loop_guard() -> None:
    pkt = _build_dns_response_with_pointer("www.youtube.com", "142.250.179.206")
    questions, answers = parse_dns_packet(pkt)
    assert questions == ["www.youtube.com"]
    assert answers == [("www.youtube.com", "142.250.179.206")]

    # Zelf-referentiële pointer mag nooit oneindig loopen
    bad = b"\x00\x01\x01\x00\x00\x01\x00\x00\x00\x00\x00\x00\xc0\x0c\x00\x01\x00\x01"
    q_bad, a_bad = parse_dns_packet(bad)
    assert q_bad == [] and a_bad == []


def test_http_host_and_ip_linktypes() -> None:
    assert parse_http_host(b"GET /news HTTP/1.1\r\nHost: tweakers.net:80\r\n\r\n") == "tweakers.net"
    assert parse_http_host(b"\x16\x03\x01\x00\x10") is None

    ip_pkt = _build_ipv4_udp("192.168.50.101", "1.1.1.1", 51234, 53, b"hello")

    # Ethernet
    eth = (b"\xaa" * 6) + (b"\xbb" * 6) + b"\x08\x00" + ip_pkt
    res_eth = parse_ip_packet(eth, linktype=1)
    assert res_eth is not None and res_eth["src_ip"] == "192.168.50.101" and res_eth["dst_port"] == 53

    # Ethernet + 802.1Q VLAN
    vlan = (b"\xaa" * 6) + (b"\xbb" * 6) + b"\x81\x00\x00\x0a\x08\x00" + ip_pkt
    res_vlan = parse_ip_packet(vlan, linktype=1)
    assert res_vlan is not None and res_vlan["dst_ip"] == "1.1.1.1"

    # Linux SLL (113) & SLL2 (276) & Raw IP (101)
    sll = b"\x00" * 14 + b"\x08\x00" + ip_pkt
    sll2 = b"\x08\x00" + b"\x00" * 18 + ip_pkt
    assert parse_ip_packet(sll, linktype=113)["proto"] == "UDP"
    assert parse_ip_packet(sll2, linktype=276)["src_port"] == 51234
    assert parse_ip_packet(ip_pkt, linktype=101)["payload"] == b"hello"


def test_double_nat_classification_and_topology() -> None:
    cfg = Settings()
    assert classify_subnet("192.168.50.101", cfg) == ("inner_lan", "Lokaal LAN")
    assert classify_subnet("192.168.178.184", cfg) == ("outer_nat", "Modem NAT")
    assert classify_subnet("172.18.0.2", cfg) == ("docker", "Docker")
    assert classify_subnet("169.254.10.5", cfg) == ("link_local", "Link-Local")
    assert classify_subnet("1.1.1.1", cfg) == ("external", "Internet")

    assert classify_nat_mode("192.168.50.1", "192.168.178.1") == "double_nat"
    assert classify_nat_mode("192.168.50.1", "100.64.12.1") == "cgnat"
    assert classify_nat_mode("192.168.50.1", "") == "single_nat"


def test_oui_vendors_and_device_type() -> None:
    assert normalize_mac("f0-2f-74-aa-10-01") == "F0:2F:74:AA:10:01"
    assert lookup_vendor("F0:2F:74:AA:10:01") == "ASUS"
    assert lookup_vendor("02:42:AC:12:00:02") == "Docker"
    assert lookup_vendor("DA:11:22:33:44:55") == "Privé-MAC (Mobiel)"
    assert infer_device_type(ip="192.168.50.1", inner_gateway="192.168.50.1") == "router"
    assert infer_device_type(ip="192.168.178.1", outer_gateway="192.168.178.1") == "modem"
    assert infer_device_type(subnet_zone="docker") == "docker"


def test_database_operations_and_retention(tmp_path: Path) -> None:
    db = Database(str(tmp_path / "netscope.db"))
    now = int(time.time())
    try:
        db.upsert_device(
            ip="192.168.50.101",
            mac="D4:5D:64:11:22:33",
            hostname="desktop-pc",
            vendor="ASUS",
            device_type="desktop",
            now=now,
        )
        updated = db.update_device_custom("192.168.50.101", custom_name="PC van Renzo", device_type="server")
        assert updated is not None and updated["custom_name"] == "PC van Renzo"

        # Latere upsert mag custom_name en expliciet gekozen device_type niet wissen
        db.upsert_device(ip="192.168.50.101", hostname="desktop-pc", device_type="unknown", now=now + 5)
        devs = db.get_devices()
        assert devs[0]["display_name"] == "PC van Renzo"
        assert devs[0]["device_type"] == "server"

        db.record_events_batch(
            [
                {
                    "ts": now,
                    "src_ip": "192.168.50.101",
                    "dst_ip": "142.250.179.206",
                    "dst_port": 443,
                    "proto": "TLS",
                    "domain": "www.youtube.com",
                    "app_id": "youtube",
                    "bytes": 2048,
                    "source": "dns",
                },
                {
                    "ts": now,
                    "src_ip": "192.168.50.101",
                    "dst_ip": "224.0.0.251",
                    "dst_port": 5353,
                    "proto": "mdns",
                    "domain": "pc.local",
                    "app_id": "mdns",
                    "bytes": 120,
                    "source": "sniffer:enp2s0",
                },
                {
                    "ts": now - (40 * 86400),
                    "src_ip": "192.168.50.101",
                    "dst_ip": "1.1.1.1",
                    "dst_port": 443,
                    "proto": "TLS",
                    "domain": "netflix.com",
                    "app_id": "netflix",
                    "bytes": 1000,
                    "source": "dns",
                },
            ]
        )
        db.record_bandwidth(now, "all", 1_500_000.0, 400_000.0)

        apps_clean = db.get_top_apps(window_seconds=3600, hide_noise=True)
        assert [a["app_id"] for a in apps_clean] == ["youtube"]
        apps_with_noise = db.get_top_apps(window_seconds=3600, hide_noise=False)
        assert {a["app_id"] for a in apps_with_noise} == {"youtube", "mdns"}

        overview = db.get_overview(window_seconds=3600, hide_noise=True)
        assert overview["stats"]["total_events"] == 1
        assert overview["stats"]["noise_events"] == 1

        detail = db.get_app_detail("youtube", window_seconds=3600)
        assert detail["summary"]["event_count"] == 1
        assert detail["top_domains"][0]["domain"] == "www.youtube.com"

        dev_detail = db.get_device_detail("192.168.50.101", window_seconds=3600)
        assert dev_detail is not None and dev_detail["top_apps"][0]["app_id"] == "youtube"

        act = db.get_activity(limit=50, hide_noise=True)
        assert len(act) == 2 and act[0]["app_id"] == "youtube"

        bw = db.get_bandwidth_history("all", window_seconds=3600)
        assert len(bw) == 1

        pruned = db.prune_old_data(retention_days=30)
        assert pruned == 1
        assert len(db.get_activity(limit=50, hide_noise=True)) == 1
    finally:
        db.close()


def test_fastapi_endpoints_demo_mode(tmp_path: Path) -> None:
    cfg = Settings(
        data_dir=str(tmp_path / "demo_data"),
        demo_mode=True,
        enable_dns_monitor=False,
        monitor_docker=False,
    )
    app = create_app(cfg)
    with TestClient(app) as client:
        assert client.get("/").status_code == 200
        health = client.get("/api/health").json()
        assert health["status"] == "ok" and health["demo_mode"] is True

        ov = client.get("/api/overview").json()
        assert ov["stats"]["total_devices"] >= 10
        assert len(ov["top_apps"]) >= 5

        apps = client.get("/api/apps").json()
        assert apps["total"] >= 10

        yt = client.get("/api/apps/youtube").json()
        assert yt["app"]["id"] == "youtube"

        devs = client.get("/api/devices").json()
        assert devs["total"] >= 10

        patch = client.patch(
            "/api/devices/192.168.50.101",
            json={"custom_name": "Gaming Rig", "device_type": "desktop"},
        )
        assert patch.status_code == 200
        assert patch.json()["device"]["custom_name"] == "Gaming Rig"

        assert client.get("/api/devices/192.168.50.101").status_code == 200
        assert client.get("/api/devices/10.99.99.99").status_code == 404
        assert client.get("/api/activity").status_code == 200
        assert client.get("/api/bandwidth").status_code == 200
        assert client.get("/api/topology").json()["nat_mode"] == "double_nat"
        assert len(client.get("/api/containers").json()["containers"]) >= 1
        assert client.get("/api/settings").json()["catalog_count"] == len(APPS)


def test_fastapi_endpoints_empty_db(tmp_path: Path) -> None:
    cfg = Settings(
        data_dir=str(tmp_path / "empty_data"),
        demo_mode=False,
        enable_dns_monitor=False,
        monitor_docker=False,
    )
    app = create_app(cfg)
    with TestClient(app) as client:
        ov = client.get("/api/overview").json()
        assert ov["stats"]["total_events"] == 0
        assert ov["top_apps"] == []
        assert client.get("/api/apps").json()["apps"] == []
        assert client.get("/api/activity").json()["events"] == []
        assert client.get("/api/health-metrics").json()["latency_ms"] is None
        assert client.get("/api/dns/analytics").json()["summary"]["total_queries"] == 0
        assert client.get("/api/alerts").json()["alerts"] == []


def test_v1_database_migration(tmp_path: Path) -> None:
    db_file = tmp_path / "legacy_v1.db"
    conn = sqlite3.connect(str(db_file))
    conn.executescript(
        """
        CREATE TABLE devices (
            ip TEXT PRIMARY KEY, mac TEXT, hostname TEXT, custom_name TEXT,
            vendor TEXT, device_type TEXT, subnet_zone TEXT, subnet_label TEXT,
            interface TEXT, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL,
            bytes_in INTEGER DEFAULT 0, bytes_out INTEGER DEFAULT 0,
            query_count INTEGER DEFAULT 0, is_online INTEGER DEFAULT 1
        );
        CREATE TABLE activity_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, src_ip TEXT NOT NULL,
            dst_ip TEXT, dst_port INTEGER, proto TEXT, domain TEXT,
            app_id TEXT NOT NULL, app_name TEXT NOT NULL, category TEXT,
            bytes INTEGER DEFAULT 0, source TEXT NOT NULL, is_noise INTEGER DEFAULT 0
        );
        CREATE TABLE bandwidth_samples (
            id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL,
            interface TEXT NOT NULL, rx_bps REAL NOT NULL, tx_bps REAL NOT NULL
        );
        INSERT INTO devices (ip, custom_name, first_seen, last_seen) VALUES ('192.168.50.101', 'Mijn PC', 1000, 1005);
        """
    )
    conn.commit()
    conn.close()

    db = Database(str(db_file))
    try:
        devs = db.get_devices()
        assert len(devs) == 1 and devs[0]["custom_name"] == "Mijn PC"
        assert "ipv6" in devs[0] and "status" in devs[0] and "notes" in devs[0]
        db.record_dns_batch([{"client_ip": "192.168.50.101", "domain": "youtube.com", "qtype": "A", "rcode": "NOERROR", "response_ms": 12.0}])
        assert db.get_dns_analytics()["summary"]["total_queries"] == 1
    finally:
        db.close()


def test_dns_details_alerts_health_and_v2_endpoints(tmp_path: Path) -> None:
    pkt = _build_dns_response_with_pointer("www.youtube.com", "142.250.179.206")
    details = parse_dns_details(pkt)
    assert details["qtype"] == "A" and details["rcode"] == "NOERROR"
    assert "142.250.179.206" in details["response_summary"]

    ping_out = "4 packets transmitted, 4 received, 0% packet loss, time 3005ms\nrtt min/avg/max/mdev = 9.10/11.25/14.20/1.45 ms"
    p = parse_ping_stats(ping_out)
    assert p["online"] is True and p["latency_ms"] == 11.25 and p["packet_loss_pct"] == 0.0 and p["jitter_ms"] == 1.45

    db = Database(str(tmp_path / "alerts.db"))
    try:
        ae = AlertEngine(db)
        ae.baseline_ready = True
        ae.on_new_device("192.168.50.222", "AA:BB:CC:DD:EE:FF", "Test", "Apple", "inner_lan")
        ae.on_new_device("192.168.50.222", "AA:BB:CC:DD:EE:FF", "Test", "Apple", "inner_lan")  # dedupe!
        alerts = db.get_alerts()
        assert len(alerts) == 1 and alerts[0]["is_confirmed"] is True
        updated = db.update_alert_status(alerts[0]["id"], "acknowledged")
        assert updated is not None and updated["status"] == "acknowledged"
    finally:
        db.close()

    cfg = Settings(data_dir=str(tmp_path / "v2_demo"), demo_mode=True, enable_dns_monitor=False, monitor_docker=False)
    app = create_app(cfg)
    with TestClient(app) as client:
        hm = client.get("/api/health-metrics").json()
        assert hm["online"] is True and hm["uptime_pct"] == 100.0
        dns = client.get("/api/dns/analytics").json()
        assert dns["summary"]["total_queries"] >= 10
        assert client.get("/api/history").status_code == 200
        assert client.get("/api/system").json()["api_health"] == "ok"
        ov = client.get("/api/overview").json()
        ctx = client.get(f"/api/bandwidth/context?ts={ov['bandwidth'][-1]['ts']}").json()
        assert "active_connections" in ctx
        al_list = client.get("/api/alerts").json()["alerts"]
        assert len(al_list) >= 1
        assert client.patch(f"/api/alerts/{al_list[0]['id']}", json={"status": "resolved"}).status_code == 200
        assert client.post("/api/wan/speedtest").json()["download_mbps"] > 0


def test_eggs_and_icons_consistency() -> None:
    for egg_rel in ("egg-netscope.json", "legacy/egg-ntopng.json"):
        egg_path = ROOT_DIR / egg_rel
        assert egg_path.is_file()
        data = json.loads(egg_path.read_text(encoding="utf-8"))
        assert data["meta"]["version"] == "PTDL_v2"
        script = data["scripts"]["installation"]["script"]
        assert "\r\n" not in script, f"CRLF gevonden in {egg_rel}"
        assert len(data["variables"]) >= 4

    icons_js = (ROOT_DIR / "app/static/icons.js").read_text(encoding="utf-8")
    defined_icons = set(re.findall(r"^\s{4}([a-z0-9_]+):", icons_js, flags=re.MULTILINE))
    missing = set(APPS.keys()) - defined_icons
    assert not missing, f"App-iconen ontbreken in icons.js: {missing}"


def _build_dhcp_request(hostname: str, req_ip: str, mac_bytes: bytes) -> bytes:
    header = bytearray(236)
    header[0] = 1  # BOOTREQUEST
    header[1] = 1  # Ethernet
    header[2] = 6  # MAC len
    header[28:34] = mac_bytes
    cookie = b"\x63\x82\x53\x63"
    host_b = hostname.encode("ascii")
    opts = (
        bytes([53, 1, 3])  # DHCP Request
        + bytes([50, 4]) + socket.inet_aton(req_ip)
        + bytes([12, len(host_b)]) + host_b
        + b"\xff"
    )
    return bytes(header) + cookie + opts


def test_dhcp_and_nbstat_hostname_parsers() -> None:
    dhcp_pkt = _build_dhcp_request("DESKTOP-RENZO", "192.168.50.140", b"\xaa\xbb\xcc\xdd\xee\xff")
    parsed = parse_dhcp_hostname(dhcp_pkt)
    assert parsed == ("192.168.50.140", "AA:BB:CC:DD:EE:FF", "DESKTOP-RENZO")
    assert parse_dhcp_hostname(b"too-short") is None

    # Bouw een geldig UDP/137 NetBIOS NBSTAT-antwoord met een group-naam en een workstation-naam
    nb_hdr = b"\xa2\x48\x84\x00\x00\x00\x00\x01\x00\x00\x00\x00"
    nb_name = b"\x20CK" + b"AA" * 15 + b"\x00"
    group_entry = b"WORKGROUP      " + b"\x00" + struct.pack("!H", 0x8400)
    host_entry = b"DESKTOP-PC     " + b"\x00" + struct.pack("!H", 0x0400)
    rdata = bytes([2]) + group_entry + host_entry
    nb_resp = nb_hdr + nb_name + struct.pack("!HHIH", 0x0021, 0x0001, 0, len(rdata)) + rdata
    assert parse_nbstat_response(nb_resp) == "DESKTOP-PC"


def test_sniffer_ignores_dns_forwarder_self_traffic_and_parses_dhcp() -> None:
    cfg = Settings(enable_dns_monitor=True)
    cache = BoundedDomainCache()
    q: asyncio.Queue = asyncio.Queue(maxsize=100)
    learned: list[tuple[str, str, str]] = []

    def on_host(ip: str, host: str, mac: str = "") -> None:
        learned.append((ip, host, mac))

    sniffer = PacketSniffer(cfg, cache, q, mdns_callback=on_host, dns_bind_ip="192.168.50.49")

    # 1. Uitgaande doorgestuurde DNS-query vanaf de server (192.168.50.49 -> 1.1.1.1) mag NIET als event op de server belanden
    dns_payload = _build_dns_response_with_pointer("api-global.netflix.com", "54.155.1.1")
    self_pkt = _build_ipv4_udp("192.168.50.49", "1.1.1.1", 54321, 53, dns_payload)
    sniffer._process_packet("enp2s0", self_pkt, linktype=101)
    assert q.empty()
    # A-record moet wel in de cache zijn opgeslagen voor TLS SNI-correlatie
    assert cache.get("54.155.1.1") == "api-global.netflix.com"

    # 2. Directe DNS-query van een ander apparaat naar externe DNS (8.8.8.8) wordt wel geregistreerd
    client_pkt = _build_ipv4_udp("192.168.50.188", "8.8.8.8", 51111, 53, dns_payload)
    sniffer._process_packet("enp2s0", client_pkt, linktype=101)
    assert not q.empty()
    ev = q.get_nowait()
    assert ev["src_ip"] == "192.168.50.188" and ev["app_id"] == "netflix"

    # 3. DHCP Option 12 leert hostnaam + MAC zonder ruis-event in de queue
    dhcp_payload = _build_dhcp_request("GAME-PC", "192.168.50.77", b"\x10\x20\x30\x40\x50\x60")
    dhcp_pkt = _build_ipv4_udp("0.0.0.0", "255.255.255.255", 68, 67, dhcp_payload)
    sniffer._process_packet("enp2s0", dhcp_pkt, linktype=101)
    assert q.empty()
    assert learned == [("192.168.50.77", "GAME-PC", "10:20:30:40:50:60")]


def test_per_client_sessions_timeline_and_search_apis(tmp_path: Path) -> None:
    cfg = Settings(
        data_dir=str(tmp_path / "client_search"),
        demo_mode=False,
        enable_dns_monitor=False,
        monitor_docker=False,
    )
    app = create_app(cfg)
    now = int(time.time())
    with TestClient(app) as client:
        db = app.state.rt.db
        db.upsert_device(
            ip="192.168.50.188",
            mac="CC:6E:A4:11:22:33",
            hostname="Samsung-TV",
            vendor="Samsung",
            device_type="tv",
            now=now,
        )
        # Twee duidelijke Netflix-sessies (> 15 min uit elkaar) + recente YouTube-activiteit
        db.record_events_batch(
            [
                {
                    "ts": now - 7200,
                    "src_ip": "192.168.50.188",
                    "dst_ip": "54.155.1.1",
                    "dst_port": 443,
                    "proto": "TLS",
                    "domain": "api-global.netflix.com",
                    "app_id": "netflix",
                    "bytes": 4096,
                    "source": "dns",
                },
                {
                    "ts": now - 7000,
                    "src_ip": "192.168.50.188",
                    "dst_ip": "54.155.1.1",
                    "dst_port": 443,
                    "proto": "TLS",
                    "domain": "uiboot.netflix.com",
                    "app_id": "netflix",
                    "bytes": 2048,
                    "source": "dns",
                },
                {
                    "ts": now - 600,
                    "src_ip": "192.168.50.188",
                    "dst_ip": "54.155.1.2",
                    "dst_port": 443,
                    "proto": "TLS",
                    "domain": "api-global.netflix.com",
                    "app_id": "netflix",
                    "bytes": 8192,
                    "source": "dns",
                },
                {
                    "ts": now - 60,
                    "src_ip": "192.168.50.188",
                    "dst_ip": "142.250.179.206",
                    "dst_port": 443,
                    "proto": "TLS",
                    "domain": "www.youtube.com",
                    "app_id": "youtube",
                    "bytes": 1024,
                    "source": "sniffer:enp2s0",
                },
            ]
        )
        db.record_dns_batch(
            [
                {
                    "ts": now - 600,
                    "client_ip": "192.168.50.188",
                    "domain": "api-global.netflix.com",
                    "qtype": "A",
                    "rcode": "NOERROR",
                    "response_ms": 8.4,
                    "app_id": "netflix",
                },
                {
                    "ts": now - 30,
                    "client_ip": "192.168.50.188",
                    "domain": "nonexistent.invalid",
                    "qtype": "A",
                    "rcode": "NXDOMAIN",
                    "response_ms": 14.2,
                    "app_id": "dns",
                },
            ]
        )

        # Apparaten zoeken op gebruikte app ("netflix") + last_app veld
        devs_by_app = client.get("/api/devices?search=netflix").json()["devices"]
        assert len(devs_by_app) == 1
        assert devs_by_app[0]["ip"] == "192.168.50.188"
        assert devs_by_app[0]["last_app"]["app_id"] == "youtube"

        # Device detail met app_sessions en hourly_timeline
        detail = client.get("/api/devices/192.168.50.188?window=86400").json()
        nf = next(a for a in detail["app_sessions"] if a["app_id"] == "netflix")
        assert nf["session_count"] == 2
        assert len(nf["sessions"]) == 2
        assert nf["top_domains"][0]["domain"] == "api-global.netflix.com"
        assert len(detail["hourly_timeline"]) >= 2
        assert detail["hourly_timeline"][0]["dominant_app"] is not None

        # Per-client activity search met tekst, app_id en tijdslot
        act_nf = client.get("/api/devices/192.168.50.188/activity?app_id=netflix").json()
        assert act_nf["total_filtered"] == 3
        act_uiboot = client.get("/api/devices/192.168.50.188/activity?search=uiboot").json()
        assert act_uiboot["total_filtered"] == 1
        act_slot = client.get(
            f"/api/devices/192.168.50.188/activity?bucket_start={now - 700}&bucket_end={now - 500}"
        ).json()
        assert act_slot["total_filtered"] == 1 and act_slot["events"][0]["app_id"] == "netflix"

        # Per-client DNS search
        dns_nx = client.get("/api/devices/192.168.50.188/dns?rcode=NXDOMAIN").json()
        assert dns_nx["total_filtered"] == 1 and dns_nx["queries"][0]["domain"] == "nonexistent.invalid"
        dns_nf = client.get("/api/devices/192.168.50.188/dns?search=netflix").json()
        assert dns_nf["total_filtered"] == 1


def test_v21_telemetry_and_diagnostics_endpoints(tmp_path: Path) -> None:
    cfg = Settings(
        data_dir=str(tmp_path / "v21_demo"),
        demo_mode=True,
        enable_dns_monitor=False,
        monitor_docker=False,
        adguard_url="http://192.168.50.2:3000",
        adguard_auth="admin:supersecretpassword",
    )
    app = create_app(cfg)
    with TestClient(app) as client:
        ov = client.get("/api/overview?window=86400").json()
        assert "device_breakdown" in ov["stats"]
        assert "total_rx_bytes" in ov["stats"]
        assert "dns_snapshot" in ov

        apps_res = client.get("/api/apps?sort=peak_bps").json()
        assert "summary" in apps_res and "category_counts" in apps_res
        app_det = client.get("/api/apps/youtube").json()
        assert "protocols" in app_det and "sources" in app_det and "traffic_pct" in app_det["summary"]

        devs_res = client.get("/api/devices").json()
        assert "counts" in devs_res and "by_zone" in devs_res["counts"]
        assert all("open_alerts" in d for d in devs_res["devices"])

        dev_det = client.get("/api/devices/192.168.50.101").json()
        assert "window_bytes_in" in dev_det and "dns_summary" in dev_det and "categories" in dev_det

        dns = client.get("/api/dns/analytics?window=86400").json()
        assert "top_failed_domains" in dns and "upstream_stats" in dns and "rcode_counts" in dns
        assert "queries_per_min" in dns["summary"]
        # NXDOMAIN mag niet dubbel geteld worden als SERVFAIL error_count
        if dns["summary"]["nxdomain_count"] > 0:
            assert dns["summary"]["error_count"] != dns["summary"]["nxdomain_count"] or dns["summary"]["error_count"] == 0

        act = client.get("/api/activity?source=sniffer&direction=out").json()
        assert "summary" in act and "events_per_min" in act["summary"]

        hist = client.get("/api/history?window=86400&event_type=all").json()
        assert "summary" in hist

        hm = client.get("/api/health-metrics?window=86400").json()
        assert "avg_latency_ms" in hm and "min_latency_ms" in hm and "max_latency_ms" in hm

        alerts = client.get("/api/alerts?status=all").json()
        assert "summary" in alerts and "rules" in alerts and len(alerts["rules"]) >= 5
        bulk = client.post("/api/alerts/bulk", json={"from_status": "open", "to_status": "acknowledged", "severity": "all"})
        assert bulk.status_code == 200 and "updated" in bulk.json()

        sys_data = client.get("/api/system").json()
        assert "hostname" in sys_data and "cpu_cores" in sys_data and "history" in sys_data
        conts = client.get("/api/containers").json()["containers"]
        assert conts and "cpu_pct" in conts[0] and "ports" in conts[0]

        settings_data = client.get("/api/settings").json()
        assert "db_stats" in settings_data and "pipeline" in settings_data and "tasks" in settings_data
        assert "supersecretpassword" not in json.dumps(settings_data)

        prune = client.post("/api/maintenance/prune")
        assert prune.status_code == 200 and "pruned" in prune.json()

        diag = client.get("/api/diagnostics/export")
        assert diag.status_code == 200
        diag_text = json.dumps(diag.json())
        assert "supersecretpassword" not in diag_text
        assert "db_stats" in diag.json() and "pipeline" in diag.json()
