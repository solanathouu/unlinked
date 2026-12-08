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
