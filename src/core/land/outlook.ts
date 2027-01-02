/**
 * What somebody sees who stands at a place: the skyline all around, what of the land lies before it, and
 * how much of it is far, high, or water. Nobody has rated a place by hand. All follows from the heights.
 *
 * Distances are those of the picture, whose planet is small, so its land bends away sooner than that
 * of the real one. That is what a visitor will see, and so it is what counts here.
 */

import { asin, atan2, clamp, cos, exp, hypot, PI, power, sin, smoothstep } from '../math.ts';
import type { PlanetFacts } from '../planet/physics.ts';
import type { LandShape } from './shape.ts';
import { frameAt, type Terrain, type Vector } from './terrain.ts';

/** Height of the eyes of a person, in meters. */
export const EYE_METERS = 1.7;

/** What can be seen in one direction. Angles are in degrees above the level of the eye. */
export interface Ray {
  /** Compass direction, in degrees from north over east. */
  heading: number;
  /** Where the sky begins. */
  skyline: number;
  /** How far away the land is that meets the sky, in meters. */
  farthest: number;
  /** How high in the picture land stands that is farther away than `FAR`, or water, in degrees. */
  far: number;
  water: number;
  /** The same for bare rock that stands as a wall. */
  wall: number;
  /** Lines of land behind each other. The first one is where the ground at one's feet ends. */
  layers: number;
  /** Meters by which the land in sight falls below the place. */
  fall: number;
  /** Highest rise of land over the place that can be seen, in meters. */
  rise: number;
}

/** Closer than this, land is the ground that one stands on, in meters. */
const FAR = 250;
/** Distance to the first look and from one to the next, as a ratio. */
const FIRST = 9;
/** A line of land only counts as one if so much of it can be seen, in degrees. */
const THIN = 0.12;

const DEGREE = 180 / PI;

/** A direction from the middle of the planet, so many meters away toward a heading in degrees. */
export function walkFrom(up: Vector, radius: number, heading: number, meters: number): Vector {
  const { east, south } = frameAt(up, 1);
  const turn = heading / DEGREE;
  const [e, s] = [sin(turn), -cos(turn)];
  const angle = meters / radius;
  const [near, far] = [cos(angle), sin(angle)];
  return [
    up[0] * near + (east[0] * e + south[0] * s) * far,
    up[1] * near + (east[1] * e + south[1] * s) * far,
    up[2] * near + (east[2] * e + south[2] * s) * far,
  ];
}

/** Meters between two directions, along the ground. */
export function metersBetween(a: Vector, b: Vector, radius: number): number {
  return 2 * radius * asin(clamp(hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2, 0, 1));
}

/**
 * Optical depth overhead as the picture shows it. Beyond about one, a sky is pale all over, and more
 * of it hardly changes that. But the air of the picture is a tenth as high as real air, so a level
 * look crosses ten times too much of it, and a town 200 m away would drown in 20 bar or in heavy
 * dust. In nature one sees for kilometers there.
 */
function skyDepth(real: number, { clear, most }: { clear: number; most: number }): number {
  return real <= clear ? real : most - (most - clear) * exp((clear - real) / (most - clear));
}
/** The same for gas. Titan, with the densest clear air of the presets, has 1.15 in green. */
export const shownGas = (real: number): number => skyDepth(real, { clear: 1.2, most: 2.2 });
/** The same for dust and mist. The dustiest calm air among the presets has 0.6. */
export const shownHaze = (real: number): number => skyDepth(real, { clear: 0.8, most: 1.7 });

/**
 * Distance at which haze leaves a twentieth of what one could see, in meters of the picture. Its air
 * is as shallow as its planet is small, and `look.ts` lays the depth that the parameters name into it.
 */
export function sightMeters(facts: PlanetFacts): number {
  const height = clamp(560 + 29 * facts.scaleHeightKilometers, 600, 1500);
  const haze = 0.62 * shownHaze(facts.hazeOpticalDepth) + facts.site.smogAbove;
  return (
    3 / Math.max((0.9 * haze) / height + shownGas(facts.rayleighOpticalDepth[1]) / height, 1e-5)
  );
}

/** How somebody looks around. */
export interface Sight {
  /** Compass directions, in degrees. */
  headings: readonly number[];
  /** Distance from one look to the next along a ray, as a ratio. */
  step: number;
  /** The highest ground of the planet, in meters. */
  highest: number;
  /** Distance at which haze has swallowed the land, in meters. */
  sight: number;
}

/** Compass directions all around, in degrees. */
export const allAround = (count: number): number[] =>
  Array.from({ length: count }, (_, i) => (i / count) * 360);

/** Looks around from a place. `highest` is the highest ground of the planet, in meters. */
export function lookAround(
  terrain: Terrain<LandShape>,
  up: Vector,
  { headings, step, highest, sight }: Sight,
): Ray[] {
  const R = terrain.look.radius;
  const own = terrain.sample(up, 2).height;
  const eye = R + own + EYE_METERS;
  const farthest = Math.min(1.6 * sight, 0.5 * R);
  return headings.map((heading) => {
    const ray: Ray = {
      heading,
      skyline: -90,
      farthest: 0,
      far: 0,
      water: 0,
      wall: 0,
      layers: 0,
      fall: 0,
      rise: 0,
    };
    let isHidden = false;
    let line = 0;
    for (let meters = FIRST; meters < farthest; meters *= step) {
      const angle = meters / R;
      const [near, far] = [cos(angle), sin(angle)];
      // Nothing that stands behind this place can still come into sight.
      const most = atan2((R + highest) * near - eye, (R + highest) * far) * DEGREE;
      if (most <= ray.skyline) break;
      const s = terrain.sample(walkFrom(up, R, heading, meters), Math.max(2, meters * (step - 1)));
      const from = R + s.height;
      const high = atan2(from * near - eye, from * far) * DEGREE;
      if (high <= ray.skyline) {
        isHidden = true;
        continue;
      }
      const seen = ray.skyline < -89 ? 0 : (high - ray.skyline) * exp((-4.5 * meters) / sight);
      // One line is over where the land falls out of sight, and the next one shows behind it.
      const before = isHidden ? 0 : line;
      line = before + seen;
      if (before <= THIN && line > THIN) ray.layers += 1;
      isHidden = false;
      ray.skyline = high;
      ray.farthest = meters;
      if (meters >= FAR) ray.far += seen;
      if (s.aboveSea < 0) ray.water += seen;
      if (s.rock > 0.5 && meters > 60) ray.wall += seen;
      ray.fall = Math.max(ray.fall, own - s.height);
      ray.rise = Math.max(ray.rise, s.height - own);
    }
    return ray;
  });
}

/** What one picture from a place would show. */
export interface Outlook {
  /** Where to look, in degrees from north over east. */
  heading: number;
  score: number;
  /** Means and extremes over the picture, as in `Ray`. */
  far: number;
  water: number;
  wall: number;
  layers: number;
  farthest: number;
  fall: number;
  rise: number;
  skyline: number;
  /** How much the skyline rises and falls, in degrees. */
  uneven: number;
  /** Angle between the middle of the picture and the low star, in degrees. Null without light. */
  fromStar: number | null;
  /** Hour at which it stands there, from 0 to 1. */
  clock: number | null;
  /** Whether a giant stands in the picture. */
  hasGiant: boolean;
}

/** Bodies in the sky that a picture can have: where they stand, in degrees. */
export interface InSky {
  heading: number;
  height: number;
  width: number;
}

/** A star that stands low, and the hour at which it does. */
export interface LowStar extends InSky {
  clock: number;
}

/** Sky that a picture still holds above the skyline, in degrees, for an eye that looks for a giant. */
export const OVER_SKYLINE = 23;
/** Half of the width of a picture, in degrees. */
const HALF = 32;

const turn = (from: number, to: number): number =>
  Math.abs(((((to - from) % 360) + 540) % 360) - 180);

/** The best direction to look, out of all from a place, or what one direction shows. */
export function bestOutlook(
  rays: readonly Ray[],
  stars: readonly LowStar[],
  giant: InSky | null,
  only: number | null = null,
): Outlook {
  let best: Outlook | null = null;
  // A low star behind a hill lights nothing.
  const shining = stars.filter(({ heading, height }) => {
    const before = rays.filter((ray) => turn(ray.heading, heading) < 540 / rays.length);
    return before.every(({ skyline }) => skyline < height);
  });
  for (const heading of only === null ? rays.map((ray) => ray.heading) : [only]) {
    const inside = rays.filter((ray) => turn(ray.heading, heading) <= HALF);
    const mean = (of: (ray: Ray) => number): number =>
      inside.reduce((sum, ray) => sum + of(ray), 0) / inside.length;
    const most = (of: (ray: Ray) => number): number => Math.max(...inside.map(of));
    const skyline = mean((ray) => ray.skyline);
    // A slope that only leans has a dull skyline, however high it is on one side.
    const across = (ray: Ray): number => ((ray.heading - heading + 540) % 360) - 180;
    const wide = mean((ray) => across(ray) * across(ray));
    const lean = mean((ray) => across(ray) * ray.skyline) / Math.max(wide, 1);
    const uneven = Math.sqrt(
      mean((ray) => {
        const off = ray.skyline - skyline - lean * across(ray);
        return off * off;
      }),
    );
    const far = mean((ray) => Math.min(ray.far, 16));
    const water = mean((ray) => Math.min(ray.water, 6));
    const wall = mean((ray) => Math.min(ray.wall, 14));
    const layers = mean((ray) => Math.min(ray.layers, 5));
    const high = most((ray) => ray.skyline);
    const hasGiant =
      giant !== null &&
      turn(heading, giant.heading) < HALF - 4 &&
      giant.height > skyline &&
      giant.height + giant.width / 2 < skyline + OVER_SKYLINE;
    // A place in the shadow of a hill is dark, and so is all around it that the hill hides.
    let light = stars.length > 0 ? -18 : 0;
    let [fromStar, clock]: [number | null, number | null] = [null, null];
    for (const star of shining) {
      const away = turn(heading, star.heading);
      // From the side, light draws every edge. From behind the eye, it draws none.
      const side = 0.35 + 0.65 * power(sin((Math.min(away, 150) / 150) * PI), 0.7);
      // Close to the star in the sky, a giant is a thin sickle or none at all.
      const full = hasGiant ? smoothstep(20, 130, turn(giant.heading, star.heading)) : 0;
      const gain = 14 * side + (hasGiant ? full * (6 + 10 * smoothstep(1, 12, giant.width)) : 0);
      if (gain <= light) continue;
      light = gain;
      [fromStar, clock] = [away, star.clock];
    }
    const score =
      // Land that fills the picture beyond the ground at one's feet counts most.
      28 * smoothstep(0.5, 9, far) +
      16 * smoothstep(1.2, 3.6, layers) +
      22 * smoothstep(0.4, 3.4, uneven) +
      10 * smoothstep(0.2, 2.5, water) +
      16 * smoothstep(0.5, 6, wall) +
      6 *
        smoothstep(
          400,
          5000,
          mean((ray) => ray.farthest),
        ) +
      light -
      // Whoever has to look up at a wall sees no land.
      30 * smoothstep(17, 32, high) -
      30 * smoothstep(8, 20, skyline);
    if (best && best.score >= score) continue;
    best = {
      heading,
      score,
      far,
      water,
      wall,
      layers,
      farthest: most((ray) => ray.farthest),
      fall: most((ray) => ray.fall),
      rise: most((ray) => ray.rise),
      skyline,
      uneven,
      fromStar,
      clock,
      hasGiant,
    };
  }
  return best!;
}
