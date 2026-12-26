import { Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { crateShell, lampStrip } from '../../objects/src/kit/hard-parts';
import { hexagon } from '../../objects/src/kit/hard-space';
import { PALETTE, shade, wornEdges } from '../../objects/src/kit/palette';
import {
  gridSurface,
  type PartBin,
  rod,
  rope,
  smoothstep,
  softBox,
  turned,
} from '../../objects/src/kit/shapes';
import {
  ballastBag,
  boxLoop,
  circleLoop,
  contactShade,
  groundAnchor,
  soilLip,
  stay,
} from '../../objects/src/kit/soft-parts';
import { gland } from '../../objects/src/objects/antenna/gland';
import { smooth } from '../../objects/src/objects/antenna/mast';
import { thinTube, v } from '../power-kit/plain';
import { COLLAR, type Fan, FENCE_METERS } from './form';

const UP = v(0, 1, 0);
const around = (angle: number, radius: number, y = 0): Vector3 =>
  v(Math.sin(angle) * radius, y, Math.cos(angle) * radius);

/** The head of the vessel. The core itself hangs below it, deep in the ground. */
export function addVessel(parts: PartBin): void {
  const center: [number, number, number] = [0, 0, 0];
  parts.add(
    'hard',
    turned(
      [
        [1.62, -0.1],
        [1.62, 0.1],
        [1.56, 0.14],
        [1.32, 0.14],
        [1.32, 0.62],
        [1.5, 0.64],
        [1.52, 0.66],
        [1.52, 0.78],
        [1.5, 0.8],
      ],
      center,
      56,
    ),
    PALETTE.shell,
  );
  parts.add(
    'hard',
    turned(
      [
        [1.5, 0.82],
        [1.52, 0.84],
        [1.52, 0.95],
        [1.49, 0.98],
        [1.24, 0.99],
        [1.16, 1.12],
        [0.98, 1.25],
        [0.7, 1.34],
        [0.42, 1.38],
        [0.42, 2.36],
        [0.5, 2.4],
      ],
      center,
      56,
    ),
    PALETTE.shellDark,
  );
  for (let i = 0; i < 20; i += 1) {
    const at = around((i / 20) * Math.PI * 2, 1.39, 0.97);
    parts.add('fittings', hexagon(at, UP, 0.052, 0.06), PALETTE.steel);
    parts.add(
      'fittings',
      rod(at.clone().setY(0.6), at.clone().setY(1.06), 0.022, 8),
      PALETTE.steel,
    );
  }
  // Eight small engines ring the neck. Each takes heat below and gives it off above.
  for (let i = 0; i < 8; i += 1) {
    const angle = ((i + 0.5) / 8) * Math.PI * 2;
    const at = around(angle, 0.86);
    parts.add(
      'hard',
      turned(
        [
          [0.13, 1.22],
          [0.13, 1.46],
          [0.17, 1.48],
          [0.17, 1.56],
          [0.13, 1.58],
          [0.13, 1.92],
          [0.1, 1.98],
          [0.05, 2.0],
        ],
        [at.x, 0, at.z],
        14,
      ),
      i % 4 === 1 ? shade(PALETTE.shell, 1.15) : PALETTE.shell,
    );
    parts.add(
      'fittings',
      rope(
        [
          at.clone().setY(1.97),
          at.clone().setY(2.14),
          around(angle, 0.8, 2.3),
          around(angle, COLLAR.radius, COLLAR.height - 0.08),
        ],
        0.035,
        8,
      ),
      PALETTE.steel,
    );
  }
}

/** Middle of the ring of bags around the core. */
const RING_METERS = 2.98;

/** Height of the soil that people heaped against the bags, more of it behind than in front. */
function heapAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const angle = Math.atan2(x, z);
  const crest = 0.52 + 0.3 * (0.5 - 0.5 * Math.cos(angle)) + 0.06 * Math.sin(angle * 3 + 1);
  const inner = smoothstep(RING_METERS - 0.12, RING_METERS + 0.2, r);
  const outer = 1 - smoothstep(3.1, 5.3 + 0.25 * Math.sin(angle * 4 + 2), r);
  return crest * inner * outer ** 1.2 + 0.05 * (1 - smoothstep(2.6, 3, r));
}

/** Soil stops what the vessel lets through. On a deck, crates full of water do. */
export function addShield(parts: PartBin, footing: Footing): void {
  if (footing === 'deck') {
    contactShade(parts, circleLoop(v(0, 0, 0), 1.6, 40), { reachMeters: 0.5, detail: 0.5 });
    for (let i = 0; i < 9; i += 1) {
      const angle = ((i + 0.5) / 9) * Math.PI * 2;
      const facing = around(angle, 1);
      crateShell(parts, {
        at: { position: around(angle, 3.05, 0.72), facing },
        width: 1.96,
        height: 1.32 + 0.14 * (1 - Math.cos(angle)),
        depth: 1.02,
        radius: 0.24,
        front: 'closed',
        back: 'closed',
        hoops: [0],
        hoopHalfWidth: 0.05,
      });
      for (const side of [-0.6, 0.6]) {
        const at = around(angle, 3.05).addScaledVector(facing.clone().cross(UP), side);
        parts.add(
          'hard',
          softBox([0.24, 0.12, 0.8], [at.x, 0.05, at.z], 0.012, [0, angle, 0]),
          PALETTE.woodDark,
        );
      }
      contactShade(parts, boxLoop(around(angle, 3.05), 1.9, 1, 0.2, angle), {
        reachMeters: 0.35,
        detail: 0.4,
      });
    }
    return;
  }
  const radii = [1.5, 1.75, 2.05, 2.4, 2.7, 2.9, 3.05, 3.2, 3.4, 3.7, 4.05, 4.45, 4.9, 5.3, 5.65];
  const sides = 64;
  const rows = radii.map((r, k) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      const rough = 0.05 * Math.sin(angle * 11 + r * 5) * Math.sin(angle * 5 - r * 3);
      const p = around(angle, r);
      const y = heapAt(p.x, p.z);
      // The rim lies a hair below the plain, so that it ends without a step.
      return p.setY(k === radii.length - 1 ? -0.008 : y + rough * Math.min(1, y * 2) + 0.006);
    }),
  );
  const bank = gridSurface(rows, { closed: true, flip: true });
  const normal = bank.getAttribute('normal');
  const lit = new Vector3();
  for (let i = 0; i < normal.count; i += 1) {
    // Toward the rim it takes the light of the plain, so that no edge shows.
    const level = smoothstep(4, 5.3, radii[Math.floor(i / sides)]!);
    lit.fromBufferAttribute(normal, i).lerp(UP, level).normalize();
    normal.setXYZ(i, lit.x, lit.y, lit.z);
  }
  parts.add('ground', bank, PALETTE.linen);
  // Two courses of bags stand on the ground by themselves. The soil only leans on them.
  const count = 11;
  for (const course of [0, 1])
    for (let i = 0; i < count; i += 1) {
      const seed = i + course * 20;
      const middle = ((i + 0.5 + course * 0.5) / count) * Math.PI * 2 + 0.02 * Math.sin(seed * 5);
      // In front, the upper course leaves a gap for the cable and for whoever has to look inside.
      if (course === 1 && Math.cos(middle - 0.25) > 0.93) continue;
      const [from, to] = [-1, 1].map((side) =>
        around(middle + side * 0.292, RING_METERS + 0.05 * Math.sin(seed * 3)),
      );
      addBagOn(parts, footing, from!, to!, course * 0.38, seed);
    }
}

/** A bag of the ring, on the ground or on the bags below it. */
function addBagOn(
  parts: PartBin,
  footing: Footing,
  from: Vector3,
  to: Vector3,
  y: number,
  seed: number,
): void {
  const own: PartBin = Object.create(parts) as PartBin;
  own.add = (group, geometry, paint) => {
    geometry.translate(0, y, 0);
    return parts.add(group, geometry, paint);
  };
  ballastBag(own, footing, {
    from,
    to,
    outward: from.clone().add(to).setY(0).normalize(),
    depthMeters: 0.64,
    heightMeters: 0.46,
    collar: false,
    detail: 0.4,
    seed: seed * 1.7,
    tone: 0.94 + 0.08 * Math.abs(Math.sin(seed * 2.1)),
  });
}

/** Stakes that lean outward, a line, and small flags. Everybody who walks here knows them. */
export function addFence(parts: PartBin, footing: Footing): void {
  const count = 17;
  const tops: Vector3[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = ((i + 0.5) / count) * Math.PI * 2 + 0.03 * Math.sin(i * 4);
    const foot = around(angle, FENCE_METERS);
    const lean = 0.2 + 0.05 * Math.sin(i * 7);
    const top = around(angle, FENCE_METERS + lean, 1.24 + 0.07 * Math.sin(i * 5));
    parts.add('hard', thinTube([foot.clone().setY(-0.05), top], 0.026, 7), PALETTE.shellDark);
    parts.add(
      'hard',
      thinTube([foot.clone().lerp(top, 0.86), foot.clone().lerp(top, 1.0)], 0.036, 7),
      PALETTE.canvas,
    );
    if (footing === 'deck')
      parts.add(
        'hard',
        turned(
          [
            [0.13, 0],
            [0.13, 0.02],
            [0.05, 0.03],
          ],
          [foot.x, 0, foot.z],
          12,
        ),
        PALETTE.fitting,
      );
    else
      soilLip(parts, footing, circleLoop(foot, 0.04, 16), {
        heightMeters: 0.07,
        reachMeters: 0.24,
        overlapMeters: 0.01,
        detail: 0.2,
        seed: i,
      });
    tops.push(foot.clone().lerp(top, 0.9));
  }
  tops.forEach((from, i) => {
    const to = tops[(i + 1) % count]!;
    const at = (t: number): Vector3 =>
      from
        .clone()
        .lerp(to, t)
        .add(v(0, -0.16 * 4 * t * (1 - t), 0));
    parts.add(
      'canvas',
      thinTube(
        [0, 0.25, 0.5, 0.75, 1].map((t) => at(t)),
        0.008,
        4,
      ),
      PALETTE.rope,
    );
    for (const t of [0.3, 0.7]) {
      const [a, b] = [at(t - 0.035), at(t + 0.035)];
      const swing = around(((i + t) / count) * Math.PI * 2, 0.07 * Math.sin(i * 3 + t * 9));
      const tip = a
        .clone()
        .lerp(b, 0.5)
        .add(v(0, -0.26, 0))
        .add(swing);
      parts.add(
        'canvas',
        gridSurface([
          [a, b],
          [tip, tip.clone().add(v(0.002, 0, 0.002))],
        ]),
        PALETTE.wool,
      );
    }
  });
}

/** Straps from the ribs to the ground, so that a storm cannot turn the fan. */
export function addStays(parts: PartBin, fan: Fan, footing: Footing): void {
  for (const rib of [1, 4, 8, 11, 13]) {
    const eye = fan.rib(rib, 0.68).addScaledVector(fan.normal(rib, 0.68), 0.05);
    const out = fan.outward(rib);
    const at = out.clone().multiplyScalar(6.15);
    const ring = groundAnchor(parts, footing, {
      at,
      pull: eye.clone().sub(at).normalize(),
      across: out.clone().cross(UP),
      plateRadius: 0.2,
      detail: 0.35,
    });
    stay(parts, eye, ring, { radiusMeters: 0.014, screwMeters: 1.1, detail: 0.45 });
  }
}

/** What leaves the ring: one cable, and a post that tells from a distance how the core is. */
export function addPost(parts: PartBin, footing: Footing): Vector3 {
  const at = v(1.35, 0, FENCE_METERS - 0.55);
  parts.add('hard', softBox([0.42, 0.08, 0.36], [at.x, 0.03, at.z], 0.015), PALETTE.fitting);
  parts.add('hard', softBox([0.12, 0.9, 0.1], [at.x, 0.48, at.z], 0.025), PALETTE.shellDark);
  parts.add(
    'hard',
    softBox([0.46, 0.44, 0.2], [at.x, 1.08, at.z], 0.05, [-0.12, 0, 0], 3),
    wornEdges(PALETTE.shell),
  );
  lampStrip(parts, {
    at: { position: [at.x, 1.33, at.z + 0.06], facing: [0, 0, 1] },
    length: 0.26,
    width: 0.05,
  });
  soilLip(parts, footing, boxLoop(at, 0.42, 0.36, 0.03), {
    heightMeters: 0.08,
    reachMeters: 0.3,
    detail: 0.4,
  });
  contactShade(parts, boxLoop(at, 0.42, 0.36, 0.03), { detail: 0.4 });
  // Out of the vessel, over the lowest bags, and to the post.
  const lie = 0.05;
  const start = v(0.62, 0.42, 1.17);
  const out = start.clone().setY(0).normalize();
  gland(parts, start, out, 0.05);
  const path = [start, start.clone().addScaledVector(out, 0.16)];
  if (footing === 'deck') path.push(v(0.95, 0.09, 1.78), v(1.03, lie, 2.2), v(1.02, lie, 3.6));
  else
    path.push(
      v(0.86, 0.36, 1.75),
      v(0.95, 0.5, 2.3),
      v(1.0, 0.56, 2.8),
      v(1.05, 0.5, 3.2),
      v(1.12, 0.12, 3.75),
    );
  path.push(v(1.3, lie, 4.4), v(1.6, lie, 5.2), v(1.55, lie, 5.8), v(1.36, lie + 0.02, 6.2));
  const smoothPath = smooth([...path, v(1.35, 0.3, at.z - 0.13), v(1.35, 0.86, at.z - 0.09)], 3);
  parts.add('hard', rope(smoothPath, 0.05, 8), PALETTE.rubber);
  return v(at.x, 1.33, at.z + 0.12);
}
