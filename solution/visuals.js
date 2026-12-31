/* visuals.js — deterministic Canvas 2D renderer for 「星港电台 · 深夜频率」 (字幕条).
 * Everything on screen is a pure function of t (seconds): renderFrame(ctx, t, layers).
 * Seeded statics come from an LCG(20261231); no Math.random / Date.now anywhere.
 */
(function () {
  "use strict";
  var S = window.SCORE, C = window.CUES, W = 960, H = 540;
  var BEAT = S.meta.beat_sec, BAR = S.meta.bar_sec, DURATION = S.meta.duration_sec;
  var SCENE_SEC = C.meta.scene_sec, SCENES = C.scenes, BARS = C.bars;
  var FONT_UI = '"Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
  var FONT_MONO = 'Consolas, "Courier New", monospace';
  var INK = "#f4efe2";
  var TOWER_X = 150, TOWER_Y = 148;
  var MQ_TEXT = "星港电台 · 深夜频率 96.5 MHz · 正在直播 · 星港夜航 第 42 期 · 来电 07 · 晚安，星港 · ";
  var MQ_FONT = "600 13px " + FONT_UI;
  var MQ_SPEED = 64;

  function LCG(seed) { this.s = seed >>> 0; }
  LCG.prototype.next = function () { this.s = (this.s * 1664525 + 1013904223) >>> 0; return this.s; };
  LCG.prototype.rand = function () { return this.next() / 4294967296.0; };

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function hexToRgb(hex) { var h = hex.replace("#", ""); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
  function rgba(hex, a) { var c = hexToRgb(hex); return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a.toFixed(4) + ")"; }

  /* ---------- easing + pure timeline logic (independently recomputed in tools/verify.py) ---------- */
  function easeOutCubic(p) { p = clamp01(p); var q = 1 - p; return 1 - q * q * q; }
  function easeInOutCubic(p) { p = clamp01(p); return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }
  function sceneIndexAt(t) { return Math.min(SCENES.length - 1, Math.max(0, Math.floor(t / SCENE_SEC))); }
  function barState(t, b) {
    var E = b.enter, X = b.exit;
    if (t < b.t_in) return { phase: "hidden", p: 0, e: 0 };
    if (t < b.t_in + E) { var p1 = (t - b.t_in) / E; return { phase: "in", p: p1, e: easeOutCubic(p1) }; }
    if (t <= b.t_out) return { phase: "hold", p: 1, e: 1 };
    if (t < b.t_out + X) { var p2 = (t - b.t_out) / X; return { phase: "out", p: p2, e: easeInOutCubic(p2) }; }
    return { phase: "hidden", p: 0, e: 0 };
  }
  function karaokeLit(b, t) { var n = 0; if (!b.karaoke) return 0; for (var i = 0; i < b.karaoke.length; i++) if (b.karaoke[i].t <= t) n++; return n; }

  var _mqPeriod = 0, _mqCtx = null;
  function tickerPeriod() {
    if (!_mqPeriod) {
      if (!_mqCtx) _mqCtx = document.createElement("canvas").getContext("2d");
      _mqCtx.font = MQ_FONT;
      _mqPeriod = Math.round(_mqCtx.measureText(MQ_TEXT).width + 40);
    }
    return _mqPeriod;
  }
  function tickerOffset(t) { var P = tickerPeriod(); var o = (t * MQ_SPEED) % P; return o < 0 ? o + P : o; }

  /* ---------- static seeded scenery ---------- */
  var STARS = [], FAR = [], NEAR = [], WINDOWS = [], GLINTS = [];
  (function () {
    var r = new LCG(20261231), i;
    for (i = 0; i < 90; i++) STARS.push({ x: r.rand() * W, y: r.rand() * 300, a: 0.15 + r.rand() * 0.45, s: 0.8 + r.rand() * 1.2 });
    var x = -18;
    while (x < W + 18) { var w = 38 + Math.floor(r.rand() * 54), h = 22 + Math.floor(r.rand() * 54); FAR.push({ x: x, w: w, h: h }); x += w + 3 + Math.floor(r.rand() * 9); }
    x = -24;
    while (x < W + 24) { var w2 = 52 + Math.floor(r.rand() * 70), h2 = 34 + Math.floor(r.rand() * 66); NEAR.push({ x: x, w: w2, h: h2 }); x += w2 + 5 + Math.floor(r.rand() * 14); }
    NEAR.forEach(function (b) {
      for (var wy = 0; wy < Math.floor((b.h - 12) / 13); wy++) {
        for (var wx = 0; wx < Math.floor((b.w - 10) / 11); wx++) {
          if (r.rand() < 0.30) WINDOWS.push({ x: b.x + 6 + wx * 11, y: 396 - b.h + 9 + wy * 13, w: 4, h: 6 });
        }
      }
    });
    for (i = 0; i < 24; i++) GLINTS.push({ x: 24 + r.rand() * 800, y: 404 + (i % 11) * 8, w: 24 + r.rand() * 110, cyan: (i % 3 === 0), ph: r.rand() * 6.28 });
  })();

  /* ---------- envelopes (shared by audio proxy + visuals) ---------- */
  function envOf(ev, t) {
    var u = t - ev.t;
    if (u < 0) return 0;
    if (ev.type === "pad") {
      if (u > ev.dur) return 0;
      var a = Math.min(1, u / 0.18), rz = Math.min(1, (ev.dur - u) / 0.28);
      return ev.vel * Math.max(0, Math.min(a, rz));
    }
    var d = ev.dur || 0.2;
    if (u > d) return 0;
    var x = u / d;
    return ev.vel * Math.exp(-3.0 * x) * (1 - x);
  }
  function maxEnv(list, t) { var m = 0; for (var i = 0; i < list.length; i++) { var v = envOf(list[i], t); if (v > m) m = v; } return m; }

  var EV = { pad: [], bass: [], kick: [], snare: [], hat: [], arp: [] };
  S.events.forEach(function (e) { EV[e.type].push(e); });

  function levels(t) {
    return {
      pad: maxEnv(EV.pad, t), bass: maxEnv(EV.bass, t), kick: maxEnv(EV.kick, t),
      snare: maxEnv(EV.snare, t), hat: maxEnv(EV.hat, t), arp: maxEnv(EV.arp, t)
    };
  }
  /* analytic audio-RMS proxy from the same score (used by ?verify=1) */
  function audioRms(t) {
    var L = levels(t);
    var e = Math.pow(0.9 * L.pad, 2) + Math.pow(0.6 * L.bass, 2) + Math.pow(0.8 * L.kick, 2) + Math.pow(0.55 * L.snare, 2) + Math.pow(0.25 * L.hat, 2) + Math.pow(0.4 * L.arp, 2);
    return Math.sqrt(e);
  }
  function bandEnv(k, t, L) {
    var v = 0.45 * L.pad * (0.60 + 0.40 * Math.sin(0.55 * k + 1.2 * t))
          + 0.80 * L.bass * ((k % 6) < 2 ? 1 : 0.25)
          + 0.50 * L.arp * ((k % 4) === 1 ? 1 : 0.2)
          + 0.45 * L.snare * ((k % 2) === 0 ? 1 : 0.3)
          + 0.15 * L.hat;
    return Math.max(0, Math.min(1, v));
  }

  /* ---------- drawing helpers ---------- */
  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ---------- layers ---------- */
  function drawTicker(ctx, t) {
    var x0 = 40, x1 = 920, ry = 100, fmin = C.meta.dial_min, fmax = C.meta.dial_max;
    ctx.save();
    ctx.textBaseline = "middle";
    ctx.strokeStyle = "rgba(150,176,214,0.30)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0, ry); ctx.lineTo(x1, ry); ctx.stroke();
    // scrolling minor ticks (dial motion)
    var off = (t * 18) % 11; if (off < 0) off += 11;
    ctx.strokeStyle = "rgba(150,176,214,0.16)";
    ctx.beginPath();
    for (var x = x0 - off; x <= x1; x += 11) { ctx.moveTo(x, ry - 4); ctx.lineTo(x, ry); }
    ctx.stroke();
    // major ticks + labels every 4 MHz
    ctx.textAlign = "center";
    for (var f = fmin; f <= fmax; f += 4) {
      var mx = x0 + (f - fmin) / (fmax - fmin) * (x1 - x0);
      ctx.strokeStyle = "rgba(176,194,222,0.55)"; ctx.beginPath(); ctx.moveTo(mx, ry - 8); ctx.lineTo(mx, ry); ctx.stroke();
      ctx.font = "600 10px " + FONT_MONO; ctx.fillStyle = "rgba(176,194,222,0.80)";
      ctx.fillText(String(f), mx, ry - 17);
    }
    // dial marker at 96.5
    var dx = x0 + (C.meta.dial_freq - fmin) / (fmax - fmin) * (x1 - x0);
    ctx.fillStyle = "#ffcf6e";
    ctx.beginPath(); ctx.moveTo(dx, ry - 1); ctx.lineTo(dx - 6, ry - 11); ctx.lineTo(dx + 6, ry - 11); ctx.closePath(); ctx.fill();
    ctx.font = "700 12px " + FONT_MONO; ctx.fillText("96.5", dx, ry + 14);
    // bottom marquee strip
    var P = tickerPeriod(), moff = tickerOffset(t);
    ctx.fillStyle = "rgba(4,8,18,0.90)"; ctx.fillRect(0, 506, W, 34);
    ctx.fillStyle = "rgba(150,176,214,0.22)"; ctx.fillRect(0, 506, W, 1);
    ctx.font = MQ_FONT; ctx.fillStyle = "rgba(196,210,232,0.82)"; ctx.textAlign = "left";
    for (var k = -1; k <= 1; k++) ctx.fillText(MQ_TEXT, 40 - moff + k * P, 524);
    ctx.restore();
  }

  function drawSignal(ctx, t, L) {
    var i, kx = 54, kbw = 6, kstep = 18, baseY = 500;
    for (i = 0; i < 48; i++) {
      var e = bandEnv(i, t, L);
      var bh = 2 + 30 * e;
      ctx.fillStyle = e > 0.55 ? "rgba(255,207,110,0.82)" : "rgba(95,216,232,0.66)";
      ctx.fillRect(kx + i * kstep, baseY - bh, kbw, bh);
    }
    // beat rings from the tower beacon
    for (i = 0; i < S.beats.length; i++) {
      var age = t - S.beats[i];
      if (age >= 0 && age <= 0.85) {
        var p = age / 0.85;
        ctx.beginPath(); ctx.arc(TOWER_X, TOWER_Y, 8 + 92 * p, 0, Math.PI * 2);
        ctx.lineWidth = 2 * (1 - p) + 0.5; ctx.strokeStyle = "rgba(255,207,110," + (0.50 * (1 - p)).toFixed(3) + ")"; ctx.stroke();
      }
    }
    // beacon halo tracking kick energy
    var hy = ctx.createRadialGradient(TOWER_X, TOWER_Y, 2, TOWER_X, TOWER_Y, 34);
    hy.addColorStop(0, "rgba(255,107,95," + (0.50 * L.kick + 0.10).toFixed(3) + ")"); hy.addColorStop(1, "rgba(255,107,95,0)");
    ctx.fillStyle = hy; ctx.beginPath(); ctx.arc(TOWER_X, TOWER_Y, 34, 0, Math.PI * 2); ctx.fill();
    // additive energy glow — keeps mean frame luminance in step with audio RMS
    var mix = clamp01(audioRms(t) / 0.9);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    var hz = ctx.createRadialGradient(480, 300, 24, 480, 300, 600);
    hz.addColorStop(0, "rgba(255,196,120," + (0.30 * mix).toFixed(4) + ")");
    hz.addColorStop(0.55, "rgba(255,150,90," + (0.12 * mix).toFixed(4) + ")");
    hz.addColorStop(1, "rgba(255,150,90,0)");
    ctx.fillStyle = hz; ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function drawBar(ctx, t, bar) {
    var st = barState(t, bar);
    if (st.phase === "hidden") return;
    var x = bar.rect[0], y = bar.rect[1], w = bar.rect[2], h = bar.rect[3];
    var e = st.e, alpha = 1, dx = 0, dy = 0, clip = null;
    if (st.phase === "in") {
      if (bar.enter_mode === "wipe-left") clip = { x: x, y: y - 34, w: w * e, h: h + 44 };
      else if (bar.enter_mode === "slide-left") { dx = -46 * (1 - e); alpha = e; }
      else if (bar.enter_mode === "drop") { dy = -20 * (1 - e); alpha = e; }
      else if (bar.enter_mode === "grow-center") clip = { x: x + w / 2 - (w / 2) * e, y: y - 34, w: w * e, h: h + 48 };
      else if (bar.enter_mode === "rise") { dy = 16 * (1 - e); alpha = e; }
    } else if (st.phase === "out") {
      alpha = 1 - e;
      if (bar.exit_mode === "sink") dy = 10 * e;
    }
    if (alpha <= 0.001) return;
    ctx.save();
    if (clip) { ctx.beginPath(); ctx.rect(clip.x, clip.y, Math.max(0, clip.w), clip.h); ctx.clip(); }
    ctx.globalAlpha = alpha;
    ctx.translate(dx, dy);
    var accent = bar.accent;
    // panel
    rr(ctx, x, y, w, h, 12);
    var pg = ctx.createLinearGradient(x, y, x, y + h);
    pg.addColorStop(0, "rgba(12,22,44,0.94)"); pg.addColorStop(1, "rgba(7,13,28,0.93)");
    ctx.fillStyle = pg; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = rgba(accent, 0.45); rr(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 12); ctx.stroke();
    if (bar.kind !== "signoff") { rr(ctx, x + 12, y + 14, 8, h - 28, 4); ctx.fillStyle = accent; ctx.fill(); }
    // tab chip
    var tw = 20 + 16 * bar.tab.length;
    rr(ctx, x + 16, y - 28, tw, 24, 7); ctx.fillStyle = accent; ctx.fill();
    ctx.textBaseline = "middle"; ctx.textAlign = "center";
    ctx.font = "700 13px " + FONT_UI; ctx.fillStyle = "#0b1222";
    ctx.fillText(bar.tab, x + 16 + tw / 2, y - 15.5);
    ctx.textAlign = "left";
    if (bar.kind === "ident") {
      ctx.font = "800 30px " + FONT_MONO; ctx.fillStyle = accent; ctx.textAlign = "right";
      ctx.fillText(bar.badge, x + w - 26, y + 42);
      ctx.textAlign = "left";
      ctx.font = "700 40px " + FONT_UI; ctx.fillStyle = INK;
      ctx.fillText(bar.title, x + 40, y + 38);
      ctx.font = "600 13px " + FONT_MONO; ctx.fillStyle = "rgba(196,210,232,0.86)";
      ctx.fillText(bar.sub, x + 42, y + 72);
    } else if (bar.kind === "host") {
      ctx.beginPath(); ctx.arc(x + 66, y + 55, 28, 0, Math.PI * 2); ctx.fillStyle = accent; ctx.fill();
      ctx.font = "700 26px " + FONT_UI; ctx.fillStyle = "#160c0a"; ctx.textAlign = "center";
      ctx.fillText(bar.badge, x + 66, y + 56);
      ctx.textAlign = "left";
      ctx.font = "700 36px " + FONT_UI; ctx.fillStyle = INK;
      ctx.fillText(bar.title, x + 112, y + 42);
      ctx.font = "600 12.5px " + FONT_MONO; ctx.fillStyle = "rgba(196,210,232,0.86)";
      ctx.fillText(bar.sub, x + 114, y + 78);
    } else if (bar.kind === "now") {
      ctx.font = "700 34px " + FONT_UI; ctx.fillStyle = INK;
      ctx.fillText(bar.title, x + 40, y + 37);
      ctx.font = "600 12.5px " + FONT_MONO; ctx.fillStyle = "rgba(196,210,232,0.86)";
      ctx.fillText(bar.sub, x + 42, y + 68);
      ctx.font = "700 18px " + FONT_MONO; ctx.fillStyle = accent; ctx.textAlign = "right";
      ctx.fillText(bar.badge, x + w - 28, y + 40);
      ctx.textAlign = "left";
      // programme progress line along the bottom inside the bar
      var tx = x + 40, ty = y + h - 17, twd = w - 80;
      rr(ctx, tx, ty, twd, 5, 2.5); ctx.fillStyle = "rgba(255,255,255,0.14)"; ctx.fill();
      var pr = clamp01((t - bar.t_in) / (bar.t_out - bar.t_in));
      if (pr > 0.002) { rr(ctx, tx, ty, Math.max(5, twd * pr), 5, 2.5); ctx.fillStyle = accent; ctx.fill(); }
    } else if (bar.kind === "caller") {
      ctx.font = "700 40px " + FONT_UI; ctx.textBaseline = "middle";
      var cx = x + 40, cy = y + 48, lit = karaokeLit(bar, t);
      for (var i = 0; i < bar.karaoke.length; i++) {
        var u = bar.karaoke[i];
        ctx.fillStyle = i < lit ? accent : "rgba(244,239,226,0.38)";
        ctx.fillText(u.ch, cx, cy);
        cx += ctx.measureText(u.ch).width;
      }
      ctx.font = "600 12.5px " + FONT_MONO; ctx.fillStyle = "rgba(196,210,232,0.86)";
      ctx.fillText(bar.sub, x + 42, y + 98);
    } else if (bar.kind === "signoff") {
      ctx.textAlign = "center";
      ctx.font = "700 40px " + FONT_UI; ctx.fillStyle = INK;
      ctx.fillText(bar.title, x + w / 2, y + 40);
      ctx.font = "600 12.5px " + FONT_MONO; ctx.fillStyle = "rgba(196,210,232,0.86)";
      ctx.fillText(bar.sub, x + w / 2, y + 72);
      rr(ctx, x + w / 2 - 46, y + h - 14, 92, 3, 1.5); ctx.fillStyle = accent; ctx.fill();
      ctx.textAlign = "left";
    }
    ctx.restore();
  }

  function drawHud(ctx, t) {
    var idx = sceneIndexAt(t), sc = SCENES[idx], beatIdx = Math.floor(t / BEAT) % 4;
    ctx.save();
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.font = "600 15px " + FONT_UI; ctx.fillStyle = "rgba(232,238,250,0.93)";
    ctx.fillText("星港电台 · 深夜频率", 26, 24);
    ctx.font = "600 12px " + FONT_MONO; ctx.fillStyle = "rgba(170,188,216,0.82)";
    ctx.fillText("96.5 MHz · 80 BPM · D minor", 26, 46);
    ctx.textAlign = "right";
    ctx.font = "600 13px " + FONT_MONO; ctx.fillStyle = "rgba(190,205,230,0.88)";
    ctx.fillText("T+" + t.toFixed(3) + "s · 第 " + (idx + 1) + "/5 条", W - 24, 24);
    ctx.font = "600 12.5px " + FONT_UI; ctx.fillStyle = sc.accent;
    ctx.fillText(sc.label, W - 24, 46);
    for (var i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.arc(W - 30 - (3 - i) * 14, 66, 4, 0, Math.PI * 2);
      ctx.fillStyle = i === beatIdx ? sc.accent : "rgba(255,255,255,0.22)"; ctx.fill();
    }
    ctx.textAlign = "left";
    ctx.restore();
  }

  function renderFrame(ctx, t, layers) {
    t = Math.max(0, Math.min(DURATION, t));
    layers = layers || {};
    var L = levels(t), i;
    // 1. sky
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#050915"); g.addColorStop(0.55, "#0c1730"); g.addColorStop(1, "#162a4c");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // stars
    for (i = 0; i < STARS.length; i++) { var st = STARS[i]; ctx.fillStyle = "rgba(214,226,255," + (st.a * 0.78).toFixed(3) + ")"; ctx.fillRect(st.x, st.y, st.s, st.s); }
    // moon
    var mg = ctx.createRadialGradient(806, 92, 6, 806, 92, 86);
    mg.addColorStop(0, "rgba(246,231,196,0.92)"); mg.addColorStop(0.32, "rgba(246,226,180,0.30)"); mg.addColorStop(1, "rgba(246,226,180,0)");
    ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(806, 92, 86, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#f6e7c4"; ctx.beginPath(); ctx.arc(806, 92, 27, 0, Math.PI * 2); ctx.fill();
    // far skyline
    ctx.fillStyle = "#101d38";
    for (i = 0; i < FAR.length; i++) ctx.fillRect(FAR[i].x, 392 - FAR[i].h, FAR[i].w, FAR[i].h);
    // near quay
    ctx.fillStyle = "#081226";
    for (i = 0; i < NEAR.length; i++) ctx.fillRect(NEAR[i].x, 396 - NEAR[i].h, NEAR[i].w, NEAR[i].h);
    // lit windows
    ctx.fillStyle = "rgba(255,196,120," + (0.50 + 0.34 * L.pad).toFixed(3) + ")";
    for (i = 0; i < WINDOWS.length; i++) ctx.fillRect(WINDOWS[i].x, WINDOWS[i].y, WINDOWS[i].w, WINDOWS[i].h);
    // 2. sea
    ctx.fillStyle = "#050a16"; ctx.fillRect(0, 396, W, 144);
    ctx.fillStyle = "rgba(124,156,255,0.10)"; ctx.fillRect(0, 396, W, 2);
    for (i = 0; i < GLINTS.length; i++) {
      var rf = GLINTS[i];
      var ra = (0.08 + 0.32 * L.pad) * (0.55 + 0.45 * Math.sin(t * 2.0 + rf.ph));
      ctx.fillStyle = rf.cyan ? "rgba(124,220,255," + Math.max(0, ra).toFixed(3) + ")" : "rgba(255,205,130," + Math.max(0, ra).toFixed(3) + ")";
      ctx.fillRect(rf.x, rf.y, rf.w, 3);
    }
    // 3. radio tower silhouette + beacon
    ctx.strokeStyle = "rgba(4,8,18,0.95)"; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(134, 396); ctx.lineTo(147, 170); ctx.lineTo(153, 170); ctx.lineTo(166, 396); ctx.stroke();
    ctx.lineWidth = 1.2; ctx.strokeStyle = "rgba(4,8,18,0.90)";
    for (i = 0; i < 5; i++) { var yy = 184 + i * 42; var half = 3 + (yy - 170) / 226 * 10; ctx.beginPath(); ctx.moveTo(TOWER_X - half, yy); ctx.lineTo(TOWER_X + half, yy); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(TOWER_X, 170); ctx.lineTo(TOWER_X, TOWER_Y); ctx.stroke();
    ctx.beginPath(); ctx.arc(TOWER_X, TOWER_Y, 4, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,107,95," + (0.55 + 0.45 * L.kick).toFixed(3) + ")"; ctx.fill();
    // 4. layers
    if (layers.ticker !== false) drawTicker(ctx, t);
    if (layers.signal !== false) drawSignal(ctx, t, L);
    if (layers.bars !== false) {
      var sc = SCENES[sceneIndexAt(t)], bar = null;
      for (i = 0; i < BARS.length; i++) if (BARS[i].scene === sc.index) bar = BARS[i];
      if (bar) drawBar(ctx, t, bar);
    }
    // 5. HUD text (drawn on canvas -> part of the frame)
    drawHud(ctx, t);
  }

  /* FNV-1a over sampled pixels + mean luminance (0..1) */
  function frameStats(ctx) {
    var d = ctx.getImageData(0, 0, W, H).data;
    var h = 0x811c9dc5 >>> 0, sum = 0, n = 0;
    for (var i = 0; i < d.length; i += 44) { // every 11th pixel
      var r = d[i], g = d[i + 1], b = d[i + 2];
      sum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
      h ^= r; h = Math.imul(h, 16777619) >>> 0;
      h ^= g; h = Math.imul(h, 16777619) >>> 0;
      h ^= b; h = Math.imul(h, 16777619) >>> 0;
      n++;
    }
    return { lum: sum / n / 255, hash: ("00000000" + h.toString(16)).slice(-8) };
  }

  window.MVVIS = {
    W: W, H: H, renderFrame: renderFrame, audioRms: audioRms, levels: levels, frameStats: frameStats,
    envOf: envOf, EV: EV, bandEnv: bandEnv, BEAT: BEAT, BAR: BAR, DURATION: DURATION,
    SCENES: SCENES, BARS: BARS, sceneIndexAt: sceneIndexAt, barState: barState, karaokeLit: karaokeLit,
    tickerOffset: tickerOffset, tickerPeriod: tickerPeriod, easeOutCubic: easeOutCubic, easeInOutCubic: easeInOutCubic
  };
})();
