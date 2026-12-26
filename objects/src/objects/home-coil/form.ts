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

/** One closed thing that the line winds around: a room, a lock, or a chimney. */
export interface Body {
  /** Its middle on the ground. */
  x: number;
  z: number;
  /** Half of the ring's length and depth on the ground, and how square it is. */
  halfLength: number;
  halfDepth: number;
  squareness: number;
  /** Half of the length that no height takes away. The roof then closes to a ridge, not to a point. */
  ridge: number;
  /** Width of the ring at each height, as a share of its width on the ground. */
  outline: readonly (readonly [height: number, share: number])[];
  /** How far the middle of the ring has moved at the top, in meters. */
  lean: readonly [x: number, z: number];
  /** Height at which the line ends. */
  top: number;
  /** An unfinished wall climbs from the first height to the second and then breaks off. */
  rim?: readonly [low: number, high: number];
  /** Height at which the line begins, for what stands on a roof. */
  from?: number;
  /** Where the line begins, in degrees from the front over the right end. */
  start: number;
  /** Thickness of the wall in the middle and at its rim. */
  thickness: readonly [number, number];
}

/** Which of three houses it is. The seed decides, as the choice of a household would. */
export type PlanNumber = 0 | 1 | 2;

export interface Form {
  isBorn: boolean;
  isIce: boolean;
  weight: 0 | 1 | 2;
  isFrigid: boolean;
  plan: PlanNumber;
  /** Drawn like the others, then turned over: its window is at the right and its door at the left. */
  isMirrored: boolean;
  /** Height by which the house stands clear of frozen ground. */
  lift: number;
  /** Height of the living floor. */
  floor: number;
  /** The living room is always in this one. */
  main: Body;
  /** A second one beside it: the lock of the born, or what the landed have not finished yet. */
  annex?: Body;
  chimneys: readonly Body[];
  doorIn: 'main' | 'annex';
  /** Height of one course. */
  course: number;
  window: { x: number; y: number; width: number; height: number; radius: number };
  /** Another window to the same side, for a long house. */
  second?: { x: number; y: number; width: number; height: number; radius: number };
  /** From the outer face of the coils to the glass. */
  recess: number;
  hood: number;
  door: { x: number; z: number; width: number; height: number; floor: number };
  room: {
    ceiling: number;
    left: number;
    right: number;
    depth: number;
    /** Height of a second window above the floor, where the room is tall enough for one. */
    highPort?: number;
  };
  /** What the line does outside the walls. */
  arm: 'none' | 'stair' | 'windbreak' | 'winding';
  /** Moves the house, so that its yard lies on its own ground. */
  shift: number;
}

type Level = 0 | 1 | 2;
type Outline = Body['outline'];
const by = <T>(weight: Level, light: T, usual: T, heavy: T): T =>
  ([light, usual, heavy] as const)[weight];

/**
 * A wall that leans in a little and then closes as a vault. People from Earth know both, so they
 * told the machine to do one and then the other: a shoulder stays where they meet.
 */
function vault(wallTop: number, top: number, shoulder: number, close: number): Outline {
  const steps = [0, 0.22, 0.45, 0.65, 0.81, 0.92, 0.98, 1];
  return [
    [0, 1],
    [wallTop * 0.5, mix(1, shoulder, 0.42)],
    ...steps.map((t): [number, number] => [
      mix(wallTop, top, t),
      close + (shoulder - close) * (1 - t ** 2.1) ** 0.62,
    ]),
  ];
}

/** Raises an outline that was drawn for warm ground. Its foot stays where it is. */
const lifted = (outline: Outline, lift: number): Outline =>
  outline.map(([y, share]) => [y + lift * clamp01(y), share] as const);

/** The three homes of the landed: a tower with a stair, a long house, and one that still grows. */
function landedBodies(
  plan: PlanNumber,
  weight: Level,
  thickness: Body['thickness'],
): Pick<Form, 'main' | 'annex'> {
  const common = { x: 0, z: 0, thickness, start: 84 };
  if (plan === 0) {
    const top = by(weight, 5.7, 4.15, 3.6);
    return {
      main: {
        ...common,
        halfLength: by(weight, 4.55, 4.9, 5.2),
        halfDepth: by(weight, 3.3, 3.4, 3.55),
        squareness: 2.45,
        ridge: 0.5,
        outline: vault(by(weight, 3.5, 2.3, 2.25), top, by(weight, 0.91, 0.9, 0.87), 0.14),
        lean: [-0.75, -0.45],
        top,
      },
    };
  }
  if (plan === 1) {
    const top = by(weight, 4.15, 3.5, 3.4);
    return {
      main: {
        ...common,
        start: 112,
        halfLength: 6.05,
        halfDepth: by(weight, 2.9, 3, 3.15),
        squareness: 3.1,
        ridge: 4.5,
        outline: vault(by(weight, 2.75, 2.15, 2.25), top, by(weight, 0.93, 0.91, 0.87), 0.07),
        lean: [0, -0.3],
        top,
      },
    };
  }
  const top = by(weight, 5.3, 4.05, 3.6);
  return {
    main: {
      ...common,
      x: 0.75,
      start: 236,
      halfLength: 3.9,
      halfDepth: 3.6,
      squareness: 2.1,
      ridge: 0,
      outline: vault(by(weight, 3.1, 2.25, 2.25), top, by(weight, 0.92, 0.9, 0.86), 0.15),
      lean: [0.25, -0.3],
      top,
    },
    annex: {
      ...common,
      x: -3.95,
      z: -1.55,
      // It breaks off at the front, where one can look in over the low end.
      start: 325,
      halfLength: 2.35,
      halfDepth: 2.35,
      squareness: 2,
      ridge: 0,
      outline: [
        [0, 1],
        [3, 0.94],
      ],
      lean: [0, 0],
      top: by(weight, 3.3, 2.35, 1.55),
      rim: by(weight, [0.8, 3.2], [0.62, 2.25], [0.45, 1.45]),
    },
  };
}

/** The three homes of the born: one vessel, two that grew together, and a long one that breathes twice. */
function bornBodies(
  plan: PlanNumber,
  weight: Level,
  thickness: Body['thickness'],
): Pick<Form, 'main' | 'annex'> & { chimneys: Body[] } {
  const common = { x: 0, z: 0, thickness, ridge: 0, start: 84 };
  if (plan === 0)
    return {
      chimneys: [],
      main: {
        ...common,
        halfLength: by(weight, 4.4, 5, 4.9),
        halfDepth: by(weight, 3.45, 3.65, 3.55),
        squareness: by(weight, 2.15, 2.3, 2.3),
        // Swells out over its own foot, then runs up into the light well.
        outline: by<Outline>(
          weight,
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
            [0, 1.05],
            [1.1, 0.97],
            [1.9, 0.87],
            [2.45, 0.67],
            [2.78, 0.4],
            [2.95, 0.24],
            [3.2, 0.21],
          ],
        ),
        lean: by(weight, [-0.9, -0.35], [-0.5, -0.3], [-0.6, -0.4]),
        top: by(weight, 8.4, 5.05, 3.2),
      },
    };
  if (plan === 1)
    return {
      chimneys: [],
      main: {
        ...common,
        x: -1.95,
        start: 96,
        halfLength: by(weight, 3.6, 3.85, 4),
        halfDepth: by(weight, 3.5, 3.6, 3.6),
        squareness: 2.15,
        outline: by<Outline>(
          weight,
          [
            [0, 0.92],
            [1.1, 0.99],
            [2.4, 1.03],
            [3.6, 0.84],
            [4.7, 0.52],
            [5.7, 0.3],
            [6.4, 0.22],
            [7, 0.3],
          ],
          [
            [0, 1.03],
            [0.9, 1],
            [2.1, 0.96],
            [3, 0.8],
            [3.75, 0.54],
            [4.3, 0.35],
            [4.7, 0.36],
          ],
          [
            [0, 1.04],
            [1.1, 0.97],
            [1.9, 0.87],
            [2.45, 0.68],
            [2.8, 0.42],
            [3.05, 0.31],
          ],
        ),
        // They lean apart, as two that share one root.
        lean: by(weight, [-0.75, -0.3], [-0.45, -0.25], [-0.2, -0.2]),
        top: by(weight, 6.95, 4.65, 3.05),
      },
      annex: {
        ...common,
        x: 3.35,
        z: by(weight, 0.35, 0.3, 0.2),
        start: 268,
        halfLength: by(weight, 2.35, 2.6, 2.75),
        halfDepth: by(weight, 2.5, 2.7, 2.85),
        squareness: 2.05,
        outline: by<Outline>(
          weight,
          [
            [0, 0.92],
            [1, 0.99],
            [2.2, 1.03],
            [3.1, 0.84],
            [3.9, 0.52],
            [4.5, 0.32],
            [5, 0.36],
          ],
          [
            [0, 1.03],
            [0.8, 1],
            [1.8, 0.96],
            [2.5, 0.78],
            [3.05, 0.5],
            [3.4, 0.36],
            [3.65, 0.4],
          ],
          [
            [0, 1.05],
            [0.9, 0.98],
            [1.7, 0.86],
            [2.2, 0.64],
            [2.45, 0.42],
            [2.6, 0.33],
          ],
        ),
        lean: by(weight, [0.6, -0.3], [0.35, -0.25], [0.15, -0.2]),
        top: by(weight, 4.95, 3.6, 2.6),
      },
    };
  const roof = by(weight, 4.05, 3.2, 2.75);
  const chimney = (x: number, z: number, high: number, lean: number): Body => {
    const [wide, neck, lip] = by<[number, number, number]>(
      weight,
      [1.75, 0.44, 0.62],
      [1.7, 0.62, 0.78],
      [1.75, 0.98, 1],
    );
    const from = roof - by(weight, 0.75, 0.6, 0.45);
    const up = (share: number): number => mix(from, high, share);
    return {
      ...common,
      x,
      z,
      from,
      halfLength: wide,
      halfDepth: wide * 0.92,
      squareness: 2,
      outline: [
        [from, 1],
        [up(0.2), mix(neck / wide, 1, 0.62)],
        [up(0.45), mix(neck / wide, 1, 0.22)],
        [up(0.75), neck / wide],
        [high, lip / wide],
      ],
      lean: [lean, -0.1],
      top: high,
      thickness: [0.22, 0.22],
    };
  };
  return {
    main: {
      ...common,
      start: 90,
      halfLength: by(weight, 5.75, 5.9, 5.95),
      halfDepth: by(weight, 3.05, 3.2, 3.35),
      squareness: 2.5,
      ridge: 3.7,
      outline: by<Outline>(
        weight,
        [
          [0, 0.94],
          [1.1, 0.995],
          [2.3, 0.99],
          [3.1, 0.8],
          [3.65, 0.53],
          [3.93, 0.28],
          [4.05, 0.06],
        ],
        [
          [0, 1.03],
          [0.9, 1],
          [1.9, 0.95],
          [2.5, 0.77],
          [2.93, 0.5],
          [3.12, 0.27],
          [3.2, 0.06],
        ],
        [
          [0, 1.05],
          [1, 0.97],
          [1.75, 0.87],
          [2.25, 0.67],
          [2.56, 0.42],
          [2.69, 0.22],
          [2.75, 0.06],
        ],
      ),
      lean: [0, -0.2],
      top: roof,
    },
    chimneys: [
      chimney(-2.65, -0.15, by(weight, 6.9, 4.75, 3.35), by(weight, -0.55, -0.2, 0)),
      chimney(2.35, -0.2, by(weight, 5.7, 4.05, 3.1), by(weight, 0.4, 0.15, 0)),
    ],
  };
}

const raised = (body: Body, lift: number): Body => ({
  ...body,
  outline:
    body.from === undefined
      ? lifted(body.outline, lift)
      : body.outline.map(([y, w]) => [y + lift, w]),
  top: body.top + lift,
  ...(body.from !== undefined && { from: body.from + lift }),
  ...(body.rim && { rim: [body.rim[0] + lift, body.rim[1] + lift] as const }),
});

export function planForm(values: ParameterValues, plan: PlanNumber): Form {
  const isBorn = (values.hands ?? 0) >= 0.5;
  const isFrigid = (values.frigid ?? 0) >= 0.5;
  const isIce = (values.matter ?? 0) >= 0.5;
  const weight = Math.round(values.weight ?? 1) as Level;
  // Cold air has to run out under the floor, or the house would melt its own ground.
  const lift = isFrigid ? 0.62 : 0;
  const deep = isFrigid ? 0.16 : 0;
  const floor = 0.28 + lift;
  // Slush sags before it freezes, so its coils are fatter.
  const fat = isIce ? 1.3 : 1;
  const common = { isBorn, isIce, weight, isFrigid, plan, lift, floor, isMirrored: plan === 1 };
  const deeper = ([a, b]: readonly [number, number]): [number, number] => [a + deep, b + deep];
  if (!isBorn) {
    // The same houses as on Mars, printed a little thinner or a little thicker. Window, door, and
    // steps have the sizes of Earth, whatever a step costs here.
    const { main, annex } = landedBodies(
      plan,
      weight,
      deeper(by(weight, [0.38, 0.5], [0.46, 0.6], [isFrigid ? 0.5 : 0.62, isFrigid ? 0.6 : 0.74])),
    );
    const window = { y: floor + 1.32, width: 2.12, height: 1.2, radius: 0.24 };
    const ceiling = by(weight, 2.8, 2.45, 2.22);
    return {
      ...common,
      main: raised(main, lift),
      annex: annex && raised(annex, lift),
      chimneys: [],
      doorIn: 'main',
      course: by(weight, 1, 1, 1.12) * fat,
      window: { ...window, x: [-1.5, -2.75, 0.1][plan]! },
      ...(plan === 1 && {
        second: { x: 0.5, y: floor + 1.4, width: 1.2, height: 0.86, radius: 0.22 },
      }),
      recess: 0.74 + deep,
      hood: by(weight, 0.42, 0.34, 0.24),
      door: {
        x: [2.62, 3.75, 4.7][plan]!,
        z: [3, 3, 0.55][plan]!,
        width: 1.9,
        height: 2.52,
        floor: 0.12,
      },
      room: [
        {
          ceiling: by(weight, 3.7, 2.45, 2.22),
          left: 2.7,
          right: 1.75,
          depth: 4.5,
          highPort: weight === 0 ? 2.85 : undefined,
        },
        { ceiling, left: 2.65, right: 2.05, depth: 4.1 },
        { ceiling: by(weight, 3.1, 2.45, 2.22), left: 2.1, right: 1.85, depth: 4.5 },
      ][plan]!,
      arm: (['stair', 'windbreak', 'none'] as const)[plan],
      shift: [-0.7, -0.3, -0.25][plan]!,
    };
  }
  const { main, annex, chimneys } = bornBodies(
    plan,
    weight,
    deeper(by(weight, [0.3, 0.3], [0.42, 0.42], [isFrigid ? 0.6 : 0.72, isFrigid ? 0.6 : 0.72])),
  );
  return {
    ...common,
    // The two that grew together stay as they are; the long one is turned over.
    isMirrored: plan === 2,
    main: raised(main, lift),
    annex: annex && raised(annex, lift),
    chimneys: chimneys.map((body) => raised(body, lift)),
    doorIn: annex ? 'annex' : 'main',
    course: by(weight, 0.92, 1, 1.3) * fat,
    window: {
      x: [by(weight, -1.35, -1.5, -1.5), -2.15, -2.75][plan]!,
      y: floor + by(weight, 1.42, 1.22, 1.12),
      width: by(weight, 1.72, 2.05, 2),
      height: by(weight, 1.62, 1.3, 1.08),
      radius: by(weight, 0.8, 0.6, 0.42),
    },
    recess: by(weight, 0.56, 0.62, 0.78) + deep,
    hood: by(weight, 0.72, 0.36, 0.02),
    door: {
      x: [by(weight, 2.35, 2.75, 2.6), 3.45, 2.95][plan]!,
      z: 3,
      width: by(weight, 0.78, 0.95, 1.15),
      height: by(weight, 2.55, 2.02, 1.68),
      // Where a step is hard work, a ramp leads up to the door.
      floor: weight === 2 ? 0.4 : 0.16,
    },
    room: {
      ceiling: [by(weight, 4.3, 3.1, 2.12), by(weight, 3.7, 2.9, 2.12), by(weight, 2.9, 2.5, 2.1)][
        plan
      ]!,
      left: [by(weight, 2.75, 3, 2.8), 2.45, 2.55][plan]!,
      right: [1.7, 1.8, 2.05][plan]!,
      depth: [by(weight, 4.3, 4.5, 4.4), 4.5, 4.3][plan]!,
    },
    arm: plan === 0 && weight < 2 ? 'winding' : 'none',
    shift: weight === 2 ? -1.3 : [-0.7, -0.35, -0.2][plan]!,
  };
}

/** Width of the ring at a height: a smooth line through the given places. */
export function shareAt({ outline }: Body, y: number): number {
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
export function middleAt({ x, z, lean, top, from = 0 }: Body, y: number): [x: number, z: number] {
  const t = clamp01((y - from) / (top - from)) ** 1.7;
  return [x + lean[0] * t, z + lean[1] * t];
}

/** Half of the ring's length and depth at a height. */
export function halvesAt(body: Body, y: number): [length: number, depth: number] {
  const share = shareAt(body, y);
  return [mix(body.ridge, body.halfLength, share), body.halfDepth * share];
}

/** Below 1 inside the ring at a height, when the ring is drawn in by a margin. */
export function insideRing(body: Body, x: number, y: number, z: number, margin: number): number {
  const [cx, cz] = middleAt(body, y);
  const [length, depth] = halvesAt(body, y);
  return (
    Math.abs((x - cx) / Math.max(0.05, length - margin)) ** body.squareness +
    Math.abs((z - cz) / Math.max(0.05, depth - margin)) ** body.squareness
  );
}
