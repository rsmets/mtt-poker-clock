/*
  Payouts view (visible when registration is closed and prizes enabled).

  Requirements:
  - Display ITM payouts clearly (for projector/TV or for staff to reference).
*/

import { formatChips } from "../utils/format.js";

/**
 * @param {{state:any}} model
 * @returns {string}
 */
export function renderPayoutsView(model) {
  const { state } = model;
  const t = state.tournament;
  const p = state.prizes;

  const regClosed = Boolean(t.registration_closed_at);
  if (!regClosed) {
    return `
      <section class="card">
        <h2 class="card-title">Payouts</h2>
        <div class="warn-text">Registration must be closed before payouts can be configured or shown.</div>
      </section>
    `;
  }

  if (!p.enabled) {
    return `
      <section class="card">
        <h2 class="card-title">Payouts</h2>
        <div class="muted">Prizes are currently disabled. Enable them in the Admin view.</div>
      </section>
    `;
  }

  const rows = Array.isArray(p.payouts) ? p.payouts : [];
  const { totalPayout, warnings } = computePayoutStats(rows, {
    itmPlaces: Number(p.itm_places || 0),
    totalEntrances: Number(state.entrants.total_entrances || 0)
  });

  return `
    <section class="card">
      <div class="row-between">
        <h2 class="card-title" style="margin:0;">Payouts</h2>
        <div class="row">
          <span class="badge">ITM places: ${escapeHtml(String(p.itm_places || 0))}</span>
          <span class="badge ok">Total payout: ${escapeHtml(formatChips(totalPayout))}</span>
        </div>
      </div>

      ${
        warnings.length
          ? `<div class="hr"></div>
             <div class="warn-text small"><b>Warnings</b>: ${escapeHtml(warnings.join(" • "))}</div>`
          : ""
      }

      <div class="hr"></div>
      <table class="table" aria-label="Payout table">
        <thead>
          <tr>
            <th>Place(s)</th>
            <th>Amount (each)</th>
            <th>Total for row</th>
          </tr>
        </thead>
        <tbody>
          ${
            rows.length
              ? rows
                  .map((r) => {
                    const start = Number(r.place_start || 0);
                    const end = Math.max(start, Number(r.place_end || 0));
                    const amt = Number(r.amount || 0);
                    const count = Math.max(0, end - start + 1);
                    const rowTotal = count * amt;
                    const placeLabel = start === end ? `#${start}` : `#${start}–#${end}`;
                    return `
                      <tr>
                        <td>${escapeHtml(placeLabel)}</td>
                        <td>${escapeHtml(formatChips(amt))}</td>
                        <td>${escapeHtml(formatChips(rowTotal))}</td>
                      </tr>
                    `;
                  })
                  .join("")
              : `<tr><td colspan="3" class="muted">No payouts configured yet.</td></tr>`
          }
        </tbody>
      </table>
    </section>
  `;
}

/**
 * @param {Array<any>} rows
 * @returns {{totalPayout:number; warnings:string[]}}
 */
function computePayoutStats(rows, ctx) {
  let total = 0;
  const warnings = [];

  // Detect overlaps and gaps (best-effort; organizer can still override).
  /** @type {Map<number, number>} */
  const placeToAmount = new Map();
  for (const r of rows) {
    const start = Number(r.place_start || 0);
    const end = Math.max(start, Number(r.place_end || 0));
    const amt = Math.max(0, Number(r.amount || 0));
    for (let place = start; place <= end; place++) {
      if (placeToAmount.has(place)) warnings.push(`Overlapping payouts at place #${place}`);
      placeToAmount.set(place, amt);
    }
    const count = Math.max(0, end - start + 1);
    total += count * amt;
  }

  if (rows.length > 0 && total === 0) warnings.push("Total payout is 0.");

  if (Number(ctx.itmPlaces || 0) > 0 && Number(ctx.totalEntrances || 0) > 0) {
    if (ctx.itmPlaces > ctx.totalEntrances) warnings.push("ITM places exceeds total entrances.");
  }

  return { totalPayout: total, warnings };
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

