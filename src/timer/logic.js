/*
  Timer / level logic.

  This module is the heart of "time as math, not vibes".

  Key rules:
  - The countdown is CALCULATED from timestamps.
  - We never "tick and store" time remaining.
  - Pause does not drift: pausing freezes the effective time.
  - Refresh does not drift: we recompute from persisted timestamps.

  State fields used (tournament):
  - level_started_at: ms timestamp when the current level began
  - is_paused: boolean
  - paused_at: ms timestamp when pause started (only meaningful when is_paused)
  - accumulated_pause_ms: total ms paused DURING this level so far
  - current_level_index: 1-based level index (matches levels[].index)

  When a level reaches 0:
  - advance to next level (if available)
  - set level_started_at = now (or adjusted to account for multi-level skip)
  - clear accumulated_pause_ms
*/

/**
 * Returns the current level object based on tournament.current_level_index.
 * @param {any} state
 * @returns {any|null}
 */
export function getCurrentLevel(state) {
  const idx = Number(state.tournament.current_level_index || 1);
  return (Array.isArray(state.levels) ? state.levels : []).find((l) => Number(l.index) === idx) || null;
}

/**
 * Returns the next level object (index + 1).
 * @param {any} state
 * @returns {any|null}
 */
export function getNextLevel(state) {
  const idx = Number(state.tournament.current_level_index || 1);
  return (Array.isArray(state.levels) ? state.levels : []).find((l) => Number(l.index) === idx + 1) || null;
}

/**
 * Returns the next non-break ("playable") level after the current level.
 * If the current level is playable, this returns the next playable after it.
 *
 * @param {any} state
 * @returns {any|null}
 */
export function getNextPlayableLevel(state) {
  const idx = Number(state.tournament.current_level_index || 1);
  const levels = Array.isArray(state.levels) ? state.levels : [];
  for (let i = 0; i < levels.length; i++) {
    const lvl = levels[i];
    if (Number(lvl.index) <= idx) continue;
    if (!lvl.is_break) return lvl;
  }
  return null;
}

/**
 * The key trick for pause correctness:
 * - When paused, we treat "now" as paused_at (time stops).
 * - When running, we use real Date.now().
 *
 * @param {any} state
 * @param {number} nowMs
 * @returns {number}
 */
export function getEffectiveNowMs(state, nowMs) {
  const t = state.tournament;
  if (t.is_paused && Number.isFinite(t.paused_at)) return Number(t.paused_at);
  return nowMs;
}

/**
 * Computes time remaining in the current level in milliseconds.
 * Returns 0 if level is over or state is not started.
 *
 * @param {any} state
 * @param {number} nowMs
 * @returns {number}
 */
export function getRemainingMs(state, nowMs) {
  const t = state.tournament;
  if (!t.level_started_at) return 0;

  const cur = getCurrentLevel(state);
  if (!cur) return 0;

  const durationMs = Math.max(0, Number(cur.duration_seconds || t.level_duration_seconds || 0) * 1000);
  const effectiveNow = getEffectiveNowMs(state, nowMs);

  // "Elapsed" is the wall-clock time since level start minus paused time.
  // This is why pause can survive refresh: accumulated_pause_ms is persisted.
  const elapsedMs = Math.max(
    0,
    Number(effectiveNow) - Number(t.level_started_at) - Number(t.accumulated_pause_ms || 0)
  );

  return Math.max(0, durationMs - elapsedMs);
}

/**
 * Advances levels if enough time has elapsed.
 *
 * Why we do this:
 * - If the tab was backgrounded or the device slept, we may "miss" level boundaries.
 * - On refresh, the stored timestamps might imply multiple levels have already passed.
 *
 * IMPORTANT:
 * - This function mutates a cloned state object (the caller should clone before calling).
 * - If the tournament is paused, we do NOT advance.
 *
 * @param {any} state
 * @param {number} nowMs
 * @returns {{didAdvance: boolean; advancedCount: number}}
 */
export function normalizeLevelByTime(state, nowMs) {
  const t = state.tournament;

  if (!t.level_started_at) return { didAdvance: false, advancedCount: 0 };
  if (t.is_paused) return { didAdvance: false, advancedCount: 0 };

  let advancedCount = 0;
  const levels = Array.isArray(state.levels) ? state.levels : [];

  // We'll repeatedly "consume" full level durations until we land inside a level.
  // This is safe because MTT structures have a small number of levels.
  for (let safety = 0; safety < 200; safety++) {
    const cur = getCurrentLevel(state);
    if (!cur) return { didAdvance: advancedCount > 0, advancedCount };

    const durationMs = Math.max(0, Number(cur.duration_seconds || t.level_duration_seconds || 0) * 1000);
    const elapsedMs = Math.max(0, nowMs - Number(t.level_started_at) - Number(t.accumulated_pause_ms || 0));

    if (elapsedMs < durationMs) break;

    // If we've reached the end of all levels, mark finished and stop.
    const next = getNextLevel(state);
    if (!next) {
      t.status = "finished";
      // Keep timer at 0 and freeze at end.
      // We do NOT clear level_started_at because it is still useful to display "00:00".
      return { didAdvance: advancedCount > 0, advancedCount };
    }

    // Advance one level.
    advancedCount += 1;
    t.current_level_index = Number(t.current_level_index || 1) + 1;

    // Reset pause accumulation for the new level per spec.
    t.accumulated_pause_ms = 0;
    t.paused_at = null;
    t.is_paused = false;

    // Move level_started_at forward so that any "extra elapsed" carries into the next level.
    //
    // Example:
    // - Level duration: 20min
    // - Time elapsed since start: 45min
    // -> we want to land 5min into the 3rd level, not restart at 0.
    const extraElapsedMs = elapsedMs - durationMs;
    t.level_started_at = nowMs - extraElapsedMs;

    // Continue loop to handle multi-level skip.
  }

  if (advancedCount > 0) t.status = "running";
  return { didAdvance: advancedCount > 0, advancedCount };
}

