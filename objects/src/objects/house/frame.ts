import { Vector3 } from 'three';
import {
  basePoint,
  baseNormal,
  EAVE,
  leanOf,
  LOW_SEAM,
  ridgeHeight,
  ridgeScallop,
  shiftAlong,
  skinPoint,
  STRAPS,
} from './form';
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
  rod,
} from '../../kit/shapes';
import { blend, PALETTE, shade } from '../../kit/palette';

const SPINE_CLEARANCE_METERS = 0.27;
/** The spine begins above the far end of the crate, so that one line runs over the whole house. */
export const SPINE_START = -0.306;

/** The spine follows the ridge above the canvas, so that the canvas can hang from it. */
export function spinePoint(t: number): Vector3 {
  const base = Math.max(t, 0);
  // It starts a little higher, on the roof of the crate.
  const y = ridgeHeight(base) + SPINE_CLEARANCE_METERS + 0.14 * (1 - smoothstep(0, 0.3, base));
  return new Vector3(shiftAlong(t, y), y, 0);
}

function addSpine(parts: PartBin): void {
  const acrossRidge = new Vector3(0, 0, 1);
  const path = Array.from({ length: 34 }, (_, i) => spinePoint(lerp(SPINE_START, 1, i / 33)));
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
  // Over the crate it stands on two shoes, and a cap closes its end.
  for (const share of [-0.285, -0.03]) {
    const { x } = spinePoint(share);
    parts.add('hard', softBox([0.2, 0.28, 0.13], [x, 3.23, 0], 0.03), PALETTE.fitting);
  }
  const start = spinePoint(SPINE_START);
  parts.add(
    'hard',
    softBox([0.1, 0.15, 0.19], [start.x + 0.01, start.y, 0], 0.025),
    PALETTE.fitting,
  );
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
    for (const s of [0.41, 0.76]) {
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
    // The dune has swallowed the rear foot.
    if (side === -1) continue;
    const foot = basePoint(t, 0, side);
    parts.add('hard', softBox([0.5, 0.05, 0.46], [foot.x, 0.015, foot.z], 0.02), PALETTE.fitting);
    parts.add(
      'hard',
      softBox([0.27, 0.2, 0.3], [foot.x - 0.01, 0.12, foot.z], 0.045),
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

/**
 * Two stays pull the end frame outward. That single pull stretches the whole house. They are a mesh
 * of their own because they throw no shadow: under this wide sun, a line this thin would only leave
 * broken dashes on the sand.
 */
function addStays(parts: PartBin): void {
  const apex = spinePoint(1.02);
  for (const side of [1, -1] as const) {
    const from = apex.clone().add(new Vector3(-0.12, -0.02, side * 0.1));
    const at = new Vector3(-7.7, 0, side * 1.75);
    const to = at.clone().setY(0.13);
    parts.add('shadowless', softBox([0.13, 0.12, 0.1], from.toArray(), 0.03), PALETTE.fitting);
    parts.add('shadowless', rope([from, to], 0.024, 10), PALETTE.webbing);
    // A bottle screw at hand height sets the tension.
    const along = to.clone().sub(from).normalize();
    const middle = from.clone().lerp(to, 0.79);
    const at2 = (distance: number): Vector3 => middle.clone().addScaledVector(along, distance);
    parts.add('shadowless', rod(at2(-0.15), at2(0.15), 0.036, 12), PALETTE.fitting);
    for (const end of [-1, 1])
      parts.add('shadowless', rod(at2(end * 0.15), at2(end * 0.18), 0.046, 12), PALETTE.steel);
    addGroundAnchor(parts, at, new Vector3(1, 0, 0), 'shadowless');
  }
}

/** The head of a screw pile: a broad plate settled into the sand, a stem, and a forged eye. */
export function addGroundAnchor(
  parts: PartBin,
  at: Vector3,
  across: Vector3,
  group = 'fittings',
): void {
  parts.add(
    group,
    turned(
      [
        [0.15, -0.03],
        [0.15, 0.012],
        [0.14, 0.022],
        [0.04, 0.036],
        [0.036, 0.075],
        [0.028, 0.085],
      ],
      [at.x, 0, at.z],
      16,
    ),
    PALETTE.fitting,
  );
  const eye = Array.from({ length: 14 }, (_, i) => {
    const angle = (i / 14) * Math.PI * 2;
    return new Vector3(at.x, 0.125 + Math.sin(angle) * 0.045, at.z).addScaledVector(
      across,
      Math.cos(angle) * 0.045,
    );
  });
  parts.add(group, rope(eye, 0.011, 6, true), PALETTE.steel);
}

/** The end wall is the pressure wall, one hand behind the frame: gores like a parachute, clamped around a round window. */
export const LOFT_WINDOW = { t: 0.95, y: 3.3, radius: 0.36 };

/**
 * A point on the inside of the whole hull at one place along the house: the canvas up to its free
 * edge, then the ridge cushion.
 */
function hullPoint(t: number, s: number, side: 1 | -1, inset: number): Vector3 {
  const edge = 1 - ridgeScallop(t);
  const normal = baseNormal(t, s, side);
  if (s <= edge) return skinPoint(t, s, side).addScaledVector(normal, -inset);
  const atEdge = skinPoint(t, edge, side).distanceTo(basePoint(t, edge, side));
  const share = (s - edge) / (1 - edge);
  const cushion = 0.14 * Math.sin((Math.min(1, share * 1.25) * Math.PI) / 2);
  const height = lerp(atEdge, cushion, smoothstep(0, 0.4, share));
  return basePoint(t, s, side).addScaledVector(normal, height - inset);
}

/**
 * The rim of an end wall as evenly spaced points: up the front, down the back, and along the foot.
 * `inset` moves it inward, for the lining.
 */
export function endRim(
  t: number,
  inset: number,
  foot: number,
  count: number,
  touchesSkin = false,
): Vector3[] {
  const rimPoint = (u: number, side: 1 | -1): Vector3 => {
    const s = lerp(foot, 1, u);
    if (touchesSkin) return hullPoint(t, s, side, inset);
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

/** Inside the hood, one bound hem runs up, over the ridge, and down, and a cord laces it. */
function addHoodLacing(parts: PartBin): void {
  const [hemFrom, hemTo, frameAt] = [0.954, 0.998, 1.012];
  const profile = [
    [hemFrom, 0.066],
    [hemFrom, 0.078],
    [0.976, 0.074],
    [hemTo, 0.05],
    [hemTo, 0.01],
  ] as const;
  // The canvas folds inward at its two seams, so the hem folds there too.
  const shares = [
    ...Array.from({ length: 46 }, (_, i) => lerp(0.06, 1, i / 45)),
    LOW_SEAM,
    EAVE,
  ].sort((a, b) => a - b);
  const rows = profile.map(([t, depth]) => [
    ...shares.map((s) => hullPoint(t, s, 1, depth)),
    ...shares.map((s) => hullPoint(t, s, -1, depth)).reverse(),
  ]);
  parts.add(
    'canvas',
    loftLoops(rows, { closed: false, orient: false }),
    shade(PALETTE.canvas, 0.9),
  );
  const eyeletAt = 0.985;
  for (const side of [1, -1] as const) {
    const count = 10;
    const cord: Vector3[] = [];
    for (let i = 0; i <= count * 2; i += 1) {
      const s = lerp(0.14, 0.9, i / (count * 2));
      if (i % 2 === 0) {
        const eyelet = hullPoint(eyeletAt, s, side, 0.068);
        const inward = baseNormal(eyeletAt, s, side).negate();
        parts.add('fittings', button(eyelet, inward, 0.016, 0.007, 8), PALETTE.steel);
        cord.push(eyelet.addScaledVector(inward, 0.01));
      } else {
        // On the frame it runs behind a pin.
        const inward = baseNormal(1, s, side).negate();
        const pin = basePoint(frameAt, s, side).addScaledVector(inward, 0.095);
        parts.add('fittings', button(pin, inward, 0.014, 0.024, 7), PALETTE.steel);
        cord.push(pin.clone().addScaledVector(inward, 0.01));
      }
    }
    parts.add('shadowless', rope(cord, 0.011, 6), shade(PALETTE.rope, 0.92));
  }
}

function addEndWall(parts: PartBin): void {
  const { t, y: middleY, radius } = LOFT_WINDOW;
  const count = 84;
  const gores = 14;
  const rim = endRim(t, 0.08, 0.02, count, true);
  const outward = framePlane(t).multiplyScalar(-1);
  const center = new Vector3(shiftAlong(t, middleY), middleY, 0);
  const rows: Vector3[][] = [];
  const rings = 8;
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
  // A sewn-in rope marks the line where the pressure wall meets the canvas.
  parts.add('canvas', rope(endRim(t, 0.1, 0.02, 84, true), 0.034, 5, true), PALETTE.rope);
  // Clamp ring of the loft window.
  const loop = (r: number, depth: number): Vector3[] => {
    const up = new Vector3(-leanOf(t), 1, 0).normalize();
    return Array.from({ length: 56 }, (_, i) => {
      const angle = (i / 56) * Math.PI * 2;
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

/** A work lamp hangs from an arm on the apex block. Under the hood it grazes the gores of the end wall. */
export const HOOD_LAMP = new Vector3(-5.44, 4.06, 0);

function addHoodLamp(parts: PartBin): void {
  const { x, y } = HOOD_LAMP;
  // The arm is bolted under the block and turns up at its end, so that the cord cannot slip off.
  const armY = 4.8;
  const post = shiftAlong(1.012, armY);
  parts.add(
    'hard',
    softBox([0.13, 0.34, 0.16], [post + 0.02, armY + 0.12, 0], 0.02),
    PALETTE.fitting,
  );
  parts.add(
    'fittings',
    rope(
      [
        [post, 0],
        [x - 0.06, 0],
        [x - 0.02, -0.008],
        [x + 0.02, -0.004],
        [x + 0.045, 0.02],
        [x + 0.05, 0.055],
      ].map(([px, dy]) => new Vector3(px, armY + dy!, 0)),
      0.013,
      10,
    ),
    PALETTE.steel,
  );
  const loop = Array.from({ length: 12 }, (_, i) => {
    const angle = (i / 12) * Math.PI * 2;
    return new Vector3(x, armY - 0.02 + Math.cos(angle) * 0.03, Math.sin(angle) * 0.02);
  });
  parts.add('canvas', rope(loop, 0.005, 5, true), PALETTE.webbing);
  parts.add(
    'canvas',
    rope([new Vector3(x, armY - 0.05, 0), new Vector3(x, y + 0.2, 0)], 0.007, 6),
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
      28,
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
  addHoodLacing(parts);
  addHoodLamp(parts);
}

/** The bulkhead ring that clamps the canvas to the crate. */
export function addCrateClamp(parts: PartBin): void {
  const steps = 22;
  const half = (side: 1 | -1): Vector3[] =>
    Array.from({ length: steps + 1 }, (_, i) => basePoint(0.004, lerp(0.04, 1, i / steps), side));
  const path = [...half(1), ...half(-1).reverse()];
  parts.add(
    'hard',
    sweepInPlane(path, new Vector3(1, 0, 0), chamferedOutline(0.13, 0.11, 0.02)),
    PALETTE.fitting,
  );
  // A thick rope sewn into the edge of the canvas keeps it from slipping out of the clamp.
  for (const side of [1, -1] as const) {
    const edge = Array.from({ length: 34 }, (_, i) => {
      const s = lerp(0.12, 0.985, i / 33);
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
