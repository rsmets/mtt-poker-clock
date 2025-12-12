/*
  Admin view (organizer controls).

  Requirements implemented:
  - Start / Pause / Resume
  - Next / Previous / Jump to level (with confirmation handled in main handler)
  - Registration open/close toggle
  - Entrants adjustments + history log
  - Levels editor (add/delete/reorder + edits)
  - Prizes editor (only after registration closed)
  - Reset / Export / Import (stretch)
  - Read-only toggle (stretch)
*/

import { formatBlinds, formatChips, formatClockTime } from "../utils/format.js";

/**
 * @param {{state:any, derived:any, validation:{errors:string[],warnings:string[]}}} model
 * @returns {string}
 */
export function renderAdminView(model) {
  const { state, derived, validation } = model;
  const t = state.tournament;
  const isStarted = Boolean(t.level_started_at);
  const regClosed = Boolean(t.registration_closed_at);
  const readOnly = Boolean(state.ui.readOnlyMode);

  const cur = derived.current_level;
  const curLabel = cur?.is_break
    ? String(cur.label || "Break")
    : `Level ${t.current_level_index}: ${cur ? formatBlinds(cur) : "—"}`;

  const actionDisabledAttr = readOnly ? " disabled" : "";

  const history = Array.isArray(state.entrants.history) ? state.entrants.history.slice().reverse() : [];
  const historyHtml = history.length
    ? history.slice(0, 40).map(renderHistoryRow).join("")
    : `<div class="history-item muted">No history yet.</div>`;

  return `
    <section class="grid-2">
      <div class="card">
        <div class="row-between">
          <h2 class="card-title" style="margin:0;">Tournament</h2>
          <span class="badge">${escapeHtml(curLabel)}</span>
        </div>

        ${
          validation.errors.length || validation.warnings.length
            ? `<div class="hr"></div>
               ${validation.errors.length ? `<div class="danger-text small"><b>Errors</b>: ${escapeHtml(validation.errors.join(" • "))}</div>` : ""}
               ${validation.warnings.length ? `<div class="warn-text small"><b>Warnings</b>: ${escapeHtml(validation.warnings.join(" • "))}</div>` : ""}`
            : ""
        }

        <div class="hr"></div>

        <div class="row">
          <div class="field" style="min-width:320px;">
            <div class="label">Tournament name</div>
            <input id="t_name" value="${escapeHtml(String(t.name || ""))}" ${actionDisabledAttr}/>
          </div>
          <div class="field">
            <div class="label">Starting stack</div>
            <input id="t_stack" inputmode="numeric" value="${escapeHtml(String(t.starting_stack || 0))}" ${actionDisabledAttr}/>
          </div>
          <div class="field">
            <div class="label">Default level duration (seconds)</div>
            <input id="t_level_dur" inputmode="numeric" value="${escapeHtml(String(t.level_duration_seconds || 1200))}" ${actionDisabledAttr}/>
          </div>
          <div class="row" style="align-self:end;">
            <button class="btn primary" data-action="tournament.save" type="button"${actionDisabledAttr}>Save</button>
          </div>
        </div>

        <div class="hr"></div>

        <div class="row">
          <button class="btn primary" data-action="clock.start" type="button" ${isStarted ? "disabled" : ""}${actionDisabledAttr}>Start tournament</button>
          <button class="btn" data-action="clock.pause" type="button" ${!isStarted || t.is_paused ? "disabled" : ""}${actionDisabledAttr}>Pause</button>
          <button class="btn" data-action="clock.resume" type="button" ${!isStarted || !t.is_paused ? "disabled" : ""}${actionDisabledAttr}>Resume</button>

          <span class="badge">${escapeHtml(regClosed ? "Registration Closed" : "Registration Open")}</span>
          <button class="btn" data-action="reg.toggle" type="button"${actionDisabledAttr}>
            ${escapeHtml(regClosed ? "Re-open registration" : "Close registration")}
          </button>
        </div>

        <div class="row">
          <button class="btn" data-action="clock.prev" type="button" ${!isStarted ? "disabled" : ""}${actionDisabledAttr}>Previous level</button>
          <button class="btn" data-action="clock.next" type="button" ${!isStarted ? "disabled" : ""}${actionDisabledAttr}>Next level</button>
          <div class="field" style="max-width:180px;">
            <div class="label">Jump to level</div>
            <input id="jump_level" inputmode="numeric" placeholder="e.g. 7" ${actionDisabledAttr}/>
          </div>
          <button class="btn" data-action="clock.jump" type="button" ${!isStarted ? "disabled" : ""}${actionDisabledAttr}>Jump</button>
        </div>

        <div class="hr"></div>
        <div class="row-between">
          <div class="row">
            <span class="badge">${escapeHtml(readOnly ? "Read-only ON" : "Read-only OFF")}</span>
            <span class="badge">${escapeHtml(state.ui.soundEnabled ? "Sound ON" : "Sound OFF")}</span>
          </div>
          <div class="row">
            <button class="btn" data-action="ui.toggleReadonly" type="button">${escapeHtml(readOnly ? "Disable read-only" : "Enable read-only")}</button>
            <button class="btn" data-action="ui.toggleSound" type="button"${actionDisabledAttr}>${escapeHtml(state.ui.soundEnabled ? "Disable sound" : "Enable sound")}</button>
          </div>
        </div>

        <div class="hr"></div>
        <div class="row">
          <button class="btn" data-action="state.export" type="button">Export JSON</button>
          <button class="btn" data-action="state.import" type="button"${actionDisabledAttr}>Import JSON</button>
          <button class="btn danger" data-action="state.reset" type="button"${actionDisabledAttr}>Reset tournament (local)</button>
        </div>
      </div>

      <div class="card">
        <h2 class="card-title">Entrants</h2>
        <div class="row-between">
          <div class="row">
            <span class="badge">Total: ${escapeHtml(String(state.entrants.total_entrances))}</span>
            <span class="badge">Remaining: ${escapeHtml(String(state.entrants.players_remaining))}</span>
            <span class="badge ok">Avg: ${escapeHtml(derived.average_stack == null ? "—" : formatChips(derived.average_stack))}</span>
          </div>
          <div class="row">
            ${
              regClosed
                ? `<span class="badge warn">${escapeHtml(state.ui.totalEntrancesLocked ? "Total entrances LOCKED" : "Total entrances UNLOCKED")}</span>
                   <button class="btn" data-action="entrants.toggleLock" type="button"${actionDisabledAttr}>
                    ${escapeHtml(state.ui.totalEntrancesLocked ? "Unlock totals…" : "Lock totals")}
                   </button>`
                : `<span class="badge ok">Registration open (totals editable)</span>`
            }
          </div>
        </div>

        <div class="hr"></div>

        <div class="row">
          <button class="btn" data-action="entrants.add" data-delta="1" type="button"${actionDisabledAttr}>+1 entrant</button>
          <button class="btn" data-action="entrants.add" data-delta="5" type="button"${actionDisabledAttr}>+5 entrants</button>
          <button class="btn" data-action="remaining.add" data-delta="-1" type="button"${actionDisabledAttr}>-1 remaining</button>
          <button class="btn" data-action="remaining.add" data-delta="-5" type="button"${actionDisabledAttr}>-5 remaining</button>
        </div>

        <div class="row">
          <div class="field">
            <div class="label">Set total entrances</div>
            <input id="set_total" inputmode="numeric" value="${escapeHtml(String(state.entrants.total_entrances))}" ${actionDisabledAttr}/>
          </div>
          <button class="btn primary" data-action="entrants.setTotal" type="button"${actionDisabledAttr}>
            Set
          </button>

          <div class="field">
            <div class="label">Set players remaining</div>
            <input id="set_remaining" inputmode="numeric" value="${escapeHtml(String(state.entrants.players_remaining))}" ${actionDisabledAttr}/>
          </div>
          <button class="btn primary" data-action="entrants.setRemaining" type="button"${actionDisabledAttr}>
            Set
          </button>
        </div>

        <div class="hr"></div>
        <div class="row-between">
          <div class="muted small">History (latest first)</div>
          <div class="muted small">Tip: include a note for late corrections.</div>
        </div>
        <div class="history" aria-label="Entrants history">
          ${historyHtml}
        </div>
      </div>
    </section>

    <section class="card">
      <div class="row-between">
        <h2 class="card-title" style="margin:0;">Levels</h2>
        <div class="row">
          <button class="btn" data-action="levels.add" type="button"${actionDisabledAttr}>Add level</button>
        </div>
      </div>
      <div class="muted small">Edits apply immediately. Decreasing blinds will ask for explicit confirmation.</div>
      <div class="hr"></div>

      <div style="overflow:auto;">
        <table class="table" aria-label="Levels editor">
          <thead>
            <tr>
              <th>#</th>
              <th>Break?</th>
              <th>Label</th>
              <th>Duration (sec)</th>
              <th>SB</th>
              <th>BB</th>
              <th>Ante</th>
              <th>Reorder</th>
              <th>Delete</th>
            </tr>
          </thead>
          <tbody>
            ${Array.isArray(state.levels) ? state.levels.map((lvl) => renderLevelRow(lvl, actionDisabledAttr)).join("") : ""}
          </tbody>
        </table>
      </div>
    </section>

    ${
      regClosed
        ? renderPrizesEditor(state, actionDisabledAttr)
        : `<section class="card">
            <h2 class="card-title">Prizes</h2>
            <div class="muted">Prizes editor becomes available after registration is closed.</div>
          </section>`
    }
  `;
}

/**
 * @param {any} lvl
 * @param {string} disabledAttr
 * @returns {string}
 */
function renderLevelRow(lvl, disabledAttr) {
  const idx = Number(lvl.index);
  const isBreakChecked = lvl.is_break ? "checked" : "";
  return `
    <tr>
      <td><span class="badge">#${escapeHtml(String(idx))}</span></td>
      <td>
        <input type="checkbox" data-action="levels.edit" data-level="${idx}" data-field="is_break" ${isBreakChecked} ${disabledAttr}/>
      </td>
      <td><input data-action="levels.edit" data-level="${idx}" data-field="label" value="${escapeHtml(String(lvl.label || ""))}" ${disabledAttr}/></td>
      <td><input inputmode="numeric" data-action="levels.edit" data-level="${idx}" data-field="duration_seconds" value="${escapeHtml(String(lvl.duration_seconds || 0))}" ${disabledAttr}/></td>
      <td><input inputmode="numeric" data-action="levels.edit" data-level="${idx}" data-field="small_blind" value="${escapeHtml(String(lvl.small_blind || 0))}" ${disabledAttr}/></td>
      <td><input inputmode="numeric" data-action="levels.edit" data-level="${idx}" data-field="big_blind" value="${escapeHtml(String(lvl.big_blind || 0))}" ${disabledAttr}/></td>
      <td><input inputmode="numeric" data-action="levels.edit" data-level="${idx}" data-field="ante" value="${escapeHtml(String(lvl.ante || 0))}" ${disabledAttr}/></td>
      <td class="row" style="gap:8px;">
        <button class="btn" data-action="levels.up" data-level="${idx}" type="button"${disabledAttr}>↑</button>
        <button class="btn" data-action="levels.down" data-level="${idx}" type="button"${disabledAttr}>↓</button>
      </td>
      <td>
        <button class="btn danger" data-action="levels.delete" data-level="${idx}" type="button"${disabledAttr}>Delete</button>
      </td>
    </tr>
  `;
}

/**
 * @param {any} state
 * @param {string} disabledAttr
 * @returns {string}
 */
function renderPrizesEditor(state, disabledAttr) {
  const p = state.prizes;
  const enabledChecked = p.enabled ? "checked" : "";

  const rows = Array.isArray(p.payouts) ? p.payouts : [];
  const total = rows.reduce((sum, r) => {
    const start = Number(r.place_start || 0);
    const end = Math.max(start, Number(r.place_end || 0));
    const count = Math.max(0, end - start + 1);
    const amt = Math.max(0, Number(r.amount || 0));
    return sum + count * amt;
  }, 0);

  return `
    <section class="card">
      <div class="row-between">
        <h2 class="card-title" style="margin:0;">Prizes (ITM payouts)</h2>
        <div class="row">
          <span class="badge ok">Total: ${escapeHtml(formatChips(total))}</span>
          <a class="pill" href="#/payouts">Payouts view</a>
        </div>
      </div>

      <div class="hr"></div>
      <div class="row">
        <label class="row" style="gap:10px;">
          <input type="checkbox" data-action="prizes.toggle" ${enabledChecked} ${disabledAttr}/>
          <span>Enable payouts</span>
        </label>
        <div class="field" style="max-width:220px;">
          <div class="label">ITM places</div>
          <input id="itm_places" inputmode="numeric" value="${escapeHtml(String(p.itm_places || 0))}" ${disabledAttr}/>
        </div>
        <button class="btn primary" data-action="prizes.setItm" type="button"${disabledAttr}>Save ITM</button>
        <button class="btn" data-action="prizes.addRow" type="button"${disabledAttr}>Add payout row</button>
      </div>

      <div class="hr"></div>
      <div style="overflow:auto;">
        <table class="table" aria-label="Prizes editor">
          <thead>
            <tr>
              <th>Place start</th>
              <th>Place end</th>
              <th>Amount (each)</th>
              <th>Delete</th>
            </tr>
          </thead>
          <tbody>
            ${
              rows.length
                ? rows.map((r, i) => renderPayoutRow(r, i, disabledAttr)).join("")
                : `<tr><td colspan="4" class="muted">No payout rows yet.</td></tr>`
            }
          </tbody>
        </table>
      </div>
      <div class="muted small">Ranges are supported (e.g. 3–6). Amount is per place in the range.</div>
    </section>
  `;
}

/**
 * @param {any} row
 * @param {number} idx
 * @param {string} disabledAttr
 * @returns {string}
 */
function renderPayoutRow(row, idx, disabledAttr) {
  return `
    <tr>
      <td><input inputmode="numeric" data-action="prizes.edit" data-idx="${idx}" data-field="place_start" value="${escapeHtml(String(row.place_start || 0))}" ${disabledAttr}/></td>
      <td><input inputmode="numeric" data-action="prizes.edit" data-idx="${idx}" data-field="place_end" value="${escapeHtml(String(row.place_end || 0))}" ${disabledAttr}/></td>
      <td><input inputmode="numeric" data-action="prizes.edit" data-idx="${idx}" data-field="amount" value="${escapeHtml(String(row.amount || 0))}" ${disabledAttr}/></td>
      <td><button class="btn danger" data-action="prizes.deleteRow" data-idx="${idx}" type="button"${disabledAttr}>Delete</button></td>
    </tr>
  `;
}

/**
 * @param {any} ev
 * @returns {string}
 */
function renderHistoryRow(ev) {
  const ts = formatClockTime(Number(ev.timestamp));
  const field = String(ev.field || "");
  const delta = Number(ev.delta || 0);
  const note = String(ev.note || "").trim();

  const deltaLabel =
    field === "players_remaining" || field === "total_entrances"
      ? (delta >= 0 ? `+${delta}` : String(delta))
      : "";

  return `
    <div class="history-item">
      <div class="history-top">
        <div class="small"><span class="kbd">${escapeHtml(ts)}</span> • <b>${escapeHtml(field)}</b> ${escapeHtml(deltaLabel)}</div>
        ${note ? `<div class="muted small">${escapeHtml(note)}</div>` : `<div class="muted small">—</div>`}
      </div>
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

