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
  {
    id: "somatomedin-arginine",
    role: "held-out",
    title: "Arginine and somatomedin C",
    subtitle: "Swanson 1990: implicit connections between mutually isolated literatures",
    a: {
      id: "mesh:D007334", name: "Insulin-Like Growth Factor I", alsoUis: [],
      titlePattern: /somatomedin|insulin-like growth factor[- ]?(i|1)\b|\bigf-?(i|1)\b/i,
      search: 'somatomedin OR "insulin-like growth factor I" OR "IGF-I"',
    },
    c: {
      id: "mesh:D001120", name: "Arginine", alsoUis: [], titlePattern: /\barginine\b/i,
      search: "arginine",
      sample: 4000,
      aliases: [],
    },
    cutoff_year: 1989,
    reveal_year: 1990,
    reveal_label: "1990: Swanson publishes the arginine / somatomedin C hypothesis (Perspect Biol Med)",
    reveal_work: "W2138548161",
    // Published intermediates: growth hormone and wound healing, as named by Garfield's account of
    // Swanson's analysis ("growth hormones, wound healing, and other intermediate topics"). The
    // list is partial ("other intermediate topics" are not named), so recall is over these two.
    bridges: [
      { label: "growth hormone", mesh: ["growth hormone"] },
      { label: "wound healing", mesh: ["wound healing"] },
    ],
    secondary_bridges: [],
    sources: [
      "Swanson DR. Somatomedin C and arginine: implicit connections between mutually isolated literatures. Perspect Biol Med 1990;33(2):157-186. doi:10.1353/pbm.1990.0031 (OpenAlex W2138548161, PMID 2406696)",
      "Garfield E. Linking literatures: an intriguing use of the citation index. Current Contents, 23 May 1994 (clarivate.com essay): the two literatures 'deal individually with growth hormones, wound healing, and other intermediate topics'",
    ],
  },
  {
    id: "alzheimer-estrogen",
    role: "held-out",
    title: "Estrogen and Alzheimer's disease",
    subtitle: "Smalheiser and Swanson 1996: an informatics approach with Arrowsmith",
    a: {
      id: "mesh:D000544", name: "Alzheimer Disease", alsoUis: [], titlePattern: /alzheimer/i,
      search: "alzheimer",
    },
    c: {
      id: "mesh:D004967", name: "Estrogens", alsoUis: [], titlePattern: /\b(o?estrogens?|estradiol)\b/i,
      search: "estrogen OR estrogens OR oestrogen OR estradiol",
      sample: 4000,
      aliases: ["Estradiol"],
    },
    cutoff_year: 1995,
    reveal_year: 1996,
    reveal_label: "1996: Smalheiser and Swanson link estrogen to Alzheimer's disease with Arrowsmith (Neurology)",
    reveal_work: "W2089177530",
    // Published intermediate named in the abstract: "estrogen's antioxidant activity" (the other
    // links are not listed there), so recall is over this one concept.
    bridges: [
      { label: "antioxidant activity", mesh: ["antioxidants"] },
    ],
    secondary_bridges: [],
    sources: [
      "Smalheiser NR, Swanson DR. Linking estrogen to Alzheimer's disease: an informatics approach. Neurology 1996;47(3):809-810. doi:10.1212/wnl.47.3.809 (OpenAlex W2089177530); abstract: 'Several links appear particularly promising (e.g., estrogen's antioxidant activity)'",
    ],
  },
];

/**
 * Candidate held-out cases dropped because their published B list could not be verified from a
 * citable source reachable here (protocol v2): indomethacin / Alzheimer's disease (Smalheiser and
 * Swanson, Neurology 1996;46:583; publisher page refused, abstract names no link), calcium-
 * independent phospholipase A2 / schizophrenia (Smalheiser and Swanson, Arch Gen Psychiatry
 * 1998;55:752; no abstract).
 */
export const DROPPED_CASES = ["indomethacin-alzheimer", "ipla2-schizophrenia"];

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
  /** v2d (protocol amendment): a term in the top 1% of the background vocabulary by df is generic. */
  genericTopShare: 0.01,
  /** B terms considered when choosing which literatures to expand (n_ab >= this). */
  expandMinAB: 2,
  /** Years ranked: cutoff - yearsBack .. cutoff. */
  yearsBack: 4,
  pathsPerCandidate: 10,
  evidencePerEdge: 12,
};
