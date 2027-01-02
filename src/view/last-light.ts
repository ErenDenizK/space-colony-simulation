/**
 * How long a low star still reaches the land before an eye. Hills take it from the valley first, and from
 * their own summits last. Where no air glows after it has set, that is all the light there is.
 */

/** Somebody who looks over land. `heading` is an angle around y, as `atan2(x, z)`. */
export interface Watcher {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Height of the ground at a place, leaving out what is smaller than `spacing` meters. */
  ground: (x: number, z: number, spacing: number) => number;
}

/** Looks to both sides of the heading, in radians, and how far along each, in meters. */
const ASIDE = [-0.48, -0.32, -0.16, 0, 0.16, 0.32, 0.48] as const;
const AHEAD = { from: 90, to: 9000, grows: 1.5 } as const;
/** How far below the horizon the picture ends, as a slope. */
const LOWEST = 0.3;
/** How far toward the star something may stand in its way, in meters. */
const SHADES = { from: 40, to: 12_000, grows: 1.35 } as const;
/** Hills and not stones count, so the ground is asked for as coarsely as this share of the distance. */
const COARSE = 1 / 15;

/** Sine of the height above which a star in the direction `toward` is seen from a place. */
export function horizonFrom(
  { ground }: Pick<Watcher, 'ground'>,
  [x, y, z]: readonly [number, number, number],
  toward: number,
): number {
  const [east, south] = [Math.sin(toward), Math.cos(toward)];
  let most = -1;
  for (let far: number = SHADES.from; far < SHADES.to; far *= SHADES.grows) {
    const rise = ground(x + east * far, z + south * far, far * COARSE) - y;
    most = Math.max(most, rise / Math.hypot(far, rise));
  }
  return most;
}

/** A part of the land in the picture. */
interface Patch {
  /** Sine of the height below which something hides the star from it. */
  horizon: number;
  /** Upward part of its normal, and the part that points toward the star on the level. */
  up: number;
  toward: number;
  /** How much of the picture it takes. */
  fills: number;
}

function patchesOf(watcher: Watcher, toward: number): Patch[] {
  const { x, y, z, heading, ground } = watcher;
  const patches: Patch[] = [];
  for (const aside of ASIDE) {
    const [east, south] = [Math.sin(heading + aside), Math.cos(heading + aside)];
    let steepest = -LOWEST;
    for (let far: number = AHEAD.from; far < AHEAD.to; far *= AHEAD.grows) {
      const at = [x + east * far, z + south * far] as const;
      const step = far * COARSE;
      const high = ground(...at, step);
      const slope = (high - y) / far;
      // What lies behind something nearer, or below the picture, is not in it.
      if (slope <= steepest) continue;
      const risesEast = (ground(at[0] + step, at[1], step) - high) / step;
      const risesSouth = (ground(at[0], at[1] + step, step) - high) / step;
      const up = 1 / Math.hypot(1, risesEast, risesSouth);
      patches.push({
        horizon: horizonFrom(watcher, [at[0], high + 2, at[1]], toward),
        up,
        toward: -up * (risesEast * Math.sin(toward) + risesSouth * Math.cos(toward)),
        fills: slope - steepest,
      });
      steepest = slope;
    }
  }
  return patches;
}

/**
 * Sine of the lowest height, up to `highest`, at which a star gives the land in view so large a `share` of its
 * full light on average. Slopes that face it get much from a low star, and a plain gets little. What fills
 * much of the picture counts for much, so a far ridge in the light is not enough.
 */
export function lastLightOn(
  watcher: Watcher,
  toward: number,
  share: number,
  highest: number,
): number {
  const patches = patchesOf(watcher, toward);
  const whole = patches.reduce((sum, { fills }) => sum + fills, 0);
  for (let sine = 0; sine < highest; sine += 0.005) {
    const level = Math.sqrt(1 - sine * sine);
    const light = patches.reduce((sum, patch) => {
      if (sine < patch.horizon) return sum;
      return sum + patch.fills * Math.max(0, patch.up * sine + patch.toward * level);
    }, 0);
    if (light >= share * whole) return sine;
  }
  return highest;
}
