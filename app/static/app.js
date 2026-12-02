/* NetScope v2.1 Frontend Controller — Fluid Ultrawide Scaling, Alle 9 Tabs & Per-Client Onderzoek */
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
    sidebarCollapsed: localStorage.getItem("netscope_sidebar_collapsed") === "1",
    tab: "overview",
    detailMode: null,
    hideNoise: true,
    bwInterface: "all",
    bwWindow: 3600,
    appWindow: 86400,
    appCategory: "all",
    appSort: "events",
    appSearch: "",
    appView: localStorage.getItem("netscope_app_view") || "cards",
    appCatCounts: {},
    appDetailWindow: 86400,
    appDetailMetric: "events",
    deviceZone: "all",
    deviceStatus: "all",
    deviceType: "all",
    deviceUnnamedOnly: false,
    deviceSearch: "",
    deviceSortKey: "bytes",
    deviceSortDir: "desc",
    devicesCache: [],
    dnsWindow: 86400,
    dnsSearch: "",
    dnsQtype: "all",
    dnsRcode: "all",
    dnsDeviceIp: "all",
    dnsBucketStart: null,
    dnsBucketEnd: null,
    dnsOffset: 0,
    actView: "live",
    actSource: "all",
    actDirection: "all",
    actSearch: "",
    actPaused: false,
    actPausedCount: 0,
    histWindow: 86400,
    histEventType: "all",
    histSearch: "",
    alertStatus: "open",
    alertSeverity: "all",
    alertCategory: "all",
    alertSearch: "",
    secHealthWindow: 86400,
    pteroBwIface: "pterodactyl0",
    contSearch: "",
    contFilter: "all",
    contCache: [],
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
    pteroBwChart: null,
    dnsTimelineChart: null,
    topoHealthChart: null,
    secHealthChart: null,
    appDetailChart: null,
    clientTimelineChart: null,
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

  function gaugeBar(pct, forceClass) {
    var p = Math.max(0, Math.min(100, Number(pct) || 0));
    var cls = forceClass || (p >= 85 ? "err" : p >= 65 ? "warn" : "ok");
    return '<div class="gauge-bar-track"><div class="gauge-bar-fill ' + cls + '" style="width:' + p.toFixed(1) + '%;"></div></div>';
  }

  function formatDelta(cur, prev) {
    if (!prev || prev <= 0) return "";
    var pct = Math.round(((cur - prev) / prev) * 100);
    var cls = pct >= 0 ? "delta-up" : "delta-down";
    return ' <span class="' + cls + '">(' + (pct >= 0 ? "+" : "") + pct + "% vs vorige)</span>";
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

  function applySidebarState() {
    var shell = $("appShell");
    if (!shell) return;
    shell.classList.toggle("sidebar-collapsed", state.sidebarCollapsed);
    if ($("sidebarToggleBtn")) {
      $("sidebarToggleBtn").textContent = state.sidebarCollapsed ? "›" : "‹";
    }
  }

  function closeMobileSidebar() {
    $("sidebar").classList.remove("open");
    $("sidebarBackdrop").classList.remove("open");
  }

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    $("themeBtn").textContent = state.theme === "dark" ? "☀" : "☾";
    if (state.bwChart) state.bwChart.draw();
    if (state.pteroBwChart) state.pteroBwChart.draw();
    if (state.dnsTimelineChart) state.dnsTimelineChart.draw();
    if (state.topoHealthChart) state.topoHealthChart.draw();
    if (state.secHealthChart) state.secHealthChart.draw();
    if (state.appDetailChart) state.appDetailChart.draw();
    if (state.clientTimelineChart) state.clientTimelineChart.draw();
    if (state.topoCanvas) state.topoCanvas.redraw();
  }

  function applyLanguage() {
    document.documentElement.lang = state.lang;
    $("brandSub").textContent = t("brandSub");
    $("noiseToggleLabel").textContent = t("noiseHide");
    $("scanBtnLabel").textContent = t("scan");
    updatePauseBtnLabel();
    document.querySelectorAll("[data-i18n]").forEach(function (el) {
      var k = el.getAttribute("data-i18n");
      if (k) el.textContent = t(k);
    });
    renderCategoryChips();
    updateBreadcrumb();
  }

  function updatePauseBtnLabel() {
    var btn = $("pauseActBtn");
    if (!btn) return;
    if (state.actPaused) {
      btn.textContent = t("resume") + (state.actPausedCount > 0 ? " (" + state.actPausedCount + " nieuw)" : "");
    } else {
      btn.textContent = t("pause");
    }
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
    closeMobileSidebar();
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
  function renderAppCard(app, maxEvents, compact) {
    var pct = maxEvents > 0 ? Math.max(4, Math.min(100, Math.round((app.event_count / maxEvents) * 100))) : (app.traffic_pct || 10);
    var speedLine = !compact && (app.peak_bps || app.avg_bps)
      ? '<div class="app-stats num">↓ ' + fmtBytes(app.bytes_in || 0) + " / ↑ " + fmtBytes(app.bytes_out || 0) +
        " • Piek " + fmtBps(app.peak_bps || 0) +
        (app.last_seen ? " • " + timeAgo(app.last_seen) : "") + "</div>"
      : "";
    return (
      '<div class="app-card" data-app-id="' + esc(app.app_id) + '">' +
      '<div class="app-card-top">' +
      '<div class="app-icon-box">' + Icons.getAppIcon(app.app_id, app.name, app.color) + "</div>" +
      '<div class="app-meta">' +
      '<div class="app-name">' + esc(app.name) +
      (!compact && app.category ? ' <span class="kpi-sub" style="font-weight:400;">• ' + esc(app.category) + "</span>" : "") +
      "</div>" +
      '<div class="app-stats num">' + esc(app.event_count) + " events • " + esc(app.device_count) + " dev" +
      (app.total_bytes ? " • " + fmtBytes(app.total_bytes) : "") +
      "</div>" +
      speedLine +
      "</div>" +
      '<span class="kpi-sub num" style="font-weight:700;">' + (app.traffic_pct !== undefined ? esc(app.traffic_pct) + "%" : "") + "</span>" +
      "</div>" +
      '<div class="usage-bar-track"><div class="usage-bar-fill" style="width:' + pct + '%;background:' + esc(app.color || "var(--accent)") + ';"></div></div>' +
      "</div>"
    );
  }

  function renderCategoryChips() {
    var cats = I18N[state.lang].categories;
    var counts = state.appCatCounts || {};
    var totalCats = Object.keys(counts).reduce(function (a, k) { return a + (counts[k] || 0); }, 0);
    $("appCatFilters").innerHTML = Object.keys(cats).map(function (k) {
      var cnt = k === "all" ? totalCats : (counts[k] || 0);
      var suffix = cnt > 0 ? " (" + cnt + ")" : "";
      return (
        '<button type="button" class="chip ' +
        (state.appCategory === k ? "active" : "") +
        '" data-cat="' + esc(k) + '">' + esc(cats[k] + suffix) + "</button>"
      );
    }).join("");
  }

  function renderHealthStrip(h, dnsSnap, collectors) {
    var hl = h || {};
    var ds = dnsSnap || {};
    var status = hl.status || "unknown";
    var dotCls = status === "healthy" ? "ok" : status === "degraded" ? "warn" : status === "offline" ? "err" : "";
    var statusText = status === "healthy" ? "Online" : status === "degraded" ? "Vertraagd" : status === "offline" ? "Offline" : t("unavailable");
    var latHist = (hl.history || []).map(function (x) { return x.latency_ms; }).filter(function (v) { return v !== null && v !== undefined; });
    var latSpark = Charts.renderSparkline(latHist, { color: "var(--accent)" });

    var cells = [
      ["Internet", '<span class="dot ' + dotCls + '"></span>' + esc(statusText)],
      ["WAN Latency", (hl.latency_ms !== null && hl.latency_ms !== undefined ? esc(hl.latency_ms) + " ms" : t("unavailable")) + (latSpark ? '<span style="width:46px;height:18px;margin-left:auto;display:inline-block;">' + latSpark + "</span>" : "")],
      ["Packet Loss", hl.packet_loss_pct !== null && hl.packet_loss_pct !== undefined ? esc(hl.packet_loss_pct) + "%" : t("unavailable")],
      ["Jitter", hl.jitter_ms !== null && hl.jitter_ms !== undefined ? esc(hl.jitter_ms) + " ms" : t("unavailable")],
      ["DNS Responstijd", (hl.dns_ms !== null && hl.dns_ms !== undefined ? esc(hl.dns_ms) + " ms" : t("unavailable")) + (ds.total_queries ? ' <span class="kpi-sub">(' + esc(ds.total_queries) + "q)</span>" : "")],
      ["Gateway Latency", hl.gateway_ms !== null && hl.gateway_ms !== undefined ? esc(hl.gateway_ms) + " ms" : t("unavailable")],
      ["WAN Uptime (24u)", (hl.uptime_pct !== null && hl.uptime_pct !== undefined ? esc(hl.uptime_pct) + "%" : t("unavailable")) + (hl.interruption_count ? ' <span class="kpi-sub">(' + esc(hl.interruption_count) + " uitval)</span>" : "")],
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

    if (collectors && $("overviewCollectorStrip")) {
      var dnsSt = collectors.dns || {};
      var snSt = collectors.sniffer || {};
      var dkSt = collectors.docker || {};
      var agSt = collectors.adguard || {};
      var snCount = Object.keys(snSt).filter(function (k) { return snSt[k] && snSt[k].running; }).length;
      var snPkts = Object.keys(snSt).reduce(function (a, k) { return a + ((snSt[k] && snSt[k].packets) || 0); }, 0);
      $("overviewCollectorStrip").innerHTML =
        '<div class="kpi-label" style="margin-bottom:6px;">Telemetrie-bronnen</div>' +
        '<div class="filter-pills">' +
        '<span class="pill"><span class="dot ' + (dnsSt.running ? "ok" : "warn") + '"></span>DNS <strong>' + esc(dnsSt.queries_total || 0) + "</strong></span>" +
        '<span class="pill"><span class="dot ' + (snCount > 0 ? "ok" : "warn") + '"></span>Sniffer <strong>' + esc(snPkts) + " pkts</strong></span>" +
        '<span class="pill"><span class="dot ' + (dkSt.connected ? "ok" : "warn") + '"></span>Docker <strong>' + esc(dkSt.count || 0) + "</strong></span>" +
        (agSt.enabled ? '<span class="pill"><span class="dot ' + (agSt.connected ? "ok" : "err") + '"></span>AdGuard <strong>' + esc(agSt.synced_events || 0) + "</strong></span>" : "") +
        "</div>";
    }
  }

  function renderAlertCardCompact(a) {
    return (
      '<div class="alert-card alert-' + esc(a.severity) + '">' +
      '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap;">' +
      '<div><span class="status-badge sev-' + esc(a.severity) + '">' + esc(a.severity.toUpperCase()) + "</span> " +
      '<span class="pill" style="padding:1px 7px;font-size:10.5px;">' + (a.is_confirmed ? "Bevestigd" : "Patroon") + "</span> " +
      "<strong>" + esc(a.title) + "</strong></div>" +
      '<span class="kpi-sub mono">' + fmtShortDateTime(a.ts) + "</span>" +
      "</div>" +
      '<div class="kpi-sub" style="margin-top:4px;color:var(--text-muted);">' + esc(a.description) + "</div>" +
      (a.device_ip ? '<div style="margin-top:6px;"><button type="button" class="btn btn-sm" data-device-ip="' + esc(a.device_ip) + '">Apparaat: ' + esc(a.device_name || a.device_ip) + "</button></div>" : "") +
      "</div>"
    );
  }

  /* ---- Tab 1: Overview ---- */
  async function loadOverview() {
    try {
      var data = await api("/api/overview?window=" + state.bwWindow + "&hide_noise=" + state.hideNoise);
      var st = data.stats || {};
      var dbk = st.device_breakdown || {};
      var bwArr = data.bandwidth || [];

      $("topRx").textContent = fmtBps(st.current_rx_bps);
      $("topTx").textContent = fmtBps(st.current_tx_bps);
      $("kpiSpeedVal").textContent = "↓ " + fmtBps(st.current_rx_bps);
      $("kpiSpeedSub").textContent =
        "↑ " + fmtBps(st.current_tx_bps) +
        " • Gem ↓" + fmtBps(st.avg_rx_bps) + "/↑" + fmtBps(st.avg_tx_bps) +
        " • Piek ↓" + fmtBps(st.peak_rx_bps);
      $("kpiSpeedSpark").innerHTML = Charts.renderSparkline(
        bwArr.slice(-40).map(function (s) { return s.rx_bps; }),
        { color: "var(--emerald)" }
      );

      $("kpiDevicesVal").textContent = (st.online_devices || 0) + " / " + (st.total_devices || 0);
      $("kpiDevicesSub").textContent =
        "LAN: " + (dbk.inner_lan || 0) +
        " • Modem: " + (dbk.outer_nat || 0) +
        " • Docker: " + (dbk.docker || 0) +
        (dbk.unnamed_count ? " • " + dbk.unnamed_count + " zonder naam" : "");

      $("kpiAppsVal").textContent = String(st.active_apps || 0);
      $("kpiAppsSub").innerHTML = "Volume: " + fmtBytes(st.total_bytes) + formatDelta(st.total_bytes, st.prev_total_bytes);
      $("kpiEventsVal").textContent = String(st.total_events || 0);
      $("kpiEventsSub").innerHTML =
        (st.active_sources || 0) + " actieve apparaten • Ruis: " + (st.noise_events || 0) +
        formatDelta(st.total_events, st.prev_total_events);

      // Bandwidth summary strip
      $("bwStatsStrip").innerHTML =
        '<div class="bw-stat-item"><span class="bw-stat-label">Totaal in tijdvak</span><span class="bw-stat-val num">↓ ' + fmtBytes(st.total_rx_bytes || 0) + " / ↑ " + fmtBytes(st.total_tx_bytes || 0) + "</span></div>" +
        '<div class="bw-stat-item"><span class="bw-stat-label">Gemiddeld</span><span class="bw-stat-val num">↓ ' + fmtBps(st.avg_rx_bps || 0) + " / ↑ " + fmtBps(st.avg_tx_bps || 0) + "</span></div>" +
        '<div class="bw-stat-item"><span class="bw-stat-label">Piek</span><span class="bw-stat-val num">↓ ' + fmtBps(st.peak_rx_bps || 0) + " / ↑ " + fmtBps(st.peak_tx_bps || 0) + "</span></div>" +
        '<div class="bw-stat-item"><span class="bw-stat-label">Pakketten / sec</span><span class="bw-stat-val num">↓ ' + Math.round(st.avg_rx_pps || 0) + " / ↑ " + Math.round(st.avg_tx_pps || 0) + " pps</span></div>";

      // Alert badge in sidebar & overview summary
      var ac = data.alert_counts || { total: 0, critical: 0, warning: 0, info: 0 };
      var badge = $("sidebarAlertBadge");
      if (ac.total > 0) {
        badge.style.display = "inline-block";
        badge.textContent = String(ac.total);
      } else {
        badge.style.display = "none";
      }
      $("overviewAlertSummary").innerHTML =
        '<span class="status-badge sev-critical">Kritiek: ' + esc(ac.critical || 0) + "</span>" +
        '<span class="status-badge sev-warning">Waarschuwing: ' + esc(ac.warning || 0) + "</span>" +
        '<span class="status-badge sev-info">Info: ' + esc(ac.info || 0) + "</span>";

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

      renderHealthStrip(data.health, data.dns_snapshot, {
        dns: data.dns_status,
        sniffer: data.sniffer_status,
        docker: data.docker_status,
        adguard: data.adguard_status,
      });

      if (state.bwInterface === "all") {
        state.bwChart.setData(bwArr, { avg_rx_bps: st.avg_rx_bps, peak_rx_bps: st.peak_rx_bps }, "all");
      } else {
        loadBandwidthOnly();
      }

      var apps = data.top_apps || [];
      var maxEv = apps.length ? apps[0].event_count : 1;
      $("overviewTopApps").innerHTML = apps.length
        ? apps.map(function (a) { return renderAppCard(a, maxEv, true); }).join("")
        : '<div class="empty-state">' + esc(t("noData")) + "</div>";

      var devs = data.top_devices || [];
      var maxDevVol = devs.length ? Math.max.apply(null, devs.map(function (d) { return (d.window_bytes || (d.bytes_in || 0) + (d.bytes_out || 0)) || 1; })) : 1;
      $("overviewTopDevices").innerHTML = devs.length
        ? devs.slice(0, 10).map(function (d) {
            var mini = (d.top_apps || []).map(function (a) {
              return '<span class="app-icon-sm" title="' + esc(a.name) + '">' + Icons.getAppIcon(a.app_id, a.name, a.color) + "</span>";
            }).join("");
            var vol = d.window_bytes || ((d.bytes_in || 0) + (d.bytes_out || 0));
            var pct = Math.max(4, Math.min(100, Math.round((vol / maxDevVol) * 100)));
            var lastInfo = d.last_app ? " • " + esc(d.last_app.name) + " (" + timeAgo(d.last_app.ts) + ")" : "";
            return (
              '<div class="device-row" data-device-ip="' + esc(d.ip) + '" style="flex-direction:column;align-items:stretch;gap:6px;">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
              '<div class="device-left">' +
              '<div class="device-icon-wrap">' + Icons.getDeviceIcon(d.device_type) + "</div>" +
              '<div style="min-width:0;">' +
              '<div class="app-name"><span class="dot ' + (d.status === "online" ? "ok" : "warn") + '" style="margin-right:6px;"></span>' + esc(d.display_name) +
              (d.open_alerts ? ' <span class="status-badge sev-warning" style="margin-left:4px;">⚠ ' + esc(d.open_alerts) + "</span>" : "") + "</div>" +
              '<div class="app-stats mono">' + esc(d.ip) + " " + zoneBadge(d.subnet_zone, d.subnet_label) +
              " • " + fmtBytes(vol) + (d.window_events ? " (" + esc(d.window_events) + " ev)" : "") + lastInfo + "</div>" +
              "</div></div>" +
              '<div class="device-apps-mini">' + mini + "</div>" +
              "</div>" +
              '<div class="usage-bar-track"><div class="usage-bar-fill" style="width:' + pct + '%;background:var(--accent);"></div></div>' +
              "</div>"
            );
          }).join("")
        : '<div class="empty-state">' + esc(t("noData")) + "</div>";

      Charts.renderCategoryDonut($("overviewDonut"), data.categories || [], function (cat) {
        state.appCategory = cat;
        switchTab("apps");
      });

      var alerts = data.recent_alerts || [];
      $("overviewAlerts").innerHTML = alerts.length
        ? alerts.map(renderAlertCardCompact).join("")
        : '<div class="kpi-sub">Geen openstaande meldingen — alles ziet er normaal uit.</div>';
    } catch (err) {
      console.error("loadOverview fout:", err);
    }
  }

  async function loadBandwidthOnly() {
    try {
      var data = await api("/api/bandwidth?interface=" + encodeURIComponent(state.bwInterface) + "&window=" + state.bwWindow);
      var sum = data.summary || {};
      state.bwChart.setData(data.samples || [], sum, state.bwInterface);
      $("bwStatsStrip").innerHTML =
        '<div class="bw-stat-item"><span class="bw-stat-label">Totaal (' + esc(state.bwInterface) + ')</span><span class="bw-stat-val num">↓ ' + fmtBytes(sum.total_rx_bytes || 0) + " / ↑ " + fmtBytes(sum.total_tx_bytes || 0) + "</span></div>" +
        '<div class="bw-stat-item"><span class="bw-stat-label">Gemiddeld</span><span class="bw-stat-val num">↓ ' + fmtBps(sum.avg_rx_bps || 0) + " / ↑ " + fmtBps(sum.avg_tx_bps || 0) + "</span></div>" +
        '<div class="bw-stat-item"><span class="bw-stat-label">Piek</span><span class="bw-stat-val num">↓ ' + fmtBps(sum.peak_rx_bps || 0) + " / ↑ " + fmtBps(sum.peak_tx_bps || 0) + "</span></div>" +
        '<div class="bw-stat-item"><span class="bw-stat-label">Samples</span><span class="bw-stat-val num">' + esc(sum.sample_count || 0) + "</span></div>";
    } catch (err) {
      console.error("loadBandwidthOnly fout:", err);
    }
  }

  /* ---- Tab 2: Applications + App Detail Page ---- */
  function syncAppViewMode() {
    $("appViewToggle").querySelectorAll("[data-appview]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-appview") === state.appView);
    });
    $("allAppsGrid").style.display = state.appView === "cards" ? "grid" : "none";
    $("allAppsTableWrap").style.display = state.appView === "table" ? "block" : "none";
  }

  async function loadApps() {
    syncAppViewMode();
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
      var sum = data.summary || {};
      state.appCatCounts = data.category_counts || sum.category_counts || {};
      renderCategoryChips();

      var topCat = Object.keys(state.appCatCounts).sort(function (a, b) {
        return (state.appCatCounts[b] || 0) - (state.appCatCounts[a] || 0);
      })[0];

      $("appsSummaryKpi").innerHTML = [
        ["Actieve Apps", String(sum.total_apps || apps.length), "In geselecteerd tijdvak"],
        ["Totaal Events", String(sum.total_events || 0), (sum.unique_devices || 0) + " apparaten"],
        ["Download (↓)", fmtBytes(sum.bytes_in || 0), "Totaal: " + fmtBytes(sum.total_bytes || 0)],
        ["Upload (↑)", fmtBytes(sum.bytes_out || 0), "Uitgaand volume"],
        ["Grootste Categorie", topCat ? (I18N[state.lang].categories[topCat] || topCat) : "-", topCat ? (state.appCatCounts[topCat] + " apps") : ""],
      ].map(function (k) {
        return '<div class="kpi-card"><div class="kpi-label">' + esc(k[0]) + '</div><div class="kpi-value num" style="font-size:18px;">' + esc(k[1]) + '</div><div class="kpi-sub">' + esc(k[2]) + "</div></div>";
      }).join("");

      var maxEv = apps.length ? Math.max.apply(null, apps.map(function (a) { return a.event_count || 1; })) : 1;
      $("allAppsGrid").innerHTML = apps.length
        ? apps.map(function (a) { return renderAppCard(a, maxEv, false); }).join("")
        : '<div class="empty-state">' + esc(t("noData")) + "</div>";

      $("allAppsTableBody").innerHTML = apps.length
        ? apps.map(function (a) {
            return (
              '<tr style="cursor:pointer;" data-app-id="' + esc(a.app_id) + '">' +
              '<td><div style="display:flex;align-items:center;gap:8px;"><span class="app-icon-sm">' + Icons.getAppIcon(a.app_id, a.name, a.color) + "</span><strong>" + esc(a.name) + "</strong></div></td>" +
              '<td><span class="pill" style="padding:1px 7px;font-size:10.5px;">' + esc(a.category || "other") + "</span></td>" +
              '<td class="num"><strong>' + esc(a.event_count) + "</strong></td>" +
              '<td class="num">' + esc(a.device_count) + "</td>" +
              '<td class="num">↓ ' + fmtBytes(a.bytes_in || 0) + "</td>" +
              '<td class="num">↑ ' + fmtBytes(a.bytes_out || 0) + "</td>" +
              '<td class="num col-hide-sm">' + fmtBps(a.avg_bps || 0) + ' <span class="kpi-sub">/ ' + fmtBps(a.peak_bps || 0) + "</span></td>" +
              '<td class="num"><strong>' + esc(a.traffic_pct || 0) + "%</strong></td>" +
              '<td class="kpi-sub col-hide-sm">' + (a.last_seen ? timeAgo(a.last_seen) + " geleden" : "-") + "</td>" +
              "</tr>"
            );
          }).join("")
        : '<tr><td colspan="9" class="empty-state">' + esc(t("noData")) + "</td></tr>";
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
      var data = await api("/api/apps/" + encodeURIComponent(appId) + "?window=" + state.appDetailWindow);
      var app = data.app || { id: appId, name: appId, color: "#475569", category: "other" };
      var sum = data.summary || {};
      updateBreadcrumb(app.name);

      var winOpts = [
        [3600, "1 uur"],
        [21600, "6 uur"],
        [86400, "24 uur"],
        [604800, "7 dagen"],
        [2592000, "30 dagen"],
      ].map(function (p) {
        return '<option value="' + p[0] + '"' + (state.appDetailWindow === p[0] ? " selected" : "") + ">" + p[1] + "</option>";
      }).join("");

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
              (d.last_seen ? " • Laatst: " + timeAgo(d.last_seen) + " (" + fmtShortHM(d.last_seen) + ")" : "") +
              "</div></div></div>" +
              "<div class='num' style='text-align:right;'><strong>" + esc(d.cnt) + "</strong> ev<div class='kpi-sub'>↓" + fmtBytes(d.bytes_in || 0) + " / ↑" + fmtBytes(d.bytes_out || 0) + "</div></div>" +
              "</div>"
            );
          }).join("")
        : '<div class="kpi-sub">Geen apparaten geregistreerd.</div>';

      var recentEvents = data.recent_events || [];

      $("appDetailPage").innerHTML =
        '<div class="card">' +
        '<div class="card-header">' +
        '<div style="display:flex;align-items:center;gap:12px;">' +
        '<div class="app-icon-box" style="width:42px;height:42px;">' + Icons.getAppIcon(app.id, app.name, app.color) + "</div>" +
        '<div><h2 class="card-title" style="font-size:17px;">' + esc(app.name) + "</h2><div class='kpi-sub'>Categorie: " + esc(app.category) + "</div></div>" +
        "</div>" +
        '<div class="controls">' +
        '<select class="control-select" id="appDetailWinSelect">' + winOpts + "</select>" +
        '<button type="button" class="btn" id="backToAppsBtn">← Terug naar Applicaties</button>' +
        "</div></div>" +
        '<div class="kpi-grid-6" style="margin-bottom:10px;">' +
        '<div class="kpi-card"><div class="kpi-label">Events</div><div class="kpi-value num" style="font-size:17px;">' + esc(sum.event_count || 0) + "</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">Download / Upload</div><div class="kpi-value num" style="font-size:15px;">↓ ' + fmtBytes(sum.bytes_in || 0) + " / ↑ " + fmtBytes(sum.bytes_out || 0) + "</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">Totaal &amp; Aandeel</div><div class="kpi-value num" style="font-size:16px;">' + fmtBytes(sum.total_bytes || 0) + '</div><div class="kpi-sub num">' + esc(sum.traffic_pct || 0) + "% van netwerk</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">Gem. / Piek</div><div class="kpi-value num" style="font-size:15px;">' + fmtBps(sum.avg_bps || 0) + '</div><div class="kpi-sub num">Piek: ' + fmtBps(sum.peak_bps || 0) + "</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">Apparaten</div><div class="kpi-value num" style="font-size:17px;">' + esc(sum.device_count || 0) + "</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">Laatst Actief</div><div class="kpi-value num" style="font-size:14px;">' + (sum.last_seen ? timeAgo(sum.last_seen) + " geleden" : "-") + '</div><div class="kpi-sub mono">' + (sum.last_seen ? fmtShortDateTime(sum.last_seen) : "") + "</div></div>" +
        "</div>" +
        '<div class="card-header" style="margin-bottom:6px;"><h3 style="margin:0;font-size:13px;">Activiteitentijdlijn</h3></div>' +
        '<div class="chart-wrap-sm"><canvas id="appDetailTimelineCanvas"></canvas><div class="chart-tooltip" id="appDetailTimelineTooltip"></div></div>' +
        "</div>" +

        '<div class="split-3" style="margin-bottom:14px;">' +
        '<div class="card" style="margin-bottom:0;"><div class="card-header"><h2 class="card-title">Apparaten (' + (data.top_devices || []).length + ")</h2></div>" + devsHtml + "</div>" +
        '<div class="card" style="margin-bottom:0;"><div class="card-header"><h2 class="card-title">Top Domeinen</h2></div><div id="appDetailDomainsBars"></div></div>' +
        '<div class="card" style="margin-bottom:0;"><div class="card-header"><h2 class="card-title">Protocollen &amp; Bronnen</h2></div><div id="appDetailProtoBars"></div><div id="appDetailSourceBars" style="margin-top:12px;padding-top:10px;border-top:1px solid var(--border);"></div></div>' +
        "</div>" +

        '<div class="card" style="margin-bottom:0;">' +
        '<div class="card-header"><h2 class="card-title">Recente Activiteit (' + recentEvents.length + ')</h2>' +
        '<input type="search" class="control-input" id="appDetailEventSearch" placeholder="Filter op apparaat of domein..." /></div>' +
        '<div class="table-wrap table-scroll-md"><table><thead><tr><th>Datum &amp; Tijd</th><th>Apparaat</th><th>Domein / Doel</th><th class="col-hide-sm">Richting / Volume</th><th class="col-hide-sm">Protocol / Poort</th><th>Bron</th></tr></thead>' +
        '<tbody id="appDetailEventsBody"></tbody></table></div></div>';

      if (state.appDetailChart) state.appDetailChart.destroy();
      state.appDetailChart = new Charts.BarTimelineChart({
        canvasId: "appDetailTimelineCanvas",
        tooltipId: "appDetailTimelineTooltip",
        getTheme: function () { return state.theme; },
      });
      var tlBuckets = (data.timeline || []).map(function (b) {
        return {
          bucket_ts: b.bucket_ts,
          bucket_end: b.bucket_ts + Math.max(60, Math.floor(state.appDetailWindow / 24)),
          total: b.events || 0,
          bytes: b.bytes || 0,
          dominant_app: { id: app.id, name: app.name, color: app.color },
        };
      });
      state.appDetailChart.setData(tlBuckets, { mode: "activity" });

      Charts.renderHorizontalBars($("appDetailDomainsBars"), (data.top_domains || []).map(function (dm) {
        return {
          label: dm.domain,
          sublabel: dm.last_seen ? "laatst " + timeAgo(dm.last_seen) : "",
          value: dm.cnt || 0,
          valueText: (dm.cnt || 0) + " • " + fmtBytes(dm.total_bytes || 0),
          color: app.color || "var(--accent)",
        };
      }), { emptyText: "Geen domeinen vastgelegd." });

      Charts.renderHorizontalBars($("appDetailProtoBars"), (data.protocols || []).map(function (p) {
        return {
          label: (p.proto || "TCP") + (p.dst_port ? ":" + p.dst_port : ""),
          value: p.cnt || 0,
          valueText: (p.cnt || 0) + " • " + fmtBytes(p.total_bytes || 0),
          color: "var(--indigo)",
        };
      }), { emptyText: "Geen protocollen." });

      Charts.renderHorizontalBars($("appDetailSourceBars"), (data.sources || []).map(function (s) {
        return {
          label: s.source,
          value: s.cnt || 0,
          valueText: String(s.cnt || 0) + " events",
          color: "var(--emerald)",
        };
      }), { emptyText: "" });

      function renderAppEvents(filterQ) {
        var q = (filterQ || "").toLowerCase().trim();
        var filtered = q ? recentEvents.filter(function (ev) {
          return (ev.domain || "").toLowerCase().indexOf(q) !== -1 ||
            (ev.device_name || "").toLowerCase().indexOf(q) !== -1 ||
            (ev.src_ip || "").toLowerCase().indexOf(q) !== -1;
        }) : recentEvents;
        $("appDetailEventsBody").innerHTML = filtered.length
          ? filtered.map(function (ev) {
              return (
                "<tr>" +
                '<td class="mono num" style="white-space:nowrap;">' + fmtShortDateTime(ev.ts) + "</td>" +
                '<td style="cursor:pointer;" data-device-ip="' + esc(ev.src_ip) + '"><strong>' + esc(ev.device_name || ev.src_ip) + '</strong> <span class="mono kpi-sub">' + esc(ev.src_ip) + "</span></td>" +
                '<td class="mono cell-trunc" title="' + esc(ev.domain || ev.dst_ip || "") + '">' + esc(ev.domain || ev.dst_ip || "-") + "</td>" +
                '<td class="num col-hide-sm">' + (ev.direction === "in" ? "↓ " : "↑ ") + fmtBytes(ev.bytes || 0) + "</td>" +
                '<td class="mono col-hide-sm">' + esc(ev.proto || "-") + (ev.dst_port ? ":" + esc(ev.dst_port) : "") + "</td>" +
                '<td><span class="pill" style="padding:1px 7px;">' + esc(ev.source) + "</span></td>" +
                "</tr>"
              );
            }).join("")
          : '<tr><td colspan="6" class="empty-state">Geen recente events gevonden.</td></tr>';
      }
      renderAppEvents("");

      $("backToAppsBtn").addEventListener("click", function () { switchTab("apps"); });
      $("appDetailWinSelect").addEventListener("change", function (e) {
        state.appDetailWindow = Number(e.target.value) || 86400;
        openAppDetailPage(appId);
      });
      $("appDetailEventSearch").addEventListener("input", function (e) {
        renderAppEvents(e.target.value);
      });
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

  function ipToSortNum(ip) {
    var parts = String(ip || "").split(".");
    if (parts.length !== 4) return 0;
    return (((+parts[0] << 24) >>> 0) + ((+parts[1] << 16) >>> 0) + ((+parts[2] << 8) >>> 0) + (+parts[3] >>> 0));
  }

  function renderDevicesTable() {
    var list = (state.devicesCache || []).slice();
    if (state.deviceType && state.deviceType !== "all") {
      list = list.filter(function (d) { return (d.device_type || "unknown") === state.deviceType; });
    }
    if (state.deviceUnnamedOnly) {
      list = list.filter(function (d) { return !d.custom_name && !d.hostname; });
    }

    var key = state.deviceSortKey;
    var dir = state.deviceSortDir === "asc" ? 1 : -1;
    list.sort(function (a, b) {
      var av, bv;
      if (key === "name") {
        av = (a.display_name || "").toLowerCase();
        bv = (b.display_name || "").toLowerCase();
        return av < bv ? -dir : av > bv ? dir : 0;
      }
      if (key === "ip") return (ipToSortNum(a.ip) - ipToSortNum(b.ip)) * dir;
      if (key === "zone") {
        av = a.subnet_zone || "";
        bv = b.subnet_zone || "";
        return av < bv ? -dir : av > bv ? dir : 0;
      }
      if (key === "last_app") return (((a.last_app && a.last_app.ts) || 0) - ((b.last_app && b.last_app.ts) || 0)) * dir;
      if (key === "vendor") {
        av = (a.vendor || "").toLowerCase();
        bv = (b.vendor || "").toLowerCase();
        return av < bv ? -dir : av > bv ? dir : 0;
      }
      if (key === "queries") return ((a.query_count || 0) - (b.query_count || 0)) * dir;
      av = (a.bytes_in || 0) + (a.bytes_out || 0);
      bv = (b.bytes_in || 0) + (b.bytes_out || 0);
      return (av - bv) * dir;
    });

    $("devicesTableHead").querySelectorAll(".sortable-th").forEach(function (th) {
      var sk = th.getAttribute("data-sort");
      var baseText = th.getAttribute("data-label") || th.textContent.replace(/[▲▼]\s*$/, "").trim();
      th.setAttribute("data-label", baseText);
      th.classList.toggle("sort-active", sk === key);
      th.textContent = sk === key ? baseText + (state.deviceSortDir === "asc" ? " ▲" : " ▼") : baseText;
    });

    var maxVol = list.length ? Math.max.apply(null, list.map(function (d) { return ((d.bytes_in || 0) + (d.bytes_out || 0)) || 1; })) : 1;

    $("devicesTableBody").innerHTML = list.length
      ? list.map(function (d) {
          var mini = (d.top_apps || []).map(function (a) {
            return '<span class="app-icon-sm" title="' + esc(a.name) + ' (' + esc(a.count) + ')">' + Icons.getAppIcon(a.app_id, a.name, a.color) + "</span>";
          }).join("");
          var curEditName = d.custom_name || (d.display_name !== d.ip ? d.display_name : "");
          var lastAppHtml = d.last_app
            ? '<div class="last-app-cell">' +
              '<span class="app-icon-sm">' + Icons.getAppIcon(d.last_app.app_id, d.last_app.name, d.last_app.color) + "</span>" +
              '<div><div style="font-weight:600;font-size:12px;">' + esc(d.last_app.name) + "</div>" +
              '<div class="kpi-sub">' + timeAgo(d.last_app.ts) + " (" + fmtShortHM(d.last_app.ts) + ")</div></div></div>"
            : '<span class="kpi-sub">-</span>';
          var vol = (d.bytes_in || 0) + (d.bytes_out || 0);
          var pct = Math.max(3, Math.min(100, Math.round((vol / maxVol) * 100)));
          return (
            '<tr style="cursor:pointer;" data-device-ip="' + esc(d.ip) + '">' +
            '<td><div style="display:flex;align-items:center;gap:10px;">' +
            '<div class="device-icon-wrap">' + Icons.getDeviceIcon(d.device_type) + "</div>" +
            '<div style="min-width:0;"><div style="font-weight:600;">' + statusBadge(d.status) + " " + esc(d.display_name) +
            '<button type="button" class="icon-edit-btn" title="Naam geven" data-rename-ip="' + esc(d.ip) + '" data-rename-name="' + esc(curEditName) + '">✎</button>' +
            (d.open_alerts ? ' <span class="status-badge sev-warning">⚠ ' + esc(d.open_alerts) + "</span>" : "") +
            "</div>" +
            '<div class="kpi-sub">' + esc(d.device_type) + " • gezien " + timeAgo(d.last_seen) + " geleden" +
            (d.notes ? " • " + esc(d.notes) : "") + "</div></div></div></td>" +
            '<td class="mono"><div>' + esc(d.ip) + (d.ipv6 ? ' <span class="pill" style="padding:0 5px;font-size:10px;">IPv6</span>' : "") + '</div><div class="kpi-sub">' + esc(d.connection_type !== "unknown" ? d.connection_type : "LAN") + "</div></td>" +
            '<td class="col-hide-sm">' + zoneBadge(d.subnet_zone, d.subnet_label) + "</td>" +
            "<td>" + lastAppHtml + "</td>" +
            '<td class="col-hide-sm"><div class="mono">' + esc(d.mac || "-") + '</div><div class="kpi-sub">' + esc(d.vendor || "-") + "</div></td>" +
            '<td class="num" style="min-width:130px;"><div>↓ ' + fmtBytes(d.bytes_in || 0) + ' <span class="kpi-sub">/ ↑ ' + fmtBytes(d.bytes_out || 0) + "</span></div>" +
            '<div class="usage-bar-track" style="margin-top:4px;"><div class="usage-bar-fill" style="width:' + pct + '%;background:var(--accent);"></div></div></td>' +
            '<td class="num col-hide-sm"><div><strong>' + esc(d.query_count || 0) + '</strong> ev</div><div class="kpi-sub">' + fmtDuration(d.online_seconds || 0) + "</div></td>" +
            '<td><div class="device-apps-mini">' + (mini || '<span class="kpi-sub">-</span>') + "</div></td>" +
            "</tr>"
          );
        }).join("")
      : '<tr><td colspan="8" class="empty-state">' + esc(t("noData")) + "</td></tr>";
  }

  async function loadDevices() {
    try {
      var url =
        "/api/devices?zone=" + encodeURIComponent(state.deviceZone) +
        "&status=" + encodeURIComponent(state.deviceStatus) +
        "&search=" + encodeURIComponent(state.deviceSearch);
      var data = await api(url);
      state.devicesCache = data.devices || [];
      var c = data.counts || {};
      var bz = c.by_zone || {};

      $("devicesLastScanText").textContent = data.last_scan_ts
        ? "Laatste netwerkscan: " + fmtTimeFull(data.last_scan_ts) + " (" + timeAgo(data.last_scan_ts) + " geleden)"
        : "Netwerkscan standby";

      $("devicesSummaryKpi").innerHTML = [
        ["Online / Totaal", (c.online || 0) + " / " + (c.total || state.devicesCache.length), (c.recently_disconnected || 0) + " recent verbroken • " + (c.offline || 0) + " offline"],
        ["Lokaal LAN", String(bz.inner_lan || 0), "Modem NAT: " + (bz.outer_nat || 0)],
        ["Docker / Pterodactyl", String(bz.docker || 0), "Container endpoints"],
        ["Totaal Verkeer", "↓ " + fmtBytes(c.total_bytes_in || 0), "↑ " + fmtBytes(c.total_bytes_out || 0)],
        ["Zonder Naam", String(c.unnamed_count || 0), "Klik 'Zonder naam' om te labelen"],
      ].map(function (k) {
        return '<div class="kpi-card"><div class="kpi-label">' + esc(k[0]) + '</div><div class="kpi-value num" style="font-size:18px;">' + esc(k[1]) + '</div><div class="kpi-sub">' + esc(k[2]) + "</div></div>";
      }).join("");

      // Update zone & status chip counts
      var zLabels = { all: "Alle zones (" + (c.total || 0) + ")", inner_lan: "Lokaal LAN (" + (bz.inner_lan || 0) + ")", outer_nat: "Modem NAT (" + (bz.outer_nat || 0) + ")", docker: "Docker (" + (bz.docker || 0) + ")" };
      $("zoneFilters").querySelectorAll("[data-zone]").forEach(function (btn) {
        var z = btn.getAttribute("data-zone");
        if (zLabels[z]) btn.textContent = zLabels[z];
      });
      var sLabels = { all: "Alle (" + (c.total || 0) + ")", online: "Online (" + (c.online || 0) + ")", recently_disconnected: "Recent (" + (c.recently_disconnected || 0) + ")", offline: "Offline (" + (c.offline || 0) + ")" };
      $("statusFilters").querySelectorAll("[data-status]").forEach(function (btn) {
        var st = btn.getAttribute("data-status");
        if (sLabels[st]) btn.textContent = sLabels[st];
      });

      renderDevicesTable();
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
          var tip = "Klik om log te filteren op " + a.name + " (" + label + " — " + s.events + " events, " + fmtBytes(s.bytes || 0) + ")";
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
        if (state.clientTimelineChart) state.clientTimelineChart.setSelected(null);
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
        $("clientLogHead").innerHTML = "<tr><th>Datum &amp; Tijd</th><th>Applicatie</th><th>Domein / Doel</th><th class='col-hide-sm'>Proto</th><th>Volume</th><th class='col-hide-sm'>Bron</th></tr>";
        $("clientLogBody").innerHTML = events.length
          ? events.map(function (ev) {
              var target = ev.domain
                ? esc(ev.domain) + (ev.dst_ip ? '<div class="kpi-sub mono">' + esc(ev.dst_ip) + "</div>" : "")
                : esc(ev.dst_ip || "-");
              return (
                "<tr>" +
                '<td class="mono num" style="white-space:nowrap;">' + fmtShortDateTime(ev.ts) + "</td>" +
                '<td><div style="display:flex;align-items:center;gap:7px;">' +
                '<span class="app-icon-sm">' + Icons.getAppIcon(ev.app_id, ev.app_name, ev.color) + "</span>" +
                "<strong>" + esc(ev.app_name) + "</strong></div></td>" +
                '<td class="mono cell-trunc" title="' + esc(ev.domain || ev.dst_ip || "") + '">' + target + "</td>" +
                '<td class="mono col-hide-sm">' + esc(ev.proto || "-") + (ev.dst_port ? ":" + esc(ev.dst_port) : "") + "</td>" +
                '<td class="num">' + (ev.direction === "in" ? "↓ " : "↑ ") + fmtBytes(ev.bytes || 0) + "</td>" +
                '<td class="col-hide-sm"><span class="pill" style="padding:2px 8px;">' + esc(ev.source) + "</span></td>" +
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
        $("clientLogHead").innerHTML = "<tr><th>Datum &amp; Tijd</th><th>Domein</th><th>Type</th><th class='col-hide-sm'>Server / Antwoord</th><th>ms</th><th>Status</th></tr>";
        $("clientLogBody").innerHTML = queries.length
          ? queries.map(function (q) {
              var stCls = q.rcode === "NOERROR" ? "st-online" : q.rcode === "NXDOMAIN" ? "st-recently_disconnected" : "st-offline";
              return (
                "<tr>" +
                '<td class="mono num" style="white-space:nowrap;">' + fmtShortDateTime(q.ts) + "</td>" +
                '<td class="mono cell-trunc" title="' + esc(q.domain) + '"><span class="app-icon-sm" style="margin-right:5px;">' + Icons.getAppIcon(q.app_id, q.app_name, q.color) + "</span>" + esc(q.domain) + "</td>" +
                '<td class="mono">' + esc(q.qtype) + "</td>" +
                '<td class="mono col-hide-sm cell-trunc">' + esc(q.response_summary || "-") + '<div class="kpi-sub">' + esc(q.dns_server || "-") + (q.cached ? " • cache" : "") + (q.blocked ? " • geblokkeerd" : "") + "</div></td>" +
                '<td class="num">' + (q.response_ms !== null && q.response_ms !== undefined ? esc(q.response_ms) + " ms" : "-") + "</td>" +
                '<td><span class="status-badge ' + stCls + '">' + esc(q.rcode) + "</span></td>" +
                "</tr>"
              );
            }).join("")
          : '<tr><td colspan="6" class="empty-state">Geen DNS-queries gevonden voor deze filters.</td></tr>';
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
      var dnsSum = data.dns_summary || {};
      var openAlerts = (data.alerts || []).filter(function (a) { return a.status === "open" || a.status === "acknowledged"; });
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
        ["Interface", d.interface || t("unavailable")],
        ["Verbindingstype", (d.connection_type && d.connection_type !== "unknown") ? d.connection_type : t("unavailable")],
        ["Totaal Events (all-time)", String(d.query_count || 0)],
        ["Eerst gezien", fmtDateTime(d.first_seen)],
        ["Laatst gezien", fmtDateTime(d.last_seen)],
        ["Laatste statuswijziging", d.last_status_change ? fmtDateTime(d.last_status_change) : t("unavailable")],
        ["Online duur", fmtDuration(d.online_seconds || 0)],
        ["All-time Verkeer", "↓ " + fmtBytes(d.bytes_in || 0) + " / ↑ " + fmtBytes(d.bytes_out || 0)],
      ];
      var metaHtml = metaFields.map(function (m) {
        return '<div class="meta-cell"><div class="meta-k">' + esc(m[0]) + '</div><div class="meta-v mono">' + esc(m[1]) + "</div></div>";
      }).join("");

      var sessHtml = (data.sessions || []).length
        ? data.sessions.slice(0, 15).map(function (s) {
            return "<div style='display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--border);'><span><strong>" + esc(s.event_type) + "</strong> — <span class='kpi-sub'>" + esc(s.details) + "</span></span><span class='mono kpi-sub'>" + fmtDateTime(s.ts) + "</span></div>";
          }).join("")
        : '<div class="kpi-sub">Geen verbindingsgebeurtenissen.</div>';

      var bucketMin = Math.max(1, Math.round((data.bucket_seconds || 3600) / 60));
      var granLabel = bucketMin >= 60 ? (bucketMin / 60).toFixed(0) + "u per balk" : bucketMin + "m per balk";

      $("deviceDetailPage").innerHTML =
        // 0. Header + Inline Rename + 5 KPIs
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
        '<div class="kpi-grid-5" style="margin-bottom:0;margin-top:8px;">' +
        '<div class="kpi-card"><div class="kpi-label">Gebruikte Apps</div><div class="kpi-value num" style="font-size:18px;">' + esc(appSessions.length) + '</div><div class="kpi-sub">' + (data.categories || []).length + " categorieën</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">Events in tijdvak</div><div class="kpi-value num" style="font-size:18px;">' + esc(totalWindowEvents) + '</div><div class="kpi-sub">All-time: ' + esc(d.query_count || 0) + "</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">Verkeer in tijdvak</div><div class="kpi-value num" style="font-size:15px;">↓ ' + fmtBytes(data.window_bytes_in || 0) + " / ↑ " + fmtBytes(data.window_bytes_out || 0) + '</div><div class="kpi-sub">All-time: ' + fmtBytes((d.bytes_in || 0) + (d.bytes_out || 0)) + "</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">DNS Queries</div><div class="kpi-value num" style="font-size:18px;">' + esc(dnsSum.total_queries || 0) + '</div><div class="kpi-sub">' + (dnsSum.avg_response_ms !== null && dnsSum.avg_response_ms !== undefined ? dnsSum.avg_response_ms + "ms • " : "") + "NX: " + esc(dnsSum.nxdomain_count || 0) + (dnsSum.cache_hit_pct !== null && dnsSum.cache_hit_pct !== undefined ? " • " + dnsSum.cache_hit_pct + "% cache" : "") + "</div></div>" +
        '<div class="kpi-card"><div class="kpi-label">Laatst Actief</div><div class="kpi-value num" style="font-size:15px;">' + (lastActiveTs ? timeAgo(lastActiveTs) + " geleden" : "-") + '</div><div class="kpi-sub mono">' + (lastActiveTs ? fmtShortDateTime(lastActiveTs) : "") + "</div></div>" +
        "</div></div>" +

        // Visible Open Alerts Strip (als aanwezig)
        (openAlerts.length
          ? '<div class="card"><div class="card-header"><h2 class="card-title">⚠ Openstaande Meldingen voor dit Apparaat (' + openAlerts.length + ")</h2></div>" +
            openAlerts.map(renderAlertCardCompact).join("") + "</div>"
          : "") +

        // Responsive 2-column master layout on >=1440px: Left (Sessions + Timeline + Categories + Tech) | Right (Searchable Log)
        '<div class="client-main-grid">' +
        '<div>' +
        '<div class="card">' +
        '<div class="card-header">' +
        '<div><h2 class="card-title">Wat gebruikt dit apparaat &amp; wanneer?</h2>' +
        '<div class="kpi-sub">Klik op een tijdsblok (🕒) of "Filter log ↓" voor exacte details</div></div>' +
        '<div class="filter-pills" id="clientAppSortPills">' +
        '<button type="button" class="chip ' + (state.client.appSort === "recent" ? "active" : "") + '" data-clientsort="recent">Laatst gebruikt</button>' +
        '<button type="button" class="chip ' + (state.client.appSort === "events" ? "active" : "") + '" data-clientsort="events">Meest gebruikt</button>' +
        "</div></div>" +
        '<div id="clientAppSessionsList"></div>' +
        "</div>" +

        '<div class="card">' +
        '<div class="card-header">' +
        '<div><h2 class="card-title">Wanneer actief? (' + esc(granLabel) + ')</h2>' +
        '<div class="kpi-sub">Klik op een balk om de log op dat tijdslot te filteren</div></div>' +
        "</div>" +
        '<div class="chart-wrap-sm"><canvas id="clientTimelineCanvas"></canvas><div class="chart-tooltip" id="clientTimelineTooltip"></div></div>' +
        "</div>" +

        '<div class="card"><div class="card-header"><h2 class="card-title">Categorie-profiel</h2></div><div id="clientCategoryDonut"></div></div>' +

        '<details class="card collapsible-card" style="margin-bottom:0;">' +
        '<summary><span>Technische Apparaatgegevens &amp; Verbindingshistorie</span><span class="kpi-sub">Uitklappen ▾</span></summary>' +
        '<div class="meta-grid" style="margin-top:12px;">' + metaHtml + "</div>" +
        '<h3 style="margin:14px 0 6px;font-size:13px;">Verbindingshistorie</h3>' +
        sessHtml +
        "</details>" +
        "</div>" +

        // Right Column: Searchable Activity & DNS Log
        '<div class="card" id="clientLogSection" style="margin-bottom:0;">' +
        '<div class="card-header">' +
        '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">' +
        '<h2 class="card-title">Zoeken binnen dit apparaat</h2>' +
        '<div class="filter-pills" id="clientLogTabs">' +
        '<button type="button" class="chip ' + (state.client.logTab === "activity" ? "active" : "") + '" data-clienttab="activity">Alle Activiteit</button>' +
        '<button type="button" class="chip ' + (state.client.logTab === "dns" ? "active" : "") + '" data-clienttab="dns">DNS Queries (' + esc(dnsSum.total_queries || 0) + ")</button>" +
        "</div></div>" +
        '<div class="controls">' +
        '<input type="search" class="control-input" id="clientLogSearch" style="min-width:210px;" placeholder="Zoek domein, app, IP of poort..." value="' + esc(state.client.search) + '" />' +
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
        '<div class="table-wrap table-scroll-lg"><table><thead id="clientLogHead"></thead><tbody id="clientLogBody"></tbody></table></div>' +
        '<div class="card-header" style="margin-top:10px;margin-bottom:0;">' +
        '<span class="kpi-sub" id="clientLogPageInfo"></span>' +
        '<div class="controls">' +
        '<button type="button" class="btn btn-sm" id="clientLogPrevBtn">← Vorige</button>' +
        '<button type="button" class="btn btn-sm" id="clientLogNextBtn">Volgende →</button>' +
        "</div></div></div>" +
        "</div>";

      renderClientAppSessions(appSessions);
      Charts.renderCategoryDonut($("clientCategoryDonut"), data.categories || []);

      if (state.clientTimelineChart) state.clientTimelineChart.destroy();
      state.clientTimelineChart = new Charts.BarTimelineChart({
        canvasId: "clientTimelineCanvas",
        tooltipId: "clientTimelineTooltip",
        getTheme: function () { return state.theme; },
        onBucketClick: function (b) {
          if (state.client.bucketStart === b.bucket_ts && state.client.bucketEnd === b.bucket_end) {
            state.client.bucketStart = null;
            state.client.bucketEnd = null;
          } else {
            state.client.bucketStart = b.bucket_ts;
            state.client.bucketEnd = b.bucket_end;
          }
          state.client.offset = 0;
          state.clientTimelineChart.setSelected(state.client.bucketStart);
          loadClientLogs();
        },
      });
      state.clientTimelineChart.setData(
        hourly.map(function (b) {
          return {
            bucket_ts: b.bucket_ts,
            bucket_end: b.bucket_end,
            total: b.events || 0,
            bytes: (b.bytes_in || 0) + (b.bytes_out || 0),
            dominant_app: b.dominant_app || null,
          };
        }),
        { mode: "activity", selectedStart: state.client.bucketStart }
      );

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

      function syncClientLogControls() {
        $("clientLogTabs").querySelectorAll(".chip").forEach(function (c) {
          c.classList.toggle("active", c.getAttribute("data-clienttab") === state.client.logTab);
        });
        $("clientLogAppSelect").style.display = state.client.logTab === "activity" ? "" : "none";
        $("clientLogSourceSelect").style.display = state.client.logTab === "activity" ? "" : "none";
        $("clientLogRcodeSelect").style.display = state.client.logTab === "dns" ? "" : "none";
        $("clientLogAppSelect").value = state.client.appId;
      }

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
          if (state.clientTimelineChart) state.clientTimelineChart.setSelected(null);
          loadClientLogs();
          $("clientLogSection").scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });

      $("clientLogTabs").addEventListener("click", function (e) {
        var chip = e.target.closest("[data-clienttab]");
        if (!chip) return;
        state.client.logTab = chip.getAttribute("data-clienttab");
        state.client.offset = 0;
        syncClientLogControls();
        loadClientLogs();
      });

      $("clientLogSearch").addEventListener("input", function (e) { state.client.search = e.target.value; state.client.offset = 0; loadClientLogs(); });
      $("clientLogAppSelect").addEventListener("change", function (e) { state.client.appId = e.target.value; state.client.offset = 0; loadClientLogs(); });
      $("clientLogSourceSelect").addEventListener("change", function (e) { state.client.source = e.target.value; state.client.offset = 0; loadClientLogs(); });
      $("clientLogRcodeSelect").addEventListener("change", function (e) { state.client.rcode = e.target.value; state.client.offset = 0; loadClientLogs(); });
      $("clientLogPrevBtn").addEventListener("click", function () { state.client.offset = Math.max(0, state.client.offset - 50); loadClientLogs(); });
      $("clientLogNextBtn").addEventListener("click", function () { state.client.offset += 50; loadClientLogs(); });
    } catch (err) {
      console.error("openDeviceDetailPage fout:", err);
    }
  }

  /* ---- Tab 4: Interactive Network Map & WAN / Double NAT ---- */
  async function loadTopologyPage() {
    try {
      var [topo, devData, contData, health] = await Promise.all([
        api("/api/topology"),
        api("/api/devices"),
        api("/api/containers"),
        api("/api/health-metrics?window=86400"),
      ]);
      var devs = devData.devices || [];
      var conts = contData.containers || [];
      state.topoCanvas.render(topo, devs, conts);

      var lanDevs = devs.filter(function (d) { return d.subnet_zone === "inner_lan"; });
      var modDevs = devs.filter(function (d) { return d.subnet_zone === "outer_nat"; });
      var lanOnline = lanDevs.filter(function (d) { return d.status === "online"; }).length;
      var modOnline = modDevs.filter(function (d) { return d.status === "online"; }).length;
      var dkRx = conts.reduce(function (a, c) { return a + (c.rx_bps || 0); }, 0);
      var dkTx = conts.reduce(function (a, c) { return a + (c.tx_bps || 0); }, 0);

      var natLabel = topo.nat_mode === "double_nat" ? "Double NAT" : topo.nat_mode === "cgnat" ? "CGNAT" : topo.nat_mode === "single_nat" ? "Enkele NAT" : "Onbekend";
      $("topoSummaryKpi").innerHTML = [
        ["NAT & Publiek IP", natLabel, topo.public_ip || t("unavailable")],
        ["Lokaal LAN", lanOnline + " / " + lanDevs.length + " online", topo.local_subnet || "192.168.50.0/24"],
        ["Modem NAT", modOnline + " / " + modDevs.length + " online", topo.upstream_subnet || "192.168.178.0/24"],
        ["Docker / Pterodactyl", conts.length + " containers", "↓ " + fmtBps(dkRx) + " / ↑ " + fmtBps(dkTx)],
        ["WAN Uptime (24u)", health.uptime_pct !== null && health.uptime_pct !== undefined ? health.uptime_pct + "%" : t("unavailable"), "Gem: " + (health.avg_latency_ms !== null && health.avg_latency_ms !== undefined ? health.avg_latency_ms + " ms" : "-") + " • Verlies: " + (health.avg_loss_pct !== null && health.avg_loss_pct !== undefined ? health.avg_loss_pct + "%" : "-")],
      ].map(function (k) {
        return '<div class="kpi-card"><div class="kpi-label">' + esc(k[0]) + '</div><div class="kpi-value num" style="font-size:17px;">' + esc(k[1]) + '</div><div class="kpi-sub mono">' + esc(k[2]) + "</div></div>";
      }).join("");

      // Visual Hop Flow Cards
      var hops = topo.hops || [];
      var hopCards = hops.map(function (h, idx) {
        var lat = h.latency_ms;
        var cls = !h.reachable ? "hop-err" : (lat !== null && lat > 40 ? "hop-warn" : "hop-ok");
        return (
          (idx > 0 ? '<div class="hop-arrow">→</div>' : "") +
          '<div class="hop-card ' + cls + '">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">' +
          '<strong>' + esc(h.title) + "</strong>" +
          '<span class="dot ' + (h.reachable ? "ok" : "err") + '"></span>' +
          "</div>" +
          '<div class="mono" style="margin-top:3px;">' + esc(h.ip || "-") + "</div>" +
          '<div class="kpi-sub" style="margin-top:3px;">' +
          (h.zone ? zoneBadge(h.zone, h.subnet || h.zone) + " " : "") +
          '<span class="num">' + (lat !== null && lat !== undefined ? esc(lat) + " ms" : "Onbereikbaar") + "</span>" +
          "</div></div>"
        );
      }).join("");

      var warnHtml = topo.nat_mode === "double_nat"
        ? '<div class="alert-card alert-warning" style="margin-top:10px;margin-bottom:0;"><strong>Double NAT gedetecteerd</strong><div class="kpi-sub" style="margin-top:4px;color:var(--text-muted);">Je router (' +
          esc(topo.inner_gateway) + ") zit achter het ISP-modem (" + esc(topo.outer_gateway) + "). Voor normaal internetten en NetScope werkt dit prima; voor inkomende game-server poorten zet je poorten door op zowel het modem als de router naar <span class='mono'>" +
          esc(topo.host_ip || "je server") + "</span>.</div></div>"
        : "";
      $("doubleNatExplain").innerHTML = '<div class="hop-flow">' + (hopCards || '<div class="kpi-sub">Geen hops gemeten.</div>') + "</div>" + warnHtml;

      var spd = topo.speedtest;
      var speedStr = spd && spd.error
        ? "Fout: " + spd.error
        : (spd && spd.download_mbps
          ? "↓ " + spd.download_mbps + " / ↑ " + (spd.upload_mbps || "-") + " Mbps" + (spd.ts ? " (" + timeAgo(spd.ts) + ")" : "")
          : t("unavailable") + " (klik Test)");

      var wanCells = [
        ["Publiek IP", topo.public_ip || t("unavailable")],
        ["ISP / ASN", (topo.isp || t("unavailable")) + (topo.asn ? " (" + topo.asn + ")" : "")],
        ["Host IP / Interfaces", (topo.host_ip || "-") + " (" + [topo.interface_1, topo.interface_2].filter(Boolean).join(", ") + ")"],
        ["Lokaal Subnet", topo.local_subnet || t("unavailable")],
        ["Modem Subnet", topo.upstream_subnet || t("unavailable")],
        ["Docker Subnet", topo.docker_subnet || t("unavailable")],
        ["IPv4 / IPv6", (topo.ipv4_status || "-") + " / " + (topo.ipv6_status || "-")],
        ["MTU", topo.mtu ? topo.mtu + " bytes" : t("unavailable")],
        ["DNS Servers", (topo.dns_servers || []).join(", ") || t("unavailable")],
        ["VPN Interfaces", (topo.vpn_interfaces || []).length ? topo.vpn_interfaces.join(", ") : "Geen actief"],
        ["Snelheidstest", speedStr],
        ["Bijgewerkt", fmtShortDateTime(topo.updated_at)],
      ];
      $("wanMetaGrid").innerHTML = wanCells.map(function (c) {
        return '<div class="meta-cell"><div class="meta-k">' + esc(c[0]) + '</div><div class="meta-v mono">' + esc(c[1]) + "</div></div>";
      }).join("");

      $("topoHealthSub").textContent =
        "Gem: " + (health.avg_latency_ms !== null && health.avg_latency_ms !== undefined ? health.avg_latency_ms + "ms" : "-") +
        " • Min/Max: " + (health.min_latency_ms !== null && health.min_latency_ms !== undefined ? health.min_latency_ms : "-") +
        "/" + (health.max_latency_ms !== null && health.max_latency_ms !== undefined ? health.max_latency_ms + "ms" : "-") +
        " • Gateway gem: " + (health.avg_gateway_ms !== null && health.avg_gateway_ms !== undefined ? health.avg_gateway_ms + "ms" : "-") +
        " • DNS gem: " + (health.avg_dns_ms !== null && health.avg_dns_ms !== undefined ? health.avg_dns_ms + "ms" : "-");
      state.topoHealthChart.setData(health.history || []);
    } catch (err) {
      console.error("loadTopologyPage fout:", err);
    }
  }

  /* ---- Tab 5: DNS Analytics ---- */
  function renderDnsFilterChips() {
    var chips = [];
    if (state.dnsDeviceIp !== "all") {
      chips.push('<button type="button" class="filter-chip-active" id="clearDnsDevChip">Apparaat: ' + esc(state.dnsDeviceIp) + " ✕</button>");
    }
    if (state.dnsQtype !== "all") {
      chips.push('<button type="button" class="filter-chip-active" id="clearDnsQtypeChip">Type: ' + esc(state.dnsQtype) + " ✕</button>");
    }
    if (state.dnsRcode !== "all") {
      chips.push('<button type="button" class="filter-chip-active" id="clearDnsRcodeChip">Status: ' + esc(state.dnsRcode) + " ✕</button>");
    }
    if (state.dnsBucketStart !== null && state.dnsBucketEnd !== null) {
      chips.push('<button type="button" class="filter-chip-active" id="clearDnsBucketChip">🕒 ' + esc(fmtSessionRange(state.dnsBucketStart, state.dnsBucketEnd)) + " ✕</button>");
    }
    $("dnsActiveFilterChips").innerHTML = chips.join(" ");
    if ($("clearDnsDevChip")) $("clearDnsDevChip").addEventListener("click", function () { state.dnsDeviceIp = "all"; state.dnsOffset = 0; loadDnsAnalytics(); });
    if ($("clearDnsQtypeChip")) $("clearDnsQtypeChip").addEventListener("click", function () { state.dnsQtype = "all"; $("dnsQtypeSelect").value = "all"; state.dnsOffset = 0; loadDnsAnalytics(); });
    if ($("clearDnsRcodeChip")) $("clearDnsRcodeChip").addEventListener("click", function () { state.dnsRcode = "all"; $("dnsRcodeSelect").value = "all"; state.dnsOffset = 0; loadDnsAnalytics(); });
    if ($("clearDnsBucketChip")) $("clearDnsBucketChip").addEventListener("click", function () { state.dnsBucketStart = null; state.dnsBucketEnd = null; state.dnsOffset = 0; loadDnsAnalytics(); });
  }

  async function loadDnsAnalytics() {
    renderDnsFilterChips();
    try {
      var url =
        "/api/dns/analytics?window=" + state.dnsWindow +
        "&device_ip=" + encodeURIComponent(state.dnsDeviceIp) +
        "&qtype=" + encodeURIComponent(state.dnsQtype) +
        "&rcode=" + encodeURIComponent(state.dnsRcode) +
        "&search=" + encodeURIComponent(state.dnsSearch) +
        "&limit=50&offset=" + state.dnsOffset;
      if (state.dnsBucketStart !== null && state.dnsBucketEnd !== null) {
        url += "&bucket_start=" + state.dnsBucketStart + "&bucket_end=" + state.dnsBucketEnd;
      }
      var data = await api(url);
      var s = data.summary || {};
      var dst = data.dns_status || {};

      $("dnsForwarderLivePill").innerHTML =
        '<span class="dot ' + (dst.running ? "ok" : "warn") + '"></span>' +
        (dst.running ? esc(dst.bind_ip) + ":" + esc(dst.port) + " • " + esc(s.queries_per_min || 0) + " q/min" : "DNS Monitor standby");

      var kpis = [
        ["Totaal Queries", String(s.total_queries || 0), (s.unique_domains || 0) + " domeinen • " + (s.unique_clients || 0) + " apparaten"],
        ["Gem. Responstijd", s.avg_response_ms !== null && s.avg_response_ms !== undefined ? s.avg_response_ms + " ms" : t("unavailable"), (s.queries_per_min || 0) + " queries/min"],
        ["Cache Hit Ratio", s.cache_hit_pct !== null && s.cache_hit_pct !== undefined ? s.cache_hit_pct + "%" : t("unavailable"), (s.cache_hits || 0) + " uit cache"],
        ["NXDOMAIN", String(s.nxdomain_count || 0), "Niet bestaande domeinen"],
        ["Fouten (SERVFAIL)", String(s.error_count || 0), "Echte serverfouten"],
        ["Geblokkeerd", String(s.blocked_count || 0), "AdGuard / Filter"],
      ];
      $("dnsKpiGrid").innerHTML = kpis.map(function (k) {
        return '<div class="kpi-card"><div class="kpi-label">' + esc(k[0]) + '</div><div class="kpi-value num" style="font-size:18px;">' + esc(k[1]) + '</div><div class="kpi-sub">' + esc(k[2]) + "</div></div>";
      }).join("");

      state.dnsTimelineChart.setData(data.timeline || [], {
        mode: "dns",
        selectedStart: state.dnsBucketStart,
      });

      Charts.renderHorizontalBars($("dnsTopDomains"), (data.top_domains || []).slice(0, 12).map(function (d) {
        return {
          label: d.domain,
          sublabel: (d.avg_ms !== null && d.avg_ms !== undefined ? d.avg_ms + " ms" : "") + (d.nx_cnt ? " • " + d.nx_cnt + " NX" : ""),
          iconHtml: Icons.getAppIcon(d.app_id, d.app_name, d.color),
          value: d.cnt || 0,
          valueText: String(d.cnt || 0),
          color: d.color || "var(--accent)",
        };
      }), {
        emptyText: t("noData"),
        onClick: function (item) {
          state.dnsSearch = item.label;
          $("dnsSearchInput").value = item.label;
          state.dnsOffset = 0;
          loadDnsAnalytics();
        },
      });

      $("dnsTopClients").innerHTML = (data.top_clients || []).length
        ? data.top_clients.slice(0, 10).map(function (c) {
            var activeCls = state.dnsDeviceIp === c.ip ? "background:var(--accent-soft);border-radius:6px;padding:5px 6px;" : "padding:5px 0;";
            return (
              '<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--border);cursor:pointer;' + activeCls + '" data-dns-client="' + esc(c.ip) + '">' +
              '<span><strong>' + esc(c.display_name) + "</strong> <span class='mono kpi-sub'>" + esc(c.ip) + "</span>" +
              (c.avg_ms !== null && c.avg_ms !== undefined ? " <span class='kpi-sub'>(" + esc(Math.round(c.avg_ms)) + "ms)</span>" : "") + "</span>" +
              '<span class="num"><strong>' + esc(c.cnt) + "</strong>" + (c.failed_cnt ? ' <span style="color:var(--amber);">(' + c.failed_cnt + " err)</span>" : "") + "</span>" +
              "</div>"
            );
          }).join("")
        : '<div class="kpi-sub">' + esc(t("noData")) + "</div>";

      $("dnsQtypePills").innerHTML = (data.qtypes || []).map(function (q) {
        var act = state.dnsQtype === q.qtype ? " active" : "";
        return '<button type="button" class="chip' + act + '" data-dns-qtype="' + esc(q.qtype) + '"><strong>' + esc(q.qtype) + "</strong> " + esc(q.cnt) + "</button>";
      }).join("");

      Charts.renderHorizontalBars($("dnsTopFailed"), (data.top_failed_domains || []).slice(0, 8).map(function (d) {
        return {
          label: d.domain,
          sublabel: d.rcode + " • " + (d.client_count || 1) + " dev",
          value: d.cnt || 0,
          valueText: String(d.cnt || 0),
          color: d.rcode === "NXDOMAIN" ? "var(--amber)" : "var(--rose)",
        };
      }), {
        emptyText: "Geen mislukte DNS-queries in dit tijdvak.",
        onClick: function (item) {
          state.dnsSearch = item.label;
          $("dnsSearchInput").value = item.label;
          state.dnsOffset = 0;
          loadDnsAnalytics();
        },
      });

      var ups = data.upstream_stats || [];
      $("dnsUpstreamStats").innerHTML =
        '<div class="kpi-label" style="margin-bottom:6px;">Upstream DNS Servers</div>' +
        (ups.length
          ? ups.map(function (u) {
              return (
                '<div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid var(--border);font-size:12px;">' +
                '<span class="mono"><strong>' + esc(u.dns_server || "cache") + "</strong></span>" +
                '<span class="num kpi-sub"><strong>' + esc(u.cnt) + "</strong>q" +
                (u.avg_ms !== null && u.avg_ms !== undefined ? " • " + esc(u.avg_ms) + "ms" : "") +
                (u.cache_hits ? " • " + esc(u.cache_hits) + " cache" : "") +
                (u.failed_cnt ? ' • <span style="color:var(--amber);">' + esc(u.failed_cnt) + " err</span>" : "") + "</span>" +
                "</div>"
              );
            }).join("")
          : '<div class="kpi-sub">Geen upstream data.</div>');

      var queries = data.queries || [];
      $("dnsTableBody").innerHTML = queries.length
        ? queries.map(function (q) {
            var stCls = q.rcode === "NOERROR" ? "st-online" : q.rcode === "NXDOMAIN" ? "st-recently_disconnected" : "st-offline";
            return (
              "<tr>" +
              '<td class="mono num" style="white-space:nowrap;">' + fmtShortDateTime(q.ts) + "</td>" +
              '<td style="cursor:pointer;" data-device-ip="' + esc(q.client_ip) + '"><strong>' + esc(q.device_name || q.client_ip) + "</strong></td>" +
              '<td class="mono cell-trunc" title="' + esc(q.domain) + '"><span class="app-icon-sm" style="margin-right:5px;">' + Icons.getAppIcon(q.app_id, q.app_name, q.color) + "</span>" + esc(q.domain) + "</td>" +
              '<td class="mono">' + esc(q.qtype) + "</td>" +
              '<td class="mono col-hide-sm">' + esc(q.dns_server || "-") + (q.cached ? ' <span class="pill" style="padding:0 5px;font-size:10px;">cache</span>' : "") + "</td>" +
              '<td class="mono col-hide-sm cell-trunc" title="' + esc(q.response_summary || "") + '">' + esc(q.response_summary || "-") + "</td>" +
              '<td class="num">' + (q.response_ms !== null && q.response_ms !== undefined ? esc(q.response_ms) + " ms" : "-") + "</td>" +
              '<td><span class="status-badge ' + stCls + '">' + esc(q.rcode) + "</span></td>" +
              "</tr>"
            );
          }).join("")
        : '<tr><td colspan="8" class="empty-state">' + esc(t("noData")) + "</td></tr>";

      var totalF = data.total_filtered || 0;
      $("dnsPageInfo").textContent = totalF
        ? (state.dnsOffset + 1) + "–" + Math.min(totalF, state.dnsOffset + queries.length) + " van " + totalF + " queries"
        : "0 resultaten";
      $("dnsPrevBtn").disabled = state.dnsOffset <= 0;
      $("dnsNextBtn").disabled = (state.dnsOffset + queries.length) >= totalF;
    } catch (err) {
      console.error("loadDnsAnalytics fout:", err);
    }
  }

  /* ---- Tab 6: Live Activity & History ---- */
  function renderActivityRow(ev) {
    var target = ev.domain
      ? esc(ev.domain) + (ev.dst_ip ? ' <span class="kpi-sub mono">(' + esc(ev.dst_ip) + ")</span>" : "")
      : esc(ev.dst_ip || "-");
    return (
      "<tr>" +
      '<td class="mono num" style="white-space:nowrap;">' + fmtTimeFull(ev.ts) + "</td>" +
      '<td><div style="display:flex;align-items:center;gap:8px;cursor:pointer;" data-app-id="' + esc(ev.app_id) + '">' +
      '<span class="app-icon-sm">' + Icons.getAppIcon(ev.app_id, ev.app_name, ev.color) + "</span>" +
      "<strong>" + esc(ev.app_name) + '</strong> <span class="kpi-sub col-hide-sm">' + esc(ev.category || "") + "</span></div></td>" +
      '<td><span style="cursor:pointer;font-weight:600;" data-device-ip="' + esc(ev.src_ip) + '">' + esc(ev.device_name || ev.src_ip) + "</span> " + zoneBadge(ev.subnet_zone, ev.subnet_label) + "</td>" +
      '<td class="mono cell-trunc" title="' + esc(ev.domain || ev.dst_ip || "") + '">' + target + "</td>" +
      '<td class="num col-hide-sm">' + (ev.direction === "in" ? "↓ " : "↑ ") + fmtBytes(ev.bytes || 0) + "</td>" +
      '<td class="mono col-hide-sm">' + esc(ev.proto || "-") + (ev.dst_port ? ":" + esc(ev.dst_port) : "") + "</td>" +
      '<td><span class="pill" style="padding:2px 8px;">' + esc(ev.source) + "</span></td>" +
      "</tr>"
    );
  }

  async function loadActivity() {
    try {
      var url =
        "/api/activity?limit=150&hide_noise=" + state.hideNoise +
        "&source=" + encodeURIComponent(state.actSource) +
        "&direction=" + encodeURIComponent(state.actDirection) +
        "&search=" + encodeURIComponent(state.actSearch);
      var data = await api(url);
      var events = data.events || [];
      var sum = data.summary || {};
      var bs = sum.by_source || {};

      $("actSummaryKpi").innerHTML = [
        ["Events / min (15m)", String(sum.events_per_min || 0), (sum.total_events || 0) + " events in 15m"],
        ["Actieve Apparaten", String(sum.active_devices || 0), "Laatste 15 min"],
        ["Actieve Apps", String(sum.active_apps || 0), "Laatste 15 min"],
        ["Volume (15m)", fmtBytes(sum.total_bytes || 0), "Gemeten verkeer"],
        ["Bronnen (15m)", "DNS " + (bs.dns || 0) + " • Sniff " + (bs.sniffer || 0), bs.adguard ? "AdGuard: " + bs.adguard : "Realtime stream"],
      ].map(function (k) {
        return '<div class="kpi-card"><div class="kpi-label">' + esc(k[0]) + '</div><div class="kpi-value num" style="font-size:17px;">' + esc(k[1]) + '</div><div class="kpi-sub">' + esc(k[2]) + "</div></div>";
      }).join("");

      $("activityTableBody").innerHTML = events.length
        ? events.map(renderActivityRow).join("")
        : '<tr><td colspan="7" class="empty-state">' + esc(t("noData")) + "</td></tr>";
    } catch (err) {
      console.error("loadActivity fout:", err);
    }
  }

  async function loadHistory() {
    try {
      var url =
        "/api/history?window=" + state.histWindow +
        "&event_type=" + encodeURIComponent(state.histEventType) +
        "&search=" + encodeURIComponent(state.histSearch);
      var data = await api(url);
      var sum = data.summary || {};
      var off = data.recently_offline || [];
      var today = data.seen_today || [];
      var sess = data.sessions || [];

      $("actSummaryKpi").innerHTML = [
        ["Recent Verbroken", String(sum.recently_disconnected_count || 0), "Laatste 5–20 min"],
        ["Offline Apparaten", String(sum.offline_count || 0), "Totaal in historie"],
        ["Vandaag Gezien", String(sum.seen_today_count || today.length), "Unieke apparaten"],
        ["Statusgebeurtenissen", String(sum.session_events_count || sess.length), "In geselecteerd tijdvak"],
        ["Tijdvak", $("histWindowSelect").options[$("histWindowSelect").selectedIndex].text, "Historisch venster"],
      ].map(function (k) {
        return '<div class="kpi-card"><div class="kpi-label">' + esc(k[0]) + '</div><div class="kpi-value num" style="font-size:17px;">' + esc(k[1]) + '</div><div class="kpi-sub">' + esc(k[2]) + "</div></div>";
      }).join("");

      $("histOfflineCount").textContent = off.length + " apparaten";
      $("histOfflineList").innerHTML = off.length
        ? off.map(function (d) {
            return (
              '<div class="device-row" data-device-ip="' + esc(d.ip) + '">' +
              '<div class="device-left">' +
              '<div class="device-icon-wrap">' + Icons.getDeviceIcon(d.device_type) + "</div>" +
              "<div><strong>" + esc(d.display_name) + "</strong> " + zoneBadge(d.subnet_zone, d.subnet_label) +
              "<div class='kpi-sub mono'>" + esc(d.ip) + (d.vendor ? " • " + esc(d.vendor) : "") + "</div>" +
              "<div class='kpi-sub'>Laatst: " + fmtShortDateTime(d.last_seen) + " • Online: " + fmtDuration(d.online_seconds) + "</div></div></div>" +
              statusBadge(d.status) +
              "</div>"
            );
          }).join("")
        : '<div class="kpi-sub">Geen apparaten recent verbroken of offline.</div>';

      $("histTodayCount").textContent = today.length + " apparaten";
      $("histTodayList").innerHTML = today.length
        ? today.slice(0, 30).map(function (d) {
            return (
              '<div class="device-row" data-device-ip="' + esc(d.ip) + '">' +
              '<div class="device-left">' +
              '<div class="device-icon-wrap">' + Icons.getDeviceIcon(d.device_type) + "</div>" +
              "<div><strong>" + esc(d.display_name) + "</strong> " + zoneBadge(d.subnet_zone, d.subnet_label) +
              "<div class='kpi-sub mono'>" + esc(d.ip) + (d.vendor ? " • " + esc(d.vendor) : "") + "</div>" +
              "<div class='kpi-sub num'>Online: " + fmtDuration(d.online_seconds) + " • ↓ " + fmtBytes(d.bytes_in || 0) + " / ↑ " + fmtBytes(d.bytes_out || 0) + "</div></div></div>" +
              statusBadge(d.status) +
              "</div>"
            );
          }).join("")
        : '<div class="kpi-sub">Geen apparaten vandaag gezien.</div>';

      $("histSessCount").textContent = sess.length + " events";
      $("histSessionsBody").innerHTML = sess.length
        ? sess.map(function (s) {
            return "<tr><td class='mono num' style='white-space:nowrap;'>" + fmtShortDateTime(s.ts) + "</td><td style='cursor:pointer;' data-device-ip='" + esc(s.ip) + "'><strong>" + esc(s.device_name) + "</strong> " + zoneBadge(s.subnet_zone, s.subnet_label) + "</td><td><strong>" + esc(s.event_type) + "</strong></td><td class='kpi-sub col-hide-sm'>" + esc(s.details) + "</td></tr>";
          }).join("")
        : '<tr><td colspan="4" class="empty-state">Geen verbindingsgebeurtenissen.</td></tr>';
    } catch (err) {
      console.error("loadHistory fout:", err);
    }
  }

  /* ---- Tab 7: Security & Alerts ---- */
  function renderEvidencePills(ev) {
    if (!ev || typeof ev !== "object") return "";
    var pills = [];
    if (ev.old_mac && ev.new_mac) {
      pills.push('<span class="evidence-pill mono">MAC: ' + esc(ev.old_mac) + " → " + esc(ev.new_mac) + "</span>");
    }
    if (ev.count_5m) pills.push('<span class="evidence-pill num">NXDOMAIN 5m: ' + esc(ev.count_5m) + "</span>");
    if (ev.unique_ports_60s) pills.push('<span class="evidence-pill num">Poorten/60s: ' + esc(ev.unique_ports_60s) + "</span>");
    if (ev.current_bps && ev.avg_bps) {
      pills.push('<span class="evidence-pill num">' + fmtBps(ev.current_bps) + " vs gem " + fmtBps(ev.avg_bps) + "</span>");
    }
    if (ev.consecutive_failures) pills.push('<span class="evidence-pill num">Mislukte checks: ' + esc(ev.consecutive_failures) + "</span>");
    if (Array.isArray(ev.sample_ports) && ev.sample_ports.length) {
      pills.push('<span class="evidence-pill mono">Poorten: ' + esc(ev.sample_ports.slice(0, 8).join(", ")) + "</span>");
    }
    if (Array.isArray(ev.sample_domains) && ev.sample_domains.length) {
      ev.sample_domains.slice(0, 4).forEach(function (dom) {
        pills.push('<button type="button" class="evidence-pill mono" style="cursor:pointer;" data-goto-dns-domain="' + esc(dom) + '">🔍 ' + esc(dom) + "</button>");
      });
    }
    return pills.length ? '<div class="evidence-pills">' + pills.join("") + "</div>" : "";
  }

  async function loadAlerts() {
    try {
      var url =
        "/api/alerts?status=" + encodeURIComponent(state.alertStatus) +
        "&severity=" + encodeURIComponent(state.alertSeverity) +
        "&category=" + encodeURIComponent(state.alertCategory) +
        "&search=" + encodeURIComponent(state.alertSearch) +
        "&limit=150";
      var [data, health] = await Promise.all([
        api(url),
        api("/api/health-metrics?window=" + state.secHealthWindow),
      ]);
      var items = data.alerts || [];
      var counts = data.counts || { total: 0, critical: 0, warning: 0, info: 0 };
      var sum = data.summary || {};
      var bySt = sum.by_status || {};
      var rules = data.rules || [];

      var badge = $("sidebarAlertBadge");
      if (counts.total > 0) {
        badge.style.display = "inline-block";
        badge.textContent = String(counts.total);
      } else {
        badge.style.display = "none";
      }

      $("secKpiGrid").innerHTML = [
        ["Kritiek (Open)", String(counts.critical || 0), "Klik om te filteren", "critical", "sev"],
        ["Waarschuwing (Open)", String(counts.warning || 0), "Klik om te filteren", "warning", "sev"],
        ["Informatie (Open)", String(counts.info || 0), "Klik om te filteren", "info", "sev"],
        ["Openstaand", String(bySt.open || 0), (bySt.acknowledged || 0) + " bevestigd", "open", "st"],
        ["Opgelost", String(bySt.resolved || 0), (bySt.dismissed || 0) + " genegeerd", "resolved", "st"],
        ["WAN Uptime", health.uptime_pct !== null && health.uptime_pct !== undefined ? health.uptime_pct + "%" : t("unavailable"), (health.interruption_count || 0) + " uitval • Gem " + (health.avg_latency_ms !== null && health.avg_latency_ms !== undefined ? health.avg_latency_ms + "ms" : "-"), "", ""],
      ].map(function (k) {
        var attr = k[4] === "sev" ? ' style="cursor:pointer;" data-sec-kpi-sev="' + k[3] + '"' : (k[4] === "st" ? ' style="cursor:pointer;" data-sec-kpi-st="' + k[3] + '"' : "");
        return '<div class="kpi-card"' + attr + '><div class="kpi-label">' + esc(k[0]) + '</div><div class="kpi-value num" style="font-size:18px;">' + esc(k[1]) + '</div><div class="kpi-sub">' + esc(k[2]) + "</div></div>";
      }).join("");

      $("alertsList").innerHTML = items.length
        ? items.map(function (a) {
            return (
              '<div class="alert-card alert-' + esc(a.severity) + '" style="margin-bottom:0;">' +
              '<div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center;">' +
              '<div><span class="status-badge sev-' + esc(a.severity) + '">' + esc(a.severity.toUpperCase()) + "</span> " +
              '<span class="pill" style="padding:1px 7px;font-size:10.5px;">' + esc(a.category || "algemeen") + "</span> " +
              '<span class="pill" style="padding:1px 7px;font-size:10.5px;">' + (a.is_confirmed ? "Bevestigd" : "Patroon") + "</span> " +
              '<span class="pill" style="padding:1px 7px;font-size:10.5px;">' + esc(a.status) + "</span></div>" +
              '<span class="mono kpi-sub">' + fmtShortDateTime(a.ts) + "</span>" +
              "</div>" +
              '<div style="font-weight:700;margin-top:6px;">' + esc(a.title) + "</div>" +
              '<p style="margin:4px 0 6px;color:var(--text-muted);font-size:12.5px;">' + esc(a.description) + "</p>" +
              renderEvidencePills(a.evidence) +
              (a.suggested_action ? '<div class="kpi-sub" style="margin:6px 0 8px;"><strong>Actie:</strong> ' + esc(a.suggested_action) + "</div>" : "") +
              '<div class="controls" style="margin-top:6px;">' +
              (a.status === "open" ? '<button type="button" class="btn btn-sm" data-alert-id="' + a.id + '" data-alert-st="acknowledged">Bevestigen</button>' : "") +
              (a.status !== "resolved" ? '<button type="button" class="btn btn-sm" data-alert-id="' + a.id + '" data-alert-st="resolved">Oplossen</button>' : "") +
              (a.status !== "dismissed" ? '<button type="button" class="btn btn-sm" data-alert-id="' + a.id + '" data-alert-st="dismissed">Negeren</button>' : "") +
              (a.device_ip ? '<button type="button" class="btn btn-sm" data-device-ip="' + esc(a.device_ip) + '">' + esc(a.device_name || a.device_ip) + "</button>" : "") +
              '<button type="button" class="btn btn-sm" data-goto-act="' + esc(a.device_ip || "") + '">Activiteit</button>' +
              "</div></div>"
            );
          }).join("")
        : '<div class="empty-state">Geen meldingen voor deze filterselectie.</div>';

      // Health chart & active rules
      $("secHealthSub").textContent =
        "Gem: " + (health.avg_latency_ms !== null && health.avg_latency_ms !== undefined ? health.avg_latency_ms + "ms" : "-") +
        " • Piek: " + (health.max_latency_ms !== null && health.max_latency_ms !== undefined ? health.max_latency_ms + "ms" : "-") +
        " • Uitvallen: " + esc(health.interruption_count || 0);
      state.secHealthChart.setData(health.history || []);

      var baselineReady = rules.length ? rules[0].baseline_ready : false;
      $("secBaselineBadge").textContent = baselineReady ? "Baseline actief" : "Baseline wordt opgebouwd";
      $("secRulesList").innerHTML = rules.map(function (r) {
        return (
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--border);font-size:12px;">' +
          '<div><span class="dot ' + (r.enabled ? "ok" : "warn") + '" style="margin-right:6px;"></span><strong>' + esc(r.id) + '</strong> <span class="kpi-sub">(' + esc(r.category) + ")</span>" +
          '<div class="kpi-sub">' + esc(r.threshold) + "</div></div>" +
          '<span class="status-badge sev-' + esc(r.severity) + '">' + esc(r.severity) + "</span>" +
          "</div>"
        );
      }).join("");
    } catch (err) {
      console.error("loadAlerts fout:", err);
    }
  }

  /* ---- Tab 8: Pterodactyl & System Monitoring ---- */
  function renderContainersTable() {
    var list = (state.contCache || []).slice();
    if (state.contFilter === "ptero") list = list.filter(function (c) { return c.is_pterodactyl; });
    else if (state.contFilter === "other") list = list.filter(function (c) { return !c.is_pterodactyl; });
    if (state.contSearch) {
      var q = state.contSearch.toLowerCase().trim();
      list = list.filter(function (c) {
        return (c.name || "").toLowerCase().indexOf(q) !== -1 ||
          (c.image || "").toLowerCase().indexOf(q) !== -1 ||
          (c.ip || "").toLowerCase().indexOf(q) !== -1 ||
          ((c.ports || []).join(" ").toLowerCase().indexOf(q) !== -1);
      });
    }

    $("containersTableBody").innerHTML = list.length
      ? list.map(function (c) {
          var portsHtml = (c.ports || []).length
            ? '<div style="margin-top:3px;">' + c.ports.slice(0, 4).map(function (p) { return '<span class="pill mono" style="padding:0 6px;font-size:10px;">' + esc(p) + "</span>"; }).join(" ") + "</div>"
            : "";
          var ipCell = c.ip
            ? '<button type="button" class="breadcrumb-link mono" data-device-ip="' + esc(c.ip) + '">' + esc(c.ip) + "</button>"
            : '<span class="kpi-sub">-</span>';
          var cpuPct = c.cpu_pct !== null && c.cpu_pct !== undefined ? Number(c.cpu_pct) : null;
          var memPct = c.mem_pct !== null && c.mem_pct !== undefined ? Number(c.mem_pct) : null;
          return (
            "<tr>" +
            "<td><strong>" + esc(c.name) + "</strong>" + (c.is_pterodactyl ? ' <span class="zone-badge zone-docker">Pterodactyl</span>' : "") + '<div class="kpi-sub">' + esc(c.status) + "</div></td>" +
            "<td>" + ipCell + "</td>" +
            '<td class="mono col-hide-sm"><div class="cell-trunc" title="' + esc(c.image) + '">' + esc(c.image) + "</div>" + portsHtml + "</td>" +
            '<td class="num" style="min-width:85px;"><div>' + (cpuPct !== null ? cpuPct.toFixed(1) + "%" : "-") + "</div>" + (cpuPct !== null ? gaugeBar(Math.min(100, cpuPct)) : "") + "</td>" +
            '<td class="num" style="min-width:115px;"><div>' + esc(c.mem_mb || 0) + " MB" + (c.mem_limit_mb ? ' <span class="kpi-sub">/ ' + Math.round(c.mem_limit_mb) + " MB</span>" : "") + "</div>" + (memPct !== null ? gaugeBar(memPct) : "") + "</td>" +
            '<td class="num">↓ ' + fmtBps(c.rx_bps) + "<br><span class='kpi-sub'>↑ " + fmtBps(c.tx_bps) + "</span></td>" +
            '<td class="num col-hide-sm"><div>' + fmtBytes(c.rx_bytes) + " / " + fmtBytes(c.tx_bytes) + '</div><div class="kpi-sub">' + (c.pids ? esc(c.pids) + " PIDs" : "") + "</div></td>" +
            "</tr>"
          );
        }).join("")
      : '<tr><td colspan="7" class="empty-state">Geen containers gevonden voor dit filter.</td></tr>';
  }

  async function loadPteroBandwidth() {
    try {
      var data = await api("/api/bandwidth?interface=" + encodeURIComponent(state.pteroBwIface) + "&window=3600");
      var sum = data.summary || {};
      $("pteroBwSub").textContent = "Gem: ↓ " + fmtBps(sum.avg_rx_bps || 0) + " / ↑ " + fmtBps(sum.avg_tx_bps || 0) + " • Piek: ↓ " + fmtBps(sum.peak_rx_bps || 0);
      state.pteroBwChart.setData(data.samples || [], sum, state.pteroBwIface);
    } catch (err) {
      console.error("loadPteroBandwidth fout:", err);
    }
  }

  async function loadPterodactylAndSystem() {
    try {
      var [sys, contData] = await Promise.all([api("/api/system"), api("/api/containers")]);
      var mem = sys.memory || {};
      var disk = sys.disk || {};
      var sc = sys.scanner || {};
      var hist = sys.history || [];

      $("sysHealthText").textContent = "API: " + (sys.api_health || "ok").toUpperCase() + " • Service uptime: " + fmtDuration(sys.uptime_seconds || 0);
      $("sysHostIdentity").textContent =
        [sys.hostname, sys.os_name, sys.kernel ? "kernel " + sys.kernel : "", sys.arch].filter(Boolean).join(" • ") || "Host-informatie";

      var loadStr = Array.isArray(sys.loadavg) && sys.loadavg.length >= 3
        ? "Load: " + sys.loadavg.map(function (v) { return Number(v).toFixed(2); }).join(" / ")
        : (sys.cpu_cores ? sys.cpu_cores + " cores" : "");
      var tempStr = sys.cpu_temp_c !== null && sys.cpu_temp_c !== undefined ? " • " + sys.cpu_temp_c + "°C" : "";
      var cpuSpark = Charts.renderSparkline(hist.map(function (h) { return h.cpu_pct; }), { color: "var(--accent)" });
      var memSpark = Charts.renderSparkline(hist.map(function (h) { return h.mem_used_pct; }), { color: "var(--indigo)" });

      $("sysHostKpi").innerHTML =
        '<div class="kpi-card">' +
        '<div style="display:flex;justify-content:space-between;align-items:flex-start;"><div><div class="kpi-label">CPU Gebruik' + (sys.cpu_cores ? " (" + sys.cpu_cores + " cores)" : "") + '</div><div class="kpi-value num" style="font-size:19px;">' + (sys.cpu_pct !== null && sys.cpu_pct !== undefined ? sys.cpu_pct + "%" : t("unavailable")) + "</div></div>" +
        (cpuSpark ? '<div style="width:68px;height:24px;">' + cpuSpark + "</div>" : "") + "</div>" +
        (sys.cpu_pct !== null && sys.cpu_pct !== undefined ? gaugeBar(sys.cpu_pct) : "") +
        '<div class="kpi-sub mono">' + esc(loadStr + tempStr) + "</div></div>" +

        '<div class="kpi-card">' +
        '<div style="display:flex;justify-content:space-between;align-items:flex-start;"><div><div class="kpi-label">RAM Gebruik</div><div class="kpi-value num" style="font-size:19px;">' + (mem.used_pct !== null && mem.used_pct !== undefined ? mem.used_pct + "%" : t("unavailable")) + "</div></div>" +
        (memSpark ? '<div style="width:68px;height:24px;">' + memSpark + "</div>" : "") + "</div>" +
        (mem.used_pct !== null && mem.used_pct !== undefined ? gaugeBar(mem.used_pct) : "") +
        '<div class="kpi-sub num">' + (mem.total_mb ? mem.used_mb + " / " + mem.total_mb + " MB" + (mem.swap_total_mb ? " • Swap " + (mem.swap_used_mb || 0) + "MB" : "") : t("unavailable")) + "</div></div>" +

        '<div class="kpi-card"><div class="kpi-label">Schijfruimte &amp; DB</div><div class="kpi-value num" style="font-size:19px;">' + (disk.used_pct !== null && disk.used_pct !== undefined ? disk.used_pct + "%" : t("unavailable")) + "</div>" +
        (disk.used_pct !== null && disk.used_pct !== undefined ? gaugeBar(disk.used_pct) : "") +
        '<div class="kpi-sub num">' + (disk.total_gb ? disk.used_gb + " / " + disk.total_gb + " GB" : "-") + " • DB: " + esc(sys.db_size_mb || 0) + " MB</div></div>" +

        '<div class="kpi-card"><div class="kpi-label">Host / Service Uptime</div><div class="kpi-value num" style="font-size:17px;">' + (sys.host_uptime_seconds ? fmtDuration(sys.host_uptime_seconds) : fmtDuration(sys.uptime_seconds || 0)) + '</div><div class="kpi-sub">NetScope: ' + fmtDuration(sys.uptime_seconds || 0) + "</div></div>" +

        '<div class="kpi-card"><div class="kpi-label">Scanner &amp; Docker</div><div class="kpi-value num" style="font-size:17px;">' + ((sys.docker && sys.docker.connected) ? (sys.docker.count + " containers") : "Docker uit") + '</div><div class="kpi-sub">' + (sc.last_scan_ts ? "Scan: " + (sc.last_duration_ms || "-") + "ms (" + (sc.last_count || 0) + " dev)" : "Geen scan") + (sc.scan_failures ? " • " + sc.scan_failures + " err" : "") + "</div></div>";

      var ifaces = sys.interfaces || [];
      $("sysInterfacesBody").innerHTML = ifaces.length
        ? ifaces.map(function (inf) {
            var stCls = (inf.state || "").toLowerCase() === "up" ? "st-online" : "st-offline";
            return (
              "<tr>" +
              '<td class="mono"><strong>' + esc(inf.name) + "</strong></td>" +
              '<td class="mono"><div>' + esc(inf.ipv4 || "-") + '</div><div class="kpi-sub">' + esc(inf.mac || "-") + "</div></td>" +
              '<td><span class="status-badge ' + stCls + '">' + esc(inf.state || "unknown") + '</span><div class="kpi-sub num">' + (inf.speed_mbps ? inf.speed_mbps + " Mbps • " : "") + "MTU " + esc(inf.mtu || "-") + "</div></td>" +
              '<td class="num">↓ ' + fmtBps(inf.rx_bps || 0) + " / ↑ " + fmtBps(inf.tx_bps || 0) + '<div class="kpi-sub">' + Math.round(inf.rx_pps || 0) + " / " + Math.round(inf.tx_pps || 0) + " pps</div></td>" +
              '<td class="num col-hide-sm">↓ ' + fmtBytes(inf.rx_bytes || 0) + "<br><span class='kpi-sub'>↑ " + fmtBytes(inf.tx_bytes || 0) + "</span></td>" +
              '<td class="num col-hide-sm">' + esc((inf.rx_errors || 0) + (inf.tx_errors || 0)) + " err / " + esc((inf.rx_dropped || 0) + (inf.tx_dropped || 0)) + " drop</td>" +
              "</tr>"
            );
          }).join("")
        : '<tr><td colspan="6" class="empty-state">Geen interfaces gemeten.</td></tr>';

      // Populate ptero BW interface selector
      var pSel = $("pteroBwIfaceSelect");
      var pOpts = [];
      ifaces.forEach(function (inf) { pOpts.push([inf.name, inf.name]); });
      pOpts.push(["all", "Primaire interface (All)"]);
      pSel.innerHTML = pOpts.map(function (pair) {
        return '<option value="' + esc(pair[0]) + '"' + (state.pteroBwIface === pair[0] ? " selected" : "") + ">" + esc(pair[1]) + "</option>";
      }).join("");
      if (!pOpts.some(function (p) { return p[0] === state.pteroBwIface; }) && pOpts.length) {
        state.pteroBwIface = pOpts[0][0];
        pSel.value = state.pteroBwIface;
      }
      loadPteroBandwidth();

      var cStat = contData.status || {};
      var containers = contData.containers || [];
      state.contCache = containers;
      $("dockerStatusText").textContent = cStat.connected ? containers.length + " actieve containers via Docker socket" : cStat.error || "Docker uit";

      var pteroCnt = containers.filter(function (c) { return c.is_pterodactyl; }).length;
      var totMem = containers.reduce(function (a, c) { return a + (c.mem_mb || 0); }, 0);
      var totRxBps = containers.reduce(function (a, c) { return a + (c.rx_bps || 0); }, 0);
      var totTxBps = containers.reduce(function (a, c) { return a + (c.tx_bps || 0); }, 0);
      var totBytes = containers.reduce(function (a, c) { return a + (c.rx_bytes || 0) + (c.tx_bytes || 0); }, 0);
      var memPctOfHost = mem.total_mb ? Math.round((totMem / mem.total_mb) * 100) : null;

      $("pteroContKpi").innerHTML = [
        ["Actieve Containers", String(containers.length), pteroCnt + " Pterodactyl • " + (containers.length - pteroCnt) + " overig"],
        ["Container Geheugen", Math.round(totMem) + " MB", memPctOfHost !== null ? memPctOfHost + "% van host-RAM" : "Totaal toegewezen"],
        ["Gecombineerde Snelheid", "↓ " + fmtBps(totRxBps), "↑ " + fmtBps(totTxBps)],
        ["Totaal Container Verkeer", fmtBytes(totBytes), "RX + TX sinds start"],
      ].map(function (k) {
        return '<div class="kpi-card"><div class="kpi-label">' + esc(k[0]) + '</div><div class="kpi-value num" style="font-size:17px;">' + esc(k[1]) + '</div><div class="kpi-sub">' + esc(k[2]) + "</div></div>";
      }).join("");

      renderContainersTable();
    } catch (err) {
      console.error("loadPterodactylAndSystem fout:", err);
    }
  }

  /* ---- Tab 9: Settings & Diagnostics ---- */
  function kvRow(k, v) {
    return "<div style='display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px solid var(--border);'><span class='kpi-sub' style='color:var(--text-muted);'>" + k + "</span><span class='mono num' style='text-align:right;'>" + v + "</span></div>";
  }

  async function loadSettings() {
    try {
      var setData = await api("/api/settings");
      var cfg = setData.config || {};
      var st = setData.status || {};
      var dns = st.dns || {};
      var ag = st.adguard || {};
      var dk = st.docker || {};
      var sc = setData.scanner || st.scanner || {};
      var pipe = setData.pipeline || {};
      var dbs = setData.db_stats || {};
      var tasks = setData.tasks || [];
      var bindIp = dns.bind_ip || cfg.dns_bind_ip || "<server-ip>";

      $("settingsVersionPill").textContent = "v" + (setData.version || "2.1.0");

      var bwSel = $("bwIfaceSelect");
      var desiredIfaces = [["all", "Primaire interface (" + (cfg.interface_1 || "all") + ")"]];
      if (cfg.interface_1) desiredIfaces.push([cfg.interface_1, cfg.interface_1]);
      if (cfg.interface_2) desiredIfaces.push([cfg.interface_2, cfg.interface_2 + " (Pterodactyl Bridge)"]);
      bwSel.innerHTML = desiredIfaces.map(function (pair) {
        return '<option value="' + esc(pair[0]) + '"' + (state.bwInterface === pair[0] ? " selected" : "") + ">" + esc(pair[1]) + "</option>";
      }).join("");

      // 1. Collector & Pipeline Health
      var snifferRows = Object.keys(st.sniffer || {}).map(function (iface) {
        var s = st.sniffer[iface];
        return kvRow(
          '<span class="dot ' + (s.running ? "ok" : "warn") + '" style="margin-right:6px;"></span>Sniffer (' + esc(iface) + ")",
          s.running ? esc(s.packets) + " pkts (LT " + esc(s.linktype || "-") + ")" : esc(s.error || "Uit")
        );
      }).join("");

      var taskOk = tasks.filter(function (x) { return x.running; }).length;
      $("collectorHealthContent").innerHTML =
        kvRow('<span class="dot ' + (dns.running ? "ok" : "warn") + '" style="margin-right:6px;"></span>LAN DNS Monitor', dns.running ? esc(bindIp) + ":" + esc(dns.port) + " (" + esc(dns.queries_total || 0) + "q, " + esc(dns.unique_clients || 0) + " dev)" : esc(dns.error || "Uit")) +
        kvRow("DNS Cache / Wire Cache", esc(dns.cache_hits || 0) + " hits • " + esc(pipe.dns_wire_cache_size || 0) + " items") +
        snifferRows +
        kvRow('<span class="dot ' + (dk.connected ? "ok" : "warn") + '" style="margin-right:6px;"></span>Docker Socket', dk.connected ? esc(dk.count || 0) + " containers" : esc(dk.error || "Uit")) +
        kvRow('<span class="dot ' + (ag.connected ? "ok" : (ag.enabled ? "err" : "warn")) + '" style="margin-right:6px;"></span>AdGuard Sync', ag.enabled ? (ag.connected ? esc(ag.synced_events || 0) + " events" : esc(ag.error || "Fout")) : "Niet ingesteld") +
        kvRow("Network Scanner", sc.last_scan_ts ? esc(sc.last_count || 0) + " dev in " + esc(sc.last_duration_ms || "-") + "ms (" + esc(sc.scan_failures || 0) + " err)" : "Standby") +
        kvRow("Event / DNS Queue", esc(pipe.event_queue_size || 0) + "/" + esc(pipe.event_queue_max || 4096) + " • " + esc(pipe.dns_queue_size || 0) + "/" + esc(pipe.dns_queue_max || 4096)) +
        kvRow("Domain Cache / WS", esc(pipe.domain_cache_size || 0) + "/" + esc(pipe.domain_cache_max || 10000) + " • " + esc(pipe.ws_clients || 0) + " live WS") +
        kvRow("Achtergrondtaken", tasks.length ? esc(taskOk) + " / " + esc(tasks.length) + " actief" : (cfg.demo_mode ? "Demo-modus" : "-"));

      // 2. Active Network Configuration
      $("systemStatusContent").innerHTML =
        kvRow("Web Poort (WEB_PORT)", esc(cfg.web_port)) +
        kvRow("Interfaces", esc(cfg.interface_1) + (cfg.interface_2 ? ", " + esc(cfg.interface_2) : "")) +
        kvRow("Lokaal Subnet", esc(cfg.local_subnet)) +
        kvRow("Upstream Modem Subnet", esc(cfg.upstream_subnet)) +
        kvRow("Docker Subnet", esc(cfg.docker_subnet)) +
        kvRow("Gateways (Inner / Outer)", esc(cfg.inner_gateway) + " / " + esc(cfg.outer_gateway)) +
        kvRow("Upstream DNS", esc((cfg.upstream_dns || []).join(", "))) +
        kvRow("App-iconen Catalogus", esc(setData.catalog_count || Icons.APP_COUNT) + " apps") +
        kvRow("Retentie / Taal", esc(cfg.retention_days || 30) + " dagen • " + esc((cfg.default_lang || "nl").toUpperCase()) + (cfg.demo_mode ? " (DEMO)" : ""));

      // 3. Database & Maintenance
      var tbls = dbs.tables || {};
      $("dbMaintenanceContent").innerHTML =
        kvRow("SQLite Grootte (DB + WAL)", esc(dbs.db_size_mb || 0) + " MB + " + esc(dbs.wal_size_mb || 0) + " MB (" + esc(dbs.journal_mode || "wal") + ")") +
        kvRow("Oudste / Nieuwste event", (dbs.oldest_event_ts ? fmtShortDateTime(dbs.oldest_event_ts) : "-") + " → " + (dbs.newest_event_ts ? fmtShortDateTime(dbs.newest_event_ts) : "-")) +
        kvRow("devices / sessions", esc(tbls.devices || 0) + " / " + esc(tbls.device_sessions || 0)) +
        kvRow("activity_events", esc(tbls.activity_events || 0)) +
        kvRow("dns_queries", esc(tbls.dns_queries || 0)) +
        kvRow("bandwidth_samples", esc(tbls.bandwidth_samples || 0)) +
        kvRow("alerts / health_samples", esc(tbls.alerts || 0) + " / " + esc(tbls.health_samples || 0));

      // 4. Router DNS Setup & Verification
      var vBadge = $("dnsVerifyBadge");
      if (dns.running && (dns.queries_total || 0) > 0) {
        vBadge.className = "status-badge st-online";
        vBadge.textContent = "Actief — " + dns.unique_clients + " apparaten (" + dns.queries_total + " queries)";
      } else if (dns.running) {
        vBadge.className = "status-badge st-recently_disconnected";
        vBadge.textContent = "Luistert op " + bindIp + " — nog 0 queries";
      } else {
        vBadge.className = "status-badge st-offline";
        vBadge.textContent = dns.error || "DNS Monitor niet actief";
      }

      $("routerGuideContent").innerHTML =
        "<p>Omdat een moderne switch/router (zoals de <strong>ASUS GT-AX6000</strong>) unicast-verkeer van telefoons of Smart TV's niet naar je server stuurt, vangt NetScope het volledige thuisnetwerk via de ingebouwde LAN DNS-monitor:</p>" +
        "<ol style='padding-left:18px;margin:8px 0;'>" +
        "<li>Open je router (<span class='mono'>http://" + esc(cfg.inner_gateway || "192.168.50.1") + "</span>).</li>" +
        "<li>Ga naar <strong>LAN → DHCP Server → DNS Server 1</strong>.</li>" +
        "<li>Vul <strong class='mono'>" + esc(bindIp) + "</strong> in <button type='button' class='btn btn-sm' id='copyDnsIpBtn' style='margin-left:6px;'>📋 Kopieer IP</button> en zet <em>Advertise router's IP</em> op <strong>No</strong>.</li>" +
        "<li>Zet onder <em>Manually Assigned IP</em> je server vast op <span class='mono'>" + esc(bindIp) + "</span>.</li>" +
        "</ol>" +
        "<p>Test vanaf elke PC in huis: <code class='mono' style='background:var(--bg-elevated);padding:2px 6px;border-radius:5px;'>nslookup netflix.com " + esc(bindIp) + "</code></p>";

      if ($("copyDnsIpBtn")) {
        $("copyDnsIpBtn").addEventListener("click", function () {
          if (navigator.clipboard) {
            navigator.clipboard.writeText(bindIp).then(function () {
              $("copyDnsIpBtn").textContent = "✓ Gekopieerd";
              setTimeout(function () { if ($("copyDnsIpBtn")) $("copyDnsIpBtn").textContent = "📋 Kopieer IP"; }, 1800);
            }).catch(function () {});
          }
        });
      }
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
            if ($("kpiSpeedVal")) $("kpiSpeedVal").textContent = "↓ " + fmtBps(msg.rx_bps);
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
          } else if (msg.type === "events" && state.tab === "activity" && state.actView === "live") {
            var q = (state.actSearch || "").trim().toLowerCase();
            var items = (msg.items || []).filter(function (ev) {
              if (state.hideNoise && ev.is_noise) return false;
              if (state.actSource !== "all") {
                if (state.actSource === "sniffer") {
                  if (String(ev.source || "").indexOf("sniffer") !== 0) return false;
                } else if (ev.source !== state.actSource) {
                  return false;
                }
              }
              if (state.actDirection !== "all" && ev.direction !== state.actDirection) return false;
              if (q) {
                var hay = ((ev.domain || "") + " " + (ev.app_name || "") + " " + (ev.src_ip || "") + " " + (ev.device_name || "")).toLowerCase();
                if (hay.indexOf(q) === -1) return false;
              }
              return true;
            });
            if (!items.length) return;
            if (state.actPaused) {
              state.actPausedCount += items.length;
              updatePauseBtnLabel();
              return;
            }
            var tbody = $("activityTableBody");
            if (tbody.querySelector(".empty-state")) tbody.innerHTML = "";
            tbody.insertAdjacentHTML("afterbegin", items.reverse().map(renderActivityRow).join(""));
            while (tbody.children.length > 180) tbody.removeChild(tbody.lastChild);
          }
        } catch (e) {}
      };
      ws.onclose = function () { setTimeout(connectWebSocket, 5000); };
    } catch (e) {}
  }

  /* ---- Init & Event Wiring ---- */
  function init() {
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

    state.pteroBwChart = new Charts.BandwidthChart({
      canvasId: "pteroBwCanvas",
      tooltipId: "pteroBwTooltip",
      getTheme: function () { return state.theme; },
    });

    state.dnsTimelineChart = new Charts.BarTimelineChart({
      canvasId: "dnsTimelineCanvas",
      tooltipId: "dnsTimelineTooltip",
      getTheme: function () { return state.theme; },
      onBucketClick: function (b) {
        if (state.dnsBucketStart === b.bucket_ts && state.dnsBucketEnd === b.bucket_end) {
          state.dnsBucketStart = null;
          state.dnsBucketEnd = null;
        } else {
          state.dnsBucketStart = b.bucket_ts;
          state.dnsBucketEnd = b.bucket_end;
        }
        state.dnsOffset = 0;
        loadDnsAnalytics();
      },
    });

    state.topoHealthChart = new Charts.HealthLatencyChart({
      canvasId: "topoHealthCanvas",
      tooltipId: "topoHealthTooltip",
      getTheme: function () { return state.theme; },
    });

    state.secHealthChart = new Charts.HealthLatencyChart({
      canvasId: "secHealthCanvas",
      tooltipId: "secHealthTooltip",
      getTheme: function () { return state.theme; },
    });

    state.topoCanvas = new Charts.TopologyCanvas($("topoCanvasContainer"), function (ip) {
      openDeviceDetailPage(ip);
    });

    applySidebarState();
    applyTheme();
    applyLanguage();

    $("sidebarToggleBtn").addEventListener("click", function () {
      state.sidebarCollapsed = !state.sidebarCollapsed;
      localStorage.setItem("netscope_sidebar_collapsed", state.sidebarCollapsed ? "1" : "0");
      applySidebarState();
    });

    $("mobileMenuBtn").addEventListener("click", function () {
      var open = !$("sidebar").classList.contains("open");
      $("sidebar").classList.toggle("open", open);
      $("sidebarBackdrop").classList.toggle("open", open);
    });
    $("sidebarBackdrop").addEventListener("click", closeMobileSidebar);

    $("sidebarNav").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-tab]");
      if (btn) switchTab(btn.getAttribute("data-tab"));
    });

    $("seeAllAppsBtn").addEventListener("click", function () { switchTab("apps"); });
    $("seeAllDevicesBtn").addEventListener("click", function () { switchTab("devices"); });
    $("seeAllAlertsBtn").addEventListener("click", function () { switchTab("security"); });
    $("goSettingsBtn").addEventListener("click", function () { switchTab("settings"); });
    $("overviewDnsBtn").addEventListener("click", function () { switchTab("dns"); });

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

    // Apps tab controls
    $("appWindowSelect").addEventListener("change", function (e) { state.appWindow = Number(e.target.value) || 86400; loadApps(); });
    $("appSortSelect").addEventListener("change", function (e) { state.appSort = e.target.value; loadApps(); });
    $("appSearchInput").addEventListener("input", function (e) { state.appSearch = e.target.value; loadApps(); });
    $("appViewToggle").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-appview]");
      if (!btn) return;
      state.appView = btn.getAttribute("data-appview");
      localStorage.setItem("netscope_app_view", state.appView);
      syncAppViewMode();
    });
    $("appCatFilters").addEventListener("click", function (e) {
      var chip = e.target.closest("[data-cat]");
      if (!chip) return;
      state.appCategory = chip.getAttribute("data-cat");
      renderCategoryChips();
      loadApps();
    });

    // Devices tab controls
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
    $("deviceTypeFilter").addEventListener("change", function (e) { state.deviceType = e.target.value; renderDevicesTable(); });
    $("deviceUnnamedBtn").addEventListener("click", function () {
      state.deviceUnnamedOnly = !state.deviceUnnamedOnly;
      $("deviceUnnamedBtn").classList.toggle("active", state.deviceUnnamedOnly);
      renderDevicesTable();
    });
    $("devicesTableHead").addEventListener("click", function (e) {
      var th = e.target.closest(".sortable-th");
      if (!th) return;
      var k = th.getAttribute("data-sort");
      if (state.deviceSortKey === k) state.deviceSortDir = state.deviceSortDir === "asc" ? "desc" : "asc";
      else {
        state.deviceSortKey = k;
        state.deviceSortDir = (k === "name" || k === "ip" || k === "zone" || k === "vendor") ? "asc" : "desc";
      }
      renderDevicesTable();
    });

    // Topology controls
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
        btn.textContent = "⚡ Snelheidstest";
        btn.disabled = false;
      }
    });

    // DNS controls
    $("dnsWindowSelect").addEventListener("change", function (e) {
      state.dnsWindow = Number(e.target.value) || 86400;
      state.dnsBucketStart = null;
      state.dnsBucketEnd = null;
      state.dnsOffset = 0;
      loadDnsAnalytics();
    });
    $("dnsSearchInput").addEventListener("input", function (e) { state.dnsSearch = e.target.value; state.dnsOffset = 0; loadDnsAnalytics(); });
    $("dnsQtypeSelect").addEventListener("change", function (e) { state.dnsQtype = e.target.value; state.dnsOffset = 0; loadDnsAnalytics(); });
    $("dnsRcodeSelect").addEventListener("change", function (e) { state.dnsRcode = e.target.value; state.dnsOffset = 0; loadDnsAnalytics(); });
    $("dnsPrevBtn").addEventListener("click", function () { state.dnsOffset = Math.max(0, state.dnsOffset - 50); loadDnsAnalytics(); });
    $("dnsNextBtn").addEventListener("click", function () { state.dnsOffset += 50; loadDnsAnalytics(); });

    // Activity & History controls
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
    $("actDirectionSelect").addEventListener("change", function (e) { state.actDirection = e.target.value; loadActivity(); });
    $("actSearchInput").addEventListener("input", function (e) { state.actSearch = e.target.value; loadActivity(); });
    $("pauseActBtn").addEventListener("click", function () {
      state.actPaused = !state.actPaused;
      if (!state.actPaused && state.actPausedCount > 0) {
        state.actPausedCount = 0;
        loadActivity();
      }
      updatePauseBtnLabel();
    });
    $("histWindowSelect").addEventListener("change", function (e) { state.histWindow = Number(e.target.value) || 86400; loadHistory(); });
    $("histSearchInput").addEventListener("input", function (e) { state.histSearch = e.target.value; loadHistory(); });
    $("histEventTypeFilters").addEventListener("click", function (e) {
      var chip = e.target.closest("[data-histtype]");
      if (!chip) return;
      state.histEventType = chip.getAttribute("data-histtype");
      $("histEventTypeFilters").querySelectorAll(".chip").forEach(function (c) { c.classList.toggle("active", c === chip); });
      loadHistory();
    });

    // Security controls
    $("alertStatusFilter").addEventListener("change", function (e) { state.alertStatus = e.target.value; loadAlerts(); });
    $("alertSevFilter").addEventListener("change", function (e) { state.alertSeverity = e.target.value; loadAlerts(); });
    $("alertCatFilter").addEventListener("change", function (e) { state.alertCategory = e.target.value; loadAlerts(); });
    $("alertSearchInput").addEventListener("input", function (e) { state.alertSearch = e.target.value; loadAlerts(); });
    $("secHealthWindowSelect").addEventListener("change", function (e) { state.secHealthWindow = Number(e.target.value) || 86400; loadAlerts(); });
    $("bulkAckBtn").addEventListener("click", async function () {
      await api("/api/alerts/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from_status: "open", to_status: "acknowledged", severity: state.alertSeverity }),
      });
      loadAlerts();
    });

    // Pterodactyl controls
    $("pteroBwIfaceSelect").addEventListener("change", function (e) { state.pteroBwIface = e.target.value; loadPteroBandwidth(); });
    $("contSearchInput").addEventListener("input", function (e) { state.contSearch = e.target.value; renderContainersTable(); });
    $("contFilterPills").addEventListener("click", function (e) {
      var chip = e.target.closest("[data-contfilter]");
      if (!chip) return;
      state.contFilter = chip.getAttribute("data-contfilter");
      $("contFilterPills").querySelectorAll(".chip").forEach(function (c) { c.classList.toggle("active", c === chip); });
      renderContainersTable();
    });

    // Settings maintenance controls
    $("maintPruneBtn").addEventListener("click", async function () {
      $("maintStatusMsg").textContent = "Bezig met opschonen...";
      var res = await api("/api/maintenance/prune", { method: "POST" });
      $("maintStatusMsg").textContent = "Opgeruimd: " + (res.pruned || 0) + " oude records verwijderd.";
      loadSettings();
    });
    $("maintScanBtn").addEventListener("click", async function () {
      $("maintStatusMsg").textContent = "Netwerk scannen...";
      var res = await api("/api/scan", { method: "POST" });
      $("maintStatusMsg").textContent = "Scan voltooid: " + (res.scanned || 0) + " apparaten gezien.";
      loadSettings();
    });
    $("maintExportBtn").addEventListener("click", async function () {
      var diag = await api("/api/diagnostics/export");
      var blob = new Blob([JSON.stringify(diag, null, 2)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "netscope-diagnostics-" + new Date().toISOString().slice(0, 10) + ".json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      $("maintStatusMsg").textContent = "Diagnose JSON gedownload (zonder wachtwoorden).";
    });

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
      var secKpiSev = e.target.closest("[data-sec-kpi-sev]");
      if (secKpiSev) {
        state.alertSeverity = secKpiSev.getAttribute("data-sec-kpi-sev");
        $("alertSevFilter").value = state.alertSeverity;
        loadAlerts();
        return;
      }
      var secKpiSt = e.target.closest("[data-sec-kpi-st]");
      if (secKpiSt) {
        state.alertStatus = secKpiSt.getAttribute("data-sec-kpi-st");
        $("alertStatusFilter").value = state.alertStatus;
        loadAlerts();
        return;
      }
      var gotoDnsDom = e.target.closest("[data-goto-dns-domain]");
      if (gotoDnsDom) {
        state.dnsSearch = gotoDnsDom.getAttribute("data-goto-dns-domain") || "";
        $("dnsSearchInput").value = state.dnsSearch;
        state.dnsOffset = 0;
        switchTab("dns");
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
      var dnsQtypeChip = e.target.closest("[data-dns-qtype]");
      if (dnsQtypeChip) {
        var qt = dnsQtypeChip.getAttribute("data-dns-qtype");
        state.dnsQtype = state.dnsQtype === qt ? "all" : qt;
        $("dnsQtypeSelect").value = state.dnsQtype;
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
      else if (state.tab === "settings") loadSettings();
    }, 10000);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
