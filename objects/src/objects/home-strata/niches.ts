import { type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import type { PartBin } from '../../kit/shapes';
import type { Colors, Form } from './form';
import { BAMBOO, Furnisher, REED } from './furniture';
import type { Hole } from './openings';
import { addRoundWindow, sheet, tunnel } from './reveals';

type Triple = [number, number, number];

const BEHIND = 0.1;
const FLARE = 0.03;

/** How far behind the face the glass of a small window lies. */
export const smallGlass = (form: Form): number => (form.about.isFrigid ? 0.5 : 0.26);

/** A lit thing that somebody has put behind a small window. Sizes are shares of the opening. */
interface Scene {
  paint: (colors: Colors) => Color;
  deep: number;
  add: (kit: Furnisher, size: { a: number; b: number }, colors: Colors) => void;
}

/**
 * A small window belongs to a hollow in the wall, not to a room: earth is thick here, and a lamp
 * with one thing beside it is all that anybody wants to see from outside. Returns where the lamp is.
 */
export function addSmallWindow(
  parts: PartBin,
  form: Form,
  colors: Colors,
  hole: Hole,
  index: number,
): Vector3 {
  const { wall, about } = form;
  const { paint, deep, add } = (SCENES[about.plan][index] ?? SCENES[0][2])!;
  const glass = smallGlass(form);
  const back = paint(colors);
  addRoundWindow(parts, form, colors, hole, {
    wedgeCount: Math.round((hole.a + hole.b) * 17),
    width: 0.1,
    glass,
    behind: BEHIND,
    flare: FLARE,
    isSmall: true,
    paint: colors.plaster,
  });
  const start = glass + 0.012 + BEHIND;
  const steps = 40;
  const cup = tunnel(
    wall,
    hole,
    [
      [FLARE, start],
      [0.07, start + 0.02],
      [0.09, start + deep * 0.5],
      [0.05, start + deep * 0.85],
      [-0.03, start + deep],
    ],
    steps,
    0.01,
  );
  parts.add('den', cup, shade(back, 0.92));
  parts.add(
    'den',
    sheet(wall, { ...hole, a: hole.a - 0.03, b: hole.b - 0.03 }, start + deep - 0.002, steps),
    back,
  );
  const { at, right, out } = wall.station(hole.s);
  const face = wall.atHeight(hole.s, hole.y).sub(at).dot(out);
  // Its space begins on the sill, a hand behind the pane: x to the right, z out of the window.
  const sill = hole.b * 0.8;
  const origin = at
    .clone()
    .addScaledVector(out, face - start - 0.08)
    .setY(hole.y - sill);
  const kit = new Furnisher(parts, new Vector3(), 'den', { origin, right, out });
  const wide = Math.sqrt(Math.max(0, 1 - 0.8 ** hole.power)) * hole.a;
  kit.box([wide * 2 + 0.3, 0.03, 0.3], [0, -0.015, 0], colors.clay, 0.01);
  add(kit, { a: hole.a, b: hole.b }, colors);
  const lamp: Triple = [hole.a * 0.42, sill + hole.b * 0.42, -deep * 0.4];
  const globe = Math.min(0.075, hole.b * 0.26);
  kit.turned(
    [
      [globe * 0.3, -globe],
      [globe * 0.85, -globe * 0.5],
      [globe, 0],
      [globe * 0.85, globe * 0.5],
      [globe * 0.3, globe],
    ],
    lamp,
    PALETTE.linen,
    18,
    'lantern',
  );
  kit.bar(
    [lamp[0], lamp[1] + globe, lamp[2]],
    [lamp[0], lamp[1] + globe + hole.b, lamp[2]],
    0.005,
    PALETTE.webbing,
    5,
  );
  return origin
    .clone()
    .addScaledVector(right, lamp[0])
    .addScaledVector(out, lamp[2] + 0.1)
    .setY(origin.y + lamp[1]);
}

/** Small houses of clay with a light in each: a child's idea of the place it knows. */
function addTown(kit: Furnisher, { a, b }: { a: number; b: number }, colors: Colors): void {
  const size = Math.min(a, b * 1.3);
  for (const [x, z, r, color] of [
    [-0.42, 0.02, 0.36, PALETTE.linen],
    [0.22, 0.03, 0.27, colors.clay],
    [-0.02, -0.12, 0.3, PALETTE.wool],
  ] as const) {
    const round = r * size;
    kit.turned(
      [
        [round, 0],
        [round * 0.96, round * 0.45],
        [round * 0.72, round * 0.86],
        [round * 0.3, round * 1.08],
        [0.002, round * 1.12],
      ],
      [x * size * 1.4, 0, z],
      color,
      20,
    );
    kit.turned(
      [
        [round * 0.24, 0],
        [round * 0.24, 0.004],
      ],
      [x * size * 1.4 + round * 0.1, round * 0.5, z + round * 0.93],
      PALETTE.linen,
      12,
      'lantern',
      [Math.PI / 2, 0, 0],
    );
  }
}

/** A hen of clay, as large as two fists. There are hens in the greenhouses. */
function addHen(kit: Furnisher, [x, y, z]: Triple, size: number, { clay }: Colors): void {
  const body: [number, number][] = [
    [0.2, 0],
    [0.52, 0.12],
    [0.62, 0.36],
    [0.5, 0.66],
    [0.3, 0.9],
    [0.26, 1.16],
    [0.2, 1.3],
    [0.02, 1.36],
  ];
  kit.turned(
    body.map(([r, h]): [number, number] => [r * size, h * size]),
    [x, y, z],
    PALETTE.linen,
    20,
  );
  kit.box(
    [0.5 * size, 0.42 * size, 0.1 * size],
    [x - 0.55 * size, y + 0.62 * size, z],
    clay,
    0.012,
    [0, 0, 0.7],
  );
  kit.box([0.26 * size, 0.2 * size, 0.07 * size], [x, y + 1.4 * size, z], PALETTE.wool, 0.01);
  kit.box(
    [0.2 * size, 0.09 * size, 0.09 * size],
    [x + 0.3 * size, y + 1.1 * size, z],
    PALETTE.accent,
    0.009,
  );
}

const SCENES: Record<0 | 1, readonly Scene[]> = {
  0: [
    {
      paint: ({ plaster }) => blend(PALETTE.ink, plaster, 0.32),
      deep: 0.42,
      add: (kit, { a, b }, { clay }) => {
        kit.pot([-0.12 * a, 0, 0], 0.3 * a, 0.42 * b, blend(clay, PALETTE.linen, 0.45));
        kit.plant([-0.12 * a, 0.4 * b, 0], {
          leaves: 13,
          height: b * 0.95,
          reach: a * 0.62,
          width: 0.034,
          droop: 0.05,
          seed: 2.2,
        });
      },
    },
    { paint: ({ clay }) => blend(PALETTE.accent, clay, 0.35), deep: 0.36, add: addTown },
    {
      paint: ({ plaster }) => blend(PALETTE.leafDark, plaster, 0.3),
      deep: 0.32,
      add: (kit, { a, b }) => {
        kit.jug([-0.25 * a, 0, 0], 0.4 * a, 1.05 * b, PALETTE.linen, 0.4);
      },
    },
  ],
  1: [
    {
      // Somebody sleeps here: a bed in the thickness of the earth, and a hen that watches.
      paint: ({ plaster }) => blend(PALETTE.ink, plaster, 0.22),
      deep: 0.8,
      add: (kit, { a, b }, colors) => {
        kit.box([a * 2.2, 0.16, 0.5], [0, 0.04, -0.42], PALETTE.linen, 0.06, [0, 0, 0], 2);
        kit.box([a * 1.3, 0.17, 0.52], [0.4 * a, 0.06, -0.41], PALETTE.wool, 0.06, [0, 0, 0], 2);
        kit.box(
          [a * 0.2, 0.175, 0.525],
          [0.1 * a, 0.062, -0.41],
          PALETTE.accent,
          0.06,
          [0, 0, 0],
          2,
        );
        kit.cushion([a * 0.7, 0.16, 0.36], [-0.68 * a, 0.2, -0.42], PALETTE.linen, [0, 0, 0.3]);
        addHen(kit, [-0.3 * a, 0, 0], Math.min(0.19, b * 0.34), colors);
      },
    },
    { paint: ({ clay }) => blend(PALETTE.accent, clay, 0.35), deep: 0.36, add: addTown },
  ],
};

/** Reed and bamboo in a tall jar, for those who live far from both. */
export function addReeds(kit: Furnisher, at: Triple, high: number, color: Color): void {
  const [x, y, z] = at;
  kit.jug(at, high * 0.14, high * 0.42, color, 0.42);
  for (let i = 0; i < 7; i += 1) {
    const turn = i * 2.4;
    const tip: Triple = [
      x + Math.cos(turn) * high * 0.16,
      y + high * (0.8 + 0.05 * (i % 4)),
      z + Math.sin(turn) * high * 0.12,
    ];
    kit.bar([x, y + high * 0.38, z], tip, 0.0045, i % 2 ? REED : BAMBOO, 4);
    kit.bar(tip, [tip[0] * 1.002, tip[1] + high * 0.09, tip[2]], 0.012, PALETTE.woodDark, 6);
  }
}
