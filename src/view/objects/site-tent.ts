/**
 * The hall of cloth that people put over a building site.
 *
 * Hoops carry it, and it opens and closes like a bellows. Behind it, a building may change in ways
 * that nobody has to believe. Work goes on under lamps, so by night the whole hall glows.
 */

import { smoothstep } from '../../core/math.ts';
import { RandomStream } from '../../core/random.ts';
import type { Rgb } from '../look.ts';
import { FINISH, type ObjectMesh, type ObjectModel } from './model.ts';
import { Shape, type Point } from './shape.ts';

/** Meters along the ridge, across it, and up to the ridge. */
export interface TentSize {
  readonly length: number;
  readonly span: number;
  readonly height: number;
}

/** Room between the building and the cloth, in meters: at the ends, at the sides, and above. */
const ROOM = { ends: 0.7, sides: 0.8, above: 0.5 };
/** Sizes go up in steps of this, so that similar buildings share a tent, in meters. */
const SIZE_STEP = 0.5;
/** How square the arch is. 2 is an ellipse, and with more the sides stand steeper. */
const SQUARENESS = 3.4;
/** Meters between two hoops. */
const HOOP_METERS = 2.7;
/** The cloth goes on below the ground by so many meters, because the ground is not even. */
const BURIED = 0.7;
/** How far the cloth hangs in between two hoops, as a share of the arch. */
const SAG = 0.035;

/** Cloth as it was woven, faded ocher, and the gray green of old sails. */
const CLOTHS: readonly Rgb[] = [
  [0.62, 0.55, 0.42],
  [0.6, 0.46, 0.27],
  [0.42, 0.45, 0.38],
];
const POLE: Rgb = [0.12, 0.13, 0.12];
const ROPE: Rgb = [0.45, 0.39, 0.27];
const BOARD: Rgb = [0.33, 0.27, 0.19];
const SACK: Rgb = [0.4, 0.34, 0.25];

const toned = ([r, g, b]: Rgb, light: number): Rgb => [r * light, g * light, b * light];

/** All sizes that anything has needed so far. The number of a tent is its place in this list. */
const sizes: TentSize[] = [];

/** How long the side is that the ridge runs along, for something of this size. */
const alongWidth = ({ width, depth }: Pick<ObjectModel, 'width' | 'depth'>): boolean =>
  width >= depth;

/** The smallest tent that all of these fit into, by its number, and whether its ridge runs along z. */
export function tentOver(
  models: readonly Pick<ObjectModel, 'width' | 'depth' | 'height'>[],
): { variant: number; isTurned: boolean } {
  const most = (of: (model: (typeof models)[number]) => number): number =>
    Math.max(...models.map(of));
  const [width, depth] = [most((m) => m.width), most((m) => m.depth)];
  const upTo = (meters: number): number => Math.ceil(meters / SIZE_STEP) * SIZE_STEP;
  const size: TentSize = {
    length: upTo(Math.max(width, depth) + 2 * ROOM.ends),
    span: upTo(Math.min(width, depth) + 2 * ROOM.sides),
    height: upTo(most((m) => m.height) + ROOM.above),
  };
  let variant = sizes.findIndex(
    ({ length, span, height }) =>
      length === size.length && span === size.span && height === size.height,
  );
  if (variant < 0) variant = sizes.push(size) - 1;
  return { variant, isTurned: !alongWidth({ width, depth }) };
}

/** How many sizes there are by now. There is always one. */
export function tentSizes(): readonly TentSize[] {
  if (sizes.length === 0) tentOver([{ width: 12, depth: 8, height: 5 }]);
  return sizes;
}

/** Height of the arch at a place across it, as a share of its height. `aside` is -1 to 1. */
const archAt = (aside: number): number =>
  (1 - Math.min(Math.abs(aside), 1) ** SQUARENESS) ** (1 / SQUARENESS);

/** A place on the arch from its foot at the front (0) over the ridge to its foot behind (1). */
function onArch(share: number, { span, height }: TentSize, tight = 1): [y: number, z: number] {
  // Steps of the same angle come out nearly even along such an arch.
  const angle = share * Math.PI;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const away = (Math.abs(c) ** SQUARENESS + s ** SQUARENESS) ** (-1 / SQUARENESS);
  return [height * s * away * tight, (span / 2) * c * away * tight];
}

/** A tent. The ridge runs along x, and people go in at the end toward +x. */
export function siteTent(size: TentSize): ObjectModel {
  const build = (isFine: boolean): ObjectMesh => {
    const random = new RandomStream('tent', size.length * 100 + size.span * 10 + size.height);
    const shape = new Shape();
    const { length, span } = size;
    const fields = Math.max(2, Math.round(length / HOOP_METERS));
    const around = isFine ? 28 : 12;
    const folds = isFine ? 5 : 2;
    const cloth = CLOTHS[random.integer(0, CLOTHS.length - 1)]!;
    const hoops = Array.from({ length: fields + 1 }, (_, i) => ({
      x: (i / fields - 0.5) * length,
      // Poles of the same bundle still do not bend alike.
      tight: 1 - random.between(0, 0.018),
    }));

    // The cloth from hoop to hoop. It has an edge at each of them, so that every field is its own.
    for (let i = 0; i < fields; i += 1) {
      const [from, to] = [hoops[i]!, hoops[i + 1]!];
      const isMended = random.chance(0.16);
      const paint = isMended ? CLOTHS[random.integer(0, CLOTHS.length - 1)]! : cloth;
      const light = random.between(0.93, 1.06);
      const grid = Array.from({ length: folds + 1 }, (_, k): Point[] => {
        const t = k / folds;
        const sag = 1 - SAG * Math.sin(t * Math.PI);
        const tight = (from.tight + (to.tight - from.tight) * t) * sag;
        return Array.from({ length: around + 1 }, (_, j): Point => {
          const [y, z] = onArch(j / around, size, tight);
          return [from.x + (to.x - from.x) * t, y, z];
        });
      });
      sheet(shape, withFeet(grid), ([x, y], along) => ({
        color: toned(paint, light),
        gloss: glowAt(x / length, y / size.height) * (0.8 + 0.2 * Math.sin(along * Math.PI)),
      }));
    }

    // Both ends are closed. The cloth hangs from the last hoop in folds.
    for (const side of [-1, 1]) {
      const hoop = side < 0 ? hoops[0]! : hoops.at(-1)!;
      const across = isFine ? 26 : 8;
      const up = isFine ? 10 : 4;
      const phase = random.uniform() * 6;
      const grid = Array.from({ length: across + 1 }, (_, i): Point[] => {
        const aside = 1 - (2 * i) / across;
        const top = archAt(aside * 0.999) * size.height * hoop.tight;
        const fold = 0.07 * Math.sin(aside * span * 2.1 + phase) * (1 - Math.abs(aside));
        return Array.from({ length: up + 1 }, (_, k): Point => {
          const h = k / up;
          const free = fold * (1 - h * 0.8);
          return [hoop.x + side * free, top * h - BURIED * (1 - h), (aside * span * hoop.tight) / 2];
        });
      });
      sheet(
        shape,
        grid,
        ([, y, z]) => ({
          color: toned(cloth, 0.96),
          gloss: 0.8 * glowAt(0.9 * (z / span), y / size.height),
        }),
        side < 0,
      );
      if (side > 0) flap(shape, size, hoop.x, cloth);
    }

    // Hoops, and the ropes that hold them against the wind.
    shape.use({ color: POLE, gloss: 0.25 });
    for (const { x, tight } of hoops)
      shape.cord(
        Array.from({ length: around + 1 }, (_, j): Point => {
          const [y, z] = onArch(j / around, size, tight * 1.004);
          return [x, j === 0 || j === around ? -BURIED : y, z];
        }),
        0.045,
        isFine ? 6 : 4,
      );
    if (!isFine) return shape.build();
    shape.cord(
      hoops.map(({ x, tight }): Point => [x, size.height * tight + 0.02, 0]),
      0.03,
    );
    shape.use({ color: ROPE, gloss: 0.02 });
    hoops.forEach(({ x, tight }, i) => {
      if (i % 2 !== 0 && i !== fields) return;
      for (const share of [0.17, 0.83]) {
        const [y, z] = onArch(share, size, tight * 1.01);
        const out = Math.sign(z) * (span / 2 + 1.1 + 0.16 * size.height);
        shape.bar([x, y, z], [x, -0.3, out], 0.011, 5);
        shape.use({ color: POLE, gloss: 0.2 });
        shape.bar([x, -0.2, out - Math.sign(z) * 0.06], [x, 0.24, out + Math.sign(z) * 0.07], 0.022, 5);
        shape.use({ color: ROPE, gloss: 0.02 });
      }
    });
    footing(shape, size, random);
    supplies(shape, size, random);
    return shape.build();
  };
  const { length, span, height } = size;
  const levels = [true, false].map((isFine) => ({
    error: isFine ? 0 : 0.12,
    mesh: null as ObjectMesh | null,
    request(): void {
      this.mesh ??= build(isFine);
    },
  }));
  // Whoever asks for the size of a thing may never see it, and a far eye needs only the plain one.
  levels[1]!.request();
  return {
    width: length,
    depth: span,
    height,
    levels,
    lamps: [-0.27, 0.27].map((share) => ({
      at: [share * length, 0.62 * height, 0] as const,
      room: 0,
    })),
    // Light comes through all of the cloth. These stand for that on the ground, in the air, and afar.
    windows: [
      { center: [length / 2, 1.5, 0], heading: Math.PI / 2, width: 1.8, height: 2.2, room: 0 },
      ...[-1, 1].map((side) => ({
        center: [0, 1.6, (side * span) / 2] as const,
        heading: side < 0 ? Math.PI : 0,
        width: Math.min(5, 0.4 * length),
        height: 1,
        room: 0,
      })),
    ],
    stands: [],
    outside: null,
    hosted: false,
    joints: null,
    door: null,
  };
}

/**
 * Share of the light inside that comes out through the cloth. The lamps hang below the ridge, and
 * what is being built stands between them and the walls, so its outline lies on the cloth. Both
 * places are shares of the tent: -0.5 to 0.5 from end to end, and 0 to 1 upward.
 */
function glowAt(along: number, up: number): number {
  const lamps = [-0.27, 0.27].map((at) => Math.exp(-(((along - at) / 0.2) ** 2)));
  const near = 0.5 + 0.5 * Math.min(1, lamps[0]! + lamps[1]!);
  const roof = 0.68 - 0.34 * Math.abs(along);
  const behind = smoothstep(roof + 0.05, roof - 0.07, up) * smoothstep(0.45, 0.38, Math.abs(along));
  return 0.78 * near * (1 - 0.66 * behind) * (1 - 0.35 * smoothstep(0.85, 1, up));
}

/** The first and last corner of each row go down into the ground. */
const withFeet = (grid: readonly (readonly Point[])[]): Point[][] =>
  grid.map((row) => {
    const [first, last] = [row[0]!, row.at(-1)!];
    return [[first[0], -BURIED, first[2]], ...row.slice(1, -1), [last[0], -BURIED, last[2]]];
  });

/** A smooth sheet of cloth through a grid of points. `along` is 0 to 1 over the rows. */
function sheet(
  shape: Shape,
  grid: readonly (readonly Point[])[],
  look: (at: Point, along: number) => { color: Rgb; gloss: number },
  isTurned = false,
): void {
  const at = (i: number, k: number): Point => {
    const row = grid[Math.min(Math.max(i, 0), grid.length - 1)]!;
    return row[Math.min(Math.max(k, 0), row.length - 1)]!;
  };
  const sign = isTurned ? -1 : 1;
  const ids = grid.map((row, i) =>
    row.map((point, k) => {
      const [a, b, c, d] = [at(i, k - 1), at(i, k + 1), at(i - 1, k), at(i + 1, k)];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
      const v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]] as const;
      const n = [
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      ] as const;
      const long = (Math.hypot(...n) || 1) * sign;
      shape.use({
        ...look(point, i / (grid.length - 1)),
        finish: FINISH.membrane,
        slot: 0,
      });
      return shape.vertex(point, [n[0] / long, n[1] / long, n[2] / long]);
    }),
  );
  for (let i = 0; i + 1 < grid.length; i += 1)
    for (let k = 0; k + 1 < grid[0]!.length; k += 1) {
      const [a, b, c, d] = [ids[i]![k]!, ids[i]![k + 1]!, ids[i + 1]![k + 1]!, ids[i + 1]![k]!];
      if (isTurned) shape.triangle(a, c, b).triangle(a, d, c);
      else shape.triangle(a, b, c).triangle(a, c, d);
    }
}

/** The way in: a second cloth over the slit, tied back at one corner, so that light falls out. */
function flap(shape: Shape, { height }: TentSize, x: number, cloth: Rgb): void {
  const tall = Math.min(2.7, 0.6 * height);
  const wide = 2.3;
  const grid = Array.from({ length: 9 }, (_, i): Point[] => {
    const aside = 0.5 - i / 8;
    return Array.from({ length: 4 }, (_, k): Point => {
      const h = k / 3;
      const fold = 0.035 * Math.sin(aside * 22);
      return [x + 0.13 + fold, tall * h - 0.25 * (1 - h), aside * wide];
    });
  });
  sheet(shape, grid, () => ({ color: toned(cloth, 0.78), gloss: 0.2 }));
  shape.use({ color: POLE, gloss: 0.25 });
  shape.bar([x + 0.12, tall, -wide / 2 - 0.15], [x + 0.12, tall, wide / 2 + 0.15], 0.035, 6);
  // A lamp over the way in.
  shape.bar([x + 0.05, tall + 0.32, 0], [x + 0.55, tall + 0.4, 0], 0.018, 5);
  shape.use({ color: [1, 0.74, 0.42], finish: FINISH.lamp, slot: 0 });
  shape.ball([x + 0.55, tall + 0.26, 0], [0.09, 0.12, 0.09], 10);
}

/** Sacks of soil keep the cloth on the ground. */
function footing(shape: Shape, { length, span }: TentSize, random: RandomStream): void {
  for (const side of [-1, 1])
    for (let x = -length / 2 + 0.5; x < length / 2 - 0.3; x += random.between(0.85, 1.9)) {
      shape.use({ color: toned(SACK, random.between(0.75, 1.1)), gloss: 0.03 });
      shape.ball(
        [x, 0.06, side * (span / 2 + random.between(0.06, 0.2))],
        [random.between(0.3, 0.42), 0.15, 0.2],
        8,
      );
    }
}

/** What waits beside the way in: boards on two beams, crates, and a roll of cloth. */
function supplies(shape: Shape, { length, span }: TentSize, random: RandomStream): void {
  const x = length / 2 + 1.7;
  const side = random.chance(0.5) ? 1 : -1;
  const z = side * Math.max(2.1, span * 0.3);
  for (const beam of [-0.9, 0.9]) {
    shape.use({ color: toned(BOARD, 0.7), gloss: 0.05 });
    shape.box([x, -0.15, z + beam], [1, 0.27, 0.12], 0);
  }
  for (let i = 0; i < 9; i += 1) {
    shape.use({ color: toned(BOARD, random.between(0.8, 1.25)), gloss: 0.06 });
    shape.box(
      [x - 0.32 + (i % 3) * 0.31, 0.12 + Math.floor(i / 3) * 0.085, z + random.between(-0.12, 0.12)],
      [0.27, 0.075, random.between(2.5, 3.1)],
      0.01,
    );
  }
  shape.use({ color: [0.1, 0.17, 0.16], gloss: 0.2 });
  shape.box([x - 0.1, -0.1, -z], [0.95, 0.85, 0.7], 0.04);
  shape.use({ color: [0.34, 0.25, 0.13], gloss: 0.15 });
  shape.box([x + 0.15, -0.1, -z + side * 0.95], [0.7, 0.6, 0.7], 0.04);
  shape.use({ color: toned(CLOTHS[0]!, 0.9), gloss: 0.03 });
  shape.bar([x - 0.65, 0.16, -z - side * 1.1], [x + 0.95, 0.16, -z - side * 1.25], 0.17, 10);
}
