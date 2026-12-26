import { type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, PartBin, profileRing, rod, softBox, turned } from '../../kit/shapes';
import { byWeight, DEEP, type Form, type House } from './form';
import { layIce } from './ice';
import type { LitParts } from './lit';
import { addLockRoom } from './lock-room';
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
import { basket, stone, waterJar } from './things-outside';
import {
  CANE,
  CORD,
  BLOCK,
  EARTH,
  FIRED,
  OILED,
  PLASTER,
  REED,
  REED_NEW,
  STONE,
  vary,
} from './tints';

export interface Lit {
  screens: LitParts;
  ice: LitParts;
}

/** Everything below the sweep that one sees from outside: walls, hall, lock, and floor. */
export function addWalls(house: House, lit: Lit): void {
  const { form } = house;
  addFrontWall(house, lit);
  for (const side of [-1, 1] as const) addEndWall(house, lit, side);
  addHallFloor(house);
  addNeighborsDoor(house);
  addBench(house);
  if (form.hall) {
    addNeighborsTable(house, form.hall);
    addHatch(house, lit);
  } else addGame(house);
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
  // The lock goes through the wall, so the core is open there too.
  const gaps = [...openings.map((o) => holeOf(o)), doorHole];
  const coreSheet = sheet(
    ticks(
      left + 0.05,
      right - 0.05,
      0.4,
      gaps.flatMap(({ x0, x1 }) => [x0, x1]),
    ),
    ticks(
      0,
      1,
      0.1,
      gaps.flatMap(({ y0, y1 }) => [y0, y1].map((y) => (y - floor) / (solidTop - floor))),
    ),
    gaps.map(({ x0, x1, y0, y1 }) => {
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
  const holes = [window, ...others].map((o) => holeOf(o, face + 0.04));
  const posts = ticks(left + 0.3, right - 0.3, 0.62).filter(
    (x) =>
      [window, ...others].every((o) => Math.abs(x - o.x) > o.width / 2 + face + 0.05) &&
      (x < doorHole.x0 - 0.04 || x > doorHole.x1 + 0.04),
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
  if (!wishes.isFrigid) {
    // Its foot goes into the ground, wider than the wall.
    const back = roof.depthAt(x, 0.1, -thick - 0.02) + 0.1;
    parts.add(
      'hard',
      softBox(
        [depth + 0.12, -DEEP + 0.02, wallZ - back],
        [x, DEEP / 2 + 0.01, (wallZ + back) / 2],
        0.03,
      ),
      shade(EARTH[2], 0.9),
    );
  }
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

/** Where the floor of an open hall ends behind. */
const HALL_BACK = -1.95;

/** The floor of the hall is the floor of the house: neighbors step up once and are inside. */
function addHallFloor(house: House): void {
  const { parts, form, random } = house;
  const { floor, left, right, hall, hallZ, wallZ, wishes, door } = form;
  const [from, to] = [left - 0.3, hall?.to ?? right + 0.55];
  const middle = (from + to) / 2;
  const { isFrigid } = wishes;
  /** Before the house, and beside it if there is an open hall. */
  const fields = [
    { x0: from, x1: to, z0: wallZ - 0.5, z1: hallZ },
    ...(hall ? [{ x0: hall.from - 0.1, x1: hall.to, z0: HALL_BACK, z1: wallZ - 0.4 }] : []),
  ];
  if (isFrigid) {
    addPiers(house);
    for (const { x0, x1, z0, z1 } of fields)
      parts.add(
        'hard',
        softBox([x1 - x0, 0.1, z1 - z0], [(x0 + x1) / 2, floor - 0.1, (z0 + z1) / 2], 0.03),
        shade(CANE, 0.62),
      );
    // The veranda carries only people, so light posts will do. Each stands on a stone in the ground.
    const radius = byWeight(wishes, 0.06, 0.085, 0.15);
    const count = byWeight(wishes, 3, 4, 6);
    const spots = Array.from({ length: count }, (_, i): [number, number] => [
      lerp(from + 0.4, to - 0.4, i / (count - 1)),
      hallZ - 0.3,
    ]);
    if (hall) spots.push([hall.to - 0.4, 0.6], [hall.to - 0.4, HALL_BACK + 0.35]);
    for (const [x, z] of spots) {
      const wide = radius * 2 + 0.1;
      parts.add(
        'hard',
        turned(
          [
            [wide, DEEP],
            [wide, 0.05],
            [wide - 0.04, 0.09],
          ],
          [x, 0, z],
          14,
        ),
        STONE,
      );
      parts.add(
        'hard',
        turned(
          [
            [radius, 0.05],
            [radius, floor - 0.32],
            [radius * 1.8, floor - 0.14],
          ],
          [x, 0, z],
          12,
        ),
        wishes.weight === 2 ? FIRED : shade(CANE, 0.8),
      );
    }
  } else
    for (const { x0, x1, z0, z1 } of fields) {
      parts.add(
        'hard',
        softBox(
          [x1 - x0 + 0.1, -DEEP - 0.1, z1 - z0 + 0.05],
          [(x0 + x1) / 2, (DEEP - 0.1) / 2, (z0 + z1) / 2 + 0.025],
          0.03,
        ),
        shade(EARTH[2], 0.95),
      );
      const layers = Math.max(2, Math.round(floor / 0.14));
      for (let i = 0; i < layers; i += 1) {
        const [y0, y1] = [i, i + 1].map((k) => lerp(-0.14, floor - 0.05, k / layers));
        const grow = 0.05 * (1 - i / layers);
        parts.add(
          'hard',
          softBox(
            [x1 - x0 + grow * 2, y1! - y0!, z1 - z0 + grow],
            [(x0 + x1) / 2, (y0! + y1!) / 2, (z0 + z1 + grow) / 2],
            0.03,
            [0, 0, 0],
            2,
          ),
          vary(EARTH[(i + 1) % 4]!, 0.04, random),
        );
      }
    }
  // Paving, worn pale on the way from the step to the door.
  const columns = Math.round((to - from) / 0.52);
  const tileTone = isFrigid ? shade(CANE, 0.95) : blend(FIRED, EARTH[0], 0.45);
  for (let c = 0; c < columns; c += 1) {
    const [x0, x1] = [lerp(from, to, c / columns), lerp(from, to, (c + 1) / columns)];
    const x = (x0 + x1) / 2;
    const back = hall && x > hall.from ? HALL_BACK : wallZ - 0.12;
    const rows = Math.max(4, Math.round((hallZ - back) / 0.44));
    for (let r = 0; r < rows; r += 1) {
      const [z0, z1] = [lerp(back, hallZ, r / rows), lerp(back, hallZ, (r + 1) / rows)];
      const z = (z0 + z1) / 2;
      const walked =
        0.2 * Math.exp(-(((x - door.x) / 0.7) ** 2)) +
        0.1 * Math.exp(-(((x - 0.8) / 1.6) ** 2 + ((z - wallZ - 0.8) / 0.6) ** 2));
      parts.add(
        'hard',
        softBox([x1 - x0 - 0.012, 0.05, z1 - z0 - 0.012], [x, floor - 0.025, z], 0.006),
        shade(vary(tileTone, 0.07, random), 0.92 + walked),
      );
    }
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
  addWayUp(house);
}

/**
 * A warm floor would sink into frozen ground, so the house stands clear of it, and the wind below
 * keeps the ground cold. Its walls are heavy: they go down on a few piers, each as wide as a person.
 */
function addPiers({ parts, form, random }: House): void {
  const { floor, left, right, wallZ, wishes } = form;
  const top = floor - 0.34;
  parts.add(
    'hard',
    softBox(
      [right - left + 0.06, 0.3, wallZ + 2.5],
      [(left + right) / 2, floor - 0.2, (wallZ - 2.5) / 2 + 0.03],
      0.06,
      [0, 0, 0],
      2,
    ),
    wishes.isIce ? shade(PALETTE.wood, 0.72) : shade(REED, 0.66),
  );
  const wide = byWeight(wishes, 0.72, 0.86, 1.1);
  const long = right - left;
  const count = Math.max(2, Math.round(long / byWeight(wishes, 3.6, 2.7, 2.1)));
  for (let i = 0; i < count; i += 1)
    for (const z of [wallZ - 0.36, -1.8]) {
      const x = lerp(left + wide / 2 + 0.05, right - wide / 2 - 0.05, i / (count - 1));
      // Laid of blocks, or rammed in lifts, and broader toward the foot.
      const lifts = 3;
      for (let k = 0; k < lifts; k += 1) {
        const [y0, y1] = [
          lerp(-0.12, top - 0.09, k / lifts),
          lerp(-0.12, top - 0.09, (k + 1) / lifts),
        ];
        const grow = 0.2 * (1 - k / (lifts - 1)) ** 1.5;
        parts.add(
          'hard',
          softBox(
            [wide + grow, y1 - y0 - 0.008, 0.74 + grow],
            [x, (y0 + y1) / 2, z],
            0.045,
            [0, 0, 0],
            2,
          ),
          vary(wishes.isIce ? BLOCK : blend(EARTH[(k + i) % 4]!, FIRED, 0.25), 0.05, random),
        );
      }
      parts.add(
        'hard',
        softBox([wide + 0.24, -DEEP - 0.1, 0.98], [x, (DEEP - 0.12) / 2, z], 0.03),
        wishes.isIce ? shade(BLOCK, 0.92) : EARTH[2],
      );
      // A pad between them: neither the cold nor the warmth shall pass.
      parts.add(
        'hard',
        softBox([wide + 0.1, 0.1, 0.84], [x, top - 0.04, z], 0.035, [0, 0, 0], 2),
        wishes.weight === 2 ? FIRED : shade(CANE, 0.86),
      );
    }
}

/** Where the way up to the hall of a home begins, and how far it reaches over the ground. */
export function wayUpOf({ floor, hallZ, door, wishes }: Form): {
  front: number;
  /** A long ramp runs along the hall, for the street is too near. */
  isAside: boolean;
  long: number;
  /** Steps, and how deep each is. A ramp has none. */
  count: number;
  run: number;
} {
  const front = wishes.isFrigid ? Math.max(hallZ, door.z + 1.25) : hallZ;
  if (wishes.weight === 2) {
    const isAside = floor > 0.5;
    return { front, isAside, long: floor * (isAside ? 5.2 : 6.4), count: 0, run: 0 };
  }
  const rise = wishes.weight === 0 ? 0.42 : wishes.isFrigid ? 0.235 : 0.2;
  const count = Math.max(1, Math.ceil(floor / rise - 0.05) - 1);
  const run = wishes.weight === 0 ? 0.42 : wishes.isFrigid ? 0.3 : 0.38;
  return { front, isAside: false, long: count * run, count, run };
}

/** From the ground to the hall, in steps that fit the legs of this world. */
function addWayUp(house: House): void {
  const { parts, form, random } = house;
  const { floor, door, wishes } = form;
  const tone = wishes.isIce ? BLOCK : EARTH[1];
  const { front, isAside, long, count, run } = wayUpOf(form);
  if (wishes.weight === 2) {
    // Twice the weight: nobody lifts a foot who can roll a cart. A ramp with rails to pull on.
    const isLong = isAside;
    const wide = 1.35;
    const lay = isLong
      ? (along: number, across: number, y: number): Vector3 =>
          at(door.x - 0.7 + 1.2 + along, y, front + 0.1 + across + wide / 2)
      : (along: number, across: number, y: number): Vector3 =>
          at(door.x + across, y, front + 0.1 + along);
    const half = wide / 2;
    const corner = (along: number, across: number, up = 0): Vector3 =>
      lay(along, across, floor * (1 - along / long) + up - 0.01);
    const down = (along: number, across: number): Vector3 => lay(along, across, DEEP);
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
          [1.45, floor - DEEP - 0.01, wide],
          [door.x + 0.05, (floor + DEEP) / 2 - 0.005, front + 0.1 + half],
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
  for (let i = 0; i < count; i += 1) {
    const top = floor - ((i + 1) * floor) / (count + 1);
    const wide = 1.75 + i * 0.16;
    parts.add(
      'hard',
      softBox(
        [wide, top - DEEP, run + 0.14],
        [door.x + 0.1, (top + DEEP) / 2, front + 0.05 + (i + 0.5) * run],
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
  const { parts, form, random, hinged } = house;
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
  // Leaf as a ring around the pane, as thick as two thumbs. It hangs on a node of its own.
  const leaf = new PartBin();
  const ring = (deep: number, shares: readonly number[]): Vector3[][] =>
    shares.map((share) =>
      Array.from({ length: 33 }, (_, i) => {
        const angle = (i / 32) * Math.PI * 2;
        const [c, s] = [Math.cos(angle), Math.sin(angle)];
        const box = (w: number, h: number, power: number): [number, number] => {
          const k = (Math.abs(c) ** power + Math.abs(s) ** power) ** (-1 / power);
          return [c * k * w, s * k * h];
        };
        const [ox, oy] = box(width / 2 - 0.006, height / 2 - 0.006, 40);
        const [ix, iy] = box(pane.w / 2, pane.h / 2, 6);
        // The leaf clears the doorsill.
        const y = lerp(iy + pane.y, Math.max(oy, 0.062 - height / 2), share);
        return lay(lerp(ix, ox, share), y, deep);
      }),
    );
  const backZ = leafZ - 0.055;
  leaf.add('leaf', gridSurface(ring(leafZ, [0, 0.5, 1]), { flip: true }), leafColor);
  leaf.add('leaf', gridSurface(ring(backZ, [0, 0.5, 1])), shade(leafColor, 1.25));
  leaf.add(
    'leaf',
    gridSurface([...ring(leafZ, [1]), ...ring(backZ, [1])], { flip: true }),
    shade(leafColor, 0.8),
  );
  leaf.add(
    'leaf',
    profileRing(
      paneShape,
      [
        [0.045, leafZ - 0.01],
        [0.045, leafZ + 0.02],
        [0.03, leafZ + 0.035],
        [0, leafZ + 0.03],
        [0, backZ - 0.02],
        [0.03, backZ - 0.02],
        [0.03, backZ],
      ],
      (px, py, pz) => lay(px, py + pane.y, pz),
      { orient: false },
    ),
    wood,
  );
  leaf.add(
    'leaf-glass',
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
  // A loop of cord to pull, dark from hands.
  leaf.add(
    'leaf',
    cane(
      [
        lay(width * 0.38, 0.12, leafZ + 0.01),
        lay(width * 0.36, 0.02, leafZ + 0.07),
        lay(width * 0.38, -0.12, leafZ + 0.01),
      ],
      0.016,
      7,
    ),
    PALETTE.accent,
  );
  hinged.push({
    name: 'leaf',
    parts: leaf,
    pin: at(x - width / 2, 0, z + backZ),
    turn: 1.52,
    from: wishes.isFrigid ? 0.35 : 0,
    to: 1,
  });
  addLockRoom(house, {
    x,
    half: width / 2 + 0.1,
    low: floor + 0.005,
    high: floor + height + 0.04,
    front: z - 0.13,
    back: z - 2.0,
    skin: blend(PLASTER, FIRED, wishes.isIce ? 0.06 : 0.22),
    hatch: blend(PALETTE.wool, PALETTE.clay, 0.5),
  });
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
  const { door, floor, postsZ, wishes } = form;
  // Under a heavy roof the arches stand close before the door, and the porch ends behind them.
  const isShort = wishes.weight === 2;
  const [z0, z1] = [door.z + 0.02, isShort ? postsZ - 0.32 : door.z + 1.2];
  const low = floor - 0.02;
  const [half, high] = [door.width / 2 + 0.12, door.height + 0.02];
  const arch = (grow: number, z: number): Vector3[] =>
    Array.from({ length: 21 }, (_, i) => {
      const angle = Math.PI * (i / 20);
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const k = (Math.abs(c) ** 6 + Math.abs(s) ** 6) ** (-1 / 6);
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
  // Heavy felt on an arm: whoever comes in swings it aside first. A short porch has no room for one
  // wide curtain, so two narrow ones meet in the middle.
  const red = blend(PALETTE.wool, PALETTE.woodDark, 0.35);
  const reach = half - 0.09;
  const rail = low + high * 0.9;
  const wide = isShort ? reach + 0.01 : reach * 1.6;
  const hang = z1 - (isShort ? 0.1 : 0.12);
  // Around the opening a felt band is sewn to the reed, so that nothing blows past the edges.
  const inner = arch(0, hang + 0.05).map((p) =>
    at(
      door.x + Math.min(reach + 0.02, Math.max(-reach - 0.02, p.x - door.x)),
      Math.min(rail - 0.03, p.y),
      p.z + 0.012,
    ),
  );
  parts.add('hard', gridSurface([arch(0.02, hang + 0.05), inner]), shade(red, 0.8));
  for (const side of isShort ? [1, -1] : [1]) {
    const from = door.x + side * reach;
    const folds = isShort ? 14 : 24;
    const curtain = Array.from({ length: 6 }, (_, r) =>
      Array.from({ length: 25 }, (_, i) => {
        const u = i / 24;
        return at(
          from - side * u * wide * lerp(1, 0.94, r / 5),
          lerp(rail, low + 0.075, r / 5),
          hang + 0.035 * Math.sin(u * folds),
        );
      }),
    );
    const felt = new PartBin();
    felt.add('curtain', gridSurface(curtain), red);
    const hem = curtain.at(-1)!.map((p) => p.clone().add(at(0, 0.05, 0.012)));
    felt.add('curtain', gridSurface([hem, curtain.at(-1)!]), shade(PALETTE.linen, 0.8));
    felt.add(
      'curtain',
      rod(at(from + side * 0.01, rail, hang), at(from - side * (wide + 0.02), rail, hang), 0.02, 8),
      CANE,
    );
    house.hinged.push({
      name: side > 0 ? 'curtain' : 'curtain-far',
      parts: felt,
      pin: at(from, 0, hang),
      turn: side * (isShort ? -0.95 : -1.45),
      from: 0,
      to: 0.5,
    });
  }
}

/** The bench where the light is: it runs along the glass, warm from the room behind it. */
function addBench(house: House): void {
  const { parts, form, random } = house;
  const { floor, wallZ, window, right, wishes } = form;
  const benchFrom = window.x - window.width / 2 - 0.12;
  const benchTo = right - 0.05;
  const seat = 0.45;
  const benchZ = wallZ + 0.3;
  const foot = wishes.isIce ? BLOCK : EARTH[0];
  const supports = byWeight(wishes, 3, 4, 7);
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
}

/**
 * Between the stove and the table of the neighbors: soup goes out through it, and bowls come back.
 * Its cloth is slid shut, because the air of the hall is not the air of the room.
 */
function addHatch(house: House, lit: Lit): void {
  const { parts, form, random } = house;
  const { floor, right, wishes } = form;
  const x = right + (wishes.isFrigid ? 0.13 : 0.05);
  const [width, height] = byWeight(wishes, [1.0, 1.05], [1.15, 0.78], [1.2, 0.56]) as [
    number,
    number,
  ];
  const [y, z] = [floor + 1.0 + height / 2, 0.2];
  const lay = (px: number, py: number, pz: number): Vector3 => at(x + pz, y + py, z - px);
  const wood = shade(OILED, 1.08);
  const face = wishes.weight === 2 ? 0.12 : 0.08;
  parts.add(
    'hard',
    profileRing(
      { width, height, radius: 0.1, cornerSteps: 6 },
      [
        [face, -0.16],
        [face, 0.03],
        [face - 0.02, 0.05],
        [0.015, 0.05],
        [0, 0.035],
        [0, -0.02],
      ],
      lay,
      { orient: false },
    ),
    wood,
  );
  lit.screens.add(
    gridSurface(
      ticks(-0.5, 0.5, 0.2).map((v) =>
        ticks(-0.5, 0.5, 0.12).map((u) => lay(u * width, v * height, 0)),
      ),
      { flip: true },
    ),
    PALETTE.linen,
    // Brightest on the side of the fire.
    (p) => 0.42 + 0.5 * Math.exp(-(((p.z + 0.15) / 0.55) ** 2 + ((p.y - y) / 0.6) ** 2)),
  );
  for (const u of [-0.25, 0, 0.25])
    parts.add(
      'hard',
      rod(
        lay(u * width, -height / 2, 0.012),
        lay(u * width, height / 2, 0.012),
        u ? 0.012 : 0.022,
        7,
      ),
      wood,
    );
  // The shelf before it, and what waits there to be washed.
  parts.add(
    'hard',
    softBox([0.34, 0.05, width + 0.36], [x + 0.15, y - height / 2 - 0.05, z], 0.02, [0, 0, 0], 2),
    shade(OILED, 1.3),
  );
  const top = y - height / 2 - 0.025;
  for (let i = 0; i < 4; i += 1)
    parts.add(
      'hard',
      turned(
        [
          [0.045, 0],
          [0.09, 0.03],
          [0.105, 0.065],
          [0.095, 0.065],
          [0.05, 0.02],
        ],
        [x + 0.18, top + i * 0.028, z + width * 0.36],
        16,
      ),
      vary(i % 2 ? PALETTE.linen : FIRED, 0.06, random),
    );
  parts.add(
    'hard',
    turned(
      [
        [0.05, 0],
        [0.085, 0.06],
        [0.08, 0.13],
        [0.045, 0.2],
        [0.055, 0.24],
        [0.045, 0.24],
      ],
      [x + 0.18, top, z - width * 0.38],
      16,
    ),
    blend(PALETTE.ink, PALETTE.linen, 0.25),
  );
}

/** The table of the whole lane, under the high end of the roof. It has room for ten. */
function addNeighborsTable(house: House, { from, to }: { from: number; to: number }): void {
  const { parts, form, random } = house;
  const { floor, wishes, roof, thick } = form;
  const [x, z] = [(from + to) / 2, 0.3];
  const long = byWeight(wishes, 2.7, 2.5, 2.2);
  const top = floor + 0.72;
  const wood = blend(PALETTE.wood, PALETTE.linen, 0.18);
  const slab = byWeight(wishes, 0.045, 0.06, 0.1);
  for (const dx of [-0.23, 0.23])
    parts.add(
      'hard',
      softBox([0.44, slab, long], [x + dx, top - slab / 2, z], 0.02, [0, 0, 0], 2),
      vary(wood, 0.06, random),
    );
  const feet = byWeight(wishes, 2, 2, 3);
  const leg = byWeight(wishes, 0.05, 0.09, 0.17);
  for (let i = 0; i < feet; i += 1) {
    const dz = lerp(-long / 2 + 0.4, long / 2 - 0.4, i / (feet - 1));
    parts.add(
      'hard',
      turned(
        [
          [leg * 2.1, 0],
          [leg * 1.9, 0.05],
          [leg, 0.2],
          [leg * 1.1, 0.5],
          [leg * 2, top - floor - slab],
        ],
        [x, floor, z + dz],
        16,
      ),
      FIRED,
    );
  }
  for (const side of [-1, 1]) {
    const bx = x + side * 0.86;
    parts.add(
      'hard',
      softBox([0.32, slab, long - 0.1], [bx, floor + 0.45 - slab / 2, z], 0.02, [0, 0, 0], 2),
      vary(wood, 0.08, random),
    );
    for (const dz of [-long / 2 + 0.35, long / 2 - 0.35])
      parts.add(
        'hard',
        softBox(
          [0.26, 0.45 - slab, leg * 2],
          [bx, floor + (0.45 - slab) / 2, z + dz],
          Math.min(0.04, leg * 0.6),
        ),
        FIRED,
      );
  }
  // What was left standing after the last meal: a pot, a pitcher, bowls, no two alike.
  const clay = (
    px: number,
    pz: number,
    outline: readonly (readonly [number, number])[],
    color: Color,
  ): void => {
    parts.add('hard', turned(outline, [x + px, top, z + pz], 18), color);
  };
  clay(
    0.04,
    0.1,
    [
      [0.12, 0],
      [0.19, 0.06],
      [0.2, 0.15],
      [0.15, 0.2],
      [0.13, 0.2],
      [0.04, 0.24],
      [0.03, 0.27],
    ],
    shade(FIRED, 0.9),
  );
  clay(
    -0.1,
    0.62,
    [
      [0.05, 0],
      [0.09, 0.08],
      [0.085, 0.16],
      [0.045, 0.25],
      [0.06, 0.31],
      [0.05, 0.31],
    ],
    PALETTE.linen,
  );
  for (const [i, [px, pz]] of (
    [
      [-0.28, -0.2],
      [0.3, 0.36],
      [0.27, -0.42],
      [-0.27, 0.95],
    ] as const
  ).entries())
    clay(
      px,
      pz,
      [
        [0.04, 0],
        [0.075, 0.03],
        [0.09, 0.06],
        [0.08, 0.06],
        [0.05, 0.025],
      ],
      i % 2 ? PALETTE.linen : FIRED,
    );
  // One lamp in a shade of split cane, hung from the crest.
  const y = floor + byWeight(wishes, 2.25, 1.95, 1.72);
  parts.add('hard', rod(at(x, y + 0.2, z), at(x, roof.heightAt(x, z, -thick), z), 0.008, 5), CORD);
  parts.add(
    'hard',
    turned(
      [
        [0.3, 0],
        [0.29, 0.06],
        [0.2, 0.17],
        [0.06, 0.24],
        [0.02, 0.25],
      ],
      [x, y, z],
      22,
    ),
    blend(CANE, REED_NEW, 0.4),
  );
  parts.add(
    'glow',
    turned(
      [
        [0.04, -0.03],
        [0.085, 0.01],
        [0.085, 0.06],
        [0.03, 0.1],
      ],
      [x, y, z],
      14,
    ),
    PALETTE.linen,
  );
  waterJar(
    house,
    at(to - 0.45, floor, 2.5),
    0.86 * byWeight(wishes, 1.1, 1, 0.8),
    vary(FIRED, 0.1, random),
  );
}

/** A low table for a game with stones, stools around it, at the open end. */
function addGame(house: House): void {
  const { parts, form, random } = house;
  const { floor, wallZ, hallZ, wishes } = form;
  const isHeavy = wishes.weight === 2;
  const [tx, tz] = [
    isHeavy ? 3.2 : 4.45,
    isHeavy ? wallZ + 1.02 : Math.min(hallZ - 0.8, wallZ + 1.6),
  ];
  const table = isHeavy ? 0.5 : 0.56;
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
    [-0.72, 0.1, 0.45],
    [0.6, 0.24, 0.45],
    ...(isHeavy ? [] : [[0.1, -0.66, 0.27] as const]),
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
}

function addHallThings(house: House, lit: Lit): void {
  const { parts, form, random } = house;
  const { floor, wallZ, right, others, wishes, door, roof, thick } = form;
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
  if (wishes.weight === 0 && !form.hall && sx < roof.reach - 0.75) {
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

/** Cloth in a cane frame, hung on a rail above the windows. */
function slidingScreen(
  { parts, form }: House,
  lit: Lit,
  x: number,
  over: { y: number; height: number; width: number },
): void {
  const { wallZ, right } = form;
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
}

export const wallTone = (form: Form): Color =>
  form.wishes.isIce ? PLASTER : blend(EARTH[1], PALETTE.linen, 0.45);
