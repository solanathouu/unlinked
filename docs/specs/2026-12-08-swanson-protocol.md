# Swanson replay protocol (v2), written before any v2 result

Status: declared 2026-12-08, before computing anything with the v2 method. Every rule below is fixed; results are reported as they come out, including failures.

## Why a v2

The pre-registered v1 heuristic failed gate G1 on the development case. With literature up to 1985, only 2 of Swanson's 3 bridges (blood viscosity #3, platelets #10) were in the closed top 10 for fish oil / Raynaud, and vascular reactivity was absent. In open discovery, fish oil was not a candidate: it appeared in 1 open-corpus work. That result is frozen as `replay-v1` in `data/snapshots/<case>/replay.json` and is never overwritten.

v1 departed from the plan in two ways, which v2 repairs:
- terms: it used MeSH only, while the plan says "MeSH + title terms";
- B literatures: it sampled 400 works per B term. Swanson read the whole B literature, so sampling was a coverage bug, not a design choice.

## Cases

- **Development case**: fish oil / Raynaud (Swanson 1986), literature up to 1985. The method is chosen on this case only, then frozen.
- **Held-out cases**: magnesium / migraine (Swanson 1988, literature up to 1987), plus every other published Swanson / Smalheiser discovery that passes verification.
  - A case is included only if the A and C terms, the publication date and the published list of B terms (bridges) are verified in a citable source, recorded in `pipeline/cases.ts`.
  - The cutoff is the year before the publication.
  - A case that cannot be verified is dropped, and the drop is reported.
  - Each case's bridge list is committed before that case is run.

## Method v2 (identical for every case)

1. **Corpus.** As in v1: PubMed-indexed works (`indexed_in:pubmed`), retrieved for A and C by title/abstract search up to the cutoff, plus the reveal works (A and C together) up to the reveal year. The C literature is used by closed discovery only; open discovery counts the open corpus (A, B and reveal works).
2. **Title terms.**
   - Tokenization: titles are lower-cased and split on every character outside `[a-z0-9]`.
   - Lemmatization: a token longer than 4 characters ending in "ies" becomes "y"; "sses" becomes "ss"; a token longer than 3 characters ending in "s" (but not "ss", "us", "is" or "as") loses the "s".
   - Phrases: n-grams of 1 to 3 contiguous tokens. An n-gram is dropped if any of its tokens is a stop word (list in `pipeline/terms.ts`: English function words plus generic research words) or a number, or if it is a unigram shorter than 3 characters.
   - Merging with MeSH: if the n-gram equals the normalized name of a MeSH descriptor of the case corpus, it is merged into that descriptor's node. Normalizing a MeSH name means inverting comma names ("Fatty Acids, Unsaturated" becomes "unsaturated fatty acid"), then applying the same tokenization and lemmatization. Seeds still match by their title pattern.
   - An unmerged title term is kept only if at least 5 works of the case corpus mention it. Its kind is `title` and its id is `title:<phrase>`.
   - The background sample is re-fetched with titles, so that title terms get an IDF and a hub status.
3. **Full B literatures.**
   - The expansion list is the top 20 B terms of A by P(B|A) x idf. Candidates must have n_ab >= 2 and not be hubs, as in v1, but are drawn from the v2 term set.
   - Each B literature is fetched completely by cursor paging (no sampling) when it holds at most 4000 PubMed-indexed works up to the cutoff. Larger literatures are skipped and logged; no replacement term is drawn.
   - The query is the MeSH name made into a phrase, or the title phrase itself.
   - The estimated cost (pages x $0.001) is printed before fetching. The step stops if all cases together would exceed $0.40.
4. **Semantic restriction (variant c).**
   - A B term (closed) or C term (open) must be a MeSH-backed term with at least one tree number starting with D (Chemicals and Drugs), G (Phenomena and Processes), F01 (Behavior and Behavior Mechanisms), F02 (Psychological Phenomena) or C23 (Pathological Conditions, Signs and Symptoms). These are the "mechanism-like" categories, in the spirit of the UMLS semantic-type restriction used by Arrowsmith and by Weeber et al. 2001.
   - Unmerged title terms carry no type and are excluded under (c).
   - Tree numbers come from the NLM MeSH SPARQL endpoint (https://id.nlm.nih.gov/mesh/), queried only for the descriptors that appear in the corpora. The calls are counted, and the mapping (descriptor to tree-number prefixes) is cached and committed in `data/mesh-tree.json`. No bulk download.
5. **Ranking.** Unchanged from v1:
   - closed: score(B) = idf(B) x min(P(B|A), P(B|C)), with at least 2 works on each side;
   - open: score(C) = idf(C) x the sum over B of min(P(B|A), P(C|B)), with n_ab >= 2, n_bc >= 2 and df(C) >= 3;
   - hub cap: 2% of the background.

## Variants and baselines (all reported, on every case)

- `v1`: frozen file, not recomputed.
- `v2`: items 1, 2, 3 and 5.
- `v2c`: `v2` plus the semantic restriction (item 4).
- Baselines for the closed task, computed on the same candidate set as the variant they sit next to:
  - `count`: rank B by n_ab + n_bc, the number of co-occurring works;
  - `plain`: rank B by min(P(B|A), P(B|C)), without IDF.

## Scoring a closed ranking against the published bridges

- A bridge concept is matched by a B term if the term's lower-cased name is one of the concept's MeSH names (as committed in v1), or if the term's phrase equals one of the concept's title forms.
- The title forms of a concept are its label alternatives, split on "/" and normalized like titles. For example, "vascular reactivity / vasoconstriction" gives "vascular reactivity" and "vasoconstriction". The labels are the ones committed in v1; no phrase is added by hand.
- Rank of a concept: the best rank of any term matching it (absent if none).
- recall@k: the share of the case's published bridge concepts ranked <= k, for k = 10 and k = 20.
- MRR: the mean over concepts of 1 / rank, with 0 when the concept is absent.
- Open discovery: the rank of C as is, or "not a candidate (n works in the open corpus)".

## Freezing the method

- On the development case only, compare `v2` and `v2c` by the number of Swanson bridge concepts in the closed top 10. The higher number wins; a tie goes to `v2c`, the standard in the literature-based discovery literature.
- If (c) is not implemented within the timebox, `v2` is frozen.
- The frozen method then runs unchanged on the held-out cases.

## Gate G1 (v2), on held-out cases only

G1 passes if and only if both conditions hold:
- the median recall@10 of the frozen method across the held-out cases is strictly greater than the median recall@10 of the `count` baseline on the same cases, and
- it is at least 0.25.

Whatever comes out is reported as is, together with every variant.

## Pre-declared fallback for the demo

If open discovery from Raynaud still does not reach fish oil under the frozen method, the demo story becomes closed discovery, which is Swanson's own framing:
1. given A and C, rank the bridges;
2. then use the time machine to reach 1989, where the DiGiacomo trial appears.

The open result is reported as is.

## Budget

- OpenAlex: at most $0.40 for the full B literatures across all cases; the estimate is printed before fetching. Other calls (A and C literatures of new cases, counts) are counted and reported.
- Data: each snapshot stays under 8 MB; total committed data stays under 40 MB.
- The TypeScript and Cypher equality checks remain in every build.

## Amendment v3: retrieval method change on the development case (declared 2026-12-08, before any v3 result)

**Why.** In v2, the expansion list of B terms (whose literatures are fetched for open discovery) did not obey the rules applied to ranking. It picked generic title words such as "syndrome", "serum", "like" and "binding", whose literatures are huge and say nothing. This is a defect.

**Change (v3).**
- The expansion list obeys the v2c semantic restriction: a B term must be MeSH-backed with a tree in D, G, F01, F02 or C23, which also excludes every unmerged title term.
- The B literatures on that list are fetched completely, with no 4000-work skip.
- Everything else is the frozen v2c method, unchanged: terms, stop list, thresholds, ranking and the semantic restriction on B (closed) and C (open).

**Honesty rule.**
- v3 changes the method after v2 was seen on the development case. Its results there, including the open-discovery rank of fish oil, are development-case results and are reported as such, never as held-out results.
- The held-out Swanson cases cannot validate open discovery: their C is already linked to A before the cutoff (magnesium in 1973, arginine from 1977). The temporal benchmark of the eval lane is the evidence for open discovery.
- v3 is reported next to v1 and v2 ("replay-v3"). It never replaces them.

**Cost guard (not a method choice).**
1. The cost is estimated from cached first pages, at pages x $0.001: `npm run build:data -- --method v3 --plan`, which writes `data/swanson-v3-plan.json`.
2. v3 runs on all 3 built cases if the estimate is at most $0.45. If not, it runs on the development case alone if that part is at most $0.45. Otherwise v3 is not run, and that is reported.
3. The live key balance is checked before every fetch batch. The lane cap for the day is $0.70.

**Estimate at declaration time, from the cache.** Some counts are not cached, so these are lower bounds:
- development case: at least $0.847 (6 of 20 counts known; "Syndrome" alone is 158,837 works);
- migraine: at least $0.626 (11 of 20 known);
- somatomedin: at least $2.427 (9 of 20 known).

By rule 2, even the development case's lower bound exceeds $0.45, so v3 is not run.

## Estrogen / Alzheimer (held-out, closed discovery, frozen v2c)

- The case runs under the frozen v2c method if its measured cost stays at most $0.25.
- Measured means: the A, C and background literatures are fetched first, then the first pages of the B literatures. If the cost spent plus the estimate for the remaining B pages exceeds $0.25, the run stops before fetching the B literatures, and the sunk cost is reported.

### Estrogen / Alzheimer run (2026-12-09)
- First attempt stopped by the v2 step cap ($0.40 over the first three cases; its counter had been inflated by 429 retries). That cap does not apply to this case, which has its own declared guard. The guard was met: $0.122 spent on the A, C and background literatures plus $0.032 estimated for the B literatures, against the $0.25 cap. The code now applies the v2 step cap only when no case cap is given. The case was then run unchanged.
- Result (frozen v2c, closed discovery, literature up to 1995): antioxidant activity ranks 257. recall@10 is 0 for the method, 0 for the count baseline, 0 for the plain baseline and 0.019 expected at random. Estrogens were already linked to Alzheimer's disease before the cutoff (23 works, first in 1962).
- Gate G1 v2, now over 3 held-out cases: median recall@10 is 0.182 against 0.091 for the count baseline. It is above the baseline but below 0.25, so the gate is NOT passed. The earlier 2-case result (0.341 against 0.295, passed) stays in data/swanson-v2-summary.json under `history`.
- Size guard: the closed part of this snapshot alone is about 7.6 MB, so the snapshot keeps the full edges of 0 open candidates. Its open-discovery ranking lives in rankings.json only.

## Variant v2d: generic-bridge filter (declared 2026-12-09, before computing it; post hoc with respect to v2c)

**Why.** The jury's main complaint about the method: generic bridges such as Blood Pressure, Pressure, Temperature and Viscosity in the cases, and Metabolism, Phosphorylation, Oxidative Stress, RNA Messenger, Signal Transduction in live mode.

**Status.** This variant is post hoc. The v2c ranks of all 4 cases have already been seen, so **v2c stays the headline** and v2d is reported next to it, never in its place. The gate G1 v2 result is unchanged.

**Rule (uses no knowledge of the answers).**
- A term is *generic* if its background document frequency (bg_df) puts it in the top 1% of the background vocabulary. The background is the seeded random sample already fetched for IDF and the hub cap; its vocabulary is every term with bg_df >= 1. Ties at the threshold are generic too: a term is generic if its bg_df is at least the bg_df of the term at rank ceil(0.01 x V).
- v2d = v2c plus the rule that a generic term is never a bridge: not a B in closed discovery, and not a B on an open-discovery path.
- q = 1% is a round value fixed here, before looking at where any B term falls. It is the classic "drop the most frequent head of the vocabulary" cut-off used for stop words in information retrieval. No other value of q is tried or reported.

**Reporting.**
- On all 4 cases: recall@10, recall@20 and MRR of v2d, with the count, plain and random baselines computed on the same filtered candidate set.
- Also the live lists, as they come out: curcumin / alzheimer 2000 (MeSH) and data center / waste heat 2026 (keywords).
- The same rule is available in core/live-snapshot.ts as an option. Its default is decided by the orchestrator after these numbers.
