import { CylinderGeometry, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { Nook, type Triple } from '../../kit/hall/nook';
import { plainAnchor } from '../../kit/hall/plain';
import { blend, PALETTE, shade } from '../../kit/palette';
import { button, type PartBin, place, rod } from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import { dune, troddenWay } from '../../kit/yard';
import { PULLS, pointOfPull, RAIL } from './form';
import { addGallery, GALLERY } from './gallery';

const TEAL = blend(PALETTE.shell, PALETTE.linen, 0.42);

/**
 * Behind a clinic one sees how it keeps clean. What leaves a bed goes into the drum, where steam
 * kills all that grows, and from there on wheels into the drying gallery. The steam follows it:
 * its heat is too dear to be let out.
 */

/** The drum stands in the wall like a barrel in its rack. */
const DRUM = { x: -3.05, y: 1.5, radius: 0.92, back: -3.4, front: -5.2 } as const;

/** What comes out of the drum is wet and heavy, so it goes to the line on wheels. */
function addCart(parts: PartBin): void {
  const at: Triple = [-1.2, 0, -5.12];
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
  // One sheet hangs over the edge, as it was thrown in.
  soft.box([0.46, 0.36, 0.05], [0.16, 0.7, -0.35], PALETTE.linen, 0.022, [0.06, 0, 0.05]);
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
  const band = (y: number, wide: number, out: number): Nook =>
    drum.lathe(
      [
        [r - 0.02, -wide],
        [r + out, -wide * 0.8],
        [r + out, wide * 0.8],
        [r - 0.02, wide],
      ],
      [0, y, 0],
      PALETTE.shellDark,
      24,
    );
  drum.lathe(
    [
      [r, low],
      [r, high - 0.2],
    ],
    [0, 0, 0],
    steel,
    24,
  );
  // A broad collar clamps the skin of the ward around it.
  band(4.32, 0.17, 0.3);
  band(high - 0.16, 0.13, 0.075);
  // The door is a dome, because a flat plate would bend under the steam.
  drum.lathe(
    [
      [r - 0.03, high - 0.08],
      [r - 0.05, high + 0.02],
      [r * 0.78, high + 0.14],
      [r * 0.45, high + 0.23],
      [0.14, high + 0.26],
      [0.12, high + 0.34],
    ],
    [0, 0, 0],
    PALETTE.shell,
    24,
  );
  addBolts(new Nook(parts, 'hard', [DRUM.x, DRUM.y, DRUM.front], Math.PI));
  const base = new Nook(parts, 'hard', [DRUM.x, 0, 0]);
  for (const z of [DRUM.front + 0.3, DRUM.front + 0.8])
    base.box([1.5, 0.78, 0.2], [0, 0.36, z], PALETTE.shellDark, 0.05);
  contactShade(parts, boxLoop(new Vector3(DRUM.x, 0, DRUM.front + 0.55), 1.7, 1.0, 0.2), {
    reachMeters: 0.5,
    strength: 0.75,
    detail: 0.35,
    steps: 3,
  });
  if (footing !== 'deck')
    base.box([1.7, 0.05, 0.62], [0, 0.03, DRUM.front - 0.16], shade(PALETTE.fitting, 1.3), 0.02);
}

/** Six bolts reach from the hub over the rim. One lever draws them all, or the door would leak. */
function addBolts(door: Nook): void {
  const { radius: r } = DRUM;
  for (let i = 0; i < 6; i += 1) {
    const arm = door.nook([0, 0, 0], [0, 0, (i * Math.PI) / 3 + 0.26]);
    arm.bar([0.1, 0, 0.32], [r * 0.72, 0, 0.21], 0.036, PALETTE.steel, 7);
    arm.bar([r * 0.72, 0, 0.21], [r + 0.06, 0, 0.02], 0.036, PALETTE.steel, 7);
    arm.box([0.16, 0.2, 0.2], [r + 0.05, 0, -0.03], PALETTE.shellDark, 0.008);
  }
  door.bar([0, 0, 0.26], [0, 0, 0.42], 0.15, PALETTE.shellDark, 14);
  door.box([0.09, 0.74, 0.07], [0.05, -0.24, 0.45], PALETTE.accent, 0.008, [0, 0, 0.35]);
}

/** Spent steam goes over to the gallery in a thick, lagged pipe, and dries there what it cleaned. */
function addSteam(parts: PartBin): void {
  const soft = new Nook(parts, 'canvas');
  const lagging = shade(PALETTE.canvas, 0.96);
  const [x, y, z] = [DRUM.x + 0.1, 2.86, -4.74];
  const end: Triple = [GALLERY.from - 0.06, y, -4.22];
  soft.cord(
    [
      [x, DRUM.y + 0.8, z],
      [x, y - 0.44, z],
      [x + 0.05, y - 0.24, z + 0.01],
      [x + 0.18, y - 0.08, z + 0.03],
      [x + 0.42, y, z + 0.07],
      [x + 0.9, y, z + 0.16],
      end,
    ],
    0.17,
    lagging,
    11,
  );
  const hard = new Nook(parts, 'hard');
  hard.bar([x, DRUM.y + 0.86, z], [x, DRUM.y + 1.0, z], 0.25, PALETTE.shellDark, 14);
  hard.bar([end[0] - 0.13, y, end[2]], end, 0.25, PALETTE.shellDark, 14);
  for (const at of [-1.95, -0.6]) {
    const deep = -4.58 + ((at + 2.05) * 0.36) / 2.44;
    soft.bar([at - 0.04, y, deep], [at + 0.04, y, deep], 0.186, PALETTE.webbing, 11);
    hard.bar([at, y, deep], [at, RAIL.y + 0.1, -RAIL.z], 0.026, PALETTE.steel, 6);
  }
}

export function addBack(parts: PartBin, footing: Footing): void {
  addGallery(parts, footing);
  addDrum(parts, footing);
  addSteam(parts);
  addCart(parts);
  for (const pull of PULLS) {
    const eye = pointOfPull(pull);
    const foot = plainAnchor(parts, footing, new Vector3(pull.x - 0.25, 0, -5.5));
    parts.add('canvas', rod(eye, foot, 0.018, 6), PALETTE.webbing);
    parts.add('fittings', button(eye, new Vector3(0, 0.3, -1), 0.1, 0.03, 12), PALETTE.steel);
  }
  const way = [
    [-8.6, -4.3],
    [-7.2, -5.6],
    [-5.2, -6.1],
    [-3.1, -6.0],
    [-1.4, -6.0],
    [-0.4, -5.5],
    [0.1, -4.9],
  ].map(([x, z]) => new Vector3(x, 0, z));
  troddenWay(parts, footing, way, 0.7);
  // Wind comes around the right end and drops what it carries at the corner of the gallery.
  dune(parts, footing, {
    at: new Vector3(9.75, 0, -4.55),
    reach: [1.7, 2.6, 1.15],
    height: 0.86,
    turnRadians: 0.12,
    seed: 2,
  });
}
