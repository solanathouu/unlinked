import { test } from "node:test";
import assert from "node:assert/strict";
import { forecastPrevalence, shiftProb, forecastCutoffs } from "./prior-shift.ts";

test("log-linear forecast and Saerens shift", () => {
  const pts = [{ t: 2000, prevalence: 4e-3 }, { t: 2005, prevalence: 2e-3 }, { t: 2010, prevalence: 1e-3 }];
  assert.ok(Math.abs(forecastPrevalence(pts, 2015) - 5e-4) < 1e-12);
  assert.equal(shiftProb(0.3, 0.1, 0.1), 0.3);
  const q = shiftProb(0.5, 0.5, 0.2);
  assert.ok(Math.abs(q - 0.2) < 1e-12);
  assert.deepEqual(forecastCutoffs(2015), [2000, 2005, 2010]);
  assert.deepEqual(forecastCutoffs(2010), [2000, 2005]);
});
