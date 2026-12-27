import { Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { crateShell, grabRail, lampStrip, radiator } from '../../objects/src/kit/hard-parts';
import { PALETTE, shade, wornEdges } from '../../objects/src/kit/palette';
import { lerp, type PartBin, rod, rope, softBox } from '../../objects/src/kit/shapes';
import {
  ballastBag,
  boxLoop,
  contactShade,
  groundAnchor,
  quilt,
  soilLip,
  strap,
} from '../../objects/src/kit/soft-parts';
import { gland } from '../../objects/src/objects/antenna/gland';
import { smooth } from '../../objects/src/objects/antenna/mast';
import { thinTube, v } from '../power-kit/plain';
import { type BankForm, CELL, frontOf } from './form';

const MIDDLE = CELL.lift + CELL.height / 2;
/** The box in which all cables meet. */
export const BOX = { width: 1.05, height: 1.3, depth: 0.72, z: 1.35 } as const;
export const boxX = (form: BankForm): number => form.crates[0]! - CELL.width / 2 - 0.98;

/** The outer straps run this far inside the edge of the tarp, as a share of its length. */
const EDGE = 0.017;

/** Crates full of cells. Their fins look forward, where the wind can reach them. */
export function addCrates(parts: PartBin, form: BankForm, footing: Footing): void {
  for (const [i, x] of form.crates.entries()) {
    crateShell(parts, {
      at: { position: [x, MIDDLE, 0] },
      width: CELL.width,
      height: CELL.height,
      depth: CELL.depth,
      radius: 0.28,
      front: 'closed',
      back: 'closed',
      hoops: [0.95],
      paint: shade(PALETTE.shell, 1 + 0.05 * Math.sin(i * 2.3)),
    });
    radiator(parts, {
      at: { position: frontOf(x, MIDDLE + 0.16, -0.03) },
      width: 1.3,
      height: 1.12,
      depth: 0.17,
      pitch: 0.17,
    });
    grabRail(parts, {
      at: { position: frontOf(x + 0.74, MIDDLE + 0.2, 0) },
      length: 0.5,
      detail: 0.7,
    });
    for (const dz of [-1.05, 1.05])
      parts.add(
        'hard',
        softBox([CELL.width - 0.25, CELL.lift + 0.14, 0.28], [x, CELL.lift / 2 - 0.05, dz], 0.015),
        PALETTE.woodDark,
      );
    const loop = boxLoop(v(x, 0, 0), CELL.width - 0.14, CELL.depth - 0.12, 0.24);
    contactShade(parts, loop, { reachMeters: 0.4, strength: 0.65, detail: 0.35 });
    soilLip(parts, footing, loop, {
      heightMeters: 0.19,
      reachMeters: 0.42,
      overlapMeters: 0.1,
      detail: 0.45,
      seed: i * 3 + 2,
    });
  }
}

/** One tarp over all of them. It stands clear of the crates, so that warm air finds a way out. */
export function addTarp(parts: PartBin, form: BankForm, footing: Footing): void {
  const straps = form.straps;
  const size: [number, number] = [form.right - form.left, form.tarpLength];
  const scallop = (u: number): number => {
    const lines = [0, ...straps, 1];
    const i = Math.min(lines.length - 2, Math.max(0, lines.findIndex((l) => l > u) - 1));
    const f = u >= 1 ? 1 : (u - lines[i]!) / (lines[i + 1]! - lines[i]!);
    return 4 * f * (1 - f);
  };
  // The free edge hollows out between two straps, as every edge of this cloth does.
  const on = quilt(
    parts,
    (u, w) => form.tarp(u, Math.max(0.028 * scallop(u) * (1 - w) ** 3 + w * 0.999, 0)),
    {
      sizeMeters: size,
      strapsU: [EDGE, ...straps, 1 - EDGE],
      swellMeters: 0.08,
      perMeter: 5,
      hemRadius: 0.02,
    },
  );
  for (const [i, u] of [EDGE, ...straps, 1 - EDGE].entries()) {
    const back = form.tarp(u, 1).point;
    const front = form.tarp(u, 0).point;
    const isPost = i === 0 || i === straps.length + 1;
    const foot = v(front.x + (isPost ? (i === 0 ? -0.25 : 0.25) : 0), 0, front.z + 0.72);
    const ring = groundAnchor(parts, footing, {
      at: foot,
      pull: front.clone().sub(foot).normalize(),
      plateRadius: 0.16,
      detail: 0.4,
    });
    const path = Array.from({ length: 18 }, (_, k) => on(u, lerp(0.985, 0, k / 17), 0.018));
    strap(parts, path, {
      widthMeters: 0.075,
      stitched: false,
      ring,
      buckle: 'cam',
      buckleMeters: 1.1,
    });
    if (footing === 'deck') {
      const at = back.clone().add(v(0, -0.1, -0.24));
      const low = groundAnchor(parts, footing, {
        at: at.setY(0),
        pull: v(0, 0.7, 0.7),
        detail: 0.4,
      });
      strap(parts, [on(u, 0.9, 0.012), on(u, 0.985, 0.012)], {
        widthMeters: 0.075,
        stitched: false,
        ring: low,
      });
    }
  }
  addSpines(parts, form);
  for (let i = 0; i < 6; i += 1) {
    const [a, b] = [
      lerp(form.left, form.right, (i + 0.06) / 6),
      lerp(form.left, form.right, (i + 0.94) / 6),
    ];
    ballastBag(parts, footing, {
      from: v(a, 0, -3.0 - 0.04 * Math.sin(i * 3)),
      to: v(b, 0, -3.02 + 0.05 * Math.sin(i * 2)),
      outward: v(0, 0, -1),
      depthMeters: 0.56,
      heightMeters: 0.4,
      detail: 0.42,
      seed: i * 1.3 + 2,
      tone: 0.95 + 0.07 * Math.abs(Math.sin(i * 2.2)),
    });
  }
}

/** Two dark tubes carry the cloth: one along the ridge, one along the front edge. */
function addSpines(parts: PartBin, form: BankForm): void {
  const along = (w: number, below: number, grow = 0.16): Vector3[] =>
    Array.from({ length: 15 }, (_, i) => {
      const u = lerp(-grow / 10, 1 + grow / 10, i / 14);
      const { point, normal } = form.tarp(u, w);
      return point.addScaledVector(normal, -below);
    });
  const ridge = along(0.44, 0.06);
  const front = along(0.004, 0.05, 0.3);
  parts.add('hard', rope(ridge, 0.055, 12), PALETTE.shellDark);
  parts.add('hard', rope(front, 0.045, 12), PALETTE.shellDark);
  for (const x of form.crates)
    for (const dx of [-0.62, 0.62]) {
      const u = (x + dx - form.left) / (form.right - form.left);
      const top = form.tarp(u, 0.44);
      const head = top.point.addScaledVector(top.normal, -0.06);
      const roof = CELL.lift + CELL.height - 0.03;
      parts.add('hard', rod(head, v(x + dx, roof, head.z), 0.032, 10), PALETTE.fitting);
      parts.add(
        'hard',
        softBox([0.2, 0.05, 0.2], [x + dx, roof + 0.03, head.z], 0.012),
        PALETTE.fitting,
      );
      const edge = form.tarp(u, 0.004);
      const tip = edge.point.addScaledVector(edge.normal, -0.05);
      const heel = v(x + dx, roof - 0.16, CELL.depth / 2 + 0.01);
      parts.add('hard', rod(tip, heel, 0.026, 9), PALETTE.fitting);
      parts.add('hard', softBox([0.1, 0.2, 0.05], heel.toArray(), 0.012), PALETTE.fitting);
    }
  // Two sleeves where the lengths meet.
  for (const line of [ridge, front])
    for (const i of [5, 10])
      parts.add(
        'hard',
        thinTube(
          [line[i]!.clone().lerp(line[i - 1]!, 0.22), line[i]!.clone().lerp(line[i + 1]!, 0.22)],
          0.08,
          12,
        ),
        PALETTE.fitting,
      );
}

/** A thick cable from every crate runs to the box at the left. From there, two leave. */
export function addCables(parts: PartBin, form: BankForm, footing: Footing): void {
  const x = boxX(form);
  const lie = footing === 'deck' ? 0.05 : 0.035;
  const radius = 0.052;
  form.crates.forEach((from, i) => {
    const start = frontOf(from - 0.55, CELL.lift + 0.3, -0.02);
    gland(parts, start, v(0, 0, 1), radius);
    const lane = 1.98 + i * 0.125;
    const end = v(x + BOX.width / 2 - 0.02, 0.36 + (i % 2) * 0.15, BOX.z - 0.2 + i * 0.13);
    const path = [
      start,
      start.clone().add(v(0, 0, 0.14)),
      start.clone().add(v(-0.06, -0.2, 0.3)),
      v(start.x - 0.32, lie + 0.02, lane - 0.02),
    ];
    // They lie side by side, and none of them lies straight.
    for (let along = start.x - 0.95; along > x + 1.25; along -= 0.85)
      path.push(v(along, lie, lane + 0.035 * Math.sin(along * 2.1 + i)));
    path.push(
      v(x + 0.98, lie + 0.02, lerp(lane, end.z, 0.35)),
      v(x + 0.72, end.y * 0.8, end.z + 0.02),
      end.clone().add(v(0.08, 0, 0)),
      end,
    );
    gland(parts, end, v(1, 0, 0), radius);
    parts.add(
      'hard',
      rope(smooth(path, 4), radius, 9),
      i % 2 ? PALETTE.rubber : shade(PALETTE.rubber, 1.5),
    );
  });
  // Clips keep the lanes apart.
  for (let i = 0; i + 1 < form.crates.length; i += 1) {
    const at = form.crates[i]! + 0.35;
    const lanes = form.crates.length - i - 1;
    parts.add(
      'hard',
      softBox(
        [0.09, 0.05, 0.13 * lanes + 0.12],
        [at, lie + radius + 0.005, 1.98 + (i + 1 + (lanes - 1) / 2) * 0.125],
        0.012,
      ),
      PALETTE.webbing,
    );
  }
  for (const [i, dz] of [-0.2, 0.06].entries()) {
    const start = v(x - BOX.width / 2 + 0.02, 0.4, BOX.z + dz);
    gland(parts, start, v(-1, 0, 0), 0.06);
    parts.add(
      'hard',
      rope(
        smooth(
          [
            start,
            start.clone().add(v(-0.14, 0, 0)),
            start.clone().add(v(-0.32, -0.2, 0.02)),
            v(start.x - 0.5, lie + 0.03, start.z + 0.08),
            v(start.x - 0.72, lie, start.z + 0.4 + i * 0.1),
            v(
              start.x - 0.78 + i * 0.1,
              footing === 'deck' ? lie : -0.08,
              start.z + 1.15 + i * 0.25,
            ),
          ],
          5,
        ),
        0.06,
        10,
      ),
      PALETTE.rubber,
    );
  }
}

/** The box of switches: one lever cuts everything off, and five lamps tell how full the bank is. */
export function addBox(parts: PartBin, form: BankForm, footing: Footing, full: number): Vector3 {
  const x = boxX(form);
  const front = BOX.z + BOX.depth / 2;
  const y = 0.12 + BOX.height / 2;
  crateShell(parts, {
    at: { position: [x, y, BOX.z] },
    width: BOX.width,
    height: BOX.height,
    depth: BOX.depth,
    radius: 0.2,
    front: 'closed',
    back: 'closed',
  });
  parts.add(
    'hard',
    softBox([BOX.width - 0.2, 0.24, BOX.depth - 0.1], [x, 0.05, BOX.z], 0.015),
    PALETTE.woodDark,
  );
  soilLip(parts, footing, boxLoop(v(x, 0, BOX.z), BOX.width - 0.1, BOX.depth - 0.06, 0.14), {
    heightMeters: 0.15,
    reachMeters: 0.45,
    overlapMeters: 0.08,
    detail: 0.4,
    seed: 6,
  });
  contactShade(parts, boxLoop(v(x, 0, BOX.z), BOX.width - 0.1, BOX.depth - 0.06, 0.14), {
    reachMeters: 0.35,
    detail: 0.35,
  });
  const plate = front - 0.02;
  parts.add(
    'hard',
    softBox([0.3, 0.52, 0.09], [x - 0.2, y + 0.12, plate], 0.025, [0, 0, 0], 2),
    wornEdges(PALETTE.shellDark),
  );
  const hub = v(x - 0.2, y + 0.06, plate + 0.05);
  parts.add('fittings', rod(hub, hub.clone().add(v(0, 0, 0.05)), 0.055, 16), PALETTE.steel);
  parts.add(
    'fittings',
    rod(hub.clone().add(v(0, 0, 0.03)), hub.clone().add(v(0, 0.23, 0.1)), 0.016, 9),
    PALETTE.steel,
  );
  parts.add(
    'hard',
    rod(hub.clone().add(v(-0.1, 0.235, 0.105)), hub.clone().add(v(0.1, 0.235, 0.105)), 0.026, 12),
    PALETTE.accent,
  );
  for (let i = 0; i < 5; i += 1) {
    const isLit = i < full * 5 - 0.01;
    parts.add(
      'hard',
      softBox([0.27, 0.085, 0.05], [x + 0.2, y - 0.1 + i * 0.105, plate], 0.012),
      PALETTE.shellDark,
    );
    parts.add(
      isLit ? 'glow' : 'hard',
      softBox([0.19, 0.045, 0.03], [x + 0.2, y - 0.1 + i * 0.105, plate + 0.022], 0.01),
      isLit ? PALETTE.linen : PALETTE.rubber,
    );
  }
  return v(x, y + 0.1, plate);
}

/** A strip of light below the front spine, over the way along the doors. */
export function addWorkLight(parts: PartBin, form: BankForm): Vector3 {
  const { point, normal } = form.tarp(0.3, 0.05);
  const at = point.addScaledVector(normal, -0.16);
  lampStrip(parts, { at: { position: at, facing: [0, -1, 0.15] }, length: 1.3, width: 0.06 });
  parts.add(
    'hard',
    rod(at.clone().add(v(-0.4, 0.14, 0)), at.clone().add(v(-0.4, 0, 0)), 0.012, 6),
    PALETTE.fitting,
  );
  parts.add(
    'hard',
    rod(at.clone().add(v(0.4, 0.14, 0)), at.clone().add(v(0.4, 0, 0)), 0.012, 6),
    PALETTE.fitting,
  );
  return at.add(v(0, -0.08, 0));
}
