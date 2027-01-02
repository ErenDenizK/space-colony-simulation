import { type Color, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  button,
  chamferedOutline,
  gridSurface,
  lerp,
  type PartBin,
  place,
  rod,
  smoothstep,
  sweepInPlane,
  turned,
  stage,
} from '../../kit/shapes';
import { boxLoop, groundAnchor, soilLip, type Spot, stay } from '../../kit/soft-parts';
import { beam, chest } from './beam';
import { END_WALL_ALONG, FilmBin, filmRows } from './film';
import {
  BAY_METERS,
  CLAMP_METERS,
  HEM_END_METERS,
  type Hull,
  NECK_METERS,
  RIDGE_Z,
  SHOULDER,
  type Side,
  SILL_METERS,
  SPINE_METERS,
} from './form';
import { bankOf } from './ground';
import type { LitCloth } from './lit-cloth';
import { addShoulder, isRolledUp } from './shoulder';
import { tape } from './tape';

const X = new Vector3(1, 0, 0);
/** Section of the hoop. It is narrower outside, so that its sides catch the light of the sky. */
const HOOP: [number, number][] = [
  [0.085, 0.05],
  [-0.085, 0.07],
  [-0.085, -0.07],
  [0.085, -0.05],
];
/**
 * A cast curb in front carries the film and the ends of all straps. Its face stands before the
 * swell of the film, and its foot reaches below the lowest dip of the ground.
 */
export const CURB = { top: 0.37, from: 2.05, to: 2.36 } as const;
/** How far what stands in soil goes down. The ground of a town dips this much below an object. */
export const buriedMeters = (footing: Footing): number => (footing === 'deck' ? 0 : 0.8);
const STRAP_LIFT_METERS = 0.012;
/** Dark enough to be a line across pale quilt, and still webbing. */
const STRAP = blend(PALETTE.webbing, PALETTE.shellDark, 0.45);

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
    if (i % 3 === 2 && i < hull.bays) {
      parts.add('hard', beam([0.32, 0.19, 0.15], [x, SPINE_METERS, RIDGE_Z]), PALETTE.fitting);
      for (const dx of [-0.11, 0.11])
        for (const side of [1, -1])
          parts.add(
            'fittings',
            button(
              new Vector3(x + dx, SPINE_METERS, RIDGE_Z + side * 0.074),
              new Vector3(0, 0, side),
              0.02,
              0.014,
              6,
            ),
            PALETTE.steel,
          );
    }
  }
  // Its near end rests on one shoe on the roof of the crate, over the hoop that carries it down.
  parts.add(
    'hard',
    chest([0.24, 0.36, 0.17], [hull.crateBack + 0.36, SPINE_METERS - 0.21, RIDGE_Z], 0.03),
    PALETTE.fitting,
  );
  for (const x of [from, to])
    parts.add('hard', beam([0.09, 0.19, 0.15], [x, SPINE_METERS, RIDGE_Z]), PALETTE.fitting);
}

/** The far hoop: it keeps the section open, and the spine rests on its crown. */
function addHoop(parts: PartBin, hull: Hull, footing: Footing): void {
  const a = hull.length + 0.03;
  const half = (side: Side): Vector3[] =>
    Array.from({ length: 18 }, (_, i) => {
      const { point, normal } = hull.base(a, i / 17, side);
      return point.addScaledVector(normal, 0.02);
    });
  const back = half(-1).reverse().slice(1);
  parts.add('hard', sweepInPlane([...half(1), ...back], X, HOOP), PALETTE.shellDark);
  const x = hull.crateBack - a;
  parts.add(
    'hard',
    chest([0.17, 0.3, 0.26], [x, SPINE_METERS - 0.14, RIDGE_Z], 0.035),
    PALETTE.fitting,
  );
  // In front it stands on the last block of the curb, a little taller than the others.
  const buried = buriedMeters(footing);
  const top = CURB.top + 0.02;
  const deep = CURB.to - CURB.from + 0.16;
  const foot = CURB.to + 0.02 - deep / 2;
  parts.add(
    'hard',
    chest([0.44, top + buried, deep], [x, (top - buried) / 2, foot], 0.035),
    curbColor(footing),
  );
  parts.add('hard', chest([0.24, 0.17, 0.27], [x, top + 0.05, foot - 0.02], 0.04), PALETTE.fitting);
  // Behind, the wind has raised the ground, and the foot stands on a plate of its own up there.
  const bank = footing === 'deck' ? undefined : bankOf(hull);
  const z = hull.base(a, 0.3 / hull.arcMeters(-1), -1).point.z - 0.02;
  // It lies as low as the lowest ground under its corners, so that no corner hangs in the air.
  const ground = bank
    ? Math.min(...[-0.24, 0.24].flatMap((dx) => [-0.25, 0.1].map((dz) => bank(x + dx, z + dz))))
    : 0;
  const plate = ground + 0.033;
  parts.add(
    'hard',
    beam([0.44, plate + buried, 0.4], [x, (plate - buried) / 2, z - 0.03]),
    PALETTE.fitting,
  );
  parts.add('hard', chest([0.25, 0.2, 0.24], [x, ground + 0.1, z], 0.04), PALETTE.fitting);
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
    detail: 0.3,
    ...(bank && { groundAt: bank }),
  });
}

/** A cushion like an umbrella closes the far end. Its straps run together in one boss. */
const BOSS = new Vector3(0, 1.62, 0.06);

function addEndWall(parts: PartBin, film: FilmBin, hull: Hull): void {
  const a = hull.length - 0.02;
  const gores = 10;
  const perGore = 4;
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
  const rims = Array.from({ length: count }, (_, i) => rimAt((i / count) * Math.PI * 2 + 0.42));
  const rings = 6;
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
  for (let gore = 0; gore < gores; gore += 1) {
    const path: Spot[] = Array.from({ length: 9 }, (_, i) => ({
      point: at(i / 8, gore * perGore).add(new Vector3(-0.012, 0, 0)),
      normal: new Vector3(-1, 0, 0),
    }));
    parts.add('webbing', tape(path, 0.06, 0.01), STRAP);
  }
  const disc = turned(
    [
      [0.23, 0],
      [0.23, 0.05],
      [0.2, 0.075],
      [0.11, 0.08],
      [0.09, 0.13],
    ],
    [0, 0, 0],
    24,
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
    detail: 0.3,
  });
  const buried = buriedMeters(footing);
  if (buried > 0)
    parts.add(
      'hard',
      beam([0.2, buried, 0.2], [at.x, -buried / 2 - 0.02, at.z]),
      curbColor(footing),
    );
  stay(parts, from, ring, { radiusMeters: 0.018, screwMeters: 1.15, detail: 0.5 });
}

const curbColor = (footing: Footing): Color =>
  footing === 'deck' ? PALETTE.shellDark : blend(PALETTE.ballast, PALETTE.canvas, 0.25);

/** Blocks of two bays, cast on the spot, and on them the rail to which the straps are bolted. */
function addCurb(parts: PartBin, hull: Hull, footing: Footing): void {
  const buried = buriedMeters(footing);
  const [right, left] = [hull.start + 0.1, hull.end + 0.2];
  const count = Math.max(1, Math.round(hull.bays / 2));
  const long = (right - left) / count;
  const z = (CURB.from + CURB.to) / 2;
  for (let i = 0; i < count; i += 1)
    parts.add(
      'hard',
      chest(
        [long - 0.022, CURB.top + buried, CURB.to - CURB.from],
        [right - (i + 0.5) * long, (CURB.top - buried) / 2, z],
        0.035,
      ),
      shade(curbColor(footing), 1 + 0.06 * Math.sin(i * 2.3)),
    );
  parts.add(
    'hard',
    beam([right - left, 0.05, 0.09], [(right + left) / 2, CURB.top + 0.02, SHOE_Z]),
    PALETTE.fitting,
  );
}
const SHOE_Z = 2.21;

function addStraps(parts: PartBin, hull: Hull, footing: Footing): void {
  const railFace = hull.base(NECK_METERS, SILL_METERS / hull.arcMeters(-1), -1).point.z - 0.085;
  addCurb(parts, hull, footing);
  for (const [bay, a] of hull.straps.slice(0, -1).entries()) {
    const x = hull.crateBack - a;
    // Both halves start on top of the spine and run down beside it.
    const from = (side: Side): Spot[] =>
      (
        [
          [0, 0.09, 1, 0],
          [0.075, 0.09, 0.7, 0.7],
          [0.08, -0.06, 0.2, 1],
        ] as const
      ).map(([out, up, y, z]) => ({
        point: new Vector3(x, SPINE_METERS + up, RIDGE_Z + side * out),
        normal: new Vector3(0, y, side * z).normalize(),
      }));

    const front: Spot[] = [
      ...from(1),
      // It turns where the film turns, so that neither cuts into the other.
      ...filmRows(hull, 1)
        .filter((s) => s > 0.14)
        .reverse()
        .map((s) => hull.skin(a, s, 1, STRAP_LIFT_METERS)),
      // It runs straight down into its shoe on the curb.
      {
        point: new Vector3(x, CURB.top + 0.06, SHOE_Z),
        normal: new Vector3(0, 0.2, 1).normalize(),
      },
    ];
    parts.add('webbing', tape(front, 0.08, 0.012), STRAP);
    parts.add('hard', beam([0.18, 0.16, 0.12], [x, CURB.top + 0.08, SHOE_Z]), PALETTE.fitting);
    // A cam pulls it tight at the height of a hand.
    const hand = hull.skin(a, 0.235, 1, STRAP_LIFT_METERS + 0.02);
    const tilt = Math.atan2(hand.normal.z, hand.normal.y);
    parts.add(
      'hard',
      place(beam([0.092, 0.024, 0.03], [0, 0, 0.018]), hand.point, [tilt, 0, 0]),
      PALETTE.fitting,
    );
    parts.add(
      'hard',
      place(beam([0.05, 0.02, 0.075], [0, 0.022, -0.014]), hand.point, [tilt - 0.12, 0, 0]),
      PALETTE.accent,
    );

    // Behind, the rail holds the straps: each runs down over the hem and under one plate.
    const hasQuilt = !(isRolledUp(bay - 1) && isRolledUp(bay));
    const back: Spot[] = [
      ...from(-1),
      ...[1, 0.75, 0.5, 0.25, 0].map((up) => lerp(SHOULDER.low, SHOULDER.high, up)),
      ...filmRows(hull, -1).slice(0, 4).reverse(),
    ].map((spot) =>
      typeof spot === 'number' ? hull.behind(a, spot, STRAP_LIFT_METERS, hasQuilt) : spot,
    );
    back.push(
      ...(
        [
          [SILL_METERS - 0.035, 0],
          [SILL_METERS - 0.13, 0.002],
        ] as const
      ).map(([y, out]) => ({
        point: new Vector3(x, y, railFace - out),
        normal: new Vector3(0, 0, -1),
      })),
    );
    parts.add('webbing', tape(back, 0.08, 0.012), STRAP);
    parts.add(
      'hard',
      beam([0.096, 0.05, 0.018], [x, SILL_METERS - 0.09, railFace - 0.014]),
      PALETTE.fitting,
    );
  }
}

/** The free edge of each cushion is hemmed with tape and hangs from the spine by two tabs. */
function addRidge(parts: PartBin, hull: Hull): void {
  for (let bay = 0; bay < hull.bays; bay += 1) {
    const start = NECK_METERS + bay * BAY_METERS;
    const hem = [0, 0.25, 0.5, 0.75, 1].map((u) => {
      const a = start + u * BAY_METERS;
      return hull.skin(a, hull.scallop(a), 1, 0.006);
    });
    parts.add('canvas', tape(hem, 0.045, 0.004), PALETTE.rope);
    for (const share of [0.3, 0.7]) {
      const a = start + BAY_METERS * share;
      const low = hull.skin(a, hull.scallop(a) - 0.02, 1, 0.012);
      const x = low.point.x;
      const high = {
        point: new Vector3(x, SPINE_METERS - 0.03, RIDGE_Z + 0.062),
        normal: new Vector3(0, 0.5, 0.85),
      };
      parts.add('shadowless', tape([low, high], 0.055, 0.008), PALETTE.rope);
    }
  }
}

/** Between crate and film the skin is the cream canvas of the house: it hides pipes and seals. */
function addNeck(parts: PartBin, hull: Hull): void {
  /**
   * Rows from the foot to the ridge. The seam is covered by a dark tape. It is part of the cloth
   * itself, because a strip of its own would sink into the folds.
   */
  const rowsUp = (low: number, high: number): { share: number; tape: number }[] => {
    const ease = (u: number): number => u - (Math.sin(u * Math.PI * 2) / (Math.PI * 2)) * 0.5;
    return [
      ...Array.from({ length: low }, (_, i) => ({ share: ease(i / low) - 1, tape: 0 })),
      ...[-1, -0.9, 0.9, 1].map((tape) => ({ share: 0, tape })),
      ...Array.from({ length: high }, (_, i) => ({ share: ease((i + 1) / high), tape: 0 })),
    ];
  };
  const profile = [
    ...rowsUp(6, 7).map((row) => [row, 1] as const),
    ...rowsUp(4, 5)
      .reverse()
      .slice(1)
      .map((row) => [row, -1] as const),
  ];
  const columns = [
    CLAMP_METERS,
    ...Array.from({ length: 9 }, (_, i) => {
      const u = i / 8;
      const eased = u - (Math.sin(u * Math.PI * 2) / (Math.PI * 2)) * 0.6;
      return lerp(HEM_END_METERS - 0.012, NECK_METERS, eased);
    }),
  ];
  const halfTape = 0.034;
  const shareAt = (a: number, { share, tape: edge }: (typeof profile)[number][0], side: Side) => {
    const weld = hull.sleeveWeld(a, side);
    const half = halfTape / hull.arcMeters(side);
    if (edge !== 0) return weld + edge * half;
    return share < 0 ? (1 + share) * (weld - half) : lerp(weld + half, 1, share);
  };
  const isTape = (edge: number): boolean => Math.abs(edge) === 0.9;
  parts.add(
    'canvas',
    gridSurface(
      columns.map((a) =>
        profile.map(
          ([row, side]) =>
            hull.sleeve(a, shareAt(a, row, side), side, isTape(row.tape) ? 0.012 : 0).point,
        ),
      ),
    ),
    (position, _n, index) => {
      const a = columns[Math.floor(index / profile.length)]!;
      const [row, side] = profile[index % profile.length]!;
      if (isTape(row.tape) && a > HEM_END_METERS - 0.02) return STRAP;
      const weld =
        Math.abs(shareAt(a, row, side) - hull.sleeveWeld(a, side)) * hull.arcMeters(side);
      const crease = Math.max(
        Math.exp(-Math.max(0, Math.min(a - HEM_END_METERS, NECK_METERS - a)) / 0.06),
        Math.exp(-Math.max(0, weld - halfTape) / 0.06),
      );
      return blend(
        shade(PALETTE.canvas, 0.94 - 0.34 * crease),
        PALETTE.canvasSoil,
        0.6 * (1 - smoothstep(0.25, 1.3, position.y)),
      );
    },
  );
  // The one clamp that joins the soft body to the crate, from the ground over the ridge.
  const rim = [
    ...Array.from({ length: 15 }, (_, i) => hull.base(CLAMP_METERS, i / 14, 1)),
    ...Array.from({ length: 13 }, (_, i) => hull.base(CLAMP_METERS, 1 - (i + 1) / 13, -1)),
  ].map(({ point, normal }) => point.addScaledVector(normal, 0.02));
  rim[0]!.y = rim[rim.length - 1]!.y = -0.06;
  const bar = [
    [0, -0.03],
    [0, 0.05],
    [0.075, 0.05],
    [0.075, -0.03],
  ] as const;
  const spots = rim.map((point, i) => {
    const along = rim[Math.min(rim.length - 1, i + 1)]!.clone().sub(rim[Math.max(0, i - 1)]!);
    return { point, normal: along.cross(X).normalize().negate() };
  });
  const lifted = bar.map(([side, up]) =>
    spots.map(({ point, normal }) =>
      point.clone().addScaledVector(X, side).addScaledVector(normal, up),
    ),
  );
  for (let i = 0; i < 3; i += 1)
    parts.add('hard', gridSurface([lifted[i]!, lifted[i + 1]!]), PALETTE.fitting);
  // The cloth ends in a hem over a cord, which the bar grips.
  const hem = [
    [-(HEM_END_METERS - CLAMP_METERS), 0.006],
    [-0.035, 0.03],
    [0, 0.01],
  ].map(([side, up]) =>
    spots.map(({ point, normal }) =>
      point.clone().addScaledVector(X, side!).addScaledVector(normal, up!),
    ),
  );
  parts.add('canvas', gridSurface(hem), shade(PALETTE.canvas, 0.9));
}

/** A straight beam of the base between two places, on the ground plan. */
function sill(parts: PartBin, from: Vector3, to: Vector3, width: number, height: number): void {
  parts.add(
    'hard',
    sweepInPlane([from, to], new Vector3(0, 1, 0), [
      [width / 2, height / 2],
      [-width / 2, height / 2],
      [-width / 2, -height / 2],
      [width / 2, -height / 2],
    ]),
    PALETTE.shellDark,
  );
}

/**
 * Film cannot end in soil. A rail along each foot grips it from the crate to the far hoop. In front
 * the curb stands before it. Behind, it is taller, stands in the bank, and shows how the film is held:
 * the hem lies on its upper edge, and a flat bar presses it there.
 */
function addRails(parts: PartBin, hull: Hull, footing: Footing): void {
  const buried = buriedMeters(footing);
  const middleX = hull.start + 0.02;
  const front = (a: number): Vector3 => {
    const { point } = hull.base(a, 0, 1);
    return new Vector3(point.x, (0.155 - buried) / 2, point.z + 0.03);
  };
  sill(parts, front(0.04), front(NECK_METERS), 0.09, 0.155 + buried);

  const share = SILL_METERS / hull.arcMeters(-1);
  const { z } = hull.base(NECK_METERS, share, -1).point;
  const [low, high] = [-buried, SILL_METERS - 0.012];
  const rail = (x: number): Vector3 => new Vector3(x, (low + high) / 2, z - 0.03);
  sill(parts, rail(middleX), rail(hull.end), 0.1, high - low);
  // A post closes the raised rail where the sleeve begins.
  parts.add(
    'hard',
    chest(
      [0.12, SILL_METERS + 0.035 + buried, 0.15],
      [hull.start + 0.03, (SILL_METERS + 0.035 - buried) / 2, z - 0.02],
      0.022,
    ),
    PALETTE.fitting,
  );
  // The hem is wrapped around a cord that sits in the corner between film and rail.
  const from = hull.start - 0.03;
  const to = hull.end + 0.08;
  parts.add(
    'canvas',
    rod(
      new Vector3(from, SILL_METERS + 0.004, z - 0.04),
      new Vector3(to, SILL_METERS + 0.004, z - 0.04),
      0.024,
      8,
    ),
    PALETTE.canvas,
  );
  for (let bay = 0; bay < hull.bays; bay += 1) {
    const x = hull.bayMiddle(bay);
    // One bar in each bay, clear of the straps, hooks over the cord.
    parts.add(
      'hard',
      beam([BAY_METERS - 0.3, 0.055, 0.02], [x, SILL_METERS - 0.034, z - 0.09]),
      PALETTE.fitting,
    );
    for (const dx of [-0.3, 0.3])
      parts.add(
        'fittings',
        button(
          new Vector3(x + dx, SILL_METERS - 0.034, z - 0.1),
          new Vector3(0, 0, -1),
          0.015,
          0.01,
          5,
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
      detail: 0.25,
      seed: 4,
      groundAt: bankOf(hull),
    });
  }
  const [ahead, behind] = [hull.base(hull.length, 0, 1).point.z, z];
  parts.add(
    'hard',
    beam(
      [0.09, 0.155 + buried, ahead - behind],
      [hull.end + 0.01, (0.155 - buried) / 2, (ahead + behind) / 2],
    ),
    PALETTE.shellDark,
  );
}

export function addFrame(
  parts: PartBin,
  film: FilmBin,
  cloth: LitCloth,
  hull: Hull,
  footing: Footing,
): void {
  stage('spine', () => addSpine(parts, hull));
  stage('hoop', () => addHoop(parts, hull, footing));
  stage('end wall', () => addEndWall(parts, film, hull));
  stage('stay', () => addStay(parts, hull, footing));
  stage('straps', () => addStraps(parts, hull, footing));
  stage('ridge', () => addRidge(parts, hull));
  stage('shoulder', () => addShoulder(parts, cloth, hull));
  stage('neck', () => addNeck(parts, hull));
  stage('rails', () => addRails(parts, hull, footing));
}
