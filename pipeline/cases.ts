// Case definitions for the Swanson replays. Literatures are retrieved from OpenAlex by
// title/abstract search restricted to PubMed-indexed works (a MEDLINE-like corpus, as Swanson
// used), then described by MeSH descriptors only.
import type { Seed } from "./terms.ts";

export type BridgeConcept = {
  /** Concept label as Swanson (or the cited source) names it. */
  label: string;
  /** MeSH descriptor names that express this concept (lower-cased match). */
  mesh: string[];
};

export type CaseDef = {
  id: string;
  /** Protocol v2: the method is chosen on the development case, then frozen for held-out. */
  role: "development" | "held-out";
  title: string;
  subtitle: string;
  a: Seed & { search: string };
  c: Seed & {
    search: string;
    /** If the C literature is too large, fetch a seeded random sample of this size. */
    sample?: number;
    /** MeSH descriptors close to C whose open-discovery rank is also reported (no folding). */
    aliases: string[];
  };
  cutoff_year: number;
  reveal_year: number;
  reveal_label: string;
  reveal_work: string; // OpenAlex id of the reveal work
  /** Swanson's bridges, used only to score the replay (never in the ranking). */
  bridges: BridgeConcept[];
  /** Secondary bridge concepts (mechanisms reported by later work, not named by Swanson). */
  secondary_bridges: BridgeConcept[];
  sources: string[];
};

export const CASES: CaseDef[] = [
  {
    id: "raynaud-fish-oil",
    role: "development",
    title: "Fish oil and Raynaud's disease",
    subtitle: "Swanson 1986: two literatures that never cited each other",
    a: {
      id: "mesh:D011928", name: "Raynaud Disease", alsoUis: [], titlePattern: /raynaud/i,
      search: "raynaud",
    },
    c: {
      id: "mesh:D005395", name: "Fish Oils", alsoUis: [], titlePattern: /\bfish[- ]?oils?\b/i,
      search: '"fish oil" OR "fish oils"',
      aliases: [
        "Eicosapentaenoic Acid",
        "Fatty Acids, Omega-3",
        "Dietary Fats, Unsaturated",
      ],
    },
    cutoff_year: 1985,
    reveal_year: 1989,
    reveal_label: "1989: DiGiacomo, Kremer and Shah, double-blind trial of fish-oil supplementation in Raynaud's phenomenon (Am J Med)",
    reveal_work: "W2087035995",
    bridges: [
      { label: "blood viscosity", mesh: ["blood viscosity"] },
      { label: "platelet aggregation / platelet function", mesh: ["platelet aggregation", "blood platelets", "platelet function tests", "platelet adhesiveness"] },
      { label: "vascular reactivity / vasoconstriction", mesh: ["vasoconstriction", "blood vessels", "vascular resistance"] },
    ],
    secondary_bridges: [
      { label: "prostaglandins / prostacyclin / thromboxane", mesh: ["prostaglandins", "epoprostenol", "thromboxanes", "thromboxane a2", "thromboxane b2", "6-ketoprostaglandin f1 alpha"] },
    ],
    sources: [
      "Swanson DR. Fish oil, Raynaud's syndrome, and undiscovered public knowledge. Perspect Biol Med 1986;30(1):7-18. doi:10.1353/pbm.1986.0087 (OpenAlex W2011726136; MeSH: Blood Platelets, Blood Vessels, Blood Viscosity, Vascular Diseases)",
      "DiGiacomo RA, Kremer JM, Shah DM. Fish-oil dietary supplementation in patients with Raynaud's phenomenon: a double-blind, controlled, prospective study. Am J Med 1989;86(2):158-164. doi:10.1016/0002-9343(89)90261-1 (OpenAlex W2087035995)",
    ],
  },
  {
    id: "migraine-magnesium",
    role: "held-out",
    title: "Magnesium and migraine",
    subtitle: "Swanson 1988: eleven neglected connections",
    a: {
      id: "mesh:D008881", name: "Migraine Disorders", alsoUis: [], titlePattern: /migrain/i,
      search: "migraine",
    },
    c: {
      id: "mesh:D008274", name: "Magnesium", alsoUis: [], titlePattern: /\bmagnesium\b/i,
      search: "magnesium",
      sample: 4000,
      aliases: [
        "Magnesium Deficiency",
        "Magnesium Sulfate",
      ],
    },
    cutoff_year: 1987,
    reveal_year: 1989,
    reveal_label: "1989: Ramadan et al. measure low brain magnesium in migraine (Headache); 1991: first prophylaxis trial (Facchinetti et al.)",
    reveal_work: "W2088650862",
    bridges: [
      { label: "type A personality / stress", mesh: ["type a personality", "stress, psychological", "personality"] },
      { label: "vascular tone and reactivity", mesh: ["vasoconstriction", "vasodilation", "vascular resistance", "muscle tonus", "muscle, smooth, vascular"] },
      { label: "calcium channel blockers", mesh: ["calcium channel blockers"] },
      { label: "spreading cortical depression", mesh: ["cortical spreading depression"] },
      { label: "epilepsy", mesh: ["epilepsy", "seizures"] },
      { label: "serotonin", mesh: ["serotonin"] },
      { label: "inflammation", mesh: ["inflammation"] },
      { label: "prostaglandins", mesh: ["prostaglandins", "epoprostenol"] },
      { label: "platelet aggregation / platelet activity", mesh: ["platelet aggregation", "blood platelets"] },
      { label: "brain hypoxia", mesh: ["hypoxia, brain", "hypoxia"] },
      { label: "substance P", mesh: ["substance p"] },
    ],
    secondary_bridges: [],
    sources: [
      "Swanson DR. Migraine and magnesium: eleven neglected connections. Perspect Biol Med 1988;31(4):526-557. doi:10.1353/pbm.1988.0009 (OpenAlex W2067096102)",
      "The eleven connections as listed by Pratt W, Yetisgen-Yildiz M. LitLinker: capturing connections across the biomedical literature. K-CAP 2003 (epilepsy, calcium antagonists, serotonin, prostaglandins, platelet aggregation, inflammation, substance P, brain hypoxia, vascular tone and reactivity, spreading cortical depression, personality / stress)",
      "Ramadan NM, Halvorson H, Vande-Linde A, et al. Low brain magnesium in migraine. Headache 1989;29(9):590-593. doi:10.1111/j.1526-4610.1989.hed2909590.x (OpenAlex W2088650862)",
      "Facchinetti F, Sances G, Borella P, et al. Magnesium prophylaxis of menstrual migraine. Headache 1991;31(5):298-301. doi:10.1111/j.1526-4610.1991.hed3105298.x (OpenAlex W2162950555)",
    ],
  },
];

export function getCase(id: string): CaseDef {
  const c = CASES.find((x) => x.id === id);
  if (!c) throw new Error(`unknown case ${id}; known: ${CASES.map((x) => x.id).join(", ")}`);
  return c;
}

/** Retrieval settings shared by all cases (protocol v2, fixed before any v2 result). */
export const RETRIEVAL = {
  /** Every literature filter is restricted to PubMed-indexed works. */
  baseFilter: "indexed_in:pubmed",
  /** Number of B terms whose complete literature is fetched for open discovery. */
  expandTopB: 20,
  /** A B literature larger than this (pre-cutoff) is skipped, not sampled. */
  bMaxWorks: 4000,
  bSelect: "id,title,publication_year,doi,mesh,abstract_inverted_index",
  /** Unmerged title phrases are kept when at least this many works of the case mention them. */
  titleMinDf: 5,
  /** Background: seeded sample of PubMed-indexed works from 1960 to each case's cutoff. */
  background: { sample: 10000, seed: 42, fromYear: 1960 },
  seed: 42,
  /** Cap on the full-B-literature step across all cases (USD). */
  bStepCapUsd: 0.40,
};

/**
 * Ranking settings shared by all cases (fixed before looking at results). The support
 * thresholds live as literals in queries/*.cypher and as constants in discovery.ts.
 */
export const RANKING = {
  /** A term in more than this share of background works is a hub and is never a B or C. */
  hubShare: 0.02,
  /** B terms considered when choosing which literatures to expand (n_ab >= this). */
  expandMinAB: 2,
  /** Years ranked: cutoff - yearsBack .. cutoff. */
  yearsBack: 4,
  pathsPerCandidate: 10,
  evidencePerEdge: 12,
};
