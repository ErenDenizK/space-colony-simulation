import { type Color, CylinderGeometry, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { trodden } from '../../kit/hall/ground';
import { Nook, type Triple } from '../../kit/hall/nook';
import { plainPlate } from '../../../../buildings/power-kit/plain';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, orientOutward, type PartBin, place } from '../../kit/shapes';
import { boxLoop, circleLoop, contactShade } from '../../kit/soft-parts';
import { RAIL } from './form';

/**
 * Behind a clinic hangs its linen. In air as thin as this, wet cloth freezes and dries in minutes,
 * and the bare light of the star kills what grows in it. So the wash of three beds is on the line
 * every day, stiff as boards.
 */

/** Three arms swing out from the rear rail, as if somebody were about to lift the house. */
const ARMS = [0.5, 4.1, 7.7] as const;
const LINE = { y: 4.52, elbow: -4.4, outer: -5.15 } as const;
/** The drum in which steam kills what boiling does not. */
const DRUM = { x: -3.3, y: 1.5, radius: 0.92, back: -3.4, front: -5.05 } as const;
const TEAL = blend(PALETTE.shell, PALETTE.linen, 0.42);

const railY = RAIL.y + 0.13;

function addArms(parts: PartBin, footing: Footing): void {
  const nook = new Nook(parts, 'hard');
  for (const x of ARMS) {
    nook.box([0.2, 0.36, 0.36], [x, railY, -RAIL.z], PALETTE.shellDark, 0.03);
    nook.cord(
      [
        [x, railY - 0.05, -RAIL.z + 0.1],
        [x, railY + 0.16, -RAIL.z - 0.6],
        [x, LINE.y - 0.02, LINE.elbow],
        [x, LINE.y + 0.2, LINE.outer - 0.1],
      ],
      0.066,
      PALETTE.fitting,
      9,
    );
    nook.bar(
      [x, LINE.y + 0.19, LINE.outer - 0.06],
      [x, LINE.y + 0.34, LINE.outer - 0.52],
      0.088,
      PALETTE.accent,
      10,
    );
    const foot = new Vector3(x, 0, LINE.outer - 0.12);
    nook.bar([x, 0, foot.z], [x, LINE.y + 0.16, LINE.outer], 0.05, PALETTE.fitting, 8);
    plainPlate(parts, footing, foot, 0.2, 10);
  }
  const line = Array.from({ length: 13 }, (_, i): Triple => {
    const x = lerp(ARMS[0], ARMS[2], i / 12);
    return [x, sag(x), LINE.outer];
  });
  new Nook(parts, 'canvas').cord(line, 0.018, PALETTE.rope, 5);
}

/** How far the middle of a line hangs below its ends. */
const HANGS = 0.1;
const sag = (x: number): number => {
  const bay = x < ARMS[1] ? 0 : 1;
  const u = (x - ARMS[bay]!) / (ARMS[bay + 1]! - ARMS[bay]!);
  return LINE.y + 0.05 - HANGS * 4 * u * (1 - u);
};
interface Cloth {
  /** Left edge, width, and how far it hangs down. */
  x: number;
  width: number;
  drop: number;
  z: number;
  /** Where the wind had it when it froze. */
  swing: number;
  color: Color;
}

/** A sheet over the line. Both sides look outward, because one walks around it. */
function addSheet(parts: PartBin, { x, width, drop, z, swing, color }: Cloth): void {
  const columns = 10;
  const profile: [down: number, out: number][] = [
    [1, -1],
    [0.55, -1],
    [0.12, -1],
    [0, -0.6],
    [0, 0.6],
    [0.12, 1],
    [0.5, 1],
    [0.94, 1],
  ];
  const rows = Array.from({ length: columns + 1 }, (_, c) => {
    const u = c / columns;
    const wave = 0.075 * Math.sin(u * 8.2 + x * 2) + 0.03 * Math.sin(u * 17 + x);
    return profile.map(([down, out]) => {
      const free = down ** 1.3;
      const at = x + u * width + 0.04 * free * Math.sin(x * 3);
      return new Vector3(
        at,
        sag(x + u * width) + 0.022 - down * drop + 0.03 * free * Math.sin(u * 5 + x),
        z + out * (0.02 + 0.012 * free) + free * (swing + wave),
      );
    });
  });
  parts.add('canvas', orientOutward(gridSurface(rows, { closed: true })), (_p, _n, index) => {
    // A hem at the foot, sewn twice.
    const isHem = [0, 7].includes(index % profile.length);
    return shade(color, isHem ? 0.88 : 1);
  });
}

function addWash(parts: PartBin): void {
  const z = LINE.outer;
  const white = shade(PALETTE.linen, 1.06);
  const red = blend(PALETTE.wool, PALETTE.linen, 0.18);
  const wash: Cloth[] = [
    { x: 0.78, width: 1.72, drop: 2.75, z, swing: -0.2, color: white },
    { x: 2.86, width: 0.98, drop: 1.6, z, swing: -0.13, color: TEAL },
    { x: 4.4, width: 1.72, drop: 2.75, z, swing: -0.24, color: white },
    { x: 6.42, width: 1.02, drop: 2.0, z, swing: -0.16, color: red },
  ];
  for (const cloth of wash) addSheet(parts, cloth);
}

/** What comes out of the drum is wet and heavy, so it goes to the line on wheels. */
function addCart(parts: PartBin): void {
  const at: Triple = [-0.75, 0, -5.0];
  const hard = new Nook(parts, 'hard', at, 0.18);
  hard.box([1.05, 0.5, 0.62], [0, 0.55, 0], TEAL, 0.09);
  hard.box([1.11, 0.07, 0.68], [0, 0.8, 0], PALETTE.shellDark, 0.03);
  for (const x of [-0.38, 0.38])
    for (const z of [-0.24, 0.24])
      hard.add(
        place(new CylinderGeometry(0.15, 0.15, 0.07, 14), [x, 0.15, z], [Math.PI / 2, 0, 0]),
        PALETTE.rubber,
      );
  hard.bar([-0.56, 0.95, -0.24], [-0.56, 0.95, 0.24], 0.024, PALETTE.accent, 7);
  for (const z of [-0.24, 0.24])
    hard.bar([-0.5, 0.78, z], [-0.56, 0.95, z], 0.018, PALETTE.steel, 5);
  const soft = new Nook(parts, 'canvas', at, 0.18);
  soft.box([0.86, 0.26, 0.48], [0.02, 0.84, 0], PALETTE.linen, 0.12, [0.05, 0, 0.09]);
  contactShade(parts, boxLoop(new Vector3(...at), 0.95, 0.5, 0.1, 0.18), {
    reachMeters: 0.35,
    strength: 0.65,
    detail: 0.25,
    steps: 3,
  });
}

/** One end opens to the ward and the other to the yard, and never both at once. */
function addDrum(parts: PartBin, footing: Footing): void {
  const drum = new Nook(parts, 'hard', [DRUM.x, DRUM.y, 0], [-Math.PI / 2, 0, 0]);
  const { radius: r } = DRUM;
  const [low, high] = [-DRUM.back, -DRUM.front];
  const steel = blend(PALETTE.shellInside, PALETTE.steel, 0.3);
  drum.lathe(
    [
      [r + 0.16, low],
      [r + 0.16, low + 0.5],
      [r, low + 0.62],
      [r, high - 0.2],
    ],
    [0, 0, 0],
    steel,
    22,
  );
  for (const [y, wide] of [
    [low + 0.66, 0.05],
    [high - 0.16, 0.13],
  ] as const)
    drum.lathe(
      [
        [r - 0.02, -wide],
        [r + 0.075, -wide * 0.8],
        [r + 0.075, wide * 0.8],
        [r - 0.02, wide],
      ],
      [0, y, 0],
      PALETTE.shellDark,
      22,
    );
  // The door is a dome, because a flat plate would bend under the steam.
  drum.lathe(
    [
      [r - 0.03, high - 0.08],
      [r - 0.05, high + 0.02],
      [r * 0.78, high + 0.14],
      [r * 0.45, high + 0.23],
      [0.14, high + 0.26],
      [0.12, high + 0.36],
    ],
    [0, 0, 0],
    PALETTE.shell,
    22,
  );
  const wheel = new Nook(parts, 'hard', [DRUM.x, DRUM.y, DRUM.front - 0.4]);
  const count = 20;
  wheel.cord(
    Array.from({ length: count }, (_, i): Triple => {
      const angle = (i / count) * Math.PI * 2;
      return [Math.cos(angle) * 0.4, Math.sin(angle) * 0.4, 0];
    }),
    0.035,
    PALETTE.accent,
    7,
    true,
  );
  for (let i = 0; i < 3; i += 1) {
    const angle = 0.5 + (i * Math.PI) / 3;
    const [x, y] = [Math.cos(angle) * 0.4, Math.sin(angle) * 0.4];
    wheel.bar([-x, -y, 0], [x, y, 0], 0.02, PALETTE.accent, 6);
  }
  wheel.box([0.2, 0.34, 0.24], [-r - 0.02, 0, 0.36], PALETTE.shellDark, 0.03);
  const base = new Nook(parts, 'hard', [DRUM.x, 0, 0]);
  for (const z of [DRUM.front + 0.3, DRUM.front + 0.85])
    base.box([1.5, 0.78, 0.2], [0, 0.36, z], PALETTE.shellDark, 0.05);
  contactShade(parts, boxLoop(new Vector3(DRUM.x, 0, DRUM.front + 0.6), 1.7, 1.0, 0.2), {
    reachMeters: 0.5,
    strength: 0.75,
    detail: 0.35,
    steps: 3,
  });
  if (footing !== 'deck')
    base.box([1.5, 0.05, 0.6], [0, 0.03, DRUM.front - 0.12], shade(PALETTE.fitting, 1.3), 0.02);
  addVent(parts);
}

/** Steam that has done its work leaves through a lagged pipe above the roof, where it turns to snow. */
function addVent(parts: PartBin): void {
  const pipe = new Nook(parts, 'canvas', [DRUM.x + 0.62, 0, 0]);
  pipe.cord(
    [
      [-0.5, DRUM.y + 0.75, -4.4],
      [-0.42, DRUM.y + 1.35, -4.42],
      [0, 3.3, -4.4],
      [0, 4.2, -4.32],
      [0, 5.05, -4.3],
    ],
    0.15,
    shade(PALETTE.canvas, 0.96),
    11,
  );
  const cap = new Nook(parts, 'hard', [DRUM.x + 0.62, 0, 0]);
  for (const y of [3.45, 4.4])
    cap.bar([0, y - 0.035, -4.36], [0, y + 0.035, -4.36], 0.172, PALETTE.webbing, 11);
  cap.bar([0, railY, -4.35], [0, railY, -RAIL.z], 0.04, PALETTE.fitting, 7);
  cap.lathe(
    [
      [0.17, 5.0],
      [0.17, 5.12],
      [0.33, 5.2],
      [0.33, 5.24],
      [0.05, 5.42],
    ],
    [0, 0, -4.3],
    PALETTE.shell,
    14,
  );
}

/** Air to breathe, for those whose own lungs do not manage. Nowhere else in town stands so much. */
function addOxygen(parts: PartBin, footing: Footing): void {
  const at: Triple = [-6.35, footing === 'ice' ? 0.07 : 0, -4.72];
  const nook = new Nook(parts, 'hard', at, -0.1);
  nook.box([2.0, 0.12, 0.62], [0, 0.07, 0], PALETTE.fitting, 0.03);
  for (let i = 0; i < 4; i += 1) {
    const x = -0.72 + i * 0.48;
    nook.lathe(
      [
        [0.19, 0.13],
        [0.205, 0.18],
        [0.205, 1.72],
        [0.15, 1.9],
        [0.055, 1.97],
        [0.055, 2.08],
      ],
      [x, 0, 0],
      i === 2 ? blend(PALETTE.linen, PALETTE.canvasSoil, 0.25) : PALETTE.linen,
      14,
    );
    nook.lathe(
      [
        [0.208, 1.38],
        [0.208, 1.56],
      ],
      [x, 0, 0],
      TEAL,
      14,
    );
    nook.bar([x, 2.02, 0], [x, 2.2, 0.16], 0.02, PALETTE.steel, 6);
  }
  nook.bar([-0.95, 2.2, 0.16], [0.95, 2.2, 0.16], 0.04, PALETTE.steel, 8);
  for (const y of [0.6, 1.2]) nook.box([1.96, 0.09, 0.05], [0, y, -0.215], PALETTE.webbing, 0.015);
  for (const x of [-0.97, 0.97])
    nook.box([0.08, 2.1, 0.1], [x, 1.1, 0.12], PALETTE.shellDark, 0.02);
  // From here it goes in below the rail.
  nook.cord(
    [
      [0.95, 2.2, 0.16],
      [1.5, 2.2, 0.22],
      [1.72, 2.2, 0.5],
      [1.74, 2.2, 1.1],
    ],
    0.04,
    PALETTE.steel,
    7,
  );
  contactShade(parts, boxLoop(new Vector3(at[0], 0, at[2]), 1.9, 0.5, 0.05, -0.1), {
    reachMeters: 0.4,
    strength: 0.7,
    detail: 0.25,
    steps: 3,
  });
}

export function addBack(parts: PartBin, footing: Footing): void {
  addArms(parts, footing);
  addWash(parts);
  addCart(parts);
  addDrum(parts, footing);
  addOxygen(parts, footing);
  const way = [-6.6, -5.2, -3.3, -1.6, 0.4, 2.4, 4.2, 6.2, 8.1].map(
    (x, i) => new Vector3(x, 0.01, -5.4 + 0.12 * Math.sin(i * 1.3)),
  );
  trodden(parts, footing, way, { width: 0.42, strength: 0.36 });
  contactShade(parts, circleLoop(new Vector3(ARMS[1], 0, LINE.outer - 0.12), 0.1), {
    reachMeters: 0.2,
    strength: 0.5,
    detail: 0.2,
    steps: 2,
  });
}
