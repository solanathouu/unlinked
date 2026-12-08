import { test } from "node:test";
import assert from "node:assert/strict";
import { bestSentence, encodeSpans, reconstructAbstract, splitSentences, termMatcher } from "./sentences.ts";

const seeds = [{ id: "mesh:D011928", name: "Raynaud Disease", alsoUis: [], titlePattern: /raynaud/i }];

test("reconstructAbstract rebuilds word order from the inverted index", () => {
  assert.equal(reconstructAbstract({ "Blood": [0], "viscosity": [1], "rises.": [2] }), "Blood viscosity rises.");
  assert.equal(reconstructAbstract(null), null);
  assert.equal(reconstructAbstract({}), null);
});

test("splitSentences splits on sentence ends only", () => {
  assert.deepEqual(splitSentences("Blood viscosity was high (p < 0.05). In Raynaud's phenomenon, e.g. cold, it rose. 2 cases."),
    ["Blood viscosity was high (p < 0.05).", "In Raynaud's phenomenon, e.g. cold, it rose.", "2 cases."]);
});

test("termMatcher matches seeds by pattern and MeSH names by lemmatized phrase", () => {
  const visc = termMatcher({ id: "mesh:D001809", name: "Blood Viscosity" }, seeds);
  assert.deepEqual(visc("Whole blood viscosities were measured."), [6, 23]);
  assert.equal(visc("Viscosity of blood"), null);
  const ray = termMatcher({ id: "mesh:D011928", name: "Raynaud Disease" }, seeds);
  assert.deepEqual(ray("Patients with Raynaud's phenomenon"), [14, 21]);
  const plat = termMatcher({ id: "title:platelet aggregation", name: "platelet aggregation" }, seeds);
  assert.deepEqual(plat("ADP-induced platelet aggregation fell."), [12, 32]);
});

test("bestSentence prefers both terms of an edge, gives offsets in the sentence", () => {
  const matchers = new Map([
    ["mesh:D011928", termMatcher({ id: "mesh:D011928", name: "Raynaud Disease" }, seeds)],
    ["mesh:D001809", termMatcher({ id: "mesh:D001809", name: "Blood Viscosity" }, seeds)],
  ]);
  const abs = "Blood viscosity was measured in 20 subjects. Patients with Raynaud's disease had higher blood viscosity than controls. Raynaud attacks were frequent.";
  const r = bestSentence(abs, [["mesh:D011928", "mesh:D001809"]], matchers)!;
  assert.equal(r.sentence, "Patients with Raynaud's disease had higher blood viscosity than controls.");
  assert.deepEqual(encodeSpans(r.spans), ["14:21:mesh:D011928", "43:58:mesh:D001809"]);
  assert.equal(r.sentence.slice(43, 58), "blood viscosity");
  // One term only: the earliest sentence that mentions it.
  const one = bestSentence("Nothing here. Blood viscosity rose. Blood viscosity fell.", [["mesh:D011928", "mesh:D001809"]], matchers)!;
  assert.equal(one.sentence, "Blood viscosity rose.");
  assert.equal(bestSentence("No match at all.", [["mesh:D011928", "mesh:D001809"]], matchers), null);
  assert.equal(bestSentence(null, [["mesh:D011928", "mesh:D001809"]], matchers), null);
});
