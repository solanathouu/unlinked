#!/bin/zsh
# finish.sh <dest.mp4>: join the two rendered halves, lay the v3 mix under them (same timeline), loudness to -14 LUFS
# (two-pass loudnorm, true peak -1.5 dBTP), H.264 + AAC, then the checks: duration, loudness, motion, freeze, sheet.
set -e
cd "$(dirname "$0")/.."
dest=${1:?destination}
printf "file 'video-0-56.4.mp4'\nfile 'video-56.4-117.692.mp4'\n" > out/parts.txt
ffmpeg -v error -y -f concat -safe 0 -i out/parts.txt -c copy -t 117.68 -fs 3000M out/video-full.mp4
A=../one-take/out/audio.wav
m=$(ffmpeg -nostats -i $A -af loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json -f null - 2>&1 | sed -n '/^{/,/^}/p')
get() { echo $m | python3 -c "import json,sys; print(json.load(sys.stdin)['$1'])"; }
ffmpeg -v error -y -i out/video-full.mp4 -i $A -map 0:v -map 1:a -c:v libx264 -crf 18 -preset slow -pix_fmt yuv420p \
  -af "loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=$(get input_i):measured_TP=$(get input_tp):measured_LRA=$(get input_lra):measured_thresh=$(get input_thresh):linear=true,aresample=48000" \
  -c:a aac -b:a 192k -t 117.68 -fs 1500M -movflags +faststart "$dest"
echo "file: $dest ($(du -h "$dest" | cut -f1))"
echo "duration: $(ffprobe -v error -show_entries format=duration -of csv=p=0 "$dest") s"
ffmpeg -nostats -i "$dest" -af ebur128=peak=true -f null - 2>&1 | grep -E "^\s+(I|Peak):" | tail -2
ffmpeg -nostats -i "$dest" -vf "fps=30,scale=270:-1,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG" -f null - 2>&1 \
  | grep -o "YAVG=[0-9.]*" | awk -F= '{v[NR]=$2; s+=$2} END {printf "motion: %.2f mean\n", s/NR; run=0; for(i=1;i<=NR;i++){ if(v[i]<0.2){run++; if(run==18) printf "  still from %.1f s\n", (i-18)/30} else run=0 }}'
ffmpeg -v error -y -i "$dest" -vf "fps=1/4,scale=480:-1,tile=6x5:padding=4:color=black" -frames:v 1 "${dest%.mp4}-contact.jpg"
echo "contact sheet: ${dest%.mp4}-contact.jpg"
