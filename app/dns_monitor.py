"""Ingebouwde LAN DNS-monitor/forwarder, DNS-analytics en optionele AdGuard Home koppeling."""

from __future__ import annotations

import asyncio
import base64
import ipaddress
import json
import logging
import socket
import struct
import time
import urllib.request
from collections import OrderedDict
from typing import Any

from .app_catalog import identify_app
from .config import Settings, classify_subnet, resolve_dns_bind_ip
from .sniffer import BoundedDomainCache, parse_dns_details

logger = logging.getLogger("netscope.dns")


def _extract_ptr_ip(qname: str) -> str | None:
    """Zet een PTR-domein zoals 10.50.168.192.in-addr.arpa om naar 192.168.50.10."""
    clean = qname.lower().rstrip(".")
    if clean.endswith(".in-addr.arpa"):
        parts = clean[: -len(".in-addr.arpa")].split(".")
        if len(parts) == 4:
            try:
                ip_str = ".".join(reversed(parts))
                ipaddress.IPv4Address(ip_str)
                return ip_str
            except ValueError:
                return None
    return None


class _UpstreamUDPProtocol(asyncio.DatagramProtocol):
    def __init__(self, future: asyncio.Future[bytes]) -> None:
        self.future = future
        self.transport: asyncio.DatagramTransport | None = None

    def connection_made(self, transport: asyncio.BaseTransport) -> None:
        self.transport = transport  # type: ignore[assignment]

    def datagram_received(self, data: bytes, addr: tuple[str, int]) -> None:
        if not self.future.done():
            self.future.set_result(data)

    def error_received(self, exc: Exception) -> None:
        if not self.future.done():
            self.future.set_exception(exc)


async def _forward_udp(upstream_ip: str, query_bytes: bytes, timeout: float = 2.5) -> bytes:
    loop = asyncio.get_running_loop()
    fut: asyncio.Future[bytes] = loop.create_future()
    transport, _ = await loop.create_datagram_endpoint(
        lambda: _UpstreamUDPProtocol(fut),
        remote_addr=(upstream_ip, 53),
    )
    try:
        transport.sendto(query_bytes)
        return await asyncio.wait_for(fut, timeout=timeout)
    finally:
        transport.close()


async def _forward_tcp(upstream_ip: str, query_bytes: bytes, timeout: float = 3.5) -> bytes:
    reader, writer = await asyncio.wait_for(asyncio.open_connection(upstream_ip, 53), timeout=timeout)
    try:
        writer.write(struct.pack("!H", len(query_bytes)) + query_bytes)
        await writer.drain()
        hdr = await asyncio.wait_for(reader.readexactly(2), timeout=timeout)
        resp_len = struct.unpack("!H", hdr)[0]
        return await asyncio.wait_for(reader.readexactly(resp_len), timeout=timeout)
    finally:
        writer.close()
        try:
            await writer.wait_closed()
        except Exception:
            pass


class _NetScopeUDPServer(asyncio.DatagramProtocol):
    def __init__(self, forwarder: "DNSForwarder") -> None:
        self.forwarder = forwarder
        self.transport: asyncio.DatagramTransport | None = None

    def connection_made(self, transport: asyncio.BaseTransport) -> None:
        self.transport = transport  # type: ignore[assignment]

    def datagram_received(self, data: bytes, addr: tuple[str, int]) -> None:
        if self.transport is None:
            return
        asyncio.create_task(self.forwarder._handle_udp(data, addr, self.transport))


class DNSForwarder:
    """Asynchrone LAN DNS-forwarder zonder lusrisico (bindt op LAN-IP van INTERFACE_1)."""

    def __init__(
        self,
        settings: Settings,
        domain_cache: BoundedDomainCache,
        event_queue: asyncio.Queue[dict[str, Any]],
        dns_queue: asyncio.Queue[dict[str, Any]] | None = None,
        alert_engine: Any = None,
    ) -> None:
        self.settings = settings
        self.domain_cache = domain_cache
        self.event_queue = event_queue
        self.dns_queue = dns_queue
        self.alert_engine = alert_engine
        self._udp_transport: asyncio.DatagramTransport | None = None
        self._tcp_server: asyncio.AbstractServer | None = None
        self._clients_seen: set[str] = set()
        self._wire_cache: OrderedDict[tuple[str, str], tuple[bytes, float, str]] = OrderedDict()
        self.status: dict[str, Any] = {
            "enabled": settings.enable_dns_monitor,
            "running": False,
            "bind_ip": None,
            "port": settings.dns_port,
            "upstreams": [],
            "queries_total": 0,
            "unique_clients": 0,
            "cache_hits": 0,
            "error": "",
        }

    def _select_upstreams(self, qname: str, bind_ip: str | None) -> list[str]:
        ptr_ip = _extract_ptr_ip(qname) if qname else None
        if ptr_ip:
            zone, _ = classify_subnet(ptr_ip, self.settings)
            if zone == "inner_lan" and self.settings.inner_gateway and self.settings.inner_gateway != bind_ip:
                return [self.settings.inner_gateway]
            if zone == "outer_nat" and self.settings.outer_gateway and self.settings.outer_gateway != bind_ip:
                return [self.settings.outer_gateway]

        candidates: list[str] = []
        for ip in self.settings.upstream_dns:
            clean = ip.strip()
            if not clean or clean == bind_ip or clean.startswith("127."):
                continue
            candidates.append(clean)
        return candidates or ["1.1.1.1", "9.9.9.9"]

    def _emit_records(
        self,
        client_ip: str,
        qname: str,
        qtype: str,
        proto: str,
        dns_server: str,
        rcode: str,
        response_summary: str,
        response_ms: float | None,
        cached: bool,
    ) -> None:
        self.status["queries_total"] += 1
        if client_ip not in self._clients_seen:
            self._clients_seen.add(client_ip)
            self.status["unique_clients"] = len(self._clients_seen)

        if not qname:
            return

        app = identify_app(domain=qname, dst_port=53, proto="DNS")
        zone, zlabel = classify_subnet(client_ip, self.settings)
        now_ts = int(time.time())
        event = {
            "ts": now_ts,
            "src_ip": client_ip,
            "dst_ip": self.status["bind_ip"] or "",
            "dst_port": self.settings.dns_port,
            "proto": f"DNS/{proto}",
            "domain": qname,
            "app_id": app["id"],
            "app_name": app["name"],
            "category": app["category"],
            "is_noise": app["is_noise"],
            "bytes": 128,
            "direction": "out",
            "source": "dns",
            "subnet_zone": zone,
            "subnet_label": zlabel,
        }
        try:
            self.event_queue.put_nowait(event)
        except asyncio.QueueFull:
            pass

        if self.dns_queue is not None:
            dns_row = {
                "ts": now_ts,
                "client_ip": client_ip,
                "domain": qname,
                "qtype": qtype,
                "dns_server": dns_server,
                "rcode": rcode,
                "response_summary": response_summary,
                "response_ms": round(response_ms, 2) if response_ms is not None else None,
                "cached": cached,
                "blocked": False,
                "app_id": app["id"],
                "source": "dns",
            }
            try:
                self.dns_queue.put_nowait(dns_row)
            except asyncio.QueueFull:
                pass

        if rcode == "NXDOMAIN" and self.alert_engine is not None:
            self.alert_engine.record_nxdomain(client_ip, qname)

    async def _forward_query(self, data: bytes, client_ip: str, via_tcp: bool) -> bytes | None:
        qinfo = parse_dns_details(data)
        qname = qinfo["questions"][0] if qinfo["questions"] else ""
        qtype = qinfo["qtype"]
        proto = "TCP" if via_tcp else "UDP"
        t0 = time.perf_counter()

        # Controleer korte in-memory DNS-cache (max 30s) voor snelle responses
        if qname and not via_tcp and len(data) >= 12:
            ckey = (qname, qtype)
            cached_entry = self._wire_cache.get(ckey)
            if cached_entry is not None:
                c_bytes, exp, c_summary = cached_entry
                if time.monotonic() <= exp and len(c_bytes) >= 12:
                    self._wire_cache.move_to_end(ckey)
                    self.status["cache_hits"] += 1
                    resp = data[:2] + c_bytes[2:]
                    elapsed_ms = (time.perf_counter() - t0) * 1000.0
                    self._emit_records(
                        client_ip,
                        qname,
                        qtype,
                        proto,
                        self.status["bind_ip"] or "cache",
                        "NOERROR",
                        c_summary,
                        elapsed_ms,
                        cached=True,
                    )
                    return resp
                self._wire_cache.pop(ckey, None)

        upstreams = self._select_upstreams(qname, self.status["bind_ip"])
        used_upstream = upstreams[0] if upstreams else ""
        for upstream in upstreams:
            try:
                used_upstream = upstream
                if via_tcp:
                    resp = await _forward_tcp(upstream, data)
                else:
                    resp = await _forward_udp(upstream, data)
                    if len(resp) >= 4 and (resp[2] & 0x02):
                        resp = await _forward_tcp(upstream, data)
                elapsed_ms = (time.perf_counter() - t0) * 1000.0
                rinfo = parse_dns_details(resp)
                for rname, rip in rinfo["a_records"]:
                    self.domain_cache.set(rip, rname)

                # Cache succesvolle UDP-antwoorden kort (max 30s)
                if (
                    qname
                    and not via_tcp
                    and rinfo["rcode"] == "NOERROR"
                    and rinfo["min_ttl"] > 0
                    and len(resp) <= 512
                ):
                    ttl = min(30.0, float(rinfo["min_ttl"]))
                    self._wire_cache[(qname, qtype)] = (resp, time.monotonic() + ttl, rinfo["response_summary"])
                    while len(self._wire_cache) > 2048:
                        self._wire_cache.popitem(last=False)

                self._emit_records(
                    client_ip,
                    qname,
                    qtype,
                    proto,
                    upstream,
                    rinfo["rcode"],
                    rinfo["response_summary"],
                    elapsed_ms,
                    cached=False,
                )
                return resp
            except Exception:
                continue

        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        self._emit_records(client_ip, qname, qtype, proto, used_upstream, "SERVFAIL", "Upstream timeout", elapsed_ms, cached=False)
        return None

    async def _handle_udp(
        self,
        data: bytes,
        addr: tuple[str, int],
        transport: asyncio.DatagramTransport,
    ) -> None:
        client_ip = addr[0]
        resp = await self._forward_query(data, client_ip, via_tcp=False)
        if resp is not None:
            transport.sendto(resp, addr)
        elif len(data) >= 12:
            txid = data[:2]
            flags = struct.pack("!H", 0x8182)
            servfail = txid + flags + data[4:6] + b"\x00\x00\x00\x00\x00\x00" + data[12:]
            transport.sendto(servfail, addr)

    async def _handle_tcp_client(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        peer = writer.get_extra_info("peername")
        client_ip = peer[0] if peer else ""
        try:
            while True:
                hdr = await asyncio.wait_for(reader.readexactly(2), timeout=5.0)
                qlen = struct.unpack("!H", hdr)[0]
                if qlen == 0 or qlen > 8192:
                    break
                data = await asyncio.wait_for(reader.readexactly(qlen), timeout=5.0)
                resp = await self._forward_query(data, client_ip, via_tcp=True)
                if resp is None:
                    break
                writer.write(struct.pack("!H", len(resp)) + resp)
                await writer.drain()
        except (asyncio.IncompleteReadError, asyncio.TimeoutError, OSError):
            pass
        finally:
            writer.close()
            try:
                await writer.wait_closed()
            except Exception:
                pass

    async def start(self) -> None:
        if not self.settings.enable_dns_monitor:
            self.status["error"] = "Uitgeschakeld via ENABLE_DNS_MONITOR=false"
            return

        bind_ip = resolve_dns_bind_ip(self.settings)
        if not bind_ip:
            self.status["error"] = f"Geen IPv4-adres gevonden op interface {self.settings.interface_1}"
            logger.warning("DNS-monitor kon niet binden: %s", self.status["error"])
            return

        self.status["bind_ip"] = bind_ip
        self.status["upstreams"] = [u for u in self.settings.upstream_dns if u != bind_ip]
        loop = asyncio.get_running_loop()

        try:
            transport, _ = await loop.create_datagram_endpoint(
                lambda: _NetScopeUDPServer(self),
                local_addr=(bind_ip, self.settings.dns_port),
                family=socket.AF_INET,
            )
            self._udp_transport = transport  # type: ignore[assignment]
            self._tcp_server = await asyncio.start_server(
                self._handle_tcp_client,
                host=bind_ip,
                port=self.settings.dns_port,
                family=socket.AF_INET,
            )
            self.status["running"] = True
            self.status["error"] = ""
            logger.info("LAN DNS-monitor actief op %s:%s -> %s", bind_ip, self.settings.dns_port, self.status["upstreams"])
        except OSError as exc:
            if self._udp_transport is not None:
                self._udp_transport.close()
                self._udp_transport = None
            self.status["running"] = False
            self.status["error"] = f"Poort {bind_ip}:{self.settings.dns_port} bezet of geen rechten ({exc})"
            logger.warning("DNS-monitor niet gestart: %s", self.status["error"])

    async def stop(self) -> None:
        if self._udp_transport is not None:
            self._udp_transport.close()
            self._udp_transport = None
        if self._tcp_server is not None:
            self._tcp_server.close()
            try:
                await self._tcp_server.wait_closed()
            except Exception:
                pass
            self._tcp_server = None
        self.status["running"] = False


class AdGuardSync:
    """Optionele poller voor een bestaande AdGuard Home installatie."""

    def __init__(
        self,
        settings: Settings,
        event_queue: asyncio.Queue[dict[str, Any]],
        dns_queue: asyncio.Queue[dict[str, Any]] | None = None,
    ) -> None:
        self.settings = settings
        self.event_queue = event_queue
        self.dns_queue = dns_queue
        self.running = False
        self._last_seen_key = ""
        self.status: dict[str, Any] = {
            "enabled": bool(settings.adguard_url),
            "connected": False,
            "error": "",
            "synced_events": 0,
        }

    def _fetch_querylog(self) -> list[dict[str, Any]]:
        url = f"{self.settings.adguard_url}/control/querylog?limit=100"
        req = urllib.request.Request(url, method="GET")
        if self.settings.adguard_auth:
            token = base64.b64encode(self.settings.adguard_auth.encode("utf-8")).decode("ascii")
            req.add_header("Authorization", f"Basic {token}")
        with urllib.request.urlopen(req, timeout=5) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        return list(payload.get("data") or [])

    async def run(self) -> None:
        if not self.settings.adguard_url:
            return
        self.running = True
        while self.running:
            try:
                items = await asyncio.to_thread(self._fetch_querylog)
                self.status["connected"] = True
                self.status["error"] = ""
                new_items: list[tuple[str, str, str, dict[str, Any]]] = []
                for entry in items:
                    qinfo = entry.get("question") or {}
                    qname = str(qinfo.get("name") or "").lower().rstrip(".")
                    client = str(entry.get("client") or "").strip()
                    t_str = str(entry.get("time") or "")
                    key = f"{t_str}|{client}|{qname}"
                    if key == self._last_seen_key:
                        break
                    if qname and client:
                        new_items.append((key, client, qname, entry))

                if new_items:
                    self._last_seen_key = new_items[0][0]
                    for _, client, qname, entry in reversed(new_items):
                        app = identify_app(domain=qname, dst_port=53, proto="DNS")
                        zone, zlabel = classify_subnet(client, self.settings)
                        now_ts = int(time.time())
                        ev = {
                            "ts": now_ts,
                            "src_ip": client,
                            "dst_ip": "",
                            "dst_port": 53,
                            "proto": "AdGuard",
                            "domain": qname,
                            "app_id": app["id"],
                            "app_name": app["name"],
                            "category": app["category"],
                            "is_noise": app["is_noise"],
                            "bytes": 128,
                            "direction": "out",
                            "source": "adguard",
                            "subnet_zone": zone,
                            "subnet_label": zlabel,
                        }
                        try:
                            self.event_queue.put_nowait(ev)
                            self.status["synced_events"] += 1
                        except asyncio.QueueFull:
                            break

                        if self.dns_queue is not None:
                            qtype = str((entry.get("question") or {}).get("type") or "A")
                            rule = entry.get("rule") or ""
                            reason = str(entry.get("reason") or "")
                            is_blocked = bool(rule or "Filtered" in reason)
                            rcode = "BLOCKED" if is_blocked else str((entry.get("response") or {}).get("rcode") or "NOERROR")
                            elapsed_ms = entry.get("elapsedMs")
                            try:
                                resp_ms = round(float(elapsed_ms), 2) if elapsed_ms is not None else None
                            except (TypeError, ValueError):
                                resp_ms = None
                            dns_row = {
                                "ts": now_ts,
                                "client_ip": client,
                                "domain": qname,
                                "qtype": qtype,
                                "dns_server": "AdGuard Home",
                                "rcode": rcode,
                                "response_summary": "Geblokkeerd" if is_blocked else rcode,
                                "response_ms": resp_ms,
                                "cached": bool(entry.get("cached")),
                                "blocked": is_blocked,
                                "app_id": app["id"],
                                "source": "adguard",
                            }
                            try:
                                self.dns_queue.put_nowait(dns_row)
                            except asyncio.QueueFull:
                                pass
            except Exception as exc:
                self.status["connected"] = False
                self.status["error"] = str(exc)
            await asyncio.sleep(10)

    def stop(self) -> None:
        self.running = False
