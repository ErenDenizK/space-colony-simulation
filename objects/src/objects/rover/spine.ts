import {
  BufferAttribute,
  Color,
  DataTexture,
  LinearFilter,
  type Mesh,
  RGBAFormat,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { PALETTE, shade } from '../../kit/palette';
import { button, type PartBin, rod, rope, softBox, turned } from '../../kit/shapes';
import type { Spot } from '../../kit/soft-parts';
import type { SurfaceKit } from '../../kit/surfaces';
import { createLitCloth } from '../house/glow';
import { CAB_BACK, LANTERN, LOAD_BACK, LOAD_FRONT, type LoadShape, spinePath } from './form';
import { type Cover, STRAPS } from './load';

const RADIUS = 0.046;
const CLAMP_HEIGHT = 2.54;
const up = new Vector3(0, 1, 0);
const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** A sleeve over a joint of the spar, with the bolts that go through it. */
function sleeve(parts: PartBin, at: Vector3, along: Vector3, length = 0.2): void {
  const reach = along.clone().multiplyScalar(length / 2);
  parts.add(
    'hard',
    rod(at.clone().sub(reach), at.clone().add(reach), RADIUS + 0.014, 16),
    PALETTE.fitting,
  );
  for (const end of [-1, 1])
    parts.add(
      'hard',
      rod(
        at.clone().addScaledVector(reach, end * 0.9),
        at.clone().addScaledVector(reach, end * 1.02),
        RADIUS + 0.021,
        24,
      ),
      PALETTE.shellDark,
    );
  const aside = new Vector3(0, 0, 1);
  for (const share of [-0.45, 0.45])
    for (const side of [-1, 1]) {
      const axis = aside.clone().multiplyScalar(side);
      parts.add(
        'fittings',
        button(
          at
            .clone()
            .addScaledVector(reach, share)
            .addScaledVector(axis, RADIUS + 0.011),
          axis,
          0.014,
          0.012,
          6,
        ),
        PALETTE.steel,
      );
    }
}

/** A strut from the bend of the spar to the back wall of the cab, with a collar round the spar. */
function wallClamp(parts: PartBin, at: Vector3, along: Vector3): void {
  const wall = v(CAB_BACK - 0.012, at.y, 0);
  parts.add(
    'hard',
    rod(
      at.clone().addScaledVector(along, -0.055),
      at.clone().addScaledVector(along, 0.055),
      RADIUS + 0.018,
      24,
    ),
    PALETTE.fitting,
  );
  parts.add('hard', rod(at, wall, 0.034, 16), PALETTE.fitting);
  parts.add('hard', softBox([0.026, 0.12, 0.3], [wall.x, wall.y, 0], 0.011), PALETTE.fitting);
  for (const z of [-0.11, 0.11])
    parts.add(
      'fittings',
      button(v(wall.x - 0.013, wall.y, z), v(-1, 0, 0), 0.018, 0.014, 6),
      PALETTE.steel,
    );
}

export function addSpine(parts: PartBin, shape: LoadShape, cover: Cover): void {
  const path = spinePath(shape);
  parts.add('hard', rope(path, RADIUS, 14), PALETTE.shellDark);

  const mastX = 0.085;
  // As high as the flat part of the wall allows, and never below the bend of a flat load.
  const near = path.findIndex((p) => p.x > CAB_BACK - 0.4 && p.y > CLAMP_HEIGHT);
  const held = path[near]!;
  const before = path[near - 1]!;
  const share = (CLAMP_HEIGHT - before.y) / (held.y - before.y);
  if (share > 0)
    wallClamp(parts, before.clone().lerp(held, share), held.clone().sub(before).normalize());
  // It folds here: above the roof, so that the rover fits under the lid of a crate.
  sleeve(parts, v(mastX, 3.1, 0), up, 0.24);
  // The very line of the spar over the load, so that whatever holds on to it touches it.
  const run = path.filter((p) => p.z === 0 && p.x < mastX - 0.02 && p.x > LOAD_BACK - 0.1);
  const sparAt = (x: number): number => {
    const next = Math.max(
      1,
      run.findIndex((p) => p.x >= x),
    );
    const [from, to] = [run[next - 1]!, run[next]!];
    return from.y + ((to.y - from.y) * (x - from.x)) / (to.x - from.x);
  };
  const sparPoint = (x: number): Vector3 => v(x, sparAt(x), 0);
  // Joints in the ridge, clear of the straps and of the cord.
  for (const x of [-1.98, -0.42])
    sleeve(
      parts,
      sparPoint(x),
      sparPoint(x + 0.05)
        .sub(sparPoint(x - 0.05))
        .normalize(),
    );

  // The foot at the tail, bolted to the frame.
  const foot = path[0]!;
  parts.add(
    'hard',
    softBox([0.13, 0.22, 0.2], [foot.x + 0.03, foot.y + 0.02, 0], 0.02, [0, 0, 0], 1),
    PALETTE.fitting,
  );
  for (const z of [-0.07, 0.07])
    for (const y of [-0.04, 0.08])
      parts.add(
        'fittings',
        button(v(foot.x - 0.034, foot.y + y, z), v(-1, 0, 0), 0.014, 0.012, 6),
        PALETTE.steel,
      );

  addLacing(parts, cover, sparAt, -1.86, -0.54);
  addLantern(parts);
}

/** Eyelets stand this share of the cover's width beside the ridge. */
const EYELET_ACROSS = 0.046;
const CORD = 0.0085;

/**
 * The cover hangs on the spar by one endless cord: through an eyelet on the door side, up and over
 * the spar, down through an eyelet on the far side, and back over. The spar carries the pull.
 */
function addLacing(
  parts: PartBin,
  cover: Cover,
  sparAt: (x: number) => number,
  back: number,
  front: number,
): void {
  const length = LOAD_FRONT - LOAD_BACK;
  // Four pitches lie between two straps, so that every strap passes between two eyelets.
  const pitch = ((STRAPS[1] - STRAPS[0]) * length) / 4;
  const first = LOAD_FRONT - STRAPS[0] * length;
  const holes: Spot[] = [];
  const step = pitch / 2;
  let hand = 1;
  for (let k = -8; k <= 24; k += 1) {
    const x = first - step / 2 - k * step;
    if (x > front - 0.03 || x < back + 0.02) continue;
    holes.push(cover((LOAD_FRONT - x) / length, 0.5 - hand * EYELET_ACROSS, 0.002));
    hand = -hand;
  }
  const bend = RADIUS + CORD * 0.9;
  const path: Vector3[] = [];
  holes.forEach((hole, i) => {
    const { point, normal } = hole;
    parts.add(
      'fittings',
      button(point.clone().addScaledVector(normal, -0.003), normal, 0.02, 0.008, 12),
      PALETTE.steel,
    );
    // It dives through the cloth and comes back out of the same eyelet.
    path.push(point.clone().addScaledVector(normal, -0.004));
    const next = holes[i + 1];
    if (!next) return;
    const to = next.point;
    // Straight from the cloth to where it touches the spar, then round its upper half.
    const touch = (p: Vector3): number => {
      const [dz, dy] = [Math.abs(p.z), p.y - sparAt(p.x)];
      return Math.atan2(dy, dz) + Math.acos(Math.min(1, bend / Math.hypot(dz, dy)));
    };
    const side = Math.sign(point.z);
    const [enter, leave] = [touch(point), Math.PI - touch(to)];
    for (let j = 0; j <= 6; j += 1) {
      const angle = enter + ((leave - enter) * j) / 6;
      const x = point.x + (to.x - point.x) * (0.36 + (0.28 * j) / 6);
      path.push(v(x, sparAt(x) + Math.sin(angle) * bend, side * Math.cos(angle) * bend));
    }
  });
  parts.add('canvas', rope(path, CORD, 6), PALETTE.rope);
}

/** How far below the ridge the light behind the cover is still seen, in meters. */
const GLOW_REACH = 1.6;

/** Lays the map of the light on the cover: along the rover, and down from the ridge. */
export function mapCover(mesh: Mesh, shape: LoadShape): Mesh {
  const position = mesh.geometry.getAttribute('position');
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i += 1) {
    const x = Math.min(LOAD_FRONT, Math.max(LOAD_BACK, position.getX(i)));
    uv[i * 2] = (LOAD_FRONT - x) / (LOAD_FRONT - LOAD_BACK);
    uv[i * 2 + 1] = Math.max(0, shape.ridgeAt(x) + 0.06 - position.getY(i)) / GLOW_REACH;
  }
  mesh.geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  return mesh;
}

/** The lamp of the load bay behind the cover, as in the house: bays shine, and straps stay dark. */
export function createCoverMap(): DataTexture {
  const [width, height] = [128, 64];
  const [deep, bright] = [new Color(0.5, 0.12, 0.02), new Color(1, 0.46, 0.12)];
  const lines = [0, ...STRAPS, 1];
  const texels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const down = ((y + 0.5) / height) * GLOW_REACH;
      const bay = lines.findIndex((_, i) => u <= lines[i + 1]!);
      const share = (u - lines[bay]!) / (lines[bay + 1]! - lines[bay]!);
      const swollen = Math.sin(Math.PI * share) ** 0.8;
      // The lamp hangs under the ridge near the cab; the load blocks its light lower down.
      const lamp = (0.4 + 0.6 * Math.exp(-((u / 0.7) ** 2))) * Math.exp(-((down / 0.7) ** 2));
      const light = lamp * (0.12 + 0.88 * swollen);
      const color = deep.clone().lerp(bright, light).multiplyScalar(light).convertLinearToSRGB();
      texels.set([color.r * 255, color.g * 255, color.b * 255, 255], (y * width + x) * 4);
    }
  const map = new DataTexture(texels, width, height, RGBAFormat);
  map.colorSpace = SRGBColorSpace;
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

/** Light of the load bay in the cloth along the seam. It draws the falling line of the spar at night. */
export function createSeamGlow(surfaces: SurfaceKit, cover: Cover, strength: number): Mesh {
  const [from, to] = [0.1, 0.95];
  const wide = 0.085;
  const [columns, rows] = [40, 8];
  // Bright between two straps and dark where a strap presses the cloth on the load.
  const bays = [from, ...STRAPS, to];
  return createLitCloth(
    surfaces,
    Array.from({ length: rows + 1 }, (_, r) =>
      Array.from({ length: columns + 1 }, (_, c) => {
        const edge = Math.abs((r / rows) * 2 - 1);
        const u = from + ((to - from) * c) / columns;
        return cover(u, 0.5 + wide * ((r / rows) * 2 - 1), 0.005 - 0.008 * edge ** 6).point;
      }),
    ),
    {
      name: 'seam',
      color: shade(PALETTE.canvas, 0.94),
      strength,
      texels: [96, 24],
      glowAt: (u, w) => {
        const at = from + (to - from) * u;
        const bay = bays.findIndex((_, i) => at <= bays[i + 1]!);
        const share = (at - bays[bay]!) / (bays[bay + 1]! - bays[bay]!);
        const along = Math.sin(Math.PI * Math.min(1, Math.max(0, share))) ** 0.7;
        const across = Math.max(0, 1 - Math.abs(w * 2 - 1) ** 1.6) ** 1.5;
        return new Color(1, 0.47, 0.17).multiplyScalar(along * across);
      },
    },
  );
}

/** A work light that hangs in a fork at the end of the crook. */
function addLantern(parts: PartBin): void {
  const { x, y, z } = LANTERN;
  const center: [number, number, number] = [x, y, z];
  parts.add('hard', rod(v(x, y + 0.23, z), v(x, y + 0.35, z), RADIUS + 0.012, 16), PALETTE.fitting);
  parts.add(
    'hard',
    turned(
      [
        [0.03, 0.235],
        [0.05, 0.225],
        [0.062, 0.2],
        [0.066, 0.17],
        [0.1, 0.13],
        [0.146, 0.05],
        [0.158, 0.012],
        [0.158, -0.004],
        [0.152, -0.01],
        [0.144, -0.004],
        [0.136, 0.03],
      ],
      center,
      32,
    ),
    (_p, normal) => shade(PALETTE.shell, normal.y < -0.4 ? 1.7 : 1),
  );
  // Cooling ribs around the neck.
  for (const h of [0.178, 0.196, 0.214])
    parts.add(
      'hard',
      turned(
        [
          [0.074, h - 0.004],
          [0.076, h],
          [0.074, h + 0.004],
        ],
        center,
        22,
      ),
      PALETTE.fitting,
    );
  // The glass is a shallow bowl below the shade, so that the light is seen from all around.
  parts.add(
    'lantern',
    turned(
      [
        [0.13, 0.02],
        [0.128, -0.012],
        [0.115, -0.036],
        [0.09, -0.054],
        [0.05, -0.066],
      ],
      center,
      32,
    ),
    PALETTE.linen,
  );
  // Two bent wires guard it.
  for (const turn of [0.4, 0.4 + Math.PI / 2]) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const wire = Array.from({ length: 17 }, (_, i) => {
      const angle = (i / 16) * Math.PI;
      const r = Math.cos(angle) * 0.148;
      return v(x + c * r, y + 0.0 - Math.sin(angle) ** 0.7 * 0.088, z + s * r);
    });
    parts.add('fittings', rope(wire, 0.005, 4), PALETTE.steel);
  }
}
