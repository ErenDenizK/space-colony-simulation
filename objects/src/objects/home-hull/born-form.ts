import type { Vector3 } from 'three';
import type { HomeDoorway } from '../../homes/doorway';
import { Husk, type HuskForm, type Opening } from './husk';
import { v3 } from './furnish';

export type WeightClass = 0 | 1 | 2;

/** What weight does to a husk. Heights count from the floor, in meters. */
interface Build {
  floor: number;
  profile: readonly (readonly [number, number])[];
  ribs: number;
  ribRadius: number;
  window: Pick<Opening, 'halfWidth' | 'halfHeight' | 'power'> & { y: number };
  door: Pick<Opening, 'halfWidth' | 'halfHeight' | 'power'>;
  /** Hoops that hold the ribs together. */
  hoops: readonly number[];
  gutter: number;
  /** Lower edge of the leaves over the tip. */
  leaves: number;
  nest: { radius: number; tall: number; ribs: number };
  lock: { radius: number; tall: number; ribs: number };
  /** Edge of the sleeping loft above the floor; 0 where nobody wants to climb. */
  loft: number;
}

const BUILDS: Record<WeightClass, Build> = {
  // Little weight: a tall lantern with few thin ribs, and a door as narrow as a hop.
  0: {
    floor: 1.8,
    profile: [
      [0.02, -0.82],
      [0.95, -0.66],
      [2.0, -0.1],
      [2.56, 0.85],
      [2.68, 1.6],
      [2.5, 2.8],
      [1.95, 3.95],
      [1.15, 5.0],
      [0.45, 5.8],
      [0.13, 6.4],
    ],
    ribs: 14,
    ribRadius: 0.034,
    window: { y: 1.48, halfWidth: 1.16, halfHeight: 0.92, power: 2.5 },
    door: { halfWidth: 0.4, halfHeight: 1.18, power: 3.2 },
    hoops: [0, 0.32, 2.85, 3.6, 4.5],
    gutter: 2.72,
    leaves: 4.3,
    nest: { radius: 1.32, tall: 0.62, ribs: 9 },
    lock: { radius: 1.0, tall: 0.62, ribs: 9 },
    loft: 2.75,
  },
  1: {
    floor: 1.2,
    profile: [
      [0.02, -0.58],
      [1.2, -0.46],
      [2.35, -0.03],
      [2.9, 0.75],
      [2.98, 1.35],
      [2.72, 2.35],
      [2.05, 3.2],
      [1.15, 3.9],
      [0.42, 4.4],
      [0.14, 4.85],
    ],
    ribs: 20,
    ribRadius: 0.042,
    window: { y: 1.36, halfWidth: 1.28, halfHeight: 0.82, power: 2.6 },
    door: { halfWidth: 0.47, halfHeight: 0.98, power: 3.2 },
    hoops: [-0.02, 0.24, 2.36, 2.9, 3.5],
    gutter: 2.42,
    leaves: 3.25,
    nest: { radius: 1.42, tall: 0.7, ribs: 11 },
    lock: { radius: 1.08, tall: 0.62, ribs: 11 },
    loft: 2.2,
  },
  // Much weight: a low basket with many stout ribs that hand their load to the deck at once.
  2: {
    floor: 0.62,
    profile: [
      [0.02, -0.34],
      [1.7, -0.28],
      [2.8, -0.03],
      [3.24, 0.55],
      [3.3, 1.05],
      [3.02, 1.85],
      [2.25, 2.42],
      [1.15, 2.76],
      [0.45, 2.95],
      [0.2, 3.15],
    ],
    ribs: 30,
    ribRadius: 0.056,
    window: { y: 1.14, halfWidth: 1.36, halfHeight: 0.7, power: 2.8 },
    door: { halfWidth: 0.56, halfHeight: 0.86, power: 3.4 },
    hoops: [-0.02, 0.16, 0.36, 1.98, 2.24, 2.5],
    gutter: 2.02,
    leaves: 2.2,
    nest: { radius: 1.4, tall: 0.84, ribs: 17 },
    lock: { radius: 1.16, tall: 0.86, ribs: 15 },
    loft: 0,
  },
};

/** The second plan: a lower house, with a garden beside it that is nearly as large. */
const TWIN = {
  wide: 0.88,
  tall: [0.8, 0.84, 0.92],
  garden: [
    { radius: 1.92, tall: 0.74, ribs: 12 },
    { radius: 2.06, tall: 0.76, ribs: 14 },
    { radius: 1.98, tall: 0.88, ribs: 16 },
  ],
} as const;

const LINING = 0.24;
/** At the window the lining comes forward to the pane, as the mouth of a gourd does. */
const LIP = 0.085;
const BOWS = [
  { heading: 2.08, reach: 5.15 },
  { heading: 0.2, reach: 6.45 },
] as const;

function twinOf(weight: WeightClass): Build {
  const build = BUILDS[weight];
  const tall = TWIN.tall[weight];
  return {
    ...build,
    profile: build.profile.map(([r, y]) => [r * TWIN.wide, y < 0 ? y : y * tall] as const),
    ribs: build.ribs - (weight === 2 ? 4 : 2),
    window: { ...build.window, y: build.window.y * 0.97, halfWidth: build.window.halfWidth * 0.94 },
    hoops: build.hoops.map((y) => (y > 1 ? y * tall : y)),
    gutter: build.gutter * tall,
    leaves: build.leaves * tall,
    nest: TWIN.garden[weight],
    lock: { ...build.lock, tall: build.lock.tall / tall },
    loft: 0,
  };
}

/** All measures of a home whose builders have never stood on a ground. */
export class BornForm {
  readonly build: Build;
  readonly floor: number;
  readonly lining = LINING;
  readonly main: Husk;
  readonly nest: Husk;
  readonly lock: Husk;
  /** How far the whole is moved along x to stand in the middle of its place. */
  readonly shift: number;

  constructor(
    readonly weight: WeightClass,
    readonly size: number,
    readonly smallWindows: number,
    /** Two husks of nearly one size below a double arch, instead of one with two buds. */
    readonly isTwin = false,
  ) {
    const build = isTwin ? twinOf(weight) : BUILDS[weight];
    this.build = build;
    const { floor, profile, ribs, window, door } = build;
    this.floor = floor;
    const wide = 1 + 0.03 * size;
    const passage = { halfWidth: 0.55, halfHeight: Math.min(0.94, door.halfHeight), power: 3 };
    const wayY = floor + passage.halfHeight + 0.08;
    const widest = Math.max(...profile.map(([r]) => r));
    // The two plans are laid out to opposite hands.
    const hand = isTwin ? -1 : 1;
    const smalls: Opening[] = [
      {
        turn: -0.95 * hand,
        y: floor + window.y + 0.1,
        halfWidth: 0.25,
        halfHeight: 0.34,
        power: 2,
      },
      { turn: 2.5 * hand, y: floor + window.y + 0.15, halfWidth: 0.27, halfHeight: 0.36, power: 2 },
    ];
    const toNest = isTwin ? 1.75 : -1.82;
    const toLock = 1.42 * hand;
    const main: HuskForm = {
      center: { x: 0, z: 0 },
      profile: profile.map(([r, y]) => [r, y + floor] as const),
      stretch: [wide, 0.93],
      ribs,
      puff: weight === 0 ? 0.085 : weight === 1 ? 0.068 : 0.052,
      openings: [
        { ...window, y: floor + window.y, turn: 0 },
        { ...passage, y: wayY, turn: toNest },
        { ...passage, y: wayY, turn: toLock },
        ...smalls.slice(0, smallWindows),
      ],
    };
    this.main = new Husk(main);
    const pod = (
      { radius, tall, ribs: count }: Build['nest'],
      turn: number,
      gap: number,
      openings: Opening[],
    ): Husk => {
      const reach = widest * (Math.abs(Math.sin(turn)) * wide + Math.abs(Math.cos(turn)) * 0.93);
      const away = Math.min(reach, widest * wide) + radius + gap;
      return new Husk({
        center: { x: Math.sin(turn) * away, z: Math.cos(turn) * away },
        // Small husks bulge below the floor just as deep as the large one.
        profile: profile.map(
          ([r, y]) => [(r / widest) * radius, floor + (y < 0 ? y : y * tall)] as const,
        ),
        stretch: [1, 1],
        ribs: count,
        puff: main.puff * 0.8,
        openings,
      });
    };
    // Openings snap to the ribs, so the husks beside the large one look back along the true line.
    const nestTurn = this.main.openings[1]!.turn;
    const lockTurn = this.main.openings[2]!.turn;
    this.nest = pod(build.nest, nestTurn, 0.12, [
      { ...passage, y: wayY, turn: nestTurn + Math.PI },
      {
        turn: -0.35,
        y: floor + 0.95,
        halfWidth: 0.34,
        halfHeight: weight === 2 ? 0.34 : 0.42,
        power: 2.2,
      },
    ]);
    this.lock = pod(build.lock, lockTurn, 0.06, [
      { ...passage, y: wayY, turn: lockTurn + Math.PI },
      { ...door, y: floor + door.halfHeight + 0.06, turn: 0.12 * hand },
    ]);
    // What stands on both sides of the origin decides where the middle of the whole lies.
    this.shift = isTwin ? -1.05 : 0;
  }

  /** How far the inner skin of the large husk lies behind the outer one. */
  readonly inner = (turn: number, y: number): number => {
    const share = Math.min(1, this.main.distanceTo(this.window, turn, y) / 0.52);
    return -(LIP + (LINING - LIP) * share * share * (3 - 2 * share));
  };

  get window(): Opening {
    return this.main.openings[0]!;
  }

  get smalls(): readonly Opening[] {
    return this.main.openings.slice(3);
  }

  get door(): Opening {
    return this.lock.openings[1]!;
  }

  get look(): Opening {
    return this.nest.openings[1]!;
  }

  get tip(): Vector3 {
    return this.main.at(0, 1);
  }

  /** The middle of the pane, where the eye arrives. */
  get windowCenter(): Vector3 {
    return this.main.beside(this.window, 0, 0);
  }

  /** Edge of the floor in front of the door, and where feet reach the deck. */
  get landing(): { x: number; near: number; far: number; end: number; width: number } {
    const { x, z } = this.lock.form.center;
    const near = z + this.build.lock.radius * 0.98;
    const far = near + (this.weight === 2 ? 0.95 : 1.15);
    const run = this.weight === 2 ? 2.35 : this.weight === 1 ? 1.35 : 1.05;
    return { x: x + 0.08, near, far, end: far + run, width: 1.75 + 0.25 * this.weight };
  }

  /** Up to the landing, and past the leaf into the middle of the small husk, or a little beyond. */
  get doorway(): HomeDoorway {
    const { x, far, end } = this.landing;
    const { z } = this.lock.beside(this.door, 0, -this.door.halfHeight);
    return {
      motion: 'door',
      at: [x + this.shift, this.floor, z],
      heading: 0,
      floorMeters: far - z,
      outMeters: end - z + 0.2,
      inMeters: 1.2,
    };
  }

  /** The bends that carry everything, from the deck over the tip, and their thickness. */
  get bows(): { path: Vector3[]; culms: number; radius: number }[] {
    const top = this.tip.y;
    if (this.isTwin) {
      if (this.weight === 2) return [];
      // Two arches along the whole house lean on each other at the crown, and need no struts.
      const [a, b] = [this.lock.form.center, this.nest.form.center];
      const heading = Math.atan2(b.z - a.z, b.x - a.x);
      const middle = -this.shift;
      const crown = top + (this.weight === 0 ? 1.25 : 1.05);
      return [-1, 1].map((side) => ({
        culms: 3,
        radius: this.weight === 0 ? 0.042 : 0.056,
        path: Array.from({ length: 73 }, (_, k) => {
          const angle = (k / 72) * Math.PI;
          const along = Math.cos(angle) * -6.5;
          const up = Math.sin(angle) ** 0.7;
          const out = side * (0.09 + 2.3 * (1 - up) ** 0.85);
          return v3(
            middle + along * Math.cos(heading) - out * Math.sin(heading),
            crown * up + 0.02,
            along * Math.sin(heading) + out * Math.cos(heading),
          );
        }),
      }));
    }
    if (this.weight === 1)
      // Door and window each open into a free bay: one bow comes down between the window and the
      // small husk, the other behind the door.
      return BOWS.map(({ heading, reach }, i) => ({
        culms: 3,
        radius: 0.052,
        path: Array.from({ length: 73 }, (_, k) => {
          const angle = (k / 72) * Math.PI;
          const along = Math.cos(angle) * reach;
          const crown = top + 0.62 + 0.1 * i;
          return v3(
            along * Math.cos(heading),
            crown * Math.sin(angle) ** 0.72 + 0.02,
            along * Math.sin(heading),
          );
        }),
      }));
    return [];
  }

  /** With little weight one stalk is enough. It rises behind the door and carries all three husks. */
  get stalk(): Vector3[] {
    const nest = this.nest.form.center;
    return [
      v3(5.7, 0.02, -2.6),
      v3(6.3, 2.4, -2.5),
      v3(6.1, 5.2, -2.0),
      v3(4.6, 7.9, -1.25),
      v3(2.2, 9.35, -0.45),
      v3(0, this.tip.y + 1.35, 0),
      v3(-2.3, 9.0, -0.3),
      v3(nest.x + 0.55, 7.9, nest.z * 0.8),
      v3(nest.x - 0.05, 7.1, nest.z),
    ];
  }
}
