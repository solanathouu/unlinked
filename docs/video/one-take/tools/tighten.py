#!/usr/bin/env python3
"""tighten.py <in.mp3> <out.wav> <tempo> [max_pause]: shorten measured silences (-45 dB, 0.1 s) longer than max_pause
to max_pause (cuts only inside the silence, 30 ms kept on each side), then change tempo (atempo, pitch kept)."""
import subprocess, sys, re
src, dst, tempo = sys.argv[1], sys.argv[2], float(sys.argv[3])
mx = float(sys.argv[4]) if len(sys.argv) > 4 else 0.3
log = subprocess.run(["ffmpeg", "-nostats", "-i", src, "-af", "silencedetect=n=-45dB:d=0.1", "-f", "null", "-"], capture_output=True, text=True).stderr
st = [float(x) for x in re.findall(r"silence_start: ([0-9.]+)", log)]
en = [float(x) for x in re.findall(r"silence_end: ([0-9.]+)", log)]
dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src], capture_output=True, text=True).stdout)
keep, t = [], 0.0
for a, b in zip(st, en):
    if b >= dur - 0.01 or a < 0.05 or b - a <= mx: continue  # leading/trailing silence and short pauses untouched
    keep.append((t, a + mx / 2)); t = b - mx / 2
keep.append((t, dur))
parts = "".join(f"[0:a]atrim={a:.3f}:{b:.3f},asetpts=PTS-STARTPTS[p{i}];" for i, (a, b) in enumerate(keep))
f = parts + "".join(f"[p{i}]" for i in range(len(keep))) + f"concat=n={len(keep)}:v=0:a=1,atempo={tempo}[o]"
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-filter_complex", f, "-map", "[o]", "-ar", "44100", "-t", "30", dst], check=True)
print(dst, "cuts:", len(keep) - 1)
