# Unlinked: art direction (design lane, 2026-12-08)

Two pushed directions, built and judged blind. Recommended: **A, The Aisle**, with B's ink logic already folded in. The author decides.

Status (2026-12-09): B "Overprint" was chosen and became the riso direction of the live site (`web/src/tokens.css`); the pivot added the riso printers (`directions/pivot-a1/`). The A and B mockups and the comparison page moved to `../archive/2026-12-08-v1/design/`.

Files (paths as of 2026-12-08, now under `../archive/2026-12-08-v1/design/`):
- `directions/a-aisle/index.html`: landing, a scroll-driven 3D scene (three.js 0.187.0 from a CDN at view time, same version as the app).
- `directions/a-aisle/app.html`: main screen.
- `directions/b-overprint/index.html`: landing, a two-ink generative canvas.
- `directions/b-overprint/app.html`: main screen.
- `image-prompts.md`, `tools/kie-images.py`, `kie-ledger.md`: images, written but not generated (0 USD spent).
- `../archive/2026-12-08-v1/design/mockup-*.html`: the first sober mockups, rated 5/10 by the author. Kept for history.

Capture hook: `?p=0..1` freezes the scroll scene at a given progress, for screenshots. Headless Chrome does not composite canvas or WebGL, so capture mode pins the frame as an image.

## The story both directions tell (the wow carries it, it does not decorate it)

1. Two literatures that never touch.
2. They share findings (blood viscosity, platelet aggregation), never a paper.
3. 31 December 1985: Unlinked reads up to here, not beyond.
4. 1986: the bridge is inferred. It is drawn in pencil (A) or as an unprinted keyline (B), with p and its interval shown as [TBD] until measured.
5. 1989: a trial prints the link. The bridge takes the colour of both sides.

The judge reaches Swanson on the first screen: the only button reads "Replay the fish oil discovery", and the line next to it names Swanson and 1986.

## Surface mode

The landing is **Persuade**: the fiction carries the skeleton. The app is **Operate**: the fiction lends only type, palette, density and one signature. Layout and controls stay standard (graph, ranked list, evidence, time machine). The proof content is unchanged in both: intervals, abstention, fragile edges, Show the Cypher, scoreboard.

## Direction A: The Aisle (recommended)

**Fiction** (from the subject: Swanson worked at the University of Chicago library school): *the literature is a library aisle, and time runs down it.* The left shelf is Raynaud syndrome and the right shelf is dietary fish oil. One book is one paper, shelved by year. Scrolling walks you down the aisle from 1974.
- Hanging catalogue cards name the shared terms, threaded to books on both shelves.
- A glass pane marks 31 Dec 1985.
- In 1986 a graphite pencil bridge is drawn across the aisle.
- In 1989 it becomes a solid bridge shading from the left shelf's red, through violet, to the right shelf's blue.

**The first screen is a framed painting on the wall.** The 3D scene is inset with rounded corners on the right. The headline sits on the calm paper wall on the left (the author's "painting framed, text on the wall"). The frame opens to full bleed in the first eighth of the scroll.

**Palette, OKLCH:**

| Token | Value | Role |
|---|---|---|
| `--paper` | `oklch(0.965 0.012 80)` | |
| `--sheet` | `oklch(0.985 0.008 80)` | |
| `--ink` | `oklch(0.24 0.035 255)` | |
| `--ink-2` | `oklch(0.42 0.025 255)` | |
| `--graphite` | `oklch(0.50 0.012 70)` | inferred |
| `--shelf-a` | `oklch(0.50 0.15 35)` | Raynaud side, warm cloths |
| `--shelf-c` | `oklch(0.45 0.10 245)` | fish oil side, sea cloths |
| `--verified` / `--together` | `oklch(0.45 0.15 315)` | printed together |
| `--topic` | `oklch(0.53 0.17 30)` | topic A rule |
| `--foxing` | `oklch(0.66 0.12 70)` | fragile, one paper |

The 3D scene uses walnut, oak and 18 cloth colours drawn from the two families.

**Type** (Google Fonts):
- Besley for display (a Clarendon, the letter of old library labels and catalogue headings).
- Georama for the UI.
- Azeret Mono for figures, Cypher and labels.

Not used in the previous Operate deliveries.

**Signature:**
- Landing: the pencil bridge across the aisle that turns into a two-colour bridge.
- App: one spine per paper. Each path shows its paper counts as a row of tiny book spines (warm for A to B, blue for B to C) next to the numbers.

**Colour rule, the same everywhere:**
- Warm = in print on the Raynaud side.
- Blue = in print on the fish oil side.
- Graphite pencil = inferred.
- Violet = A and C printed together.
- Ochre dashed = fragile (one paper).

**Motion:**
- Native scroll; the scene follows with damping 0.12, no smooth-scroll library.
- Books slide onto the shelves as their year passes.
- Cards fade in ahead of the camera.
- The camera turns to face the bridge between 1985.4 and 1987.6.
- Pencil dashes appear one by one; the bridge then takes its colour over 0.6 year.
- The H1 never animates on load.
- Reduced motion: the scene shows its final state, unpinned.

**Image slots** (`image-prompts.md` 01 to 03): a cloth spine atlas and a walnut texture to replace the flat-coloured boxes (the judge's main remaining criticism), and an optional painted window at the end of the aisle.

## Direction B: Overprint

**Fiction:** *two literatures are two plates of a risograph print.*
- The pink plate is Raynaud and the blue plate is fish oil. One dot is one paper, printed as its year passes.
- Shared terms are printed by both plates, slightly off register.
- In 1986 the bridge is a dashed keyline: inferred, unprinted.
- In 1989 the plates come into register, the bridge prints in both inks, and violet dots appear: papers carrying both.
- Registration marks drift apart until 1989, then snap together.

**Palette, OKLCH:**

| Token | Value | Role |
|---|---|---|
| `--paper` | `oklch(0.962 0.016 90)` | |
| `--pink` | `oklch(0.68 0.235 355)` | Raynaud plate |
| `--blue` | `oklch(0.66 0.13 235)` | fish oil plate |
| `--violet` | `oklch(0.40 0.16 300)` | both inks, multiply |
| `--ink` | `oklch(0.22 0.03 280)` | |

**Type:**
- Big Shoulders Display (the City of Chicago's typeface, where Swanson worked).
- Hanken Grotesk.
- Martian Mono, condensed to 78% width.

**Signature:** real overprint (`multiply`). Violet appears only where both inks are on one paper.

**Image slots** (`image-prompts.md` 04 to 06): a two-ink riso illustration (cold hands in pink, fish and capsules in blue, apart then overlapping) and a paper grain.

## Blind judge (fresh Opus agent, no build context, captures only, then 12 refs)

**Pass 0, the sober v1 mockups:**
- App 7, scoreboard 7.5, landing 5.5, system 6.5.
- No ref evident.
- Landing read as the standard devtool template, so it was rebuilt as directions A and B.

**Pass 1, the two directions:**

| | Landing | App | Overall | Wow |
|---|---|---|---|---|
| A (The Aisle) | 6.5 | 8 | 7 | 6.5 |
| B (Overprint) | 6 | 8 | 6.5 | 6 |

Verdict: ship A, and steal B's ink logic (confirmation in the colours of both sides instead of an arbitrary green).

**Pass 2, after fixes:**

| | Landing | App | Overall | Wow |
|---|---|---|---|---|
| A (The Aisle) | 7.5 | 8 | 7.5 | 7 |
| B (Overprint) | 6.5 | 8 | 7 | 6.5 |

Attribution: none. No single ref is the evident source of either direction. Weak echoes:
- U.S. Graphics: density, the swatch stripe, the visible engine stats.
- The Pudding: data-story stance, heavy display type.
- Teenage Engineering: B's stacked condensed caps.
- PostHog: B's offset shadows.

The one blocker the judge named (the app's colours had to follow the landing's rule) is fixed after pass 2. The app's evidence and code rows no longer clip.

Reminder from earlier projects: this judge has ranked last what the author chose three times. Its scores document execution, The author decides.

## Weaknesses still open (honest)

- A's 3D materials are flat colours: no texture, no ambient occlusion. Image slots 01 and 02 address this.
- A's first frame shows few books on the left shelf at 1974.
- B's shared terms still read as doubled at 1981 and on the phone. B's phone 1988 frame stacks labels badly. The left half of B's desktop is empty during the scroll.
- Both app screens are a reskin of one standard Operate layout, by design. Their 390 px layout is not designed yet.
- Book and dot counts are schematic. In the build they must come from the real snapshot (`by_year` counts), or the scene must say "schematic".

## Forbidden in this project

- Dark fintech look.
- Chip eyebrows.
- Gradient text.
- Glow halos.
- Purple-to-blue gradients.
- Cards inside cards.
- Bento grids.
- Emoji in labels.
- Em or en dashes in any UI copy.
- Smooth-scroll libraries or `scroll-behavior: smooth`.
- Animated hero headlines.
- Any figure that is not measured: use `[TBD]` slots until `eval/results/` has the number.
- A Neo4j Browser or Bloom lookalike (coloured bubbles with captions).
- Generic neon network graphs on black.
- Any colour used for decoration that also carries a meaning in the rule above.


## Loop 2 (2026-12-08 evening): images integrated, judged on motion

**Images.** The orchestrator generated them on kie.ai from the author's direct go: 5 images, 0.25 USD, logged in `kie-ledger.md`. Image 05 failed on the kie.ai upload service (401/530) and was not retried here.

Web versions are in `images/web/`, each under 400 KB:

| File | Size |
|---|---|
| `a-spines.webp` | 347 KB |
| `a-wood.webp` | 65 KB |
| `a-window.webp` | 25 KB |
| `b-plate-pink.webp` | 197 KB |
| `b-plate-blue.webp` | 72 KB |
| `b-paper.webp` | 31 KB |

B's two plates were separated from the single riso print (`04-b-master`) by ink colour. The 2K PNG originals stay out of git: `docs/design/images/*.png`, to be ignored by the orchestrator.

**A, what changed:**
- The spine atlas is mapped per book: an instanced attribute picks one of the 17 spines, warm on the Raynaud shelf and blue on the fish oil shelf.
- Walnut texture on the shelves and an oak floor.
- The painted window closes the aisle.
- Dust motes drift in the light.
- Threads are coloured by shelf; the books they touch slide out of the shelf.
- Time is compressed: 1976 to 1985 takes 36% of the scroll.
- The graphite pencil bridge and the inked bridge share the same close framing, so the line changes from graphite to colour in place, with a pulse.
- No crane-out at the end.

**B, what changed:**
- The two pictures (cold hands in pink, fish and capsules in blue) print themselves dot by dot. The halftone is sampled from the final print, so 1986 sharpens instead of swapping.
- The shared terms exist as a pink copy and a blue copy that drift together.
- A keyline marked "inferred, p [TBD]" appears in 1986.
- In 1989 the fish plate slides onto the hands, and the overlap and the terms print violet.
- A violet library date stamp (PRINTED TOGETHER, AM J MED, FEB 1989) ends the scene.
- Phone gets a portrait layout: the fish starts under the hands.

**Recording:** `?cap=1` plus `window.__setP(p)` renders one exact frame. A CDP script records strips and 15 s clips without any dependency. Clips: `scratchpad/final/a.mp4`, `b.mp4`.

**Perf, measured locally:**
- First contentful paint: about 0.3 s, both pages.
- B's frame costs about 1 ms in headless Chrome (CPU canvas).
- Landing weight: A about 1.5 MB (three.js core + module about 0.8 MB raw, about 0.2 MB gzipped), B about 0.5 MB, both under 4 MB.
- A's frame rate on a real laptop GPU is not measured: headless Chrome renders WebGL on the CPU. To check on the author's Mac: about 3,500 instanced books and a 2048 shadow map.
- Reduced motion: both scenes show their final state, unpinned.

### Blind judge on motion (fresh Opus agent, 12-frame strips desktop + 6 phone frames, same judge across rounds)

| Round | A, global | A, wow | B, global | B, wow | What changed before it |
|---|---|---|---|---|---|
| 1 | 5.5 | 4.5 | 7 | 6.5 | images integrated, 3D textured, B prints itself |
| 2 | 6 | 5 | 8 | 7.5 | continuous halftone resolve, violet overprint, phone portrait; A threads, held payoff |
| 3 | 6 | 5 | 8.5 | 8 | keyline is the fish's path, ink-merged terms, lead card, counters, stamp |

Attribution in all rounds: no reference is an evident source. Weak echoes:
- B: neo-brutalist offset shadows (U.S. Graphics, PostHog), condensed type (Teenage Engineering).
- A: serif on cream (Wealthsimple).

The judge would ship B in every round.

After round 3 I applied its last three fixes, which have not been re-judged:
- 1989 as one print pass: the blue ink prints onto the pink terms, in register.
- The keyline inks violet behind the fish as it travels.
- Labels cleared from the fingers, the tail and the nav.
- Counters and the "none" note on phone.
- The stamp holds before the card on phone.

**Blocker to 9/9, as named by the judge:**
- B: what remains is mostly real numbers. The lead card is almost all [TBD], and for an engineering jury the true rank, p and interval are part of the wow. That depends on the pipeline and eval lanes, not on design.
- A: its ceiling is the real-time 3D rendering quality (shading, tiling, a plastic tube). Getting past it would take post-processing and modelling work out of proportion to the deadline.

**Recommendation from the loop: B.**
