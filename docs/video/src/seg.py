# Turn timestamped screencast frames into a constant 30 fps clip.
# For each output frame at k/30 s, take the latest captured frame at or before that time
# (screencast only sends a frame when the page changes), link it in sequence, encode with -framerate 30.
# usage: python3 seg.py <frames_dir> <out.mp4>
import os, sys, json, subprocess, bisect
d, out = sys.argv[1], sys.argv[2]
files = sorted(x for x in os.listdir(d) if x.endswith('.jpg') and x[0].isdigit())
ts = [float(x[6:-4]) for x in files]
meta = json.load(open(os.path.join(d, 'meta.json')))
seq = os.path.join(d, 'seq'); os.makedirs(seq, exist_ok=True)
start, end = ts[0], meta['t1']
n = int((end - start) * 30)
for k in range(n):
    j = bisect.bisect_right(ts, start + k / 30) - 1
    os.symlink(os.path.abspath(os.path.join(d, files[j])), os.path.join(seq, f'{k:06d}.jpg'))
subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-framerate', '30', '-i', os.path.join(seq, '%06d.jpg'),
                '-vf', 'format=yuv420p', '-c:v', 'libx264', '-crf', '12', '-preset', 'medium', out], check=True)
print(out, n / 30)
