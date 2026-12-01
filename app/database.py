"""Thread-safe SQLite-opslaglaag voor apparaten, activiteit en bandbreedte."""

from __future__ import annotations

import os
import sqlite3
import threading
import time
from typing import Any

from .app_catalog import APPS


class Database:
    """Beheert de SQLite-database in WAL-modus."""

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

            CREATE INDEX IF NOT EXISTS idx_activity_ts ON activity_events(ts DESC);
            CREATE INDEX IF NOT EXISTS idx_activity_app ON activity_events(app_id, ts DESC);
            CREATE INDEX IF NOT EXISTS idx_activity_src ON activity_events(src_ip, ts DESC);
            CREATE INDEX IF NOT EXISTS idx_bw_iface_ts ON bandwidth_samples(interface, ts DESC);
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
    ) -> None:
        if not ip:
            return
        ts = int(now or time.time())
        with self._lock:
            row = self._conn.execute(
                "SELECT mac, hostname, vendor, device_type FROM devices WHERE ip = ?",
                (ip,),
            ).fetchone()
            if row is None:
                self._conn.execute(
                    """
                    INSERT INTO devices (
                        ip, mac, hostname, custom_name, vendor, device_type,
                        subnet_zone, subnet_label, interface, first_seen, last_seen, is_online
                    ) VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?)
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
                    ),
                )
            else:
                new_mac = mac if mac else row["mac"]
                new_host = hostname if hostname else row["hostname"]
                new_vendor = vendor if vendor else row["vendor"]
                # Overschrijf een door de gebruiker gekozen apparaattype niet met 'unknown'
                if row["device_type"] and row["device_type"] != "unknown":
                    new_type = row["device_type"]
                else:
                    new_type = device_type or "unknown"
                self._conn.execute(
                    """
                    UPDATE devices
                    SET mac = ?, hostname = ?, vendor = ?, device_type = ?,
                        subnet_zone = ?, subnet_label = ?, interface = COALESCE(NULLIF(?, ''), interface),
                        last_seen = ?, is_online = ?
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
                        ip,
                    ),
                )
            self._conn.commit()

    def mark_stale_offline(self, cutoff_seconds: int = 600) -> None:
        cutoff = int(time.time()) - cutoff_seconds
        with self._lock:
            self._conn.execute(
                "UPDATE devices SET is_online = 0 WHERE last_seen < ? AND is_online = 1",
                (cutoff,),
            )
            self._conn.commit()

    def update_device_custom(
        self,
        ip: str,
        custom_name: str | None = None,
        device_type: str | None = None,
    ) -> dict[str, Any] | None:
        with self._lock:
            row = self._conn.execute("SELECT * FROM devices WHERE ip = ?", (ip,)).fetchone()
            if row is None:
                return None
            new_name = row["custom_name"] if custom_name is None else custom_name.strip()[:64]
            new_type = row["device_type"] if device_type is None else (device_type.strip()[:32] or "unknown")
            self._conn.execute(
                "UPDATE devices SET custom_name = ?, device_type = ? WHERE ip = ?",
                (new_name, new_type, ip),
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
            device_bumps: dict[str, tuple[int, int, str, str, int]] = {}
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
                    )
                )
                zone = str(ev.get("subnet_zone") or "inner_lan")
                zlabel = str(ev.get("subnet_label") or "Lokaal LAN")
                prev_cnt, prev_bytes, _, _, prev_ts = device_bumps.get(src_ip, (0, 0, zone, zlabel, ts))
                device_bumps[src_ip] = (prev_cnt + 1, prev_bytes + b_size, zone, zlabel, max(prev_ts, ts))

            if event_rows:
                self._conn.executemany(
                    """
                    INSERT INTO activity_events (
                        ts, src_ip, dst_ip, dst_port, proto, domain,
                        app_id, app_name, category, bytes, source, is_noise
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    event_rows,
                )

            for ip, (cnt, b_sum, zone, zlabel, last_ts) in device_bumps.items():
                existing = self._conn.execute("SELECT ip FROM devices WHERE ip = ?", (ip,)).fetchone()
                if existing is None:
                    dtype = "docker" if zone == "docker" else "unknown"
                    self._conn.execute(
                        """
                        INSERT INTO devices (
                            ip, device_type, subnet_zone, subnet_label,
                            first_seen, last_seen, bytes_out, query_count, is_online
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
                        """,
                        (ip, dtype, zone, zlabel, last_ts, last_ts, b_sum, cnt),
                    )
                else:
                    self._conn.execute(
                        """
                        UPDATE devices
                        SET last_seen = MAX(last_seen, ?),
                            bytes_out = bytes_out + ?,
                            query_count = query_count + ?,
                            is_online = 1
                        WHERE ip = ?
                        """,
                        (last_ts, b_sum, cnt, ip),
                    )
            self._conn.commit()

    def record_bandwidth(self, ts: int, interface: str, rx_bps: float, tx_bps: float) -> None:
        with self._lock:
            self._conn.execute(
                "INSERT INTO bandwidth_samples (ts, interface, rx_bps, tx_bps) VALUES (?, ?, ?, ?)",
                (int(ts), interface, float(rx_bps), float(tx_bps)),
            )
            self._conn.commit()

    def get_top_apps(
        self,
        window_seconds: int = 86400,
        hide_noise: bool = True,
        category: str | None = None,
        search: str | None = None,
        limit: int = 100,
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
        params.append(int(limit))

        with self._lock:
            rows = self._conn.execute(
                f"""
                SELECT app_id,
                       MAX(app_name) AS app_name,
                       MAX(category) AS category,
                       MAX(is_noise) AS is_noise,
                       COUNT(*) AS event_count,
                       SUM(bytes) AS total_bytes,
                       COUNT(DISTINCT src_ip) AS device_count,
                       MAX(ts) AS last_seen
                FROM activity_events
                WHERE {where_sql}
                GROUP BY app_id
                ORDER BY event_count DESC, total_bytes DESC
                LIMIT ?
                """,
                params,
            ).fetchall()

        results: list[dict[str, Any]] = []
        for r in rows:
            meta = APPS.get(r["app_id"], APPS["other"])
            results.append(
                {
                    "app_id": r["app_id"],
                    "name": meta["name"] if r["app_id"] in APPS else r["app_name"],
                    "category": meta["category"] if r["app_id"] in APPS else r["category"],
                    "color": meta["color"],
                    "is_noise": bool(r["is_noise"]),
                    "event_count": r["event_count"],
                    "total_bytes": r["total_bytes"] or 0,
                    "device_count": r["device_count"],
                    "last_seen": r["last_seen"],
                }
            )
        return results

    def get_app_detail(self, app_id: str, window_seconds: int = 86400) -> dict[str, Any]:
        since = int(time.time()) - max(60, int(window_seconds))
        meta = APPS.get(app_id, {"id": app_id, "name": app_id, "category": "other", "color": "#64748B", "is_noise": False})
        with self._lock:
            summary = self._conn.execute(
                """
                SELECT COUNT(*) AS event_count,
                       SUM(bytes) AS total_bytes,
                       COUNT(DISTINCT src_ip) AS device_count,
                       MAX(ts) AS last_seen
                FROM activity_events
                WHERE app_id = ? AND ts >= ?
                """,
                (app_id, since),
            ).fetchone()

            domains = self._conn.execute(
                """
                SELECT domain, COUNT(*) AS cnt, MAX(ts) AS last_seen
                FROM activity_events
                WHERE app_id = ? AND ts >= ? AND domain != ''
                GROUP BY domain
                ORDER BY cnt DESC
                LIMIT 15
                """,
                (app_id, since),
            ).fetchall()

            dev_rows = self._conn.execute(
                """
                SELECT e.src_ip AS ip,
                       COUNT(*) AS cnt,
                       SUM(e.bytes) AS total_bytes,
                       MAX(e.ts) AS last_seen,
                       COALESCE(NULLIF(d.custom_name, ''), NULLIF(d.hostname, ''), e.src_ip) AS display_name,
                       COALESCE(d.device_type, 'unknown') AS device_type,
                       COALESCE(d.subnet_zone, 'inner_lan') AS subnet_zone,
                       COALESCE(d.subnet_label, 'Lokaal LAN') AS subnet_label
                FROM activity_events e
                LEFT JOIN devices d ON d.ip = e.src_ip
                WHERE e.app_id = ? AND e.ts >= ?
                GROUP BY e.src_ip
                ORDER BY cnt DESC
                LIMIT 15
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
                LIMIT 25
                """,
                (app_id, since),
            ).fetchall()

        return {
            "app": meta,
            "summary": {
                "event_count": summary["event_count"] if summary else 0,
                "total_bytes": (summary["total_bytes"] or 0) if summary else 0,
                "device_count": summary["device_count"] if summary else 0,
                "last_seen": summary["last_seen"] if summary else None,
            },
            "top_domains": [dict(r) for r in domains],
            "top_devices": [dict(r) for r in dev_rows],
            "recent_events": [dict(r) for r in recent],
        }

    def get_devices(self, zone: str | None = None, search: str | None = None) -> list[dict[str, Any]]:
        since = int(time.time()) - 86400
        clauses = ["1=1"]
        params: list[Any] = []
        if zone and zone != "all":
            clauses.append("subnet_zone = ?")
            params.append(zone)
        if search:
            like = f"%{search.strip().lower()}%"
            clauses.append(
                "(LOWER(ip) LIKE ? OR LOWER(mac) LIKE ? OR LOWER(hostname) LIKE ? OR LOWER(custom_name) LIKE ? OR LOWER(vendor) LIKE ?)"
            )
            params.extend([like, like, like, like, like])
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

        out: list[dict[str, Any]] = []
        for r in rows:
            item = dict(r)
            item["display_name"] = r["custom_name"] or r["hostname"] or r["ip"]
            item["top_apps"] = apps_by_ip.get(r["ip"], [])
            out.append(item)
        return out

    def get_device_detail(self, ip: str, window_seconds: int = 86400) -> dict[str, Any] | None:
        since = int(time.time()) - max(60, int(window_seconds))
        with self._lock:
            dev = self._conn.execute("SELECT * FROM devices WHERE ip = ?", (ip,)).fetchone()
            if dev is None:
                return None
            top_apps = self._conn.execute(
                """
                SELECT app_id, MAX(app_name) AS app_name, MAX(category) AS category,
                       COUNT(*) AS event_count, SUM(bytes) AS total_bytes, MAX(ts) AS last_seen
                FROM activity_events
                WHERE src_ip = ? AND ts >= ? AND is_noise = 0
                GROUP BY app_id
                ORDER BY event_count DESC
                LIMIT 15
                """,
                (ip, since),
            ).fetchall()
            recent = self._conn.execute(
                """
                SELECT *
                FROM activity_events
                WHERE src_ip = ? AND ts >= ?
                ORDER BY ts DESC, id DESC
                LIMIT 50
                """,
                (ip, since),
            ).fetchall()

        dev_dict = dict(dev)
        dev_dict["display_name"] = dev["custom_name"] or dev["hostname"] or dev["ip"]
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
                    "last_seen": r["last_seen"],
                }
            )
        return {
            "device": dev_dict,
            "top_apps": enriched_apps,
            "recent_events": [dict(r) for r in recent],
        }

    def get_activity(
        self,
        limit: int = 100,
        hide_noise: bool = True,
        app_id: str | None = None,
        device_ip: str | None = None,
        search: str | None = None,
        source: str | None = None,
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
            clauses.append("e.source = ?")
            params.append(source)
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

    def get_bandwidth_history(self, interface: str = "all", window_seconds: int = 3600) -> list[dict[str, Any]]:
        since = int(time.time()) - max(60, int(window_seconds))
        with self._lock:
            rows = self._conn.execute(
                """
                SELECT ts, rx_bps, tx_bps
                FROM bandwidth_samples
                WHERE interface = ? AND ts >= ?
                ORDER BY ts ASC
                """,
                (interface, since),
            ).fetchall()

        data = [dict(r) for r in rows]
        if len(data) <= 300:
            return data
        step = max(1, len(data) // 300)
        return data[::step]

    def get_overview(self, window_seconds: int = 86400, hide_noise: bool = True) -> dict[str, Any]:
        since = int(time.time()) - max(60, int(window_seconds))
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

            noise_count_row = self._conn.execute(
                "SELECT COUNT(*) AS cnt FROM activity_events WHERE ts >= ? AND is_noise = 1",
                (since,),
            ).fetchone()

            dev_counts = self._conn.execute(
                """
                SELECT COUNT(*) AS total_devices,
                       SUM(CASE WHEN is_online = 1 THEN 1 ELSE 0 END) AS online_devices
                FROM devices
                """
            ).fetchone()

            cat_rows = self._conn.execute(
                f"""
                SELECT category, COUNT(*) AS cnt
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
                SELECT MAX(rx_bps) AS peak_rx_bps, MAX(tx_bps) AS peak_tx_bps
                FROM bandwidth_samples
                WHERE interface = 'all' AND ts >= ?
                """,
                (since,),
            ).fetchone()

        top_apps = self.get_top_apps(window_seconds=window_seconds, hide_noise=hide_noise, limit=12)
        devices = self.get_devices()[:10]
        bw_history = self.get_bandwidth_history(interface="all", window_seconds=min(window_seconds, 3600))

        return {
            "stats": {
                "total_events": totals["total_events"] if totals else 0,
                "active_apps": totals["active_apps"] if totals else 0,
                "active_sources": totals["active_sources"] if totals else 0,
                "total_bytes": (totals["total_bytes"] or 0) if totals else 0,
                "noise_events": noise_count_row["cnt"] if noise_count_row else 0,
                "total_devices": dev_counts["total_devices"] if dev_counts else 0,
                "online_devices": (dev_counts["online_devices"] or 0) if dev_counts else 0,
                "current_rx_bps": bw_latest["rx_bps"] if bw_latest else 0.0,
                "current_tx_bps": bw_latest["tx_bps"] if bw_latest else 0.0,
                "peak_rx_bps": (bw_peak["peak_rx_bps"] or 0.0) if bw_peak else 0.0,
                "peak_tx_bps": (bw_peak["peak_tx_bps"] or 0.0) if bw_peak else 0.0,
            },
            "top_apps": top_apps,
            "top_devices": devices,
            "categories": [dict(r) for r in cat_rows],
            "bandwidth": bw_history,
        }

    def prune_old_data(self, retention_days: int = 30) -> int:
        cutoff = int(time.time()) - max(1, int(retention_days)) * 86400
        with self._lock:
            c1 = self._conn.execute("DELETE FROM activity_events WHERE ts < ?", (cutoff,)).rowcount
            c2 = self._conn.execute("DELETE FROM bandwidth_samples WHERE ts < ?", (cutoff,)).rowcount
            self._conn.commit()
            return (c1 or 0) + (c2 or 0)
