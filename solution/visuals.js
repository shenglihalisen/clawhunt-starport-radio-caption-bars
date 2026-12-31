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
  var LIGHT_X = 880, LIGHT_Y = 326;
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
  function chapterState(t) {
    var idx = sceneIndexAt(t), a = [];
    for (var i = 0; i < SCENES.length; i++) a.push(i < idx ? 1 : (i === idx ? 2 : 0));
    return a;
  }
  function barState(t, b) {
    var E = b.enter, X = b.exit;
    if (t < b.t_in) return { phase: "hidden", p: 0, e: 0 };
    if (t < b.t_in + E) { var p1 = (t - b.t_in) / E; return { phase: "in", p: p1, e: easeOutCubic(p1) }; }
    if (t <= b.t_out) return { phase: "hold", p: 1, e: 1 };
    if (t < b.t_out + X) { var p2 = (t - b.t_out) / X; return { phase: "out", p: p2, e: easeInOutCubic(p2) }; }
    return { phase: "hidden", p: 0, e: 0 };
  }
  /* tab chip leads the panel: reaches 1 at 72 % of the bar's enter phase */
  function chipProgress(t, b) {
    var s = barState(t, b);
    if (s.phase === "in") return easeOutCubic(clamp01(s.p / 0.72));
    return s.phase === "hidden" ? 0 : 1;
  }
  function karaokeLit(b, t) { var n = 0; if (!b.karaoke) return 0; for (var i = 0; i < b.karaoke.length; i++) if (b.karaoke[i].t <= t) n++; return n; }
  /* continuous karaoke progress: each of the 12 cells fills over 0.375 s (0..12) */
  function karaokeProgress(t) {
    var kb = BARS[3].karaoke, s = 0;
    for (var i = 0; i < kb.length; i++) s += clamp01((t - kb[i].t) / 0.375);
    return s;
  }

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

  /* ---------- static seeded scenery (first 5 streams are unchanged since round 1; later ones append) ---------- */
  var STARS = [], FAR = [], NEAR = [], WINDOWS = [], GLINTS = [], MOON_CRATERS = [];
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
    // appended after the original streams so the harbour layout above is byte-for-byte unchanged
    for (i = 0; i < 6; i++) {
      var ang = r.rand() * Math.PI * 2, rad = Math.sqrt(r.rand()) * 17;
      MOON_CRATERS.push({ x: 806 + Math.cos(ang) * rad, y: 92 + Math.sin(ang) * rad, r: 2.2 + r.rand() * 4.0 });
    }
  })();

  /* star twinkle: deterministic alpha multiplier per star (independently recomputed in verify.py) */
  function starAlpha(i, t) { return STARS[i].a * 0.78 * (0.72 + 0.28 * Math.sin(0.9 * t + 1.7 * i)); }
  var BUOYS = [{ x: 612, y: 404, ph: 0.4 }, { x: 318, y: 408, ph: 2.2 }];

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
  /* ON AIR indicator brightness: breathes with the kick envelope */
  function onAirAlpha(t) { return 0.45 + 0.55 * levels(t).kick; }

  /* ---------- drawing helpers ---------- */
  function rr(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ---------- harbour backdrop ---------- */
  function ridgeY(x, k) {
    if (k === 0) return 392 - (20 + 9 * Math.sin(x * 0.011 + 0.6) + 5 * Math.sin(x * 0.027 + 2.1));
    return 392 - (10 + 6 * Math.sin(x * 0.016 + 3.4) + 3 * Math.sin(x * 0.041 + 1.2));
  }
  function drawBackdrop(ctx, t, L) {
    var i;
    // 1. sky
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#050915"); g.addColorStop(0.55, "#0c1730"); g.addColorStop(1, "#162a4c");
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // stars (twinkling, deterministic)
    for (i = 0; i < STARS.length; i++) {
      var st = STARS[i];
      ctx.fillStyle = "rgba(214,226,255," + starAlpha(i, t).toFixed(3) + ")";
      ctx.fillRect(st.x, st.y, st.s, st.s);
    }
    // moon: halo + disc + clipped maria (craters)
    var mg = ctx.createRadialGradient(806, 92, 6, 806, 92, 86);
    mg.addColorStop(0, "rgba(246,231,196,0.92)"); mg.addColorStop(0.32, "rgba(246,226,180,0.30)"); mg.addColorStop(1, "rgba(246,226,180,0)");
    ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(806, 92, 86, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#f6e7c4"; ctx.beginPath(); ctx.arc(806, 92, 27, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.arc(806, 92, 27, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = "rgba(214,196,158,0.55)";
    for (i = 0; i < MOON_CRATERS.length; i++) { var c = MOON_CRATERS[i]; ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    ctx.strokeStyle = "rgba(255,255,255,0.12)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(806, 92, 27, 0, Math.PI * 2); ctx.stroke();
    // 2. hills behind the skyline (two ridges) + horizon haze
    for (var k = 0; k < 2; k++) {
      ctx.beginPath(); ctx.moveTo(0, 392);
      for (var hx = 0; hx <= W; hx += 16) ctx.lineTo(hx, ridgeY(hx, k));
      ctx.lineTo(W, 392); ctx.closePath();
      ctx.fillStyle = k === 0 ? "#0e1a36" : "#0b1528"; ctx.fill();
    }
    var hz0 = ctx.createLinearGradient(0, 322, 0, 396);
    hz0.addColorStop(0, "rgba(70,104,160,0)"); hz0.addColorStop(1, "rgba(70,104,160,0.16)");
    ctx.fillStyle = hz0; ctx.fillRect(0, 322, W, 74);
    // 3. far skyline / near quay / lit windows
    ctx.fillStyle = "#101d38";
    for (i = 0; i < FAR.length; i++) ctx.fillRect(FAR[i].x, 392 - FAR[i].h, FAR[i].w, FAR[i].h);
    ctx.fillStyle = "#081226";
    for (i = 0; i < NEAR.length; i++) ctx.fillRect(NEAR[i].x, 396 - NEAR[i].h, NEAR[i].w, NEAR[i].h);
    ctx.fillStyle = "rgba(255,196,120," + (0.50 + 0.34 * L.pad).toFixed(3) + ")";
    for (i = 0; i < WINDOWS.length; i++) ctx.fillRect(WINDOWS[i].x, WINDOWS[i].y, WINDOWS[i].w, WINDOWS[i].h);
    // 4. sea + glints
    ctx.fillStyle = "#050a16"; ctx.fillRect(0, 396, W, 144);
    ctx.fillStyle = "rgba(124,156,255,0.10)"; ctx.fillRect(0, 396, W, 2);
    for (i = 0; i < GLINTS.length; i++) {
      var rf = GLINTS[i];
      var ra = (0.08 + 0.32 * L.pad) * (0.55 + 0.45 * Math.sin(t * 2.0 + rf.ph));
      ctx.fillStyle = rf.cyan ? "rgba(124,220,255," + Math.max(0, ra).toFixed(3) + ")" : "rgba(255,205,130," + Math.max(0, ra).toFixed(3) + ")";
      ctx.fillRect(rf.x, rf.y, rf.w, 3);
    }
    // 5. buoys (red lights bobbing on the water)
    for (i = 0; i < BUOYS.length; i++) {
      var b = BUOYS[i];
      var ba = 0.30 + 0.50 * (0.5 + 0.5 * Math.sin(1.6 * t + b.ph));
      ctx.fillStyle = "rgba(255,107,95," + ba.toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(b.x, b.y, 2.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(255,107,95," + (ba * 0.32).toFixed(3) + ")";
      ctx.fillRect(b.x - 1, b.y + 4, 2, 10);
    }
    // 6. lighthouse beam (sweeping, additive) + lighthouse body
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.translate(LIGHT_X, LIGHT_Y + 4);
    ctx.rotate(Math.PI + 0.55 * Math.sin(t * 0.55));
    var bg = ctx.createLinearGradient(0, 0, 240, 0);
    bg.addColorStop(0, "rgba(255,230,176,0.26)"); bg.addColorStop(0.5, "rgba(255,230,176,0.09)"); bg.addColorStop(1, "rgba(255,230,176,0)");
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(240, -20); ctx.lineTo(240, 20); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#0a1426";
    ctx.beginPath(); ctx.moveTo(LIGHT_X - 9, 396); ctx.lineTo(LIGHT_X - 5, LIGHT_Y + 6); ctx.lineTo(LIGHT_X + 5, LIGHT_Y + 6); ctx.lineTo(LIGHT_X + 9, 396); ctx.closePath(); ctx.fill();
    ctx.fillRect(LIGHT_X - 7, LIGHT_Y + 2, 14, 5);
    ctx.fillStyle = "#0c1830";
    ctx.beginPath(); ctx.moveTo(LIGHT_X - 6, LIGHT_Y + 2); ctx.lineTo(LIGHT_X, LIGHT_Y - 6); ctx.lineTo(LIGHT_X + 6, LIGHT_Y + 2); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(LIGHT_X, LIGHT_Y + 4, 3, 0, Math.PI * 2); ctx.fillStyle = "#ffe6b0"; ctx.fill();
    // 7. radio tower silhouette + beacon
    ctx.strokeStyle = "rgba(4,8,18,0.95)"; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(134, 396); ctx.lineTo(147, 170); ctx.lineTo(153, 170); ctx.lineTo(166, 396); ctx.stroke();
    ctx.lineWidth = 1.2; ctx.strokeStyle = "rgba(4,8,18,0.90)";
    for (i = 0; i < 5; i++) { var yy = 184 + i * 42; var half = 3 + (yy - 170) / 226 * 10; ctx.beginPath(); ctx.moveTo(TOWER_X - half, yy); ctx.lineTo(TOWER_X + half, yy); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(TOWER_X, 170); ctx.lineTo(TOWER_X, TOWER_Y); ctx.stroke();
    ctx.beginPath(); ctx.arc(TOWER_X, TOWER_Y, 4, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,107,95," + (0.55 + 0.45 * L.kick).toFixed(3) + ")"; ctx.fill();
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
    // dial marker at 96.5: soft halo + triangle + label
    var dx = x0 + (C.meta.dial_freq - fmin) / (fmax - fmin) * (x1 - x0);
    var hg = ctx.createRadialGradient(dx, 94, 2, dx, 94, 26);
    hg.addColorStop(0, "rgba(255,207,110,0.30)"); hg.addColorStop(1, "rgba(255,207,110,0)");
    ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(dx, 94, 26, 0, Math.PI * 2); ctx.fill();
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

  /* tab chip: drawn after the panel, leads the panel's entrance (chipProgress) */
  function drawTab(ctx, t, bar, st) {
    var x = bar.rect[0], y = bar.rect[1];
    var eC = chipProgress(t, bar);
    var a = st.phase === "out" ? 1 - st.e : (st.phase === "in" ? eC : 1);
    if (a <= 0.001) return;
    var dx = 0, dy = 0;
    if (st.phase === "in") {
      if (bar.enter_mode === "slide-left") dx = -46 * (1 - eC);
      else if (bar.enter_mode === "drop") dy = -20 * (1 - eC);
      else if (bar.enter_mode === "rise") dy = 16 * (1 - eC);
    } else if (st.phase === "out") {
      if (bar.exit_mode === "sink") dy = 10 * st.e;
    }
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(dx, dy);
    var tw = 20 + 16 * bar.tab.length;
    rr(ctx, x + 16, y - 28, tw, 24, 7); ctx.fillStyle = bar.accent; ctx.fill();
    ctx.textBaseline = "middle"; ctx.textAlign = "center";
    ctx.font = "700 13px " + FONT_UI; ctx.fillStyle = "#0b1222";
    ctx.fillText(bar.tab, x + 16 + tw / 2, y - 15.5);
    ctx.textAlign = "left";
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
    var accent = bar.accent;
    var eg = st.phase === "out" ? 1 : e;   // growth factor: stays full while the bar fades out
    ctx.save();
    if (clip) { ctx.beginPath(); ctx.rect(clip.x, clip.y, Math.max(0, clip.w), clip.h); ctx.clip(); }
    ctx.globalAlpha = alpha;
    ctx.translate(dx, dy);
    // panel
    rr(ctx, x, y, w, h, 12);
    var pg = ctx.createLinearGradient(x, y, x, y + h);
    pg.addColorStop(0, "rgba(12,22,44,0.94)"); pg.addColorStop(1, "rgba(7,13,28,0.93)");
    ctx.fillStyle = pg; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = rgba(accent, 0.45); rr(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 12); ctx.stroke();
    // inner hairline + top highlight
    rr(ctx, x + 4.5, y + 4.5, w - 9, h - 9, 8); ctx.strokeStyle = rgba(accent, 0.13); ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.08)"; ctx.fillRect(x + 16, y + 1.5, w - 32, 1);
    // sheen sweep (clipped to the panel)
    ctx.save();
    rr(ctx, x, y, w, h, 12); ctx.clip();
    var sx = x - 90 + ((t - bar.t_in) * 170) % (w + 180);
    var sg = ctx.createLinearGradient(sx - 46, 0, sx + 46, 0);
    sg.addColorStop(0, "rgba(255,255,255,0)"); sg.addColorStop(0.5, "rgba(255,255,255,0.06)"); sg.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = sg; ctx.fillRect(x, y, w, h);
    ctx.restore();
    // rail pill + registration tick (top-right corner)
    if (bar.kind !== "signoff") {
      rr(ctx, x + 12, y + 14, 8, h - 28, 4); ctx.fillStyle = accent; ctx.fill();
      ctx.strokeStyle = rgba(accent, 0.55); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x + w - 20, y + 9); ctx.lineTo(x + w - 10, y + 9); ctx.lineTo(x + w - 10, y + 15); ctx.stroke();
    }
    ctx.textBaseline = "middle"; ctx.textAlign = "left";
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
      ctx.strokeStyle = rgba(accent, 0.35); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x + 66, y + 55, 32.5, 0, Math.PI * 2); ctx.stroke();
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
      var cx = x + 40, cy = y + 48, lit = karaokeLit(bar, t), uw = 0, fillW = 0;
      for (var i = 0; i < bar.karaoke.length; i++) {
        var u = bar.karaoke[i], cw = ctx.measureText(u.ch).width;
        ctx.fillStyle = i < lit ? accent : "rgba(244,239,226,0.38)";
        ctx.fillText(u.ch, cx, cy);
        uw += cw; fillW += cw * clamp01((t - u.t) / 0.375);
        cx += cw;
      }
      // karaoke underline: base track + continuous accent fill (0..sentence width)
      rr(ctx, x + 40, y + 73, uw, 2, 1); ctx.fillStyle = "rgba(255,255,255,0.12)"; ctx.fill();
      if (fillW > 1) { rr(ctx, x + 40, y + 73, fillW, 2, 1); ctx.fillStyle = accent; ctx.fill(); }
      ctx.font = "600 12.5px " + FONT_MONO; ctx.fillStyle = "rgba(196,210,232,0.86)";
      ctx.fillText(bar.sub, x + 42, y + 98);
    } else if (bar.kind === "signoff") {
      ctx.textAlign = "center";
      ctx.font = "700 40px " + FONT_UI; ctx.fillStyle = INK;
      ctx.fillText(bar.title, x + w / 2, y + 40);
      ctx.font = "600 12.5px " + FONT_MONO; ctx.fillStyle = "rgba(196,210,232,0.86)";
      ctx.fillText(bar.sub, x + w / 2, y + 72);
      ctx.textAlign = "left";
      rr(ctx, x + w / 2 - 46 * eg, y + h - 14, Math.max(2, 92 * eg), 3, 1.5); ctx.fillStyle = accent; ctx.fill();
    }
    // bottom accent hairline that grows with the entrance (ident / host / caller)
    if (bar.kind !== "now" && bar.kind !== "signoff") {
      rr(ctx, x + 40, y + h - 11, Math.max(2, (w - 80) * eg), 2, 1); ctx.fillStyle = rgba(accent, 0.55); ctx.fill();
    }
    ctx.restore();
    drawTab(ctx, t, bar, st);
  }

  function drawHud(ctx, t) {
    var idx = sceneIndexAt(t), sc = SCENES[idx], beatIdx = Math.floor(t / BEAT) % 4, i;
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
    for (i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.arc(W - 30 - (3 - i) * 14, 66, 4, 0, Math.PI * 2);
      ctx.fillStyle = i === beatIdx ? sc.accent : "rgba(255,255,255,0.22)"; ctx.fill();
    }
    // ON AIR indicator + 5-chapter strip (top centre)
    ctx.textAlign = "left";
    ctx.fillStyle = "rgba(255,107,95," + onAirAlpha(t).toFixed(3) + ")";
    ctx.beginPath(); ctx.arc(362, 24, 4, 0, Math.PI * 2); ctx.fill();
    ctx.font = "700 11px " + FONT_MONO; ctx.fillStyle = "rgba(255,150,140,0.90)";
    ctx.fillText("ON AIR", 372, 24);
    var ch = chapterState(t);
    for (i = 0; i < 5; i++) {
      rr(ctx, 428 + i * 35, 22, 30, 4, 2);
      ctx.fillStyle = ch[i] === 2 ? sc.accent : (ch[i] === 1 ? rgba(SCENES[i].accent, 0.35) : "rgba(255,255,255,0.16)");
      ctx.fill();
    }
    ctx.restore();
  }

  function renderFrame(ctx, t, layers) {
    t = Math.max(0, Math.min(DURATION, t));
    layers = layers || {};
    var L = levels(t), i;
    drawBackdrop(ctx, t, L);
    if (layers.ticker !== false) drawTicker(ctx, t);
    if (layers.signal !== false) drawSignal(ctx, t, L);
    if (layers.bars !== false) {
      var sc = SCENES[sceneIndexAt(t)], bar = null;
      for (i = 0; i < BARS.length; i++) if (BARS[i].scene === sc.index) bar = BARS[i];
      if (bar) drawBar(ctx, t, bar);
    }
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
    tickerOffset: tickerOffset, tickerPeriod: tickerPeriod, easeOutCubic: easeOutCubic, easeInOutCubic: easeInOutCubic,
    STARS: STARS, chapterState: chapterState, starAlpha: starAlpha, karaokeProgress: karaokeProgress,
    onAirAlpha: onAirAlpha, chipProgress: chipProgress
  };
})();
