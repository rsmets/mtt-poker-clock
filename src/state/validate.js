/*
  Validation rules (in-memory).

  We use these to:
  - Disable dangerous actions
  - Show warnings in the Admin UI

  IMPORTANT:
  - Validation does NOT mutate state.
  - Validation returns both "errors" (hard invalid) and "warnings" (soft issues).
*/

/**
 * @param {any} state
 * @returns {{errors: string[]; warnings: string[]}}
 */
export function validateState(state) {
  const errors = [];
  const warnings = [];

  const t = state.tournament;
  const e = state.entrants;

  if (!t.name || !String(t.name).trim()) warnings.push("Tournament name is empty.");

  if (!(Number(t.starting_stack) > 0)) errors.push("Starting stack must be > 0.");

  const total = Number(e.total_entrances);
  const remaining = Number(e.players_remaining);

  // Once the tournament is started, total entrances must be >= 1.
  if (t.level_started_at && !(total >= 1)) errors.push("Total entrances must be >= 1 once the tournament starts.");

  if (!(remaining >= 0)) errors.push("Players remaining must be >= 0.");
  if (!(total >= 0)) errors.push("Total entrances must be >= 0.");
  if (remaining > total) errors.push("Players remaining cannot exceed total entrances.");

  // Prizes gate: only after registration is closed.
  if (state.prizes.enabled && !t.registration_closed_at) {
    errors.push("Cannot enable prizes until registration is closed.");
  }

  // Level validations:
  const levels = Array.isArray(state.levels) ? state.levels : [];
  if (levels.length === 0) errors.push("At least one level is required.");

  // Validate blinds increase across non-break levels (warning by default because overrides are allowed).
  let lastBB = 0;
  for (const lvl of levels) {
    if (!lvl) continue;
    const isBreak = Boolean(lvl.is_break);
    const bb = Number(lvl.big_blind || 0);
    const sb = Number(lvl.small_blind || 0);
    if (!isBreak) {
      if (sb <= 0 || bb <= 0) errors.push(`Level ${lvl.index}: blinds must be > 0 for non-break levels.`);
      if (sb >= bb) errors.push(`Level ${lvl.index}: small blind must be < big blind.`);
      if (bb < lastBB) warnings.push(`Level ${lvl.index}: big blind decreased vs previous playable level.`);
      lastBB = Math.max(lastBB, bb);
    }

    const dur = Number(lvl.duration_seconds || 0);
    if (!(dur > 0)) errors.push(`Level ${lvl.index}: duration must be > 0 seconds.`);
  }

  return { errors, warnings };
}

