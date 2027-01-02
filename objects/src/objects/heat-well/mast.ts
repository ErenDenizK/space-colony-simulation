import { Vector3 } from 'three';
import type { Footing } from '../../contract';
import { hexagon } from '../../kit/hard-space';
import { PALETTE, shade } from '../../kit/palette';
import {
  chamferedOutline,
  gridSurface,
  lerp,
  type PartBin,
  rod,
  rope,
  softBox,
} from '../../kit/shapes';
import { ballastBag, groundAnchor, stay, sweepFrames } from '../../kit/soft-parts';
import { thinTube, v } from '../../../../buildings/power-kit/plain';
import { CROWN, CROWN_HALF, FEET, WELL } from './form';
import { bank, block } from './ground';

/** Upper ends of the three legs. */
const HEADS = [
  CROWN.clone().add(v(-CROWN_HALF, 0, 0.12)),
  CROWN.clone().add(v(CROWN_HALF, 0, 0.12)),
  CROWN.clone().add(v(0, -0.12, -0.2)),
] as const;

/** A place on a leg, by height as a share of its length. */
const leg = (index: number, t: number): Vector3 => FEET[index]!.clone().lerp(HEADS[index]!, t);

/** Three legs that folded together for the journey, with braces between them. */
export function addMast(parts: PartBin, footing: Footing): void {
  for (let i = 0; i < 3; i += 1) {
    const along = leg(i, 1).sub(leg(i, 0)).normalize();
    const side = v(0, 0, 1).cross(along).normalize();
    const up = along.clone().cross(side);
    const piece = (
      from: number,
      to: number,
      width: number,
      group = 'hard',
      color = PALETTE.shellDark,
    ): void => {
      parts.add(
        group,
        sweepFrames(
          [from, to].map((t) => ({ origin: leg(i, t), side, up })),
          chamferedOutline(width, width, width * 0.17),
        ),
        color,
      );
    };
    piece(0.012, 0.47, 0.26);
    piece(0.45, 1, 0.21);
    piece(0.425, 0.475, 0.32, 'hard', PALETTE.fitting);
    for (const t of [0.434, 0.466])
      for (const sign of [-1, 1])
        parts.add(
          'fittings',
          hexagon(
            leg(i, t).addScaledVector(up, sign * 0.158),
            up.clone().multiplyScalar(sign),
            0.03,
            0.025,
          ),
          PALETTE.steel,
        );
    addFoot(parts, footing, i);
  }
  // Rungs and slanting braces between the front legs, and slack-free wires on the other two sides.
  const steps = [0.36, 0.475, 0.58, 0.675, 0.76, 0.835, 0.9];
  steps.forEach((t, k) => {
    parts.add('hard', thinTube([leg(0, t), leg(1, t)], 0.045, 8), PALETTE.shellDark);
    const next = steps[k + 1];
    if (next === undefined) return;
    const [a, b] = k % 2 ? [0, 1] : [1, 0];
    parts.add('hard', thinTube([leg(a, t), leg(b, next)], 0.034, 7), PALETTE.shellDark);
  });
  for (const front of [0, 1])
    [0.36, 0.52, 0.66, 0.78, 0.88].forEach((t, k, all) => {
      parts.add('hard', thinTube([leg(front, t), leg(2, t)], 0.036, 7), PALETTE.shellDark);
      const next = all[k + 1];
      if (next === undefined) return;
      const [a, b] = k % 2 ? [front, 2] : [2, front];
      parts.add('hard', thinTube([leg(a, t), leg(b, next)], 0.026, 6), PALETTE.shellDark);
    });
  addCrown(parts);
  addScreen(parts);
  // One guy behind holds the mast while a rod is pulled.
  for (const at of [v(-7.6, 0, -4.1), v(-1.3, 0, -4.1)]) {
    const eye = CROWN.clone().add(v(Math.sign(at.x - CROWN.x) * 0.25, -0.25, -0.2));
    // The ring lies in the face of a block that is heavy enough for the pull.
    block(parts, footing, [at.x, at.z + 0.06], [0.52, 0.5], 0.07);
    const ring = groundAnchor(parts, 'deck', {
      at,
      groundAt: () => 0.07,
      pull: eye.clone().sub(at).normalize(),
      across: v(1, 0, 0),
      detail: 0.35,
    });
    stay(parts, eye, ring, { radiusMeters: 0.016, screwMeters: 1.1, detail: 0.45 });
  }
}

function addFoot(parts: PartBin, footing: Footing, index: number): void {
  const foot = FEET[index]!;
  block(parts, footing, [foot.x, foot.z], [0.86, 0.86], 0.12);
  parts.add('hard', softBox([0.62, 0.06, 0.62], [foot.x, 0.13, foot.z], 0.015), PALETTE.fitting);
  for (const side of [-1, 1])
    parts.add(
      'hard',
      softBox([0.05, 0.42, 0.36], [foot.x + side * 0.19, 0.26, foot.z], 0.015),
      PALETTE.fitting,
    );
  parts.add(
    'fittings',
    rod(foot.clone().add(v(-0.26, 0.3, 0)), foot.clone().add(v(0.26, 0.3, 0)), 0.045, 14),
    PALETTE.steel,
  );
  bank(parts, footing, {
    at: [foot.x, foot.z],
    size: [0.86, 0.86],
    height: 0.1,
    reach: 0.55,
    seed: index + 2,
  });
  const out = foot
    .clone()
    .sub(v(WELL.x, 0, -0.5))
    .normalize();
  const across = out.clone().cross(v(0, 1, 0));
  const middle = foot.clone().addScaledVector(out, 0.6).setY(-0.13);
  ballastBag(parts, footing, {
    from: middle.clone().addScaledVector(across, -0.72),
    to: middle.clone().addScaledVector(across, 0.7),
    outward: out,
    depthMeters: 0.6,
    heightMeters: 0.46,
    collar: false,
    detail: 0.42,
    seed: index * 2.3 + 1,
    tone: 1 - 0.05 * index,
  });
}

/** Wheels at the top, and the hook that hangs still since the last rod went down. */
function addCrown(parts: PartBin): void {
  parts.add(
    'hard',
    softBox([0.95, 0.3, 0.62], [CROWN.x, CROWN.y + 0.05, CROWN.z], 0.05, [0, 0, 0], 2),
    PALETTE.fitting,
  );
  const wheel = (x: number, y: number, z: number, radius: number): void => {
    parts.add('fittings', rod(v(x - 0.035, y, z), v(x + 0.035, y, z), radius, 26), PALETTE.steel);
    parts.add(
      'hard',
      rod(v(x - 0.045, y, z), v(x + 0.045, y, z), radius * 0.55, 18),
      PALETTE.shellDark,
    );
  };
  for (const dx of [-0.16, 0.16]) {
    wheel(CROWN.x + dx, CROWN.y + 0.32, CROWN.z, 0.25);
    for (const dz of [-0.17, 0.17])
      parts.add(
        'hard',
        softBox(
          [0.03, 0.4, 0.09],
          [CROWN.x + dx + 0.075 * Math.sign(dx), CROWN.y + 0.3, CROWN.z + dz],
          0.01,
        ),
        PALETTE.fitting,
      );
  }
  const block = v(WELL.x, 8.2, WELL.z);
  for (const dx of [-0.16, 0.16])
    for (const dz of [-0.06, 0.06])
      parts.add(
        'fittings',
        thinTube(
          [
            v(CROWN.x + dx, CROWN.y + 0.1, CROWN.z + dz),
            v(block.x + dx, block.y + 0.4, block.z + dz),
          ],
          0.012,
          5,
        ),
        PALETTE.steel,
      );
  parts.add(
    'hard',
    softBox([0.62, 0.72, 0.3], [block.x, block.y + 0.1, block.z], 0.09, [0, 0, 0], 3),
    PALETTE.shell,
  );
  parts.add(
    'hard',
    softBox([0.66, 0.12, 0.34], [block.x, block.y + 0.1, block.z], 0.03),
    PALETTE.accent,
  );
  // The hook, seen from the front.
  const hook = [
    [0, -0.24],
    [0, -0.42],
    [0.1, -0.52],
    [0.14, -0.66],
    [0.06, -0.78],
    [-0.07, -0.77],
    [-0.13, -0.66],
  ].map(([x, y]) => v(block.x + x!, block.y + y!, block.z));
  parts.add('fittings', rope(hook, 0.04, 9), PALETTE.steel);
}

/** A cloth between two legs broke the wind for whoever drilled. It still shelters the well. */
function addScreen(parts: PartBin): void {
  const [low, high] = [0.075, 0.33];
  const bays = 4;
  for (const [a, b] of [
    [0, 2],
    [2, 1],
  ] as const) {
    const at = (u: number, w: number, lift = 0): Vector3 => {
      const x = w * bays;
      const f = x - Math.floor(x);
      const puff = Math.sqrt(1 - (1 - Math.min(1, Math.min(f, 1 - f) / 0.4)) ** 2);
      const hollow = 4 * u * (1 - u);
      // Edges hollow out between the lashings, and the wind has filled the cloth.
      const t = lerp(low + 0.012 * hollow, high - 0.016 * hollow, w);
      const [p, q] = [leg(a, t), leg(b, t)];
      const edge = 0.055 + 0.014 * Math.abs(Math.sin(w * Math.PI * bays));
      const point = p.clone().lerp(q, lerp(edge, 1 - edge, u));
      const inward = q
        .clone()
        .sub(p)
        .cross(v(0, 1, 0))
        .normalize();
      if (
        inward.dot(
          point
            .clone()
            .sub(v(WELL.x, 0, 0))
            .setY(0),
        ) > 0
      )
        inward.negate();
      const belly =
        0.2 * hollow * Math.sin(Math.PI * Math.min(1, w * 1.05)) + 0.055 * puff * hollow ** 0.3;
      return point.addScaledVector(inward, belly + lift);
    };
    const us = Array.from({ length: 15 }, (_, i) => i / 14);
    const inBay = [0, 0.06, 0.18, 0.4, 0.6, 0.82, 0.94];
    const ws = [
      ...Array.from({ length: bays }, (_, i) => inBay.map((f) => (i + f) / bays)).flat(),
      1,
    ];
    parts.add('screen', gridSurface(ws.map((w) => us.map((u) => at(u, w)))), (_p, _n, index) => {
      const x = ws[Math.floor(index / us.length)]! * bays;
      const f = Math.min(x % 1, 1 - (x % 1));
      return shade(PALETTE.canvas, 1 - 0.15 * Math.exp(-f / 0.06));
    });
    for (let i = 0; i <= bays; i += 1) {
      const w = i / bays;
      for (const lift of [0.012, -0.012])
        parts.add(
          'screen',
          gridSurface(
            [-0.011, 0.011].map((d) => us.map((u) => at(u, Math.min(1, Math.max(0, w + d)), lift))),
          ),
          PALETTE.webbing,
        );
    }
    // One cord from eye to leg and back.
    for (const [index, u] of [
      [a, 0],
      [b, 1],
    ] as const) {
      const count = 17;
      const cord = Array.from({ length: count }, (_, i) => {
        const w = i / (count - 1);
        if (i % 2 === 0) return at(u, w);
        const p = leg(index, lerp(low, high, w));
        return p.addScaledVector(at(u, w).sub(p).normalize(), 0.12);
      });
      parts.add('canvas', thinTube(cord, 0.011, 5), PALETTE.rope);
    }
  }
}

/** Rods that were left over, stacked low on two sleepers between the mast and the crate. */
export function addRods(parts: PartBin, footing: Footing): void {
  const z = -3.3;
  const [left, right, radius] = [-3.25, 1.05, 0.075];
  for (const x of [left + 0.75, right - 0.75])
    block(parts, footing, [x, z], [0.16, 0.9], 0.11, PALETTE.woodDark);
  const layers = [4, 2];
  layers.forEach((count, layer) => {
    for (let i = 0; i < count; i += 1) {
      const at = z + (i - (layers[0]! - 1) / 2 + layer * 0.5) * radius * 2.12;
      const y = 0.11 + radius + layer * radius * 1.8;
      const shift = 0.13 * Math.sin(i * 2.6 + layer * 1.7);
      const [from, to] = [v(left + shift, y, at), v(right + shift, y, at)];
      parts.add(
        'fittings',
        thinTube([from, to], radius - 0.012, 7),
        shade(PALETTE.steel, 0.7 + 0.08 * ((i + layer) % 3)),
      );
      // The thread at one end, and the thick sleeve that takes it at the other.
      parts.add('fittings', rod(to.clone().add(v(-0.28, 0, 0)), to, radius, 7), PALETTE.fitting);
      parts.add(
        'fittings',
        rod(from.clone().add(v(-0.12, 0, 0)), from, radius * 0.62, 6),
        PALETTE.fitting,
      );
    }
  });
}
