/* NetScope v2 Charts — Geavanceerde Bandbreedtegrafiek, Categorie-donut & Interactieve Topologiekaart */
(function (global) {
  "use strict";

  var Icons = global.NetScopeIcons;
  var esc = Icons.escapeHtml;

  function fmtBps(bps) {
    var v = Number(bps) || 0;
    if (v >= 1e9) return (v / 1e9).toFixed(2) + " Gbps";
    if (v >= 1e6) return (v / 1e6).toFixed(2) + " Mbps";
    if (v >= 1e3) return (v / 1e3).toFixed(1) + " Kbps";
    return Math.round(v) + " bps";
  }

  function fmtBytes(b) {
    var v = Number(b) || 0;
    if (v >= 1073741824) return (v / 1073741824).toFixed(2) + " GB";
    if (v >= 1048576) return (v / 1048576).toFixed(1) + " MB";
    if (v >= 1024) return (v / 1024).toFixed(1) + " KB";
    return Math.round(v) + " B";
  }

  function fmtTimeFull(ts) {
    if (!ts) return "-";
    var d = new Date(Number(ts) * 1000);
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  /* =========================================================
     1. Geavanceerde HiDPI Bandbreedtegrafiek
     ========================================================= */
  function BandwidthChart(opts) {
    this.canvas = document.getElementById(opts.canvasId);
    this.tooltip = document.getElementById(opts.tooltipId);
    this.resetBtn = opts.resetBtnId ? document.getElementById(opts.resetBtnId) : null;
    this.fetchContext = opts.fetchContext || null;
    this.getTheme = opts.getTheme || function () { return "dark"; };
    this.samples = [];
    this.summary = {};
    this.ifaceName = "all";
    this.zoomRange = null; // [startIdx, endIdx]
    this.hoverIdx = null;
    this.lockedIdx = null;
    this.dragStartPx = null;
    this.dragCurrentPx = null;
    this.ctxCache = {};
    this._bindEvents();
  }

  BandwidthChart.prototype.setData = function (samples, summary, ifaceName) {
    this.samples = samples || [];
    this.summary = summary || {};
    this.ifaceName = ifaceName || "all";
    if (this.zoomRange) {
      if (this.zoomRange[1] >= this.samples.length) {
        this.zoomRange = null;
      }
    }
    this.draw();
  };

  BandwidthChart.prototype.getVisibleSlice = function () {
    if (!this.samples.length) return { list: [], offset: 0 };
    if (!this.zoomRange) return { list: this.samples, offset: 0 };
    var a = Math.max(0, this.zoomRange[0]);
    var b = Math.min(this.samples.length - 1, this.zoomRange[1]);
    if (b - a < 2) return { list: this.samples, offset: 0 };
    return { list: this.samples.slice(a, b + 1), offset: a };
  };

  BandwidthChart.prototype.resetZoom = function () {
    this.zoomRange = null;
    this.lockedIdx = null;
    if (this.resetBtn) this.resetBtn.style.display = "none";
    this.hideTooltip();
    this.draw();
  };

  BandwidthChart.prototype.unlock = function () {
    if (this.lockedIdx !== null) {
      this.lockedIdx = null;
      this.hideTooltip();
      this.draw();
    }
  };

  BandwidthChart.prototype.hideTooltip = function () {
    if (this.tooltip) this.tooltip.style.display = "none";
  };

  BandwidthChart.prototype._geom = function () {
    var wrap = this.canvas.parentElement;
    var w = wrap.clientWidth || 700;
    var h = wrap.clientHeight || 235;
    var padL = 64, padR = 14, padT = 14, padB = 26;
    return { w: w, h: h, padL: padL, padR: padR, padT: padT, padB: padB, plotW: Math.max(40, w - padL - padR), plotH: Math.max(40, h - padT - padB) };
  };

  BandwidthChart.prototype.draw = function () {
    if (!this.canvas) return;
    var g = this._geom();
    var dpr = window.devicePixelRatio || 1;
    this.canvas.width = g.w * dpr;
    this.canvas.height = g.h * dpr;
    var ctx = this.canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, g.w, g.h);

    var isDark = this.getTheme() === "dark";
    var gridCol = isDark ? "rgba(148,163,184,0.12)" : "rgba(15,23,42,0.08)";
    var textCol = "#64748b";

    var vis = this.getVisibleSlice();
    var list = vis.list;
    var maxVal = 10000;
    for (var i = 0; i < list.length; i++) {
      maxVal = Math.max(maxVal, list[i].rx_bps || 0, list[i].tx_bps || 0);
    }
    maxVal *= 1.15;

    ctx.strokeStyle = gridCol;
    ctx.fillStyle = textCol;
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (var j = 0; j <= 4; j++) {
      var gy = g.padT + (g.plotH * j) / 4;
      ctx.beginPath();
      ctx.moveTo(g.padL, gy);
      ctx.lineTo(g.w - g.padR, gy);
      ctx.stroke();
      ctx.fillText(fmtBps(maxVal * (1 - j / 4)), g.padL - 8, gy);
    }

    if (list.length < 2) {
      ctx.textAlign = "center";
      ctx.fillText("Wachten op live bandbreedte-metingen...", g.padL + g.plotW / 2, g.padT + g.plotH / 2);
      return;
    }

    var tMin = list[0].ts;
    var tSpan = Math.max(1, list[list.length - 1].ts - tMin);
    function xFor(idx) {
      return g.padL + ((list[idx].ts - tMin) / tSpan) * g.plotW;
    }
    function yFor(val) {
      return g.padT + g.plotH - (Math.max(0, Number(val) || 0) / maxVal) * g.plotH;
    }

    // Detecteer grote tijdsgaten (> 3.5x interval of > 90s) om misleidende interpolatie te vermijden
    var segments = [];
    var curSeg = [0];
    for (var k = 1; k < list.length; k++) {
      var expectedInt = Number(list[k].interval_sec || 30);
      var gapThresh = Math.max(90, expectedInt * 4.5);
      if ((list[k].ts - list[k - 1].ts) > gapThresh) {
        segments.push(curSeg);
        curSeg = [k];
      } else {
        curSeg.push(k);
      }
    }
    segments.push(curSeg);

    function drawMetric(key, strokeCol, fillRgba) {
      segments.forEach(function (seg) {
        if (seg.length < 2) return;
        ctx.beginPath();
        for (var s = 0; s < seg.length; s++) {
          var idx = seg[s];
          var xx = xFor(idx);
          var yy = yFor(list[idx][key]);
          if (s === 0) ctx.moveTo(xx, yy);
          else ctx.lineTo(xx, yy);
        }
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = 2.1;
        ctx.stroke();

        ctx.lineTo(xFor(seg[seg.length - 1]), g.padT + g.plotH);
        ctx.lineTo(xFor(seg[0]), g.padT + g.plotH);
        ctx.closePath();
        ctx.fillStyle = fillRgba;
        ctx.fill();
      });
    }

    drawMetric("rx_bps", "#10b981", "rgba(16, 185, 129, 0.16)");
    drawMetric("tx_bps", "#38bdf8", "rgba(56, 189, 248, 0.13)");

    // Gemiddelde download lijn (subtiel gestippeld)
    if (this.summary && this.summary.avg_rx_bps > 0) {
      var avgY = yFor(this.summary.avg_rx_bps);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = "rgba(16, 185, 129, 0.45)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(g.padL, avgY);
      ctx.lineTo(g.w - g.padR, avgY);
      ctx.stroke();
      ctx.restore();
    }

    // Drag-to-zoom selectieregio
    if (this.dragStartPx !== null && this.dragCurrentPx !== null) {
      var xA = Math.max(g.padL, Math.min(this.dragStartPx, this.dragCurrentPx));
      var xB = Math.min(g.w - g.padR, Math.max(this.dragStartPx, this.dragCurrentPx));
      ctx.fillStyle = "rgba(56, 189, 248, 0.18)";
      ctx.fillRect(xA, g.padT, xB - xA, g.plotH);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1;
      ctx.strokeRect(xA, g.padT, xB - xA, g.plotH);
    }

    // Tijdas labels
    ctx.fillStyle = textCol;
    ctx.textBaseline = "top";
    [[0, "left"], [Math.floor((list.length - 1) / 2), "center"], [list.length - 1, "right"]].forEach(function (pair) {
      ctx.textAlign = pair[1];
      ctx.fillText(fmtTimeFull(list[pair[0]].ts), xFor(pair[0]), g.padT + g.plotH + 6);
    });

    // Crosshair & actieve punt-highlight (locked heeft voorrang)
    var activeGlobal = this.lockedIdx !== null ? this.lockedIdx : this.hoverIdx;
    if (activeGlobal !== null) {
      var localIdx = activeGlobal - vis.offset;
      if (localIdx >= 0 && localIdx < list.length) {
        var cx = xFor(localIdx);
        var ry = yFor(list[localIdx].rx_bps);
        var ty = yFor(list[localIdx].tx_bps);

        ctx.save();
        ctx.strokeStyle = this.lockedIdx !== null ? "#f59e0b" : "rgba(148,163,184,0.6)";
        ctx.lineWidth = 1;
        ctx.setLineDash(this.lockedIdx !== null ? [] : [3, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, g.padT);
        ctx.lineTo(cx, g.padT + g.plotH);
        ctx.stroke();
        ctx.restore();

        [{ y: ry, c: "#10b981" }, { y: ty, c: "#38bdf8" }].forEach(function (pt) {
          ctx.beginPath();
          ctx.arc(cx, pt.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = pt.c;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = isDark ? "#0b0f17" : "#ffffff";
          ctx.stroke();
        });
      }
    }
  };

  BandwidthChart.prototype._nearestIndex = function (clientX) {
    var rect = this.canvas.getBoundingClientRect();
    var g = this._geom();
    var vis = this.getVisibleSlice();
    var list = vis.list;
    if (list.length < 2) return null;
    var relX = Math.max(0, Math.min(g.plotW, clientX - rect.left - g.padL));
    var tMin = list[0].ts;
    var tSpan = Math.max(1, list[list.length - 1].ts - tMin);
    var targetTs = tMin + (relX / g.plotW) * tSpan;
    var best = 0;
    var bestDist = Infinity;
    for (var i = 0; i < list.length; i++) {
      var d = Math.abs(list[i].ts - targetTs);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return { globalIdx: vis.offset + best, localIdx: best, sample: list[best], relX: relX, rect: rect, geom: g };
  };

  BandwidthChart.prototype._renderTooltip = function (info) {
    if (!this.tooltip || !info) return;
    var s = info.sample;
    var rx = Number(s.rx_bps || 0);
    var tx = Number(s.tx_bps || 0);
    var total = rx + tx;
    var avgRx = Number((this.summary && this.summary.avg_rx_bps) || 0);
    var peakRx = Number((this.summary && this.summary.peak_rx_bps) || 0);
    var isSpike = avgRx > 0 && rx >= avgRx * 1.75 && rx >= 5e6;
    var pctAbove = avgRx > 0 ? Math.round(((rx - avgRx) / avgRx) * 100) : 0;

    var ctxData = this.ctxCache[s.ts];
    var ctxHtml = "";
    if (ctxData) {
      var domApp = ctxData.dominant_app ? esc(ctxData.dominant_app.app_name) : "Niet beschikbaar";
      ctxHtml =
        "<div class='tip-divider'></div>" +
        "<div class='tip-row'><span>Apparaten actief:</span><strong>" + esc(ctxData.active_devices) + "</strong></div>" +
        "<div class='tip-row'><span>Verbindingen:</span><strong>" + esc(ctxData.active_connections) + "</strong></div>" +
        "<div class='tip-row'><span>Dominante app:</span><strong>" + domApp + "</strong></div>";
    } else if (this.fetchContext) {
      ctxHtml = "<div class='tip-divider'></div><div class='kpi-sub'>Context laden...</div>";
      var self = this;
      this.fetchContext(s.ts).then(function (res) {
        self.ctxCache[s.ts] = res;
        if ((self.lockedIdx === info.globalIdx || self.hoverIdx === info.globalIdx) && self.tooltip.style.display === "block") {
          self._renderTooltip(info);
        }
      }).catch(function () {});
    }

    var lockHint = this.lockedIdx !== null ? "📌 Vastgezet (Esc om te sluiten)" : "Klik om vast te zetten • Sleep om te zoomen";
    var spikeBadge = isSpike
      ? "<div class='tip-spike'>⚡ Verkeerspiek: +" + pctAbove + "% boven gemiddelde (" + fmtBps(rx - avgRx) + " extra, Download)</div>"
      : "";

    this.tooltip.innerHTML =
      "<div class='tip-head'><strong>" + fmtTimeFull(s.ts) + "</strong> <span class='mono'>" + esc(this.ifaceName) + " • " + esc(s.interval_sec || 2) + "s</span></div>" +
      spikeBadge +
      "<div class='tip-row'><span style='color:#10b981;'>↓ Download:</span><strong class='num'>" + fmtBps(rx) + "</strong></div>" +
      "<div class='tip-row'><span style='color:#38bdf8;'>↑ Upload:</span><strong class='num'>" + fmtBps(tx) + "</strong></div>" +
      "<div class='tip-row'><span>Totaal:</span><strong class='num'>" + fmtBps(total) + "</strong></div>" +
      "<div class='tip-row'><span>Interval data:</span><span class='num'>↓ " + fmtBytes(s.rx_bytes_delta || 0) + " / ↑ " + fmtBytes(s.tx_bytes_delta || 0) + "</span></div>" +
      "<div class='tip-row'><span>Pakketten/sec:</span><span class='num'>" + Math.round(s.rx_pps || 0) + " rx / " + Math.round(s.tx_pps || 0) + " tx pps</span></div>" +
      "<div class='tip-row'><span>Gem. / Piek RX:</span><span class='num'>" + fmtBps(avgRx) + " / " + fmtBps(peakRx) + "</span></div>" +
      ctxHtml +
      "<div class='tip-foot'>" + lockHint + "</div>";

    this.tooltip.style.display = "block";
    var tipW = this.tooltip.offsetWidth || 235;
    var tipH = this.tooltip.offsetHeight || 190;
    var x = info.geom.padL + info.relX + 14;
    if (x + tipW > info.rect.width - 8) {
      x = Math.max(8, info.geom.padL + info.relX - tipW - 14);
    }
    var y = Math.max(6, Math.min(info.rect.height - tipH - 6, 12));
    this.tooltip.style.left = x + "px";
    this.tooltip.style.top = y + "px";
  };

  BandwidthChart.prototype._bindEvents = function () {
    if (!this.canvas) return;
    var self = this;

    this.canvas.addEventListener("mousedown", function (e) {
      var rect = self.canvas.getBoundingClientRect();
      self.dragStartPx = e.clientX - rect.left;
      self.dragCurrentPx = self.dragStartPx;
    });

    window.addEventListener("mousemove", function (e) {
      if (self.dragStartPx !== null) {
        var rect = self.canvas.getBoundingClientRect();
        self.dragCurrentPx = e.clientX - rect.left;
        self.draw();
      }
    });

    window.addEventListener("mouseup", function (e) {
      if (self.dragStartPx === null) return;
      var rect = self.canvas.getBoundingClientRect();
      var endPx = e.clientX - rect.left;
      var delta = Math.abs(endPx - self.dragStartPx);
      var a = self._nearestIndex(rect.left + Math.min(self.dragStartPx, endPx));
      var b = self._nearestIndex(rect.left + Math.max(self.dragStartPx, endPx));
      self.dragStartPx = null;
      self.dragCurrentPx = null;

      if (delta > 16 && a && b && b.globalIdx - a.globalIdx >= 3) {
        self.zoomRange = [a.globalIdx, b.globalIdx];
        self.lockedIdx = null;
        if (self.resetBtn) self.resetBtn.style.display = "inline-flex";
        self.draw();
      } else {
        self.draw();
      }
    });

    this.canvas.addEventListener("mousemove", function (e) {
      if (self.dragStartPx !== null || self.lockedIdx !== null) return;
      var info = self._nearestIndex(e.clientX);
      if (!info) return;
      self.hoverIdx = info.globalIdx;
      self.draw();
      self._renderTooltip(info);
    });

    this.canvas.addEventListener("mouseleave", function () {
      if (self.lockedIdx !== null) return;
      self.hoverIdx = null;
      self.hideTooltip();
      self.draw();
    });

    this.canvas.addEventListener("click", function (e) {
      var info = self._nearestIndex(e.clientX);
      if (!info) return;
      if (self.lockedIdx === info.globalIdx) {
        self.unlock();
      } else {
        self.lockedIdx = info.globalIdx;
        self.draw();
        self._renderTooltip(info);
      }
    });

    if (this.resetBtn) {
      this.resetBtn.addEventListener("click", function () {
        self.resetZoom();
      });
    }
  };

  /* =========================================================
     2. Categorie Donut SVG
     ========================================================= */
  var CAT_COLORS = {
    streaming: "#f43f5e",
    gaming: "#10b981",
    messaging: "#818cf8",
    social: "#ec4899",
    cloud: "#38bdf8",
    dev: "#06b6d4",
    smarthome: "#f59e0b",
    shopping: "#a855f7",
    finance: "#fb923c",
    ads: "#eab308",
    system: "#64748b",
    other: "#475569",
  };

  function renderCategoryDonut(container, categories, onSelect) {
    if (!container) return;
    var list = (categories || []).filter(function (c) { return (c.cnt || 0) > 0; });
    if (!list.length) {
      container.innerHTML = "<div class='empty-state'>Nog geen categorie-data.</div>";
      return;
    }
    var total = list.reduce(function (acc, c) { return acc + Number(c.cnt || 0); }, 0);
    var r = 42, cx = 54, cy = 54, circ = 2 * Math.PI * r;
    var offset = 0;
    var circles = list.slice(0, 7).map(function (c) {
      var frac = (c.cnt || 0) / total;
      var dash = frac * circ;
      var col = CAT_COLORS[c.category] || "#64748b";
      var seg =
        "<circle class='donut-seg' data-cat='" + esc(c.category) + "' cx='" + cx + "' cy='" + cy + "' r='" + r + "'" +
        " fill='transparent' stroke='" + col + "' stroke-width='14'" +
        " stroke-dasharray='" + dash.toFixed(2) + " " + circ.toFixed(2) + "'" +
        " stroke-dashoffset='" + (-offset).toFixed(2) + "' style='cursor:pointer;'/>";
      offset += dash;
      return seg;
    }).join("");

    var svg =
      "<svg viewBox='0 0 108 108' width='112' height='112' style='transform:rotate(-90deg);flex-shrink:0;'>" +
      "<circle cx='" + cx + "' cy='" + cy + "' r='" + r + "' fill='transparent' stroke='rgba(148,163,184,0.12)' stroke-width='14'/>" +
      circles +
      "</svg>";

    var legend = list.slice(0, 7).map(function (c) {
      var pct = Math.round(((c.cnt || 0) / total) * 100);
      var col = CAT_COLORS[c.category] || "#64748b";
      return (
        "<div class='donut-leg-row' data-cat='" + esc(c.category) + "'>" +
        "<span class='swatch' style='background:" + col + ";'></span>" +
        "<span style='flex:1;text-transform:capitalize;'>" + esc(c.category) + "</span>" +
        "<strong class='num'>" + pct + "%</strong>" +
        "</div>"
      );
    }).join("");

    container.innerHTML = "<div class='donut-wrap'>" + svg + "<div class='donut-legend'>" + legend + "</div></div>";
    if (onSelect) {
      container.querySelectorAll("[data-cat]").forEach(function (el) {
        el.addEventListener("click", function () {
          onSelect(el.getAttribute("data-cat"));
        });
      });
    }
  }

  /* =========================================================
     3. Interactieve Netwerktopologiekaart (Zoom, Pan, Nodes)
     ========================================================= */
  function TopologyCanvas(container, onSelectDevice) {
    this.container = container;
    this.onSelectDevice = onSelectDevice;
    this.scale = 1;
    this.tx = 0;
    this.ty = 0;
    this.dragging = false;
    this.dragX = 0;
    this.dragY = 0;
    this.svgEl = null;
    this.viewportEl = null;
  }

  TopologyCanvas.prototype.render = function (topo, devices, containers) {
    if (!this.container) return;
    var devs = devices || [];
    var lanDevs = devs.filter(function (d) {
      return d.subnet_zone === "inner_lan" && d.ip !== topo.inner_gateway && d.ip !== topo.host_ip;
    }).slice(0, 12);
    var modemDevs = devs.filter(function (d) {
      return d.subnet_zone === "outer_nat" && d.ip !== topo.outer_gateway;
    }).slice(0, 6);
    var dockerDevs = devs.filter(function (d) {
      return d.subnet_zone === "docker";
    }).slice(0, 8);

    var w = 960;
    var h = 520;
    var nodes = [];
    var edges = [];

    // Laag 1: Internet WAN
    nodes.push({ id: "wan", x: 480, y: 48, title: "Internet / WAN", sub: topo.public_ip || "1.1.1.1", zone: "external", ok: true, clickable: false });
    // Laag 2: Modem (Hop 2)
    var hasOuter = Boolean(topo.outer_gateway && topo.outer_gateway !== topo.inner_gateway);
    if (hasOuter) {
      nodes.push({ id: "modem", x: 480, y: 148, title: "Hop 2 • Modem NAT", sub: topo.outer_gateway, zone: "outer_nat", ok: true, ip: topo.outer_gateway, clickable: true });
      edges.push({ from: "wan", to: "modem", confirmed: true, label: "WAN" });
    }
    // Laag 3: Router (Hop 1)
    var routerY = hasOuter ? 255 : 175;
    nodes.push({ id: "router", x: 480, y: routerY, title: "Hop 1 • Eigen Router", sub: topo.inner_gateway || "Gateway", zone: "inner_lan", ok: true, ip: topo.inner_gateway, clickable: true });
    edges.push({ from: hasOuter ? "modem" : "wan", to: "router", confirmed: true, label: hasOuter ? "Double NAT" : "WAN", warn: hasOuter });

    // Modem-apparaten (linksboven onder modem)
    modemDevs.forEach(function (d, idx) {
      var nx = 110 + idx * 145;
      var ny = 148 + (idx % 2) * 58;
      if (nx > 310) nx = 110 + (idx % 2) * 145;
      var nid = "m_" + d.ip;
      nodes.push({ id: nid, x: nx, y: ny, title: d.display_name, sub: d.ip, zone: "outer_nat", ok: d.status === "online", ip: d.ip, clickable: true });
      edges.push({ from: "modem", to: nid, confirmed: false, dashed: d.connection_type === "wireless" });
    });

    // Wings Server + LAN Clients
    var serverX = 760;
    var serverY = routerY + 110;
    nodes.push({ id: "server", x: serverX, y: serverY, title: "Wings / NetScope", sub: topo.host_ip || "Server", zone: "inner_lan", ok: true, ip: topo.host_ip, clickable: Boolean(topo.host_ip) });
    edges.push({ from: "router", to: "server", confirmed: true, label: topo.interface_1 || "LAN" });

    // Docker / Pterodactyl onder Server
    dockerDevs.forEach(function (d, idx) {
      var col = idx % 2;
      var row = Math.floor(idx / 2);
      var nid = "dk_" + d.ip;
      nodes.push({
        id: nid,
        x: 685 + col * 155,
        y: serverY + 95 + row * 62,
        title: d.display_name,
        sub: d.ip,
        zone: "docker",
        ok: d.status === "online",
        ip: d.ip,
        clickable: true,
      });
      edges.push({ from: "server", to: nid, confirmed: true, label: topo.interface_2 || "pterodactyl0" });
    });

    // LAN Clients links & midden onder Router
    lanDevs.forEach(function (d, idx) {
      var col = idx % 3;
      var row = Math.floor(idx / 3);
      var nid = "l_" + d.ip;
      nodes.push({
        id: nid,
        x: 110 + col * 175,
        y: routerY + 110 + row * 68,
        title: d.display_name,
        sub: d.ip,
        zone: "inner_lan",
        ok: d.status === "online",
        ip: d.ip,
        clickable: true,
      });
      edges.push({ from: "router", to: nid, confirmed: false, dashed: d.connection_type === "wireless" });
    });

    var nodeMap = {};
    nodes.forEach(function (n) { nodeMap[n.id] = n; });

    var edgeSvg = edges.map(function (e) {
      var a = nodeMap[e.from], b = nodeMap[e.to];
      if (!a || !b) return "";
      var stroke = e.warn ? "#f59e0b" : e.confirmed ? "#38bdf8" : "#64748b";
      var dash = (e.dashed || !e.confirmed) ? " stroke-dasharray='5 4'" : "";
      var midX = (a.x + b.x) / 2;
      var midY = (a.y + b.y) / 2;
      var lbl = e.label
        ? "<text x='" + midX + "' y='" + (midY - 5) + "' text-anchor='middle' fill='" + stroke + "' font-size='10' font-weight='600'>" + esc(e.label) + "</text>"
        : "";
      return "<line x1='" + a.x + "' y1='" + a.y + "' x2='" + b.x + "' y2='" + b.y + "' stroke='" + stroke + "' stroke-width='" + (e.confirmed ? "2.2" : "1.4") + "' opacity='0.75'" + dash + "/>" + lbl;
    }).join("");

    var zoneFill = {
      inner_lan: "#0f2338",
      outer_nat: "#2b1d0b",
      docker: "#1c1b3a",
      external: "#18212f",
    };
    var zoneStroke = {
      inner_lan: "#38bdf8",
      outer_nat: "#f59e0b",
      docker: "#818cf8",
      external: "#64748b",
    };

    var nodeSvg = nodes.map(function (n) {
      var bw = 148, bh = 46;
      var x = n.x - bw / 2, y = n.y - bh / 2;
      var fill = zoneFill[n.zone] || "#151e2e";
      var stroke = zoneStroke[n.zone] || "#475569";
      var dotCol = n.ok ? "#10b981" : "#f43f5e";
      var titleShort = n.title.length > 18 ? n.title.slice(0, 17) + "…" : n.title;
      return (
        "<g class='topo-svg-node' data-ip='" + esc(n.ip || "") + "' style='cursor:" + (n.clickable ? "pointer" : "grab") + ";'>" +
        "<rect x='" + x + "' y='" + y + "' width='" + bw + "' height='" + bh + "' rx='9' fill='" + fill + "' stroke='" + stroke + "' stroke-width='1.5'/>" +
        "<circle cx='" + (x + 12) + "' cy='" + (y + 15) + "' r='3.5' fill='" + dotCol + "'/>" +
        "<text x='" + (x + 21) + "' y='" + (y + 18) + "' fill='#f1f5f9' font-size='11.5' font-weight='700'>" + esc(titleShort) + "</text>" +
        "<text x='" + (x + 12) + "' y='" + (y + 34) + "' fill='#94a3b8' font-size='10.5' font-family='ui-monospace, monospace'>" + esc(n.sub) + "</text>" +
        "</g>"
      );
    }).join("");

    this.container.innerHTML =
      "<div class='topo-toolbar'>" +
      "<button type='button' class='btn' data-topo-act='zoomin'>+</button>" +
      "<button type='button' class='btn' data-topo-act='zoomout'>−</button>" +
      "<button type='button' class='btn' data-topo-act='fit'>Passend</button>" +
      "<span class='kpi-sub' style='margin-left:8px;'>Doorgetrokken = bevestigde verbinding • Gestippeld = LAN / Wi-Fi • Klik op node voor details</span>" +
      "</div>" +
      "<svg class='topo-svg' viewBox='0 0 " + w + " " + h + "'>" +
      "<g class='topo-viewport'>" + edgeSvg + nodeSvg + "</g>" +
      "</svg>";

    this.svgEl = this.container.querySelector(".topo-svg");
    this.viewportEl = this.container.querySelector(".topo-viewport");
    this.fit();
    this._bindInteractions();
  };

  TopologyCanvas.prototype._applyTransform = function () {
    if (this.viewportEl) {
      this.viewportEl.setAttribute("transform", "translate(" + this.tx + " " + this.ty + ") scale(" + this.scale + ")");
    }
  };

  TopologyCanvas.prototype.fit = function () {
    this.scale = 1;
    this.tx = 0;
    this.ty = 0;
    this._applyTransform();
  };

  TopologyCanvas.prototype._bindInteractions = function () {
    var self = this;
    this.container.querySelectorAll("[data-topo-act]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var act = btn.getAttribute("data-topo-act");
        if (act === "zoomin") self.scale = Math.min(2.4, self.scale * 1.2);
        else if (act === "zoomout") self.scale = Math.max(0.55, self.scale / 1.2);
        else self.fit();
        self._applyTransform();
      });
    });

    if (this.svgEl) {
      this.svgEl.addEventListener("wheel", function (e) {
        e.preventDefault();
        var factor = e.deltaY < 0 ? 1.12 : 0.89;
        self.scale = Math.max(0.5, Math.min(2.6, self.scale * factor));
        self._applyTransform();
      }, { passive: false });

      this.svgEl.addEventListener("mousedown", function (e) {
        if (e.target.closest(".topo-svg-node")) return;
        self.dragging = true;
        self.dragX = e.clientX;
        self.dragY = e.clientY;
      });

      window.addEventListener("mousemove", function (e) {
        if (!self.dragging) return;
        self.tx += (e.clientX - self.dragX);
        self.ty += (e.clientY - self.dragY);
        self.dragX = e.clientX;
        self.dragY = e.clientY;
        self._applyTransform();
      });

      window.addEventListener("mouseup", function () {
        self.dragging = false;
      });
    }

    this.container.querySelectorAll(".topo-svg-node").forEach(function (g) {
      g.addEventListener("click", function () {
        var ip = g.getAttribute("data-ip");
        if (ip && self.onSelectDevice) self.onSelectDevice(ip);
      });
    });
  };

  global.NetScopeCharts = {
    BandwidthChart: BandwidthChart,
    TopologyCanvas: TopologyCanvas,
    renderCategoryDonut: renderCategoryDonut,
    fmtBps: fmtBps,
    fmtBytes: fmtBytes,
    fmtTimeFull: fmtTimeFull,
  };
})(typeof window !== "undefined" ? window : globalThis);
