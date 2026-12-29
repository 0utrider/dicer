/**
 * The cat eyes' lids and pupils: pure, no three import. live.js steps it per die and writes
 * uCatLid (0 open ... 1 shut) and uCatPupil (0 slit ... 1 wide).
 * - In flight the pupils open wide with the spin and the eyes never blink; once the die is calm
 *   they narrow to slits.
 * - A slow blink follows soon after the landing (dice may leave the table within seconds), the
 *   next ones BLINK.gap apart. `random` spreads both, so a handful of dice does not blink in step.
 * - An inside flare (a crit) holds the pupils wide. Reduced motion: open eyes, slits, nothing moves.
 */
export const BLINK = Object.freeze({
  /** seconds: lids fall, rest shut, rise (slower than they fell) */
  fall: 0.42,
  shut: 0.16,
  rise: 0.62,
  /** seconds from calm to the first blink, and between blinks: [least, most] */
  first: [0.35, 0.9],
  gap: [2.6, 4.2],
});
/** Spin (rad/s) under which the die counts as calm, and the spin that opens the pupils fully. */
export const CALM_SPIN = 0.6;
const WIDE_SPIN = 7;
const OPEN_TAU = 0.08;
const NARROW_TAU = 0.45;

const ease = (t) => t * t * (3 - 2 * t);

/** Lid position (0 open, 1 shut) `t` seconds into a blink. */
export function lidAt(t) {
  if (t <= 0) return 0;
  if (t < BLINK.fall) return ease(t / BLINK.fall);
  const up = t - BLINK.fall - BLINK.shut;
  if (up <= 0) return 1;
  return up < BLINK.rise ? 1 - ease(up / BLINK.rise) : 0;
}

const BLINK_SECONDS = BLINK.fall + BLINK.shut + BLINK.rise;
const between = ([a, b], random) => a + (b - a) * random();

export function createCatEyes(random = Math.random) {
  return { random, wait: between(BLINK.first, random), blink: -1, lid: 0, pupil: 0 };
}

/** Steps `s` by dt seconds. spin: the die's angular speed in rad/s; resting: the motion is easing out, so no new blink starts (the last frame drawn must not hold half-shut eyes). */
export function stepCatEyes(s, dt, { spin = 0, flare = 0, reduced = false, resting = false } = {}) {
  if (reduced) {
    s.lid = s.pupil = 0;
    return s;
  }
  const calm = spin < CALM_SPIN;
  const wide = Math.max(calm ? 0 : Math.min(1, spin / WIDE_SPIN), Math.min(1, flare));
  s.pupil += (wide - s.pupil) * (1 - Math.exp(-dt / (wide > s.pupil ? OPEN_TAU : NARROW_TAU)));
  if (s.blink >= 0) {
    s.blink += dt;
    if (s.blink >= BLINK_SECONDS) {
      s.blink = -1;
      s.wait = between(BLINK.gap, s.random);
    }
  } else if (calm && !resting && (s.wait -= dt) <= 0) s.blink = 0;
  s.lid = lidAt(s.blink);
  return s;
}
