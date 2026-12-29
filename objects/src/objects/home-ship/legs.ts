import { Color, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  button,
  gridSurface,
  lerp,
  type PartBin,
  smoothstep,
  softBox,
  turned,
} from '../../kit/shapes';
import { circleLoop, contactShade, soilLip } from '../../kit/soft-parts';
import { POD_RADIUS } from './plan';
import { upright, rod } from './shapes';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

export interface PodPlan {
  x: number;
  z: number;
  bottom: number;
  top: number;
  foot: readonly [x: number, z: number];
  /** Nearest place of the wall that holds the tank, in plan. */
  wall: readonly [x: number, z: number];
  /** Places on the frame of the ship from which braces run to the foot. */
  braces: readonly Vector3[];
}

/**
 * A tank with the engine that drank from it, and the leg that caught the ship. The tanks are empty
 * since the landing. Later they hold the water of the town.
 */
export function addPod(parts: PartBin, footing: Footing, plan: PodPlan, wear: number): void {
  const { x, z, bottom, top, wall, foot } = plan;
  const radius = POD_RADIUS;
  const hold = v(wall[0] - x, 0, wall[1] - z);
  const reach = hold.length();
  const toWall = Math.atan2(hold.x, hold.z);
  const away = v(foot[0] - x, 0, foot[1] - z).normalize();
  const side = v(away.z, 0, -away.x);
  const height = top - bottom;
  const cap = 0.42;
  const skin = blend(PALETTE.shellInside, PALETTE.steel, 0.35);
  // Frost and heat have drawn rings on the tank, darker toward the engine.
  parts.add(
    'hard',
    upright(
      [
        [0.1, 0],
        [radius * 0.6, cap * 0.22],
        [radius * 0.92, cap * 0.68],
        [radius, cap],
        [radius, height * 0.5],
        [radius, height - cap],
        [radius * 0.92, height - cap * 0.68],
        [radius * 0.6, height - cap * 0.22],
        [0.1, height],
      ].map(([r, y]) => [r!, y! + bottom] as [number, number]),
      [x, 0, z],
      20,
    ),
    (position) =>
      blend(
        blend(skin, PALETTE.fitting, 0.72 * (1 - smoothstep(bottom, bottom + 1.3, position.y))),
        PALETTE.canvasSoil,
        0.25 * wear * smoothstep(0.2, 1, Math.sin(position.x * 5 + position.z * 9) ** 2),
      ),
  );
  for (const y of [bottom + cap + 0.15, bottom + height * 0.52, top - cap - 0.15]) {
    parts.add('hard', turned(band(radius, 0.1), [x, y, z], 20), PALETTE.shellDark);
    // The band goes on as a bracket to the wall of the ship.
    parts.add(
      'hard',
      softBox([0.62, 0.1, reach], [x + hold.x / 2, y, z + hold.z / 2], 0, [0, toWall, 0]),
      PALETTE.shellDark,
    );
  }
  // Feed line from the crown of the tank down its outer side.
  const beside = (out: number, y: number, across: number): Vector3 =>
    v(x, y, z).addScaledVector(away, out).addScaledVector(side, across);
  const pipe = [
    beside(0.2, top - 0.02, 0.1),
    beside(radius * 0.8, top - 0.4, 0.62),
    beside(radius * 0.8, bottom + 0.4, 0.62),
    beside(0.2, bottom - 0.12, 0.1),
  ];
  for (let i = 0; i < 3; i += 1)
    parts.add('hard', rod(pipe[i]!, pipe[i + 1]!, 0.055, 7), PALETTE.steel);
  addEngine(parts, x, z, bottom);
  addLeg(parts, footing, plan, wear);
}

const band = (radius: number, height: number): [number, number][] => [
  [radius - 0.02, -height / 2],
  [radius + 0.03, -height / 2],
  [radius + 0.03, height / 2],
  [radius - 0.02, height / 2],
];

function addEngine(parts: PartBin, x: number, z: number, bottom: number): void {
  parts.add('hard', softBox([0.5, 0.3, 0.5], [x, bottom - 0.12, z], 0.04), PALETTE.fitting);
  const bell: [number, number][] = [
    [0.13, bottom - 0.25],
    [0.12, bottom - 0.36],
    [0.24, bottom - 0.58],
    [0.36, bottom - 0.84],
    [0.42, bottom - 1.08],
    [0.4, bottom - 1.08],
    [0.33, bottom - 0.82],
    [0.1, bottom - 0.4],
  ];
  parts.add('fittings', upright(bell, [x, 0, z], 20), (position) =>
    blend(
      shade(PALETTE.steel, 0.55),
      blend(PALETTE.woodDark, PALETTE.ink, 0.45),
      smoothstep(bottom - 0.4, bottom - 1.08, position.y),
    ),
  );
}

/** The strut that took the blow, with two braces and a plate that the ground has closed over. */
function addLeg(parts: PartBin, footing: Footing, plan: PodPlan, wear: number): void {
  const foot = v(plan.foot[0], 0, plan.foot[1]);
  const away = v(foot.x - plan.x, 0, foot.z - plan.z).normalize();
  const hip = v(plan.x, Math.min(4.6, plan.top - 0.9), plan.z).addScaledVector(
    away,
    POD_RADIUS + 0.05,
  );
  const ankle = foot.clone().setY(0.34);
  const knee = hip.clone().lerp(ankle, 0.56);
  const collar = [knee.clone().lerp(hip, 0.05), knee.clone().lerp(ankle, 0.04)] as const;
  parts.add('hard', rod(hip, knee, 0.17, 12), PALETTE.shellDark);
  parts.add('fittings', rod(knee, ankle, 0.105, 10), PALETTE.steel);
  parts.add('hard', rod(...collar, 0.2, 12), PALETTE.fitting);
  const turn = Math.atan2(away.x, away.z);
  parts.add(
    'hard',
    softBox([0.46, 0.5, 0.46], hip.toArray(), 0.05, [0, turn, 0]),
    PALETTE.shellDark,
  );
  // A shoe of bare metal around the ankle.
  parts.add(
    'footing',
    rod(ankle.clone().setY(0.2), ankle.clone().setY(0.42), 0.15, 12),
    PALETTE.steel,
  );
  // Braces to the frame of the ship keep the foot from sliding out.
  const low = ankle.clone().lerp(hip, 0.16);
  for (const end of plan.braces) {
    parts.add('hard', rod(end, low, 0.075, 8), PALETTE.shellDark);
    parts.add('hard', softBox([0.22, 0.26, 0.22], end.toArray(), 0.02), PALETTE.fitting);
  }
  // The blow has pressed the plate a hand deep into the soil.
  const lift = { soil: -0.07, ice: 0.04, deck: 0.015 }[footing];
  const paint = blend(PALETTE.shell, PALETTE.shellInside, 0.42 + 0.2 * wear);
  const bare = blend(PALETTE.steel, PALETTE.fitting, 0.25);
  const at = (a: number, r: number, y: number): Vector3 =>
    v(foot.x + Math.sin(a) * r, lift + y, foot.z + Math.cos(a) * r);
  parts.add(
    'footing',
    upright(
      [
        [0.02, 0],
        [0.86, 0],
        [0.9, 0.05],
        [0.9, 0.1],
        [0.87, 0.125],
        [0.84, 0.125],
        [0.42, 0.18],
        [0.25, 0.31],
        [0.02, 0.36],
      ].map(([r, y]) => [r!, y! + lift] as [number, number]),
      [foot.x, 0, foot.z],
      28,
    ),
    // The rim has lost its paint to stones, and the ankle to grease.
    (position) => {
      const r = Math.hypot(position.x - foot.x, position.z - foot.z);
      return blend(
        paint,
        bare,
        Math.max(smoothstep(0.82, 0.89, r), 0.6 * smoothstep(0.34, 0.2, r)),
      );
    },
  );
  const spokes = 6;
  for (let i = 0; i < spokes; i += 1) {
    const a = (i / spokes) * Math.PI * 2 + 0.3;
    const [out, up] = [at(a, 0.83, 0.155), at(a, 0.22, 0.33)];
    const long = out.distanceTo(up);
    const tilt = Math.atan2(up.y - out.y, 0.61);
    parts.add(
      'footing',
      softBox([0.05, 0.075, long], out.clone().lerp(up, 0.5).toArray(), 0.004, [tilt, a, 0]),
      blend(bare, PALETTE.shellInside, 0.3),
    );
    // Wind lays dust into the hollows between the ribs, thickest along the rim.
    addDrift(
      parts,
      (across, share) => {
        const turn = a + (Math.PI / spokes) * (1 + (across - 0.5) * lerp(0.9, 1.72, share));
        const r = lerp(0.5 + 0.1 * Math.sin(i * 2.4), 0.845, share);
        const high = 0.022 * Math.sin(Math.PI * across) * share;
        return at(turn, r, 0.18 - ((r - 0.42) / 0.42) * 0.055 + 0.006 + high);
      },
      { seed: i },
    );
  }
  // In weak gravity and strong wind the weight alone is not enough, so each foot is screwed down.
  for (const turn of [-0.62, 0.62]) {
    const a = Math.atan2(away.x, away.z) + turn;
    const screw = at(a, 0.62, 0);
    parts.add(
      'footing',
      rod(screw.clone().setY(lift + 0.1), screw.clone().setY(lift + 0.4), 0.03, 8),
      bare,
    );
    parts.add(
      'footing',
      button(screw.clone().setY(lift + 0.15), v(0, 1, 0), 0.085, 0.05, 6),
      blend(PALETTE.steel, PALETTE.accent, 0.12),
    );
  }
  const loop = circleLoop(foot, 0.9);
  soilLip(parts, footing, loop, {
    heightMeters: 0.1,
    reachMeters: 0.5,
    overlapMeters: 0.05,
    detail: 0.3,
    seed: foot.x + foot.z * 2,
  });
  contactShade(parts, loop, { reachMeters: 0.5, strength: 0.7, detail: 0.4, steps: 3 });
}

/**
 * A thin sheet of blown dust. Both shares go from 0 to 1, along the edge that holds it and out to it.
 * Its other edge is frayed, by a number that differs from sheet to sheet.
 */
export function addDrift(
  parts: PartBin,
  at: (along: number, out: number) => Vector3,
  { seed, steps = 5, fray = 0.12 }: { seed: number; steps?: number; fray?: number },
): void {
  const alongs = Array.from({ length: steps }, (_, i) => i / (steps - 1));
  const frayed = (i: number): number =>
    fray * (0.6 * Math.sin(i * 2.1 + seed * 3.7) + 0.4 * Math.sin(i * 4.9 + seed * 1.3));
  const rows = [0, 0.45, 1].map((out) =>
    alongs.map((along, i) => at(along, out + (1 - out) * frayed(i))),
  );
  const up = rows[0]![1]!.clone().sub(rows[0]![0]!).cross(rows[1]![0]!.clone().sub(rows[0]![0]!));
  parts.add(
    'drift',
    gridSurface(rows, { flip: up.y < 0 }),
    // The open ground has hollows with shade in them. A smooth sheet of the same dust has none, and
    // the page strews more dust on whatever is level. Measured there, this is as dark as the ground.
    new Color(1, 1, 1).multiplyScalar(0.16 + 0.03 * Math.sin(seed)),
  );
}
