import { Vector3 } from 'three';
import { hexagon, OUT, smoothTurned, stud } from '../../kit/hard-space';
import { PALETTE, shade } from '../../kit/palette';
import {
  chamferedOutline,
  gridSurface,
  lerp,
  type PartBin,
  rod,
  rope,
  softBox,
} from '../../kit/shapes';
import { type Spot, stitches } from '../../kit/soft-parts';
import { tape } from './sails';

/** The dish looks along +z of its own space. Its two axes cross at the origin. */
export const RIBS = 15;
export const RIM_RADIUS = 1.66;
/** The ribs stand turned by this share of a gore, so that none lies across the mast. */
export const RIB_TURN = 0.25;
const FOCUS = 1.18;
/** The bowl sits well in front of the axes, so that its umbrella works clear of the mount. */
const VERTEX = 0.62;
const HUB_RADIUS = 0.17;
const RUNNER = { z: 0.2, radius: 0.1 };
const STRETCH_AT = 0.86;

/** The lamp in the feed, which lights the hollow of the bowl at night. */
export const FEED = new Vector3(0, 0, VERTEX + FOCUS - 0.08);

const bowl = (radius: number): number => VERTEX + (radius * radius) / (4 * FOCUS);
const ribAngle = (rib: number): number => ((rib + RIB_TURN) / RIBS) * Math.PI * 2;
const polar = (angle: number, radius: number, z: number): Vector3 =>
  new Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, z);

/** Out of the hollow side of the bowl, toward the feed. */
const bowlNormal = (angle: number, radius: number): Vector3 =>
  polar(angle, -radius / (2 * FOCUS), 1).normalize();

/**
 * The cloth lies on its ribs and is flat between them, as on an umbrella. At the rim it runs in
 * scallops from tip to tip.
 */
function cloth(rib: number, across: number, share: number, lift = 0): Vector3 {
  const scallop = 1 - 0.052 * 4 * across * (1 - across) * share ** 3;
  const radius = lerp(HUB_RADIUS * 0.8, RIM_RADIUS, share) * scallop;
  const [a, b] = [ribAngle(rib), ribAngle(rib + 1)];
  const point = polar(a, radius, bowl(radius)).lerp(polar(b, radius, bowl(radius)), across);
  // The pull along each gore lifts it off a hollow bowl, so it bellies toward the feed.
  const pull = 0.036 * 4 * across * (1 - across) * share ** 0.8 * (1 - 0.45 * share ** 4);
  return point.addScaledVector(bowlNormal(lerp(a, b, across), radius), lift + pull);
}

/** `luck` in [0, 1) chooses the gore that once tore. */
export function addDish(parts: PartBin, wear: number, luck: number): void {
  addCloth(parts, wear, luck);
  addRibs(parts);
  addHub(parts);
  addFeed(parts);
}

function addCloth(parts: PartBin, wear: number, luck: number): void {
  const [across, along] = [6, 8];
  const rim: Vector3[] = [];
  for (let rib = 0; rib < RIBS; rib += 1) {
    // Two faces, so that each has its own normals and the thickness of cloth lies between them.
    for (const [lift, isBack] of [
      [0, false],
      [-0.005, true],
    ] as const)
      parts.add(
        'canvas',
        gridSurface(
          Array.from({ length: along + 1 }, (_, i) =>
            Array.from({ length: across + 1 }, (_, j) => cloth(rib, j / across, i / along, lift)),
          ),
          { flip: !isBack },
        ),
        (position) => {
          const r = Math.hypot(position.x, position.y);
          return shade(PALETTE.canvas, 1 - 0.12 * Math.exp(-(r - HUB_RADIUS) / 0.14));
        },
      );
    for (let j = 0; j < 9; j += 1) rim.push(cloth(rib, j / 9, 1));
    // A pocket sewn over each rib holds the cloth on it.
    const seam: Spot[] = Array.from({ length: 8 }, (_, i) => {
      const radius = lerp(HUB_RADIUS + 0.03, RIM_RADIUS - 0.012, i / 7);
      const normal = bowlNormal(ribAngle(rib), radius);
      return {
        point: polar(ribAngle(rib), radius, bowl(radius)).addScaledVector(normal, 0.0005),
        normal,
      };
    });
    parts.add('canvas', tape(seam, 0.036, 0.005), shade(PALETTE.rope, 1.02));
    for (const sideways of [-0.012, 0.012])
      stitches(parts, seam, { sideways, above: 0.005, spacingMeters: 0.1, lengthMeters: 0.04 });
  }
  if (wear > 0.3) addPatch(parts, luck);
  // The cord in the hem gives the edge its thickness and carries the pull from tip to tip.
  parts.add('canvas', rope(rim, 0.011, 6, true), PALETTE.webbing);
}

/** One tear, sewn shut by somebody who was up there. */
function addPatch(parts: PartBin, luck: number): void {
  const rib = 9 + Math.floor(luck * 3);
  const at = (a: number, b: number, lift: number): Vector3 =>
    cloth(rib, lerp(0.3, 0.74, a), lerp(0.62, 0.75, b), lift);
  parts.add(
    'canvas',
    gridSurface(
      Array.from({ length: 5 }, (_, i) =>
        Array.from({ length: 5 }, (_, j) => at(j / 4, i / 4, 0.006)),
      ),
      { flip: true },
    ),
    PALETTE.ballast,
  );
  const normal = bowlNormal(ribAngle(rib + 0.5), RIM_RADIUS * 0.7);
  const edge = [
    [0.07, 0.07],
    [0.93, 0.07],
    [0.93, 0.93],
    [0.07, 0.93],
    [0.07, 0.07],
  ].map(([a, b]) => ({ point: at(a!, b!, 0.0065), normal }));
  stitches(parts, edge, { spacingMeters: 0.03, lengthMeters: 0.018 });
}

function addRibs(parts: PartBin): void {
  for (let rib = 0; rib < RIBS; rib += 1) {
    const angle = ribAngle(rib);
    const side = new Vector3(-Math.sin(angle), Math.cos(angle), 0);
    const place = (radius: number, depth: number): Vector3 =>
      polar(angle, radius, bowl(radius)).addScaledVector(bowlNormal(angle, radius), -depth);
    const count = 8;
    // Tapered like a fishing rod: deep at the hub, thin at the tip.
    const rows = Array.from({ length: count + 1 }, (_, i) => {
      const t = i / count;
      const radius = lerp(HUB_RADIUS + 0.01, RIM_RADIUS + 0.03, t);
      const [w, h] = [lerp(0.026, 0.017, t), lerp(0.05, 0.02, t)];
      const [middle, up] = [place(radius, 0.004 + h / 2), bowlNormal(angle, radius)];
      return chamferedOutline(w, h, 0.005).map(([a, b]) =>
        middle.clone().addScaledVector(side, a).addScaledVector(up, b),
      );
    });
    parts.add('hard', gridSurface(rows, { closed: true, flip: true }), PALETTE.shellDark);
    // The cap that the cord of the hem is hooked to.
    const tip = place(RIM_RADIUS + 0.015, 0.012);
    const on = place(RIM_RADIUS + 0.06, 0.012)
      .sub(tip)
      .normalize();
    parts.add(
      'fittings',
      rod(tip, tip.clone().addScaledVector(on, 0.034), 0.0155, 9),
      PALETTE.steel,
    );
    parts.add(
      'fittings',
      stud(tip.clone().addScaledVector(on, 0.034), on, 0.0155, 0.007, 9),
      PALETTE.steel,
    );

    // Stretchers push the ribs open from the runner, exactly as in an umbrella.
    const joint = place(STRETCH_AT, 0.062);
    const from = polar(angle, RUNNER.radius, RUNNER.z);
    parts.add('fittings', rod(from, joint, 0.0095, 6), PALETTE.steel);
    parts.add('hard', softClip(joint, side), PALETTE.fitting);
    parts.add(
      'fittings',
      rod(
        joint.clone().addScaledVector(side, -0.026),
        joint.clone().addScaledVector(side, 0.026),
        0.007,
        8,
      ),
      PALETTE.steel,
    );
  }
}

const softClip = (at: Vector3, side: Vector3) =>
  rod(at.clone().addScaledVector(side, -0.02), at.clone().addScaledVector(side, 0.02), 0.019, 9);

function addHub(parts: PartBin): void {
  // The shaft on which the runner slides.
  parts.add(
    'hard',
    rod(new Vector3(0, 0, -0.34), new Vector3(0, 0, VERTEX), 0.052, 24),
    PALETTE.shellDark,
  );
  // Crown plates that grip the inner edge of the cloth from both sides.
  parts.add(
    'hard',
    smoothTurned(
      [
        [0.001, VERTEX - 0.1],
        [0.12, VERTEX - 0.1],
        [0.19, VERTEX - 0.075],
        [0.2, VERTEX - 0.06],
        [0.2, VERTEX - 0.02],
        [0.19, VERTEX - 0.01],
      ],
      36,
    ),
    PALETTE.fitting,
  );
  parts.add(
    'hard',
    smoothTurned(
      [
        [0.214, VERTEX + 0.002],
        [0.214, VERTEX + 0.02],
        [0.206, VERTEX + 0.029],
        [0.12, VERTEX + 0.036],
        [0.1, VERTEX + 0.05],
        [0.06, VERTEX + 0.056],
        [0.001, VERTEX + 0.057],
      ],
      36,
    ),
    PALETTE.shell,
  );
  for (let i = 0; i < RIBS; i += 1)
    parts.add(
      'fittings',
      hexagon(polar(ribAngle(i) + Math.PI / RIBS, 0.165, VERTEX + 0.031), OUT, 0.011, 0.01),
      PALETTE.steel,
    );
  // The runner, with the ochre catch that locks the umbrella open.
  parts.add(
    'hard',
    smoothTurned(
      [
        [0.053, RUNNER.z - 0.05],
        [0.075, RUNNER.z - 0.05],
        [0.08, RUNNER.z - 0.02],
        [0.118, RUNNER.z - 0.016],
        [0.122, RUNNER.z - 0.01],
        [0.122, RUNNER.z + 0.01],
        [0.118, RUNNER.z + 0.016],
        [0.08, RUNNER.z + 0.02],
        [0.075, RUNNER.z + 0.05],
        [0.053, RUNNER.z + 0.05],
      ],
      30,
    ),
    PALETTE.shell,
  );
  parts.add(
    'hard',
    softBox([0.03, 0.022, 0.12], [0, -0.09, RUNNER.z + 0.12], 0.009, [0, 0, 0], 2),
    PALETTE.accent,
  );
}

function addFeed(parts: PartBin): void {
  const z = VERTEX + FOCUS;
  // Three legs stand on ribs. A leg on cloth would tear it.
  for (const rib of [2, 7, 12]) {
    const angle = ribAngle(rib);
    const radius = 1.02;
    const foot = polar(angle, radius, bowl(radius)).addScaledVector(
      bowlNormal(angle, radius),
      0.008,
    );
    const head = polar(angle, 0.066, z + 0.06);
    parts.add('hard', rod(foot, head, 0.0125, 12), PALETTE.shellDark);
    parts.add(
      'fittings',
      stud(
        foot.clone().addScaledVector(bowlNormal(angle, radius), -0.006),
        bowlNormal(angle, radius),
        0.034,
        0.014,
        18,
      ),
      PALETTE.steel,
    );
  }
  // Its cable follows the lowest leg from the cloth to the head, clipped to it twice.
  const low = ribAngle(12);
  const beside = new Vector3(-Math.sin(low), Math.cos(low), 0).multiplyScalar(0.018);
  const foot = polar(low, 1.02, bowl(1.02));
  const head = polar(low, 0.066, z + 0.06);
  const run = [0.0, 0.06, 0.5, 0.94, 1].map((t) => foot.clone().lerp(head, t).add(beside));
  parts.add('hard', rope(run, 0.0075, 7), PALETTE.rubber);
  for (const t of [0.24, 0.72]) {
    const at = foot.clone().lerp(head, t);
    const way = head.clone().sub(foot).normalize().multiplyScalar(0.011);
    at.addScaledVector(beside, 0.45);
    parts.add('fittings', rod(at.clone().sub(way), at.clone().add(way), 0.0215, 12), PALETTE.steel);
  }
  // The feed looks back into the bowl.
  parts.add(
    'glow',
    stud(new Vector3(0, 0, z - 0.06), new Vector3(0, 0, -1), 0.07, 0.006, 28),
    PALETTE.linen,
  );
  parts.add(
    'hard',
    smoothTurned(
      [
        [0.03, z - 0.05],
        [0.082, z - 0.075],
        [0.088, z - 0.07],
        [0.088, z - 0.052],
        [0.06, z - 0.01],
        [0.06, z + 0.02],
        [0.078, z + 0.03],
        [0.082, z + 0.04],
        [0.082, z + 0.15],
        [0.074, z + 0.17],
        [0.04, z + 0.182],
        [0.001, z + 0.184],
      ],
      32,
    ),
    PALETTE.shell,
  );
}
