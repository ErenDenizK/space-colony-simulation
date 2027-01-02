import { CatmullRomCurve3, QuadraticBezierCurve3, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { pressureGauge } from '../../kit/hard-parts';
import { hexagon } from '../../kit/hard-space';
import { blend, PALETTE, shade, wornEdges } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, rod, rope, softBox, turned } from '../../kit/shapes';
import { thinTube, v } from '../../../../buildings/power-kit/plain';
import { CRATE, HOT_FROM, HOT_TO, WELL } from './form';
import { block } from './ground';

const UP = v(0, 1, 0);

/** A round flange with bolts, facing along `out`. */
export function flange(parts: PartBin, at: Vector3, out: Vector3, radius: number, bolts = 8): void {
  const from = at.clone().addScaledVector(out, -0.045);
  parts.add(
    'hard',
    rod(from, at.clone().addScaledVector(out, -0.004), radius, 28),
    PALETTE.fitting,
  );
  parts.add(
    'hard',
    rod(at.clone().addScaledVector(out, 0.004), at.clone().addScaledVector(out, 0.045), radius, 28),
    PALETTE.shellDark,
  );
  const a = (Math.abs(out.y) > 0.8 ? v(1, 0, 0) : UP).clone().cross(out).normalize();
  const b = out.clone().cross(a);
  for (let i = 0; i < bolts; i += 1) {
    const angle = ((i + 0.5) / bolts) * Math.PI * 2;
    const spot = at
      .clone()
      .addScaledVector(a, Math.cos(angle) * radius * 0.82)
      .addScaledVector(b, Math.sin(angle) * radius * 0.82)
      .addScaledVector(out, 0.043);
    parts.add('fittings', hexagon(spot, out, 0.024, 0.022), PALETTE.steel);
  }
}

/** Where two lengths of a line meet: both rings as one, seen from far more often than from near. */
function joint(parts: PartBin, at: Vector3, out: Vector3, radius: number): void {
  const half = out.clone().multiplyScalar(0.05);
  parts.add('hard', rod(at.clone().sub(half), at.clone().add(half), radius, 14), PALETTE.fitting);
  const a = (Math.abs(out.y) > 0.8 ? v(1, 0, 0) : UP).clone().cross(out).normalize();
  const b = out.clone().cross(a);
  for (let i = 0; i < 5; i += 1) {
    const angle = ((i + 0.5) / 5) * Math.PI * 2;
    const spot = at
      .clone()
      .addScaledVector(a, Math.cos(angle) * radius * 0.84)
      .addScaledVector(b, Math.sin(angle) * radius * 0.84)
      .addScaledVector(out, -0.075);
    parts.add(
      'fittings',
      rod(spot, spot.clone().addScaledVector(out, 0.15), 0.03, 4),
      PALETTE.steel,
    );
  }
}

/** A wheel on a stem, for two hands. */
export function handWheel(
  parts: PartBin,
  at: Vector3,
  out: Vector3,
  radius: number,
  group?: string,
): void {
  const hub = at.clone().addScaledVector(out, 0.2);
  parts.add(
    group ?? 'fittings',
    rod(at, hub.clone().addScaledVector(out, 0.03), 0.026, 10),
    PALETTE.steel,
  );
  const a = (Math.abs(out.y) > 0.8 ? v(1, 0, 0) : UP).clone().cross(out).normalize();
  const b = out.clone().cross(a);
  const on = (angle: number, r: number): Vector3 =>
    hub
      .clone()
      .addScaledVector(a, Math.cos(angle) * r)
      .addScaledVector(b, Math.sin(angle) * r);
  parts.add(
    group ?? 'hard',
    rope(
      Array.from({ length: 28 }, (_, i) => on((i / 28) * Math.PI * 2, radius)),
      0.021,
      8,
      true,
    ),
    PALETTE.accent,
  );
  for (let i = 0; i < 4; i += 1)
    parts.add(
      group ?? 'hard',
      rod(hub, on((i / 4) * Math.PI * 2 + 0.4, radius), 0.013, 7),
      PALETTE.fitting,
    );
}

/** What closes the well: flange on flange, two valves, and a way out to the side. */
export function addWellHead(parts: PartBin, footing: Footing): void {
  const { x, z } = WELL;
  block(parts, footing, [x, z], [1.7, 1.7], 0.11);
  parts.add(
    'hard',
    turned(
      [
        [0.46, 0.08],
        [0.46, 0.18],
        [0.32, 0.2],
        [0.32, 0.5],
        [0.24, 0.6],
        [0.24, 1.9],
        [0.19, 1.98],
      ],
      [x, 0, z],
      30,
    ),
    PALETTE.shell,
  );
  for (const y of [0.5, 0.82, 1.14, 1.72]) flange(parts, v(x, y, z), UP, 0.37, 10);
  for (const y of [0.98]) {
    parts.add(
      'hard',
      softBox([0.58, 0.26, 0.58], [x, y, z], 0.05, [0, 0, 0], 2),
      wornEdges(PALETTE.shell),
    );
    handWheel(parts, v(x, y, z + 0.28), v(0, 0, 1), 0.23);
  }
  // The cross: up to the closed end, right to the turbine, left to a small valve for samples.
  parts.add(
    'hard',
    softBox([0.56, 0.44, 0.52], [x, 1.42, z], 0.06, [0, 0, 0], 2),
    wornEdges(PALETTE.shell),
  );
  parts.add('hard', rod(v(x + 0.2, 1.42, z), v(HOT_FROM.x, 1.42, z), 0.2, 24), PALETTE.shell);
  parts.add('hard', rod(v(x - 0.2, 1.42, z), v(x - 0.56, 1.42, z), 0.1, 18), PALETTE.shell);
  flange(parts, v(x - 0.5, 1.42, z), v(-1, 0, 0), 0.2, 6);
  handWheel(parts, v(x - 0.55, 1.42, z), v(-1, 0, 0), 0.15);
  flange(parts, v(HOT_FROM.x - 0.02, 1.42, z), v(1, 0, 0), 0.36, 10);
  handWheel(parts, v(x, 1.96, z), UP, 0.25);
  pressureGauge(parts, {
    at: { position: [x, 1.46, z + 0.27] },
    radius: 0.1,
    reading: 0.68,
  });
}

/**
 * A pipe in a quilted coat, tied every half meter. It swells between the straps like everything
 * soft here, and leaves its flanges bare.
 */
function laggedPipe(
  parts: PartBin,
  path: readonly Vector3[],
  options: { radius: number; pitch: number; color: typeof PALETTE.canvas; group?: string },
): (share: number) => { point: Vector3; along: Vector3 } {
  const { radius, pitch, color, group = 'canvas' } = options;
  const curve = new CatmullRomCurve3([...path], false, 'centripetal');
  curve.arcLengthDivisions = 400;
  const length = curve.getLength();
  const bays = Math.round(length / pitch);
  const around = 12;
  const inBay = [0, 0.07, 0.17, 0.36, 0.64, 0.83, 0.93];
  const shares = [
    ...Array.from({ length: bays }, (_, i) => inBay.map((f) => (i + f) / bays)).flat(),
    1,
  ];
  const at = (share: number): { point: Vector3; along: Vector3 } => ({
    point: curve.getPointAt(Math.min(1, Math.max(0, share))),
    along: curve.getTangentAt(Math.min(1, Math.max(0, share))),
  });
  const ring = (share: number, r: number): Vector3[] => {
    const { point, along } = at(share);
    const a = v(0, 0, 1).addScaledVector(along, -along.z).normalize();
    const b = along.clone().cross(a);
    return Array.from({ length: around }, (_, k) => {
      const angle = (k / around) * Math.PI * 2;
      const fold = 1 + 0.018 * Math.sin(angle * 3 + share * 60);
      return point
        .clone()
        .addScaledVector(a, Math.cos(angle) * r * fold)
        .addScaledVector(b, Math.sin(angle) * r * fold);
    });
  };
  const swell = (share: number): number => {
    const f = (share * bays) % 1;
    const d = Math.min(1, (Math.min(f, 1 - f) - 0.06 > 0 ? Math.min(f, 1 - f) - 0.06 : 0) / 0.32);
    return Math.sqrt(1 - (1 - d) ** 2);
  };
  parts.add(
    group,
    gridSurface(
      shares.map((share) => ring(share, radius + 0.036 * swell(share))),
      { closed: true },
    ),
    (_p, _n, index) => shade(color, 0.86 + 0.14 * swell(shares[Math.floor(index / around)]!)),
  );
  for (let i = 0; i <= bays; i += 1) {
    const share = i / bays;
    const half = 0.035 / length;
    parts.add(
      group,
      gridSurface(
        [
          [-half, -0.004],
          [-half, 0.014],
          [half, 0.014],
          [half, -0.004],
        ].map(([d, lift]) => ring(share + d!, radius + lift!)),
        { closed: true },
      ),
      PALETTE.webbing,
    );
  }
  return at;
}

/** The coat of a hot pipe: cloth that years of steam and dust have toned down. */
const COAT = blend(PALETTE.canvas, PALETTE.canvasSoil, 0.5);

/** A straight length in its coat. Bands hold the coat, and it hangs a little full below. */
function coated(parts: PartBin, from: Vector3, to: Vector3, radius: number): void {
  const along = to.clone().sub(from);
  const length = along.length();
  along.normalize();
  const a = (Math.abs(along.y) > 0.8 ? v(0, 0, 1) : UP).clone();
  const b = along.clone().cross(a);
  const around = 12;
  const bays = Math.max(1, Math.round(length / 0.52));
  const ring = (at: number, r: number, full = 0): Vector3[] =>
    Array.from({ length: around }, (_, k) => {
      const angle = (k / around) * Math.PI * 2;
      const wrinkle = 1 + 0.02 * Math.sin(angle * 5 + at * 9);
      const point = from
        .clone()
        .addScaledVector(along, at)
        .addScaledVector(a, Math.cos(angle) * r * wrinkle)
        .addScaledVector(b, Math.sin(angle) * r * wrinkle);
      point.y -= full * (1 - Math.abs(along.y)) * Math.max(0, -Math.cos(angle));
      return point;
    });
  const inBay = [0, 0.1, 0.32, 0.68, 0.9];
  const shares = [
    ...Array.from({ length: bays }, (_, i) => inBay.map((f) => (i + f) / bays)).flat(),
    1,
  ];
  const swell = (index: number): number => [0, 0.72, 1, 1, 0.72][index % 5]!;
  parts.add(
    'canvas',
    gridSurface(
      shares.map((share, i) => ring(share * length, radius + 0.016 * swell(i), 0.035 * swell(i))),
      { closed: true },
    ),
    (_p, normal, index) =>
      shade(COAT, (0.74 + 0.26 * swell(Math.floor(index / around))) * (0.92 + 0.1 * normal.y)),
  );
  for (let i = 0; i <= bays; i += 1) {
    const at = lerp(0.05, length - 0.05, i / bays);
    parts.add(
      'canvas',
      gridSurface(
        [
          [-0.035, -0.01],
          [-0.03, 0.02],
          [0.03, 0.02],
          [0.035, -0.01],
        ].map(([d, lift]) => ring(at + d!, radius + lift!)),
        { closed: true },
      ),
      shade(PALETTE.webbing, 0.62),
    );
  }
}

/**
 * A hot pipe as fitters lay one: straight lengths in coats, and bare iron bends bolted between them.
 * `corners` are the points at which the line turns.
 */
export function pipeRun(
  parts: PartBin,
  corners: readonly Vector3[],
  radius: number,
  bend = 0.4,
): void {
  const bare = radius * 0.86;
  const last = corners.length - 1;
  corners.forEach((corner, i) => {
    if (i === last) return;
    const next = corners[i + 1]!;
    const along = next.clone().sub(corner).normalize();
    const from = corner.clone().addScaledVector(along, i === 0 ? 0 : bend);
    const to = next.clone().addScaledVector(along, i + 1 === last ? 0 : -bend);
    coated(parts, from, to, radius);
    if (i + 1 === last) return;
    const on = corners[i + 2]!.clone().sub(next).normalize();
    const out = next.clone().addScaledVector(on, bend);
    parts.add(
      'hard',
      thinTube(new QuadraticBezierCurve3(to, next, out).getPoints(6), bare, 12),
      PALETTE.shell,
    );
    joint(parts, to, along, radius * 1.5);
    joint(parts, out, on, radius * 1.5);
  });
}

/** A trestle that carries a pipe: two legs on deep blocks, a tie, and a clamp over the pipe. */
export function trestle(
  parts: PartBin,
  footing: Footing,
  pipe: Vector3,
  radius: number,
  spread = 0.62,
): void {
  const { x, y, z } = pipe;
  const top = y - radius - 0.1;
  for (const side of [-1, 1]) {
    const foot = z + side * spread;
    block(parts, footing, [x, foot], [0.36, 0.36], 0.1);
    parts.add('hard', rod(v(x, 0.1, foot), v(x, 0.15, foot), 0.11, 8), PALETTE.fitting);
    parts.add(
      'hard',
      thinTube([v(x, 0.1, foot), v(x, top, z + side * 0.13)], 0.048, 8),
      PALETTE.shellDark,
    );
  }
  const tie = spread * 0.66;
  parts.add(
    'hard',
    thinTube([v(x, top * 0.42, z - tie), v(x, top * 0.42, z + tie)], 0.034, 7),
    PALETTE.shellDark,
  );
  parts.add('hard', softBox([0.22, 0.12, 0.66], [x, top + 0.03, z], 0.02), PALETTE.shellDark);
  const clamp = Array.from({ length: 11 }, (_, i) => {
    const angle = Math.PI * (i / 10);
    return v(x, y + Math.sin(angle) * (radius + 0.03), z + Math.cos(angle) * (radius + 0.03));
  });
  parts.add(
    'hard',
    rope(
      [v(x, top + 0.08, z + radius + 0.03), ...clamp, v(x, top + 0.08, z - radius - 0.03)],
      0.03,
      7,
    ),
    PALETTE.fitting,
  );
}

/** Height of the hot pipe above the way below it. */
const BRIDGE = 3.02;

/** Hot out, cool back. The hot one climbs over a bridge, so that it can grow when it warms up. */
export function addPipes(parts: PartBin, footing: Footing): void {
  const [a, b] = [HOT_FROM, HOT_TO];
  const radius = 0.22;
  const [up, down] = [-2.42, 0.42];
  const high = (x: number): Vector3 => v(x, BRIDGE, a.z * 0.5);
  pipeRun(
    parts,
    [
      a.clone().add(v(0.04, 0, 0)),
      v(up, a.y, a.z),
      high(up),
      high(down),
      v(down, b.y, b.z),
      b.clone().add(v(-0.08, 0, 0)),
    ],
    radius,
  );
  flange(parts, b.clone().add(v(-0.04, 0, 0)), v(1, 0, 0), 0.4, 10);
  const posts = [-1.72, -0.28];
  for (const x of posts) trestle(parts, footing, high(x), radius);
  // A wire from foot to head keeps the two from leaning.
  const [near, far] = posts as [number, number];
  for (const side of [-1, 1])
    parts.add(
      'hard',
      thinTube(
        [v(side < 0 ? near : far, 0.3, side * 0.58), v(side < 0 ? far : near, 2.5, side * 0.2)],
        0.02,
        6,
      ),
      PALETTE.fitting,
    );
  // The way back lies low behind, in a coat of the darker cloth.
  const z = -1.05;
  const back = [
    v(CRATE.x - CRATE.length / 2 + 0.04, 0.6, z + 0.35),
    v(CRATE.x - CRATE.length / 2 - 0.35, 0.58, z + 0.33),
    v(CRATE.x - CRATE.length / 2 - 0.85, 0.44, z + 0.1),
    v(0, 0.36, z),
    v(-1.5, 0.36, z - 0.03),
    v(-2.9, 0.37, z + 0.05),
    v(WELL.x + 1.05, 0.44, z + 0.45),
    v(WELL.x + 0.72, 0.42, WELL.z - 0.16),
    v(WELL.x + 0.3, 0.38, WELL.z - 0.02),
  ];
  laggedPipe(parts, back, { radius: 0.15, pitch: 0.6, color: PALETTE.ballast });
  for (const x of [-2.4, -0.6]) block(parts, footing, [x, z], [0.22, 0.62], 0.2, PALETTE.woodDark);
}
