/* audio.js — Web Audio synthesis of score.json (no samples). All failures are swallowed by callers. */
(function () {
  "use strict";
  var S = window.SCORE, EV = [];
  S.events.forEach(function (e) { EV.push(e); });
  var ctx = null, master = null, noiseBuf = null, muted = false;

  function midi(n) { return 440 * Math.pow(2, (n - 69) / 12); }
  function supported() { return !!(window.AudioContext || window.webkitAudioContext); }

  function ensureCtx() {
    if (ctx) return ctx;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    var sr = ctx.sampleRate, len = Math.floor(sr * 0.3), buf = ctx.createBuffer(1, len, sr), data = buf.getChannelData(0), seed = 20261231;
    for (var i = 0; i < len; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; data[i] = (seed / 2147483648 - 1) * 0.9; }
    noiseBuf = buf;
    return ctx;
  }

  function tone(freq, type, at, dur, peak, attack, kind) {
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, at);
    if (kind === "kick") {
      o.frequency.exponentialRampToValueAtTime(42, at + 0.14);
      g.gain.setValueAtTime(peak, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    } else if (kind === "pluck") {
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(peak, at + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    } else { // sustain (pad / bass)
      g.gain.setValueAtTime(0.0001, at);
      g.gain.linearRampToValueAtTime(peak, at + attack);
      g.gain.setValueAtTime(peak, Math.max(at + attack, at + dur - 0.22));
      g.gain.linearRampToValueAtTime(0.0001, at + dur);
    }
    o.connect(g); g.connect(master);
    o.start(at); o.stop(at + dur + 0.03);
  }

  function noise(at, dur, peak, cutoff) {
    var src = ctx.createBufferSource(); src.buffer = noiseBuf;
    var g = ctx.createGain(), f = ctx.createBiquadFilter();
    f.type = "lowpass"; f.frequency.value = cutoff;
    g.gain.setValueAtTime(peak, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(at); src.stop(at + dur + 0.02);
  }

  /* schedule every event with ev.t >= fromSec, starting now (+ small latency) */
  function scheduleFrom(fromSec) {
    try {
      if (!ensureCtx()) return false;
      if (ctx.state === "suspended" && ctx.resume) { try { ctx.resume(); } catch (e) {} }
      var t0 = ctx.currentTime + 0.08;
      for (var i = 0; i < EV.length; i++) {
        var ev = EV[i];
        if (ev.t < fromSec - 0.02) continue;
        var at = t0 + Math.max(0, ev.t - fromSec);
        if (ev.type === "pad") {
          for (var j = 0; j < ev.notes.length; j++) tone(midi(ev.notes[j]), "triangle", at, ev.dur, 0.055, 0.16, "sustain");
        } else if (ev.type === "bass") {
          tone(midi(ev.note), "sine", at, ev.dur, 0.20, 0.01, "sustain");
        } else if (ev.type === "arp") {
          tone(midi(ev.note), "square", at, ev.dur, 0.05, 0.005, "pluck");
        } else if (ev.type === "kick") {
          tone(128, "sine", at, ev.dur, 0.42, 0.001, "kick");
        } else if (ev.type === "snare") {
          noise(at, ev.dur, 0.16, 2200);
        } else if (ev.type === "hat") {
          noise(at, ev.dur, 0.05, 6500);
        }
      }
      return true;
    } catch (e) { return false; }
  }

  function stop() {
    try {
      if (ctx) {
        if (master) { try { master.gain.value = 0; } catch (e) {} try { master.disconnect(); } catch (e) {} }
        try { ctx.close(); } catch (e) {}
      }
    } catch (e) {}
    ctx = null; master = null;
  }

  function setMuted(m) { muted = !!m; try { if (master) master.gain.value = muted ? 0 : 0.5; } catch (e) {} }
  function isMuted() { return muted; }

  window.MVAUDIO = { supported: supported, scheduleFrom: scheduleFrom, stop: stop, setMuted: setMuted, isMuted: isMuted };
})();
