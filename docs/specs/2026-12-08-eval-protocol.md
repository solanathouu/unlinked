# Evaluation protocol: temporal link prediction benchmark

Status: pre-registered on 2026-12-08, committed before any model result was computed.
Owner: eval lane (`core/`, `eval/`). Any later change to this file is listed in the "Amendments" section at the bottom with its date and reason; results computed before an amendment are kept and reported.

## Question

Given the MeSH co-occurrence graph of a biomedical literature as of 31 Dec of year T-1, can Unlinked rank the pairs of terms that have never been co-mentioned, so that the pairs that become co-mentioned in the next five years come first, with probabilities that mean what they say? And does it beat the trivial baselines, in particular preferential attachment, which reaches about 0.9 ROC AUC on its own in Science4Cast (Krenn et al., arXiv 2210.00881)?

The protocol follows the time-sliced design of AGATHA (Sybrandt et al., arXiv 2002.05635) and Science4Cast: build the graph strictly before a cutoff, label with what appears after it.

## Corpus

- Source: OpenAlex works API.
- Filter: `publication_year:1995-2019`, `has_pmid:true`, `primary_topic.id` in {T10498 Migraine and Headache Studies, T12193 Trigeminal Neuralgia and Treatments, T11274 Botulinum Toxin and Related Neurological Disorders, T12569 Restless Legs Syndrome Research, T10954 Peripheral Nerve Disorders, T11735 Peripheral Neuropathies and Disorders}. Measured size on 2026-12-08: 70,285 works (`meta.count`).
- Rationale: one coherent clinical area (headache, pain, peripheral nerve), the area of Swanson's magnesium/migraine case, large enough for several hundred positives, cheap to fetch (about 352 list calls at 200 per page).
- Selection by OpenAlex topic: topics are assigned today by a classifier, so the sampling frame is defined with present-day knowledge. Features and labels use only MeSH descriptors and publication years, never topics, so the topic only decides which works are in the frame, identically for every year. This is said in the report.
- Fields fetched: `id, publication_year, mesh` (`select=`), cursor paging, raw pages cached in `data/raw/` (gitignored). Works without MeSH are kept in the frame but contribute no terms.

## Terms

- A term is a MeSH descriptor (`descriptor_ui`). Qualifiers are ignored; a descriptor listed several times on a work counts once. Title terms, OpenAlex keywords and topics are not used in the benchmark.
- Stop list: the MeSH check tags and generic study-design descriptors as defined by the pipeline lane (`pipeline/terms.ts`), imported, not copied.
- Document frequency `df_T(x)` = number of works with year < T that mention x.
- Eligibility at cutoff T: `df_T(x) >= k` with **k = 5**. Only pairs of two eligible terms are candidates ("never linked" must not mean "not yet in the vocabulary").
- No additional hub cap in the benchmark: hubs are legitimate endpoints, and Adamic-Adar, resource allocation and IDF down-weight them as intermediates.

## Graph as of a cutoff

`G_T`: undirected weighted graph on eligible terms; edge weight `n_T(x, y)` = number of works with year < T that mention both x and y. Degree `deg_T(x)` = number of distinct neighbours of x in `G_T` (neighbours restricted to eligible terms). `N_T` = number of works with year < T that carry at least one non-stop MeSH descriptor.

## Labels

For a candidate pair {u, v} at cutoff T with `n_T(u, v) = 0`:
- positive if the number of works with year in [T, T+4] that mention both is **>= m = 2**;
- negative otherwise (0 or 1 co-mention in the window).

## Splits

| Split | Graph | Labels | Use |
|---|---|---|---|
| Train | works < 2010 | 2010..2014 | fit the model (70% of the T=2010 pairs, seeded split by pair) |
| Validation | works < 2010 | 2010..2014 | the other 30% of the T=2010 pairs: Platt calibration, abstention threshold, every tuning decision |
| Test | works < 2015 | 2015..2019 | reported numbers only; touched once per registered model |
| Robustness (optional) | works < 2010, model trained at T=2005 | 2010..2014 | only if time allows; cut first |

The validation split uses only the T=2010 period, so no label from 2015 onward is ever seen before the test. A cutoff-2012 validation was rejected because its label window (2012..2016) overlaps the test label window.

## Evaluation sets

- Natural set: all positives, plus negatives drawn uniformly without replacement from all unlinked eligible non-positive pairs, **100 negatives per positive** (capped at 500,000). Each sampled negative carries the weight `w = U_neg / n_neg_sampled`, where `U_neg` is the exact number of unlinked eligible non-positive pairs. Prevalence-dependent metrics (PR AUC, ECE, calibration bins, precision in the abstention curve) use these weights, so they are reported at the natural prevalence. ROC AUC is invariant to negative subsampling and is computed unweighted.
- Hard set ("swap" negatives): for each positive {u, v}, one endpoint chosen at random (seeded) is replaced by a term with the same degree decile in `G_T`, drawn uniformly, such that the new pair is unlinked, eligible and not positive. The hard set is positives vs swap negatives, reported separately (ROC AUC with CI). This neutralises preferential attachment by construction.
- Open discovery: up to **300 source terms** sampled (seeded) among the terms with at least one test positive. For each source u, every eligible term v unlinked to u is a candidate; candidates are ranked by score. Hit@10 = 1 if at least one positive is in the top 10; MRR = mean of 1 / rank of the first positive.

## Features (computed from `G_T` only)

For a pair {u, v}, with `C = N(u) ∩ N(v)` the common neighbours (the B terms of Swanson's A-B-C paths) and `idf(b) = ln(N_T / df_T(b))`:

| Name | Definition |
|---|---|
| cn | abs(C), the number of B paths |
| jaccard | abs(C) / abs(N(u) ∪ N(v)) |
| aa | sum over b in C of 1 / ln(deg(b)) |
| ra | sum over b in C of 1 / deg(b) |
| pa | deg(u) * deg(v) |
| wl_max | max over b in C of min(n(u,b)/df(u), n(v,b)/df(v)) * idf(b) (weakest link of the best path) |
| wl_sum | sum over b in C of the same quantity |
| support | sum over b in C of min(n(u,b), n(v,b)) (works behind the weakest edge of each path) |
| deg_min, deg_max | min and max of deg(u), deg(v) |

Model inputs: `log1p` of every feature except jaccard, then standardised with train mean and standard deviation.

## Model

- Logistic regression, L2 penalty lambda = 1e-4 on the weights (not the intercept), fitted by Newton/IRLS, deterministic. Train negatives are the uniform sample (100 per positive) without weights; the intercept shift this causes is corrected by calibration.
- Calibration: Platt scaling (2 parameters) fitted on the validation split with the natural-prevalence weights. Isotonic regression only if the validation split has more than 200 positives AND Platt's validation ECE exceeds 0.01; the choice is made on validation and recorded.
- Seed: 20261208 for every random draw (splits, sampling, bootstrap).

## Baselines (each scored on exactly the same pairs)

1. Preferential attachment alone (`pa`).
2. Common neighbours alone (`cn`).
3. Adamic-Adar alone (`aa`).
4. Vector similarity: cosine of the two terms' co-occurrence profiles, profile of x = vector over terms b of `n_T(x, b) * idf(b)` (TF-IDF over neighbours). This is the "vector similarity" comparator: two terms with similar contexts are close even if never co-mentioned.

Raw baseline scores are rank metrics only. For ECE, each baseline is also given a Platt calibration fitted on validation, so the comparison of calibration is fair.

## Metrics (all on test only)

- ROC AUC (Mann-Whitney, ties counted one half), PR AUC (average precision, weighted to natural prevalence), Hit@10 and MRR (open discovery), ECE with 15 adaptive (equal weighted mass) bins, reliability bins.
- AUC per degree bin: pairs grouped by quartiles of `deg_min` over the natural test set; ROC AUC within each bin for the model and every baseline.
- Uncertainty: 95% percentile bootstrap intervals with B = 1000 resamples of pairs, stratified by label (natural set, hard set), and B = 1000 resamples of source terms for Hit@10 and MRR. Paired differences (model minus baseline) get their own bootstrap interval on the same resamples.
- Ablations (each refitted on train, calibrated on validation, tested once): no path features (deg_min, deg_max only), no IDF (idf(b) = 1 in wl_max, wl_sum), no calibration (raw logistic output; ECE only).

## Per-hypothesis interval and abstention

- Interval: 90% percentile interval over **50 replicates**. Replicate r refits the model and its Platt calibration on a bootstrap resample of the train and validation pairs, and resamples the evidence of the pair: every edge count n incident to u or v is replaced by a Poisson(n) draw (the count of a bootstrap resample of the supporting works; an edge drawn to 0 disappears), degrees of u and v are recomputed from the resampled edges, intermediates' degrees are kept. This interval sees both model noise and evidence noise; it does not see corpus selection or MeSH indexing errors.
- Abstention: the system abstains on a pair when `hi - lo > w*`. The curve published on test: for thresholds w, coverage (weighted fraction of pairs retained) against weighted PR AUC and ROC AUC of the retained pairs. `w*` is chosen on validation as the threshold that maximises the weighted PR AUC of retained pairs subject to coverage >= 0.8.
- Intervals are computed on the natural test set when the run time allows; otherwise on all positives plus a seeded sample of 20,000 negatives (weights rescaled), and the report says which.

## Feature cross-check on Relate

The co-occurrence graph is loaded into a Relate 1.6.0 store following the data contract (`CO_OCCURS {n, first_year, years}`). For 200 test pairs sampled with the seed, `eval/queries/features.cypher` computes cn, aa and pa as of the cutoff by filtering `years`; the run asserts equality with the TypeScript features (aa to 1e-9 relative). Any mismatch fails the run.

## Reporting rules

- `npm run eval` reproduces everything and writes `eval/results/benchmark-T2015.json` (corpus definition, counts, every metric with its interval, per degree bin, ablations, calibration bins, abstention curve, command, git commit, run time) and `eval/results/REPORT.md`.
- Every number in the report comes from that JSON. Where we lose (for example to preferential attachment on the natural set) the report says it in plain words.
- If the model does not beat preferential attachment on test, new feature sets may be tried, but every attempt is tuned on validation only, scored on test once, and every attempt is reported, not only the best.

## Amendments

### A1, 2026-12-08, after the first full test run (results of that run are kept in the report)

The first run showed three problems; each fix below is written before its results are computed, and the pre-registered variant stays in the report next to it.

1. Interval centring. The raw replicate percentiles exclude the point estimate for about a third of the test pairs: resampling the supporting works can only remove distinct edges, never add them, so replicate degrees are biased downward. Fix: the reported interval is centred on the point estimate on the logit scale, `lo = sigmoid(logit(p) + logit(q05) - logit(q50))`, `hi = sigmoid(logit(p) + logit(q95) - logit(q50))`, where q are the replicate percentiles. The share of pairs whose raw interval excluded p is reported.
2. Abstention on the logit scale. With the absolute width `hi - lo`, the widest intervals are the highest probabilities, so the pre-registered rule abstains on the best candidates. Added rule: abstain when `logit(q95) - logit(q05) > w*_logit`, `w*_logit` chosen on validation by the same criterion (maximum retained weighted PR AUC with coverage >= 0.8). The bundle exported for the pipeline uses the logit rule if its retained validation PR AUC is at least that of the absolute rule, otherwise the absolute rule.
3. Post hoc feature set. On the hard set the vector baseline (cosine) beats the registered model. Added variant `full_cos` = registered features + cosine, fitted and calibrated exactly like the registered model. It was defined after seeing test results, so its test numbers are reported as post hoc and the registered model stays the headline. The exported model remains the registered one.
