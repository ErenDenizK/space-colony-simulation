import {
  type BufferGeometry,
  Color,
  CustomBlending,
  type Mesh,
  MeshBasicMaterial,
  OneFactor,
  SrcColorFactor,
  Vector3,
  ZeroFactor,
} from 'three';
import type { Footing } from '../contract';
import { blend, PALETTE, shade } from './palette';
import {
  button,
  gridSurface,
  orientOutward,
  type PartBin,
  rope,
  smoothstep,
  softBox,
  turned,
} from './shapes';
import { deltaRing, type StrapRing } from './soft-strap';

/** Height of the ground at a place, for objects that stand on a bank. */
export type GroundAt = (x: number, z: number) => number;
const LEVEL: GroundAt = () => 0;

/** The outline of a round plate on the ground. */
export function circleLoop(at: Vector3, radius: number, steps = 56): Vector3[] {
  return Array.from({ length: steps }, (_, i) => {
    const angle = (i / steps) * Math.PI * 2;
    return new Vector3(at.x + Math.cos(angle) * radius, 0, at.z + Math.sin(angle) * radius);
  });
}

/** The outline of a rectangular plate or box on the ground, with round corners. */
export function boxLoop(
  at: Vector3,
  width: number,
  depth: number,
  corner = 0.03,
  turnRadians = 0,
): Vector3[] {
  const [cos, sin] = [Math.cos(turnRadians), Math.sin(turnRadians)];
  const [w, d] = [width / 2 - corner, depth / 2 - corner];
  return [
    [w, d],
    [-w, d],
    [-w, -d],
    [w, -d],
  ].flatMap(([x, z], quarter) =>
    Array.from({ length: 7 }, (_, i) => {
      const angle = ((quarter + i / 6) * Math.PI) / 2;
      const [px, pz] = [x! + Math.cos(angle) * corner, z! + Math.sin(angle) * corner];
      return new Vector3(at.x + px * cos + pz * sin, 0, at.z - px * sin + pz * cos);
    }),
  );
}

/** Evenly spaced points on a closed outline, each with the direction that leads away from it. */
function stationsOf(
  outline: readonly Vector3[],
  detail = 1,
): { at: Vector3; out: Vector3; share: number }[] {
  const count = outline.length;
  const lengths = [0];
  const area = outline.reduce((sum, a, i) => {
    const b = outline[(i + 1) % count]!;
    return sum + a.x * b.z - b.x * a.z;
  }, 0);
  // Always the same way round, because the ground is only drawn from above.
  const loop = area < 0 ? [...outline].reverse() : outline;
  for (let i = 0; i < count; i += 1) {
    const [a, b] = [loop[i]!, loop[(i + 1) % count]!];
    lengths.push(lengths[i]! + Math.hypot(b.x - a.x, b.z - a.z));
  }
  const total = lengths[count]!;
  const steps = Math.round(detail * Math.min(130, Math.max(60, Math.ceil(total / 0.045))));
  let segment = 0;
  const points = Array.from({ length: steps }, (_, step) => {
    const wanted = (step / steps) * total;
    while (lengths[segment + 1]! < wanted) segment += 1;
    const share = (wanted - lengths[segment]!) / (lengths[segment + 1]! - lengths[segment]!);
    return loop[segment]!.clone().lerp(loop[(segment + 1) % count]!, share);
  });
  return points.map((at, step) => {
    // Two neighbors on each side, so that a rough outline does not fold the ground around it.
    const before = points[(step + steps - 2) % steps]!;
    const after = points[(step + 2) % steps]!;
    const out = new Vector3(after.z - before.z, 0, before.x - after.x).normalize();
    return { at, out, share: step / steps };
  });
}

/** Shade of a contact film: slightly warm, never fully black. */
const filmColor = (strength: number): Color => {
  const dark = Math.min(1, strength);
  return new Color(1 - dark * 0.9, 1 - dark * 0.95, 1 - dark);
};

/** The material of contact films. It multiplies what lies below, so it fits soil, ice, and decks. */
export function createContactMaterial(): MeshBasicMaterial {
  return new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
    blending: CustomBlending,
    blendSrc: ZeroFactor,
    blendDst: SrcColorFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

/** All contact films of an object as one mesh. Add it to the root once, after all parts. */
export function contactMesh(parts: PartBin, group = 'contact'): Mesh {
  const mesh = parts.mesh(group, createContactMaterial(), false);
  // Before glass, which one looks through.
  mesh.renderOrder = -1;
  return mesh;
}

/** A soft dark film around and under any footprint: what a wide sky cannot reach. */
export function contactShade(
  parts: PartBin,
  loop: readonly Vector3[],
  options: {
    /** How far the shade runs out, in meters. Take about half the height of the gap or the part. */
    reachMeters?: number;
    /** 0 is clear, 1 is black. */
    strength?: number;
    groundAt?: GroundAt;
    liftMeters?: number;
    /** Share of the usual triangles. */
    detail?: number;
    /** Steps from dark to clear. Three are enough for a film a hand wide that repeats many times. */
    steps?: number;
    group?: string;
  } = {},
): void {
  const {
    steps = 7,
    reachMeters = 0.12,
    strength = 0.55,
    groundAt = LEVEL,
    liftMeters = 0.003,
    detail = 1,
    group = 'contact',
  } = options;
  const stations = stationsOf(loop, detail);
  const middle = stations
    .reduce((sum, { at }) => sum.add(at), new Vector3())
    .divideScalar(stations.length);
  const strengths: number[] = [];
  const rows = Array.from({ length: steps + 2 }, (_, ring) => {
    const u = Math.max(0, (ring - 1) / steps);
    return stations.map(({ at, out }) => {
      const point = ring === 0 ? middle.clone() : at.clone().addScaledVector(out, u * reachMeters);
      strengths.push(strength * (1 - u) ** 2);
      return point.setY(groundAt(point.x, point.z) + liftMeters);
    });
  });
  parts.add(group, gridSurface(rows, { closed: true }), (_p, _n, index) =>
    filmColor(strengths[index]!),
  );
}

/** Repeatable slow unevenness of loose ground, in about [-1, 1]. `size` is its scale in meters. */
const uneven = (x: number, z: number, size: number, seed: number): number => {
  const [a, b] = [x / size, z / size];
  return (
    0.5 * Math.sin(a * 3.1 + b * 1.7 + seed * 2.3) +
    0.35 * Math.sin(b * 4.3 - a * 1.9 + seed * 5.1) +
    0.2 * Math.sin(a * 6.1 + b * 5.3 + seed * 1.7)
  );
};

/**
 * Soil (or crushed ice) that lies against the edge of whatever stands in it, in the terrain's own
 * material. It covers the edge of a plate, so the plate is bedded and does not lie on top.
 */
export function soilLip(
  parts: PartBin,
  footing: Footing,
  loop: readonly Vector3[],
  options: {
    /** Height of the lip above the ground, in meters. Keep it above the top of a plate. */
    heightMeters?: number;
    /** How far it runs out, in meters. */
    reachMeters?: number;
    /** How far it lies over the edge, in meters. */
    overlapMeters?: number;
    /** Height of its thin inner edge, just below the surface it lies on, in meters. */
    innerMeters?: number;
    /** Darkening along the line of contact, 0 to 1. Above 1 the dark line grows wider. */
    shade?: number;
    /** Share of the usual triangles, for a small lip that repeats many times. */
    detail?: number;
    seed?: number;
    groundAt?: GroundAt;
    group?: string;
    contactGroup?: string;
  } = {},
): void {
  if (footing === 'deck') return;
  const {
    heightMeters = 0.026,
    reachMeters = 0.26,
    overlapMeters = 0.045,
    innerMeters = heightMeters * 0.4,
    shade: dark = 0.5,
    detail = 1,
    seed = 1,
    groundAt = LEVEL,
    group = 'ground',
    contactGroup = 'contact',
  } = options;
  const stations = stationsOf(loop, detail);
  const steps = [-1, -0.7, -0.4, -0.15, 0.05, 0.12, 0.22, 0.34, 0.48, 0.64, 0.82, 1];
  const rows = steps.map((u) =>
    stations.map(({ at, out }) => {
      const reach = reachMeters * (1 + 0.26 * uneven(at.x, at.z, 0.36, seed));
      const inward = overlapMeters * (1 + 0.42 * uneven(at.x, at.z, 0.2, seed + 3));
      const point = at.clone().addScaledVector(out, u < 0 ? u * inward : u * reach);
      const base = groundAt(point.x, point.z);
      const top = heightMeters * (1 + 0.22 * uneven(at.x, at.z, 0.5, seed + 7));
      // Thin over the edge, highest just outside it, then a long fall to the plain.
      if (u < 0)
        return point.setY(base + innerMeters + (top - innerMeters) * smoothstep(-1.1, 0.1, u));
      const fall = ((1 - smoothstep(-0.25, 1, u)) / 0.896) ** 1.35;
      const lump = 0.14 * uneven(point.x, point.z, 0.22, seed + 5) * u * (1 - u) ** 2 * 6;
      return point.setY(base + top * (fall + lump) - smoothstep(0.85, 1, u) * 0.006);
    }),
  );
  const geometry = gridSurface(rows, { closed: true });
  const normals = geometry.getAttribute('normal');
  const normal = new Vector3();
  for (let index = 0; index < normals.count; index += 1) {
    const u = steps[Math.floor(index / stations.length)]!;
    normal.fromBufferAttribute(normals, index);
    if (normal.y < 0) normal.negate();
    // At its rim it takes the normal of the ground, so that light crosses without a step.
    const { x, z } = rows[Math.floor(index / stations.length)]![index % stations.length]!;
    const e = 0.04;
    const level = new Vector3(
      groundAt(x - e, z) - groundAt(x + e, z),
      2 * e,
      groundAt(x, z - e) - groundAt(x, z + e),
    ).normalize();
    normal.lerp(level, smoothstep(0.2, 0.8, u)).normalize();
    normals.setXYZ(index, normal.x, normal.y, normal.z);
  }
  parts.add(group, geometry, PALETTE.linen);
  if (dark <= 0) return;
  // Every second row is enough for a film without relief of its own.
  const film = [0, 2, 4, 6, 8, 9]
    .map((ring) => rows[ring]!)
    .map((row) => row.map((p) => p.clone().setY(p.y + 0.002)));
  const strengthAt = [1, 0.6, 0.38, 0.22, 0.06, 0];
  parts.add(contactGroup, gridSurface(film, { closed: true }), (_p, _n, index) =>
    filmColor(dark * strengthAt[Math.floor(index / stations.length)]!),
  );
}

/** A hexagon for a wrench, with crisp faces. */
function hexagon(
  outline: readonly (readonly [number, number])[],
  center: [number, number, number],
): BufferGeometry {
  const geometry = turned(outline, center, 6).toNonIndexed();
  geometry.computeVertexNormals();
  return geometry;
}

export interface AnchorOptions {
  /** Where it goes into the ground. */
  at: Vector3;
  /** Direction in which the strap or stay pulls, away from the ground. */
  pull?: Vector3;
  /** Direction across the strap. */
  across?: Vector3;
  strapWidth?: number;
  plateRadius?: number;
  /** Share of the usual triangles in the soil around it, where many stand in a row. */
  detail?: number;
  seed?: number;
  groundAt?: GroundAt;
  group?: string;
  groundGroup?: string;
  contactGroup?: string;
}

/**
 * What a strap is tied to: a screw pile with a bedded plate on soil, an ice screw on ice, a flush
 * lashing ring on a deck. Returns the bar for `strap` or `stay`.
 */
export function groundAnchor(parts: PartBin, footing: Footing, options: AnchorOptions): StrapRing {
  const {
    at,
    pull = new Vector3(0, 1, 0),
    across = new Vector3(1, 0, 0),
    strapWidth = 0.07,
    plateRadius = 0.15,
    detail = 1,
    seed = at.x * 3.1 + at.z,
    groundAt = LEVEL,
    group = 'fittings',
    groundGroup = 'ground',
    contactGroup = 'contact',
  } = options;
  const y = groundAt(at.x, at.z);
  const center: [number, number, number] = [at.x, y, at.z];
  const spot = (dy: number): Vector3 => new Vector3(at.x, y + dy, at.z);
  const lug = (height: number): void => {
    // A flat lug, square to the bar that hangs in it.
    const turn = Math.atan2(-across.z, across.x);
    parts.add(
      group,
      softBox([0.017, 0.056, 0.046], [at.x, y + height, at.z], 0.0088, [0, turn, 0], 2),
      PALETTE.fitting,
    );
  };
  const link = (height: number): StrapRing =>
    deltaRing(parts, { foot: spot(height), pull, across, strapWidth, group, detail });
  if (footing === 'deck') {
    parts.add(
      group,
      turned(
        [
          [0.092, -0.004],
          [0.092, 0.003],
          [0.086, 0.008],
          [0.062, 0.008],
          [0.056, 0.004],
        ],
        center,
        Math.round(56 * detail),
      ),
      PALETTE.steel,
    );
    // The dark pan in which the ring lies down when nothing is tied to it.
    parts.add(
      group,
      turned(
        [
          [0.056, 0.003],
          [0.05, 0.0045],
        ],
        center,
        Math.round(48 * detail),
      ),
      PALETTE.rubber,
    );
    for (let i = 0; i < 4; i += 1) {
      const angle = ((i + 0.5) / 4) * Math.PI * 2;
      const bolt = spot(0.007).add(
        new Vector3(Math.cos(angle) * 0.074, 0, Math.sin(angle) * 0.074),
      );
      parts.add(
        group,
        button(bolt, new Vector3(0, 1, 0), 0.0075, 0.004, Math.max(6, Math.round(12 * detail))),
        PALETTE.fitting,
      );
    }
    contactShade(parts, circleLoop(at, 0.092), {
      reachMeters: 0.035,
      strength: 0.4,
      detail,
      group: contactGroup,
      groundAt,
    });
    lug(0.018);
    return link(0.03);
  }
  if (footing === 'ice') {
    // A hollow screw: its thread runs out just above the ice, and a hexagon takes the wrench.
    parts.add(
      group,
      turned(
        [
          [0.021, -0.03],
          [0.021, 0.078],
          [0.034, 0.08],
          [0.034, 0.086],
        ],
        center,
        32,
      ),
      PALETTE.steel,
    );
    parts.add(
      group,
      hexagon(
        [
          [0.03, 0.086],
          [0.031, 0.089],
          [0.031, 0.108],
          [0.027, 0.112],
        ],
        center,
      ),
      PALETTE.fitting,
    );
    const thread = Array.from({ length: 81 }, (_, i) => {
      const angle = (i / 20) * Math.PI * 2;
      const r = 0.0225 - 0.004 * smoothstep(70, 80, i);
      return new Vector3(
        at.x + Math.cos(angle) * r,
        y - 0.012 + i * 0.00095,
        at.z + Math.sin(angle) * r,
      );
    });
    parts.add(group, rope(thread, 0.0036, 6), PALETTE.steel);
    soilLip(parts, footing, circleLoop(at, 0.024, 40), {
      heightMeters: 0.02,
      reachMeters: 0.13,
      overlapMeters: 0.004,
      shade: 0.45,
      detail,
      seed,
      groundAt,
      group: groundGroup,
      contactGroup,
    });
    lug(0.125);
    return link(0.137);
  }
  const r = plateRadius;
  parts.add(
    group,
    turned(
      [
        [r, -0.03],
        [r, 0.008],
        [r - 0.01, 0.014],
        [0.062, 0.026],
        [0.056, 0.03],
        [0.04, 0.034],
      ],
      center,
      Math.max(28, Math.round(64 * detail)),
    ),
    PALETTE.fitting,
  );
  // The hexagon by which it was screwed in.
  parts.add(
    group,
    hexagon(
      [
        [0.037, 0.03],
        [0.037, 0.068],
        [0.032, 0.073],
      ],
      center,
    ),
    PALETTE.fitting,
  );
  soilLip(parts, footing, circleLoop(at, r), {
    heightMeters: 0.024,
    reachMeters: 0.26,
    overlapMeters: 0.05,
    innerMeters: 0.014,
    shade: 0.4,
    detail,
    seed,
    groundAt,
    group: groundGroup,
    contactGroup,
  });
  lug(0.088);
  return link(0.1);
}

/** Where the seam of a bag runs: up on its front, in the angle used by `ballastBag`. */
const SEAM = 0.62;
/** How high the soil leans on a bag. */
const COLLAR_METERS = 0.085;
const FROST = new Color(0xe6eef2);

/**
 * A bag that arrived empty and was filled with the ground it lies on: loose soil, or crushed ice
 * under frost. A deck carries no ballast, so there it adds nothing.
 */
export function ballastBag(
  parts: PartBin,
  footing: Footing,
  options: {
    /** The two ends of the bag, on the ground. */
    from: Vector3;
    to: Vector3;
    /** The side that shows, where the piping runs. */
    outward: Vector3;
    depthMeters?: number;
    heightMeters?: number;
    /** Places along the bag, 0 to 1, where a strap presses into it from above. */
    presses?: readonly number[];
    pressMeters?: number;
    /** Leave the collar out where a bank already covers the foot. */
    collar?: boolean;
    /** How far the collar runs out. Shorten it where anchors or a bank follow at once. */
    collarReachMeters?: number;
    /** Height of a bank that has partly buried the bag. The collar then lies on the bank. */
    groundAt?: GroundAt;
    /** Share of the usual triangles. 0.7 still shows no segments at an arm's length. */
    detail?: number;
    tone?: number;
    seed?: number;
    group?: string;
    groundGroup?: string;
    contactGroup?: string;
  },
): void {
  if (footing === 'deck') return;
  const {
    from,
    to,
    outward,
    depthMeters: depth = 0.54,
    heightMeters: height = 0.56,
    presses = [],
    pressMeters = 0.05,
    collar = true,
    collarReachMeters = 0.42,
    groundAt = LEVEL,
    detail = 1,
    tone = 1,
    seed = 1,
    group = 'canvas',
    groundGroup = 'ground',
    contactGroup = 'contact',
  } = options;
  const icy = footing === 'ice';
  const length = from.distanceTo(to);
  const aside = new Vector3(from.z - to.z, 0, to.x - from.x).normalize();
  if (aside.dot(outward) < 0) aside.negate();
  const middle = height * 0.4;
  /** `u` runs along the bag; the angle turns from the front (0) over the top to the back (PI). */
  const at = (u: number, angle: number): Vector3 => {
    const end = Math.abs(u * 2 - 1);
    const plan = Math.max(0, 1 - end ** 3.2) ** (1 / 2.4);
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const [across, up] = [
      Math.sign(cos) * Math.abs(cos) ** 0.82,
      Math.sign(sin) * Math.abs(sin) ** 0.86,
    ];
    const along = u * length;
    const fromEnd = Math.min(along, length - along);
    let out = (depth / 2) * plan * across * (1 - 0.1 * Math.max(0, sin));
    let y = middle + (up > 0 ? (height - middle) * plan ** 0.8 : middle * 1.3 * plan ** 0.7) * up;
    // Loose fill settles into slow swells. Crushed ice stays lumpy.
    y += 0.014 * Math.sin(along * 5.2 + seed * 3) * Math.max(0, sin) * plan;
    out += 0.01 * Math.sin(along * 4.1 + seed) * across * plan;
    if (icy) {
      const round = (angle * depth) / 2;
      const lump =
        Math.sin(along * 34 + round * 13 + seed) * Math.sin(round * 31 - along * 11) +
        0.6 * Math.sin(along * 19 - round * 47 + seed * 2);
      out += 0.0065 * lump * cos * plan;
      y += 0.0065 * lump * Math.max(0, sin) * plan;
    }
    // Cloth gathers where the ends are sewn shut.
    const gather =
      0.012 *
      plan *
      Math.exp(-fromEnd / 0.1) *
      Math.sin(angle * 9 + seed + Math.sin(angle * 2) * 1.4);
    out += gather * cos;
    y += gather * Math.max(0, sin);
    for (const press of presses) {
      const beside = Math.abs(along - press * length);
      const dent = Math.exp(-((beside / 0.07) ** 2)) * pressMeters;
      const fold =
        0.011 *
        Math.exp(-beside / 0.1) *
        smoothstep(0.03, 0.07, beside) *
        Math.sin(angle * 12 + Math.sin(angle * 5 + seed) * 1.2);
      y -= (dent - fold) * Math.max(0, sin);
      out -= (dent * 0.8 - fold) * Math.max(0, cos) * Math.max(0, 0.4 + sin);
    }
    // The sewn edge pulls short puckers into the cloth.
    const seam = Math.exp(-Math.abs(angle - SEAM) / 0.24);
    out += 0.005 * seam * Math.sin(along * 52 + seed) * plan;
    return from
      .clone()
      .lerp(to, u)
      .addScaledVector(aside, out)
      .add(new Vector3(0, Math.max(-0.035, y), 0));
  };
  const rings = Math.max(Math.round(30 * detail), Math.ceil((length * detail) / 0.045));
  const around = Math.round(32 * detail);
  // Close together at the ends, where the outline turns, and where a strap presses.
  const stations = [
    ...Array.from({ length: rings + 1 }, (_, i) => {
      const e = 2 * (i / rings) - 1;
      return 0.5 + 0.5 * Math.sign(e) * (1 - (1 - Math.abs(e)) ** 1.9);
    }).filter((u) => presses.every((press) => Math.abs(u - press) * length > 0.2)),
    ...presses.flatMap((press) =>
      Array.from({ length: 17 }, (_, i) => press + ((i / 8 - 1) * 0.2) / length),
    ),
  ].sort((a, b) => a - b);
  const rows = stations.map((u) =>
    Array.from({ length: around }, (_, step) => at(u, (step / around) * Math.PI * 2)),
  );
  const cloth = shade(PALETTE.ballast, tone);
  parts.add(group, orientOutward(gridSurface(rows, { closed: true })), (position, normal) => {
    const low = 1 - smoothstep(0, height * 0.75, position.y);
    const contact =
      1 -
      0.3 *
        (1 -
          smoothstep(
            COLLAR_METERS * 0.7,
            COLLAR_METERS + 0.07,
            position.y - groundAt(position.x, position.z),
          )) **
          1.6;
    const color = icy
      ? blend(cloth, FROST, Math.min(0.85, 0.22 + 0.7 * Math.max(0, normal.y) ** 1.5 + low * 0.35))
      : blend(cloth, PALETTE.canvasSoil, Math.min(1, low * 0.6 + Math.max(0, normal.y) * 0.22));
    return color.multiplyScalar(contact);
  });
  // Two sheets make a bag. A cord in their seam sinks halfway into the cloth.
  const cord = stations.map((u) => at(u, SEAM));
  parts.add(group, rope(cord, 0.0095, 8), shade(PALETTE.webbing, icy ? 1.35 : 1.1));
  if (!collar) return;
  /** Where the cloth goes into the soil, or nothing where the end of the bag stays above it. */
  const foot = (u: number, back: boolean): Vector3 | null => {
    const down = (share: number): Vector3 => at(u, back ? Math.PI + share * 1.5 : -share * 1.5);
    let [above, below] = [0, 1];
    const isFree = ({ x, y, z }: Vector3): boolean => y > groundAt(x, z) + COLLAR_METERS;
    if (isFree(down(below))) return null;
    for (let step = 0; step < 14; step += 1) {
      const half = (above + below) / 2;
      if (isFree(down(half))) above = half;
      else below = half;
    }
    return down(below).setY(0);
  };
  const line = (back: boolean): Vector3[] =>
    stations.map((u) => foot(u, back)).filter((point) => point !== null);
  soilLip(parts, footing, [...line(false), ...line(true).reverse()], {
    heightMeters: COLLAR_METERS,
    reachMeters: collarReachMeters,
    overlapMeters: 0.05,
    innerMeters: COLLAR_METERS * 0.8,
    shade: 0.62,
    detail,
    seed,
    groundAt,
    group: groundGroup,
    contactGroup,
  });
}
