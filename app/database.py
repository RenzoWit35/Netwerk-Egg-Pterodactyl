"""Thread-safe SQLite-opslaglaag voor apparaten, activiteit, bandbreedte, DNS, health en meldingen."""

from __future__ import annotations

import json
import os
import sqlite3
import threading
import time
from typing import Any

from .app_catalog import APPS


class Database:
    """Beheert de SQLite-database in WAL-modus met idempotente schema-migraties."""

    def __init__(self, db_path: str) -> None:
        self.db_path = db_path
        parent = os.path.dirname(os.path.abspath(db_path))
        if parent:
            os.makedirs(parent, exist_ok=True)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(db_path, check_same_thread=False, timeout=30.0)
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            self._conn.execute("PRAGMA journal_mode=WAL;")
            self._conn.execute("PRAGMA synchronous=NORMAL;")
            self._conn.execute("PRAGMA busy_timeout=5000;")
            self._init_schema()

    def _ensure_columns(self, table: str, columns: list[tuple[str, str]]) -> None:
        existing = {
            row["name"]
            for row in self._conn.execute(f"PRAGMA table_info({table})").fetchall()
        }
        for col_name, col_def in columns:
            if col_name not in existing:
                self._conn.execute(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_def}")

    def _init_schema(self) -> None:
        self._conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS devices (
                ip TEXT PRIMARY KEY,
                mac TEXT DEFAULT '',
                hostname TEXT DEFAULT '',
                custom_name TEXT DEFAULT '',
                vendor TEXT DEFAULT '',
                device_type TEXT DEFAULT 'unknown',
                subnet_zone TEXT DEFAULT 'inner_lan',
                subnet_label TEXT DEFAULT 'Lokaal LAN',
                interface TEXT DEFAULT '',
                first_seen INTEGER NOT NULL,
                last_seen INTEGER NOT NULL,
                bytes_in INTEGER DEFAULT 0,
                bytes_out INTEGER DEFAULT 0,
                query_count INTEGER DEFAULT 0,
                is_online INTEGER DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS activity_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ts INTEGER NOT NULL,
                src_ip TEXT NOT NULL,
                dst_ip TEXT DEFAULT '',
                dst_port INTEGER DEFAULT 0,
                proto TEXT DEFAULT '',
                domain TEXT DEFAULT '',
                app_id TEXT NOT NULL,
                app_name TEXT NOT NULL,
                category TEXT DEFAULT 'other',
                bytes INTEGER DEFAULT 0,
                source TEXT NOT NULL,
                is_noise INTEGER DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS bandwidth_samples (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ts INTEGER NOT NULL,
                interface TEXT NOT NULL,
                rx_bps REAL NOT NULL,
                tx_bps REAL NOT NULL
            );

            CREATE TABLE IF NOT EXISTS kv_settings (
                key TEXT PRIMARY KEY,
                value TEXT DEFAULT ''
            );

            CREATE TABLE IF NOT EXISTS device_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ip TEXT NOT NULL,
                event_type TEXT NOT NULL,
                ts INTEGER NOT NULL,
                details TEXT DEFAULT ''
            );

            CREATE TABLE IF NOT EXISTS dns_queries (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ts INTEGER NOT NULL,
                client_ip TEXT NOT NULL,
                domain TEXT NOT NULL,
                qtype TEXT DEFAULT 'A',
                dns_server TEXT DEFAULT '',
                rcode TEXT DEFAULT 'NOERROR',
                response_summary TEXT DEFAULT '',
                response_ms REAL,
                cached INTEGER DEFAULT 0,
                blocked INTEGER DEFAULT 0,
                app_id TEXT DEFAULT 'dns',
                source TEXT DEFAULT 'dns'
            );

            CREATE TABLE IF NOT EXISTS alerts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ts INTEGER NOT NULL,
                severity TEXT NOT NULL,
                category TEXT NOT NULL,
                title TEXT NOT NULL,
                description TEXT NOT NULL,
                device_ip TEXT DEFAULT '',
                evidence_json TEXT DEFAULT '{}',
                suggested_action TEXT DEFAULT '',
                status TEXT DEFAULT 'open',
                is_confirmed INTEGER DEFAULT 1,
                updated_at INTEGER NOT NULL,
                dedupe_key TEXT DEFAULT ''
            );

            CREATE TABLE IF NOT EXISTS health_samples (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ts INTEGER NOT NULL,
                online INTEGER NOT NULL,
                latency_ms REAL,
                packet_loss_pct REAL,
                jitter_ms REAL,
                gateway_ms REAL,
                dns_ms REAL
            );
            """
        )

        # Veilige v1 -> v2 kolom-migraties
        self._ensure_columns(
            "devices",
            [
                ("ipv6", "TEXT DEFAULT ''"),
                ("status", "TEXT DEFAULT 'online'"),
                ("last_status_change", "INTEGER DEFAULT 0"),
                ("online_seconds", "INTEGER DEFAULT 0"),
                ("connection_type", "TEXT DEFAULT 'unknown'"),
                ("notes", "TEXT DEFAULT ''"),
            ],
        )
        self._ensure_columns(
            "activity_events",
            [("direction", "TEXT DEFAULT 'out'")],
        )
        self._ensure_columns(
            "bandwidth_samples",
            [
                ("rx_bytes_delta", "INTEGER DEFAULT 0"),
                ("tx_bytes_delta", "INTEGER DEFAULT 0"),
                ("rx_pps", "REAL DEFAULT 0"),
                ("tx_pps", "REAL DEFAULT 0"),
                ("interval_sec", "REAL DEFAULT 2.0"),
            ],
        )

        self._conn.executescript(
            """
            CREATE INDEX IF NOT EXISTS idx_activity_ts ON activity_events(ts DESC);
            CREATE INDEX IF NOT EXISTS idx_activity_app ON activity_events(app_id, ts DESC);
            CREATE INDEX IF NOT EXISTS idx_activity_src ON activity_events(src_ip, ts DESC);
            CREATE INDEX IF NOT EXISTS idx_bw_iface_ts ON bandwidth_samples(interface, ts DESC);
            CREATE INDEX IF NOT EXISTS idx_dev_sess_ip ON device_sessions(ip, ts DESC);
            CREATE INDEX IF NOT EXISTS idx_dev_sess_ts ON device_sessions(ts DESC);
            CREATE INDEX IF NOT EXISTS idx_dns_ts ON dns_queries(ts DESC);
            CREATE INDEX IF NOT EXISTS idx_dns_client ON dns_queries(client_ip, ts DESC);
            CREATE INDEX IF NOT EXISTS idx_dns_domain ON dns_queries(domain, ts DESC);
            CREATE INDEX IF NOT EXISTS idx_alerts_status ON alerts(status, ts DESC);
            CREATE INDEX IF NOT EXISTS idx_alerts_dedupe ON alerts(dedupe_key, ts DESC);
            CREATE INDEX IF NOT EXISTS idx_health_ts ON health_samples(ts DESC);
            """
        )
        self._conn.commit()

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    def upsert_device(
        self,
        ip: str,
        mac: str = "",
        hostname: str = "",
        vendor: str = "",
        device_type: str = "unknown",
        subnet_zone: str = "inner_lan",
        subnet_label: str = "Lokaal LAN",
        interface: str = "",
        is_online: int = 1,
        now: int | None = None,
        ipv6: str = "",
        connection_type: str = "",
    ) -> None:
        if not ip:
            return
        ts = int(now or time.time())
        new_status = "online" if is_online else "offline"
        with self._lock:
            row = self._conn.execute(
                "SELECT mac, hostname, vendor, device_type, ipv6, status, last_seen, last_status_change, online_seconds, connection_type FROM devices WHERE ip = ?",
                (ip,),
            ).fetchone()
            if row is None:
                conn_type = connection_type or ("docker" if subnet_zone == "docker" else "unknown")
                self._conn.execute(
                    """
                    INSERT INTO devices (
                        ip, mac, hostname, custom_name, vendor, device_type,
                        subnet_zone, subnet_label, interface, first_seen, last_seen,
                        is_online, ipv6, status, last_status_change, online_seconds, connection_type
                    ) VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
                    """,
                    (
                        ip,
                        mac or "",
                        hostname or "",
                        vendor or "",
                        device_type or "unknown",
                        subnet_zone,
                        subnet_label,
                        interface or "",
                        ts,
                        ts,
                        is_online,
                        ipv6 or "",
                        new_status,
                        ts,
                        conn_type,
                    ),
                )
                self._conn.execute(
                    "INSERT INTO device_sessions (ip, event_type, ts, details) VALUES (?, 'discovered', ?, ?)",
                    (ip, ts, f"{subnet_label} ({interface or 'net'})"),
                )
            else:
                new_mac = mac if mac else row["mac"]
                new_host = hostname if hostname else row["hostname"]
                new_vendor = vendor if vendor else row["vendor"]
                new_ipv6 = ipv6 if ipv6 else (row["ipv6"] or "")
                new_conn = connection_type if connection_type else (row["connection_type"] or "unknown")
                if row["device_type"] and row["device_type"] != "unknown":
                    new_type = row["device_type"]
                else:
                    new_type = device_type or "unknown"

                prev_status = row["status"] or "online"
                last_change = row["last_status_change"] or row["last_seen"] or ts
                online_sec = int(row["online_seconds"] or 0)
                if prev_status == "online" and is_online:
                    elapsed = max(0, min(600, ts - int(row["last_seen"] or ts)))
                    online_sec += elapsed
                elif prev_status != "online" and is_online:
                    last_change = ts
                    self._conn.execute(
                        "INSERT INTO device_sessions (ip, event_type, ts, details) VALUES (?, 'connected', ?, ?)",
                        (ip, ts, f"Opnieuw verbonden ({subnet_label})"),
                    )

                self._conn.execute(
                    """
                    UPDATE devices
                    SET mac = ?, hostname = ?, vendor = ?, device_type = ?,
                        subnet_zone = ?, subnet_label = ?, interface = COALESCE(NULLIF(?, ''), interface),
                        last_seen = ?, is_online = ?, ipv6 = ?, status = ?,
                        last_status_change = ?, online_seconds = ?, connection_type = ?
                    WHERE ip = ?
                    """,
                    (
                        new_mac,
                        new_host,
                        new_vendor,
                        new_type,
                        subnet_zone,
                        subnet_label,
                        interface or "",
                        ts,
                        is_online,
                        new_ipv6,
                        new_status if is_online else prev_status,
                        last_change,
                        online_sec,
                        new_conn,
                        ip,
                    ),
                )
            self._conn.commit()

    def mark_stale_offline(self, cutoff_seconds: int = 600, recent_seconds: int = 300) -> list[dict[str, Any]]:
        """Werk apparaatstatus bij naar recently_disconnected en offline op basis van laatste activiteit."""
        now = int(time.time())
        recent_cutoff = now - recent_seconds
        offline_cutoff = now - cutoff_seconds
        transitions: list[dict[str, Any]] = []
        with self._lock:
            to_recent = self._conn.execute(
                "SELECT ip, last_seen FROM devices WHERE status = 'online' AND last_seen < ? AND last_seen >= ?",
                (recent_cutoff, offline_cutoff),
            ).fetchall()
            for r in to_recent:
                self._conn.execute(
                    "UPDATE devices SET status = 'recently_disconnected', is_online = 0, last_status_change = ? WHERE ip = ?",
                    (now, r["ip"]),
                )
                self._conn.execute(
                    "INSERT INTO device_sessions (ip, event_type, ts, details) VALUES (?, 'disconnected', ?, 'Geen recent verkeer')",
                    (r["ip"], now),
                )
                transitions.append({"ip": r["ip"], "status": "recently_disconnected"})

            to_offline = self._conn.execute(
                "SELECT ip, status FROM devices WHERE status IN ('online', 'recently_disconnected') AND last_seen < ?",
                (offline_cutoff,),
            ).fetchall()
            for r in to_offline:
                self._conn.execute(
                    "UPDATE devices SET status = 'offline', is_online = 0, last_status_change = ? WHERE ip = ?",
                    (now, r["ip"]),
                )
                if r["status"] == "online":
                    self._conn.execute(
                        "INSERT INTO device_sessions (ip, event_type, ts, details) VALUES (?, 'offline', ?, 'Timeout offline')",
                        (r["ip"], now),
                    )
                transitions.append({"ip": r["ip"], "status": "offline"})

            self._conn.commit()
        return transitions

    def update_device_custom(
        self,
        ip: str,
        custom_name: str | None = None,
        device_type: str | None = None,
        notes: str | None = None,
    ) -> dict[str, Any] | None:
        with self._lock:
            row = self._conn.execute("SELECT * FROM devices WHERE ip = ?", (ip,)).fetchone()
            if row is None:
                return None
            new_name = row["custom_name"] if custom_name is None else custom_name.strip()[:64]
            new_type = row["device_type"] if device_type is None else (device_type.strip()[:32] or "unknown")
            new_notes = (row["notes"] or "") if notes is None else notes.strip()[:512]
            self._conn.execute(
                "UPDATE devices SET custom_name = ?, device_type = ?, notes = ? WHERE ip = ?",
                (new_name, new_type, new_notes, ip),
            )
            self._conn.commit()
            updated = self._conn.execute("SELECT * FROM devices WHERE ip = ?", (ip,)).fetchone()
            return dict(updated) if updated else None

    def record_events_batch(self, events: list[dict[str, Any]]) -> None:
        if not events:
            return
        now = int(time.time())
        with self._lock:
            event_rows = []
            device_bumps: dict[str, list[Any]] = {}
            for ev in events:
                ts = int(ev.get("ts") or now)
                src_ip = str(ev.get("src_ip") or "").strip()
                if not src_ip:
                    continue
                app_id = str(ev.get("app_id") or "other")
                app_info = APPS.get(app_id, APPS["other"])
                app_name = str(ev.get("app_name") or app_info["name"])
                category = str(ev.get("category") or app_info["category"])
                is_noise = int(bool(ev.get("is_noise", app_info.get("is_noise", False))))
                b_size = int(ev.get("bytes") or 0)
                direction = str(ev.get("direction") or "out").lower()
                if direction not in ("in", "out"):
                    direction = "out"
                event_rows.append(
                    (
                        ts,
                        src_ip,
                        str(ev.get("dst_ip") or ""),
                        int(ev.get("dst_port") or 0),
                        str(ev.get("proto") or ""),
                        str(ev.get("domain") or ""),
                        app_id,
                        app_name,
                        category,
                        b_size,
                        str(ev.get("source") or "sniffer"),
                        is_noise,
                        direction,
                    )
                )
                zone = str(ev.get("subnet_zone") or "inner_lan")
                zlabel = str(ev.get("subnet_label") or "Lokaal LAN")
                cur = device_bumps.get(src_ip)
                if cur is None:
                    cur = [0, 0, 0, zone, zlabel, ts]
                    device_bumps[src_ip] = cur
                cur[0] += 1
                if direction == "in":
                    cur[1] += b_size
                else:
                    cur[2] += b_size
                if ts > cur[5]:
                    cur[5] = ts

            if event_rows:
                self._conn.executemany(
                    """
                    INSERT INTO activity_events (
                        ts, src_ip, dst_ip, dst_port, proto, domain,
                        app_id, app_name, category, bytes, source, is_noise, direction
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    event_rows,
                )

            for ip, (cnt, bin_sum, bout_sum, zone, zlabel, last_ts) in device_bumps.items():
                existing = self._conn.execute("SELECT ip, status FROM devices WHERE ip = ?", (ip,)).fetchone()
                if existing is None:
                    dtype = "docker" if zone == "docker" else "unknown"
                    self._conn.execute(
                        """
                        INSERT INTO devices (
                            ip, device_type, subnet_zone, subnet_label,
                            first_seen, last_seen, bytes_in, bytes_out, query_count,
                            is_online, status, last_status_change
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'online', ?)
                        """,
                        (ip, dtype, zone, zlabel, last_ts, last_ts, bin_sum, bout_sum, cnt, last_ts),
                    )
                    self._conn.execute(
                        "INSERT INTO device_sessions (ip, event_type, ts, details) VALUES (?, 'discovered', ?, ?)",
                        (ip, last_ts, f"Eerste verkeer gedetecteerd ({zlabel})"),
                    )
                else:
                    if existing["status"] != "online":
                        self._conn.execute(
                            "INSERT INTO device_sessions (ip, event_type, ts, details) VALUES (?, 'connected', ?, 'Verkeer hervat')",
                            (ip, last_ts),
                        )
                    self._conn.execute(
                        """
                        UPDATE devices
                        SET last_seen = MAX(last_seen, ?),
                            bytes_in = bytes_in + ?,
                            bytes_out = bytes_out + ?,
                            query_count = query_count + ?,
                            is_online = 1,
                            status = 'online'
                        WHERE ip = ?
                        """,
                        (last_ts, bin_sum, bout_sum, cnt, ip),
                    )
            self._conn.commit()

    def record_bandwidth(
        self,
        ts: int,
        interface: str,
        rx_bps: float,
        tx_bps: float,
        rx_bytes_delta: int = 0,
        tx_bytes_delta: int = 0,
        rx_pps: float = 0.0,
        tx_pps: float = 0.0,
        interval_sec: float = 2.0,
    ) -> None:
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO bandwidth_samples (
                    ts, interface, rx_bps, tx_bps,
                    rx_bytes_delta, tx_bytes_delta, rx_pps, tx_pps, interval_sec
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    int(ts),
                    interface,
                    float(rx_bps),
                    float(tx_bps),
                    int(rx_bytes_delta),
                    int(tx_bytes_delta),
                    float(rx_pps),
                    float(tx_pps),
                    float(interval_sec),
                ),
            )
            self._conn.commit()

    def record_dns_batch(self, rows: list[dict[str, Any]]) -> None:
        if not rows:
            return
        now = int(time.time())
        with self._lock:
            data = []
            for r in rows:
                data.append(
                    (
                        int(r.get("ts") or now),
                        str(r.get("client_ip") or ""),
                        str(r.get("domain") or ""),
                        str(r.get("qtype") or "A"),
                        str(r.get("dns_server") or ""),
                        str(r.get("rcode") or "NOERROR"),
                        str(r.get("response_summary") or ""),
                        r.get("response_ms"),
                        int(bool(r.get("cached", False))),
                        int(bool(r.get("blocked", False))),
                        str(r.get("app_id") or "dns"),
                        str(r.get("source") or "dns"),
                    )
                )
            self._conn.executemany(
                """
                INSERT INTO dns_queries (
                    ts, client_ip, domain, qtype, dns_server, rcode,
                    response_summary, response_ms, cached, blocked, app_id, source
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                data,
            )
            self._conn.commit()

    def get_dns_analytics(
        self,
        window_seconds: int = 86400,
        device_ip: str = "all",
        qtype: str = "all",
        rcode: str = "all",
        search: str = "",
        limit: int = 100,
        offset: int = 0,
        bucket_start: int | None = None,
        bucket_end: int | None = None,
    ) -> dict[str, Any]:
        since = int(time.time()) - max(60, int(window_seconds))
        clauses: list[str] = []
        params: list[Any] = []
        if bucket_start is not None and bucket_end is not None:
            clauses.append("q.ts >= ? AND q.ts < ?")
            params.extend([int(bucket_start), int(bucket_end)])
        else:
            clauses.append("q.ts >= ?")
            params.append(since)
        if device_ip and device_ip != "all":
            clauses.append("q.client_ip = ?")
            params.append(device_ip)
        if qtype and qtype != "all":
            clauses.append("q.qtype = ?")
            params.append(qtype)
        if rcode and rcode != "all":
            if rcode == "FAILED":
                clauses.append("q.rcode != 'NOERROR'")
            else:
                clauses.append("q.rcode = ?")
                params.append(rcode)
        if search:
            like = f"%{search.strip().lower()}%"
            clauses.append("(LOWER(q.domain) LIKE ? OR LOWER(q.client_ip) LIKE ? OR LOWER(q.response_summary) LIKE ?)")
            params.extend([like, like, like])
        where_sql = " AND ".join(clauses)

        with self._lock:
            summary = self._conn.execute(
                """
                SELECT COUNT(*) AS total_queries,
                       AVG(response_ms) AS avg_response_ms,
                       SUM(CASE WHEN rcode = 'NXDOMAIN' THEN 1 ELSE 0 END) AS nxdomain_count,
                       SUM(CASE WHEN rcode NOT IN ('NOERROR', 'BLOCKED', 'NXDOMAIN') THEN 1 ELSE 0 END) AS error_count,
                       SUM(CASE WHEN blocked = 1 THEN 1 ELSE 0 END) AS blocked_count,
                       SUM(CASE WHEN cached = 1 THEN 1 ELSE 0 END) AS cache_hits,
                       COUNT(DISTINCT domain) AS unique_domains,
                       COUNT(DISTINCT client_ip) AS unique_clients
                FROM dns_queries
                WHERE ts >= ?
                """,
                (since,),
            ).fetchone()

            top_domains = self._conn.execute(
                """
                SELECT domain, MAX(app_id) AS app_id, COUNT(*) AS cnt,
                       AVG(response_ms) AS avg_ms,
                       SUM(CASE WHEN rcode = 'NXDOMAIN' THEN 1 ELSE 0 END) AS nx_cnt
                FROM dns_queries
                WHERE ts >= ? AND domain != ''
                GROUP BY domain
                ORDER BY cnt DESC
                LIMIT 15
                """,
                (since,),
            ).fetchall()

            top_failed_rows = self._conn.execute(
                """
                SELECT domain,
                       rcode,
                       COUNT(*) AS cnt,
                       COUNT(DISTINCT client_ip) AS client_count,
                       MAX(ts) AS last_ts,
                       MAX(app_id) AS app_id
                FROM dns_queries
                WHERE ts >= ? AND rcode != 'NOERROR' AND domain != ''
                GROUP BY domain, rcode
                ORDER BY cnt DESC
                LIMIT 10
                """,
                (since,),
            ).fetchall()

            upstream_rows = self._conn.execute(
                """
                SELECT COALESCE(NULLIF(dns_server, ''), 'unknown') AS dns_server,
                       COUNT(*) AS cnt,
                       AVG(response_ms) AS avg_ms,
                       SUM(CASE WHEN rcode != 'NOERROR' THEN 1 ELSE 0 END) AS failed_cnt,
                       SUM(CASE WHEN cached = 1 THEN 1 ELSE 0 END) AS cache_hits
                FROM dns_queries
                WHERE ts >= ?
                GROUP BY COALESCE(NULLIF(dns_server, ''), 'unknown')
                ORDER BY cnt DESC
                """,
                (since,),
            ).fetchall()

            rcode_rows = self._conn.execute(
                """
                SELECT rcode, COUNT(*) AS cnt
                FROM dns_queries
                WHERE ts >= ?
                GROUP BY rcode
                ORDER BY cnt DESC
                """,
                (since,),
            ).fetchall()

            top_clients = self._conn.execute(
                """
                SELECT q.client_ip AS ip,
                       COUNT(*) AS cnt,
                       SUM(CASE WHEN q.rcode != 'NOERROR' THEN 1 ELSE 0 END) AS failed_cnt,
                       AVG(q.response_ms) AS avg_ms,
                       COALESCE(NULLIF(d.custom_name, ''), NULLIF(d.hostname, ''), q.client_ip) AS display_name
                FROM dns_queries q
                LEFT JOIN devices d ON d.ip = q.client_ip
                WHERE q.ts >= ?
                GROUP BY q.client_ip
                ORDER BY cnt DESC
                LIMIT 12
                """,
                (since,),
            ).fetchall()

            qtype_rows = self._conn.execute(
                """
                SELECT qtype, COUNT(*) AS cnt
                FROM dns_queries
                WHERE ts >= ?
                GROUP BY qtype
                ORDER BY cnt DESC
                """,
                (since,),
            ).fetchall()

            bucket_sec = max(60, int(window_seconds) // 24)
            timeline_rows = self._conn.execute(
                """
                SELECT (ts / ?) * ? AS bucket_ts,
                       COUNT(*) AS total,
                       SUM(CASE WHEN rcode != 'NOERROR' THEN 1 ELSE 0 END) AS failed
                FROM dns_queries
                WHERE ts >= ?
                GROUP BY bucket_ts
                ORDER BY bucket_ts ASC
                """,
                (bucket_sec, bucket_sec, since),
            ).fetchall()

            filtered_total = self._conn.execute(
                f"SELECT COUNT(*) AS cnt FROM dns_queries q WHERE {where_sql}",
                params,
            ).fetchone()["cnt"]

            query_rows = self._conn.execute(
                f"""
                SELECT q.*,
                       COALESCE(NULLIF(d.custom_name, ''), NULLIF(d.hostname, ''), q.client_ip) AS device_name
                FROM dns_queries q
                LEFT JOIN devices d ON d.ip = q.client_ip
                WHERE {where_sql}
                ORDER BY q.ts DESC, q.id DESC
                LIMIT ? OFFSET ?
                """,
                params + [min(500, max(1, int(limit))), max(0, int(offset))],
            ).fetchall()

        total_q = int(summary["total_queries"] or 0) if summary else 0
        cache_hits = int(summary["cache_hits"] or 0) if summary else 0
        queries_out = []
        for qr in query_rows:
            item = dict(qr)
            meta = APPS.get(item.get("app_id") or "dns", APPS["dns"])
            item["app_name"] = meta["name"]
            item["color"] = meta["color"]
            queries_out.append(item)

        top_dom_out = []
        for r in top_domains:
            d = dict(r)
            meta = APPS.get(d.get("app_id") or "dns", APPS["dns"])
            d["app_name"] = meta["name"]
            d["color"] = meta["color"]
            d["avg_ms"] = round(d["avg_ms"], 1) if d["avg_ms"] is not None else None
            top_dom_out.append(d)

        top_failed_out = []
        for r in top_failed_rows:
            d = dict(r)
            meta = APPS.get(d.get("app_id") or "dns", APPS["dns"])
            d["app_name"] = meta["name"]
            d["color"] = meta["color"]
            top_failed_out.append(d)

        upstream_out = []
        for r in upstream_rows:
            u = dict(r)
            u["avg_ms"] = round(u["avg_ms"], 1) if u["avg_ms"] is not None else None
            u["failed_cnt"] = int(u["failed_cnt"] or 0)
            u["cache_hits"] = int(u["cache_hits"] or 0)
            upstream_out.append(u)

        timeline_out = []
        for r in timeline_rows:
            t = dict(r)
            t["bucket_end"] = int(t["bucket_ts"]) + bucket_sec
            timeline_out.append(t)

        return {
            "summary": {
                "total_queries": total_q,
                "queries_per_min": round(total_q / max(1.0, window_seconds / 60.0), 2),
                "avg_response_ms": round(summary["avg_response_ms"], 1) if (summary and summary["avg_response_ms"] is not None) else None,
                "nxdomain_count": int(summary["nxdomain_count"] or 0) if summary else 0,
                "error_count": int(summary["error_count"] or 0) if summary else 0,
                "blocked_count": int(summary["blocked_count"] or 0) if summary else 0,
                "cache_hits": cache_hits,
                "cache_hit_pct": round((cache_hits / total_q) * 100.0, 1) if total_q > 0 else None,
                "unique_domains": int(summary["unique_domains"] or 0) if summary else 0,
                "unique_clients": int(summary["unique_clients"] or 0) if summary else 0,
            },
            "top_domains": top_dom_out,
            "top_failed_domains": top_failed_out,
            "upstream_stats": upstream_out,
            "rcode_counts": [dict(r) for r in rcode_rows],
            "top_clients": [dict(r) for r in top_clients],
            "qtypes": [dict(r) for r in qtype_rows],
            "timeline": timeline_out,
            "bucket_seconds": bucket_sec,
            "queries": queries_out,
            "total_filtered": filtered_total,
        }

    def record_health_sample(
        self,
        ts: int,
        online: bool,
        latency_ms: float | None = None,
        packet_loss_pct: float | None = None,
        jitter_ms: float | None = None,
        gateway_ms: float | None = None,
        dns_ms: float | None = None,
    ) -> None:
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO health_samples (
                    ts, online, latency_ms, packet_loss_pct, jitter_ms, gateway_ms, dns_ms
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (int(ts), int(bool(online)), latency_ms, packet_loss_pct, jitter_ms, gateway_ms, dns_ms),
            )
            self._conn.commit()

    def get_health_summary(self, window_seconds: int = 86400) -> dict[str, Any]:
        since = int(time.time()) - max(60, int(window_seconds))
        with self._lock:
            latest = self._conn.execute(
                "SELECT * FROM health_samples ORDER BY ts DESC, id DESC LIMIT 1"
            ).fetchone()
            agg = self._conn.execute(
                """
                SELECT COUNT(*) AS total,
                       SUM(CASE WHEN online = 1 THEN 1 ELSE 0 END) AS up_count,
                       AVG(latency_ms) AS avg_latency_ms,
                       MIN(latency_ms) AS min_latency_ms,
                       MAX(latency_ms) AS max_latency_ms,
                       AVG(packet_loss_pct) AS avg_loss_pct,
                       AVG(jitter_ms) AS avg_jitter_ms,
                       AVG(gateway_ms) AS avg_gateway_ms,
                       AVG(dns_ms) AS avg_dns_ms
                FROM health_samples
                WHERE ts >= ?
                """,
                (since,),
            ).fetchone()
            last_outage = self._conn.execute(
                "SELECT ts FROM health_samples WHERE online = 0 ORDER BY ts DESC LIMIT 1"
            ).fetchone()
            outage_count = self._conn.execute(
                "SELECT COUNT(*) AS cnt FROM health_samples WHERE ts >= ? AND online = 0",
                (since,),
            ).fetchone()["cnt"]
            history = self._conn.execute(
                """
                SELECT ts, online, latency_ms, packet_loss_pct, jitter_ms, gateway_ms, dns_ms
                FROM health_samples
                WHERE ts >= ?
                ORDER BY ts DESC
                LIMIT 120
                """,
                (since,),
            ).fetchall()

        total = int(agg["total"] or 0) if agg else 0
        up_count = int(agg["up_count"] or 0) if agg else 0
        uptime_pct = round((up_count / total) * 100.0, 2) if total > 0 else None

        lat_dict = dict(latest) if latest else None
        status = "unknown"
        if lat_dict is not None:
            if not lat_dict["online"]:
                status = "offline"
            elif (lat_dict["packet_loss_pct"] or 0) >= 5.0 or (lat_dict["latency_ms"] or 0) >= 80.0:
                status = "degraded"
            else:
                status = "healthy"

        def _r2(val: Any) -> float | None:
            return round(float(val), 2) if val is not None else None

        return {
            "status": status,
            "online": bool(lat_dict["online"]) if lat_dict is not None else None,
            "latency_ms": lat_dict["latency_ms"] if lat_dict else None,
            "packet_loss_pct": lat_dict["packet_loss_pct"] if lat_dict else None,
            "jitter_ms": lat_dict["jitter_ms"] if lat_dict else None,
            "gateway_ms": lat_dict["gateway_ms"] if lat_dict else None,
            "dns_ms": lat_dict["dns_ms"] if lat_dict else None,
            "avg_latency_ms": _r2(agg["avg_latency_ms"]) if agg else None,
            "min_latency_ms": _r2(agg["min_latency_ms"]) if agg else None,
            "max_latency_ms": _r2(agg["max_latency_ms"]) if agg else None,
            "avg_loss_pct": _r2(agg["avg_loss_pct"]) if agg else None,
            "avg_jitter_ms": _r2(agg["avg_jitter_ms"]) if agg else None,
            "avg_gateway_ms": _r2(agg["avg_gateway_ms"]) if agg else None,
            "avg_dns_ms": _r2(agg["avg_dns_ms"]) if agg else None,
            "uptime_pct": uptime_pct,
            "sample_count": total,
            "last_interruption_ts": last_outage["ts"] if last_outage else None,
            "interruption_count": outage_count,
            "updated_at": lat_dict["ts"] if lat_dict else None,
            "history": [dict(r) for r in reversed(history)],
        }

    def create_alert(
        self,
        severity: str,
        category: str,
        title: str,
        description: str,
        device_ip: str = "",
        evidence: dict[str, Any] | None = None,
        suggested_action: str = "",
        is_confirmed: bool = True,
        dedupe_key: str = "",
        cooldown_seconds: int = 3600,
        ts: int | None = None,
    ) -> int | None:
        now = int(ts or time.time())
        with self._lock:
            if dedupe_key:
                existing = self._conn.execute(
                    """
                    SELECT id, ts, status FROM alerts
                    WHERE dedupe_key = ? AND ts >= ?
                    ORDER BY ts DESC LIMIT 1
                    """,
                    (dedupe_key, now - max(60, int(cooldown_seconds))),
                ).fetchone()
                if existing is not None:
                    return None
            cur = self._conn.execute(
                """
                INSERT INTO alerts (
                    ts, severity, category, title, description, device_ip,
                    evidence_json, suggested_action, status, is_confirmed, updated_at, dedupe_key
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)
                """,
                (
                    now,
                    severity,
                    category,
                    title,
                    description,
                    device_ip or "",
                    json.dumps(evidence or {}, ensure_ascii=False),
                    suggested_action,
                    int(bool(is_confirmed)),
                    now,
                    dedupe_key or "",
                ),
            )
            self._conn.commit()
            return int(cur.lastrowid) if cur.lastrowid else None

    def get_alerts(
        self,
        status: str = "all",
        severity: str = "all",
        limit: int = 100,
        category: str = "all",
        search: str = "",
    ) -> list[dict[str, Any]]:
        clauses = ["1=1"]
        params: list[Any] = []
        if status and status != "all":
            clauses.append("a.status = ?")
            params.append(status)
        if severity and severity != "all":
            clauses.append("a.severity = ?")
            params.append(severity)
        if category and category != "all":
            clauses.append("a.category = ?")
            params.append(category)
        if search:
            like = f"%{search.strip().lower()}%"
            clauses.append(
                "(LOWER(a.title) LIKE ? OR LOWER(a.description) LIKE ? OR LOWER(a.device_ip) LIKE ? "
                "OR LOWER(a.category) LIKE ? OR LOWER(COALESCE(d.custom_name, '')) LIKE ? "
                "OR LOWER(COALESCE(d.hostname, '')) LIKE ?)"
            )
            params.extend([like, like, like, like, like, like])
        where_sql = " AND ".join(clauses)
        params.append(min(500, max(1, int(limit))))

        with self._lock:
            rows = self._conn.execute(
                f"""
                SELECT a.*,
                       COALESCE(NULLIF(d.custom_name, ''), NULLIF(d.hostname, ''), a.device_ip) AS device_name
                FROM alerts a
                LEFT JOIN devices d ON d.ip = a.device_ip
                WHERE {where_sql}
                ORDER BY CASE a.status WHEN 'open' THEN 0 WHEN 'acknowledged' THEN 1 ELSE 2 END,
                         a.ts DESC, a.id DESC
                LIMIT ?
                """,
                params,
            ).fetchall()

        out: list[dict[str, Any]] = []
        for r in rows:
            item = dict(r)
            item["is_confirmed"] = bool(item.get("is_confirmed"))
            try:
                item["evidence"] = json.loads(item.pop("evidence_json") or "{}")
            except Exception:
                item["evidence"] = {}
            out.append(item)
        return out

    def get_alert_summary(self) -> dict[str, Any]:
        with self._lock:
            status_rows = self._conn.execute(
                "SELECT status, COUNT(*) AS cnt FROM alerts GROUP BY status"
            ).fetchall()
            sev_rows = self._conn.execute(
                "SELECT severity, COUNT(*) AS cnt FROM alerts GROUP BY severity"
            ).fetchall()
            cat_rows = self._conn.execute(
                "SELECT category, COUNT(*) AS cnt FROM alerts GROUP BY category"
            ).fetchall()
            conf_row = self._conn.execute(
                """
                SELECT SUM(CASE WHEN is_confirmed = 1 THEN 1 ELSE 0 END) AS confirmed_count,
                       SUM(CASE WHEN is_confirmed = 0 THEN 1 ELSE 0 END) AS pattern_count
                FROM alerts
                """
            ).fetchone()

        by_status = {"open": 0, "acknowledged": 0, "resolved": 0, "dismissed": 0}
        for r in status_rows:
            st = str(r["status"])
            by_status[st] = int(r["cnt"] or 0)

        by_severity = {"critical": 0, "warning": 0, "info": 0}
        for r in sev_rows:
            sv = str(r["severity"])
            by_severity[sv] = int(r["cnt"] or 0)

        by_category: dict[str, int] = {}
        for r in cat_rows:
            by_category[str(r["category"])] = int(r["cnt"] or 0)

        return {
            "by_status": by_status,
            "by_severity": by_severity,
            "by_category": by_category,
            "confirmed_count": int((conf_row["confirmed_count"] or 0) if conf_row else 0),
            "pattern_count": int((conf_row["pattern_count"] or 0) if conf_row else 0),
        }

    def bulk_update_alerts(
        self,
        from_status: str,
        to_status: str,
        severity: str = "all",
    ) -> int:
        valid_statuses = ("open", "acknowledged", "resolved", "dismissed")
        if to_status not in valid_statuses:
            return 0
        if from_status not in (*valid_statuses, "all", "active"):
            return 0

        now = int(time.time())
        clauses: list[str] = []
        params: list[Any] = [to_status, now]

        if from_status == "active":
            clauses.append("status IN ('open', 'acknowledged')")
        elif from_status == "all":
            clauses.append("status != ?")
            params.append(to_status)
        else:
            clauses.append("status = ?")
            params.append(from_status)

        if severity and severity != "all":
            clauses.append("severity = ?")
            params.append(severity)

        where_sql = " AND ".join(clauses)
        with self._lock:
            cur = self._conn.execute(
                f"UPDATE alerts SET status = ?, updated_at = ? WHERE {where_sql}",
                params,
            )
            self._conn.commit()
            return int(cur.rowcount or 0)

    def update_alert_status(self, alert_id: int, status: str) -> dict[str, Any] | None:
        if status not in ("open", "acknowledged", "resolved", "dismissed"):
            return None
        now = int(time.time())
        with self._lock:
            row = self._conn.execute("SELECT id FROM alerts WHERE id = ?", (alert_id,)).fetchone()
            if row is None:
                return None
            self._conn.execute(
                "UPDATE alerts SET status = ?, updated_at = ? WHERE id = ?",
                (status, now, alert_id),
            )
            self._conn.commit()
            updated = self._conn.execute("SELECT * FROM alerts WHERE id = ?", (alert_id,)).fetchone()
            if updated is None:
                return None
            item = dict(updated)
            item["is_confirmed"] = bool(item.get("is_confirmed"))
            try:
                item["evidence"] = json.loads(item.pop("evidence_json") or "{}")
            except Exception:
                item["evidence"] = {}
            return item

    def get_open_alert_counts(self) -> dict[str, int]:
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT severity, COUNT(*) AS cnt
                FROM alerts
                WHERE status IN ('open', 'acknowledged')
                GROUP BY severity
                """
            ).fetchall()
        counts = {"total": 0, "critical": 0, "warning": 0, "info": 0}
        for r in rows:
            sev = str(r["severity"])
            cnt = int(r["cnt"])
            counts["total"] += cnt
            if sev in counts:
                counts[sev] += cnt
        return counts

    def get_top_apps(
        self,
        window_seconds: int = 86400,
        hide_noise: bool = True,
        category: str | None = None,
        search: str | None = None,
        limit: int = 100,
        sort: str = "events",
    ) -> list[dict[str, Any]]:
        since = int(time.time()) - max(60, int(window_seconds))
        clauses = ["ts >= ?"]
        params: list[Any] = [since]
        if hide_noise:
            clauses.append("is_noise = 0")
        if category and category != "all":
            clauses.append("category = ?")
            params.append(category)
        if search:
            like = f"%{search.strip().lower()}%"
            clauses.append("(LOWER(app_name) LIKE ? OR LOWER(domain) LIKE ?)")
            params.extend([like, like])

        where_sql = " AND ".join(clauses)
        order_map = {
            "events": "event_count DESC, total_bytes DESC",
            "volume": "total_bytes DESC, event_count DESC",
            "devices": "device_count DESC, total_bytes DESC",
            "name": "LOWER(app_name) ASC",
            "recent": "last_seen DESC",
        }
        python_sort = sort in ("peak_bps", "avg_bps")
        order_sql = order_map.get(sort, order_map["events"])

        with self._lock:
            total_vol_row = self._conn.execute(
                f"SELECT SUM(bytes) AS grand_total FROM activity_events WHERE {where_sql}",
                params,
            ).fetchone()
            grand_total = float((total_vol_row["grand_total"] or 0) if total_vol_row else 0)

            limit_sql = "" if python_sort else "LIMIT ?"
            query_params = params if python_sort else (params + [int(limit)])
            rows = self._conn.execute(
                f"""
                SELECT app_id,
                       MAX(app_name) AS app_name,
                       MAX(category) AS category,
                       MAX(is_noise) AS is_noise,
                       COUNT(*) AS event_count,
                       SUM(bytes) AS total_bytes,
                       SUM(CASE WHEN direction = 'in' THEN bytes ELSE 0 END) AS bytes_in,
                       SUM(CASE WHEN direction != 'in' THEN bytes ELSE 0 END) AS bytes_out,
                       COUNT(DISTINCT src_ip) AS device_count,
                       MAX(ts) AS last_seen
                FROM activity_events
                WHERE {where_sql}
                GROUP BY app_id
                ORDER BY {order_sql}
                {limit_sql}
                """,
                query_params,
            ).fetchall()

            bucket_sec = max(60, int(window_seconds) // 24)
            peak_rows = self._conn.execute(
                f"""
                SELECT app_id, MAX(b_sum) AS peak_bucket_bytes
                FROM (
                    SELECT app_id, (ts / ?) AS bk, SUM(bytes) AS b_sum
                    FROM activity_events
                    WHERE {where_sql}
                    GROUP BY app_id, bk
                )
                GROUP BY app_id
                """,
                [bucket_sec] + params,
            ).fetchall()

        peak_map = {r["app_id"]: float(r["peak_bucket_bytes"] or 0) * 8.0 / bucket_sec for r in peak_rows}
        eff_window = max(60.0, float(window_seconds))
        results: list[dict[str, Any]] = []
        for r in rows:
            meta = APPS.get(r["app_id"], APPS["other"])
            tbytes = int(r["total_bytes"] or 0)
            results.append(
                {
                    "app_id": r["app_id"],
                    "name": meta["name"] if r["app_id"] in APPS else r["app_name"],
                    "category": meta["category"] if r["app_id"] in APPS else r["category"],
                    "color": meta["color"],
                    "is_noise": bool(r["is_noise"]),
                    "event_count": r["event_count"],
                    "total_bytes": tbytes,
                    "bytes_in": int(r["bytes_in"] or 0),
                    "bytes_out": int(r["bytes_out"] or 0),
                    "traffic_pct": round((tbytes / grand_total) * 100.0, 1) if grand_total > 0 else 0.0,
                    "avg_bps": round((tbytes * 8.0) / eff_window, 1),
                    "peak_bps": round(peak_map.get(r["app_id"], 0.0), 1),
                    "device_count": r["device_count"],
                    "last_seen": r["last_seen"],
                }
            )
        if python_sort:
            results.sort(key=lambda x: (-x[sort], -x["total_bytes"], -x["event_count"]))
            results = results[: int(limit)]
        return results

    def get_apps_summary(
        self,
        window_seconds: int = 86400,
        hide_noise: bool = True,
    ) -> dict[str, Any]:
        since = int(time.time()) - max(60, int(window_seconds))
        noise_sql = "AND is_noise = 0" if hide_noise else ""
        with self._lock:
            agg = self._conn.execute(
                f"""
                SELECT COUNT(DISTINCT app_id) AS total_apps,
                       COUNT(*) AS total_events,
                       COALESCE(SUM(bytes), 0) AS total_bytes,
                       COALESCE(SUM(CASE WHEN direction = 'in' THEN bytes ELSE 0 END), 0) AS bytes_in,
                       COALESCE(SUM(CASE WHEN direction != 'in' THEN bytes ELSE 0 END), 0) AS bytes_out,
                       COUNT(DISTINCT src_ip) AS unique_devices
                FROM activity_events
                WHERE ts >= ? {noise_sql}
                """,
                (since,),
            ).fetchone()
            app_cat_rows = self._conn.execute(
                f"""
                SELECT app_id, MAX(category) AS category
                FROM activity_events
                WHERE ts >= ? {noise_sql}
                GROUP BY app_id
                """,
                (since,),
            ).fetchall()

        category_counts: dict[str, int] = {}
        for r in app_cat_rows:
            aid = r["app_id"]
            cat = APPS[aid]["category"] if aid in APPS else (r["category"] or "other")
            category_counts[cat] = category_counts.get(cat, 0) + 1

        return {
            "total_apps": int((agg["total_apps"] or 0) if agg else 0),
            "total_events": int((agg["total_events"] or 0) if agg else 0),
            "total_bytes": int((agg["total_bytes"] or 0) if agg else 0),
            "bytes_in": int((agg["bytes_in"] or 0) if agg else 0),
            "bytes_out": int((agg["bytes_out"] or 0) if agg else 0),
            "unique_devices": int((agg["unique_devices"] or 0) if agg else 0),
            "category_counts": category_counts,
        }

    def get_app_detail(self, app_id: str, window_seconds: int = 86400) -> dict[str, Any]:
        since = int(time.time()) - max(60, int(window_seconds))
        meta = APPS.get(app_id, {"id": app_id, "name": app_id, "category": "other", "color": "#64748B", "is_noise": False})
        bucket_sec = max(60, int(window_seconds) // 24)
        with self._lock:
            grand_row = self._conn.execute(
                "SELECT COALESCE(SUM(bytes), 0) AS grand_total FROM activity_events WHERE ts >= ?",
                (since,),
            ).fetchone()
            grand_total = float((grand_row["grand_total"] or 0) if grand_row else 0)

            summary = self._conn.execute(
                """
                SELECT COUNT(*) AS event_count,
                       SUM(bytes) AS total_bytes,
                       SUM(CASE WHEN direction = 'in' THEN bytes ELSE 0 END) AS bytes_in,
                       SUM(CASE WHEN direction != 'in' THEN bytes ELSE 0 END) AS bytes_out,
                       COUNT(DISTINCT src_ip) AS device_count,
                       MAX(ts) AS last_seen
                FROM activity_events
                WHERE app_id = ? AND ts >= ?
                """,
                (app_id, since),
            ).fetchone()

            domains = self._conn.execute(
                """
                SELECT domain, COUNT(*) AS cnt, COALESCE(SUM(bytes), 0) AS total_bytes, MAX(ts) AS last_seen
                FROM activity_events
                WHERE app_id = ? AND ts >= ? AND domain != ''
                GROUP BY domain
                ORDER BY cnt DESC
                LIMIT 20
                """,
                (app_id, since),
            ).fetchall()

            dev_rows = self._conn.execute(
                """
                SELECT e.src_ip AS ip,
                       COUNT(*) AS cnt,
                       COALESCE(SUM(e.bytes), 0) AS total_bytes,
                       COALESCE(SUM(CASE WHEN e.direction = 'in' THEN e.bytes ELSE 0 END), 0) AS bytes_in,
                       COALESCE(SUM(CASE WHEN e.direction != 'in' THEN e.bytes ELSE 0 END), 0) AS bytes_out,
                       MIN(e.ts) AS first_seen,
                       MAX(e.ts) AS last_seen,
                       COALESCE(NULLIF(d.custom_name, ''), NULLIF(d.hostname, ''), e.src_ip) AS display_name,
                       COALESCE(d.custom_name, '') AS custom_name,
                       COALESCE(d.hostname, '') AS hostname,
                       COALESCE(d.vendor, '') AS vendor,
                       COALESCE(d.device_type, 'unknown') AS device_type,
                       COALESCE(d.subnet_zone, 'inner_lan') AS subnet_zone,
                       COALESCE(d.subnet_label, 'Lokaal LAN') AS subnet_label
                FROM activity_events e
                LEFT JOIN devices d ON d.ip = e.src_ip
                WHERE e.app_id = ? AND e.ts >= ?
                GROUP BY e.src_ip
                ORDER BY cnt DESC
                LIMIT 20
                """,
                (app_id, since),
            ).fetchall()

            timeline = self._conn.execute(
                """
                SELECT (ts / ?) * ? AS bucket_ts,
                       COUNT(*) AS events,
                       COALESCE(SUM(bytes), 0) AS bytes,
                       COALESCE(SUM(CASE WHEN direction = 'in' THEN bytes ELSE 0 END), 0) AS bytes_in,
                       COALESCE(SUM(CASE WHEN direction != 'in' THEN bytes ELSE 0 END), 0) AS bytes_out
                FROM activity_events
                WHERE app_id = ? AND ts >= ?
                GROUP BY bucket_ts
                ORDER BY bucket_ts ASC
                """,
                (bucket_sec, bucket_sec, app_id, since),
            ).fetchall()

            protocols = self._conn.execute(
                """
                SELECT proto, dst_port, COUNT(*) AS cnt, COALESCE(SUM(bytes), 0) AS total_bytes
                FROM activity_events
                WHERE app_id = ? AND ts >= ?
                GROUP BY proto, dst_port
                ORDER BY cnt DESC
                LIMIT 12
                """,
                (app_id, since),
            ).fetchall()

            sources = self._conn.execute(
                """
                SELECT source, COUNT(*) AS cnt, COALESCE(SUM(bytes), 0) AS total_bytes
                FROM activity_events
                WHERE app_id = ? AND ts >= ?
                GROUP BY source
                ORDER BY cnt DESC
                """,
                (app_id, since),
            ).fetchall()

            recent = self._conn.execute(
                """
                SELECT e.*,
                       COALESCE(NULLIF(d.custom_name, ''), NULLIF(d.hostname, ''), e.src_ip) AS device_name
                FROM activity_events e
                LEFT JOIN devices d ON d.ip = e.src_ip
                WHERE e.app_id = ? AND e.ts >= ?
                ORDER BY e.ts DESC, e.id DESC
                LIMIT 30
                """,
                (app_id, since),
            ).fetchall()

        total_bytes = int((summary["total_bytes"] or 0) if summary else 0)
        max_bucket_bytes = max((int(t["bytes"] or 0) for t in timeline), default=0)
        peak_bps = round((max_bucket_bytes * 8.0) / bucket_sec, 1)
        traffic_pct = round((total_bytes / grand_total) * 100.0, 1) if grand_total > 0 else 0.0

        return {
            "app": meta,
            "summary": {
                "event_count": summary["event_count"] if summary else 0,
                "total_bytes": total_bytes,
                "bytes_in": int((summary["bytes_in"] or 0) if summary else 0),
                "bytes_out": int((summary["bytes_out"] or 0) if summary else 0),
                "avg_bps": round((total_bytes * 8.0) / max(60.0, float(window_seconds)), 1),
                "peak_bps": peak_bps,
                "traffic_pct": traffic_pct,
                "device_count": summary["device_count"] if summary else 0,
                "last_seen": summary["last_seen"] if summary else None,
            },
            "top_domains": [dict(r) for r in domains],
            "top_devices": [dict(r) for r in dev_rows],
            "timeline": [dict(r) for r in timeline],
            "protocols": [dict(r) for r in protocols],
            "sources": [dict(r) for r in sources],
            "recent_events": [dict(r) for r in recent],
        }

    def get_devices(
        self,
        zone: str | None = None,
        search: str | None = None,
        status: str | None = None,
    ) -> list[dict[str, Any]]:
        now = int(time.time())
        since = now - 86400
        search_since = now - 604800
        clauses = ["1=1"]
        params: list[Any] = []
        if zone and zone != "all":
            clauses.append("subnet_zone = ?")
            params.append(zone)
        if status and status != "all":
            clauses.append("status = ?")
            params.append(status)
        if search:
            like = f"%{search.strip().lower()}%"
            clauses.append(
                """(
                    LOWER(ip) LIKE ? OR LOWER(mac) LIKE ? OR LOWER(hostname) LIKE ?
                    OR LOWER(custom_name) LIKE ? OR LOWER(vendor) LIKE ? OR LOWER(notes) LIKE ?
                    OR EXISTS (
                        SELECT 1 FROM activity_events e
                        WHERE e.src_ip = devices.ip AND e.ts >= ?
                          AND (LOWER(e.app_name) LIKE ? OR LOWER(e.app_id) LIKE ? OR LOWER(e.domain) LIKE ?)
                    )
                )"""
            )
            params.extend([like, like, like, like, like, like, search_since, like, like, like])
        where_sql = " AND ".join(clauses)

        with self._lock:
            rows = self._conn.execute(
                f"""
                SELECT *
                FROM devices
                WHERE {where_sql}
                ORDER BY is_online DESC, query_count DESC, last_seen DESC
                """,
                params,
            ).fetchall()

            app_rows = self._conn.execute(
                """
                SELECT src_ip, app_id, COUNT(*) AS cnt
                FROM activity_events
                WHERE ts >= ? AND is_noise = 0
                GROUP BY src_ip, app_id
                ORDER BY src_ip, cnt DESC
                """,
                (since,),
            ).fetchall()

            last_app_rows = self._conn.execute(
                """
                SELECT src_ip, app_id, domain, MAX(ts) AS last_ts
                FROM activity_events
                WHERE ts >= ? AND is_noise = 0
                GROUP BY src_ip
                """,
                (search_since,),
            ).fetchall()

            alert_rows = self._conn.execute(
                """
                SELECT device_ip, COUNT(*) AS cnt
                FROM alerts
                WHERE status IN ('open', 'acknowledged') AND device_ip != ''
                GROUP BY device_ip
                """
            ).fetchall()

        alerts_by_ip: dict[str, int] = {r["device_ip"]: int(r["cnt"] or 0) for r in alert_rows}

        apps_by_ip: dict[str, list[dict[str, Any]]] = {}
        for ar in app_rows:
            ip = ar["src_ip"]
            bucket = apps_by_ip.setdefault(ip, [])
            if len(bucket) >= 4:
                continue
            meta = APPS.get(ar["app_id"], APPS["other"])
            bucket.append(
                {
                    "app_id": ar["app_id"],
                    "name": meta["name"],
                    "color": meta["color"],
                    "count": ar["cnt"],
                }
            )

        last_app_by_ip: dict[str, dict[str, Any]] = {}
        for lr in last_app_rows:
            meta = APPS.get(lr["app_id"], APPS["other"])
            last_app_by_ip[lr["src_ip"]] = {
                "app_id": lr["app_id"],
                "name": meta["name"],
                "color": meta["color"],
                "domain": lr["domain"] or "",
                "ts": lr["last_ts"],
            }

        out: list[dict[str, Any]] = []
        for r in rows:
            item = dict(r)
            item["display_name"] = r["custom_name"] or r["hostname"] or r["ip"]
            item["status"] = r["status"] or ("online" if r["is_online"] else "offline")
            item["top_apps"] = apps_by_ip.get(r["ip"], [])
            item["last_app"] = last_app_by_ip.get(r["ip"])
            item["open_alerts"] = alerts_by_ip.get(r["ip"], 0)
            out.append(item)
        return out

    def get_device_counts(self) -> dict[str, Any]:
        with self._lock:
            row = self._conn.execute(
                """
                SELECT COUNT(*) AS total,
                       SUM(CASE WHEN is_online = 1 THEN 1 ELSE 0 END) AS online,
                       SUM(CASE WHEN status = 'recently_disconnected' THEN 1 ELSE 0 END) AS recently_disconnected,
                       SUM(CASE WHEN status = 'offline' OR (is_online = 0 AND COALESCE(status, 'offline') != 'recently_disconnected') THEN 1 ELSE 0 END) AS offline,
                       SUM(CASE WHEN COALESCE(custom_name, '') = '' AND COALESCE(hostname, '') = '' THEN 1 ELSE 0 END) AS unnamed_count,
                       COALESCE(SUM(bytes_in), 0) AS total_bytes_in,
                       COALESCE(SUM(bytes_out), 0) AS total_bytes_out,
                       SUM(CASE WHEN subnet_zone = 'inner_lan' THEN 1 ELSE 0 END) AS inner_lan,
                       SUM(CASE WHEN subnet_zone = 'outer_nat' THEN 1 ELSE 0 END) AS outer_nat,
                       SUM(CASE WHEN subnet_zone = 'docker' THEN 1 ELSE 0 END) AS docker
                FROM devices
                """
            ).fetchone()
        return {
            "total": int((row["total"] or 0) if row else 0),
            "online": int((row["online"] or 0) if row else 0),
            "recently_disconnected": int((row["recently_disconnected"] or 0) if row else 0),
            "offline": int((row["offline"] or 0) if row else 0),
            "unnamed_count": int((row["unnamed_count"] or 0) if row else 0),
            "total_bytes_in": int((row["total_bytes_in"] or 0) if row else 0),
            "total_bytes_out": int((row["total_bytes_out"] or 0) if row else 0),
            "by_zone": {
                "inner_lan": int((row["inner_lan"] or 0) if row else 0),
                "outer_nat": int((row["outer_nat"] or 0) if row else 0),
                "docker": int((row["docker"] or 0) if row else 0),
            },
        }

    def get_device_app_sessions(
        self,
        ip: str,
        window_seconds: int = 86400,
        hide_noise: bool = True,
        gap_seconds: int = 900,
    ) -> list[dict[str, Any]]:
        """Groepeer echte activiteit van een apparaat per app in leesbare gebruikssessies."""
        since = int(time.time()) - max(60, int(window_seconds))
        noise_sql = "AND is_noise = 0" if hide_noise else ""
        with self._lock:
            rows = self._conn.execute(
                f"""
                SELECT ts, app_id, app_name, category, is_noise, bytes, domain
                FROM activity_events
                WHERE src_ip = ? AND ts >= ? {noise_sql}
                ORDER BY ts DESC, id DESC
                LIMIT 25000
                """,
                (ip, since),
            ).fetchall()

        per_app: dict[str, dict[str, Any]] = {}
        for r in reversed(rows):
            aid = r["app_id"]
            ts = int(r["ts"])
            b_size = int(r["bytes"] or 0)
            dom = (r["domain"] or "").strip()
            entry = per_app.get(aid)
            if entry is None:
                meta = APPS.get(aid, APPS["other"])
                entry = {
                    "app_id": aid,
                    "name": meta["name"] if aid in APPS else (r["app_name"] or aid),
                    "category": meta["category"] if aid in APPS else (r["category"] or "other"),
                    "color": meta["color"],
                    "is_noise": bool(r["is_noise"]),
                    "event_count": 0,
                    "total_bytes": 0,
                    "first_ts": ts,
                    "last_ts": ts,
                    "sessions": [],
                    "_domains": {},
                }
                per_app[aid] = entry

            entry["event_count"] += 1
            entry["total_bytes"] += b_size
            if ts < entry["first_ts"]:
                entry["first_ts"] = ts
            if ts > entry["last_ts"]:
                entry["last_ts"] = ts
            if dom:
                entry["_domains"][dom] = entry["_domains"].get(dom, 0) + 1

            sess_list = entry["sessions"]
            if not sess_list or (ts - sess_list[-1]["end_ts"]) > gap_seconds:
                sess_list.append({"start_ts": ts, "end_ts": ts, "events": 1, "bytes": b_size})
            else:
                sess_list[-1]["end_ts"] = ts
                sess_list[-1]["events"] += 1
                sess_list[-1]["bytes"] += b_size

        out: list[dict[str, Any]] = []
        for entry in per_app.values():
            dom_counts: dict[str, int] = entry.pop("_domains")
            top_doms = sorted(dom_counts.items(), key=lambda x: (-x[1], x[0]))[:3]
            entry["top_domains"] = [{"domain": d, "count": c} for d, c in top_doms]
            entry["session_count"] = len(entry["sessions"])
            entry["sessions"] = list(reversed(entry["sessions"]))[:8]
            out.append(entry)

        out.sort(key=lambda x: (-x["event_count"], -x["last_ts"]))
        return out

    def get_device_activity_search(
        self,
        ip: str,
        window_seconds: int = 86400,
        search: str = "",
        app_id: str = "all",
        source: str = "all",
        hide_noise: bool = True,
        bucket_start: int | None = None,
        bucket_end: int | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> dict[str, Any]:
        """Doorzoekbare, filterbare en gepagineerde activiteitenlog voor een specifieke client."""
        clauses = ["src_ip = ?"]
        params: list[Any] = [ip]
        if bucket_start is not None and bucket_end is not None:
            clauses.append("ts >= ? AND ts < ?")
            params.extend([int(bucket_start), int(bucket_end)])
        else:
            since = int(time.time()) - max(60, int(window_seconds))
            clauses.append("ts >= ?")
            params.append(since)

        if hide_noise:
            clauses.append("is_noise = 0")
        if app_id and app_id != "all":
            clauses.append("app_id = ?")
            params.append(app_id)
        if source and source != "all":
            if source == "sniffer":
                clauses.append("source LIKE 'sniffer%'")
            else:
                clauses.append("source = ?")
                params.append(source)
        if search:
            like = f"%{search.strip().lower()}%"
            clauses.append(
                "(LOWER(domain) LIKE ? OR LOWER(app_name) LIKE ? OR LOWER(app_id) LIKE ? OR LOWER(dst_ip) LIKE ? OR LOWER(proto) LIKE ? OR CAST(dst_port AS TEXT) LIKE ?)"
            )
            params.extend([like, like, like, like, like, like])

        where_sql = " AND ".join(clauses)
        eff_limit = min(500, max(1, int(limit)))
        eff_offset = max(0, int(offset))

        with self._lock:
            total_filtered = self._conn.execute(
                f"SELECT COUNT(*) AS cnt FROM activity_events WHERE {where_sql}",
                params,
            ).fetchone()["cnt"]
            rows = self._conn.execute(
                f"""
                SELECT *
                FROM activity_events
                WHERE {where_sql}
                ORDER BY ts DESC, id DESC
                LIMIT ? OFFSET ?
                """,
                params + [eff_limit, eff_offset],
            ).fetchall()

        events_out = []
        for r in rows:
            item = dict(r)
            meta = APPS.get(r["app_id"], APPS["other"])
            item["color"] = meta["color"]
            events_out.append(item)
        return {
            "events": events_out,
            "total_filtered": int(total_filtered or 0),
            "limit": eff_limit,
            "offset": eff_offset,
        }

    def get_device_dns_search(
        self,
        ip: str,
        window_seconds: int = 86400,
        search: str = "",
        rcode: str = "all",
        bucket_start: int | None = None,
        bucket_end: int | None = None,
        limit: int = 50,
        offset: int = 0,
    ) -> dict[str, Any]:
        """Doorzoekbare, filterbare en gepagineerde DNS-log voor een specifieke client."""
        clauses = ["client_ip = ?"]
        params: list[Any] = [ip]
        if bucket_start is not None and bucket_end is not None:
            clauses.append("ts >= ? AND ts < ?")
            params.extend([int(bucket_start), int(bucket_end)])
        else:
            since = int(time.time()) - max(60, int(window_seconds))
            clauses.append("ts >= ?")
            params.append(since)

        if rcode and rcode != "all":
            if rcode == "FAILED":
                clauses.append("rcode != 'NOERROR'")
            else:
                clauses.append("rcode = ?")
                params.append(rcode)
        if search:
            like = f"%{search.strip().lower()}%"
            clauses.append(
                "(LOWER(domain) LIKE ? OR LOWER(response_summary) LIKE ? OR LOWER(qtype) LIKE ? OR LOWER(app_id) LIKE ?)"
            )
            params.extend([like, like, like, like])

        where_sql = " AND ".join(clauses)
        eff_limit = min(500, max(1, int(limit)))
        eff_offset = max(0, int(offset))

        with self._lock:
            total_filtered = self._conn.execute(
                f"SELECT COUNT(*) AS cnt FROM dns_queries WHERE {where_sql}",
                params,
            ).fetchone()["cnt"]
            rows = self._conn.execute(
                f"""
                SELECT *
                FROM dns_queries
                WHERE {where_sql}
                ORDER BY ts DESC, id DESC
                LIMIT ? OFFSET ?
                """,
                params + [eff_limit, eff_offset],
            ).fetchall()

        queries_out = []
        for r in rows:
            item = dict(r)
            meta = APPS.get(item.get("app_id") or "dns", APPS["dns"])
            item["app_name"] = meta["name"]
            item["color"] = meta["color"]
            queries_out.append(item)
        return {
            "queries": queries_out,
            "total_filtered": int(total_filtered or 0),
            "limit": eff_limit,
            "offset": eff_offset,
        }

    def get_device_detail(
        self,
        ip: str,
        window_seconds: int = 86400,
        hide_noise: bool = True,
    ) -> dict[str, Any] | None:
        since = int(time.time()) - max(60, int(window_seconds))
        bucket_sec = max(300, int(window_seconds) // 24)
        noise_sql = "AND is_noise = 0" if hide_noise else ""
        with self._lock:
            dev = self._conn.execute("SELECT * FROM devices WHERE ip = ?", (ip,)).fetchone()
            if dev is None:
                return None
            top_apps = self._conn.execute(
                f"""
                SELECT app_id, MAX(app_name) AS app_name, MAX(category) AS category,
                       COUNT(*) AS event_count, SUM(bytes) AS total_bytes,
                       MIN(ts) AS first_seen, MAX(ts) AS last_seen
                FROM activity_events
                WHERE src_ip = ? AND ts >= ? {noise_sql}
                GROUP BY app_id
                ORDER BY event_count DESC
                LIMIT 25
                """,
                (ip, since),
            ).fetchall()
            recent = self._conn.execute(
                f"""
                SELECT *
                FROM activity_events
                WHERE src_ip = ? AND ts >= ? {noise_sql}
                ORDER BY ts DESC, id DESC
                LIMIT 50
                """,
                (ip, since),
            ).fetchall()
            timeline = self._conn.execute(
                f"""
                SELECT (ts / ?) * ? AS bucket_ts,
                       COUNT(*) AS events,
                       SUM(CASE WHEN direction = 'in' THEN bytes ELSE 0 END) AS bytes_in,
                       SUM(CASE WHEN direction != 'in' THEN bytes ELSE 0 END) AS bytes_out
                FROM activity_events
                WHERE src_ip = ? AND ts >= ? {noise_sql}
                GROUP BY bucket_ts
                ORDER BY bucket_ts ASC
                """,
                (bucket_sec, bucket_sec, ip, since),
            ).fetchall()
            bucket_apps = self._conn.execute(
                f"""
                SELECT (ts / ?) * ? AS bucket_ts, app_id, COUNT(*) AS cnt
                FROM activity_events
                WHERE src_ip = ? AND ts >= ? {noise_sql}
                GROUP BY bucket_ts, app_id
                ORDER BY bucket_ts ASC, cnt DESC
                """,
                (bucket_sec, bucket_sec, ip, since),
            ).fetchall()
            sessions = self._conn.execute(
                """
                SELECT event_type, ts, details
                FROM device_sessions
                WHERE ip = ?
                ORDER BY ts DESC, id DESC
                LIMIT 30
                """,
                (ip,),
            ).fetchall()
            dns_rows = self._conn.execute(
                """
                SELECT ts, domain, qtype, dns_server, rcode, response_summary, response_ms, cached, blocked, app_id
                FROM dns_queries
                WHERE client_ip = ? AND ts >= ?
                ORDER BY ts DESC, id DESC
                LIMIT 30
                """,
                (ip, since),
            ).fetchall()
            alert_rows = self._conn.execute(
                """
                SELECT id, ts, severity, category, title, description, status, is_confirmed
                FROM alerts
                WHERE device_ip = ?
                ORDER BY ts DESC
                LIMIT 15
                """,
                (ip,),
            ).fetchall()
            win_bytes_row = self._conn.execute(
                f"""
                SELECT COALESCE(SUM(CASE WHEN direction = 'in' THEN bytes ELSE 0 END), 0) AS window_bytes_in,
                       COALESCE(SUM(CASE WHEN direction != 'in' THEN bytes ELSE 0 END), 0) AS window_bytes_out
                FROM activity_events
                WHERE src_ip = ? AND ts >= ? {noise_sql}
                """,
                (ip, since),
            ).fetchone()
            dns_agg = self._conn.execute(
                """
                SELECT COUNT(*) AS total_queries,
                       SUM(CASE WHEN blocked = 1 THEN 1 ELSE 0 END) AS blocked_count,
                       SUM(CASE WHEN rcode = 'NXDOMAIN' THEN 1 ELSE 0 END) AS nxdomain_count,
                       AVG(response_ms) AS avg_response_ms,
                       SUM(CASE WHEN cached = 1 THEN 1 ELSE 0 END) AS cache_hits
                FROM dns_queries
                WHERE client_ip = ? AND ts >= ?
                """,
                (ip, since),
            ).fetchone()
            cat_rows = self._conn.execute(
                f"""
                SELECT category, COUNT(*) AS cnt, COALESCE(SUM(bytes), 0) AS total_bytes
                FROM activity_events
                WHERE src_ip = ? AND ts >= ? {noise_sql}
                GROUP BY category
                ORDER BY cnt DESC
                """,
                (ip, since),
            ).fetchall()

        dominant_by_bucket: dict[int, dict[str, Any]] = {}
        for ba in bucket_apps:
            bts = int(ba["bucket_ts"])
            if bts not in dominant_by_bucket:
                meta = APPS.get(ba["app_id"], APPS["other"])
                dominant_by_bucket[bts] = {
                    "app_id": ba["app_id"],
                    "name": meta["name"],
                    "color": meta["color"],
                    "count": int(ba["cnt"]),
                }

        hourly_timeline = []
        for t in timeline:
            bts = int(t["bucket_ts"])
            hourly_timeline.append(
                {
                    "bucket_ts": bts,
                    "bucket_end": bts + bucket_sec,
                    "events": int(t["events"]),
                    "bytes_in": int(t["bytes_in"] or 0),
                    "bytes_out": int(t["bytes_out"] or 0),
                    "dominant_app": dominant_by_bucket.get(bts),
                }
            )

        app_sessions = self.get_device_app_sessions(ip, window_seconds=window_seconds, hide_noise=hide_noise)

        dev_dict = dict(dev)
        dev_dict["display_name"] = dev["custom_name"] or dev["hostname"] or dev["ip"]
        dev_dict["status"] = dev["status"] or ("online" if dev["is_online"] else "offline")
        enriched_apps = []
        for r in top_apps:
            meta = APPS.get(r["app_id"], APPS["other"])
            enriched_apps.append(
                {
                    "app_id": r["app_id"],
                    "name": meta["name"],
                    "category": meta["category"],
                    "color": meta["color"],
                    "event_count": r["event_count"],
                    "total_bytes": r["total_bytes"] or 0,
                    "first_seen": r["first_seen"],
                    "last_seen": r["last_seen"],
                }
            )
        dns_total_q = int((dns_agg["total_queries"] or 0) if dns_agg else 0)
        dns_cache_hits = int((dns_agg["cache_hits"] or 0) if dns_agg else 0)
        dns_summary = {
            "total_queries": dns_total_q,
            "blocked_count": int((dns_agg["blocked_count"] or 0) if dns_agg else 0),
            "nxdomain_count": int((dns_agg["nxdomain_count"] or 0) if dns_agg else 0),
            "avg_response_ms": round(float(dns_agg["avg_response_ms"]), 1) if (dns_agg and dns_agg["avg_response_ms"] is not None) else None,
            "cache_hit_pct": round((dns_cache_hits / dns_total_q) * 100.0, 1) if dns_total_q > 0 else None,
        }
        return {
            "device": dev_dict,
            "top_apps": enriched_apps,
            "app_sessions": app_sessions,
            "recent_events": [dict(r) for r in recent],
            "traffic_timeline": hourly_timeline,
            "hourly_timeline": hourly_timeline,
            "bucket_seconds": bucket_sec,
            "window_seconds": window_seconds,
            "hide_noise": hide_noise,
            "window_bytes_in": int((win_bytes_row["window_bytes_in"] or 0) if win_bytes_row else 0),
            "window_bytes_out": int((win_bytes_row["window_bytes_out"] or 0) if win_bytes_row else 0),
            "dns_summary": dns_summary,
            "categories": [dict(r) for r in cat_rows],
            "sessions": [dict(r) for r in sessions],
            "dns_queries": [dict(r) for r in dns_rows],
            "alerts": [dict(r) for r in alert_rows],
        }

    def get_activity(
        self,
        limit: int = 100,
        hide_noise: bool = True,
        app_id: str | None = None,
        device_ip: str | None = None,
        search: str | None = None,
        source: str | None = None,
        direction: str | None = None,
    ) -> list[dict[str, Any]]:
        clauses = ["1=1"]
        params: list[Any] = []
        if hide_noise:
            clauses.append("e.is_noise = 0")
        if app_id and app_id != "all":
            clauses.append("e.app_id = ?")
            params.append(app_id)
        if device_ip and device_ip != "all":
            clauses.append("e.src_ip = ?")
            params.append(device_ip)
        if source and source != "all":
            if source == "sniffer":
                clauses.append("e.source LIKE 'sniffer%'")
            else:
                clauses.append("e.source = ?")
                params.append(source)
        if direction and direction in ("in", "out"):
            clauses.append("e.direction = ?")
            params.append(direction)
        if search:
            like = f"%{search.strip().lower()}%"
            clauses.append(
                "(LOWER(e.domain) LIKE ? OR LOWER(e.app_name) LIKE ? OR LOWER(e.src_ip) LIKE ? OR LOWER(COALESCE(d.custom_name,'')) LIKE ? OR LOWER(COALESCE(d.hostname,'')) LIKE ?)"
            )
            params.extend([like, like, like, like, like])
        where_sql = " AND ".join(clauses)
        params.append(min(500, max(1, int(limit))))

        with self._lock:
            rows = self._conn.execute(
                f"""
                SELECT e.*,
                       COALESCE(NULLIF(d.custom_name, ''), NULLIF(d.hostname, ''), e.src_ip) AS device_name,
                       COALESCE(d.device_type, 'unknown') AS device_type,
                       COALESCE(d.subnet_zone, 'inner_lan') AS subnet_zone,
                       COALESCE(d.subnet_label, 'Lokaal LAN') AS subnet_label
                FROM activity_events e
                LEFT JOIN devices d ON d.ip = e.src_ip
                WHERE {where_sql}
                ORDER BY e.ts DESC, e.id DESC
                LIMIT ?
                """,
                params,
            ).fetchall()

        results = []
        for r in rows:
            item = dict(r)
            meta = APPS.get(r["app_id"], APPS["other"])
            item["color"] = meta["color"]
            results.append(item)
        return results

    def get_activity_summary(
        self,
        window_seconds: int = 900,
        hide_noise: bool = True,
    ) -> dict[str, Any]:
        since = int(time.time()) - max(60, int(window_seconds))
        noise_sql = "AND is_noise = 0" if hide_noise else ""
        with self._lock:
            row = self._conn.execute(
                f"""
                SELECT COUNT(*) AS total_events,
                       COUNT(DISTINCT src_ip) AS active_devices,
                       COUNT(DISTINCT app_id) AS active_apps,
                       COALESCE(SUM(bytes), 0) AS total_bytes,
                       SUM(CASE WHEN source = 'dns' THEN 1 ELSE 0 END) AS src_dns,
                       SUM(CASE WHEN source LIKE 'sniffer%' THEN 1 ELSE 0 END) AS src_sniffer,
                       SUM(CASE WHEN source = 'adguard' THEN 1 ELSE 0 END) AS src_adguard
                FROM activity_events
                WHERE ts >= ? {noise_sql}
                """,
                (since,),
            ).fetchone()
        total_events = int((row["total_events"] or 0) if row else 0)
        return {
            "events_per_min": round(total_events / max(1.0, window_seconds / 60.0), 2),
            "total_events": total_events,
            "active_devices": int((row["active_devices"] or 0) if row else 0),
            "active_apps": int((row["active_apps"] or 0) if row else 0),
            "total_bytes": int((row["total_bytes"] or 0) if row else 0),
            "by_source": {
                "dns": int((row["src_dns"] or 0) if row else 0),
                "sniffer": int((row["src_sniffer"] or 0) if row else 0),
                "adguard": int((row["src_adguard"] or 0) if row else 0),
            },
        }

    def get_bandwidth_history(self, interface: str = "all", window_seconds: int = 3600) -> list[dict[str, Any]]:
        since = int(time.time()) - max(60, int(window_seconds))
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT ts, rx_bps, tx_bps, rx_bytes_delta, tx_bytes_delta, rx_pps, tx_pps, interval_sec
                FROM bandwidth_samples
                WHERE interface = ? AND ts >= ?
                ORDER BY ts ASC
                """,
                (interface, since),
            ).fetchall()

        data = [dict(r) for r in rows]
        if len(data) <= 360:
            return data
        step = max(1, len(data) // 360)
        return data[::step]

    def get_bandwidth_summary(self, interface: str = "all", window_seconds: int = 3600) -> dict[str, Any]:
        since = int(time.time()) - max(60, int(window_seconds))
        with self._lock:
            agg = self._conn.execute(
                """
                SELECT AVG(rx_bps) AS avg_rx_bps,
                       AVG(tx_bps) AS avg_tx_bps,
                       MAX(rx_bps) AS peak_rx_bps,
                       MAX(tx_bps) AS peak_tx_bps,
                       SUM(rx_bytes_delta) AS total_rx_bytes,
                       SUM(tx_bytes_delta) AS total_tx_bytes,
                       COUNT(*) AS sample_count
                FROM bandwidth_samples
                WHERE interface = ? AND ts >= ?
                """,
                (interface, since),
            ).fetchone()
        return {
            "avg_rx_bps": round(float(agg["avg_rx_bps"] or 0.0), 2) if agg else 0.0,
            "avg_tx_bps": round(float(agg["avg_tx_bps"] or 0.0), 2) if agg else 0.0,
            "peak_rx_bps": round(float(agg["peak_rx_bps"] or 0.0), 2) if agg else 0.0,
            "peak_tx_bps": round(float(agg["peak_tx_bps"] or 0.0), 2) if agg else 0.0,
            "total_rx_bytes": int(agg["total_rx_bytes"] or 0) if agg else 0,
            "total_tx_bytes": int(agg["total_tx_bytes"] or 0) if agg else 0,
            "sample_count": int(agg["sample_count"] or 0) if agg else 0,
        }

    def get_bandwidth_context(self, ts: int, window_seconds: int = 60) -> dict[str, Any]:
        """Correleer echte activiteit rondom een grafiektijdstip zonder data te verzinnen."""
        t_start = int(ts) - max(10, int(window_seconds))
        t_end = int(ts) + max(10, int(window_seconds))
        with self._lock:
            counts = self._conn.execute(
                """
                SELECT COUNT(*) AS active_connections,
                       COUNT(DISTINCT src_ip) AS active_devices
                FROM activity_events
                WHERE ts BETWEEN ? AND ? AND is_noise = 0
                """,
                (t_start, t_end),
            ).fetchone()
            top_app = self._conn.execute(
                """
                SELECT app_id, MAX(app_name) AS app_name, COUNT(*) AS cnt, SUM(bytes) AS total_bytes
                FROM activity_events
                WHERE ts BETWEEN ? AND ? AND is_noise = 0
                GROUP BY app_id
                ORDER BY total_bytes DESC, cnt DESC
                LIMIT 3
                """,
                (t_start, t_end),
            ).fetchall()
            top_dev = self._conn.execute(
                """
                SELECT e.src_ip AS ip,
                       COALESCE(NULLIF(d.custom_name, ''), NULLIF(d.hostname, ''), e.src_ip) AS display_name,
                       COUNT(*) AS cnt, SUM(e.bytes) AS total_bytes
                FROM activity_events e
                LEFT JOIN devices d ON d.ip = e.src_ip
                WHERE e.ts BETWEEN ? AND ? AND e.is_noise = 0
                GROUP BY e.src_ip
                ORDER BY total_bytes DESC, cnt DESC
                LIMIT 3
                """,
                (t_start, t_end),
            ).fetchall()

        return {
            "ts": int(ts),
            "window_seconds": int(window_seconds),
            "active_connections": int(counts["active_connections"] or 0) if counts else 0,
            "active_devices": int(counts["active_devices"] or 0) if counts else 0,
            "dominant_app": dict(top_app[0]) if top_app else None,
            "top_apps": [dict(r) for r in top_app],
            "top_devices": [dict(r) for r in top_dev],
        }

    def get_historical_activity(
        self,
        window_seconds: int = 86400,
        event_type: str = "all",
        search: str = "",
    ) -> dict[str, Any]:
        now = int(time.time())
        since = now - max(60, int(window_seconds))
        start_of_day = now - (now % 86400)

        sess_clauses = ["s.ts >= ?"]
        sess_params: list[Any] = [since]
        if event_type and event_type != "all":
            sess_clauses.append("s.event_type = ?")
            sess_params.append(event_type)
        if search:
            like = f"%{search.strip().lower()}%"
            sess_clauses.append(
                "(LOWER(s.ip) LIKE ? OR LOWER(s.details) LIKE ? OR LOWER(s.event_type) LIKE ? "
                "OR LOWER(COALESCE(d.custom_name, '')) LIKE ? OR LOWER(COALESCE(d.hostname, '')) LIKE ?)"
            )
            sess_params.extend([like, like, like, like, like])
        sess_where = " AND ".join(sess_clauses)

        with self._lock:
            recently_offline = self._conn.execute(
                """
                SELECT ip, mac, hostname, custom_name, vendor, device_type,
                       subnet_zone, subnet_label, last_seen, status, online_seconds
                FROM devices
                WHERE is_online = 0 OR status IN ('recently_disconnected', 'offline')
                ORDER BY last_seen DESC
                LIMIT 50
                """
            ).fetchall()
            seen_today = self._conn.execute(
                """
                SELECT ip, mac, hostname, custom_name, vendor, device_type,
                       subnet_zone, subnet_label, first_seen, last_seen, status, online_seconds, bytes_in, bytes_out
                FROM devices
                WHERE last_seen >= ?
                ORDER BY last_seen DESC
                LIMIT 100
                """,
                (start_of_day,),
            ).fetchall()
            sessions = self._conn.execute(
                f"""
                SELECT s.id, s.ip, s.event_type, s.ts, s.details,
                       COALESCE(NULLIF(d.custom_name, ''), NULLIF(d.hostname, ''), s.ip) AS device_name,
                       COALESCE(d.device_type, 'unknown') AS device_type,
                       COALESCE(d.subnet_zone, 'inner_lan') AS subnet_zone,
                       COALESCE(d.subnet_label, 'Lokaal LAN') AS subnet_label
                FROM device_sessions s
                LEFT JOIN devices d ON d.ip = s.ip
                WHERE {sess_where}
                ORDER BY s.ts DESC, s.id DESC
                LIMIT 100
                """,
                sess_params,
            ).fetchall()
            dev_summary = self._conn.execute(
                """
                SELECT SUM(CASE WHEN status = 'offline' OR (is_online = 0 AND COALESCE(status, 'offline') != 'recently_disconnected') THEN 1 ELSE 0 END) AS offline_count,
                       SUM(CASE WHEN status = 'recently_disconnected' THEN 1 ELSE 0 END) AS recently_disconnected_count,
                       SUM(CASE WHEN last_seen >= ? THEN 1 ELSE 0 END) AS seen_today_count
                FROM devices
                """,
                (start_of_day,),
            ).fetchone()
            sess_total = self._conn.execute(
                f"""
                SELECT COUNT(*) AS cnt
                FROM device_sessions s
                LEFT JOIN devices d ON d.ip = s.ip
                WHERE {sess_where}
                """,
                sess_params,
            ).fetchone()["cnt"]

        def _enrich(row: sqlite3.Row) -> dict[str, Any]:
            d = dict(row)
            d["display_name"] = d.get("custom_name") or d.get("hostname") or d["ip"]
            return d

        return {
            "recently_offline": [_enrich(r) for r in recently_offline],
            "seen_today": [_enrich(r) for r in seen_today],
            "sessions": [dict(r) for r in sessions],
            "summary": {
                "offline_count": int((dev_summary["offline_count"] or 0) if dev_summary else 0),
                "recently_disconnected_count": int((dev_summary["recently_disconnected_count"] or 0) if dev_summary else 0),
                "seen_today_count": int((dev_summary["seen_today_count"] or 0) if dev_summary else 0),
                "session_events_count": int(sess_total or 0),
            },
        }

    def get_overview(self, window_seconds: int = 86400, hide_noise: bool = True) -> dict[str, Any]:
        now = int(time.time())
        since = now - max(60, int(window_seconds))
        prev_since = since - max(60, int(window_seconds))
        noise_filter = "AND is_noise = 0" if hide_noise else ""
        with self._lock:
            totals = self._conn.execute(
                f"""
                SELECT COUNT(*) AS total_events,
                       COUNT(DISTINCT app_id) AS active_apps,
                       COUNT(DISTINCT src_ip) AS active_sources,
                       SUM(bytes) AS total_bytes
                FROM activity_events
                WHERE ts >= ? {noise_filter}
                """,
                (since,),
            ).fetchone()

            prev_totals = self._conn.execute(
                f"""
                SELECT COUNT(*) AS total_events,
                       COUNT(DISTINCT app_id) AS active_apps,
                       SUM(bytes) AS total_bytes
                FROM activity_events
                WHERE ts >= ? AND ts < ? {noise_filter}
                """,
                (prev_since, since),
            ).fetchone()

            noise_count_row = self._conn.execute(
                "SELECT COUNT(*) AS cnt FROM activity_events WHERE ts >= ? AND is_noise = 1",
                (since,),
            ).fetchone()

            dev_counts = self._conn.execute(
                """
                SELECT COUNT(*) AS total_devices,
                       SUM(CASE WHEN is_online = 1 THEN 1 ELSE 0 END) AS online_devices,
                       SUM(CASE WHEN subnet_zone = 'inner_lan' THEN 1 ELSE 0 END) AS inner_lan,
                       SUM(CASE WHEN subnet_zone = 'outer_nat' THEN 1 ELSE 0 END) AS outer_nat,
                       SUM(CASE WHEN subnet_zone = 'docker' THEN 1 ELSE 0 END) AS docker,
                       SUM(CASE WHEN status = 'recently_disconnected' THEN 1 ELSE 0 END) AS recently_disconnected,
                       SUM(CASE WHEN status = 'offline' OR (is_online = 0 AND COALESCE(status, 'offline') != 'recently_disconnected') THEN 1 ELSE 0 END) AS offline,
                       SUM(CASE WHEN COALESCE(custom_name, '') = '' AND COALESCE(hostname, '') = '' THEN 1 ELSE 0 END) AS unnamed_count
                FROM devices
                """
            ).fetchone()

            cat_rows = self._conn.execute(
                f"""
                SELECT category, COUNT(*) AS cnt, SUM(bytes) AS total_bytes
                FROM activity_events
                WHERE ts >= ? {noise_filter}
                GROUP BY category
                ORDER BY cnt DESC
                """,
                (since,),
            ).fetchall()

            bw_latest = self._conn.execute(
                """
                SELECT ts, rx_bps, tx_bps
                FROM bandwidth_samples
                WHERE interface = 'all'
                ORDER BY ts DESC
                LIMIT 1
                """
            ).fetchone()

            bw_peak = self._conn.execute(
                """
                SELECT MAX(rx_bps) AS peak_rx_bps, MAX(tx_bps) AS peak_tx_bps,
                       AVG(rx_bps) AS avg_rx_bps, AVG(tx_bps) AS avg_tx_bps,
                       COALESCE(SUM(rx_bytes_delta), 0) AS total_rx_bytes,
                       COALESCE(SUM(tx_bytes_delta), 0) AS total_tx_bytes,
                       AVG(rx_pps) AS avg_rx_pps,
                       AVG(tx_pps) AS avg_tx_pps
                FROM bandwidth_samples
                WHERE interface = 'all' AND ts >= ?
                """,
                (since,),
            ).fetchone()

            dns_snap = self._conn.execute(
                """
                SELECT COUNT(*) AS total_queries,
                       SUM(CASE WHEN blocked = 1 THEN 1 ELSE 0 END) AS blocked_count,
                       SUM(CASE WHEN rcode = 'NXDOMAIN' THEN 1 ELSE 0 END) AS nxdomain_count,
                       AVG(response_ms) AS avg_response_ms
                FROM dns_queries
                WHERE ts >= ?
                """,
                (since,),
            ).fetchone()

            dev_win_rows = self._conn.execute(
                f"""
                SELECT src_ip,
                       COUNT(*) AS window_events,
                       COALESCE(SUM(bytes), 0) AS window_bytes,
                       COALESCE(SUM(CASE WHEN direction = 'in' THEN bytes ELSE 0 END), 0) AS window_bytes_in,
                       COALESCE(SUM(CASE WHEN direction != 'in' THEN bytes ELSE 0 END), 0) AS window_bytes_out
                FROM activity_events
                WHERE ts >= ? {noise_filter}
                GROUP BY src_ip
                """,
                (since,),
            ).fetchall()

        dev_win_map = {
            r["src_ip"]: {
                "window_events": int(r["window_events"] or 0),
                "window_bytes": int(r["window_bytes"] or 0),
                "window_bytes_in": int(r["window_bytes_in"] or 0),
                "window_bytes_out": int(r["window_bytes_out"] or 0),
            }
            for r in dev_win_rows
        }

        top_apps = self.get_top_apps(window_seconds=window_seconds, hide_noise=hide_noise, limit=12)
        all_devices = self.get_devices()
        for d in all_devices:
            w = dev_win_map.get(d["ip"])
            d["window_events"] = w["window_events"] if w else 0
            d["window_bytes"] = w["window_bytes"] if w else 0
            d["window_bytes_in"] = w["window_bytes_in"] if w else 0
            d["window_bytes_out"] = w["window_bytes_out"] if w else 0
        all_devices.sort(
            key=lambda d: (
                d["window_events"] == 0 and d["window_bytes"] == 0,
                -d["window_bytes"],
                -d["window_events"],
                not bool(d.get("is_online")),
                -(d.get("query_count") or 0),
            )
        )
        devices = all_devices[:12]

        bw_history = self.get_bandwidth_history(interface="all", window_seconds=window_seconds)
        health = self.get_health_summary(window_seconds=86400)
        alert_counts = self.get_open_alert_counts()
        recent_alerts = self.get_alerts(status="open", limit=5)

        return {
            "stats": {
                "total_events": totals["total_events"] if totals else 0,
                "prev_total_events": prev_totals["total_events"] if prev_totals else 0,
                "active_apps": totals["active_apps"] if totals else 0,
                "prev_active_apps": prev_totals["active_apps"] if prev_totals else 0,
                "active_sources": totals["active_sources"] if totals else 0,
                "total_bytes": (totals["total_bytes"] or 0) if totals else 0,
                "prev_total_bytes": (prev_totals["total_bytes"] or 0) if prev_totals else 0,
                "noise_events": noise_count_row["cnt"] if noise_count_row else 0,
                "total_devices": dev_counts["total_devices"] if dev_counts else 0,
                "online_devices": (dev_counts["online_devices"] or 0) if dev_counts else 0,
                "device_breakdown": {
                    "inner_lan": int((dev_counts["inner_lan"] or 0) if dev_counts else 0),
                    "outer_nat": int((dev_counts["outer_nat"] or 0) if dev_counts else 0),
                    "docker": int((dev_counts["docker"] or 0) if dev_counts else 0),
                    "recently_disconnected": int((dev_counts["recently_disconnected"] or 0) if dev_counts else 0),
                    "offline": int((dev_counts["offline"] or 0) if dev_counts else 0),
                    "unnamed_count": int((dev_counts["unnamed_count"] or 0) if dev_counts else 0),
                },
                "current_rx_bps": bw_latest["rx_bps"] if bw_latest else 0.0,
                "current_tx_bps": bw_latest["tx_bps"] if bw_latest else 0.0,
                "peak_rx_bps": (bw_peak["peak_rx_bps"] or 0.0) if bw_peak else 0.0,
                "peak_tx_bps": (bw_peak["peak_tx_bps"] or 0.0) if bw_peak else 0.0,
                "avg_rx_bps": round((bw_peak["avg_rx_bps"] or 0.0), 1) if bw_peak else 0.0,
                "avg_tx_bps": round((bw_peak["avg_tx_bps"] or 0.0), 1) if bw_peak else 0.0,
                "total_rx_bytes": int((bw_peak["total_rx_bytes"] or 0) if bw_peak else 0),
                "total_tx_bytes": int((bw_peak["total_tx_bytes"] or 0) if bw_peak else 0),
                "avg_rx_pps": round(float(bw_peak["avg_rx_pps"] or 0.0), 1) if bw_peak else 0.0,
                "avg_tx_pps": round(float(bw_peak["avg_tx_pps"] or 0.0), 1) if bw_peak else 0.0,
                "open_alerts": alert_counts["total"],
            },
            "dns_snapshot": {
                "total_queries": int((dns_snap["total_queries"] or 0) if dns_snap else 0),
                "blocked_count": int((dns_snap["blocked_count"] or 0) if dns_snap else 0),
                "nxdomain_count": int((dns_snap["nxdomain_count"] or 0) if dns_snap else 0),
                "avg_response_ms": round(float(dns_snap["avg_response_ms"]), 1) if (dns_snap and dns_snap["avg_response_ms"] is not None) else None,
            },
            "top_apps": top_apps,
            "top_devices": devices,
            "categories": [dict(r) for r in cat_rows],
            "bandwidth": bw_history,
            "health": health,
            "alert_counts": alert_counts,
            "recent_alerts": recent_alerts,
        }

    def get_db_stats(self) -> dict[str, Any]:
        table_names = (
            "devices",
            "activity_events",
            "bandwidth_samples",
            "dns_queries",
            "health_samples",
            "device_sessions",
            "alerts",
        )
        tables: dict[str, int] = {}
        with self._lock:
            for tbl in table_names:
                cnt = self._conn.execute(f"SELECT COUNT(*) AS cnt FROM {tbl}").fetchone()["cnt"]
                tables[tbl] = int(cnt or 0)
            ev_bounds = self._conn.execute(
                "SELECT MIN(ts) AS oldest_ts, MAX(ts) AS newest_ts FROM activity_events"
            ).fetchone()
            jm_row = self._conn.execute("PRAGMA journal_mode;").fetchone()
            journal_mode = str(jm_row[0]) if jm_row else "unknown"

        db_size_mb: float | None = None
        wal_size_mb: float | None = None
        try:
            if os.path.isfile(self.db_path):
                db_size_mb = round(os.path.getsize(self.db_path) / (1024**2), 2)
            wal_path = f"{self.db_path}-wal"
            wal_size_mb = round(os.path.getsize(wal_path) / (1024**2), 2) if os.path.isfile(wal_path) else 0.0
        except OSError:
            pass

        return {
            "tables": tables,
            "oldest_event_ts": ev_bounds["oldest_ts"] if ev_bounds else None,
            "newest_event_ts": ev_bounds["newest_ts"] if ev_bounds else None,
            "db_size_mb": db_size_mb,
            "wal_size_mb": wal_size_mb,
            "journal_mode": journal_mode,
        }

    def prune_old_data(self, retention_days: int = 30) -> int:
        cutoff = int(time.time()) - max(1, int(retention_days)) * 86400
        with self._lock:
            c1 = self._conn.execute("DELETE FROM activity_events WHERE ts < ?", (cutoff,)).rowcount
            c2 = self._conn.execute("DELETE FROM bandwidth_samples WHERE ts < ?", (cutoff,)).rowcount
            c3 = self._conn.execute("DELETE FROM dns_queries WHERE ts < ?", (cutoff,)).rowcount
            c4 = self._conn.execute("DELETE FROM health_samples WHERE ts < ?", (cutoff,)).rowcount
            c5 = self._conn.execute("DELETE FROM device_sessions WHERE ts < ?", (cutoff,)).rowcount
            c6 = self._conn.execute(
                "DELETE FROM alerts WHERE ts < ? AND status IN ('resolved', 'dismissed')",
                (cutoff,),
            ).rowcount
            self._conn.commit()
            return sum(c or 0 for c in (c1, c2, c3, c4, c5, c6))
