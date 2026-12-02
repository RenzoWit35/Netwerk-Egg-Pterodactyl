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
            return (
              '<div class="device-row" data-device-ip="' + esc(d.ip) + '">' +
              "<span><strong>" + esc(d.display_name) + "</strong> <span class='mono kpi-sub'>" + esc(d.ip) + "</span> " + zoneBadge(d.subnet_zone, d.subnet_label) + "</span>" +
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

  /* ---- Tab 3: Devices + Device Detail Page ---- */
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
              return '<span class="app-icon-sm" title="' + esc(a.name) + '">' + Icons.getAppIcon(a.app_id, a.name, a.color) + "</span>";
            }).join("");
            return (
              '<tr style="cursor:pointer;" data-device-ip="' + esc(d.ip) + '">' +
              '<td><div style="display:flex;align-items:center;gap:10px;">' +
              '<div class="device-icon-wrap">' + Icons.getDeviceIcon(d.device_type) + "</div>" +
              '<div><div style="font-weight:600;">' + statusBadge(d.status) + " " + esc(d.display_name) + "</div>" +
              '<div class="kpi-sub">' + esc(d.device_type) + " • " + timeAgo(d.last_seen) + " geleden</div></div></div></td>" +
              '<td class="mono"><div>' + esc(d.ip) + '</div><div class="kpi-sub">' + esc(d.connection_type !== "unknown" ? d.connection_type : "LAN") + "</div></td>" +
              "<td>" + zoneBadge(d.subnet_zone, d.subnet_label) + "</td>" +
              '<td><div class="mono">' + esc(d.mac || "-") + '</div><div class="kpi-sub">' + esc(d.vendor || "-") + "</div></td>" +
              '<td class="num">↓ ' + fmtBytes(d.bytes_in || 0) + "<br><span class='kpi-sub'>↑ " + fmtBytes(d.bytes_out || 0) + "</span></td>" +
              '<td><div class="device-apps-mini">' + (mini || '<span class="kpi-sub">-</span>') + "</div></td>" +
              "</tr>"
            );
          }).join("")
        : '<tr><td colspan="6" class="empty-state">' + esc(t("noData")) + "</td></tr>";
    } catch (err) {
      console.error("loadDevices fout:", err);
    }
  }

  async function openDeviceDetailPage(ip) {
    state.tab = "devices";
    state.detailMode = { kind: "device", id: ip };
    document.querySelectorAll(".tab-panel").forEach(function (el) {
      el.classList.toggle("active", el.id === "tab-device-detail");
    });
    try {
      var data = await api("/api/devices/" + encodeURIComponent(ip));
      var d = data.device;
      updateBreadcrumb(d.display_name);

      var typeOptions = DEVICE_TYPES.map(function (pair) {
        return '<option value="' + esc(pair[0]) + '"' + (d.device_type === pair[0] ? " selected" : "") + ">" + esc(pair[1]) + "</option>";
      }).join("");

      var metaFields = [
        ["Hostnaam", d.hostname || t("unavailable")],
        ["IPv4-adres", d.ip],
        ["IPv6-adres", d.ipv6 || t("unavailable")],
        ["MAC-adres", d.mac || t("unavailable")],
        ["Fabrikant", d.vendor || t("unavailable")],
        ["Verbindingstype", (d.connection_type && d.connection_type !== "unknown") ? d.connection_type : t("unavailable")],
        ["Wi-Fi SSID / AP", t("unavailable") + " (vereist router API)"],
        ["Link-snelheid / Switch", t("unavailable")],
        ["Besturingssysteem", t("unavailable")],
        ["IP-toewijzing", t("unavailable")],
        ["Eerst gezien", fmtDateTime(d.first_seen)],
        ["Laatst gezien", fmtDateTime(d.last_seen)],
        ["Online duur", fmtDuration(d.online_seconds || 0)],
        ["Download / Upload", "↓ " + fmtBytes(d.bytes_in || 0) + " / ↑ " + fmtBytes(d.bytes_out || 0)],
      ];

      var metaHtml = metaFields.map(function (m) {
        return '<div class="meta-cell"><div class="meta-k">' + esc(m[0]) + '</div><div class="meta-v mono">' + esc(m[1]) + "</div></div>";
      }).join("");

      var timeline = data.traffic_timeline || [];
      var maxEv = timeline.length ? Math.max.apply(null, timeline.map(function (x) { return x.events || 1; })) : 1;
      var barsHtml = timeline.length
        ? '<div class="mini-bars">' + timeline.map(function (b) {
            var hPct = Math.max(8, Math.round(((b.events || 0) / maxEv) * 100));
            return '<div class="mini-bar-col" style="height:' + hPct + '%;" title="' + esc(fmtTimeFull(b.bucket_ts) + ": ↓ " + fmtBytes(b.bytes_in) + " / ↑ " + fmtBytes(b.bytes_out)) + '"></div>';
          }).join("") + "</div>"
        : '<div class="kpi-sub">Geen verkeershistorie in dit venster.</div>';

      var appsHtml = (data.top_apps || []).length
        ? '<div class="apps-grid">' + data.top_apps.map(function (a) {
            return renderAppCard({ app_id: a.app_id, name: a.name, color: a.color, event_count: a.event_count, device_count: 1, total_bytes: a.total_bytes }, data.top_apps[0].event_count || 1);
          }).join("") + "</div>"
        : '<div class="kpi-sub">Nog geen applicaties waargenomen voor dit apparaat.</div>';

      var dnsHtml = (data.dns_queries || []).length
        ? "<table><thead><tr><th>Tijd</th><th>Domein</th><th>Type</th><th>Status</th><th>ms</th></tr></thead><tbody>" +
          data.dns_queries.slice(0, 15).map(function (q) {
            return "<tr><td class='mono num'>" + fmtTimeFull(q.ts) + "</td><td class='mono'>" + esc(q.domain) + "</td><td class='mono'>" + esc(q.qtype) + "</td><td>" + esc(q.rcode) + "</td><td class='num'>" + (q.response_ms !== null ? esc(q.response_ms) : "-") + "</td></tr>";
          }).join("") + "</tbody></table>"
        : '<div class="kpi-sub">Nog geen DNS-queries gelogd voor dit apparaat.</div>';

      var sessHtml = (data.sessions || []).length
        ? data.sessions.slice(0, 12).map(function (s) {
            return "<div style='display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--border);'><span><strong>" + esc(s.event_type) + "</strong> — <span class='kpi-sub'>" + esc(s.details) + "</span></span><span class='mono kpi-sub'>" + fmtDateTime(s.ts) + "</span></div>";
          }).join("")
        : '<div class="kpi-sub">Geen verbindingsgebeurtenissen.</div>';

      $("deviceDetailPage").innerHTML =
        '<div class="card">' +
        '<div class="card-header">' +
        '<div style="display:flex;align-items:center;gap:12px;">' +
        '<div class="device-icon-wrap" style="width:40px;height:40px;">' + Icons.getDeviceIcon(d.device_type) + "</div>" +
        '<div><h2 class="card-title" style="font-size:17px;">' + esc(d.display_name) + " " + statusBadge(d.status) + " " + zoneBadge(d.subnet_zone, d.subnet_label) + "</h2><div class='kpi-sub mono'>" + esc(d.ip) + "</div></div>" +
        "</div>" +
        '<button type="button" class="btn" id="backToDevicesBtn">← Terug naar Apparaten</button>' +
        "</div>" +
        '<div class="form-row">' +
        '<input type="text" class="control-input" id="pageDevName" style="flex:1;min-width:180px;" placeholder="Eigen naam..." value="' + esc(d.custom_name || "") + '" />' +
        '<select class="control-select" id="pageDevType">' + typeOptions + "</select>" +
        '<input type="text" class="control-input" id="pageDevNotes" style="flex:1;min-width:180px;" placeholder="Notitie..." value="' + esc(d.notes || "") + '" />' +
        '<button type="button" class="btn btn-primary" id="savePageDevBtn">' + esc(t("save")) + "</button>" +
        '<span class="kpi-sub" id="savePageDevMsg"></span>' +
        "</div>" +
        '<div class="meta-grid" style="margin-top:12px;">' + metaHtml + "</div>" +
        '<h3 style="margin:14px 0 4px;font-size:13px;">Verkeerstijdlijn</h3>' +
        barsHtml +
        "</div>" +
        '<div class="card"><div class="card-header"><h2 class="card-title">Gebruikte Applicaties</h2></div>' + appsHtml + "</div>" +
        '<div class="two-col-equal">' +
        '<div class="card" style="margin-bottom:0;"><div class="card-header"><h2 class="card-title">Recente DNS-activiteit</h2></div><div class="table-wrap">' + dnsHtml + "</div></div>" +
        '<div class="card" style="margin-bottom:0;"><div class="card-header"><h2 class="card-title">Verbindingshistorie</h2></div>' + sessHtml + "</div>" +
        "</div>";

      $("backToDevicesBtn").addEventListener("click", function () { switchTab("devices"); });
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
  }

  async function openQuickAppDrawer(appId) {
    try {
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
        "<h4 style='margin:12px 0 6px;'>Apparaten</h4>" +
        ((data.top_devices || []).slice(0, 8).map(function (d) {
          return "<div style='display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--border);cursor:pointer;' data-device-ip='" + esc(d.ip) + "'><span><strong>" + esc(d.display_name) + "</strong> <span class='mono kpi-sub'>" + esc(d.ip) + "</span></span><strong class='num'>" + esc(d.cnt) + "</strong></div>";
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
      if (state.tab === "overview") loadOverview();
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

    // Toetsenbordnavigatie
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if ($("drawerBackdrop").classList.contains("open")) closeDrawer();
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
