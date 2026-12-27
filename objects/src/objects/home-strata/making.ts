import { Color, Vector3 } from 'three';
import { grows, type MakingPlan, raised, rises, setDown, type Step } from '../../kit/making';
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
  tilted,
} from '../../kit/making-site';
import { addBarrow, addHeap, addLadder } from '../../kit/making-yard';
import { blend, PALETTE, shade } from '../../kit/palette';
import { lerp } from '../../kit/shapes';
import type { SurfaceKit } from '../../kit/surfaces';
import { ROOM } from './cabin';
import { backCourses, coursesOf } from './courses';
import { holdOf } from './bank';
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
  /** Behind a wall of the born the land rises a step behind it. */
  land: [0.2, 0.62],
  /** The born vault their rooms while the land closes above them. */
  vault: [0.42, 0.575],
  /** The rooms of the landed come as panels, get a sheet over them, and then the land. */
  rooms: [0.555, 0.61],
  sheet: [0.605, 0.64],
  crates: [0.585, 0.66],
  bank: [0.655, 0.8],
  frames: [0.6, 0.7],
  panes: [0.7, 0.75],
  well: [0.63, 0.67],
  stairs: [0.68, 0.82],
  shed: [0.8, 0.88],
  sacks: [0.84, 0.95],
  seats: [0.83, 0.9],
  drum: [0.9, 0.94],
  /** Last of all somebody rakes the ground smooth against the walls. */
  drifts: [0.78, 0.92],
} as const satisfies Record<string, Range | number>;

const CANE = new Color(0xc9b283);
/** How far the axis of the drum in the shed lies inside its end. */
const DRUM_ASIDE = 0.62;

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
    : landedSteps(site, form as LandedForm, lifts, root);
  // The crate of the landed carries the wall above it by itself.
  for (const hole of isBorn(form) ? [...form.mouths, form.door] : form.mouths)
    addProps(site, form, hole, lifts);
  addStore(site, form, colors);
  addTools(site, form, colors, lifts);
  const { temporary, steps: passing } = site.finish(surfaces);
  const late = isBorn(form) ? bornLast() : landedLast(form as LandedForm, root);
  return {
    temporary,
    steps: [...passing, ...steps, ...openingSteps(form, root), ...late],
    restFrom: isBorn(form) ? 0.63 : STRATA_TIMES.bank[1] - 0.06,
  };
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
  const { wall, back, ends, about } = form;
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
    // A ring of ice in the land has to wait for the land.
    maybe(
      grows({ mesh: 'ice', test: (part) => isOff([wall, back], part, isMirrored) }, [
        ...STRATA_TIMES.well,
      ]),
    ),
    about.isIce
      ? inLifts({ mesh: 'ice' }, lifts, {
          travel: 0.02,
          // At first everybody still learns how a course closes.
          arrives: (x, y, z) => lerp(window[0], window[1], placed(x, y, z) ** 0.85),
        })
      : inLifts({ mesh: 'strata' }, lifts, { travel: 0.06 }),
    // Whoever rams a wall against the land fills behind it, basket by basket.
    // Its top stays level, a step behind the wall.
    maybe(
      rises({ mesh: 'ground', test: ({ high, sizeMeters }) => high.y > 1 && sizeMeters > 6 }, [
        ...STRATA_TIMES.land,
      ]),
    ),
  ];
}

/** What people still do outside when their rooms are warm. */
const bornLast = (): Step[] => [
  // Stairs lead up to the land on the roof.
  maybe(
    rises(
      {
        mesh: /^(clay|ice)$/,
        test: ({ middle, sizeMeters }) => middle.z < -4.3 && sizeMeters > 1.2 && sizeMeters < 3.4,
      },
      [...STRATA_TIMES.stairs],
      { inTurn: true },
    ),
  ),
  // Somebody sets a seat beside the door, for whoever waits there.
  maybe(rises({ mesh: 'porch' }, [...STRATA_TIMES.seats], { inTurn: true })),
  maybe(rises({ mesh: 'ground' }, [...STRATA_TIMES.drifts], { base: -0.15 })),
];

/** Sacks hold what the crates do not, and the yard gets its store. */
function landedLast({ wall, front }: LandedForm, root: (p: Vector3) => Vector3): Step[] {
  const steps = [
    maybe(
      rises({ mesh: 'clay', test: ({ sizeMeters }) => sizeMeters < 1.2 }, [...STRATA_TIMES.sacks]),
    ),
    maybe(rises({ mesh: 'ground' }, [...STRATA_TIMES.drifts], { base: -0.15 })),
  ];
  if (!front.shed) return steps;
  // A drum is rolled on its edge and then tipped up.
  const at = root(wall.station(0).at.add(new Vector3(front.shed[1] - DRUM_ASIDE, 0, 0)));
  const isDrum = ({ middle, low, high }: Part): boolean =>
    Math.abs(middle.x - at.x) < 0.25 &&
    Math.abs(middle.z - at.z - 0.75) < 0.7 &&
    high.x - low.x < 0.75 &&
    high.y < 1.1;
  const drum = raised({ mesh: 'hard', test: isDrum }, [...STRATA_TIMES.drum], { toward: [0, 1] });
  return [maybe(drum), ...steps];
}

/** Whether a part stands in the land, and not in one of the walls. */
function isOff(walls: readonly Wall[], { middle, low }: Part, isMirrored: boolean): boolean {
  const x = isMirrored ? -middle.x : middle.x;
  return (
    low.y > 1 &&
    walls.every((wall) => {
      for (let s = wall.shape.from; s <= wall.shape.to; s += 0.2) {
        const { at } = wall.station(s);
        if (Math.hypot(at.x - x, at.z - middle.z) < 0.9) return false;
      }
      return true;
    })
  );
}

/** Which share of the blocks is laid when the one at a place comes: course by course, end to end. */
function placesIn(
  form: BornForm,
  colors: Colors,
  isMirrored: boolean,
): (x: number, y: number, z: number) => number {
  const stations = [
    { wall: form.wall, courses: coursesOf(form, colors), isBack: false },
    { wall: form.back, courses: backCourses(form, colors), isBack: true },
  ].map(({ wall, courses, isBack }) => {
    const { from, to } = wall.shape;
    const places: { s: number; x: number; z: number }[] = [];
    for (let s = from; s <= to; s += 0.08) {
      const { at } = wall.station(s);
      places.push({ s, x: at.x, z: at.z });
    }
    const visible = courses.filter(({ high }) => high(0) > 0);
    return { wall, places, courses: visible, isBack };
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
    // Joints are finer than the places. A corner on the wrong side of one would leave its block.
    const { at: foot, right } = nearest.wall.station(s);
    s += (at - foot.x) * right.x + (z - foot.z) * right.z;
    return shareOf(nearest, s, y);
  };
}

/** Each course goes around the house: to the right along the front, and back behind the rooms. */
function shareOf(
  { courses, isBack }: { courses: readonly Course[]; isBack: boolean },
  s: number,
  y: number,
): number {
  const row = courses.findIndex(({ high }) => high(s) > y - 0.012);
  if (row < 0) return 1;
  const { joints = [] } = courses[row]!;
  const piece = joints.filter((joint) => joint < s).length / (joints.length + 1);
  const along = isBack ? 1 - piece * 0.45 : 0.03 + piece * 0.5;
  return Math.min(1, (row + along) / courses.length);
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
  const rim = isFront ? 0.05 : -0.08;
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
        run.map((s) => on(s, Math.min(y, crest(s) + rim + own), more + own));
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
    // Behind, nothing may look over the wall when the land comes up to its top.
    const top = crest(s) + (isFront ? 0.22 : -0.12);
    const post = cane(on(s, -0.1, 0.1), on(s, top, 0.1), 0.05, 5);
    site.add('form', post, paints[1], stay, (p) => p.setY(-0.15));
  }
}

/** Two props and a plank carry the lift over an opening until it has set. */
function addProps(site: Site, { wall, about }: Form, hole: Hole, lifts: readonly Lift[]): void {
  const { out } = wall.station(hole.s);
  const low = Math.max(-0.1, hole.base ?? hole.y - hole.b);
  const on = (s: number, y: number, deep: number): Vector3 =>
    wall.atHeight(s, hole.y).addScaledVector(out, -deep).setY(y);
  const comes = Math.max(0.07, passes(lifts, hole.y - hole.b) - 0.01);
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

/** How high above its first floor the second floor of a scaffold is. */
const STOREY = 1.2;

/** Those who saw ice stand on cane while the dome of their wall closes over them. */
function addScaffold(site: Site, form: BornForm, lifts: readonly Lift[]): void {
  const most = highest(form.wall);
  const first = Math.min(1.75, most * 0.55);
  const comes = passes(lifts, 0.95) - 0.03;
  // It is taken down as it was put up, from the top.
  const clear = STRATA_TIMES.clear;
  const isHigh = most > first + 1.1;
  addFloor(site, form, { low: -0.1, high: first, comes, goes: isHigh ? clear + 0.05 : clear });
  if (isHigh) {
    const next = passes(lifts, first + 0.6) - 0.03;
    const high = Math.min(first + STOREY, most - 0.3);
    addFloor(site, form, { low: first + 0.98, high, comes: next, goes: clear });
  }
}

interface Floor {
  /** Where its poles stand, and the height of its planks. */
  low: number;
  high: number;
  comes: number;
  goes: number;
}

function addFloor(site: Site, { wall, ends }: BornForm, { low, high, comes, goes }: Floor): void {
  const on = (s: number, y: number, away: number): Vector3 =>
    wall.station(s).at.addScaledVector(wall.station(s).out, away).setY(y);
  const spans = [ends.left + 2.2, -1.3, 1.6, ends.right - 2.4];
  const isFirst = low < 0;
  // A second pole is tied beside the first one.
  const [inner, outer] = isFirst ? [0.55, 1.45] : [0.63, 1.37];
  spans.forEach((s, i) => {
    // One after another they are put up, and the next one is tied to what stands.
    const from = comes + 0.007 * i;
    const stay: Stay = { comes: from, done: from + 0.03, goes: goes + 0.006 * i };
    const base = isFirst ? -0.15 : low - 0.1;
    const add = (a: Vector3, b: Vector3, radius: number, paint = CANE): void => {
      // What is not there yet waits in the pole that will carry it.
      const start = isFirst ? (p: Vector3): Vector3 => p.setY(base) : a.clone().setY(base);
      site.add('form', cane(a, b, radius, 4), paint, stay, start);
    };
    for (const away of [inner, outer]) add(on(s, low, away), on(s, high + 1, away), 0.045);
    const t = spans[i + 1];
    if (t === undefined) return;
    for (const away of [inner, outer]) add(on(s, high, away), on(t, high, away), 0.038, CANE_DARK);
    add(on(s, high + 0.85, outer), on(t, high + 0.85, outer), 0.028, CANE_DARK);
    add(on(s, Math.max(0.1, low), outer), on(t, high, outer), 0.028, CANE_DARK);
    const middle = (s + t) / 2;
    const plank = cloth(
      [inner + 0.07, outer - 0.07].map((away) =>
        [s + 0.03, middle, t - 0.03].map((at) => on(at, high + 0.05, away)),
      ),
    );
    const start = isFirst ? (p: Vector3): Vector3 => p.setY(base) : on(s, base, inner);
    site.add('form', plank, shade(CANE, 0.85), stay, start);
  });
}

/** Where people keep what the wall is made of. */
const storeOf = ({ wall, about }: Form): { at: Vector3; right: Vector3; out: Vector3 } => {
  const s = about.isIce ? 1.6 : about.isBorn ? (wall.shape.crest(3) > 1.2 ? 3.6 : 3) : 1.6;
  const { at, right, out } = wall.station(s);
  return { at: at.addScaledVector(out, about.isBorn ? 3.2 : 3.4), right, out };
};

/** What the wall is made of lies beside it: a heap of moist soil, or sawn blocks in rows. */
function addStore(site: Site, form: Form, colors: Colors): void {
  const { at } = storeOf(form);
  const { wall } = STRATA_TIMES;
  if (form.about.isIce) {
    addBlocks(site, at, colors);
    return;
  }
  const paint = blend(colors.strata[2]!, colors.strata[4]!, 0.3);
  const used: Range = [wall[0] + 0.05, wall[1] - 0.03];
  const radius = form.about.isBorn ? 1.7 : 1.5;
  addHeap(site, at, { paint, radius, high: 1.25, comes: 0.015, done: 0.08, used });
}

const LOADS = 3;
const LOAD_BLOCKS = 9;

/** One sled after another brings blocks. Of each load the last that came is the first that goes. */
function addBlocks(site: Site, at: Vector3, colors: Colors): void {
  const [begin, end] = STRATA_TIMES.wall;
  const long = (end - 0.03 - begin) / LOADS;
  for (let load = 0; load < LOADS; load += 1)
    for (let i = 0; i < LOAD_BLOCKS; i += 1) {
      const [row, high] = [i % 3, Math.floor(i / 3)];
      // Every load lies a little differently.
      const x = at.x + (row - 1) * 1.05 + 0.1 * high + 0.06 * load;
      const [y, z] = [0.02 + high * 0.47 + 0.003 * load, at.z + 0.05 * load];
      const block = beam(new Vector3(x, y, z), new Vector3(x, y + 0.45, z), 0.95, 0.6);
      const comes = (load === 0 ? 0.012 : begin + long * load - 0.05) + 0.009 * high + 0.003 * row;
      const goes = begin + long * load + 0.02 + (long - 0.07) * (1 - (i + 1) / LOAD_BLOCKS);
      const stay: Stay = { comes, done: comes + 0.022, goes };
      // It is tipped off the sled over its lower edge.
      const start = tilted(new Vector3(x, y + 0.12, z + 0.3), new Vector3(0, 0, 1));
      site.add('store', block, shade(colors.ice[(i + load) % 3]!, 1.05), stay, start);
    }
}

/** A ladder on the wall, and a barrow between the heap and the wall. */
function addTools(site: Site, form: Form, colors: Colors, lifts: readonly Lift[]): void {
  const { wall, about, door } = form;
  const { at, right, out } = storeOf(form);
  const load = about.isIce ? new Color(0.72, 0.84, 0.9) : colors.strata[3]!;
  const paint = about.isBorn ? CANE_DARK : PALETTE.shell;
  const place = at.clone().addScaledVector(right, -2.7).addScaledVector(out, -0.5);
  const stay: Stay = { comes: 0.045, done: 0.075, goes: 0.93 };
  addBarrow(site, place, 2.6, stay, { load, paint });
  const high = Math.min(1.85, highest(wall) - 0.5);
  const comes = passes(lifts, 1.3) - 0.02;
  // It leans between the door and the large window, where the wall is closed.
  const s = (door.s + Math.sign(door.s) * -(door.a + 0.2) + Math.sign(door.s) * form.window.a) / 2;
  const [foot, head] = [wall.atHeight(s, 0.05), wall.atHeight(s, high)];
  foot.addScaledVector(wall.station(s).out, 0.75).setY(0);
  head.addScaledVector(wall.station(s).out, 0.16);
  addLadder(site, foot, head, { comes, done: comes + 0.025, goes: 0.76 }, paint);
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
function landedSteps(
  site: Site,
  form: LandedForm,
  lifts: readonly Lift[],
  root: (p: Vector3) => Vector3,
): Step[] {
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
  // A board is pulled just before the land reaches it.
  const most = highest(wall) + 0.4;
  const buried = (lift: number): number =>
    lerp(comes, done, (lift === 0 ? 0 : lifts[lift - 1]!.to) / most) - 0.015;
  for (const { from, to, isFree } of between(form.mouths, range))
    addBoards(
      site,
      wall,
      lifts,
      { from, to, goes: (lift) => (isFree ? free : buried(lift)) },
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
  addSheet(site, form);
  return [...steps, ...crateSteps(form, root), ...shedSteps(form)];
}

const CRATES = 5;

/** Crates of the ship that hold the land. One after another they are tipped up into their row. */
function crateSteps(form: LandedForm, root: (p: Vector3) => Vector3): Step[] {
  const { from, to, z } = holdOf(form);
  const [comes, done] = STRATA_TIMES.crates;
  const each = (done - comes - 0.025) / (CRATES - 1);
  const wide = (to - from) / CRATES;
  return Array.from({ length: CRATES }, (_, i) => {
    const { x } = root(new Vector3(from + wide * (i + 0.5), 0, 0));
    const isIn = ({ middle, low, high }: Part): boolean =>
      Math.abs(middle.x - x) < wide / 2 &&
      middle.z < z + 0.1 &&
      low.y < 0.2 &&
      high.x - low.x < wide + 0.1;
    const window = [comes + each * i, comes + each * i + 0.025] as const;
    return maybe(raised({ mesh: 'hard', test: isIn }, window, { toward: [0, -1] }));
  });
}

/** Before the land comes, the box of the rooms is wrapped in a sheet of the ship. */
function addSheet(site: Site, { glass, floor, ceiling }: LandedForm): void {
  const [left, right] = [glass.x + ROOM.left - 0.14, glass.x + ROOM.right + 0.14];
  const [front, back] = [glass.z - 0.35, glass.z + ROOM.back - 0.09];
  const [low, high] = [floor + 0.02, ceiling + 0.08];
  const columns = 9;
  const [comes, done] = STRATA_TIMES.sheet;
  const stay: Stay = { comes, done, goes: STRATA_TIMES.bank[1] - 0.01 };
  const row = (y: number, z: number): Vector3[] =>
    Array.from({ length: columns }, (_, i) => {
      const t = i / (columns - 1);
      // Both ends hang down over the sides of the box.
      const x = lerp(left, right, Math.min(1, Math.max(0, (t - 0.125) / 0.75)));
      const isEnd = i === 0 || i === columns - 1;
      const sag = 0.02 * Math.sin(i * 2.1 + z);
      return new Vector3(x + (isEnd ? Math.sign(t - 0.5) * 0.12 : 0), isEnd ? low : y + sag, z);
    });
  const rows = [row(high, front), row(high, (front + back) / 2), row(high, back)];
  rows.push(row(low + 0.25, back - 0.16));
  // It is unrolled from the wall.
  const roll = rows[0]!.map((p) => p.clone().setY(high));
  site.add('cloth', cloth(rows), shade(PALETTE.canvas, 0.9), stay, fromThread(roll));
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
