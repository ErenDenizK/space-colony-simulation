import { type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, profileRing, rod, softBox, turned } from '../../kit/shapes';
import { byWeight, type Form, type House } from './form';
import { layIce } from './ice';
import type { LitParts } from './lit';
import {
  cane,
  facets,
  framedPane,
  freeSpans,
  type Hole,
  holeOf,
  lashing,
  sheet,
  ticks,
} from './shapes';
import { at } from './things';
import { stone, waterJar } from './things-outside';
import {
  CANE,
  CORD,
  EARTH,
  FIRED,
  ICE,
  ICE_DEEP,
  OILED,
  PLASTER,
  REED,
  REED_NEW,
  vary,
} from './tints';

export interface Lit {
  screens: LitParts;
  ice: LitParts;
}

/** Everything below the sweep that one sees from outside: walls, hall, lock, and floor. */
export function addWalls(house: House, lit: Lit): void {
  addFrontWall(house, lit);
  for (const side of [-1, 1] as const) addEndWall(house, lit, side);
  addHallFloor(house, lit);
  addNeighborsDoor(house);
  addHallThings(house, lit);
}

/** Top of the solid part of the front wall. Above it, cloth in frames lets the evening out. */
const lintelOf = ({ window }: Form): number => window.y + window.height / 2 + 0.2;

interface Course {
  index: number;
  y0: number;
  y1: number;
  from: number;
  to: number;
  across: number;
  depth: number;
  axis: 'x' | 'z';
  /** Which way is out. */
  out: -1 | 1;
}

/** One layer of whatever the walls are made of, along x or along z. */
function layCourse(house: House, course: Course): void {
  const { y0, y1, from, to } = course;
  if (to - from < 0.05 || y1 - y0 < 0.03) return;
  if (house.form.wishes.isFrigid) layFur(house, course);
  else layEarth(house, course);
}

/** Rammed soil: each layer follows the one below, never quite level, and has the color of its pit. */
function layEarth({ parts, random }: House, course: Course): void {
  const { index, y0, y1, from, to, across, depth, axis, out } = course;
  const as = ticks(from, to, 0.24);
  // Neighbors share this line, on both sides of an opening too.
  const line = (i: number, a: number): number =>
    0.016 * Math.sin(a * 1.7 + i * 2.3) + 0.009 * Math.sin(a * 4.3 + i * 1.1);
  const lay = (a: number, y: number, away: number): Vector3 => {
    const reach = across + out * (depth / 2 + away);
    return axis === 'x' ? at(a, y, reach) : at(reach, y, a);
  };
  const lip = 0.012 * ((index * 0.618) % 1);
  const profile = (a: number): [number, number][] => {
    const [low, high] = [y0 + line(index, a), y1 + line(index + 1, a)];
    return [
      [low, -0.2],
      [low + 0.001, lip - 0.006],
      [low + 0.008, lip],
      [high - 0.008, lip],
      [high - 0.001, lip - 0.006],
      [high, -0.2],
    ];
  };
  const color = vary(EARTH[(index * 3) % EARTH.length]!, 0.05, random);
  const flip = axis === 'z' && out > 0;
  const rows = Array.from({ length: 6 }, (_, r) =>
    as.map((a) => lay(a, profile(a)[r]![0], profile(a)[r]![1])),
  );
  parts.add('hard', gridSurface(rows, { flip }), color);
  for (const [end, isLast] of [
    [from, false],
    [to, true],
  ] as const) {
    const face = profile(end).map(([y, away]) => [lay(end, y, -depth), lay(end, y, away)]);
    parts.add('hard', gridSurface(face, { flip: isLast !== flip }), color);
  }
}

/**
 * A skirt of reed over the one below. The furrier a wall, the less the cold air in it moves, and air
 * that does not move is the warmest wall there is.
 */
function layFur({ parts, random }: House, course: Course): void {
  const { index, y0, y1, from, to, across, depth, axis, out } = course;
  const xs = ticks(from, to, 0.2);
  const phase = random() * 9;
  const lay = (a: number, y: number, away: number): Vector3 => {
    const reach = across + out * (depth / 2 + away);
    return axis === 'x' ? at(a, y, reach) : at(reach, y, a);
  };
  const profile = [
    [-0.02, -0.12],
    [-0.07, 0.03],
    [-0.055, 0.075],
    [0.0, 0.095],
    [0.12, 0.07],
    [y1 - y0 + 0.03, -0.02],
  ] as const;
  // Trimmed with a knife, so the lower edge runs a little up and down.
  const edge = (a: number): number =>
    0.012 * Math.sin(a * 7 + phase) + 0.007 * Math.sin(a * 17 + phase);
  const rows = profile.map(([up, away], r) =>
    xs.map((a) => lay(a, y0 + up + (r < 4 ? edge(a) : 0), away)),
  );
  const color = vary(blend(REED, REED_NEW, 0.2 + 0.5 * ((index * 0.37) % 1)), 0.05, random);
  const flip = axis === 'z' && out > 0;
  parts.add('hard', gridSurface(rows, { flip }), (_position, _normal, corner) =>
    corner < xs.length * 2
      ? shade(color, 0.62)
      : corner < xs.length * 3
        ? shade(color, 1.12)
        : color,
  );
  for (const [end, isLast] of [
    [from, false],
    [to, true],
  ] as const) {
    const face = profile.map(([up, away]) => [lay(end, y0 + up, -0.12), lay(end, y0 + up, away)]);
    parts.add('hard', gridSurface(face, { flip: isLast !== flip }), shade(color, 0.8));
  }
}

/** Heights of the layers. A joint meets the foot and the head of each window. */
function coursesBetween(
  { wishes }: Form,
  low: number,
  high: number,
  holes: readonly Hole[] = [],
): [number, number][] {
  const step = wishes.isFrigid ? 0.3 : 0.17;
  const marks = holes
    .flatMap(({ y0, y1 }) => [y0, y1])
    .sort((a, b) => a - b)
    .filter((mark, i, all) => i === 0 || mark - all[i - 1]! > 0.05);
  const edges = ticks(low, high, step, marks);
  // Rammed layers differ a little; skirts of reed do not.
  const bend = wishes.isFrigid ? 0 : 0.055;
  const bent = edges.map((y, i) =>
    marks.includes(y) || i === 0 || i === edges.length - 1 ? y : y + bend * Math.sin(i * 2.7),
  );
  return bent.slice(1).map((y, i) => [bent[i]!, y]);
}

function addFrontWall(house: House, lit: Lit): void {
  const { parts, form, random } = house;
  const { floor, wallZ, wallDepth, left, right, window, others, roof, thick, wishes, door } = form;
  const face = wishes.isFrigid ? 0.12 : 0.085;
  const openings = [window, ...others];
  const holes = openings.map((o) => holeOf(o, face * 0.8));
  const under = (x: number): number => roof.heightAt(x, wallZ - 0.12, -thick - 0.02);
  const lintel = lintelOf(form);
  const lowest = Math.min(...ticks(left, right, 0.5).map(under));
  const hasScreens = !wishes.isFrigid && lowest - lintel > 0.12;
  const solidTop = hasScreens ? lintel : Math.max(...ticks(left, right, 0.5).map(under));
  const doorHole: Hole = {
    x0: door.x - door.width / 2 - door.jamb + 0.05,
    x1: door.x + door.width / 2 + door.jamb - 0.05,
    y0: floor,
    y1: floor + door.height,
  };
  const depth = wallDepth - 0.05;
  if (wishes.isIce) addIceFront(house, lit, { solidTop, under, doorHole, face });
  const courses = wishes.isIce ? [] : coursesBetween(form, floor - 0.04, solidTop, holes);
  for (const [index, [y0, y1]] of courses.entries())
    for (const [a, b] of freeSpans(left, right, y0, y1, [...holes, doorHole])) {
      // Under a bowed roof the ends of the upper layers are shorter.
      let [from, to] = [a, b];
      while (from < to && under(from) < y1) from += 0.08;
      while (to > from && under(to) < y1) to -= 0.08;
      layCourse(house, {
        index,
        y0,
        y1,
        from,
        to,
        across: wallZ - depth / 2,
        depth,
        axis: 'x',
        out: 1,
      });
    }
  // Behind the courses lies the core of the wall, so that no joint is a gap. Behind ice it is the
  // lining: oiled cloth on canes, and the light that it lets out goes on through the blocks.
  const core = wishes.isFrigid ? shade(REED, 0.6) : shade(EARTH[2], 0.8);
  const coreZ = wishes.isIce ? wallZ - LINING_GAP : wallZ - 0.09;
  const coreSheet = sheet(
    ticks(
      left + 0.05,
      right - 0.05,
      0.4,
      openings.flatMap((o) => [holeOf(o).x0, holeOf(o).x1]),
    ),
    ticks(
      0,
      1,
      0.1,
      openings.flatMap((o) =>
        [holeOf(o).y0, holeOf(o).y1].map((y) => (y - floor) / (solidTop - floor)),
      ),
    ),
    openings.map((o) => {
      const { x0, x1, y0, y1 } = holeOf(o);
      return {
        x0,
        x1,
        y0: (y0 - floor) / (solidTop - floor),
        y1: (y1 - floor) / (solidTop - floor),
      };
    }),
    (x, v) => at(x, Math.min(floor + v * (solidTop - floor), under(x) + 0.04), coreZ),
  );
  if (wishes.isIce)
    lit.screens.add(coreSheet, shade(PLASTER, 0.8), (p) => 0.34 * lampsBehind(form)(p.x, p.y));
  else parts.add('hard', coreSheet, core);
  const lintelPaint = wishes.weight === 2 ? FIRED : shade(CANE, 0.88);
  const lining = blend(PLASTER, PALETTE.wood, 0.25);
  for (const [i, o] of openings.entries())
    framedPane(parts, o, {
      z: wallZ,
      depth: wallDepth,
      face,
      stand: 0.05,
      paint: OILED,
      lining,
      inner: i ? 0.06 : 0.1,
      steps: 8,
      ...(wishes.isIce && { back: LINING_GAP }),
    });
  // The sill is one plank or slab, deep enough for a cup from either side.
  const sill = (o: typeof window): void => {
    parts.add(
      'hard',
      softBox(
        [o.width + face * 2.6, 0.06, 0.22],
        [o.x, o.y - o.height / 2 - face - 0.01, wallZ + 0.07],
        0.022,
        [0, 0, 0],
        2,
      ),
      shade(OILED, 1.25),
    );
  };
  sill(window);
  if (!hasScreens) return;
  // Head beam: two canes, or a clay lintel.
  if (wishes.weight === 2)
    parts.add(
      'hard',
      softBox(
        [right - left, 0.16, wallDepth + 0.04],
        [(left + right) / 2, lintel + 0.06, wallZ - wallDepth / 2 + 0.02],
        0.04,
        [0, 0, 0],
        2,
      ),
      lintelPaint,
    );
  else
    for (const [dz, dy] of [
      [0.0, 0.05],
      [-0.13, 0.05],
    ] as const)
      parts.add(
        'hard',
        rod(
          at(left - 0.25, lintel + dy, wallZ + dz),
          at(right + 0.25, lintel + dy, wallZ + dz),
          0.058,
          10,
        ),
        vary(lintelPaint, 0.06, random),
      );
  // Screens of cloth between short canes, up to the roof. By night they draw the line of the roof.
  const marks = ticks(left + 0.12, right - 0.12, 0.62, [window.x - 1.4, window.x + 1.4]);
  for (const x of marks) {
    const top = under(x);
    if (top - lintel < 0.14) continue;
    parts.add(
      'hard',
      rod(at(x, lintel, wallZ - 0.05), at(x, top + 0.03, wallZ - 0.05), 0.026, 7),
      shade(CANE, 0.92),
    );
  }
  for (let i = 1; i < marks.length; i += 1) {
    const [a, b] = [marks[i - 1]!, marks[i]!];
    const columns = [0, 0.25, 0.5, 0.75, 1].map((u) => lerp(a, b, u));
    const low = lintel + 0.09;
    if (Math.min(...columns.map(under)) - low < 0.05) continue;
    const rows = [0, 0.25, 0.5, 0.75, 1].map((v) =>
      columns.map((x) =>
        at(x, lerp(low, under(x) + 0.02, v), wallZ - 0.075 + 0.012 * Math.sin(v * Math.PI)),
      ),
    );
    const own = 0.85 + 0.2 * random();
    lit.screens.add(gridSurface(rows), vary(PALETTE.linen, 0.04, random), (p) => {
      const inLiving = p.x > form.room.left ? 1 : 0.42;
      const share = (p.y - low) / Math.max(0.2, under(p.x) - low);
      return (
        inLiving * own * (0.5 + 0.42 * Math.exp(-(((p.x - 0.1) / 2.2) ** 2))) * (1 - 0.35 * share)
      );
    });
  }
}

/** Clear width between the lining of a house of ice and the outer line of its wall. */
const LINING_GAP = 0.21;

/** Lamps of the room stand behind the middle, and the gap carries their light to both sides. */
const lampsBehind =
  ({ window, floor }: Form) =>
  (x: number, y: number): number =>
    (0.16 + 0.62 * Math.exp(-(((x - window.x + 0.2) / 2.0) ** 2))) *
    (0.72 + 0.28 * Math.min(1, Math.max(0, (y - floor) / 1.6)));

/**
 * Warm rooms melt their own walls. So the ice stands a hand's breadth in front of the lining, held off
 * by canes, and stops short of every window: there one sees the gap, and how thin the blocks are.
 */
function addIceFront(
  { parts, form, random }: House,
  lit: Lit,
  {
    solidTop,
    under,
    doorHole,
    face,
  }: { solidTop: number; under: (x: number) => number; doorHole: Hole; face: number },
): void {
  const { floor, wallZ, left, right, window, others } = form;
  const holes = [window, ...others].map((o) => holeOf(o, face + 0.15));
  const posts = ticks(left + 0.3, right - 0.3, 0.62).filter((x) =>
    [window, ...others].every((o) => Math.abs(x - o.x) > o.width / 2 + face + 0.05),
  );
  layIce(
    lit.ice,
    { axis: 'x', out: 1, face: wallZ + 0.09, posts, light: lampsBehind(form) },
    { from: left - 0.02, to: right + 0.02, low: floor - 0.04, high: solidTop },
    { holes: [...holes, doorHole], topAt: (x) => under(x) + 0.03, random },
  );
  for (const x of posts)
    parts.add(
      'hard',
      rod(
        at(x, floor, wallZ - LINING_GAP + 0.05),
        at(x, Math.min(solidTop, under(x)), wallZ - LINING_GAP + 0.05),
        0.034,
        8,
      ),
      shade(CANE, 0.9),
    );
}

/** The two ends: thick, blind walls that rise with the roof and hold it against the wind. */
function addEndWall(house: House, lit: Lit, side: -1 | 1): void {
  const { form, parts } = house;
  const { left, right, wallZ, floor, roof, thick, wallDepth, wishes } = form;
  const depth = Math.max(0.34, wallDepth);
  const x = side < 0 ? left + depth / 2 - 0.02 : right - depth / 2 + 0.02;
  const low = wishes.isFrigid ? floor - 0.06 : -0.12;
  const under = (z: number): number => roof.heightAt(x, z, -thick - 0.02);
  const crest = Math.max(...ticks(-1.5, wallZ, 0.25).map(under));
  // The core follows the roof itself, so that no light shows over the steps of the layers.
  const face = x + side * (depth / 2 - (wishes.isIce ? 0.24 : 0.1));
  const zs = ticks(roof.depthAt(x, low + 0.1, -thick - 0.02) + 0.05, wallZ - 0.06, 0.3);
  parts.add(
    'hard',
    gridSurface(
      [0, 0.5, 1].map((v) => zs.map((z) => at(face, lerp(low, under(z) + 0.05, v), z))),
      { flip: side > 0 },
    ),
    wishes.isIce ? PLASTER : wishes.isFrigid ? shade(REED, 0.6) : shade(EARTH[2], 0.86),
  );
  if (wishes.isIce) {
    const back = zs[0]! - 0.04;
    layIce(
      lit.ice,
      {
        axis: 'z',
        out: side,
        face: x + side * (depth / 2 + 0.06),
        posts: ticks(back, wallZ, 0.66).slice(1, -1),
        light: (z, y) => 0.4 * Math.exp(-(((z + 0.2) / 1.7) ** 2)) * (y < floor ? 0.25 : 1),
      },
      { from: back, to: wallZ - 0.06, low, high: crest },
      { topAt: (z) => under(z) + 0.03, random: house.random },
    );
    return;
  }
  for (const [index, [y0, y1]] of coursesBetween(form, low, crest).entries()) {
    let front = wallZ - 0.02;
    while (front > -1.5 && under(front) < y1 - 0.02) front -= 0.06;
    const back = roof.depthAt(x, y1 - 0.02, -thick - 0.02) + 0.04;
    if (front - back < 0.25) continue;
    if (wishes.isFrigid)
      parts.add(
        'hard',
        softBox(
          [depth - 0.06, y1 - y0 + 0.02, front - back - 0.04],
          [x, (y0 + y1) / 2, (front + back) / 2],
          0.005,
        ),
        shade(REED, 0.6),
      );
    layCourse(house, {
      index: index + 2,
      y0,
      y1,
      from: back,
      to: front,
      across: x,
      depth,
      axis: 'z',
      out: side,
    });
  }
}

/** The floor of the hall is the floor of the house: neighbors step up once and are inside. */
function addHallFloor(house: House, lit: Lit): void {
  const { parts, form, random, footing } = house;
  const { floor, left, right, hallZ, wallZ, wishes, door } = form;
  const [from, to] = [left - 0.3, right + 0.55];
  const middle = (from + to) / 2;
  const isFrigid = wishes.isFrigid;
  if (isFrigid) {
    // Boards on beams on feet: below them the wind keeps the frozen ground frozen.
    parts.add(
      'hard',
      softBox(
        [to - from, 0.12, hallZ + 2.6],
        [middle, floor - 0.11, (hallZ - 2.6) / 2],
        0.03,
        [0, 0, 0],
        2,
      ),
      shade(CANE, 0.62),
    );
    const feet = byWeight(wishes, 4, 5, 8);
    for (let i = 0; i < feet; i += 1)
      for (const z of [hallZ - 0.35, 0.9, -1.7]) {
        const x = lerp(from + 0.45, to - 0.45, i / (feet - 1));
        const radius = byWeight(wishes, 0.055, 0.085, 0.15);
        parts.add(
          'hard',
          turned(
            [
              [0.34, -0.06],
              [0.34, 0.06],
              [0.3, 0.1],
              [radius, 0.16],
              [radius, floor - 0.3],
              [radius * 1.9, floor - 0.16],
            ],
            [x, 0, z],
            14,
          ),
          wishes.weight === 2 ? FIRED : shade(CANE, 0.78),
        );
      }
    for (const z of [hallZ - 0.35, -1.7])
      for (let i = 1; i < feet; i += 1) {
        const [a, b] = [i - 1, i].map((k) => lerp(from + 0.45, to - 0.45, k / (feet - 1)));
        if (wishes.weight < 2)
          parts.add(
            'hard',
            rod(
              at(a!, i % 2 ? 0.2 : floor - 0.25, z),
              at(b!, i % 2 ? floor - 0.25 : 0.2, z),
              0.024,
              6,
            ),
            shade(CANE, 0.7),
          );
      }
  } else if (footing !== 'deck' && wishes.isIce) {
    parts.add(
      'hard',
      softBox(
        [to - from - 0.2, floor, hallZ - wallZ + 0.4],
        [middle, floor / 2 - 0.08, (hallZ + wallZ - 0.5) / 2],
        0.02,
      ),
      ICE_DEEP,
    );
    const light = (): number => 0.05;
    const area = { low: -0.1, high: floor - 0.055 };
    layIce(
      lit.ice,
      { axis: 'x', out: 1, face: hallZ + 0.06, light },
      { ...area, from, to },
      { random },
    );
    for (const side of [-1, 1] as const)
      layIce(
        lit.ice,
        { axis: 'z', out: side, face: side < 0 ? from - 0.02 : to + 0.02, light },
        { ...area, from: wallZ - 0.4, to: hallZ - 0.09 },
        { random },
      );
  } else if (footing !== 'deck') {
    const layers = Math.max(2, Math.round(floor / 0.14));
    for (let i = 0; i < layers; i += 1) {
      const [y0, y1] = [
        lerp(-0.14, floor - 0.05, i / layers),
        lerp(-0.14, floor - 0.05, (i + 1) / layers),
      ];
      const grow = 0.05 * (1 - i / layers);
      parts.add(
        'hard',
        softBox(
          [to - from + grow * 2, y1 - y0, hallZ - wallZ + 0.5 + grow],
          [middle, (y0 + y1) / 2, (hallZ + wallZ - 0.5 + grow) / 2],
          0.03,
          [0, 0, 0],
          2,
        ),
        vary(EARTH[(i + 1) % 4]!, 0.04, random),
      );
    }
  }
  // Paving, worn pale on the way from the step to the door.
  const wide = 0.52;
  const columns = Math.round((to - from) / wide);
  const zs = Math.max(4, Math.round((hallZ - wallZ + 0.1) / 0.44));
  const tileTone = isFrigid
    ? shade(CANE, 0.95)
    : wishes.isIce
      ? shade(PALETTE.wood, 0.8)
      : blend(FIRED, EARTH[0], 0.45);
  for (let c = 0; c < columns; c += 1)
    for (let r = 0; r < zs; r += 1) {
      const [x0, x1] = [lerp(from, to, c / columns), lerp(from, to, (c + 1) / columns)];
      const [z0, z1] = [lerp(wallZ - 0.12, hallZ, r / zs), lerp(wallZ - 0.12, hallZ, (r + 1) / zs)];
      const [x, z] = [(x0 + x1) / 2, (z0 + z1) / 2];
      const walked =
        0.2 * Math.exp(-(((x - door.x) / 0.7) ** 2)) +
        0.1 * Math.exp(-(((x - 0.8) / 1.6) ** 2 + ((z - wallZ - 0.8) / 0.6) ** 2));
      parts.add(
        'hard',
        softBox([x1 - x0 - 0.012, 0.05, z1 - z0 - 0.012], [x, floor - 0.025, z], 0.006),
        shade(vary(tileTone, 0.07, random), 0.92 + walked),
      );
    }
  parts.add(
    'hard',
    softBox(
      [to - from + 0.06, 0.075, 0.2],
      [middle, floor - 0.035, hallZ + 0.02],
      0.028,
      [0, 0, 0],
      2,
    ),
    shade(tileTone, 1.12),
  );
  addWayUp(house, lit);
}

/** From the ground to the hall, in steps that fit the legs of this world. */
function addWayUp(house: House, lit: Lit): void {
  const { parts, form, random } = house;
  const { floor, hallZ, door, wishes } = form;
  const tone = wishes.isIce ? ICE : EARTH[1];
  void lit;
  const front = wishes.isFrigid ? Math.max(hallZ, door.z + 1.25) : hallZ;
  if (wishes.weight === 2) {
    // Twice the weight: nobody lifts a foot who can roll a cart. A ramp with rails to pull on.
    const isLong = floor > 0.5;
    const rise = isLong ? 5.2 : 6.4;
    const long = floor * rise;
    const wide = 1.35;
    const lay = isLong
      ? (along: number, across: number, y: number): Vector3 =>
          at(door.x - 0.7 + 1.2 + along, y, front + 0.1 + across + wide / 2)
      : (along: number, across: number, y: number): Vector3 =>
          at(door.x + across, y, front + 0.1 + along);
    const half = wide / 2;
    const corner = (along: number, across: number, up = 0): Vector3 =>
      lay(along, across, floor * (1 - along / long) + up - 0.01);
    const down = (along: number, across: number): Vector3 => lay(along, across, -0.1);
    const flip = isLong;
    const quad = (
      a: Vector3,
      b: Vector3,
      c: Vector3,
      d: Vector3,
    ): [Vector3, Vector3, Vector3, Vector3] => (flip ? [d, c, b, a] : [a, b, c, d]);
    parts.add(
      'hard',
      facets([
        quad(corner(long, -half), corner(long, half), corner(0, half), corner(0, -half)),
        quad(down(long, half), down(0, half), corner(0, half), corner(long, half)),
        quad(down(0, -half), down(long, -half), corner(long, -half), corner(0, -half)),
        quad(down(long, -half), down(long, half), corner(long, half), corner(long, -half)),
      ]),
      tone,
    );
    if (isLong)
      parts.add(
        'hard',
        softBox(
          [1.45, floor, wide],
          [door.x + 0.05, floor / 2 - 0.05, front + 0.1 + half],
          0.04,
          [0, 0, 0],
          2,
        ),
        tone,
      );
    // Ribs across give feet a hold.
    for (let k = 1; k < 7; k += 1)
      parts.add(
        'hard',
        rod(
          corner((long * k) / 7, -half + 0.1, 0.005),
          corner((long * k) / 7, half - 0.1, 0.005),
          0.018,
          6,
        ),
        shade(tone, 0.82),
      );
    for (const side of isLong ? [1] : [-1, 1]) {
      const posts = [0.05, 0.5, 0.95].map((t) => corner(long * t, side * (half - 0.08)));
      for (const p of posts)
        parts.add(
          'hard',
          turned(
            [
              [0.085, -0.05],
              [0.07, 0.1],
              [0.06, 0.72],
              [0.075, 0.8],
            ],
            p.toArray(),
            10,
          ),
          FIRED,
        );
      parts.add(
        'hard',
        cane(
          [posts[0]!, posts[1]!, posts[2]!].map((p) => p.clone().add(at(0, 0.8, 0))),
          0.045,
          9,
          2,
        ),
        shade(CANE, 0.9),
      );
    }
    return;
  }
  const rise = wishes.weight === 0 ? 0.42 : wishes.isFrigid ? 0.235 : 0.2;
  const count = Math.max(1, Math.ceil(floor / rise - 0.05) - 1);
  const run = wishes.weight === 0 ? 0.42 : wishes.isFrigid ? 0.3 : 0.38;
  for (let i = 0; i < count; i += 1) {
    const top = floor - ((i + 1) * floor) / (count + 1);
    const wide = 1.75 + i * 0.16;
    parts.add(
      'hard',
      softBox(
        [wide, top + 0.1, run + 0.14],
        [door.x + 0.1, (top - 0.1) / 2, front + 0.05 + (i + 0.5) * run],
        0.045,
        [0, 0, 0],
        2,
      ),
      vary(tone, 0.05, random),
    );
    // Feet have hollowed the middle: a pale dish where everyone steps.
    parts.add(
      'hard',
      softBox(
        [wide * 0.42, 0.012, run * 0.62],
        [door.x + 0.05, top + 0.002, front + 0.09 + (i + 0.5) * run],
        0.005,
      ),
      shade(tone, 1.16),
    );
  }
}

/** The door that neighbors use, wide and never locked, before a small lock for the air. */
function addNeighborsDoor(house: House): void {
  const { parts, form, random } = house;
  const { door, wallZ, floor, wishes } = form;
  const { x, width, height, z } = door;
  const wall = door.jamb - 0.09;
  const half = width / 2 + 0.09;
  const top = floor + height + 0.1;
  const color = wishes.isFrigid
    ? blend(REED, REED_NEW, 0.4)
    : wishes.isIce
      ? PLASTER
      : blend(EARTH[1], PALETTE.linen, 0.35);
  const radius = Math.min(wall * 0.45, 0.09);
  for (const side of [-1, 1]) {
    parts.add(
      'hard',
      softBox(
        [wall, top - floor + 0.1, z - wallZ + 0.04],
        [x + side * (half + wall / 2), (top + floor) / 2, (z + wallZ) / 2],
        radius,
        [0, 0, 0],
        3,
      ),
      color,
    );
  }
  const roofPieces = 7;
  for (let i = 0; i < roofPieces; i += 1) {
    // A cap of split cane, slightly bowed.
    const u = (i + 0.5) / roofPieces - 0.5;
    parts.add(
      'hard',
      softBox(
        [((half + wall) * 2 + 0.12) / roofPieces + 0.004, 0.11, z - wallZ + 0.24],
        [x + u * ((half + wall) * 2 + 0.12), top + 0.09 - 0.22 * u * u, (z + wallZ) / 2 + 0.06],
        0.045,
        [0, 0, -0.38 * u],
        2,
      ),
      vary(wishes.weight === 2 ? FIRED : CANE, 0.06, random),
    );
  }
  // Frame, leaf, and a tall pane, so that one sees who comes.
  const lay = (px: number, py: number, pz: number): Vector3 =>
    at(x + px, floor + height / 2 + py, z + pz);
  const wood = OILED;
  parts.add(
    'hard',
    profileRing(
      { width, height, radius: 0.1, cornerSteps: 5 },
      [
        [0.13, -0.14],
        [0.13, 0.02],
        [0.115, 0.04],
        [0.02, 0.04],
        [0, 0.02],
        [0, -0.14],
      ],
      lay,
      { orient: false },
    ),
    wood,
  );
  const leafZ = -0.09;
  const pane = { w: width * 0.42, h: height * 0.5, y: height * 0.13 };
  const paneShape = {
    width: pane.w,
    height: pane.h,
    radius: Math.min(0.13, pane.w / 2),
    cornerSteps: 6,
  };
  const leafColor = blend(PALETTE.ink, PALETTE.shell, 0.35);
  // Leaf as a ring around the pane, then planks below.
  parts.add(
    'hard',
    gridSurface(
      [0, 0.5, 1].map((share) =>
        Array.from({ length: 33 }, (_, i) => {
          const angle = (i / 32) * Math.PI * 2;
          const [c, s] = [Math.cos(angle), Math.sin(angle)];
          const box = (w: number, h: number, power: number): [number, number] => {
            const k = (Math.abs(c) ** power + Math.abs(s) ** power) ** (-1 / power);
            return [c * k * w, s * k * h];
          };
          const [ox, oy] = box(width / 2, height / 2, 40);
          const [ix, iy] = box(pane.w / 2, pane.h / 2, 6);
          return lay(lerp(ix, ox, share), lerp(iy + pane.y, oy, share), leafZ);
        }),
      ),
      { flip: true },
    ),
    leafColor,
  );
  parts.add(
    'hard',
    profileRing(
      paneShape,
      [
        [0.045, leafZ - 0.01],
        [0.045, leafZ + 0.02],
        [0.03, leafZ + 0.035],
        [0, leafZ + 0.03],
        [0, leafZ - 0.03],
      ],
      (px, py, pz) => lay(px, py + pane.y, pz),
      { orient: false },
    ),
    wood,
  );
  parts.add(
    'glass',
    facets([
      [
        lay(-pane.w / 2, pane.y - pane.h / 2, leafZ),
        lay(pane.w / 2, pane.y - pane.h / 2, leafZ),
        lay(pane.w / 2, pane.y + pane.h / 2, leafZ),
        lay(-pane.w / 2, pane.y + pane.h / 2, leafZ),
      ],
    ]),
    PALETTE.linen,
  );
  parts.add(
    'lock',
    softBox([width + 0.1, height, 0.05], [x, floor + height / 2, wallZ + 0.02], 0.01),
    PLASTER,
  );
  parts.add(
    'lock',
    softBox(
      [0.34, 0.7, 0.16],
      [x + 0.1, floor + height * 0.55, wallZ + 0.12],
      0.07,
      [0, 0, 0.03],
      2,
    ),
    PALETTE.wool,
  );
  // A loop of cord to pull, dark from hands.
  parts.add(
    'hard',
    cane(
      [
        lay(-width * 0.36, 0.12, leafZ + 0.01),
        lay(-width * 0.34, 0.02, leafZ + 0.07),
        lay(-width * 0.36, -0.12, leafZ + 0.01),
      ],
      0.016,
      7,
    ),
    PALETTE.accent,
  );
  // The doorsill: one piece, worn hollow.
  parts.add(
    'hard',
    gridSurface(
      [
        [0.0, 0.0],
        [0.05, 0.05],
        [0.3, 0.055],
        [0.36, 0.04],
        [0.37, -0.02],
      ].map(([dz, up]) =>
        ticks(-half, half, 0.1).map((px) =>
          at(x + px, floor + up! * (1 - 0.72 * Math.exp(-((px / 0.3) ** 2))), z - 0.17 + dz!),
        ),
      ),
      { flip: true },
    ),
    blend(wood, PALETTE.linen, 0.25),
  );
  // Lamp under the cap.
  parts.add(
    'glow',
    turned(
      [
        [0.02, -0.06],
        [0.055, -0.03],
        [0.06, 0.02],
        [0.03, 0.055],
      ],
      [x + half + wall + 0.02, top - 0.12, z + 0.1],
      14,
    ),
    PALETTE.linen,
  );
  parts.add(
    'hard',
    turned(
      [
        [0.05, 0.05],
        [0.075, 0.055],
        [0.05, 0.1],
        [0.01, 0.11],
      ],
      [x + half + wall + 0.02, top - 0.12, z + 0.1],
      12,
    ),
    FIRED,
  );
  if (wishes.isFrigid) addColdTrap(house);
}

/** A second, lower porch. Cold air is heavy, so it stays in the pit between both doors. */
function addColdTrap(house: House): void {
  const { parts, form, random } = house;
  const { door, floor } = form;
  const [z0, z1] = [door.z + 0.02, door.z + 1.2];
  const low = floor - 0.02;
  const [half, high] = [door.width / 2 + 0.12, door.height + 0.02];
  const arch = (grow: number, z: number): Vector3[] =>
    Array.from({ length: 21 }, (_, i) => {
      const angle = Math.PI * (i / 20);
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const k = (Math.abs(c) ** 4 + Math.abs(s) ** 4) ** -0.25;
      return at(door.x - c * k * (half + grow), low + s * k * (high + grow), z);
    });
  const rolls = 5;
  for (let r = 0; r < rolls; r += 1) {
    const [a, b] = [lerp(z0, z1, r / rolls), lerp(z0, z1, (r + 1) / rolls)];
    const rows = [0, 0.12, 0.3, 0.5, 0.7, 0.88, 1].map((t) =>
      arch(0.16 + 0.1 * Math.sin(t * Math.PI) ** 0.6 - r * 0.012, lerp(a, b, t)),
    );
    parts.add('hard', gridSurface(rows), vary(blend(REED, REED_NEW, (r * 0.43) % 1), 0.05, random));
  }
  parts.add('hard', gridSurface([arch(0, z1 - 0.02), arch(0, z0)]), shade(CANE, 0.6));
  parts.add(
    'hard',
    gridSurface([arch(0.14, z1), arch(0.09, z1 + 0.05), arch(0.0, z1 - 0.01)]),
    shade(REED_NEW, 1.05),
  );
  // A heavy curtain, pushed aside.
  const curtain = Array.from({ length: 6 }, (_, r) =>
    Array.from({ length: 17 }, (_, i) => {
      const u = i / 16;
      return at(
        door.x + half - 0.03 - u * lerp(0.5, 0.36, r / 5),
        low + (high - 0.06) * (1 - (r / 5) * 0.97),
        z1 - 0.14 + 0.05 * Math.sin(u * 16),
      );
    }),
  );
  parts.add('hard', gridSurface(curtain), blend(PALETTE.wool, PALETTE.woodDark, 0.35));
}

function addHallThings(house: House, lit: Lit): void {
  const { parts, form, random } = house;
  const { floor, wallZ, window, right, others, wishes, door, hallZ, roof, thick } = form;
  // The bench where the light is: it runs along the glass, warm from the room behind it.
  const benchFrom = window.x - window.width / 2 - 0.12;
  const benchTo = right - 0.05;
  const seat = 0.44;
  const benchZ = wallZ + 0.3;
  const foot = wishes.isIce ? ICE : EARTH[0];
  const supports = byWeight(wishes, 4, 5, 8);
  for (let i = 0; i < supports; i += 1)
    parts.add(
      'hard',
      softBox(
        [byWeight(wishes, 0.1, 0.2, 0.34), seat - 0.05, 0.34],
        [
          lerp(benchFrom + 0.2, benchTo - 0.2, i / (supports - 1)),
          floor + (seat - 0.05) / 2,
          benchZ,
        ],
        0.03,
      ),
      vary(foot, 0.05, random),
    );
  for (const dz of [-0.13, 0, 0.13])
    parts.add(
      'hard',
      softBox(
        [benchTo - benchFrom, 0.05, 0.122],
        [(benchFrom + benchTo) / 2, floor + seat - 0.022, benchZ + dz],
        0.018,
        [0, 0, 0],
        2,
      ),
      vary(shade(CANE, 1.02), 0.05, random),
    );
  // A cushion and a basket on it.
  parts.add(
    'hard',
    softBox([0.5, 0.1, 0.36], [benchTo - 0.6, floor + seat + 0.05, benchZ], 0.05, [0, 0.1, 0], 3),
    blend(PALETTE.ink, PALETTE.linen, 0.15),
  );
  basket(house, at(benchTo - 1.15, floor + seat, benchZ), 0.17, 0.2);
  // Water beside the door, for whoever comes.
  const jars: [number, number, number][] = [
    [door.x - 1.12 - (wishes.weight === 2 ? 0.2 : 0), wallZ + 0.42, 0.78],
    [door.x - 1.25 - (wishes.weight === 2 ? 0.2 : 0), wallZ + 1.0, 0.5],
  ];
  for (const [x, z, height] of jars)
    waterJar(
      house,
      at(x, floor, z),
      height * byWeight(wishes, 1.1, 1, 0.8),
      vary(FIRED, 0.1, random),
    );
  // Sliding screen on a rail: it covers the second window in storms and at noon.
  const last = others.at(-1);
  if (last && !wishes.isFrigid) slidingScreen(house, lit, last.x + last.width * 0.62, last);
  // Low table for a game with stones, stools around it, at the open end.
  const [tx, tz] = [
    Math.min(right - 0.75, wishes.weight === 2 ? 2.95 : 3.35),
    Math.min(hallZ - 0.75, wallZ + 1.75),
  ];
  const table = wishes.weight === 2 ? 0.5 : 0.56;
  parts.add(
    'hard',
    turned(
      [
        [0.2, 0],
        [0.16, 0.05],
        [0.1, 0.2],
        [0.13, table - 0.08],
        [0.4, table - 0.045],
        [0.41, table - 0.02],
        [0.4, table],
        [0.36, table],
      ],
      [tx, floor, tz],
      26,
    ),
    blend(FIRED, PALETTE.linen, 0.12),
  );
  for (let i = 0; i < 9; i += 1) {
    const [gx, gz] = [((i * 0.381) % 1) - 0.5, ((i * 0.618) % 1) - 0.5];
    stone(
      house,
      at(tx + gx * 0.42, floor + table + 0.012, tz + gz * 0.42),
      0.02,
      i % 2 ? PALETTE.linen : PALETTE.fitting,
    );
  }
  for (const [dx, dz, tall] of [
    [-0.72, 0.1, 0.42],
    [0.62, 0.34, 0.42],
    [0.1, -0.66, 0.27],
  ] as const)
    parts.add(
      'hard',
      turned(
        [
          [0.17, 0],
          [0.18, 0.02],
          [0.135, tall * 0.45],
          [0.185, tall - 0.04],
          [0.18, tall],
          [0.1, tall - 0.012],
        ],
        [tx + dx, floor, tz + dz],
        18,
      ),
      vary(blend(CANE, REED, 0.3), 0.08, random),
    );
  // Bells of fired clay by the door. The wind rings them, and so do neighbors.
  const bx = door.x + door.width / 2 + 0.42;
  const hook = at(bx, roof.heightAt(bx, door.z + 0.35, -thick - 0.02), door.z + 0.35);
  const bellY = floor + byWeight(wishes, 2.35, 2.05, 1.75);
  if (hook.y - bellY > 0.15) {
    for (let i = 0; i < 3; i += 1) {
      const y = bellY - i * 0.17;
      parts.add(
        'hard',
        turned(
          [
            [0.06 - i * 0.008, -0.05],
            [0.05 - i * 0.008, 0.02],
            [0.02, 0.05],
            [0.008, 0.055],
          ],
          [bx, y, hook.z],
          12,
        ),
        i % 2 ? PALETTE.linen : FIRED,
      );
    }
    parts.add('hard', rod(at(bx, bellY - 0.42, hook.z), hook, 0.006, 5), CORD);
  }
  // A swing for the children, below the wing of the roof. It is slow here, so its ropes may be long.
  const [sx, sz] = [right + 1.0, 1.9];
  if (wishes.weight === 0 && sx < roof.reach - 0.75) {
    const y = 0.52;
    parts.add('hard', softBox([0.24, 0.035, 0.54], [sx, y, sz], 0.014), OILED);
    for (const dz of [-0.23, 0.23])
      parts.add(
        'hard',
        rod(at(sx, y, sz + dz), at(sx, roof.heightAt(sx, sz + dz, -thick), sz + dz), 0.012, 6),
        CORD,
      );
  }
}

export function basket(
  { parts, random }: Pick<House, 'parts' | 'random'>,
  foot: Vector3,
  radius: number,
  height: number,
  group = 'hard',
): void {
  const color = vary(blend(CANE, REED_NEW, 0.4), 0.08, random);
  const rings = 6;
  const rows: Vector3[][] = [];
  for (let r = 0; r <= rings * 2; r += 1) {
    const v = r / (rings * 2);
    rows.push(
      Array.from({ length: 20 }, (_, i) => {
        const angle = (i / 20) * Math.PI * 2;
        const wide =
          radius * (0.78 + 0.26 * Math.sin(v * 2.2)) + (r % 2 ? 0.008 : 0) * (i % 2 ? 1 : 0.4);
        return at(
          foot.x + Math.cos(angle) * wide,
          foot.y + v * height,
          foot.z + Math.sin(angle) * wide,
        );
      }),
    );
  }
  parts.add(group, gridSurface([...rows].reverse(), { closed: true }), color);
  parts.add(
    group,
    turned(
      [
        [radius * 0.9, height * 0.8],
        [radius * 0.2, height * 0.86],
      ],
      foot.toArray(),
      14,
    ),
    shade(color, 0.45),
  );
}

/** Cloth in a cane frame, hung on a rail above the windows. */
function slidingScreen(
  { parts, form }: House,
  lit: Lit,
  x: number,
  over: { y: number; height: number; width: number },
): void {
  const { wallZ, floor, right } = form;
  const width = over.width * 0.92;
  const [y0, y1] = [over.y - over.height / 2 - 0.1, over.y + over.height / 2 + 0.16];
  const z = wallZ + 0.13;
  const middle = Math.min(x, right - width / 2 + 0.1);
  parts.add(
    'hard',
    rod(at(over.y && middle - width * 1.7, y1 + 0.04, z), at(right + 0.2, y1 + 0.04, z), 0.022, 8),
    shade(CANE, 0.8),
  );
  const lines: [Vector3, Vector3, number][] = [
    [at(middle - width / 2, y0, z), at(middle - width / 2, y1, z), 0.026],
    [at(middle + width / 2, y0, z), at(middle + width / 2, y1, z), 0.026],
    [at(middle - width / 2, y0 + 0.03, z), at(middle + width / 2, y0 + 0.03, z), 0.022],
    [at(middle - width / 2, y1 - 0.08, z), at(middle + width / 2, y1 - 0.08, z), 0.022],
    [
      at(middle - width / 2, lerp(y0, y1, 0.36), z),
      at(middle + width / 2, lerp(y0, y1, 0.36), z),
      0.013,
    ],
    [
      at(middle - width / 2, lerp(y0, y1, 0.68), z),
      at(middle + width / 2, lerp(y0, y1, 0.68), z),
      0.013,
    ],
    [at(middle, y0, z), at(middle, y1 - 0.08, z), 0.013],
  ];
  for (const [a, b, r] of lines) parts.add('hard', rod(a, b, r, 7), shade(CANE, 0.86));
  for (const dx of [-width / 2, width / 2])
    lashing(parts, 'hard', at(middle + dx, y1 - 0.08, z), at(0, 1, 0), 0.028, CORD, 3);
  const cloth = ticks(y0 + 0.03, y1 - 0.08, 0.3).map((y) =>
    ticks(middle - width / 2, middle + width / 2, 0.25).map((px) => at(px, y, z - 0.004)),
  );
  lit.screens.add(
    gridSurface(cloth),
    PALETTE.canvas,
    (p) => 0.42 * Math.exp(-(((p.x - middle + width * 0.3) / 0.6) ** 2)),
  );
  void floor;
}

export const wallTone = (form: Form): Color =>
  form.wishes.isIce ? PLASTER : blend(EARTH[1], PALETTE.linen, 0.45);
