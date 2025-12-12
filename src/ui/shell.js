/*
  App shell layout (top bar + route content).

  We keep the shell HTML in one place so the different views can focus on
  their own UI and actions.
*/

import { getRoute } from "../router.js";

/**
 * @param {{tournamentName:string, nowClock:string, route:string, readOnly:boolean, prizesAvailable:boolean}} model
 * @returns {string}
 */
export function renderShell(model) {
  const route = getRoute();
  const displayCurrent = route === "/display" ? ' aria-current="page"' : "";
  const adminCurrent = route === "/admin" ? ' aria-current="page"' : "";
  const payoutsCurrent = route === "/payouts" ? ' aria-current="page"' : "";

  // When in read-only mode, we still show the Admin link but label it clearly.
  // (Many organizers mirror the display to a TV; read-only reduces risk.)
  const roTag = model.readOnly ? ' <span class="badge warn">Read-only</span>' : "";
  const payoutsLink = model.prizesAvailable
    ? `<a class="pill"${payoutsCurrent} href="#/payouts">Payouts</a>`
    : "";

  return `
    <div class="shell">
      <header class="topbar">
        <div class="brand">
          <div id="top_title" class="brand-title">${escapeHtml(model.tournamentName || "MTT Clock")}${roTag}</div>
          <div class="brand-sub">Local time: <span id="top_clock" class="kbd">${escapeHtml(model.nowClock)}</span></div>
        </div>
        <nav class="nav" aria-label="Primary navigation">
          <a class="pill"${displayCurrent} href="#/display">Display</a>
          <a class="pill"${adminCurrent} href="#/admin">Admin</a>
          ${payoutsLink}
        </nav>
      </header>
      <main class="content" id="route_root"></main>
    </div>
  `;
}

/**
 * @param {string} s
 * @returns {string}
 */
function escapeHtml(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

