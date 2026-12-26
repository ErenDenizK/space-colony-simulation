import { Vector3 } from 'three';
import type { Footing } from '../../contract';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  button,
  chamferedOutline,
  gridSurface,
  lerp,
  type PartBin,
  place,
  rope,
  smoothstep,
  softBox,
  sweepInPlane,
  turned,
  stage,
} from '../../kit/shapes';
import {
  boxLoop,
  clampRing,
  groundAnchor,
  lacing,
  ribbon,
  soilLip,
  type Spot,
  stay,
  stitches,
  strap,
} from '../../kit/soft-parts';
import { END_WALL_ALONG, FilmBin } from './film';
import {
  BAY_METERS,
  CLAMP_METERS,
  HEM_END_METERS,
  type Hull,
  NECK_METERS,
  RIDGE_Z,
  type Side,
  SILL_METERS,
  SPINE_METERS,
  WELD,
} from './form';
import { bankOf } from './ground';
import { tape } from './tape';
import { TrimmingBin } from './trim';

const X = new Vector3(1, 0, 0);
const STRAP_LIFT_METERS = 0.012;

/** One straight beam from the roof of the crate to beyond the far hoop. Everything hangs from it. */
function addSpine(parts: PartBin, hull: Hull): void {
  const from = hull.crateBack + 0.52;
  const to = hull.end - 0.3;
  const at = (x: number): Vector3 => new Vector3(x, SPINE_METERS, RIDGE_Z);
  parts.add(
    'hard',
    sweepInPlane([at(from), at(to)], new Vector3(0, 0, 1), chamferedOutline(0.15, 0.11, 0.022)),
    PALETTE.shellDark,
  );
  for (const [i, a] of hull.straps.entries()) {
    const x = hull.crateBack - a;
    // It traveled in lengths of two bays. A sleeve with two pins joins them.
    if (i % 2 === 1 && i < hull.bays) {
      parts.add(
        'hard',
        softBox([0.32, 0.19, 0.15], [x, SPINE_METERS, RIDGE_Z], 0.02),
        PALETTE.fitting,
      );
      for (const dx of [-0.11, 0.11])
        for (const side of [1, -1])
          parts.add(
            'fittings',
            button(
              new Vector3(x + dx, SPINE_METERS, RIDGE_Z + side * 0.074),
              new Vector3(0, 0, side),
              0.02,
              0.014,
              10,
            ),
            PALETTE.steel,
          );
    }
  }
  // Its near end rests on one shoe on the roof of the crate, over the hoop that carries it down.
  parts.add(
    'hard',
    softBox([0.24, 0.36, 0.17], [hull.crateBack + 0.36, SPINE_METERS - 0.21, RIDGE_Z], 0.03),
    PALETTE.fitting,
  );
  for (const x of [from, to])
    parts.add(
      'hard',
      softBox([0.09, 0.19, 0.15], [x, SPINE_METERS, RIDGE_Z], 0.025),
      PALETTE.fitting,
    );
}

/** The far hoop: it keeps the section open, and the spine rests on its crown. */
function addHoop(parts: PartBin, hull: Hull, footing: Footing): void {
  const a = hull.length + 0.03;
  const half = (side: Side): Vector3[] =>
    Array.from({ length: 34 }, (_, i) => {
      const { point, normal } = hull.base(a, i / 33, side);
      return point.addScaledVector(normal, 0.02);
    });
  const back = half(-1).reverse().slice(1);
  parts.add(
    'hard',
    sweepInPlane([...half(1), ...back], X, chamferedOutline(0.17, 0.14, 0.026)),
    PALETTE.shellDark,
  );
  const x = hull.crateBack - a;
  parts.add(
    'hard',
    softBox([0.17, 0.3, 0.26], [x, SPINE_METERS - 0.14, RIDGE_Z], 0.035, [0, 0, 0], 2),
    PALETTE.fitting,
  );
  const foot = hull.base(a, 0, 1).point;
  parts.add('hard', softBox([0.42, 0.05, 0.42], [x, 0.012, foot.z + 0.02], 0.012), PALETTE.fitting);
  parts.add('hard', softBox([0.24, 0.17, 0.27], [x, 0.1, foot.z + 0.02], 0.04), PALETTE.fitting);
  // Behind, the wind has raised the ground, and the foot stands on a plate of its own up there.
  const bank = footing === 'deck' ? undefined : bankOf(hull);
  const z = hull.base(a, 0.3 / hull.arcMeters(-1), -1).point.z - 0.02;
  // It lies as low as the lowest ground under its corners, so that no corner hangs in the air.
  const ground = bank
    ? Math.min(...[-0.24, 0.24].flatMap((dx) => [-0.25, 0.1].map((dz) => bank(x + dx, z + dz))))
    : 0;
  parts.add(
    'hard',
    softBox([0.44, 0.05, 0.4], [x, ground + 0.008, z - 0.03], 0.012),
    PALETTE.fitting,
  );
  parts.add('hard', softBox([0.25, 0.2, 0.24], [x, ground + 0.1, z], 0.04), PALETTE.fitting);
  for (const dx of [-0.16, 0.16])
    parts.add(
      'fittings',
      button(new Vector3(x + dx, ground + 0.033, z - 0.15), new Vector3(0, 1, 0), 0.02, 0.014, 8),
      PALETTE.steel,
    );
  soilLip(parts, footing, boxLoop(new Vector3(x, 0, z - 0.03), 0.44, 0.4, 0.04), {
    heightMeters: 0.05,
    reachMeters: 0.2,
    overlapMeters: 0.035,
    innerMeters: 0.034,
    detail: 0.5,
    ...(bank && { groundAt: bank }),
  });
}

/** A cushion like an umbrella closes the far end. Its straps run together in one boss. */
const BOSS = new Vector3(0, 1.62, 0.06);

function addEndWall(parts: PartBin, film: FilmBin, hull: Hull): void {
  const a = hull.length - 0.02;
  const gores = 12;
  const perGore = 8;
  const count = gores * perGore;
  const center = BOSS.clone().setX(hull.crateBack - a);
  const outline = [
    ...Array.from({ length: 90 }, (_, i) => hull.base(a, i / 90, 1)),
    ...Array.from({ length: 91 }, (_, i) => hull.base(a, 1 - i / 90, -1)),
  ].map(({ point, normal }) => point.addScaledVector(normal, -0.04));
  // Rays at even angles, so that the straps spread like the ribs of an umbrella.
  const rimAt = (angle: number): Vector3 => {
    const ray = new Vector3(0, Math.sin(angle), Math.cos(angle));
    let best = outline[0]!;
    let closest = -Infinity;
    for (const point of outline) {
      const d = point.clone().sub(center).setX(0).normalize().dot(ray);
      if (d > closest) [closest, best] = [d, point];
    }
    // Below, the film ends in the ground rail.
    const floor = ray.y < -0.01 ? (0.05 - center.y) / ray.y : Infinity;
    const radius = Math.min(best.clone().sub(center).setX(0).length(), floor);
    return center.clone().addScaledVector(ray, radius);
  };
  const rims = Array.from({ length: count }, (_, i) => rimAt((i / count) * Math.PI * 2 + 0.26));
  const rings = 10;
  const at = (rho: number, column: number): Vector3 => {
    const rim = rims[column % count]!;
    const away = rim.clone().sub(center);
    const point = center.clone().add(away.multiplyScalar(lerp(0.2 / away.length(), 1, rho)));
    const gore = (column % perGore) / perGore;
    const puff = Math.sqrt(4 * gore * (1 - gore));
    const dome = Math.sqrt(Math.max(0, 1 - rho ** 3));
    return point.add(
      new Vector3(-0.26 * dome - 0.09 * puff * Math.sin(rho * Math.PI) ** 0.6, 0, 0),
    );
  };
  const rows = Array.from({ length: rings + 1 }, (_, r) =>
    Array.from({ length: count }, (_, c) => at(r / rings, c)),
  );
  /** Meters from a place in one ring to the rib beside it. */
  const toRib = (row: readonly Vector3[], c: number): number => {
    const step = perGore * Math.round(c / perGore);
    return row[c]!.distanceTo(row[step % count]!);
  };
  film.add(
    'outer',
    rows,
    rows.map((row) => row.map((p, c) => [p.z + END_WALL_ALONG, p.y, toRib(row, c), 1])),
    { closed: true, flip: true },
  );
  // From the room, the end is lit like the other far walls.
  const lining = rows
    .filter((_, r) => r % 2 === 0)
    .map((row) =>
      row.filter((_, c) => c % 2 === 0).map((p) => p.clone().add(new Vector3(0.03, 0, 0))),
    );
  film.add(
    'inner',
    lining,
    lining.map((row) =>
      row.map((p, c) => {
        const half = perGore / 2;
        const rib = row[(half * Math.round(c / half)) % row.length]!;
        return [p.z + END_WALL_ALONG, p.y, p.distanceTo(rib), 0.6] as const;
      }),
    ),
    { closed: true, flip: true },
  );
  for (let gore = 0; gore < gores; gore += 1) {
    const path: Spot[] = Array.from({ length: 8 }, (_, i) => ({
      point: at(i / 7, gore * perGore).add(new Vector3(-0.012, 0, 0)),
      normal: new Vector3(-1, 0, 0),
    }));
    parts.add('webbing', ribbon(path, 0.05, 0.009), PALETTE.webbing);
  }
  const disc = turned(
    [
      [0.23, 0],
      [0.23, 0.05],
      [0.21, 0.07],
      [0.12, 0.085],
      [0.1, 0.12],
      [0.05, 0.13],
    ],
    [0, 0, 0],
    40,
  );
  parts.add(
    'webbing',
    place(disc, [center.x - 0.24, center.y, center.z], [0, 0, Math.PI / 2]),
    PALETTE.fitting,
  );
}

/** One stay pulls the spine outward and keeps the whole skin tight. */
function addStay(parts: PartBin, hull: Hull, footing: Footing): void {
  const from = new Vector3(hull.end - 0.26, SPINE_METERS - 0.04, RIDGE_Z);
  const at = new Vector3(hull.end - 1.85, 0, RIDGE_Z);
  const ring = groundAnchor(parts, footing, {
    at,
    pull: from.clone().sub(at).normalize(),
    across: new Vector3(0, 0, 1),
    detail: 0.4,
  });
  stay(parts, from, ring, { radiusMeters: 0.018, screwMeters: 1.15 });
}

function addStraps(parts: PartBin, hull: Hull, footing: Footing): void {
  const railFace = hull.base(NECK_METERS, SILL_METERS / hull.arcMeters(-1), -1).point.z - 0.085;
  for (const a of hull.straps.slice(0, -1)) {
    const x = hull.crateBack - a;
    for (const side of [1, -1] as const) {
      const lowest = side === 1 ? 0.135 : (SILL_METERS + 0.03) / hull.arcMeters(-1);
      const steps = side === 1 ? 12 : 7;
      const shares = Array.from({ length: steps + 1 }, (_, i) => lerp(0.985, lowest, i / steps));
      const path: Spot[] = [
        {
          point: new Vector3(x, SPINE_METERS + 0.02, RIDGE_Z + side * 0.075),
          normal: new Vector3(0, 0.2, side).normalize(),
        },
        ...shares.map((s) => hull.skin(a, s, side, STRAP_LIFT_METERS)),
      ];
      if (side === 1) {
        const at = new Vector3(x, 0, 2.86);
        // The thread of an ice screw is a coil, and its inner half is sunk in the steel.
        const outside = new TrimmingBin(
          parts,
          (point, group) =>
            group === 'fittings' &&
            point.y < 0.07 &&
            (point.y < -0.002 || Math.hypot(point.x - at.x, point.z - at.z) < 0.0208),
        );
        const ring = groundAnchor(outside, footing, {
          at,
          pull: new Vector3(0, 0.75, -0.66),
          detail: 0.26,
        });
        strap(parts, path, {
          ring,
          buckle: 'cam',
          buckleMeters: 0.36,
          // Pulled tight over the bag, it runs straight.
          bendMeters: 0.13,
          stitched: false,
          group: 'webbing',
        });
        const near = path.filter(({ point }) => point.y < 1.75);
        for (const sideways of [-0.024, 0.024])
          stitches(parts, near, { sideways, above: 0.01, spacingMeters: 0.08 });
      } else {
        // Behind, the rail holds the straps: each runs down over the hem and under one plate.
        for (const [y, out] of [
          [SILL_METERS - 0.035, 0],
          [SILL_METERS - 0.13, 0.002],
        ] as const)
          path.push({ point: new Vector3(x, y, railFace - out), normal: new Vector3(0, 0, -1) });
        parts.add('webbing', tape(path, 0.07, 0.01), PALETTE.webbing);
        const plate = new Vector3(x, SILL_METERS - 0.09, railFace - 0.014);
        parts.add('hard', softBox([0.2, 0.06, 0.018], plate.toArray(), 0.006), PALETTE.fitting);
        for (const dx of [-0.068, 0.068])
          parts.add(
            'fittings',
            button(
              plate.clone().add(new Vector3(dx, 0, -0.008)),
              new Vector3(0, 0, -1),
              0.016,
              0.012,
              8,
            ),
            PALETTE.steel,
          );
      }
    }
    parts.add(
      'webbing',
      softBox([0.076, 0.19, 0.165], [x, SPINE_METERS + 0.012, RIDGE_Z], 0.03),
      shade(PALETTE.webbing, 0.94),
    );
  }
}

/** The free edge of each cushion is hemmed over a cord and laced to pins on the spine. */
function addRidge(parts: PartBin, hull: Hull): void {
  for (const side of [1, -1] as const) {
    const hem = Array.from({ length: hull.bays * 10 + 1 }, (_, i) => {
      const a = NECK_METERS + (i / 10) * BAY_METERS;
      return hull.skin(a, hull.scallop(a), side).point;
    });
    parts.add('canvas', rope(hem, 0.018, 6), PALETTE.rope);
    for (let bay = 0; bay < hull.bays; bay += 1) {
      const start = NECK_METERS + bay * BAY_METERS;
      // Two legs up in each bay: enough to hold it, and calm from afar.
      const holes = 2;
      const from = Array.from({ length: holes + 1 }, (_, i) => {
        const a = start + BAY_METERS * lerp(0.14, 0.86, i / holes);
        return hull.skin(a, hull.scallop(a) - 0.014, side, 0.004);
      });
      const to = Array.from({ length: holes }, (_, i) => {
        const a = start + BAY_METERS * lerp(0.14, 0.86, (i + 0.5) / holes);
        return {
          point: new Vector3(hull.crateBack - a, SPINE_METERS - 0.035, RIDGE_Z + side * 0.055),
          normal: new Vector3(0, 0, side),
        };
      });
      lacing(parts, from, to, {
        toHoles: 'none',
        fromHoles: 'none',
        cordRadius: 0.0095,
        group: 'shadowless',
      });
    }
  }
}

/** Between crate and film the skin is the cream canvas of the house: it hides pipes and seals. */
function addNeck(parts: PartBin, hull: Hull): void {
  // Rows crowd toward the seam, where the cloth bends most.
  const rowsUp = (weld: number, half: number): number[] => {
    const ease = (u: number): number => u - (Math.sin(u * Math.PI * 2) / (Math.PI * 2)) * 0.55;
    return [
      ...Array.from({ length: half }, (_, i) => ease(i / half) * weld),
      ...Array.from({ length: half + 3 }, (_, i) => lerp(weld, 1, ease(i / (half + 2)))),
    ];
  };
  const profile = [
    ...rowsUp(WELD.front, 16).map((s) => [s, 1] as const),
    ...rowsUp(WELD.back, 11)
      .reverse()
      .slice(1)
      .map((s) => [s, -1] as const),
  ];
  const columns = [
    CLAMP_METERS,
    ...Array.from({ length: 19 }, (_, i) => {
      const u = i / 18;
      const eased = u - (Math.sin(u * Math.PI * 2) / (Math.PI * 2)) * 0.6;
      return lerp(HEM_END_METERS - 0.012, NECK_METERS, eased);
    }),
  ];
  parts.add(
    'canvas',
    gridSurface(columns.map((a) => profile.map(([s, side]) => hull.sleeve(a, s, side).point))),
    (position, _n, index) => {
      const a = columns[Math.floor(index / profile.length)]!;
      const [s, side] = profile[index % profile.length]!;
      const weld = Math.abs(s - hull.sleeveWeld(a, side)) * hull.arcMeters(side);
      const crease = Math.max(
        Math.exp(-Math.max(0, Math.min(a - HEM_END_METERS, NECK_METERS - a)) / 0.05),
        Math.exp(-weld / 0.035),
      );
      return blend(
        shade(PALETTE.canvas, 1 - 0.2 * crease),
        PALETTE.canvasSoil,
        0.5 * (1 - smoothstep(0.3, 1.2, position.y)),
      );
    },
  );
  // A flat tape is sewn over the seam, from the clamp to the first strap.
  for (const side of [1, -1] as const) {
    const tape = Array.from({ length: 9 }, (_, i) => {
      const a = lerp(HEM_END_METERS - 0.02, NECK_METERS, i / 8);
      return hull.sleeve(a, hull.sleeveWeld(a, side), side, 0.012);
    });
    parts.add('canvas', ribbon(tape, 0.05, 0.006), PALETTE.webbing);
    if (side === 1)
      for (const sideways of [-0.017, 0.017])
        stitches(parts, tape, { sideways, above: 0.007, spacingMeters: 0.05 });
  }
  // The one clamp that joins the soft body to the crate, from the ground over the ridge.
  const rim = [
    ...Array.from({ length: 26 }, (_, i) => hull.base(CLAMP_METERS, i / 25, 1)),
    ...Array.from({ length: 24 }, (_, i) => hull.base(CLAMP_METERS, 1 - (i + 1) / 24, -1)),
  ].map(({ point, normal }) => point.addScaledVector(normal, 0.02));
  rim[0]!.y = rim[rim.length - 1]!.y = -0.06;
  clampRing(parts, rim, {
    toHard: X,
    inside: new Vector3(hull.crateBack, 1.4, 0.2),
    hemMeters: HEM_END_METERS - CLAMP_METERS - 0.005,
    barWidthMeters: 0.075,
    barHeightMeters: 0.055,
    boltSpacingMeters: 0.34,
    boltsAboveMeters: 0.5,
  });
}

/** A straight beam of the base between two places, on the ground plan. */
function sill(parts: PartBin, from: Vector3, to: Vector3, width: number, height: number): void {
  parts.add(
    'hard',
    sweepInPlane([from, to], new Vector3(0, 1, 0), chamferedOutline(width, height, 0.018)),
    PALETTE.shellDark,
  );
}

/**
 * Film cannot end in soil. A rail along each foot grips it from the crate to the far hoop. In front
 * the bags lie before it. Behind, it is taller, stands in the bank, and shows how the film is held:
 * the hem lies on its upper edge, and a flat bar presses it there.
 */
function addRails(parts: PartBin, hull: Hull, footing: Footing): void {
  const middleX = hull.start + 0.02;
  const front = (a: number): Vector3 => {
    const { point } = hull.base(a, 0, 1);
    return new Vector3(point.x, 0.07, point.z + 0.03);
  };
  sill(parts, front(0.04), front(NECK_METERS), 0.09, 0.17);
  sill(parts, front(NECK_METERS).setX(middleX), front(hull.length), 0.09, 0.17);

  const share = SILL_METERS / hull.arcMeters(-1);
  const { z } = hull.base(NECK_METERS, share, -1).point;
  const [low, high] = [footing === 'deck' ? 0 : 0.09, SILL_METERS - 0.012];
  const rail = (x: number): Vector3 => new Vector3(x, (low + high) / 2, z - 0.03);
  sill(parts, rail(middleX), rail(hull.end), 0.1, high - low);
  // A post closes the raised rail where the sleeve begins.
  parts.add(
    'hard',
    softBox(
      [0.12, SILL_METERS + 0.07, 0.15],
      [hull.start + 0.03, SILL_METERS / 2, z - 0.02],
      0.022,
    ),
    PALETTE.fitting,
  );
  // The hem is wrapped around a cord that sits in the corner between film and rail.
  const from = hull.start - 0.03;
  const to = hull.end + 0.08;
  parts.add(
    'canvas',
    rope(
      Array.from(
        { length: 9 },
        (_, i) => new Vector3(lerp(from, to, i / 8), SILL_METERS + 0.004, z - 0.04),
      ),
      0.024,
      10,
    ),
    PALETTE.canvas,
  );
  for (let bay = 0; bay < hull.bays; bay += 1) {
    const x = hull.bayMiddle(bay);
    // One bar in each bay, clear of the straps, hooks over the cord.
    parts.add(
      'hard',
      softBox([BAY_METERS - 0.3, 0.055, 0.02], [x, SILL_METERS - 0.034, z - 0.09], 0.007),
      PALETTE.fitting,
    );
    for (const dx of [-0.3, 0, 0.3])
      parts.add(
        'fittings',
        button(
          new Vector3(x + dx, SILL_METERS - 0.034, z - 0.1),
          new Vector3(0, 0, -1),
          0.013,
          0.01,
          8,
        ),
        PALETTE.steel,
      );
  }
  if (footing !== 'deck') {
    // The wind has pushed soil against the rail along its full length.
    const loop = boxLoop(
      new Vector3((middleX + hull.end) / 2, 0, z - 0.03),
      middleX - hull.end,
      0.1,
      0.02,
    );
    soilLip(parts, footing, loop, {
      heightMeters: 0.045,
      reachMeters: 0.24,
      overlapMeters: 0.006,
      shade: 1.4,
      detail: 0.5,
      seed: 4,
      groundAt: bankOf(hull),
    });
  }
  const [ahead, behind] = [hull.base(hull.length, 0, 1).point.z, z];
  parts.add(
    'hard',
    softBox([0.09, 0.17, ahead - behind], [hull.end + 0.01, 0.07, (ahead + behind) / 2], 0.02),
    PALETTE.shellDark,
  );
}

export function addFrame(parts: PartBin, film: FilmBin, hull: Hull, footing: Footing): void {
  stage('spine', () => addSpine(parts, hull));
  stage('hoop', () => addHoop(parts, hull, footing));
  stage('end wall', () => addEndWall(parts, film, hull));
  stage('stay', () => addStay(parts, hull, footing));
  stage('straps', () => addStraps(parts, hull, footing));
  stage('ridge', () => addRidge(parts, hull));
  stage('neck', () => addNeck(parts, hull));
  stage('rails', () => addRails(parts, hull, footing));
}
