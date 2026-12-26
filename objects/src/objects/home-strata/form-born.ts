import { Vector3 } from 'three';
import { clamp01, lerp, smoothstep } from '../../kit/shapes';
import { type BornForm, byWeight, type Case, glassOf } from './form';
import type { Hole } from './openings';
import { bluntEnds, Wall, wobble } from './wall';

/** Where a plan puts its parts. Distances run along the front, from the middle of the window. */
interface Plan {
  start: Vector3;
  left: number;
  right: number;
  heading: (s: number) => number;
  door: number;
  crest: (s: number) => number;
  brim: (s: number) => number;
  ribs: readonly number[];
  vents: readonly number[];
}

/** Height of the blunt ends: a hand more than a seat, so that the bench runs out of the wall. */
const END = 0.62;
/** Half the thickness of the wall at its ends. */
const END_RADIUS = 0.42;
const DEPTH_OF_SITE = -4.72;

/** One curve out of the dune, long and flat to the right, where the wind comes from. */
function longArc({ weight }: Case, ceiling: number): Plan {
  const by = byWeight(weight);
  const [left, right] = [-6.9, 6.5];
  const peak = ceiling + by(1.35, 1.15, 0.72);
  const over = ceiling + by(0.95, 0.7, 0.55);
  return {
    start: new Vector3(0.16, 0, 1.4),
    left,
    right,
    heading: (s) => (s > 1.25 ? (s - 1.25) / 6.3 : s < -1.35 ? (s + 1.35) / 5.4 : 0),
    door: -3.8,
    crest: (s) => {
      const gentle = lerp(peak, over, smoothstep(0, 3.2, s + 3.6));
      if (s < -3.6) return lerp(END + 0.1, peak, smoothstep(left, -4.5, s));
      return lerp(gentle, END, smoothstep(-0.2, right - 0.1, s));
    },
    brim: (s) => by(1.6, 0, 0) * smoothstep(-6.2, -4.4, s) * (1 - smoothstep(0.5, 2.6, s)) ** 1.3,
    ribs: weight === 'heavy' ? [-2.12, 2.1] : [],
    vents: [-1.35, 0.35, 2.05],
  };
}

/** Two arcs that meet in a soft edge and hold one court between them. The second is for the door. */
function twoArcs({ weight }: Case, ceiling: number): Plan {
  const by = byWeight(weight);
  const [left, right] = [-8.8, 5];
  const peak = ceiling + by(1.3, 1.05, 0.7);
  const saddle = ceiling + by(-0.35, -0.3, -0.05);
  const second = ceiling + by(0.45, 0.42, 0.4);
  const [edge, wide] = [-3.25, 0.5];
  const main = (s: number): number =>
    s > 1.2 ? (s - 1.2) / 5.2 : s < -1.25 ? (s + 1.25) / 2.7 : 0;
  const beside = (s: number): number => 0.14 + Math.min(0, s + 4) / 3.95;
  return {
    start: new Vector3(1.66, 0, 1.3),
    left,
    right,
    heading: (s) => {
      if (s > edge + wide) return main(s);
      if (s < edge - wide) return beside(s);
      const t = (s - edge + wide) / (2 * wide);
      return lerp(beside(edge - wide), main(edge + wide), t * t * (3 - 2 * t));
    },
    door: -6.55,
    crest: (s) => {
      if (s > 0.2) return lerp(peak, END, smoothstep(0.2, right - 0.1, s));
      if (s > edge) return lerp(saddle, peak, smoothstep(edge, -0.6, s));
      if (s > -6) return lerp(saddle, second, smoothstep(edge, -5.5, s));
      return lerp(second, END + 0.1, smoothstep(-6.7, left, s));
    },
    brim: (s) =>
      by(1.35, 0, 0) * smoothstep(-2.6, -0.9, s) * (1 - smoothstep(0.7, 2.6, s)) +
      by(0.75, 0, 0) * smoothstep(-8.1, -6.9, s) * (1 - smoothstep(-6.2, -4.6, s)),
    ribs: weight === 'heavy' ? [2.1] : [],
    vents: [-1.75, -0.1, 1.55],
  };
}

/** The wall behind the house. It shows where the hand stopped and the land begins. */
function backWall(
  { weight, plan }: Case,
  floor: number,
): Pick<BornForm, 'back' | 'backEnds' | 'niche'> {
  const by = byWeight(weight);
  // As high as the bed that is dug toward it, so that enough earth lies over whoever sleeps.
  const high = floor + by(2.5, 2.05, 1.85);
  const eye = Math.min(1.7, high);
  // Behind two arcs it reaches farther around, to where the second one ends.
  const [left, right] = plan === 0 ? [-4.7, 4.3] : [-5.7, 5.9];
  // It bends less behind the long side of the room.
  const radiusAt = (s: number): number => (plan === 0 ? 7.6 : s < 0 ? 13 : 6.2);
  const line = bluntEnds({
    left,
    right,
    heading: (s) => Math.PI - s / radiusAt(s),
    radius: END_RADIUS,
    back: 0.4,
  });
  const middle = (left + right) / 2;
  const half = (right - left) / 2;
  const crest = (s: number): number => {
    const share = Math.abs(line.fold(s) - middle) / half;
    return lerp(high, 0.5, smoothstep(0.6, 1, share)) + 0.03 * wobble(s * 0.6, 5);
  };
  const batter = by(0.06, 0.12, 0.2);
  const shoulder = (s: number): number => Math.min(0.2, crest(s) * 0.4);
  return {
    back: new Wall({
      ...line,
      start: new Vector3(plan === 0 ? 0 : -0.2, 0, DEPTH_OF_SITE),
      crest,
      shoulder,
      batter,
      top: (s) => {
        const [y, round] = [crest(s), shoulder(s)];
        return lerp(0.3, END_RADIUS - round - batter * (y - round), line.nearness(s));
      },
    }),
    backEnds: { left, right },
    niche: {
      s: plan === 0 ? -1.4 : 2.6,
      y: eye * 0.68,
      a: 0.3,
      b: eye * 0.19,
      power: 2.4,
      base: eye * 0.52,
    },
  };
}

/** Whoever was born here lets the wall grow out of the land and end in it. */
export function createBornForm(about: Case): BornForm {
  const { weight, isFrigid, isIce } = about;
  const by = byWeight(weight);
  // Where the ground is as hard as rock, the floor stands clear of it, and one climbs into the warm
  // rooms from a lower door, so that the cold air stays at the sill.
  const sill = isFrigid ? by(0.45, 0.06, 0.1) : by(0.9, 0.06, 0.2);
  const floor = sill + (isFrigid ? 0.64 : by(0, 0.24, 0.1));
  const ceiling = floor + by(3.35, 2.66, 2.12);
  const window: Hole = {
    s: 0,
    a: by(0.86, 0.98, 1.3),
    b: by(1.28, 0.98, 0.64),
    y: floor + 0.44 + by(1.28, 0.98, 0.64),
    power: by(2, 2, 2.5),
  };
  const plan = (about.plan === 0 ? longArc : twoArcs)(about, ceiling);
  const { left, right, ribs } = plan;
  const line = bluntEnds({ left, right, heading: plan.heading, radius: END_RADIUS, back: 0.7 });
  const crest = (s: number): number => plan.crest(line.fold(s));
  const batter = by(0.03, 0.09, 0.2);
  const shoulder = (s: number): number => Math.min(by(0.14, 0.4, 0.5), crest(s) * 0.45);
  const door: Hole = {
    s: plan.door,
    a: by(0.72, 0.98, 1.02),
    b: by(0.95, 0.98, 0.6),
    y: sill + by(1.95, 1.36, 1.42),
    power: by(2, 2, 2.4),
    base: -1.1,
  };
  const wall = new Wall({
    ...line,
    start: plan.start,
    crest,
    shoulder,
    batter,
    // The wall is as thick as two arms are long, and its top shows that before the land begins.
    top: (s) => {
      const [y, round] = [crest(s), shoulder(s)];
      return lerp(0.3, END_RADIUS - round - batter * (y - round), line.nearness(s));
    },
    brim: (s) => plan.brim(s) * (isIce ? 0.55 : 1),
    brimFrom: 0.8,
    bulge: (s, y) => {
      if (s < left || s > right) return 0;
      const share = clamp01(y / Math.max(0.4, crest(s)));
      const rib = ribs.reduce((most, at) => {
        const wide = 0.34 + 0.24 * (1 - share);
        return Math.max(most, Math.max(0, 1 - ((s - at) / wide) ** 2) ** 0.6);
      }, 0);
      // The earth swells around the door, like a lip.
      const mouth = Math.exp(-(((s - door.s) / 1.5) ** 2)) * (1 - smoothstep(0.62, 0.98, share));
      const calm = smoothstep(left, left + 0.8, s) * (1 - smoothstep(right - 0.8, right, s));
      return (
        rib * 0.95 * (1 - share) ** 0.8 +
        calm * (mouth * by(0.12, 0.26, 0.1) + 0.02 * wobble(s * 1.1, y))
      );
    },
  });
  const glassDepth = isFrigid ? 0.62 : by(0.34, 0.42, 0.5);
  const small = smallOf(about, floor);
  return {
    about,
    wall,
    ends: { left, right },
    ...backWall(about, floor),
    floor,
    ceiling,
    window,
    glassDepth,
    small,
    mouths: [window, ...small],
    door,
    sill,
    leaf: {
      s: door.s,
      a: by(0.4, 0.52, 0.58),
      b: by(0.55, 0.52, 0.34),
      y: sill + by(1.82, 1.4, 1.36),
      power: door.power,
      base: sill,
    },
    porchDepth: isFrigid ? 1.15 : by(0.75, 1, 1.1),
    vents: isFrigid
      ? plan.vents.map((s) => ({ s, y: 0.06, a: 0.58, b: 0.38, power: 2.2, base: -1.1 }))
      : [],
    glass: glassOf(wall, window, glassDepth),
    glowing: [],
  };
}

function smallOf({ weight, plan }: Case, floor: number): Hole[] {
  const by = byWeight(weight);
  // As high as the eyes of a child.
  const low = { y: floor + by(0.8, 0.72, 0.6), a: 0.27, b: by(0.36, 0.27, 0.22), power: 2 };
  const high = { a: by(0.27, 0.36, 0.38), b: by(0.44, 0.36, 0.26), power: 2 };
  if (plan === 0)
    return [
      { ...high, s: by(2.55, 2.5, 3.05), y: floor + by(1.75, 1.28, 0.98) },
      { ...low, s: by(3.72, 3.65, 3.92) },
      ...(weight === 'heavy'
        ? []
        : [{ s: -1.88, y: floor + by(2.35, 1.95, 0), a: 0.2, b: by(0.3, 0.2, 0), power: 2 }]),
    ];
  return [
    // The second mouth, the window of whoever sleeps beside the door.
    {
      s: -4.45,
      y: floor + by(1.45, 1.12, 0.96),
      a: by(0.42, 0.5, 0.6),
      b: by(0.66, 0.5, 0.36),
      power: by(2, 2, 2.4),
    },
    { ...low, s: by(2.4, 2.55, 2.95), y: floor + by(1.1, 0.86, 0.72) },
  ];
}
