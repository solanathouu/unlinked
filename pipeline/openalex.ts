// OpenAlex client: paging (cursor or seeded sample), on-disk cache, cost counter, retry.
// The API key never appears in logs or cache files: cache keys and log lines use the
// query parameters without `api_key`.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type OAMesh = {
  descriptor_ui: string;
  descriptor_name: string;
  qualifier_ui: string | null;
  qualifier_name: string | null;
  is_major_topic: boolean;
};

export type OAWork = {
  id: string; // full URL form, e.g. https://openalex.org/W123
  title: string | null;
  publication_year: number;
  doi: string | null;
  mesh?: OAMesh[];
  abstract_inverted_index?: Record<string, number[]> | null;
};

export type ClientStats = { calls: number; cacheHits: number; costUsd: number };

export type FetchOptions = {
  select?: string;
  /** Seeded random sample of this many works (OpenAlex `sample`, max 10000). */
  sample?: number;
  seed?: number;
};

const BASE = "https://api.openalex.org/works";
const USER_AGENT = "unlinked-pipeline/0.1 (+https://github.com/solanathouu/unlinked)";
export const DEFAULT_SELECT = "id,title,publication_year,doi,mesh,abstract_inverted_index";

function isSearch(params: Record<string, string>): boolean {
  return /\.search/.test(params.filter ?? "") || "search" in params;
}

export class OpenAlexClient {
  cacheDir: string;
  apiKey: string | undefined;
  stats: ClientStats = { calls: 0, cacheHits: 0, costUsd: 0 };
  /** Key balance reported by the last live response (x-ratelimit-remaining-usd), if any. */
  remainingUsd: number | null = null;
  log: (line: string) => void;

  constructor(opts: { cacheDir: string; apiKey?: string; log?: (line: string) => void }) {
    this.cacheDir = opts.cacheDir;
    this.apiKey = opts.apiKey;
    this.log = opts.log ?? (() => {});
    mkdirSync(this.cacheDir, { recursive: true });
  }

  cacheFile(params: Record<string, string>): string {
    const sorted = Object.fromEntries(Object.entries(params).sort(([a], [b]) => a.localeCompare(b)));
    const hash = createHash("sha256").update(JSON.stringify(sorted)).digest("hex").slice(0, 32);
    return join(this.cacheDir, `${hash}.json`);
  }

  isCached(params: Record<string, string>): boolean {
    return existsSync(this.cacheFile(params));
  }

  /** One page of /works. Cached by parameters (key excluded). */
  async page(params: Record<string, string>): Promise<any> {
    const sorted = Object.fromEntries(Object.entries(params).sort(([a], [b]) => a.localeCompare(b)));
    const file = this.cacheFile(params);
    if (existsSync(file)) {
      this.stats.cacheHits++;
      return JSON.parse(readFileSync(file, "utf8")).body;
    }
    if (!this.apiKey) throw new Error("OPENALEX_API_KEY missing and response not cached: " + JSON.stringify(sorted));
    const url = new URL(BASE);
    for (const [k, v] of Object.entries(sorted)) url.searchParams.set(k, v);
    url.searchParams.set("api_key", this.apiKey);
    let wait = 1000;
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
      this.stats.calls++;
      const header = res.headers.get("x-ratelimit-cost-usd");
      const rem = res.headers.get("x-ratelimit-remaining-usd");
      if (rem !== null) this.remainingUsd = Number(rem);
      // Billed cost from the header; a refused call (429) without the header is not billed.
      this.stats.costUsd += header !== null ? Number(header) : !res.ok ? 0 : isSearch(params) ? 0.001 : 0.0001;
      if (res.ok) {
        const body = await res.json();
        writeFileSync(file, JSON.stringify({ params: sorted, fetched_at: new Date().toISOString(), body }));
        return body;
      }
      if ((res.status === 429 || res.status >= 500) && attempt < 5) {
        this.log(`openalex ${res.status}, retry in ${wait} ms`);
        await new Promise((r) => setTimeout(r, wait));
        wait *= 2;
        continue;
      }
      const text = (await res.text()).slice(0, 300);
      throw new Error(`OpenAlex ${res.status} for ${JSON.stringify(sorted)}: ${text}`);
    }
  }

  /** Live key balance via one uncached list call ($0.0001). */
  async liveRemainingUsd(): Promise<number | null> {
    if (!this.apiKey) return null;
    const url = new URL(BASE);
    url.searchParams.set("filter", "publication_year:1985");
    url.searchParams.set("per-page", "1");
    url.searchParams.set("select", "id");
    url.searchParams.set("api_key", this.apiKey);
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
    this.stats.calls++;
    this.stats.costUsd += Number(res.headers.get("x-ratelimit-cost-usd") ?? 0);
    const rem = res.headers.get("x-ratelimit-remaining-usd");
    this.remainingUsd = rem === null ? null : Number(rem);
    return this.remainingUsd;
  }

  async count(filter: string): Promise<number> {
    const body = await this.page({ filter, "per-page": "1", select: "id" });
    return body.meta.count as number;
  }

  /** All works matching `filter` (cursor paging), or a seeded sample of them. */
  async fetchAll(filter: string, opts: FetchOptions = {}): Promise<OAWork[]> {
    const select = opts.select ?? DEFAULT_SELECT;
    const out: OAWork[] = [];
    if (opts.sample !== undefined) {
      const perPage = 200;
      const pages = Math.ceil(opts.sample / perPage);
      for (let p = 1; p <= pages; p++) {
        const body = await this.page({
          filter, select, sample: String(opts.sample), seed: String(opts.seed ?? 42),
          "per-page": String(perPage), page: String(p),
        });
        out.push(...body.results);
        if (body.results.length < perPage) break;
      }
      return out;
    }
    let cursor: string | null = "*";
    while (cursor) {
      const body = await this.page({ filter, select, "per-page": "200", cursor });
      out.push(...body.results);
      cursor = body.results.length > 0 ? body.meta.next_cursor : null;
    }
    return out;
  }
}

/** Short OpenAlex id (`W123`) from the URL form. */
export function shortId(id: string): string {
  return id.replace("https://openalex.org/", "");
}

export function hasAbstract(w: OAWork): boolean {
  return !!w.abstract_inverted_index && Object.keys(w.abstract_inverted_index).length > 0;
}
