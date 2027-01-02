import { Vector3 } from 'three';
import { bent, laggedPipe } from '../../../../buildings/power-kit/lagging';
import { thinTube } from '../../../../buildings/power-kit/plain';
import type { Footing } from '../../contract';
import { blend, PALETTE, shade } from '../../kit/palette';
import { lerp, type PartBin, rod } from '../../kit/shapes';
import { circleLoop, contactShade } from '../../kit/soft-parts';
import { dune, pressed, stepAt, turnedAlong } from '../../kit/yard';
import { cap, slab } from '../house/plain';
import { BALLS, CELLS, DOOR } from './form';
import { collarOf } from './balls';
import { HEADER, placeInCage } from './pipes';
import { block, depthOf, pile } from './sunk';

const at3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const [X, Y] = [at3(1, 0, 0), at3(0, 1, 0)];

/** Middle of the hatch in the left end, and how large it is. */
const HATCH = { x: CELLS.x - CELLS.length / 2, y: 1.58, z: 2.26, radius: 0.81 } as const;

/**
 * The plates in which water is split wear out, and the whole stack is drawn out along the crate. So its
 * left end is one round hatch, as large as the wall allows, held by clamps.
 */
function addHatch(parts: PartBin): void {
  const { x, y, z, radius: r } = HATCH;
  const middle = at3(x, y, z);
  const out = X.clone().negate();
  const sides = 26;
  parts.add(
    'hard',
    turnedAlong(
      middle,
      out,
      [
        [r + 0.1, -0.06],
        [r + 0.1, 0.05],
        [r + 0.07, 0.08],
        [r - 0.02, 0.08],
        [r - 0.03, 0.05],
        [r - 0.03, 0.12],
        [r - 0.08, 0.17],
        [r * 0.72, 0.22],
        [r * 0.38, 0.26],
        [r * 0.2, 0.265],
      ],
      sides,
    ),
    (_point, _normal, index) => {
      const step = stepAt(index, sides);
      return step < 5 ? PALETTE.shellDark : blend(PALETTE.canvas, PALETTE.shell, 0.12);
    },
  );
  const on = (angle: number, reach: number, far: number): Vector3 =>
    middle.clone().add(at3(-far, Math.sin(angle) * reach, Math.cos(angle) * reach));
  // Clamps hold it all around, and leave a gap where it hangs on its hinge.
  for (let i = 0; i < 9; i += 1) {
    const angle = Math.PI + ((i + 1.5) / 11) * Math.PI * 2;
    const [root, tip] = [on(angle, r + 0.07, 0.11), on(angle, r - 0.14, 0.2)];
    parts.add('hard', rod(root, tip, 0.036, 5), PALETTE.fitting);
    parts.add('fittings', cap(on(angle, r + 0.02, 0.15), out, 0.045, 0.06), PALETTE.steel);
  }
  for (const dy of [-0.3, 0.3]) {
    parts.add(
      'hard',
      slab([0.07, 0.13, 0.62], at3(x - 0.24, y + dy, z - 0.66), { hidden: ['front'] }),
      PALETTE.fitting,
    );
    parts.add(
      'hard',
      rod(at3(x - 0.17, y + dy - 0.1, 1.36), at3(x - 0.17, y + dy + 0.1, 1.36), 0.055, 10),
      PALETTE.fitting,
    );
  }
  // The clamps close it. Two hands need only a bar to pull, at the side that swings.
  const grip = (dy: number, far: number): Vector3 => middle.clone().add(at3(-far, dy, 0.44));
  parts.add('hard', rod(grip(-0.3, 0.36), grip(0.3, 0.36), 0.03, 8), PALETTE.accent);
  for (const dy of [-0.24, 0.24])
    parts.add('hard', rod(grip(dy, 0.15), grip(dy, 0.36), 0.022, 6), PALETTE.fitting);
  parts.add('fittings', rod(on(0, 0, 0.24), on(0, 0, 0.3), 0.09, 12), PALETTE.steel);
}

/** Half a ton comes out of that hatch, on two timbers that lead away from it. */
function addSlide(parts: PartBin, footing: Footing): void {
  const low = footing === 'deck' ? 0.05 : 0;
  const deep = depthOf(footing);
  for (const x of [-6.15, -6.85, -7.5])
    parts.add(
      'hard',
      slab([0.2, 0.14 + deep, 1.42 - 0.08 * Math.sin(x * 9)], [x, low - deep / 2, 2.22], {
        hidden: ['bottom'],
      }),
      PALETTE.woodDark,
    );
  for (const [i, z] of [1.74, 2.7].entries())
    parts.add(
      'hard',
      slab([1.72, 0.12, 0.14], [-6.82 - 0.06 * i, low + 0.13, z], {
        rotation: [0, 0.015 - 0.03 * i, 0],
        hidden: ['bottom'],
      }),
      shade(PALETTE.wood, 0.92),
    );
}

/** A ring with bolts where a pipe ends in something. */
function flange(parts: PartBin, at: Vector3, out: Vector3, radius: number): void {
  const end = at.clone().addScaledVector(out, 0.07);
  parts.add('hard', rod(at.clone().addScaledVector(out, -0.07), end, radius, 8), PALETTE.fitting);
}

/** A valve on a pipe: its stem, and the wheel that a glove turns. */
function valve(parts: PartBin, at: Vector3, out: Vector3, radius = 0.14): void {
  const wheel = at.clone().addScaledVector(out, 0.24);
  parts.add('fittings', rod(at, wheel, 0.024, 6), PALETTE.steel);
  parts.add(
    'hard',
    turnedAlong(
      wheel,
      out,
      [
        [radius - 0.035, -0.018],
        [radius, -0.018],
        [radius, 0.018],
        [radius - 0.035, 0.018],
        [radius - 0.035, -0.018],
      ],
      10,
    ),
    PALETTE.accent,
  );
}

/**
 * Bottles are filled from here: a tall vessel in which the pressure rests. One pipe brings the gas
 * over the roof, one goes to the bottles, and one to the nearest ball, so that each can be followed.
 */
function addFilling(parts: PartBin, footing: Footing, fill: number): void {
  const wall = DOOR.x + DOOR.width / 2;
  const foot = at3(wall + 0.66, 0, 1.92);
  const sides = 18;
  const cream = blend(PALETTE.linen, PALETTE.canvas, 0.5);
  parts.add(
    'hard',
    turnedAlong(
      foot,
      Y,
      [
        [0.3, 0.34],
        [0.44, 0.46],
        [0.46, 0.56],
        [0.46, 2.72],
        [0.46, 2.92],
        [0.44, 3.04],
        [0.34, 3.18],
        [0.14, 3.26],
        [0.09, 3.27],
        [0.09, 3.4],
      ],
      sides,
    ),
    (_point, _normal, index) => {
      const step = stepAt(index, sides);
      // The same green band as on the bottles that it fills.
      return step === 3 ? PALETTE.shell : step > 6 ? PALETTE.fitting : cream;
    },
  );
  block(parts, footing, [foot.x, foot.z], [1.12, 1.12], 0.1);
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2 + 0.5;
    const top = foot.clone().add(at3(Math.sin(angle) * 0.4, 0.62, Math.cos(angle) * 0.4));
    parts.add('hard', rod(top.clone().setY(0.08), top, 0.055, 7), PALETTE.shellDark);
  }
  for (const y of [1.1, 2.3]) {
    parts.add(
      'hard',
      slab([0.24, 0.12, 0.3], [wall + 0.1, y, foot.z], { hidden: ['left'] }),
      PALETTE.fitting,
    );
    parts.add(
      'canvas',
      turnedAlong(
        foot.clone().setY(y),
        Y,
        [
          [0.475, -0.045],
          [0.475, 0.045],
        ],
        sides,
      ),
      PALETTE.webbing,
    );
  }
  contactShade(parts, circleLoop(foot.clone(), 0.6, 12), {
    reachMeters: 0.4,
    strength: 0.6,
    detail: 0.5,
    steps: 2,
  });

  const pipe = (stops: readonly Vector3[], count: number, radius = 0.07): void => {
    parts.add('hard', thinTube(bent(stops, count), radius, 8), PALETTE.shell);
  };
  // In from the roof of the lock.
  const roof = at3(wall - 0.55, DOOR.top + 0.06, foot.z);
  const crown = foot.clone().setY(3.4);
  pipe(
    [
      roof,
      roof.clone().setY(3.5),
      roof.clone().add(at3(0.2, 0.75, 0)),
      crown.clone().add(at3(-0.2, 0.36, 0)),
      crown.clone().add(at3(0, 0.16, 0)),
      crown,
    ],
    14,
  );
  flange(parts, roof, Y, 0.17);
  flange(parts, crown, Y, 0.14);

  // Out to the bottles, along the bar that carries their fillers.
  const header = placeInCage(-0.95, HEADER.y, HEADER.z);
  const tap = foot.clone().add(at3(0.1, header.y, 0.44));
  pipe(
    [
      tap,
      tap.clone().add(at3(0, 0, 0.3)),
      tap
        .clone()
        .lerp(header, 0.5)
        .add(at3(-0.16, 0, 0.1)),
      header.clone().add(at3(-0.25, 0, -0.03)),
      header,
    ],
    12,
    0.05,
  );
  flange(parts, tap, at3(0, 0, 1), 0.12);

  // And back to the last ball, in a soft coat, because the ball moves in the wind.
  const collar = collarOf(fill);
  const mouth = foot.clone().add(at3(0.46, 2.12, 0));
  laggedPipe(
    parts,
    [
      mouth,
      mouth.clone().add(at3(0.4, -0.02, -0.06)),
      mouth
        .clone()
        .lerp(collar.point, 0.55)
        .add(at3(0.36, -0.22, 0)),
      collar.point.clone().addScaledVector(collar.out, 0.45),
      collar.point,
    ],
    { radius: 0.1, pitch: 0.55, sides: 7, color: PALETTE.ballast },
  );
  flange(parts, mouth, X, 0.19);
  flange(parts, collar.point, collar.out, 0.24);
  valve(parts, mouth.clone().add(at3(0.24, 0, 0)), Y);
}

/** Middle of the cooler, how wide it is, and between which heights it unfolds. */
const COOLER = {
  x: -2.42,
  z: 0.62,
  width: 1.8,
  from: 2.5,
  to: 6.1,
  leaves: 6,
  deep: 0.21,
} as const;

/**
 * A third of the current that splits water becomes heat. A cooler that came folded like a paper fan
 * was drawn up on two poles and gives it to the sky, in the gap between two balls. Air is too thin
 * here to carry much away, so it is large, and it stands higher than all that would shade it.
 */
function addCooler(parts: PartBin, footing: Footing): void {
  const { x, z, width, from, to, leaves, deep } = COOLER;
  const wall = CELLS.z - CELLS.width / 2;
  const fold = (k: number): Vector3 =>
    at3(x, lerp(from, to, k / leaves), z + (k % 2 ? deep : -deep));
  const left = X.clone().negate();
  for (let k = 0; k < leaves; k += 1) {
    const [low, high] = [fold(k), fold(k + 1)];
    const up = high.clone().sub(low);
    const long = up.length();
    up.normalize();
    const middle = low.clone().lerp(high, 0.5);
    const tilt = Math.atan2(up.z, up.y);
    parts.add(
      'hard',
      slab([width, long, 0.036], middle, { rotation: [tilt, 0, 0] }),
      PALETTE.shellDark,
    );
    for (const right of [X, left]) {
      const out = right.clone().cross(up).normalize();
      parts.add(
        'hard',
        pressed(
          middle.clone().addScaledVector(out, 0.018),
          right,
          up,
          [width - 0.12, long - 0.1],
          0.03,
        ),
        shade(PALETTE.shellInside, 0.96),
      );
    }
  }
  for (let k = 0; k <= leaves; k += 1) {
    const at = fold(k);
    const half = width / 2 + (k % 2 ? 0.03 : 0.1);
    parts.add(
      'hard',
      rod(at.clone().setX(x - half), at.clone().setX(x + half), 0.034, 7),
      PALETTE.fitting,
    );
  }
  for (const side of [-1, 1]) {
    const px = x + side * (width / 2 + 0.1);
    const foot = at3(px, 0, z - deep);
    pile(parts, footing, [foot.x, foot.z], 0.1);
    parts.add('hard', rod(foot, foot.clone().setY(to + 0.14), 0.048, 9), PALETTE.shellDark);
    parts.add(
      'hard',
      rod(at3(px, 2.35, z - deep), at3(px, 2.35, wall + 0.02), 0.03, 6),
      PALETTE.shellDark,
    );
  }
  addCoil(parts, fold);
}

/**
 * The water in the cooler. It comes out of the roof hot, runs to and fro over the leaves on its way
 * up, and goes back cool on the other side, so the color of the coil tells what the fan is for.
 */
function addCoil(parts: PartBin, fold: (k: number) => Vector3): void {
  const { x, width, leaves } = COOLER;
  const reach = width / 2 - 0.2;
  const path: Vector3[] = [];
  const runs = 2 * leaves;
  for (let run = 0; run < runs; run += 1) {
    const k = Math.floor(run / 2);
    const [low, high] = [fold(k), fold(k + 1)];
    const out = X.clone().cross(high.clone().sub(low)).normalize();
    const at = low.lerp(high, run % 2 ? 0.74 : 0.26).addScaledVector(out, 0.095);
    const side = run % 2 ? -1 : 1;
    path.push(at.clone().setX(x + side * reach), at.clone().setX(x - side * reach));
  }
  const roof = at3(0, CELLS.lift + CELLS.height + 0.02, CELLS.z - 0.75);
  const lead = (px: number, to: Vector3): Vector3[] => [
    roof.clone().setX(px),
    roof.clone().setX(px).setY(3.45),
    at3(px, 3.62, roof.z - 0.18),
    at3(px, 3.62, to.z + 0.2),
    at3(px, 3.56, to.z + 0.03),
  ];
  const sides = 6;
  const hot = PALETTE.clay;
  const cool = blend(PALETTE.ink, PALETTE.shellInside, 0.35);
  // Runs and bends are straight pieces, because one tube grows flat where it turns this sharply.
  for (let i = 0; i + 1 < path.length; i += 1)
    parts.add(
      'hard',
      rod(path[i]!, path[i + 1]!, 0.05, 5),
      blend(hot, cool, i / (path.length - 2)),
    );
  // The hot lead meets the coil where the leaves clear the roof, the cool one comes down beside them.
  const first = path[0]!;
  const last = path[path.length - 1]!;
  const hotSide = x + width / 2 - 0.02;
  const coldSide = x - width / 2 + 0.02;
  parts.add(
    'hard',
    thinTube([...lead(hotSide, first), first.clone().setX(hotSide), first], 0.055, sides),
    hot,
  );
  parts.add(
    'hard',
    thinTube(
      [
        ...lead(coldSide, last),
        last
          .clone()
          .setX(coldSide)
          .setZ(last.z + 0.02),
        last,
      ],
      0.055,
      sides,
    ),
    cool,
  );
  for (const px of [hotSide, coldSide]) flange(parts, roof.clone().setX(px), Y, 0.16);
}

/** The lid that one steps on lies on a block, and so does the step before it. */
function addDoorstep(parts: PartBin, footing: Footing): void {
  const { x, front, depth, width } = DOOR;
  block(parts, footing, [x, front - depth / 2], [width - 0.3, depth - 0.3], 0.19, { buried: true });
  block(parts, footing, [x, front + 0.42], [width - 0.5, 0.72], 0.27, { buried: true });
  block(parts, footing, [x, front + 1.03], [1.26, 0.31], 0.19);
}

export function addSides(parts: PartBin, footing: Footing, fill: number): void {
  addHatch(parts);
  addSlide(parts, footing);
  addFilling(parts, footing, fill);
  addDoorstep(parts, footing);
  addCooler(parts, footing);
  // Wind that squeezes past the last two balls lets go of its sand behind them.
  dune(parts, footing, {
    at: at3(2.5, 0, BALLS.z - 0.75),
    reach: [2.6, 2.4, 1.9],
    height: 0.85,
    turnRadians: 0.2,
    seed: 6,
  });
}
