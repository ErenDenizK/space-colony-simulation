import {
  Bone,
  Float32BufferAttribute,
  Matrix4,
  type Mesh,
  type Object3D,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from 'three';
import { blend, PALETTE, shade } from '../../objects/src/kit/palette';
import { clamp01, gridSurface, lerp, type PartBin, smoothstep } from '../../objects/src/kit/shapes';
import { thinTube, v } from '../power-kit/plain';

/** The cloth, in meters. It is narrower at its tip, and its last part is ochre. */
export const CLOTH = { length: 2.3, hoist: 0.19, tip: 0.1, ochre: 0.62 } as const;

const STEPS = 64;
/** Points across the cloth. Folds need more than waves do. */
const ACROSS = 8;
/** Length of one wave in meters. */
const WAVE = 1.02;

interface Station {
  /** Meters from the pole. */
  s: number;
  middle: Vector3;
  /** Across the cloth, toward its upper edge. */
  wide: Vector3;
  /** Out of the cloth. */
  out: Vector3;
}

/**
 * The middle line of the cloth. Cloth does not stretch, so the line is built from directions and
 * keeps its length. `turn` runs from 0 to 2 pi through one cycle, and only whole multiples of it
 * appear, so the last moment runs on into the first.
 */
function stationsOf(start: Vector3, lift: number, turn: number): Station[] {
  const step = CLOTH.length / STEPS;
  const k = (Math.PI * 2) / WAVE;
  // A light cloth in a steady wind lies on a straight slope. Without wind it falls at the pole.
  const slope = (Math.PI / 2) * (1 - lift) ** 1.12;
  const directionAt = (s: number): Vector3 => {
    const u = s / CLOTH.length;
    const swing = lift ** 0.7 * smoothstep(0, 0.2, u) * (0.12 + 0.72 * u ** 1.1);
    const aside =
      swing * (Math.sin(k * s - turn) + 0.24 * Math.sin(1.72 * k * s - 2 * turn + 1.1)) +
      // Hanging cloth is never quite straight either.
      (1 - lift) ** 3 * 0.1 * Math.sin(s * 4.2 + 0.6);
    const down =
      slope * (1 - Math.exp(-s / 0.07)) * (1 + 0.16 * lift * (u - 0.4)) +
      swing * 0.62 * Math.sin(0.86 * k * s - turn + 1.9);
    return v(
      Math.sin(aside) * Math.cos(down),
      -Math.sin(down),
      -Math.cos(aside) * Math.cos(down),
    ).normalize();
  };
  const middle = start.clone();
  let along = v(0, 0, -1);
  let wide = v(0, 1, 0);
  return Array.from({ length: STEPS + 1 }, (_, i) => {
    const s = i * step;
    if (i > 0) middle.addScaledVector(directionAt(s - step / 2), step);
    const next = directionAt(s);
    // Carried along the line without a twist of its own.
    const axis = along.clone().cross(next);
    if (axis.lengthSq() > 1e-12)
      wide = wide.clone().applyAxisAngle(axis.normalize(), along.angleTo(next));
    along = next;
    wide.addScaledVector(along, -wide.dot(along)).normalize();
    const u = s / CLOTH.length;
    const twist =
      lift * 0.62 * u * Math.sin(0.9 * k * s - turn + 0.5) + (1 - lift) ** 3 * 1.5 * u ** 1.4;
    const turned = wide.clone().applyAxisAngle(along, twist);
    return { s, middle: middle.clone(), wide: turned, out: along.clone().cross(turned) };
  });
}

/** Adds the streamer. `start` is the middle of the edge that is sewn to the batten. */
export function addStreamer(parts: PartBin, start: Vector3, lift: number, turn: number): void {
  const stations = stationsOf(start, clamp01(lift), turn);
  const k = (Math.PI * 2) / WAVE;
  const slack = (1 - lift) ** 3;
  const at = ({ s, middle, wide, out }: Station, across: number): Vector3 => {
    const u = s / CLOTH.length;
    const half = lerp(CLOTH.hoist, CLOTH.tip, u) / 2;
    // The two edges run ahead of the middle, so that the cloth is hollow where a wave turns.
    const hollow = lift * 0.035 * u * Math.cos(k * s - turn) * (across * across - 0.4);
    // Hanging down, it lies in two or three folds along its length.
    const gather = slack * smoothstep(0.02, 0.2, s);
    const fold = gather * 0.034 * Math.sin(across * 5.2 + 0.6 + s * 0.9);
    return middle
      .clone()
      .addScaledVector(wide, across * half * (1 - 0.42 * gather))
      .addScaledVector(out, hollow + fold);
  };
  const paint = (_p: Vector3, _n: Vector3, index: number) => {
    const s = (Math.floor(index / (ACROSS + 1)) / STEPS) * CLOTH.length;
    const isEnd = s > CLOTH.length - CLOTH.ochre;
    const seam = Math.abs(s - (CLOTH.length - CLOTH.ochre)) < 0.03 ? 0.8 : 1;
    // Sun and dust have been at the free end longest.
    const cloth = blend(PALETTE.canvas, PALETTE.canvasSoil, 0.16 * (s / CLOTH.length));
    return shade(isEnd ? shade(PALETTE.accent, 1.08) : cloth, seam);
  };
  // One sheet that is seen from both sides. Two of them would throw shadows on each other.
  const rows = stations.map((station) =>
    Array.from({ length: ACROSS + 1 }, (_, i) => at(station, (i / ACROSS) * 2 - 1)),
  );
  parts.add('canvas', gridSurface(rows), paint);
  // A cord in each hem, which also keeps the thin shape from breaking up from afar.
  const split = Math.round(((CLOTH.length - CLOTH.ochre) / CLOTH.length) * STEPS);
  for (const across of [-1, 1])
    parts.add(
      'canvas',
      thinTube(
        stations.slice(0, split + 1).map((station) => at(station, across)),
        0.0055,
        5,
      ),
      shade(PALETTE.webbing, 0.8),
    );
  const end = [
    ...stations.slice(split).map((station) => at(station, 1)),
    ...stations
      .slice(split)
      .reverse()
      .map((station) => at(station, -1)),
  ];
  parts.add('canvas', thinTube(end, 0.0055, 5), shade(PALETTE.accent, 0.62));
}

/** Stations between two bones of the cloth. */
const BONE_EVERY = 4;

/**
 * The same streamer on a row of bones, so that it can fly. `parts` gets the cloth as it lies at
 * `turn`, and `pose` moves it on through its cycle.
 */
export class FlyingStreamer {
  private readonly bones: Bone[];
  private readonly skeleton: Skeleton;
  private readonly rest: Station[];

  constructor(
    private readonly start: Vector3,
    private readonly lift: number,
    turn: number,
  ) {
    this.rest = stationsOf(start, lift, turn);
    this.bones = Array.from({ length: STEPS / BONE_EVERY + 1 }, (_, i) => {
      const bone = new Bone();
      bone.name = `cloth ${i}`;
      bone.matrixAutoUpdate = false;
      return bone;
    });
    this.pose(turn);
    this.skeleton = new Skeleton(
      this.bones,
      this.bones.map(({ matrix }) => matrix.clone().invert()),
    );
  }

  pose(turn: number): void {
    const stations = stationsOf(this.start, this.lift, turn);
    this.bones.forEach((bone, i) => {
      const { middle, wide, out } = stations[i * BONE_EVERY]!;
      bone.matrix.makeBasis(out, wide, out.clone().cross(wide)).setPosition(middle);
      bone.matrixWorldNeedsUpdate = true;
    });
  }

  /** Hangs the finished cloth and its bones into the object. */
  hangIn(root: Object3D, cloth: Mesh): void {
    const { geometry, material, name } = cloth;
    const position = geometry.getAttribute('position');
    const indices = new Uint16Array(position.count * 4);
    const shares = new Float32Array(position.count * 4);
    const p = new Vector3();
    for (let i = 0; i < position.count; i += 1) {
      p.fromBufferAttribute(position, i);
      const at = this.stationAt(p) / BONE_EVERY;
      const bone = Math.min(this.bones.length - 2, Math.floor(at));
      indices.set([bone, bone + 1], i * 4);
      shares.set([1 - (at - bone), at - bone], i * 4);
    }
    geometry.setAttribute('skinIndex', new Uint16BufferAttribute(indices, 4));
    geometry.setAttribute('skinWeight', new Float32BufferAttribute(shares, 4));
    const mesh = new SkinnedMesh(geometry, material);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.bind(this.skeleton, new Matrix4());
    root.add(...this.bones, mesh);
  }

  /** How far along the cloth a point of it lies, in stations. */
  private stationAt(p: Vector3): number {
    const { rest } = this;
    let nearest = 0;
    rest.forEach(({ middle }, i) => {
      if (middle.distanceToSquared(p) < rest[nearest]!.middle.distanceToSquared(p)) nearest = i;
    });
    const { middle, wide, out } = rest[nearest]!;
    const along = p.clone().sub(middle).dot(wide.clone().cross(out).negate());
    const step = CLOTH.length / STEPS;
    return Math.min(STEPS, Math.max(0, nearest + along / step));
  }
}
