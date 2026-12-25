import { BufferGeometry, Color, Float32BufferAttribute, type Mesh, Vector3 } from 'three';
import type { SurfaceKit } from '../../kit/surfaces';
import {
  basePoint,
  baseNormal,
  BODY_LENGTH_METERS,
  distanceTo,
  EAVE,
  HALF_WIDTH_METERS,
  LOW_SEAM,
  OPENINGS,
  ridgeHeight,
  ridgeScallop,
  shiftAlong,
  type Side,
  skinPoint,
  snapToEdge,
  STRAPS,
  WINDOW,
  WINDOW_STRAP,
} from './form';
import {
  button,
  clamp01,
  gridSurface,
  lerp,
  orientOutward,
  type PartBin,
  rope,
  smoothstep,
  softBox,
  webbing,
} from './geometry';
import { createLitCloth } from './glow';
import { blend, PALETTE, shade } from './palette';
import { spinePoint } from './frame';
import { clothRoll } from './roll';

/** Where the canvas stops short of the end frame; the lacing bridges the rest. */
export const LACED_EDGE = 0.972;
const LACE_START = 0.1;
const LACE_COUNT = 13;
/** The canvas is cut here, behind the clamp ring. */
const CUT_EDGE_METERS = 0.08;

/** The laced edge is drawn toward each eyelet and slack between them. */
export function endEdge(s: number): number {
  const position = ((s - LACE_START) / (1 - LACE_START)) * LACE_COUNT;
  const between = Math.abs(Math.sin(position * Math.PI));
  return LACED_EDGE - 0.0085 * between ** 0.75;
}

/** Columns crowd toward the straps, where the folds are. */
function columnsAlong(perMeter: number): number[] {
  const columns: number[] = [];
  STRAPS.slice(0, -1).forEach((from, bay) => {
    const to = STRAPS[bay + 1]!;
    const count = Math.max(8, Math.round((to - from) * BODY_LENGTH_METERS * perMeter));
    for (let step = 0; step < count; step += 1) {
      const u = step / count;
      columns.push(lerp(from, to, u - (Math.sin(u * Math.PI * 2) / (Math.PI * 2)) * 0.45));
    }
  });
  columns.push(1);
  return columns;
}

function addFlank(parts: PartBin, side: Side, perMeter: number): void {
  const columns = columnsAlong(perMeter);
  const wallRows = Math.round(2.1 * perMeter);
  const roofRows = Math.round(1.45 * perMeter);
  const rows: Vector3[][] = [];
  const places: [number, number][] = [];
  for (let row = 0; row <= wallRows + roofRows; row += 1) {
    const points = columns.map((column) => {
      let s: number;
      if (row <= wallRows) {
        const u = row / wallRows;
        s = lerp(0.035, EAVE, u - (Math.sin(u * Math.PI * 2) / (Math.PI * 2)) * 0.4);
      } else {
        const u = (row - wallRows) / roofRows;
        s = lerp(EAVE, 1 - ridgeScallop(column), u ** 1.15);
      }
      const t = Math.min(column, 1) * endEdge(s);
      // Only the last bay gives way for the lacing; the straps stay where they are.
      const last = STRAPS[STRAPS.length - 2]!;
      const placed = column <= last ? column : lerp(last, endEdge(s), (column - last) / (1 - last));
      places.push([column <= last ? placed : Math.min(placed, t + 1), s]);
      const point = skinPoint(placed, s, side);
      for (const opening of OPENINGS)
        if (opening.side === side && s < EAVE)
          snapToEdge(opening, point, CUT_EDGE_METERS, 0.6 / perMeter);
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
  const geometry = gridSurface(rows, {
    keep: (row, column) => !isCut(row, column),
    flip: side === 1,
  });
  parts.add('canvas', geometry, (position, _normal, index) => {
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
  });
}

/** Straps lie on the skin and carry its load from the spine to the ground. */
function addStraps(parts: PartBin): void {
  for (const side of [1, -1] as const) {
    for (const strap of STRAPS.slice(1, -1)) {
      const holdsWindow = side === 1 && strap === WINDOW_STRAP;
      const lowest = holdsWindow ? EAVE - 0.035 : LOW_SEAM + 0.015;
      const path: Vector3[] = [];
      const normals: Vector3[] = [];
      const top = spinePoint(strap);
      path.push(top.clone().add(new Vector3(0, 0.05, side * 0.075)));
      normals.push(new Vector3(0, 0.2, side).normalize());
      const steps = 26;
      for (let step = 0; step <= steps; step += 1) {
        const s = lerp(0.992, lowest, step / steps);
        const normal = baseNormal(strap, s, side);
        path.push(skinPoint(strap, s, side).addScaledVector(normal, 0.004));
        normals.push(normal);
      }
      if (holdsWindow) {
        const head = new Vector3(
          WINDOW.center.x,
          WINDOW.center.y + WINDOW.height / 2 + 0.1,
          WINDOW.center.z + 0.015,
        );
        path.push(head);
        normals.push(new Vector3(0, 0, 1));
        parts.add(
          'fittings',
          softBox([0.13, 0.06, 0.04], [head.x, head.y, head.z + 0.005], 0.01),
          PALETTE.steel,
        );
      } else {
        const anchor = anchorPoint(strap, side);
        const start = path[path.length - 1]!;
        const outward = new Vector3(0, 0.6, side).normalize();
        path.push(start.clone().lerp(anchor, 0.5), anchor.clone().add(new Vector3(0, 0.05, 0)));
        normals.push(outward, outward);
        addAnchor(parts, anchor, side);
        addRatchet(parts, start.clone().lerp(anchor, 0.42), start, anchor, side);
      }
      parts.add('canvas', webbing(path, normals, 0.07, 0.011), PALETTE.webbing);
      if (side === 1) {
        const last = holdsWindow ? path.length : path.length - 2;
        addStitches(parts, path.slice(1, last), normals.slice(1, last), 0.024, 0.0125);
        addStitches(parts, path.slice(1, last), normals.slice(1, last), -0.024, 0.0125);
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
      carried += 0.036;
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
  const count = 14;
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

/** Filler caps for the cushions, and one honest repair under the window. */
function addPatches(parts: PartBin): void {
  addPatch(parts, { t: [0.262, 0.31], s: [0.2, 0.262] }, shade(PALETTE.ballast, 0.93));
  for (const [t, s, side] of [
    [0.335, 0.165, 1],
    [0.145, 0.165, 1],
    [0.772, 0.165, 1],
    [0.335, 0.165, -1],
    [0.7, 0.165, -1],
  ] as const) {
    const normal = baseNormal(t, s, side);
    const at = skinPoint(t, s, side).addScaledVector(normal, -0.004);
    parts.add('canvas', button(at, normal, 0.07, 0.012, 18), PALETTE.webbing);
    parts.add('fittings', button(at, normal, 0.042, 0.034, 14), PALETTE.fitting);
    parts.add(
      'fittings',
      button(at.clone().addScaledVector(normal, 0.03), normal, 0.018, 0.018, 8),
      PALETTE.accent,
    );
  }
}

export const anchorPoint = (t: number, side: Side): Vector3 =>
  new Vector3(shiftAlong(t, 0), 0.02, side * (HALF_WIDTH_METERS + 0.74));

function addAnchor(parts: PartBin, at: Vector3, side: Side): void {
  parts.add(
    'fittings',
    button(at.clone().setY(0.012), new Vector3(0, 1, 0), 0.13, 0.03, 14),
    PALETTE.fitting,
  );
  parts.add(
    'fittings',
    button(at.clone().setY(0.02), new Vector3(0, 1, 0), 0.035, 0.07, 8),
    PALETTE.steel,
  );
  const ring = Array.from({ length: 10 }, (_, i) => {
    const angle = (i / 10) * Math.PI * 2;
    return new Vector3(
      at.x + Math.cos(angle) * 0.05,
      0.085 + Math.sin(angle) * 0.045,
      at.z - side * 0.01,
    );
  });
  parts.add('fittings', rope(ring, 0.009, 4, true), PALETTE.steel);
}

/** A ratchet: the one place on a strap where a hand works. */
function addRatchet(parts: PartBin, at: Vector3, from: Vector3, to: Vector3, side: Side): void {
  const angle = Math.atan2(Math.abs(to.z - from.z), from.y - to.y);
  const tilt: [number, number, number] = [-side * angle, 0, 0];
  const out = new Vector3(0, Math.sin(angle), side * Math.cos(angle));
  const at2 = at.clone().addScaledVector(out, 0.022);
  parts.add('fittings', softBox([0.1, 0.13, 0.03], at2.toArray(), 0.01, tilt), PALETTE.fitting);
  const lever = at2
    .clone()
    .addScaledVector(out, 0.022)
    .add(new Vector3(0, 0.05, 0));
  parts.add('fittings', softBox([0.07, 0.15, 0.016], lever.toArray(), 0.006, tilt), PALETTE.steel);
}

/** Hems: a rope is sewn into every free edge, so the cloth has a visible, finished thickness. */
function addHems(parts: PartBin): void {
  for (const side of [1, -1] as const) {
    const eave = Array.from({ length: 49 }, (_, step) =>
      skinPoint(lerp(0.012, endEdge(EAVE), step / 48), EAVE, side),
    );
    parts.add('canvas', rope(eave, 0.014, 4), PALETTE.rope);
    const upper: Vector3[] = [];
    for (let step = 0; step <= 84; step += 1) {
      const t = (step / 84) * LACED_EDGE;
      upper.push(skinPoint(t, 1 - ridgeScallop(t), side));
    }
    parts.add('canvas', rope(upper, 0.019, 4), PALETTE.rope);

    const end: Vector3[] = [];
    for (let step = 0; step <= 96; step += 1) {
      const s = lerp(LACE_START - 0.03, 1, step / 96);
      end.push(skinPoint(endEdge(s), s, side));
    }
    parts.add('canvas', rope(end, 0.019, 4), PALETTE.rope);

    // Lacing to the end frame: over a hook, back to the next eyelet.
    const cord: Vector3[] = [];
    for (let eyelet = 0; eyelet <= LACE_COUNT; eyelet += 1) {
      const s = lerp(LACE_START, 1, eyelet / LACE_COUNT);
      const normal = baseNormal(0.97, s, side);
      cord.push(skinPoint(endEdge(s) - 0.004, s, side).addScaledVector(normal, 0.012));
      const middle = Math.min(1, s + 0.5 * ((1 - LACE_START) / LACE_COUNT));
      cord.push(basePoint(1.002, middle, side).addScaledVector(normal, 0.03));
    }
    for (let index = 0; index + 1 < cord.length; index += 1)
      parts.add('canvas', rope([cord[index]!, cord[index + 1]!], 0.009, 3), PALETTE.linen);

    // Lacing between the ridge edge and the spine. By night it stands dark in front of the light.
    STRAPS.slice(0, -1).forEach((from, bay) => {
      const to = Math.min(STRAPS[bay + 1]!, LACED_EDGE);
      const count = 3;
      for (let eyelet = 0; eyelet < count; eyelet += 1) {
        const t = lerp(from, to, (eyelet + 1) / (count + 1));
        const low = skinPoint(t, 1 - ridgeScallop(t) - 0.004, side);
        for (const shift of [-0.5, 0.5]) {
          const above = spinePoint(t + (shift * (to - from)) / (count + 1));
          above.z = side * 0.05;
          above.y -= 0.05;
          parts.add('canvas', rope([low, above], 0.008, 3), PALETTE.linen);
        }
      }
    });
  }
}

/** Bags that arrived empty and were filled with the ground they lie on. They hold the house down. */
function ballastBag(
  middle: (along: number) => Vector3,
  outward: Vector3,
  size: { length: number; depth: number; height: number },
  seed: number,
): Vector3[][] {
  const rows: Vector3[][] = [];
  const rings = 11;
  const around = 12;
  for (let ring = 0; ring <= rings; ring += 1) {
    const u = ring / rings;
    const eased = u - (Math.sin(u * Math.PI * 2) / (Math.PI * 2)) * 0.6;
    const end = Math.abs(eased * 2 - 1);
    const fullness = Math.max(0.07, (1 - end ** 5) ** 0.5);
    const center = middle(eased);
    rows.push(
      Array.from({ length: around }, (_, step) => {
        const angle = (step / around) * Math.PI * 2;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const square = 0.82;
        const across = Math.sign(cos) * Math.abs(cos) ** square;
        const up = Math.sign(sin) * Math.abs(sin) ** square;
        // Loose fill slumps: the bag is widest low down and flat where it lies.
        const slump = 1 + 0.2 * Math.max(0, -sin) - 0.12 * Math.max(0, sin);
        const nearEnd = Math.exp(-(1 - end) / 0.14);
        const gather =
          fullness *
          (0.03 * nearEnd * Math.cos(angle * 6 + seed) +
            0.014 * Math.sin(angle * 2 + seed * 2.1 + eased * 5));
        const depth = (size.depth / 2) * lerp(0.4, 1, fullness) * across * slump + gather;
        const height = (size.height / 2) * (1 + up * fullness) + gather;
        const sag = 0.028 * Math.sin(eased * 6 + seed) * fullness;
        return center
          .clone()
          .addScaledVector(outward, depth)
          .add(new Vector3(0, Math.max(-0.02, height + sag - (1 - fullness) * 0.06 - 0.03), 0));
      }),
    );
  }
  return rows;
}

function addBallast(parts: PartBin, random: () => number): void {
  const paint =
    (tone: number) =>
    (position: Vector3, normal: Vector3): ReturnType<typeof blend> =>
      blend(
        shade(PALETTE.ballast, tone),
        PALETTE.canvasSoil,
        clamp01(0.75 - position.y * 1.5 + Math.max(0, normal.y) * 0.25),
      );
  const add = (from: Vector3, to: Vector3, outward: Vector3, height: number): void => {
    const rows = ballastBag(
      (u) => from.clone().lerp(to, u),
      outward,
      { length: from.distanceTo(to), depth: 0.52, height },
      random() * 9,
    );
    parts.add(
      'canvas',
      orientOutward(gridSurface(rows, { closed: true })),
      paint(0.94 + random() * 0.1),
    );
    // The filling seam runs along the top, and a cord closes each end.
    const ringSize = rows[0]!.length;
    const seamIndex = 3;
    parts.add(
      'canvas',
      rope(
        rows.slice(1, -1).map((row) => row[seamIndex % ringSize]!),
        0.009,
        3,
      ),
      shade(PALETTE.webbing, 1.15),
    );
    for (const index of [2, rows.length - 3])
      parts.add('canvas', rope(rows[index]!, 0.009, 3, true), PALETTE.rope);
  };
  for (const side of [1, -1] as const) {
    const stops = [0.012, 0.18, 0.37, 0.555, 0.74, 0.87, 0.985];
    stops.slice(0, -1).forEach((from, index) => {
      const to = stops[index + 1]!;
      const z = side * (HALF_WIDTH_METERS + 0.25);
      const gap = 0.006;
      add(
        new Vector3(shiftAlong(from + gap, 0.2), 0, z),
        new Vector3(shiftAlong(to - gap, 0.2), 0, z),
        new Vector3(0, 0, side),
        0.56 + (random() - 0.5) * 0.08,
      );
    });
  }
  // The sheltered end: three bags close the foot of the end wall.
  const endX = shiftAlong(0.9, 0.2) - 0.2;
  for (const [z0, z1] of [
    [-1.88, -0.66],
    [-0.62, 0.62],
    [0.66, 1.88],
  ] as const) {
    add(new Vector3(endX, 0, z0), new Vector3(endX, 0, z1), new Vector3(-1, 0, 0), 0.5);
  }
}

/** A clear cushion between the two flanks: the ridge is the skylight, and the lantern by night. */
export function createSkylight(surfaces: SurfaceKit, nightness: number): Mesh {
  const rows: Vector3[][] = [];
  const count = 72;
  const first = 0.006;
  const last = 0.905;
  const bayShare = (t: number): number => {
    const bay = Math.max(
      1,
      STRAPS.findIndex((strap) => t < strap),
    );
    return (t - STRAPS[bay - 1]!) / (STRAPS[bay]! - STRAPS[bay - 1]!);
  };
  for (let step = 0; step <= count; step += 1) {
    const t = lerp(first, last, step / count);
    const full = 0.72 + 0.28 * (1 - (2 * bayShare(t) - 1) ** 4);
    const y = ridgeHeight(t) - 0.35;
    // The roof is steeper at the tall end, so the cushion has to be narrower there.
    const half = lerp(0.42, 0.2, smoothstep(0.45, 0.85, t));
    rows.push(
      Array.from({ length: 13 }, (_, i) => {
        const angle = (i / 12) * Math.PI;
        const height = y + Math.sin(angle) * 0.26 * full;
        return new Vector3(shiftAlong(t, height), height, Math.cos(angle) * half);
      }),
    );
  }
  const bright = new Color(1, 0.44, 0.1);
  const deep = new Color(0.6, 0.14, 0.02);
  const mesh = createLitCloth(surfaces, rows, {
    name: 'skylight',
    // Pale film by day. By night the lamp behind it is all one sees, so it must not add sky blue.
    color: blend(PALETTE.linen, PALETTE.ballast, nightness),
    strength: lerp(0.04, 0.72, nightness),
    texels: [16, 256],
    glowAt: (u, v) => {
      const t = lerp(first, last, v);
      const b = bayShare(t);
      // Brightest over the table lamp, darker toward the straps and where the canvas covers it.
      const lamp = 0.34 + 0.66 * Math.exp(-(((t - 0.6) / 0.3) ** 2));
      const strap = 0.35 + 0.65 * (1 - Math.abs(2 * b - 1) ** 3);
      const crown = Math.sin(u * Math.PI);
      const light = lamp * strap * (0.45 + 0.55 * crown);
      return deep
        .clone()
        .lerp(bright, light)
        .multiplyScalar(0.25 + 0.75 * light);
    },
  });
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** A rolled storm blind over the window, tied with two bands. */
function addBlind(parts: PartBin): void {
  const { center, width, height } = WINDOW;
  const y = center.y + height / 2 + 0.25;
  const z = center.z + 0.11;
  const roll = clothRoll(new Vector3(center.x, y, z), width + 0.2, 0.116, [-0.66, 0.66]);
  parts.add('canvas', roll, PALETTE.ballast);
  for (const x of [-0.66, 0.66]) {
    const loop = Array.from({ length: 16 }, (_, i) => {
      const angle = (i / 16) * Math.PI * 2;
      return new Vector3(center.x + x, y + Math.cos(angle) * 0.106, z + Math.sin(angle) * 0.106);
    });
    const outward = loop.map((p) => new Vector3(0, p.y - y, p.z - z).normalize());
    loop.push(loop[0]!);
    outward.push(outward[0]!);
    parts.add('canvas', webbing(loop, outward, 0.05, 0.008), PALETTE.webbing);
    const tail = [
      new Vector3(center.x + x, y - 0.06, z + 0.1),
      new Vector3(center.x + x + 0.01, y - 0.12, z + 0.108),
      new Vector3(center.x + x - 0.005, y - 0.19, z + 0.1),
    ];
    parts.add(
      'canvas',
      webbing(
        tail,
        tail.map(() => new Vector3(0, 0, 1)),
        0.03,
        0.006,
      ),
      PALETTE.webbing,
    );
  }
}

export function addCanvas(parts: PartBin, random: () => number): void {
  addFlank(parts, 1, 14.5);
  addFlank(parts, -1, 10);
  addStraps(parts);
  addHems(parts);
  addBallast(parts, random);
  addPatches(parts);
  addBlind(parts);
}
