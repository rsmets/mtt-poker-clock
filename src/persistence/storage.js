/*
  Persistence layer (client-only).

  Requirements satisfied here:
  - Persist all tournament state locally on every meaningful change.
  - Prefer IndexedDB, but fall back to localStorage.
  - Version the stored payload so future schema changes can be migrated safely.

  IMPORTANT:
  - We never "increment time" in storage.
  - We store timestamps and pause accumulation, so the timer can be recomputed after refresh.
*/

import { openDb, idbGet, idbPut, idbDel } from "./idb.js";

export const SCHEMA_VERSION = 1;
const KEY = "tournament_state_v1";
const LS_KEY = "mtt_clock__tournament_state_v1";

/**
 * @typedef {{
 *  schemaVersion: number;
 *  savedAt: number;
 *  state: any;
 * }} StoredEnvelope
 */

/**
 * Returns true if IndexedDB seems usable in this browser context.
 * Some environments (private mode, embedded webviews) may throw.
 *
 * @returns {boolean}
 */
function canUseIdb() {
  try {
    return typeof indexedDB !== "undefined";
  } catch {
    return false;
  }
}

/**
 * Loads state from IndexedDB (preferred) or localStorage (fallback).
 *
 * @returns {Promise<any|null>}
 */
export async function loadState() {
  // 1) IndexedDB path (preferred)
  if (canUseIdb()) {
    try {
      const db = await openDb();
      /** @type {StoredEnvelope|null} */
      const env = await idbGet(db, KEY);
      if (env && env.schemaVersion === SCHEMA_VERSION) return env.state ?? null;
      // If the schema version mismatches, return null so the caller can seed a fresh state.
      return null;
    } catch {
      // Fall through to localStorage.
    }
  }

  // 2) localStorage fallback
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return null;
    /** @type {StoredEnvelope} */
    const env = JSON.parse(raw);
    if (env && env.schemaVersion === SCHEMA_VERSION) return env.state ?? null;
    return null;
  } catch {
    return null;
  }
}

/**
 * Saves state to IndexedDB (preferred) or localStorage (fallback).
 *
 * This function MUST be called after every meaningful state change.
 *
 * @param {any} state
 * @returns {Promise<void>}
 */
export async function saveState(state) {
  const env = /** @type {StoredEnvelope} */ ({
    schemaVersion: SCHEMA_VERSION,
    savedAt: Date.now(),
    state
  });

  if (canUseIdb()) {
    try {
      const db = await openDb();
      await idbPut(db, KEY, env);
      // We still ALSO write localStorage as a cheap "secondary" recovery.
      // This makes it easier to recover state if IndexedDB gets cleared.
      try {
        localStorage.setItem(LS_KEY, JSON.stringify(env));
      } catch {
        // Ignore.
      }
      return;
    } catch {
      // Fall back to localStorage only.
    }
  }

  try {
    localStorage.setItem(LS_KEY, JSON.stringify(env));
  } catch {
    // If even localStorage fails, we have nothing else we can do.
    // The app still works for the session, but won't survive refresh.
  }
}

/**
 * Clears any locally persisted state after confirmation at the UI layer.
 *
 * @returns {Promise<void>}
 */
export async function clearState() {
  if (canUseIdb()) {
    try {
      const db = await openDb();
      await idbDel(db, KEY);
    } catch {
      // Ignore.
    }
  }
  try {
    localStorage.removeItem(LS_KEY);
  } catch {
    // Ignore.
  }
}

