/*
  MTT Clock - client-only SPA entrypoint.

  Architecture (separation of concerns):
  - persistence: src/persistence/*
  - state store + actions: src/state/store.js
  - timer math + normalization: src/timer/logic.js
  - UI rendering: src/ui/*

  IMPORTANT TIMER PRINCIPLE:
  We do NOT store "time remaining" anywhere. We store:
  - timestamps (level_started_at, paused_at)
  - accumulated_pause_ms
  Then we compute remaining time from Date.now() on every render.
*/

import { Store } from "./state/store.js";
import { derive } from "./state/derive.js";
import { validateState } from "./state/validate.js";
import { getRoute, onRouteChange } from "./router.js";
import { setHtml, asEl, closestActionEl, readInt } from "./utils/dom.js";
import { renderShell } from "./ui/shell.js";
import { renderDisplayView } from "./ui/displayView.js";
import { renderAdminView } from "./ui/adminView.js";
import { renderPayoutsView } from "./ui/payoutsView.js";
import { confirmWithNote } from "./ui/dialogs.js";
import { beep } from "./utils/sound.js";

const appRoot = /** @type {HTMLElement} */ (document.getElementById("app"));

/** @type {Store|null} */
let store = null;

/** @type {"/display"|"/admin"|"/payouts"} */
let route = "/display";

// In-memory only: sound alert bookkeeping.
let lastLevelIndex = null;
let lastRemainingWholeSeconds = null;

/**
 * @param {any} state
 */
function updateTopbar(state) {
  const titleEl = document.getElementById("top_title");
  const clockEl = document.getElementById("top_clock");
  const nowClock = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

  if (clockEl) clockEl.textContent = nowClock;

  if (titleEl) {
    const name = String(state.tournament.name || "MTT Clock");
    const ro = state.ui.readOnlyMode ? ' <span class="badge warn">Read-only</span>' : "";
    titleEl.innerHTML = escapeHtml(name) + ro;
  }
}

/**
 * Renders the current route into #route_root.
 * We intentionally re-render the route content often (display) but try to avoid
 * re-rendering the whole shell to reduce input flicker in Admin.
 *
 * @param {number} nowMs
 */
function renderRoute(nowMs) {
  if (!store) return;
  const state = store.getState();
  const derived = derive(state, nowMs);

  const routeRoot = /** @type {HTMLElement|null} */ (document.getElementById("route_root"));
  if (!routeRoot) return;

  if (route === "/display") {
    setHtml(routeRoot, renderDisplayView({ state, derived, nowMs }));
    return;
  }

  if (route === "/payouts") {
    setHtml(routeRoot, renderPayoutsView({ state }));
    return;
  }

  // Admin should remain stable while typing; we only re-render on explicit state changes.
  const validation = validateState(state);
  setHtml(routeRoot, renderAdminView({ state, derived, validation }));
}

/**
 * Re-renders the shell (top bar + empty route container) when the route changes.
 */
function renderShellForRoute() {
  if (!store) return;
  const state = store.getState();

  const prizesAvailable = Boolean(state.tournament.registration_closed_at);
  const nowClock = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

  setHtml(
    appRoot,
    renderShell({
      tournamentName: state.tournament.name || "MTT Clock",
      nowClock,
      route,
      readOnly: Boolean(state.ui.readOnlyMode),
      prizesAvailable
    })
  );
}

/**
 * Central click handler (event delegation).
 * @param {MouseEvent} e
 */
async function onClick(e) {
  if (!store) return;
  const el = asEl(e.target);
  if (!el) return;

  const actionEl = closestActionEl(el);
  if (!actionEl) return;

  const action = String(actionEl.getAttribute("data-action") || "");
  const state = store.getState();
  const nowMs = Date.now();

  // Respect read-only mode for admin actions.
  // Display-only actions like fullscreen are still allowed.
  const readOnly = Boolean(state.ui.readOnlyMode);
  const isDisplayAction = action.startsWith("display.");
  if (readOnly && !isDisplayAction) return;

  if (action === "display.fullscreen") {
    try {
      // Fullscreen is a stretch goal; it may fail if not allowed by the browser.
      await document.documentElement.requestFullscreen?.();
    } catch {
      // Ignore.
    }
    return;
  }

  if (action === "clock.start") {
    await store.start(nowMs);
    return;
  }
  if (action === "clock.pause") {
    await store.pause(nowMs);
    return;
  }
  if (action === "clock.resume") {
    await store.resume(nowMs);
    return;
  }
  if (action === "clock.next") {
    const { ok } = await confirmWithNote({
      title: "Advance to next level?",
      message: "This resets the level timer and moves to the next level immediately.",
      confirmText: "Advance"
    });
    if (!ok) return;
    await store.nextLevel(nowMs);
    return;
  }
  if (action === "clock.prev") {
    const { ok } = await confirmWithNote({
      title: "Go to previous level?",
      message: "This resets the level timer and moves to the previous level immediately.",
      confirmText: "Go back"
    });
    if (!ok) return;
    await store.prevLevel(nowMs);
    return;
  }
  if (action === "clock.jump") {
    const input = /** @type {HTMLInputElement|null} */ (document.getElementById("jump_level"));
    const idx = input ? readInt(input) : NaN;
    if (!Number.isFinite(idx) || idx < 1) return;
    const { ok, note } = await confirmWithNote({
      title: `Jump to level ${idx}?`,
      message: "This resets the level timer. Use this for corrections only.",
      confirmText: "Jump",
      noteLabel: "Note (recommended)"
    });
    if (!ok) return;
    await store.jumpToLevel(idx, nowMs);
    // Log the note as a meta history entry for auditability.
    if (note) {
      await store.update(
        (s) => {
          s.entrants.history.push({
            timestamp: nowMs,
            field: "meta",
            delta: 0,
            note: `Jumped to level ${idx}: ${note}`
          });
        },
        { skipValidate: true }
      );
    }
    return;
  }

  if (action === "tournament.save") {
    const nameEl = /** @type {HTMLInputElement|null} */ (document.getElementById("t_name"));
    const stackEl = /** @type {HTMLInputElement|null} */ (document.getElementById("t_stack"));
    const durEl = /** @type {HTMLInputElement|null} */ (document.getElementById("t_level_dur"));
    await store.saveTournamentSettings(
      {
        name: String(nameEl?.value || ""),
        startingStack: Number(stackEl?.value || 0),
        levelDurationSeconds: Number(durEl?.value || 1200)
      },
      nowMs
    );
    return;
  }

  if (action === "reg.toggle") {
    const regClosed = Boolean(state.tournament.registration_closed_at);
    if (!regClosed) {
      const { ok } = await confirmWithNote({
        title: "Close registration?",
        message: "Closing registration enables payouts entry and locks total entrants editing by default.",
        confirmText: "Close registration"
      });
      if (!ok) return;
      await store.setRegistrationClosed(true, nowMs);
    } else {
      const { ok } = await confirmWithNote({
        title: "Re-open registration?",
        message: "This allows editing entrants again and disables the 'registration closed' gating.",
        confirmText: "Re-open"
      });
      if (!ok) return;
      await store.setRegistrationClosed(false, nowMs);
    }
    return;
  }

  if (action === "ui.toggleReadonly") {
    await store.setReadOnly(!state.ui.readOnlyMode);
    // Re-render shell so the Read-only badge updates immediately.
    renderShellForRoute();
    renderRoute(Date.now());
    return;
  }

  if (action === "ui.toggleSound") {
    await store.setSoundEnabled(!state.ui.soundEnabled);
    return;
  }

  if (action === "state.reset") {
    const { ok, note } = await confirmWithNote({
      title: "Reset tournament?",
      message: "This clears locally stored state and restores the demo tournament. This cannot be undone.",
      confirmText: "Reset",
      requireNote: true,
      noteLabel: "Reason (required)"
    });
    if (!ok) return;
    await store.resetToDemo(nowMs);
    await store.update(
      (s) => {
        s.entrants.history.push({
          timestamp: nowMs,
          field: "meta",
          delta: 0,
          note: `Reset reason: ${note}`
        });
      },
      { skipValidate: true }
    );
    renderShellForRoute();
    renderRoute(Date.now());
    return;
  }

  if (action === "state.export") {
    const payload = store.getState();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mtt-clock-${sanitizeFileName(payload.tournament?.name || "tournament")}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return;
  }

  if (action === "state.import") {
    const { ok } = await confirmWithNote({
      title: "Import tournament JSON?",
      message: "This will replace your current locally stored tournament state.",
      confirmText: "Choose file…"
    });
    if (!ok) return;

    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const text = await file.text();
      const parsed = JSON.parse(text);
      await store.replaceState(parsed);
      renderShellForRoute();
      renderRoute(Date.now());
    };
    input.click();
    return;
  }

  if (action === "entrants.toggleLock") {
    const locked = Boolean(state.ui.totalEntrancesLocked);
    if (locked) {
      const { ok, note } = await confirmWithNote({
        title: "Unlock total entrances editing?",
        message: "This is usually only needed for late corrections. A note is required for audit history.",
        confirmText: "Unlock",
        requireNote: true
      });
      if (!ok) return;
      await store.setTotalEntrancesLocked(false, nowMs, note);
    } else {
      const { ok } = await confirmWithNote({
        title: "Lock total entrances editing?",
        message: "This reduces risk of accidental changes.",
        confirmText: "Lock"
      });
      if (!ok) return;
      await store.setTotalEntrancesLocked(true, nowMs, "Locked total entrances editing");
    }
    return;
  }

  if (action === "entrants.add") {
    const delta = Number(actionEl.getAttribute("data-delta") || 0);
    if (Boolean(state.tournament.registration_closed_at) && Boolean(state.ui.totalEntrancesLocked)) {
      // Safety: block silent edits after reg close while locked.
      await confirmWithNote({
        title: "Total entrances locked",
        message: "Unlock total entrances editing first (Admin → Entrants → Unlock totals…).",
        confirmText: "OK",
        cancelText: "Close"
      });
      return;
    }
    await store.adjustEntrants("total_entrances", delta, nowMs, "");
    return;
  }

  if (action === "remaining.add") {
    const delta = Number(actionEl.getAttribute("data-delta") || 0);
    await store.adjustEntrants("players_remaining", delta, nowMs, "");
    return;
  }

  if (action === "entrants.setTotal") {
    if (Boolean(state.tournament.registration_closed_at) && Boolean(state.ui.totalEntrancesLocked)) {
      await confirmWithNote({
        title: "Total entrances locked",
        message: "Unlock total entrances editing first.",
        confirmText: "OK",
        cancelText: "Close"
      });
      return;
    }
    const input = /** @type {HTMLInputElement|null} */ (document.getElementById("set_total"));
    const val = input ? readInt(input) : NaN;
    if (!Number.isFinite(val)) return;
    const { ok, note } = await confirmWithNote({
      title: "Set total entrances?",
      message: `Set total entrances to ${val}. This is logged in history.`,
      confirmText: "Set",
      noteLabel: "Note (recommended)"
    });
    if (!ok) return;
    await store.setEntrants("total_entrances", val, nowMs, note);
    return;
  }

  if (action === "entrants.setRemaining") {
    const input = /** @type {HTMLInputElement|null} */ (document.getElementById("set_remaining"));
    const val = input ? readInt(input) : NaN;
    if (!Number.isFinite(val)) return;
    const { ok, note } = await confirmWithNote({
      title: "Set players remaining?",
      message: `Set players remaining to ${val}. This is logged in history.`,
      confirmText: "Set",
      noteLabel: "Note (recommended)"
    });
    if (!ok) return;
    await store.setEntrants("players_remaining", val, nowMs, note);
    return;
  }

  if (action === "levels.add") {
    await store.addLevel(nowMs);
    return;
  }

  if (action === "levels.delete") {
    const idx = Number(actionEl.getAttribute("data-level") || 0);
    if (!Number.isFinite(idx) || idx < 1) return;
    const { ok, note } = await confirmWithNote({
      title: `Delete level ${idx}?`,
      message: "This cannot be undone. Consider setting it as a Break instead if unsure.",
      confirmText: "Delete",
      requireNote: true
    });
    if (!ok) return;
    await store.deleteLevel(idx, nowMs);
    if (note) {
      await store.update(
        (s) => {
          s.entrants.history.push({
            timestamp: nowMs,
            field: "meta",
            delta: 0,
            note: `Deleted level ${idx}: ${note}`
          });
        },
        { skipValidate: true }
      );
    }
    return;
  }

  if (action === "levels.up" || action === "levels.down") {
    const idx = Number(actionEl.getAttribute("data-level") || 0);
    if (!Number.isFinite(idx) || idx < 1) return;
    await store.moveLevel(idx, action === "levels.up" ? "up" : "down", nowMs);
    return;
  }

  if (action === "prizes.addRow") {
    await store.addPayoutRow(nowMs);
    return;
  }

  if (action === "prizes.deleteRow") {
    const idx = Number(actionEl.getAttribute("data-idx") || 0);
    const { ok } = await confirmWithNote({
      title: "Delete payout row?",
      message: "This cannot be undone.",
      confirmText: "Delete"
    });
    if (!ok) return;
    await store.deletePayoutRow(idx, nowMs);
    return;
  }

  if (action === "prizes.setItm") {
    const input = /** @type {HTMLInputElement|null} */ (document.getElementById("itm_places"));
    const val = input ? readInt(input) : NaN;
    if (!Number.isFinite(val)) return;
    await store.setItmPlaces(val, nowMs);
    return;
  }
}

/**
 * Change/input handler for inline editors (levels + payouts).
 *
 * @param {Event} e
 */
async function onChange(e) {
  if (!store) return;
  const el = asEl(e.target);
  if (!el) return;

  const action = String(el.getAttribute("data-action") || "");
  if (!action) return;

  const state = store.getState();
  const readOnly = Boolean(state.ui.readOnlyMode);
  if (readOnly) return;

  const nowMs = Date.now();

  if (action === "levels.edit") {
    const levelIdx = Number(el.getAttribute("data-level") || 0);
    const field = String(el.getAttribute("data-field") || "");

    let value = null;
    if (el instanceof HTMLInputElement && el.type === "checkbox") value = el.checked;
    else if (el instanceof HTMLInputElement) value = el.value;
    else value = /** @type {any} */ (el).value;

    // Numeric coercion for numeric fields.
    const numericFields = new Set(["duration_seconds", "small_blind", "big_blind", "ante"]);
    const nextValue = numericFields.has(field) ? Number(String(value || 0)) : value;

    const res = await store.updateLevel(levelIdx, field, nextValue, { nowMs });
    if (res && res.ok === false && res.errors?.[0]?.includes("confirmation")) {
      const { ok, note } = await confirmWithNote({
        title: "Decrease blinds?",
        message: "This edit decreases blinds vs the previous playable level. This is allowed, but usually a mistake.",
        confirmText: "Apply anyway",
        requireNote: true
      });
      if (!ok) return;
      await store.updateLevel(levelIdx, field, nextValue, { nowMs, overrideDecrease: true, note });
    }
    return;
  }

  if (action === "prizes.edit") {
    const rowIdx = Number(el.getAttribute("data-idx") || 0);
    const field = String(el.getAttribute("data-field") || "");
    const value = el instanceof HTMLInputElement ? el.value : /** @type {any} */ (el).value;
    await store.updatePayoutRow(rowIdx, field, value, nowMs);
    return;
  }

  if (action === "prizes.toggle") {
    const enabled = el instanceof HTMLInputElement ? el.checked : false;
    if (enabled && !store.getState().tournament.registration_closed_at) {
      // Shouldn't be visible before reg close, but keep it safe.
      return;
    }
    const { ok } = await confirmWithNote({
      title: enabled ? "Enable prizes?" : "Disable prizes?",
      message: enabled
        ? "This makes payouts visible and editable."
        : "This hides payouts. Your payout rows remain saved locally.",
      confirmText: enabled ? "Enable" : "Disable"
    });
    if (!ok) return;
    await store.setPrizesEnabled(enabled, nowMs);
    return;
  }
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

/**
 * @param {string} name
 * @returns {string}
 */
function sanitizeFileName(name) {
  return String(name).trim().replaceAll(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "tournament";
}

/**
 * Main boot.
 */
(async function boot() {
  // Ensure we always land on a route.
  if (!location.hash) location.hash = "#/display";

  route = getRoute();

  // Register service worker for offline.
  try {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  } catch {
    // Ignore.
  }

  store = await Store.init();
  // Normalize level position immediately in case time passed while closed.
  await store.tick(Date.now());

  // Initial shell + route render.
  renderShellForRoute();
  renderRoute(Date.now());
  updateTopbar(store.getState());

  // Subscribe to route changes.
  onRouteChange(() => {
    route = getRoute();
    renderShellForRoute();
    renderRoute(Date.now());
    updateTopbar(store.getState());
  });

  // Subscribe to state changes.
  store.subscribe((next) => {
    // If the level index changes, we optionally beep (stretch).
    const idx = Number(next.tournament.current_level_index || 0);
    if (next.ui.soundEnabled && lastLevelIndex != null && idx !== lastLevelIndex) {
      beep({ frequencyHz: 660, durationMs: 180 }).catch(() => {});
    }
    lastLevelIndex = idx;

    // Re-render Admin when state changes (it contains inline values and logs).
    if (route === "/admin" || route === "/payouts") {
      renderRoute(Date.now());
    }

    updateTopbar(next);
  });

  // Central event delegation listeners.
  appRoot.addEventListener("click", onClick);
  appRoot.addEventListener("change", onChange);

  // Tick loop:
  // - Calls store.tick(now) to auto-advance levels deterministically.
  // - Re-renders Display frequently so the timer remains smooth.
  // - Emits 60-second alert once per level (stretch).
  let ticking = false;
  setInterval(async () => {
    if (!store) return;
    const nowMs = Date.now();

    // Always keep top clock fresh.
    updateTopbar(store.getState());

    if (!ticking) {
      ticking = true;
      try {
        await store.tick(nowMs);
      } finally {
        ticking = false;
      }
    }

    if (route === "/display") {
      const st = store.getState();
      const d = derive(st, nowMs);
      const remainingMs = d.time_remaining_ms ?? 0;
      const remainingSec = Math.floor(remainingMs / 1000);

      // 60-second alert (once).
      if (st.ui.soundEnabled && st.tournament.level_started_at && !st.tournament.is_paused) {
        if (remainingSec === 60 && lastRemainingWholeSeconds !== 60) {
          beep({ frequencyHz: 880, durationMs: 140 }).catch(() => {});
        }
      }
      lastRemainingWholeSeconds = remainingSec;

      renderRoute(nowMs);
    }
  }, 250);
})();

