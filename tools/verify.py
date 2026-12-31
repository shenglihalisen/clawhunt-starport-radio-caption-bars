#!/usr/bin/env python
"""verify.py — reproducible acceptance harness for the starport-radio-caption-bars task package.

    python tools/verify.py            # everything + verification-evidence.json
    python tools/verify.py --layout   # required paths only
"""
import base64
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCORE_PATH = os.path.join(ROOT, "inputs", "audio", "score.json")
CUES_PATH = os.path.join(ROOT, "inputs", "captions", "cue-sheet.json")
SOL = os.path.join(ROOT, "solution")
EVID = os.path.join(ROOT, "evidence")
FRAMES = os.path.join(ROOT, "inputs", "design", "frames")
PORT = 8089
KEY_TIMES_MS = [3000, 9000, 15000, 21000, 27000]
VW, VH = 960, 540
EXPECTED_TOTAL = 88  # keep in sync with ACCEPTANCE.md / README.md / rubric.md / IMPROVEMENTS.md

REQUIRED = [
    "README.md", "LICENSE", "PROVENANCE.md", "rubric.md", "ACCEPTANCE.md", "IMPROVEMENTS.md", "verification-evidence.json",
    "task/brief.md", "inputs/audio/score.json", "inputs/audio/synth-spec.md",
    "inputs/captions/cue-sheet.json", "inputs/captions/caption-spec.md",
    "inputs/design/poster.png", "inputs/design/reference.png",
    "inputs/design/frames/t_3000.png", "inputs/design/frames/t_9000.png",
    "inputs/design/frames/t_15000.png", "inputs/design/frames/t_21000.png", "inputs/design/frames/t_27000.png",
    "solution/README.md", "solution/index.html", "solution/visuals.js", "solution/audio.js",
    "solution/app.js", "solution/styles.css", "solution/data.js",
    "tools/gen_score.py", "tools/build_data_js.py", "tools/capture_frames.py", "tools/verify.py",
    "evidence/shot_1440.png", "evidence/shot_768.png", "evidence/shot_390.png",
]
results = []


def check(name, ok, detail=""):
    results.append({"name": name, "ok": bool(ok), "detail": str(detail)[:400]})
    print(("PASS " if ok else "FAIL ") + name + ((" :: " + str(detail)[:200]) if detail and not ok else ""))
    return bool(ok)


# ----------------------------------------------------------------------------- independent replicas
def env_of(ev, t):
    u = t - ev["t"]
    if u < 0:
        return 0.0
    if ev["type"] == "pad":
        if u > ev["dur"]:
            return 0.0
        a = min(1.0, u / 0.18)
        rz = min(1.0, (ev["dur"] - u) / 0.28)
        return ev["vel"] * max(0.0, min(a, rz))
    d = ev.get("dur", 0.2)
    if u > d:
        return 0.0
    x = u / d
    return ev["vel"] * math.exp(-3.0 * x) * (1 - x)


def levels_py(score, t):
    by = {k: [] for k in ("pad", "bass", "kick", "snare", "hat", "arp")}
    for e in score["events"]:
        by[e["type"]].append(e)
    return {k: max((env_of(e, t) for e in by[k]), default=0.0) for k in by}


def audio_rms_py(score, t):
    L = levels_py(score, t)
    return math.sqrt((0.9 * L["pad"]) ** 2 + (0.6 * L["bass"]) ** 2 + (0.8 * L["kick"]) ** 2
                     + (0.55 * L["snare"]) ** 2 + (0.25 * L["hat"]) ** 2 + (0.4 * L["arp"]) ** 2)


def band_env_py(score, t, k):
    L = levels_py(score, t)
    v = (0.45 * L["pad"] * (0.60 + 0.40 * math.sin(0.55 * k + 1.2 * t))
         + 0.80 * L["bass"] * (1.0 if (k % 6) < 2 else 0.25)
         + 0.50 * L["arp"] * (1.0 if (k % 4) == 1 else 0.2)
         + 0.45 * L["snare"] * (1.0 if (k % 2) == 0 else 0.3)
         + 0.15 * L["hat"])
    return max(0.0, min(1.0, v))


def ease_out_cubic(p):
    p = min(1.0, max(0.0, p))
    q = 1 - p
    return 1 - q * q * q


def ease_in_out_cubic(p):
    p = min(1.0, max(0.0, p))
    return 4 * p * p * p if p < 0.5 else 1 - math.pow(-2 * p + 2, 3) / 2


def scene_index_py(t, n):
    return min(n - 1, max(0, int(math.floor(t / 6.0))))


def bar_state_py(t, b):
    E, X = b["enter"], b["exit"]
    if t < b["t_in"]:
        return ("hidden", 0.0, 0.0)
    if t < b["t_in"] + E:
        p = (t - b["t_in"]) / E
        return ("in", p, ease_out_cubic(p))
    if t <= b["t_out"]:
        return ("hold", 1.0, 1.0)
    if t < b["t_out"] + X:
        p = (t - b["t_out"]) / X
        return ("out", p, ease_in_out_cubic(p))
    return ("hidden", 0.0, 0.0)


def chapter_state_py(t, n):
    """0 = upcoming, 1 = passed, 2 = current chapter (round-2 HUD strip)."""
    idx = scene_index_py(t, n)
    return [1 if i < idx else (2 if i == idx else 0) for i in range(n)]


def chip_progress_py(t, b):
    """Tab chip leads the panel: reaches 1 at 72 % of the enter phase."""
    ph, p, _ = bar_state_py(t, b)
    if ph == "in":
        return ease_out_cubic(min(1.0, max(0.0, p / 0.72)))
    return 0.0 if ph == "hidden" else 1.0


def karaoke_progress_py(kara, t):
    """Continuous karaoke fill: each of the 12 cells takes 0.375 s (result 0..12)."""
    return sum(min(1.0, max(0.0, (t - u["t"]) / 0.375)) for u in kara)


def star_alpha_py(a, i, t):
    """Deterministic twinkle multiplier (round-2 night sky)."""
    return a * 0.78 * (0.72 + 0.28 * math.sin(0.9 * t + 1.7 * i))


def on_air_alpha_py(score, t):
    """ON AIR lamp breathes with the kick envelope."""
    return 0.45 + 0.55 * levels_py(score, t)["kick"]


# ----------------------------------------------------------------------------- CDP browser
class Browser:
    def __init__(self, profile=None):
        self.edge = os.environ.get("VERIFY_BROWSER") or self._find_browser()
        self.port = 9970 + (os.getpid() % 200)
        self.profile = profile or tempfile.mkdtemp(prefix="sr_verify_")
        self.own_profile = profile is None
        self.proc = subprocess.Popen(
            [self.edge, "--headless=new", "--disable-gpu", "--no-first-run", "--hide-scrollbars",
             "--remote-allow-origins=*", f"--remote-debugging-port={self.port}",
             f"--user-data-dir={self.profile}", "--window-size=960,540", "about:blank"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        info = None
        for _ in range(150):
            try:
                info = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{self.port}/json/version", timeout=1).read())
                break
            except Exception:
                time.sleep(0.2)
        if not info:
            raise RuntimeError("headless browser did not start: " + self.edge)
        import websocket
        self.ws = websocket.create_connection(info["webSocketDebuggerUrl"], timeout=300)
        self.n = 0
        tg = self._send("Target.createTarget", {"url": "about:blank"})
        self.session = self._send("Target.attachToTarget", {"targetId": tg["targetId"], "flatten": True})["sessionId"]
        self._send("Page.enable", session=self.session)
        self._send("Runtime.enable", session=self.session)

    @staticmethod
    def _find_browser():
        for c in (r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                  r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
                  r"C:\Program Files\Google\Chrome\Application\chrome.exe",
                  r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"):
            if os.path.exists(c):
                return c
        for nm in ("msedge", "chrome", "chromium", "chromium-browser", "google-chrome"):
            p = shutil.which(nm)
            if p:
                return p
        raise RuntimeError("no Chromium-based browser found; set VERIFY_BROWSER")

    def _send(self, method, params=None, session=None):
        self.n += 1
        msg = {"id": self.n, "method": method, "params": params or {}}
        if session:
            msg["sessionId"] = session
        self.ws.send(json.dumps(msg))
        deadline = time.time() + 300
        while time.time() < deadline:
            resp = json.loads(self.ws.recv())
            if resp.get("id") == self.n:
                if "error" in resp:
                    raise RuntimeError(f"{method}: {resp['error']}")
                return resp.get("result", {})
        raise RuntimeError("CDP timeout: " + method)

    def viewport(self, w, h):
        self._send("Emulation.setDeviceMetricsOverride", {"width": w, "height": h, "deviceScaleFactor": 1, "mobile": False}, session=self.session)

    def go(self, url, settle=0.15):
        self._send("Page.navigate", {"url": url}, session=self.session)
        time.sleep(settle)
        self.wait_for("document.readyState === 'complete' && !!window.__mv", 30.0)

    def wait_for(self, expr, timeout=10.0):
        end = time.time() + timeout
        while time.time() < end:
            try:
                if self.ev("(function(){try{return !!(" + expr + ");}catch(e){return false;}})()"):
                    return True
            except Exception:
                pass
            time.sleep(0.15)
        return False

    def ev(self, expr):
        r = self._send("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True}, session=self.session)
        if "exceptionDetails" in r:
            raise RuntimeError("JS error: " + json.dumps(r["exceptionDetails"], ensure_ascii=False)[:300])
        return r["result"].get("value")

    def diag(self):
        ok = self.wait_for("document.getElementById('diag') && document.getElementById('diag').textContent.length > 10", 8.0)
        if not ok:
            raise RuntimeError("diag missing; errors: " + str(self.ev("JSON.stringify(window.__errors||[])")))
        return json.loads(self.ev("document.getElementById('diag').textContent"))

    def shot(self, path):
        r = self._send("Page.captureScreenshot", {"format": "png"}, session=self.session)
        with open(path, "wb") as f:
            f.write(base64.b64decode(r["data"]))

    def key(self, key, code, vk):
        for typ in ("rawKeyDown", "keyUp"):
            self._send("Input.dispatchKeyEvent",
                       {"type": typ, "key": key, "code": code, "windowsVirtualKeyCode": vk, "nativeVirtualKeyCode": vk},
                       session=self.session)

    def close(self):
        try:
            self.ws.close()
        except Exception:
            pass
        try:
            self.proc.terminate(); self.proc.wait(timeout=5)
        except Exception:
            pass
        if self.own_profile:
            shutil.rmtree(self.profile, ignore_errors=True)


def serve(directory, port):
    import http.server
    import socketserver

    class Quiet(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **k):
            super().__init__(*a, directory=directory, **k)

        def log_message(self, *a):
            pass

        def handle_one_request(self):
            try:
                super().handle_one_request()
            except (ConnectionResetError, ConnectionAbortedError, BrokenPipeError, TimeoutError):
                self.close_connection = True

    class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
        daemon_threads = True
        allow_reuse_address = True

    httpd = Server(("127.0.0.1", port), Quiet)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def read(rel):
    return open(os.path.join(ROOT, rel), encoding="utf-8").read()


def strip_js_comments(src):
    """Drop /* ... */ and // ... comments so static guards only inspect executable code."""
    src = re.sub(r"/\*[\s\S]*?\*/", "", src)
    return re.sub(r"(^|[^:])//[^\n]*", r"\1", src)


def main():
    only_layout = "--layout" in sys.argv
    os.makedirs(EVID, exist_ok=True)
    missing = [p for p in REQUIRED if not os.path.exists(os.path.join(ROOT, p))]
    check("layout: all %d required paths exist" % len(REQUIRED), not missing, missing)
    if only_layout:
        return 0 if not missing else 1

    S = json.load(open(SCORE_PATH, encoding="utf-8"))
    C = json.load(open(CUES_PATH, encoding="utf-8"))
    m = S["meta"]
    evid = {"score": {}, "cues": {}, "verify_mode": {}, "frames": {}, "interactions": {}, "screenshots": {}, "checks": []}

    # ---------------- 0. docs ----------------
    readme = read("README.md")
    brief = read("task/brief.md")
    rubric = read("rubric.md")
    prov = read("PROVENANCE.md")
    lic = read("LICENSE")
    acc = read("ACCEPTANCE.md")
    sol_readme = read("solution/README.md")
    first_line = readme.splitlines()[0]
    check("docs: README line 1 names scenario/subtopic/difficulty/order (#03505)",
          all(k in first_line for k in ("代码生成视频", "字幕条", "中等", "#03505")), first_line)
    check("docs: brief.md names 场景/子题/难度/题号 + R1..R11",
          all(k in brief for k in ("代码生成视频", "字幕条", "中等", "#03505", "R1", "R11")))
    check("docs: rubric.md has V1-V5, F1-F6, Q1-Q7 and reverse checks",
          all(k in rubric for k in ["| V%d " % i for i in range(1, 6)] + ["| F%d " % i for i in range(1, 7)]
              + ["| Q%d " % i for i in range(1, 8)] + ["反向检查"]))
    check("docs: PROVENANCE.md states MIT, training/eval/derivative permission, no third-party assets",
          all(k in prov for k in ("MIT", "训练", "评测", "改写", "第三方")))
    check("docs: LICENSE is MIT", "MIT License" in lic and "Permission is hereby granted" in lic)
    check("docs: ACCEPTANCE.md quotes the current verify total %d/%d" % (EXPECTED_TOTAL, EXPECTED_TOTAL),
          ("ALL CHECKS PASSED (%d/%d)" % (EXPECTED_TOTAL, EXPECTED_TOTAL)) in acc)
    check("docs: no leftover words from other task packages", not any(
        k in (readme + brief + rubric + acc + sol_readme + read("inputs/audio/synth-spec.md") + read("inputs/captions/caption-spec.md"))
        for k in ("雨夜电车", "光影建筑节", "AURA RING", "NOVA BREW", "星港夜航 第 43")))
    check("docs: solution/README.md maps R1..R11 to implementation rows", all(("| R%d " % i) in sol_readme for i in range(1, 12)))
    check("docs: input specs describe 5 caption bars and ?verify=1 contract",
          all(k in read("inputs/captions/caption-spec.md") for k in ("台标条", "主持名牌条", "正在播出条", "来电字幕条", "收台落版条"))
          and "?verify=1" in read("inputs/audio/synth-spec.md"))

    # ---------------- 1. score.json ----------------
    check("score: bpm 80 / bars 10 / beat 0.75 / bar 3.0 / duration 30.0 / key D minor / seed 20261231",
          m["bpm"] == 80 and m["bars"] == 10 and abs(m["beat_sec"] - 0.75) < 1e-12 and abs(m["bar_sec"] - 3.0) < 1e-12
          and abs(m["duration_sec"] - 30.0) < 1e-12 and m["key"] == "D minor" and m["seed"] == 20261231, m)
    beats = S["beats"]
    check("score: 40 beats at k*0.75 s", len(beats) == 40 and all(abs(beats[i] - i * 0.75) < 1e-9 for i in range(40)))
    counts = {}
    for e in S["events"]:
        counts[e["type"]] = counts.get(e["type"], 0) + 1
    check("score: event counts pad 10 / bass 20 / kick 20 / snare 20 / hat 40 / arp 48",
          counts == {"pad": 10, "bass": 20, "kick": 20, "snare": 20, "hat": 40, "arp": 48}, counts)
    check("score: 158 events, all 0 <= t < 30 and end <= 30",
          len(S["events"]) == 158 and all(0 <= e["t"] < 30.0 and e["t"] + e.get("dur", 0) <= 30.0 + 1e-6 for e in S["events"]))
    check("score: progression has 10 chords Dm Bb F C x2 + Gm A",
          m["progression"] == ["Dm", "Bb", "F", "C", "Dm", "Bb", "F", "C", "Gm", "A"])
    check("score: pad events carry 3 MIDI notes each", all(e["type"] != "pad" or len(e["notes"]) == 3 for e in S["events"]))
    check("score: arp notes all in 60..96", all(e["type"] != "arp" or 60 <= e["note"] <= 96 for e in S["events"]))
    order = {"pad": 0, "bass": 1, "kick": 2, "snare": 3, "hat": 4, "arp": 5}
    keys = [(e["t"], order[e["type"]]) for e in S["events"]]
    check("score: events sorted by (t, type-order)", keys == sorted(keys))
    def on_grid(e, idx):
        return abs(e["t"] / 0.75 - round(e["t"] / 0.75)) < 1e-6 and int(round(e["t"] / 0.75)) % 4 == idx
    check("score: kicks on beats 0/2, snares on beats 1/3 (20 each)",
          all(on_grid(e, 0) or on_grid(e, 2) for e in S["events"] if e["type"] == "kick")
          and all(on_grid(e, 1) or on_grid(e, 3) for e in S["events"] if e["type"] == "snare"))
    evid["score"] = {"events": len(S["events"]), "counts": counts, "beats": len(beats)}

    # ---------------- 2. cue-sheet.json ----------------
    scenes, bars = C["scenes"], C["bars"]
    cm = C["meta"]
    check("cues: 5 scenes x 6.0 s contiguous covering 0..30",
          len(scenes) == 5 and all(abs(sc["t0"] - 6.0 * i) < 1e-9 and abs(sc["t1"] - 6.0 * (i + 1)) < 1e-9 for i, sc in enumerate(scenes))
          and [sc["key"] for sc in scenes] == ["ident", "host", "now", "caller", "signoff"])
    check("cues: 5 caption bars, ids 1..5, scene order ident/host/now/caller/signoff",
          len(bars) == 5 and [b["id"] for b in bars] == [1, 2, 3, 4, 5] and [b["scene"] for b in bars] == [1, 2, 3, 4, 5]
          and [b["kind"] for b in bars] == ["ident", "host", "now", "caller", "signoff"])
    inside = all(6.0 * (b["scene"] - 1) <= b["t_in"] < b["t_out"] and b["t_out"] + b["exit"] <= 6.0 * b["scene"] + 1e-9 for b in bars)
    check("cues: every bar in/out inside its own 6 s scene (t_out + exit <= scene end)", inside,
          [(b["t_in"], b["t_out"], b["exit"]) for b in bars])
    geo = all(0 <= b["rect"][0] and 300 <= b["rect"][1] and b["rect"][0] + b["rect"][2] <= 960 and b["rect"][1] + b["rect"][3] <= 476 for b in bars)
    check("cues: bar rects inside 960x540 and above the spectrum zone (bottom <= 476)", geo, [b["rect"] for b in bars])
    durs = all(abs(b["enter"] - 0.45) < 1e-12 and abs(b["exit"] - (0.45 if b["kind"] == "signoff" else 0.35)) < 1e-12 for b in bars)
    check("cues: enter 0.45 s for all bars, exit 0.35 s (signoff 0.45 s)", durs)
    kara = bars[3]["karaoke"]
    hanzi_t = [u["t"] for u in kara if u["ch"] not in "，。"]
    check("cues: karaoke = 12 units spelling the caller sentence, times non-decreasing, on the 0.375 s grid",
          len(kara) == 12 and "".join(u["ch"] for u in kara) == bars[3]["title"]
          and all(kara[i]["t"] <= kara[i + 1]["t"] for i in range(11))
          and all(abs(u["t"] / 0.375 - round(u["t"] / 0.375)) < 1e-9 for u in kara)
          and all(abs(hanzi_t[i + 1] - hanzi_t[i] - 0.375) < 1e-9 for i in range(len(hanzi_t) - 1)))
    check("cues: karaoke starts after bar enter, ends before t_out, punctuation shares the previous hanzi time",
          kara[0]["t"] >= bars[3]["t_in"] + bars[3]["enter"] and kara[-1]["t"] <= bars[3]["t_out"]
          and kara[5]["t"] == kara[4]["t"] and kara[11]["t"] == kara[10]["t"])
    hexre = re.compile(r"^#[0-9a-f]{6}$")
    check("cues: accents are 6-digit hex, bar accent equals its scene accent",
          all(hexre.match(b["accent"]) for b in bars) and all(b["accent"] == scenes[b["scene"] - 1]["accent"] for b in bars))
    check("cues: meta dial 96.5 MHz in 88..108, scene_sec 6.0, scenes 5, seed 20261231, bpm 80",
          cm["dial"] == "96.5 MHz" and cm["dial_freq"] == 96.5 and cm["dial_min"] == 88 and cm["dial_max"] == 108
          and cm["scene_sec"] == 6.0 and cm["scenes"] == 5 and cm["seed"] == 20261231 and cm["bpm"] == 80)
    evid["cues"] = {"scenes": len(scenes), "bars": len(bars), "karaoke": len(kara)}

    # ---------------- 3. data.js + static ----------------
    djs = open(os.path.join(SOL, "data.js"), encoding="utf-8").read()
    packed_score = json.loads(djs[djs.index("window.SCORE = ") + 15: djs.index(";\nwindow.CUES = ")])
    packed_cues = json.loads(djs[djs.index("window.CUES = ") + 14: djs.rindex(";")])
    check("data.js mirrors score.json", packed_score == S)
    check("data.js mirrors cue-sheet.json", packed_cues == C)
    ext = []
    for fn in ("index.html", "app.js", "visuals.js", "audio.js", "styles.css"):
        txt = open(os.path.join(SOL, fn), encoding="utf-8").read()
        ext += [fn + ":" + mm.group(0) for mm in re.finditer(r"https?://[^\s\"'<>)]+", txt)]
    check("static: solution has zero http(s) references", not ext, ext)
    html = read("solution/index.html")
    css = read("solution/styles.css")
    check("markup: lang=zh-CN, viewport meta, canvas aria-label, 3 layer chips, no inline handlers",
          'lang="zh-CN"' in html and 'name="viewport"' in html and 'aria-label="星港电台字幕条视频画布"' in html
          and html.count('class="btn chip layer"') == 3 and "onclick=" not in html and html.count("<button") == 7)
    check("css: :focus-visible and prefers-reduced-motion rules present",
          ":focus-visible" in css and "prefers-reduced-motion" in css)
    vis_src = read("solution/visuals.js")
    aud_src = read("solution/audio.js")
    vis_code, aud_code = strip_js_comments(vis_src), strip_js_comments(aud_src)
    check("static: visuals.js uses no Math.random / Date.now / new Date (pure function of t)",
          not re.search(r"Math\.random|Date\.now|new Date", vis_code))
    check("audio: noise buffer is seeded 20261231 and audio.js calls no Math.random",
          "20261231" in aud_code and not re.search(r"Math\.random", aud_code))
    check("markup: layer chips start aria-pressed=true with data-layer bars/ticker/signal inside labeled groups",
          all(('data-layer="%s" aria-pressed="true"' % k) in html for k in ("bars", "ticker", "signal"))
          and 'aria-label="图层"' in html and 'aria-label="播放控制"' in html)

    base = f"http://127.0.0.1:{PORT}/index.html"
    httpd = serve(SOL, PORT)
    br = None
    try:
        br = Browser()
        br.viewport(VW, VH)

        # ---------------- 4. ?verify=1 (900-frame deterministic pass) ----------------
        br.go(base + "?verify=1")
        ok = br.wait_for("window.__verifyResult", 120.0)
        res = json.loads(br.ev("JSON.stringify(window.__verifyResult || null)")) if ok else None
        check("verify mode produced a result", res is not None)
        if res:
            evid["verify_mode"] = res
            check("verify: frames == 900, fps == 30", res["frames"] == 900 and res["fps"] == 30, res)
            check("verify: durationMs == 30000, bpm 80, beats 40, scenes 5, bars 5",
                  res["durationMs"] == 30000 and res["bpm"] == 80 and res["beats"] == 40 and res["scenes"] == 5 and res["bars"] == 5, res)
            check("verify: visual-energy vs audio-RMS correlation >= 0.85", res["corr"] >= 0.85, res["corr"])
            check("verify: every beat's energy peak within 33.34 ms of the beat grid", res["maxPeakOffsetMs"] <= 33.34, res["maxPeakOffsetMs"])
            check("verify: aggHash is 8 hex chars", bool(re.fullmatch(r"[0-9a-f]{8}", res["aggHash"])), res["aggHash"])
            check("verify: mean luminance in a sane range (0.05..0.6)", 0.05 <= res["lumMean"] <= 0.6, res["lumMean"])
            check("verify: exposure sanity — 0.04 <= lumMin < lumMax <= 0.30 and 0.35 <= rmsMean <= 0.55",
                  0.04 <= res["lumMin"] < res["lumMax"] <= 0.30 and 0.35 <= res["rmsMean"] <= 0.55,
                  (res.get("lumMin"), res.get("lumMax"), res.get("rmsMean")))
            br.go(base + "?verify=1")
            ok2 = br.wait_for("window.__verifyResult", 120.0)
            res2 = json.loads(br.ev("JSON.stringify(window.__verifyResult || null)")) if ok2 else None
            check("verify: second pass aggHash identical (deterministic)",
                  res2 is not None and res2["aggHash"] == res["aggHash"] and res2["corr"] == res["corr"], (res.get("aggHash"), res2 and res2.get("aggHash")))
            evid["verify_mode"]["aggHash_run2"] = res2["aggHash"] if res2 else None

        # ---------------- 5. independent replicas ----------------
        br.go(base + "?t=0")
        ok_rms, worst = True, 0.0
        for tt in (0.10, 0.75, 3.00, 12.30, 23.45, 29.90):
            got = br.ev("window.MVVIS.audioRms(%s)" % tt)
            exp = audio_rms_py(S, tt)
            worst = max(worst, abs(got - exp))
            if abs(got - exp) > 1e-9:
                ok_rms = False
        check("audio proxy: MVVIS.audioRms(t) equals independent Python replica at 6 sample times", ok_rms, worst)

        ok_be, worst_be = True, 0.0
        for tt in (0.30, 2.25, 7.50, 15.00, 19.50, 27.75):
            for k in (0, 17, 47):
                got = br.ev("window.MVVIS.bandEnv(%d,%s,window.MVVIS.levels(%s))" % (k, tt, tt))
                exp = band_env_py(S, tt, k)
                worst_be = max(worst_be, abs(got - exp))
                if abs(got - exp) > 1e-9:
                    ok_be = False
        check("signal proxy: MVVIS.bandEnv(k,t,levels(t)) equals independent Python replica (6x3 samples)", ok_be, worst_be)

        si = br.ev("JSON.stringify(" + json.dumps([0, 5.999, 6, 11.999, 12, 18, 24, 29.999, 30]).replace(" ", "")
                   + ".map(function(x){return window.MVVIS.sceneIndexAt(x);}))")
        si = json.loads(si)
        exp_si = [scene_index_py(t, 5) for t in (0, 5.999, 6, 11.999, 12, 18, 24, 29.999, 30)]
        check("timeline: sceneIndexAt(t) equals Python replica at 9 boundary times", si == exp_si, (si, exp_si))

        samples = []
        for b in bars:
            for tt in (b["t_in"] - 0.1, b["t_in"] + b["enter"] / 2, b["t_in"] + 1.0, b["t_out"] + b["exit"] / 2, b["t_out"] + b["exit"] + 0.1):
                samples.append((tt, b["id"]))
        js_bars = json.loads(br.ev(
            "JSON.stringify(" + json.dumps([[round(t, 6), i] for t, i in samples]) +
            ".map(function(p){var b=window.MVVIS.BARS.filter(function(x){return x.id===p[1];})[0];var s=window.MVVIS.barState(p[0],b);return [s.phase,s.p,s.e];}))"))
        ok_bs, worst_bs, bad = True, 0.0, None
        for (tt, bid), got in zip(samples, js_bars):
            b = [x for x in bars if x["id"] == bid][0]
            ph, p, e = bar_state_py(tt, b)
            if got[0] != ph or abs(got[1] - p) > 1e-9 or abs(got[2] - e) > 1e-9:
                ok_bs = False
                bad = (tt, bid, got, (ph, p, e))
            worst_bs = max(worst_bs, abs(got[2] - e))
        check("timeline: barState(t) phase/progress/easing equals Python replica (5 bars x 5 samples)", ok_bs, bad or worst_bs)

        kt = [18.0, 18.6, 19.5, 19.874, 19.875, 21.0, 22.875, 23.8]
        got_k = json.loads(br.ev(
            "JSON.stringify(" + json.dumps(kt) + ".map(function(x){return window.MVVIS.karaokeLit(window.MVVIS.BARS[3], x);}))"))
        kb = bars[3]["karaoke"]
        exp_k = [sum(1 for u in kb if u["t"] <= t) for t in kt]
        check("karaoke: highlighted unit count equals Python replica at 8 sample times", got_k == exp_k, (got_k, exp_k))

        per = br.ev("window.MVVIS.tickerPeriod()")
        tt5 = [0, 1.25, 7.5, 12.345, 29.9]
        got_o = json.loads(br.ev("JSON.stringify(" + json.dumps(tt5) + ".map(function(x){return window.MVVIS.tickerOffset(x);}))"))
        exp_o = [(t * 64.0) % per for t in tt5]
        check("ticker: offset == (t*64) mod period (period 300..900 px) at 5 sample times",
          300 <= per <= 900 and all(abs(a - b) < 1e-6 for a, b in zip(got_o, exp_o)), (per, got_o, exp_o))

        # ---- round-2 art layer: five more pure functions recomputed in Python ----
        ct = [0, 2.5, 5.999, 6, 12, 17.9, 24, 29.999]
        got_ch = json.loads(br.ev("JSON.stringify(" + json.dumps(ct) + ".map(function(x){return window.MVVIS.chapterState(x);}))"))
        exp_ch = [chapter_state_py(t, 5) for t in ct]
        check("timeline: chapterState(t) equals Python replica at 8 sample times", got_ch == exp_ch, (got_ch, exp_ch))

        star_i, star_t = [0, 7, 23, 45, 68, 89], [0.0, 7.5, 23.25]
        star_a = json.loads(br.ev("JSON.stringify(" + json.dumps(star_i) + ".map(function(i){return window.MVVIS.STARS[i].a;}))"))
        got_st = json.loads(br.ev(
            "JSON.stringify(" + json.dumps(star_i) + ".map(function(i){return " +
            json.dumps(star_t) + ".map(function(t){return window.MVVIS.starAlpha(i,t);});}))"))
        ok_st, worst_st = True, 0.0
        for i, a, row in zip(star_i, star_a, got_st):
            for tt, got in zip(star_t, row):
                exp = star_alpha_py(a, i, tt)
                worst_st = max(worst_st, abs(got - exp))
                if abs(got - exp) > 1e-12:
                    ok_st = False
        check("twinkle: starAlpha(i,t) equals Python replica (6 stars x 3 times)", ok_st, worst_st)

        kpt = [18.0, 19.5, 19.6875, 20.4, 21.0, 22.875, 23.8, 29.9]
        got_kp = json.loads(br.ev("JSON.stringify(" + json.dumps(kpt) + ".map(function(x){return window.MVVIS.karaokeProgress(x);}))"))
        exp_kp = [karaoke_progress_py(kb, t) for t in kpt]
        ok_kp = all(abs(a - b) < 1e-12 for a, b in zip(got_kp, exp_kp))
        check("karaoke: karaokeProgress(t) equals Python replica at 8 sample times (0..12)",
              ok_kp and abs(got_kp[0]) < 1e-12 and abs(got_kp[-1] - 12.0) < 1e-12, (got_kp, exp_kp))

        oat = [0.10, 0.75, 3.00, 12.30, 23.45, 29.90]
        got_oa = json.loads(br.ev("JSON.stringify(" + json.dumps(oat) + ".map(function(x){return window.MVVIS.onAirAlpha(x);}))"))
        exp_oa = [on_air_alpha_py(S, t) for t in oat]
        ok_oa = all(abs(a - b) < 1e-12 for a, b in zip(got_oa, exp_oa))
        check("onair: onAirAlpha(t) equals Python replica 0.45 + 0.55*kick at 6 sample times", ok_oa, max(abs(a - b) for a, b in zip(got_oa, exp_oa)))

        csamples = []
        for b in bars:
            for tt in (b["t_in"] - 0.1, b["t_in"] + b["enter"] / 2, b["t_in"] + 1.0, b["t_out"] + b["exit"] / 2, b["t_out"] + b["exit"] + 0.1):
                csamples.append((tt, b["id"]))
        js_chip = json.loads(br.ev(
            "JSON.stringify(" + json.dumps([[round(t, 6), i] for t, i in csamples]) +
            ".map(function(p){var b=window.MVVIS.BARS.filter(function(x){return x.id===p[1];})[0];return window.MVVIS.chipProgress(p[0],b);}))"))
        ok_cp, worst_cp, bad_cp = True, 0.0, None
        for (tt, bid), got in zip(csamples, js_chip):
            b = [x for x in bars if x["id"] == bid][0]
            exp = chip_progress_py(tt, b)
            worst_cp = max(worst_cp, abs(got - exp))
            if abs(got - exp) > 1e-9:
                ok_cp = False
                bad_cp = (tt, bid, got, exp)
        check("timeline: chipProgress(t,b) equals Python replica (5 bars x 5 samples)", ok_cp, bad_cp or worst_cp)

        # ---------------- 6. keyframe pixel comparison ----------------
        from PIL import Image, ImageChops
        for t in KEY_TIMES_MS:
            br.go(f"{base}?clean=1&t={t}")
            shot_path = os.path.join(EVID, "verify_t%04d.png" % t)
            br.shot(shot_path)
            ref = Image.open(os.path.join(FRAMES, "t_%04d.png" % t)).convert("RGB")
            act = Image.open(shot_path).convert("RGB")
            same = ref.size == act.size == (VW, VH)
            ratio = 1.0
            if same:
                hist = ImageChops.difference(ref, act).convert("L").histogram()
                ratio = sum(hist[13:]) / float(VW * VH)
            sim = 1.0 - ratio
            evid["frames"]["t%04d" % t] = {"similarity": round(sim, 5), "same_size": same}
            check("frame t=%d ms: 960x540 and pixel similarity >= 0.985" % t, same and sim >= 0.985, round(sim, 5))

        # screenshot determinism: a second independent load of the same time must give the same PNG bytes
        import hashlib
        br.go(f"{base}?clean=1&t=9000")
        p2 = os.path.join(tempfile.gettempdir(), "sr_det_9000_%d.png" % os.getpid())
        br.shot(p2)
        h1 = hashlib.sha256(open(os.path.join(EVID, "verify_t9000.png"), "rb").read()).hexdigest()
        h2 = hashlib.sha256(open(p2, "rb").read()).hexdigest()
        try:
            os.remove(p2)
        except OSError:
            pass
        evid["frames"]["t9000_sha256"] = h1
        check("frames: two independent loads of ?clean=1&t=9000 give byte-identical PNG (sha256)", h1 == h2, (h1[:16], h2[:16]))

        # design assets: poster 960x540, reference 1440x900, 5 keyframes 960x540
        from PIL import Image as _Image
        dims = {p: _Image.open(os.path.join(ROOT, p)).size for p in
                ["inputs/design/poster.png", "inputs/design/reference.png"] + ["inputs/design/frames/t_%04d.png" % x for x in KEY_TIMES_MS]}
        ok_dims = (dims["inputs/design/poster.png"] == (VW, VH) and dims["inputs/design/reference.png"] == (1440, 900)
                   and all(dims["inputs/design/frames/t_%04d.png" % x] == (VW, VH) for x in KEY_TIMES_MS))
        check("assets: poster 960x540, reference 1440x900, five keyframes 960x540", ok_dims, {k.split("/")[-1]: v for k, v in dims.items()})

        # ---------------- 7. interactions ----------------
        inter = {}
        br.viewport(1280, 900)
        br.go(base + "?diag=1")
        br.wait_for("document.getElementById('diag')", 8.0)
        br.ev("document.getElementById('btn-play').click()")
        time.sleep(0.6)
        t_play = br.ev("window.__mv.state.t")
        br.ev("document.getElementById('btn-play').click()")
        tp1 = br.ev("window.__mv.state.t"); time.sleep(0.3); tp2 = br.ev("window.__mv.state.t")
        ok_play = 250 <= t_play <= 950 and tp1 == tp2
        inter["play_pause"] = {"t_after_0.6s": t_play, "paused": [tp1, tp2], "ok": ok_play}
        check("interaction: play advances t in real time, pause freezes", ok_play, inter["play_pause"])

        scr = br.ev("(function(){ var s=document.getElementById('scrub'); s.value='12000'; s.dispatchEvent(new Event('input',{bubbles:true})); return {t:window.__mv.state.t, tc:document.getElementById('timecode').textContent}; })()")
        check("interaction: scrub to 12000 -> t=12000, timecode 12.000s", scr["t"] == 12000 and scr["tc"] == "12.000s", scr)

        br.ev("window.__mv.setT(13500)")
        for key, label in (("bars", "字幕条"), ("ticker", "刻度滚条"), ("signal", "信号层")):
            lay = br.ev("(function(){ var h0=window.__mv.frameStats().hash; var el=document.querySelector('.layer[data-layer=\"%s\"]'); el.click(); var s=window.__mv.state; var flag=s.layers.%s; var h1=window.__mv.frameStats().hash; var pressed=el.getAttribute('aria-pressed'); el.click(); return {flag:flag, pressed:pressed, h0:h0, h1:h1}; })()" % (key, key))
            check("interaction: layer chip '%s' toggles flag, aria-pressed and frame hash" % label,
                  lay["flag"] is False and lay["pressed"] == "false" and lay["h0"] != lay["h1"], lay)

        mu = br.ev("(function(){ document.getElementById('btn-mute').click(); var s=window.__mv.state; var r={muted:s.muted, pressed:document.getElementById('btn-mute').getAttribute('aria-pressed')}; document.getElementById('btn-mute').click(); return r; })()")
        check("interaction: mute button toggles muted + aria-pressed", mu["muted"] is True and mu["pressed"] == "true", mu)

        sp = br.ev("(function(){ window.__mv.pause(); document.dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true})); var a=window.__mv.state.playing; document.dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true})); var b=window.__mv.state.playing; window.__mv.pause(); return {after:a, after2:b}; })()")
        check("interaction: Space toggles playing", sp["after"] is True and sp["after2"] is False, sp)

        ar = br.ev("(function(){ window.__mv.pause(); window.__mv.setT(13500); document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})); var a=window.__mv.state.t; document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true})); var b=window.__mv.state.t; return {right:a, left:b}; })()")
        check("interaction: ArrowRight +100 ms, ArrowLeft -100 ms", ar["right"] == 13600 and ar["left"] == 13500, ar)

        rp = br.ev("(function(){ window.__mv.pause(); window.__mv.setT(20000); document.getElementById('btn-replay').click(); return {playing:window.__mv.state.playing, t:window.__mv.state.t}; })()")
        time.sleep(0.25)
        rp2 = br.ev("(function(){ var r={playing:window.__mv.state.playing, t:window.__mv.state.t}; window.__mv.pause(); return r; })()")
        check("interaction: replay resets t and starts playing", rp["playing"] is True and rp["t"] == 0 and 50 <= rp2["t"] <= 800, (rp, rp2))

        audio_ok = br.ev("!!window.__mv.audioSupported")
        export_ok = br.ev("typeof window.__mv.exportWebm === 'function' && !!document.getElementById('btn-export')")
        check("interaction: WebAudio supported in this browser and export entry present", bool(audio_ok) and bool(export_ok), (audio_ok, export_ok))

        br.go(base + "?t=99999")
        hi = br.ev("window.__mv.state.t")
        br.go(base + "?t=-500")
        lo = br.ev("window.__mv.state.t")
        check("interaction: ?t clamps to [0,30000] (99999 -> 30000, -500 -> 0)", hi == 30000 and lo == 0, (hi, lo))

        br.viewport(960, 540)
        br.go(base + "?clean=1&t=21000")
        cl = br.ev("(function(){ var g=function(s){return getComputedStyle(document.querySelector(s)).display;}; return {clean:document.body.classList.contains('clean'), top:g('.topbar'), hud:g('.hud'), foot:g('.footer')}; })()")
        check("interaction: ?clean=1 hides topbar/hud/footer (canvas only)", cl["clean"] is True and cl["top"] == "none" and cl["hud"] == "none" and cl["foot"] == "none", cl)

        # keyboard reachability: real Tab presses through CDP, first stop must show the 2px focus ring
        br.viewport(1280, 900)
        br.go(base + "?t=12000")
        br.ev("(function(){ if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); return true; })()")
        tab_order, ring = [], None
        for i in range(8):
            br.key("Tab", "Tab", 9)
            time.sleep(0.04)
            info = br.ev("(function(){var a=document.activeElement; var s=getComputedStyle(a); return [a.id || a.getAttribute('data-layer') || a.tagName, s.outlineStyle, s.outlineWidth, s.outlineOffset];})()")
            tab_order.append(info[0])
            if i == 0:
                ring = info[1:]
        exp_tab = ["btn-play", "btn-replay", "scrub", "btn-mute", "bars", "ticker", "signal", "btn-export"]
        check("keyboard: Tab order is play → replay → scrub → mute → bars → ticker → signal → export with a 2px focus ring",
              tab_order == exp_tab and ring == ["solid", "2px", "2px"], (tab_order, ring))
        inter["tab_order"] = tab_order
        evid["interactions"] = inter

        # ---------------- 8. diagnostics + screenshots ----------------
        br.viewport(1280, 900)
        br.go(base + "?diag=1")
        diag = br.diag()
        check("diag: console errors == 0", diag["errors"] == [], diag["errors"])
        check("diag: resources only from 127.0.0.1 (no CDN)", all(h in ("127.0.0.1", "(inline)") for h in diag["resourceHosts"].keys()), diag["resourceHosts"])
        check("diag: counts events 158 / beats 40 / bars 10 / scenes 5 / cueBars 5 / karaoke 12 and canvas 960x540",
              diag["counts"] == {"events": 158, "beats": 40, "bars": 10, "scenes": 5, "cueBars": 5, "karaoke": 12}
              and diag["canvas"] == {"w": 960, "h": 540}, diag["counts"])

        from PIL import ImageStat
        for w, h, name in ((1440, 900, "shot_1440.png"), (768, 1024, "shot_768.png"), (390, 844, "shot_390.png")):
            br.viewport(w, h)
            br.go(base + "?t=21000&diag=1")
            sw = br.ev("document.documentElement.scrollWidth")
            iw = br.ev("window.innerWidth")
            br.shot(os.path.join(EVID, name))
            im = Image.open(os.path.join(EVID, name)).convert("L")
            st = ImageStat.Stat(im)
            blank = st.stddev[0] < 6
            evid["screenshots"][name] = {"width": im.size[0], "height": im.size[1], "scrollWidth": sw, "innerWidth": iw,
                                         "gray_stddev": round(st.stddev[0], 2), "rendered": not blank}
            check("viewport %dx%d: no horizontal overflow" % (w, h), sw <= iw, (sw, iw))
            check("viewport %dx%d: screenshot rendered (not blank)" % (w, h), (not blank) and im.size == (w, h), (im.size, round(st.stddev[0], 2)))
    finally:
        if br:
            br.close()
        httpd.shutdown()

    # ---------------- 9. docs <-> measured consistency ----------------
    vm = evid.get("verify_mode") or {}
    readme, acc, rubric, impro = read("README.md"), read("ACCEPTANCE.md"), read("rubric.md"), read("IMPROVEMENTS.md")
    agg = vm.get("aggHash", "????????")
    corr_s = "%.4f" % vm.get("corr", -1)
    lum_s = "%.4f" % vm.get("lumMean", -1)
    check("docs: README and ACCEPTANCE quote the measured aggHash / corr / lumMean",
          bool(vm) and agg in readme and agg in acc and corr_s in readme and corr_s in acc and lum_s in readme and lum_s in acc,
          (agg, corr_s, lum_s))
    check("docs: README, ACCEPTANCE, rubric and IMPROVEMENTS quote %d/%d" % (EXPECTED_TOTAL, EXPECTED_TOTAL),
          all(("%d/%d" % (EXPECTED_TOTAL, EXPECTED_TOTAL)) in d for d in (readme, acc, rubric, impro)))
    check("docs: IMPROVEMENTS.md records Round 2 root cause, art layer functions and the measured aggHash",
          all(k in impro for k in ("Round 2", "根因", "chapterState", "chipProgress", "onAirAlpha", agg)))

    n_ok = sum(1 for r in results if r["ok"])
    evid["checks"] = results
    evid["summary"] = {"total": len(results), "passed": n_ok, "failed": len(results) - n_ok, "all_passed": n_ok == len(results)}
    evid["environment"] = {"python": sys.version.split()[0], "browser": getattr(br, "edge", "n/a") if br else "n/a"}
    with open(os.path.join(ROOT, "verification-evidence.json"), "w", encoding="utf-8") as f:
        json.dump(evid, f, ensure_ascii=False, indent=1)
    print("-" * 60)
    print("total checks: %d (EXPECTED_TOTAL=%d)" % (len(results), EXPECTED_TOTAL))
    print(("ALL CHECKS PASSED (%d/%d)" if n_ok == len(results) else "FAILED (%d/%d passed)") % (n_ok, len(results)))
    return 0 if n_ok == len(results) else 1


if __name__ == "__main__":
    sys.exit(main())
