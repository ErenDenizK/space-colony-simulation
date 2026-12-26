import { Vector3 } from 'three';
import type { Footing } from '../../contract';
import { blend, PALETTE, shade } from '../../kit/palette';
import { type PartBin, rod, smoothstep, softBox, turned } from '../../kit/shapes';
import { circleLoop, contactShade, soilLip } from '../../kit/soft-parts';
import { FEET, HOLD, PODS } from './plan';
import { upright } from './shapes';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/**
 * A tank with the engine that drank from it, and the leg that caught the ship. The tanks are empty
 * since the landing. Later they hold the water of the town.
 */
export function addPod(
  parts: PartBin,
  footing: Footing,
  sides: readonly [x: 1 | -1, z: 1 | -1],
  wear: number,
): void {
  const [sx, sz] = sides;
  const { radius, bottom, top } = PODS;
  const [x, z] = [sx * PODS.x, sz * PODS.z];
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
    // The band goes on as a bracket to the wall of the hold.
    parts.add(
      'hard',
      softBox([PODS.x - HOLD.width / 2, 0.1, 0.62], [sx * (HOLD.width / 2 + (PODS.x - HOLD.width / 2) / 2), y, z], 0),
      PALETTE.shellDark,
    );
  }
  // Feed line from the crown of the tank down its outer side.
  const pipe = [
    v(x + sx * 0.25, top - 0.02, z),
    v(x + sx * (radius + 0.1), top - 0.4, z - sz * 0.15),
    v(x + sx * (radius + 0.1), bottom + 0.4, z - sz * 0.15),
    v(x + sx * 0.3, bottom - 0.12, z),
  ];
  for (let i = 0; i < 3; i += 1) parts.add('hard', rod(pipe[i]!, pipe[i + 1]!, 0.055, 7), PALETTE.steel);
  addEngine(parts, x, z);
  addLeg(parts, footing, sides, wear);
}

const band = (radius: number, height: number): [number, number][] => [
  [radius - 0.02, -height / 2],
  [radius + 0.03, -height / 2],
  [radius + 0.03, height / 2],
  [radius - 0.02, height / 2],
];

function addEngine(parts: PartBin, x: number, z: number): void {
  const { bottom } = PODS;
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
function addLeg(
  parts: PartBin,
  footing: Footing,
  [sx, sz]: readonly [1 | -1, 1 | -1],
  wear: number,
): void {
  const foot = v(sx * FEET.x, 0, sz * FEET.z);
  const away = v(foot.x - sx * PODS.x, 0, foot.z - sz * PODS.z).normalize();
  const hip = v(sx * PODS.x, 4.6, sz * PODS.z).addScaledVector(away, PODS.radius + 0.05);
  const ankle = foot.clone().setY(0.34);
  const knee = hip.clone().lerp(ankle, 0.56);
  parts.add('hard', rod(hip, knee, 0.17, 12), PALETTE.shellDark);
  parts.add('fittings', rod(knee, ankle, 0.105, 10), PALETTE.steel);
  parts.add('hard', rod(knee.clone().lerp(hip, 0.05), knee.clone().lerp(ankle, 0.04), 0.2, 12), PALETTE.fitting);
  parts.add('hard', softBox([0.46, 0.5, 0.46], hip.toArray(), 0.05, [0, Math.atan2(away.x, away.z), 0]), PALETTE.shellDark);
  // Braces to the lower corners of the hold keep the foot from sliding out.
  const low = ankle.clone().lerp(hip, 0.16);
  for (const end of [
    v(sx * (HOLD.width / 2 + 0.05), HOLD.bottom + 0.35, sz * (HOLD.depth / 2 - 0.35)),
    v(sx * (HOLD.width / 2 + 0.05), HOLD.bottom + 0.35, sz * 1.9),
  ]) {
    parts.add('hard', rod(end, low, 0.075, 8), PALETTE.shellDark);
    parts.add('hard', softBox([0.2, 0.26, 0.26], end.toArray(), 0.02), PALETTE.fitting);
  }
  const lift = { soil: -0.03, ice: 0.05, deck: 0.015 }[footing];
  parts.add(
    'hard',
    upright(
      [
        [0.02, lift],
        [0.86, lift],
        [0.9, lift + 0.05],
        [0.84, lift + 0.12],
        [0.4, lift + 0.18],
        [0.24, lift + 0.32],
        [0.02, lift + 0.36],
      ],
      [foot.x, 0, foot.z],
      24,
    ),
    (position) =>
      blend(PALETTE.shellDark, PALETTE.canvasSoil, (0.3 + 0.3 * wear) * (1 - smoothstep(0, 0.3, position.y))),
  );
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const at = (r: number, y: number): Vector3 => v(foot.x + Math.sin(a) * r, lift + y, foot.z + Math.cos(a) * r);
    parts.add('hard', rod(at(0.8, 0.13), at(0.2, 0.3), 0.028, 5), PALETTE.fitting);
  }
  // In weak gravity and strong wind the weight alone is not enough, so each foot is screwed down.
  for (const turn of [-0.7, 0.7]) {
    const a = Math.atan2(away.x, away.z) + turn;
    const at = v(foot.x + Math.sin(a) * 0.66, 0, foot.z + Math.cos(a) * 0.66);
    parts.add('fittings', rod(at.clone().setY(lift + 0.05), at.clone().setY(lift + 0.36), 0.035, 7), PALETTE.steel);
    parts.add('hard', softBox([0.13, 0.06, 0.13], [at.x, lift + 0.3, at.z], 0), PALETTE.accent);
  }
  const loop = circleLoop(foot, 0.9);
  soilLip(parts, footing, loop, { heightMeters: 0.13, reachMeters: 0.5, overlapMeters: 0.12, detail: 0.3, seed: sx * 2 + sz });
  contactShade(parts, loop, { reachMeters: 0.5, strength: 0.7, detail: 0.4, steps: 3 });
}
