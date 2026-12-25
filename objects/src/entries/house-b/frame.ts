import { Vector3 } from 'three';
import { basePoint, baseNormal, leanOf, ridgeHeight, shiftAlong, skinPoint, STRAPS } from './form';
import {
  button,
  chamferedOutline,
  gridSurface,
  lerp,
  loftLoops,
  type PartBin,
  rope,
  smoothstep,
  softBox,
  sweepInPlane,
  turned,
  webbing,
} from './geometry';
import { blend, PALETTE, shade } from './palette';

const SPINE_CLEARANCE_METERS = 0.27;

/** The spine follows the ridge above the canvas, so that the canvas can hang from it. */
export function spinePoint(t: number): Vector3 {
  const base = Math.max(t, 0);
  // It starts a little higher, on the roof of the crate.
  const y = ridgeHeight(base) + SPINE_CLEARANCE_METERS + 0.14 * (1 - smoothstep(0, 0.3, base));
  return new Vector3(shiftAlong(t, y), y, 0);
}

function addSpine(parts: PartBin): void {
  const acrossRidge = new Vector3(0, 0, 1);
  const path = Array.from({ length: 37 }, (_, i) => spinePoint(lerp(-0.1, 1, i / 36)));
  parts.add(
    'hard',
    sweepInPlane(path, acrossRidge, chamferedOutline(0.15, 0.11, 0.022)),
    PALETTE.shellDark,
  );
  // The spine traveled in lengths. A sleeve and two pins join them at every strap.
  for (const strap of STRAPS.slice(1, -1)) {
    const sleeve = [-0.02, 0, 0.02].map((offset) => spinePoint(strap + offset));
    parts.add(
      'hard',
      sweepInPlane(sleeve, acrossRidge, chamferedOutline(0.19, 0.15, 0.022)),
      PALETTE.fitting,
    );
    for (const offset of [-0.014, 0.014]) {
      const pin = spinePoint(strap + offset);
      for (const side of [1, -1])
        parts.add(
          'fittings',
          button(pin.clone().setZ(side * 0.074), new Vector3(0, 0, side), 0.02, 0.014, 8),
          PALETTE.steel,
        );
    }
  }
  // It ends in a shoe on the roof of the crate.
  const start = spinePoint(-0.085);
  parts.add('hard', softBox([0.46, 0.05, 0.36], [start.x, 3.115, 0], 0.015), PALETTE.fitting);
  parts.add('hard', softBox([0.24, 0.2, 0.2], [start.x, 3.2, 0], 0.03), PALETTE.fitting);
}

function framePlane(t: number): Vector3 {
  return new Vector3(1, leanOf(t), 0).normalize();
}

function addEndFrame(parts: PartBin): void {
  const t = 1.012;
  const normal = framePlane(1);
  const steps = 26;
  const half = (side: 1 | -1): Vector3[] =>
    Array.from({ length: steps + 1 }, (_, i) => basePoint(t, i / steps, side));
  const path = [...half(1), ...half(-1).reverse()];
  parts.add(
    'hard',
    sweepInPlane(path, normal, chamferedOutline(0.2, 0.15, 0.028)),
    PALETTE.shellDark,
  );
  for (const side of [1, -1] as const) {
    // Telescoping sleeves: the frame is taller than the crate that carried it.
    for (const s of [0.36, 0.76]) {
      const sleeve = Array.from({ length: 5 }, (_, i) => basePoint(t, s + (i - 2) * 0.016, side));
      parts.add(
        'hard',
        sweepInPlane(sleeve, normal, chamferedOutline(0.245, 0.195, 0.028)),
        PALETTE.fitting,
      );
      const out = baseNormal(1, s, side);
      for (const shift of [-0.018, 0.018]) {
        const pin = basePoint(t, s + shift, side).addScaledVector(out, 0.118);
        parts.add('fittings', button(pin, out, 0.026, 0.018, 8), PALETTE.steel);
      }
    }
    const foot = basePoint(t, 0, side);
    parts.add('hard', softBox([0.5, 0.05, 0.46], [foot.x, 0.015, foot.z], 0.02), PALETTE.fitting);
    parts.add(
      'hard',
      softBox([0.27, 0.2, 0.3], [foot.x - 0.01, 0.12, foot.z], 0.03),
      PALETTE.fitting,
    );
    for (const [dx, dz] of [
      [0.19, 0.17],
      [-0.19, 0.17],
      [0.19, -0.17],
      [-0.19, -0.17],
    ] as const)
      parts.add(
        'fittings',
        button(new Vector3(foot.x + dx, 0.038, foot.z + dz), new Vector3(0, 1, 0), 0.028, 0.03, 6),
        PALETTE.steel,
      );
  }
  // Two legs and the spine meet here.
  const apex = spinePoint(1.012);
  parts.add(
    'hard',
    softBox([0.24, 0.52, 0.34], [apex.x + 0.02, apex.y - 0.14, 0], 0.04, [0, 0, leanOf(1)], 2),
    PALETTE.fitting,
  );
  parts.add(
    'fittings',
    button(new Vector3(apex.x - 0.02, apex.y - 0.02, 0.17), new Vector3(0, 0, 1), 0.05, 0.03, 12),
    PALETTE.steel,
  );
  parts.add(
    'fittings',
    button(new Vector3(apex.x - 0.02, apex.y - 0.02, -0.17), new Vector3(0, 0, -1), 0.05, 0.03, 12),
    PALETTE.steel,
  );
}

/** Stays pull the end frame outward. That single pull stretches the whole house. */
function addStays(parts: PartBin): void {
  const apex = spinePoint(1.02);
  for (const side of [1, -1] as const) {
    const stays: [Vector3, Vector3][] = [
      [apex.clone().add(new Vector3(-0.1, 0, side * 0.12)), new Vector3(-7.15, 0.06, side * 1.15)],
      [
        basePoint(1.012, 0.56, side).addScaledVector(baseNormal(1, 0.56, side), 0.1),
        new Vector3(-6.75, 0.06, side * 3.35),
      ],
    ];
    for (const [from, to] of stays) {
      const outward = new Vector3(-1, 0.4, side * 0.4).normalize();
      parts.add('canvas', webbing([from, to], [outward, outward], 0.05, 0.012), PALETTE.webbing);
      parts.add('fittings', softBox([0.11, 0.1, 0.09], from.toArray(), 0.025), PALETTE.fitting);
      const buckle = from.clone().lerp(to, 0.8);
      const direction = to.clone().sub(from).normalize().multiplyScalar(0.11);
      parts.add(
        'fittings',
        rope([buckle.clone().sub(direction), buckle.clone().add(direction)], 0.03, 6),
        PALETTE.fitting,
      );
      parts.add(
        'fittings',
        turned(
          [
            [0.15, -0.02],
            [0.15, 0.015],
            [0.12, 0.035],
            [0.035, 0.04],
            [0.035, 0.1],
            [0.02, 0.115],
          ],
          [to.x, 0, to.z],
          14,
        ),
        PALETTE.fitting,
      );
    }
  }
}

/** The end wall sits deep inside the hood: gores like a parachute, clamped around a round window. */
export const LOFT_WINDOW = { t: 0.9, y: 3.3, radius: 0.36 };

/**
 * The rim of an end wall as evenly spaced points: up the front, down the back, and along the foot.
 * `inset` moves it inward, for the lining.
 */
export function endRim(t: number, inset: number, foot: number, count: number): Vector3[] {
  const rimPoint = (u: number, side: 1 | -1): Vector3 => {
    const s = lerp(foot, 1, u);
    return basePoint(t, s, side).addScaledVector(baseNormal(t, s, side), -inset);
  };
  const outline: Vector3[] = [];
  const steps = 60;
  for (let i = 0; i <= steps; i += 1) outline.push(rimPoint(i / steps, 1));
  for (let i = steps; i >= 0; i -= 1) outline.push(rimPoint(i / steps, -1));
  for (let i = 1; i < 20; i += 1)
    outline.push(outline[outline.length - 1]!.clone().lerp(outline[0]!, 1 / (20 - i + 1)));
  const lengths = [0];
  outline.forEach((point, i) => {
    if (i > 0) lengths.push(lengths[i - 1]! + point.distanceTo(outline[i - 1]!));
  });
  const total = lengths[lengths.length - 1]! + outline[0]!.distanceTo(outline[outline.length - 1]!);
  return Array.from({ length: count }, (_, i) => {
    const wanted = (i / count) * total;
    let k = lengths.findIndex((length) => length > wanted);
    if (k < 0) k = lengths.length;
    const from = lengths[k - 1]!;
    const to = lengths[k] ?? total;
    return outline[k - 1]!.clone().lerp(
      outline[k % outline.length]!,
      (wanted - from) / (to - from),
    );
  });
}

function addEndWall(parts: PartBin): void {
  const { t, y: middleY, radius } = LOFT_WINDOW;
  const count = 98;
  const gores = 14;
  const rim = endRim(t, 0, 0.05, count);
  const outward = framePlane(t).multiplyScalar(-1);
  const center = new Vector3(shiftAlong(t, middleY), middleY, 0);
  const rows: Vector3[][] = [];
  const rings = 9;
  const crease: number[] = [];
  for (let ring = 0; ring <= rings; ring += 1) {
    const rho = ring / rings;
    rows.push(
      rim.map((edge, i) => {
        const direction = edge.clone().sub(center);
        const start = direction
          .clone()
          .normalize()
          .multiplyScalar(radius + 0.11);
        const point = center.clone().add(start.lerp(direction, rho));
        const gore = ((i / count) * gores) % 1;
        const across = 4 * gore * (1 - gore);
        const swell = (1 - (2 * rho - 1) ** 2) ** 0.6;
        crease.push(Math.exp(-across * 5));
        const fold = 0.012 * Math.exp(-(1 - rho) * 7) * Math.sin(i * 1.7);
        return point.addScaledVector(outward, 0.05 * swell + 0.1 * swell * across ** 0.55 + fold);
      }),
    );
  }
  parts.add('canvas', gridSurface(rows, { closed: true, flip: true }), (position, _normal, index) =>
    blend(
      shade(PALETTE.canvas, 0.97 - 0.15 * crease[index]!),
      PALETTE.canvasSoil,
      (1 - smoothstep(0.4, 1.5, position.y)) * 0.5,
    ),
  );
  // Clamp ring of the loft window.
  const loop = (r: number, depth: number): Vector3[] => {
    const up = new Vector3(-leanOf(t), 1, 0).normalize();
    return Array.from({ length: 36 }, (_, i) => {
      const angle = (i / 36) * Math.PI * 2;
      return center
        .clone()
        .addScaledVector(outward, depth)
        .addScaledVector(up, Math.sin(angle) * r)
        .add(new Vector3(0, 0, Math.cos(angle) * r));
    });
  };
  const profile = [
    [radius + 0.12, -0.02],
    [radius + 0.12, 0.05],
    [radius + 0.1, 0.07],
    [radius + 0.04, 0.07],
    [radius + 0.03, 0.12],
    [radius, 0.12],
    [radius - 0.015, 0.1],
    [radius - 0.015, -0.12],
  ] as const;
  parts.add(
    'hard',
    loftLoops(
      profile.map(([r, d]) => loop(r, d)),
      { orient: false },
    ),
    PALETTE.fitting,
  );
  parts.add(
    'glass',
    loftLoops([loop(radius, 0.02)], { capEnd: true, orient: false }),
    PALETTE.linen,
  );
}

/** A work lamp hangs from the apex. Under the hood it grazes the gores of the end wall. */
export const HOOD_LAMP = new Vector3(-5.28, 4.12, 0);

function addHoodLamp(parts: PartBin): void {
  const { x, y } = HOOD_LAMP;
  parts.add(
    'canvas',
    rope([new Vector3(x - 0.2, 5.0, 0), new Vector3(x, y + 0.2, 0)], 0.008, 5),
    PALETTE.webbing,
  );
  parts.add(
    'fittings',
    turned(
      [
        [0.02, 0.22],
        [0.03, 0.14],
        [0.11, 0.05],
        [0.115, 0.03],
      ].reverse() as [number, number][],
      [x, y, 0],
      16,
    ),
    PALETTE.fitting,
  );
  parts.add(
    'glow',
    turned(
      [
        [0.05, -0.02],
        [0.075, 0.0],
        [0.075, 0.032],
      ],
      [x, y, 0],
      12,
    ),
    PALETTE.linen,
  );
}

export function addFrame(parts: PartBin): void {
  addSpine(parts);
  addEndFrame(parts);
  addStays(parts);
  addEndWall(parts);
  addHoodLamp(parts);
}

/** The bulkhead ring that clamps the canvas to the crate. */
export function addCrateClamp(parts: PartBin): void {
  const steps = 22;
  const half = (side: 1 | -1): Vector3[] =>
    Array.from({ length: steps + 1 }, (_, i) => basePoint(0.004, lerp(0.09, 1, i / steps), side));
  const path = [...half(1), ...half(-1).reverse()];
  parts.add(
    'hard',
    sweepInPlane(path, new Vector3(1, 0, 0), chamferedOutline(0.13, 0.11, 0.02)),
    PALETTE.fitting,
  );
  // A thick rope sewn into the edge of the canvas keeps it from slipping out of the clamp.
  for (const side of [1, -1] as const) {
    const edge = Array.from({ length: 49 }, (_, i) => {
      const s = lerp(0.12, 0.985, i / 48);
      return skinPoint(0.0165, s, side).addScaledVector(baseNormal(0.0165, s, side), 0.006);
    });
    parts.add('canvas', rope(edge, 0.034, 6), PALETTE.webbing);
  }
  for (let i = 0; i <= 8; i += 1) {
    for (const side of [1, -1] as const) {
      const at = basePoint(0.012, lerp(0.14, 0.97, i / 8), side);
      parts.add(
        'fittings',
        button(at.setX(3.143), new Vector3(-1, 0, 0), 0.02, 0.018, 6),
        PALETTE.steel,
      );
    }
  }
}
