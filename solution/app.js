/* app.js — state, clock, controls, verify mode, diagnostics. */
(function () {
  "use strict";
  var V = window.MVVIS, A = window.MVAUDIO, S = window.SCORE, C = window.CUES;
  var DUR_MS = Math.round(S.meta.duration_sec * 1000);
  var $ = function (id) { return document.getElementById(id); };
  var canvas = $("stage"), ctx = canvas.getContext("2d", { willReadFrequently: true });

  window.__errors = [];
  window.addEventListener("error", function (e) { window.__errors.push(String(e.message || e.error || e)); });
  window.addEventListener("unhandledrejection", function (e) { window.__errors.push("unhandledrejection: " + String(e.reason)); });

  var params = new URLSearchParams(location.search);
  var state = { t: 0, playing: false, muted: false, layers: { bars: true, ticker: true, signal: true } };
  if (params.get("t") !== null) { var tv = parseFloat(params.get("t")); if (isFinite(tv)) state.t = Math.max(0, Math.min(DUR_MS, tv)); }
  if (params.get("clean") === "1") document.body.classList.add("clean");

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function render() {
    V.renderFrame(ctx, state.t / 1000, state.layers);
    $("timecode").textContent = (state.t / 1000).toFixed(3) + "s";
    $("scrub").value = String(Math.round(state.t));
    $("btn-play").textContent = state.playing ? "\u275a\u275a \u6682\u505c" : "\u25b6 \u64ad\u653e";
    $("btn-play").setAttribute("aria-pressed", state.playing ? "true" : "false");
    $("btn-mute").setAttribute("aria-pressed", state.muted ? "true" : "false");
    var ls = document.querySelectorAll(".layer");
    for (var i = 0; i < ls.length; i++) ls[i].setAttribute("aria-pressed", state.layers[ls[i].getAttribute("data-layer")] ? "true" : "false");
  }

  /* ---------------- clock ---------------- */
  var lastTs = null;
  function tick(ts) {
    if (!state.playing) return;
    if (lastTs === null) lastTs = ts;
    var dt = ts - lastTs; lastTs = ts;
    if (dt > 250) dt = 250;
    state.t = Math.min(DUR_MS, state.t + dt);
    render();
    if (state.t >= DUR_MS) { stopAtEnd(); return; }
    requestAnimationFrame(tick);
  }
  function stopAtEnd() {
    state.playing = false; lastTs = null;
    try { A.stop(); } catch (e) {}
    render();
  }
  function play() {
    if (state.playing) return;
    if (state.t >= DUR_MS) state.t = 0;
    state.playing = true; lastTs = null;
    try { A.scheduleFrom(state.t / 1000); } catch (e) {}
    render();
    requestAnimationFrame(tick);
  }
  function pause() {
    if (!state.playing) return;
    state.playing = false; lastTs = null;
    try { A.stop(); } catch (e) {}
    render();
  }

  /* ---------------- export (best effort) ---------------- */
  function exportWebm() {
    var st = $("status");
    try {
      if (!canvas.captureStream || !window.MediaRecorder) { st.textContent = "\u5f53\u524d\u6d4f\u89c8\u5668\u4e0d\u652f\u6301\u5bfc\u51fa"; return; }
      pause(); state.t = 0; render();
      var stream = canvas.captureStream(30);
      var mime = "";
      ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].forEach(function (m) { if (!mime && MediaRecorder.isTypeSupported(m)) mime = m; });
      var rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 2500000 } : undefined);
      var chunks = [];
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        try {
          var blob = new Blob(chunks, { type: "video/webm" });
          var url = URL.createObjectURL(blob);
          var a = document.createElement("a"); a.href = url; a.download = "starport-radio-captions.webm"; document.body.appendChild(a); a.click();
          setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 800);
          st.textContent = "\u5df2\u5bfc\u51fa WebM\uff08" + (blob.size / 1024).toFixed(0) + " KB\uff09";
        } catch (e2) { st.textContent = "\u5bfc\u51fa\u5931\u8d25"; }
      };
      rec.start();
      play();
      setTimeout(function () { if (state.playing) pause(); try { rec.stop(); } catch (e3) {} }, DUR_MS + 250);
    } catch (e) { st.textContent = "\u5bfc\u51fa\u4e0d\u53ef\u7528"; }
  }

  /* ---------------- verify mode (?verify=1): 900-frame offline deterministic pass ---------------- */
  function pearson(xs, ys) {
    var n = xs.length, mx = 0, my = 0, i;
    for (i = 0; i < n; i++) { mx += xs[i]; my += ys[i]; }
    mx /= n; my /= n;
    var sxy = 0, sxx = 0, syy = 0;
    for (i = 0; i < n; i++) { var dx = xs[i] - mx, dy = ys[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
    return sxy / Math.sqrt(sxx * syy);
  }

  function verifyRun() {
    var frames = 900, fps = 30, lum = [], rms = [], i;
    var agg = 0x811c9dc5 >>> 0;
    for (i = 0; i < frames; i++) {
      var t = i / fps;
      V.renderFrame(ctx, t, { bars: true, ticker: true, signal: true });
      var stt = V.frameStats(ctx);
      lum.push(stt.lum);
      rms.push(V.audioRms(t));
      var hs = stt.hash;
      for (var c = 0; c < hs.length; c++) { agg ^= hs.charCodeAt(c); agg = Math.imul(agg, 16777619) >>> 0; }
    }
    var corr = pearson(lum, rms);
    // beat alignment: local max of lum near each beat (k>=1) must be within +-33 ms
    var maxOff = 0, offs = [];
    for (var k = 1; k < S.beats.length; k++) {
      var b = S.beats[k];
      var lo = Math.max(0, Math.round((b - 0.06) * fps)), hi = Math.min(frames - 1, Math.round((b + 0.06) * fps));
      var best = lo;
      for (i = lo; i <= hi; i++) if (lum[i] > lum[best]) best = i;
      var off = Math.abs(best / fps - b) * 1000;
      offs.push(off);
      if (off > maxOff) maxOff = off;
    }
    var meanL = lum.reduce(function (a, b) { return a + b; }, 0) / frames;
    var meanR = rms.reduce(function (a, b) { return a + b; }, 0) / frames;
    var res = {
      frames: frames, fps: fps, durationMs: DUR_MS, bpm: S.meta.bpm, beats: S.beats.length,
      scenes: C.scenes.length, bars: C.bars.length,
      corr: Math.round(corr * 10000) / 10000,
      maxPeakOffsetMs: Math.round(maxOff * 100) / 100,
      aggHash: ("00000000" + agg.toString(16)).slice(-8),
      lumMean: Math.round(meanL * 10000) / 10000, rmsMean: Math.round(meanR * 10000) / 10000,
      lumMin: Math.round(Math.min.apply(null, lum) * 10000) / 10000, lumMax: Math.round(Math.max.apply(null, lum) * 10000) / 10000
    };
    window.__verifyResult = res;
    var pre = $("verify-out"); pre.hidden = false; pre.textContent = JSON.stringify(res);
    render();
    return res;
  }

  /* ---------------- diag (?diag=1) ---------------- */
  function writeDiag() {
    if (params.get("diag") !== "1") return;
    var hosts = {};
    try {
      performance.getEntriesByType("resource").forEach(function (r) {
        var h = ""; try { h = new URL(r.name).hostname; } catch (e) { h = "(inline)"; }
        hosts[h] = (hosts[h] || 0) + 1;
      });
    } catch (e) { hosts["(error)"] = 1; }
    var stats = V.frameStats(ctx);
    var diag = {
      errors: window.__errors, resourceHosts: hosts,
      scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth,
      state: { t: state.t, playing: state.playing, muted: state.muted, layers: state.layers },
      counts: { events: S.events.length, beats: S.beats.length, bars: S.meta.bars, scenes: C.scenes.length, cueBars: C.bars.length, karaoke: C.bars[3].karaoke.length },
      texts: { timecode: $("timecode").textContent, scrub: $("scrub").value },
      frameHash: stats.hash, lum: Math.round(stats.lum * 10000) / 10000,
      canvas: { w: canvas.width, h: canvas.height }
    };
    var pre = document.createElement("pre");
    pre.id = "diag"; pre.hidden = true; pre.textContent = JSON.stringify(diag);
    document.body.appendChild(pre);
  }

  /* ---------------- wire ---------------- */
  function bind() {
    $("btn-play").addEventListener("click", function () { if (state.playing) pause(); else play(); });
    $("btn-replay").addEventListener("click", function () { pause(); state.t = 0; render(); play(); });
    $("scrub").addEventListener("input", function () { pause(); state.t = clamp(Number($("scrub").value), 0, DUR_MS); render(); });
    $("btn-mute").addEventListener("click", function () { state.muted = !state.muted; try { A.setMuted(state.muted); } catch (e) {} render(); });
    var ls = document.querySelectorAll(".layer");
    for (var i = 0; i < ls.length; i++) {
      (function (b) {
        b.addEventListener("click", function () { var k = b.getAttribute("data-layer"); state.layers[k] = !state.layers[k]; render(); });
      })(ls[i]);
    }
    $("btn-export").addEventListener("click", exportWebm);
    document.addEventListener("keydown", function (e) {
      if (e.key === " " || e.code === "Space") { e.preventDefault(); if (state.playing) pause(); else play(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); pause(); state.t = clamp(state.t + 100, 0, DUR_MS); render(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); pause(); state.t = clamp(state.t - 100, 0, DUR_MS); render(); }
    });
  }

  function boot() {
    bind();
    if (params.get("verify") === "1") { verifyRun(); writeDiag(); return; }
    render();
    writeDiag();
  }

  window.__mv = {
    state: state, DUR_MS: DUR_MS, render: render, play: play, pause: pause,
    setT: function (ms) { state.playing = false; state.t = clamp(ms, 0, DUR_MS); render(); return state.t; },
    frameStats: function () { return V.frameStats(ctx); },
    audioRms: V.audioRms, verifyRun: verifyRun, exportWebm: exportWebm,
    audioSupported: A.supported,
    sceneIndexAt: V.sceneIndexAt, barState: V.barState, karaokeLit: V.karaokeLit,
    tickerOffset: V.tickerOffset, tickerPeriod: V.tickerPeriod
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
