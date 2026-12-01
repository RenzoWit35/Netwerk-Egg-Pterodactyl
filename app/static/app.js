/* NetScope Frontend Controller — 100% Nederlands/Engels, HiDPI Canvas, WebSocket & Drawer */
(function () {
  "use strict";

  var Icons = window.NetScopeIcons;
  var esc = Icons.escapeHtml;

  var I18N = {
    nl: {
      brandSub: "100% Gratis • App-Iconen • Double NAT",
      noiseHide: "Systeemruis verbergen",
      scan: "Scannen",
      scanning: "Scannen...",
      tabOverview: "Overzicht",
      tabApps: "Applicaties",
      tabDevices: "Apparaten & Double NAT",
      tabActivity: "Live Activiteit",
      tabSettings: "Pterodactyl & Instellingen",
      kpiSpeed: "Live Netwerksnelheid",
      kpiDevices: "Online Apparaten",
      kpiApps: "Herkende Applicaties",
      kpiEvents: "Verwerkte Verkeer-Events",
      bwTitle: "Bandbreedte-verloop",
      topApps: "Top Applicaties",
      topDevices: "Meest Actieve Apparaten",
      seeAllApps: "Alle apps →",
      seeAllDevices: "Alle apparaten →",
      pause: "⏸ Pauzeren",
      resume: "▶ Hervatten",
      allZones: "Alle zones",
      save: "Opslaan",
      saved: "Opgeslagen!",
      noData: "Nog geen gegevens ontvangen in dit tijdvak.",
      routerBtn: "Router-uitleg bekijken",
      dnsBannerTitle: "Tip voor volledig huisnetwerk + alle app-iconen",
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
      brandSub: "100% Free • App Icons • Double NAT",
      noiseHide: "Hide system noise",
      scan: "Scan",
      scanning: "Scanning...",
      tabOverview: "Overview",
      tabApps: "Applications",
      tabDevices: "Devices & Double NAT",
      tabActivity: "Live Activity",
      tabSettings: "Pterodactyl & Settings",
      kpiSpeed: "Live Network Speed",
      kpiDevices: "Online Devices",
      kpiApps: "Detected Applications",
      kpiEvents: "Processed Traffic Events",
      bwTitle: "Bandwidth History",
      topApps: "Top Applications",
      topDevices: "Most Active Devices",
      seeAllApps: "All apps →",
      seeAllDevices: "All devices →",
      pause: "⏸ Pause",
      resume: "▶ Resume",
      allZones: "All zones",
      save: "Save",
      saved: "Saved!",
      noData: "No traffic captured yet in this time window.",
      routerBtn: "View router setup",
      dnsBannerTitle: "Tip for full home network + all app icons",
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
    hideNoise: true,
    bwInterface: "all",
    bwWindow: 3600,
    appWindow: 86400,
    appCategory: "all",
    appSearch: "",
    deviceZone: "all",
    deviceSearch: "",
    actSource: "all",
    actSearch: "",
    actPaused: false,
    bwSamples: [],
    lastOverview: null,
    ws: null,
  };

  function $(id) {
    return document.getElementById(id);
  }

  function t(key) {
    return (I18N[state.lang] && I18N[state.lang][key]) || I18N.nl[key] || key;
  }

  function formatBps(bps) {
    var v = Number(bps) || 0;
    if (v >= 1e9) return (v / 1e9).toFixed(2) + " Gbps";
    if (v >= 1e6) return (v / 1e6).toFixed(2) + " Mbps";
    if (v >= 1e3) return (v / 1e3).toFixed(1) + " Kbps";
    return Math.round(v) + " bps";
  }

  function formatBytes(bytes) {
    var b = Number(bytes) || 0;
    if (b >= 1099511627776) return (b / 1099511627776).toFixed(2) + " TB";
    if (b >= 1073741824) return (b / 1073741824).toFixed(2) + " GB";
    if (b >= 1048576) return (b / 1048576).toFixed(1) + " MB";
    if (b >= 1024) return (b / 1024).toFixed(1) + " KB";
    return Math.round(b) + " B";
  }

  function formatTime(ts) {
    if (!ts) return "-";
    var d = new Date(Number(ts) * 1000);
    return d.toLocaleTimeString(state.lang === "nl" ? "nl-NL" : "en-US", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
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
    return res.json();
  }

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    $("themeBtn").textContent = state.theme === "dark" ? "☀" : "☾";
    drawBandwidthChart();
  }

  function applyLanguage() {
    document.documentElement.lang = state.lang;
    $("brandSub").textContent = t("brandSub");
    $("noiseToggleLabel").textContent = t("noiseHide");
    $("scanBtnLabel").textContent = t("scan");
    $("tabBtnOverview").textContent = t("tabOverview");
    $("tabBtnApps").textContent = t("tabApps");
    $("tabBtnDevices").textContent = t("tabDevices");
    $("tabBtnActivity").textContent = t("tabActivity");
    $("tabBtnSettings").textContent = t("tabSettings");
    $("kpiSpeedLabel").textContent = t("kpiSpeed");
    $("kpiDevicesLabel").textContent = t("kpiDevices");
    $("kpiAppsLabel").textContent = t("kpiApps");
    $("kpiEventsLabel").textContent = t("kpiEvents");
    $("bwChartTitle").textContent = t("bwTitle");
    $("topAppsTitle").textContent = t("topApps");
    $("topDevicesTitle").textContent = t("topDevices");
    $("seeAllAppsBtn").textContent = t("seeAllApps");
    $("seeAllDevicesBtn").textContent = t("seeAllDevices");
    $("goSettingsBtn").textContent = t("routerBtn");
    $("dnsBannerTitle").textContent = t("dnsBannerTitle");
    $("pauseActBtn").textContent = state.actPaused ? t("resume") : t("pause");
    renderCategoryChips();
  }

  function switchTab(tabName) {
    state.tab = tabName;
    document.querySelectorAll(".tab-btn").forEach(function (el) {
      el.classList.toggle("active", el.getAttribute("data-tab") === tabName);
    });
    document.querySelectorAll(".tab-panel").forEach(function (el) {
      el.classList.toggle("active", el.id === "tab-" + tabName);
    });
    if (tabName === "overview") loadOverview();
    else if (tabName === "apps") loadApps();
    else if (tabName === "devices") {
      loadTopology();
      loadDevices();
    } else if (tabName === "activity") loadActivity();
    else if (tabName === "settings") loadSettingsAndContainers();
  }

  function zoneBadge(zone, label) {
    return '<span class="zone-badge zone-' + esc(zone || "inner_lan") + '">' + esc(label || zone || "LAN") + "</span>";
  }

  function renderAppCard(app) {
    return (
      '<div class="app-card" data-app-id="' +
      esc(app.app_id) +
      '">' +
      '<div class="app-icon-box">' +
      Icons.getAppIcon(app.app_id, app.name, app.color) +
      "</div>" +
      '<div class="app-meta">' +
      '<div class="app-name">' +
      esc(app.name) +
      "</div>" +
      '<div class="app-stats num">' +
      esc(app.event_count) +
      " events • " +
      esc(app.device_count) +
      " dev" +
      (app.total_bytes ? " • " + formatBytes(app.total_bytes) : "") +
      "</div>" +
      "</div>" +
      "</div>"
    );
  }

  function renderCategoryChips() {
    var cats = I18N[state.lang].categories;
    var html = Object.keys(cats)
      .map(function (k) {
        return (
          '<button type="button" class="chip ' +
          (state.appCategory === k ? "active" : "") +
          '" data-cat="' +
          esc(k) +
          '">' +
          esc(cats[k]) +
          "</button>"
        );
      })
      .join("");
    $("appCatFilters").innerHTML = html;
  }

  /* ---- Chart rendering (HiDPI Canvas) ---- */
  function drawBandwidthChart() {
    var canvas = $("bwCanvas");
    if (!canvas) return;
    var wrap = canvas.parentElement;
    var w = wrap.clientWidth || 700;
    var h = wrap.clientHeight || 210;
    var dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    var ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    var samples = state.bwSamples || [];
    var isDark = state.theme === "dark";
    var gridColor = isDark ? "rgba(148,163,184,0.12)" : "rgba(15,23,42,0.08)";
    var labelColor = isDark ? "#64748b" : "#64748b";

    var padL = 62;
    var padR = 14;
    var padT = 14;
    var padB = 26;
    var plotW = Math.max(40, w - padL - padR);
    var plotH = Math.max(40, h - padT - padB);

    var maxVal = 10000;
    for (var i = 0; i < samples.length; i++) {
      maxVal = Math.max(maxVal, samples[i].rx_bps || 0, samples[i].tx_bps || 0);
    }
    maxVal *= 1.15;

    ctx.strokeStyle = gridColor;
    ctx.fillStyle = labelColor;
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    for (var g = 0; g <= 4; g++) {
      var y = padT + (plotH * g) / 4;
      var val = maxVal * (1 - g / 4);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.fillText(formatBps(val), padL - 8, y);
    }

    if (samples.length < 2) {
      ctx.textAlign = "center";
      ctx.fillText("Wachten op live bandbreedte-samples...", padL + plotW / 2, padT + plotH / 2);
      return;
    }

    function drawSeries(key, color, fillRgba) {
      ctx.beginPath();
      for (var j = 0; j < samples.length; j++) {
        var x = padL + (plotW * j) / (samples.length - 1);
        var v = Number(samples[j][key]) || 0;
        var yy = padT + plotH - (v / maxVal) * plotH;
        if (j === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      ctx.lineTo(padL + plotW, padT + plotH);
      ctx.lineTo(padL, padT + plotH);
      ctx.closePath();
      ctx.fillStyle = fillRgba;
      ctx.fill();
    }

    drawSeries("rx_bps", "#10b981", "rgba(16, 185, 129, 0.16)");
    drawSeries("tx_bps", "#38bdf8", "rgba(56, 189, 248, 0.14)");

    // Tijdas labels
    ctx.fillStyle = labelColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    var marks = [0, Math.floor((samples.length - 1) / 2), samples.length - 1];
    marks.forEach(function (idx) {
      var x = padL + (plotW * idx) / Math.max(1, samples.length - 1);
      ctx.fillText(formatTime(samples[idx].ts), x, padT + plotH + 7);
    });
  }

  function setupChartTooltip() {
    var canvas = $("bwCanvas");
    var tip = $("bwTooltip");
    canvas.addEventListener("mousemove", function (e) {
      var samples = state.bwSamples || [];
      if (samples.length < 2) return;
      var rect = canvas.getBoundingClientRect();
      var padL = 62;
      var padR = 14;
      var plotW = Math.max(40, rect.width - padL - padR);
      var relX = Math.max(0, Math.min(plotW, e.clientX - rect.left - padL));
      var idx = Math.round((relX / plotW) * (samples.length - 1));
      var s = samples[idx];
      if (!s) return;
      tip.style.display = "block";
      tip.style.left = Math.min(rect.width - 170, Math.max(8, e.clientX - rect.left + 12)) + "px";
      tip.style.top = Math.max(8, e.clientY - rect.top - 52) + "px";
      tip.innerHTML =
        "<div><strong>" +
        formatTime(s.ts) +
        "</strong></div>" +
        '<div style="color:#10b981;">↓ ' +
        formatBps(s.rx_bps) +
        "</div>" +
        '<div style="color:#38bdf8;">↑ ' +
        formatBps(s.tx_bps) +
        "</div>";
    });
    canvas.addEventListener("mouseleave", function () {
      tip.style.display = "none";
    });
  }

  /* ---- Data Loaders ---- */
  async function loadOverview() {
    try {
      var data = await api("/api/overview?window=" + state.bwWindow + "&hide_noise=" + state.hideNoise);
      state.lastOverview = data;
      var st = data.stats || {};

      $("topRx").textContent = formatBps(st.current_rx_bps);
      $("topTx").textContent = formatBps(st.current_tx_bps);
      $("kpiSpeedVal").textContent = "↓ " + formatBps(st.current_rx_bps);
      $("kpiSpeedSub").textContent =
        "Upload: " + formatBps(st.current_tx_bps) + " • Piek: " + formatBps(st.peak_rx_bps);
      $("kpiDevicesVal").textContent = st.online_devices + " / " + st.total_devices;
      $("kpiAppsVal").textContent = String(st.active_apps || 0);
      $("kpiEventsVal").textContent = String(st.total_events || 0);
      $("kpiEventsSub").textContent =
        (state.lang === "nl" ? "Systeemruis: " : "System noise: ") +
        (st.noise_events || 0) +
        (state.hideNoise
          ? state.lang === "nl"
            ? " (verborgen)"
            : " (hidden)"
          : state.lang === "nl"
          ? " (getoond)"
          : " (shown)");

      // NAT status pill
      var topo = data.topology || {};
      var natMode = topo.nat_mode || "unknown";
      $("natModeText").textContent =
        natMode === "double_nat"
          ? "Double NAT"
          : natMode === "cgnat"
          ? "CGNAT"
          : natMode === "single_nat"
          ? "Enkele NAT"
          : "NAT";
      $("natDot").className = "dot " + (natMode === "double_nat" ? "warn" : "ok");

      // DNS status pill & setup banner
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
        $("dnsBannerText").textContent =
          state.lang === "nl"
            ? "Stel op je router (bijv. ASUS GT-AX6000 -> LAN -> DHCP Server -> DNS Server) het DNS-adres in op " +
              ipTarget +
              ". Daarna verschijnen alle apparaten in huis automatisch met hun app-iconen!"
            : "Set LAN DHCP DNS Server on your router to " +
              ipTarget +
              " to see app icons for all home devices.";
      } else {
        $("dnsSetupBanner").style.display = "none";
      }

      // Top Apps grid
      var apps = data.top_apps || [];
      $("overviewTopApps").innerHTML = apps.length
        ? apps.map(renderAppCard).join("")
        : '<div class="empty-state">' + esc(t("noData")) + "</div>";

      // Top Devices list
      var devs = data.top_devices || [];
      $("overviewTopDevices").innerHTML = devs.length
        ? devs
            .map(function (d) {
              var miniApps = (d.top_apps || [])
                .map(function (a) {
                  return (
                    '<span class="app-icon-sm" title="' +
                    esc(a.name) +
                    '">' +
                    Icons.getAppIcon(a.app_id, a.name, a.color) +
                    "</span>"
                  );
                })
                .join("");
              return (
                '<div class="device-row" data-device-ip="' +
                esc(d.ip) +
                '">' +
                '<div class="device-left">' +
                '<div class="device-icon-wrap">' +
                Icons.getDeviceIcon(d.device_type) +
                "</div>" +
                '<div style="min-width:0;">' +
                '<div class="app-name">' +
                esc(d.display_name) +
                "</div>" +
                '<div class="app-stats mono">' +
                esc(d.ip) +
                " " +
                zoneBadge(d.subnet_zone, d.subnet_label) +
                "</div>" +
                "</div>" +
                "</div>" +
                '<div class="device-apps-mini">' +
                miniApps +
                "</div>" +
                "</div>"
              );
            })
            .join("")
        : '<div class="empty-state">' + esc(t("noData")) + "</div>";

      // Bandwidth samples voor geselecteerde interface
      if (state.bwInterface === "all") {
        state.bwSamples = data.bandwidth || [];
        drawBandwidthChart();
      } else {
        loadBandwidthOnly();
      }
    } catch (err) {
      console.error("loadOverview fout:", err);
    }
  }

  async function loadBandwidthOnly() {
    try {
      var data = await api(
        "/api/bandwidth?interface=" + encodeURIComponent(state.bwInterface) + "&window=" + state.bwWindow
      );
      state.bwSamples = data.samples || [];
      drawBandwidthChart();
    } catch (err) {
      console.error("loadBandwidthOnly fout:", err);
    }
  }

  async function loadApps() {
    try {
      var url =
        "/api/apps?window=" +
        state.appWindow +
        "&hide_noise=" +
        state.hideNoise +
        "&category=" +
        encodeURIComponent(state.appCategory) +
        "&search=" +
        encodeURIComponent(state.appSearch) +
        "&limit=150";
      var data = await api(url);
      var apps = data.apps || [];
      $("allAppsGrid").innerHTML = apps.length
        ? apps.map(renderAppCard).join("")
        : '<div class="empty-state">' + esc(t("noData")) + "</div>";
    } catch (err) {
      console.error("loadApps fout:", err);
    }
  }

  async function loadTopology() {
    try {
      var topo = await api("/api/topology");
      var hops = topo.hops || [];
      $("topoChain").innerHTML = hops
        .map(function (h) {
          var lat = h.latency_ms !== null && h.latency_ms !== undefined ? h.latency_ms + " ms" : "Onbereikbaar";
          return (
            '<div class="topo-node">' +
            '<div class="topo-node-title">' +
            esc(h.title) +
            "</div>" +
            '<div class="topo-node-ip">' +
            esc(h.ip) +
            "</div>" +
            '<div class="topo-node-meta">' +
            zoneBadge(h.zone, h.subnet) +
            '<span class="num"><span class="dot ' +
            (h.reachable ? "ok" : "warn") +
            '" style="display:inline-block;margin-right:4px;"></span>' +
            esc(lat) +
            "</span>" +
            "</div>" +
            "</div>"
          );
        })
        .join("");

      if (topo.nat_mode === "double_nat") {
        $("topoTips").innerHTML =
          "⚠️ <strong>Double NAT actief</strong> (" +
          esc(topo.local_subnet) +
          " achter " +
          esc(topo.upstream_subnet) +
          "). NetScope herkent beide netwerklagen automatisch. Tip voor Pterodactyl game servers: zet poortforwards door op zowel modem (" +
          esc(topo.outer_gateway) +
          ") naar " +
          esc(topo.inner_gateway) +
          " als op je router, of zet je ISP-modem in Bridge/DMZ-modus.";
      } else {
        $("topoTips").textContent =
          "Actieve subnetten: " +
          (topo.local_subnet || "-") +
          " • Docker: " +
          (topo.docker_subnet || "-") +
          (topo.public_ip ? " • Publiek WAN: " + topo.public_ip : "");
      }
    } catch (err) {
      console.error("loadTopology fout:", err);
    }
  }

  async function loadDevices() {
    try {
      var url =
        "/api/devices?zone=" +
        encodeURIComponent(state.deviceZone) +
        "&search=" +
        encodeURIComponent(state.deviceSearch);
      var data = await api(url);
      var devs = data.devices || [];
      $("devicesTableBody").innerHTML = devs.length
        ? devs
            .map(function (d) {
              var miniApps = (d.top_apps || [])
                .map(function (a) {
                  return (
                    '<span class="app-icon-sm" title="' +
                    esc(a.name) +
                    '">' +
                    Icons.getAppIcon(a.app_id, a.name, a.color) +
                    "</span>"
                  );
                })
                .join("");
              return (
                '<tr style="cursor:pointer;" data-device-ip="' +
                esc(d.ip) +
                '">' +
                '<td><div style="display:flex;align-items:center;gap:10px;">' +
                '<div class="device-icon-wrap">' +
                Icons.getDeviceIcon(d.device_type) +
                "</div>" +
                '<div><div style="font-weight:600;"><span class="dot ' +
                (d.is_online ? "ok" : "") +
                '" style="display:inline-block;margin-right:6px;"></span>' +
                esc(d.display_name) +
                "</div>" +
                '<div class="kpi-sub">' +
                esc(d.device_type) +
                " • " +
                timeAgo(d.last_seen) +
                "</div></div></div></td>" +
                '<td class="mono">' +
                esc(d.ip) +
                "</td>" +
                "<td>" +
                zoneBadge(d.subnet_zone, d.subnet_label) +
                "</td>" +
                '<td><div class="mono">' +
                esc(d.mac || "-") +
                '</div><div class="kpi-sub">' +
                esc(d.vendor || "-") +
                "</div></td>" +
                '<td><div class="device-apps-mini">' +
                (miniApps || '<span class="kpi-sub">-</span>') +
                "</div></td>" +
                '<td class="num">' +
                esc(d.query_count || 0) +
                "</td>" +
                "</tr>"
              );
            })
            .join("")
        : '<tr><td colspan="6" class="empty-state">' + esc(t("noData")) + "</td></tr>";
    } catch (err) {
      console.error("loadDevices fout:", err);
    }
  }

  async function loadActivity() {
    try {
      var url =
        "/api/activity?limit=120&hide_noise=" +
        state.hideNoise +
        "&source=" +
        encodeURIComponent(state.actSource) +
        "&search=" +
        encodeURIComponent(state.actSearch);
      var data = await api(url);
      var events = data.events || [];
      $("activityTableBody").innerHTML = events.length
        ? events.map(renderActivityRow).join("")
        : '<tr><td colspan="6" class="empty-state">' + esc(t("noData")) + "</td></tr>";
    } catch (err) {
      console.error("loadActivity fout:", err);
    }
  }

  function renderActivityRow(ev) {
    return (
      "<tr>" +
      '<td class="mono num">' +
      formatTime(ev.ts) +
      "</td>" +
      '<td><div style="display:flex;align-items:center;gap:8px;cursor:pointer;" data-app-id="' +
      esc(ev.app_id) +
      '">' +
      '<span class="app-icon-sm">' +
      Icons.getAppIcon(ev.app_id, ev.app_name, ev.color) +
      "</span>" +
      "<strong>" +
      esc(ev.app_name) +
      "</strong></div></td>" +
      '<td><span style="cursor:pointer;" data-device-ip="' +
      esc(ev.src_ip) +
      '">' +
      esc(ev.device_name || ev.src_ip) +
      "</span> " +
      zoneBadge(ev.subnet_zone, ev.subnet_label) +
      "</td>" +
      '<td class="mono">' +
      esc(ev.domain || ev.dst_ip || "-") +
      "</td>" +
      '<td class="mono">' +
      esc(ev.proto || "-") +
      (ev.dst_port ? ":" + esc(ev.dst_port) : "") +
      "</td>" +
      '<td><span class="pill" style="padding:2px 8px;">' +
      esc(ev.source) +
      "</span></td>" +
      "</tr>"
    );
  }

  async function loadSettingsAndContainers() {
    try {
      var [contData, setData] = await Promise.all([api("/api/containers"), api("/api/settings")]);
      var cStat = contData.status || {};
      var containers = contData.containers || [];
      $("dockerStatusText").textContent = cStat.connected
        ? containers.length + " actieve containers via Docker socket"
        : cStat.error || "Docker monitoring uit";

      $("containersTableBody").innerHTML = containers.length
        ? containers
            .map(function (c) {
              return (
                "<tr>" +
                "<td><strong>" +
                esc(c.name) +
                "</strong>" +
                (c.is_pterodactyl
                  ? ' <span class="zone-badge zone-docker">Pterodactyl</span>'
                  : "") +
                '<div class="kpi-sub">' +
                esc(c.status) +
                "</div></td>" +
                '<td class="mono">' +
                esc(c.ip || "-") +
                "</td>" +
                '<td class="mono">' +
                esc(c.image) +
                "</td>" +
                '<td class="num">↓ ' +
                formatBps(c.rx_bps) +
                " / ↑ " +
                formatBps(c.tx_bps) +
                "</td>" +
                '<td class="num">' +
                formatBytes(c.rx_bytes) +
                " / " +
                formatBytes(c.tx_bytes) +
                "</td>" +
                '<td class="num">' +
                esc(c.mem_mb || 0) +
                " MB</td>" +
                "</tr>"
              );
            })
            .join("")
        : '<tr><td colspan="6" class="empty-state">Geen actieve containers gevonden.</td></tr>';

      var cfg = setData.config || {};
      var st = setData.status || {};
      var dns = st.dns || {};
      var bindIp = dns.bind_ip || cfg.dns_bind_ip || "<server-ip>";

      // Vul interface dropdown in overview grafiek
      var bwSel = $("bwIfaceSelect");
      var desiredIfaces = [
        ["all", "Primaire interface (" + (cfg.interface_1 || "all") + ")"],
      ];
      if (cfg.interface_1) desiredIfaces.push([cfg.interface_1, cfg.interface_1]);
      if (cfg.interface_2) desiredIfaces.push([cfg.interface_2, cfg.interface_2 + " (Pterodactyl Bridge)"]);
      bwSel.innerHTML = desiredIfaces
        .map(function (pair) {
          return (
            '<option value="' +
            esc(pair[0]) +
            '"' +
            (state.bwInterface === pair[0] ? " selected" : "") +
            ">" +
            esc(pair[1]) +
            "</option>"
          );
        })
        .join("");

      $("routerGuideContent").innerHTML =
        "<p>Waarom zie je bij passief sniffen op een server alleen server-verkeer en niet je telefoons of Smart TV? " +
        "Omdat een moderne switch/router (zoals jouw <strong>ASUS GT-AX6000</strong>) unicast-verkeer van andere apparaten niet naar je server doorstuurt.</p>" +
        "<p><strong>De simpelste 1-minuut oplossing:</strong></p>" +
        "<ol style='padding-left:18px;margin:8px 0;'>" +
        "<li>Open je router (bijv. <span class='mono'>http://" +
        esc(cfg.inner_gateway || "192.168.50.1") +
        "</span>).</li>" +
        "<li>Ga naar <strong>LAN → DHCP Server → DNS Server 1</strong>.</li>" +
        "<li>Vul <strong class='mono'>" +
        esc(bindIp) +
        "</strong> in en klik op Toepassen.</li>" +
        "<li>Gebruik je al <strong>AdGuard Home</strong>? Vul dan <code>ADGUARD_URL</code> in je Pterodactyl Egg in (geen routerwijziging nodig!).</li>" +
        "</ol>" +
        "<p>Status ingebouwde DNS-monitor: <strong>" +
        (dns.running ? "Actief op " + esc(bindIp) + ":" + esc(dns.port) : esc(dns.error || "Niet actief")) +
        "</strong> (" +
        esc(dns.queries_total || 0) +
        " queries verwerkt).</p>";

      var snifferRows = Object.keys(st.sniffer || {})
        .map(function (iface) {
          var s = st.sniffer[iface];
          return (
            "<div style='display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);'>" +
            "<span>Sniffer (<span class='mono'>" +
            esc(iface) +
            "</span>)</span>" +
            "<span>" +
            (s.running ? "✅ Actief (" + esc(s.packets) + " pakketten)" : "⚠️ " + esc(s.error || "Uit")) +
            "</span></div>"
          );
        })
        .join("");

      $("systemStatusContent").innerHTML =
        snifferRows +
        "<div style='display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);'><span>Lokaal Subnet</span><span class='mono'>" +
        esc(cfg.local_subnet) +
        "</span></div>" +
        "<div style='display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);'><span>Upstream Modem Subnet</span><span class='mono'>" +
        esc(cfg.upstream_subnet) +
        "</span></div>" +
        "<div style='display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);'><span>Docker / Pterodactyl Subnet</span><span class='mono'>" +
        esc(cfg.docker_subnet) +
        "</span></div>" +
        "<div style='display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);'><span>Upstream DNS</span><span class='mono'>" +
        esc((cfg.upstream_dns || []).join(", ")) +
        "</span></div>" +
        "<div style='display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);'><span>App-iconen in catalogus</span><span class='num'>" +
        esc(setData.catalog_count || Icons.APP_COUNT) +
        " apps</span></div>" +
        "<div style='display:flex;justify-content:space-between;padding:6px 0;'><span>Retentie historie</span><span class='num'>" +
        esc(cfg.retention_days || 30) +
        " dagen (100% gratis)</span></div>";
    } catch (err) {
      console.error("loadSettingsAndContainers fout:", err);
    }
  }

  /* ---- Slide-over Detail Drawer ---- */
  function openDrawer(title, subtitle, iconHtml, bodyHtml) {
    $("drawerTitle").textContent = title;
    $("drawerSubtitle").textContent = subtitle;
    $("drawerIcon").innerHTML = iconHtml;
    $("drawerBody").innerHTML = bodyHtml;
    $("drawerBackdrop").classList.add("open");
  }

  function closeDrawer() {
    $("drawerBackdrop").classList.remove("open");
  }

  async function openAppDrawer(appId) {
    try {
      var data = await api("/api/apps/" + encodeURIComponent(appId) + "?window=" + state.appWindow);
      var app = data.app || { id: appId, name: appId, color: "#475569", category: "other" };
      var sum = data.summary || {};

      var domainsHtml = (data.top_domains || []).length
        ? (data.top_domains || [])
            .map(function (d) {
              return (
                "<div style='display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border);'>" +
                "<span class='mono'>" +
                esc(d.domain) +
                "</span><strong class='num'>" +
                esc(d.cnt) +
                "</strong></div>"
              );
            })
            .join("")
        : "<div class='kpi-sub'>Geen domeinen vastgelegd.</div>";

      var devsHtml = (data.top_devices || []).length
        ? (data.top_devices || [])
            .map(function (d) {
              return (
                "<div style='display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--border);cursor:pointer;' data-device-ip='" +
                esc(d.ip) +
                "'>" +
                "<span><strong>" +
                esc(d.display_name) +
                "</strong> <span class='mono kpi-sub'>" +
                esc(d.ip) +
                "</span></span>" +
                zoneBadge(d.subnet_zone, d.subnet_label) +
                " <strong class='num'>" +
                esc(d.cnt) +
                "</strong></div>"
              );
            })
            .join("")
        : "<div class='kpi-sub'>Geen apparaten.</div>";

      var body =
        "<div class='kpi-grid' style='grid-template-columns:repeat(3,1fr);'>" +
        "<div class='card'><div class='kpi-label'>Events</div><div class='kpi-value num' style='font-size:18px;'>" +
        esc(sum.event_count || 0) +
        "</div></div>" +
        "<div class='card'><div class='kpi-label'>Apparaten</div><div class='kpi-value num' style='font-size:18px;'>" +
        esc(sum.device_count || 0) +
        "</div></div>" +
        "<div class='card'><div class='kpi-label'>Volume</div><div class='kpi-value num' style='font-size:18px;'>" +
        formatBytes(sum.total_bytes || 0) +
        "</div></div></div>" +
        "<h3 style='margin:14px 0 8px;font-size:14px;'>Gebruik door Apparaten</h3>" +
        devsHtml +
        "<h3 style='margin:18px 0 8px;font-size:14px;'>Meest Geziene Domeinen</h3>" +
        domainsHtml;

      openDrawer(
        app.name,
        "Categorie: " + (app.category || "other"),
        Icons.getAppIcon(app.id, app.name, app.color),
        body
      );
    } catch (err) {
      console.error("openAppDrawer fout:", err);
    }
  }

  async function openDeviceDrawer(ip) {
    try {
      var data = await api("/api/devices/" + encodeURIComponent(ip));
      var d = data.device;
      var typeOptions = DEVICE_TYPES.map(function (pair) {
        return (
          '<option value="' +
          esc(pair[0]) +
          '"' +
          (d.device_type === pair[0] ? " selected" : "") +
          ">" +
          esc(pair[1]) +
          "</option>"
        );
      }).join("");

      var appsHtml = (data.top_apps || []).length
        ? '<div class="apps-grid" style="grid-template-columns:repeat(auto-fill,minmax(160px,1fr));">' +
          data.top_apps
            .map(function (a) {
              return renderAppCard({
                app_id: a.app_id,
                name: a.name,
                color: a.color,
                event_count: a.event_count,
                device_count: 1,
                total_bytes: a.total_bytes,
              });
            })
            .join("") +
          "</div>"
        : "<div class='kpi-sub'>Nog geen apps geregistreerd voor dit apparaat.</div>";

      var body =
        "<div style='margin-bottom:14px;'>" +
        zoneBadge(d.subnet_zone, d.subnet_label) +
        " <span class='mono kpi-sub'>" +
        esc(d.mac || "") +
        " • " +
        esc(d.vendor || "-") +
        "</span></div>" +
        "<div class='card' style='margin-bottom:16px;'>" +
        "<div style='font-weight:600;margin-bottom:8px;'>Apparaatnaam &amp; Type aanpassen</div>" +
        "<div class='form-row'>" +
        "<input type='text' class='control-input' id='editDevName' style='flex:1;' placeholder='Eigen naam (bijv. PC van Renzo)' value='" +
        esc(d.custom_name || "") +
        "' />" +
        "<select class='control-select' id='editDevType'>" +
        typeOptions +
        "</select>" +
        "<button class='btn btn-primary' id='saveDevBtn' type='button'>" +
        esc(t("save")) +
        "</button>" +
        "</div>" +
        "<div id='saveDevMsg' class='kpi-sub'></div>" +
        "</div>" +
        "<h3 style='margin:14px 0 8px;font-size:14px;'>Gebruikte Applicaties (24u)</h3>" +
        appsHtml;

      openDrawer(
        d.display_name,
        d.ip + (d.hostname ? " (" + d.hostname + ")" : ""),
        '<div class="device-icon-wrap" style="width:38px;height:38px;">' + Icons.getDeviceIcon(d.device_type) + "</div>",
        body
      );

      $("saveDevBtn").addEventListener("click", async function () {
        var newName = $("editDevName").value;
        var newType = $("editDevType").value;
        await api("/api/devices/" + encodeURIComponent(ip), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ custom_name: newName, device_type: newType }),
        });
        $("saveDevMsg").textContent = t("saved");
        loadOverview();
        if (state.tab === "devices") loadDevices();
      });
    } catch (err) {
      console.error("openDeviceDrawer fout:", err);
    }
  }

  /* ---- WebSocket Live Updates ---- */
  function connectWebSocket() {
    var proto = location.protocol === "https:" ? "wss:" : "ws:";
    try {
      var ws = new WebSocket(proto + "//" + location.host + "/ws/live");
      state.ws = ws;
      ws.onmessage = function (evt) {
        try {
          var msg = JSON.parse(evt.data);
          if (msg.type === "bandwidth") {
            $("topRx").textContent = formatBps(msg.rx_bps);
            $("topTx").textContent = formatBps(msg.tx_bps);
            if (state.bwInterface === "all" && state.tab === "overview") {
              state.bwSamples.push({ ts: msg.ts, rx_bps: msg.rx_bps, tx_bps: msg.tx_bps });
              if (state.bwSamples.length > 300) state.bwSamples.shift();
              drawBandwidthChart();
            }
          } else if (msg.type === "events" && state.tab === "activity" && !state.actPaused) {
            var tbody = $("activityTableBody");
            var items = (msg.items || []).filter(function (ev) {
              if (state.hideNoise && ev.is_noise) return false;
              if (state.actSource !== "all" && ev.source !== state.actSource) return false;
              return true;
            });
            if (items.length) {
              var rowsHtml = items.reverse().map(renderActivityRow).join("");
              tbody.insertAdjacentHTML("afterbegin", rowsHtml);
              while (tbody.children.length > 150) {
                tbody.removeChild(tbody.lastChild);
              }
            }
          }
        } catch (e) {}
      };
      ws.onclose = function () {
        setTimeout(connectWebSocket, 5000);
      };
    } catch (e) {}
  }

  /* ---- Event Wiring ---- */
  function init() {
    applyTheme();
    applyLanguage();
    setupChartTooltip();

    $("tabsBar").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-tab]");
      if (btn) switchTab(btn.getAttribute("data-tab"));
    });

    $("seeAllAppsBtn").addEventListener("click", function () {
      switchTab("apps");
    });
    $("seeAllDevicesBtn").addEventListener("click", function () {
      switchTab("devices");
    });
    $("goSettingsBtn").addEventListener("click", function () {
      switchTab("settings");
    });

    $("noiseToggle").addEventListener("change", function (e) {
      state.hideNoise = e.target.checked;
      if (state.tab === "overview") loadOverview();
      else if (state.tab === "apps") loadApps();
      else if (state.tab === "activity") loadActivity();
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
        if (state.tab === "devices") await loadDevices();
      } finally {
        $("scanBtnLabel").textContent = t("scan");
      }
    });

    $("bwWindowSelect").addEventListener("change", function (e) {
      state.bwWindow = Number(e.target.value) || 3600;
      loadOverview();
    });

    $("bwIfaceSelect").addEventListener("change", function (e) {
      state.bwInterface = e.target.value || "all";
      loadBandwidthOnly();
    });

    $("appWindowSelect").addEventListener("change", function (e) {
      state.appWindow = Number(e.target.value) || 86400;
      loadApps();
    });

    $("appSearchInput").addEventListener("input", function (e) {
      state.appSearch = e.target.value;
      loadApps();
    });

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
      $("zoneFilters").querySelectorAll(".chip").forEach(function (c) {
        c.classList.toggle("active", c === chip);
      });
      loadDevices();
    });

    $("deviceSearchInput").addEventListener("input", function (e) {
      state.deviceSearch = e.target.value;
      loadDevices();
    });

    $("refreshTopoBtn").addEventListener("click", async function () {
      await api("/api/topology/refresh", { method: "POST" });
      await loadTopology();
    });

    $("actSourceSelect").addEventListener("change", function (e) {
      state.actSource = e.target.value;
      loadActivity();
    });

    $("actSearchInput").addEventListener("input", function (e) {
      state.actSearch = e.target.value;
      loadActivity();
    });

    $("pauseActBtn").addEventListener("click", function () {
      state.actPaused = !state.actPaused;
      $("pauseActBtn").textContent = state.actPaused ? t("resume") : t("pause");
    });

    // Global click handlers for app cards and device rows
    document.body.addEventListener("click", function (e) {
      var appEl = e.target.closest("[data-app-id]");
      if (appEl) {
        openAppDrawer(appEl.getAttribute("data-app-id"));
        return;
      }
      var devEl = e.target.closest("[data-device-ip]");
      if (devEl) {
        openDeviceDrawer(devEl.getAttribute("data-device-ip"));
      }
    });

    $("drawerCloseBtn").addEventListener("click", closeDrawer);
    $("drawerBackdrop").addEventListener("click", function (e) {
      if (e.target === $("drawerBackdrop")) closeDrawer();
    });
    window.addEventListener("resize", drawBandwidthChart);

    // Laad default taal vanuit server als gebruiker nog niets heeft gekozen
    api("/api/settings")
      .then(function (s) {
        if (!localStorage.getItem("netscope_lang") && s.config && s.config.default_lang) {
          state.lang = s.config.default_lang;
          applyLanguage();
        }
      })
      .catch(function () {});

    loadOverview();
    loadSettingsAndContainers();
    connectWebSocket();

    setInterval(function () {
      if (state.tab === "overview") loadOverview();
      else if (state.tab === "apps") loadApps();
      else if (state.tab === "devices") loadDevices();
      else if (state.tab === "settings") loadSettingsAndContainers();
    }, 10000);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
