#!/usr/bin/env python3
"""Blind listening page: music/cand-{a,b,c}.mp3 loudness-matched to -14 LUFS, shuffled to letters X, Y, Z.
Writes music/blind/ (page + matched files) and music/blind/key.json (the letter -> candidate key, not shown on the page)."""
import json, random, subprocess
from pathlib import Path

M = Path(__file__).resolve().parent.parent / "music"
out = M / "blind"
out.mkdir(exist_ok=True)
cands = sorted(p for p in M.glob("cand-*.mp3"))
letters = ["X", "Y", "Z"][:len(cands)]
random.shuffle(cands)
key = {}
for L, p in zip(letters, cands):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(p), "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", "44100",
                    "-b:a", "192k", "-t", "130", str(out / f"{L}.mp3")], check=True)
    key[L] = p.name
(out / "key.json").write_text(json.dumps(key, indent=1))
rows = "".join(f'<section><h2>{L}</h2><audio controls preload="auto" src="{L}.mp3"></audio></section>' for L in letters)
(out / "index.html").write_text(f"""<!doctype html><meta charset="utf-8"><title>Unlinked: blind listening</title>
<style>body{{font:18px/1.5 -apple-system,sans-serif;background:#f4efe4;color:#1d1a2b;max-width:760px;margin:48px auto;padding:0 24px}}
h1{{font-size:26px}}section{{background:#fff;border:2px solid #1d1a2b;padding:16px 20px;margin:18px 0}}h2{{margin:0 0 8px;font-size:22px}}audio{{width:100%}}</style>
<h1>Three tracks, same loudness (-14 LUFS), random order</h1>
<p>Raw tracks, 1:51, all at 132 BPM (measured). Judge the sound, the energy and the ending (last hit near 1:49). The film's structure (filtered teaser, silence before the drop on Enter, break at 1:05, last hit on the name) is cut bar by bar on the chosen track.</p>{rows}""")
print(json.dumps({"letters": letters}))
