// Link, the mascot: a chain link with a face, drawn in SVG and animated in CSS (mascots.css). One prop per agent
// (two literatures, a stack of works, a magnifier, a pencil, a ticked sign); when the bridge is found, a second
// link hooks onto it: the missing link. The signal blue appears only at that moment, as on the page.
import type { AgentName } from "../agent/events.ts";

export type MState = AgentName | "idle" | "found";

const face = (x: number, y: number, gap = 7) =>
  `<g class="face"><g class="eyes"><ellipse class="eye" cx="${x - gap}" cy="${y}" rx="2.6" ry="3.6"/><ellipse class="eye" cx="${x + gap}" cy="${y}" rx="2.6" ry="3.6"/></g><path class="mouth" d="M${x - 3.5} ${y + 8} q3.5 3 7 0"/></g>`;
const legs = (x: number, top: number) => `<g class="legs"><path class="leg l" d="M${x - 8} ${top}v12h-4"/><path class="leg r" d="M${x + 8} ${top}v12h4"/></g>`;

/** Link: a chain link standing up, its face in the hole. Props per state live in the same SVG and are shown by CSS. */
const sheet = (x: number, y: number, c: string) => `<g class="sheet ${c}"><rect x="${x}" y="${y}" width="22" height="16" rx="2"/><path class="txt" d="M${x + 5} ${y + 6}h12M${x + 5} ${y + 10.5}h8"/></g>`;
function link() {
  return `<svg class="m m-link" viewBox="0 0 120 120" aria-hidden="true">
    <ellipse class="shadow" cx="60" cy="110" rx="22" ry="3"/>
    <g class="body">
      <g class="prop p-found back"><rect class="ring2" x="70" y="46" width="46" height="24" rx="12"/></g>
      <g class="arms"><path class="arm l" d="M39 62l-11 9"/><path class="arm r" d="M81 62l11 9"/></g>
      ${legs(60, 94)}
      <rect class="ring" x="38" y="22" width="44" height="72" rx="22"/>
      ${face(60, 52, 6.5)}
      <g class="prop p-found front"><path class="ring2" d="M76 70h12"/></g>
      <g class="prop p-planner"><circle class="lit a" cx="22" cy="72" r="9"/><circle class="lit b" cx="98" cy="72" r="9"/></g>
      <g class="prop p-researcher">${sheet(78, 72, "s1")}${sheet(80, 62, "s2")}${sheet(78, 52, "s3")}</g>
      <g class="prop p-analyst"><path class="handle" d="M80 66l12 10"/><circle class="lens" cx="66.5" cy="52" r="10"/><ellipse class="eye big" cx="66.5" cy="52" rx="4" ry="5.4"/></g>
      <g class="prop p-writer"><g class="pencil"><path d="M90 74l14-26"/><path class="tip" d="M90 74l-1.5 7 5-5"/></g><path class="ink-line" d="M64 108c8-5 14 5 22 0s14 5 22 0"/></g>
      <g class="prop p-critic"><g class="card"><path class="stick" d="M96 74V40"/><rect class="sign" x="84" y="20" width="26" height="22" rx="4"/><path class="tick" d="M90 31l5 5 9-9"/></g></g>
    </g>
  </svg>`;
}

/** Link, as an element: set data-state ("idle", an agent's name, or "found") to animate it. */
export function mascot(): HTMLElement {
  const el = document.createElement("span");
  el.className = "mascot k-one";
  el.dataset.state = "idle";
  el.innerHTML = link();
  return el;
}
