"""Assemble docs/video/unlinked.mp4 from the recorded screen clips, the rendered cards and the captions.

usage: python3 build.py <segs_dir> <cards_out_dir> <out.mp4> <out.srt>
segs_dir holds landing.mp4, app.mp4, live.mp4, proof.mp4, term.mp4 (1920x960, 30 fps, from record.md);
cards_out_dir holds title1.png, title2.png, end.png, cap00.png ... (rendered from cards/*.html).
"""
import json, os, subprocess, sys, tempfile

segs, cards, out, srt = sys.argv[1:5]
here = os.path.dirname(os.path.abspath(__file__))
caps = json.load(open(os.path.join(here, 'cards', 'captions.json')))
PAPER = '0xf6f2e7'
ENC = ['-c:v', 'libx264', '-crf', '14', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-r', '30']

# Edits per clip: cut = [start, end) seconds removed, hold = seconds of last frame held, head = seconds dropped at the start.
EDITS = {
    'landing': {'head': 0.0, 'cut': None, 'hold': 2.5},
    'app': {'head': 1.5, 'cut': (25.1, 27.0), 'hold': 0.0},
    'live': {'head': 0.8, 'cut': None, 'hold': 0.0},
    'proof': {'head': 0.0, 'cut': None, 'hold': 2.5},
    'term': {'head': 0.0, 'cut': (5.5, 7.0), 'hold': 0.0},
}
TITLE = [('title1.png', 4.0), ('title2.png', 5.0)]
END = 4.5

def run(args):
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y'] + args, check=True)

def probe(path):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path], capture_output=True, text=True, check=True)
    return float(r.stdout)

def remap(t, e):
    """Original clip time -> edited clip time."""
    t -= e['head']
    if e['cut']:
        a, b = e['cut'][0] - e['head'], e['cut'][1] - e['head']
        if t >= b: t -= (b - a)
        elif t > a: t = a
    return max(t, 0.0)

tmp = tempfile.mkdtemp()
parts, timeline, cursor = [], [], 0.0

# Title card: two states, cross-faded, faded in from paper.
t1, t2 = TITLE
p = os.path.join(tmp, '00-title.mp4')
run(['-loop', '1', '-t', str(t1[1] + 0.5), '-i', os.path.join(cards, t1[0]), '-loop', '1', '-t', str(t2[1]), '-i', os.path.join(cards, t2[0]),
     '-filter_complex', f'[0]fps=30,format=yuv420p[a];[1]fps=30,format=yuv420p[b];[a][b]xfade=transition=fade:duration=0.5:offset={t1[1]},fade=in:st=0:d=0.6:color={PAPER}[v]',
     '-map', '[v]'] + ENC + [p])
parts.append(p)
timeline.append((0.0, t1[1], 'Title', '1986: Don Swanson found that fish oil might help Raynaud\'s disease by reading two literatures that never cited each other.'))
timeline.append((t1[1], t1[1] + t2[1], 'Title', 'Unlinked replays that on a Relate graph, in your browser.'))
cursor = probe(p)

for i, name in enumerate(['landing', 'app', 'live', 'proof', 'term']):
    e = EDITS[name]
    src = os.path.join(segs, name + '.mp4')
    dur = probe(src)
    chain = f"[0]trim=start={e['head']},setpts=PTS-STARTPTS"
    if e['cut']:
        a, b = e['cut'][0] - e['head'], e['cut'][1] - e['head']
        chain += f",select='not(between(t\\,{a}\\,{b}))',setpts=N/30/TB"
    if e['hold']:
        chain += f",tpad=stop_mode=clone:stop_duration={e['hold']}"
    chain += f",pad=1920:1080:0:0:color={PAPER}[base]"
    edited = remap(dur, e) + e['hold']
    mine = [c for c in caps if c[0] == name]
    inputs, filt, last = ['-i', src], [chain], 'base'
    for k, c in enumerate(mine):
        a = remap(c[1], e)
        b = min(remap(c[2], e) if c[2] < dur else c[2] - (dur - remap(dur, e)), edited)
        if k == len(mine) - 1: b = edited + 1
        idx = caps.index(c)
        inputs += ['-loop', '1', '-i', os.path.join(cards, f'cap{idx:02d}.png')]
        filt.append(f"[{last}][{k + 1}]overlay=0:960:enable='between(t,{a:.3f},{b:.3f})':shortest=0[o{k}]")
        last = f'o{k}'
        timeline.append((cursor + a, cursor + min(b, edited), c[3], c[4].replace('<em>', '').replace('</em>', '')))
    p = os.path.join(tmp, f'{i + 1:02d}-{name}.mp4')
    run(inputs + ['-filter_complex', ';'.join(filt), '-map', f'[{last}]', '-t', f'{edited:.3f}'] + ENC + [p])
    parts.append(p)
    cursor += probe(p)

p = os.path.join(tmp, '99-end.mp4')
run(['-loop', '1', '-t', str(END), '-i', os.path.join(cards, 'end.png'), '-vf', f'fps=30,format=yuv420p,fade=in:st=0:d=0.4:color={PAPER}'] + ENC + [p])
parts.append(p)
timeline.append((cursor, cursor + END, 'End', 'github.com/solanathouu/unlinked. Live demo: solanathouu.github.io/unlinked. Built with Relate 1.6.0.'))

lst = os.path.join(tmp, 'parts.txt')
open(lst, 'w').write(''.join(f"file '{x}'\n" for x in parts))
run(['-f', 'concat', '-safe', '0', '-i', lst, '-c:v', 'libx264', '-crf', '21', '-preset', 'slow', '-tune', 'stillimage', '-pix_fmt', 'yuv420p', '-r', '30', '-movflags', '+faststart', '-an', out])

def ts(x):
    ms = int(round(x * 1000)); return f'{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}'
with open(srt, 'w') as f:
    for n, (a, b, lab, text) in enumerate(timeline, 1):
        f.write(f'{n}\n{ts(a)} --> {ts(b)}\n{text}\n\n')
print(out, probe(out), os.path.getsize(out))
