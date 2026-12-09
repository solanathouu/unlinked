# Demo video

`unlinked.mp4`: 1:57.0 (the rules allow up to 2 minutes), 1920x1080, H.264, 30 fps, no audio, captions burned in (also in `captions.srt`). Recorded on 2026-12-09 from the local dev server (http://localhost:5191/unlinked/, commit fb7502a, the code about to be deployed to https://solanathouu.github.io/unlinked/; the screencast shows no URL bar) in a headed Google Chrome with its own profile, driven over the Chrome DevTools Protocol. `contact-sheet.jpg`: 16 frames of the final file, one every 7.3 s.

## What is on screen

| Time | Beat | Footage |
|---|---|---|
| 0:00 | Title | `src/cards/title.html`: "Unlinked finds hidden connections between scientific fields that never cite each other." |
| 0:06 | Home | The home page, then a click on "As of 1985, could fish oil help people with Raynaud's syndrome?" |
| 0:12 | The replay, in real time | Planner (2 literatures: Fish oil, Raynaud's syndrome; graph as of 1985), researcher (the 3D graph grows, one dot per work, one ink per literature), analyst (Cypher on Relate log, bridges light up), writer, critic ("6 of 6 sentences hold in the graph; 0 struck"), answer with 3 leads (Epoprostenol, Prostaglandins, Platelet Aggregation), each badged Replayed. No cut, no speed change |
| 0:42 | Follow a lead | Click on lead 3, Platelet Aggregation (one of Swanson's bridges): the camera flies to its path; then Show the Cypher on that lead |
| 0:57 | The proof | Scroll to the proof section; Swanson replayed as of 1985 (ranks #2 and #10), the benchmark dumbbell (main benchmark row, then the hard set row) |
| 1:20 | Outside medicine | Fresh load, click on "How can waste heat from data centers be reused?", a cut of 4.5 s while the works download, then the graph growing, the analyst and the answer (2 literatures; leads Heat pumps, Energy storage, Renewable energy integration; 6 of 6) |
| 1:36 | Take it home | `src/cards/term.html` replays, line by line, the captured output of `npx -y github:solanathouu/unlinked swanson raynaud-fish-oil`, then of `... mcp raynaud-fish-oil` |
| 1:52 | End card | `src/cards/end.html`: the demo URL, "No install. No key for the examples, or two topics joined by and. Your own Anthropic key to ask anything.", the repository, Built with Relate 1.6.0 |

Both examples are recorded runs, replayed (the page says "Recorded run, replayed (claude-haiku-5-5)"): every Cypher query is executed again on the replayed Relate store and every sentence replayed in the graph (counts, years, citations, concepts), in the tab, at recording time.

Every number in a caption is on screen at that moment or comes from a committed file:

- "2 literatures", "6 sentences", "6 of 6 hold", "Claude Haiku 5.5", "no paper mentions both" (the leads say "never co-mentioned in the sample up to 1985"): read from the page during the take (planner, writer and critic statuses, run tag `claude-haiku-5-5`, lead text).
- "the link Swanson published in 1986", "Platelet Aggregation is one of the bridges Swanson named", "a trial followed in 1989": the proof section on screen (1986 paper, 1989 DiGiacomo, Kremer and Shah trial, Platelet Aggregation #10) and `data/snapshots/raynaud-fish-oil/`. The captions do not say the agents found Blood Viscosity: the analyst did not pick it in this run.
- "2 of his 3 bridges rank in Unlinked's top 10", as of 1985: `data/swanson-v2-summary.json` (`raynaud-fish-oil`: `bridges` 3, `recall_at_10` 0.667); the page shows Blood Viscosity #2 and Platelet Aggregation #10.
- Frozen 2015 benchmark, ROC AUC 0.946 vs 0.886 for preferential attachment; hard set, vector similarity 0.794 vs Unlinked 0.737: `eval/results/scoreboard.json` (`main_auc`, `main_pa_auc`, `main_hard_cosine`, `main_hard_full`); the dumbbell on screen shows the same values.
- Terminal: real stdout and stderr of the two npx commands, captured earlier to `src/cards/term.json` (home directory shown as `~`); not re-run for this cut.

Recording artefacts, not part of the app: the violet ring that shows where the script clicks, and the violet boxes on the proof section. The slow zooms and pans (title, home page before the click, proof, terminal, end card) are camera moves on the real footage, added in `build.py` so the reading holds are not frozen frames.

## How it was made

1. Chrome: `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --user-data-dir=<scratch>/prof --remote-debugging-port=9337 --no-first-run --disable-background-timer-throttling --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --window-size=1600,1000 about:blank`. Without the three throttling flags the replay stalls when the window is not in front. Closed afterwards with the CDP `Browser.close` command.
2. Recording (`src/record.mjs`, Node's built-in WebSocket): viewport 1920x960 (`Emulation.setDeviceMetricsOverride`; the bottom 120 px of the video is the caption band), CDP screencast (`Page.startScreencast`, JPEG q90, every frame) written to disk with their timestamps; clicks are real mouse events (`Input.dispatchMouseEvent`). Takes: `SITE=http://localhost:5191/unlinked/ node src/record.mjs fish <dir>`, the same with `dc`, and `node src/record.mjs term <dir>` with `python3 -m http.server 8792 --bind 127.0.0.1` running in `src/cards/`. `meta.json` in each folder holds the time of every scripted event (click, first query, answer...), used to time the captions.
3. Clips: `python3 src/seg.py <frames_dir> <clip.mp4>` resamples each take to constant 30 fps (latest frame at or before each tick; the screencast only sends a frame when the page changes).
4. Cards and captions: `node src/render.mjs <png_dir>` screenshots `title.html`, `end.html` (1920x1080) and one `caption.html` PNG per entry of `cards/captions.json` (1920x120) in the same Chrome, with the cards served on port 8792. Site tokens: Big Shoulders Display, Hanken Grotesk, Martian Mono, paper and pink/blue/violet inks.
5. Assembly: `build.py` cuts the clips into `SHOTS` (clip time ranges, optional pan or zoom), pads them to 1920x1080, adds the cards, concatenates, overlays the caption PNGs in the bottom band (caption times are in clip time and mapped through `SHOTS`), encodes (libx264, CRF 21, preset slow, limited-range BT.709, `+faststart`) and writes `captions.srt` from the same timeline.

6. Fit under 2 minutes: the 2:03.4 output of `build.py` was brought to 1:57.0 by speeding up three reading holds, never a cut inside a pan: output 50.4 to 59.3 s (Show the Cypher) to 6.5 s, 75.91 to 85.0 s (hard set) to 6.09 s, 95.0 to 102.0 s (data centers, not measured) to 6.0 s, with ffmpeg `trim` and `setpts` per segment, then `concat` (libx264, CRF 18); `captions.srt` was shifted by the same map. Every caption stays on screen at least 4.2 s; ffmpeg `freezedetect` finds no frozen stretch over 2 s.

Rebuild from the clips and rendered PNGs (not committed: the raw takes are about 2 GB of JPEG):

```bash
python3 docs/video/src/build.py <clips_dir> <png_dir> docs/video/unlinked.mp4 docs/video/captions.srt
```

`<clips_dir>` holds `fish.mp4`, `dc.mp4`, `term.mp4`; `<png_dir>` holds `title.png`, `end.png`, `cap00.png` to `cap17.png`. Needs ffmpeg with libx264 (no drawtext or libass needed: captions are images).

Checks run on the final file: `freezedetect` (noise 0.0005, 2 s) on the 1920x960 picture area finds no frozen stretch; no black frames; the contact sheet was read frame by frame.
