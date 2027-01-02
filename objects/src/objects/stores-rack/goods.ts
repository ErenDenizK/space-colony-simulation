import { type BufferGeometry, type Color, Vector3 } from 'three';
import { band, slab } from '../house/plain';
import { blend, PALETTE, shade } from '../../kit/palette';
import { loftLoops, type PartBin, rod } from '../../kit/shapes';
import { pressed, steppedBox } from '../../kit/yard';
import { columnAt, CRATES, PLACE, RACK } from './form';

/**
 * What a town keeps, so that a leak or a broken pump is a bad day and not the last one. Each kind
 * has an outline of its own, and shows it from both sides of the shelf.
 */

const at3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const [X, Y] = [at3(1, 0, 0), at3(0, 1, 0)];
const GREEN = blend(PALETTE.shell, PALETTE.canvas, 0.14);
const ASH = blend(PALETTE.wood, PALETTE.linen, 0.3);
const CLOTH = blend(PALETTE.ballast, PALETTE.canvas, 0.3);

const STRAP = shade(PALETTE.webbing, 0.62);

type Outline = readonly (readonly [radius: number, along: number])[];

/** Something round that lies along z, with its ends toward both sides of the shelf. */
function lying(at: Vector3, outline: Outline, sides: number): BufferGeometry {
  const loops = outline.map(([radius, along]) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = ((i + 0.5) / sides) * Math.PI * 2;
      return at.clone().add(at3(Math.cos(angle) * radius, Math.sin(angle) * radius, along));
    }),
  );
  return loftLoops(loops, { capStart: true, capEnd: true });
}

/** The step of an outline that a corner of `loftLoops` belongs to. */
const stepAt = (index: number, sides: number): number => Math.floor(index / (sides * 2));

/** Something round that stands. */
function standing(at: Vector3, outline: Outline, sides: number): BufferGeometry {
  const loops = outline.map(([radius, up]) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      return at.clone().add(at3(Math.cos(angle) * radius, up, Math.sin(angle) * radius));
    }),
  );
  return loftLoops(loops, { capEnd: true });
}

interface CrateLook {
  size: readonly [width: number, height: number, depth: number];
  paint: Color;
  lid: Color;
  label: Color;
  /** Lashing over the lid, as shares of half the width. */
  straps?: readonly number[];
}

/**
 * The small sister of the crates that houses came in: drawn in at its foot, a thick rim that takes
 * the lashing, a lid that is a little crowned, and pressed fields to stiffen its sides.
 */
function addCrate(
  parts: PartBin,
  at: Vector3,
  { size, paint, lid, label, straps = [] }: CrateLook,
): void {
  const [width, height, depth] = size;
  const rim = height - 0.17;
  const profile = [
    [-0.05, 0],
    [-0.02, 0.03],
    [-0.02, rim],
    [0, rim + 0.012],
    [0, rim + 0.055],
    [-0.012, rim + 0.062],
    [-0.012, height - 0.045],
    [-0.05, height],
  ] as const;
  const edge = shade(lid, 0.62);
  const { geometry, stepOf } = steppedBox(at, [width, depth, 0.075], profile);
  parts.add('hard', geometry, (_point, _normal, index) => {
    const step = stepOf(index);
    if (step < 2) return paint;
    return step < 5 ? edge : lid;
  });
  const fields = width > 0.9 ? [-0.31, 0.31] : [0];
  const wide = width > 0.9 ? 0.5 : width - 0.14;
  for (const side of [1, -1]) {
    const face = (dx: number, y: number): Vector3 =>
      at.clone().add(at3(dx, y, side * (depth / 2 - 0.02)));
    for (const dx of fields)
      parts.add(
        'hard',
        pressed(face(dx * side, rim * 0.5), X.clone().multiplyScalar(side), Y, [wide, rim - 0.1]),
        shade(paint, 1.06),
      );
    // A latch that a glove finds, over the rim.
    parts.add(
      'hard',
      slab([0.16, 0.1, 0.03], face(0, rim + 0.03).add(at3(0, 0, side * 0.028)), {
        hidden: [side > 0 ? 'back' : 'front', 'bottom'],
      }),
      label,
    );
    // What is inside, on a card of a tone that the paint does not have.
    const isPale = paint === PALETTE.linen;
    const [cardAt, card] = [fields.length > 1 ? 0.21 : 0, Math.min(0.24, wide * 0.6)];
    const place = face(cardAt * side, rim * 0.5).add(at3(0, 0, side * 0.027));
    const back = side > 0 ? 'back' : 'front';
    for (const [up, w, h, out, tone] of [
      [0, card, 0.17, 0, isPale ? PALETTE.ink : PALETTE.linen],
      [0.035, card * 0.72, 0.035, 0.006, isPale ? PALETTE.linen : PALETTE.ink],
      [-0.035, card * 0.5, 0.035, 0.006, isPale ? PALETTE.linen : PALETTE.ink],
    ] as const)
      parts.add(
        'hard',
        slab([w, h, 0.01], place.clone().add(at3(0, up, side * out)), {
          hidden: [back, 'left', 'right', 'top', 'bottom'],
        }),
        tone,
      );
  }
  for (const share of straps) {
    const dx = (share * width) / 2;
    const half = depth / 2 + 0.024;
    const path = [
      [half - 0.02, 0.01],
      [half, rim + 0.06],
      [half - 0.05, height + 0.018],
      [-half + 0.05, height + 0.018],
      [-half, rim + 0.06],
      [-half + 0.02, 0.01],
    ].map(([z, y]) => at.clone().add(at3(dx, y!, z!)));
    const normals = [0, 0, 1, 1, 2, 2].map((k) => [at3(0, 0, 1), Y, at3(0, 0, -1)][k]!);
    parts.add('canvas', band(path, normals, 0.085), STRAP);
    parts.add(
      'hard',
      slab([0.13, 0.09, 0.03], at.clone().add(at3(dx, rim * 0.72, half)), {
        hidden: ['back', 'bottom'],
      }),
      PALETTE.fitting,
    );
  }
}

const crate =
  (paint: Color, lid: Color, straps: readonly number[], label: Color = PALETTE.shellDark) =>
  (parts: PartBin, at: Vector3): void =>
    addCrate(parts, at, {
      size: [PLACE.width, PLACE.height, PLACE.depth],
      paint,
      lid,
      label,
      straps,
    });

/** One of two is in use somewhere. Its place is kept, and its lashing waits there. */
function addHalfTaken(parts: PartBin, at: Vector3): void {
  addCrate(parts, at.clone().add(at3(0.33, 0, 0)), {
    size: [0.58, 0.54, 0.88],
    paint: PALETTE.linen,
    lid: GREEN,
    label: PALETTE.accent,
    straps: [0.62],
  });
  addLoose(parts, at.clone().add(at3(-0.3, 0, 0)), 0);
}

/** Boards on both sides keep what is round from rolling. */
function addStops(parts: PartBin, at: Vector3, height: number): void {
  for (const side of [-1, 1])
    parts.add(
      'hard',
      slab([0.06, height, 0.94], at.clone().add(at3(side * 0.645, height / 2, 0)), {
        hidden: ['bottom'],
      }),
      PALETTE.woodDark,
    );
}

/** Binder for walls and floors, in sacks that have settled onto each other. */
function addSacks(parts: PartBin, at: Vector3): void {
  const outline = [
    [0.07, -0.46],
    [0.2, -0.33],
    [0.2, 0.13],
    [0.2, 0.27],
    [0.15, 0.42],
    [0.05, 0.47],
  ] as const;
  for (const [i, [dx, y, wide]] of [
    [-0.32, 0.115, 1.52],
    [0.31, 0.115, 1.5],
    [-0.28, 0.325, 1.46],
    [0.33, 0.32, 1.4],
    [-0.2, 0.52, 1.42],
  ].entries()) {
    const cloth = i % 2 ? shade(CLOTH, 0.86) : CLOTH;
    parts.add(
      'canvas',
      lying(at3(0, 0, 0), outline, 9)
        .scale(wide!, 0.61, 1)
        .rotateY(0.07 * Math.sin(i * 2.3))
        .translate(at.x + dx!, at.y + y!, at.z),
      (_point, _normal, index) => {
        const step = stepAt(index, 9);
        return step === 2 ? PALETTE.clay : shade(cloth, step === 0 || step > 3 ? 0.8 : 1);
      },
    );
  }
}

/** Two of the smaller size, one color each. */
function addPair(parts: PartBin, at: Vector3): void {
  const looks: [number, number, Color, Color][] = [
    [-0.32, 0.5, PALETTE.linen, PALETTE.accent],
    [0.31, 0.42, GREEN, PALETTE.linen],
  ];
  for (const [dx, height, paint, lid] of looks)
    addCrate(parts, at.clone().add(at3(dx, 0, 0.02 * Math.sign(dx))), {
      size: [0.58, height, 0.86],
      paint,
      lid,
      label: PALETTE.shellDark,
    });
}

/** Air for bad days, in two layers. */
function addBottles(parts: PartBin, at: Vector3): void {
  const r = 0.146;
  const places = [
    ...[-1.5, -0.5, 0.5, 1.5].map((k) => [k * 0.3, r] as const),
    ...[-1, 0, 1].map((k) => [k * 0.3, r + 0.256] as const),
  ];
  for (const [i, [dx, y]] of places.entries()) {
    const body = i % 3 === 2 ? GREEN : PALETTE.linen;
    parts.add(
      'hard',
      lying(
        at.clone().add(at3(dx, y, 0.03 * Math.sin(i * 2.4))),
        [
          [0.05, -0.45],
          [r - 0.03, -0.4],
          [r, -0.31],
          [r, 0.29],
          [r - 0.05, 0.4],
          [0.045, 0.42],
          [0.045, 0.49],
        ],
        11,
      ),
      (_point, _normal, index) =>
        // Only the shoulder is painted, and the valve stays bare.
        [body, body, body, PALETTE.accent, PALETTE.fitting, PALETTE.fitting][stepAt(index, 11)] ??
        body,
    );
  }
  addStops(parts, at, 0.2);
}

/** Skin for a whole house, rolled up. Turn over turn shows at both ends. */
function addRolls(parts: PartBin, at: Vector3, seed: number): void {
  const rolls: [number, number, number, Color][] = [
    [-0.39, 0.2, 0.2, PALETTE.canvas],
    [0.03, 0.2, 0.2, CLOTH],
    [0.42, 0.18, 0.18, PALETTE.canvas],
    [-0.19, 0.53, 0.18, seed % 2 ? blend(PALETTE.accent, PALETTE.canvas, 0.35) : GREEN],
  ];
  for (const [i, [dx, y, r, paint]] of rolls.entries()) {
    const half = 0.46 + 0.05 * Math.sin(i * 3.1 + seed);
    const middle = at.clone().add(at3(dx, y, 0.04 * Math.cos(i * 2 + seed)));
    parts.add(
      'canvas',
      lying(
        middle,
        [
          // The end behind is cut plainly, because hardly anybody sees it.
          [r * 0.42, -half - 0.015],
          [r, -half + 0.02],
          [r, half - 0.05],
          [r * 0.9, half - 0.02],
          [r * 0.42, half + 0.015],
        ],
        14,
      ),
      (p) => {
        const out = Math.hypot(p.x - middle.x, p.y - middle.y) / r;
        return shade(paint, out < 0.5 ? 0.42 : 1);
      },
    );
  }
  addStops(parts, at, 0.26);
  // Two straps go over the heap, from board to board.
  for (const z of [-0.3, 0.3]) {
    const over = [
      [-0.63, 0.24],
      [-0.52, 0.37],
      [-0.33, 0.66],
      [-0.19, 0.73],
      [-0.03, 0.66],
      [0.5, 0.36],
      [0.63, 0.24],
    ].map(([x, y]) => at.clone().add(at3(x!, y!, z)));
    const middle = at.clone().add(at3(0, 0.1, z));
    parts.add(
      'canvas',
      band(
        over,
        over.map((p) => p.clone().sub(middle).normalize()),
        0.09,
      ),
      STRAP,
    );
  }
}

/** Cable, on two reels. */
function addReels(parts: PartBin, at: Vector3): void {
  for (const [dx, cable, half] of [
    [-0.31, PALETTE.rubber, 0.36],
    [0.31, blend(PALETTE.clay, PALETTE.webbing, 0.35), 0.3],
  ] as const) {
    const middle = at.clone().add(at3(dx, 0.3, 0.02));
    parts.add(
      'hard',
      lying(
        middle,
        [
          [0.07, -half - 0.05],
          [0.1, -half - 0.02],
          [0.3, -half - 0.02],
          [0.3, -half + 0.02],
          [0.235, -half + 0.03],
          [0.235, half - 0.03],
          [0.3, half - 0.02],
          [0.3, half + 0.02],
          [0.1, half + 0.02],
          [0.07, half + 0.05],
        ],
        14,
      ),
      (_point, _normal, index) => {
        const step = stepAt(index, 14);
        if (step === 0 || step > 7) return PALETTE.fitting;
        return step === 4 ? cable : ASH;
      },
    );
  }
  addStops(parts, at, 0.17);
}

/** Seed and dried food, in tins that no damp gets into. */
function addTins(parts: PartBin, at: Vector3): void {
  for (let i = 0; i < 6; i += 1) {
    const [dx, dz] = [((i % 3) - 1) * 0.41, i < 3 ? 0.24 : -0.24];
    const height = 0.52 - 0.07 * ((i * 2) % 3 === 1 ? 1 : 0);
    const paint =
      i % 3 === 1 ? blend(PALETTE.leaf, PALETTE.shellInside, 0.45) : PALETTE.shellInside;
    const foot = at.clone().add(at3(dx, 0, dz));
    parts.add(
      'hard',
      standing(
        foot,
        [
          [0.19, 0],
          [0.19, height - 0.07],
          [0.203, height - 0.055],
          [0.203, height - 0.01],
          [0.17, height],
          [0.16, height - 0.02],
        ],
        10,
      ),
      (_point, _normal, index) => (stepAt(index, 10) > 0 ? shade(paint, 0.62) : paint),
    );
  }
}

type Builder = (parts: PartBin, at: Vector3) => void;

/**
 * Heavy things lie below, what is asked for daily lies at the height of the hands, and cloth above.
 * Three to a column, from the lowest shelf up. The last column is the first to be empty.
 */
const KEPT: readonly Builder[] = [
  addBottles,
  crate(PALETTE.linen, PALETTE.accent, [0.72]),
  (parts, at) => addRolls(parts, at, 1),
  addTins,
  addHalfTaken,
  crate(GREEN, PALETTE.shell, [-0.72, 0.72], PALETTE.accent),
  addSacks,
  addReels,
  addPair,
  crate(GREEN, PALETTE.linen, [-0.72, 0.72]),
  crate(PALETTE.linen, PALETTE.shell, [-0.72], PALETTE.accent),
  (parts, at) => addRolls(parts, at, 2),
];

const placeOf = (i: number): Vector3 =>
  at3(
    columnAt(Math.floor(i / RACK.shelves.length)) + 0.03 * Math.sin(i * 7.3),
    RACK.shelves[i % RACK.shelves.length]! + 0.025,
    0.03 * Math.cos(i * 4.1),
  );

/** Of what was here, `count` are left. */
export function addGoods(parts: PartBin, count: number): void {
  KEPT.slice(0, count).forEach((add, i) => add(parts, placeOf(i)));
  for (let i = count; i < CRATES; i += 1) addLoose(parts, placeOf(i), i);
}

/** Where nothing is left, the lashing that held it lies over the bare slats, its end rolled up. */
function addLoose(parts: PartBin, at: Vector3, seed: number): void {
  const dx = 0.3 * Math.sin(seed * 2.6);
  const [front, back] = [RACK.depth / 2 - 0.16, -RACK.depth / 2 + 0.06];
  const lie = at.y + 0.006;
  const path = [
    at3(at.x + dx - 0.08, lie, back),
    at3(at.x + dx + 0.05, lie, 0),
    at3(at.x + dx, lie, front),
  ];
  parts.add(
    'canvas',
    band(
      path,
      path.map(() => Y),
      0.07,
    ),
    shade(PALETTE.webbing, 1.15),
  );
  const roll = at3(at.x + dx, lie + 0.05, front + 0.03);
  parts.add(
    'canvas',
    rod(roll.clone().add(at3(-0.036, 0, 0)), roll.clone().add(at3(0.036, 0, 0)), 0.056, 8),
    PALETTE.webbing,
  );
}
