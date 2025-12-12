/*
  Derived values (computed in memory, not persisted).

  IMPORTANT:
  - This module does NOT mutate state.
  - It computes values needed by the UI from the persisted state model.
*/

import { getRemainingMs, getCurrentLevel, getNextLevel, getNextPlayableLevel } from "../timer/logic.js";

/**
 * @param {any} state
 * @param {number} nowMs
 * @returns {{
 *  entrants_total_chips: number;
 *  average_stack: number|null;
 *  current_level: any|null;
 *  next_level: any|null;
 *  next_playable_level: any|null;
 *  time_remaining_ms: number|null;
 * }}
 */
export function derive(state, nowMs) {
  const t = state.tournament;
  const entrants_total_chips = Number(t.starting_stack || 0) * Number(state.entrants.total_entrances || 0);

  const remainingPlayers = Number(state.entrants.players_remaining || 0);
  const average_stack =
    remainingPlayers > 0 ? Math.round(entrants_total_chips / remainingPlayers) : null;

  const current_level = getCurrentLevel(state);
  const next_level = getNextLevel(state);
  const next_playable_level = getNextPlayableLevel(state);

  const time_remaining_ms =
    t.level_started_at ? getRemainingMs(state, nowMs) : null;

  return {
    entrants_total_chips,
    average_stack,
    current_level,
    next_level,
    next_playable_level,
    time_remaining_ms
  };
}

