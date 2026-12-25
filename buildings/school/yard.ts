import { type Color, TorusGeometry, Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { blend, PALETTE, shade } from '../../objects/src/kit/palette';
import { lerp, type PartBin, place, rope, softBox, webbing } from '../../objects/src/kit/shapes';
import { boxLoop, contactShade, soilLip } from '../../objects/src/kit/soft-parts';
import { Nook, type Triple } from '../hall-parts/nook';
import { plainAnchor } from '../hall-parts/plain';
import { LANTERN } from './form';
import { BOOM } from './lantern';

/** A freight crate with pressed fields, a band around it, and grips to climb by. */
function crate(
  parts: PartBin,
  at: Triple,
  size: Triple,
  turn: number,
  options: { color?: Color; grips?: boolean; stripe?: Color } = {},
): void {
  const { color = PALETTE.shell, grips = false, stripe } = options;
  const yard = new Nook(parts, 'hard', at, turn);
  const [w, h, d] = size;
  yard.box(size, [0, h / 2, 0], color, 0.13);
  // Two raised hoops, and a paler field between them on each face that shows.
  for (const x of [-w * 0.33, w * 0.33])
    yard.box([0.09, h + 0.035, d + 0.035], [x, h / 2, 0], shade(PALETTE.shellDark, 1), 0.02);
  for (const side of [-1, 1]) {
    yard.box(
      [w * 0.5, h * 0.6, 0.02],
      [0, h / 2, side * (d / 2 + 0.003)],
      shade(color, 1.22),
      0.004,
    );
    yard.box(
      [0.02, h * 0.6, d * 0.62],
      [side * (w / 2 + 0.003), h / 2, 0],
      shade(color, 1.22),
      0.004,
    );
  }
  // Every class paints one crate.
  if (stripe)
    for (const side of [-1, 1]) {
      const paint = blend(stripe, PALETTE.linen, 0.1);
      yard.box([w * 0.5, h * 0.17, 0.02], [0, h * 0.55, side * (d / 2 + 0.008)], paint, 0.004);
      yard.box([0.02, h * 0.17, d * 0.62], [side * (w / 2 + 0.008), h * 0.55, 0], paint, 0.004);
    }
  if (!grips) return;
  // Ochre is for hands: here they climb.
  for (let i = 0; i < 4; i += 1) {
    const x = [-0.2, 0.17, -0.12, 0.22][i]! * w;
    const y = (0.24 + i * 0.2) * h;
    yard.box([0.24, 0.05, 0.075], [x, y, d / 2 + 0.04], PALETTE.accent, 0.012, [
      0,
      0,
      0.12 * (i % 2 ? 1 : -1),
    ]);
  }
}

/** Webbing woven into a net that hangs from an edge down to the ground. */
function net(parts: PartBin, corners: readonly [Vector3, Vector3, Vector3, Vector3]): void {
  const [a, b, c, d] = corners;
  const at = (u: number, v: number): Vector3 => {
    const point = a.clone().lerp(b, u).lerp(d.clone().lerp(c, u), v);
    // It sags under its own weight.
    point.y -= 0.32 * Math.sin(Math.PI * v) * (0.7 + 0.3 * Math.sin(Math.PI * u));
    return point;
  };
  const normal = b.clone().sub(a).cross(d.clone().sub(a)).normalize();
  if (normal.y < 0) normal.negate();
  const lay = (points: Vector3[], width: number, lift: number): void => {
    parts.add(
      'canvas',
      webbing(
        points.map((p) => p.addScaledVector(normal, lift)),
        points.map(() => normal),
        width,
        0.014,
      ),
      PALETTE.webbing,
    );
  };
  for (let i = 0; i <= 5; i += 1)
    lay(
      Array.from({ length: 9 }, (_, k) => at(i / 5, k / 8)),
      i % 5 ? 0.05 : 0.08,
      0,
    );
  for (let i = 1; i <= 7; i += 1)
    lay(
      Array.from({ length: 6 }, (_, k) => at(k / 5, i / 7.4)),
      0.05,
      0.012,
    );
}

/** What only children here have: freight crates to climb, and a swing as long as a house is high. */
export function addYard(parts: PartBin, footing: Footing): void {
  const z = 0.35;
  const sand = blend(PALETTE.shell, PALETTE.ballast, 0.45);
  crate(parts, [-12.75, 0, z - 0.25], [1.85, 1.5, 1.85], 0.04, {
    grips: true,
    stripe: PALETTE.wool,
  });
  crate(parts, [-10.8, 0, z], [1.55, 1.05, 1.6], -0.1, {
    color: PALETTE.shellDark,
    stripe: PALETTE.accent,
  });
  crate(parts, [-12.8, 1.5, z - 0.4], [1.6, 1.3, 1.5], -0.14, { color: sand, stripe: PALETTE.ink });
  crate(parts, [-12.95, 2.8, z - 0.5], [0.95, 0.8, 0.95], 0.35, { stripe: PALETTE.leaf });
  for (const [x, w, d] of [
    [-12.75, 1.85, 1.85],
    [-10.8, 1.55, 1.6],
  ] as const) {
    const loop = boxLoop(new Vector3(x, 0, z - 0.1), w, d, 0.12);
    contactShade(parts, loop, { reachMeters: 0.4, strength: 0.75, detail: 0.3, steps: 3 });
    soilLip(parts, footing, loop, {
      heightMeters: 0.07,
      reachMeters: 0.5,
      overlapMeters: 0.03,
      detail: 0.35,
      seed: x,
    });
  }
  // A lid that did not find its crate again is a slide.
  const yard = new Nook(parts, 'hard', [-9.95, 0, z + 0.05], -0.1);
  const run = 1.9;
  const slope = Math.atan2(1.0, run);
  const long = Math.hypot(1.0, run) + 0.12;
  const slide: Triple = [run / 2, 0.54, 0];
  yard.box([long, 0.05, 0.92], slide, PALETTE.linen, 0.012, [0, 0, -slope]);
  for (const side of [-1, 1])
    yard.box(
      [long + 0.03, 0.2, 0.07],
      [slide[0], slide[1] + 0.04, side * 0.47],
      PALETTE.wool,
      0.02,
      [0, 0, -slope],
    );

  // The net leads from the middle crate down to two anchors in front.
  const foot = [-13.5, -12.0].map((x) => plainAnchor(parts, footing, new Vector3(x, 0, z + 2.75)));
  net(parts, [
    new Vector3(-13.45, 2.78, z + 0.24),
    new Vector3(-12.05, 2.78, z + 0.44),
    foot[1]!,
    foot[0]!,
  ]);

  addSwing(parts, -8.0, 0.14);
  addWheel(parts, -6.1);
}

/** A worn wheel of the first rover: two can lie in it. */
function addWheel(parts: PartBin, x: number): void {
  const [radius, tube, y] = [0.62, 0.17, 1.02];
  const center = new Vector3(x, y, LANTERN.z);
  const ring = new TorusGeometry(radius - tube, tube, 10, 30);
  // It hangs a little turned, as such things do.
  parts.add('hard', place(ring, center.toArray(), [0.1, 0.55, 0]), PALETTE.rubber);
  const out = new Vector3(Math.sin(0.55), 0, Math.cos(0.55));
  const aside = new Vector3(out.z, 0, -out.x);
  for (let i = 0; i < 18; i += 1) {
    const a = (i / 18) * Math.PI * 2;
    const at = center
      .clone()
      .addScaledVector(aside, Math.cos(a) * (radius + 0.005))
      .add(new Vector3(0, Math.sin(a) * (radius + 0.005), 0));
    const lug = softBox([0.05, 0.09, 0.27], [0, 0, 0], 0.004, [0, 0, a]);
    parts.add('hard', place(lug, at.toArray(), [0, 0.55, 0]), shade(PALETTE.shellDark, 0.9));
  }
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI;
    const end = aside
      .clone()
      .multiplyScalar(Math.cos(a))
      .add(new Vector3(0, Math.sin(a), 0));
    const reach = radius - tube;
    parts.add(
      'canvas',
      rope(
        [center.clone().addScaledVector(end, reach), center.clone().addScaledVector(end, -reach)],
        0.018,
        5,
      ),
      PALETTE.webbing,
    );
  }
  for (const side of [-1, 1]) {
    const tie = center
      .clone()
      .addScaledVector(aside, side * 0.36)
      .setY(y + 0.44);
    parts.add(
      'canvas',
      rope([tie, new Vector3(x, BOOM.y - 1.4, LANTERN.z)], 0.024, 6),
      PALETTE.rope,
    );
  }
  parts.add(
    'canvas',
    rope(
      [new Vector3(x, BOOM.y - 1.4, LANTERN.z), new Vector3(x, BOOM.y + 0.1, LANTERN.z)],
      0.03,
      6,
    ),
    PALETTE.rope,
  );
  parts.add(
    'fittings',
    softBox([0.09, 0.09, 0.09], [x, BOOM.y - 1.4, LANTERN.z], 0.006),
    PALETTE.steel,
  );
  parts.add(
    'hard',
    rope(
      [new Vector3(x - 0.05, BOOM.y, LANTERN.z), new Vector3(x + 0.05, BOOM.y, LANTERN.z)],
      0.135,
      12,
    ),
    PALETTE.webbing,
  );
}

/** The slower things fall, the longer a swing may be. On Mars this one takes almost eight seconds
 * to come back. */
function addSwing(parts: PartBin, x: number, angle: number): void {
  const top = BOOM.y - 0.09;
  const length = top - 0.62;
  const sway = (down: number, dx: number): Vector3 =>
    new Vector3(x + dx, top - Math.cos(angle) * down, LANTERN.z + Math.sin(angle) * down);
  for (const dx of [-0.48, 0.48]) {
    // Webbing around the boom, a ring, and a long strap to the seat.
    parts.add(
      'canvas',
      rope(
        Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return new Vector3(x + dx, BOOM.y + Math.cos(a) * 0.115, LANTERN.z + Math.sin(a) * 0.115);
        }),
        0.024,
        5,
        true,
      ),
      PALETTE.webbing,
    );
    const steps = 6;
    const path = Array.from({ length: steps + 1 }, (_, i) =>
      sway(lerp(0.02, length, i / steps), dx),
    );
    parts.add('canvas', rope(path, 0.026, 6), PALETTE.rope);
    // Where hands hold on, the rope is wrapped.
    parts.add(
      'hard',
      rope([sway(length - 1.05, dx), sway(length - 0.72, dx)], 0.038, 7),
      PALETTE.accent,
    );
    const knot = sway(length + 0.02, dx);
    parts.add('fittings', softBox([0.06, 0.07, 0.06], knot.toArray(), 0.006), PALETTE.steel);
  }
  const seat = sway(length, 0);
  // The seat is a cover from a small crate, with the same rounded corners.
  parts.add(
    'hard',
    softBox([1.2, 0.06, 0.36], seat.toArray(), 0.025, [-angle, 0, 0], 2),
    PALETTE.accent,
  );
  parts.add(
    'hard',
    softBox([0.8, 0.03, 0.22], [seat.x, seat.y + 0.03, seat.z], 0.008, [-angle, 0, 0]),
    shade(PALETTE.accent, 0.82),
  );
}
