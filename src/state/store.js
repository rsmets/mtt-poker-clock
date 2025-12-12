/*
  State store (client-only).

  Responsibilities:
  - Hold the current in-memory state.
  - Provide a subscription mechanism for UI re-rendering.
  - Persist state after every meaningful mutation.
  - Provide safe mutation helpers (actions) that enforce key invariants.

  NOTE:
  This is intentionally NOT Redux / Zustand / etc. No dependencies.
*/

import { loadState, saveState, clearState } from "../persistence/storage.js";
import { createDemoState } from "./defaults.js";
import { validateState } from "./validate.js";
import { normalizeLevelByTime } from "../timer/logic.js";

/**
 * @typedef {(state:any) => void} Subscriber
 */

/**
 * @returns {any}
 */
function deepClone(obj) {
  // structuredClone is supported in modern browsers; fallback to JSON clone.
  // We only store JSON-ish data (numbers/strings/arrays/objects), so this is safe.
  try {
    // @ts-ignore
    return structuredClone(obj);
  } catch {
    return JSON.parse(JSON.stringify(obj));
  }
}

/**
 * @param {any} state
 * @returns {any}
 */
function normalizeIndices(state) {
  // Ensure levels have sequential 1-based indices after edits/reorders.
  if (Array.isArray(state.levels)) {
    state.levels = state.levels.map((lvl, i) => ({
      ...lvl,
      index: i + 1
    }));
  }

  // Clamp current_level_index into valid range.
  const maxIdx = Array.isArray(state.levels) ? state.levels.length : 1;
  state.tournament.current_level_index = Math.min(
    Math.max(1, Number(state.tournament.current_level_index || 1)),
    Math.max(1, maxIdx)
  );

  return state;
}

export class Store {
  /** @type {any} */
  #state;
  /** @type {Set<Subscriber>} */
  #subs = new Set();
  /**
   * Serialize writes so we never drop a state update.
   *
   * Why this matters:
   * - The app persists on *every meaningful change*
   * - Users can click quickly (e.g. +1 entrants many times)
   * - We must not "skip" saves just because a previous save is in flight
   */
  #saveChain = Promise.resolve();

  constructor(initialState) {
    this.#state = initialState;
  }

  /**
   * Loads persisted state (or seeds demo).
   *
   * @returns {Promise<Store>}
   */
  static async init() {
    const loaded = await loadState();
    const state = loaded ? normalizeIndices(loaded) : createDemoState();
    const store = new Store(state);

    // Persist immediately so the demo seed is durable.
    // (If loaded already existed, this is a harmless overwrite.)
    await saveState(store.#state);

    return store;
  }

  /**
   * @returns {any}
   */
  getState() {
    return this.#state;
  }

  /**
   * @param {Subscriber} fn
   * @returns {() => void}
   */
  subscribe(fn) {
    this.#subs.add(fn);
    return () => this.#subs.delete(fn);
  }

  /**
   * Notifies subscribers synchronously.
   */
  #emit() {
    for (const fn of this.#subs) fn(this.#state);
  }

  /**
   * Persists state asynchronously.
   * We ensure:
   * - no overlapping writes (order preserved)
   * - no dropped writes (every update queues a save)
   *
   * @returns {Promise<void>}
   */
  async #persist() {
    const snapshot = this.#state;
    this.#saveChain = this.#saveChain
      .then(() => saveState(snapshot))
      .catch(() => {
        // Ignore persistence errors; the app can still function in-session.
      });
    await this.#saveChain;
  }

  /**
   * Core mutation helper. All actions call this.
   *
   * @param {(draft:any) => void} mutator
   * @param {{skipValidate?: boolean}} [opts]
   * @returns {Promise<{ok:boolean; errors:string[]; warnings:string[]}>}
   */
  async update(mutator, opts = {}) {
    const draft = deepClone(this.#state);
    mutator(draft);
    normalizeIndices(draft);

    const { errors, warnings } = opts.skipValidate ? { errors: [], warnings: [] } : validateState(draft);
    if (errors.length > 0) return { ok: false, errors, warnings };

    this.#state = draft;
    this.#emit();
    await this.#persist();
    return { ok: true, errors: [], warnings };
  }

  /**
   * Called on a timer tick to auto-advance levels if needed.
   * This DOES persist when an advance occurs (meaningful change).
   *
   * @param {number} nowMs
   */
  async tick(nowMs) {
    // We only mutate if a level boundary was crossed.
    const draft = deepClone(this.#state);
    const { didAdvance } = normalizeLevelByTime(draft, nowMs);
    if (!didAdvance) return;

    this.#state = normalizeIndices(draft);
    this.#emit();
    await this.#persist();
  }

  // ===== Actions (organizer controls) =====

  /**
   * Starts the tournament at the current level index.
   * @param {number} nowMs
   */
  async start(nowMs) {
    return this.update((s) => {
      const t = s.tournament;
      if (t.level_started_at) return;

      // Enforce "total_entrances must be >= 1 once tournament starts".
      if (Number(s.entrants.total_entrances || 0) < 1) {
        s.entrants.total_entrances = 1;
        s.entrants.players_remaining = Math.max(Number(s.entrants.players_remaining || 0), 1);
        s.entrants.history.push({
          timestamp: nowMs,
          field: "total_entrances",
          delta: +1,
          note: "Auto-corrected total entrances to >= 1 on start"
        });
      }

      t.level_started_at = nowMs;
      t.accumulated_pause_ms = 0;
      t.is_paused = false;
      t.paused_at = null;
      t.status = "running";
    });
  }

  /**
   * Pauses the clock.
   * @param {number} nowMs
   */
  async pause(nowMs) {
    return this.update((s) => {
      const t = s.tournament;
      if (!t.level_started_at) return;
      if (t.is_paused) return;
      t.is_paused = true;
      t.paused_at = nowMs;
      t.status = "paused";
    });
  }

  /**
   * Resumes the clock.
   * @param {number} nowMs
   */
  async resume(nowMs) {
    return this.update((s) => {
      const t = s.tournament;
      if (!t.level_started_at) return;
      if (!t.is_paused) return;
      const pausedAt = Number(t.paused_at || nowMs);
      t.accumulated_pause_ms = Number(t.accumulated_pause_ms || 0) + Math.max(0, nowMs - pausedAt);
      t.is_paused = false;
      t.paused_at = null;
      t.status = "running";
    });
  }

  /**
   * @param {number} nowMs
   */
  async nextLevel(nowMs) {
    return this.update((s) => {
      const t = s.tournament;
      const maxIdx = Array.isArray(s.levels) ? s.levels.length : 1;
      t.current_level_index = Math.min(maxIdx, Number(t.current_level_index || 1) + 1);
      if (t.level_started_at) {
        t.level_started_at = nowMs;
        t.accumulated_pause_ms = 0;
        t.is_paused = false;
        t.paused_at = null;
        t.status = "running";
      }
    });
  }

  /**
   * @param {number} nowMs
   */
  async prevLevel(nowMs) {
    return this.update((s) => {
      const t = s.tournament;
      t.current_level_index = Math.max(1, Number(t.current_level_index || 1) - 1);
      if (t.level_started_at) {
        t.level_started_at = nowMs;
        t.accumulated_pause_ms = 0;
        t.is_paused = false;
        t.paused_at = null;
        t.status = "running";
      }
    });
  }

  /**
   * @param {number} levelIndex1Based
   * @param {number} nowMs
   */
  async jumpToLevel(levelIndex1Based, nowMs) {
    return this.update((s) => {
      const t = s.tournament;
      const maxIdx = Array.isArray(s.levels) ? s.levels.length : 1;
      t.current_level_index = Math.min(maxIdx, Math.max(1, Number(levelIndex1Based || 1)));
      if (t.level_started_at) {
        t.level_started_at = nowMs;
        t.accumulated_pause_ms = 0;
        t.is_paused = false;
        t.paused_at = null;
        t.status = "running";
      }
    });
  }

  /**
   * Closes or re-opens registration.
   *
   * @param {boolean} close
   * @param {number} nowMs
   */
  async setRegistrationClosed(close, nowMs) {
    return this.update((s) => {
      const t = s.tournament;
      if (close) {
        t.registration_closed_at = nowMs;
        s.ui.totalEntrancesLocked = true;
      } else {
        t.registration_closed_at = null;
      }
    });
  }

  /**
   * Adjust entrants totals and log an audit history event.
   *
   * @param {"total_entrances"|"players_remaining"} field
   * @param {number} delta
   * @param {number} nowMs
   * @param {string} note
   */
  async adjustEntrants(field, delta, nowMs, note = "") {
    return this.update((s) => {
      const e = s.entrants;
      const d = Number(delta || 0);
      if (!Number.isFinite(d) || d === 0) return;

      if (field === "total_entrances") {
        e.total_entrances = Math.max(0, Number(e.total_entrances || 0) + d);
        // Keep remaining <= total.
        e.players_remaining = Math.min(Number(e.players_remaining || 0), Number(e.total_entrances || 0));
      } else {
        e.players_remaining = Math.max(0, Number(e.players_remaining || 0) + d);
        e.players_remaining = Math.min(Number(e.players_remaining || 0), Number(e.total_entrances || 0));
      }

      e.history.push({
        timestamp: nowMs,
        field,
        delta: d,
        note: String(note || "").trim() || ""
      });
    });
  }

  /**
   * Sets entrants field directly (with history entry).
   *
   * @param {"total_entrances"|"players_remaining"} field
   * @param {number} value
   * @param {number} nowMs
   * @param {string} note
   */
  async setEntrants(field, value, nowMs, note = "") {
    return this.update((s) => {
      const e = s.entrants;
      const next = Math.max(0, Number(value || 0));
      const prev = Number(e[field] || 0);
      const delta = next - prev;
      e[field] = next;
      if (field === "total_entrances") {
        e.players_remaining = Math.min(Number(e.players_remaining || 0), next);
      } else {
        e.players_remaining = Math.min(next, Number(e.total_entrances || 0));
      }
      e.history.push({
        timestamp: nowMs,
        field,
        delta,
        note: String(note || "").trim() || ""
      });
    });
  }

  /**
   * Replaces entire state (import feature).
   * @param {any} nextState
   */
  async replaceState(nextState) {
    const normalized = normalizeIndices(deepClone(nextState));
    const { errors } = validateState(normalized);
    if (errors.length > 0) return { ok: false, errors };

    this.#state = normalized;
    this.#emit();
    await this.#persist();
    return { ok: true, errors: [] };
  }

  /**
   * Clears persisted state and reloads a fresh demo.
   * @param {number} nowMs
   */
  async resetToDemo(nowMs) {
    await clearState();
    this.#state = createDemoState();
    // Keep an explicit reset marker.
    this.#state.entrants.history.push({
      timestamp: nowMs,
      field: "seed",
      delta: 0,
      note: "Reset to demo"
    });
    this.#emit();
    await this.#persist();
  }

  /**
   * Saves tournament settings (name / starting stack / default duration).
   *
   * We keep this in one action so it persists as one coherent change.
   *
   * @param {{name:string, startingStack:number, levelDurationSeconds:number}} next
   * @param {number} nowMs
   */
  async saveTournamentSettings(next, nowMs) {
    return this.update((s) => {
      const t = s.tournament;
      t.name = String(next.name || "").trim();
      t.starting_stack = Math.max(0, Number(next.startingStack || 0));
      t.level_duration_seconds = Math.max(1, Number(next.levelDurationSeconds || 1));

      // Record a non-entrants "meta" event in entrants history so changes are auditable
      // in the same place the organizer already looks. (Field "meta" is not enforced
      // by validation; it is only for human-readable logs.)
      s.entrants.history.push({
        timestamp: nowMs,
        field: "meta",
        delta: 0,
        note: "Updated tournament settings"
      });
    });
  }

  /**
   * Toggles read-only mode.
   * @param {boolean} next
   */
  async setReadOnly(next) {
    return this.update((s) => {
      s.ui.readOnlyMode = Boolean(next);
    }, { skipValidate: true });
  }

  /**
   * Toggles sound alerts.
   * @param {boolean} next
   */
  async setSoundEnabled(next) {
    return this.update((s) => {
      s.ui.soundEnabled = Boolean(next);
    }, { skipValidate: true });
  }

  /**
   * Locks/unlocks editing of total entrances (safety feature after reg close).
   *
   * @param {boolean} locked
   * @param {number} nowMs
   * @param {string} note
   */
  async setTotalEntrancesLocked(locked, nowMs, note = "") {
    return this.update((s) => {
      s.ui.totalEntrancesLocked = Boolean(locked);
      s.entrants.history.push({
        timestamp: nowMs,
        field: "meta",
        delta: 0,
        note: String(note || "").trim() || (locked ? "Locked total entrances editing" : "Unlocked total entrances editing")
      });
    });
  }

  /**
   * Adds a new level to the end.
   *
   * @param {number} nowMs
   */
  async addLevel(nowMs) {
    return this.update((s) => {
      const levels = Array.isArray(s.levels) ? s.levels : [];
      const lastPlayable = [...levels].reverse().find((l) => l && !l.is_break);
      const lastSB = Number(lastPlayable?.small_blind || 100);
      const lastBB = Number(lastPlayable?.big_blind || 200);

      // Simple heuristic: increase blinds for new level to keep validation happy.
      const nextSB = Math.max(1, Math.round(lastSB * 1.25));
      const nextBB = Math.max(nextSB + 1, Math.round(lastBB * 1.25));

      levels.push({
        index: levels.length + 1,
        duration_seconds: Number(s.tournament.level_duration_seconds || 1200),
        small_blind: nextSB,
        big_blind: nextBB,
        ante: 0,
        is_break: false,
        label: ""
      });
      s.levels = levels;

      s.entrants.history.push({
        timestamp: nowMs,
        field: "meta",
        delta: 0,
        note: "Added a level"
      });
    });
  }

  /**
   * Deletes a level by 1-based index.
   *
   * @param {number} levelIndex1Based
   * @param {number} nowMs
   */
  async deleteLevel(levelIndex1Based, nowMs) {
    return this.update((s) => {
      const idx = Number(levelIndex1Based || 0);
      if (!Array.isArray(s.levels)) return;
      if (idx < 1 || idx > s.levels.length) return;
      s.levels.splice(idx - 1, 1);

      s.entrants.history.push({
        timestamp: nowMs,
        field: "meta",
        delta: 0,
        note: `Deleted level ${idx}`
      });
    });
  }

  /**
   * Moves a level up/down (swap with neighbor).
   *
   * @param {number} levelIndex1Based
   * @param {"up"|"down"} dir
   * @param {number} nowMs
   */
  async moveLevel(levelIndex1Based, dir, nowMs) {
    return this.update((s) => {
      const idx = Number(levelIndex1Based || 0);
      if (!Array.isArray(s.levels)) return;
      if (idx < 1 || idx > s.levels.length) return;
      const from = idx - 1;
      const to = dir === "up" ? from - 1 : from + 1;
      if (to < 0 || to >= s.levels.length) return;
      const tmp = s.levels[from];
      s.levels[from] = s.levels[to];
      s.levels[to] = tmp;

      s.entrants.history.push({
        timestamp: nowMs,
        field: "meta",
        delta: 0,
        note: `Reordered level ${idx} ${dir}`
      });
    });
  }

  /**
   * Updates a level field.
   *
   * Special rule:
   * - If you decrease blinds compared to the previous playable level, we require explicit confirmation.
   *
   * @param {number} levelIndex1Based
   * @param {string} field
   * @param {any} value
   * @param {{overrideDecrease?: boolean, note?: string, nowMs:number}} opts
   */
  async updateLevel(levelIndex1Based, field, value, opts) {
    const idx = Number(levelIndex1Based || 0);
    const overrideDecrease = Boolean(opts.overrideDecrease);
    const note = String(opts.note || "").trim();
    const nowMs = Number(opts.nowMs);

    // First, do a "dry run" to see if this change decreases blinds.
    // If yes, and overrideDecrease is false, we abort with an error asking for confirmation.
    if (!overrideDecrease && (field === "small_blind" || field === "big_blind" || field === "is_break")) {
      const wouldDecrease = wouldDecreaseBlinds(this.#state, idx, field, value);
      if (wouldDecrease) {
        return { ok: false, errors: ["Decreasing blinds requires explicit confirmation."], warnings: [] };
      }
    }

    return this.update((s) => {
      if (!Array.isArray(s.levels)) return;
      if (idx < 1 || idx > s.levels.length) return;
      const lvl = s.levels[idx - 1];

      // Apply field-specific coercion.
      if (field === "is_break") lvl.is_break = Boolean(value);
      else if (field === "label") lvl.label = String(value || "");
      else if (field === "duration_seconds") lvl.duration_seconds = Math.max(1, Number(value || 0));
      else if (field === "small_blind") lvl.small_blind = Math.max(0, Number(value || 0));
      else if (field === "big_blind") lvl.big_blind = Math.max(0, Number(value || 0));
      else if (field === "ante") lvl.ante = Math.max(0, Number(value || 0));

      s.entrants.history.push({
        timestamp: nowMs,
        field: "meta",
        delta: 0,
        note: note || `Updated level ${idx} (${field})${overrideDecrease ? " (override)" : ""}`
      });
    });
  }

  /**
   * Enables/disables prizes.
   * @param {boolean} enabled
   * @param {number} nowMs
   */
  async setPrizesEnabled(enabled, nowMs) {
    return this.update((s) => {
      s.prizes.enabled = Boolean(enabled);
      s.entrants.history.push({
        timestamp: nowMs,
        field: "meta",
        delta: 0,
        note: Boolean(enabled) ? "Enabled prizes" : "Disabled prizes"
      });
    });
  }

  /**
   * @param {number} itmPlaces
   * @param {number} nowMs
   */
  async setItmPlaces(itmPlaces, nowMs) {
    return this.update((s) => {
      s.prizes.itm_places = Math.max(0, Math.floor(Number(itmPlaces || 0)));
      s.entrants.history.push({
        timestamp: nowMs,
        field: "meta",
        delta: 0,
        note: `Set ITM places to ${s.prizes.itm_places}`
      });
    });
  }

  /**
   * Adds a payout row.
   * @param {number} nowMs
   */
  async addPayoutRow(nowMs) {
    return this.update((s) => {
      if (!Array.isArray(s.prizes.payouts)) s.prizes.payouts = [];
      s.prizes.payouts.push({
        place_start: 1,
        place_end: 1,
        amount: 0
      });
      s.entrants.history.push({
        timestamp: nowMs,
        field: "meta",
        delta: 0,
        note: "Added payout row"
      });
    });
  }

  /**
   * @param {number} rowIdx
   * @param {string} field
   * @param {any} value
   * @param {number} nowMs
   */
  async updatePayoutRow(rowIdx, field, value, nowMs) {
    return this.update((s) => {
      if (!Array.isArray(s.prizes.payouts)) return;
      const i = Number(rowIdx);
      if (!Number.isFinite(i) || i < 0 || i >= s.prizes.payouts.length) return;
      const row = s.prizes.payouts[i];
      if (field === "place_start") row.place_start = Math.max(1, Math.floor(Number(value || 0)));
      else if (field === "place_end") row.place_end = Math.max(1, Math.floor(Number(value || 0)));
      else if (field === "amount") row.amount = Math.max(0, Number(value || 0));
    });
  }

  /**
   * @param {number} rowIdx
   * @param {number} nowMs
   */
  async deletePayoutRow(rowIdx, nowMs) {
    return this.update((s) => {
      if (!Array.isArray(s.prizes.payouts)) return;
      const i = Number(rowIdx);
      if (!Number.isFinite(i) || i < 0 || i >= s.prizes.payouts.length) return;
      s.prizes.payouts.splice(i, 1);
      s.entrants.history.push({
        timestamp: nowMs,
        field: "meta",
        delta: 0,
        note: "Deleted payout row"
      });
    });
  }
}

/**
 * Determines whether a proposed edit would decrease blinds vs previous playable level.
 *
 * This enforces the prompt's requirement:
 * - "Validate that blinds increase across non break levels"
 * - "Allow override with explicit confirmation"
 *
 * We treat a decrease as *allowed but dangerous*, therefore it requires explicit confirmation.
 *
 * @param {any} state
 * @param {number} levelIndex1Based
 * @param {string} field
 * @param {any} value
 * @returns {boolean}
 */
function wouldDecreaseBlinds(state, levelIndex1Based, field, value) {
  if (!Array.isArray(state.levels)) return false;
  const idx = Number(levelIndex1Based || 0);
  if (idx < 1 || idx > state.levels.length) return false;

  // Clone only the relevant row to test the effect.
  const lvl = { ...state.levels[idx - 1] };
  if (field === "is_break") lvl.is_break = Boolean(value);
  if (field === "small_blind") lvl.small_blind = Math.max(0, Number(value || 0));
  if (field === "big_blind") lvl.big_blind = Math.max(0, Number(value || 0));

  if (lvl.is_break) return false;

  // Find previous playable (non-break) level.
  for (let i = idx - 2; i >= 0; i--) {
    const prev = state.levels[i];
    if (!prev || prev.is_break) continue;
    const prevBB = Number(prev.big_blind || 0);
    const nextBB = Number(lvl.big_blind || 0);
    return nextBB < prevBB;
  }

  return false;
}

