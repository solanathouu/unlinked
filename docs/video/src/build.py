"""Assemble docs/video/unlinked.mp4 from the recorded screen clips, the rendered cards and the captions.

usage: python3 build.py <clips_dir> <png_dir> <out.mp4> <out.srt>
clips_dir holds fish.mp4, dc.mp4, term.mp4 (1920x960, 30 fps, from record.mjs + seg.py);
png_dir holds title.png, end.png, cap00.png ... (from render.mjs).
Captions (cards/captions.json) are timed in clip time; SHOTS maps clip time to the output timeline.
"""
import json, os, subprocess, sys, tempfile

clips, pngs, out, srt = sys.argv[1:5]
here = os.path.dirname(os.path.abspath(__file__))
caps = json.load(open(os.path.join(here, 'cards', 'captions.json')))
PAPER = '0xf6f2e7'
# Every part is converted to limited-range BT.709 (the screencast clips are full-range JPEG, the cards are PNG),
# otherwise the concat switches range mid-stream and the end card comes out grey.
TV = 'scale=out_range=tv:out_color_matrix=bt709,format=yuv420p'
COLOR = ['-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709']
ENC = ['-c:v', 'libx264', '-crf', '14', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-r', '30'] + COLOR
TITLE, END = 6.0, 5.0

# Shots: (clip, start, end, pan). pan = None (full frame), or (w, h, x0, y0, x1, y1): a w x h window of the
# 1920x960 frame that drifts from (x0, y0) to (x1, y1) over the shot, scaled back to 1920x960, or
# ('zoom', z0, z1, cx, cy): an eased zoom from z0 to z1 around (cx, cy). Slow camera moves on the real
# footage, so the reading holds (home page, proof, terminal, cards) are not frozen frames.
SHOTS = [
    ('fish', 0.0, 5.85, ('zoom', 1.12, 1.0, 1125, 380)),    # home page, zooming out onto the click
    ('fish', 5.85, 57.4, None),                              # the replay, lead 3, Show the Cypher, scroll to the proof
    ('fish', 57.4, 63.41, (1000, 500, 20, 250, 40, 290)),   # Swanson card, ranks boxed
    ('fish', 63.41, 76.85, (900, 450, 520, 395, 545, 420)), # dumbbell: main benchmark row, then the hard set row
    ('fish', 76.85, 79.0, None),                             # back to the top
    ('dc', 1.0, 4.0, None),                                  # fresh load, click the data centers example
    ('dc', 8.5, 22.5, None),                                 # graph growing, analyst, answer
    ('term', 0.5, 9.6, (1840, 920, 60, 30, 20, 10)),         # npx swanson
    ('term', 9.6, 16.9, (1840, 920, 20, 10, 60, 30)),        # npx mcp
]

def zoom(z0, z1, cx, cy, d, w, h):
    """Eased zoompan on a 2x upscale (sub-pixel steps, no jitter)."""
    n = round(d * 30)
    z = f"{z0}+({z1}-{z0})*(0.5-0.5*cos(PI*on/{n}))"
    return (f"scale={2 * w}:{2 * h}:flags=lanczos,zoompan=z='{z}':x='max(0,min(iw-iw/zoom,{2 * cx}-iw/zoom/2))'"
            f":y='max(0,min(ih-ih/zoom,{2 * cy}-ih/zoom/2))':d=1:s={w}x{h}:fps=30")

def run(args):
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y'] + args, check=True)

def probe(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path], capture_output=True, text=True, check=True)
    return float(r.stdout)

tmp = tempfile.mkdtemp()
parts, starts, cursor = [], [], TITLE

p = os.path.join(tmp, '00-title.mp4')
run(['-loop', '1', '-t', str(TITLE), '-i', os.path.join(pngs, 'title.png'), '-vf', f'fps=30,{zoom(1.0, 1.04, 960, 540, TITLE, 1920, 1080)},{TV},fade=in:st=0:d=0.6:color={PAPER}'] + ENC + [p])
parts.append(p)

for i, (clip, a, b, pan) in enumerate(SHOTS):
    d = b - a
    vf = f'trim=start={a}:end={b},setpts=PTS-STARTPTS'
    if pan and pan[0] == 'zoom':
        vf += ',' + zoom(*pan[1:], d, 1920, 960)
    elif pan:
        w, h, x0, y0, x1, y1 = pan
        vf += f",crop={w}:{h}:'{x0}+({x1}-{x0})*t/{d}':'{y0}+({y1}-{y0})*t/{d}',scale=1920:960:flags=lanczos"
    vf += f',pad=1920:1080:0:0:color={PAPER},{TV}'
    p = os.path.join(tmp, f'{i + 1:02d}-{clip}.mp4')
    run(['-i', os.path.join(clips, clip + '.mp4'), '-vf', vf, '-t', f'{d:.3f}'] + ENC + [p])
    parts.append(p)
    starts.append((clip, a, b, cursor))
    cursor += d

p = os.path.join(tmp, '99-end.mp4')
run(['-loop', '1', '-t', str(END), '-i', os.path.join(pngs, 'end.png'), '-vf', f'fps=30,{zoom(1.0, 1.04, 960, 540, END, 1920, 1080)},{TV},fade=in:st=0:d=0.4:color={PAPER}'] + ENC + [p])
parts.append(p)
total = cursor + END

def at(clip, t, end=False):
    """Clip time -> output time. A time inside a cut maps to the start of the next shot of that clip."""
    mine = [s for s in starts if s[0] == clip]
    for c, a, b, o in mine:
        if (a <= t < b) or (end and a < t <= b): return o + (t - a)
    later = [s for s in mine if s[1] >= t]
    return later[0][3] if later else mine[-1][3] + mine[-1][2] - mine[-1][1]

timeline = [(0.0, TITLE, 'Title', 'Unlinked finds hidden connections between scientific fields that never cite each other.')]
lst = os.path.join(tmp, 'parts.txt')
open(lst, 'w').write(''.join(f"file '{x}'\n" for x in parts))
base = os.path.join(tmp, 'base.mp4')
run(['-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', base])

inputs, filt, last = ['-i', base], [], '0'
for k, c in enumerate(caps):
    a, b = at(c[0], c[1]), at(c[0], c[2], end=True)
    timeline.append((a, b, c[3], c[4]))
    inputs += ['-loop', '1', '-i', os.path.join(pngs, f'cap{k:02d}.png')]
    filt.append(f"[{last}][{k + 1}]overlay=0:960:enable='between(t,{a:.3f},{b - 0.001:.3f})':shortest=1[o{k}]")
    last = f'o{k}'
timeline.append((total - END, total, 'End', 'solanathouu.github.io/unlinked. No install. No key for the examples, or two topics joined by and. Your own Anthropic key to ask anything. Code, data, evaluation: github.com/solanathouu/unlinked. Built with Relate 1.6.0.'))
run(inputs + ['-filter_complex', ';'.join(filt), '-map', f'[{last}]', '-t', f'{total:.3f}', '-c:v', 'libx264', '-crf', '21', '-preset', 'slow',
              '-pix_fmt', 'yuv420p', '-r', '30'] + COLOR + ['-movflags', '+faststart', '-an', out])

def ts(x):
    ms = int(round(x * 1000)); return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}'
with open(srt, 'w') as f:
    for n, (a, b, lab, text) in enumerate(timeline, 1):
        f.write(f'{n}\n{ts(a)} --> {ts(b)}\n{text}\n\n')
for a, b, lab, text in timeline:
    print(f'{a:7.2f} {b:7.2f} {b - a:5.2f}  {lab}')
print(out, probe(out), os.path.getsize(out))
