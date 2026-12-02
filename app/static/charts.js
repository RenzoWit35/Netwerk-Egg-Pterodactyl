/* NetScope v2 Charts — Fluid HiDPI Grafieken, Tijdlijnen, Sparklines & Interactieve Topologiekaart */
(function (global) {
  "use strict";

  var Icons = global.NetScopeIcons || {};
  var esc = Icons.escapeHtml || function (s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  };

  /* =========================================================
     Gedeelde Formatters & Thema-helpers (100% offline)
     ========================================================= */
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

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function fmtTimeFull(ts) {
    if (!ts) return "-";
    var d = new Date(Number(ts) * 1000);
    return pad2(d.getHours()) + ":" + pad2(d.getMinutes()) + ":" + pad2(d.getSeconds());
  }

  function fmtTime(ts, spanSec) {
    if (!ts) return "-";
    var d = new Date(Number(ts) * 1000);
    var span = Number(spanSec);
    if (!isFinite(span) || span <= 900) {
      return pad2(d.getHours()) + ":" + pad2(d.getMinutes()) + ":" + pad2(d.getSeconds());
    }
    if (span <= 129600) {
      return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
    }
    return pad2(d.getDate()) + "-" + pad2(d.getMonth() + 1) + " " + pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }

  function fmtCompactInt(n) {
    var v = Number(n) || 0;
    if (v >= 1e6) return (v / 1e6).toFixed(1) + "M";
    if (v >= 1e4) return (v / 1e3).toFixed(1) + "k";
    if (v >= 1e3) return (v / 1e3).toFixed(1) + "k";
    return String(Math.round(v));
  }

  function readCssVar(styles, name, fallback) {
    if (!styles) return fallback;
    var val = styles.getPropertyValue(name);
    return val ? val.trim() : fallback;
  }

  function getThemeColors(getThemeFn) {
    var attrTheme = (typeof document !== "undefined" && document.documentElement)
      ? document.documentElement.getAttribute("data-theme")
      : null;
    var theme = (typeof getThemeFn === "function" ? getThemeFn() : null) || attrTheme || "dark";
    var isDark = theme !== "light";
    var styles = (typeof window !== "undefined" && window.getComputedStyle && document.documentElement)
      ? window.getComputedStyle(document.documentElement)
      : null;

    return {
      isDark: isDark,
      bg: readCssVar(styles, "--bg", isDark ? "#0b0f17" : "#f1f5f9"),
      bgElevated: readCssVar(styles, "--bg-elevated", isDark ? "#111827" : "#ffffff"),
      bgCard: readCssVar(styles, "--bg-card", isDark ? "#151e2e" : "#ffffff"),
      bgHover: readCssVar(styles, "--bg-hover", isDark ? "#1c283d" : "#f8fafc"),
      border: readCssVar(styles, "--border", isDark ? "#243047" : "#e2e8f0"),
      text: readCssVar(styles, "--text", isDark ? "#f1f5f9" : "#0f172a"),
      textMuted: readCssVar(styles, "--text-muted", isDark ? "#94a3b8" : "#475569"),
      textSoft: readCssVar(styles, "--text-soft", "#64748b"),
      accent: readCssVar(styles, "--accent", isDark ? "#38bdf8" : "#0284c7"),
      emerald: readCssVar(styles, "--emerald", isDark ? "#10b981" : "#059669"),
      amber: readCssVar(styles, "--amber", isDark ? "#f59e0b" : "#d97706"),
      indigo: readCssVar(styles, "--indigo", isDark ? "#818cf8" : "#4f46e5"),
      rose: readCssVar(styles, "--rose", isDark ? "#f43f5e" : "#e11d48"),
      topoLan: readCssVar(styles, "--topo-node-lan", isDark ? "#0f2338" : "#e0f2fe"),
      topoModem: readCssVar(styles, "--topo-node-modem", isDark ? "#2b1d0b" : "#fef3c7"),
      topoDocker: readCssVar(styles, "--topo-node-docker", isDark ? "#1c1b3a" : "#e0e7ff"),
      topoExt: readCssVar(styles, "--topo-node-ext", isDark ? "#18212f" : "#f1f5f9"),
      grid: isDark ? "rgba(148, 163, 184, 0.13)" : "rgba(15, 23, 42, 0.08)",
      crosshair: isDark ? "rgba(148, 163, 184, 0.55)" : "rgba(15, 23, 42, 0.38)",
    };
  }

  function colorWithAlpha(color, alpha) {
    if (!color) return "rgba(56, 189, 248, " + alpha + ")";
    var c = String(color).trim();
    if (c.charAt(0) === "#") {
      var hex = c.slice(1);
      if (hex.length === 3) {
        hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
      }
      if (hex.length === 6) {
        var r = parseInt(hex.slice(0, 2), 16);
        var g = parseInt(hex.slice(2, 4), 16);
        var b = parseInt(hex.slice(4, 6), 16);
        return "rgba(" + r + ", " + g + ", " + b + ", " + alpha + ")";
      }
    }
    var m = c.match(/^rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
    if (m) {
      return "rgba(" + m[1] + ", " + m[2] + ", " + m[3] + ", " + alpha + ")";
    }
    return c;
  }

  function niceAxisMax(rawMax, ticks, minCeiling) {
    var ceiling = Math.max(Number(rawMax) || 0, Number(minCeiling) || 1);
    var roughStep = ceiling / Math.max(1, ticks);
    var mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
    var norm = roughStep / mag;
    var stepNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    var step = stepNorm * mag;
    return {
      step: step,
      max: Math.max(step * ticks, Math.ceil(ceiling / step) * step),
    };
  }

  function attachResizeObserver(targetEl, callback) {
    if (!targetEl || typeof callback !== "function") return null;
    var rafId = null;
    function schedule() {
      if (rafId !== null) return;
      rafId = global.requestAnimationFrame(function () {
        rafId = null;
        callback();
      });
    }
    if (typeof ResizeObserver !== "undefined") {
      var ro = new ResizeObserver(schedule);
      ro.observe(targetEl);
      return {
        disconnect: function () {
          ro.disconnect();
          if (rafId !== null) global.cancelAnimationFrame(rafId);
        },
      };
    }
    global.addEventListener("resize", schedule);
    return {
      disconnect: function () {
        global.removeEventListener("resize", schedule);
        if (rafId !== null) global.cancelAnimationFrame(rafId);
      },
    };
  }

  function attachThemeObserver(callback) {
    if (typeof MutationObserver === "undefined" || !document.documentElement) return null;
    var mo = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        if (muts[i].attributeName === "data-theme") {
          callback();
          break;
        }
      }
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return mo;
  }

  function drawRoundedTopRect(ctx, x, y, w, h, r) {
    if (w <= 0 || h <= 0) return;
    var rad = Math.max(0, Math.min(r, w / 2, h));
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + rad);
    if (rad > 0) ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.lineTo(x + w - rad, y);
    if (rad > 0) ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    ctx.fill();
  }

  function positionTooltip(tooltipEl, anchorX, anchorY, containerW, containerH) {
    if (!tooltipEl) return;
    tooltipEl.style.display = "block";
    var tipW = tooltipEl.offsetWidth || 235;
    var tipH = tooltipEl.offsetHeight || 160;
    var x = anchorX + 14;
    if (x + tipW > containerW - 8) {
      x = Math.max(8, anchorX - tipW - 14);
    }
    var y = Math.max(6, Math.min(containerH - tipH - 6, anchorY));
    tooltipEl.style.left = Math.round(x) + "px";
    tooltipEl.style.top = Math.round(y) + "px";
  }

  /* =========================================================
     1. Geavanceerde HiDPI Bandbreedtegrafiek (BandwidthChart)
     ========================================================= */
  function BandwidthChart(opts) {
    opts = opts || {};
    this.canvas = document.getElementById(opts.canvasId);
    this.tooltip = document.getElementById(opts.tooltipId);
    this.resetBtn = opts.resetBtnId ? document.getElementById(opts.resetBtnId) : null;
    this.fetchContext = opts.fetchContext || null;
    this.getTheme = opts.getTheme || function () {
      return (document.documentElement && document.documentElement.getAttribute("data-theme")) || "dark";
    };
    this.samples = [];
    this.summary = {};
    this.ifaceName = "all";
    this.zoomRange = null; // [startIdx, endIdx]
    this.hoverIdx = null;
    this.lockedIdx = null;
    this.dragStartPx = null;
    this.dragCurrentPx = null;
    this.ctxCache = {};
    this._ro = null;
    this._themeMo = null;
    this._bindEvents();

    var self = this;
    if (this.canvas && this.canvas.parentElement) {
      this._ro = attachResizeObserver(this.canvas.parentElement, function () {
        self.draw();
      });
    }
    this._themeMo = attachThemeObserver(function () {
      self.draw();
    });
  }

  BandwidthChart.prototype.setData = function (samples, summary, ifaceName) {
    this.samples = samples || [];
    this.summary = summary || {};
    this.ifaceName = ifaceName || "all";
    if (this.zoomRange && this.zoomRange[1] >= this.samples.length) {
      this.zoomRange = null;
      if (this.resetBtn) this.resetBtn.style.display = "none";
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
    if (!this.canvas || !this.canvas.parentElement) return null;
    var wrap = this.canvas.parentElement;
    var w = wrap.clientWidth;
    var h = wrap.clientHeight;
    if (!w || !h || w <= 0 || h <= 0) return null;
    var padL = w < 480 ? 54 : 68;
    var padR = 16;
    var padT = 16;
    var padB = 26;
    return {
      w: w,
      h: h,
      padL: padL,
      padR: padR,
      padT: padT,
      padB: padB,
      plotW: Math.max(40, w - padL - padR),
      plotH: Math.max(40, h - padT - padB),
    };
  };

  BandwidthChart.prototype.draw = function () {
    if (!this.canvas) return;
    var g = this._geom();
    if (!g) return;

    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(g.w * dpr);
    this.canvas.height = Math.round(g.h * dpr);
    var ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, g.w, g.h);

    var colors = getThemeColors(this.getTheme);
    var vis = this.getVisibleSlice();
    var list = vis.list;

    var rawMax = 0;
    var peakRxVal = -1;
    var peakRxIdx = -1;
    for (var i = 0; i < list.length; i++) {
      var rxv = Number(list[i].rx_bps || 0);
      var txv = Number(list[i].tx_bps || 0);
      if (rxv > rawMax) rawMax = rxv;
      if (txv > rawMax) rawMax = txv;
      if (rxv > peakRxVal) {
        peakRxVal = rxv;
        peakRxIdx = i;
      }
    }

    var yTicks = g.plotH >= 200 ? 5 : 4;
    var axis = niceAxisMax(rawMax * 1.12, yTicks, 10000);
    var maxVal = axis.max;

    // Horizontale gridlines (0.5px crisp) + Y-as labels
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    ctx.fillStyle = colors.textSoft;
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (var j = 0; j <= yTicks; j++) {
      var gy = Math.floor(g.padT + (g.plotH * j) / yTicks) + 0.5;
      ctx.beginPath();
      ctx.moveTo(g.padL, gy);
      ctx.lineTo(g.w - g.padR, gy);
      ctx.stroke();
      ctx.fillText(fmtBps(maxVal * (1 - j / yTicks)), g.padL - 8, gy);
    }

    if (list.length < 2) {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = colors.textMuted;
      ctx.fillText("Wachten op live bandbreedte-metingen...", g.padL + g.plotW / 2, g.padT + g.plotH / 2);
      return;
    }

    var tMin = Number(list[0].ts);
    var tMax = Number(list[list.length - 1].ts);
    var tSpan = Math.max(1, tMax - tMin);
    function xForTs(ts) {
      return g.padL + ((ts - tMin) / tSpan) * g.plotW;
    }
    function xFor(idx) {
      return xForTs(Number(list[idx].ts));
    }
    function yFor(val) {
      return g.padT + g.plotH - (Math.max(0, Number(val) || 0) / maxVal) * g.plotH;
    }

    // Detecteer tijdsgaten (> 4.5x interval of > 90s) om misleidende interpolatie te vermijden
    var segments = [];
    var curSeg = [0];
    for (var k = 1; k < list.length; k++) {
      var expectedInt = Number(list[k].interval_sec || 30);
      var gapThresh = Math.max(90, expectedInt * 4.5);
      if ((Number(list[k].ts) - Number(list[k - 1].ts)) > gapThresh) {
        segments.push(curSeg);
        curSeg = [k];
      } else {
        curSeg.push(k);
      }
    }
    segments.push(curSeg);

    function drawMetric(key, strokeCol, topAlpha, botAlpha) {
      var grad = ctx.createLinearGradient(0, g.padT, 0, g.padT + g.plotH);
      grad.addColorStop(0, colorWithAlpha(strokeCol, topAlpha));
      grad.addColorStop(1, colorWithAlpha(strokeCol, botAlpha));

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
        ctx.lineWidth = 2;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.stroke();

        ctx.lineTo(xFor(seg[seg.length - 1]), g.padT + g.plotH);
        ctx.lineTo(xFor(seg[0]), g.padT + g.plotH);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
      });
    }

    drawMetric("rx_bps", colors.emerald, colors.isDark ? 0.28 : 0.22, 0.01);
    drawMetric("tx_bps", colors.accent, colors.isDark ? 0.22 : 0.16, 0.01);

    // Gemiddelde download lijn (gestippeld + inline label)
    if (this.summary && Number(this.summary.avg_rx_bps) > 0) {
      var avgRx = Number(this.summary.avg_rx_bps);
      var avgY = Math.floor(yFor(avgRx)) + 0.5;
      if (avgY >= g.padT && avgY <= g.padT + g.plotH) {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = colorWithAlpha(colors.emerald, 0.55);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(g.padL, avgY);
        ctx.lineTo(g.w - g.padR, avgY);
        ctx.stroke();
        ctx.setLineDash([]);

        var avgTxt = "Gem. ↓ " + fmtBps(avgRx);
        ctx.font = "600 10px Inter, system-ui, sans-serif";
        var tw = ctx.measureText(avgTxt).width;
        var pillW = tw + 10;
        var pillH = 16;
        var px = g.w - g.padR - pillW - 4;
        var py = Math.max(g.padT + 2, avgY - pillH - 3);
        ctx.fillStyle = colorWithAlpha(colors.bgElevated, 0.9);
        ctx.strokeStyle = colorWithAlpha(colors.emerald, 0.45);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.rect(px, py, pillW, pillH);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = colors.emerald;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(avgTxt, px + 5, py + pillH / 2 + 0.5);
        ctx.restore();
      }
    }

    // Peak RX marker dot
    if (peakRxIdx >= 0 && peakRxVal > 0) {
      var pkX = xFor(peakRxIdx);
      var pkY = yFor(peakRxVal);
      ctx.save();
      ctx.beginPath();
      ctx.arc(pkX, pkY, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = colorWithAlpha(colors.emerald, 0.22);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(pkX, pkY, 3, 0, Math.PI * 2);
      ctx.fillStyle = colors.emerald;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = colors.bgCard;
      ctx.stroke();
      ctx.restore();
    }

    // Drag-to-zoom selectieregio
    if (this.dragStartPx !== null && this.dragCurrentPx !== null) {
      var xA = Math.max(g.padL, Math.min(this.dragStartPx, this.dragCurrentPx));
      var xB = Math.min(g.w - g.padR, Math.max(this.dragStartPx, this.dragCurrentPx));
      ctx.fillStyle = colorWithAlpha(colors.accent, 0.18);
      ctx.fillRect(xA, g.padT, xB - xA, g.plotH);
      ctx.strokeStyle = colors.accent;
      ctx.lineWidth = 1;
      ctx.strokeRect(xA, g.padT, xB - xA, g.plotH);
    }

    // Dynamische X-as labels
    var xTickCount = Math.max(3, Math.min(10, Math.floor(g.plotW / 145)));
    ctx.fillStyle = colors.textSoft;
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textBaseline = "top";
    for (var t = 0; t < xTickCount; t++) {
      var frac = xTickCount === 1 ? 0 : t / (xTickCount - 1);
      var tickTs = tMin + frac * tSpan;
      var txPos = g.padL + frac * g.plotW;
      ctx.textAlign = t === 0 ? "left" : (t === xTickCount - 1 ? "right" : "center");
      ctx.fillText(fmtTime(tickTs, tSpan), txPos, g.padT + g.plotH + 6);
    }

    // Crosshair & actieve punt-highlight (locked heeft voorrang)
    var activeGlobal = this.lockedIdx !== null ? this.lockedIdx : this.hoverIdx;
    if (activeGlobal !== null) {
      var localIdx = activeGlobal - vis.offset;
      if (localIdx >= 0 && localIdx < list.length) {
        var cx = Math.floor(xFor(localIdx)) + 0.5;
        var ry = yFor(list[localIdx].rx_bps);
        var ty = yFor(list[localIdx].tx_bps);

        ctx.save();
        ctx.strokeStyle = this.lockedIdx !== null ? colors.amber : colors.crosshair;
        ctx.lineWidth = 1;
        ctx.setLineDash(this.lockedIdx !== null ? [] : [3, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, g.padT);
        ctx.lineTo(cx, g.padT + g.plotH);
        ctx.stroke();
        ctx.restore();

        [{ y: ry, c: colors.emerald }, { y: ty, c: colors.accent }].forEach(function (pt) {
          ctx.beginPath();
          ctx.arc(cx, pt.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = pt.c;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = colors.bgCard;
          ctx.stroke();
        });
      }
    }
  };

  BandwidthChart.prototype._nearestIndex = function (clientX) {
    if (!this.canvas) return null;
    var rect = this.canvas.getBoundingClientRect();
    var g = this._geom();
    if (!g) return null;
    var vis = this.getVisibleSlice();
    var list = vis.list;
    if (list.length < 2) return null;
    var relX = Math.max(0, Math.min(g.plotW, clientX - rect.left - g.padL));
    var tMin = Number(list[0].ts);
    var tSpan = Math.max(1, Number(list[list.length - 1].ts) - tMin);
    var targetTs = tMin + (relX / g.plotW) * tSpan;
    var best = 0;
    var bestDist = Infinity;
    for (var i = 0; i < list.length; i++) {
      var d = Math.abs(Number(list[i].ts) - targetTs);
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
      "<div class='tip-row'><span style='color:var(--emerald);'>↓ Download:</span><strong class='num'>" + fmtBps(rx) + "</strong></div>" +
      "<div class='tip-row'><span style='color:var(--accent);'>↑ Upload:</span><strong class='num'>" + fmtBps(tx) + "</strong></div>" +
      "<div class='tip-row'><span>Totaal:</span><strong class='num'>" + fmtBps(total) + "</strong></div>" +
      "<div class='tip-row'><span>Interval data:</span><span class='num'>↓ " + fmtBytes(s.rx_bytes_delta || 0) + " / ↑ " + fmtBytes(s.tx_bytes_delta || 0) + "</span></div>" +
      "<div class='tip-row'><span>Pakketten/sec:</span><span class='num'>" + Math.round(s.rx_pps || 0) + " rx / " + Math.round(s.tx_pps || 0) + " tx pps</span></div>" +
      "<div class='tip-row'><span>Gem. / Piek RX:</span><span class='num'>" + fmtBps(avgRx) + " / " + fmtBps(peakRx) + "</span></div>" +
      ctxHtml +
      "<div class='tip-foot'>" + lockHint + "</div>";

    positionTooltip(this.tooltip, info.geom.padL + info.relX, 12, info.rect.width, info.rect.height);
  };

  BandwidthChart.prototype._bindEvents = function () {
    if (!this.canvas) return;
    var self = this;

    this.canvas.addEventListener("mousedown", function (e) {
      var rect = self.canvas.getBoundingClientRect();
      self.dragStartPx = e.clientX - rect.left;
      self.dragCurrentPx = self.dragStartPx;
    });

    global.addEventListener("mousemove", function (e) {
      if (self.dragStartPx !== null) {
        var rect = self.canvas.getBoundingClientRect();
        self.dragCurrentPx = e.clientX - rect.left;
        self.draw();
      }
    });

    global.addEventListener("mouseup", function (e) {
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

    // Touch tooltip support
    function handleTouch(e) {
      if (!e.touches || !e.touches.length) return;
      var info = self._nearestIndex(e.touches[0].clientX);
      if (!info) return;
      self.hoverIdx = info.globalIdx;
      self.draw();
      self._renderTooltip(info);
    }

    this.canvas.addEventListener("touchstart", handleTouch, { passive: true });
    this.canvas.addEventListener("touchmove", handleTouch, { passive: true });

    if (this.resetBtn) {
      this.resetBtn.addEventListener("click", function () {
        self.resetZoom();
      });
    }
  };

  BandwidthChart.prototype.destroy = function () {
    if (this._ro) this._ro.disconnect();
    if (this._themeMo) this._themeMo.disconnect();
  };

  /* =========================================================
     2. Interactieve Bar Timeline Chart (DNS & Activiteit)
     ========================================================= */
  function BarTimelineChart(opts) {
    opts = opts || {};
    this.canvas = document.getElementById(opts.canvasId);
    this.tooltip = opts.tooltipId ? document.getElementById(opts.tooltipId) : null;
    this.getTheme = opts.getTheme || function () {
      return (document.documentElement && document.documentElement.getAttribute("data-theme")) || "dark";
    };
    this.onBucketClick = opts.onBucketClick || null;
    this.buckets = [];
    this.mode = "dns";
    this.selectedStart = null;
    this.hoverIdx = null;
    this._barRects = [];
    this._ro = null;
    this._themeMo = null;
    this._bindEvents();

    var self = this;
    if (this.canvas && this.canvas.parentElement) {
      this._ro = attachResizeObserver(this.canvas.parentElement, function () {
        self.draw();
      });
    }
    this._themeMo = attachThemeObserver(function () {
      self.draw();
    });
  }

  BarTimelineChart.prototype.setData = function (buckets, opts) {
    opts = opts || {};
    this.buckets = buckets || [];
    if (opts.mode) {
      this.mode = opts.mode;
    } else if (this.buckets.length && (this.buckets[0].dominant_app !== undefined || this.buckets[0].dominant_color !== undefined)) {
      this.mode = "activity";
    } else {
      this.mode = "dns";
    }
    if (opts.selectedStart !== undefined) {
      this.selectedStart = opts.selectedStart;
    }
    this.hoverIdx = null;
    this.hideTooltip();
    this.draw();
  };

  BarTimelineChart.prototype.setSelected = function (selectedStart) {
    this.selectedStart = selectedStart;
    this.draw();
  };

  BarTimelineChart.prototype.hideTooltip = function () {
    if (this.tooltip) this.tooltip.style.display = "none";
  };

  BarTimelineChart.prototype._geom = function () {
    if (!this.canvas || !this.canvas.parentElement) return null;
    var wrap = this.canvas.parentElement;
    var w = wrap.clientWidth;
    var h = wrap.clientHeight;
    if (!w || !h || w <= 0 || h <= 0) return null;
    var padL = 46;
    var padR = 12;
    var padT = 12;
    var padB = 24;
    return {
      w: w,
      h: h,
      padL: padL,
      padR: padR,
      padT: padT,
      padB: padB,
      plotW: Math.max(40, w - padL - padR),
      plotH: Math.max(36, h - padT - padB),
    };
  };

  BarTimelineChart.prototype._bucketAppInfo = function (b, colors) {
    var da = b.dominant_app;
    if (da && typeof da === "object") {
      return {
        name: da.app_name || da.name || da.id || "",
        color: da.color || b.dominant_color || b.color || colors.accent,
      };
    }
    return {
      name: b.dominant_app_name || (typeof da === "string" ? da : ""),
      color: b.dominant_color || b.color || colors.accent,
    };
  };

  BarTimelineChart.prototype.draw = function () {
    if (!this.canvas) return;
    var g = this._geom();
    if (!g) return;

    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(g.w * dpr);
    this.canvas.height = Math.round(g.h * dpr);
    var ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, g.w, g.h);

    var colors = getThemeColors(this.getTheme);
    var list = this.buckets;
    this._barRects = [];

    var rawMax = 0;
    for (var i = 0; i < list.length; i++) {
      var tot = Number(list[i].total || 0);
      if (tot > rawMax) rawMax = tot;
    }

    var yTicks = g.plotH >= 150 ? 4 : 3;
    var axis = niceAxisMax(rawMax * 1.1, yTicks, 4);
    var maxVal = axis.max;

    // Gridlines + Y-as
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    ctx.fillStyle = colors.textSoft;
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (var j = 0; j <= yTicks; j++) {
      var gy = Math.floor(g.padT + (g.plotH * j) / yTicks) + 0.5;
      ctx.beginPath();
      ctx.moveTo(g.padL, gy);
      ctx.lineTo(g.w - g.padR, gy);
      ctx.stroke();
      ctx.fillText(fmtCompactInt(maxVal * (1 - j / yTicks)), g.padL - 7, gy);
    }

    if (!list.length) {
      ctx.textAlign = "center";
      ctx.fillStyle = colors.textMuted;
      ctx.fillText("Geen tijdlijn-data beschikbaar.", g.padL + g.plotW / 2, g.padT + g.plotH / 2);
      return;
    }

    var n = list.length;
    var slotW = g.plotW / n;
    var gap = Math.max(2, Math.min(6, slotW * 0.22));
    var barW = Math.max(3, slotW - gap);
    var baseY = g.padT + g.plotH;

    for (var idx = 0; idx < n; idx++) {
      var b = list[idx];
      var total = Math.max(0, Number(b.total || 0));
      var failed = Math.max(0, Math.min(total, Number(b.failed || 0)));
      var x = g.padL + idx * slotW + gap / 2;
      var totalH = total > 0 ? Math.max(3, (total / maxVal) * g.plotH) : 0;
      var isHover = this.hoverIdx === idx;
      var isSel = this.selectedStart !== null && Number(this.selectedStart) === Number(b.bucket_ts);

      this._barRects.push({ idx: idx, x: g.padL + idx * slotW, w: slotW, barX: x, barW: barW, bucket: b });

      if (isHover || isSel) {
        ctx.fillStyle = colorWithAlpha(colors.accent, isSel ? 0.12 : 0.07);
        ctx.fillRect(g.padL + idx * slotW, g.padT, slotW, g.plotH);
      }

      if (totalH > 0) {
        if (this.mode === "dns") {
          var okCount = Math.max(0, total - failed);
          var okH = (okCount / total) * totalH;
          var failH = totalH - okH;

          if (okH > 0) {
            ctx.fillStyle = colorWithAlpha(colors.emerald, isHover || isSel ? 0.92 : 0.76);
            if (failH > 0) {
              ctx.fillRect(x, baseY - okH, barW, okH);
            } else {
              drawRoundedTopRect(ctx, x, baseY - okH, barW, okH, Math.min(4, barW / 2));
            }
          }
          if (failH > 0) {
            var errCol = failed / total > 0.25 ? colors.rose : colors.amber;
            ctx.fillStyle = colorWithAlpha(errCol, isHover || isSel ? 0.98 : 0.85);
            drawRoundedTopRect(ctx, x, baseY - okH - failH, barW, Math.max(2, failH), Math.min(4, barW / 2));
          }
        } else {
          var appInfo = this._bucketAppInfo(b, colors);
          var barCol = appInfo.color || colors.accent;
          ctx.fillStyle = colorWithAlpha(barCol, isHover || isSel ? 0.95 : 0.78);
          drawRoundedTopRect(ctx, x, baseY - totalH, barW, totalH, Math.min(4, barW / 2));
        }

        if (isSel) {
          ctx.strokeStyle = colors.text;
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x - 0.5, baseY - totalH - 0.5, barW + 1, totalH + 1);
        }
      }
    }

    // X-as labels
    var tMin = Number(list[0].bucket_ts || 0);
    var tMax = Number(list[n - 1].bucket_end || list[n - 1].bucket_ts || tMin);
    var tSpan = Math.max(1, tMax - tMin);
    var xTickCount = Math.max(3, Math.min(9, Math.floor(g.plotW / 110), n));

    ctx.fillStyle = colors.textSoft;
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textBaseline = "top";
    for (var t = 0; t < xTickCount; t++) {
      var bIdx = xTickCount === 1 ? 0 : Math.round((t / (xTickCount - 1)) * (n - 1));
      var bItem = list[bIdx];
      var bx = g.padL + (bIdx + 0.5) * slotW;
      ctx.textAlign = t === 0 ? "left" : (t === xTickCount - 1 ? "right" : "center");
      var lx = t === 0 ? g.padL : (t === xTickCount - 1 ? g.w - g.padR : bx);
      ctx.fillText(fmtTime(bItem.bucket_ts, tSpan), lx, baseY + 6);
    }
  };

  BarTimelineChart.prototype._hitBucket = function (clientX) {
    if (!this.canvas || !this._barRects.length) return null;
    var rect = this.canvas.getBoundingClientRect();
    var px = clientX - rect.left;
    for (var i = 0; i < this._barRects.length; i++) {
      var r = this._barRects[i];
      if (px >= r.x && px <= r.x + r.w) {
        return { hit: r, rect: rect };
      }
    }
    return null;
  };

  BarTimelineChart.prototype._renderTooltip = function (res) {
    if (!this.tooltip || !res) return;
    var b = res.hit.bucket;
    var colors = getThemeColors(this.getTheme);
    var tStart = Number(b.bucket_ts || 0);
    var tEnd = Number(b.bucket_end || tStart);
    var totalSpan = this.buckets.length > 1
      ? Math.max(1, Number(this.buckets[this.buckets.length - 1].bucket_end || this.buckets[this.buckets.length - 1].bucket_ts) - Number(this.buckets[0].bucket_ts || 0))
      : 3600;
    var rangeLabel = fmtTime(tStart, totalSpan) + (tEnd > tStart ? " – " + fmtTime(tEnd, totalSpan) : "");

    var rows = "";
    if (this.mode === "dns") {
      var total = Number(b.total || 0);
      var failed = Number(b.failed || 0);
      var ok = Math.max(0, total - failed);
      rows =
        "<div class='tip-row'><span>Totaal queries:</span><strong class='num'>" + esc(total) + "</strong></div>" +
        "<div class='tip-row'><span style='color:var(--emerald);'>Geslaagd:</span><strong class='num'>" + esc(ok) + "</strong></div>" +
        "<div class='tip-row'><span style='color:" + (failed > 0 ? "var(--rose)" : "var(--text-soft)") + ";'>Mislukt / NXDOMAIN:</span><strong class='num'>" + esc(failed) + "</strong></div>";
    } else {
      var appInfo = this._bucketAppInfo(b, colors);
      rows =
        "<div class='tip-row'><span>Events:</span><strong class='num'>" + esc(b.total || 0) + "</strong></div>" +
        (appInfo.name ? "<div class='tip-row'><span>Top app:</span><strong>" + esc(appInfo.name) + "</strong></div>" : "") +
        (Number(b.bytes || 0) > 0 ? "<div class='tip-row'><span>Volume:</span><strong class='num'>" + fmtBytes(b.bytes) + "</strong></div>" : "");
    }

    var foot = this.onBucketClick ? "<div class='tip-foot'>Klik om op dit tijdvak te filteren</div>" : "";
    this.tooltip.innerHTML =
      "<div class='tip-head'><strong>" + esc(rangeLabel) + "</strong></div>" +
      rows +
      foot;

    positionTooltip(this.tooltip, res.hit.barX + res.hit.barW / 2, 10, res.rect.width, res.rect.height);
  };

  BarTimelineChart.prototype._bindEvents = function () {
    if (!this.canvas) return;
    var self = this;

    this.canvas.addEventListener("mousemove", function (e) {
      var res = self._hitBucket(e.clientX);
      if (!res) {
        if (self.hoverIdx !== null) {
          self.hoverIdx = null;
          self.hideTooltip();
          self.draw();
        }
        return;
      }
      self.canvas.style.cursor = self.onBucketClick ? "pointer" : "crosshair";
      if (self.hoverIdx !== res.hit.idx) {
        self.hoverIdx = res.hit.idx;
        self.draw();
      }
      self._renderTooltip(res);
    });

    this.canvas.addEventListener("mouseleave", function () {
      self.hoverIdx = null;
      self.hideTooltip();
      self.draw();
    });

    this.canvas.addEventListener("click", function (e) {
      if (!self.onBucketClick) return;
      var res = self._hitBucket(e.clientX);
      if (res) {
        self.onBucketClick(res.hit.bucket);
      }
    });

    this.canvas.addEventListener("touchstart", function (e) {
      if (!e.touches || !e.touches.length) return;
      var res = self._hitBucket(e.touches[0].clientX);
      if (!res) return;
      self.hoverIdx = res.hit.idx;
      self.draw();
      self._renderTooltip(res);
    }, { passive: true });
  };

  BarTimelineChart.prototype.destroy = function () {
    if (this._ro) this._ro.disconnect();
    if (this._themeMo) this._themeMo.disconnect();
  };

  /* =========================================================
     3. Health & Latency Grafiek (WAN / Gateway / DNS + Loss)
     ========================================================= */
  function HealthLatencyChart(opts) {
    opts = opts || {};
    this.canvas = document.getElementById(opts.canvasId);
    this.tooltip = opts.tooltipId ? document.getElementById(opts.tooltipId) : null;
    this.getTheme = opts.getTheme || function () {
      return (document.documentElement && document.documentElement.getAttribute("data-theme")) || "dark";
    };
    this.history = [];
    this.hoverIdx = null;
    this._ro = null;
    this._themeMo = null;
    this._bindEvents();

    var self = this;
    if (this.canvas && this.canvas.parentElement) {
      this._ro = attachResizeObserver(this.canvas.parentElement, function () {
        self.draw();
      });
    }
    this._themeMo = attachThemeObserver(function () {
      self.draw();
    });
  }

  HealthLatencyChart.prototype.setData = function (history) {
    this.history = (history || []).slice().sort(function (a, b) {
      return Number(a.ts || 0) - Number(b.ts || 0);
    });
    this.hoverIdx = null;
    this.hideTooltip();
    this.draw();
  };

  HealthLatencyChart.prototype.hideTooltip = function () {
    if (this.tooltip) this.tooltip.style.display = "none";
  };

  HealthLatencyChart.prototype._geom = function () {
    if (!this.canvas || !this.canvas.parentElement) return null;
    var wrap = this.canvas.parentElement;
    var w = wrap.clientWidth;
    var h = wrap.clientHeight;
    if (!w || !h || w <= 0 || h <= 0) return null;
    var padL = 52;
    var padR = 14;
    var padT = 22;
    var padB = 24;
    return {
      w: w,
      h: h,
      padL: padL,
      padR: padR,
      padT: padT,
      padB: padB,
      plotW: Math.max(40, w - padL - padR),
      plotH: Math.max(36, h - padT - padB),
    };
  };

  HealthLatencyChart.prototype.draw = function () {
    if (!this.canvas) return;
    var g = this._geom();
    if (!g) return;

    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(g.w * dpr);
    this.canvas.height = Math.round(g.h * dpr);
    var ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, g.w, g.h);

    var colors = getThemeColors(this.getTheme);
    var list = this.history;

    // Compacte inline legenda bovenaan
    var legendItems = [
      { label: "Internet", col: colors.accent },
      { label: "Gateway", col: colors.emerald },
      { label: "DNS", col: colors.indigo },
      { label: "Loss/Uitval", col: colors.rose },
    ];
    ctx.font = "10.5px Inter, system-ui, sans-serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    var lx = g.padL;
    for (var lg = 0; lg < legendItems.length; lg++) {
      var li = legendItems[lg];
      var lw = ctx.measureText(li.label).width;
      if (lx + lw + 20 > g.w - g.padR) break;
      ctx.fillStyle = li.col;
      ctx.fillRect(lx, 7, 8, 3);
      ctx.fillStyle = colors.textMuted;
      ctx.fillText(li.label, lx + 12, 9);
      lx += lw + 24;
    }

    var rawMax = 0;
    for (var i = 0; i < list.length; i++) {
      var pt = list[i];
      ["latency_ms", "gateway_ms", "dns_ms"].forEach(function (k) {
        var v = pt[k];
        if (v !== null && v !== undefined && isFinite(Number(v)) && Number(v) > rawMax) {
          rawMax = Number(v);
        }
      });
    }

    var yTicks = g.plotH >= 150 ? 4 : 3;
    var axis = niceAxisMax(rawMax * 1.15, yTicks, 10);
    var maxVal = axis.max;

    // Gridlines + Y-as
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    ctx.fillStyle = colors.textSoft;
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (var j = 0; j <= yTicks; j++) {
      var gy = Math.floor(g.padT + (g.plotH * j) / yTicks) + 0.5;
      ctx.beginPath();
      ctx.moveTo(g.padL, gy);
      ctx.lineTo(g.w - g.padR, gy);
      ctx.stroke();
      var valTick = maxVal * (1 - j / yTicks);
      ctx.fillText((valTick >= 10 ? Math.round(valTick) : valTick.toFixed(1)) + " ms", g.padL - 7, gy);
    }

    if (list.length < 2) {
      ctx.textAlign = "center";
      ctx.fillStyle = colors.textMuted;
      ctx.fillText("Wachten op latency- & stabiliteitsmetingen...", g.padL + g.plotW / 2, g.padT + g.plotH / 2);
      return;
    }

    var tMin = Number(list[0].ts);
    var tMax = Number(list[list.length - 1].ts);
    var tSpan = Math.max(1, tMax - tMin);
    function xFor(idx) {
      return g.padL + ((Number(list[idx].ts) - tMin) / tSpan) * g.plotW;
    }
    function yFor(val) {
      return g.padT + g.plotH - (Math.max(0, Number(val) || 0) / maxVal) * g.plotH;
    }

    // Verticale rose markers bij uitval of packet loss
    for (var m = 0; m < list.length; m++) {
      var item = list[m];
      var isOffline = item.online === 0 || item.online === false;
      var hasLoss = Number(item.packet_loss_pct || 0) > 0;
      if (isOffline || hasLoss) {
        var mx = Math.floor(xFor(m)) + 0.5;
        ctx.save();
        ctx.fillStyle = colorWithAlpha(colors.rose, isOffline ? 0.2 : 0.12);
        ctx.fillRect(mx - 2, g.padT, 4, g.plotH);
        ctx.strokeStyle = colorWithAlpha(colors.rose, isOffline ? 0.85 : 0.65);
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(mx, g.padT);
        ctx.lineTo(mx, g.padT + g.plotH);
        ctx.stroke();
        ctx.restore();
      }
    }

    function drawSeries(key, col, fillArea) {
      var segs = [];
      var cur = [];
      for (var s = 0; s < list.length; s++) {
        var val = list[s][key];
        if (val !== null && val !== undefined && isFinite(Number(val))) {
          cur.push(s);
        } else if (cur.length) {
          segs.push(cur);
          cur = [];
        }
      }
      if (cur.length) segs.push(cur);

      var grad = null;
      if (fillArea) {
        grad = ctx.createLinearGradient(0, g.padT, 0, g.padT + g.plotH);
        grad.addColorStop(0, colorWithAlpha(col, colors.isDark ? 0.22 : 0.16));
        grad.addColorStop(1, colorWithAlpha(col, 0.01));
      }

      segs.forEach(function (seg) {
        if (seg.length === 1) {
          var p0 = seg[0];
          ctx.beginPath();
          ctx.arc(xFor(p0), yFor(list[p0][key]), 2.5, 0, Math.PI * 2);
          ctx.fillStyle = col;
          ctx.fill();
          return;
        }
        ctx.beginPath();
        for (var k = 0; k < seg.length; k++) {
          var idx = seg[k];
          var xx = xFor(idx);
          var yy = yFor(list[idx][key]);
          if (k === 0) ctx.moveTo(xx, yy);
          else ctx.lineTo(xx, yy);
        }
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.9;
        ctx.lineJoin = "round";
        ctx.stroke();

        if (fillArea && grad) {
          ctx.lineTo(xFor(seg[seg.length - 1]), g.padT + g.plotH);
          ctx.lineTo(xFor(seg[0]), g.padT + g.plotH);
          ctx.closePath();
          ctx.fillStyle = grad;
          ctx.fill();
        }
      });
    }

    drawSeries("dns_ms", colors.indigo, false);
    drawSeries("gateway_ms", colors.emerald, false);
    drawSeries("latency_ms", colors.accent, true);

    // X-as labels
    var xTickCount = Math.max(3, Math.min(8, Math.floor(g.plotW / 130)));
    ctx.fillStyle = colors.textSoft;
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textBaseline = "top";
    for (var t = 0; t < xTickCount; t++) {
      var frac = xTickCount === 1 ? 0 : t / (xTickCount - 1);
      var tickTs = tMin + frac * tSpan;
      var txPos = g.padL + frac * g.plotW;
      ctx.textAlign = t === 0 ? "left" : (t === xTickCount - 1 ? "right" : "center");
      ctx.fillText(fmtTime(tickTs, tSpan), txPos, g.padT + g.plotH + 6);
    }

    // Hover crosshair + dots
    if (this.hoverIdx !== null && this.hoverIdx >= 0 && this.hoverIdx < list.length) {
      var hItem = list[this.hoverIdx];
      var hx = Math.floor(xFor(this.hoverIdx)) + 0.5;
      ctx.save();
      ctx.strokeStyle = colors.crosshair;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(hx, g.padT);
      ctx.lineTo(hx, g.padT + g.plotH);
      ctx.stroke();
      ctx.restore();

      [
        { k: "latency_ms", c: colors.accent },
        { k: "gateway_ms", c: colors.emerald },
        { k: "dns_ms", c: colors.indigo },
      ].forEach(function (sr) {
        var v = hItem[sr.k];
        if (v !== null && v !== undefined && isFinite(Number(v))) {
          ctx.beginPath();
          ctx.arc(hx, yFor(v), 4, 0, Math.PI * 2);
          ctx.fillStyle = sr.c;
          ctx.fill();
          ctx.lineWidth = 1.8;
          ctx.strokeStyle = colors.bgCard;
          ctx.stroke();
        }
      });
    }
  };

  HealthLatencyChart.prototype._nearest = function (clientX) {
    if (!this.canvas || this.history.length < 2) return null;
    var rect = this.canvas.getBoundingClientRect();
    var g = this._geom();
    if (!g) return null;
    var relX = Math.max(0, Math.min(g.plotW, clientX - rect.left - g.padL));
    var tMin = Number(this.history[0].ts);
    var tSpan = Math.max(1, Number(this.history[this.history.length - 1].ts) - tMin);
    var targetTs = tMin + (relX / g.plotW) * tSpan;
    var best = 0;
    var bestDist = Infinity;
    for (var i = 0; i < this.history.length; i++) {
      var d = Math.abs(Number(this.history[i].ts) - targetTs);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return { idx: best, item: this.history[best], relX: relX, rect: rect, geom: g };
  };

  HealthLatencyChart.prototype._renderTooltip = function (info) {
    if (!this.tooltip || !info) return;
    var p = info.item;
    var fmtMs = function (v) {
      return (v !== null && v !== undefined && isFinite(Number(v))) ? Number(v).toFixed(1) + " ms" : "Niet gemeten";
    };
    var isOffline = p.online === 0 || p.online === false;
    var loss = Number(p.packet_loss_pct || 0);
    var statusTag = isOffline
      ? "<span class='status-badge st-offline'>Offline</span>"
      : (loss > 0 ? "<span class='status-badge st-recently_disconnected'>Packet Loss</span>" : "<span class='status-badge st-online'>Online</span>");

    this.tooltip.innerHTML =
      "<div class='tip-head'><strong>" + fmtTimeFull(p.ts) + "</strong> " + statusTag + "</div>" +
      "<div class='tip-row'><span style='color:var(--accent);'>Internet latency:</span><strong class='num'>" + esc(fmtMs(p.latency_ms)) + "</strong></div>" +
      "<div class='tip-row'><span style='color:var(--emerald);'>Gateway latency:</span><strong class='num'>" + esc(fmtMs(p.gateway_ms)) + "</strong></div>" +
      "<div class='tip-row'><span style='color:var(--indigo);'>DNS latency:</span><strong class='num'>" + esc(fmtMs(p.dns_ms)) + "</strong></div>" +
      "<div class='tip-row'><span style='color:" + (loss > 0 ? "var(--rose)" : "var(--text-muted)") + ";'>Packet loss:</span><strong class='num'>" + esc(loss.toFixed(1)) + "%</strong></div>";

    positionTooltip(this.tooltip, info.geom.padL + info.relX, 12, info.rect.width, info.rect.height);
  };

  HealthLatencyChart.prototype._bindEvents = function () {
    if (!this.canvas) return;
    var self = this;

    this.canvas.addEventListener("mousemove", function (e) {
      var info = self._nearest(e.clientX);
      if (!info) return;
      self.hoverIdx = info.idx;
      self.draw();
      self._renderTooltip(info);
    });

    this.canvas.addEventListener("mouseleave", function () {
      self.hoverIdx = null;
      self.hideTooltip();
      self.draw();
    });

    function onTouch(e) {
      if (!e.touches || !e.touches.length) return;
      var info = self._nearest(e.touches[0].clientX);
      if (!info) return;
      self.hoverIdx = info.idx;
      self.draw();
      self._renderTooltip(info);
    }
    this.canvas.addEventListener("touchstart", onTouch, { passive: true });
    this.canvas.addEventListener("touchmove", onTouch, { passive: true });
  };

  HealthLatencyChart.prototype.destroy = function () {
    if (this._ro) this._ro.disconnect();
    if (this._themeMo) this._themeMo.disconnect();
  };

  /* =========================================================
     4. Horizontale Proportionele Balken (renderHorizontalBars)
     ========================================================= */
  function renderHorizontalBars(container, items, opts) {
    if (!container) return;
    opts = opts || {};
    var list = items || [];
    if (!list.length) {
      container.innerHTML = "<div class='empty-state'>" + esc(opts.emptyText || "Nog geen gegevens.") + "</div>";
      return;
    }

    var maxVal = Number(opts.maxValue || 0);
    if (!maxVal) {
      for (var i = 0; i < list.length; i++) {
        var v = Number(list[i].value || 0);
        if (v > maxVal) maxVal = v;
      }
    }
    if (maxVal <= 0) maxVal = 1;

    var clickable = typeof opts.onClick === "function";
    var html = list.map(function (item, idx) {
      var pct = item.pct !== undefined && item.pct !== null
        ? Math.max(0, Math.min(100, Number(item.pct)))
        : Math.max(0, Math.min(100, (Number(item.value || 0) / maxVal) * 100));
      var col = item.color || "var(--accent)";
      var extraAttrs = "";
      if (item.dataAttr) {
        if (typeof item.dataAttr === "string") {
          extraAttrs = " " + item.dataAttr;
        } else if (typeof item.dataAttr === "object") {
          extraAttrs = Object.keys(item.dataAttr).map(function (k) {
            return " " + esc(k) + "='" + esc(item.dataAttr[k]) + "'";
          }).join("");
        }
      }
      var iconPart = item.iconHtml ? "<span class='app-icon-sm'>" + item.iconHtml + "</span>" : "";
      var subPart = item.sublabel ? "<span class='hbar-sub'>" + esc(item.sublabel) + "</span>" : "";
      var badgePart = item.badge ? "<span class='pill' style='padding:1px 6px;font-size:10px;'>" + esc(item.badge) + "</span>" : "";
      var valText = item.valueText !== undefined && item.valueText !== null ? String(item.valueText) : String(item.value || 0);

      return (
        "<div class='hbar-row" + (clickable ? " clickable" : "") + "' data-hbar-idx='" + idx + "'" + extraAttrs + ">" +
        "<div class='hbar-head'>" +
        "<div class='hbar-label-wrap'>" + iconPart + "<span class='hbar-label'>" + esc(item.label) + "</span>" + subPart + "</div>" +
        "<div class='hbar-val num'>" + badgePart + "<span>" + esc(valText) + "</span></div>" +
        "</div>" +
        "<div class='hbar-track'><div class='hbar-fill' style='width:" + pct.toFixed(1) + "%;background:" + esc(col) + ";'></div></div>" +
        "</div>"
      );
    }).join("");

    container.innerHTML = "<div class='hbar-list'>" + html + "</div>";

    if (clickable) {
      container.querySelectorAll(".hbar-row").forEach(function (row) {
        row.addEventListener("click", function () {
          var idx = Number(row.getAttribute("data-hbar-idx"));
          if (list[idx]) opts.onClick(list[idx], idx);
        });
      });
    }
  }

  /* =========================================================
     5. Inline SVG Sparkline (renderSparkline)
     ========================================================= */
  var _sparkSeq = 0;

  function renderSparkline(values, opts) {
    opts = opts || {};
    var nums = [];
    var raw = values || [];
    for (var i = 0; i < raw.length; i++) {
      var n = Number(raw[i]);
      if (raw[i] !== null && raw[i] !== undefined && raw[i] !== "" && isFinite(n)) {
        nums.push(n);
      }
    }
    if (nums.length < 2) return "";

    var min = nums[0];
    var max = nums[0];
    for (var j = 1; j < nums.length; j++) {
      if (nums[j] < min) min = nums[j];
      if (nums[j] > max) max = nums[j];
    }
    var span = max - min;
    var padY = 2.5;
    var h = 26;
    var usableH = h - padY * 2;

    var pts = nums.map(function (v, idx) {
      var x = (idx / (nums.length - 1)) * 100;
      var norm = span > 0 ? (v - min) / span : 0.5;
      var y = h - padY - norm * usableH;
      return x.toFixed(2) + "," + y.toFixed(2);
    });

    var col = opts.color || "var(--accent)";
    var sw = opts.strokeWidth || 1.75;
    var cls = "sparkline-svg" + (opts.className ? " " + esc(opts.className) : "");
    var gid = "ns_spark_grad_" + (++_sparkSeq);
    var polyPoints = pts.join(" ");
    var areaPoints = "0," + h + " " + polyPoints + " 100," + h;

    return (
      "<svg class='" + cls + "' viewBox='0 0 100 " + h + "' preserveAspectRatio='none' aria-hidden='true'>" +
      "<defs><linearGradient id='" + gid + "' x1='0' y1='0' x2='0' y2='1'>" +
      "<stop offset='0%' stop-color='" + esc(col) + "' stop-opacity='0.28'/>" +
      "<stop offset='100%' stop-color='" + esc(col) + "' stop-opacity='0.0'/>" +
      "</linearGradient></defs>" +
      "<polygon points='" + areaPoints + "' fill='url(#" + gid + ")'/>" +
      "<polyline fill='none' stroke='" + esc(col) + "' stroke-width='" + sw + "' stroke-linecap='round' stroke-linejoin='round' vector-effect='non-scaling-stroke' points='" + polyPoints + "'/>" +
      "</svg>"
    );
  }

  /* =========================================================
     6. Categorie Donut SVG (renderCategoryDonut)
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
    var list = (categories || []).filter(function (c) { return Number(c.cnt || 0) > 0; });
    if (!list.length) {
      container.innerHTML = "<div class='empty-state'>Nog geen categorie-data.</div>";
      return;
    }

    // Rollup alles voorbij index 7 (top 7 + Overig)
    var displayList = list.slice(0, 7).map(function (c) {
      return {
        category: c.category,
        label: c.label || c.category,
        cnt: Number(c.cnt || 0),
        total_bytes: Number(c.total_bytes || 0),
      };
    });

    if (list.length > 7) {
      var restCnt = 0;
      var restBytes = 0;
      for (var rIdx = 7; rIdx < list.length; rIdx++) {
        restCnt += Number(list[rIdx].cnt || 0);
        restBytes += Number(list[rIdx].total_bytes || 0);
      }
      if (restCnt > 0) {
        displayList.push({
          category: "other",
          label: "Overig",
          cnt: restCnt,
          total_bytes: restBytes,
        });
      }
    }

    var total = displayList.reduce(function (acc, c) { return acc + c.cnt; }, 0) || 1;
    var r = 52;
    var cx = 68;
    var cy = 68;
    var circ = 2 * Math.PI * r;
    var offset = 0;

    var circles = displayList.map(function (c) {
      var frac = c.cnt / total;
      var dash = frac * circ;
      var col = CAT_COLORS[c.category] || "#64748b";
      var seg =
        "<circle class='donut-seg' data-cat='" + esc(c.category) + "' cx='" + cx + "' cy='" + cy + "' r='" + r + "'" +
        " fill='transparent' stroke='" + col + "' stroke-width='16'" +
        " stroke-dasharray='" + dash.toFixed(2) + " " + circ.toFixed(2) + "'" +
        " stroke-dashoffset='" + (-offset).toFixed(2) + "' style='cursor:pointer;'/>";
      offset += dash;
      return seg;
    }).join("");

    var svg =
      "<svg class='donut-svg' viewBox='0 0 136 136' width='136' height='136'>" +
      "<g transform='rotate(-90 68 68)'>" +
      "<circle cx='" + cx + "' cy='" + cy + "' r='" + r + "' fill='transparent' stroke='rgba(148,163,184,0.14)' stroke-width='16'/>" +
      circles +
      "</g>" +
      "<text x='68' y='64' text-anchor='middle' fill='var(--text)' font-size='18' font-weight='800' class='num'>" + esc(fmtCompactInt(total)) + "</text>" +
      "<text x='68' y='80' text-anchor='middle' fill='var(--text-soft)' font-size='10.5' font-weight='600'>events</text>" +
      "</svg>";

    var legend = displayList.map(function (c) {
      var pct = Math.round((c.cnt / total) * 100);
      var col = CAT_COLORS[c.category] || "#64748b";
      var metaParts = [fmtCompactInt(c.cnt)];
      if (c.total_bytes > 0) metaParts.push(fmtBytes(c.total_bytes));
      return (
        "<div class='donut-leg-row' data-cat='" + esc(c.category) + "'>" +
        "<span class='swatch' style='background:" + col + ";'></span>" +
        "<span style='flex:1;text-transform:capitalize;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;'>" + esc(c.label) + "</span>" +
        "<span class='donut-leg-meta num'>" + esc(metaParts.join(" • ")) + "</span>" +
        "<strong class='num' style='min-width:34px;text-align:right;'>" + pct + "%</strong>" +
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
     7. Interactieve Netwerktopologiekaart (TopologyCanvas)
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
    this.tooltipEl = null;
    this._vbW = 1200;
    this._vbH = 560;
    this.zoneFilter = "all"; // all | inner_lan | outer_nat | docker
    this.onlineOnly = false;
    this._lastArgs = null;
    this._nodeLookup = {};
    this._lastWidthBucket = 0;

    var self = this;

    // Bind window pan listeners EENMALIG in de constructor (geen listener-leak!)
    this._onWinMouseMove = function (e) {
      if (!self.dragging || !self.svgEl) return;
      var rect = self.svgEl.getBoundingClientRect();
      var scaleX = rect.width > 0 ? (self._vbW / rect.width) : 1;
      var scaleY = rect.height > 0 ? (self._vbH / rect.height) : 1;
      self.tx += (e.clientX - self.dragX) * scaleX;
      self.ty += (e.clientY - self.dragY) * scaleY;
      self.dragX = e.clientX;
      self.dragY = e.clientY;
      self._applyTransform();
    };
    this._onWinMouseUp = function () {
      self.dragging = false;
    };
    global.addEventListener("mousemove", this._onWinMouseMove);
    global.addEventListener("mouseup", this._onWinMouseUp);

    this._themeMo = attachThemeObserver(function () {
      if (self._lastArgs) self.redraw();
    });

    if (this.container) {
      this._ro = attachResizeObserver(this.container, function () {
        if (!self._lastArgs || !self.container) return;
        var cw = self.container.clientWidth || 0;
        var bucket = cw >= 1360 ? 2 : (cw >= 960 ? 1 : 0);
        if (cw > 0 && bucket !== self._lastWidthBucket) {
          self._lastWidthBucket = bucket;
          self.redraw();
        }
      });
    }
  }

  TopologyCanvas.prototype.redraw = function () {
    if (!this._lastArgs) return;
    this.render(this._lastArgs[0], this._lastArgs[1], this._lastArgs[2]);
  };

  TopologyCanvas.prototype._lookupHopLatency = function (topo, ip, fallbackIdx) {
    var hops = (topo && topo.hops) || [];
    for (var i = 0; i < hops.length; i++) {
      var h = hops[i];
      if (ip && h.ip === ip && h.latency_ms !== null && h.latency_ms !== undefined) {
        return Number(h.latency_ms);
      }
    }
    if (fallbackIdx !== undefined && hops[fallbackIdx] && hops[fallbackIdx].latency_ms !== null && hops[fallbackIdx].latency_ms !== undefined) {
      return Number(hops[fallbackIdx].latency_ms);
    }
    return null;
  };

  TopologyCanvas.prototype.render = function (topo, devices, containers) {
    if (!this.container) return;
    topo = topo || {};
    this._lastArgs = [topo, devices || [], containers || []];

    var colors = getThemeColors();
    var devs = devices || [];
    var conts = containers || [];

    // Bouw container lookup (IP & naam)
    var contByIp = {};
    var contByName = {};
    conts.forEach(function (c) {
      if (c.ip) contByIp[c.ip] = c;
      if (c.name) contByName[String(c.name).toLowerCase()] = c;
    });

    var self = this;
    function passOnline(d) {
      if (!self.onlineOnly) return true;
      return d.status === "online" || d._containerOnline === true;
    }

    // Filter per zone
    var allLanDevs = devs.filter(function (d) {
      return d.subnet_zone === "inner_lan" && d.ip !== topo.inner_gateway && d.ip !== topo.host_ip && passOnline(d);
    });
    var allModemDevs = devs.filter(function (d) {
      return d.subnet_zone === "outer_nat" && d.ip !== topo.outer_gateway && passOnline(d);
    });

    // Combineer Docker devices + actieve containers uit /api/containers
    var seenDockerKeys = {};
    var allDockerEntries = [];
    devs.filter(function (d) {
      return d.subnet_zone === "docker";
    }).forEach(function (d) {
      var matchedCont = contByIp[d.ip] || contByName[String(d.display_name || d.hostname || "").toLowerCase()] || null;
      var entry = {
        device: d,
        container: matchedCont,
        ip: d.ip,
        name: (matchedCont && matchedCont.name) || d.display_name || d.ip,
        ok: d.status === "online" || Boolean(matchedCont),
        status: d.status || (matchedCont ? "online" : "unknown"),
        _containerOnline: Boolean(matchedCont),
      };
      if (passOnline(entry)) {
        allDockerEntries.push(entry);
      }
      if (d.ip) seenDockerKeys["ip:" + d.ip] = true;
      if (matchedCont && matchedCont.name) seenDockerKeys["nm:" + String(matchedCont.name).toLowerCase()] = true;
    });

    conts.forEach(function (c) {
      var ipKey = c.ip ? "ip:" + c.ip : "";
      var nmKey = c.name ? "nm:" + String(c.name).toLowerCase() : "";
      if ((ipKey && seenDockerKeys[ipKey]) || (nmKey && seenDockerKeys[nmKey])) return;
      var entry = {
        device: null,
        container: c,
        ip: c.ip || "",
        name: c.name || c.ip || "Container",
        ok: true,
        status: "online",
        _containerOnline: true,
      };
      if (passOnline(entry)) {
        allDockerEntries.push(entry);
      }
    });

    var showLan = this.zoneFilter === "all" || this.zoneFilter === "inner_lan";
    var showModem = this.zoneFilter === "all" || this.zoneFilter === "outer_nat";
    var showDocker = this.zoneFilter === "all" || this.zoneFilter === "docker";

    var CAP_LAN = 18;
    var CAP_MODEM = 10;
    var CAP_DOCKER = 12;

    var lanDevs = showLan ? allLanDevs.slice(0, CAP_LAN) : [];
    var lanExtra = showLan ? Math.max(0, allLanDevs.length - CAP_LAN) : 0;
    var modemDevs = showModem ? allModemDevs.slice(0, CAP_MODEM) : [];
    var modemExtra = showModem ? Math.max(0, allModemDevs.length - CAP_MODEM) : 0;
    var dockerDevs = showDocker ? allDockerEntries.slice(0, CAP_DOCKER) : [];
    var dockerExtra = showDocker ? Math.max(0, allDockerEntries.length - CAP_DOCKER) : 0;

    // Dynamische breedte gebaseerd op containerbreedte (ultrawide-ready!)
    var cw = this.container.clientWidth || 1200;
    this._lastWidthBucket = cw >= 1360 ? 2 : (cw >= 960 ? 1 : 0);
    var isUltrawide = cw >= 1360;
    var w = isUltrawide ? 1400 : 1200;
    var centerX = Math.round(w * 0.48);

    var nodes = [];
    var edges = [];
    var morePills = [];

    var hop1Ms = this._lookupHopLatency(topo, topo.inner_gateway, 0);
    var hop2Ms = this._lookupHopLatency(topo, topo.outer_gateway, 1);

    // Laag 1: Internet WAN
    nodes.push({
      id: "wan",
      x: centerX,
      y: 48,
      w: 176,
      h: 48,
      title: "Internet / WAN",
      sub: topo.public_ip || "1.1.1.1",
      zone: "external",
      ok: true,
      clickable: false,
      meta: {
        vendor: topo.isp || "WAN",
        status: "online",
        extra: topo.asn ? "ASN: " + topo.asn : "",
      },
    });

    // Laag 2: Modem (Hop 2)
    var hasOuter = Boolean(topo.outer_gateway && topo.outer_gateway !== topo.inner_gateway);
    if (hasOuter) {
      nodes.push({
        id: "modem",
        x: centerX,
        y: 152,
        w: 176,
        h: 48,
        title: "Hop 2 • Modem NAT",
        sub: topo.outer_gateway,
        zone: "outer_nat",
        ok: true,
        ip: topo.outer_gateway,
        clickable: true,
        meta: {
          vendor: "ISP Modem / Upstream NAT",
          status: "online",
          extra: hop2Ms !== null ? "Hop 2 latency: " + hop2Ms.toFixed(1) + " ms" : "",
        },
      });
      var wanLabel = hop2Ms !== null ? "WAN • Hop 2: " + hop2Ms.toFixed(1) + "ms" : "WAN";
      edges.push({ from: "wan", to: "modem", confirmed: true, label: wanLabel });
    }

    // Laag 3: Router (Hop 1)
    var routerY = hasOuter ? 264 : 178;
    nodes.push({
      id: "router",
      x: centerX,
      y: routerY,
      w: 176,
      h: 48,
      title: "Hop 1 • Eigen Router",
      sub: topo.inner_gateway || "Gateway",
      zone: "inner_lan",
      ok: true,
      ip: topo.inner_gateway,
      clickable: true,
      meta: {
        vendor: "LAN Gateway Router",
        status: "online",
        extra: hop1Ms !== null ? "Hop 1 latency: " + hop1Ms.toFixed(1) + " ms" : "",
      },
    });
    var hop1Text = hop1Ms !== null ? "Hop 1: " + hop1Ms.toFixed(1) + "ms" : "";
    var routerEdgeLabel = hasOuter
      ? ("Double NAT" + (hop1Text ? " • " + hop1Text : ""))
      : ("WAN" + (hop1Text ? " • " + hop1Text : ""));
    edges.push({ from: hasOuter ? "modem" : "wan", to: "router", confirmed: true, label: routerEdgeLabel, warn: hasOuter });

    // Modem-apparaten (netjes in 2-koloms grid links naast Modem — GEEN overlap!)
    var modemCols = 2;
    var modemStepX = 166;
    var modemStepY = 62;
    var modemStartX = 104;
    var modemStartY = 108;
    modemDevs.forEach(function (d, idx) {
      var col = idx % modemCols;
      var row = Math.floor(idx / modemCols);
      var nx = modemStartX + col * modemStepX;
      var ny = modemStartY + row * modemStepY;
      var nid = "m_" + d.ip;
      nodes.push({
        id: nid,
        x: nx,
        y: ny,
        w: 152,
        h: 48,
        title: d.display_name || d.ip,
        sub: d.ip,
        zone: "outer_nat",
        ok: d.status === "online",
        ip: d.ip,
        clickable: true,
        device: d,
      });
      edges.push({ from: hasOuter ? "modem" : "router", to: nid, confirmed: false, dashed: d.connection_type === "wireless" });
    });
    if (modemExtra > 0) {
      var mEndIdx = modemDevs.length;
      morePills.push({
        x: modemStartX + (mEndIdx % modemCols) * modemStepX,
        y: modemStartY + Math.floor(mEndIdx / modemCols) * modemStepY,
        label: "+" + modemExtra + " meer (Modem)",
        zone: "outer_nat",
      });
    }

    // Zorg dat LAN-client start-Y nooit botst met Modem-grid
    var modemRows = Math.ceil((modemDevs.length + (modemExtra > 0 ? 1 : 0)) / modemCols);
    var modemBottomY = modemRows > 0 ? (modemStartY + (modemRows - 1) * modemStepY + 46) : 0;

    // Wings / NetScope Server (rechts onder Router)
    var serverX = isUltrawide ? 1090 : 940;
    var serverY = routerY + 106;
    nodes.push({
      id: "server",
      x: serverX,
      y: serverY,
      w: 184,
      h: 48,
      title: "Wings / NetScope",
      sub: topo.host_ip || "Server",
      zone: "inner_lan",
      ok: true,
      ip: topo.host_ip,
      clickable: Boolean(topo.host_ip),
      meta: {
        vendor: "NetScope Host & Docker Engine",
        status: "online",
        extra: (topo.interface_1 || "LAN") + (topo.interface_2 ? " + " + topo.interface_2 : ""),
      },
    });
    var srvLinkLabel = (topo.interface_1 || "LAN") + (hop1Ms !== null ? " • " + hop1Ms.toFixed(1) + "ms" : "");
    edges.push({ from: "router", to: "server", confirmed: true, label: srvLinkLabel });

    // Docker / Pterodactyl onder Server (met live rx/tx, mem_mb & Pterodactyl badge!)
    var dockerCols = isUltrawide ? 3 : 2;
    var dockerStepX = 178;
    var dockerStepY = 74;
    var dockerStartX = serverX - ((dockerCols - 1) * dockerStepX) / 2;
    if (dockerStartX < centerX + 185) dockerStartX = centerX + 185;
    var dockerStartY = serverY + 96;

    dockerDevs.forEach(function (entry, idx) {
      var col = idx % dockerCols;
      var row = Math.floor(idx / dockerCols);
      var c = entry.container;
      var d = entry.device;
      var nid = "dk_" + (entry.ip || entry.name) + "_" + idx;
      var trafficSub = c
        ? ("↓" + fmtBps(c.rx_bps || 0) + " ↑" + fmtBps(c.tx_bps || 0) + (c.mem_mb ? " • " + Math.round(c.mem_mb) + "MB" : ""))
        : (entry.ip || "docker");

      nodes.push({
        id: nid,
        x: dockerStartX + col * dockerStepX,
        y: dockerStartY + row * dockerStepY,
        w: 168,
        h: 58,
        title: entry.name,
        sub: entry.ip || (c && c.status ? c.status : "docker"),
        sub2: trafficSub,
        badge: c && c.is_pterodactyl ? "Pterodactyl" : (c ? "Docker" : ""),
        zone: "docker",
        ok: entry.ok,
        ip: entry.ip,
        clickable: Boolean(entry.ip),
        device: d,
        container: c,
      });
      edges.push({
        from: "server",
        to: nid,
        confirmed: true,
        label: idx === 0 ? (topo.interface_2 || "pterodactyl0") : "",
      });
    });
    if (dockerExtra > 0) {
      var dkEndIdx = dockerDevs.length;
      morePills.push({
        x: dockerStartX + (dkEndIdx % dockerCols) * dockerStepX,
        y: dockerStartY + Math.floor(dkEndIdx / dockerCols) * dockerStepY,
        label: "+" + dockerExtra + " meer (Docker)",
        zone: "docker",
      });
    }

    // LAN Clients (links & midden onder Router)
    var lanCols = isUltrawide ? 4 : 3;
    var lanStepX = 172;
    var lanStepY = 68;
    var lanStartX = 104;
    var lanStartY = Math.max(routerY + 106, modemBottomY + 42);

    lanDevs.forEach(function (d, idx) {
      var col = idx % lanCols;
      var row = Math.floor(idx / lanCols);
      var nid = "l_" + d.ip;
      nodes.push({
        id: nid,
        x: lanStartX + col * lanStepX,
        y: lanStartY + row * lanStepY,
        w: 158,
        h: 48,
        title: d.display_name || d.ip,
        sub: d.ip,
        zone: "inner_lan",
        ok: d.status === "online",
        ip: d.ip,
        clickable: true,
        device: d,
      });
      edges.push({ from: "router", to: nid, confirmed: false, dashed: d.connection_type === "wireless" });
    });
    if (lanExtra > 0) {
      var lEndIdx = lanDevs.length;
      morePills.push({
        x: lanStartX + (lEndIdx % lanCols) * lanStepX,
        y: lanStartY + Math.floor(lEndIdx / lanCols) * lanStepY,
        label: "+" + lanExtra + " meer (LAN)",
        zone: "inner_lan",
      });
    }

    // Bereken dynamische hoogte zodat alle rijen ruim passen
    var maxY = 520;
    nodes.forEach(function (n) {
      var bottom = n.y + (n.h || 48) / 2 + 40;
      if (bottom > maxY) maxY = bottom;
    });
    morePills.forEach(function (p) {
      if (p.y + 42 > maxY) maxY = p.y + 42;
    });
    var h = Math.max(560, Math.round(maxY));
    this._vbW = w;
    this._vbH = h;

    var nodeMap = {};
    this._nodeLookup = {};
    nodes.forEach(function (n) {
      nodeMap[n.id] = n;
      self._nodeLookup[n.id] = n;
    });

    var edgeSvg = edges.map(function (e) {
      var a = nodeMap[e.from];
      var b = nodeMap[e.to];
      if (!a || !b) return "";
      var stroke = e.warn ? colors.amber : e.confirmed ? colors.accent : colors.textSoft;
      var dash = (e.dashed || !e.confirmed) ? " stroke-dasharray='5 4'" : "";
      var midX = (a.x + b.x) / 2;
      var midY = (a.y + b.y) / 2;
      var lbl = "";
      if (e.label) {
        var lw = Math.max(46, e.label.length * 6.2 + 12);
        lbl =
          "<rect x='" + (midX - lw / 2).toFixed(1) + "' y='" + (midY - 13).toFixed(1) + "' width='" + lw.toFixed(1) + "' height='16' rx='5' fill='" + colors.bgElevated + "' stroke='" + colorWithAlpha(stroke, 0.45) + "' stroke-width='0.9' opacity='0.94'/>" +
          "<text x='" + midX.toFixed(1) + "' y='" + (midY - 2).toFixed(1) + "' text-anchor='middle' fill='" + stroke + "' font-size='10' font-weight='700'>" + esc(e.label) + "</text>";
      }
      return (
        "<line x1='" + a.x + "' y1='" + a.y + "' x2='" + b.x + "' y2='" + b.y + "'" +
        " stroke='" + stroke + "' stroke-width='" + (e.confirmed ? "2.1" : "1.35") + "' opacity='" + (e.confirmed ? "0.8" : "0.55") + "'" + dash + "/>" +
        lbl
      );
    }).join("");

    var zoneFill = {
      inner_lan: colors.topoLan,
      outer_nat: colors.topoModem,
      docker: colors.topoDocker,
      external: colors.topoExt,
    };
    var zoneStroke = {
      inner_lan: colors.accent,
      outer_nat: colors.amber,
      docker: colors.indigo,
      external: colors.textSoft,
    };

    var nodeSvg = nodes.map(function (n) {
      var bw = n.w || 156;
      var bh = n.h || 48;
      var x = n.x - bw / 2;
      var y = n.y - bh / 2;
      var fill = zoneFill[n.zone] || colors.bgCard;
      var stroke = zoneStroke[n.zone] || colors.border;
      var dotCol = n.ok ? colors.emerald : colors.rose;
      var maxTitleChars = n.badge ? 13 : 19;
      var titleShort = n.title.length > maxTitleChars ? n.title.slice(0, maxTitleChars - 1) + "…" : n.title;

      var badgeSvg = "";
      if (n.badge) {
        var bdgW = Math.min(68, n.badge.length * 5.6 + 10);
        badgeSvg =
          "<rect x='" + (x + bw - bdgW - 6) + "' y='" + (y + 6) + "' width='" + bdgW + "' height='15' rx='7.5' fill='" + colorWithAlpha(colors.indigo, 0.22) + "' stroke='" + colorWithAlpha(colors.indigo, 0.65) + "' stroke-width='0.8'/>" +
          "<text x='" + (x + bw - bdgW / 2 - 6) + "' y='" + (y + 16.5) + "' text-anchor='middle' fill='" + colors.indigo + "' font-size='8.5' font-weight='700'>" + esc(n.badge) + "</text>";
      }

      var sub2Svg = "";
      if (n.sub2) {
        var s2 = n.sub2.length > 26 ? n.sub2.slice(0, 25) + "…" : n.sub2;
        sub2Svg = "<text x='" + (x + 12) + "' y='" + (y + 49) + "' fill='" + colors.textSoft + "' font-size='9.5' font-family='ui-monospace, monospace'>" + esc(s2) + "</text>";
      }

      return (
        "<g class='topo-svg-node' data-node-id='" + esc(n.id) + "' data-ip='" + esc(n.ip || "") + "' style='cursor:" + (n.clickable ? "pointer" : "grab") + ";'>" +
        "<rect x='" + x + "' y='" + y + "' width='" + bw + "' height='" + bh + "' rx='10' fill='" + fill + "' stroke='" + stroke + "' stroke-width='1.5'/>" +
        "<circle cx='" + (x + 12) + "' cy='" + (y + 16) + "' r='3.6' fill='" + dotCol + "'/>" +
        "<text x='" + (x + 21) + "' y='" + (y + 19.5) + "' fill='" + colors.text + "' font-size='11.5' font-weight='700'>" + esc(titleShort) + "</text>" +
        badgeSvg +
        "<text x='" + (x + 12) + "' y='" + (y + 35) + "' fill='" + colors.textMuted + "' font-size='10.5' font-family='ui-monospace, monospace'>" + esc(n.sub) + "</text>" +
        sub2Svg +
        "</g>"
      );
    }).join("");

    var pillsSvg = morePills.map(function (p) {
      var pw = Math.max(122, p.label.length * 6.5 + 18);
      var ph = 26;
      var stroke = zoneStroke[p.zone] || colors.border;
      return (
        "<g class='topo-more-pill'>" +
        "<rect x='" + (p.x - pw / 2) + "' y='" + (p.y - ph / 2) + "' width='" + pw + "' height='" + ph + "' rx='13' fill='" + colors.bgElevated + "' stroke='" + stroke + "' stroke-width='1.2' stroke-dasharray='4 3'/>" +
        "<text x='" + p.x + "' y='" + (p.y + 4) + "' text-anchor='middle' fill='" + stroke + "' font-size='11' font-weight='700'>" + esc(p.label) + "</text>" +
        "</g>"
      );
    }).join("");

    function zBtn(val, label) {
      return "<button type='button' class='chip" + (self.zoneFilter === val ? " active" : "") + "' data-topo-zone='" + val + "'>" + label + "</button>";
    }

    this.container.innerHTML =
      "<div class='topo-toolbar'>" +
      "<div class='topo-toolbar-group'>" +
      zBtn("all", "Alle") +
      zBtn("inner_lan", "LAN") +
      zBtn("outer_nat", "Modem") +
      zBtn("docker", "Docker") +
      "<button type='button' class='chip" + (this.onlineOnly ? " active" : "") + "' data-topo-online='1'>Alleen online</button>" +
      "</div>" +
      "<div class='topo-toolbar-group'>" +
      "<button type='button' class='btn btn-sm' data-topo-act='zoomin' title='Inzoomen'>+</button>" +
      "<button type='button' class='btn btn-sm' data-topo-act='zoomout' title='Uitzoomen'>−</button>" +
      "<button type='button' class='btn btn-sm' data-topo-act='fit'>Passend</button>" +
      "</div>" +
      "</div>" +
      "<svg class='topo-svg' viewBox='0 0 " + w + " " + h + "'>" +
      "<g class='topo-viewport'>" + edgeSvg + nodeSvg + pillsSvg + "</g>" +
      "</svg>" +
      "<div class='topo-tooltip'></div>";

    this.svgEl = this.container.querySelector(".topo-svg");
    this.viewportEl = this.container.querySelector(".topo-viewport");
    this.tooltipEl = this.container.querySelector(".topo-tooltip");
    this.fit();
    this._bindInteractions();
  };

  TopologyCanvas.prototype._applyTransform = function () {
    if (this.viewportEl) {
      this.viewportEl.setAttribute("transform", "translate(" + this.tx.toFixed(1) + " " + this.ty.toFixed(1) + ") scale(" + this.scale.toFixed(3) + ")");
    }
  };

  TopologyCanvas.prototype.fit = function () {
    this.scale = 1;
    this.tx = 0;
    this.ty = 0;
    this._applyTransform();
  };

  TopologyCanvas.prototype._showNodeTooltip = function (node, clientX, clientY) {
    if (!this.tooltipEl || !node) return;
    var d = node.device;
    var c = node.container;
    var meta = node.meta || {};
    var statusText = node.ok ? "Online" : (d && d.status === "recently_disconnected" ? "Recent verbroken" : "Offline");
    var stCls = node.ok ? "st-online" : (d && d.status === "recently_disconnected" ? "st-recently_disconnected" : "st-offline");

    var rows = [];
    if (node.ip) rows.push("<div class='tip-row'><span>IP-adres:</span><strong class='mono'>" + esc(node.ip) + "</strong></div>");
    if (d && d.vendor) rows.push("<div class='tip-row'><span>Fabrikant:</span><strong>" + esc(d.vendor) + "</strong></div>");
    else if (meta.vendor) rows.push("<div class='tip-row'><span>Rol:</span><strong>" + esc(meta.vendor) + "</strong></div>");
    if (c && c.image) rows.push("<div class='tip-row'><span>Image:</span><span class='mono'>" + esc(c.image) + "</span></div>");

    if (c) {
      rows.push("<div class='tip-row'><span>Live verkeer:</span><strong class='num'>↓ " + fmtBps(c.rx_bps || 0) + " / ↑ " + fmtBps(c.tx_bps || 0) + "</strong></div>");
      if (c.mem_mb !== undefined && c.mem_mb !== null) {
        rows.push("<div class='tip-row'><span>Geheugen:</span><strong class='num'>" + esc(c.mem_mb) + " MB</strong></div>");
      }
    } else if (d && ((d.bytes_in || 0) > 0 || (d.bytes_out || 0) > 0)) {
      rows.push("<div class='tip-row'><span>Verkeer:</span><strong class='num'>↓ " + fmtBytes(d.bytes_in || 0) + " / ↑ " + fmtBytes(d.bytes_out || 0) + "</strong></div>");
    }

    var lastApp = d && (d.last_app_name || (d.top_apps && d.top_apps[0] && (d.top_apps[0].name || d.top_apps[0].app_name)));
    if (lastApp) {
      rows.push("<div class='tip-row'><span>Laatste app:</span><strong>" + esc(lastApp) + "</strong></div>");
    }
    if (meta.extra) {
      rows.push("<div class='tip-row'><span>Info:</span><span class='num'>" + esc(meta.extra) + "</span></div>");
    }

    var badge = c && c.is_pterodactyl ? " <span class='zone-badge zone-docker'>Pterodactyl</span>" : "";
    var foot = node.clickable ? "<div class='tip-foot'>Klik om apparaatdetails te openen</div>" : "";

    this.tooltipEl.innerHTML =
      "<div class='tip-head'><strong>" + esc(node.title) + "</strong><span class='status-badge " + stCls + "'>" + esc(statusText) + "</span></div>" +
      (badge ? "<div style='margin-bottom:5px;'>" + badge + "</div>" : "") +
      rows.join("") +
      foot;

    var cRect = this.container.getBoundingClientRect();
    var relX = clientX - cRect.left;
    var relY = clientY - cRect.top;
    positionTooltip(this.tooltipEl, relX, Math.max(46, relY - 20), cRect.width, cRect.height);
  };

  TopologyCanvas.prototype._hideTooltip = function () {
    if (this.tooltipEl) this.tooltipEl.style.display = "none";
  };

  TopologyCanvas.prototype._bindInteractions = function () {
    var self = this;

    // Zone filter buttons
    this.container.querySelectorAll("[data-topo-zone]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        self.zoneFilter = btn.getAttribute("data-topo-zone") || "all";
        self.redraw();
      });
    });

    // Online-only toggle
    var onlineBtn = this.container.querySelector("[data-topo-online]");
    if (onlineBtn) {
      onlineBtn.addEventListener("click", function () {
        self.onlineOnly = !self.onlineOnly;
        self.redraw();
      });
    }

    // Zoom / Fit buttons
    this.container.querySelectorAll("[data-topo-act]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var act = btn.getAttribute("data-topo-act");
        if (act === "zoomin") self.scale = Math.min(2.6, self.scale * 1.2);
        else if (act === "zoomout") self.scale = Math.max(0.5, self.scale / 1.2);
        else self.fit();
        self._applyTransform();
      });
    });

    if (this.svgEl) {
      this.svgEl.addEventListener("wheel", function (e) {
        e.preventDefault();
        var factor = e.deltaY < 0 ? 1.12 : 0.89;
        self.scale = Math.max(0.5, Math.min(2.8, self.scale * factor));
        self._applyTransform();
      }, { passive: false });

      this.svgEl.addEventListener("mousedown", function (e) {
        if (e.target.closest(".topo-svg-node")) return;
        self.dragging = true;
        self.dragX = e.clientX;
        self.dragY = e.clientY;
        self._hideTooltip();
      });
    }

    // Node click + interactive hover tooltip
    this.container.querySelectorAll(".topo-svg-node").forEach(function (g) {
      var nodeId = g.getAttribute("data-node-id");
      var nodeObj = self._nodeLookup[nodeId];

      g.addEventListener("click", function () {
        var ip = g.getAttribute("data-ip");
        if (ip && self.onSelectDevice) self.onSelectDevice(ip);
      });

      g.addEventListener("mouseenter", function (e) {
        if (nodeObj) self._showNodeTooltip(nodeObj, e.clientX, e.clientY);
      });

      g.addEventListener("mousemove", function (e) {
        if (nodeObj) self._showNodeTooltip(nodeObj, e.clientX, e.clientY);
      });

      g.addEventListener("mouseleave", function () {
        self._hideTooltip();
      });
    });
  };

  TopologyCanvas.prototype.destroy = function () {
    global.removeEventListener("mousemove", this._onWinMouseMove);
    global.removeEventListener("mouseup", this._onWinMouseUp);
    if (this._ro) this._ro.disconnect();
    if (this._themeMo) this._themeMo.disconnect();
  };

  global.NetScopeCharts = {
    fmtBps: fmtBps,
    fmtBytes: fmtBytes,
    fmtTime: fmtTime,
    fmtTimeFull: fmtTimeFull,
    BandwidthChart: BandwidthChart,
    BarTimelineChart: BarTimelineChart,
    HealthLatencyChart: HealthLatencyChart,
    renderCategoryDonut: renderCategoryDonut,
    renderHorizontalBars: renderHorizontalBars,
    renderSparkline: renderSparkline,
    TopologyCanvas: TopologyCanvas,
  };
})(typeof window !== "undefined" ? window : globalThis);
