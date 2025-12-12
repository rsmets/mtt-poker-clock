/*
  Display view (big, room-readable).

  Requirements:
  - "Make the current level and blinds impossible to miss"
  - Show next playable blinds clearly
  - Show entrants, remaining, average stack prominently
  - Show status indicator: Running, Paused, Break, Registration Open/Closed
*/

import { formatBlinds, formatChips, formatMmSs } from "../utils/format.js";

/**
 * @param {{state:any, derived:any, nowMs:number}} model
 * @returns {string}
 */
export function renderDisplayView(model) {
  const { state, derived, nowMs } = model;
  const t = state.tournament;
  const cur = derived.current_level;

  const isStarted = Boolean(t.level_started_at);
  const isPaused = Boolean(t.is_paused);
  const isBreak = Boolean(cur?.is_break);
  const regClosed = Boolean(t.registration_closed_at);

  const statusText = isPaused
    ? "Paused"
    : isBreak
      ? "Break"
      : t.status === "finished"
        ? "Finished"
        : isStarted
          ? "Running"
          : "Setup";

  const regText = regClosed ? "Registration Closed" : "Registration Open";
  const statusBadgeClass =
    statusText === "Running"
      ? "ok"
      : statusText === "Paused"
        ? "warn"
        : statusText === "Break"
          ? "warn"
          : statusText === "Finished"
            ? "danger"
            : "";

  const levelTitle = isBreak
    ? (String(cur?.label || "Break").trim() || "Break")
    : (String(cur?.label || "").trim() ? String(cur.label).trim() : `Level ${t.current_level_index}`);

  const blindsLine = cur && !isBreak ? formatBlinds(cur) : "—";

  const nextPlayable = derived.next_playable_level;
  const nextPlayableLine = nextPlayable ? formatBlinds(nextPlayable) : "—";
  const nextPlayableLabel = nextPlayable ? `Next: Level ${nextPlayable.index}` : "Next: —";

  const timerText = isStarted ? formatMmSs(derived.time_remaining_ms ?? 0) : "--:--";

  const avg = derived.average_stack == null ? "—" : formatChips(derived.average_stack);

  const clockNow = new Date(nowMs).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });

  return `
    <section class="display">
      <div class="display-hero">
        <div class="row-between">
          <div class="display-level">${escapeHtml(levelTitle)}</div>
          <div class="row" style="justify-content:flex-end;">
            <span class="badge ${statusBadgeClass}">${escapeHtml(statusText)}</span>
            <span class="badge">${escapeHtml(regText)}</span>
            <span class="badge">${escapeHtml(clockNow)}</span>
            <button class="btn ghost" data-action="display.fullscreen" type="button">Fullscreen</button>
          </div>
        </div>

        <div class="display-blinds">${isBreak ? escapeHtml(levelTitle) : escapeHtml(blindsLine)}</div>

        <div class="row-between">
          <div class="display-sub">${escapeHtml(nextPlayableLabel)} • <span class="kbd">${escapeHtml(nextPlayableLine)}</span></div>
          <div class="display-timer">${escapeHtml(timerText)}</div>
        </div>

        <div class="metrics">
          <div class="metric">
            <div class="metric-label">Total entrances</div>
            <div class="metric-value">${escapeHtml(String(state.entrants.total_entrances))}</div>
          </div>
          <div class="metric">
            <div class="metric-label">Players remaining</div>
            <div class="metric-value">${escapeHtml(String(state.entrants.players_remaining))}</div>
          </div>
          <div class="metric">
            <div class="metric-label">Average stack</div>
            <div class="metric-value">${escapeHtml(avg)}</div>
          </div>
        </div>
      </div>

      ${
        state.prizes.enabled && regClosed
          ? `<div class="card">
              <div class="row-between">
                <h2 class="card-title" style="margin:0;">Payouts</h2>
                <a class="pill" href="#/payouts">Open payouts view</a>
              </div>
              <div class="muted small">Payouts are visible because registration is closed and prizes are enabled.</div>
            </div>`
          : ""
      }
    </section>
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

