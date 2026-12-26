import { type Color, Vector3 } from 'three';
import { bent, laggedPipe } from '../../../../buildings/power-kit/lagging';
import { thinTube } from '../../../../buildings/power-kit/plain';
import type { Footing } from '../../contract';
import { blend, PALETTE, shade } from '../../kit/palette';
import { lerp, type PartBin, rod, smoothstep, softBox } from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import { dune, pressed, sheet, stepAt, steppedBox, troddenWay, turnedAlong } from '../../kit/yard';
import { beam, slab } from '../house/plain';
import { CRATE } from './form';
import { flange } from './pipes';

const at3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const [X, Y] = [at3(1, 0, 0), at3(0, 1, 0)];
const BACK = CRATE.z - CRATE.width / 2;

/** The vessel lies along x, as close behind the crate as an arm needs to reach its bolts. */
const VESSEL = { x: CRATE.x - 0.05, y: 1.12, z: BACK - 0.98, radius: 0.68, half: 1.72 } as const;

/**
 * Steam that turned the wheel is still warm. Behind the crate it becomes water again in a vessel as
 * long as the crate, and goes back into the rock. That is why the well does not run dry.
 */
function addCondenser(parts: PartBin): void {
  const { x, y, z, radius: r, half } = VESSEL;
  const middle = at3(x, y, z);
  const sides = 28;
  const outline: [number, number][] = [
    [0.12, -half - 0.24],
    [r * 0.62, -half - 0.17],
    [r * 0.92, -half - 0.03],
    [r, -half + 0.12],
    [r + 0.09, -half + 0.13],
    [r + 0.09, -half + 0.25],
    [r + 0.01, -half + 0.26],
  ];
  const mirrored = outline.map(([radius, along]): [number, number] => [radius, -along]).reverse();
  // The coat swells between three straps, and the space between them grows toward the pump.
  const straps = [-half + 0.26, -0.72, 0.28, half - 0.26];
  const coat = straps.slice(0, -1).flatMap((from, i): [number, number][] => {
    const to = straps[i + 1]!;
    const place = (u: number): number => lerp(from, to, u);
    const bays: [number, number][] = [
      [r + 0.06, place(0.12)],
      [r + 0.09, place(0.3)],
      [r + 0.09, place(0.7)],
      [r + 0.06, place(0.88)],
    ];
    if (i < 2) bays.push([r + 0.012, to - 0.045], [r + 0.012, to + 0.045]);
    return bays;
  });
  const all = [...outline, ...coat, ...mirrored];
  const isStrap = (step: number): boolean =>
    all[step]![0] < r + 0.02 && all[step + 1] !== undefined && all[step + 1]![0] < r + 0.02;
  const body = turnedAlong(middle, X, all, sides);
  parts.add('canvas', body, (_point, _normal, index) => {
    const step = stepAt(index, sides);
    const last = all.length - 1;
    if (step < 3 || (step >= last - 3 && step < last)) return PALETTE.shell;
    if (step < 6 || step >= last - 6) return PALETTE.shellDark;
    return isStrap(step) ? PALETTE.webbing : PALETTE.canvas;
  });
  // Two saddles carry it.
  for (const dx of [-1.05, 1.1]) {
    const saddle = steppedBox(
      at3(x + dx, -0.06, z),
      [0.34, 1.36, 0.06],
      [
        [0.08, 0],
        [0.08, 0.16],
        [0, 0.19],
        [-0.03, 0.72],
      ],
    );
    parts.add('hard', saddle.geometry, (_point, _normal, index) =>
      saddle.stepOf(index) < 1 ? PALETTE.fitting : PALETTE.shellDark,
    );
  }
  // One wide elbow brings the steam over from the turbine.
  const top = at3(x + 1.02, y + r, z);
  laggedPipe(
    parts,
    [
      at3(top.x, 1.86, BACK + 0.02),
      at3(top.x, 1.96, BACK - 0.22),
      at3(top.x, 2.32, BACK - 0.5),
      at3(top.x, 2.36, z + 0.16),
      at3(top.x, 2.12, z),
      at3(top.x, y + r - 0.04, z),
    ],
    { radius: 0.27, pitch: 0.5, sides: 16 },
  );
  flange(parts, at3(top.x, 1.86, BACK - 0.03), at3(0, 0, -1), 0.38, 8);
  flange(parts, top.clone().add(at3(0, 0.02, 0)), Y, 0.4, 8);
  addPump(parts);
}

/** What has become water collects at the low end, and a small pump sends it off. */
function addPump(parts: PartBin): void {
  const { x, y, z, radius, half } = VESSEL;
  const at = at3(x - half - 0.42, 0.42, z + 0.05);
  parts.add(
    'hard',
    steppedBox(
      at.clone().setY(-0.05),
      [0.62, 0.62, 0.05],
      [
        [0, 0],
        [0, 0.2],
        [-0.03, 0.22],
      ],
    ).geometry,
    PALETTE.fitting,
  );
  parts.add(
    'hard',
    turnedAlong(
      at,
      at3(0, 0, 1),
      [
        [0.12, -0.42],
        [0.17, -0.38],
        [0.17, -0.04],
        [0.24, -0.02],
        [0.24, 0.14],
        [0.1, 0.18],
      ],
      14,
    ),
    (_point, _normal, index) => (stepAt(index, 14) < 2 ? PALETTE.accent : PALETTE.shell),
  );
  const steel = (path: Vector3[]): void => {
    parts.add('fittings', thinTube(bent(path, 10), 0.065, 9), PALETTE.steel);
  };
  steel([
    at3(x - half + 0.3, y - radius + 0.02, z),
    at3(x - half + 0.25, 0.3, z),
    at3(x - half - 0.1, 0.24, z + 0.08),
    at.clone().add(at3(0.1, -0.08, 0.1)),
  ]);
  steel([
    at.clone().add(at3(0, 0.15, 0.08)),
    at.clone().add(at3(-0.02, 0.42, 0.12)),
    at.clone().add(at3(-0.1, 0.5, 0.45)),
    at3(at.x - 0.35, 0.62, -1.2),
    at3(at.x - 0.55, 0.45, -0.95),
  ]);
  // How much stands in the vessel can be read on a glass at its end.
  const gauge = at3(x - half - 0.2, y, z - 0.34);
  parts.add('hard', slab([0.05, 0.86, 0.12], gauge, {}), PALETTE.shellDark);
  parts.add(
    'hard',
    slab([0.02, 0.4, 0.06], gauge.clone().add(at3(-0.03, -0.2, 0)), {}),
    PALETTE.ink,
  );
  parts.add(
    'hard',
    slab([0.02, 0.34, 0.06], gauge.clone().add(at3(-0.03, 0.2, 0)), {}),
    PALETTE.linen,
  );
}

/** The deeper the rock, the darker, and the last of it is almost black. */
const DEPTHS: readonly Color[] = [
  blend(PALETTE.canvasSoil, PALETTE.clay, 0.35),
  PALETTE.canvasSoil,
  blend(PALETTE.ballast, PALETTE.shellInside, 0.5),
  blend(PALETTE.webbing, PALETTE.shell, 0.4),
  shade(PALETTE.shellDark, 1.05),
  shade(PALETTE.fitting, 0.95),
];
const rockAt = (share: number): Color => {
  const at = Math.min(0.999, Math.max(0, share)) * (DEPTHS.length - 1);
  const i = Math.floor(at);
  return blend(DEPTHS[i]!, DEPTHS[i + 1]!, at - i);
};

/** What the ground looks like in light: the foot of the heap runs out into it. */
const FLOOR: Color = shade(blend(PALETTE.canvasSoil, PALETTE.clay, 0.3), 0.84);

/**
 * All the rock that was in the hole lies beside it. What came up last came from the deepest place,
 * so the heap is the hole turned upside down: red below, black on top.
 */
function addCuttings(parts: PartBin, footing: Footing): void {
  if (footing === 'deck') return;
  const [x, z] = [-7.0, -1.35];
  // Two loads side by side, thrown from where the hole is.
  const cones = [
    { x: 0, z: 0, height: 1.12, reach: 1.72 },
    { x: -0.25, z: 1.0, height: 0.66, reach: 1.15 },
  ];
  const heightAt = (px: number, pz: number): number =>
    Math.max(
      ...cones.map((cone) => {
        const far = Math.hypot(px - cone.x, pz - cone.z) / cone.reach;
        // Loose rock slides at one slope, and its top is round.
        return cone.height * (1.06 - Math.sqrt(far * far * 1.13 + 0.012));
      }),
    );
  const sides = 24;
  const rows = [0.02, 0.14, 0.3, 0.48, 0.66, 0.84, 1].map((share) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      const uneven = 1 + 0.05 * Math.sin(angle * 5 + 1);
      const px = Math.cos(angle) * 1.62 * share * uneven;
      const pz = Math.sin(angle) * 1.95 * share * uneven + 0.18 * share;
      return at3(x + px, share === 1 ? -0.08 : heightAt(px, pz), z + pz);
    }),
  );
  parts.add(
    'hard',
    sheet(
      rows.map((row) => [...row, row[0]!]),
      Y,
    ),
    ({ y }) => blend(FLOOR, shade(rockAt(0.3 + y / 1.05), 0.66), smoothstep(0.03, 0.42, y)),
  );
  // Wind has begun to bury its foot.
  dune(parts, footing, {
    at: at3(x + 0.12, 0, z + 0.25),
    reach: [2.1, 1.42, 2.75],
    height: 0.5,
    sides: 18,
    seed: 8,
  });
}

/** Cores of the same rock lie in their trays, in the order in which they were drawn. */
function addCores(parts: PartBin): void {
  const [x0, x1, z0, tilt] = [-2.75, -0.25, -2.75, 0.5];
  const rows = 5;
  const on = (x: number, row: number, lift = 0): Vector3 =>
    at3(
      x,
      0.42 + row * 0.19 * Math.sin(tilt) * 1.25 + lift * Math.cos(tilt),
      z0 + row * 0.19 * Math.cos(tilt) - lift * Math.sin(tilt),
    );
  const middle = on((x0 + x1) / 2, (rows - 1) / 2, -0.07);
  const slope = Math.atan2(on(0, 1).y - on(0, 0).y, on(0, 1).z - on(0, 0).z);
  parts.add(
    'hard',
    slab([x1 - x0 + 0.1, 0.04, 1.02], middle, { rotation: [-slope, 0, 0] }),
    blend(PALETTE.wood, PALETTE.linen, 0.3),
  );
  for (const x of [x0 + 0.25, x1 - 0.25])
    for (const [row, out] of [
      [0, -0.12],
      [4, 0.1],
    ] as const)
      parts.add(
        'hard',
        beam(
          on(x, row, -0.06),
          on(x, row)
            .setY(-0.04)
            .add(at3(0, 0, out)),
          [0.07, 0.07],
          X,
        ),
        PALETTE.woodDark,
      );
  for (let row = 0; row <= rows; row += 1)
    parts.add(
      'hard',
      slab([x1 - x0 + 0.1, 0.09, 0.025], on((x0 + x1) / 2, row - 0.5, -0.01), {
        rotation: [-slope, 0, 0],
        hidden: ['bottom'],
      }),
      PALETTE.woodDark,
    );
  // It is read like a page, from the upper left.
  const pieces = [0, 0.23, 0.41, 0.68, 0.86, 1];
  for (let row = 0; row < rows; row += 1)
    for (let i = 0; i + 1 < pieces.length; i += 1) {
      if (row === 0 && i === 4) continue;
      const [a, b] = [lerp(x1, x0, pieces[i]!), lerp(x1, x0, pieces[i + 1]!)];
      parts.add(
        'hard',
        rod(on(a - 0.015, row, 0.02), on(b + 0.015, row, 0.02), 0.066, 7),
        rockAt((rows - 1 - row + pieces[i]!) / rows),
      );
    }
}

/** Long fields in the wall, between the vessel and the roof. */
function addWall(parts: PartBin): void {
  const middle = CRATE.lift + CRATE.height / 2;
  for (const [dx, width] of [
    [-1.32, 1.5],
    [0.28, 1.3],
    [1.72, 0.8],
  ] as const)
    parts.add(
      'hard',
      pressed(at3(CRATE.x + dx, middle, BACK + 0.002), X.clone().negate(), Y, [width, 1.4], 0.035),
      shade(PALETTE.shell, 1.07),
    );
  // The end where the power leaves: a door for the hand that throws the switch.
  const end = CRATE.x + CRATE.length / 2;
  parts.add(
    'hard',
    softBox([0.14, 0.86, 0.74], [end + 0.03, middle + 0.16, -0.42], 0.04),
    PALETTE.shellDark,
  );
  parts.add(
    'hard',
    pressed(at3(end + 0.099, middle + 0.16, -0.42), at3(0, 0, -1), Y, [0.6, 0.7], 0.025),
    PALETTE.shell,
  );
  parts.add(
    'hard',
    rod(at3(end + 0.16, middle + 0.06, -0.18), at3(end + 0.16, middle + 0.3, -0.18), 0.022, 7),
    PALETTE.accent,
  );
  parts.add(
    'hard',
    slab([0.34, 0.035, 0.9], [end + 0.16, middle + 0.68, -0.42], { rotation: [0, 0, -0.28] }),
    PALETTE.shellDark,
  );
}

export function addRear(parts: PartBin, footing: Footing): void {
  addCondenser(parts);
  addWall(parts);
  addCuttings(parts, footing);
  addCores(parts);
  const { x, z, half } = VESSEL;
  contactShade(parts, boxLoop(at3(x, 0, z), half * 2, 1.1, 0.3), {
    reachMeters: 0.6,
    strength: 0.6,
    detail: 0.4,
    steps: 3,
  });
  dune(parts, footing, {
    at: at3(x + 0.9, 0, z - 0.1),
    reach: [2.2, 2.4, 1.0],
    height: 0.3,
    seed: 5,
  });
  // Behind the screen that sheltered the drillers.
  dune(parts, footing, {
    at: at3(-3.1, 0, -1.75),
    reach: [1.9, 1.2, 0.95],
    height: 0.32,
    turnRadians: 0.75,
    seed: 2,
  });
  troddenWay(
    parts,
    footing,
    [
      at3(-4.4, 0, 1.25),
      at3(-2.9, 0, 2.05),
      at3(-1.2, 0, 2.15),
      at3(0.7, 0, 1.85),
      at3(2.4, 0, 2.2),
      at3(4.6, 0, 2.15),
      at3(6.5, 0, 1.5),
      at3(6.95, 0, -0.2),
    ],
    0.62,
  );
}
