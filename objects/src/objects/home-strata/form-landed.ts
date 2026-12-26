import { Vector3 } from 'three';
import { clamp01, lerp, smoothstep } from '../../kit/shapes';
import { byWeight, type Case, glassOf, type LandedForm } from './form';
import type { Hole } from './openings';
import { Wall, wobble } from './wall';

/** Where the parts of a landed house stand along its front, counted from the middle of the window. */
export interface Front {
  /** Corners of the house. Beyond them a wing of the wall holds the soil back. */
  left: number;
  right: number;
  /** Ends of the wings. On the low front the crate holds the soil at the left, and there is none. */
  leftEnd: number;
  rightEnd: number;
  ridge: number;
  /** Heights at the corners and at the ridge. */
  eaves: readonly [left: number, right: number];
  peak: number;
  /** Middles of the piers that take the push of the soil under strong weight. */
  piers: readonly number[];
  /** Where a shed without a front leans on the wall, from here to its other end. */
  shed?: readonly [from: number, to: number];
}

export const WALL_THICKNESS = 0.8;
/** Middle of the window, and the face of the wall, which stands forward to leave the land its room. */
const WINDOW_X = [-2.34, 0.4] as const;
const FACE_Z = 2;

/** How much wider an opening is in the face of the wall than at its frame. */
export const WINDOW_SPLAY = 0.32;
export const SMALL_SPLAY = 0.17;

/** Height of the crate that is now the porch. Under strong weight it was cut down. */
export const crateHeight = ({ weight }: Case): number => (weight === 'heavy' ? 2.2 : 2.46);

function frontOf({ weight, plan }: Case): Front {
  const by = byWeight(weight);
  const isHeavy = weight === 'heavy';
  if (plan === 0) {
    const eave = by(3.7, 2.9, 2.35);
    return {
      left: -3.3,
      right: 7.75,
      leftEnd: -4.2,
      rightEnd: 8.8,
      ridge: 2.2,
      eaves: [eave, eave],
      peak: by(6.1, 4.5, 3.1),
      piers: isHeavy ? [-2.05, 4.4, 7.35] : [],
    };
  }
  return {
    left: -6.4,
    right: 4.9,
    leftEnd: -6.4,
    rightEnd: 5.75,
    ridge: -5.7,
    eaves: [by(4.1, 3.2, 2.78), by(3.45, 2.5, 2.36)],
    peak: by(4.5, 3.5, 2.95),
    piers: isHeavy ? [-2.24, 2.06] : [],
    shed: [by(3.05, 3.05, 3.3), 5.75],
  };
}

/** The roof line, then a step down to each wing, which crumbles toward its end. */
function roofLine({ left, right, leftEnd, rightEnd, ridge, eaves, peak }: Front) {
  const wing = (s: number, corner: number, end: number, eave: number): number =>
    eave * (0.72 - 0.3 * smoothstep(0.1, 1, clamp01((s - corner) / (end - corner)))) +
    0.03 * wobble(s * 2.2);
  return (s: number): number => {
    const roof =
      s < ridge
        ? lerp(eaves[0], peak, clamp01((s - left) / (ridge - left)))
        : lerp(eaves[1], peak, clamp01((right - s) / (right - ridge)));
    if (s > right)
      return lerp(roof, wing(s, right, rightEnd, eaves[1]), smoothstep(0, 0.34, s - right));
    if (s < left && leftEnd < left)
      return lerp(roof, wing(s, left, leftEnd, eaves[0]), smoothstep(0, 0.34, left - s));
    return roof;
  };
}

/**
 * Whoever came by ship builds the house that children draw on Earth, out of soil almost a meter
 * thick. Then the sky without air forces them to heap the land over it, and the land wins.
 */
export function createLandedForm(about: Case): LandedForm {
  const { weight, plan } = about;
  const by = byWeight(weight);
  const floor = by(0.34, 0.3, 0.14);
  const ceiling = floor + by(3.1, 2.45, 2.08);
  const front = frontOf(about);
  const { leftEnd, rightEnd, piers } = front;
  // A face that leans back needs a corner rounder than its lean, or its two sides would cross.
  const bend = (0.38 * Math.PI) / 2;
  const half = by(0.88, 0.7, 0.55);
  const window: Hole = {
    s: 0,
    a: by(1.44, 1.24, 1.16),
    b: half,
    y: floor + 0.72 + half,
    power: 5,
  };
  const crest = roofLine(front);
  const wall = new Wall({
    from: leftEnd - bend - 0.9,
    to: rightEnd + bend + WALL_THICKNESS - 0.1,
    heading: (s) =>
      s < leftEnd
        ? (Math.PI / 2) * clamp01((leftEnd - s) / bend)
        : (-Math.PI / 2) * clamp01((s - rightEnd) / bend),
    start: new Vector3(WINDOW_X[plan], 0, FACE_Z),
    crest,
    shoulder: () => 0.09,
    batter: by(0.06, 0.1, 0.15),
    top: () => WALL_THICKNESS,
    uprights: piers.flatMap((at) => [-0.4, -0.35, -0.29, 0.29, 0.35, 0.4].map((d) => at + d)),
    bulge: (s, y) => {
      const share = clamp01(y / crest(s));
      const pier = piers.reduce(
        (most, at) => Math.max(most, 1 - smoothstep(0.28, 0.41, Math.abs(s - at))),
        0,
      );
      // Nobody rams a wall quite straight by hand.
      return pier * 0.98 * Math.max(0, 1 - share * 1.02) + 0.022 * wobble(s * 0.9, y * 1.1);
    },
  });
  const door: Hole = {
    s: plan === 0 ? 2.95 : -3.95,
    y: floor + 1.0,
    a: 0.97,
    b: crateHeight(about) - 1.18,
    power: 8,
    base: floor - 0.08,
  };
  const port = by(0.38, 0.3, 0.2);
  // The gable has a second window from the ship, for the room of a child. The low front has a port.
  const small: Hole[] = [
    plan === 0
      ? { s: 5.9, y: window.y, a: by(0.72, 0.72, 0.78), b: by(0.66, 0.52, 0.4), power: 4 }
      : { s: by(2.32, 2.2, 2.85), y: window.y + 0.1, a: port, b: port, power: 2 },
  ];
  const glassDepth = by(0.42, 0.5, 0.56);
  const wide = (hole: Hole, more: number, power: number): Hole => ({
    ...hole,
    a: hole.a + more,
    b: hole.b + more,
    power,
  });
  return {
    about,
    wall,
    front,
    floor,
    ceiling,
    window,
    glassDepth,
    small,
    mouths: [
      wide(window, WINDOW_SPLAY, 6),
      ...small.map((hole) => wide(hole, SMALL_SPLAY, plan === 0 ? 5 : 2.6)),
    ],
    door,
    sill: floor,
    leaf: door,
    porchDepth: 1,
    vents: [],
    glass: glassOf(wall, window, glassDepth),
    glowing: [],
  };
}
