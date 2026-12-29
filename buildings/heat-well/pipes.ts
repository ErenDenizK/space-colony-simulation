import { CatmullRomCurve3, Vector3 } from 'three';
import type { Footing } from '../../objects/src/contract';
import { pressureGauge } from '../../objects/src/kit/hard-parts';
import { hexagon } from '../../objects/src/kit/hard-space';
import { PALETTE, shade, wornEdges } from '../../objects/src/kit/palette';
import {
  gridSurface,
  lerp,
  type PartBin,
  rod,
  rope,
  softBox,
  turned,
} from '../../objects/src/kit/shapes';
import { circleLoop, soilLip } from '../../objects/src/kit/soft-parts';
import { thinTube, v } from '../power-kit/plain';
import { CRATE, HOT_FROM, HOT_TO, WELL } from './form';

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

/** A wheel on a stem, for two hands. */
function handWheel(parts: PartBin, at: Vector3, out: Vector3, radius: number): void {
  const hub = at.clone().addScaledVector(out, 0.2);
  parts.add('fittings', rod(at, hub.clone().addScaledVector(out, 0.03), 0.026, 10), PALETTE.steel);
  const a = (Math.abs(out.y) > 0.8 ? v(1, 0, 0) : UP).clone().cross(out).normalize();
  const b = out.clone().cross(a);
  const on = (angle: number, r: number): Vector3 =>
    hub
      .clone()
      .addScaledVector(a, Math.cos(angle) * r)
      .addScaledVector(b, Math.sin(angle) * r);
  parts.add(
    'hard',
    rope(
      Array.from({ length: 28 }, (_, i) => on((i / 28) * Math.PI * 2, radius)),
      0.021,
      8,
      true,
    ),
    PALETTE.accent,
  );
  for (let i = 0; i < 4; i += 1)
    parts.add('hard', rod(hub, on((i / 4) * Math.PI * 2 + 0.4, radius), 0.013, 7), PALETTE.fitting);
}

/** What closes the well: flange on flange, two valves, and a way out to the side. */
export function addWellHead(parts: PartBin, footing: Footing): void {
  const { x, z } = WELL;
  parts.add('hard', softBox([1.7, 0.16, 1.7], [x, 0.03, z], 0.03, [0, 0, 0], 2), PALETTE.shellDark);
  soilLip(parts, footing, circleLoop(v(x, 0, z), 0.98, 40), {
    heightMeters: 0.1,
    reachMeters: 0.7,
    overlapMeters: 0.22,
    detail: 0.6,
    seed: 5,
  });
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
  const around = 20;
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
      const fold = 1 + 0.018 * Math.sin(angle * 7 + share * 60);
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

/** Hot out, cool back. The hot one makes a bow, so that it can grow when it warms up. */
export function addPipes(parts: PartBin, footing: Footing): void {
  const [a, b] = [HOT_FROM, HOT_TO];
  const hot = [
    a.clone().add(v(0.06, 0, 0)),
    a.clone().add(v(0.4, 0.02, 0)),
    a.clone().add(v(0.85, 0.42, 0)),
    a.clone().add(v(1.05, 1.15, 0)),
    v(lerp(a.x, b.x, 0.4), 3.12, 0),
    v(lerp(a.x, b.x, 0.62), 3.12, 0),
    b.clone().add(v(-1.05, 1.1, 0)),
    b.clone().add(v(-0.85, 0.36, 0)),
    b.clone().add(v(-0.4, 0, 0)),
    b.clone().add(v(-0.08, 0, 0)),
  ];
  const along = laggedPipe(parts, hot, { radius: 0.28, pitch: 0.6, color: PALETTE.canvas });
  flange(parts, b.clone().add(v(-0.04, 0, 0)), v(1, 0, 0), 0.4, 10);
  // Two posts with a saddle carry the bow. It is high enough to walk below.
  for (const share of [0.37, 0.63]) {
    const { point } = along(share);
    const x = point.x;
    const top = point.y - 0.36;
    parts.add('hard', thinTube([v(x, 0, 0), v(x, top + 0.02, 0)], 0.06, 12), PALETTE.shellDark);
    for (const side of [-1, 1])
      parts.add(
        'hard',
        thinTube([v(x, 0.05, side * 0.62), v(x, 1.15, 0)], 0.036, 9),
        PALETTE.shellDark,
      );
    const saddle = Array.from({ length: 9 }, (_, i) => {
      const angle = Math.PI * (1.12 + (0.76 * i) / 8);
      return v(x, point.y + Math.sin(angle) * 0.345, Math.cos(angle) * 0.345);
    });
    parts.add('hard', rope(saddle, 0.035, 8), PALETTE.fitting);
    parts.add('hard', softBox([0.3, 0.06, 1.5], [x, 0.01, 0], 0.012), PALETTE.fitting);
    soilLip(
      parts,
      footing,
      [v(x - 0.15, 0, -0.75), v(x + 0.15, 0, -0.75), v(x + 0.15, 0, 0.75), v(x - 0.15, 0, 0.75)],
      {
        heightMeters: 0.06,
        reachMeters: 0.3,
        detail: 0.4,
        seed: share * 9,
      },
    );
  }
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
  for (const x of [-2.4, -0.6])
    parts.add('hard', softBox([0.22, 0.24, 0.62], [x, 0.08, z], 0.015), PALETTE.woodDark);
}
