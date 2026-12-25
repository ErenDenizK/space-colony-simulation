import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  type Mesh,
  QuadraticBezierCurve3,
  Vector3,
} from 'three';
import type { SurfaceKit } from '../../kit/surfaces';
import {
  basePoint,
  baseNormal,
  BODY_LENGTH_METERS,
  distanceTo,
  EAVE_METERS,
  EAVE,
  HALF_WIDTH_METERS,
  HEAD_LINE_METERS,
  LOW_SEAM,
  OPENINGS,
  ridgeScallop,
  shiftAlong,
  type Side,
  sectionAt,
  skinPoint,
  snapToEdge,
  STRAPS,
  swell,
  WINDOW,
  WINDOW_STRAP,
} from './form';
import {
  clamp01,
  gridSurface,
  lerp,
  orientOutward,
  type PartBin,
  rod,
  rope,
  smoothstep,
  softBox,
  webbing,
} from '../../kit/shapes';
import { HOOP_METERS, LASHING_METERS } from './crate';
import { createLitCloth } from './glow';
import { blend, PALETTE, shade } from '../../kit/palette';
import { addGroundAnchor, SPINE_START, spinePoint } from './frame';

/** The canvas ends in a rope that the end frame grips, like the edge of a sail in its track. */
export const END_EDGE = 0.998;
/** The outer face of the crate's far end. */
const CRATE_FACE_METERS = 5.78;
/** The canvas is cut here, behind the clamp ring. */
const CUT_EDGE_METERS = 0.08;

/** Half a strap and a little more. Up to here the cloth lies flat, pressed by the strap. */
const PINCH_METERS = 0.047;

/** Columns crowd toward the straps, and one runs along each edge of a strap, so nothing cuts it. */
function columnsAlong(perMeter: number): number[] {
  const columns: number[] = [];
  STRAPS.slice(0, -1).forEach((from, bay) => {
    const to = STRAPS[bay + 1]!;
    const count = Math.max(8, Math.round((to - from) * BODY_LENGTH_METERS * perMeter));
    const pinch = PINCH_METERS / BODY_LENGTH_METERS;
    columns.push(from);
    for (let step = 0; step <= count; step += 1) {
      const u = step / count;
      const crowded = u - (Math.sin(u * Math.PI * 2) / (Math.PI * 2)) * 0.6;
      columns.push(lerp(from + pinch, to - pinch, crowded));
    }
  });
  columns.push(1);
  return columns;
}

const ROWS_PER_METER = { front: 11, back: 9.5 } as const;

/** The rows of the cloth at one place along the house. Straps use the same ones, so they fit it. */
function rowShares(side: Side, t: number): { shares: number[]; wallRows: number } {
  const perMeter = side === 1 ? ROWS_PER_METER.front : ROWS_PER_METER.back;
  const wallRows = Math.round(2.05 * perMeter);
  const roofRows = Math.round(1.45 * perMeter);
  const shares: number[] = [];
  for (let row = 0; row <= wallRows; row += 1) {
    const u = row / wallRows;
    const crowded = u - (Math.sin(u * Math.PI * 2) / (Math.PI * 2)) * 0.4;
    shares.push(lerp(0.035, EAVE, crowded));
  }
  for (let row = 1; row <= roofRows; row += 1)
    shares.push(lerp(EAVE, 1 - ridgeScallop(t), (row / roofRows) ** 1.15));
  return { shares, wallRows };
}

function addFlank(parts: PartBin, side: Side): void {
  const perMeter = side === 1 ? ROWS_PER_METER.front : ROWS_PER_METER.back;
  const columns = columnsAlong(perMeter);
  const sharesAt = columns.map((column) => rowShares(side, column).shares);
  const rows: Vector3[][] = [];
  const places: [number, number][] = [];
  for (let row = 0; row < sharesAt[0]!.length; row += 1) {
    const points = columns.map((column, index) => {
      const s = sharesAt[index]![row]!;
      const placed = Math.min(column, END_EDGE);
      places.push([placed, s]);
      const point = skinPoint(placed, s, side);
      for (const opening of OPENINGS)
        if (opening.side === side && s < EAVE)
          snapToEdge(opening, point, CUT_EDGE_METERS, 0.9 / perMeter);
      return point;
    });
    rows.push(points);
  }
  const isCut = (row: number, column: number): boolean =>
    OPENINGS.some(
      (opening) =>
        opening.side === side &&
        [row, row + 1].some((r) =>
          [column, column + 1].some((c) => {
            const point = rows[r]![c]!;
            return (
              point.y < 2.45 && distanceTo(opening, point.x, point.y) < CUT_EDGE_METERS - 0.004
            );
          }),
        ),
    );
  const paint = (position: Vector3, _normal: Vector3, index: number): Color => {
    const [t, s] = places[index]!;
    const straps = STRAPS.map((strap) => Math.abs(t - strap) * BODY_LENGTH_METERS);
    const crease = Math.exp(-Math.min(...straps, Math.abs(s - EAVE) * 5) / 0.05);
    const bay = STRAPS.findIndex((strap) => t < strap);
    const cloth = 1 + 0.035 * Math.sin(bay * 2.3 + side + (s > EAVE ? 1.7 : 0));
    const soil = 1 - smoothstep(0.35, 1.25, position.y);
    return blend(
      shade(PALETTE.canvas, cloth * (1 - crease * 0.16)),
      PALETTE.canvasSoil,
      soil * 0.5,
    );
  };
  // Along the low end, the sun grazes the rear roof. It takes that light, but no shadow of the
  // ridge, which would break into streaks there. The rear wall below it lies in full shadow.
  const wallRows = rowShares(side, 0).wallRows;
  for (const isRoof of [false, true])
    parts.add(
      isRoof && side === -1 ? 'rearRoof' : 'canvas',
      gridSurface(rows, {
        keep: (row, column) => row >= wallRows === isRoof && !isCut(row, column),
        flip: side === 1,
      }),
      paint,
    );
}

/** A strap lies over the hems, on top of the cloth. */
const STRAP_LIFT_METERS = 0.012;
const STRAP_THICKNESS_METERS = 0.013;

/** Straps lie on the skin and carry its load from the spine to the ground. */
function addStraps(parts: PartBin): void {
  for (const side of [1, -1] as const) {
    for (const strap of STRAPS.slice(1, -1)) {
      const holdsWindow = side === 1 && strap === WINDOW_STRAP;
      const lowest = holdsWindow ? heightToShare(strap, HEAD_LINE_METERS - 0.05) : LOW_SEAM + 0.05;
      const path: Vector3[] = [];
      const normals: Vector3[] = [];
      const top = spinePoint(strap);
      path.push(top.clone().add(new Vector3(0, 0.05, side * 0.075)));
      normals.push(new Vector3(0, 0.2, side).normalize());
      // Pressed flat, the cloth runs smoothly here, so every second row is enough for the strap.
      const shares = rowShares(side, strap)
        .shares.filter((s) => s > lowest + 0.004 && s < 0.99)
        .filter((_, row) => row % 2 === 0);
      for (const s of [lowest, ...shares, 0.992].reverse()) {
        const normal = baseNormal(strap, s, side);
        path.push(skinPoint(strap, s, side).addScaledVector(normal, STRAP_LIFT_METERS));
        normals.push(normal);
      }
      if (holdsWindow) {
        const head = new Vector3(
          WINDOW.center.x,
          WINDOW.center.y + WINDOW.height / 2 + 0.1,
          WINDOW.center.z + 0.015,
        );
        parts.add(
          'fittings',
          softBox([0.13, 0.06, 0.04], [head.x, head.y, head.z + 0.005], 0.01),
          PALETTE.steel,
        );
      } else {
        // At the back the sand has closed over the anchors: the strap runs down between two bags
        // and into the bank. The ratchets are at the front, where one stands on firm ground.
        const anchor = anchorPoint(strap);
        anchor.z *= side;
        if (side === 1) addGroundAnchor(parts, anchor, new Vector3(1, 0, 0));
        const start = path[path.length - 1]!.clone();
        const eye = anchor.clone().setY(0.16);
        // It leaves the wall in a bend, not in a kink, and passes between two bags.
        const leaving = start
          .clone()
          .sub(path[path.length - 2]!)
          .normalize();
        const bend = new QuadraticBezierCurve3(
          start,
          start.clone().addScaledVector(leaving, 0.3),
          eye,
        );
        for (let step = 1; step <= 16; step += 1) {
          path.push(bend.getPoint(step / 16));
          const down = bend.getTangent(step / 16);
          normals.push(new Vector3(0, down.z * side, -down.y * side).normalize());
        }
        if (side === 1) addRatchet(parts, bend.getPoint(0.5), bend.getTangent(0.5));
      }
      parts.add('canvas', webbing(path, normals, 0.07, STRAP_THICKNESS_METERS), PALETTE.webbing);
      const last = holdsWindow ? path.length : path.length - 16;
      // A felt pad fills the space down to the cloth, so that no light runs along under the strap.
      const pad = path
        .slice(1, last)
        .map((p, i) => p.clone().addScaledVector(normals[i + 1]!, -0.034));
      parts.add('canvas', webbing(pad, normals.slice(1, last), 0.062, 0.037), PALETTE.webbing);
      if (side === 1) {
        addStitches(parts, path.slice(1, last), normals.slice(1, last), 0.024, 0.0145);
        addStitches(parts, path.slice(1, last), normals.slice(1, last), -0.024, 0.0145);
      }
      // The loop over the spine.
      parts.add(
        'canvas',
        softBox([0.078, 0.235, 0.19], [top.x, top.y - 0.015, 0], 0.03, [0, 0, 0]),
        shade(PALETTE.webbing, 0.94),
      );
    }
  }
}

/** Thread that shows: short flat stitches beside a line on a surface. */
function addStitches(
  parts: PartBin,
  path: Vector3[],
  normals: Vector3[],
  sideways: number,
  above: number,
): void {
  const positions: number[] = [];
  const indices: number[] = [];
  let carried = 0;
  for (let i = 0; i + 1 < path.length; i += 1) {
    const step = path[i + 1]!.clone().sub(path[i]!);
    const length = step.length();
    const along = step.divideScalar(length);
    const normal = normals[i]!;
    const across = along.clone().cross(normal).normalize();
    while (carried < length) {
      const middle = path[i]!.clone()
        .addScaledVector(along, carried)
        .addScaledVector(across, sideways)
        .addScaledVector(normal, above);
      const base = positions.length / 3;
      for (const [a, b] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const)
        middle
          .clone()
          .addScaledVector(along, a * 0.011)
          .addScaledVector(across, b * 0.0022)
          .toArray(positions, positions.length);
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
      carried += 0.065;
    }
    carried -= length;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  parts.add('canvas', geometry, PALETTE.linen);
}

/** A sewn-on piece of canvas with a turned hem: a repair, or a place that wears. */
function addPatch(
  parts: PartBin,
  range: { t: [number, number]; s: [number, number] },
  color: Color,
): void {
  const count = 6;
  const at = (u: number, v: number, lift: number): Vector3 => {
    const t = lerp(range.t[0], range.t[1], u);
    const s = lerp(range.s[0], range.s[1], v);
    return skinPoint(t, s, 1).addScaledVector(baseNormal(t, s, 1), lift);
  };
  const steps = [
    0,
    0.001,
    ...Array.from({ length: count - 1 }, (_, i) => (i + 1) / count),
    0.999,
    1,
  ];
  const rows = steps.map((v) =>
    steps.map((u) => {
      const edge = Math.min(u, v, 1 - u, 1 - v);
      return at(u, v, edge <= 0 ? -0.004 : edge < 0.06 ? 0.011 : 0.007);
    }),
  );
  parts.add('canvas', gridSurface(rows, { flip: true }), color);
  const inset = 0.08;
  const corners: [number, number][] = [
    [inset, inset],
    [1 - inset, inset],
    [1 - inset, 1 - inset],
    [inset, 1 - inset],
    [inset, inset],
  ];
  const path: Vector3[] = [];
  const normals: Vector3[] = [];
  corners.slice(0, -1).forEach(([u, v], index) => {
    const [nextU, nextV] = corners[index + 1]!;
    for (let i = 0; i < 10; i += 1) {
      const pu = lerp(u, nextU, i / 10);
      const pv = lerp(v, nextV, i / 10);
      path.push(at(pu, pv, 0.0105));
      normals.push(baseNormal(range.t[0], range.s[0], 1));
    }
  });
  path.push(path[0]!);
  normals.push(normals[0]!);
  addStitches(parts, path, normals, 0, 0.001);
}

/** Finds `s` for a height on the wall. */
function heightToShare(t: number, y: number): number {
  let low = 0;
  let high: number = EAVE;
  for (let step = 0; step < 24; step += 1) {
    const middle = (low + high) / 2;
    if (sectionAt(t, middle)[1] < y) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/** One repair. */
function addRepair(parts: PartBin): void {
  addPatch(parts, { t: [0.262, 0.31], s: [0.21, 0.272] }, shade(PALETTE.ballast, 0.93));
}

export const anchorPoint = (t: number): Vector3 =>
  new Vector3(shiftAlong(t, 0), 0, HALF_WIDTH_METERS + 0.8);

/** A ratchet: two cheeks, a spool, and a lever. The one place on a strap where a hand works. */
function addRatchet(parts: PartBin, at: Vector3, along: Vector3): void {
  const out = new Vector3(0, along.z, -along.y).normalize();
  const tilt: [number, number, number] = [-Math.atan2(along.z, -along.y), 0, 0];
  const spot = (forward: number, up: number, x = 0): Vector3 =>
    at
      .clone()
      .addScaledVector(along, forward)
      .addScaledVector(out, up)
      .add(new Vector3(x, 0, 0));
  for (const x of [-0.047, 0.047])
    parts.add(
      'fittings',
      softBox([0.012, 0.15, 0.055], spot(0, 0.032, x).toArray(), 0.0055, tilt),
      PALETTE.steel,
    );
  parts.add(
    'fittings',
    rod(spot(0.04, 0.036, -0.06), spot(0.04, 0.036, 0.06), 0.019, 12),
    PALETTE.fitting,
  );
  parts.add(
    'fittings',
    rod(spot(-0.05, 0.03, -0.053), spot(-0.05, 0.03, 0.053), 0.009, 8),
    PALETTE.steel,
  );
  parts.add(
    'fittings',
    softBox([0.078, 0.13, 0.018], spot(-0.02, 0.062).toArray(), 0.0055, tilt),
    PALETTE.accent,
  );
}

/** Close to the cloth in tone, so that from afar the lacing reads as part of it. */
const CORD = shade(PALETTE.rope, 0.92);

/** Hems: a rope is sewn into every free edge, so the cloth has a visible, finished thickness. */
function addHems(parts: PartBin): void {
  for (const side of [1, -1] as const) {
    const eave = Array.from({ length: 49 }, (_, step) =>
      skinPoint(lerp(0.012, END_EDGE, step / 48), EAVE, side),
    );
    parts.add('canvas', rope(eave, 0.014, 5), PALETTE.rope);
    const upper: Vector3[] = [];
    for (let step = 0; step <= 48; step += 1) {
      const t = (step / 48) * END_EDGE;
      upper.push(skinPoint(t, 1 - ridgeScallop(t), side));
    }
    parts.add('canvas', rope(upper, 0.021, 5), PALETTE.rope);

    const end = Array.from({ length: 45 }, (_, step) =>
      skinPoint(END_EDGE, lerp(LOW_SEAM * 0.5, 1, step / 44), side),
    );
    parts.add('canvas', rope(end, 0.03, 6), PALETTE.rope);

    // Lacing between the ridge edge and the spine. By night it stands dark in front of the light.
    STRAPS.slice(0, -1).forEach((from, bay) => {
      const to = Math.min(STRAPS[bay + 1]!, END_EDGE);
      const count = 2;
      for (let eyelet = 0; eyelet < count; eyelet += 1) {
        const t = lerp(from, to, (eyelet + 1) / (count + 1));
        const low = skinPoint(t, 1 - ridgeScallop(t) - 0.004, side);
        for (const shift of [-0.5, 0.5]) {
          const above = spinePoint(t + (shift * (to - from)) / (count + 1));
          above.z = side * 0.05;
          above.y -= 0.05;
          // The cord lies on the cushion before it reaches the spine.
          const over = [0.4, 0.75].map((share) =>
            cushionPoint(t + (shift * share * 0.8 * (to - from)) / (count + 1), share, side, 0.012),
          );
          // Too thin for a shadow map: their shadows would only leave scratches.
          parts.add('shadowless', rope([low, ...over, above], 0.015, 6), CORD);
        }
      }
    });
  }
}

/** Bags that arrived empty and were filled with the ground they lie on. They hold the house down. */
function addBag(
  parts: PartBin,
  from: Vector3,
  to: Vector3,
  size: { depth: number; height: number; tone: number; seed: number },
  outward: Vector3,
): void {
  // Half of a bag at the back lies in the sand.
  const rings = outward.z < 0 ? 11 : 15;
  const around = 15;
  const seam = 2;
  // Square to the bag, level, and away from the house.
  const across3 = new Vector3(from.z - to.z, 0, to.x - from.x).normalize();
  if (across3.dot(outward) < 0) across3.negate();
  const rows = Array.from({ length: rings + 1 }, (_, ring) => {
    const u = 0.5 - 0.5 * Math.cos((ring / rings) * Math.PI);
    const end = Math.abs(u * 2 - 1);
    const fullness = Math.max(0, 1 - end ** 4.5) ** 0.42;
    // Both ends close in a point, so that no slit stays open.
    const reach = ring % rings === 0 ? 0 : lerp(0.35, 1, fullness);
    const center = from.clone().lerp(to, u);
    return Array.from({ length: around }, (_, step) => {
      const angle = (step / around) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const across = Math.sign(cos) * Math.abs(cos) ** 0.85;
      const up = Math.sign(sin) * Math.abs(sin) ** 0.85;
      // Loose fill slumps: the bag is widest low down and flat where it lies.
      const slump = 1 + 0.16 * Math.max(0, -sin) - 0.14 * Math.max(0, sin);
      // The sewn edge pulls short puckers into the cloth.
      const nearSeam = Math.exp(-Math.abs(step - seam) / 2.2) * Math.max(0, cos);
      const pucker = 0.007 * nearSeam * Math.sin(u * 60 + size.seed) * fullness;
      const settle = 0.022 * Math.sin(u * 6 + size.seed) * fullness;
      return center
        .clone()
        .addScaledVector(across3, (size.depth / 2) * reach * across * slump + pucker)
        .add(
          new Vector3(
            0,
            Math.max(-0.05, (size.height / 2) * (1 + up * fullness) + settle - 0.05),
            0,
          ),
        );
    });
  });
  parts.add('canvas', orientOutward(gridSurface(rows, { closed: true })), (position, normal) =>
    blend(
      shade(PALETTE.ballast, size.tone),
      PALETTE.canvasSoil,
      clamp01(0.75 - position.y * 1.5 + Math.max(0, normal.y) * 0.25),
    ),
  );
  // Two sheets make a bag. The cord in their seam sinks halfway into the cloth and turns the ends.
  const cord = rows.map((row) => row[seam]!);
  parts.add('canvas', rope(cord, 0.0095, 5), shade(PALETTE.webbing, 1.1));
}

function addBallast(parts: PartBin, random: () => number): void {
  // One row on each side. At the back the wind has half buried it.
  for (const side of [1, -1] as const) {
    const z = side * (HALF_WIDTH_METERS + 0.24);
    // At the tall end the bank has swallowed the last two.
    STRAPS.slice(0, side === 1 ? -1 : -3).forEach((from, index) => {
      const gap = 0.007;
      const start = Math.max(from + gap, 0.016);
      const end = Math.min(STRAPS[index + 1]!, END_EDGE) - gap;
      addBag(
        parts,
        new Vector3(shiftAlong(start, 0.2), 0, z),
        new Vector3(shiftAlong(end, 0.2), 0, z),
        { depth: 0.54, height: 0.6, tone: 0.95 + random() * 0.08, seed: random() * 9 },
        new Vector3(0, 0, side),
      );
    });
  }
  // Around the corner the row goes on under the end frame, until the dune takes over.
  const x = shiftAlong(1, 0) + 0.06;
  for (const [near, far] of [
    [1.83, 0.42],
    [0.4, -1.0],
  ] as const)
    addBag(
      parts,
      new Vector3(x, 0, near),
      new Vector3(x, 0, far),
      { depth: 0.5, height: 0.6, tone: 0.95 + random() * 0.08, seed: random() * 9 },
      new Vector3(-1, 0, 0),
    );
}

/** Position within a bay between two straps, from 0 to 1. */
function bayShare(t: number): number {
  const bay = Math.max(
    1,
    STRAPS.findIndex((strap) => t < strap),
  );
  return (t - STRAPS[bay - 1]!) / (STRAPS[bay]! - STRAPS[bay - 1]!);
}

const cushionFullness = (t: number): number => {
  const b = Math.min(1, bayShare(t));
  return Math.max(0, 4 * b * (1 - b)) ** 0.4;
};

/**
 * A point on the ridge cushion: `share` runs from the edge of the canvas (0) to the ridge (1). The
 * cushion swells out from under that edge, never through it.
 */
function cushionPoint(t: number, share: number, side: Side, above = 0): Vector3 {
  const s = lerp(1 - ridgeScallop(t) - 0.012, 1, share);
  const out = Math.sin((clamp01(share * 1.25) * Math.PI) / 2);
  return basePoint(t, s, side).addScaledVector(
    baseNormal(t, s, side),
    -0.035 + 0.165 * cushionFullness(t) * out + above,
  );
}

/**
 * The ridge of the pressure hull: clear cushions, one to a bay, filled with water. They close the
 * house under the lacing, let daylight in, and keep radiation out.
 */
export function createSkylight(surfaces: SurfaceKit, nightness: number): Mesh {
  const first = 0.006;
  const last = 0.997;
  const stops = STRAPS.slice(0, -1).flatMap((from, bay) => {
    const to = Math.min(STRAPS[bay + 1]!, last);
    return Array.from({ length: 12 }, (_, i) =>
      lerp(from, to, 0.5 - 0.5 * Math.cos((i / 12) * Math.PI)),
    );
  });
  stops[0] = first;
  stops.push(last);
  const rows = stops.map((t) => {
    const flank = (side: Side): Vector3[] =>
      // The film runs on under the edge of the canvas, but not where one looks into the hood.
      [t > 0.93 ? -0.1 : -0.6, 0, 0.12, 0.26, 0.42, 0.6, 0.8, 1].map((share) =>
        cushionPoint(t, share, side),
      );
    const right = flank(1);
    const left = flank(-1).reverse();
    const crown = right[right.length - 1]!.clone().lerp(left[0]!, 0.5);
    crown.y += 0.012 + 0.03 * cushionFullness(t);
    return [...right, crown, ...left];
  });
  const bright = new Color(1, 0.56, 0.2);
  const deep = new Color(0.42, 0.13, 0.035);
  const mesh = createLitCloth(surfaces, rows, {
    name: 'skylight',
    // Pale film by day. By night the lamp behind it is all one sees, so it must not add sky blue.
    color: blend(PALETTE.linen, PALETTE.ballast, nightness * 0.6),
    strength: lerp(0.03, 0.78, nightness),
    texels: [32, 256],
    glowAt: (u, v) => {
      // Rows crowd toward the straps, so the place along the house comes from the row, not from v.
      const row = Math.min(v * (stops.length - 1), stops.length - 1.001);
      const t = lerp(stops[Math.floor(row)]!, stops[Math.floor(row) + 1]!, row % 1);
      const b = Math.min(1, bayShare(t));
      // One lamp hangs below. Its light fades along the house, toward each strap, and in the deep
      // edges of a cushion, where there is more water to cross.
      const lamp = 0.16 + 0.84 * Math.exp(-(((t - 0.58) / 0.24) ** 2));
      const strap = (4 * b * (1 - b)) ** 0.9;
      const crown = Math.exp(-(((u - 0.5) / 0.2) ** 2));
      const light = lamp * (0.12 + 0.88 * strap) * (0.25 + 0.75 * crown);
      return deep
        .clone()
        .lerp(bright, light)
        .multiplyScalar(0.08 + 0.92 * light);
    },
  });
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/**
 * The canvas runs on over the crate and hangs down its end to the height of the eave: filled
 * pockets again, so that the airlock is shielded too and the house keeps one hide and one ridge.
 */
function addSaddle(parts: PartBin): void {
  const radius = 0.385;
  const [leftX, rightX, bendY] = [3.54, 5.44, EAVE_METERS];
  const arcStart = 0.62;
  const hang = EAVE_METERS - HEAD_LINE_METERS;
  const flat = rightX - leftX;
  const lengths = [arcStart * radius, flat, (Math.PI / 2) * radius, hang];
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const halfWidth = 1.72;
  const strapsAt = [0, 0.52, 1];
  const at = (u: number, v: number, extra = 0): { point: Vector3; normal: Vector3 } => {
    let d = u * total;
    const valley = smoothstep(0, 0.5, d);
    const point = new Vector3();
    const normal = new Vector3(0, 1, 0);
    let roof = 1;
    if (d < lengths[0]!) {
      const angle = arcStart - d / radius;
      normal.set(-Math.sin(angle), Math.cos(angle), 0);
      point.set(leftX, bendY, 0).addScaledVector(normal, radius);
    } else if ((d -= lengths[0]!) < flat) {
      point.set(leftX + d, bendY + radius, 0);
    } else if ((d -= flat) < lengths[2]!) {
      const angle = d / radius;
      normal.set(Math.sin(angle), Math.cos(angle), 0);
      point.set(rightX, bendY, 0).addScaledVector(normal, radius);
      roof = 1 - smoothstep(0, 1, angle / (Math.PI / 2));
    } else {
      d -= lengths[2]!;
      normal.set(1, 0, 0);
      point.set(rightX + radius, bendY - d, 0);
      roof = 0;
    }
    const bay = u < strapsAt[1]! ? 0 : 1;
    const [from, to] = [strapsAt[bay]!, strapsAt[bay + 1]!];
    const across = Math.min(u - from, to - u) * total;
    const edge = (1 - Math.abs(v)) * halfWidth;
    const beside = Math.abs(Math.abs(v) * halfWidth - HOOP_METERS);
    const reach = ((to - from) * total) / 2;
    const puff =
      0.17 * swell(across, reach, 0.5) * swell(edge + 0.045, 0.6, 0.5) * swell(beside, 0.6, 0.5);
    const fold =
      0.011 *
      Math.exp(-Math.max(0, across - 0.05) / 0.14) *
      smoothstep(0.05, 0.12, across) *
      Math.sin(v * 19 + 2 * Math.sin(v * 5 + bay));
    const lift = 0.17 * (1 - Math.abs(v)) * roof * valley;
    point.z = v * halfWidth;
    point.addScaledVector(normal, puff + fold + lift + extra);
    return { point, normal };
  };
  // Extra lines along both straps keep the cloth flat under them.
  const beside = PINCH_METERS / total;
  const us = [
    ...Array.from({ length: 32 }, (_, i) => i / 31).filter(
      (u) => Math.abs(u - strapsAt[1]!) > beside * 1.3,
    ),
    ...[-beside, 0, beside].map((shift) => strapsAt[1]! + shift),
  ].sort((a, b) => a - b);
  const hoop = HOOP_METERS / halfWidth;
  const groove = PINCH_METERS / halfWidth;
  const lashed = [-1, 1].flatMap((side) =>
    [-groove, 0, groove].map((shift) => side * hoop + shift),
  );
  const vs = [
    ...Array.from({ length: 27 }, (_, i) => -1 + i / 13).filter((v) =>
      lashed.every((line) => Math.abs(line - v) > groove * 0.7),
    ),
    ...lashed,
  ].sort((a, b) => a - b);
  const crease = (index: number): number => {
    const u = us[Math.floor(index / vs.length)]!;
    const v = Math.abs(vs[index % vs.length]!);
    return Math.max(
      Math.exp(-Math.abs(u - strapsAt[1]!) / 0.018),
      Math.exp(-Math.abs(v - hoop) / 0.03),
    );
  }; // Grazing sun would print the facets of this low dome onto itself, so it throws no shadow. Its
  // underside, a hand's width of filling below, does that.
  parts.add(
    'hard',
    gridSurface(
      Array.from({ length: 19 }, (_, i) =>
        Array.from({ length: 15 }, (_, k) => at(i / 18, -1 + k / 7, -0.06).point),
      ),
      { flip: true },
    ),
    PALETTE.canvas,
  );
  parts.add(
    'shadowless',
    gridSurface(
      us.map((u) => vs.map((v) => at(u, v).point)),
      { flip: true },
    ),
    (_position, _normal, index) => shade(PALETTE.canvas, 1 - 0.14 * crease(index)),
  );
  // The same sewn-in rope closes its edges.
  const edge = [
    ...us.map((u) => at(u, 1).point),
    ...[...vs]
      .reverse()
      .slice(1)
      .map((v) => at(1, v).point),
    ...[...us]
      .reverse()
      .slice(1)
      .map((u) => at(u, -1).point),
  ];
  parts.add('canvas', rope(edge, 0.021, 5), PALETTE.rope);
  for (const side of [1, -1]) {
    const run = Array.from({ length: 25 }, (_, i) =>
      at(strapsAt[1]!, side * lerp(0.03, 1.02, i / 24), STRAP_LIFT_METERS),
    );
    const path = run.map(({ point }) => point);
    const normals = run.map(({ normal }) => normal);
    parts.add('canvas', webbing(path, normals, 0.07, STRAP_THICKNESS_METERS), PALETTE.webbing);
    const foot = path[path.length - 1]!;
    parts.add(
      'fittings',
      softBox([0.13, 0.03, 0.06], [foot.x, foot.y + 0.005, foot.z], 0.01),
      PALETTE.steel,
    );
  }
  // From the end of the spine two straps part and run down onto the hoops of the crate. That is the
  // last pull of the whole ridge, and it ties the cover down on its way.
  const tip = spinePoint(SPINE_START);
  const [turnAt, steps] = [0.79, 30];
  for (const side of [1, -1]) {
    const path = [tip.clone().add(new Vector3(0.03, 0.02, side * 0.095))];
    const normals = [new Vector3(0.3, 1, 0).normalize()];
    for (let i = 0; i <= steps; i += 1) {
      const u = lerp(0.62, 1, i / steps);
      const along = clamp01((u - 0.62) / (turnAt - 0.62));
      // A quick, round bend where the strap meets the line of the hoop.
      const v = side * hoop * Math.sin((along * Math.PI) / 2) ** 0.9;
      if (i === 0) continue;
      const { point, normal } = at(u, v, 0.01);
      path.push(point);
      normals.push(normal);
    }
    path.push(new Vector3(CRATE_FACE_METERS + 0.05, LASHING_METERS + 0.05, side * HOOP_METERS));
    normals.push(new Vector3(1, 0, 0));
    parts.add('canvas', webbing(path, normals, 0.07, STRAP_THICKNESS_METERS), PALETTE.webbing);
    addLashing(parts, side * HOOP_METERS);
  }
}

/** The strap ends in a buckle, and the buckle hangs in the lashing ring of the hoop. */
function addLashing(parts: PartBin, z: number): void {
  const x = CRATE_FACE_METERS + 0.055;
  parts.add(
    'fittings',
    softBox([0.026, 0.13, 0.1], [x + 0.012, LASHING_METERS + 0.1, z], 0.009),
    PALETTE.accent,
  );
  for (const side of [-1, 1])
    parts.add(
      'fittings',
      softBox([0.04, 0.17, 0.014], [x + 0.006, LASHING_METERS + 0.09, z + side * 0.052], 0.005),
      PALETTE.steel,
    );
  parts.add(
    'fittings',
    rod(
      new Vector3(x + 0.004, LASHING_METERS + 0.012, z - 0.058),
      new Vector3(x + 0.004, LASHING_METERS + 0.012, z + 0.058),
      0.013,
      10,
    ),
    PALETTE.steel,
  );
}

export function addCanvas(parts: PartBin, random: () => number): void {
  addFlank(parts, 1);
  addFlank(parts, -1);
  addStraps(parts);
  addHems(parts);
  addBallast(parts, random);
  addRepair(parts);
  addSaddle(parts);
}
