import { Vector3 } from 'three';
import type { Footing } from '../../contract';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, loftLoops, type PartBin, roundedRectangle, softBox } from '../../kit/shapes';
import { boxLoop } from '../../kit/soft-ground';
import { plainLip, ringAt, thinTube, v } from '../../../../buildings/power-kit/plain';
import { dune, pressed, sheet } from '../../kit/yard';
import { slab } from '../house/plain';
import { CRATE, type RowForm } from './form';
import { DEEP_METERS, sunk } from './sunk';

/** Middle of the small light on the front of the crate. */
export const pilotLamp = (form: RowForm): Vector3 =>
  v(form.crateX - 0.36, CRATE.lift + CRATE.height - 0.15, CRATE.depth / 2 + 0.07);

/** How deep the small things beside the crate stand. They are short, so the ground below them is even. */
const BESIDE_METERS = 0.4;

const ROLL = { radius: 0.27, y: 0.66 } as const;

/** The crate that the sail came in, with its lid up, and what is left on the spindle. */
export function addCrate(parts: PartBin, form: RowForm, footing: Footing): void {
  const { width, height, depth, lift, radius } = CRATE;
  const x = form.crateX;
  const y = lift + height / 2;
  const outline = roundedRectangle(width, height, radius, 4);
  // Open above, between the two upper corners.
  const top = height / 2 - radius * 0.35;
  const wall = [...outline.slice(6), ...outline.slice(0, 4)].filter((p) => p.y < top);
  const at = (px: number, py: number, z: number): Vector3 => v(x + px, y + py, z);
  const half = depth / 2;
  const inner = 1 - 0.09 / (width / 2);
  const section = (z: number, share: number): Vector3[] =>
    wall.map((p) => at(p.x * share, p.y * (share < 1 ? 0.88 : 1), z));
  const line = [...wall];
  parts.add(
    'hard',
    loftLoops([section(-half, 1), section(half, 1)], { closed: false, orient: false }),
    PALETTE.shell,
  );
  parts.add(
    'hard',
    gridSurface([section(-half + 0.05, inner), section(half - 0.05, inner)], { flip: true }),
    shade(PALETTE.shellInside, 0.62),
  );
  // The rim of the opening.
  for (const end of [0, line.length - 1]) {
    const p = line[end]!;
    const px = Math.sign(p.x) * (Math.abs(p.x) - 0.03);
    parts.add(
      'hard',
      softBox([0.1, 0.05, depth - 0.02], [x + px, y + p.y + 0.012, 0], 0),
      PALETTE.shellDark,
    );
  }
  for (const side of [-1, 1]) {
    const face = (out: number, z: number): Vector3[] =>
      roundedRectangle(width + out * 2, height + out * 2, Math.max(0.09, radius + out), 3).map(
        (p) => at(side * p.x, p.y, side * (half + z)),
      );
    const isFront = side === 1;
    const steps: [number, number, number][] = [
      [0.026, -0.1, 0],
      [0.03, 0.02, 0],
      [-0.07, 0.034, 0],
      [-0.1, -0.01, 1],
      ...(isFront
        ? ([
            [-0.24, -0.01, 1],
            [-0.27, -0.045, 1],
          ] as [number, number, number][])
        : []),
    ];
    parts.add(
      'hard',
      loftLoops(
        steps.map(([out, z]) => face(out, z)),
        { capEnd: true, orient: false },
      ),
      (p) =>
        Math.abs(Math.abs(p.z) - half) < 0.03 && Math.abs(p.x - x) < width / 2 - 0.085
          ? PALETTE.shell
          : PALETTE.shellDark,
    );
  }
  addSpindle(parts, x, half);
  addInverter(parts, x + width / 2, y);
  addLid(parts, x, y + top);
  // A pilot lamp tells from afar whether the row delivers.
  const lamp = pilotLamp(form);
  parts.add('hard', softBox([0.2, 0.09, 0.07], [lamp.x, lamp.y, half + 0.02], 0), PALETTE.fitting);
  parts.add(
    'glow',
    softBox([0.15, 0.045, 0.02], [lamp.x, lamp.y - 0.005, half + 0.056], 0),
    PALETTE.linen,
  );
  // What the row is for: one thick cable leaves the crate and goes under the ground.
  const out = v(x + width / 2, 0.42, half - 0.6);
  const box = v(out.x + 0.6, 0, out.z + 0.3);
  // It goes below through a box that lies half in the soil, under a lid one can lift.
  parts.add(
    'hard',
    slab([0.34, 0.18 + BESIDE_METERS, 0.44], box.clone().setY((0.18 - BESIDE_METERS) / 2), {
      hidden: ['bottom'],
    }),
    PALETTE.shellDark,
  );
  parts.add(
    'hard',
    slab([0.4, 0.05, 0.5], box.clone().setY(0.2), { hidden: ['bottom'] }),
    PALETTE.shell,
  );
  parts.add(
    'hard',
    thinTube(
      [
        out.clone().add(v(-0.05, 0, 0)),
        out.clone().add(v(0.16, 0, 0.02)),
        out.clone().add(v(0.29, -0.13, 0.08)),
        v(out.x + 0.36, 0.12, out.z + 0.16),
        v(box.x - 0.1, 0.08, out.z + 0.26),
      ],
      0.036,
      6,
    ),
    PALETTE.rubber,
  );
  // The ground falls away under so long a crate. Its runners arrive with it, and what fills the gap
  // below them is a part of its own, which `src/making` can bring later.
  for (const [low, high, inset] of [
    [-0.18, lift + 0.05, 0.16],
    [-DEEP_METERS, -0.17, 0.2],
  ] as const)
    parts.add(
      'hard',
      slab([width - inset, high - low, depth - inset], [x, (low + high) / 2, 0], {
        hidden: ['top', 'bottom'],
      }),
      footing === 'ice' ? PALETTE.ballast : PALETTE.fitting,
    );
  addCare(parts, x, half);
  plainLip(
    sunk(parts),
    footing,
    boxLoop(v(x, 0, 0), width - 0.1, depth - 0.1, 0.12).filter((_, i) => i % 3 !== 1),
    {
      height: 0.17,
      reach: 0.5,
      seed: 3,
    },
  );
  // The crate is the first thing that the wind meets behind the row, and sand comes to rest there.
  dune(sunk(parts), footing, {
    at: v(x + 0.35, 0, -half - 0.05),
    reach: [1.1, 1.9, 1.1],
    height: 0.42,
    sides: 8,
    seed: 4,
  });
}

/** Who turns the crank stands on a block of wood, and hangs the cloth that wipes the film beside it. */
function addCare(parts: PartBin, x: number, half: number): void {
  const top = 0.36;
  parts.add(
    'hard',
    slab([0.72, top + BESIDE_METERS, 0.28], [x - 0.12, (top - BESIDE_METERS) / 2, half + 0.25], {
      rotation: [0, 0.07, 0],
      hidden: ['bottom', 'back'],
    }),
    (_p, n) => (n.y > 0.5 ? blend(PALETTE.wood, PALETTE.linen, 0.25) : PALETTE.woodDark),
  );
  // Over the edge of the crate, and down in folds that open toward its hem.
  const edge = CRATE.lift + CRATE.height;
  const hang = [
    [edge + 0.03, -0.12],
    [edge + 0.035, 0.04],
    [edge - 0.06, 0.075],
    [edge - 0.5, 0.09],
  ] as const;
  const cloth = hang.map(([y, z], row) =>
    Array.from({ length: 7 }, (_, i) => {
      const fold = (row / 3) * (i % 2 ? 0.032 : 0);
      const wide = 0.32 - 0.02 * row;
      const low = row === 3 ? 0.07 * Math.sin(i * 0.9 + 0.5) : 0;
      return v(x + 0.37 + (i / 6 - 0.5) * wide, y - low, half + z + fold);
    }),
  );
  parts.add('canvas', sheet(cloth, v(0, 0.3, 1)), (_p, _n, index) =>
    shade(
      blend(PALETTE.linen, PALETTE.canvasSoil, index >= 21 ? 0.55 : 0.1),
      (index % 7) % 2 ? 1 : 0.8,
    ),
  );
}

/**
 * Outside, where it stays cool, current that comes in pulses is made even: a dark box with deep
 * fins between two pressed fields. Everything behind the row leads here.
 */
function addInverter(parts: PartBin, wall: number, y: number): void {
  const [out, up] = [v(0, 0, -1), v(0, 1, 0)];
  for (const z of [-1.75, 0.05])
    parts.add(
      'hard',
      pressed(v(wall - 0.004, y - 0.03, z), out, up, [z < -1 ? 1.35 : 1.3, 0.58], 0.03),
      shade(PALETTE.shell, 1.08),
    );
  const z = 1.45;
  parts.add(
    'hard',
    slab([0.1, 0.66, 1.05], [wall + 0.04, y + 0.02, z], { hidden: ['left'] }),
    PALETTE.shellDark,
  );
  for (let i = 0; i < 7; i += 1)
    parts.add(
      'hard',
      slab([0.13, 0.54, 0.04], [wall + 0.15, y + 0.02, z - 0.42 + i * 0.14], {
        hidden: ['left', 'bottom'],
      }),
      PALETTE.shellInside,
    );
}

function addSpindle(parts: PartBin, x: number, half: number): void {
  const at = v(x, ROLL.y, 0);
  const sides = 9;
  const ring = (z: number, r: number): Vector3[] =>
    ringAt(v(0, 0, 0), r, 0, sides).map((p) => v(at.x + p.x, at.y + p.z, z));
  parts.add(
    'canvas',
    gridSurface(
      [ring(-2.5, 0.2), ring(-2.5, ROLL.radius), ring(2.5, ROLL.radius), ring(2.5, 0.2)],
      { closed: true },
    ),
    PALETTE.canvas,
  );
  // A crank takes the row in when a storm is announced.
  const hub = v(x, ROLL.y, half + 0.02);
  parts.add(
    'fittings',
    thinTube([v(x, ROLL.y, half - 0.1), hub.clone().setZ(half + 0.1)], 0.045, 8),
    PALETTE.steel,
  );
  const arm = v(x + 0.2, ROLL.y - 0.17, half + 0.08);
  parts.add('fittings', thinTube([hub.clone().setZ(half + 0.08), arm], 0.018, 5), PALETTE.steel);
  parts.add('hard', thinTube([arm, arm.clone().setZ(half + 0.24)], 0.024, 7), PALETTE.accent);
}

/** The lid stands open over the roll. Whatever falls from the sky lands on it. */
function addLid(parts: PartBin, x: number, y: number): void {
  const { width, depth } = CRATE;
  const tilt = 0.62;
  const hinge = v(x + width / 2 - 0.03, y + 0.03, 0);
  const [cos, sin] = [Math.cos(tilt), Math.sin(tilt)];
  const on = (across: number, up: number, z: number): Vector3 =>
    v(hinge.x - across * cos + up * sin, hinge.y + across * sin + up * cos, z);
  const plan = (out: number, up: number): Vector3[] =>
    roundedRectangle(width - 0.04 + out * 2, depth + out * 2, 0.2 + out, 2).map((p) =>
      on(p.x + width / 2 - 0.02, up, p.y),
    );
  parts.add(
    'hard',
    loftLoops(
      [
        plan(-0.14, 0.03),
        plan(-0.11, 0),
        plan(0, 0),
        plan(0.012, 0.05),
        plan(-0.02, 0.09),
        plan(-0.16, 0.09),
        plan(-0.2, 0.06),
      ],
      {
        capStart: true,
        capEnd: true,
      },
    ),
    (_p, n) => (n.y < -0.2 ? PALETTE.shellInside : PALETTE.shell),
  );
  // Seen from outside it is the largest face of the row, so it is stiffened like the walls.
  const [aside, up] = [v(0, 0, -1), on(1, 0, 0).sub(on(0, 0, 0))];
  for (const [z, long] of [
    [-1.62, 1.45],
    [0.0, 1.5],
    [1.62, 1.45],
  ] as const)
    parts.add(
      'hard',
      pressed(on(width / 2 - 0.02, 0.063, z), aside, up, [long, 0.72], 0.045),
      shade(PALETTE.shell, 1.08),
    );
  for (const z of [-2.35, 2.35])
    parts.add(
      'fittings',
      thinTube([v(x - 0.1, y - 0.02, z), on(width * 0.72, 0.02, z)], 0.02, 5),
      PALETTE.steel,
    );
}
