#!/bin/zsh
# finish.sh <dest.mp4>: mux out/video.mp4 and out/audio.wav, loudness to -14 LUFS (true peak -1.5 dBTP, two-pass
# loudnorm), H.264 CRF 18 + AAC 192k, then the checks: duration, loudness, freeze, and a contact sheet (one frame
# every 4 s) next to the file.
set -e
cd "$(dirname "$0")/.."
dest=${1:-out/unlinked-v3.mp4}
m=$(ffmpeg -nostats -i out/audio.wav -af loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p')
mI=$(echo $m | python3 -c 'import json,sys; print(json.load(sys.stdin)["input_i"])')
mTP=$(echo $m | python3 -c 'import json,sys; print(json.load(sys.stdin)["input_tp"])')
mLRA=$(echo $m | python3 -c 'import json,sys; print(json.load(sys.stdin)["input_lra"])')
mTH=$(echo $m | python3 -c 'import json,sys; print(json.load(sys.stdin)["input_thresh"])')
ffmpeg -v error -y -i out/video.mp4 -i out/audio.wav -map 0:v -map 1:a -c:v libx264 -crf 18 -preset slow -pix_fmt yuv420p \
  -af "loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${mI}:measured_TP=${mTP}:measured_LRA=${mLRA}:measured_thresh=${mTH}:linear=true,aresample=48000" \
  -c:a aac -b:a 192k -shortest -movflags +faststart "$dest"
echo "file: $dest ($(du -h "$dest" | cut -f1))"
echo "duration: $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$dest") s"
ffmpeg -nostats -i "$dest" -af ebur128=peak=true -f null - 2>&1 | grep -E "^\s+(I|LRA|Peak):" | tail -3
echo "freeze (1.5 s, noise 0.0005):"; ffmpeg -nostats -i "$dest" -vf freezedetect=n=0.0005:d=1.5 -map 0:v -f null - 2>&1 | grep -E "freeze_(start|duration)" | head -10
ffmpeg -v error -y -i "$dest" -vf "fps=1/4,scale=480:-1,tile=6x5:padding=4:color=black" -frames:v 1 "${dest%.mp4}-contact.jpg"
echo "contact sheet: ${dest%.mp4}-contact.jpg"
