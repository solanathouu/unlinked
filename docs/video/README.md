# Demo video

**Watch it: https://youtu.be/oVtq9m6tWx4** (1:57.7, 1920x1080, unlisted on YouTube, plays without signing in).

The final file (about 144 MB) is not committed: it is over GitHub's 100 MB limit per file, and the YouTube upload is the one the submission links to. An earlier cut of 9 December (an older interface) was removed from the repository and the site on 11 December; it stays in the git history.

## What it is

A motion-designed film mixed with real screen takes of the site:

- **Motion design rendered from the product's own graph.** The 3D shots are drawn by [`motion-v4/src/main.ts`](motion-v4/src/main.ts), which imports the site's own graph code (`web/src/graph3d/model.ts` and `layout.ts`) and lays out a recorded run (`data/traces/fish-oil-raynaud-1985`). Every dot is a real OpenAlex work at the place the site draws it; every path, label and count comes from the run's events. The film adds the camera, the depth of field, the type and the rhythm. The figures of the proof (Swanson's ranking as of 1985, the benchmark) are read from committed result files.
- **Real screen takes** of a local build of the deployed site ([`one-take/tools/record3.mjs`](one-take/tools/record3.mjs)): the keyless 1985 example replayed, the answer page, Show more, the Cypher log.
- **One live run with the author's Anthropic key**, on a free question ("How could microplastics affect soil fertility?", `claude-haiku-5-5`), key off screen; the take is sped up and the film says so on screen.
- **Voice and music generated with ElevenLabs**: the voice-over by text to speech (script and timings in [`one-take/voice/vo.json`](one-take/voice/vo.json), takes in `one-take/voice/takes/`), the music by Eleven Music ([`one-take/music/track.mp3`](one-take/music/track.mp3), request log in `one-take/music/log.jsonl`). The mix and the placement of the voice lines are in [`one-take/cut.js`](one-take/cut.js) and [`one-take/sound.js`](one-take/sound.js).

One wording note: the film says the benchmark field is "frozen in 2014". That is the graph: the 70,285 papers span 1995 to 2019, the graph is frozen at the end of 2014 and the links are scored on 2015 to 2019 (see the README).

## How to rebuild

The raw screen takes (folders of JPEG frames) and the rendered parts are not committed; everything else is. Rendering needs `playwright-core` with its headless Chromium (not a dependency of the project: `PLAYWRIGHT_CORE_FROM` names a `package.json` next to an install of it) and ffmpeg.

1. Record the takes on a local build: `node docs/video/one-take/tools/record3.mjs <take> <frames_dir>` (takes `fish`, `three`, `proof` and the live one; see its header for Chrome and the profile that keeps a hand-pasted key out of the script).
2. Render the audio mix: `REC=<takes> node docs/video/one-take/tools/render.mjs audio`.
3. Render the film in two halves at 60 fps: `PLAYWRIGHT_CORE_FROM=<package.json> node docs/video/motion-v4/tools/render.mjs video 60 0 56.4`, then the same with `56.4 117.692` (writes `out/video-<from>-<to>.mp4`).
4. Join, mix and level to -14 LUFS (two-pass loudnorm, true peak -1.5 dBTP), then the checks (duration, loudness, motion, freeze, contact sheet): `zsh docs/video/motion-v4/tools/finish.sh <dest.mp4>`.

## Earlier cuts

- [`one-take/`](one-take/) also holds the earlier "one take" cuts (screen capture only); its voice and music are the ones reused by the final film.
- [`motion/`](motion/): the cut of 9 December, in the earlier riso print style, with music composed in code (`motion/music.js`); its `data.mjs` also reads the data centers trace, which left the repository on 11 December with that example (git history).
- [`src/`](src/): the first screen-capture cut (git history: commit 00c65cf).
