# Image prompts for the two art directions

Status: written, NOT generated. Generation spends Nathan's kie.ai credits. That go reached the design lane only through the orchestrator, and Nathan's rule says relayed consent doesn't cover spending. So the design lane wrote the prompts and the script, and the orchestrator runs them from the session where Nathan speaks directly: `python3 docs/design/tools/kie-images.py <NN>`.

Model: GPT Image 2.5 Sunburst, text-to-image, on kie.ai. Price reference: 0.05 USD per image in 2K, debited on 2026-10-20 (vault `knowledge/data-points-stack.md`). Not re-checked today. The script logs the credits actually debited to `kie-ledger.md`. Planned batch: 6 images in 2K, about 0.30 USD; project cap 5 USD, stop at 4.

Feedback applied, from vault `apprentissages/_canoniques/video-ia-retours-nathan-canonique.md` (read in full on 2026-12-08):
- Dark background with a mysterious object reads as "classic" (Horama, 22/11). Both directions stay in daylight with frank colour.
- An image that carries the page gets no product capture on top (Horama, 22/11).
- An image that is re-lit or textured in code is requested with flat, even, shadowless light (Horama bilan, 22/11).
- A series is held by a master image, then the same technique with only the subject changing (NZT, 28/10). Light and material still vary, to avoid the "generated series" tell.
- Fake photos where the AI look shows are refused; these are textures and an assumed print illustration, not fake reality.
- No generation or regeneration to fix a "defect" without Nathan's OK.

The wow already works without these images: A is real-time 3D and B is a generative canvas. The images add matter where code is weakest: cloth and gilt on book spines (A) and a hand-drawn print that carries the story (B).

## 01 A-spines (master texture, Direction A)
Aspect 3:2. Use: texture atlas on the instanced books (UV per book picks a spine). Replaces flat-coloured boxes, the main weakness the judge saw ("brown boxes").
```
A flat, perfectly frontal scan of 18 vertical cloth book spines standing side by side, filling the whole frame edge to edge, as if photographed on a copy stand with flat, even, shadowless light. 1970s and 1980s medical journal bound volumes: buckram and linen cloth in oxblood, brick red, burnt orange, ochre, cream, faded rose on the left half; navy, petrol blue, slate, sea green, pale blue-grey on the right half. Each spine has a darker leather label band near the top and a thin gilt rule, with gold-stamped lettering that is small and worn to illegibility, no readable words, no numbers. Visible cloth weave, slight fraying at the head caps, scuffed corners, faint library tape at the foot of a few spines with blank labels. No shelf, no background, no shadows, no perspective, no vignette, no glare. Even colour across the frame. Photographic texture, high detail, 2K.
```

## 02 A-wood (Direction A)
Aspect 1:1. Use: tiling texture for the shelves (walnut) and, desaturated, the floor boards.
```
Seamless tileable texture of oiled walnut planks seen perfectly flat from above, copy-stand scan, flat, even, shadowless light. Straight grain running vertically, warm mid brown with darker streaks, satin finish, a few small knots, fine pores, no saw marks, no nails, no gaps, no perspective, no vignette, no glare, uniform exposure edge to edge so it tiles without seams.
```

## 03 A-window (Direction A, optional)
Aspect 16:9. Use: the bright fog at the end of the aisle becomes a tall window seen through the reading pane, with daylight behind it. Image plane at the far end of the scene.
```
Straight-on view of a tall arched reading-room window of a 1960s American university library, seen from far down a central aisle, painted in a soft gouache style with visible flat brush marks. Bright overcast daylight, pale sky the colour of warm paper, thin dark steel window mullions in a regular grid, a faint silhouette of treetops at the bottom of the panes. The interior wall around the window is warm cream plaster. Calm, airy, high-key, no people, no furniture, no text, no lens flare, no god rays, no dramatic contrast, no dark corners.
```

## 04 B-master (Direction B, master illustration)
Aspect 3:2. Use: the 1986 section of the landing and the social share image. Two-ink risograph: each ink is one literature, and the overprint means "together".
```
A two-colour risograph print on warm off-white uncoated paper, exactly two inks: fluorescent pink and medium blue, overprinting to deep violet where they overlap. Left half, printed in fluorescent pink only: a pair of hands held up in cold air, fingertips drained pale, small frost crystals, drawn with bold flat shapes and halftone dots. Right half, printed in blue only: a single silvery mackerel arching over three round fish oil capsules, flat shapes and coarse halftone. In the centre, the two plates do not touch: a narrow strip of bare paper separates them, crossed by one thin dashed line. Visible riso texture: slight misregistration of 1 to 2 mm, uneven ink coverage, grain, a few dust specks, ink density varying across the sheet. Flat even lighting, scanned print, no shadows, no gradients other than halftone, no text, no letters, no numbers, no black ink, no third colour.
```

## 05 B-together (Direction B, same plate system as 04)
Aspect 3:2. Use: the 1989 state, shown after 04 when the trial confirms the link. Generate after 04 is approved, with 04 attached as a reference (image-to-image) so the series holds.
```
Same two-ink risograph as the reference: same paper, same fluorescent pink and medium blue, same drawing hand, same halftone. Only the composition changes: the pink hands now hold the blue capsules, and where the two plates overlap they print a deep violet. The overlap is the subject, large in the centre. Slight misregistration, uneven ink, grain, dust specks. Flat scanned print, no shadows, no text, no letters, no numbers, no third colour.
```

## 06 B-paper (Direction B)
Aspect 1:1. Use: tileable paper grain under the canvas (replaces the procedural noise).
```
Seamless tileable texture of warm off-white uncoated recycled paper, scanned flat, flat even shadowless light, visible fibres and tiny flecks, very low contrast, uniform tone edge to edge so it tiles without seams, no folds, no stains, no vignette, no text.
```

# Pivot A1 (2026-12-09): two tracks, visible subjects only

Rules applied (vault `video-ia-retours-nathan-canonique.md`): subjects, not textures (lesson of 08/12); a dark backdrop with a mysterious object reads "classic" to Nathan (Horama 22/11), so the Observatoire is drawn as a pastel plate on deep blue paper, not a black render; no text in images; a series held by a master varies pose and light between images.

## 10 R-agents (Riso en volume, the five agents)
Aspect 3:2. Use: agent panel portraits and the landing cast. Generated with 04-b-master attached (image-to-image) so the ink system holds.
```
A risograph print on warm off-white uncoated paper in the exact ink system of the attached reference: fluorescent pink, medium blue, their violet overprint where they overlap, plus a little sunflower yellow as a third ink. A cast sheet of five small characters standing in a loose row on bare paper, the same family of creatures: stout little figures about four heads tall, a large round head made entirely of coarse halftone dots, two small solid dot eyes and no mouth, a simple bean-shaped body in a printer's apron, stubby arms and legs, each doing one job with one tool. From left to right: one snipping a large sheet of paper into five pieces with oversized scissors, the pieces fluttering; one hauling a heavy stack of loose printed pages on its back with a long-handled butterfly net slung over its shoulder; one stretching a thread between pins stuck in a cork board, the thread forming a small network of dots and lines; one holding a pencil as tall as itself and striking a bold line through a sheet, looking stern; one setting tiny metal type into a composing stick, focused. Each character leans differently and faces a different direction; poses are lively, slightly caricatured, hand-drawn line confidence. Visible riso texture: slight misregistration of 1 to 2 mm, uneven ink coverage, grain, a few dust specks. Flat even lighting, scanned print, no shadows, no gradients other than halftone, no text, no letters, no numbers, no black ink, no faces with mouths, no cute big glossy eyes, no 3D render.
```

## 11 R-scene (Riso en volume, landing scene)
Aspect 3:2. Use: landing hero. Generated with 04-b-master attached (image-to-image).
```
A risograph print on warm off-white uncoated paper in the exact ink system of the attached reference: fluorescent pink, medium blue, violet where they overprint, a little sunflower yellow as a third ink. Seen from slightly above, a long work table in a small print shop. On the table stands a sculpture made of thousands of ink dots suspended in the air like a cloud: a pink cloud of dots on the left, a blue cloud of dots on the right, and between them a few fine violet threads connecting single dots of one cloud to dots of the other, as if a bridge is being strung across. Five small stout characters with large round halftone-dot heads, two dot eyes, no mouths and printer's aprons work around the sculpture: one on a stepladder adding a pink dot with tweezers, one carrying a stack of pages toward the table, one pulling a violet thread taut between the two clouds, one with a tall pencil inspecting a thread closely, one at the end of the table setting type. The upper third of the sheet is bare paper, calm and empty. Visible riso texture: slight misregistration of 1 to 2 mm, uneven ink coverage, grain, dust specks. Flat even lighting, scanned print, no cast shadows, no gradients other than halftone, no text, no letters, no numbers, no black ink, no 3D render.
```

## 12 O-scene (Observatoire, master, landing scene)
Aspect 3:2. Use: landing hero and the master of the Observatoire series. Text-to-image.
```
A pastel and gouache astronomical drawing on deep ultramarine blue paper, in the manner of nineteenth-century observatory plates hand-drawn at the eyepiece: soft chalky pastel strokes, visible paper tooth, smudged edges, hand-drawn star points. Inside the opened dome of a small brass-and-wood observatory, seen from the floor looking up through the wide dome slit. In the night sky framed by the slit float two separate nebulae drawn as dense clouds of tiny pastel points: on the left a warm coral-rose nebula, on the right a cool sea-green nebula, far apart. Between them a single thin bridge of pale gold light, drawn as a dotted line of brighter points, links one bright point of the left nebula to one bright point of the right nebula. On the observatory floor below, five brass instruments on wooden stands point at the sky: a long refracting telescope, an armillary sphere, a prism spectroscope on a tripod, a measuring micrometer with a large lens, and a mechanical drawing arm holding a pen over a sheet. A small human figure in a long coat stands at the telescope eyepiece for scale. The lower right quarter is calm dome wall in flat blue for text. Palette: ultramarine paper, coral-rose, sea-green, pale gold, warm brass, chalk white. No black background, no photographic render, no glossy 3D, no lens flare, no text, no letters, no numbers.
```

## 13 O-agents (Observatoire, the five agents as instruments)
Aspect 3:2. Use: agent panel portraits. Generated with 12-o-scene attached (image-to-image): same paper, same pastel hand; pose and light change.
```
A pastel and gouache drawing on deep ultramarine blue paper in the same hand and the same paper as the attached reference: chalky strokes, visible paper tooth, smudged edges. A cast sheet of five brass astronomical instruments standing in a loose row on a plain blue ground, each one brought to life like a desk lamp in an animated short film: no faces, character carried only by posture and tilt. From left to right: an armillary sphere on a stand, its rings turned to split the sky into sectors, leaning forward eagerly; a long refracting telescope on a wooden tripod, tube raised high, a stream of tiny pastel points pouring into its lens; a prism spectroscope on a tripod, a beam entering the prism and leaving as three thin coloured paths; a measuring micrometer with a large round lens bent low over a single line of points, inspecting it, one point crossed out with a short chalk stroke; a mechanical drawing arm holding a pen, writing a few curved lines on a small sheet. Each instrument glints with a single warm highlight from a lamp outside the frame on the left. Palette: ultramarine paper, coral-rose, sea-green, pale gold, warm brass, chalk white. No black background, no photographic render, no glossy 3D, no faces, no eyes, no text, no letters, no numbers.
```

## Agent portraits (2026-12-09, after Nathan chose Riso: "il faudra mieux cadrer les bonhommes")
One square portrait per agent, generated with 10-r-agents attached so the cast holds. The character fills the frame so a circular crop reads at 84 px.

## 14 R-planner (Riso agent portrait)
Aspect 1:1. Use: agent panel avatar (circular crop). Generated with 10-r-agents-v1 attached (image-to-image).
```
A single-character portrait in the exact risograph style and ink system of the attached reference: fluorescent pink, medium blue, violet overprint, a little sunflower yellow, on warm off-white uncoated paper. Only the first character from the left (the one with oversized scissors) from the reference, same design: large round head made of coarse halftone dots, two small solid dot eyes, no mouth, printer's apron. The character is snipping a sheet of paper into pieces with oversized scissors, a few paper pieces fluttering around its head. Framing: a centred close-up from the chest up, the round head and the tool both fully inside the frame, together filling about three quarters of the square, a margin of bare paper all around so a circular crop keeps the whole head and the tool. Plain bare paper background, nothing else, no other characters. Visible riso texture: slight misregistration, uneven ink coverage, grain. Flat even lighting, scanned print, no shadows, no text, no letters, no numbers, no black ink, no 3D render.
```

## 15 R-researcher (Riso agent portrait)
Aspect 1:1. Use: agent panel avatar (circular crop). Generated with 10-r-agents-v1 attached (image-to-image).
```
A single-character portrait in the exact risograph style and ink system of the attached reference: fluorescent pink, medium blue, violet overprint, a little sunflower yellow, on warm off-white uncoated paper. Only the second character from the left (the one hauling a stack of pages with a butterfly net) from the reference, same design: large round head made of coarse halftone dots, two small solid dot eyes, no mouth, printer's apron. The character is hugging a tall stack of loose printed pages, a butterfly net with a few pages caught in it over its shoulder. Framing: a centred close-up from the chest up, the round head and the tool both fully inside the frame, together filling about three quarters of the square, a margin of bare paper all around so a circular crop keeps the whole head and the tool. Plain bare paper background, nothing else, no other characters. Visible riso texture: slight misregistration, uneven ink coverage, grain. Flat even lighting, scanned print, no shadows, no text, no letters, no numbers, no black ink, no 3D render.
```

## 16 R-analyst (Riso agent portrait)
Aspect 1:1. Use: agent panel avatar (circular crop). Generated with 10-r-agents-v1 attached (image-to-image).
```
A single-character portrait in the exact risograph style and ink system of the attached reference: fluorescent pink, medium blue, violet overprint, a little sunflower yellow, on warm off-white uncoated paper. Only the third character (the one with the cork board of pins and threads) from the reference, same design: large round head made of coarse halftone dots, two small solid dot eyes, no mouth, printer's apron. The character is holding up a small cork board where pins are linked by pink and blue threads into a little network. Framing: a centred close-up from the chest up, the round head and the tool both fully inside the frame, together filling about three quarters of the square, a margin of bare paper all around so a circular crop keeps the whole head and the tool. Plain bare paper background, nothing else, no other characters. Visible riso texture: slight misregistration, uneven ink coverage, grain. Flat even lighting, scanned print, no shadows, no text, no letters, no numbers, no black ink, no 3D render.
```

## 17 R-critic (Riso agent portrait)
Aspect 1:1. Use: agent panel avatar (circular crop). Generated with 10-r-agents-v1 attached (image-to-image).
```
A single-character portrait in the exact risograph style and ink system of the attached reference: fluorescent pink, medium blue, violet overprint, a little sunflower yellow, on warm off-white uncoated paper. Only the fourth character (the stern one with the giant pencil) from the reference, same design: large round head made of coarse halftone dots, two small solid dot eyes, no mouth, printer's apron. The character is gripping a pencil as tall as itself and striking a bold line, brows lowered, stern. Framing: a centred close-up from the chest up, the round head and the tool both fully inside the frame, together filling about three quarters of the square, a margin of bare paper all around so a circular crop keeps the whole head and the tool. Plain bare paper background, nothing else, no other characters. Visible riso texture: slight misregistration, uneven ink coverage, grain. Flat even lighting, scanned print, no shadows, no text, no letters, no numbers, no black ink, no 3D render.
```

## 18 R-writer (Riso agent portrait)
Aspect 1:1. Use: agent panel avatar (circular crop). Generated with 10-r-agents-v1 attached (image-to-image).
```
A single-character portrait in the exact risograph style and ink system of the attached reference: fluorescent pink, medium blue, violet overprint, a little sunflower yellow, on warm off-white uncoated paper. Only the fifth character (the one setting metal type) from the reference, same design: large round head made of coarse halftone dots, two small solid dot eyes, no mouth, printer's apron. The character is setting tiny metal type into a composing stick held close to its face, focused. Framing: a centred close-up from the chest up, the round head and the tool both fully inside the frame, together filling about three quarters of the square, a margin of bare paper all around so a circular crop keeps the whole head and the tool. Plain bare paper background, nothing else, no other characters. Visible riso texture: slight misregistration, uneven ink coverage, grain. Flat even lighting, scanned print, no shadows, no text, no letters, no numbers, no black ink, no 3D render.
```

## 30 banks (direction v2 « Deux rives », 10/12)
Aspect 16:9. Empty-state painting framed as a hung picture (tableau accroché) on the tool page; only a fixed tagline and the question field sit in its calm sky. Rules applied from the vault canonique of Nathan's visual feedback: plain daylight and a frank colour rather than a dark mysterious object (22/11), matte painted look assumed as a painting, not a fake photo (02/12), calm upper sky for text, nothing that asks to be explained.

```
A matte gouache painting, flat opaque gouache on cold-press paper, visible brush strokes, no photographic detail, no glossy rendering, no 3D render look. Seen from a high vantage point in plain late-morning daylight: two tall shores face each other across a wide, calm river. The two cliffs are made of thousands of thin stacked sheets of paper, laid in horizontal strata like sedimentary rock, warm off-white and pale ochre sheets with slightly ragged edges, a few small dark green pines and grass tufts growing on their flat tops. The left shore is larger and nearer, the right shore further away; they never touch and there is no bridge, no boat, no person, no building, no rope, nothing crossing the water. The river between them is a deep, saturated ultramarine and cobalt blue with a few soft lighter ripples, very still. Far behind, low pale blue-grey hills and a hazy horizon. The whole upper third is a clear, even, light sky in pale cerulean with one or two very soft cloud shapes, almost empty, calm and uniform, so that white text can sit on it. Palette held to: ultramarine blue, pale cerulean, warm paper white, pale ochre, pine green, a touch of soft coral in the paper edges. Gouache, matte, opaque, painterly, editorial illustration, gentle and luminous. No text, no letters, no signature, no watermark, no frame, no border, no vignette, no dramatic light, no sunset, no fog bank hiding the shores, no fantasy, no floating islands, no glow.
```
