# Demo video

`unlinked.mp4`: 1:56.0 (the rules allow up to 2 minutes), 1920x1080, H.264 at 60 fps, AAC stereo at -14 LUFS, captions burned in (also in `captions.srt`). A motion-designed film in the site's riso print style, cut on a 128 BPM grid, with real screen takes of the live site (https://solanathouu.github.io/unlinked/, recorded on 2026-12-09). `contact-sheet.jpg`: one frame every 3 seconds of the final file. A higher-quality master for the upload (CRF 20, 100 MB) is rendered by the commands below; it is not committed.

Sources: `motion/` (this cut). `src/` holds the record script and cards of the earlier screen-capture cut (git history: commit 00c65cf).

## What is on screen

| Time | Beat | How it is made |
|---|---|---|
| 0:00 | Hook | One dot per paper: 1,682 on Raynaud's disease (blue plate), 167 on fish oil (pink plate); papers that mention both, up to 31 Dec 1985: 0 |
| 0:07 | Swanson | 1986: Don Swanson reads both by hand; the violet thread draws two of his bridges (Blood Viscosity, Platelet Aggregation); 1989: the double-blind trial |
| 0:15 | Title | The clusters burst, UNLINKED stamps in, the thread becomes its underline (the drop) |
| 0:18 | Question | The question typed, then shrunk into the real search box: match cut to the live site, Enter replays the recorded 1985 run |
| 0:26 | Five agents | 3.75 s each: the printer, its job, the live page cropped on what it changes, and its own status line as the page prints it |
| 0:45 | Cypher on Relate | `closed-discovery.cypher` typeset; its pattern becomes the path Fish Oils, b, Raynaud Disease; then the live query log |
| 0:52 | The critic | A real struck sentence from a live stress-test run, the critic's reason, the same in plain words; then this run's 6 of 6 stamp on the page |
| 1:00 | The answer | 3 leads; lead 3, Platelet Aggregation, is one of Swanson's bridges; in this run the analyst skipped Blood Viscosity, another of his bridges (it was 3rd in the analyst's own query) |
| 1:03 | Live page | Click on lead 3, the camera flies to its path; Show the Cypher |
| 1:11 | Relate | The store's schema as get_schema reports it over MCP (:Work 2,954, :Term 2,182), and the three runtimes on the same named Cypher files |
| 1:15 | The blue plate | "A good answer is not a proof." The years roll back to 1985 |
| 1:18 | Proof | As of 31 Dec 1985: top 10 of 32 candidates with 95% Wilson intervals, Swanson's bridges #2 and #10, the third not ranked; 2 of 3, against 1 of 3 for paper count and 0.6 for a random order |
| 1:26 | Benchmark | A field frozen as of 2014: 70,285 papers; ROC AUC 0.946 vs 0.886 (preferential attachment), axis from 0.5 (chance) to 1 |
| 1:33 | Where it loses | Popularity-matched pairs: vector similarity 0.794, Unlinked 0.737; on 3 held-out Swanson cases, median recall at 10 of 0.18, above paper count (0.09) and random (0.02), below the 0.25 bar set in advance |
| 1:39 | One command | The real stdout of `npx -y github:solanathouu/unlinked swanson raynaud-fish-oil` |
| 1:43 | MCP | A real call from Claude Code to the read-only MCP server: the exact text of `closed-discovery.cypher`, 30 rows in 8.8 ms, the same ranking as the proof (`motion/mcp-capture.json`) |
| 1:48 | End | The five printers, the thread, the name on the last strong beat, the URL |

## Where every number comes from

`motion/data.mjs` reads committed files and writes `motion/data.js`; the film draws its figures from there, nothing is typed by hand.

- Hook: "1,682 papers" on Raynaud's disease, "167" on fish oil, and 0 papers that mention both, up to 31 Dec 1985: the Raynaud and fish oil development case, from the captured stdout of `npx -y github:solanathouu/unlinked swanson raynaud-fish-oil` (`src/cards/term.json`, line "A = Raynaud Disease (1682 works), C = Fish Oils (167 works)") and the site's landing counter (papers with both inks: 0 until 1986). One dot is drawn per paper; the positions are decorative.
- Swanson: 1986 paper and the 1989 DiGiacomo, Kremer and Shah trial, the same stdout ("What happened next") and the proof section of the site. Blood Viscosity and Platelet Aggregation are two of Swanson's three bridges (`data/snapshots/raynaud-fish-oil/replay.json`).
- Agents: the replay of `data/traces/fish-oil-raynaud-1985` on the live site; "1,178 works fetched in 18 OpenAlex calls" and "6 of 6" are on the page and in the trace.
- The struck sentence: a real live run of the stress test, question "What links estrogen to Alzheimer's disease?", from `eval/results/agents-stress.json` at commit ed06f7d (the run before the final one; the final stress run struck none). The reason is the critic's own text.
- Proof, as of 1985: the top 10 of 32 candidate bridges with their 95% Wilson intervals, from the same stdout; Blood Viscosity #2, Platelet Aggregation #10, vascular reactivity not ranked; 2 of 3 = `recall_at_10` 0.667 x 3 bridges (`data/swanson-v2-summary.json`).
- Frozen benchmark: 70,285 papers, 4,980 linked pairs, 11,487,227 unlinked pairs, ROC AUC 0.946 [0.944, 0.949] vs 0.886 [0.881, 0.890] for preferential attachment; hard set 0.737 vs 0.794 for vector similarity (`eval/results/scoreboard.json`).
- Held out: `gate_g1_v2` in `data/swanson-v2-summary.json` (3 cases, median recall at 10 0.182, count 0.091, random 0.019, bar 0.25, not passed).
- Relate and MCP: `motion/mcp-capture.json`, a real exchange of this Claude Code session with the project's MCP server (`relate serve --mcp stdio --database data/raynaud-fish-oil.rl --read-only`) on 2026-12-09: `get_schema` (Work 2,954, Term 2,182, as in the snapshot manifest) and `read_cypher` with the exact text of `queries/closed-discovery.cypher`, 30 rows in 8.77 ms, top 10 identical to the proof. "write_cypher is absent, SET is refused" is the CI check `npm run mcp:smoke` (README).
- Terminal: the real captured stdout of `npx -y github:solanathouu/unlinked swanson raynaud-fish-oil` (`src/cards/term.json`).

## Editing choices, said as they are

- Footage: CDP screencast of a headed Chrome on the live site, 1920x1080 CSS at device scale 1.5. Crops and slow push-ins are camera moves on the real frames. Speeds: the researcher shot plays at 1.85x (the graph growing); every other shot plays at 1x. The status line under each agent shot is the agent's own text from the trace, as the page prints it, set larger.
- The question is typed into the real search box (an exact match of a recorded question replays that run). The violet pointer is drawn by the edit at the logged click positions; the page has no cursor.
- The two examples are recorded runs replayed on the page (it says "Recorded run, replayed (claude-haiku-5-5)"): every Cypher query is executed again on Relate in the tab and every sentence replayed in the graph.
- Wording: the film's tagline says "the links between scientific fields that no paper has made yet", because what Unlinked measures is co-mention (no paper mentions both), not citations. The project's README and Devpost text say "never cite each other" (Swanson's own framing).
- Music: composed in code for this film (`motion/music.js`, Web Audio rendered offline): a 128 BPM two-step piece in A minor whose percussion is a riso printer (roller clicks, paper feed). No sample, no third-party audio. Art: the five printers and the paper are the project's own images (kie.ai, ledger in `docs/design/kie-ledger.md`); fonts Big Shoulders Display, Hanken Grotesk, Martian Mono (SIL Open Font License).

## How to rebuild

The raw takes (about 2 GB of JPEG frames) are not committed. Everything else is.

```bash
node docs/video/motion/data.mjs
```

Chrome with its own profile, then the take of the live site (see the header of `motion/record.mjs` for the Chrome flags):

```bash
node docs/video/motion/record.mjs fish <takes>/fish
```

Render (needs playwright-core and its headless Chromium from the motion skill, and ffmpeg); `<takes>` is the folder above:

```bash
REC=<takes> node docs/video/motion/render.mjs audio
REC=<takes> node docs/video/motion/render.mjs srt
REC=<takes> node docs/video/motion/render.mjs video 60
```

Then mux and level to -14 LUFS (the score renders at about -14.8 LUFS):

```bash
ffmpeg -i out/video.mp4 -i out/audio.wav -map 0:v -map 1:a -af "volume=0.8dB,alimiter=limit=0.84:level=false" -c:v libx264 -crf 20 -preset slow -c:a aac -b:a 192k -t 116 -movflags +faststart unlinked.mp4
```

`out/` is ignored. Stills for checking: `REC=<takes> node docs/video/motion/render.mjs stills 12 47.5 84`.

## Checks run on the final file

- Duration 116.0 s, 1920x1080, 60 fps, H.264 (two-pass, 3.7 Mbit/s, 56 MB so it stays under GitHub's 100 MB limit; SSIM 0.979 against the CRF 20 master), AAC 160 kbit/s.
- Loudness (ffmpeg `ebur128=peak=true`): -14.1 LUFS integrated, true peak -1.6 dBTP; the last half second is silent (-68.7 dB): the final hit lands on the name at 1:50.6 and its tail ends before the last frame.
- `freezedetect` (noise 0.0005, 1.5 s): no frozen stretch. Full-frame colour wipes: 5 in the whole film, never more than one per second.
- Every figure on screen comes from `motion/data.js` (generated) or `motion/mcp-capture.json`; `grep` finds no em or en dash in `reel.js`, `music.js` or `captions.srt`.
- Two fresh-eyes reviews of the frames and captions (independent sub-agents, no access to the maker's notes) during production: 7 then 7.5 out of 10 on "would this help win". Their points were fixed: Relate shown (schema, three runtimes, a real MCP call), the analyst's skipped bridge said, the held-out failure said, AUC axes from 0.5, intervals printed, baselines for "2 of 3", captions shortened, the data-centre shot (whose fields are already studied together) cut.

## Needs from the web session

For the new cut (concept B, "one take", sources in `one-take/`). The video session does not edit `web/`.

1. **Camera flight along a lit path, frame by frame (wanted for the opening shot).** In capture mode only (`?t=`, `preserveDrawingBuffer` already on), expose on `window`:
   - `__paths()`: the ids and names of the paths drawn at that moment, e.g. `[{ id, start: "Fish Oils", bridge: "Platelet Aggregation", end: "Raynaud Disease" }]`.
   - `__fly(pathId, p)`, `p` in [0, 1]: focus that path (labels lit, the others dimmed, as on a click), place the camera at progress `p` of a flight along it (low and close to the start ball at `p = 0`, gliding past the bridge ball around `p = 0.5`, ending on the overview-like framing of the whole path at `p = 1`, looking ahead along the path, smooth easing, no sway), render exactly one frame synchronously, and resolve a promise when that frame is on the canvas. No dependence on wall-clock time, so the recorder can step `p` at 60 frames per second.
   - Test: `?t=30` on the fish oil example, then `__fly(<Platelet Aggregation path id>, p)` for p = 0, 0.25, 0.5, 0.75, 1 gives five distinct, sharp frames with the three labels readable.
   Without it the cut falls back to a screen take of the real click on a lead (camera `flyTo` in real time), pushed in at the edit.
