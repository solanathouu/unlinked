#!/usr/bin/env python3
"""Blind listening page for the voice-over: voice/blind/{george,brian,alice}.mp3 loudness-matched to -16 LUFS,
shuffled to letters A, B, C, each alone and over the chosen music at the planned bed level (about 15 dB under).
Writes voice/blind/page/ (page + matched files) and voice/blind/page/key.json (letter -> voice, not shown)."""
import json, random, subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
src = HERE / "voice" / "blind"
out = src / "page"
out.mkdir(parents=True, exist_ok=True)
voices = sorted(src.glob("*.mp3"))
random.shuffle(voices)
key = {}
ff = lambda *a: subprocess.run(["ffmpeg", "-v", "error", "-y", *a], check=True)
for L, p in zip("ABC", voices):
    ff("-i", str(p), "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "44100", "-b:a", "192k", str(out / f"{L}.mp3"))
    # the same voice over 14 s of the film's track (bar 9 on), the bed at -31 LUFS, 0.6 s of music before the voice
    ff("-i", str(out / f"{L}.mp3"), "-ss", "16.4", "-t", "14", "-i", str(HERE / "music" / "track.mp3"), "-filter_complex",
       "[1:a]loudnorm=I=-31:TP=-6:LRA=11,afade=t=in:d=0.3,afade=t=out:st=13.2:d=0.8[m];[0:a]adelay=600|600[v];"
       "[v][m]amix=inputs=2:duration=longest:normalize=0,alimiter=limit=0.89", "-ar", "44100", "-b:a", "192k",
       str(out / f"{L}-music.mp3"))
    key[L] = p.stem
(out / "key.json").write_text(json.dumps(key, indent=1))
rows = "".join(f'<section><h2>{L}</h2><p>Alone</p><audio controls preload="auto" src="{L}.mp3"></audio>'
               f'<p>Under the film's music, at the planned level</p><audio controls preload="auto" src="{L}-music.mp3"></audio></section>'
               for L in "ABC"[:len(voices)])
(out / "index.html").write_text(f"""<!doctype html><meta charset="utf-8"><title>Unlinked: blind voice test</title>
<style>body{{font:18px/1.5 -apple-system,sans-serif;background:#f6f7f9;color:#14161c;max-width:760px;margin:48px auto;padding:0 24px}}
h1{{font-size:26px}}section{{background:#fff;border:1px solid #c9ccd4;border-radius:10px;padding:16px 20px;margin:18px 0}}
h2{{margin:0;font-size:24px;color:#1f3df0}}p{{margin:10px 0 4px;font-size:15px;color:#555}}audio{{width:100%}}</style>
<h1>Three voices, same loudness (-16 LUFS), random order</h1>
<p>The same script line (beat 2), model eleven_v4, same settings. Each voice alone, then under the film's music at the planned level (about 15 dB under the voice). Just give the letter.</p>{rows}""")
print(json.dumps({"letters": list(key)}))
