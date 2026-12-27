import { type BufferGeometry, Color, Vector3 } from 'three';
import { Skin, tape, type Taut } from '../../kit/hall/skin';
import { type Solid, TrimmingBin } from '../../kit/hall/trim';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type Paint, PartBin, smoothstep, softBox } from '../../kit/shapes';
import { type Spot, stitches } from '../../kit/soft-parts';
import { BELLY, MAST_ANGLE, MAST_GAP, radiusAt } from './plan';
import { cord, rod } from './shapes';

/** Turns whatever it is given to the left and carries it to another place, for what has its own space. */
export class MovedBin extends PartBin {
  constructor(
    private readonly target: PartBin,
    private readonly by: Vector3,
    private readonly turn = 0,
  ) {
    super();
  }

  override add(group: string, geometry: BufferGeometry, paint: Paint): this {
    const { x, y, z } = this.by;
    this.target.add(group, geometry.rotateY(this.turn).translate(x, y, z), paint);
    return this;
  }
}

/** Cushions, straps, and small hard things, as one sees them from up to thirty steps. */
export const QUILT = 'quilt';
export const SMALL = 'small';
/**
 * Stands in for both from farther away. Made plainer and plainer, a quilt looks like crumpled paper
 * and its straps like dashes. This cloth is nearly smooth, and its straps are round, so that the
 * page draws them as lines however thin they get. They carry the sweep to the masthead.
 */
export const PLAIN = 'plain';

export const outward = (angle: number): Vector3 => new Vector3(Math.sin(angle), 0, Math.cos(angle));

/** A piece of the cloak in the space of its foot: y = 0 there, and the mast at x = z = 0. */
export class Shape {
  constructor(
    /** Foot and upper edge on the line of the cloak. */
    readonly from: number,
    readonly to: number,
    readonly lobes: number,
  ) {}

  get height(): number {
    return this.to - this.from;
  }

  radius(y: number): number {
    return radiusAt(this.from + y);
  }

  middle(y: number): Vector3 {
    const reach = this.radius(y) + MAST_GAP;
    return new Vector3(BELLY.x * reach, y, BELLY.z * reach);
  }

  /** Angle of a place around the cloak, from 0 to 1. The mast stands at 0. */
  angle(turn: number): number {
    return MAST_ANGLE + turn * Math.PI * 2;
  }

  /** Where the middle of a cushion lies around the cloak. */
  lobe(index: number): number {
    return (index + 0.5) / this.lobes;
  }

  at(turn: number, y: number, away = 0): Vector3 {
    return this.middle(y).addScaledVector(outward(this.angle(turn)), this.radius(y) + away);
  }

  readonly taut: Taut = (t, s) => {
    const y = s * this.height;
    const e = 0.02;
    const [low, high] = [Math.max(0, y - e), Math.min(this.height, y + e)];
    const up = this.at(t, high).sub(this.at(t, low));
    const along = this.at(t + 0.001, y).sub(this.at(t - 0.001, y));
    return { point: this.at(t, y), normal: up.cross(along).negate().normalize() };
  };
}

export interface CloakWear {
  /** From 0 on the first evening to 1 for the oldest thing in town. */
  wear: number;
  random: () => number;
}

/**
 * Cloth from later years: green from the first loom, cut from the umbrella, or saved until then.
 * Evening light and dust turn all of it toward one tan, so the three differ in how dark they are.
 */
const LATER = {
  green: blend(blend(PALETTE.leafDark, PALETTE.leaf, 0.45), PALETTE.ballast, 0.1),
  scorched: shade(PALETTE.woodDark, 0.62),
  linen: blend(PALETTE.linen, new Color(1, 1, 1), 0.85),
} as const;

/** A cushion that has been sewn anew by the time the ship is old. */
export interface Mend {
  lobe: number;
  /** Which of the cushions above each other, from below. */
  row: number;
  cloth: keyof typeof LATER;
}

/** Where an opening stands in a cushion. */
export interface Hole {
  lobe: number;
  y: number;
  height: number;
}

export interface CloakOptions extends CloakWear {
  shape: Shape;
  /** Heights of the floors, where a belt presses the cloth against a ring. */
  belts: readonly number[];
  /** What stands in the cloth, and those of them that are windows. */
  solids: readonly Solid[];
  ports: readonly Hole[];
  mends?: readonly Mend[];
  /** Whether people stand right before it, so that one sees its threads. */
  isNear?: boolean;
  /** A number that was printed on it before it left, with its lower edge on `y`. */
  print?: { lobe: number; y: number; text: string };
}

/** The quilted cloth of one piece, with straps that carry it and belts that hold it in. */
export function addCloak(parts: PartBin, options: CloakOptions): Skin {
  const { shape, belts, solids, ports, wear, random, isNear = false, print } = options;
  const { lobes, height } = shape;
  const mends = wear > 0.5 ? (options.mends ?? []) : [];
  const heights = [0, ...belts.flatMap((y, i) => [y, (y + (belts[i + 1] ?? height)) / 2]), height];
  const seams = [...new Set(heights)]
    .sort((a, b) => a - b)
    .filter((y, i, all) => i === 0 || y - all[i - 1]! > 0.3);
  if (seams.at(-1)! < height) seams[seams.length - 1] = height;
  // Every cushion was sewn from its own roll, and each has faded in its own way since.
  const rolls = Array.from({ length: lobes * seams.length }, () => random());
  const rollOf = (lobe: number, row: number): number => rolls[(lobe + row * lobes) % rolls.length]!;
  const clothAt = (lobe: number, row: number, y: number, point: Vector3): Color => {
    const roll = rollOf(lobe, row);
    const mend = mends.find((one) => one.lobe === lobe && one.row === row);
    if (mend) return shade(LATER[mend.cloth], 0.94 + 0.1 * roll);
    const cloth = blend(
      PALETTE.canvas,
      PALETTE.canvasSoil,
      0.04 + 0.1 * roll + wear * (0.1 + 0.1 * roll),
    );
    // Dust gathers on the frames of windows, and rain or frost carries it down from there.
    const run = 0.5 + 0.5 * Math.sin(point.x * 9 + point.z * 7 + lobe);
    const streaks = ports.map((hole) => {
      const under = hole.y - hole.height / 2 - y;
      return hole.lobe === lobe && under > 0 ? run * (1 - smoothstep(0.1, 1.6, under)) : 0;
    });
    return blend(cloth, PALETTE.canvasSoil, 0.32 * wear * Math.max(0, ...streaks));
  };
  const rowAt = (y: number): number =>
    Math.min(
      seams.length - 2,
      seams.findLastIndex((seam) => seam <= y + 0.01),
    );
  const skin = new Skin({
    taut: shape.taut,
    straps: Array.from({ length: lobes + 1 }, (_, i) => i / lobes),
    seams: seams.map((y) => y / height),
    swellMeters: 0.21,
    seamDepth: 0.5,
    // Shade is kept at corners, so wide triangles smear that of a frame over the cloth beside it.
    detail: isNear ? 1.15 : 0.78,
    against: solids,
    group: QUILT,
    dyed: (t, s, point) =>
      clothAt(Math.min(lobes - 1, Math.floor(t * lobes)), rowAt(s * height), s * height, point),
  });
  const cut = solids.length > 0 ? new TrimmingBin(parts, solids) : parts;
  skin.addTo(cut);
  for (let i = 0; i < lobes; i += 1) {
    const steps = Math.max(4, Math.round(height * 1.7));
    const path = Array.from({ length: steps + 1 }, (_, k) => skin.at(i / lobes, k / steps, 0.01));
    tape(cut, path, {
      width: 0.085,
      color: shade(PALETTE.webbing, 0.92 + 0.16 * rolls[i]!),
      group: QUILT,
    });
    if (!isNear) continue;
    for (const side of [-1, 1])
      stitches(cut, path, {
        sideways: side * 0.03,
        above: 0.0125,
        lengthMeters: 0.045,
        spacingMeters: 0.08,
        group: SMALL,
      });
  }
  for (const y of belts) if (y > 0.3 && y < height - 0.3) addBelt(parts, skin, shape, y);
  for (const mend of mends) addSeam(cut, skin, shape, seams, mend);
  if (print) addPrint(cut, skin, shape, print);
  addPlain(parts, options, seams, clothAt);
  return skin;
}

/** The same cloth for whoever is far away. */
function addPlain(
  parts: PartBin,
  { shape, belts, solids }: CloakOptions,
  seams: readonly number[],
  clothAt: (lobe: number, row: number, y: number, point: Vector3) => Color,
): void {
  const { lobes, height } = shape;
  // Beside each strap and each seam, so that a cushion of another color keeps its edges.
  const columns = [0.07, 0.34, 0.66, 0.93];
  const beside = 0.07;
  const rows = seams.slice(1).flatMap((to, row) => {
    const from = seams[row]!;
    const isLast = row === seams.length - 2;
    const count = Math.max(1, Math.round((to - from) / 0.65));
    const inner = Array.from({ length: count }, (_, i) => lerp(from, to, (i + 1) / (count + 1)));
    return [
      { y: row === 0 ? 0 : from + beside, row, tone: 0.86 },
      ...inner.map((y) => ({ y, row, tone: 1 })),
      { y: isLast ? height : to - beside, row, tone: 0.86 },
    ];
  });
  const around = lobes * columns.length;
  const lift = (column: number): number => (column % 3 === 0 ? 0.05 : 0.15);
  const cloth = gridSurface(
    rows.map(({ y }) =>
      Array.from({ length: around }, (_, i) => {
        const column = i % columns.length;
        return shape.at(
          (Math.floor(i / columns.length) + columns[column]!) / lobes,
          y,
          lift(column),
        );
      }),
    ),
    { closed: true },
  );
  const cut = solids.length > 0 ? new TrimmingBin(parts, solids) : parts;
  cut.add(PLAIN, cloth, (position, _normal, index) => {
    const { y, row, tone } = rows[Math.floor(index / around)]!;
    const [lobe, column] = [Math.floor((index % around) / columns.length), index % columns.length];
    return shade(clothAt(lobe, row, y, position), tone * (column % 3 === 0 ? 0.82 : 1.02));
  });
  const isFree = (point: Vector3): boolean => solids.every((solid) => solid(point) > 0.06);
  for (let i = 0; i < lobes; i += 1) {
    const steps = Math.max(5, Math.round(height / 0.55));
    const line = Array.from({ length: steps + 1 }, (_, k) =>
      shape.at(i / lobes, (k / steps) * height, 0.08),
    );
    addRuns(parts, line, isFree, 0.036, shade(PALETTE.webbing, 0.8));
  }
  for (const y of belts)
    if (y > 0.3 && y < height - 0.3)
      addHoop(parts, (turn) => shape.at(turn, y, 0.12), isFree, 0.036, shade(PALETTE.webbing, 0.8));
}

/** A cord along those parts of a line that are free. */
function addRuns(
  parts: PartBin,
  line: readonly Vector3[],
  isFree: (point: Vector3) => boolean,
  radius: number,
  color: Color,
): void {
  let run: Vector3[] = [];
  const end = (): void => {
    if (run.length > 2) parts.add(PLAIN, cord(run, radius), color);
    run = [];
  };
  for (const point of line)
    if (isFree(point)) run.push(point);
    else end();
  end();
}

/** A cord all around, in pieces, because the page takes no closed ring for a cord. */
function addHoop(
  parts: PartBin,
  at: (turn: number) => Vector3,
  isFree: (point: Vector3) => boolean,
  radius: number,
  color: Color,
): void {
  const [pieces, steps] = [9, 6];
  for (let piece = 0; piece < pieces; piece += 1)
    addRuns(
      parts,
      Array.from({ length: steps + 1 }, (_, i) => at((piece + (i / steps) * 0.999) / pieces)),
      isFree,
      radius,
      color,
    );
}

/** A flat belt around the cloth at a floor. It lies on the seam and goes over the straps. */
function addBelt(parts: PartBin, skin: Skin, shape: Shape, y: number): void {
  const around = shape.lobes * 4;
  const s = y / shape.height;
  const row = (lift: number, up: number): Vector3[] =>
    Array.from(
      { length: around },
      (_, i) => skin.at(i / around, s + up / shape.height, lift).point,
    );
  parts.add(
    QUILT,
    gridSurface([row(-0.03, -0.075), row(0.016, -0.065), row(0.016, 0.065), row(-0.03, 0.075)], {
      closed: true,
    }),
    PALETTE.webbing,
  );
}

/** The thread with which a new cushion was sewn in, by a hand that had never sewn before. */
function addSeam(
  parts: PartBin,
  skin: Skin,
  shape: Shape,
  seams: readonly number[],
  { lobe, row }: Mend,
): void {
  const [low, high] = [seams[row]! + 0.09, seams[row + 1]! - 0.09];
  const inset = 0.085;
  const at = (u: number, v: number): Spot =>
    skin.at(
      (lobe + lerp(inset, 1 - inset, u)) / shape.lobes,
      lerp(low, high, v) / shape.height,
      0.006,
    );
  const steps = Array.from({ length: 10 }, (_, i) => i / 9);
  const line = [
    ...steps.map((u) => at(u, 0)),
    ...steps.map((v) => at(1, v)),
    ...steps.map((u) => at(1 - u, 1)),
    ...steps.map((v) => at(0, 1 - v)),
  ];
  stitches(parts, line, {
    lengthMeters: 0.075,
    spacingMeters: 0.13,
    above: 0.004,
    color: PALETTE.woodDark,
    group: SMALL,
  });
}

/** Strokes of the digits in a stencil, as the seven that a clock lights: top, middle, bottom, sides. */
const STROKES: Record<string, string> = {
  0: 'tblLrR',
  1: 'rR',
  2: 'tmbrL',
  3: 'tmbrR',
  4: 'mlrR',
  5: 'tmblR',
  6: 'tmblLR',
  7: 'trR',
  8: 'tmblLrR',
  9: 'tmblrR',
};
/** From and to in the space of a digit, both from 0 to 1. The gaps between them hold the stencil. */
const STROKE_BOXES: Record<string, readonly [number, number, number, number]> = {
  t: [0.14, 0.86, 1, 1],
  m: [0.14, 0.43, 1, 0.57],
  b: [0.14, 0, 1, 0.14],
  l: [0, 0.55, 0.3, 0.97],
  L: [0, 0.03, 0.3, 0.45],
  r: [0.86, 0.55, 1.16, 0.97],
  R: [0.86, 0.03, 1.16, 0.45],
};

/** A number in worn paint that follows its cushion. */
function addPrint(
  parts: PartBin,
  skin: Skin,
  shape: Shape,
  { lobe, y, text }: NonNullable<CloakOptions['print']>,
): void {
  const [wide, tall, gap] = [0.2, 0.44, 0.11];
  const around = shape.radius(y) * Math.PI * 2;
  const whole = text.length * wide + (text.length - 1) * gap;
  const middle = shape.lobe(lobe);
  [...text].forEach((digit, place) => {
    // Seen from outside, a turn to the right leads to larger angles.
    const left = place * (wide + gap) - whole / 2;
    for (const stroke of STROKES[digit] ?? '') {
      const [x0, y0, x1, y1] = STROKE_BOXES[stroke]!;
      const at = (u: number, v: number): Vector3 =>
        skin.at(
          middle + (left + lerp(x0, x1, u) * wide) / around,
          (y + lerp(y0, y1, v) * tall) / shape.height,
          0.007,
        ).point;
      const steps = [0, 1 / 3, 2 / 3, 1];
      parts.add(
        QUILT,
        gridSurface(steps.map((v) => steps.map((u) => at(u, v)))),
        blend(PALETTE.ink, PALETTE.canvas, 0.24),
      );
    }
  });
}

/** A hard ring that clamps two pieces of cloth to each other or to the ship. */
export function addRing(
  parts: PartBin,
  shape: Shape,
  y: number,
  options: { height?: number; out?: number; color?: Color; clamps?: number } = {},
): void {
  const { height = 0.24, out = 0.15, color = PALETTE.shellDark, clamps = 0 } = options;
  const around = Math.max(48, shape.lobes * 3);
  const middle = shape.middle(y);
  const row = (reach: number, up: number): Vector3[] =>
    Array.from({ length: around }, (_, i) =>
      middle
        .clone()
        .setY(y + up)
        .addScaledVector(outward((i / around) * Math.PI * 2), shape.radius(y) + reach),
    );
  const h = height / 2;
  parts.add(
    'hard',
    gridSurface(
      [
        row(-0.12, -h),
        row(out - 0.02, -h),
        row(out, -h + 0.02),
        row(out, -0.03),
        row(out - 0.025, -0.02),
        row(out - 0.025, 0.02),
        row(out, 0.03),
        row(out, h - 0.02),
        row(out - 0.02, h),
        row(-0.12, h),
      ],
      { closed: true },
    ),
    (_position, normal) =>
      shade(color, Math.min(Math.abs(normal.y), Math.hypot(normal.x, normal.z)) > 0.35 ? 1.6 : 1),
  );
  for (let i = 0; i < clamps; i += 1) {
    const angle = shape.angle((i + 0.5) / clamps);
    const at = middle.clone().addScaledVector(outward(angle), shape.radius(y) + out);
    parts.add(
      SMALL,
      softBox([0.1, height * 1.15, 0.05], [at.x, y, at.z], 0.004, [0, angle, 0]),
      blend(PALETTE.steel, PALETTE.shellDark, 0.35),
    );
  }
  // From afar the ring is one dark line between two pieces of cloth.
  addHoop(
    parts,
    (turn) => shape.at(turn, y, out + 0.02).setY(y),
    () => true,
    Math.min(0.066, height / 2.2),
    shade(color, 0.8),
  );
}

/** Where each strap ends at the ring below: a loop around a bar, and a buckle that pulls it tight. */
export function addBuckles(parts: PartBin, skin: Skin, shape: Shape, y: number): void {
  for (let i = 0; i < shape.lobes; i += 1) {
    const { point, normal } = skin.at(i / shape.lobes, y / shape.height, 0.03);
    const angle = Math.atan2(normal.x, normal.z);
    const put = (
      size: [number, number, number],
      up: number,
      out: number,
      color: Color,
      group = SMALL,
    ): void => {
      const at = point.clone().addScaledVector(normal, out);
      parts.add(group, softBox(size, [at.x, at.y + up, at.z], 0.004, [0, angle, 0]), color);
    };
    put([0.14, 0.022, 0.03], 0.05, 0.012, PALETTE.steel);
    put([0.14, 0.022, 0.03], -0.05, 0.012, PALETTE.steel);
    for (const side of [-1, 1]) {
      const at = point.clone().addScaledVector(new Vector3(normal.z, 0, -normal.x), side * 0.06);
      parts.add(
        SMALL,
        softBox([0.02, 0.12, 0.03], at.toArray(), 0.004, [0, angle, 0]),
        PALETTE.steel,
      );
    }
    // The loose end of the strap, folded back over the buckle.
    put([0.082, 0.15, 0.012], 0.1, 0.03, shade(PALETTE.webbing, 0.86));
  }
}

/** Cords from hoops on the cloth to a rail of the mast, one after another, as sails are laced. */
export function addLacing(parts: PartBin, shape: Shape, pitch = 1.3): void {
  for (const side of [-1, 1]) {
    const across = new Vector3(BELLY.z, 0, -BELLY.x).multiplyScalar(-side);
    const rail = (y: number): Vector3 =>
      new Vector3(0, y, 0)
        .addScaledVector(across, 0.33)
        .addScaledVector(new Vector3(BELLY.x, 0, BELLY.z), 0.2);
    for (let y = 0.35; y + pitch / 2 < shape.height; y += pitch) {
      const turn = (side * 0.62) / (shape.radius(y) * Math.PI * 2);
      const cloth = shape.at(turn, y, 0.12);
      parts.add(SMALL, softBox([0.06, 0.06, 0.06], cloth.toArray(), 0.004), PALETTE.steel);
      for (const up of [-1, 1])
        if (y + (up * pitch) / 2 > 0.1)
          parts.add('canvas', rod(cloth, rail(y + (up * pitch) / 2), 0.016), PALETTE.rope);
    }
  }
}
