"""Binaire packet-parsers (TLS SNI, DNS, HTTP Host, PCAP) en laag-CPU tcpdump-sniffer."""

from __future__ import annotations

import asyncio
import ipaddress
import logging
import re
import socket
import struct
import time
from collections import OrderedDict
from typing import Any

from .app_catalog import identify_app
from .config import Settings, classify_subnet

logger = logging.getLogger("netscope.sniffer")

_HTTP_PREFIXES = (
    b"GET ",
    b"POST ",
    b"HEAD ",
    b"PUT ",
    b"DELETE ",
    b"OPTIONS ",
    b"PATCH ",
    b"CONNECT ",
)
_DOMAIN_RE = re.compile(r"^[a-zA-Z0-9._-]{1,253}$")


class BoundedDomainCache:
    """Thread/async-vriendelijke LRU-cache voor IP -> domein mappings."""

    def __init__(self, max_size: int = 10000) -> None:
        self._data: OrderedDict[str, tuple[str, float]] = OrderedDict()
        self._max_size = max_size

    def set(self, ip: str, domain: str, ttl: float = 3600.0) -> None:
        if not ip or not domain:
            return
        expires = time.monotonic() + max(60.0, ttl)
        self._data[ip] = (domain.lower().rstrip("."), expires)
        self._data.move_to_end(ip)
        while len(self._data) > self._max_size:
            self._data.popitem(last=False)

    def get(self, ip: str) -> str | None:
        item = self._data.get(ip)
        if item is None:
            return None
        domain, expires = item
        if time.monotonic() > expires:
            self._data.pop(ip, None)
            return None
        self._data.move_to_end(ip)
        return domain


def parse_tls_client_hello_sni(payload: bytes) -> str | None:
    """Extraheer de SNI-hostnaam uit een TLS ClientHello-payload zonder externe libraries."""
    if len(payload) < 43:
        return None
    # TLS Record Layer: ContentType 0x16 (Handshake), Version 0x03 0x00..0x04
    if payload[0] != 0x16 or payload[1] != 0x03 or payload[2] > 0x04:
        return None
    record_len = struct.unpack("!H", payload[3:5])[0]
    if len(payload) < 5 + 4:
        return None

    hs_start = 5
    # Handshake type 0x01 = ClientHello
    if payload[hs_start] != 0x01:
        return None
    end_limit = min(len(payload), 5 + record_len)
    pos = hs_start + 4  # Skip handshake type (1) + length (3)
    if pos + 34 > end_limit:
        return None
    pos += 2 + 32  # Skip client_version (2) + random (32)

    # Session ID
    if pos >= end_limit:
        return None
    sid_len = payload[pos]
    pos += 1 + sid_len
    if pos + 2 > end_limit:
        return None

    # Cipher Suites
    cs_len = struct.unpack("!H", payload[pos : pos + 2])[0]
    pos += 2 + cs_len
    if pos >= end_limit:
        return None

    # Compression Methods
    comp_len = payload[pos]
    pos += 1 + comp_len
    if pos + 2 > end_limit:
        return None

    # Extensions
    ext_total = struct.unpack("!H", payload[pos : pos + 2])[0]
    pos += 2
    ext_end = min(end_limit, pos + ext_total)

    while pos + 4 <= ext_end:
        ext_type, ext_len = struct.unpack("!HH", payload[pos : pos + 4])
        pos += 4
        if pos + ext_len > ext_end:
            break
        if ext_type == 0x0000 and ext_len >= 5:
            list_len = struct.unpack("!H", payload[pos : pos + 2])[0]
            s_pos = pos + 2
            s_end = min(pos + ext_len, s_pos + list_len)
            while s_pos + 3 <= s_end:
                name_type = payload[s_pos]
                name_len = struct.unpack("!H", payload[s_pos + 1 : s_pos + 3])[0]
                s_pos += 3
                if s_pos + name_len > s_end:
                    break
                if name_type == 0x00 and name_len > 0:
                    try:
                        host = payload[s_pos : s_pos + name_len].decode("ascii").lower().strip(".")
                        if _DOMAIN_RE.match(host):
                            return host
                    except UnicodeDecodeError:
                        return None
                s_pos += name_len
        pos += ext_len
    return None


def _decode_dns_name(payload: bytes, offset: int) -> tuple[str, int] | None:
    """Decodeer een DNS-naam met RFC 1035 pointer-compressie en lusbescherming."""
    labels: list[str] = []
    pos = offset
    jumped = False
    end_pos = offset
    jumps = 0
    seen_offsets: set[int] = set()

    while pos < len(payload):
        if pos in seen_offsets:
            return None
        seen_offsets.add(pos)
        length = payload[pos]
        if length == 0:
            if not jumped:
                end_pos = pos + 1
            break
        if (length & 0xC0) == 0xC0:
            if pos + 1 >= len(payload):
                return None
            ptr = ((length & 0x3F) << 8) | payload[pos + 1]
            if not jumped:
                end_pos = pos + 2
                jumped = True
            pos = ptr
            jumps += 1
            if jumps > 16 or pos >= len(payload):
                return None
            continue
        if length > 63:
            return None
        pos += 1
        if pos + length > len(payload):
            return None
        label_bytes = payload[pos : pos + length]
        try:
            labels.append(label_bytes.decode("utf-8", errors="replace"))
        except Exception:
            return None
        pos += length
        if not jumped:
            end_pos = pos

    if not jumped and pos < len(payload) and payload[pos] == 0:
        end_pos = pos + 1
    return (".".join(labels).lower().rstrip("."), end_pos)


_DNS_QTYPES = {
    1: "A",
    2: "NS",
    5: "CNAME",
    6: "SOA",
    12: "PTR",
    15: "MX",
    16: "TXT",
    28: "AAAA",
    33: "SRV",
    64: "SVCB",
    65: "HTTPS",
    255: "ANY",
}

_DNS_RCODES = {
    0: "NOERROR",
    1: "FORMERR",
    2: "SERVFAIL",
    3: "NXDOMAIN",
    4: "NOTIMP",
    5: "REFUSED",
}


def parse_dns_details(payload: bytes) -> dict[str, Any]:
    """Parseer uitgebreide DNS-velden (qtype, rcode, antwoorden, min_ttl) voor analytics."""
    empty = {
        "questions": [],
        "a_records": [],
        "qtype": "A",
        "rcode": "NOERROR",
        "response_summary": "",
        "min_ttl": 0,
    }
    if len(payload) < 12:
        return empty
    _, flags, qdcount, ancount, _, _ = struct.unpack("!HHHHHH", payload[:12])
    qdcount = min(qdcount, 16)
    ancount = min(ancount, 32)
    rcode_num = flags & 0x0F
    rcode = _DNS_RCODES.get(rcode_num, f"RCODE{rcode_num}")
    pos = 12
    questions: list[str] = []
    a_records: list[tuple[str, str]] = []
    qtype_str = "A"
    min_ttl: int | None = None

    for idx in range(qdcount):
        res = _decode_dns_name(payload, pos)
        if res is None:
            return {**empty, "questions": questions, "a_records": a_records, "qtype": qtype_str, "rcode": rcode}
        qname, pos = res
        if pos + 4 > len(payload):
            return {**empty, "questions": questions, "a_records": a_records, "qtype": qtype_str, "rcode": rcode}
        qt, _qc = struct.unpack("!HH", payload[pos : pos + 4])
        if idx == 0:
            qtype_str = _DNS_QTYPES.get(qt, f"TYPE{qt}")
        pos += 4
        if qname:
            questions.append(qname)

    summaries: list[str] = []
    for _ in range(ancount):
        res = _decode_dns_name(payload, pos)
        if res is None:
            break
        rname, pos = res
        if pos + 10 > len(payload):
            break
        rtype, _rclass, ttl, rdlength = struct.unpack("!HHIH", payload[pos : pos + 10])
        pos += 10
        if pos + rdlength > len(payload):
            break
        rdata = payload[pos : pos + rdlength]
        pos += rdlength
        if min_ttl is None or ttl < min_ttl:
            min_ttl = ttl
        if rtype == 1 and rdlength == 4:
            ip_str = socket.inet_ntop(socket.AF_INET, rdata)
            if rname:
                a_records.append((rname, ip_str))
            summaries.append(ip_str)
        elif rtype == 28 and rdlength == 16:
            ip_str = socket.inet_ntop(socket.AF_INET6, rdata)
            if rname:
                a_records.append((rname, ip_str))
            summaries.append(ip_str)
        elif rtype in (5, 12):
            cname_res = _decode_dns_name(payload, pos - rdlength)
            if cname_res and cname_res[0]:
                summaries.append(cname_res[0])

    if not summaries:
        summary = rcode if rcode != "NOERROR" else "NODATA"
    else:
        summary = ", ".join(summaries[:3])

    return {
        "questions": questions,
        "a_records": a_records,
        "qtype": qtype_str,
        "rcode": rcode,
        "response_summary": summary,
        "min_ttl": int(min_ttl or 0),
    }


def parse_dns_packet(payload: bytes) -> tuple[list[str], list[tuple[str, str]]]:
    """Parseer vragen (queries) en A/AAAA-antwoorden uit een rauw DNS-pakket."""
    info = parse_dns_details(payload)
    return (info["questions"], info["a_records"])


def parse_http_host(payload: bytes) -> str | None:
    """Extraheer de HTTP Host-header uit onversleuteld HTTP-verkeer."""
    if not payload or not payload.startswith(_HTTP_PREFIXES):
        return None
    try:
        text = payload[:1024].decode("latin-1", errors="ignore")
    except Exception:
        return None
    for line in text.split("\r\n")[1:]:
        if not line:
            break
        if line.lower().startswith("host:"):
            val = line.split(":", 1)[1].strip().lower()
            if ":" in val and not val.startswith("["):
                val = val.split(":", 1)[0]
            val = val.strip(".")
            if _DOMAIN_RE.match(val):
                return val
            return None
    return None


def parse_dhcp_hostname(payload: bytes) -> tuple[str, str, str] | None:
    """Extraheer (client_ip, mac, hostname) uit DHCP Option 12 (UDP 67/68)."""
    if len(payload) < 244:
        return None
    if payload[236:240] != b"\x63\x82\x53\x63":
        return None

    htype = payload[1]
    hlen = payload[2]
    mac = ""
    if htype == 1 and hlen == 6:
        mac = ":".join(f"{b:02X}" for b in payload[28:34])

    ciaddr = socket.inet_ntop(socket.AF_INET, payload[12:16])
    yiaddr = socket.inet_ntop(socket.AF_INET, payload[16:20])
    req_ip = ""
    hostname = ""

    pos = 240
    end = len(payload)
    while pos < end:
        opt = payload[pos]
        if opt == 0:
            pos += 1
            continue
        if opt == 255:
            break
        if pos + 2 > end:
            break
        opt_len = payload[pos + 1]
        val_start = pos + 2
        val_end = val_start + opt_len
        if val_end > end:
            break
        val = payload[val_start:val_end]
        if opt == 12 and opt_len > 0:
            raw_host = val.decode("utf-8", errors="ignore").strip().strip("\x00").strip(".")
            clean_host = re.sub(r"[^a-zA-Z0-9._-]", "", raw_host)[:63]
            if len(clean_host) >= 2:
                hostname = clean_host
        elif opt == 50 and opt_len == 4:
            req_ip = socket.inet_ntop(socket.AF_INET, val)
        pos = val_end

    if not hostname:
        return None

    client_ip = ""
    for candidate in (req_ip, ciaddr, yiaddr):
        if candidate and candidate not in ("0.0.0.0", "255.255.255.255"):
            client_ip = candidate
            break
    if not client_ip and not mac:
        return None
    return (client_ip, mac, hostname)


def parse_ip_packet(raw: bytes, linktype: int = 1) -> dict[str, Any] | None:
    """Decodeer Ethernet/Linux-SLL/Raw PCAP frame naar IPv4/IPv6 + TCP/UDP velden."""
    if not raw:
        return None

    offset = 0
    ethertype = 0
    if linktype == 1:  # Ethernet
        if len(raw) < 14:
            return None
        ethertype = struct.unpack("!H", raw[12:14])[0]
        offset = 14
        while ethertype in (0x8100, 0x88A8) and offset + 4 <= len(raw):
            ethertype = struct.unpack("!H", raw[offset + 2 : offset + 4])[0]
            offset += 4
    elif linktype == 113:  # Linux SLL
        if len(raw) < 16:
            return None
        ethertype = struct.unpack("!H", raw[14:16])[0]
        offset = 16
    elif linktype == 276:  # Linux SLL2
        if len(raw) < 20:
            return None
        ethertype = struct.unpack("!H", raw[0:2])[0]
        offset = 20
    elif linktype == 101:  # Raw IP
        offset = 0
        ver = raw[0] >> 4
        ethertype = 0x0800 if ver == 4 else (0x86DD if ver == 6 else 0)
    else:
        return None

    ip_data = raw[offset:]
    if not ip_data:
        return None

    version = ip_data[0] >> 4
    if (ethertype == 0x0800 or version == 4) and len(ip_data) >= 20:
        ihl = (ip_data[0] & 0x0F) * 4
        if ihl < 20 or len(ip_data) < ihl:
            return None
        total_len = struct.unpack("!H", ip_data[2:4])[0]
        ip_proto = ip_data[9]
        src_ip = socket.inet_ntop(socket.AF_INET, ip_data[12:16])
        dst_ip = socket.inet_ntop(socket.AF_INET, ip_data[16:20])
        l4 = ip_data[ihl:]
        pkt_len = total_len if total_len > 0 else len(ip_data)
    elif (ethertype == 0x86DD or version == 6) and len(ip_data) >= 40:
        payload_len = struct.unpack("!H", ip_data[4:6])[0]
        ip_proto = ip_data[6]
        src_ip = socket.inet_ntop(socket.AF_INET6, ip_data[8:24])
        dst_ip = socket.inet_ntop(socket.AF_INET6, ip_data[24:40])
        l4 = ip_data[40:]
        pkt_len = 40 + payload_len
    else:
        return None

    if ip_proto == 6:  # TCP
        if len(l4) < 20:
            return None
        src_port, dst_port = struct.unpack("!HH", l4[:4])
        data_offset = (l4[12] >> 4) * 4
        if data_offset < 20 or len(l4) < data_offset:
            payload = b""
        else:
            payload = l4[data_offset:]
        proto_name = "TCP"
    elif ip_proto == 17:  # UDP
        if len(l4) < 8:
            return None
        src_port, dst_port = struct.unpack("!HH", l4[:4])
        payload = l4[8:]
        proto_name = "UDP"
    else:
        return None

    return {
        "src_ip": src_ip,
        "dst_ip": dst_ip,
        "src_port": src_port,
        "dst_port": dst_port,
        "proto": proto_name,
        "payload": payload,
        "length": pkt_len,
    }


def _is_local_zone(zone: str) -> bool:
    return zone in {"inner_lan", "outer_nat", "docker"}


class PacketSniffer:
    """Asynchrone BPF-gefilterde packet sniffer via tcpdump PCAP-stream."""

    PRIMARY_FILTER = (
        "udp port 53 or udp port 5353 or udp port 67 or udp port 68 or udp port 1900 or udp port 123 "
        "or (tcp port 443 and tcp[((tcp[12:1] & 0xf0) >> 2):1] = 0x16) "
        "or tcp port 80 or tcp port 25565 or udp port 19132"
    )
    FALLBACK_FILTER = "udp port 53 or udp port 5353 or udp port 67 or udp port 68 or udp port 1900 or tcp port 443 or tcp port 80"

    def __init__(
        self,
        settings: Settings,
        domain_cache: BoundedDomainCache,
        event_queue: asyncio.Queue[dict[str, Any]],
        mdns_callback: Any = None,
        alert_engine: Any = None,
        dns_bind_ip: str = "",
    ) -> None:
        self.settings = settings
        self.domain_cache = domain_cache
        self.event_queue = event_queue
        self.mdns_callback = mdns_callback
        self.alert_engine = alert_engine
        self.dns_bind_ip = dns_bind_ip or ""
        self.running = False
        self.status_by_iface: dict[str, dict[str, Any]] = {}
        self._recent_dedupe: OrderedDict[tuple[str, str, str], float] = OrderedDict()

    def _should_emit(self, src_ip: str, app_id: str, domain: str) -> bool:
        now = time.monotonic()
        key = (src_ip, app_id, domain)
        prev = self._recent_dedupe.get(key)
        if prev is not None and (now - prev) < 3.0:
            return False
        self._recent_dedupe[key] = now
        self._recent_dedupe.move_to_end(key)
        while len(self._recent_dedupe) > 4096:
            self._recent_dedupe.popitem(last=False)
        return True

    def _process_packet(self, iface: str, raw: bytes, linktype: int) -> None:
        pkt = parse_ip_packet(raw, linktype=linktype)
        if pkt is None:
            return

        src_ip = pkt["src_ip"]
        dst_ip = pkt["dst_ip"]
        src_port = pkt["src_port"]
        dst_port = pkt["dst_port"]
        payload: bytes = pkt["payload"]
        pkt_len: int = pkt["length"]

        src_zone, src_label = classify_subnet(src_ip, self.settings)
        dst_zone, dst_label = classify_subnet(dst_ip, self.settings)

        # Bepaal welke zijde de lokale client is en richting (in/out)
        client_ip = src_ip
        remote_ip = dst_ip
        client_zone = src_zone
        client_label = src_label
        direction = "out"
        if not _is_local_zone(src_zone) and _is_local_zone(dst_zone):
            client_ip = dst_ip
            remote_ip = src_ip
            client_zone = dst_zone
            client_label = dst_label
            direction = "in"

        if self.alert_engine and _is_local_zone(src_zone) and src_port != 53 and dst_port != 53:
            self.alert_engine.record_port_activity(src_ip, dst_ip, dst_port)

        domain = ""
        proto_tag = pkt["proto"]

        # 0. DHCP Option 12 (automatische apparaatnamen van Windows/Telefoons/TV's)
        if dst_port in (67, 68) or src_port in (67, 68):
            dhcp_info = parse_dhcp_hostname(payload)
            if dhcp_info and self.mdns_callback:
                dhcp_ip, dhcp_mac, dhcp_host = dhcp_info
                target_ip = dhcp_ip
                if not target_ip and src_ip not in ("0.0.0.0", "255.255.255.255"):
                    target_ip = src_ip
                if target_ip:
                    try:
                        self.mdns_callback(target_ip, dhcp_host, dhcp_mac)
                    except TypeError:
                        self.mdns_callback(target_ip, dhcp_host)
            return

        # 1. DNS of mDNS
        dns_ports = {53, self.settings.dns_port}
        if dst_port in dns_ports or src_port in dns_ports or dst_port == 5353 or src_port == 5353:
            questions, answers = parse_dns_packet(payload)
            for rname, rip in answers:
                self.domain_cache.set(rip, rname)
                if rname.endswith(".local") and self.mdns_callback:
                    host_clean = rname[:-6].split(".", 1)[0]
                    if host_clean and len(host_clean) >= 2 and not host_clean.startswith("_"):
                        self.mdns_callback(rip, host_clean)

            if dst_port == 5353 or src_port == 5353:
                proto_tag = "mdns"
                domain = questions[0] if questions else ""
                if domain.endswith(".local") and _is_local_zone(src_zone) and self.mdns_callback:
                    host_clean = domain[:-6].split(".", 1)[0]
                    if host_clean and len(host_clean) >= 2 and "_" not in host_clean:
                        self.mdns_callback(src_ip, host_clean)
            else:
                # Voorkom dubbele telling en foutieve toewijzing aan de server-IP wanneer de
                # ingebouwde DNSForwarder LAN-queries doorstuurt naar 1.1.1.1/9.9.9.9.
                if (
                    self.settings.enable_dns_monitor
                    and self.dns_bind_ip
                    and (src_ip == self.dns_bind_ip or dst_ip == self.dns_bind_ip)
                ):
                    return
                if not questions:
                    return
                domain = questions[0]
                proto_tag = "DNS"

        # 2. SSDP / SamsungSDP
        elif dst_port == 1900 or src_port == 1900:
            lower_p = payload[:256].lower()
            if b"samsung" in lower_p:
                proto_tag = "samsungsdp"
            else:
                proto_tag = "ssdp"

        # 3. NTP
        elif dst_port == 123 or src_port == 123:
            proto_tag = "ntp"

        # 4. TLS SNI
        elif dst_port == 443 and payload:
            sni = parse_tls_client_hello_sni(payload)
            if sni:
                domain = sni
                self.domain_cache.set(dst_ip, sni)
                proto_tag = "TLS"
            else:
                domain = self.domain_cache.get(dst_ip) or ""
                proto_tag = "TLS"

        # 5. HTTP Host
        elif dst_port == 80 and payload:
            host = parse_http_host(payload)
            if host:
                domain = host
                self.domain_cache.set(dst_ip, host)
                proto_tag = "HTTP"

        # 6. Cache fallback voor overige poorten (bijv. Minecraft 25565)
        else:
            domain = self.domain_cache.get(remote_ip) or ""

        # Alleen relevante apparaten (of expliciet herkende apps) opslaan
        if client_zone == "link_local" and proto_tag not in ("mdns", "ssdp", "samsungsdp"):
            return

        effective_port = dst_port if dst_port in (22, 53, 80, 123, 443, 1900, 2022, 5353, 8080, 8096, 19132, 25565, 32400) else src_port
        app = identify_app(domain=domain or None, dst_port=effective_port or dst_port, proto=proto_tag)

        # Voorkom dubbele events binnen 3 seconden voor exact dezelfde app+domein op hetzelfde apparaat
        if not self._should_emit(client_ip, app["id"], domain):
            return

        event = {
            "ts": int(time.time()),
            "src_ip": client_ip,
            "dst_ip": remote_ip,
            "dst_port": dst_port,
            "proto": proto_tag,
            "domain": domain,
            "app_id": app["id"],
            "app_name": app["name"],
            "category": app["category"],
            "is_noise": app["is_noise"],
            "bytes": max(pkt_len, 64),
            "direction": direction,
            "source": f"sniffer:{iface}",
            "subnet_zone": client_zone,
            "subnet_label": client_label,
        }
        try:
            self.event_queue.put_nowait(event)
        except asyncio.QueueFull:
            pass

    async def _sniff_interface(self, iface: str) -> None:
        if not iface:
            return
        bpf = self.PRIMARY_FILTER
        while self.running:
            self.status_by_iface[iface] = {"running": False, "error": "", "packets": 0}
            try:
                proc = await asyncio.create_subprocess_exec(
                    "tcpdump",
                    "-i",
                    iface,
                    "-U",
                    "-n",
                    "-s",
                    "512",
                    "-w",
                    "-",
                    bpf,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                )
            except FileNotFoundError:
                self.status_by_iface[iface] = {"running": False, "error": "tcpdump niet gevonden", "packets": 0}
                logger.warning("tcpdump ontbreekt; sniffer voor %s overgeslagen.", iface)
                return
            except Exception as exc:
                self.status_by_iface[iface] = {"running": False, "error": str(exc), "packets": 0}
                await asyncio.sleep(10)
                continue

            assert proc.stdout is not None
            try:
                global_hdr = await proc.stdout.readexactly(24)
            except asyncio.IncompleteReadError:
                err = ""
                if proc.stderr is not None:
                    err = (await proc.stderr.read()).decode("utf-8", errors="ignore").strip()
                await proc.wait()
                if bpf != self.FALLBACK_FILTER:
                    bpf = self.FALLBACK_FILTER
                    continue
                self.status_by_iface[iface] = {"running": False, "error": err or "Geen toegang / interface onbekend", "packets": 0}
                logger.warning("Sniffer op %s gestopt (%s)", iface, err)
                await asyncio.sleep(15)
                continue

            magic = global_hdr[:4]
            if magic in (b"\xd4\xc3\xb2\xa1", b"\x4d\x3c\xb2\xa1"):
                endian = "<"
            elif magic in (b"\xa1\xb2\xc3\xd4", b"\xa1\xb2\x3c\x4d"):
                endian = ">"
            else:
                proc.kill()
                await proc.wait()
                self.status_by_iface[iface] = {"running": False, "error": "Onbekende PCAP-header", "packets": 0}
                await asyncio.sleep(15)
                continue

            linktype = struct.unpack(f"{endian}I", global_hdr[20:24])[0]
            self.status_by_iface[iface] = {"running": True, "error": "", "packets": 0, "linktype": linktype}
            logger.info("PacketSniffer actief op %s (linktype=%s)", iface, linktype)

            try:
                while self.running:
                    pkt_hdr = await proc.stdout.readexactly(16)
                    _, _, incl_len, _ = struct.unpack(f"{endian}IIII", pkt_hdr)
                    if incl_len > 65535:
                        break
                    raw = await proc.stdout.readexactly(incl_len)
                    self.status_by_iface[iface]["packets"] += 1
                    self._process_packet(iface, raw, linktype)
            except asyncio.IncompleteReadError:
                pass
            except asyncio.CancelledError:
                proc.terminate()
                raise
            finally:
                if proc.returncode is None:
                    proc.terminate()
                    try:
                        await asyncio.wait_for(proc.wait(), timeout=2.0)
                    except asyncio.TimeoutError:
                        proc.kill()
            await asyncio.sleep(3)

    async def run(self) -> None:
        self.running = True
        ifaces = [self.settings.interface_1]
        if self.settings.interface_2 and self.settings.interface_2 not in ifaces:
            ifaces.append(self.settings.interface_2)
        await asyncio.gather(*(self._sniff_interface(iface) for iface in ifaces), return_exceptions=True)

    def stop(self) -> None:
        self.running = False
