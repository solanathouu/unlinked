// Benchmark corpus fetch (cached in data/raw/, gitignored) through the pipeline's OpenAlex client.
import { existsSync } from "node:fs";
import { OpenAlexClient } from "../pipeline/openalex.ts";
import { workTermIds } from "../pipeline/terms.ts";
import type { BenchWork } from "./corpus.ts";

export interface Domain {
  id: string;
  label: string;
  topics: Array<[string, string]>;
  years?: [number, number]; // default YEARS
}

export const TOPICS: Array<[string, string]> = [
  ["T10498", "Migraine and Headache Studies"],
  ["T12193", "Trigeminal Neuralgia and Treatments"],
  ["T11274", "Botulinum Toxin and Related Neurological Disorders"],
  ["T12569", "Restless Legs Syndrome Research"],
  ["T10954", "Peripheral Nerve Disorders"],
  ["T11735", "Peripheral Neuropathies and Disorders"],
];
export const YEARS: [number, number] = [1995, 2019];
export const domainFilter = (topics: Array<[string, string]>, years: [number, number] = YEARS): string =>
  `publication_year:${years[0]}-${years[1]},has_pmid:true,primary_topic.id:${topics.map((t) => t[0]).join("|")}`;
export const FILTER = domainFilter(TOPICS);
export const HEADACHE: Domain = { id: "headache", label: "headache, pain and peripheral nerve", topics: TOPICS };
// protocol amendment A3
export const VASCULAR: Domain = {
  id: "vascular",
  label: "platelets, antiplatelet therapy, fatty acids, nitric oxide and endothelin",
  topics: [
    ["T10746", "Platelet Disorders and Treatments"],
    ["T11064", "Antiplatelet Therapy and Cardiovascular Diseases"],
    ["T10387", "Fatty Acid Research and Health"],
    ["T10155", "Nitric Oxide and Endothelin Effects"],
  ],
};
export const SELECT = "id,publication_year,mesh";
export const CACHE_DIR = "data/raw/eval-openalex";

export interface LoadedCorpus {
  works: BenchWork[];
  names: Map<string, string>;
  fetched: number;
  withMesh: number;
  metaCount: number;
  openalex: { calls: number; cache_hits: number; cost_usd: number };
}

export async function loadBenchmarkWorks(log: (s: string) => void, domain: Domain = HEADACHE): Promise<LoadedCorpus> {
  const filter = domainFilter(domain.topics, domain.years);
  if (existsSync(".env")) process.loadEnvFile(".env");
  const client = new OpenAlexClient({ cacheDir: CACHE_DIR, apiKey: process.env.OPENALEX_API_KEY, log });
  const metaCount = await client.count(filter);
  log(`corpus filter matches ${metaCount} works; fetching (cached pages are reused)`);
  const raw = await client.fetchAll(filter, { select: SELECT });
  const names = new Map<string, string>();
  const works: BenchWork[] = [];
  let withMesh = 0;
  for (const w of raw) {
    if (w.mesh && w.mesh.length > 0) withMesh++;
    works.push({ year: w.publication_year, terms: workTermIds({ title: null, mesh: w.mesh }, [], names) });
  }
  const s = client.stats;
  log(`openalex: ${s.calls} calls, ${s.cacheHits} cache hits, $${s.costUsd.toFixed(4)}`);
  return {
    works,
    names,
    fetched: raw.length,
    withMesh,
    metaCount,
    openalex: { calls: s.calls, cache_hits: s.cacheHits, cost_usd: s.costUsd },
  };
}

// protocol amendment A5: era-matched corpus (MEDLINE era up to 1985), with its pre-declared extension
export const VASCULAR_ERA: Domain = { ...VASCULAR, id: "vascular-1966-1985", years: [1966, 1985] };
export const VASCULAR_ERA_EXTENDED: Domain = {
  id: "vascular-extended-1966-1985",
  label: `${VASCULAR.label}, coagulation and thrombosis, lipoproteins, peripheral artery disease`,
  years: [1966, 1985],
  topics: [
    ...VASCULAR.topics,
    ["T10881", "Blood Coagulation and Thrombosis Mechanisms"],
    ["T10394", "Lipoproteins and Cardiovascular Health"],
    ["T10926", "Peripheral Artery Disease Management"],
  ],
};
