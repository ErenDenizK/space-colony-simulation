import { type BufferGeometry, Color, type Mesh, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  button,
  gridSurface,
  lerp,
  type PartBin,
  place,
  rope,
  smoothstep,
  softBox,
} from '../../kit/shapes';
import { smoothTurned } from '../../kit/hard-space';
import { type Spot, stitches } from '../../kit/soft-parts';
import type { SurfaceKit } from '../../kit/surfaces';
import { createLitCloth } from '../house/glow';
import { beam, sectionsAlong } from './beam';
import {
  bandShare,
  basePoint,
  baseNormal,
  bayAt,
  BELLY_SEAM,
  CLAMPED,
  METERS_PER_SHARE,
  type Plan,
  PRESSED,
  ridgeY,
  shareAt,
  type Side,
  skinEdge,
  skinSpot,
  tape,
} from './form';

/** Steps across the free part of one bay. */
const ACROSS = 11;

/** Columns crowd toward the straps, where the skin bends, and one lies at each edge of a strap. */
function columnsOf(plan: Plan, across = ACROSS): number[] {
  const lines = [plan.bowX, ...plan.strapXs, plan.noseX - 0.002];
  const xs = [lines[0]!];
  for (let bay = 0; bay + 1 < lines.length; bay += 1) {
    const [from, to] = [lines[bay]!, lines[bay + 1]!];
    const [a, b] = [from + (bay === 0 ? CLAMPED : PRESSED), to - PRESSED];
    for (let i = 0; i <= across; i += 1) {
      const u = i / across;
      xs.push(lerp(a, b, u - (Math.sin(u * Math.PI * 2) / (Math.PI * 2)) * 0.4));
    }
    xs.push(to);
  }
  return xs;
}

/** Rows of the skin at one place, from the middle of the belly to its edge below the spine. */
function rowsAt(plan: Plan, x: number, side: Side): number[] {
  const band = bandShare(plan, x);
  // Nobody comes close to the far side of the envelope.
  const [BELLY_ROWS, TOP_ROWS] = side > 0 ? [15, 14] : [8, 7];
  // One row lies on the seam of the belly, so that its strip cannot sink into the skin.
  const half = Math.floor(BELLY_ROWS / 2);
  const belly = Array.from({ length: BELLY_ROWS }, (_, i) =>
    i < half ? (i / half) * BELLY_SEAM : lerp(BELLY_SEAM, band, (i - half) / (BELLY_ROWS - half)),
  );
  const top = Array.from({ length: TOP_ROWS + 1 }, (_, i) =>
    lerp(band, skinEdge(plan, x), (i / TOP_ROWS) ** 1.15),
  );
  return [...belly, ...top];
}

/**
 * How much of the light behind the ridge comes through the skin. It is strongest below each arch,
 * and fades down the flank and gently toward the nose.
 */
function lightThrough(plan: Plan, x: number, s: number): number {
  const { share } = bayAt(plan, x);
  const down = Math.max(0, skinEdge(plan, x) - s) * METERS_PER_SHARE;
  const along = lerp(0.62, 1, shareAt(plan, x));
  const middle = 0.3 + 0.7 * Math.sin(share * Math.PI) ** 1.5;
  // Where the top is flat, the light has to reach further down to be seen from outside.
  const reach = lerp(2.5, 1.5, shareAt(plan, x));
  return along * middle * Math.exp(-((down / reach) ** 1.4));
}

/**
 * One sheet from edge to edge, around the belly, so that no seam of the mesh can show. Returns the
 * light that comes through it at each vertex.
 */
export function addSkin(parts: PartBin, plan: Plan): number[] {
  const columns = columnsOf(plan);
  const creases: number[] = [];
  const light: number[] = [];
  const grid = columns.map((x) => {
    const band = bandShare(plan, x);
    const { from, to, share } = bayAt(plan, x);
    const away = Math.min(share, 1 - share) * (to - from);
    const at = (s: number, side: Side): Vector3 => {
      const seam = Math.min(Math.abs(s - band), Math.abs(s - BELLY_SEAM)) * METERS_PER_SHARE;
      // Little sky reaches into the folds. On the belly, where no sun draws them, they are deeper.
      const low = 1 - smoothstep(band - 0.12, band + 0.06, s);
      creases.push(
        lerp(0.2, 0.5, low) * Math.exp(-away / lerp(0.1, 0.36, low)) + 0.13 * Math.exp(-seam / 0.2),
      );
      light.push(lightThrough(plan, x, s));
      return skinSpot(plan, x, s, side).point;
    };
    return [
      ...rowsAt(plan, x, -1)
        .reverse()
        .map((s) => at(s, -1)),
      ...rowsAt(plan, x, 1)
        .slice(1)
        .map((s) => at(s, 1)),
    ];
  });
  parts.add('envelope', gridSurface(grid), (_position, normal, index) => {
    // The deck and the clouds below throw light up, more from the bright side than from the other.
    const bounce = Math.max(0, -normal.y) * 0.1 - Math.max(0, -normal.y) * normal.x * 0.42;
    return shade(PALETTE.canvas, 1 - creases[index]! + bounce);
  });
  for (const side of [1, -1] as const) {
    // Strips are finer than the skin below them, so that their outline shows no corners.
    const along = columnsOf(plan, side > 0 ? 20 : 7);
    // A cord in the edge gives the cloth its thickness.
    const edge = along.map((x) => skinSpot(plan, x, skinEdge(plan, x), side, 0.005).point);
    parts.add('canvas', rope(edge, 0.03, side > 0 ? 5 : 3), PALETTE.rope);
    const band = along.map((x) => skinSpot(plan, x, bandShare(plan, x), side, 0.012));
    parts.add('canvas', tape(band, 0.15, 0.016), blend(PALETTE.canvas, PALETTE.webbing, 0.38));
    const low = along.map((x) => skinSpot(plan, x, BELLY_SEAM, side, 0.004));
    parts.add('canvas', flatTape(low, 0.07), blend(PALETTE.canvas, PALETTE.webbing, 0.3));
  }
  return light;
}

/** A sewn-on strip whose edge nobody can see: one face only. */
function flatTape(path: readonly Spot[], width: number): BufferGeometry {
  const rows = [-0.5, 0.5].map((share) =>
    path.map(({ point, normal }, i) => {
      const along = path[Math.min(path.length - 1, i + 1)]!.point.clone().sub(
        path[Math.max(0, i - 1)]!.point,
      );
      return point
        .clone()
        .addScaledVector(along.cross(normal).normalize(), share * width)
        .addScaledVector(normal, 0.004);
    }),
  );
  return gridSurface(rows);
}

/** A stretch of the hoop at `x`. Its steps are finer than those of the skin, so no corner shows. */
export function hoopSpots(
  plan: Plan,
  x: number,
  from: number,
  to: number,
  side: Side,
  lift: number,
): Spot[] {
  const steps = Math.ceil((Math.abs(to - from) * METERS_PER_SHARE) / (side > 0 ? 0.36 : 0.85));
  return Array.from({ length: steps + 1 }, (_, i) =>
    skinSpot(plan, x, lerp(from, to, i / steps), side, lift),
  );
}

/** Warm light behind the arches under the spine. It is the one place where the envelope glows. */
export function createRidgeLight(surfaces: SurfaceKit, plan: Plan, nightness: number): Mesh {
  const columns = columnsOf(plan, 8);
  const depths = [0, 0.3, 0.65, 1];
  const inset = 0.13;
  const at = (x: number, depth: number, side: Side): Vector3 => {
    const s = lerp(skinEdge(plan, x) - 0.035, 1, depth);
    return basePoint(plan, x, s, side).addScaledVector(baseNormal(plan, x, s, side), -inset);
  };
  const rows = [
    ...depths.map((depth) => columns.map((x) => at(x, depth, 1))),
    ...[...depths].reverse().map((depth) => columns.map((x) => at(x, depth, -1))),
  ];
  const mesh = createLitCloth(surfaces, rows, {
    name: 'ridge',
    color: PALETTE.canvas,
    strength: 0.05 + 2.1 * nightness,
    flip: true,
    texels: [512, 24],
    glowAt: (u, v) => {
      const x = columns[Math.min(columns.length - 1, Math.round(u * (columns.length - 1)))]!;
      const { share, to } = bayAt(plan, x);
      // A lamp hangs in the middle of each arch, low behind the edge of the skin. Toward the straps
      // and up under the lacing the cloth falls back into the dark.
      const depth = 1 - Math.abs(v * 2 - 1);
      const middle = Math.exp(-(((share - 0.5) / 0.24) ** 2));
      const strength =
        lerp(0.7, 1, shareAt(plan, x)) *
        (to >= plan.noseX - 0.01 ? 0.03 : 0.08 + middle * Math.exp(-depth * 1.7));
      return new Color(1, 0.36 + 0.26 * strength, 0.09 + 0.2 * strength).multiplyScalar(strength);
    },
  });
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

/** The hard collar in which the skin ends at the nose. Gas goes in and out here. */
export function addNose(parts: PartBin, plan: Plan): void {
  const center: [number, number, number] = [plan.noseX - 0.1, 15.1, 0];
  const turn: [number, number, number] = [0, Math.PI / 2, 0];
  const outline = [
    [0.86, -0.12],
    [0.92, -0.06],
    [0.92, 0.1],
    [0.89, 0.15],
    [0.82, 0.17],
    [0.74, 0.17],
    [0.7, 0.13],
    [0.68, 0.06],
    [0.4, 0.05],
    [0.001, 0.05],
  ] as const;
  parts.add('hard', place(smoothTurned(outline, 34), center, turn), PALETTE.shellDark);
  parts.add(
    'hard',
    place(
      smoothTurned(
        [
          [0.16, 0.04],
          [0.16, 0.2],
          [0.13, 0.23],
          [0.001, 0.24],
        ],
        36,
      ),
      center,
      turn,
    ),
    PALETTE.fitting,
  );
  // The handle of the filling valve lies across: closed.
  parts.add(
    'hard',
    softBox([0.07, 0.09, 0.74], [center[0] + 0.27, center[1], 0], 0.034, [0, 0, 0], 2),
    PALETTE.accent,
  );
  for (let i = 0; i < 12; i += 1) {
    const angle = ((i + 0.5) / 12) * Math.PI * 2;
    const at = new Vector3(
      center[0] + 0.168,
      center[1] + Math.sin(angle) * 0.79,
      Math.cos(angle) * 0.79,
    );
    parts.add('fittings', button(at, new Vector3(1, 0, 0), 0.03, 0.025, 6), PALETTE.steel);
  }
}

/** Half of the closed outline of the end wall, from the middle of the belly to the ridge. */
const endOutline = (plan: Plan): Vector3[] => {
  const shares = Array.from({ length: 41 }, (_, i) => i / 40);
  return [
    ...shares.map((s) => basePoint(plan, plan.bowX, s, 1)),
    ...shares
      .slice(1, -1)
      .reverse()
      .map((s) => basePoint(plan, plan.bowX, s, -1)),
  ];
};

/** The big end: gores like a parachute, pressed outward by the gas and gathered in a round plate. */
export function addEndWall(parts: PartBin, plan: Plan): number[] {
  const outline = endOutline(plan);
  const center = new Vector3(plan.bowX, 15.6, 0);
  const GORES = 16;
  const steps = 6;
  // Gores of equal angle, so that the seams meet the plate evenly.
  const reachAt = (angle: number): Vector3 => {
    const way = new Vector3(0, Math.sin(angle), Math.cos(angle));
    let best = outline[0]!;
    let bestDot = -Infinity;
    for (let i = 0; i < outline.length; i += 1) {
      const [a, b] = [outline[i]!, outline[(i + 1) % outline.length]!];
      for (let j = 0; j < 6; j += 1) {
        const p = a.clone().lerp(b, j / 6);
        const dot = p.clone().sub(center).normalize().dot(way);
        if (dot > bestDot) [best, bestDot] = [p, dot];
      }
    }
    return best;
  };
  const surface = (angle: number, share: number, across: number, lift = 0): Vector3 => {
    const rim = reachAt(angle);
    const point = center.clone().lerp(rim, share);
    const bulge = 1.55 * (1 - share ** 2.4);
    const gore = 0.16 * Math.sin(across * Math.PI) ** 0.7 * Math.sin(share * Math.PI) ** 0.7;
    return point.setX(plan.bowX - bulge - gore - lift);
  };
  const shares = [0.05, 0.16, 0.27, 0.38, 0.49, 0.6, 0.71, 0.81, 0.9, 1];
  const angles = Array.from({ length: GORES * steps }, (_, i) => i / steps);
  const rows = shares.map((share) =>
    angles.map((gore) => surface(((gore + 0.5) / GORES) * Math.PI * 2, share, gore % 1)),
  );
  // The same light as behind the ridge: strong below the peak, faint at the belly.
  const light = rows.flatMap((row) =>
    row.map(({ y }, i) => {
      const seam = 0.55 + 0.45 * Math.sin((angles[i]! % 1) * Math.PI);
      const low = Math.exp(-(((ridgeY(plan, plan.bowX) - y) / 5.2) ** 1.6));
      return seam * (0.05 + 0.6 * low);
    }),
  );
  parts.add('envelope', gridSurface(rows, { closed: true, flip: true }), (_p, _n, index) => {
    const across = (index % angles.length) / steps;
    const away = Math.min(across % 1, 1 - (across % 1));
    return shade(PALETTE.canvas, 1 - 0.16 * Math.exp(-away * 9));
  });
  for (let gore = 0; gore < GORES; gore += 1) {
    const angle = ((gore + 0.5) / GORES) * Math.PI * 2;
    const path = shares.map((share) => surface(angle, share, 0, 0.002));
    const spots = path.map((point) => ({ point, normal: new Vector3(-1, 0, 0) }));
    parts.add('canvas', tape(spots, 0.07, 0.01), shade(PALETTE.webbing, 1.15));
  }
  // The plate is the relief valve: gas that swells in the sun has to go somewhere.
  parts.add(
    'hard',
    place(
      smoothTurned(
        [
          [0.98, -0.3],
          [1.0, 0.02],
          [0.97, 0.07],
          [0.88, 0.09],
          [0.7, 0.09],
          [0.65, 0.04],
          [0.62, 0.14],
          [0.54, 0.2],
          [0.001, 0.22],
        ],
        48,
      ),
      [plan.bowX - 1.7, center.y, 0],
      [0, -Math.PI / 2, 0],
    ),
    PALETTE.shellDark,
  );
  return light;
}

/**
 * The ring that grips the skin on its way around the end, without an open end: the skin turns over
 * a cord, and a bar as deep as the gap below the bow presses it down.
 */
export function addBowClamp(parts: PartBin, plan: Plan): void {
  const STEPS = 40;
  const around = [
    ...Array.from({ length: STEPS }, (_, i) => ({ s: i / (STEPS - 1), side: 1 as Side })),
    ...Array.from({ length: STEPS - 1 }, (_, i) => ({
      s: 1 - i / (STEPS - 1),
      side: -1 as Side,
    })),
  ];
  const at = (x: number, lift: number): Spot[] =>
    around.map(({ s, side }) => ({
      point: basePoint(plan, x, s, side).addScaledVector(baseNormal(plan, x, s, side), lift),
      normal: baseNormal(plan, x, s, side),
    }));
  const bar = at(plan.bowX + 0.15, 0.03).map(({ point }) => point);
  const sections = sectionsAlong(bar, new Vector3(1, 0, 0));
  parts.add('hard', beam([...sections, sections[0]!], 0.13, 0.32, 0.03, 2), PALETTE.fitting);
  const cord = at(plan.bowX + 0.225, 0.02).map(({ point }) => point);
  parts.add('canvas', rope(cord, 0.036, 6, true), PALETTE.rope);
  const hem = at(plan.bowX + 0.3, 0.004);
  parts.add('canvas', tape([...hem, hem[0]!], 0.13, 0.012), shade(PALETTE.webbing, 1.15));
}

/** One sewn repair, with its stitches. Somebody hung in a harness to do this. */
export function addPatch(parts: PartBin, plan: Plan, random: () => number): void {
  const x = plan.strapXs[plan.strapXs.length - 5]! + plan.strapPitch * (0.68 + random() * 0.08);
  const at = (a: number, b: number, lift: number): Spot =>
    skinSpot(plan, x + a * 0.36, 0.53 + b * 0.03, 1, lift);
  const grid = Array.from({ length: 5 }, (_, r) =>
    Array.from({ length: 5 }, (_, c) => at((r - 2) / 2, (c - 2) / 2, 0.012).point),
  );
  parts.add('canvas', gridSurface(grid), blend(PALETTE.canvas, PALETTE.ballast, 0.6));
  const corner = [
    [-0.88, -0.86],
    [0.88, -0.86],
    [0.88, 0.86],
    [-0.88, 0.86],
    [-0.88, -0.86],
  ] as const;
  const row = corner.slice(1).flatMap(([a, b], i) => {
    const [fromA, fromB] = corner[i]!;
    return Array.from({ length: 5 }, (_, j) =>
      at(lerp(fromA, a, j / 5), lerp(fromB, b, j / 5), 0.013),
    );
  });
  stitches(parts, row, { lengthMeters: 0.05, spacingMeters: 0.085 });
}
