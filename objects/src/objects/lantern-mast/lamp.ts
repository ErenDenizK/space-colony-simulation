/** The lamp of a way: a bamboo pole in a cast shoe, and a cast crook that holds a lantern over the path. */
import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { oldSteel, SEA, seaworn, type SeaPlace, smooth, tube } from '../../kit/sea';
import { button, loftLoops, type PartBin, rod, softBox, turned } from '../../kit/shapes';
import { addWindings, boltHead, v3 } from '../raft-link/forms';
import { addBamboo, addLantern, addPull, HOOD_TOP, LANTERN_FOOT } from './lantern';

/** Middle of the light. The page knows it. */
export const LAMP_LIGHT = [0.36, 2.35, 0] as const;

const POLE = { radius: 0.036, top: 2.5 };
const UP = v3(0, 1, 0);

/** Turns of rope around something upright. */
export const boundUpright = (
  parts: PartBin,
  [x, y, z]: readonly [x: number, y: number, z: number],
  half: readonly [number, number],
  { turns, thick, color }: { turns: number; thick: number; color: ReturnType<typeof shade> },
): void => {
  const long = (turns * thick) / 1.9;
  addWindings(parts, {
    from: v3(x, y - long / 2, z),
    to: v3(x, y + long / 2, z),
    half,
    first: v3(1, 0, 0),
    turns,
    thick,
    sides: 10,
    color,
  });
};

/** A cast shoe on four bolts, with ribs, and two wedges that hold the pole in it. */
function addShoe(parts: PartBin, place: SeaPlace): void {
  const metal = seaworn(SEA.magnesium, place);
  parts.add('cast', softBox([0.3, 0.024, 0.3], [0, 0.01, 0], 0.0095), metal);
  const socket: [number, number][] = [
    [0.072, 0.018],
    [0.058, 0.06],
    [0.054, 0.3],
    [0.063, 0.312],
    [0.063, 0.345],
    [0.056, 0.355],
    [0.04, 0.355],
  ];
  parts.add('cast', turned(socket, [0, 0, 0], 14), metal);
  for (let i = 0; i < 4; i += 1) {
    const angle = ((i + 0.5) * Math.PI) / 2;
    const way = v3(Math.cos(angle), 0, Math.sin(angle));
    const side = way.clone().cross(UP).multiplyScalar(0.008);
    const spot = (out: number, y: number): Vector3 => way.clone().multiplyScalar(out).setY(y);
    const outline = [spot(0.05, 0.02), spot(0.15, 0.02), spot(0.146, 0.034), spot(0.05, 0.22)];
    const [left, right] = [-1, 1].map((k) =>
      outline.map((p) => p.clone().addScaledVector(side, k)),
    );
    parts.add('cast', loftLoops([left!, right!], { capStart: true, capEnd: true }), metal);
    for (const [x, z] of [[Math.cos((i * Math.PI) / 2), Math.sin((i * Math.PI) / 2)]] as const)
      parts.add('steel', boltHead(v3(x * 0.118, 0.021, z * 0.118), UP, 0.014), oldSteel);
  }
  for (const side of [-1, 1])
    parts.add(
      'wood',
      softBox([0.018, 0.09, 0.034], [side * 0.043, 0.375, 0], 0),
      shade(PALETTE.wood, 0.8),
    );
}

/** The crook: one casting, bound to the pole at two places, with an arm below that keeps the lantern still. */
function addCrook(parts: PartBin, place: SeaPlace): void {
  const metal = seaworn(SEA.magnesium, place);
  const [x, y] = LAMP_LIGHT;
  const tang = POLE.radius + 0.016;
  const hook = y + HOOD_TOP + 0.034;
  // Two parts, because the page draws a thin bar of more than 0.7 m as if it ran one way only.
  const bend = smooth(
    [
      v3(tang, 2.44, 0),
      v3(tang + 0.012, 2.6, 0),
      v3(tang + 0.075, 2.715, 0),
      v3(0.23, 2.762, 0),
      v3(x - 0.035, hook + 0.055, 0),
      v3(x + 0.008, hook - 0.004, 0),
    ],
    3,
  );
  const straight = [v3(tang, 2.12, 0), v3(tang, 2.45, 0)];
  parts.add('cast', tube(straight, 0.021, 8), metal);
  parts.add(
    'cast',
    tube(bend, (t) => 0.021 - 0.009 * t * t, 8),
    metal,
  );
  // The cable of the lamp is tied to it.
  const beside = bend.slice(0, -2).map((p, i) => p.clone().setZ(-0.026 + 0.0008 * i));
  parts.add('cloth', tube(beside, 0.008, 5), PALETTE.rubber);
  // A rib in the bend, where the weight pulls.
  const rib = [v3(tang, 2.43, 0), v3(0.12, 2.62, 0), v3(0.205, 2.752, 0)];
  parts.add('cast', tube(smooth(rib, 3), 0.009, 6), metal);
  const low = y - LANTERN_FOOT + 0.012;
  parts.add('cast', rod(v3(0.02, low - 0.02, 0), v3(x - 0.02, low, 0), 0.011, 6), metal);
  parts.add('cast', button(v3(x, low - 0.018, 0), UP, 0.036, 0.02, 10), metal);
  const half = [POLE.radius + 0.019, POLE.radius + 0.002] as const;
  for (const at of [2.17, 2.4])
    boundUpright(parts, [0.017, at, 0], half, { turns: 5, thick: 0.02, color: SEA.rope });
  // A cap of tarred cloth keeps water out of the bamboo.
  parts.add(
    'cloth',
    turned(
      [
        [0.04, -0.05],
        [0.043, -0.045],
        [0.041, 0.006],
        [0.02, 0.022],
      ],
      [0, POLE.top, 0],
      9,
    ),
    PALETTE.ink,
  );
}

/** The cell that somebody carried here in the morning, on two pegs, and its cable up the pole. */
function addCell(parts: PartBin, place: SeaPlace): void {
  const z = -POLE.radius - 0.062;
  const paint = blend(PALETTE.shell, PALETTE.steel, 0.2);
  parts.add('cast', softBox([0.19, 0.25, 0.1], [0, 1.02, z], 0.02), seaworn(paint, place));
  parts.add('cast', softBox([0.2, 0.034, 0.11], [0, 1.115, z], 0.0095), shade(paint, 0.62));
  parts.add(
    'cast',
    softBox([0.13, 0.03, 0.15], [0, 0.882, z + 0.02], 0.0095),
    shade(SEA.magnesium, 0.85),
  );
  // Its handle is worn by hands, and a strap holds it to the pole.
  const grip = [v3(-0.06, 1.13, z), v3(-0.052, 1.19, z), v3(0.052, 1.19, z), v3(0.06, 1.13, z)];
  parts.add('cloth', tube(grip, 0.012, 6), PALETTE.accent);
  const cable = smooth(
    [
      v3(0.05, 1.13, z + 0.02),
      v3(0.075, 1.24, z + 0.03),
      v3(0.02, 1.4, -POLE.radius - 0.008),
      v3(0, 1.62, -POLE.radius - 0.008),
      v3(0, 2.2, -POLE.radius - 0.008),
      v3(POLE.radius + 0.016, 2.44, -0.026),
    ],
    4,
  );
  parts.add('cloth', tube(cable, 0.008, 5), PALETTE.rubber);
  for (const y of [1.46, 1.86])
    boundUpright(parts, [0, y, -0.007], [POLE.radius, POLE.radius + 0.011], {
      turns: 2,
      thick: 0.013,
      color: SEA.oldRope,
    });
}

export function addLamp(parts: PartBin, place: SeaPlace): void {
  addShoe(parts, place);
  addBamboo(parts, v3(0, 0.02, 0), v3(0, POLE.top, 0), {
    radius: POLE.radius,
    joint: 0.34,
    color: blend(SEA.bamboo, SEA.oldBamboo, 0.65),
  });
  addCrook(parts, place);
  addCell(parts, place);
  addLantern(parts, { center: new Vector3(...LAMP_LIGHT), size: 1, bars: 4 }, place);
  const [x, y] = LAMP_LIGHT;
  addPull(parts, v3(x - 0.1, y - LANTERN_FOOT + 0.02, 0), 0.62);
}
