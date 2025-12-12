/*
  Default (seed) tournament state.

  Requirements:
  - On first load, initialize a demo tournament with the prompt's values.
  - Keep the shape close to the requested state model so future changes remain easy.

  NOTE:
  We store the full app state in one object (persisted as-is). This includes:
  - tournament: timing + registration
  - levels: editable level list
  - entrants: counts + audit history
  - prizes: ITM payouts configuration
  - ui: small client-only flags (locks, preferences). This is persisted too because
        "survive refresh" includes these UX safety settings.
*/

/**
 * @returns {any}
 */
export function createDemoState() {
  const now = Date.now();

  return {
    tournament: {
      name: "Demo MTT",
      // Status is informational for UI; the timer math is driven by timestamps.
      status: "setup", // setup | running | paused | reg_open | reg_closed | finished
      starting_stack: 20000,
      level_duration_seconds: 20 * 60,
      current_level_index: 1,
      // When the tournament hasn't started, level_started_at is null.
      level_started_at: null,
      is_paused: false,
      paused_at: null,
      accumulated_pause_ms: 0,
      registration_closed_at: null
    },

    levels: [
      { index: 1, duration_seconds: 20 * 60, small_blind: 100, big_blind: 200, ante: 0, is_break: false, label: "" },
      { index: 2, duration_seconds: 20 * 60, small_blind: 200, big_blind: 400, ante: 0, is_break: false, label: "" },
      { index: 3, duration_seconds: 20 * 60, small_blind: 300, big_blind: 600, ante: 0, is_break: false, label: "" },
      { index: 4, duration_seconds: 20 * 60, small_blind: 400, big_blind: 800, ante: 0, is_break: false, label: "" },
      { index: 5, duration_seconds: 10 * 60, small_blind: 0, big_blind: 0, ante: 0, is_break: true, label: "Break" },
      { index: 6, duration_seconds: 20 * 60, small_blind: 500, big_blind: 1000, ante: 1000, is_break: false, label: "" },
      { index: 7, duration_seconds: 20 * 60, small_blind: 600, big_blind: 1200, ante: 1200, is_break: false, label: "" },
      { index: 8, duration_seconds: 20 * 60, small_blind: 800, big_blind: 1600, ante: 1600, is_break: false, label: "" },
      { index: 9, duration_seconds: 20 * 60, small_blind: 1000, big_blind: 2000, ante: 2000, is_break: false, label: "" }
    ],

    entrants: {
      total_entrances: 100,
      players_remaining: 100,
      history: [
        {
          timestamp: now,
          field: "seed",
          delta: 0,
          note: "Seeded demo tournament"
        }
      ]
    },

    prizes: {
      enabled: false,
      itm_places: 0,
      payouts: []
    },

    ui: {
      // Once registration is closed, we default to locking total entrants edits.
      totalEntrancesLocked: true,
      // Stretch: allow mirroring on TV without accidental admin actions.
      readOnlyMode: false,
      // Stretch: sound alerts.
      soundEnabled: true
    }
  };
}

