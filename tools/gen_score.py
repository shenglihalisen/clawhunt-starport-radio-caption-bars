#!/usr/bin/env python
"""Generate inputs/audio/score.json and inputs/captions/cue-sheet.json for 「星港电台」.

Fully deterministic: fixed chord tables, fixed melodic contour, fixed cue timings.
bpm 80, 10 bars of 4/4 -> 40 beats -> 30.0 s exactly; 5 scenes x 6.0 s (2 bars each).

    python tools/gen_score.py
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO_OUT = os.path.join(ROOT, "inputs", "audio", "score.json")
CUE_OUT = os.path.join(ROOT, "inputs", "captions", "cue-sheet.json")

BPM = 80
BARS = 10
BEAT = 60.0 / BPM          # 0.75 s
BAR = 4 * BEAT             # 3.0 s
DUR = BARS * BAR           # 30.0 s
SEED = 20261231

CHORDS = {
    "Dm": [62, 65, 69],
    "Bb": [58, 62, 65],
    "F": [60, 65, 69],
    "C": [55, 60, 64],
    "Gm": [55, 58, 62],
    "A": [57, 61, 64],
}
ROOTS = {"Dm": 38, "Bb": 34, "F": 41, "C": 36, "Gm": 43, "A": 33}  # bass root, octave 1-2
PROG = ["Dm", "Bb", "F", "C", "Dm", "Bb", "F", "C", "Gm", "A"]
ARP_CONTOUR = [0, 1, 2, 1, 0, 2, 1, 2]  # chord-tone index per eighth note


def r3(x):
    return round(x, 4)


def build_score():
    ev = []
    for b in range(BARS):
        t0 = b * BAR
        ch = PROG[b]
        tones = CHORDS[ch]
        # pad: three-note chord held for the whole bar
        ev.append({"t": r3(t0), "type": "pad", "notes": tones, "vel": 0.48, "dur": r3(BAR)})
        # bass: beats 1 and 3 (root, then root + fifth)
        ev.append({"t": r3(t0 + 0 * BEAT), "type": "bass", "note": ROOTS[ch], "vel": 0.62, "dur": 0.62})
        ev.append({"t": r3(t0 + 2 * BEAT), "type": "bass", "note": ROOTS[ch] + 7, "vel": 0.50, "dur": 0.55})
        # drums
        for beat in (0, 2):
            ev.append({"t": r3(t0 + beat * BEAT), "type": "kick", "vel": 0.82, "dur": 0.30})
        for beat in (1, 3):
            ev.append({"t": r3(t0 + beat * BEAT), "type": "snare", "vel": 0.55, "dur": 0.22})
        for i in range(4):
            ev.append({"t": r3(t0 + (i + 0.5) * BEAT), "type": "hat", "vel": 0.26, "dur": 0.10})
        # arp: eighth notes from bar 5 (0-based bar 4) on; fixed contour, octave leap on steps 7-8
        if b >= 4:
            for i in range(8):
                note = tones[ARP_CONTOUR[i]] + 12 + (12 if i >= 6 else 0)
                ev.append({"t": r3(t0 + i * BEAT / 2), "type": "arp", "note": note, "vel": 0.34, "dur": 0.28})
    order = ["pad", "bass", "kick", "snare", "hat", "arp"]
    ev.sort(key=lambda e: (e["t"], order.index(e["type"])))
    counts = {}
    for e in ev:
        counts[e["type"]] = counts.get(e["type"], 0) + 1
    return {
        "meta": {
            "title": "星港电台 · 深夜频率", "bpm": BPM, "bars": BARS, "beats_per_bar": 4,
            "beat_sec": BEAT, "bar_sec": BAR, "duration_sec": DUR, "seed": SEED,
            "progression": PROG, "key": "D minor",
            "note": "all pitches are fixed MIDI numbers; no randomness",
        },
        "beats": [r3(k * BEAT) for k in range(BARS * 4)],
        "events": ev,
    }, counts


def build_cues():
    sentence = "今晚的港口，风有一点大。"
    punct = "，。、；：！？"
    k0, kstep = 19.5, 0.375  # first karaoke unit at beat 26; one hanzi every half beat
    karaoke, tcur, last = [], k0, k0
    for ch in sentence:
        if ch in punct:
            karaoke.append({"ch": ch, "t": round(last, 3)})
        else:
            karaoke.append({"ch": ch, "t": round(tcur, 3)})
            last = tcur
            tcur += kstep
    scenes = [
        {"index": 1, "key": "ident", "label": "台标条", "t0": 0.0, "t1": 6.0, "accent": "#ffcf6e"},
        {"index": 2, "key": "host", "label": "主持名牌条", "t0": 6.0, "t1": 12.0, "accent": "#ff7a6b"},
        {"index": 3, "key": "now", "label": "正在播出条", "t0": 12.0, "t1": 18.0, "accent": "#5fd8e8"},
        {"index": 4, "key": "caller", "label": "来电字幕条", "t0": 18.0, "t1": 24.0, "accent": "#ffcf6e"},
        {"index": 5, "key": "signoff", "label": "收台落版条", "t0": 24.0, "t1": 30.0, "accent": "#c7b3ff"},
    ]
    bars = [
        {"id": 1, "scene": 1, "kind": "ident", "tab": "台标", "enter_mode": "wipe-left", "exit_mode": "fade",
         "t_in": 0.45, "t_out": 5.55, "enter": 0.45, "exit": 0.35,
         "rect": [64, 364, 640, 96], "accent": "#ffcf6e",
         "title": "星港电台", "sub": "STAR HARBOR RADIO · 96.5 MHz", "badge": "FM 96.5"},
        {"id": 2, "scene": 2, "kind": "host", "tab": "主持", "enter_mode": "slide-left", "exit_mode": "fade",
         "t_in": 6.45, "t_out": 11.55, "enter": 0.45, "exit": 0.35,
         "rect": [64, 356, 500, 110], "accent": "#ff7a6b",
         "title": "林听澜", "sub": "主持人 · HOST · 23:00–01:00", "badge": "林"},
        {"id": 3, "scene": 3, "kind": "now", "tab": "正在播出", "enter_mode": "drop", "exit_mode": "fade",
         "t_in": 12.45, "t_out": 17.55, "enter": 0.45, "exit": 0.35,
         "rect": [64, 360, 760, 100], "accent": "#5fd8e8",
         "title": "星港夜航 · 第 42 期", "sub": "STAR HARBOR NIGHT FLIGHT · EP.42", "badge": "EP.42"},
        {"id": 4, "scene": 4, "kind": "caller", "tab": "来电", "enter_mode": "grow-center", "exit_mode": "fade",
         "t_in": 18.45, "t_out": 23.55, "enter": 0.45, "exit": 0.35,
         "rect": [64, 346, 800, 124], "accent": "#ffcf6e",
         "title": sentence, "sub": "听众 07 · 直播来电", "badge": "CALLER 07", "karaoke": karaoke},
        {"id": 5, "scene": 5, "kind": "signoff", "tab": "收台", "enter_mode": "rise", "exit_mode": "sink",
         "t_in": 24.45, "t_out": 29.35, "enter": 0.45, "exit": 0.45,
         "rect": [170, 364, 620, 100], "accent": "#c7b3ff",
         "title": "晚安，星港", "sub": "GOOD NIGHT, STAR HARBOR · 明晚 23:00 再见", "badge": ""},
    ]
    return {
        "meta": {
            "title": "星港电台 · 深夜频率", "station": "星港电台", "station_en": "STAR HARBOR RADIO",
            "dial": "96.5 MHz", "dial_freq": 96.5, "dial_min": 88, "dial_max": 108,
            "program": "星港夜航", "episode": 42, "host": "林听澜", "host_role": "主持人",
            "slot": "23:00–01:00", "caller": "听众 07", "scene_sec": 6.0, "scenes": 5,
            "seed": SEED, "bpm": BPM,
            "note": "all cue times are multiples of 0.375 s (half a beat at 80 BPM)",
        },
        "scenes": scenes,
        "bars": bars,
    }


def main():
    score, counts = build_score()
    cues = build_cues()
    os.makedirs(os.path.dirname(AUDIO_OUT), exist_ok=True)
    os.makedirs(os.path.dirname(CUE_OUT), exist_ok=True)
    with open(AUDIO_OUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump(score, f, ensure_ascii=False, indent=1)
        f.write("\n")
    with open(CUE_OUT, "w", encoding="utf-8", newline="\n") as f:
        json.dump(cues, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print("events", len(score["events"]), counts, "duration", DUR, "beats", len(score["beats"]))
    kb = cues["bars"][3]["karaoke"]
    print("cues", len(cues["scenes"]), "scenes", len(cues["bars"]), "bars", len(kb), "karaoke units", kb[0], kb[-1])


if __name__ == "__main__":
    main()
