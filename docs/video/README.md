# Demo video

`unlinked.mp4`: 1:53.9, 1920x1080, H.264, 30 fps, no audio, captions burned in (also in `captions.srt`). Recorded on 2026-12-09 from the deployed site (https://solanathouu.github.io/unlinked/) in Chromium driven by Playwright. `contact-sheet.jpg`: 12 frames of the final file.

## What is on screen

| Time | Beat | Footage |
|---|---|---|
| 0:00 | Hook | Title card (`src/cards/title.html`) |
| 0:09 | Landing | Real scroll of the riso scene, 1962 to the 1989 card (last frame held 2.5 s for the caveat caption) |
| 0:33 | App | Fresh load of `/app/?case=raynaud-fish-oil&year=1985` (OPFS cache cleared first), bridge list, the 1984 BMJ paper on the fish oil side, Show the Cypher on the count 38, Run in page, Play to 1989. One cut of 1.9 s (closing the Cypher panel) |
| 1:05 | Live pair | Pair panel, "Swanson's pair, re-fetched live as of 1985", Fetch and rank, keyless, from OpenAlex at recording time |
| 1:20 | Proof | Landing `#benchmark` section (dumbbell chart, then the "Where we lose" line); last frame held 2.5 s |
| 1:35 | Take it home | `src/cards/term.html` replays, line by line, the captured output of the two commands below |
| 1:49 | End card | `src/cards/end.html` |

Every number in a caption comes from the screen at recording time or from a committed file:

- Status line: 5,136 nodes, 18,640 relationships, "loaded in 1,879 ms, downloaded" (read from the page during the take). Run in page: "30 rows in 19.6 ms", "n_ab = 38, the number shown is 38" (read from the page).
- Live take: status line "live: 18 OpenAlex calls, built and loaded in 5,902 ms"; sample line "Sampled 1,000 of 2,086 and 178 of 178 works"; Blood Viscosity #2, Platelet Aggregation #9 (read from the page). Live timings vary per run; `docs/run-times.md` has the earlier measurement.
- Ranks, recall at 10 (0.667, count 0.333, random 0.208), model score 0.129 [0.098, 0.170], G1 (median held-out recall at 10 0.182, count 0.091, bar 0.25): `data/swanson-v2-summary.json`, `data/snapshots/raynaud-fish-oil/rankings.json` (`pair_by_year.1985`), checked by `npm run check:numbers` for the README.
- Benchmark: ROC AUC 0.946 [0.944, 0.949] vs preferential attachment 0.886 [0.881, 0.890]; hard set 0.737 vs vector similarity 0.794: `eval/results/scoreboard.json`.
- Terminal: real stdout and stderr of `npx -y github:solanathouu/unlinked swanson raynaud-fish-oil` (15.8 s wall clock on this run, npx cache already warm) and `npx -y github:solanathouu/unlinked mcp raynaud-fish-oil`, captured to `src/cards/term.json`; the home directory is shown as `~`. The store build line (stderr) is shown before the ranking.

Recording artefacts, not part of the app: the violet ring that shows where the script clicks, and the pink tint on the 1984 paper while the caption talks about it.

## How it was made

1. Recording (`src/record.js`): Playwright MCP `browser_run_code_unsafe`, viewport 1920x960, CDP screencast (`Page.startScreencast`, JPEG q90, every frame). Frames are POSTed with their timestamps to `src/recv.py` because the Playwright sandbox has no file access. Scrolls are `requestAnimationFrame` eases driven inside the page.
2. Clips: `python3 src/seg.py <frames_dir> <clip.mp4>` resamples each take to constant 30 fps (latest frame at or before each tick; the screencast only sends a frame when the page changes).
3. Cards and captions: the HTML in `src/cards/` (site tokens: Big Shoulders Display, Hanken Grotesk, Martian Mono, paper and pink/blue/violet inks), screenshotted at 1920x1080 (title, end) and 1920x120 (one PNG per caption in `captions.json`, `window.setCap(label, text)` in `caption.html`).
4. Assembly: `build.py` trims and holds each clip (`EDITS`), pads it to 1920x1080, overlays the caption PNGs in the bottom band, adds the cards, concatenates and encodes (libx264, CRF 21, preset slow, `+faststart`), and writes `captions.srt` from the same timeline.

Rebuild from the clips and rendered PNGs (not committed: the raw takes are about 1 GB of JPEG):

```bash
python3 docs/video/src/build.py <clips_dir> <png_dir> docs/video/unlinked.mp4 docs/video/captions.srt
```

`<clips_dir>` holds `landing.mp4`, `app.mp4`, `live.mp4`, `proof.mp4`, `term.mp4`; `<png_dir>` holds `title1.png`, `title2.png`, `end.png`, `cap00.png` to `cap17.png`. Needs ffmpeg with libx264 (no drawtext or libass needed: captions are images).
