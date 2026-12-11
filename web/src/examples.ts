// The recorded examples in the order the page shows them, with the line above each: Swanson's case first, the
// same question across three literatures, Swanson's held-out case, then the method outside medicine; any other
// recorded run after those. Shared by the page (web/src/word/page.ts) and the build, which prints the buttons into
// index.html so they are on screen at once.
export const EXAMPLES: Record<string, string> = {
  "fish-oil-raynaud-1985": "Medicine, as of 1985: the two literatures had never met; Swanson linked them in 1986",
  "fish-oil-raynaud-migraine-1985": "Three literatures at once, as of 1985: the concepts all three of them meet",
  "magnesium-migraine-1987": "Medicine, held out: Swanson's second case, as of 1987; he linked them in 1988",
  "microplastics-soil-fertility": "Outside medicine, today, not measured: two fields that rarely meet, read from OpenAlex keywords",
};
export const exampleRank = (slug: string) => { const i = Object.keys(EXAMPLES).indexOf(slug); return i < 0 ? 99 : i; };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** One example: a button that carries the question, with its line under it. */
export const exampleHtml = (slug: string, question: string) =>
  `<li><button type="button" data-q="${esc(question)}"><span class="eq">${esc(question)}</span>${EXAMPLES[slug] ? `<span class="el">${esc(EXAMPLES[slug])}</span>` : ""}</button></li>`;
