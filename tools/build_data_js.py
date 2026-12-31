#!/usr/bin/env python
"""Pack inputs/audio/score.json + inputs/captions/cue-sheet.json into solution/data.js."""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
score = json.load(open(os.path.join(ROOT, "inputs", "audio", "score.json"), encoding="utf-8"))
cues = json.load(open(os.path.join(ROOT, "inputs", "captions", "cue-sheet.json"), encoding="utf-8"))
js = ("window.SCORE = " + json.dumps(score, ensure_ascii=False, separators=(",", ":")) + ";\n"
      "window.CUES = " + json.dumps(cues, ensure_ascii=False, separators=(",", ":")) + ";\n")
os.makedirs(os.path.join(ROOT, "solution"), exist_ok=True)
with open(os.path.join(ROOT, "solution", "data.js"), "w", encoding="utf-8", newline="\n") as f:
    f.write(js)
print("wrote data.js", len(js))
