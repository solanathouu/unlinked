// Protocol amendment A5: era-matched model for the Swanson cases (literature 1966..1985).
import { FEATURE_SETS } from "../core/features.ts";
import { makeRng } from "../core/rng.ts";
import type { ModelBundle } from "../core/confidence.ts";
import type { Corpus } from "./corpus.ts";
import { sliceAt } from "./corpus.ts";
import { naturalSet, splitByPair, subset } from "./sets.ts";
import { rawMatrix, rowsOf, designMatrix, fitCalibrated } from "./models.ts";
import { fitReplicates, abstentionSample, intervalsFor, chooseThreshold } from "./abstention.ts";
import { forecastCutoffs, forecastPrevalence, prevalenceAt } from "./prior-shift.ts";

const SEED = 20261208;
const T_EXPORT = 1980;
const FORECAST_CUTOFF = 1985;

export function buildEraBundle(corpus: Corpus, log: (s: string) => void) {
  const train = sliceAt(corpus, T_EXPORT);
  const rng = makeRng(SEED);
  const nat = naturalSet(train, rng);
  const [trIdx, vaIdx] = splitByPair(nat.set, rng);
  const setTr = subset(nat.set, trIdx);
  const setVa = subset(nat.set, vaIdx);
  const rawAll = rawMatrix(train.g, nat.set);
  const rawTr = rowsOf(rawAll, trIdx);
  const rawVa = rowsOf(rawAll, vaIdx);
  const cols = FEATURE_SETS.full;
  const fit = fitCalibrated(cols, rawTr, setTr.y, rawVa, setVa.y, setVa.w);
  const replicates = fitReplicates(cols, designMatrix(rawTr, cols), setTr, designMatrix(rawVa, cols), setVa, fit.model.lr, 50, makeRng(SEED + 8));
  const trainPrevalence = train.positives.length / (train.positives.length + train.uNeg);
  const base: ModelBundle = {
    name: "unlinked-logreg-era",
    version: "1",
    trained_on: `vascular corpus 1966..1985 (platelets, antiplatelet therapy, fatty acids, nitric oxide and endothelin), graph < ${T_EXPORT}, labels ${T_EXPORT}..${T_EXPORT + 4}`,
    calibration: fit.calibration,
    main: fit.model,
    replicates,
    level: 0.9,
    abstain_scale: "logit",
    abstain_width: Infinity,
  };
  const valSample = abstentionSample(setVa, makeRng(SEED + 9), 20_000);
  const valInt = intervalsFor(train.g, valSample.set, base, SEED);
  const { curve, chosen } = chooseThreshold(valInt.p, valInt.widthLogit, valSample.set);
  const points = forecastCutoffs(FORECAST_CUTOFF, 1970).map((t) => ({ t, prevalence: prevalenceAt(corpus, t) }));
  const forecast = forecastPrevalence(points, FORECAST_CUTOFF);
  const bundle: ModelBundle = {
    ...base,
    abstain_width: chosen.width_threshold,
    train_prevalence: trainPrevalence,
    forecast_points: points,
    forecast_cutoff: FORECAST_CUTOFF,
    forecast_prevalence: forecast,
  };
  log(`era bundle: ${train.positives.length} positives at ${T_EXPORT}, abstain logit width ${chosen.width_threshold.toFixed(2)}, forecast prevalence ${forecast.toExponential(2)} for ${FORECAST_CUTOFF}`);
  return {
    bundle,
    info: {
      train_cutoff: T_EXPORT,
      graph_years: `1966..${T_EXPORT - 1}`,
      label_years: `${T_EXPORT}..${T_EXPORT + 4}`,
      eligible_terms: train.eligibleList.length,
      positives: train.positives.length,
      train_prevalence: trainPrevalence,
      train_rows: setTr.y.length,
      validation_rows: setVa.y.length,
      calibration: fit.calibration,
      validation_ece_platt: fit.val_ece_platt,
      coefficients_standardised: Object.fromEntries(cols.map((c, k) => [c, fit.model.lr.coef[k]])),
      abstention: { validation_sample: valSample.note, chosen_on_validation: chosen, validation_curve: curve },
      forecast_points: points,
      forecast_cutoff: FORECAST_CUTOFF,
      forecast_prevalence: forecast,
    },
  };
}
