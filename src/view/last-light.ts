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
const AHEAD = { from: 60, to: 9000, grows: 1.5 } as const;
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

/**
 * Sine of the height at which the star still lights so large a share of the land in view. What fills much of
 * the picture counts for much, so a far ridge alone is not enough.
 */
export function lastLightOn(watcher: Watcher, toward: number, share: number): number {
  const { x, y, z, heading, ground } = watcher;
  const places: { sine: number; fills: number }[] = [];
  for (const aside of ASIDE) {
    const [east, south] = [Math.sin(heading + aside), Math.cos(heading + aside)];
    let steepest = -LOWEST;
    for (let far: number = AHEAD.from; far < AHEAD.to; far *= AHEAD.grows) {
      const at = [x + east * far, z + south * far] as const;
      const high = ground(...at, far * COARSE);
      const slope = (high - y) / far;
      // What lies behind something nearer, or below the picture, is not in it.
      if (slope <= steepest) continue;
      places.push({
        sine: horizonFrom(watcher, [at[0], high + 2, at[1]], toward),
        fills: slope - steepest,
      });
      steepest = slope;
    }
  }
  places.sort((a, b) => a.sine - b.sine);
  const whole = places.reduce((sum, { fills }) => sum + fills, 0);
  let lit = 0;
  for (const { sine, fills } of places) {
    lit += fills;
    if (lit >= share * whole) return sine;
  }
  return 0;
}
