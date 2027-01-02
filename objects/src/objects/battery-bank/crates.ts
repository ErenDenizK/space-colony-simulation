import { BufferGeometry, type Color, Matrix4, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { grabRail } from '../../kit/hard-parts';
import { blend, PALETTE, shade, wornEdges } from '../../kit/palette';
import {
  clamp01,
  gridSurface,
  lerp,
  loftLoops,
  type Paint,
  PartBin,
  rod,
  rope,
  roundedRectangle,
  softBox,
} from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import { addBlock } from './cloth';
import { type BankForm, CELL, COOLER, depthOf, frontOf, PLINTH, ROOF, v } from './form';

const MIDDLE = CELL.lift + CELL.height / 2;
/** Dark paint gives off the most heat to a cold sky. */
const FIN = shade(PALETTE.shell, 0.46);
const CABLE = shade(PALETTE.rubber, 1.6);
const PIPE = shade(PALETTE.steel, 0.62);
/** Along the rims, where the brush goes, the paint is gone and the metal shows. */
const FIN_EDGE = shade(PALETTE.shellInside, 0.9);
/** A door is painted lighter than its crate, so that it can be found in the shade of the awning. */
const DOOR = blend(PALETTE.shell, PALETTE.shellInside, 0.42);
const RIB = blend(PALETTE.shellInside, PALETTE.linen, 0.6);

/** A dark ridge around a crate that takes the lashings. */
const HOOP = { z: 0.95, half: 0.07, out: 0.035 } as const;

/**
 * The rounded crate of the family with as few corners as its outline allows, because a town has
 * twenty of these banks. It has no floor.
 */
function plainCrate(
  parts: PartBin,
  at: Vector3,
  size: readonly [width: number, height: number, depth: number],
  options: {
    radius: number;
    paint: Color;
    hoop?: boolean;
    field?: 1 | -1;
    plainBack?: boolean;
    steps?: number;
    /** An opening in the front: left, right, low, high. */
    hole?: readonly [number, number, number, number];
  },
): void {
  const [width, height, depth] = size;
  const { radius, paint, hoop = false, field, plainBack = false, steps = 4, hole } = options;
  const loop = (inset: number, z: number): Vector3[] =>
    roundedRectangle(width - inset * 2, height - inset * 2, radius - inset, steps).map((p) =>
      v(at.x + p.x, at.y + p.y, at.z + z),
    );
  const half = depth / 2;
  // The row starts at the upper right corner, so the floor is the face after the third corner.
  const floor = (steps + 1) * 3 - 1;
  parts.add(
    'hard',
    gridSurface([loop(0, -half + 0.03), loop(0, half - 0.03)], {
      closed: true,
      keep: (_row, column) => column !== floor,
    }),
    paint,
  );
  for (const side of [-1, 1]) {
    const rim: readonly (readonly [number, number])[] =
      side < 0 && plainBack
        ? [[0, -0.03]]
        : [
            [0, -0.03],
            [0.055, 0.014],
            [0.13, -0.035],
          ];
    const rows = rim.map(([inset, out]) => loop(inset, side * (half + out)));
    // Paint wears off along the rim, and the foot of the bevel lies in shade.
    [1.2, 0.8]
      .slice(0, rim.length - 1)
      .forEach((tone, i) =>
        parts.add(
          'hard',
          gridSurface([rows[i]!, rows[i + 1]!], { closed: true, flip: side < 0 }),
          shade(paint, tone),
        ),
      );
    const last = rows.at(-1)!;
    if (side > 0 && hole) {
      const [left, right, low, high] = hole;
      const corners = last.map((p) =>
        v(p.x > at.x ? right : left, p.y > at.y ? high : low, last[0]!.z),
      );
      parts.add('hard', gridSurface([last, corners], { closed: true }), paint);
      continue;
    }
    const cover = loftLoops([last, last], { capEnd: true, orient: false });
    if (side < 0) cover.setIndex([...cover.index!.array].reverse());
    cover.computeVertexNormals();
    parts.add('hard', cover, paint);
  }
  if (hoop)
    parts.add(
      'hard',
      loftLoops(
        (
          [
            [0, -HOOP.half],
            [-HOOP.out, 0],
            [0, HOOP.half],
          ] as const
        ).map(([inset, dz]) => loop(inset, HOOP.z + dz)),
        { orient: false },
      ),
      PALETTE.shellDark,
    );
  // A pressed field stiffens the large sheet at the end of the row.
  if (field) {
    const ring = (inset: number, out: number): Vector3[] =>
      roundedRectangle(1.98 - inset * 2, 1.24 - inset * 2, 0.18 - inset * 0.8, 4).map((p) =>
        v(at.x + field * (width / 2 + out), at.y + p.y, at.z - 0.32 - field * p.x),
      );
    parts.add(
      'hard',
      loftLoops([ring(-0.02, 0.002), ring(0.02, 0.02)], { orient: false }),
      shade(paint, 1.3),
    );
    parts.add(
      'hard',
      loftLoops([ring(0.02, 0.02), ring(0.07, 0.004)], { capEnd: true, orient: false }),
      shade(paint, 0.8),
    );
  }
}

/** A plate screwed to a wall that looks along z. Its back is never seen, so it has none. */
function plate(
  parts: PartBin,
  at: Vector3,
  [width, height, thick]: readonly [number, number, number],
  paint: Color,
  group = 'hard',
  facing = 1,
): void {
  const bevel = Math.min(0.02, thick / 2);
  const loop = (inset: number, z: number): Vector3[] =>
    [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ].map(([x, y]) =>
      v(
        at.x + facing * x! * (width / 2 - inset),
        at.y + y! * (height / 2 - inset),
        at.z + facing * z,
      ),
    );
  const loops = [loop(0, 0), loop(0, thick - bevel), loop(bevel, thick)];
  parts.add(group, loftLoops(loops.slice(0, 2), { orient: false }), paint);
  // Hands and grit wear the paint thin along the edge.
  parts.add(group, loftLoops(loops.slice(1), { orient: false }), shade(paint, 1.7));
  parts.add(group, loftLoops([loops[2]!, loops[2]!], { capEnd: true, orient: false }), paint);
}

/** Crates full of cells, each with its door in front and its cooler on the roof. */
export function addCrates(parts: PartBin, form: BankForm, footing: Footing, full: number): void {
  const last = form.count - 1;
  for (const [i, x] of form.crates.entries()) {
    // One crate came later and from elsewhere, and its paint is another.
    const paint = i === 1 ? blend(PALETTE.shell, PALETTE.ballast, 0.5) : PALETTE.shell;
    const body = shade(paint, 1 + 0.05 * Math.sin(i * 2.3));
    plainCrate(parts, v(x, MIDDLE, 0), [CELL.width, CELL.height, CELL.depth], {
      radius: 0.28,
      paint: body,
      hole: i === form.open ? leafOf(x) : undefined,
      hoop: i === 0,
      plainBack: i !== 0 || form.open !== 0,
      field: i === 0 ? -1 : i === last ? 1 : undefined,
    });
    addDoor(parts, x, levelOf(form, i, full), i === form.open);
    addCooler(parts, x, form.coolerTop(i), i === 0 ? -1 : i === last ? 1 : 0, {
      paint: body,
      number: i + 1,
    });
    if (i === form.open) {
      addHatch(parts, x);
      addCells(parts, x);
    }
    addBlock(
      parts,
      v(x, PLINTH.top, (PLINTH.front + PLINTH.back) / 2),
      [CELL.width + 0.1, PLINTH.front - PLINTH.back],
      depthOf(footing),
    );
  }
  addPipe(parts, form);
  addSpares(parts, form.crates[0]! - CELL.width / 2);
  const [from, to] = [form.crates[0]! - CELL.width / 2, form.crates[last]! + CELL.width / 2];
  const [middle, long] = [(from + to) / 2, to - from];
  const loop = boxLoop(v(middle, 0, 0), long + 0.1, CELL.depth + 0.1, 0.1);
  contactShade(parts, loop, { reachMeters: 0.4, strength: 0.65, detail: 0.35 });
  addBank(parts, footing, sparsely(loop, 18), 2);
}

/** Some of the points of an outline. */
const sparsely = (loop: readonly Vector3[], count: number): Vector3[] =>
  loop.filter((_, i) => i % Math.max(1, Math.round(loop.length / count)) === 0);

/** Blown soil around a foot. Its side goes on down, so that it still meets ground that falls away. */
function addBank(
  parts: PartBin,
  footing: Footing,
  loop: readonly Vector3[],
  seed: number,
  reach = 0.3,
): void {
  if (footing === 'deck') return;
  const middle = loop.reduce((sum, p) => sum.add(p), v(0, 0, 0)).divideScalar(loop.length);
  const rows = [
    [0, 0.09],
    [1, -0.02],
    [1.5, -0.6],
  ].map(([out, y]) =>
    loop.map((p, i) => {
      const [before, after] = [loop.at(i - 1)!, loop[(i + 1) % loop.length]!];
      const way = v(after.z - before.z, 0, before.x - after.x).normalize();
      if (way.dot(p.clone().sub(middle)) < 0) way.negate();
      const uneven = 1 + 0.35 * Math.sin(i * 1.9 + seed) * Math.sin(i * 0.7 + seed);
      return p
        .clone()
        .addScaledVector(way, out! * reach * uneven)
        .setY(y! > 0 ? y! * uneven : y!);
    }),
  );
  const soil = gridSurface(rows, { closed: true });
  if (soil.getAttribute('normal').getY(0) < 0) {
    soil.setIndex([...soil.index!.array].reverse());
    soil.computeVertexNormals();
  }
  const normal = soil.getAttribute('normal');
  // At the height of the plain it takes the light of the plain, so that no edge shows.
  for (let i = loop.length; i < loop.length * 2; i += 1) normal.setXYZ(i, 0, 1, 0);
  parts.add('ground', soil, PALETTE.linen);
}

/** No two crates are equally full, and the one that is being looked after gives nothing. */
const levelOf = (form: BankForm, crate: number, full: number): number =>
  crate === form.open ? 0 : clamp01(full + [0.1, -0.2, 0.05, -0.05][crate % 4]!);

/** At the end wall hangs what is needed when something breaks: a screen, and a length of cable. */
function addSpares(parts: PartBin, wall: number): void {
  const [y, near, far, radius] = [0.66, 0.5, -1.16, 0.14];
  const x = wall - radius - 0.06;
  parts.add('canvas', rod(v(x, y, far), v(x, y, near), radius, 10), PALETTE.canvas);
  for (const z of [far + 0.36, near - 0.36]) {
    parts.add(
      'canvas',
      rod(v(x, y, z - 0.045), v(x, y, z + 0.045), radius + 0.012, 8),
      PALETTE.webbing,
    );
    parts.add(
      'hard',
      softBox([0.36, 0.05, 0.1], [wall - 0.17, y - radius - 0.02, z], 0),
      PALETTE.fitting,
    );
  }
  // The cable is wound over the elbow, so its loops do not lie in one plane.
  const hook = v(wall - 0.08, 1.62, -0.78);
  for (const [i, wide] of [0.27, 0.31].entries()) {
    const loop = Array.from({ length: 10 }, (_, k) => {
      const angle = (k / 10) * Math.PI * 2;
      return hook
        .clone()
        .add(
          v(
            -0.045 * i + 0.02 * Math.sin(angle + i),
            wide * (Math.cos(angle) - 1) * 1.12 + 0.02,
            wide * Math.sin(angle + 0.12 * i),
          ),
        );
    });
    parts.add('hard', rope(loop, 0.036, 4, true), i === 1 ? CABLE : PALETTE.rubber);
  }
  parts.add(
    'hard',
    rod(v(wall, hook.y - 0.01, hook.z), v(wall - 0.24, hook.y + 0.03, hook.z), 0.022, 6),
    PALETTE.accent,
  );
}

/** Takes parts where they are when closed, and turns them around a hinge that stands upright. */
class HungParts extends PartBin {
  private readonly turn: Matrix4;

  constructor(
    private readonly target: PartBin,
    hinge: Vector3,
    radians: number,
  ) {
    super();
    this.turn = new Matrix4()
      .makeTranslation(hinge)
      .multiply(new Matrix4().makeRotationY(radians))
      .multiply(new Matrix4().makeTranslation(hinge.clone().negate()));
  }

  override add(group: string, geometry: BufferGeometry, paint: Paint): this {
    this.target.add(group, geometry.applyMatrix4(this.turn), paint);
    return this;
  }
}

/** The leaf of a door: left, right, low, high. */
const leafOf = (x: number): readonly [number, number, number, number] => [
  x - 0.67,
  x + 0.42,
  MIDDLE - 0.5,
  MIDDLE + 0.6,
];

/** The front: a door on hinges with ribs, a bar to pull, and a column that stands as high as the charge. */
function addDoor(parts: PartBin, x: number, full: number, isOpen: boolean): void {
  const [y, out] = [MIDDLE + 0.05, CELL.depth / 2 - 0.035];
  // Frame and leaf are one sheet, pressed twice. The frame is wide where the column stands.
  const frame = [x - 0.77, x + 0.77, y - 0.65, y + 0.65] as const;
  const leaf = leafOf(x);
  const loop = ([left, right, low, high]: typeof frame | typeof leaf, inset: number, z: number) => [
    v(right - inset, high - inset, out + z),
    v(left + inset, high - inset, out + z),
    v(left + inset, low + inset, out + z),
    v(right - inset, low + inset, out + z),
  ];
  // An open leaf has swung around its hinge, with all that sits on it.
  const onLeaf = isOpen ? new HungParts(parts, v(x - 0.72, y, out + 0.09), -1.92) : parts;
  const loops = [
    loop(frame, 0, 0),
    loop(frame, 0, 0.055),
    loop(frame, 0.02, 0.075),
    loop(leaf, 0, 0.075),
    loop(leaf, 0.02, 0.1),
  ];
  const paints = [
    PALETTE.shellDark,
    shade(PALETTE.shellDark, 1.7),
    PALETTE.shellDark,
    shade(DOOR, 1.35),
  ];
  paints.forEach((paint, i) =>
    (i === 3 ? onLeaf : parts).add(
      'hard',
      loftLoops(loops.slice(i, i + 2), { orient: false }),
      paint,
    ),
  );
  if (isOpen)
    onLeaf.add(
      'hard',
      softBox([1.09, 1.1, 0.05], [x - 0.125, y, out + 0.055], 0),
      shade(PALETTE.shellInside, 0.9),
    );
  onLeaf.add('hard', loftLoops([loops[4]!, loops[4]!], { capEnd: true, orient: false }), DOOR);
  // One long hinge, because the door is heavy with cells.
  parts.add(
    'hard',
    rod(v(x - 0.74, y - 0.5, out + 0.09), v(x - 0.74, y + 0.5, out + 0.09), 0.045, 6),
    PALETTE.fitting,
  );
  addRibs(onLeaf, v(x - 0.24, y, out + 0.1));
  grabRail(onLeaf, {
    at: { position: v(x + 0.29, y, out + 0.08) },
    length: 0.5,
    detail: 0.6,
  });
  const tall = 1.1;
  const lit = tall * Math.max(0.12, full);
  const [bottom, z] = [y - tall / 2, out + 0.082];
  parts.add(
    'glow',
    gridSurface([bottom, bottom + lit].map((at) => [0.54, 0.65].map((dx) => v(x + dx, at, z)))),
    PALETTE.linen,
  );
  for (const share of [1 / 3, 2 / 3])
    parts.add(
      'hard',
      softBox([0.15, 0.024, 0.03], [x + 0.595, y - tall / 2 + tall * share, out + 0.09], 0),
      PALETTE.fitting,
    );
}

/** Pale ribs on a door: the warm air of the cells rises behind them. Two dark rails hold them. */
function addRibs(parts: PartBin, at: Vector3): void {
  const [wide, tall, deep, count] = [0.72, 0.84, 0.08, 6];
  // One folded sheet. Every rib is a foot in the shade, and a face that catches the light.
  const line = Array.from({ length: count * 3 + 1 }, (_, i) => {
    const rib = Math.floor(i / 3) + [0, 0.24, 0.76][i % 3]!;
    return { x: (rib / count - 0.5) * wide, isFoot: i % 3 === 0 };
  });
  parts.add(
    'hard',
    gridSurface(
      [-1, 1].map((side) =>
        line.map(({ x, isFoot }) => at.clone().add(v(x, (side * tall) / 2, isFoot ? 0.004 : deep))),
      ),
    ),
    (_p, _n, index) => (line[index % line.length]!.isFoot ? PALETTE.shellDark : RIB),
  );
  for (const side of [-1, 1])
    parts.add(
      'hard',
      softBox([wide + 0.06, 0.06, 0.09], [at.x, at.y + (side * tall) / 2, at.z + 0.05], 0),
      PALETTE.fitting,
    );
}

/** What is behind a door: shelves of cells, each with a small light. One cell is half drawn out. */
function addCells(parts: PartBin, x: number): void {
  const [left, right, low, high] = leafOf(x);
  const [front, back] = [CELL.depth / 2 - 0.02, CELL.depth / 2 - 0.42];
  const ring = (z: number): Vector3[] => [
    v(right, high, z),
    v(left, high, z),
    v(left, low, z),
    v(right, low, z),
  ];
  // One looks into it, so its faces look inwards.
  parts.add('hard', gridSurface([ring(front), ring(back)], { closed: true }), PALETTE.shellDark);
  parts.add(
    'hard',
    gridSurface([
      [v(right, high, back), v(left, high, back)],
      [v(right, low, back), v(left, low, back)],
    ]),
    PALETTE.rubber,
  );
  const [columns, rows] = [3, 4];
  const [wide, tall] = [(right - left) / columns, (high - low) / rows];
  for (let row = 0; row < rows; row += 1) {
    const shelf = low + row * tall;
    parts.add(
      'hard',
      gridSurface(
        [0.035, 0].map((dy) => [right, left].map((at) => v(at, shelf + dy, back + 0.35))),
      ),
      PALETTE.steel,
    );
    for (let column = 0; column < columns; column += 1) {
      const out = row === 1 && column === 2 ? 0.3 : 0;
      const at = v(left + (column + 0.5) * wide, shelf + 0.035 + tall * 0.39, back + 0.15 + out);
      const [half, up] = [wide / 2 - 0.025, tall * 0.37];
      // Only its face is seen, and of the one that stands out also the sides.
      const face = [v(at.x + half, at.y + up, at.z + 0.15), v(at.x - half, at.y + up, at.z + 0.15)];
      const foot = face.map((p) => v(p.x, at.y - up, p.z));
      parts.add(
        'hard',
        out ? softBox([half * 2, up * 2, 0.3], at.toArray(), 0) : gridSurface([face, foot]),
        out ? PALETTE.linen : shade(PALETTE.shellInside, 0.95),
      );
      const light = [0.02, -0.02].map((dy) =>
        [0.05, -0.05].map((dx) => v(at.x + dx, at.y + tall * 0.2 + dy, at.z + 0.158)),
      );
      parts.add(out ? 'hard' : 'glow', gridSurface(light), out ? PALETTE.rubber : PALETTE.linen);
    }
  }
}

/** Behind, where a screen is rolled up, one looks into slats. The cells breathe through them. */
function addHatch(parts: PartBin, x: number): void {
  const [y, out] = [MIDDLE - 0.02, -CELL.depth / 2 + 0.03];
  plate(parts, v(x, y, out + 0.04), [1.44, 1.24, 0.08], PALETTE.rubber, 'hard', -1);
  // A slat is one bent sheet: it leans out and down, and its edge is folded.
  for (let i = 0; i < 6; i += 1) {
    const high = y - 0.36 + i * 0.172;
    parts.add(
      'hard',
      gridSurface(
        [
          [high, -0.02],
          [high - 0.11, -0.15],
          [high - 0.15, -0.15],
        ].map(([at, z]) => [0.62, -0.62].map((dx) => v(x + dx, at!, out + z!))),
        { flip: true },
      ),
      (_p, _n, index) => shade(PALETTE.shell, index < 4 ? 1.35 : 0.9),
    );
  }
  for (const side of [-1, 1])
    parts.add(
      'hard',
      softBox([0.07, 1.12, 0.16], [x + side * 0.65, y, out - 0.08], 0),
      PALETTE.shellDark,
    );
}

/**
 * Where the heat leaves: dark fins around a core, up in the open, where they see nothing but sky.
 * From far away, the core alone keeps the outline.
 */
function addCooler(
  parts: PartBin,
  x: number,
  top: number,
  coil: -1 | 0 | 1,
  { paint, number }: { paint: Color; number: number },
): void {
  const { width, from, to } = COOLER;
  const low = ROOF - 0.05;
  // The core. The outer fins hide its ends.
  const [half, lid] = [width / 2 - 0.03, top - 0.32];
  parts.add(
    'hard',
    loftLoops(
      [
        [lid, to],
        [lid, from],
        [low, from],
      ].map(([y, z]) => [v(x - half, y!, z!), v(x + half, y!, z!)]),
      { closed: false, orient: false },
    ),
    PALETTE.rubber,
  );
  // A collar of the sheet that the crate is made of carries the fins, and bars on it count the crate.
  const [near, wide, rim] = [to + 0.16, width / 2 + 0.05, top - 0.17];
  parts.add(
    'hard',
    loftLoops(
      [
        [-wide, from, rim - 0.1],
        [-wide, near, rim],
        [wide, near, rim],
        [wide, from, rim - 0.1],
      ].map(([dx, z, high]) => [v(x + dx!, high!, z!), v(x + dx!, low, z!)]),
      { closed: false, orient: false },
    ),
    paint,
  );
  parts.add(
    'hard',
    gridSurface(
      [
        [rim + 0.02, near - 0.04],
        [rim + 0.02, near + 0.015],
        [rim - 0.02, near + 0.015],
      ].map(([y, z]) => [x + wide, x - wide].map((at) => v(at, y!, z!))),
    ),
    shade(paint, 1.7),
  );
  for (let i = 0; i < number; i += 1)
    parts.add(
      'hard',
      gridSurface(
        [-0.06, -0.22].map((dy) =>
          [0.06, 0].map((dx) => v(x - wide + 0.13 + i * 0.13 + dx, rim + dy, near + 0.006)),
        ),
      ),
      PALETTE.linen,
    );
  const fins = 5;
  const reach = 0.12;
  const thick = 0.026;
  const [foot, back, front] = [low + 0.1, from - reach, to + reach];
  for (let i = 0; i < fins; i += 1) {
    const at = x + (i / (fins - 1) - 0.5) * width;
    const line = [
      [back, foot],
      [back, top - 0.24],
      [back + 0.3, top],
      [front - 0.12, top],
      [front, foot],
    ] as const;
    // An inner fin is one sheet. The outer ones show their broad side, and that needs its own shade.
    const sides = i === 0 ? [-1] : i === fins - 1 ? [1] : [0];
    for (const side of sides) {
      const shape = line.map(([z, y]) => v(at + side * thick, y, z));
      const face = new BufferGeometry().setFromPoints(shape);
      face.setIndex(side < 0 ? [0, 2, 1, 0, 3, 2, 0, 4, 3] : [0, 1, 2, 0, 2, 3, 0, 3, 4]);
      parts.add('hard', face, FIN);
      if (coil !== 0 && side === coil) addCoil(parts, at + side * thick, side, top);
    }
    parts.add(
      'hard',
      gridSurface(line.slice(0, 4).map(([z, y]) => [v(at - thick, y, z), v(at + thick, y, z)])),
      FIN_EDGE,
    );
  }
}

/** At both ends of the row one sees what the fins hang on: a pipe that goes to and fro. */
function addCoil(parts: PartBin, x: number, side: -1 | 1, top: number): void {
  const { from, to } = COOLER;
  const [low, high] = [ROOF + 0.2, top - 0.16];
  const passes = 4;
  const path = Array.from({ length: passes }, (_, i) => {
    const y = low + ((high - low) * i) / (passes - 1);
    // The upper corner behind is cut off, so the upper passes are shorter.
    const [back, front] = [from + 0.08 + (i === passes - 1 ? 0.14 : 0), to - 0.06];
    const up = (high - low) / (passes - 1) / 4;
    const ends = i % 2 ? [front, back] : [back, front];
    const turn = (z: number): number => z + (z === front ? 0.07 : -0.07);
    const run = [v(x, y, ends[0]!), v(x, y, ends[1]!)];
    return i + 1 < passes
      ? [...run, v(x, y + up, turn(ends[1]!)), v(x, y + 3 * up, turn(ends[1]!))]
      : run;
  }).flat();
  parts.add(
    'hard',
    rope(
      path.map((p) => p.setX(x + side * 0.045)),
      0.04,
      4,
    ),
    FIN_EDGE,
  );
}

/** One pipe runs along all coolers, holds their fins together, and sticks out at both ends of the row. */
function addPipe(parts: PartBin, form: BankForm): void {
  const [y, z] = [ROOF + 0.31, COOLER.from - 0.15];
  const [from, to] = [form.crates[0]! - 0.8, form.crates.at(-1)! + 0.8];
  parts.add('hard', rod(v(from, y, z), v(to, y, z), 0.04, 6), PIPE);
}

/**
 * Every crate sends a thick cable of its own along the sill to the box, so they grow to a bundle on
 * the way there. It hangs a little between its clamps. Two cables leave the box.
 */
export function addCables(parts: PartBin, form: BankForm, footing: Footing): void {
  const x = boxX(form);
  const lie = footing === 'deck' ? 0.05 : 0.03;
  const radius = 0.055;
  const z = PLINTH.front + 0.07;
  const gland = (at: Vector3, way: Vector3): void => {
    parts.add('hard', rod(at, at.clone().addScaledVector(way, 0.09), 0.09, 5), PALETTE.fitting);
  };
  // The one that comes from furthest away lies lowest, so that none has to cross another.
  const high = (crate: number): number => 0.07 + (form.count - 1 - crate) * 0.115;
  const clamps = form.crates.map((crate) => crate - 0.72);
  for (const [i, crate] of form.crates.entries()) {
    const start = frontOf(crate + 0.59, 0.47, 0.02);
    gland(start.clone().add(v(0, 0, -0.03)), v(0, 0, 1));
    const y = high(i);
    const path = [
      start,
      v(start.x - 0.02, start.y - 0.02, z + 0.06),
      v(start.x - 0.16, lerp(y, start.y, 0.3), z + 0.05),
      v(start.x - 0.42, y - 0.02, z),
    ];
    for (let k = i; k >= 0; k -= 1) {
      path.push(v(clamps[k]!, y, z));
      if (k > 0)
        path.push(v((clamps[k]! + clamps[k - 1]!) / 2, y - 0.035 + 0.02 * Math.sin(i * 2 + k), z));
    }
    const end = v(x + BOX.width / 2 - 0.02, 0.2 + y, BOX.z + 0.1);
    path.push(
      v((clamps[0]! - 0.25 + end.x) / 2 + 0.08, Math.max(lie, y - 0.03), z - 0.03),
      end.clone().add(v(0.16, -0.03, 0.02)),
      end,
    );
    parts.add('hard', rope(path, radius, 5), i % 2 ? CABLE : PALETTE.rubber);
  }
  for (const [i, at] of clamps.entries()) {
    const [low, top] = [high(form.count - 1) - 0.07, high(i) + 0.08];
    parts.add(
      'hard',
      softBox([0.07, top - low, 0.16], [at, (low + top) / 2, z + 0.005], 0),
      PALETTE.steel,
    );
  }
  for (const [i, dz] of [-0.2, 0.06].entries()) {
    const start = v(x - BOX.width / 2 + 0.02, 0.42, BOX.z + dz);
    gland(start, v(-1, 0, 0));
    parts.add(
      'hard',
      rope(
        [
          start,
          start.clone().add(v(-0.18, 0, 0)),
          start.clone().add(v(-0.34, -0.14, 0.02)),
          v(start.x - 0.5, lie + 0.05, start.z + 0.1),
          v(start.x - 0.68, lie, start.z + 0.4 + i * 0.1),
          v(start.x - 0.76 + i * 0.1, footing === 'deck' ? lie : -0.4, start.z + 1.1 + i * 0.25),
        ],
        0.07,
        6,
      ),
      PALETTE.rubber,
    );
  }
}

/** The box in which all cables meet. */
export const BOX = { width: 1.05, height: 1.3, depth: 0.72, z: 1.35 } as const;
export const boxX = (form: BankForm): number => form.crates[0]! - CELL.width / 2 - 0.98;

/** The box of switches: one lever cuts everything off, and five lamps tell how full the bank is. */
export function addBox(parts: PartBin, form: BankForm, footing: Footing, full: number): Vector3 {
  const x = boxX(form);
  const front = BOX.z + BOX.depth / 2;
  const y = 0.06 + BOX.height / 2;
  plainCrate(parts, v(x, y, BOX.z), [BOX.width, BOX.height, BOX.depth], {
    radius: 0.2,
    paint: PALETTE.shell,
    steps: 3,
  });
  // A hood that sheds dust and shades the lamps.
  parts.add(
    'hard',
    softBox(
      [BOX.width + 0.22, 0.07, BOX.depth + 0.44],
      [x, y + BOX.height / 2 + 0.06, BOX.z + 0.06],
      0,
      [0.08, 0, 0],
    ),
    wornEdges(PALETTE.shellDark),
  );
  const loop = boxLoop(v(x, 0, BOX.z), BOX.width + 0.1, BOX.depth + 0.1, 0.1);
  addBlock(parts, v(x, 0.13, BOX.z), [BOX.width + 0.12, BOX.depth + 0.12], depthOf(footing));
  addBank(parts, footing, sparsely(loop, 12), 6, 0.24);
  contactShade(parts, loop, { reachMeters: 0.35, detail: 0.35 });
  const plate = front - 0.02;
  parts.add(
    'hard',
    softBox([0.3, 0.52, 0.09], [x - 0.2, y + 0.12, plate], 0.025),
    wornEdges(PALETTE.shellDark),
  );
  const hub = v(x - 0.2, y + 0.06, plate + 0.05);
  const from = (dx: number, dy: number, dz: number): Vector3 => hub.clone().add(v(dx, dy, dz));
  parts.add('fittings', rod(hub, from(0, 0, 0.05), 0.055, 14), PALETTE.steel);
  parts.add('fittings', rod(from(0, 0, 0.03), from(0, 0.23, 0.1), 0.016, 8), PALETTE.steel);
  parts.add(
    'hard',
    rod(from(-0.1, 0.235, 0.105), from(0.1, 0.235, 0.105), 0.03, 10),
    PALETTE.accent,
  );
  parts.add(
    'hard',
    softBox([0.3, 0.56, 0.05], [x + 0.2, y + 0.11, plate], 0.012),
    PALETTE.shellDark,
  );
  for (let i = 0; i < 5; i += 1) {
    const isLit = i < full * 5 - 0.01;
    parts.add(
      isLit ? 'glow' : 'hard',
      softBox([0.19, 0.05, 0.03], [x + 0.2, y - 0.1 + i * 0.105, plate + 0.022], 0),
      isLit ? PALETTE.linen : PALETTE.rubber,
    );
  }
  return v(x, y + 0.1, plate);
}
