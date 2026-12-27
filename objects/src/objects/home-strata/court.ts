import { Color, Vector2, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  clamp01,
  gridSurface,
  lerp,
  loftLoops,
  orientOutward,
  type PartBin,
  place,
  rod,
  rope,
  smoothstep,
  softBox,
  turned,
} from '../../kit/shapes';
import type { BornForm, Colors, Form } from './form';
import { Furnisher } from './furniture';
import { addFoot, drift } from './land';
import { addWedge, crispTunnel, sheet, wedges } from './reveals';
import { DEPTH, wobble } from './wall';

const WHITE = new Color(1, 1, 1);

/** The ground of the born house in front of its wall: what one sits on, steps on, and walks between. */
export function addCourt(parts: PartBin, form: BornForm, colors: Colors): void {
  const { wall, about, door, vents, ends } = form;
  const isHeavy = about.weight === 'heavy';
  const isLong = about.plan === 0;
  // It runs out of the blunt end of the wall, below the small windows.
  const start = isLong ? 3.35 : 2.55;
  addBench(parts, form, colors, about.isFrigid ? start : isLong ? 1.62 : 1.5, ends.right + 0.12);
  if (isHeavy && !about.isFrigid) addBench(parts, form, colors, -1.5, 1.4);
  const heap = (from: number, to: number, high: number): void => {
    if (to - from > 0.5)
      addFoot(parts, wall, from, to, (s) => high * (1 + 0.35 * Math.sin(s * 1.9)));
  };
  const beside = door.s + door.a + 0.3;
  const calm = about.isFrigid ? vents[0]!.s - 0.75 : isHeavy ? -1.6 : 1.45;
  // In the edge between two arcs the wind lets its sand fall.
  heap(beside, calm, isLong ? 0.08 : 0.12);
  heap(ends.left + 0.1, door.s - door.a - 0.25, 0.13);
  for (const vent of vents) addVent(parts, form, colors, vent);
  addWay(parts, form, colors);
  const left = wall.station(ends.left);
  parts.add(
    'ground',
    drift(
      left.at.clone().addScaledVector(left.right, -0.3).addScaledVector(left.out, -0.8),
      1.5,
      0.9,
      0.3,
      1.1,
    ),
    WHITE,
  );
}

/** A seat along the foot of the wall. Evenings have worn a hollow into its edge. */
function addBench(parts: PartBin, form: Form, colors: Colors, from: number, to: number): void {
  const { wall, about } = form;
  const { ice, strata, worn } = colors;
  const high = 0.46;
  const deep = about.weight === 'heavy' ? 0.62 : 0.46;
  const profile: [out: number, y: number, color: Color][] = [
    [deep + 0.05, DEPTH, strata[1]!],
    [deep + 0.035, 0.13, strata[1]!],
    [deep + 0.035, 0.132, strata[2]!],
    [deep + 0.02, high - 0.13, strata[2]!],
    [deep + 0.02, high - 0.128, worn],
    [deep + 0.045, high - 0.11, worn],
    [deep + 0.05, high - 0.05, worn],
    [deep + 0.03, high - 0.014, worn],
    [deep - 0.02, high, worn],
    [deep * 0.55, high - 0.004, worn],
    [-0.14, high + 0.004, worn],
  ];
  const steps = Math.round((to - from) / 0.09);
  const rows = profile.map(([out, y]) =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const s = lerp(from, to, i / steps);
      const nearEnd = Math.min(s - from, to - s);
      const round = Math.sqrt(Math.max(0, 1 - (1 - clamp01(nearEnd / 0.3)) ** 2));
      const hollow =
        0.022 *
        Math.max(0, Math.sin(s * 2.1 + 0.8)) ** 3 *
        smoothstep(0.1, 0.35, out) *
        smoothstep(0.35, 0.46, y);
      const { at, out: away } = wall.station(s);
      const back = Math.min(
        0,
        wall
          .atHeight(s, Math.min(high, wall.shape.crest(s)))
          .sub(at)
          .dot(away),
      );
      return at
        .addScaledVector(away, lerp(back - 0.1, out, round))
        .setY((y > 0 ? y * (0.55 + 0.45 * round) : y) - hollow);
    }),
  );
  // Every step of the profile keeps its own edge.
  const paint = (r: number): Color => (about.isIce ? ice[r < 4 ? 2 : 3]! : profile[r]![2]);
  for (const [first, last] of [
    [0, 1],
    [2, 3],
    [4, 10],
  ] as const)
    parts.add('clay', gridSurface(rows.slice(first, last + 1)), (_p, n) =>
      shade(paint(first), n.y > 0.7 ? 1.08 : 1),
    );
  const lip = Array.from({ length: 7 }, (_, r) =>
    Array.from({ length: steps + 1 }, (_c, c) => {
      const s = lerp(from, to, c / steps);
      const share = Math.min(1, r / 5);
      const { at, out: away } = wall.station(s);
      return at
        .addScaledVector(away, deep - 0.02 + 0.34 * share + (r === 6 ? 0.4 : 0))
        .setY(
          r === 6
            ? DEPTH
            : (0.085 + 0.03 * wobble(s * 1.4)) *
                Math.sqrt(smoothstep(0, 0.4, Math.min(s - from - 0.1, to - s - 0.1))) *
                (1 - share) ** 2 -
                0.05 * share ** 3 -
                0.01,
        );
    }),
  );
  parts.add('ground', gridSurface(lip, { flip: true }), WHITE);
  if (from < 0) return;
  // What children bring home: stones in a row, from dark to pale, below the window at their height.
  const kit = new Furnisher(parts, new Vector3(), 'clay');
  for (let i = 0; i < 6; i += 1) {
    const s = Math.max(2.95, from + 0.5) + i * 0.11;
    if (s > to - 0.4) break;
    const p = wall.station(s).at.addScaledVector(wall.station(s).out, 0.1 + 0.02 * Math.sin(i * 5));
    const size = 0.036 - 0.003 * (i % 3);
    kit.add(
      place(
        turned(
          [
            [size * 0.7, 0],
            [size, size * 0.5],
            [size * 0.8, size * 0.95],
            [size * 0.3, size * 1.2],
          ],
          [0, 0, 0],
          10,
        ),
        [p.x, high - 0.004, p.z],
      ),
      blend(PALETTE.shell, PALETTE.linen, i / 6),
    );
  }
}

/**
 * Cold air passes below the floor through a few wide arches, so that the warm rooms never touch the
 * frozen ground. Round feet carry the floor, and one sees them stand there.
 */
function addVent(parts: PartBin, form: Form, colors: Colors, vent: Form['vents'][number]): void {
  const { wall, about, floor } = form;
  const depths = [
    [0, 0],
    [-0.02, 0.03],
    [-0.03, 0.75],
    [0.25, 0.8],
    [0.3, 1.9],
  ] as const;
  const { at, right, out } = wall.station(vent.s);
  const base = about.isIce ? colors.ice[1]! : colors.strata[2]!;
  const face = wall.atHeight(vent.s, 0.1).sub(at).dot(out);
  parts.add('clay', crispTunnel(wall, vent, depths, 30), (p, n) => {
    const depth = face - p.clone().sub(at).dot(out);
    return shade(base, lerp(0.8, 0.1, clamp01(depth / 1.5) ** 0.7) * (n.y < 0 ? 0.8 : 1));
  });
  parts.add(
    'clay',
    sheet(wall, { ...vent, a: vent.a + 0.3, b: vent.b + 0.3 }, 1.85, 30),
    new Color(0.02, 0.022, 0.026),
  );
  const foot = at.addScaledVector(out, face - 1.05).addScaledVector(right, 0.06);
  parts.add(
    'clay',
    turned(
      [
        [0.3, DEPTH],
        [0.3, 0.02],
        [0.24, 0.07],
        [0.17, 0.12],
        [0.16, floor - 0.2],
        [0.24, floor - 0.08],
      ],
      [foot.x, 0, foot.z],
      20,
    ),
    (p) => shade(about.isIce ? colors.ice[3]! : colors.worn, 0.62 - 0.35 * clamp01(p.y / 0.6)),
  );
  const count = wedges(wall, vent, { count: 15, width: 0.13, proud: 0.012, depth: 0.12 });
  count.forEach((wedge, i) =>
    addWedge(parts, form, colors, wedge, i, i === 0 ? 0.5 : 0.8 + 0.12 * Math.sin(i * 5)),
  );
}

type Way = (across: number, y: number, out: number) => Vector3;

/** From the doorsill to the open land: a floor in the porch, then what the weight of the world asks for. */
function addWay(parts: PartBin, form: Form, colors: Colors): void {
  const { wall, door, porchDepth, sill, about, leaf } = form;
  const station = wall.station(door.s);
  const face = wall.atHeight(door.s, door.y).sub(station.at).dot(station.out);
  const way: Way = (across, y, out) =>
    station.at
      .clone()
      .addScaledVector(station.right, across)
      .addScaledVector(station.out, face + out)
      .setY(y);
  const stone = about.isIce ? colors.ice[3]! : colors.worn;
  const turn = Math.atan2(station.out.x, station.out.z);
  // The sill is hollow in the middle, where every foot has come down.
  const half = door.a - 0.004;
  const sillRows = Array.from({ length: 12 }, (_, r) => {
    const t = r / 11;
    const out = lerp(-porchDepth, 0.2, t);
    return Array.from({ length: 17 }, (_c, c) => {
      const x = lerp(-half, half, c / 16);
      const wear = 0.03 * Math.exp(-((x / 0.3) ** 2)) * smoothstep(-0.7, 0.1, out);
      return way(x, sill - wear - 0.02 * smoothstep(0.13, 0.2, out), out);
    });
  });
  parts.add('porch', gridSurface(sillRows, { flip: true }), (p) =>
    shade(stone, 0.86 + 0.1 * Math.sin(p.x * 3)),
  );
  const nose = [
    sillRows[11]!,
    sillRows[11]!.map((p) =>
      p
        .clone()
        .addScaledVector(station.out, 0.02)
        .setY(p.y - 0.03),
    ),
    sillRows[11]!.map((p) => p.clone().addScaledVector(station.out, 0.03).setY(DEPTH)),
  ];
  parts.add('clay', gridSurface(nose, { flip: true }), shade(stone, 0.92));

  const kerb = (side: number, long: number, high: number, wide: number): void => {
    const at = way(side * (door.a + 0.32 + wide * 0.55), 0, long * 0.42);
    parts.add('ground', drift(at, long, wide, high, Math.PI / 2 - turn - side * 0.18), WHITE);
  };
  if (about.weight === 'heavy') addRamp(parts, form, colors, way, stone);
  else if (about.weight === 'light' || sill > 0.3) addHighSteps(parts, way, stone, sill, turn);
  // Banks on both sides, so that one walks down between them out of the wind.
  if (about.weight === 'heavy') {
    // The ramp fills the hollow. Sand has only gathered low against its outer sides.
    for (const side of [-1, 1])
      parts.add(
        'ground',
        drift(way(side * (door.a + 0.62), 0, 1.5), 1.5, 0.42, 0.13, Math.PI / 2 - turn),
        WHITE,
      );
  } else {
    kerb(-1, 2.9, 0.42, 1.9);
    kerb(1, 2.1, 0.17, 1.1);
  }
  if (about.weight !== 'heavy') addPaving(parts, way, stone, about.weight === 'light');
  addBrush(parts, form, leaf.y);
}

/** Flat stones, each a little out of line with the next, sunk into the soil. */
function addPaving(parts: PartBin, way: Way, stone: Color, isHigh: boolean): void {
  // Below a high sill the steps come first, and the way is shorter.
  const start = isHigh ? 0.95 : 0.3;
  const stones = [
    [0.05, 0.42, 0.52, 0.3],
    [-0.16, 1.02, 0.4, 0.27],
    [0.24, 1.2, 0.36, 0.25],
    [0.02, 1.72, 0.48, 0.28],
    [-0.2, 2.28, 0.36, 0.26],
    [0.2, 2.5, 0.34, 0.24],
  ] as const;
  stones.slice(0, isHigh ? 3 : 6).forEach(([x, out, a, b], i) => {
    const loop = (grow: number, y: number): Vector3[] =>
      Array.from({ length: 26 }, (_, k) => {
        const t = (k / 26) * Math.PI * 2;
        const edge = 1 + 0.06 * Math.sin(t * 3 + i * 2) + 0.04 * Math.sin(t * 5 + i);
        const p = new Vector2(
          Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** 0.7 * (a * edge + grow),
          Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** 0.7 * (b * edge + grow),
        );
        return way(x + p.x, y, start + out + p.y);
      });
    parts.add(
      'clay',
      loftLoops([loop(0.03, DEPTH), loop(0.008, 0.018), loop(-0.012, 0.034)], { capEnd: true }),
      shade(stone, 0.78 + 0.1 * Math.abs(Math.sin(i * 4))),
    );
    // A little sand lies against each edge.
    parts.add(
      'ground',
      orientOutward(
        gridSurface([loop(0.004, 0.022), loop(0.05, 0.008), loop(0.13, -0.015), loop(0.4, DEPTH)], {
          closed: true,
        }),
      ),
      WHITE,
    );
  });
}

/** One step up to the knee, then one more: nobody here lifts more than a third of their weight. */
function addHighSteps(parts: PartBin, way: Way, stone: Color, sill: number, turn: number): void {
  const step = (size: [number, number, number], x: number, out: number): void => {
    const p = way(x, size[1] / 2 + DEPTH, out);
    parts.add(
      'clay',
      place(softBox(size, [0, 0, 0], 0.05, [0, 0, 0], 3), p, [0, turn, 0]),
      (_p, n) => shade(stone, n.y > 0.7 ? 1 : 0.8),
    );
  };
  step([1.15, sill / 2 - DEPTH, 0.52], 0.1, 0.52);
  // A tall slender pole to catch hold of, with a bend where the hand goes.
  const pole = Array.from({ length: 15 }, (_, i) => {
    const t = i / 14;
    return way(
      0.86 + 0.1 * Math.sin(t * Math.PI),
      sill + 1.35 * t - 0.06 - sill * (1 - t) * 0.98,
      0.72 - 0.42 * t ** 2,
    );
  });
  parts.add('made', rope(pole, 0.019, 9), PALETTE.wood);
}

/** Where the ramp begins, measured from the face of the wall. */
const RAMP_START = 0.12;
const rampOf = (sill: number): { landing: number; long: number } => ({
  landing: 0.8,
  long: Math.max(1.7, sill * 8.5),
});

/**
 * How far the floor before the leaf reaches out from the face of the wall, and where one stands on
 * the ground. `addWay` builds what lies between.
 */
export function reachOfWay({ about, sill }: Form): { floor: number; ground: number } {
  if (about.weight === 'heavy') {
    const { landing, long } = rampOf(sill);
    return { floor: RAMP_START + landing, ground: RAMP_START + landing + long };
  }
  // High steps end 0.78 m before the wall. A low sill needs only one stride.
  return { floor: 0.2, ground: about.weight === 'light' || sill > 0.3 ? 0.95 : 0.6 };
}

/**
 * Broad and shallow, because a fall weighs more here. One steps out onto a level landing, takes hold
 * of a rail that is let into the wall, and only then goes down. Curbs of fired brick keep a foot or
 * a cart from leaving the edge, and a line of brick across the way tells the sole how far it is.
 */
function addRamp(parts: PartBin, form: Form, colors: Colors, way: Way, stone: Color): void {
  const { sill, door, wall } = form;
  const { landing, long } = rampOf(sill);
  const half = door.a + 0.2;
  const start = RAMP_START;
  const total = landing + long;
  /** Height of the way at a distance from its start. Its foot lies a finger above the soil. */
  const levelAt = (d: number): number =>
    lerp(sill, 0.015, clamp01((d - landing) / long)) - 0.012 * smoothstep(0, 0.2, landing - d);
  const steps = 26;
  const deck = Array.from({ length: 13 }, (_, r) =>
    Array.from({ length: steps + 1 }, (_c, c) => {
      const d = (total * c) / steps;
      const x = lerp(-half, half, r / 12);
      return way(x, levelAt(d) - 0.006 * Math.exp(-((x / 0.34) ** 2)), start + d);
    }),
  );
  const pale = blend(stone, PALETTE.linen, 0.22);
  parts.add('clay', gridSurface(deck), (p) =>
    shade(pale, 0.98 + 0.03 * Math.sin(p.x * 5 + p.z * 3)),
  );
  const nose = [deck.map((row) => row[steps]!), deck.map((row) => row[steps]!.clone().setY(DEPTH))];
  parts.add('clay', gridSurface(nose, { flip: true }), shade(pale, 0.85));

  const brick = form.about.isIce ? colors.ice[1]! : colors.clay;
  const across = way(1, 0, 0).sub(way(0, 0, 0));
  const turn = Math.atan2(-across.z, across.x);
  const slope = Math.atan2(sill - 0.015, long);
  const lay = (
    size: [number, number, number],
    x: number,
    d: number,
    lift: number,
    tone: number,
  ): void => {
    const box = softBox(size, [0, 0, 0], Math.min(...size) * 0.24, [0, 0, 0], 2);
    if (d > landing) box.rotateX(slope);
    parts.add(
      'clay',
      place(box, way(x, levelAt(d) + lift, start + d), [0, turn, 0]),
      shade(brick, tone),
    );
  };
  const count = Math.round(total / 0.26);
  for (const side of [-1, 1])
    for (let i = 0; i < count; i += 1)
      lay(
        [0.17, 0.11 - DEPTH, total / count - 0.012],
        side * (half + 0.07),
        ((i + 0.5) * total) / count,
        (0.11 + DEPTH) / 2 + 0.006 * Math.sin(i * 3.1 + side),
        0.94 + 0.1 * Math.abs(Math.sin(i * 2.3 + side)),
      );
  for (let d = landing; d < total - 0.12; d += 0.32)
    lay([half * 2 - 0.03, 0.04, 0.055], 0, d, -0.012, 0.92);

  for (const side of [-1, 1]) {
    const x = side * (half + 0.27);
    for (const d of [landing, landing + long * 0.5, total - 0.12])
      parts.add(
        'clay',
        turned(
          [
            [0.14, DEPTH - levelAt(d)],
            [0.125, 0.1],
            [0.095, 0.5],
            [0.1, 0.62],
            [0.07, 0.67],
          ],
          way(x, levelAt(d), start + d).toArray(),
          18,
        ),
        shade(stone, 0.9),
      );
    // The rail begins inside the wall, beside the brick of the door and not across it.
    const s = door.s + x;
    const inWall = wall.atHeight(s, sill + 0.74).addScaledVector(wall.station(s).out, -0.08);
    const rail = [
      inWall,
      ...Array.from({ length: 14 }, (_, i) => {
        const d = lerp(0.35, total + 0.08, i / 13);
        return way(x, levelAt(d) + 0.74, start + d);
      }),
    ];
    parts.add('made', rope(rail, 0.042, 12), PALETTE.wood);
    const tip = rail.at(-1)!;
    parts.add(
      'made',
      rod(tip.clone().lerp(rail.at(-2)!, 0.03), tip.clone().lerp(rail.at(-2)!, -0.03), 0.043, 12),
      PALETTE.woodDark,
    );
  }
}

/** Whoever comes in brushes the dust off first. The brush is bound from reed of the beds. */
function addBrush(parts: PartBin, form: Form, eye: number): void {
  const { wall, door } = form;
  const x = 0;
  const y = Math.min(1.5, eye + 0.1);
  const s = door.s + door.a + 0.42;
  const face = wall.atHeight(s, y - 0.25);
  const { right, out: away } = wall.station(s);
  const way: Way = (across, high, out) =>
    face
      .clone()
      .addScaledVector(right, across)
      .addScaledVector(away, out + 0.045)
      .setY(high);
  const bottom = way(x, y - 0.5, 0.0);
  const top = way(x, y, -0.02);
  parts.add(
    'made',
    rod(way(x, y + 0.02, -0.12), way(x, y + 0.03, 0.045), 0.012, 8),
    PALETTE.woodDark,
  );
  const loop = Array.from({ length: 9 }, (_, i) => {
    const t = (i / 8) * Math.PI;
    return way(x - 0.02 * Math.cos(t), y + 0.03 + 0.03 * (Math.sin(t) - 1), 0.025);
  });
  parts.add('made', rope(loop, 0.003, 4), PALETTE.webbing);
  parts.add('made', rod(top, bottom.clone().lerp(top, 0.42), 0.011, 8), PALETTE.wood);
  const middle = bottom.clone().lerp(top, 0.42);
  parts.add(
    'made',
    turned(
      [
        [0.016, 0.02],
        [0.028, -0.02],
        [0.05, -0.16],
        [0.056, -0.24],
        [0.002, -0.235],
      ].reverse() as [number, number][],
      middle.toArray(),
      14,
    ),
    PALETTE.rope,
  );
  parts.add(
    'made',
    turned(
      [
        [0.031, -0.045],
        [0.034, -0.035],
        [0.031, -0.025],
      ],
      middle.toArray(),
      14,
    ),
    PALETTE.wool,
  );
}
