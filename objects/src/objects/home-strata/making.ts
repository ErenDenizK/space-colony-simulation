import { Color, ConeGeometry, Vector3 } from 'three';
import { grows, type MakingPlan, rises, setDown, type Step } from '../../kit/making';
import { inLifts, type Lift, liftsOf, passes } from '../../kit/making-lifts';
import type { Part } from '../../kit/making-parts';
import {
  addHoist,
  beam,
  cane,
  cloth,
  fromThread,
  type Holds,
  holdsIn,
  HOOK_METERS,
  Site,
  type Stay,
} from '../../kit/making-site';
import { blend, PALETTE, shade } from '../../kit/palette';
import { lerp } from '../../kit/shapes';
import type { SurfaceKit } from '../../kit/surfaces';
import { backCourses, coursesOf } from './courses';
import type { BornForm, Colors, Form, LandedForm } from './form';
import { crateHeight, WALL_THICKNESS } from './form-landed';
import type { Hole } from './openings';
import type { Course, Wall } from './wall';

type Range = readonly [number, number];

/** When what happens, as shares of the work. Ramming is the longest work of all. */
export const STRATA_TIMES = {
  crate: [0.045, 0.085],
  wall: [0.08, 0.54],
  clear: 0.56,
  /** Floor, walls, and ceiling of the rooms. The born vault them while the land closes above. */
  rooms: [0.6, 0.69],
  vault: [0.42, 0.575],
  frames: [0.6, 0.7],
  panes: [0.7, 0.75],
  shed: [0.8, 0.88],
  bank: [0.68, 0.86],
  seats: [0.88, 0.945],
} as const satisfies Record<string, Range | number>;

const CANE = new Color(0xc9b283);
const CANE_DARK = new Color(0xa1885a);

/** Boards of crates, gray from the soil that was rammed between them. */
const BOARD = blend(PALETTE.wood, PALETTE.canvasSoil, 0.55);

/** How high a pair of boards is, more or less. */
const BOARD_METERS = 0.72;

const highest = ({ shape: { crest, from, to } }: Wall): number => {
  let most = 0;
  for (let s = from; s <= to; s += 0.2) most = Math.max(most, crest(s));
  return most;
};

/** Every lift is as high as its boards. Then the boards are set anew. */
function planLifts(wall: Wall): Lift[] {
  const high = highest(wall) + 0.08;
  const count = Math.round(high / BOARD_METERS);
  return liftsOf(
    high,
    STRATA_TIMES.wall,
    Array.from({ length: count }, () => 1 / count),
    0.016,
  );
}

const isBorn = (form: Form): form is BornForm => form.about.isBorn;

/** How the house in the ground and its workshop come to be. */
export function planMaking(
  form: BornForm | LandedForm,
  colors: Colors,
  isMirrored: boolean,
  surfaces: SurfaceKit,
): MakingPlan {
  const site = new Site({ isMirrored });
  const lifts = planLifts(form.wall);
  const root = (p: Vector3): Vector3 => (isMirrored ? p.setX(-p.x) : p);
  const steps = isBorn(form)
    ? bornSteps(site, form, colors, lifts, isMirrored)
    : landedSteps(site, form as LandedForm, lifts);
  for (const hole of form.mouths) addProps(site, form, hole, lifts);
  addStore(site, form, colors, lifts);
  const { temporary, steps: passing } = site.finish(surfaces);
  return { temporary, steps: [...passing, ...steps, ...openingSteps(form, root)], restFrom: 0.57 };
}

/** What makes a room, and not what stands in it. */
const isShell = ({ sizeMeters }: Part): boolean => sizeMeters > 2.6;

const maybe = (step: Step): Step => ({ ...step, mayMiss: true });

/** The wall, the wall behind it, and the land between them rise together, and the rooms last. */
function bornSteps(
  site: Site,
  form: BornForm,
  colors: Colors,
  lifts: readonly Lift[],
  isMirrored: boolean,
): Step[] {
  const { wall, ends, about } = form;
  if (about.isIce) addScaffold(site, form, lifts);
  else
    addBoards(
      site,
      wall,
      lifts,
      { from: ends.left + 0.1, to: ends.right - 0.1, goes: (lift) => leaves(lifts, lift) },
      { isFront: true, pitch: 0.95, paints: [CANE, CANE_DARK] },
    );
  const placed = placesIn(form, colors, isMirrored);
  const window = STRATA_TIMES.wall;
  return [
    maybe(rises({ mesh: /^(room|den|lock|porch)$/, test: isShell }, [...STRATA_TIMES.vault])),
    about.isIce
      ? inLifts({ mesh: 'ice' }, lifts, {
          travel: 0.03,
          arrives: (x, y, z) => lerp(window[0], window[1], placed(x, y, z)),
        })
      : inLifts({ mesh: 'strata' }, lifts, { travel: 0.06 }),
    // Whoever rams a wall against the land fills behind it, basket by basket.
    // Its top stays level, a step behind the wall.
    maybe(
      rises({ mesh: 'ground', test: ({ high, sizeMeters }) => high.y > 1 && sizeMeters > 6 }, [
        STRATA_TIMES.wall[0] + 0.04,
        STRATA_TIMES.clear,
      ]),
    ),
    // The house is done, and somebody sets a seat beside the door, for whoever waits there.
    maybe(rises({ mesh: 'porch' }, [...STRATA_TIMES.seats], { inTurn: true })),
  ];
}

/** Which share of the blocks is laid when the one at a place comes: course by course, end to end. */
function placesIn(
  form: BornForm,
  colors: Colors,
  isMirrored: boolean,
): (x: number, y: number, z: number) => number {
  const stations = [
    { wall: form.wall, courses: coursesOf(form, colors) },
    { wall: form.back, courses: backCourses(form, colors) },
  ].map(({ wall, courses }) => {
    const { from, to } = wall.shape;
    const places: { s: number; x: number; z: number }[] = [];
    for (let s = from; s <= to; s += 0.08) {
      const { at } = wall.station(s);
      places.push({ s, x: at.x, z: at.z });
    }
    const visible = courses.filter(({ high }) => high(0) > 0);
    return { places, courses: visible };
  });
  return (x, y, z) => {
    const at = isMirrored ? -x : x;
    let [least, nearest] = [Infinity, stations[0]!];
    let s = 0;
    for (const one of stations)
      for (const place of one.places) {
        const far = (place.x - at) ** 2 + (place.z - z) ** 2;
        if (far < least) [least, nearest, s] = [far, one, place.s];
      }
    return shareOf(nearest.courses, s, y);
  };
}

function shareOf(courses: readonly Course[], s: number, y: number): number {
  const row = courses.findIndex(({ high }) => high(s) > y - 0.012);
  if (row < 0) return 1;
  const { joints = [] } = courses[row]!;
  const piece = joints.filter((joint) => joint < s).length / (joints.length + 1);
  // One course runs to the right and the next one back.
  const along = row % 2 === 0 ? piece : 1 - piece;
  return Math.min(1, (row + along * 0.92 + 0.08) / courses.length);
}

/** Boards stay until the lift above them is done, or the fresh one would slump. */
const leaves = (lifts: readonly Lift[], i: number): number =>
  i + 1 < lifts.length ? lifts[i + 1]!.window[1] : STRATA_TIMES.clear - 0.02;

/** A piece of the boards, and when each of its lifts is taken away. */
interface Stretch {
  from: number;
  to: number;
  goes: (lift: number) => number;
}

interface Boarding {
  isFront: boolean;
  /** Length of a board. */
  pitch: number;
  paints: readonly [Color, Color];
}

/** Boards that climb with the wall: three planks high, held by posts on the ground. */
function addBoards(
  site: Site,
  wall: Wall,
  lifts: readonly Lift[],
  { from, to, goes }: Stretch,
  { isFront, pitch, paints }: Boarding,
): void {
  const { crest, shoulder } = wall.shape;
  /** Above its shoulder the face runs back into the roof, and boards do not. */
  const upright = (s: number): number => crest(s) - Math.min(shoulder(s), crest(s) * 0.7);
  const count = Math.max(1, Math.round((to - from) / pitch));
  const along = Array.from({ length: count + 1 }, (_, i) => lerp(from, to, i / count));
  const away = isFront ? 0.05 : -WALL_THICKNESS - 0.06;
  const on = (s: number, y: number, more = 0): Vector3 => {
    const face = isFront ? wall.atHeight(s, Math.min(y, upright(s))) : wall.station(s).at.setY(y);
    return face.addScaledVector(wall.station(s).out, away + (isFront ? more : -more)).setY(y);
  };
  const thick = 0.045;
  lifts.forEach(({ to: high, window }, k) => {
    const low = k === 0 ? 0 : lifts[k - 1]!.to;
    for (let plank = 0; plank < 3; plank += 1) {
      const comes = Math.max(0.03, window[0] - 0.03) + plank * 0.006;
      const stay: Stay = { comes, done: comes + 0.02, goes: goes(k) + (2 - plank) * 0.004 };
      const [foot, head] = [lerp(low, high, plank / 3), lerp(low, high, (plank + 1) / 3) - 0.012];
      // One after another they are cut off where the wall ends.
      const run = along.filter((s) => crest(s) > foot + 0.06);
      if (run.length < 2) continue;
      // No two planks may share a corner, because each corner knows one time only.
      const own = (k * 3 + plank) * 0.0013;
      const line = (y: number, more: number): Vector3[] =>
        run.map((s) => on(s, Math.min(y, crest(s) + 0.05 + own), more + own));
      const paint = shade(paints[plank % 2]!, 0.94 + 0.06 * ((k + plank) % 3));
      const folded = fromThread(run.map((s) => on(s, foot)));
      site.add('form', cloth([line(foot, thick), line(head, thick)]), paint, stay, folded);
      site.add('form', cloth([line(head, thick), line(head, 0)]), shade(paint, 0.8), stay, folded);
    }
  });
  const posts = Math.max(1, Math.round((to - from) / 2.1));
  for (let i = 0; i < posts; i += 1) {
    const s = lerp(from, to, (i + 0.5) / posts);
    const stay: Stay = { comes: 0.025, done: 0.055, goes: goes(lifts.length - 1) + 0.005 };
    const post = cane(on(s, -0.1, 0.1), on(s, crest(s) + 0.22, 0.1), 0.05, 5);
    site.add('form', post, paints[1], stay, (p) => p.setY(-0.15));
  }
}

/** Two props and a plank carry the lift over an opening until it has set. */
function addProps(site: Site, { wall, about }: Form, hole: Hole, lifts: readonly Lift[]): void {
  const { out } = wall.station(hole.s);
  const low = hole.y - hole.b;
  const on = (s: number, y: number, deep: number): Vector3 =>
    wall.atHeight(s, hole.y).addScaledVector(out, -deep).setY(y);
  const comes = Math.max(0.07, passes(lifts, low) - 0.01);
  const stay: Stay = { comes, done: comes + 0.03, goes: STRATA_TIMES.frames[0] - 0.02 };
  const start = on(hole.s, low, 0.3);
  const steps = 8;
  const arch = [0.06, 0.62].map((deep) =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const x = -Math.cos((i / steps) * Math.PI);
      const y = hole.y + hole.b * (1 - Math.abs(x) ** hole.power) ** (1 / hole.power);
      return on(hole.s + x * (hole.a - 0.02), y - 0.03, deep);
    }),
  );
  const paint = about.isBorn ? CANE : PALETTE.wood;
  site.add('form', cloth(arch), paint, stay, start);
  for (const x of hole.a > 0.6 ? [-0.5, 0.5] : [0]) {
    const s = hole.s + x * hole.a;
    const top = hole.y + hole.b * (1 - Math.abs(x) ** hole.power) ** (1 / hole.power);
    site.add('form', beam(on(s, low, 0.3), on(s, top, 0.3), 0.08), shade(paint, 0.7), stay, start);
  }
}

/** Those who saw ice stand on cane while the dome of their wall closes over them. */
function addScaffold(site: Site, { wall, ends }: BornForm, lifts: readonly Lift[]): void {
  const on = (s: number, y: number, away: number): Vector3 =>
    wall.station(s).at.addScaledVector(wall.station(s).out, away).setY(y);
  const spans = [ends.left + 2.2, -1.3, 1.6, ends.right - 2.4];
  const comes = passes(lifts, 1) - 0.03;
  const stay: Stay = { comes, done: comes + 0.05, goes: STRATA_TIMES.clear - 0.02 };
  const sunk = (p: Vector3): Vector3 => p.setY(-0.15);
  const add = (a: Vector3, b: Vector3, radius: number, paint = CANE): void =>
    void site.add('form', cane(a, b, radius, 5), paint, stay, sunk);
  const high = Math.min(1.75, highest(wall) * 0.55);
  for (const s of spans)
    for (const away of [0.55, 1.45]) add(on(s, -0.1, away), on(s, high + 1, away), 0.045);
  for (let i = 0; i + 1 < spans.length; i += 1) {
    const [a, b] = [spans[i]!, spans[i + 1]!];
    for (const away of [0.55, 1.45]) add(on(a, high, away), on(b, high, away), 0.04, CANE_DARK);
    add(on(a, high + 0.85, 1.45), on(b, high + 0.85, 1.45), 0.03, CANE_DARK);
    add(on(a, 0.1, 1.45), on(b, high, 1.45), 0.03, CANE_DARK);
    const plank = cloth([
      [on(a, high + 0.05, 0.62), on(b, high + 0.05, 0.62)],
      [on(a, high + 0.05, 1.38), on(b, high + 0.05, 1.38)],
    ]);
    site.add('form', plank, shade(CANE, 0.85), stay, sunk);
  }
}

/** What the wall is made of lies beside it: a heap of moist soil, or sawn blocks in rows. */
function addStore(site: Site, form: Form, colors: Colors, lifts: readonly Lift[]): void {
  const { wall, about } = form;
  const s = about.isBorn ? (wall.shape.crest(3) > 1.2 ? 3.6 : 3) : 1.6;
  const at = wall.station(s).at.addScaledVector(wall.station(s).out, about.isBorn ? 3.2 : 3.4);
  if (about.isIce) {
    // The last that came is the first that goes.
    for (let i = 0; i < 9; i += 1) {
      const [row, high] = [i % 3, Math.floor(i / 3)];
      const x = at.x + (row - 1) * 1.05 + 0.1 * high;
      const y = 0.02 + high * 0.47;
      const block = beam(new Vector3(x, y, at.z), new Vector3(x, y + 0.45, at.z), 0.95, 0.6);
      const comes = 0.02 + 0.012 * high + 0.004 * row;
      const goes = lerp(0.12, STRATA_TIMES.wall[1] - 0.05, (9 - i) / 9);
      const stay: Stay = { comes, done: comes + 0.03, goes };
      site.add('store', block, shade(colors.ice[i % 3]!, 1.05), stay, new Vector3(x, y, at.z));
    }
    return;
  }
  const heap = new ConeGeometry(1.35, 1, 12, 3, true);
  const position = heap.getAttribute('position');
  for (let i = 0; i < position.count; i += 1) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const uneven = 1 + 0.1 * Math.sin(Math.atan2(z, x) * 3 + y * 4);
    position.setXYZ(i, x * uneven, 0.95 * (1 - Math.exp(-(y + 0.5) * 2)) - 0.04, z * uneven);
  }
  heap.translate(at.x, 0, at.z).computeVertexNormals();
  const paint = blend(colors.strata[2]!, colors.strata[4]!, 0.3);
  const goes = lifts.at(-1)!.window[0];
  site.add('store', heap, paint, { comes: 0.02, done: 0.09, goes }, (p) => p.setY(-0.1));
}

/** The stretches of a wall behind its openings, and those between them. */
function between(
  holes: readonly Hole[],
  [first, last]: Range,
): { from: number; to: number; isFree: boolean }[] {
  const joint = 0.02;
  const stretches: { from: number; to: number; isFree: boolean }[] = [];
  let from = first;
  for (const { s, a } of holes.toSorted((x, y) => x.s - y.s)) {
    if (s - a - from > 0.3) stretches.push({ from, to: s - a - joint, isFree: false });
    stretches.push({ from: Math.max(from, s - a), to: Math.min(last, s + a), isFree: true });
    from = s + a + joint;
  }
  if (last - from > 0.3) stretches.push({ from, to: last, isFree: false });
  return stretches;
}

/** The crate comes first, because the wall has to close on it, and the land last. */
function landedSteps(site: Site, form: LandedForm, lifts: readonly Lift[]): Step[] {
  const { wall, front, door, floor, about } = form;
  const boards = {
    pitch: 1.3,
    paints: [BOARD, shade(BOARD, 0.8)] as const,
  };
  const range = [front.leftEnd + 0.05, front.rightEnd - 0.05] as const;
  // They end at the crate, which carries the wall above it.
  const crateHalf = 1.06;
  for (const [from, to] of [
    [range[0], door.s - crateHalf],
    [door.s + crateHalf, range[1]],
  ] as const) {
    const goes = (lift: number): number => leaves(lifts, lift);
    addBoards(site, wall, lifts, { from, to, goes }, { ...boards, isFront: true });
  }
  // Behind it they stay until the land lies there, but not where a window waits for its room.
  const [comes, done] = STRATA_TIMES.bank;
  const free = STRATA_TIMES.rooms[0] - 0.02;
  for (const { from, to, isFree } of between(form.mouths, range))
    addBoards(
      site,
      wall,
      lifts,
      { from, to, goes: (lift) => (isFree ? free : lerp(comes + 0.03, done - 0.04, lift / 6)) },
      { ...boards, isFront: false },
    );
  const { at, out, right } = wall.station(door.s);
  const height = crateHeight(about);
  const middle = floor + height / 2;
  const crate = (x: number, y: number, z: number): Vector3 =>
    at
      .clone()
      .addScaledVector(right, x)
      .addScaledVector(out, z - 0.45)
      .setY(middle + y);
  const size = { width: 2.02, height };
  addHoist(site, crate, size, middle, STRATA_TIMES.crate);
  const isCrate = holdsIn((p) => p, crate, [size.width / 2, height / 2], [-1, 1]);
  const steps = [
    maybe(
      setDown(
        {
          mesh: /^(hard|fittings|porch|leaf|leaf-glass)$/,
          test: (one) =>
            one.high.y < floor + height + 0.12 && one.high.y > 0.35 && isCrate(one, 0.05),
        },
        [...STRATA_TIMES.crate],
        { height: HOOK_METERS },
      ),
    ),
    inLifts({ mesh: 'strata' }, lifts, { travel: 0.06 }),
    maybe(rises({ mesh: /^(room|den|lock)$/, test: isShell }, [...STRATA_TIMES.rooms])),
    maybe(rises({ mesh: 'ground', test: ({ sizeMeters }) => sizeMeters > 10 }, [comes, done])),
  ];
  return [...steps, ...shedSteps(form)];
}

/** First the legs of the lander, then the sheet of the hull that lies on them. */
function shedSteps({ wall, front }: LandedForm): Step[] {
  if (!front.shed) return [];
  const { at } = wall.station(0);
  const [from, to] = front.shed;
  const [comes, done] = STRATA_TIMES.shed;
  const isIn = (x: number, z: number): boolean =>
    x > at.x + from - 0.3 && x < at.x + to + 0.3 && z > at.z + 0.2;
  const sheet = 1.45;
  const mesh = ['hard', 'fittings'];
  return [
    maybe(
      rises(
        {
          mesh,
          test: ({ middle, low, high }) =>
            isIn(middle.x, middle.z - 0.7) && low.y < sheet && high.y > 0.9,
        },
        [comes, lerp(comes, done, 0.5)],
      ),
    ),
    maybe(
      grows(
        { mesh, test: ({ middle, low }) => isIn(middle.x, middle.z) && low.y >= sheet },
        [lerp(comes, done, 0.45), done],
        { from: [at.x + from, wall.shape.crest(from) * 0.8, at.z], line: [1, 0, 0] },
      ),
    ),
  ];
}

const FRAMES = /^(hard|fittings|made|clay|leaf|ice)$/;

/** Ring, frame, and leaf are set on the sill, one opening after the other, and the glass comes late. */
function openingSteps(form: Form, root: (p: Vector3) => Vector3): Step[] {
  const { wall, mouths, door } = form;
  const [first, last] = STRATA_TIMES.frames;
  const holes = [...mouths, door];
  const framed = holes.map((hole, i): Step => {
    const { out, right } = wall.station(hole.s);
    const at = wall.atHeight(hole.s, hole.y);
    const high = hole.base === undefined ? hole.b : hole.b + 0.6;
    const space = (x: number, y: number, z: number): Vector3 =>
      at
        .clone()
        .addScaledVector(right, x)
        .addScaledVector(out, z)
        .add(new Vector3(0, y, 0));
    const holds: Holds = holdsIn(root, space, [hole.a, high], [-1.1, 0.3]);
    const comes = lerp(first, last - 0.04, i / Math.max(1, holes.length - 1));
    const along = root(right.clone());
    const sill = root(space(0, (hole.base ?? hole.y - hole.b) - hole.y, -0.3));
    return maybe(
      grows(
        { mesh: FRAMES, test: (one) => holds(one, 0.2) && one.high.y > 0.3 },
        [comes, comes + 0.04],
        // As wide as it will be from the start: it is tilted up, and not blown up.
        { from: sill.setY(Math.max(0, sill.y)).toArray(), line: along.toArray() },
      ),
    );
  });
  return [
    ...framed,
    maybe(grows({ mesh: /^(leaf-)?glass$/ }, [...STRATA_TIMES.panes], { inTurn: true })),
  ];
}
