import type { ParameterValues } from '../../contract';
import { clamp01, mix } from './plan-curve';

/**
 * Every number that a world or its builders decide. The rest of this folder only draws it.
 *
 * Two facts shape the wall. The air inside pushes outward with six tonnes on every square meter,
 * whatever a stone weighs here. And only mass overhead stops what falls from an open sky. Where
 * things are heavy, soil alone presses the room together. Where they are light, a rope laid into the
 * grooves has to hold it, and the coils may reach far.
 */
export interface Form {
  isBorn: boolean;
  isIce: boolean;
  weight: 0 | 1 | 2;
  isFrigid: boolean;
  /** Small windows beside the large one. */
  windows: number;
  /** Half of the ring's length and depth on the ground, and how square it is. */
  halfLength: number;
  halfDepth: number;
  squareness: number;
  /** Height by which the house stands clear of frozen ground. */
  lift: number;
  /** Height of the living floor. */
  floor: number;
  /** Width of the ring at each height, as a share of its width on the ground. */
  outline: readonly (readonly [height: number, share: number])[];
  /** How far the middle of the ring has moved at the top, in meters. */
  lean: readonly [x: number, z: number];
  /** Height of the rim: where the line begins to be the edge of the roof, and where it ends. */
  crest: readonly [low: number, high: number];
  /** A dome closes over the room and ends in a light well. Otherwise soil lies on the roof. */
  isDome: boolean;
  /** Inward lean of the face, per meter of height. */
  batter: number;
  /** Thickness of the wall in the middle and at its rim. */
  thickness: readonly [number, number];
  /** Height of one course. */
  course: number;
  window: { x: number; y: number; width: number; height: number; radius: number };
  /** From the outer face of the coils to the glass. */
  recess: number;
  hood: number;
  door: { x: number; width: number; height: number; floor: number };
  room: {
    ceiling: number;
    left: number;
    right: number;
    depth: number;
    /** Height of a second window above the floor, where the room is tall enough for one. */
    highPort?: number;
  };
  /** Moves the house back, so that its yard lies on its own ground. */
  shift: number;
}

type Level = 0 | 1 | 2;
const by = <T>(weight: Level, light: T, usual: T, heavy: T): T =>
  ([light, usual, heavy] as const)[weight];

export function planForm(values: ParameterValues): Form {
  const isBorn = (values.hands ?? 0) >= 0.5;
  const isFrigid = (values.frigid ?? 0) >= 0.5;
  const isIce = (values.matter ?? 0) >= 0.5;
  const weight = Math.round(values.weight ?? 1) as Level;
  const lift = isFrigid ? 0.52 : 0;
  const deep = isFrigid ? 0.16 : 0;
  const floor = 0.28 + lift;
  const size = values.size ?? 1;
  // Slush sags before it freezes, so its coils are fatter.
  const fat = isIce ? 1.3 : 1;
  const common = { isBorn, isIce, weight, isFrigid, lift, floor, windows: values.windows ?? 1 };
  if (!isBorn) {
    // The same house as on Mars, printed a little thinner or a little thicker. Its window, its door,
    // and its steps have the sizes of Earth, whatever a step costs here.
    return {
      ...common,
      halfLength: by(weight, 4.95, 5.25, 5.45) * size,
      halfDepth: by(weight, 3.3, 3.35, 3.5),
      squareness: 2.45,
      outline: [[0, 1]],
      lean: [0, 0],
      crest: by(weight, [3.1, 5.7], [2.55, 4.5], [2.35, 3.45]).map((y) => y + lift) as [
        number,
        number,
      ],
      isDome: false,
      batter: by(weight, 0.075, 0.105, isFrigid ? 0.115 : 0.17),
      thickness: by(
        weight,
        [0.38, 0.6],
        [0.46, 0.74],
        // Thicker than this the coils would meet each other inside the corners.
        [isFrigid ? 0.5 : 0.62, isFrigid ? 0.76 : 0.9],
      ).map((t) => t + deep) as [number, number],
      course: by(weight, 1, 1, 1.12) * fat,
      window: { x: -1.5, y: floor + 1.32, width: 2.12, height: 1.2, radius: 0.24 },
      recess: 0.74 + deep,
      hood: by(weight, 0.42, 0.34, 0.24),
      door: { x: 2.78, width: 1.9, height: 2.52, floor: 0.12 },
      room: {
        ceiling: by(weight, 3.7, 2.45, 2.22),
        left: 2.95,
        right: 1.75,
        depth: 4.5,
        highPort: weight === 0 ? 2.95 : undefined,
      },
      shift: -0.7,
    };
  }
  return {
    ...common,
    halfLength: by(weight, 4.4, 5.2, 5.4) * size,
    halfDepth: by(weight, 3.45, 3.65, 3.6),
    squareness: by(weight, 2.15, 2.3, 2.6),
    outline: by<Form['outline']>(
      weight,
      // Swells out over its own foot, then runs up into the light well.
      [
        [0, 0.92],
        [1.2, 0.985],
        [2.7, 1.04],
        [4.1, 0.85],
        [5.5, 0.5],
        [6.8, 0.265],
        [7.8, 0.19],
        [8.5, 0.26],
      ],
      [
        [0, 1.04],
        [0.8, 1],
        [2.1, 0.975],
        [3, 0.82],
        [3.8, 0.55],
        [4.4, 0.33],
        [4.8, 0.245],
        [5.15, 0.285],
      ],
      [
        [0, 1.03],
        [1.2, 0.975],
        [2.9, 0.84],
      ],
    ).map(([y, share]) => [y + lift * clamp01(y), share] as const),
    lean: by(weight, [-0.9, -0.35], [-0.5, -0.3], [0, 0]),
    crest: by(weight, [8.4, 8.4], [5.05, 5.05], [2.75, 2.75]).map((y) => y + lift) as [
      number,
      number,
    ],
    isDome: weight < 2,
    batter: 0,
    thickness: by(
      weight,
      [0.3, 0.3],
      [0.42, 0.42],
      [isFrigid ? 0.6 : 0.72, isFrigid ? 0.78 : 0.95],
    ).map((t) => t + deep) as [number, number],
    course: by(weight, 0.92, 1, 1.3) * fat,
    window: {
      x: by(weight, -1.35, -1.5, -1.5),
      y: floor + by(weight, 1.42, 1.22, 1.12),
      width: by(weight, 1.72, 2.05, 2),
      height: by(weight, 1.62, 1.3, 1.08),
      radius: by(weight, 0.8, 0.6, 0.42),
    },
    recess: by(weight, 0.56, 0.62, 0.78) + deep,
    hood: by(weight, 0.72, 0.36, 0.02),
    door: {
      x: by(weight, 2.35, 2.75, 2.85),
      width: by(weight, 0.78, 0.95, 1.15),
      height: by(weight, 2.55, 2.02, 1.68),
      floor: 0.16,
    },
    room: {
      ceiling: by(weight, 4.3, 3.1, 2.12),
      left: by(weight, 2.75, 3, 3.05),
      right: 1.7,
      depth: by(weight, 4.3, 4.5, 4.4),
    },
    shift: -0.7,
  };
}

/** Width of the ring at a height: a smooth line through the given places. */
export function shareAt({ outline }: Form, y: number): number {
  const last = outline.length - 1;
  if (y <= outline[0]![0]) return outline[0]![1];
  if (y >= outline[last]![0]) return outline[last]![1];
  const i = outline.findIndex(([height]) => height > y) - 1;
  const [a, b] = [outline[i]!, outline[i + 1]!];
  const slope = (k: number): number => {
    const [from, to] = [outline[Math.max(0, k - 1)]!, outline[Math.min(last, k + 1)]!];
    return (to[1] - from[1]) / (to[0] - from[0]);
  };
  const span = b[0] - a[0];
  const t = (y - a[0]) / span;
  return (
    a[1] * (1 + 2 * t) * (1 - t) ** 2 +
    slope(i) * span * t * (1 - t) ** 2 +
    b[1] * t * t * (3 - 2 * t) +
    slope(i + 1) * span * t * t * (t - 1)
  );
}

/** Middle of the ring at a height. */
export function middleAt({ lean, crest }: Form, y: number): [x: number, z: number] {
  const t = clamp01(y / crest[1]) ** 1.7;
  return [mix(0, lean[0], t), mix(0, lean[1], t)];
}

/** Below 1 inside the ring at a height, when the ring is drawn in by a margin. */
export function insideRing(form: Form, x: number, y: number, z: number, margin: number): number {
  const share = shareAt(form, y);
  const [cx, cz] = middleAt(form, y);
  const lost = margin + form.batter * y;
  return (
    Math.abs((x - cx) / Math.max(0.05, form.halfLength * share - lost)) ** form.squareness +
    Math.abs((z - cz) / Math.max(0.05, form.halfDepth * share - lost)) ** form.squareness
  );
}
