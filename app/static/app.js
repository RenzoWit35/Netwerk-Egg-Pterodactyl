/* NetScope v2 Frontend Controller — UniFi-stijl, Onderzoekspagina's, DNS Analytics, Alerts & Topologie */
(function () {
  "use strict";

  var Icons = window.NetScopeIcons;
  var Charts = window.NetScopeCharts;
  var esc = Icons.escapeHtml;
  var fmtBps = Charts.fmtBps;
  var fmtBytes = Charts.fmtBytes;
  var fmtTimeFull = Charts.fmtTimeFull;

  var I18N = {
    nl: {
      brandSub: "Gratis Netwerk & DPI Platform",
      noiseHide: "Systeemruis verbergen",
      scan: "Scannen",
      scanning: "Scannen...",
      navOverview: "Overzicht",
      navApps: "Applicaties",
      navDevices: "Apparaten",
      navTopology: "Netwerkkaart",
      navDns: "DNS Analytics",
      navActivity: "Live Activiteit",
      navSecurity: "Beveiliging",
      navPtero: "Pterodactyl",
      navSettings: "Instellingen",
      grpMonitoring: "Monitoring",
      grpInvestigation: "Onderzoek",
      grpSystem: "Systeem",
      unavailable: "Niet beschikbaar",
      save: "Opslaan",
      saved: "Opgeslagen!",
      noData: "Nog geen gegevens vastgelegd in dit tijdvak.",
      pause: "⏸ Pauzeren",
      resume: "▶ Hervatten",
      categories: {
        all: "Alles",
        streaming: "Streaming",
        gaming: "Gaming",
        messaging: "Messaging",
        social: "Social",
        cloud: "Cloud & AI",
        dev: "Dev & Homelab",
        smarthome: "Smart Home",
        shopping: "Winkels",
        finance: "Banken",
        ads: "Trackers",
        system: "Systeem",
        other: "Overig",
      },
    },
    en: {
      brandSub: "Free Network & DPI Platform",
      noiseHide: "Hide system noise",
      scan: "Scan",
      scanning: "Scanning...",
      navOverview: "Overview",
      navApps: "Applications",
      navDevices: "Devices",
      navTopology: "Network Map",
      navDns: "DNS Analytics",
      navActivity: "Live Activity",
      navSecurity: "Security",
      navPtero: "Pterodactyl",
      navSettings: "Settings",
      grpMonitoring: "Monitoring",
      grpInvestigation: "Investigation",
      grpSystem: "System",
      unavailable: "Unavailable",
      save: "Save",
      saved: "Saved!",
      noData: "No data recorded yet in this time range.",
      pause: "⏸ Pause",
      resume: "▶ Resume",
      categories: {
        all: "All",
        streaming: "Streaming",
        gaming: "Gaming",
        messaging: "Messaging",
        social: "Social",
        cloud: "Cloud & AI",
        dev: "Dev & Homelab",
        smarthome: "Smart Home",
        shopping: "Shopping",
        finance: "Finance",
        ads: "Trackers",
        system: "System",
        other: "Other",
      },
    },
  };

  var TAB_NAMES = {
    overview: "navOverview",
    apps: "navApps",
    devices: "navDevices",
    topology: "navTopology",
    dns: "navDns",
    activity: "navActivity",
    security: "navSecurity",
    pterodactyl: "navPtero",
    settings: "navSettings",
  };

  var DEVICE_TYPES = [
    ["unknown", "Onbekend / Overig"],
    ["desktop", "PC / Laptop"],
    ["phone", "Telefoon / Tablet"],
    ["tv", "Smart TV"],
    ["console", "Gameconsole"],
    ["router", "Router (LAN Gateway)"],
    ["modem", "ISP Modem"],
    ["server", "Server / NAS"],
    ["iot", "Smart Home / IoT"],
    ["docker", "Docker / Pterodactyl"],
  ];

  var state = {
    lang: localStorage.getItem("netscope_lang") || "nl",
    theme: localStorage.getItem("netscope_theme") || "dark",
    tab: "overview",
    detailMode: null, // null | { kind: 'app'|'device', id: '...' }
    hideNoise: true,
    bwInterface: "all",
    bwWindow: 3600,
    appWindow: 86400,
    appCategory: "all",
    appSort: "events",
    appSearch: "",
    deviceZone: "all",
    deviceStatus: "all",
    deviceSearch: "",
    dnsSearch: "",
    dnsQtype: "all",
    dnsRcode: "all",
    dnsDeviceIp: "all",
    dnsOffset: 0,
    actView: "live",
    actSource: "all",
    actSearch: "",
    actPaused: false,
    alertStatus: "open",
    alertSeverity: "all",
    lastUpdateTs: 0,
    lastDrawerAppId: null,
    renameIp: "",
    client: {
      ip: "",
      window: 86400,
      logTab: "activity",
      search: "",
      appId: "all",
      source: "all",
      rcode: "all",
      bucketStart: null,
      bucketEnd: null,
      offset: 0,
      appSort: "recent",
      lastDetail: null,
    },
    bwChart: null,
    topoCanvas: null,
    ws: null,
  };

  function $(id) {
    return document.getElementById(id);
  }

  function t(key) {
    return (I18N[state.lang] && I18N[state.lang][key]) || I18N.nl[key] || key;
  }

  function fmtDateTime(ts) {
    if (!ts) return t("unavailable");
    return new Date(Number(ts) * 1000).toLocaleString(state.lang === "nl" ? "nl-NL" : "en-US");
  }

  function fmtShortHM(ts) {
    if (!ts) return "-";
    var d = new Date(Number(ts) * 1000);
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  function fmtShortDateTime(ts) {
    if (!ts) return "-";
    var d = new Date(Number(ts) * 1000);
    var dd = String(d.getDate()).padStart(2, "0");
    var mm = String(d.getMonth() + 1).padStart(2, "0");
    return dd + "-" + mm + " " + fmtTimeFull(ts);
  }

  function fmtSessionRange(startTs, endTs) {
    if (!startTs) return "-";
    var sDate = new Date(Number(startTs) * 1000);
    var now = new Date();
    var sameDay =
      sDate.getFullYear() === now.getFullYear() &&
      sDate.getMonth() === now.getMonth() &&
      sDate.getDate() === now.getDate();
    var dayPrefix = sameDay
      ? ""
      : String(sDate.getDate()).padStart(2, "0") + "-" + String(sDate.getMonth() + 1).padStart(2, "0") + " ";
    var startStr = fmtShortHM(startTs);
    if (!endTs || Math.abs(Number(endTs) - Number(startTs)) < 60) {
      return dayPrefix + startStr;
    }
    return dayPrefix + startStr + " – " + fmtShortHM(endTs);
  }

  function fmtDuration(sec) {
    var s = Math.max(0, Number(sec) || 0);
    var d = Math.floor(s / 86400);
    var h = Math.floor((s % 86400) / 3600);
    var m = Math.floor((s % 3600) / 60);
    if (d > 0) return d + "d " + h + "u";
    if (h > 0) return h + "u " + m + "m";
    return m + "m";
  }

  function timeAgo(ts) {
    if (!ts) return "-";
    var diff = Math.max(0, Math.floor(Date.now() / 1000) - Number(ts));
    if (diff < 60) return diff + "s";
    if (diff < 3600) return Math.floor(diff / 60) + "m";
    if (diff < 86400) return Math.floor(diff / 3600) + "u";
    return Math.floor(diff / 86400) + "d";
  }

  async function api(url, opts) {
    var res = await fetch(url, opts || {});
    if (!res.ok) throw new Error("HTTP " + res.status);
    state.lastUpdateTs = Math.floor(Date.now() / 1000);
    updateFreshness();
    return res.json();
  }

  function updateFreshness() {
    var el = $("lastUpdateText");
    if (!el) return;
    if (!state.lastUpdateTs) {
      el.textContent = "Laatste update: -";
      return;
    }
    var age = Math.floor(Date.now() / 1000) - state.lastUpdateTs;
    el.textContent = "Bijgewerkt: " + fmtTimeFull(state.lastUpdateTs) + (age > 35 ? " (verouderd)" : "");
    el.style.color = age > 35 ? "var(--amber)" : "var(--text-soft)";
  }

  function zoneBadge(zone, label) {
    return '<span class="zone-badge zone-' + esc(zone || "inner_lan") + '">' + esc(label || zone || "LAN") + "</span>";
  }

  function statusBadge(status) {
    var map = {
      online: "Online",
      recently_disconnected: "Recent verbroken",
      offline: "Offline",
      unknown: "Onbekend",
    };
    var st = status || "unknown";
    return '<span class="status-badge st-' + esc(st) + '">' + esc(map[st] || st) + "</span>";
  }

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    $("themeBtn").textContent = state.theme === "dark" ? "☀" : "☾";
    if (state.bwChart) state.bwChart.draw();
  }

  function applyLanguage() {
    document.documentElement.lang = state.lang;
    $("brandSub").textContent = t("brandSub");
    $("noiseToggleLabel").textContent = t("noiseHide");
    $("scanBtnLabel").textContent = t("scan");
    $("pauseActBtn").textContent = state.actPaused ? t("resume") : t("pause");
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      var k = el.getAttribute("data-i18n");
      if (k) el.textContent = t(k);
    });
    renderCategoryChips();
    updateBreadcrumb();
  }

  function updateBreadcrumb(extraLabel) {
    var baseTitle = t(TAB_NAMES[state.tab] || "navOverview");
    if (extraLabel) {
      $("breadcrumb").innerHTML =
        "<button type='button' class='breadcrumb-link' id='bcBackBtn'>" +
        esc(baseTitle) +
        "</button> <span style='color:var(--text-soft);'>›</span> <span>" +
        esc(extraLabel) +
        "</span>";
      $("bcBackBtn").addEventListener("click", function () {
        switchTab(state.tab);
      });
    } else {
      $("breadcrumb").textContent = baseTitle;
    }
  }

  function switchTab(tabName) {
    state.tab = tabName;
    state.detailMode = null;
    $("sidebar").classList.remove("open");
    document.querySelectorAll("#sidebarNav .nav-item").forEach(function (el) {
      el.classList.toggle("active", el.getAttribute("data-tab") === tabName);
    });
    document.querySelectorAll(".tab-panel").forEach(function (el) {
      el.classList.toggle("active", el.id === "tab-" + tabName);
    });
    updateBreadcrumb();
    if (tabName === "overview") loadOverview();
    else if (tabName === "apps") loadApps();
    else if (tabName === "devices") loadDevices();
    else if (tabName === "topology") loadTopologyPage();
    else if (tabName === "dns") loadDnsAnalytics();
    else if (tabName === "activity") {
      if (state.actView === "live") loadActivity();
      else loadHistory();
    } else if (tabName === "security") loadAlerts();
    else if (tabName === "pterodactyl") loadPterodactylAndSystem();
    else if (tabName === "settings") loadSettings();
  }

  /* ---- Render Helpers ---- */
  function renderAppCard(app, maxEvents) {
    var pct = maxEvents > 0 ? Math.max(4, Math.min(100, Math.round((app.event_count / maxEvents) * 100))) : (app.traffic_pct || 10);
    return (
      '<div class="app-card" data-app-id="' + esc(app.app_id) + '">' +
      '<div class="app-card-top">' +
      '<div class="app-icon-box">' + Icons.getAppIcon(app.app_id, app.name, app.color) + "</div>" +
      '<div class="app-meta">' +
      '<div class="app-name">' + esc(app.name) + "</div>" +
      '<div class="app-stats num">' + esc(app.event_count) + " events • " + esc(app.device_count) + " dev" +
      (app.total_bytes ? " • " + formatBytesOrZero(app.total_bytes) : "") +
      "</div>" +
      "</div>" +
      '<span class="kpi-sub num" style="font-weight:700;">' + (app.traffic_pct !== undefined ? esc(app.traffic_pct) + "%" : "") + "</span>" +
      "</div>" +
      '<div class="usage-bar-track"><div class="usage-bar-fill" style="width:' + pct + '%;background:' + esc(app.color || "var(--accent)") + ';"></div></div>' +
      "</div>"
    );
  }

  function formatBytesOrZero(b) {
    return fmtBytes(b || 0);
  }

  function renderCategoryChips() {
    var cats = I18N[state.lang].categories;
    $("appCatFilters").innerHTML = Object.keys(cats).map(function (k) {
      return (
        '<button type="button" class="chip ' +
        (state.appCategory === k ? "active" : "") +
        '" data-cat="' + esc(k) + '">' + esc(cats[k]) + "</button>"
      );
    }).join("");
  }

  function renderHealthStrip(h) {
    var hl = h || {};
    var status = hl.status || "unknown";
    var dotCls = status === "healthy" ? "ok" : status === "degraded" ? "warn" : status === "offline" ? "err" : "";
    var statusText = status === "healthy" ? "Online" : status === "degraded" ? "Vertraagd" : status === "offline" ? "Offline" : t("unavailable");

    var cells = [
      ["Internet", '<span class="dot ' + dotCls + '"></span>' + esc(statusText)],
      ["WAN Latency", hl.latency_ms !== null && hl.latency_ms !== undefined ? esc(hl.latency_ms) + " ms" : t("unavailable")],
      ["Packet Loss", hl.packet_loss_pct !== null && hl.packet_loss_pct !== undefined ? esc(hl.packet_loss_pct) + "%" : t("unavailable")],
      ["Jitter", hl.jitter_ms !== null && hl.jitter_ms !== undefined ? esc(hl.jitter_ms) + " ms" : t("unavailable")],
      ["DNS Responstijd", hl.dns_ms !== null && hl.dns_ms !== undefined ? esc(hl.dns_ms) + " ms" : t("unavailable")],
      ["Gateway Latency", hl.gateway_ms !== null && hl.gateway_ms !== undefined ? esc(hl.gateway_ms) + " ms" : t("unavailable")],
      ["WAN Uptime (24u)", hl.uptime_pct !== null && hl.uptime_pct !== undefined ? esc(hl.uptime_pct) + "%" : t("unavailable")],
      ["Laatste uitval", hl.last_interruption_ts ? timeAgo(hl.last_interruption_ts) + " geleden" : (hl.sample_count > 0 ? "Geen" : t("unavailable"))],
    ];
    $("healthStrip").innerHTML = cells.map(function (c) {
      return (
        '<div class="health-cell">' +
        '<div class="health-label">' + esc(c[0]) + "</div>" +
        '<div class="health-val num">' + c[1] + "</div>" +
        "</div>"
      );
    }).join("");
  }

  function formatDelta(cur, prev) {
    if (!prev || prev <= 0) return "";
    var pct = Math.round(((cur - prev) / prev) * 100);
    var cls = pct >= 0 ? "delta-up" : "delta-down";
    return ' <span class="' + cls + '">(' + (pct >= 0 ? "+" : "") + pct + "% vs vorige)</span>";
  }

  /* ---- Tab 1: Overview ---- */
  async function loadOverview() {
    try {
      var data = await api("/api/overview?window=" + state.bwWindow + "&hide_noise=" + state.hideNoise);
      var st = data.stats || {};

      $("topRx").textContent = fmtBps(st.current_rx_bps);
      $("topTx").textContent = fmtBps(st.current_tx_bps);
      $("kpiSpeedVal").textContent = "↓ " + fmtBps(st.current_rx_bps);
      $("kpiSpeedSub").textContent = "↑ " + fmtBps(st.current_tx_bps) + " • Gem: " + fmtBps(st.avg_rx_bps) + " • Piek: " + fmtBps(st.peak_rx_bps);
      $("kpiDevicesVal").textContent = st.online_devices + " / " + st.total_devices;
      $("kpiAppsVal").textContent = String(st.active_apps || 0);
      $("kpiAppsSub").innerHTML = "Volume: " + fmtBytes(st.total_bytes) + formatDelta(st.active_apps, st.prev_active_apps);
      $("kpiEventsVal").textContent = String(st.total_events || 0);
      $("kpiEventsSub").innerHTML = "Ruis: " + (st.noise_events || 0) + formatDelta(st.total_events, st.prev_total_events);

      // Alert badge in sidebar
      var ac = data.alert_counts || { total: 0 };
      var badge = $("sidebarAlertBadge");
      if (ac.total > 0) {
        badge.style.display = "inline-block";
        badge.textContent = String(ac.total);
      } else {
        badge.style.display = "none";
      }

      // NAT pill
      var topo = data.topology || {};
      var natMode = topo.nat_mode || "unknown";
      $("natModeText").textContent = natMode === "double_nat" ? "Double NAT" : natMode === "cgnat" ? "CGNAT" : natMode === "single_nat" ? "Enkele NAT" : "NAT";
      $("natDot").className = "dot " + (natMode === "double_nat" ? "warn" : "ok");

      // DNS pill & setup banner
      var dns = data.dns_status || {};
      if (dns.running) {
        $("dnsDot").className = "dot ok";
        $("dnsPillText").textContent = "DNS " + dns.bind_ip + " (" + dns.queries_total + ")";
      } else {
        $("dnsDot").className = "dot " + (dns.enabled ? "warn" : "err");
        $("dnsPillText").textContent = "DNS " + (dns.enabled ? "Standby" : "Uit");
      }

      if (dns.running && dns.queries_total === 0 && (topo.host_ip || dns.bind_ip)) {
        var ipTarget = dns.bind_ip || topo.host_ip;
        $("dnsSetupBanner").style.display = "flex";
        $("dnsBannerText").textContent = "Stel op je router (LAN → DHCP Server → DNS Server 1) in op " + ipTarget + " voor volledig app-inzicht in huis.";
      } else {
        $("dnsSetupBanner").style.display = "none";
      }

      renderHealthStrip(data.health);

      // Bandwidth Chart
      if (state.bwInterface === "all") {
        state.bwChart.setData(data.bandwidth || [], { avg_rx_bps: st.avg_rx_bps, peak_rx_bps: st.peak_rx_bps }, "all");
      } else {
        loadBandwidthOnly();
      }

      // Top Apps
      var apps = data.top_apps || [];
      var maxEv = apps.length ? apps[0].event_count : 1;
      $("overviewTopApps").innerHTML = apps.length
        ? apps.map(function (a) { return renderAppCard(a, maxEv); }).join("")
        : '<div class="empty-state">' + esc(t("noData")) + "</div>";

      // Top Devices
      var devs = data.top_devices || [];
      $("overviewTopDevices").innerHTML = devs.length
        ? devs.slice(0, 6).map(function (d) {
            var mini = (d.top_apps || []).map(function (a) {
              return '<span class="app-icon-sm" title="' + esc(a.name) + '">' + Icons.getAppIcon(a.app_id, a.name, a.color) + "</span>";
            }).join("");
            return (
              '<div class="device-row" data-device-ip="' + esc(d.ip) + '">' +
              '<div class="device-left">' +
              '<div class="device-icon-wrap">' + Icons.getDeviceIcon(d.device_type) + "</div>" +
              '<div style="min-width:0;">' +
              '<div class="app-name"><span class="dot ' + (d.status === "online" ? "ok" : "warn") + '" style="margin-right:6px;"></span>' + esc(d.display_name) + "</div>" +
              '<div class="app-stats mono">' + esc(d.ip) + " " + zoneBadge(d.subnet_zone, d.subnet_label) + " • ↓ " + fmtBytes(d.bytes_in || 0) + " / ↑ " + fmtBytes(d.bytes_out || 0) + "</div>" +
              "</div></div>" +
              '<div class="device-apps-mini">' + mini + "</div>" +
              "</div>"
            );
          }).join("")
        : '<div class="empty-state">' + esc(t("noData")) + "</div>";

      // Category Donut
      Charts.renderCategoryDonut($("overviewDonut"), data.categories || [], function (cat) {
        state.appCategory = cat;
        switchTab("apps");
      });

      // Recent Alerts
      var alerts = data.recent_alerts || [];
      $("overviewAlerts").innerHTML = alerts.length
        ? alerts.map(renderAlertCardCompact).join("")
        : '<div class="kpi-sub">Geen openstaande meldingen — alles ziet er normaal uit.</div>';
    } catch (err) {
      console.error("loadOverview fout:", err);
    }
  }

  function renderAlertCardCompact(a) {
    return (
      '<div class="alert-card alert-' + esc(a.severity) + '">' +
      '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap;">' +
      '<div><span class="status-badge sev-' + esc(a.severity) + '">' + esc(a.severity.toUpperCase()) + "</span> " +
      '<span class="pill" style="padding:1px 7px;font-size:10.5px;">' + (a.is_confirmed ? "Bevestigd" : "Patroon") + "</span> " +
      "<strong>" + esc(a.title) + "</strong></div>" +
      '<span class="kpi-sub mono">' + fmtDateTime(a.ts) + "</span>" +
      "</div>" +
      '<div class="kpi-sub" style="margin-top:4px;color:var(--text-muted);">' + esc(a.description) + "</div>" +
      "</div>"
    );
  }

  async function loadBandwidthOnly() {
    try {
      var data = await api("/api/bandwidth?interface=" + encodeURIComponent(state.bwInterface) + "&window=" + state.bwWindow);
      state.bwChart.setData(data.samples || [], data.summary || {}, state.bwInterface);
    } catch (err) {
      console.error("loadBandwidthOnly fout:", err);
    }
  }

  /* ---- Tab 2: Applications + App Detail Page ---- */
  async function loadApps() {
    try {
      var url =
        "/api/apps?window=" + state.appWindow +
        "&hide_noise=" + state.hideNoise +
        "&category=" + encodeURIComponent(state.appCategory) +
        "&sort=" + encodeURIComponent(state.appSort) +
        "&search=" + encodeURIComponent(state.appSearch) +
        "&limit=150";
      var data = await api(url);
      var apps = data.apps || [];
      var maxEv = apps.length ? Math.max.apply(null, apps.map(function (a) { return a.event_count || 1; })) : 1;
      $("allAppsGrid").innerHTML = apps.length
        ? apps.map(function (a) { return renderAppCard(a, maxEv); }).join("")
        : '<div class="empty-state">' + esc(t("noData")) + "</div>";
    } catch (err) {
      console.error("loadApps fout:", err);
    }
  }

  async function openAppDetailPage(appId) {
    state.tab = "apps";
    state.detailMode = { kind: "app", id: appId };
    document.querySelectorAll(".tab-panel").forEach(function (el) {
      el.classList.toggle("active", el.id === "tab-app-detail");
    });
    try {
      var data = await api("/api/apps/" + encodeURIComponent(appId) + "?window=" + state.appWindow);
      var app = data.app || { id: appId, name: appId, color: "#475569", category: "other" };
      var sum = data.summary || {};
      updateBreadcrumb(app.name);

      var timeline = data.timeline || [];
      var maxB = timeline.length ? Math.max.apply(null, timeline.map(function (b) { return b.events || 1; })) : 1;
      var barsHtml = timeline.length
        ? '<div class="mini-bars">' + timeline.map(function (b) {
            var hPct = Math.max(8, Math.round(((b.events || 0) / maxB) * 100));
            return '<div class="mini-bar-col" style="height:' + hPct + '%;" title="' + esc(fmtTimeFull(b.bucket_ts) + ": " + b.events + " events (" + fmtBytes(b.bytes) + ")") + '"></div>';
          }).join("") + "</div>"
        : '<div class="kpi-sub">Geen tijdlijn-data beschikbaar.</div>';

      var devsHtml = (data.top_devices || []).length
        ? data.top_devices.map(function (d) {
            var curEditName = d.custom_name || (d.display_name !== d.ip ? d.display_name : "");
            return (
              '<div class="device-row" data-device-ip="' + esc(d.ip) + '">' +
              '<div class="device-left">' +
              '<div class="device-icon-wrap">' + Icons.getDeviceIcon(d.device_type) + "</div>" +
              "<div><div><strong>" + esc(d.display_name) + "</strong>" +
              '<button type="button" class="icon-edit-btn" title="Naam geven" data-rename-ip="' + esc(d.ip) + '" data-rename-name="' + esc(curEditName) + '">✎</button> ' +
              zoneBadge(d.subnet_zone, d.subnet_label) + "</div>" +
              "<div class='kpi-sub mono'>" + esc(d.ip) + (d.vendor ? " • " + esc(d.vendor) : "") +
              (d.last_seen ? " • Laatst: " + timeAgo(d.last_seen) + " geleden (" + fmtShortHM(d.last_seen) + ")" : "") +
              "</div></div></div>" +
              "<span class='num'><strong>" + esc(d.cnt) + "</strong> events • " + fmtBytes(d.total_bytes) + "</span>" +
              "</div>"
            );
          }).join("")
        : '<div class="kpi-sub">Geen apparaten geregistreerd.</div>';

      var domainsHtml = (data.top_domains || []).length
        ? data.top_domains.map(function (d) {
            return "<div style='display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);'><span class='mono'>" + esc(d.domain) + "</span><span class='num'>" + esc(d.cnt) + " • " + fmtBytes(d.total_bytes || 0) + "</span></div>";
          }).join("")
        : '<div class="kpi-sub">Geen domeinen vastgelegd.</div>';

      $("appDetailPage").innerHTML =
        '<div class="card">' +
        '<div class="card-header">' +
        '<div style="display:flex;align-items:center;gap:12px;">' +
        '<div class="app-icon-box" style="width:42px;height:42px;">' + Icons.getAppIcon(app.id, app.name, app.color) + "</div>" +
        '<div><h2 class="card-title" style="font-size:17px;">' + esc(app.name) + "</h2><div class='kpi-sub'>Categorie: " + esc(app.category) + "</div></div>" +
        "</div>" +
        '<button type="button" class="btn" id="backToAppsBtn">← Terug naar Applicaties</button>' +
        "</div>" +
        '<div class="kpi-grid">' +
        '<div class="kpi-card"><div class="kpi-label">Download / Upload</div><div class="kpi-value num" style="font-size:16px;">↓ ' + fmtBytes(sum.bytes_in) + " / ↑ " + fmtBytes(sum.bytes_out) + "</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">Totaal Volume &amp; Gem.</div><div class="kpi-value num" style="font-size:16px;">' + fmtBytes(sum.total_bytes) + '</div><div class="kpi-sub num">' + fmtBps(sum.avg_bps || 0) + "</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">Apparaten</div><div class="kpi-value num">' + esc(sum.device_count || 0) + "</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">Laatste Activiteit</div><div class="kpi-value num" style="font-size:15px;">' + fmtDateTime(sum.last_seen) + "</div></div>" +
        "</div>" +
        '<h3 style="margin:6px 0 4px;font-size:13px;">Activiteitentijdlijn</h3>' +
        barsHtml +
        "</div>" +
        '<div class="two-col-equal">' +
        '<div class="card" style="margin-bottom:0;"><div class="card-header"><h2 class="card-title">Apparaten met ' + esc(app.name) + "</h2></div>" + devsHtml + "</div>" +
        '<div class="card" style="margin-bottom:0;"><div class="card-header"><h2 class="card-title">Domeinen</h2></div>' + domainsHtml + "</div>" +
        "</div>";

      $("backToAppsBtn").addEventListener("click", function () { switchTab("apps"); });
    } catch (err) {
      console.error("openAppDetailPage fout:", err);
    }
  }

  /* ---- Tab 3: Devices + Per-Client Explorer ---- */
  function openRenameModal(ip, currentName) {
    state.renameIp = ip;
    $("renameModalIp").textContent = "IP-adres: " + ip;
    $("renameModalInput").value = currentName || "";
    $("renameModalBackdrop").classList.add("open");
    setTimeout(function () {
      $("renameModalInput").focus();
      $("renameModalInput").select();
    }, 30);
  }

  function closeRenameModal() {
    $("renameModalBackdrop").classList.remove("open");
    state.renameIp = "";
  }

  async function saveRenameModal() {
    if (!state.renameIp) return;
    var targetIp = state.renameIp;
    var newName = $("renameModalInput").value.trim();
    try {
      await api("/api/devices/" + encodeURIComponent(targetIp), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ custom_name: newName }),
      });
      closeRenameModal();
      if ($("drawerBackdrop").classList.contains("open") && state.lastDrawerAppId) {
        openQuickAppDrawer(state.lastDrawerAppId);
      }
      if (state.detailMode && state.detailMode.kind === "device" && state.detailMode.id === targetIp) {
        openDeviceDetailPage(targetIp, true);
      } else if (state.detailMode && state.detailMode.kind === "app") {
        openAppDetailPage(state.detailMode.id);
      } else if (state.tab === "devices") {
        loadDevices();
      } else if (state.tab === "overview") {
        loadOverview();
      }
    } catch (err) {
      console.error("saveRenameModal fout:", err);
    }
  }

  async function loadDevices() {
    try {
      var url =
        "/api/devices?zone=" + encodeURIComponent(state.deviceZone) +
        "&status=" + encodeURIComponent(state.deviceStatus) +
        "&search=" + encodeURIComponent(state.deviceSearch);
      var data = await api(url);
      var devs = data.devices || [];
      $("devicesTableBody").innerHTML = devs.length
        ? devs.map(function (d) {
            var mini = (d.top_apps || []).map(function (a) {
              return '<span class="app-icon-sm" title="' + esc(a.name) + ' (' + esc(a.count) + ')">' + Icons.getAppIcon(a.app_id, a.name, a.color) + "</span>";
            }).join("");
            var curEditName = d.custom_name || (d.display_name !== d.ip ? d.display_name : "");
            var lastAppHtml = d.last_app
              ? '<div class="last-app-cell">' +
                '<span class="app-icon-sm">' + Icons.getAppIcon(d.last_app.app_id, d.last_app.name, d.last_app.color) + "</span>" +
                '<div><div style="font-weight:600;font-size:12px;">' + esc(d.last_app.name) + "</div>" +
                '<div class="kpi-sub">' + timeAgo(d.last_app.ts) + " geleden (" + fmtShortHM(d.last_app.ts) + ")</div></div></div>"
              : '<span class="kpi-sub">-</span>';
            return (
              '<tr style="cursor:pointer;" data-device-ip="' + esc(d.ip) + '">' +
              '<td><div style="display:flex;align-items:center;gap:10px;">' +
              '<div class="device-icon-wrap">' + Icons.getDeviceIcon(d.device_type) + "</div>" +
              '<div><div style="font-weight:600;">' + statusBadge(d.status) + " " + esc(d.display_name) +
              '<button type="button" class="icon-edit-btn" title="Naam geven" data-rename-ip="' + esc(d.ip) + '" data-rename-name="' + esc(curEditName) + '">✎</button>' +
              "</div>" +
              '<div class="kpi-sub">' + esc(d.device_type) + " • gezien " + timeAgo(d.last_seen) + " geleden</div></div></div></td>" +
              '<td class="mono"><div>' + esc(d.ip) + '</div><div class="kpi-sub">' + esc(d.connection_type !== "unknown" ? d.connection_type : "LAN") + "</div></td>" +
              "<td>" + zoneBadge(d.subnet_zone, d.subnet_label) + "</td>" +
              "<td>" + lastAppHtml + "</td>" +
              '<td><div class="mono">' + esc(d.mac || "-") + '</div><div class="kpi-sub">' + esc(d.vendor || "-") + "</div></td>" +
              '<td class="num">↓ ' + fmtBytes(d.bytes_in || 0) + "<br><span class='kpi-sub'>↑ " + fmtBytes(d.bytes_out || 0) + "</span></td>" +
              '<td><div class="device-apps-mini">' + (mini || '<span class="kpi-sub">-</span>') + "</div></td>" +
              "</tr>"
            );
          }).join("")
        : '<tr><td colspan="7" class="empty-state">' + esc(t("noData")) + "</td></tr>";
    } catch (err) {
      console.error("loadDevices fout:", err);
    }
  }

  function renderClientAppSessions(appSessions) {
    var container = $("clientAppSessionsList");
    if (!container) return;
    if (!appSessions || !appSessions.length) {
      container.innerHTML = '<div class="empty-state">Geen app-activiteit gevonden in dit tijdvak. Probeer een langer tijdvak (bijv. 7 dagen) of zet systeemruis uit.</div>';
      return;
    }
    var sorted = appSessions.slice().sort(function (a, b) {
      if (state.client.appSort === "recent") {
        return (b.last_ts || 0) - (a.last_ts || 0) || (b.event_count || 0) - (a.event_count || 0);
      }
      return (b.event_count || 0) - (a.event_count || 0) || (b.last_ts || 0) - (a.last_ts || 0);
    });

    container.innerHTML =
      '<div class="client-app-list">' +
      sorted.map(function (a) {
        var sessBadges = (a.sessions || []).slice(0, 6).map(function (s) {
          var label = fmtSessionRange(s.start_ts, s.end_ts);
          var tip = "Klik om log te filteren op " + a.name + " (" + label + " — " + s.events + " events)";
          return (
            '<button type="button" class="session-pill num" title="' + esc(tip) + '"' +
            ' data-client-session-app="' + esc(a.app_id) + '"' +
            ' data-client-session-start="' + esc(s.start_ts) + '"' +
            ' data-client-session-end="' + esc(Number(s.end_ts) + 60) + '">' +
            "🕒 " + esc(label) + "</button>"
          );
        }).join("");
        var extraSess = (a.session_count || 0) > 6
          ? '<span class="kpi-sub">+' + esc(a.session_count - 6) + " eerder</span>"
          : "";
        var domsHtml = (a.top_domains || []).length
          ? '<div class="domain-tags mono">' + a.top_domains.map(function (dm) {
              return "<span>" + esc(dm.domain) + " (" + esc(dm.count) + ")</span>";
            }).join(" • ") + "</div>"
          : "";

        return (
          '<div class="client-app-row">' +
          '<div class="client-app-main">' +
          '<div class="app-icon-box">' + Icons.getAppIcon(a.app_id, a.name, a.color) + "</div>" +
          '<div class="client-app-info">' +
          '<div class="client-app-head">' +
          '<strong style="font-size:14px;">' + esc(a.name) + "</strong>" +
          '<span class="pill" style="padding:1px 7px;font-size:10.5px;">' + esc(a.category || "other") + "</span>" +
          '<span class="kpi-sub num">Laatst: <strong>' + timeAgo(a.last_ts) + " geleden</strong> (" + fmtShortHM(a.last_ts) + ")</span>" +
          "</div>" +
          '<div class="session-badges">' + sessBadges + extraSess + "</div>" +
          domsHtml +
          "</div></div>" +
          '<div class="client-app-right">' +
          '<div class="num" style="text-align:right;"><strong>' + esc(a.event_count) + '</strong> events <span class="kpi-sub">• ' + fmtBytes(a.total_bytes || 0) + "</span></div>" +
          '<div class="controls">' +
          '<button type="button" class="btn btn-sm" data-client-filter-app="' + esc(a.app_id) + '">Filter log ↓</button>' +
          "</div></div></div>"
        );
      }).join("") +
      "</div>";
  }

  function renderClientTimeline(timeline) {
    var wrap = $("clientTimelineWrap");
    if (!wrap) return;
    if (!timeline || !timeline.length) {
      wrap.innerHTML = '<div class="kpi-sub">Geen tijdlijn-activiteit in dit tijdvak.</div>';
      return;
    }
    var maxEv = Math.max.apply(null, timeline.map(function (b) { return b.events || 1; }));
    var bars = timeline.map(function (b) {
      var hPct = Math.max(10, Math.round(((b.events || 0) / maxEv) * 100));
      var isSelected = state.client.bucketStart === b.bucket_ts && state.client.bucketEnd === b.bucket_end;
      var domName = b.dominant_app ? b.dominant_app.name : "Activiteit";
      var barColor = (b.dominant_app && b.dominant_app.color) ? b.dominant_app.color : "var(--accent)";
      var slotLabel = fmtSessionRange(b.bucket_ts, b.bucket_end);
      var tip = slotLabel + " • " + b.events + " events • Meest: " + domName + " • ↓ " + fmtBytes(b.bytes_in || 0) + " / ↑ " + fmtBytes(b.bytes_out || 0) + " (klik om te filteren)";
      return (
        '<button type="button" class="timeline-bar' + (isSelected ? " active" : "") + '"' +
        ' style="height:' + hPct + "%;border-top-color:" + esc(barColor) + ';"' +
        ' title="' + esc(tip) + '"' +
        ' data-bucket-start="' + esc(b.bucket_ts) + '"' +
        ' data-bucket-end="' + esc(b.bucket_end) + '"></button>'
      );
    }).join("");

    var firstLbl = fmtSessionRange(timeline[0].bucket_ts, timeline[0].bucket_ts);
    var midIdx = Math.floor(timeline.length / 2);
    var midLbl = timeline.length > 2 ? fmtSessionRange(timeline[midIdx].bucket_ts, timeline[midIdx].bucket_ts) : "";
    var lastLbl = fmtSessionRange(timeline[timeline.length - 1].bucket_ts, timeline[timeline.length - 1].bucket_end);

    wrap.innerHTML =
      '<div class="timeline-bars">' + bars + "</div>" +
      '<div class="timeline-axis mono"><span>' + esc(firstLbl) + "</span><span>" + esc(midLbl) + "</span><span>" + esc(lastLbl) + "</span></div>";
  }

  function renderClientActiveChips() {
    var box = $("clientActiveFilterChips");
    if (!box) return;
    var chips = [];
    if (state.client.appId && state.client.appId !== "all") {
      var foundApp = (state.client.lastDetail && state.client.lastDetail.app_sessions || []).find(function (a) {
        return a.app_id === state.client.appId;
      });
      var appLabel = foundApp ? foundApp.name : state.client.appId;
      chips.push('<button type="button" class="filter-chip-active" id="clearClientAppChip">App: ' + esc(appLabel) + " ✕</button>");
    }
    if (state.client.bucketStart !== null && state.client.bucketEnd !== null) {
      chips.push(
        '<button type="button" class="filter-chip-active" id="clearClientTimeChip">🕒 ' +
        esc(fmtSessionRange(state.client.bucketStart, state.client.bucketEnd)) + " ✕</button>"
      );
    }
    if (state.client.search) {
      chips.push('<button type="button" class="filter-chip-active" id="clearClientSearchChip">Zoek: "' + esc(state.client.search) + '" ✕</button>');
    }
    box.innerHTML = chips.join(" ");
    if ($("clearClientAppChip")) {
      $("clearClientAppChip").addEventListener("click", function () {
        state.client.appId = "all";
        state.client.offset = 0;
        if ($("clientLogAppSelect")) $("clientLogAppSelect").value = "all";
        loadClientLogs();
      });
    }
    if ($("clearClientTimeChip")) {
      $("clearClientTimeChip").addEventListener("click", function () {
        state.client.bucketStart = null;
        state.client.bucketEnd = null;
        state.client.offset = 0;
        if (state.client.lastDetail) renderClientTimeline(state.client.lastDetail.hourly_timeline || []);
        loadClientLogs();
      });
    }
    if ($("clearClientSearchChip")) {
      $("clearClientSearchChip").addEventListener("click", function () {
        state.client.search = "";
        state.client.offset = 0;
        if ($("clientLogSearch")) $("clientLogSearch").value = "";
        loadClientLogs();
      });
    }
  }

  async function loadClientLogs() {
    var ip = state.client.ip;
    if (!ip || !$("clientLogBody")) return;
    renderClientActiveChips();
    var limit = 50;
    try {
      var common =
        "window=" + state.client.window +
        "&search=" + encodeURIComponent(state.client.search) +
        "&limit=" + limit +
        "&offset=" + state.client.offset;
      if (state.client.bucketStart !== null && state.client.bucketEnd !== null) {
        common += "&bucket_start=" + state.client.bucketStart + "&bucket_end=" + state.client.bucketEnd;
      }

      if (state.client.logTab === "activity") {
        var url =
          "/api/devices/" + encodeURIComponent(ip) + "/activity?" + common +
          "&app_id=" + encodeURIComponent(state.client.appId) +
          "&source=" + encodeURIComponent(state.client.source) +
          "&hide_noise=" + state.hideNoise;
        var data = await api(url);
        var events = data.events || [];
        $("clientLogHead").innerHTML = "<tr><th>Datum &amp; Tijd</th><th>Applicatie</th><th>Domein / Doel</th><th>Protocol / Poort</th><th>Volume</th><th>Bron</th></tr>";
        $("clientLogBody").innerHTML = events.length
          ? events.map(function (ev) {
              return (
                "<tr>" +
                '<td class="mono num" style="white-space:nowrap;">' + fmtShortDateTime(ev.ts) + "</td>" +
                '<td><div style="display:flex;align-items:center;gap:7px;">' +
                '<span class="app-icon-sm">' + Icons.getAppIcon(ev.app_id, ev.app_name, ev.color) + "</span>" +
                "<strong>" + esc(ev.app_name) + "</strong></div></td>" +
                '<td class="mono">' + esc(ev.domain || ev.dst_ip || "-") + "</td>" +
                '<td class="mono">' + esc(ev.proto || "-") + (ev.dst_port ? ":" + esc(ev.dst_port) : "") + "</td>" +
                '<td class="num">' + fmtBytes(ev.bytes || 0) + "</td>" +
                '<td><span class="pill" style="padding:2px 8px;">' + esc(ev.source) + "</span></td>" +
                "</tr>"
              );
            }).join("")
          : '<tr><td colspan="6" class="empty-state">Geen activiteit gevonden voor deze filters.</td></tr>';
        var totalA = data.total_filtered || 0;
        $("clientLogPageInfo").textContent = totalA
          ? (state.client.offset + 1) + "–" + Math.min(totalA, state.client.offset + events.length) + " van " + totalA + " events"
          : "0 resultaten";
        $("clientLogPrevBtn").disabled = state.client.offset <= 0;
        $("clientLogNextBtn").disabled = (state.client.offset + events.length) >= totalA;
      } else {
        var dnsUrl =
          "/api/devices/" + encodeURIComponent(ip) + "/dns?" + common +
          "&rcode=" + encodeURIComponent(state.client.rcode);
        var dnsData = await api(dnsUrl);
        var queries = dnsData.queries || [];
        $("clientLogHead").innerHTML = "<tr><th>Datum &amp; Tijd</th><th>Domein</th><th>App</th><th>Type</th><th>Antwoord</th><th>ms</th><th>Status</th></tr>";
        $("clientLogBody").innerHTML = queries.length
          ? queries.map(function (q) {
              var stCls = q.rcode === "NOERROR" ? "st-online" : q.rcode === "NXDOMAIN" ? "st-recently_disconnected" : "st-offline";
              return (
                "<tr>" +
                '<td class="mono num" style="white-space:nowrap;">' + fmtShortDateTime(q.ts) + "</td>" +
                '<td class="mono">' + esc(q.domain) + "</td>" +
                '<td><span class="app-icon-sm" style="margin-right:5px;">' + Icons.getAppIcon(q.app_id, q.app_name, q.color) + "</span>" + esc(q.app_name) + "</td>" +
                '<td class="mono">' + esc(q.qtype) + "</td>" +
                '<td class="mono">' + esc(q.response_summary || "-") + (q.cached ? " (cache)" : "") + "</td>" +
                '<td class="num">' + (q.response_ms !== null && q.response_ms !== undefined ? esc(q.response_ms) + " ms" : "-") + "</td>" +
                '<td><span class="status-badge ' + stCls + '">' + esc(q.rcode) + "</span></td>" +
                "</tr>"
              );
            }).join("")
          : '<tr><td colspan="7" class="empty-state">Geen DNS-queries gevonden voor deze filters.</td></tr>';
        var totalD = dnsData.total_filtered || 0;
        $("clientLogPageInfo").textContent = totalD
          ? (state.client.offset + 1) + "–" + Math.min(totalD, state.client.offset + queries.length) + " van " + totalD + " DNS-queries"
          : "0 resultaten";
        $("clientLogPrevBtn").disabled = state.client.offset <= 0;
        $("clientLogNextBtn").disabled = (state.client.offset + queries.length) >= totalD;
      }
    } catch (err) {
      console.error("loadClientLogs fout:", err);
    }
  }

  async function openDeviceDetailPage(ip, preserveFilters) {
    state.tab = "devices";
    state.detailMode = { kind: "device", id: ip };
    if (!preserveFilters || state.client.ip !== ip) {
      state.client.ip = ip;
      state.client.logTab = "activity";
      state.client.search = "";
      state.client.appId = "all";
      state.client.source = "all";
      state.client.rcode = "all";
      state.client.bucketStart = null;
      state.client.bucketEnd = null;
      state.client.offset = 0;
    }
    document.querySelectorAll(".tab-panel").forEach(function (el) {
      el.classList.toggle("active", el.id === "tab-device-detail");
    });
    try {
      var data = await api(
        "/api/devices/" + encodeURIComponent(ip) +
        "?window=" + state.client.window +
        "&hide_noise=" + state.hideNoise
      );
      state.client.lastDetail = data;
      var d = data.device;
      var appSessions = data.app_sessions || [];
      var hourly = data.hourly_timeline || [];
      updateBreadcrumb(d.display_name);

      var totalWindowEvents = appSessions.reduce(function (acc, x) { return acc + (x.event_count || 0); }, 0);
      var lastActiveTs = appSessions.length
        ? Math.max.apply(null, appSessions.map(function (x) { return x.last_ts || 0; }))
        : d.last_seen;

      var typeOptions = DEVICE_TYPES.map(function (pair) {
        return '<option value="' + esc(pair[0]) + '"' + (d.device_type === pair[0] ? " selected" : "") + ">" + esc(pair[1]) + "</option>";
      }).join("");

      var winOptions = [
        [3600, "1 uur"],
        [21600, "6 uur"],
        [86400, "24 uur"],
        [604800, "7 dagen"],
        [2592000, "30 dagen"],
      ].map(function (p) {
        return '<option value="' + p[0] + '"' + (state.client.window === p[0] ? " selected" : "") + ">" + p[1] + "</option>";
      }).join("");

      var appFilterOptions = '<option value="all">Alle apps (' + appSessions.length + ")</option>" +
        appSessions.map(function (a) {
          return '<option value="' + esc(a.app_id) + '"' + (state.client.appId === a.app_id ? " selected" : "") + ">" + esc(a.name) + " (" + esc(a.event_count) + ")</option>";
        }).join("");

      var metaFields = [
        ["Hostnaam", d.hostname || t("unavailable")],
        ["IPv4-adres", d.ip],
        ["IPv6-adres", d.ipv6 || t("unavailable")],
        ["MAC-adres", d.mac || t("unavailable")],
        ["Fabrikant", d.vendor || t("unavailable")],
        ["Verbindingstype", (d.connection_type && d.connection_type !== "unknown") ? d.connection_type : t("unavailable")],
        ["Eerst gezien", fmtDateTime(d.first_seen)],
        ["Laatst gezien", fmtDateTime(d.last_seen)],
        ["Online duur", fmtDuration(d.online_seconds || 0)],
        ["Download / Upload", "↓ " + fmtBytes(d.bytes_in || 0) + " / ↑ " + fmtBytes(d.bytes_out || 0)],
      ];
      var metaHtml = metaFields.map(function (m) {
        return '<div class="meta-cell"><div class="meta-k">' + esc(m[0]) + '</div><div class="meta-v mono">' + esc(m[1]) + "</div></div>";
      }).join("");

      var sessHtml = (data.sessions || []).length
        ? data.sessions.slice(0, 15).map(function (s) {
            return "<div style='display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--border);'><span><strong>" + esc(s.event_type) + "</strong> — <span class='kpi-sub'>" + esc(s.details) + "</span></span><span class='mono kpi-sub'>" + fmtDateTime(s.ts) + "</span></div>";
          }).join("")
        : '<div class="kpi-sub">Geen verbindingsgebeurtenissen.</div>';

      var alertsHtml = (data.alerts || []).length
        ? data.alerts.map(renderAlertCardCompact).join("")
        : "";

      $("deviceDetailPage").innerHTML =
        // 0. Header + Inline Rename + KPI Summary
        '<div class="card">' +
        '<div class="card-header">' +
        '<div style="display:flex;align-items:center;gap:12px;">' +
        '<div class="device-icon-wrap" style="width:42px;height:42px;">' + Icons.getDeviceIcon(d.device_type) + "</div>" +
        '<div><h2 class="card-title" style="font-size:17px;">' + esc(d.display_name) + " " + statusBadge(d.status) + " " + zoneBadge(d.subnet_zone, d.subnet_label) + "</h2>" +
        '<div class="kpi-sub mono">' + esc(d.ip) + (d.vendor ? " • " + esc(d.vendor) : "") + (d.mac ? " • " + esc(d.mac) : "") + "</div></div>" +
        "</div>" +
        '<div class="controls">' +
        '<select class="control-select" id="clientWindowSelect" title="Tijdvak">' + winOptions + "</select>" +
        '<button type="button" class="btn" id="backToDevicesBtn">← Terug naar Apparaten</button>' +
        "</div></div>" +
        '<div class="form-row">' +
        '<input type="text" class="control-input" id="pageDevName" style="flex:1;min-width:170px;" placeholder="Eigen naam (bijv. Game-PC Renzo)..." value="' + esc(d.custom_name || "") + '" />' +
        '<select class="control-select" id="pageDevType">' + typeOptions + "</select>" +
        '<input type="text" class="control-input" id="pageDevNotes" style="flex:1;min-width:160px;" placeholder="Notitie..." value="' + esc(d.notes || "") + '" />' +
        '<button type="button" class="btn btn-primary" id="savePageDevBtn">' + esc(t("save")) + "</button>" +
        '<span class="kpi-sub" id="savePageDevMsg"></span>' +
        "</div>" +
        '<div class="kpi-grid" style="margin-bottom:0;margin-top:8px;">' +
        '<div class="kpi-card"><div class="kpi-label">Gebruikte Apps</div><div class="kpi-value num" style="font-size:18px;">' + esc(appSessions.length) + "</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">Events in tijdvak</div><div class="kpi-value num" style="font-size:18px;">' + esc(totalWindowEvents) + "</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">Totaal Verkeer</div><div class="kpi-value num" style="font-size:16px;">↓ ' + fmtBytes(d.bytes_in || 0) + " / ↑ " + fmtBytes(d.bytes_out || 0) + "</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">Laatst Actief</div><div class="kpi-value num" style="font-size:15px;">' + (lastActiveTs ? timeAgo(lastActiveTs) + " geleden" : "-") + '</div><div class="kpi-sub mono">' + (lastActiveTs ? fmtShortDateTime(lastActiveTs) : "") + "</div></div>" +
        "</div></div>" +

        // 1. Wat gebruikt dit apparaat & wanneer?
        '<div class="card">' +
        '<div class="card-header">' +
        '<div><h2 class="card-title">Wat gebruikt dit apparaat &amp; wanneer?</h2>' +
        '<div class="kpi-sub">Klik op een tijdsblok (🕒) of "Filter log ↓" om exact te zien wat er toen gebeurde</div></div>' +
        '<div class="filter-pills" id="clientAppSortPills">' +
        '<button type="button" class="chip ' + (state.client.appSort === "recent" ? "active" : "") + '" data-clientsort="recent">Laatst gebruikt</button>' +
        '<button type="button" class="chip ' + (state.client.appSort === "events" ? "active" : "") + '" data-clientsort="events">Meest gebruikt</button>' +
        "</div></div>" +
        '<div id="clientAppSessionsList"></div>' +
        "</div>" +

        // 2. Klikbare Tijdlijn ("Wanneer actief?")
        '<div class="card">' +
        '<div class="card-header">' +
        '<div><h2 class="card-title">Wanneer actief? (Klik op een balk om dat tijdvak te bekijken)</h2>' +
        '<div class="kpi-sub">Balkkleur toont de meest gebruikte app op dat moment • Klik opnieuw om het filter te wissen</div></div>' +
        "</div>" +
        '<div id="clientTimelineWrap"></div>' +
        "</div>" +

        // 3. Doorzoekbare Client-Activiteit & DNS-log
        '<div class="card" id="clientLogSection">' +
        '<div class="card-header">' +
        '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">' +
        '<h2 class="card-title">Zoeken binnen dit apparaat</h2>' +
        '<div class="filter-pills" id="clientLogTabs">' +
        '<button type="button" class="chip ' + (state.client.logTab === "activity" ? "active" : "") + '" data-clienttab="activity">Alle Activiteit</button>' +
        '<button type="button" class="chip ' + (state.client.logTab === "dns" ? "active" : "") + '" data-clienttab="dns">DNS Queries</button>' +
        "</div></div>" +
        '<div class="controls">' +
        '<input type="search" class="control-input" id="clientLogSearch" style="min-width:230px;" placeholder="Zoek domein, app, IP of poort..." value="' + esc(state.client.search) + '" />' +
        '<select class="control-select" id="clientLogAppSelect" style="' + (state.client.logTab === "activity" ? "" : "display:none;") + '">' + appFilterOptions + "</select>" +
        '<select class="control-select" id="clientLogSourceSelect" style="' + (state.client.logTab === "activity" ? "" : "display:none;") + '">' +
        '<option value="all"' + (state.client.source === "all" ? " selected" : "") + ">Alle bronnen</option>" +
        '<option value="dns"' + (state.client.source === "dns" ? " selected" : "") + ">LAN DNS-monitor</option>" +
        '<option value="sniffer"' + (state.client.source === "sniffer" ? " selected" : "") + ">Packet Sniffer</option>" +
        '<option value="adguard"' + (state.client.source === "adguard" ? " selected" : "") + ">AdGuard Home</option>" +
        "</select>" +
        '<select class="control-select" id="clientLogRcodeSelect" style="' + (state.client.logTab === "dns" ? "" : "display:none;") + '">' +
        '<option value="all"' + (state.client.rcode === "all" ? " selected" : "") + ">Alle statussen</option>" +
        '<option value="NOERROR"' + (state.client.rcode === "NOERROR" ? " selected" : "") + ">NOERROR (OK)</option>" +
        '<option value="NXDOMAIN"' + (state.client.rcode === "NXDOMAIN" ? " selected" : "") + ">NXDOMAIN</option>" +
        '<option value="BLOCKED"' + (state.client.rcode === "BLOCKED" ? " selected" : "") + ">Geblokkeerd</option>" +
        '<option value="FAILED"' + (state.client.rcode === "FAILED" ? " selected" : "") + ">Mislukt</option>" +
        "</select>" +
        "</div></div>" +
        '<div id="clientActiveFilterChips" class="filter-bar" style="margin-bottom:8px;"></div>' +
        '<div class="table-wrap"><table><thead id="clientLogHead"></thead><tbody id="clientLogBody"></tbody></table></div>' +
        '<div class="card-header" style="margin-top:10px;margin-bottom:0;">' +
        '<span class="kpi-sub" id="clientLogPageInfo"></span>' +
        '<div class="controls">' +
        '<button type="button" class="btn btn-sm" id="clientLogPrevBtn">← Vorige</button>' +
        '<button type="button" class="btn btn-sm" id="clientLogNextBtn">Volgende →</button>' +
        "</div></div></div>" +

        // 4. Technische Apparaatgegevens & Verbindingshistorie (inklapbaar)
        '<details class="card collapsible-card" style="margin-bottom:0;">' +
        '<summary><span>Technische Apparaatgegevens &amp; Verbindingshistorie</span><span class="kpi-sub">Klik om uit te klappen ▾</span></summary>' +
        '<div class="meta-grid" style="margin-top:12px;">' + metaHtml + "</div>" +
        (alertsHtml ? '<h3 style="margin:14px 0 8px;font-size:13px;">Meldingen voor dit apparaat</h3>' + alertsHtml : "") +
        '<h3 style="margin:14px 0 6px;font-size:13px;">Verbindingshistorie</h3>' +
        sessHtml +
        "</details>";

      renderClientAppSessions(appSessions);
      renderClientTimeline(hourly);
      loadClientLogs();

      $("backToDevicesBtn").addEventListener("click", function () { switchTab("devices"); });
      $("clientWindowSelect").addEventListener("change", function (e) {
        state.client.window = Number(e.target.value) || 86400;
        state.client.bucketStart = null;
        state.client.bucketEnd = null;
        state.client.offset = 0;
        openDeviceDetailPage(ip, true);
      });

      $("savePageDevBtn").addEventListener("click", async function () {
        await api("/api/devices/" + encodeURIComponent(ip), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            custom_name: $("pageDevName").value,
            device_type: $("pageDevType").value,
            notes: $("pageDevNotes").value,
          }),
        });
        $("savePageDevMsg").textContent = t("saved");
        openDeviceDetailPage(ip, true);
      });

      $("clientAppSortPills").addEventListener("click", function (e) {
        var chip = e.target.closest("[data-clientsort]");
        if (!chip) return;
        state.client.appSort = chip.getAttribute("data-clientsort");
        $("clientAppSortPills").querySelectorAll(".chip").forEach(function (c) {
          c.classList.toggle("active", c === chip);
        });
        renderClientAppSessions(appSessions);
      });

      $("clientAppSessionsList").addEventListener("click", function (e) {
        var sessBtn = e.target.closest("[data-client-session-app]");
        if (sessBtn) {
          state.client.logTab = "activity";
          state.client.appId = sessBtn.getAttribute("data-client-session-app");
          state.client.bucketStart = Number(sessBtn.getAttribute("data-client-session-start"));
          state.client.bucketEnd = Number(sessBtn.getAttribute("data-client-session-end"));
          state.client.offset = 0;
          syncClientLogControls();
          loadClientLogs();
          $("clientLogSection").scrollIntoView({ behavior: "smooth", block: "start" });
          return;
        }
        var filterBtn = e.target.closest("[data-client-filter-app]");
        if (filterBtn) {
          state.client.logTab = "activity";
          state.client.appId = filterBtn.getAttribute("data-client-filter-app");
          state.client.bucketStart = null;
          state.client.bucketEnd = null;
          state.client.offset = 0;
          syncClientLogControls();
          renderClientTimeline(hourly);
          loadClientLogs();
          $("clientLogSection").scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });

      $("clientTimelineWrap").addEventListener("click", function (e) {
        var bar = e.target.closest("[data-bucket-start]");
        if (!bar) return;
        var bs = Number(bar.getAttribute("data-bucket-start"));
        var be = Number(bar.getAttribute("data-bucket-end"));
        if (state.client.bucketStart === bs && state.client.bucketEnd === be) {
          state.client.bucketStart = null;
          state.client.bucketEnd = null;
        } else {
          state.client.bucketStart = bs;
          state.client.bucketEnd = be;
        }
        state.client.offset = 0;
        renderClientTimeline(hourly);
        loadClientLogs();
      });

      function syncClientLogControls() {
        $("clientLogTabs").querySelectorAll(".chip").forEach(function (c) {
          c.classList.toggle("active", c.getAttribute("data-clienttab") === state.client.logTab);
        });
        $("clientLogAppSelect").style.display = state.client.logTab === "activity" ? "" : "none";
        $("clientLogSourceSelect").style.display = state.client.logTab === "activity" ? "" : "none";
        $("clientLogRcodeSelect").style.display = state.client.logTab === "dns" ? "" : "none";
        $("clientLogAppSelect").value = state.client.appId;
      }

      $("clientLogTabs").addEventListener("click", function (e) {
        var chip = e.target.closest("[data-clienttab]");
        if (!chip) return;
        state.client.logTab = chip.getAttribute("data-clienttab");
        state.client.offset = 0;
        syncClientLogControls();
        loadClientLogs();
      });

      $("clientLogSearch").addEventListener("input", function (e) {
        state.client.search = e.target.value;
        state.client.offset = 0;
        loadClientLogs();
      });
      $("clientLogAppSelect").addEventListener("change", function (e) {
        state.client.appId = e.target.value;
        state.client.offset = 0;
        loadClientLogs();
      });
      $("clientLogSourceSelect").addEventListener("change", function (e) {
        state.client.source = e.target.value;
        state.client.offset = 0;
        loadClientLogs();
      });
      $("clientLogRcodeSelect").addEventListener("change", function (e) {
        state.client.rcode = e.target.value;
        state.client.offset = 0;
        loadClientLogs();
      });
      $("clientLogPrevBtn").addEventListener("click", function () {
        state.client.offset = Math.max(0, state.client.offset - 50);
        loadClientLogs();
      });
      $("clientLogNextBtn").addEventListener("click", function () {
        state.client.offset += 50;
        loadClientLogs();
      });
    } catch (err) {
      console.error("openDeviceDetailPage fout:", err);
    }
  }

  /* ---- Tab 4: Interactive Network Map & WAN / Double NAT ---- */
  async function loadTopologyPage() {
    try {
      var [topo, devData, contData] = await Promise.all([
        api("/api/topology"),
        api("/api/devices"),
        api("/api/containers"),
      ]);
      state.topoCanvas.render(topo, devData.devices || [], contData.containers || []);

      var spd = topo.speedtest;
      var speedStr = spd && spd.download_mbps
        ? "↓ " + spd.download_mbps + " Mbps / ↑ " + (spd.upload_mbps || "-") + " Mbps"
        : t("unavailable") + " (klik Test)";

      var wanCells = [
        ["Publiek IP", topo.public_ip || t("unavailable")],
        ["ISP / ASN", (topo.isp || t("unavailable")) + (topo.asn ? " (" + topo.asn + ")" : "")],
        ["Gateway (Hop 1)", topo.inner_gateway || t("unavailable")],
        ["Modem (Hop 2)", topo.outer_gateway || t("unavailable")],
        ["NAT Type", topo.nat_mode === "double_nat" ? "Double NAT" : topo.nat_mode === "cgnat" ? "CGNAT" : topo.nat_mode === "single_nat" ? "Enkele NAT" : t("unavailable")],
        ["IPv4 Status", topo.ipv4_status || t("unavailable")],
        ["IPv6 Status", topo.ipv6_status || t("unavailable")],
        ["MTU", topo.mtu ? topo.mtu + " bytes" : t("unavailable")],
        ["DNS Servers", (topo.dns_servers || []).join(", ") || t("unavailable")],
        ["VPN Interfaces", (topo.vpn_interfaces || []).length ? topo.vpn_interfaces.join(", ") : "Geen actief"],
        ["Snelheidstest", speedStr],
        ["Laatst bijgewerkt", fmtDateTime(topo.updated_at)],
      ];
      $("wanMetaGrid").innerHTML = wanCells.map(function (c) {
        return '<div class="meta-cell"><div class="meta-k">' + esc(c[0]) + '</div><div class="meta-v mono">' + esc(c[1]) + "</div></div>";
      }).join("");

      var hopsHtml = (topo.hops || []).map(function (h) {
        return (
          '<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);">' +
          "<span><strong>" + esc(h.title) + "</strong> <span class='mono kpi-sub'>" + esc(h.ip) + "</span></span>" +
          '<span class="num">' + (h.latency_ms !== null && h.latency_ms !== undefined ? esc(h.latency_ms) + " ms" : "Onbereikbaar") + "</span>" +
          "</div>"
        );
      }).join("");

      var warnHtml = topo.nat_mode === "double_nat"
        ? '<div class="alert-card alert-warning" style="margin-top:10px;"><strong>Double NAT gedetecteerd</strong><div class="kpi-sub" style="margin-top:4px;color:var(--text-muted);">Je ASUS router (' +
          esc(topo.inner_gateway) + ") zit achter het Ziggo modem (" + esc(topo.outer_gateway) + "). Voor normaal internetten en NetScope werkt dit prima, maar voor inkomende Pterodactyl game server poorten of VPN moet je poorten doorzetten op zowel het modem (naar het ASUS WAN-IP) als de ASUS router (naar " +
          esc(topo.host_ip || "je server") + ").</div></div>"
        : "";

      $("doubleNatExplain").innerHTML = hopsHtml + warnHtml;
    } catch (err) {
      console.error("loadTopologyPage fout:", err);
    }
  }

  /* ---- Tab 5: DNS Analytics ---- */
  async function loadDnsAnalytics() {
    try {
      var url =
        "/api/dns/analytics?window=" + state.appWindow +
        "&device_ip=" + encodeURIComponent(state.dnsDeviceIp) +
        "&qtype=" + encodeURIComponent(state.dnsQtype) +
        "&rcode=" + encodeURIComponent(state.dnsRcode) +
        "&search=" + encodeURIComponent(state.dnsSearch) +
        "&limit=50&offset=" + state.dnsOffset;
      var data = await api(url);
      var s = data.summary || {};

      var kpis = [
        ["Totaal Queries", String(s.total_queries || 0), s.unique_domains + " domeinen"],
        ["Gem. Responstijd", s.avg_response_ms !== null ? s.avg_response_ms + " ms" : t("unavailable"), "Live gemeten"],
        ["Cache Hit Ratio", s.cache_hit_pct !== null ? s.cache_hit_pct + "%" : t("unavailable"), (s.cache_hits || 0) + " uit cache"],
        ["NXDOMAIN", String(s.nxdomain_count || 0), "Niet gevonden"],
        ["Fouten (SERVFAIL)", String(s.error_count || 0), "Mislukte queries"],
        ["Geblokkeerd", String(s.blocked_count || 0), "AdGuard / Filter"],
      ];
      $("dnsKpiGrid").innerHTML = kpis.map(function (k) {
        return '<div class="kpi-card"><div class="kpi-label">' + esc(k[0]) + '</div><div class="kpi-value num" style="font-size:18px;">' + esc(k[1]) + '</div><div class="kpi-sub">' + esc(k[2]) + "</div></div>";
      }).join("");

      $("dnsTopDomains").innerHTML = (data.top_domains || []).length
        ? data.top_domains.slice(0, 10).map(function (d) {
            return (
              '<div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-bottom:1px solid var(--border);gap:8px;">' +
              '<span style="display:flex;align-items:center;gap:7px;min-width:0;"><span class="app-icon-sm">' + Icons.getAppIcon(d.app_id, d.app_name, d.color) + '</span><span class="mono" style="overflow:hidden;text-overflow:ellipsis;">' + esc(d.domain) + "</span></span>" +
              '<span class="num kpi-sub"><strong>' + esc(d.cnt) + "</strong>" + (d.avg_ms !== null ? " • " + d.avg_ms + "ms" : "") + "</span>" +
              "</div>"
            );
          }).join("")
        : '<div class="kpi-sub">' + esc(t("noData")) + "</div>";

      $("dnsTopClients").innerHTML = (data.top_clients || []).length
        ? data.top_clients.slice(0, 8).map(function (c) {
            return (
              '<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--border);cursor:pointer;" data-dns-client="' + esc(c.ip) + '">' +
              "<span><strong>" + esc(c.display_name) + "</strong> <span class='mono kpi-sub'>" + esc(c.ip) + "</span></span>" +
              '<span class="num"><strong>' + esc(c.cnt) + "</strong>" + (c.failed_cnt ? ' <span style="color:var(--amber);">(' + c.failed_cnt + " err)</span>" : "") + "</span>" +
              "</div>"
            );
          }).join("")
        : '<div class="kpi-sub">' + esc(t("noData")) + "</div>";

      $("dnsQtypePills").innerHTML = (data.qtypes || []).map(function (q) {
        return '<span class="pill"><strong>' + esc(q.qtype) + "</strong> " + esc(q.cnt) + "</span>";
      }).join("");

      var queries = data.queries || [];
      $("dnsTableBody").innerHTML = queries.length
        ? queries.map(function (q) {
            var stCls = q.rcode === "NOERROR" ? "st-online" : q.rcode === "NXDOMAIN" ? "st-recently_disconnected" : "st-offline";
            return (
              "<tr>" +
              '<td class="mono num">' + fmtTimeFull(q.ts) + "</td>" +
              '<td style="cursor:pointer;" data-device-ip="' + esc(q.client_ip) + '">' + esc(q.device_name || q.client_ip) + "</td>" +
              '<td class="mono"><span class="app-icon-sm" style="margin-right:5px;">' + Icons.getAppIcon(q.app_id, q.app_name, q.color) + "</span>" + esc(q.domain) + "</td>" +
              '<td class="mono">' + esc(q.qtype) + "</td>" +
              '<td class="mono">' + esc(q.dns_server || "-") + (q.cached ? " (cache)" : "") + "</td>" +
              '<td class="mono">' + esc(q.response_summary || "-") + "</td>" +
              '<td class="num">' + (q.response_ms !== null && q.response_ms !== undefined ? esc(q.response_ms) + " ms" : "-") + "</td>" +
              '<td><span class="status-badge ' + stCls + '">' + esc(q.rcode) + "</span></td>" +
              "</tr>"
            );
          }).join("")
        : '<tr><td colspan="8" class="empty-state">' + esc(t("noData")) + "</td></tr>";

      var totalF = data.total_filtered || 0;
      $("dnsPageInfo").textContent = (state.dnsOffset + 1) + "–" + Math.min(totalF, state.dnsOffset + queries.length) + " van " + totalF + (state.dnsDeviceIp !== "all" ? " (filter: " + state.dnsDeviceIp + ")" : "");
      $("dnsPrevBtn").disabled = state.dnsOffset <= 0;
      $("dnsNextBtn").disabled = (state.dnsOffset + queries.length) >= totalF;
    } catch (err) {
      console.error("loadDnsAnalytics fout:", err);
    }
  }

  /* ---- Tab 6: Live Activity & History ---- */
  function renderActivityRow(ev) {
    return (
      "<tr>" +
      '<td class="mono num">' + fmtTimeFull(ev.ts) + "</td>" +
      '<td><div style="display:flex;align-items:center;gap:8px;cursor:pointer;" data-app-id="' + esc(ev.app_id) + '">' +
      '<span class="app-icon-sm">' + Icons.getAppIcon(ev.app_id, ev.app_name, ev.color) + "</span>" +
      "<strong>" + esc(ev.app_name) + "</strong></div></td>" +
      '<td><span style="cursor:pointer;" data-device-ip="' + esc(ev.src_ip) + '">' + esc(ev.device_name || ev.src_ip) + "</span> " + zoneBadge(ev.subnet_zone, ev.subnet_label) + "</td>" +
      '<td class="mono">' + esc(ev.domain || ev.dst_ip || "-") + "</td>" +
      '<td class="mono">' + esc(ev.proto || "-") + (ev.dst_port ? ":" + esc(ev.dst_port) : "") + "</td>" +
      '<td><span class="pill" style="padding:2px 8px;">' + esc(ev.source) + "</span></td>" +
      "</tr>"
    );
  }

  async function loadActivity() {
    try {
      var url = "/api/activity?limit=120&hide_noise=" + state.hideNoise + "&source=" + encodeURIComponent(state.actSource) + "&search=" + encodeURIComponent(state.actSearch);
      var data = await api(url);
      var events = data.events || [];
      $("activityTableBody").innerHTML = events.length
        ? events.map(renderActivityRow).join("")
        : '<tr><td colspan="6" class="empty-state">' + esc(t("noData")) + "</td></tr>";
    } catch (err) {
      console.error("loadActivity fout:", err);
    }
  }

  async function loadHistory() {
    try {
      var data = await api("/api/history?window=86400");
      var off = data.recently_offline || [];
      $("histOfflineList").innerHTML = off.length
        ? off.map(function (d) {
            return (
              '<div class="device-row" data-device-ip="' + esc(d.ip) + '">' +
              "<div><strong>" + esc(d.display_name) + "</strong> <span class='mono kpi-sub'>" + esc(d.ip) + "</span><div class='kpi-sub'>Laatst gezien: " + fmtDateTime(d.last_seen) + "</div></div>" +
              statusBadge(d.status) +
              "</div>"
            );
          }).join("")
        : '<div class="kpi-sub">Geen apparaten recent verbroken of offline.</div>';

      var today = data.seen_today || [];
      $("histTodayList").innerHTML = today.slice(0, 12).map(function (d) {
        return (
          '<div class="device-row" data-device-ip="' + esc(d.ip) + '">' +
          "<div><strong>" + esc(d.display_name) + "</strong> <span class='mono kpi-sub'>" + esc(d.ip) + "</span><div class='kpi-sub'>Online duur: " + fmtDuration(d.online_seconds) + " • ↓ " + fmtBytes(d.bytes_in) + "</div></div>" +
          statusBadge(d.status) +
          "</div>"
        );
      }).join("") || '<div class="kpi-sub">Geen apparaten vandaag gezien.</div>';

      var sess = data.sessions || [];
      $("histSessionsBody").innerHTML = sess.length
        ? sess.map(function (s) {
            return "<tr><td class='mono num'>" + fmtDateTime(s.ts) + "</td><td style='cursor:pointer;' data-device-ip='" + esc(s.ip) + "'><strong>" + esc(s.device_name) + "</strong> " + zoneBadge(s.subnet_zone, s.subnet_label) + "</td><td><strong>" + esc(s.event_type) + "</strong></td><td class='kpi-sub'>" + esc(s.details) + "</td></tr>";
          }).join("")
        : '<tr><td colspan="4" class="empty-state">Geen verbindingsgebeurtenissen.</td></tr>';
    } catch (err) {
      console.error("loadHistory fout:", err);
    }
  }

  /* ---- Tab 7: Security & Alerts ---- */
  async function loadAlerts() {
    try {
      var url = "/api/alerts?status=" + encodeURIComponent(state.alertStatus) + "&severity=" + encodeURIComponent(state.alertSeverity) + "&limit=100";
      var data = await api(url);
      var items = data.alerts || [];
      var counts = data.counts || { total: 0 };
      var badge = $("sidebarAlertBadge");
      if (counts.total > 0) {
        badge.style.display = "inline-block";
        badge.textContent = String(counts.total);
      } else {
        badge.style.display = "none";
      }

      $("alertsList").innerHTML = items.length
        ? items.map(function (a) {
            return (
              '<div class="alert-card alert-' + esc(a.severity) + '">' +
              '<div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center;">' +
              '<div><span class="status-badge sev-' + esc(a.severity) + '">' + esc(a.severity.toUpperCase()) + "</span> " +
              '<span class="pill" style="padding:1px 7px;font-size:10.5px;">' + (a.is_confirmed ? "Bevestigde gebeurtenis" : "Opvallend patroon") + "</span> " +
              '<span class="pill" style="padding:1px 7px;font-size:10.5px;">' + esc(a.status) + "</span> " +
              "<strong>" + esc(a.title) + "</strong></div>" +
              '<span class="mono kpi-sub">' + fmtDateTime(a.ts) + "</span>" +
              "</div>" +
              '<p style="margin:6px 0;color:var(--text-muted);font-size:12.5px;">' + esc(a.description) + "</p>" +
              (a.suggested_action ? '<div class="kpi-sub" style="margin-bottom:8px;"><strong>Aanbevolen actie:</strong> ' + esc(a.suggested_action) + "</div>" : "") +
              '<div class="controls">' +
              (a.status === "open" ? '<button type="button" class="btn btn-sm" data-alert-id="' + a.id + '" data-alert-st="acknowledged">Bevestigen</button>' : "") +
              (a.status !== "resolved" ? '<button type="button" class="btn btn-sm" data-alert-id="' + a.id + '" data-alert-st="resolved">Oplossen</button>' : "") +
              (a.status !== "dismissed" ? '<button type="button" class="btn btn-sm" data-alert-id="' + a.id + '" data-alert-st="dismissed">Negeren</button>' : "") +
              (a.device_ip ? '<button type="button" class="btn btn-sm" data-device-ip="' + esc(a.device_ip) + '">Bekijk apparaat</button>' : "") +
              '<button type="button" class="btn btn-sm" data-goto-act="' + esc(a.device_ip || "") + '">Bekijk activiteit</button>' +
              "</div></div>"
            );
          }).join("")
        : '<div class="empty-state">Geen meldingen voor deze filterselectie.</div>';
    } catch (err) {
      console.error("loadAlerts fout:", err);
    }
  }

  /* ---- Tab 8: Pterodactyl & System Monitoring ---- */
  async function loadPterodactylAndSystem() {
    try {
      var [sys, contData] = await Promise.all([api("/api/system"), api("/api/containers")]);
      var mem = sys.memory || {};
      var disk = sys.disk || {};
      var sc = sys.scanner || {};
      $("sysHealthText").textContent = "API: " + (sys.api_health || "ok").toUpperCase() + " • Uptime: " + fmtDuration(sys.uptime_seconds || 0);

      var cells = [
        ["CPU Gebruik", sys.cpu_pct !== null && sys.cpu_pct !== undefined ? sys.cpu_pct + "%" : t("unavailable")],
        ["RAM Gebruik", mem.used_pct !== null && mem.used_pct !== undefined ? mem.used_mb + " / " + mem.total_mb + " MB (" + mem.used_pct + "%)" : t("unavailable")],
        ["Schijfruimte", disk.used_pct !== null && disk.used_pct !== undefined ? disk.used_gb + " / " + disk.total_gb + " GB (" + disk.used_pct + "%)" : t("unavailable")],
        ["Database Grootte", sys.db_size_mb !== null && sys.db_size_mb !== undefined ? sys.db_size_mb + " MB" : t("unavailable")],
        ["Service Uptime", fmtDuration(sys.uptime_seconds || 0)],
        ["Laatste Scan", sc.last_scan_ts ? fmtTimeFull(sc.last_scan_ts) + " (" + (sc.last_duration_ms || "-") + " ms)" : t("unavailable")],
        ["Scan Fouten", String(sc.scan_failures || 0)],
        ["Docker Socket", (sys.docker && sys.docker.connected) ? "Verbonden (" + sys.docker.count + ")" : ((sys.docker && sys.docker.error) || t("unavailable"))],
      ];
      (sys.interfaces || []).forEach(function (inf) {
        cells.push(["Interface " + inf.name, inf.state + (inf.speed_mbps ? " • " + inf.speed_mbps + " Mbps" : "") + (inf.mtu ? " • MTU " + inf.mtu : "")]);
      });

      $("systemMetricsGrid").innerHTML = cells.map(function (c) {
        return '<div class="meta-cell"><div class="meta-k">' + esc(c[0]) + '</div><div class="meta-v mono">' + esc(c[1]) + "</div></div>";
      }).join("");

      var cStat = contData.status || {};
      var containers = contData.containers || [];
      $("dockerStatusText").textContent = cStat.connected ? containers.length + " actieve containers via Docker socket" : cStat.error || "Docker uit";
      $("containersTableBody").innerHTML = containers.length
        ? containers.map(function (c) {
            return (
              "<tr>" +
              "<td><strong>" + esc(c.name) + "</strong>" + (c.is_pterodactyl ? ' <span class="zone-badge zone-docker">Pterodactyl</span>' : "") + '<div class="kpi-sub">' + esc(c.status) + "</div></td>" +
              '<td class="mono">' + esc(c.ip || "-") + "</td>" +
              '<td class="mono">' + esc(c.image) + "</td>" +
              '<td class="num">↓ ' + fmtBps(c.rx_bps) + " / ↑ " + fmtBps(c.tx_bps) + "</td>" +
              '<td class="num">' + fmtBytes(c.rx_bytes) + " / " + fmtBytes(c.tx_bytes) + "</td>" +
              '<td class="num">' + esc(c.mem_mb || 0) + " MB</td>" +
              "</tr>"
            );
          }).join("")
        : '<tr><td colspan="6" class="empty-state">Geen actieve containers gevonden.</td></tr>';
    } catch (err) {
      console.error("loadPterodactylAndSystem fout:", err);
    }
  }

  /* ---- Tab 9: Settings ---- */
  async function loadSettings() {
    try {
      var setData = await api("/api/settings");
      var cfg = setData.config || {};
      var st = setData.status || {};
      var dns = st.dns || {};
      var bindIp = dns.bind_ip || cfg.dns_bind_ip || "<server-ip>";

      var bwSel = $("bwIfaceSelect");
      var desiredIfaces = [["all", "Primaire interface (" + (cfg.interface_1 || "all") + ")"]];
      if (cfg.interface_1) desiredIfaces.push([cfg.interface_1, cfg.interface_1]);
      if (cfg.interface_2) desiredIfaces.push([cfg.interface_2, cfg.interface_2 + " (Pterodactyl Bridge)"]);
      bwSel.innerHTML = desiredIfaces.map(function (pair) {
        return '<option value="' + esc(pair[0]) + '"' + (state.bwInterface === pair[0] ? " selected" : "") + ">" + esc(pair[1]) + "</option>";
      }).join("");

      $("routerGuideContent").innerHTML =
        "<p>Omdat een moderne switch/router (zoals de <strong>ASUS GT-AX6000</strong>) unicast-verkeer van telefoons of Smart TV's niet naar je server stuurt, vangt NetScope het volledige thuisnetwerk via de ingebouwde LAN DNS-monitor:</p>" +
        "<ol style='padding-left:18px;margin:8px 0;'>" +
        "<li>Open je router (<span class='mono'>http://" + esc(cfg.inner_gateway || "192.168.50.1") + "</span>).</li>" +
        "<li>Ga naar <strong>LAN → DHCP Server → DNS Server 1</strong>.</li>" +
        "<li>Vul <strong class='mono'>" + esc(bindIp) + "</strong> in en sla op.</li>" +
        "<li>Zet onder <em>Manually Assigned IP</em> je server vast op <span class='mono'>" + esc(bindIp) + "</span>.</li>" +
        "</ol>" +
        "<p>Status DNS-monitor: <strong>" + (dns.running ? "Actief op " + esc(bindIp) + ":" + esc(dns.port) : esc(dns.error || "Niet actief")) + "</strong> (" + esc(dns.queries_total || 0) + " queries).</p>";

      var snifferRows = Object.keys(st.sniffer || {}).map(function (iface) {
        var s = st.sniffer[iface];
        return "<div style='display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);'><span>Sniffer (<span class='mono'>" + esc(iface) + "</span>)</span><span>" + (s.running ? "✅ Actief (" + esc(s.packets) + " pakketten)" : "⚠️ " + esc(s.error || "Uit")) + "</span></div>";
      }).join("");

      $("systemStatusContent").innerHTML =
        snifferRows +
        "<div style='display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);'><span>Lokaal Subnet</span><span class='mono'>" + esc(cfg.local_subnet) + "</span></div>" +
        "<div style='display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);'><span>Upstream Modem Subnet</span><span class='mono'>" + esc(cfg.upstream_subnet) + "</span></div>" +
        "<div style='display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);'><span>Docker / Pterodactyl Subnet</span><span class='mono'>" + esc(cfg.docker_subnet) + "</span></div>" +
        "<div style='display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);'><span>Upstream DNS</span><span class='mono'>" + esc((cfg.upstream_dns || []).join(", ")) + "</span></div>" +
        "<div style='display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);'><span>App-iconen in catalogus</span><span class='num'>" + esc(setData.catalog_count || Icons.APP_COUNT) + " apps</span></div>" +
        "<div style='display:flex;justify-content:space-between;padding:6px 0;'><span>Retentie historie</span><span class='num'>" + esc(cfg.retention_days || 30) + " dagen (100% gratis)</span></div>";
    } catch (err) {
      console.error("loadSettings fout:", err);
    }
  }

  /* ---- Quick-Peek Drawer ---- */
  function closeDrawer() {
    $("drawerBackdrop").classList.remove("open");
    state.lastDrawerAppId = null;
  }

  async function openQuickAppDrawer(appId) {
    try {
      state.lastDrawerAppId = appId;
      var data = await api("/api/apps/" + encodeURIComponent(appId) + "?window=" + state.appWindow);
      var app = data.app || { id: appId, name: appId, color: "#475569", category: "other" };
      var sum = data.summary || {};
      $("drawerTitle").textContent = app.name;
      $("drawerSubtitle").textContent = "Categorie: " + (app.category || "other");
      $("drawerIcon").innerHTML = Icons.getAppIcon(app.id, app.name, app.color);
      $("drawerBody").innerHTML =
        "<div class='form-row'><button class='btn btn-primary' id='drawerFullAppBtn' type='button'>Volledig onderzoeken →</button></div>" +
        "<div class='kpi-grid' style='grid-template-columns:repeat(3,1fr);'>" +
        "<div class='kpi-card'><div class='kpi-label'>Events</div><div class='kpi-value num' style='font-size:17px;'>" + esc(sum.event_count || 0) + "</div></div>" +
        "<div class='kpi-card'><div class='kpi-label'>Apparaten</div><div class='kpi-value num' style='font-size:17px;'>" + esc(sum.device_count || 0) + "</div></div>" +
        "<div class='kpi-card'><div class='kpi-label'>Volume</div><div class='kpi-value num' style='font-size:17px;'>" + fmtBytes(sum.total_bytes || 0) + "</div></div></div>" +
        "<h4 style='margin:12px 0 6px;'>Apparaten (klik voor tijdlijn &amp; zoeken)</h4>" +
        ((data.top_devices || []).slice(0, 10).map(function (d) {
          var curEditName = d.custom_name || (d.display_name !== d.ip ? d.display_name : "");
          return (
            "<div class='drawer-dev-row' data-device-ip='" + esc(d.ip) + "'>" +
            "<div style='display:flex;align-items:center;gap:9px;min-width:0;'>" +
            "<div class='device-icon-wrap' style='width:28px;height:28px;'>" + Icons.getDeviceIcon(d.device_type) + "</div>" +
            "<div style='min-width:0;'>" +
            "<div><strong>" + esc(d.display_name) + "</strong>" +
            "<button type='button' class='icon-edit-btn' title='Naam geven' data-rename-ip='" + esc(d.ip) + "' data-rename-name='" + esc(curEditName) + "'>✎</button></div>" +
            "<div class='kpi-sub mono'>" + esc(d.ip) + (d.vendor ? " • " + esc(d.vendor) : "") + "</div>" +
            (d.last_seen ? "<div class='kpi-sub'>🕒 Laatst: " + timeAgo(d.last_seen) + " geleden (" + fmtShortHM(d.last_seen) + ")</div>" : "") +
            "</div></div>" +
            "<div class='num' style='text-align:right;flex-shrink:0;'><strong>" + esc(d.cnt) + "</strong><div class='kpi-sub'>" + fmtBytes(d.total_bytes || 0) + "</div></div>" +
            "</div>"
          );
        }).join("") || "<div class='kpi-sub'>Geen apparaten</div>") +
        "<h4 style='margin:14px 0 6px;'>Domeinen</h4>" +
        ((data.top_domains || []).slice(0, 8).map(function (d) {
          return "<div style='display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--border);'><span class='mono'>" + esc(d.domain) + "</span><strong class='num'>" + esc(d.cnt) + "</strong></div>";
        }).join("") || "<div class='kpi-sub'>Geen domeinen</div>");

      $("drawerBackdrop").classList.add("open");
      $("drawerFullAppBtn").addEventListener("click", function () {
        closeDrawer();
        openAppDetailPage(appId);
      });
    } catch (err) {
      console.error("openQuickAppDrawer fout:", err);
    }
  }

  /* ---- WebSocket Live ---- */
  function connectWebSocket() {
    var proto = location.protocol === "https:" ? "wss:" : "ws:";
    try {
      var ws = new WebSocket(proto + "//" + location.host + "/ws/live");
      state.ws = ws;
      ws.onmessage = function (evt) {
        try {
          var msg = JSON.parse(evt.data);
          state.lastUpdateTs = Math.floor(Date.now() / 1000);
          updateFreshness();
          if (msg.type === "bandwidth") {
            $("topRx").textContent = fmtBps(msg.rx_bps);
            $("topTx").textContent = fmtBps(msg.tx_bps);
            if (state.bwInterface === "all" && state.tab === "overview" && !state.detailMode && !state.bwChart.zoomRange) {
              state.bwChart.samples.push({
                ts: msg.ts,
                rx_bps: msg.rx_bps,
                tx_bps: msg.tx_bps,
                rx_pps: msg.rx_pps || 0,
                tx_pps: msg.tx_pps || 0,
                interval_sec: 2,
              });
              if (state.bwChart.samples.length > 360) state.bwChart.samples.shift();
              state.bwChart.draw();
            }
          } else if (msg.type === "events" && state.tab === "activity" && state.actView === "live" && !state.actPaused) {
            var tbody = $("activityTableBody");
            var items = (msg.items || []).filter(function (ev) {
              if (state.hideNoise && ev.is_noise) return false;
              if (state.actSource !== "all" && ev.source !== state.actSource) return false;
              return true;
            });
            if (items.length) {
              tbody.insertAdjacentHTML("afterbegin", items.reverse().map(renderActivityRow).join(""));
              while (tbody.children.length > 150) tbody.removeChild(tbody.lastChild);
            }
          }
        } catch (e) {}
      };
      ws.onclose = function () { setTimeout(connectWebSocket, 5000); };
    } catch (e) {}
  }

  /* ---- Init & Event Wiring ---- */
  function init() {
    // Vul sidebar UI-iconen
    document.querySelectorAll("[data-icon]").forEach(function (el) {
      el.innerHTML = Icons.getUiIcon(el.getAttribute("data-icon"));
    });

    state.bwChart = new Charts.BandwidthChart({
      canvasId: "bwCanvas",
      tooltipId: "bwTooltip",
      resetBtnId: "bwResetZoomBtn",
      getTheme: function () { return state.theme; },
      fetchContext: function (ts) { return api("/api/bandwidth/context?ts=" + ts + "&window=60"); },
    });

    state.topoCanvas = new Charts.TopologyCanvas($("topoCanvasContainer"), function (ip) {
      openDeviceDetailPage(ip);
    });

    applyTheme();
    applyLanguage();

    $("mobileMenuBtn").addEventListener("click", function () {
      $("sidebar").classList.toggle("open");
    });

    $("sidebarNav").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-tab]");
      if (btn) switchTab(btn.getAttribute("data-tab"));
    });

    $("seeAllAppsBtn").addEventListener("click", function () { switchTab("apps"); });
    $("seeAllDevicesBtn").addEventListener("click", function () { switchTab("devices"); });
    $("seeAllAlertsBtn").addEventListener("click", function () { switchTab("security"); });
    $("goSettingsBtn").addEventListener("click", function () { switchTab("settings"); });

    $("noiseToggle").addEventListener("change", function (e) {
      state.hideNoise = e.target.checked;
      if (state.detailMode && state.detailMode.kind === "device") openDeviceDetailPage(state.detailMode.id, true);
      else if (state.tab === "overview") loadOverview();
      else if (state.tab === "apps" && !state.detailMode) loadApps();
      else if (state.tab === "activity" && state.actView === "live") loadActivity();
    });

    $("langBtn").addEventListener("click", function () {
      state.lang = state.lang === "nl" ? "en" : "nl";
      localStorage.setItem("netscope_lang", state.lang);
      applyLanguage();
      loadOverview();
    });

    $("themeBtn").addEventListener("click", function () {
      state.theme = state.theme === "dark" ? "light" : "dark";
      localStorage.setItem("netscope_theme", state.theme);
      applyTheme();
    });

    $("scanBtn").addEventListener("click", async function () {
      $("scanBtnLabel").textContent = t("scanning");
      try {
        await api("/api/scan", { method: "POST" });
        await loadOverview();
        if (state.tab === "devices" && !state.detailMode) await loadDevices();
      } finally {
        $("scanBtnLabel").textContent = t("scan");
      }
    });

    $("bwWindowSelect").addEventListener("change", function (e) {
      state.bwWindow = Number(e.target.value) || 3600;
      state.bwChart.resetZoom();
      loadOverview();
    });
    $("bwIfaceSelect").addEventListener("change", function (e) {
      state.bwInterface = e.target.value || "all";
      state.bwChart.resetZoom();
      loadBandwidthOnly();
    });

    $("appWindowSelect").addEventListener("change", function (e) { state.appWindow = Number(e.target.value) || 86400; loadApps(); });
    $("appSortSelect").addEventListener("change", function (e) { state.appSort = e.target.value; loadApps(); });
    $("appSearchInput").addEventListener("input", function (e) { state.appSearch = e.target.value; loadApps(); });
    $("appCatFilters").addEventListener("click", function (e) {
      var chip = e.target.closest("[data-cat]");
      if (!chip) return;
      state.appCategory = chip.getAttribute("data-cat");
      renderCategoryChips();
      loadApps();
    });

    $("zoneFilters").addEventListener("click", function (e) {
      var chip = e.target.closest("[data-zone]");
      if (!chip) return;
      state.deviceZone = chip.getAttribute("data-zone");
      $("zoneFilters").querySelectorAll(".chip").forEach(function (c) { c.classList.toggle("active", c === chip); });
      loadDevices();
    });
    $("statusFilters").addEventListener("click", function (e) {
      var chip = e.target.closest("[data-status]");
      if (!chip) return;
      state.deviceStatus = chip.getAttribute("data-status");
      $("statusFilters").querySelectorAll(".chip").forEach(function (c) { c.classList.toggle("active", c === chip); });
      loadDevices();
    });
    $("deviceSearchInput").addEventListener("input", function (e) { state.deviceSearch = e.target.value; loadDevices(); });

    $("refreshTopoBtn").addEventListener("click", async function () {
      await api("/api/topology/refresh", { method: "POST" });
      await loadTopologyPage();
    });
    $("speedtestBtn").addEventListener("click", async function () {
      var btn = $("speedtestBtn");
      btn.textContent = "⏳ Testen...";
      btn.disabled = true;
      try {
        await api("/api/wan/speedtest", { method: "POST" });
        await loadTopologyPage();
      } finally {
        btn.textContent = "⚡ Snelheidstest starten";
        btn.disabled = false;
      }
    });

    $("dnsSearchInput").addEventListener("input", function (e) { state.dnsSearch = e.target.value; state.dnsOffset = 0; loadDnsAnalytics(); });
    $("dnsQtypeSelect").addEventListener("change", function (e) { state.dnsQtype = e.target.value; state.dnsOffset = 0; loadDnsAnalytics(); });
    $("dnsRcodeSelect").addEventListener("change", function (e) { state.dnsRcode = e.target.value; state.dnsOffset = 0; loadDnsAnalytics(); });
    $("dnsPrevBtn").addEventListener("click", function () { state.dnsOffset = Math.max(0, state.dnsOffset - 50); loadDnsAnalytics(); });
    $("dnsNextBtn").addEventListener("click", function () { state.dnsOffset += 50; loadDnsAnalytics(); });

    $("actSubTabs").addEventListener("click", function (e) {
      var chip = e.target.closest("[data-actview]");
      if (!chip) return;
      state.actView = chip.getAttribute("data-actview");
      $("actSubTabs").querySelectorAll(".chip").forEach(function (c) { c.classList.toggle("active", c === chip); });
      $("actLiveView").style.display = state.actView === "live" ? "block" : "none";
      $("actHistoryView").style.display = state.actView === "history" ? "block" : "none";
      if (state.actView === "live") loadActivity();
      else loadHistory();
    });
    $("actSourceSelect").addEventListener("change", function (e) { state.actSource = e.target.value; loadActivity(); });
    $("actSearchInput").addEventListener("input", function (e) { state.actSearch = e.target.value; loadActivity(); });
    $("pauseActBtn").addEventListener("click", function () {
      state.actPaused = !state.actPaused;
      $("pauseActBtn").textContent = state.actPaused ? t("resume") : t("pause");
    });

    $("alertStatusFilter").addEventListener("change", function (e) { state.alertStatus = e.target.value; loadAlerts(); });
    $("alertSevFilter").addEventListener("change", function (e) { state.alertSeverity = e.target.value; loadAlerts(); });

    // Globale click-delegatie
    document.body.addEventListener("click", function (e) {
      var renameBtn = e.target.closest("[data-rename-ip]");
      if (renameBtn) {
        e.stopPropagation();
        openRenameModal(
          renameBtn.getAttribute("data-rename-ip"),
          renameBtn.getAttribute("data-rename-name") || ""
        );
        return;
      }
      var alertBtn = e.target.closest("[data-alert-id]");
      if (alertBtn) {
        var aid = alertBtn.getAttribute("data-alert-id");
        var ast = alertBtn.getAttribute("data-alert-st");
        api("/api/alerts/" + aid, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: ast }),
        }).then(function () { loadAlerts(); loadOverview(); });
        return;
      }
      var gotoAct = e.target.closest("[data-goto-act]");
      if (gotoAct) {
        state.actSearch = gotoAct.getAttribute("data-goto-act") || "";
        $("actSearchInput").value = state.actSearch;
        switchTab("activity");
        return;
      }
      var dnsClient = e.target.closest("[data-dns-client]");
      if (dnsClient) {
        var cip = dnsClient.getAttribute("data-dns-client");
        state.dnsDeviceIp = state.dnsDeviceIp === cip ? "all" : cip;
        state.dnsOffset = 0;
        loadDnsAnalytics();
        return;
      }
      var appEl = e.target.closest("[data-app-id]");
      if (appEl) {
        var appId = appEl.getAttribute("data-app-id");
        if (state.tab === "apps" && !state.detailMode) openAppDetailPage(appId);
        else openQuickAppDrawer(appId);
        return;
      }
      var devEl = e.target.closest("[data-device-ip]");
      if (devEl) {
        closeDrawer();
        openDeviceDetailPage(devEl.getAttribute("data-device-ip"));
      }
    });

    $("drawerCloseBtn").addEventListener("click", closeDrawer);
    $("drawerBackdrop").addEventListener("click", function (e) {
      if (e.target === $("drawerBackdrop")) closeDrawer();
    });

    $("renameModalClose").addEventListener("click", closeRenameModal);
    $("renameModalCancel").addEventListener("click", closeRenameModal);
    $("renameModalSave").addEventListener("click", saveRenameModal);
    $("renameModalBackdrop").addEventListener("click", function (e) {
      if (e.target === $("renameModalBackdrop")) closeRenameModal();
    });
    $("renameModalInput").addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        saveRenameModal();
      }
    });

    // Toetsenbordnavigatie
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if ($("renameModalBackdrop").classList.contains("open")) closeRenameModal();
        else if ($("drawerBackdrop").classList.contains("open")) closeDrawer();
        else if (state.bwChart && state.bwChart.lockedIdx !== null) state.bwChart.unlock();
        else if (state.detailMode) switchTab(state.tab);
      } else if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName)) {
        var activeSearch = document.querySelector(".tab-panel.active input[type='search']");
        if (activeSearch) {
          e.preventDefault();
          activeSearch.focus();
        }
      }
    });

    window.addEventListener("resize", function () {
      if (state.bwChart) state.bwChart.draw();
    });

    api("/api/settings")
      .then(function (s) {
        if (!localStorage.getItem("netscope_lang") && s.config && s.config.default_lang) {
          state.lang = s.config.default_lang;
          applyLanguage();
        }
      })
      .catch(function () {});

    loadOverview();
    loadSettings();
    connectWebSocket();

    setInterval(function () {
      updateFreshness();
      if (state.detailMode) return;
      if (state.tab === "overview") loadOverview();
      else if (state.tab === "apps") loadApps();
      else if (state.tab === "devices") loadDevices();
      else if (state.tab === "dns") loadDnsAnalytics();
      else if (state.tab === "security") loadAlerts();
      else if (state.tab === "pterodactyl") loadPterodactylAndSystem();
    }, 10000);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
