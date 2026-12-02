"""Beveiligings- en netwerkmeldingen-engine met onderscheid tussen bevestigde events en patronen."""

from __future__ import annotations

import time
from collections import defaultdict, deque
from typing import Any

from .database import Database


class AlertEngine:
    """Detecteert netwerkgebeurtenissen en afwijkende patronen zonder ongefundeerde claims."""

    def __init__(self, db: Database) -> None:
        self.db = db
        self.baseline_ready = False
        self._nx_events: dict[str, deque[tuple[float, str]]] = defaultdict(deque)
        self._port_hits: dict[tuple[str, str], deque[tuple[float, int]]] = defaultdict(deque)
        self._bw_spike_streak = 0

    def on_new_device(self, ip: str, mac: str, hostname: str, vendor: str, zone: str) -> None:
        if not self.baseline_ready or zone == "docker":
            return
        label = hostname or vendor or ip
        self.db.create_alert(
            severity="info",
            category="new_device",
            title=f"Nieuw apparaat gedetecteerd: {label}",
            description=(
                f"Apparaat {ip} ({mac or 'geen MAC'}, {vendor or 'onbekende fabrikant'}) "
                f"is nieuw waargenomen in zone '{zone}'."
            ),
            device_ip=ip,
            evidence={"ip": ip, "mac": mac, "hostname": hostname, "vendor": vendor, "zone": zone},
            suggested_action="Controleer in Apparaten of je dit apparaat herkent en geef het eventueel een eigen naam.",
            is_confirmed=True,
            dedupe_key=f"new_device:{ip}:{mac}",
            cooldown_seconds=86400,
        )

    def on_mac_change(self, ip: str, old_mac: str, new_mac: str) -> None:
        if not old_mac or not new_mac or old_mac == new_mac:
            return
        self.db.create_alert(
            severity="warning",
            category="ip_conflict",
            title=f"MAC-adres gewijzigd op {ip}",
            description=(
                f"Het bekende MAC-adres voor {ip} is gewijzigd van {old_mac} naar {new_mac}. "
                "Dit kan duiden op een IP-conflict, nieuwe hardware of privé-MAC-rotatie."
            ),
            device_ip=ip,
            evidence={"ip": ip, "old_mac": old_mac, "new_mac": new_mac},
            suggested_action="Controleer de DHCP-tabel van je router op dubbele IP-toewijzingen.",
            is_confirmed=True,
            dedupe_key=f"mac_change:{ip}:{new_mac}",
            cooldown_seconds=3600,
        )

    def on_wan_outage(self, consecutive_failures: int, details: str = "") -> None:
        self.db.create_alert(
            severity="critical",
            category="wan_outage",
            title="Internetverbinding verbroken / onbereikbaar",
            description=(
                f"Meerdere opeenvolgende WAN-checks ({consecutive_failures}x) naar 1.1.1.1 zijn mislukt. "
                + (details or "")
            ).strip(),
            device_ip="",
            evidence={"consecutive_failures": consecutive_failures, "details": details},
            suggested_action="Controleer de kabel tussen ASUS router en Ziggo modem of bekijk Network Map.",
            is_confirmed=True,
            dedupe_key="wan_outage",
            cooldown_seconds=900,
        )

    def on_double_nat_detected(self, inner_gw: str, outer_gw: str) -> None:
        self.db.create_alert(
            severity="info",
            category="double_nat",
            title="Double NAT configuratie actief",
            description=(
                f"Er zijn twee opeenvolgende privé-routers gedetecteerd: Hop 1 ({inner_gw}) "
                f"en Hop 2 ({outer_gw})."
            ),
            device_ip=outer_gw,
            evidence={"inner_gateway": inner_gw, "outer_gateway": outer_gw},
            suggested_action="Voor Pterodactyl game servers: stel port forwarding in op zowel modem als router.",
            is_confirmed=True,
            dedupe_key=f"double_nat:{inner_gw}:{outer_gw}",
            cooldown_seconds=7 * 86400,
        )

    def record_nxdomain(self, client_ip: str, domain: str) -> None:
        if not client_ip:
            return
        now = time.monotonic()
        dq = self._nx_events[client_ip]
        dq.append((now, domain))
        while dq and (now - dq[0][0]) > 300.0:
            dq.popleft()
        if len(dq) >= 25:
            sample_domains = sorted({d for _, d in list(dq)[-10:] if d})
            self.db.create_alert(
                severity="warning",
                category="dns_anomaly",
                title=f"Opvallend veel mislukte DNS-queries (NXDOMAIN) vanaf {client_ip}",
                description=(
                    f"Apparaat {client_ip} ontving {len(dq)} NXDOMAIN-antwoorden in 5 minuten. "
                    "Dit is een opvallend patroon (niet automatisch kwaadaardig; vaak een kapotte app of tracker)."
                ),
                device_ip=client_ip,
                evidence={"count_5m": len(dq), "sample_domains": sample_domains},
                suggested_action="Bekijk de DNS Analytics voor dit apparaat om te zien welk domein blijft mislukken.",
                is_confirmed=False,
                dedupe_key=f"nxdomain_spike:{client_ip}",
                cooldown_seconds=1800,
            )

    def record_port_activity(self, src_ip: str, dst_ip: str, dst_port: int) -> None:
        if not src_ip or not dst_ip or not dst_port:
            return
        now = time.monotonic()
        key = (src_ip, dst_ip)
        dq = self._port_hits[key]
        dq.append((now, dst_port))
        while dq and (now - dq[0][0]) > 60.0:
            dq.popleft()
        unique_ports = {p for _, p in dq}
        if len(unique_ports) >= 20:
            self.db.create_alert(
                severity="warning",
                category="port_scan_pattern",
                title=f"Veel verschillende doelpoorten vanaf {src_ip}",
                description=(
                    f"{src_ip} maakte binnen 60 seconden verbinding met {len(unique_ports)} unieke poorten "
                    f"op {dst_ip}. Dit lijkt op een scan-patroon of P2P-verkeer."
                ),
                device_ip=src_ip,
                evidence={"dst_ip": dst_ip, "unique_ports_60s": len(unique_ports), "sample_ports": sorted(unique_ports)[:15]},
                suggested_action="Controleer in Live Activiteit welk proces of welke applicatie op dit apparaat draait.",
                is_confirmed=False,
                dedupe_key=f"port_probe:{src_ip}:{dst_ip}",
                cooldown_seconds=1800,
            )

    def record_bandwidth_sample(
        self,
        rx_bps: float,
        tx_bps: float,
        avg_rx_bps: float,
        avg_tx_bps: float,
    ) -> None:
        threshold_rx = max(25_000_000.0, avg_rx_bps * 5.0)
        threshold_tx = max(15_000_000.0, avg_tx_bps * 5.0)
        if rx_bps > threshold_rx or tx_bps > threshold_tx:
            self._bw_spike_streak += 1
        else:
            self._bw_spike_streak = 0

        if self._bw_spike_streak >= 3:
            is_rx = rx_bps > threshold_rx
            speed = rx_bps if is_rx else tx_bps
            avg = avg_rx_bps if is_rx else avg_tx_bps
            direction = "Download" if is_rx else "Upload"
            self.db.create_alert(
                severity="info",
                category="traffic_spike",
                title=f"Aanhoudende {direction.lower()}-piek gedetecteerd",
                description=(
                    f"De {direction.lower()}-snelheid ligt langdurig ruim boven het gemiddelde "
                    f"({round(speed / 1e6, 1)} Mbps vs. gem. {round(avg / 1e6, 1)} Mbps)."
                ),
                device_ip="",
                evidence={"direction": direction, "current_bps": round(speed, 1), "avg_bps": round(avg, 1)},
                suggested_action="Klik op de piek in de bandbreedtegrafiek om het verkeer op dat tijdstip te inspecteren.",
                is_confirmed=False,
                dedupe_key=f"bw_spike:{direction}",
                cooldown_seconds=1800,
            )
