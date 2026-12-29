import {
  Color,
  type Mesh,
  Path,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { createLitCloth } from '../../objects/src/objects/house/glow';
import { crateShell, type WallCut } from '../../objects/src/kit/hard-parts';
import { blend, PALETTE, shade } from '../../objects/src/kit/palette';
import {
  gridSurface,
  lerp,
  type PartBin,
  place,
  profileRing,
  roundedRectangle,
  softBox,
} from '../../objects/src/kit/shapes';
import type { SurfaceKit } from '../../objects/src/kit/surfaces';
import { Nook, type Triple } from '../hall-parts/nook';
import { plainStay } from '../hall-parts/plain';
import { EAVE, LANTERN, taut } from './form';

const MIDDLE = (LANTERN.bottom + LANTERN.top) / 2;
const SIZE = LANTERN.half * 2;
export const GLOBE = new Vector3(LANTERN.x, MIDDLE + 0.12, LANTERN.z);
const GLOBE_RADIUS = 0.62;
/** Top of the post that the ropes hang from. */
const POST_METERS = 9;
export const BOOM = { y: 6.42, from: LANTERN.x - 1.35, to: -10.6 } as const;

/**
 * The first crate that ever stood here, hoisted to the top of the tent. Children go up to look at
 * the sky, and the globe in it burns for everybody who is still out.
 */
export function addLantern(parts: PartBin): void {
  const window: WallCut = { z: 0, y: 0.02, width: 1.72, height: 1.36, radius: 0.24 };
  crateShell(parts, {
    at: { position: [LANTERN.x, MIDDLE, LANTERN.z] },
    groups: { lining: 'lookout' },
    width: SIZE,
    height: LANTERN.top - LANTERN.bottom,
    depth: SIZE,
    radius: 0.34,
    front: 'open',
    back: 'open',
    right: [window],
    left: [window],
    recess: 0.24,
  });
  const room = new Nook(parts, 'lookout', [LANTERN.x, LANTERN.bottom, LANTERN.z]);
  const half = LANTERN.half - 0.13;
  const inside = LANTERN.top - LANTERN.bottom - 0.26;
  const long = half - 0.18;
  for (const y of [0.13, 0.13 + inside])
    room.add(
      place(new PlaneGeometry(half * 2, long * 2), [0, y, 0], [Math.PI / 2, 0, 0]),
      PALETTE.shellInside,
    );
  const wall = new Shape([
    new Vector2(-long, -inside / 2),
    new Vector2(long, -inside / 2),
    new Vector2(long, inside / 2),
    new Vector2(-long, inside / 2),
  ]);
  wall.holes.push(
    new Path(
      roundedRectangle(window.width, window.height, window.radius, 6).map((p) =>
        p.add(new Vector2(0, window.y)),
      ),
    ),
  );
  // The side walls have an inner face with the same opening.
  for (const side of [-1, 1] as const) {
    const facing: Triple = [side, 0, 0];
    const at = {
      position: [LANTERN.x + side * LANTERN.half, MIDDLE + window.y, LANTERN.z],
      facing,
    } as const;
    const right = new Vector3(0, 0, -side);
    const toSpace = (x: number, y: number, z: number): Vector3 =>
      new Vector3(...at.position).addScaledVector(right, x).add(new Vector3(side * z, y, 0));
    const shape = {
      width: window.width,
      height: window.height,
      radius: window.radius,
      cornerSteps: 8,
    };
    parts.add(
      'hard',
      profileRing(
        shape,
        [
          [0.09, -0.004],
          [0.09, 0.024],
          [0.075, 0.034],
          [0.005, 0.034],
          [-0.012, 0.02],
          [-0.012, -0.06],
        ],
        toSpace,
        { orient: false },
      ),
      PALETTE.shellDark,
    );
    parts.add(
      'lookout',
      profileRing(
        shape,
        [
          [-0.005, -0.03],
          [0, -0.135],
          [0.2, -0.135],
        ],
        toSpace,
        { orient: false },
      ),
      PALETTE.shellInside,
    );
    room.add(
      place(
        new ShapeGeometry(wall, 6),
        [side * half, 0.13 + inside / 2, 0],
        [0, -side * Math.PI * 0.5, 0],
      ),
      PALETTE.shellInside,
    );
    parts.add(
      'glass',
      place(
        new PlaneGeometry(window.width, window.height),
        [LANTERN.x + side * (LANTERN.half - 0.03), MIDDLE + window.y, LANTERN.z],
        [0, (side * Math.PI) / 2, 0],
      ),
      PALETTE.linen,
    );
  }
  for (const side of [-1, 1]) {
    parts.add(
      'glass',
      place(
        new PlaneGeometry(SIZE - 0.26, LANTERN.top - LANTERN.bottom - 0.26),
        [LANTERN.x, MIDDLE, LANTERN.z + side * (LANTERN.half - 0.12)],
        [0, side < 0 ? Math.PI : 0, 0],
      ),
      PALETTE.linen,
    );
    // A rail to lean on, and the bars that hold the panes.
    for (const x of [-0.42, 0.42])
      parts.add(
        'hard',
        softBox(
          [0.05, LANTERN.top - LANTERN.bottom - 0.24, 0.06],
          [LANTERN.x + x * 1.9 * 0.5, MIDDLE, LANTERN.z + side * (LANTERN.half - 0.12)],
          0.009,
        ),
        PALETTE.shellDark,
      );
  }
  room.box([half * 2, 0.04, half * 2 + 0.2], [0, 0.15, 0], PALETTE.wood);
  // A telescope on three legs looks out over the roofs.
  const scope = room.nook([0.62, 0.17, 0.62], 0.5);
  for (let i = 0; i < 3; i += 1) {
    const a = i * 2.09 + 0.4;
    scope.bar(
      [Math.cos(a) * 0.24, 0, Math.sin(a) * 0.24],
      [0, 0.72, 0],
      0.016,
      PALETTE.woodDark,
      5,
    );
  }
  scope.bar([0, 0.72, -0.34], [0, 1.02, 0.38], 0.062, PALETTE.fitting, 10);
  scope.bar([0, 1.02, 0.38], [0, 1.07, 0.5], 0.076, PALETTE.accent, 10);
  // A lid of quilted cloth lies on the roof, held by two straps.
  const roof = new Nook(parts, 'canvas', [LANTERN.x, LANTERN.top, LANTERN.z]);
  for (const x of [-0.74, 0, 0.74])
    roof.box([0.7, 0.13, SIZE - 0.34], [x, 0.045, 0], PALETTE.canvas, 0.06, [0, 0, 0]);
  for (const x of [-0.37, 0.37])
    roof.box([0.075, 0.02, SIZE - 0.3], [x, 0.075, 0], PALETTE.webbing);
}

/** A paper globe, as large as a child: the moon that this town has made itself. */
export function createGlobe(surfaces: SurfaceKit, light: number): Mesh {
  const [rings, sides] = [22, 30];
  const rows = Array.from({ length: rings + 1 }, (_, r) => {
    const tilt = -Math.PI / 2 + (r / rings) * Math.PI;
    // Paper folded on hoops.
    const radius = Math.max(0.004, Math.cos(tilt)) * GLOBE_RADIUS * (r % 2 ? 1.018 : 0.99);
    return Array.from({ length: sides + 1 }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      return new Vector3(
        GLOBE.x + Math.cos(angle) * radius,
        GLOBE.y + Math.sin(tilt) * GLOBE_RADIUS,
        GLOBE.z + Math.sin(angle) * radius,
      );
    });
  });
  return createLitCloth(surfaces, rows, {
    name: 'globe',
    color: PALETTE.linen,
    strength: 3 * light,
    flip: true,
    texels: [64, 64],
    glowAt: (u, v) => {
      const heart = Math.exp(-(((v - 0.46) / 0.42) ** 2));
      const fold = Math.abs(((v * rings * 0.5) % 1) * 2 - 1);
      // Continents of a second layer of paper, as somebody remembered them.
      const land =
        Math.sin(u * 12.6 + 2.2 * Math.sin(v * 7)) * Math.sin(v * 8.5 + 1.4 * Math.sin(u * 18.8)) >
        0.22
          ? 0.62
          : 1;
      const glow = (0.42 + 0.58 * heart) * (0.82 + 0.18 * fold) * land;
      return new Color(0.95, 0.5, 0.2).lerp(new Color(1, 0.86, 0.6), glow).multiplyScalar(glow);
    },
  });
}

/** The boom that hoisted the lantern stayed where it was. Now the longest swing hangs from it. */
export function addBoom(parts: PartBin, ties: readonly number[]): void {
  const yard = new Nook(parts, 'hard', [0, 0, LANTERN.z]);
  const { y, from, to } = BOOM;
  // It is made of three sleeves that slid out of each other.
  const joints = [from, lerp(from, to, 0.4), lerp(from, to, 0.75), to];
  [0.135, 0.11, 0.085].forEach((radius, i) => {
    yard.bar([joints[i]!, y, 0], [joints[i + 1]! - 0.2, y, 0], radius, PALETTE.fitting, 12);
    if (i < 2)
      yard.bar(
        [joints[i + 1]! + 0.09, y, 0],
        [joints[i + 1]! - 0.09, y, 0],
        radius + 0.03,
        PALETTE.shellDark,
        12,
      );
  });
  // The fork in which it turns, bolted to the collar.
  yard.box([0.3, 0.42, 0.4], [from + 0.05, y, 0], PALETTE.shellDark, 0.03);
  yard.bar([from - 0.12, y - 0.3, 0], [from - 0.12, y + 0.3, 0], 0.05, PALETTE.steel, 10);

  const { x } = LANTERN;
  yard.box([0.5, 0.05, 0.5], [x, LANTERN.top + 0.11, 0], PALETTE.shellDark, 0.012);
  yard.bar([x, LANTERN.top, 0], [x, POST_METERS - 0.06, 0], 0.06, PALETTE.fitting, 10);
  yard.box([0.2, 0.16, 0.16], [x, POST_METERS - 0.08, 0], PALETTE.shellDark, 0.03);
  const ropes = yard.nook([0, 0, 0], 0, 'canvas');
  const rope = shade(PALETTE.webbing, 0.9);
  for (const end of [joints[1]!, to + 0.15]) {
    ropes.bar([x, POST_METERS - 0.07, 0], [end, y + 0.09, 0], 0.022, rope, 6);
    yard.box([0.1, 0.12, 0.05], [end, y + 0.11, 0], PALETTE.steel, 0.004);
  }
  // Two stays pull against the boom. They end at the hoop of the eave.
  for (const strap of ties) {
    const { point, normal } = taut(strap, EAVE);
    const eye = point.clone().addScaledVector(normal, 0.09);
    yard.box([0.09, 0.09, 0.09], [eye.x, eye.y, eye.z - LANTERN.z], PALETTE.steel, 0.008);
    plainStay(parts, new Vector3(x, POST_METERS - 0.07, LANTERN.z), eye);
  }
  addPennants(
    parts,
    new Vector3(x, POST_METERS - 0.07, LANTERN.z),
    new Vector3(to + 0.15, y + 0.09, LANTERN.z),
  );
}

/** Scraps from the workshop, one from each child, along the rope that everybody sees. */
function addPennants(parts: PartBin, from: Vector3, to: Vector3): void {
  const colors = [PALETTE.wool, PALETTE.linen, PALETTE.ink, PALETTE.accent, PALETTE.leaf];
  const count = 19;
  for (let i = 0; i < count; i += 1) {
    const u = 0.1 + (i / (count - 1)) * 0.82;
    const top = from.clone().lerp(to, u);
    const wide = 0.17 + 0.03 * Math.sin(i * 2.3);
    const tall = 0.42 + 0.07 * Math.sin(i * 1.7);
    const along = to.clone().sub(from).normalize();
    const sway = 0.1 * Math.sin(i * 1.9);
    const at = (a: number, down: number): Vector3 =>
      top
        .clone()
        .addScaledVector(along, a * wide * (1 - 0.86 * down))
        .add(
          new Vector3(0.02 * down, -tall * down, sway * down + 0.03 * Math.sin(a * 2 + down * 3)),
        );
    parts.add(
      'canvas',
      gridSurface([0, 0.5, 1].map((down) => [-1, 0, 1].map((a) => at(a, down)))),
      blend(colors[i % colors.length]!, PALETTE.canvas, 0.12),
    );
  }
}
