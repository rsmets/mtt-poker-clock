/*
  Formatting helpers (no dependencies).

  IMPORTANT: These functions are intentionally pure and side-effect free so they
  can be used in both rendering and validation without accidental state changes.
*/

/**
 * Formats a blind/stack number into poker-friendly compact notation:
 * - 1000 -> "1k"
 * - 1500 -> "1.5k"
 * - 10000 -> "10k"
 *
 * Notes:
 * - We keep one decimal place when needed (e.g. 1.5k) and strip trailing ".0".
 * - We DO NOT attempt million/billion suffixes; you can add them later if needed.
 *
 * @param {number} n
 * @returns {string}
 */
export function formatChips(n) {
  if (!Number.isFinite(n)) return "—";
  if (n === 0) return "0";
  if (Math.abs(n) < 1000) return String(Math.trunc(n));

  const k = n / 1000;
  // Use 1 decimal place only when it adds information.
  const withOneDecimal = Math.round(k * 10) / 10;
  const str = String(withOneDecimal);
  return (str.endsWith(".0") ? str.slice(0, -2) : str) + "k";
}

/**
 * Formats a duration in milliseconds into "mm:ss".
 * This is used for the big level countdown timer.
 *
 * @param {number} ms
 * @returns {string}
 */
export function formatMmSs(ms) {
  if (!Number.isFinite(ms)) return "--:--";
  const clamped = Math.max(0, Math.floor(ms));
  const totalSeconds = Math.floor(clamped / 1000);
  const mm = Math.floor(totalSeconds / 60);
  const ss = totalSeconds % 60;
  return `${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

/**
 * Human-friendly local time for history rows.
 *
 * @param {number} tsMs
 * @returns {string}
 */
export function formatClockTime(tsMs) {
  if (!Number.isFinite(tsMs)) return "—";
  try {
    return new Date(tsMs).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
  } catch {
    return "—";
  }
}

/**
 * Formats blinds line for display:
 * - "100 / 200"
 * - "500 / 1k (1k)" when ante > 0
 *
 * @param {{small_blind:number,big_blind:number,ante?:number}} level
 * @returns {string}
 */
export function formatBlinds(level) {
  const sb = formatChips(level.small_blind);
  const bb = formatChips(level.big_blind);
  const ante = Number(level.ante || 0) > 0 ? ` (${formatChips(level.ante)})` : "";
  return `${sb} / ${bb}${ante}`;
}

