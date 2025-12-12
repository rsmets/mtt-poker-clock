/*
  Sound alerts (stretch goal).

  Constraints:
  - No dependencies.
  - Must be optional-ish: browsers often block autoplay audio until a user gesture.
    So we fail quietly if the AudioContext cannot start.
*/

let audioCtx = null;

/**
 * Attempts to lazily create/resume an AudioContext.
 * If the browser blocks it (no user gesture), we return null and silently skip.
 *
 * @returns {Promise<AudioContext|null>}
 */
async function getAudioContext() {
  if (audioCtx) {
    try {
      if (audioCtx.state === "suspended") await audioCtx.resume();
      return audioCtx;
    } catch {
      return null;
    }
  }

  try {
    // @ts-ignore - Safari uses webkitAudioContext.
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
    if (audioCtx.state === "suspended") await audioCtx.resume();
    return audioCtx;
  } catch {
    audioCtx = null;
    return null;
  }
}

/**
 * Plays a short "beep" tone.
 *
 * @param {{frequencyHz?:number, durationMs?:number, gain?:number}} opts
 */
export async function beep(opts = {}) {
  const ctx = await getAudioContext();
  if (!ctx) return;

  const frequencyHz = Number.isFinite(opts.frequencyHz) ? opts.frequencyHz : 880;
  const durationMs = Number.isFinite(opts.durationMs) ? opts.durationMs : 140;
  const gainValue = Number.isFinite(opts.gain) ? opts.gain : 0.03;

  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.value = frequencyHz;

  const gain = ctx.createGain();
  gain.gain.value = gainValue;

  osc.connect(gain);
  gain.connect(ctx.destination);

  const now = ctx.currentTime;
  const dur = Math.max(0.02, durationMs / 1000);
  osc.start(now);
  osc.stop(now + dur);
}

