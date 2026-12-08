// OpenAlex work shape and pure helpers. Browser-safe (no node: imports).

export type OAMesh = {
  descriptor_ui: string;
  descriptor_name: string;
  qualifier_ui: string | null;
  qualifier_name: string | null;
  is_major_topic: boolean;
};

/** OpenAlex keyword (classifier-assigned today; used only when the cutoff is the current year). */
export type OAKeyword = { id: string; display_name: string; score?: number };

export type OAWork = {
  id: string; // full URL form, e.g. https://openalex.org/W123
  title: string | null;
  publication_year: number;
  doi: string | null;
  mesh?: OAMesh[];
  keywords?: OAKeyword[];
  abstract_inverted_index?: Record<string, number[]> | null;
};

/** Short OpenAlex id (`W123`) from the URL form. */
export function shortId(id: string): string {
  return id.replace("https://openalex.org/", "");
}

export function hasAbstract(w: OAWork): boolean {
  return !!w.abstract_inverted_index && Object.keys(w.abstract_inverted_index).length > 0;
}
