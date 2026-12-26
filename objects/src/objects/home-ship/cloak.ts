import { type BufferGeometry, type Color, Vector3 } from 'three';
import { Skin, tape, type Taut } from '../../kit/hall/skin';
import { type Solid, TrimmingBin } from '../../kit/hall/trim';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  type Paint,
  PartBin,
  rope,
  smoothstep,
  softBox,
} from '../../kit/shapes';
import { type Spot, stitches } from '../../kit/soft-parts';
import { BELLY, MAST_ANGLE, MAST_GAP, radiusAt } from './plan';

/** Carries whatever it is given to another place, for pieces that have their own space. */
export class MovedBin extends PartBin {
  constructor(
    private readonly target: PartBin,
    private readonly by: Vector3,
  ) {
    super();
  }

  override add(group: string, geometry: BufferGeometry, paint: Paint): this {
    this.target.add(group, geometry.translate(this.by.x, this.by.y, this.by.z), paint);
    return this;
  }
}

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

/** A new piece of cloth sewn over an old one. */
interface Patch {
  lobe: number;
  /** Heights of its lower and upper edge. */
  low: number;
  high: number;
  /** Share of the cushion that it covers. */
  width: number;
  color: Color;
}

/** Where an opening stands in a cushion. */
export interface Hole {
  lobe: number;
  y: number;
  height: number;
}

/** Cloth from later years: other rolls, dyed with what there was, and faded since. */
const LATER: readonly Color[] = [
  PALETTE.linen,
  blend(PALETTE.canvas, PALETTE.ballast, 0.8),
  blend(PALETTE.canvas, PALETTE.clay, 0.3),
  blend(PALETTE.canvas, PALETTE.ink, 0.28),
  blend(PALETTE.canvas, PALETTE.leaf, 0.3),
];

function patchesOf(shape: Shape, { wear, random }: CloakWear, holes: readonly Hole[]): Patch[] {
  const count = Math.max(1, Math.round(shape.height * 2 * wear));
  const patches: Patch[] = [];
  for (let i = 0; i < count; i += 1) {
    const lobe = Math.floor(random() * shape.lobes);
    const low = 0.3 + random() * (shape.height - 2);
    const high = low + 0.4 + random() ** 2 * 1.1;
    const width = 0.4 + random() * 0.32;
    const color = LATER[wear > 0.5 ? i % LATER.length : 1]!;
    const isFree = [
      ...holes.map(({ y, height, ...hole }) => ({
        lobe: hole.lobe,
        low: y - height / 2 - 0.3,
        high: y + height / 2 + 0.3,
      })),
      ...patches,
    ].every((other) => other.lobe !== lobe || other.high < low || other.low > high);
    if (isFree) patches.push({ lobe, low, high, width, color });
  }
  return patches;
}

export interface CloakOptions extends CloakWear {
  shape: Shape;
  /** Heights of the floors, where a belt presses the cloth against a ring. */
  belts: readonly number[];
  /** What stands in the cloth, and those of them that are windows. */
  solids: readonly Solid[];
  ports: readonly Hole[];
  /** Below 1 for a piece that stands farther from the eye. */
  detail?: number;
}

/** The quilted cloth of one piece, with straps that carry it and belts that hold it in. */
export function addCloak(parts: PartBin, options: CloakOptions): Skin {
  const { shape, belts, solids, ports, wear, random, detail = 1 } = options;
  const { lobes, height } = shape;
  const heights = [0, ...belts.flatMap((y, i) => [y, (y + (belts[i + 1] ?? height)) / 2]), height];
  const seams = [...new Set(heights)]
    .sort((a, b) => a - b)
    .filter((y, i, all) => i === 0 || y - all[i - 1]! > 0.3);
  if (seams.at(-1)! < height) seams[seams.length - 1] = height;
  const patches = patchesOf(shape, options, ports);
  // Every cushion was sewn from its own roll, and each has faded in its own way since.
  const rolls = Array.from({ length: lobes * seams.length }, () => random());
  const skin = new Skin({
    taut: shape.taut,
    straps: Array.from({ length: lobes + 1 }, (_, i) => i / lobes),
    seams: seams.map((y) => y / height),
    swellMeters: 0.21,
    seamDepth: 0.5,
    detail: 0.78 * detail,
    against: solids,
    dyed: (t, s, point) => {
      const lobe = Math.min(lobes - 1, Math.floor(t * lobes));
      const row = seams.findLastIndex((y) => y <= s * height + 0.01);
      const roll = rolls[(lobe + row * lobes) % rolls.length]!;
      // Every eighth cushion or so has been sewn anew by the time the ship is old.
      const isLater = wear > 0.5 && (roll * 37) % 1 < 0.13;
      const base = isLater ? LATER[Math.floor(roll * 1000) % LATER.length]! : PALETTE.canvas;
      const cloth = blend(base, PALETTE.canvasSoil, 0.04 + 0.1 * roll + wear * (0.1 + 0.24 * roll));
      // Water that ran down from the belts has left a paler and a darker side.
      const run = 0.5 + 0.5 * Math.sin(point.x * 9 + point.z * 7 + lobe);
      const below =
        1 - smoothstep(0, 0.8, seams[Math.min(seams.length - 1, row + 1)]! - s * height);
      // Dust gathers on the frames of windows, and rain or frost carries it down from there.
      const streaks = ports.map((hole) => {
        const under = hole.y - hole.height / 2 - s * height;
        return hole.lobe === lobe && under > 0 ? run * (1 - smoothstep(0.1, 2, under)) : 0;
      });
      const stain = Math.max(0.3 * run * below, 0.45 * Math.max(0, ...streaks));
      return blend(cloth, PALETTE.canvasSoil, wear * stain);
    },
  });
  skin.addTo(solids.length > 0 ? new TrimmingBin(parts, solids) : parts);
  const strapped = solids.length > 0 ? new TrimmingBin(parts, solids) : parts;
  for (let i = 0; i < lobes; i += 1) {
    const steps = Math.max(4, Math.round(height * 1.7));
    const path = Array.from({ length: steps + 1 }, (_, k) => skin.at(i / lobes, k / steps, 0.01));
    tape(strapped, path, {
      width: 0.085,
      color: shade(PALETTE.webbing, 0.92 + 0.16 * rolls[i]!),
    });
  }
  for (const y of belts) if (y > 0.3 && y < height - 0.3) addBelt(parts, skin, shape, y);
  for (const patch of patches) addPatch(parts, skin, shape, patch);
  return skin;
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
    'canvas',
    gridSurface([row(-0.03, -0.075), row(0.016, -0.065), row(0.016, 0.065), row(-0.03, 0.075)], {
      closed: true,
    }),
    PALETTE.webbing,
  );
}

/** A patch follows the cushion that it closes, a hand above it, with its seam all around. */
function addPatch(parts: PartBin, skin: Skin, shape: Shape, patch: Patch): void {
  const { lobe, low, high, width, color } = patch;
  const at = (u: number, v: number, lift: number): Spot =>
    skin.at(
      (lobe + 0.5 + (u - 0.5) * width) / shape.lobes,
      lerp(low, high, v) / shape.height,
      lift,
    );
  const steps = Array.from({ length: 7 }, (_, i) => i / 6);
  parts.add(
    'canvas',
    gridSurface(steps.map((v) => steps.map((u) => at(u, v, 0.014).point))),
    color,
  );
  const inset = 0.06;
  const line: Spot[] = [
    ...steps.map((u) => at(lerp(inset, 1 - inset, u), inset, 0.016)),
    ...steps.map((v) => at(1 - inset, lerp(inset, 1 - inset, v), 0.016)),
    ...steps.map((u) => at(lerp(1 - inset, inset, u), 1 - inset, 0.016)),
    ...steps.map((v) => at(inset, lerp(1 - inset, inset, v), 0.016)),
  ];
  stitches(parts, line, { lengthMeters: 0.05, spacingMeters: 0.1 });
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
      'hard',
      softBox([0.1, height * 1.15, 0.05], [at.x, y, at.z], 0.004, [0, angle, 0]),
      PALETTE.steel,
    );
  }
}

/** A cord that runs in a zigzag from hoops on the cloth to a rail of the mast, as sails are laced. */
export function addLacing(parts: PartBin, shape: Shape, pitch = 0.42): void {
  for (const side of [-1, 1]) {
    const eyes: Vector3[] = [];
    const count = Math.floor((shape.height - 0.5) / pitch);
    for (let i = 0; i <= count; i += 1) {
      const y = 0.3 + i * pitch;
      const turn = (side * 0.62) / (shape.radius(y) * Math.PI * 2);
      const cloth = shape.at(turn, y, 0.12);
      const across = new Vector3(BELLY.z, 0, -BELLY.x).multiplyScalar(-side);
      const rail = new Vector3(0, y + pitch / 2, 0)
        .addScaledVector(across, 0.33)
        .addScaledVector(new Vector3(BELLY.x, 0, BELLY.z), 0.2);
      eyes.push(cloth, rail);
      parts.add('hard', softBox([0.06, 0.06, 0.06], cloth.toArray(), 0.004), PALETTE.steel);
    }
    parts.add('canvas', rope(eyes, 0.016, 4), PALETTE.rope);
  }
}
