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
(out / "index.html").write_text(f"""<!doctype html><meta charset="utf-8"><title>Unlinked : musiques à l'aveugle</title>
<style>body{{font:18px/1.5 -apple-system,sans-serif;background:#f4efe4;color:#1d1a2b;max-width:760px;margin:48px auto;padding:0 24px}}
h1{{font-size:26px}}section{{background:#fff;border:2px solid #1d1a2b;padding:16px 20px;margin:18px 0}}h2{{margin:0 0 8px;font-size:22px}}audio{{width:100%}}</style>
<h1>Trois musiques, même niveau (-14 LUFS), ordre tiré au hasard</h1>
<p>Prévu dans chaque morceau : teaser filtré 2 mesures, drop à 0:03,6, cassure à 1:05,5, retour à 1:09,1, montée, dernier coup à 1:45,5 puis la traîne. Écoute surtout le drop, la cassure et la fin.</p>{rows}""")
print(json.dumps({"letters": letters}))
