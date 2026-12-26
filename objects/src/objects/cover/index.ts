import {
  Bone,
  type BufferGeometry,
  type Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Skeleton,
  SkinnedMesh,
  Uint8BufferAttribute,
  Vector3,
} from 'three';
import { COT } from '../../body/life/acts.ts';
import {
  COVER_BONES,
  COVER_REST,
  COVER_ROWS,
  slopeShare,
  writeCover,
} from '../../body/life/cover.ts';
import { BONE_NUMBERS, rigOf, skeletonOf } from '../../body/life/figure.ts';
import { bedFor, lieAt } from '../../body/life/lying.ts';
import { temperOf } from '../../body/life/temper.ts';
import type { ColonyObject, ObjectDefinition } from '../../contract';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, PartBin } from '../../kit/shapes';
import type { SurfaceKit } from '../../kit/surfaces';
import { sitterOf } from '../living/figures';
import { selfOf, worldOf } from '../living/set';

/** Wool in the colors of the rooms, two of them for the clinic. */
const WOOLS: readonly Color[] = [
  blend(PALETTE.ink, PALETTE.linen, 0.16),
  blend(PALETTE.wool, PALETTE.linen, 0.12),
  blend(PALETTE.leafDark, PALETTE.linen, 0.18),
  blend(PALETTE.accent, PALETTE.linen, 0.2),
];

/** A line of cloth across the bed: the row whose bones carry it, and its way from there. */
interface Line {
  row: number;
  ahead: number;
  lift: number;
  color: Color;
  /** Set for cloth that hangs over the foot end, and does not move: how far it hangs down. */
  falls?: number;
}

const EDGE = COT.wideMeters / 2 + 0.008;
/** How far the blanket hangs down on both sides. */
const HANGS = 0.17;
const COLUMNS = 27;

function linesOf(wool: Color): Line[] {
  const linen = shade(PALETTE.linen, 1.03);
  const pale = blend(wool, PALETTE.linen, 0.62);
  const line = (row: number, color: Color, ahead = 0, lift = 0): Line => ({
    row,
    ahead,
    lift,
    color,
  });
  return [
    // The hem is rolled under, so that the edge of the cloth has a thickness.
    line(0, linen, 0.03, -0.014),
    line(0, linen, 0.006, -0.012),
    line(0, linen, -0.006, -0.004),
    line(0, linen, -0.002, 0.006),
    line(1, linen, 0, 0.008),
    // The end of the sheet lies over the wool, and stands off it a little.
    line(2, linen, 0, 0.008),
    line(2, linen, 0.006, 0.003),
    line(2, wool, 0.007, 0),
    ...Array.from({ length: 11 }, (_, i) => line(3 + i, wool)),
    line(13, pale, 0.002),
    line(14, pale),
    line(14, wool, 0.002),
    line(15, wool),
    line(15, pale, 0.002),
    line(16, pale),
    line(16, wool, 0.002),
    ...[17, 18, 19].map((row) => line(row, wool)),
    ...[0, 0.012, 0.05, 0.1, 0.15].map((falls, i) => ({
      ...line(19, wool, 0.05 + 0.006 * Math.min(i, 2)),
      falls,
    })),
  ];
}

/** Folds that were pressed into the cloth. They run along the bed and never quite straight. */
const foldAt = (x: number, z: number): number =>
  0.0045 * Math.sin(x * 31 + 2.2 * Math.sin(z * 2.7) + 1) +
  0.0035 * Math.sin(x * 17 - 3.1 * z + 0.6 * Math.sin(z * 7)) +
  0.003 * Math.sin(z * 13 + 5 * x);

/** The flat blanket, and which two bones carry each of its corners. */
export function coverGeometry(wool: Color): BufferGeometry {
  const lines = linesOf(wool);
  const zOf = ({ row, ahead }: Line): number =>
    lerp(COVER_REST.from, COVER_REST.to, row / (COVER_ROWS - 1)) + ahead;
  const across = Array.from({ length: COLUMNS }, (_, c): [number, number] => {
    const u = (c / (COLUMNS - 1)) * 2 - 1;
    return [u * EDGE, 0];
  });
  const hanging = (s: number): [number, number][] =>
    [0.012, 0.05, 0.11, HANGS].map((down, i) => [
      s * (EDGE + 0.006 * Math.min(i, 2) + 0.004),
      -down,
    ]);
  const columns = [...hanging(-1).reverse(), ...across, ...hanging(1)];
  const rows = lines.map((line) =>
    columns.map(([x, y]) => {
      const z = zOf(line);
      const { falls } = line;
      if (falls !== undefined) return new Vector3(x, Math.min(y, -falls) + COVER_REST.lift, z);
      const wave = y < 0 ? 0.6 * y * 0.08 * Math.sin(z * 19) : 0;
      // Where the cloth hangs, its thickness points to the side.
      if (y < 0) return new Vector3(x + Math.sign(x) * (wave + line.lift), y + COVER_REST.lift, z);
      return new Vector3(x, line.lift + COVER_REST.lift + foldAt(x, z), z);
    }),
  );
  const geometry = new PartBin()
    .add(
      'wool',
      gridSurface(rows, { flip: true }),
      (_p, _n, i) => lines[Math.floor(i / columns.length)]!.color,
    )
    .mesh('wool', undefined as never).geometry;
  const [bones, shares] = [new Uint8Array(rows.length * columns.length * 4), [] as number[]];
  lines.forEach(({ row, falls }, r) =>
    columns.forEach(([x], c) => {
      const first = 1 + 3 * row;
      const slope = first + (x < 0 ? 0 : 2);
      const { aside } = COVER_REST;
      const far = Math.abs(x);
      const inner = far <= aside;
      const share = 1 - slopeShare(far);
      const i = (r * columns.length + c) * 4;
      if (falls !== undefined) {
        shares.push(1, 0, 0, 0);
        return;
      }
      bones.set([slope, inner ? first + 1 : 0, 0, 0], i);
      shares.push(1 - share, share, 0, 0);
    }),
  );
  geometry.setAttribute('skinIndex', new Uint8BufferAttribute(bones, 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(shares, 4));
  return geometry;
}

/** A blanket on the stage that follows the numbers of `Household.cover`. */
export class LivingCover {
  readonly root = new Group();
  private readonly bones: Bone[];

  constructor(surfaces: SurfaceKit, wool = 0) {
    this.bones = Array.from({ length: COVER_BONES }, (_, i) => {
      const bone = new Bone();
      bone.name = `cover-${i}`;
      bone.matrixAutoUpdate = false;
      return bone;
    });
    const skeleton = new Skeleton(
      this.bones,
      this.bones.map(() => new Matrix4()),
    );
    const mesh = new SkinnedMesh(
      coverGeometry(WOOLS[wool % WOOLS.length]!),
      surfaces.createSurface({ vertexColors: true, side: DoubleSide, roughness: 0.96 }),
    );
    mesh.name = 'wool';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.bind(skeleton, new Matrix4());
    this.root.add(...this.bones, mesh);
  }

  /** Takes three rows of four numbers for each bone. */
  follow(numbers: Float32Array, offset = 0): void {
    this.bones.forEach((bone, i) => {
      const rows = numbers.subarray(offset + i * BONE_NUMBERS, offset + (i + 1) * BONE_NUMBERS);
      bone.matrix.fromArray([...rows, 0, 0, 0, 1]).transpose();
      bone.matrixWorldNeedsUpdate = true;
    });
  }
}

/** The blanket over a sleeper who is not shown. On the page `Household.cover` moves it. */
export const definition = {
  id: 'cover',
  title: 'Blanket over a sleeper',
  radiusMeters: 1.1,
  heightMeters: 0.8,
  parameters: {
    wool: { label: 'Color of the wool', min: 0, max: WOOLS.length - 1, step: 1, initial: 0 },
    version: { label: 'Who sleeps below it', min: 0, max: 20, step: 1, initial: 2 },
    gravity: { label: 'Gravity, m/s²', min: 1, max: 20, step: 0.1, initial: 9.8 },
  },
  shots: {
    close: { position: [1.7, 1.45, 1.5], target: [0, 0.4, 0], fovDegrees: 34 },
  },
  build: ({ surfaces }, values): ColonyObject => {
    const { wool = 0, version = 2, gravity = 9.8 } = values;
    const cover = new LivingCover(surfaces, Math.round(wool));
    const { life } = sitterOf(Math.round(version));
    const rig = rigOf(life);
    const lying = {
      ...{ rig, seed: 5, morale: 0.8, watched: 0 as const, bed: bedFor(COT, 1) },
      act: { kind: 'asleep', bed: COT } as const,
      temper: temperOf(selfOf(), worldOf(gravity), 21),
    };
    const numbers = new Float32Array(COVER_BONES * BONE_NUMBERS);
    return {
      root: cover.root,
      update: (time) => {
        const laid = lieAt(lying, time);
        writeCover(life, skeletonOf(rig, laid.pose), laid, { bed: COT, gravity, size: 1 }, numbers);
        cover.follow(numbers);
      },
    };
  },
} satisfies ObjectDefinition;
