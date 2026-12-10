// The recorded examples in the order the page shows them, with the line above each: the measured domain
// (medicine) first, then the same method outside it; any other recorded run after those. Shared by the page
// (web/src/ask.ts) and the build, which prints the buttons into index.html so they are on screen at once.
export const EXAMPLES: Record<string, string> = {
  "fish-oil-raynaud-1985": "Medicine, as of 1985: the two literatures had never met; Swanson linked them in 1986",
  "magnesium-migraine-1987": "Medicine, held out: Swanson's second case, as of 1987; he linked them in 1988",
  "data-center-heat": "Outside medicine, not measured: here the two fields already meet, and the answer says so",
};
export const exampleRank = (slug: string) => { const i = Object.keys(EXAMPLES).indexOf(slug); return i < 0 ? 99 : i; };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** One example: its line and its button (the button carries the question). */
export const exampleHtml = (slug: string, question: string) =>
  `<div class="ex">${EXAMPLES[slug] ? `<small>${esc(EXAMPLES[slug])}</small>` : ""}<button type="button" data-q="${esc(question)}">${esc(question)}</button></div>`;
