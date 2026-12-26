import { type Material, MeshBasicMaterial, type MeshStandardMaterial, Vector3 } from 'three';
import { type Body, bodyOf, type Part } from './making-parts';
import {
  drawn,
  type Field,
  grown,
  type Move,
  raise,
  risen,
  SHORTEST,
  SINK_METERS,
  spanAlong,
  type Window,
} from './making-ways';

export interface Settled {
  way: string;
  field: Field;
  /** What carries it, where the order was found by itself. */
  on?: Part;
}

/** What a part is for, as far as its mesh tells. */
type Role = 'soil' | 'shade' | 'line' | 'hard' | 'skin' | 'room' | 'glass' | 'glow';

/** When a kind of work is due if nothing holds it up. Lower comes first. */
const TURN = {
  soil: 0,
  foot: 1,
  frame: 2,
  skin: 3,
  room: 4,
  heap: 5,
  fitting: 6,
  glass: 7,
  life: 8,
};

/** All but the lamps are in place by now. */
const LAST = 0.945;
const LAMPS: Window = [0.95, 0.99];
/** Rounds that even out the work, and all rounds. */
const EVEN_ROUNDS = 6;
const ROUNDS = 10;

interface Contact {
  count: number;
  /** Middle of the touching places. */
  at: Vector3;
}

interface Item {
  part: Part;
  body: Body;
  role: Role;
  size: 'big' | 'middle' | 'tiny';
  stands: boolean;
  turn: number;
  /** Places on the surface, counted in cells. */
  cells: number;
  touches: Map<Item, Contact>;
}

/** Work that nobody has named: it finds an order of its own, from the ground to the lamps. */
export function planRest(parts: readonly Part[], settled: Map<Part, Settled>, restFrom = 0): void {
  if (parts.length === 0) return;
  const whole = bodyOf([...parts]);
  const items = describe(parts, whole);
  findTouching(items);
  const named = new Map(settled);
  const { sequence, riders, shades, carriers } = arrange(items, named);
  let plan = firstPlan(sequence);
  for (let round = 0; round < ROUNDS; round += 1) {
    settled.clear();
    for (const [part, how] of named) settled.set(part, how);
    const windows = schedule(sequence, plan, settled, whole, carriers, round === ROUNDS - 1);
    // Named steps have their own times, and a warped clock would tear the others away from them.
    plan =
      named.size > 0
        ? fitted(windows, 1)
        : round < EVEN_ROUNDS
          ? evened(sequence, windows)
          : fitted(windows, 2);
  }
  // Riders of riders come after those that carry them.
  for (const [item, host] of riders.toReversed())
    settled.set(item.part, {
      way: 'rides',
      field: settled.get(host.part)!.field,
      on: host.part,
    });
  for (const item of shades) settled.set(item.part, shadeOf(item, settled));
  if (restFrom > 0) holdBack(settled, named, restFrom);
}

/** How much of the work after `restFrom` is for what would have come before it. */
const CATCH_UP = 0.3;

/**
 * Lets all that no step names wait. Its order stays: what would have come earlier comes in the first
 * part of the time that is left.
 */
function holdBack(
  settled: Map<Part, Settled>,
  named: ReadonlyMap<Part, Settled>,
  restFrom: number,
): void {
  const until = restFrom + (LAST - restFrom) * CATCH_UP;
  const lerp = (a: number, b: number, share: number): number => a + (b - a) * share;
  const later = (time: number): number => {
    // Lamps come when all is done, whatever waited.
    if (time > LAST) return time;
    return time < restFrom
      ? lerp(restFrom, until, time / restFrom)
      : lerp(until, LAST, (time - restFrom) / (LAST - restFrom));
  };
  const hosts = new Set([...named.values()].map(({ field }) => field));
  for (const [part, how] of settled) {
    if (named.has(part)) continue;
    const { field, way, on } = how;
    if (hosts.has(field)) {
      // It would have come up with a wall that stands by now, so it grows where it is.
      const window = windowOf(part, field, later);
      settled.set(part, { way: 'fits', on, field: grown(bodyOf([part]), window) });
    } else
      settled.set(part, {
        way,
        on,
        field: (x, y, z, out) => {
          field(x, y, z, out);
          out.done = later(out.done);
          out.comes = Math.min(later(out.comes), out.done - SHORTEST);
        },
      });
  }
}

function windowOf(part: Part, field: Field, later: (time: number) => number): Window {
  const move: Move = { comes: 0, done: 1, goes: 2, x: 0, y: 0, z: 0 };
  const { x, y, z } = part.middle;
  field(x, y, z, move);
  const done = later(move.done);
  return [Math.max(0, done - SHORTEST * 1.5), done];
}

/** The dark film below a thing comes with it. */
function shadeOf(item: Item, settled: ReadonlyMap<Part, Settled>): Settled {
  let [done, most] = [LAST, 0];
  for (const [other, { count, at }] of item.touches) {
    if (count <= most || other.role === 'soil' || other.role === 'shade') continue;
    [done, most] = [doneAt(settled.get(other.part)!.field, at), count];
  }
  const window: Window = [Math.max(0, done - 0.04), Math.max(0.04, done)];
  return { way: 'grows', field: grown(item.body, window) };
}

/** A rope, a cable, or a thin pole that leans on something, by its skin per meter. */
function isLine(part: Part, big: number): boolean {
  const skin = part.areaSquareMeters / part.sizeMeters;
  if (part.sizeMeters < big || skin > 0.3) return false;
  if (skin < 0.13) return true;
  const { slim, axis } = shapeOf(part);
  return slim < 0.03 && axis.y > 0.75;
}

function roleOf({ mesh }: Part): Role {
  const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as Material;
  const { name } = mesh;
  if (/^(ground|soil|snow|bank|drift|berm|sand)/.test(name)) return 'soil';
  if (name.startsWith('contact') || (material instanceof MeshBasicMaterial && material.transparent))
    return 'shade';
  if (material.transparent) return 'glass';
  const { emissive } = material as MeshStandardMaterial;
  const isPlain = !(material as MeshStandardMaterial).emissiveMap;
  if (emissive && emissive.r + emissive.g + emissive.b > 0 && isPlain) return 'glow';
  if (/canvas|skin|cloth|quilt|cells|cord|sail|roof|screen|skylight/.test(name)) return 'skin';
  const lit = material.defines && 'ROOM_LIGHT' in material.defines;
  return lit && !/^(hard|fittings|foot|wall)/.test(name) ? 'room' : 'hard';
}

/** From this size on a part is a work of its own, in meters. */
const bigFor = ({ low, high }: Body): number =>
  Math.min(2, Math.max(0.9, low.distanceTo(high) * 0.12));

function describe(parts: readonly Part[], whole: Body): Item[] {
  const tiny = Math.min(0.35, Math.max(0.12, whole.low.distanceTo(whole.high) * 0.02));
  const big = bigFor(whole);
  return parts.map((part) => {
    const role = isLine(part, big) && roleOf(part) !== 'glow' ? 'line' : roleOf(part);
    const stands = part.low.y < 0.07;
    const size = part.sizeMeters < tiny ? 'tiny' : part.sizeMeters < big ? 'middle' : 'big';
    const item = { part, body: bodyOf([part]), role, size, stands } as const;
    return { ...item, turn: turnOf(item), cells: 1, touches: new Map() };
  });
}

function turnOf({ role, size, stands, part }: Pick<Item, 'role' | 'size' | 'stands' | 'part'>) {
  if (role === 'soil') return part.high.y < 0.25 && size === 'big' ? TURN.soil : TURN.heap;
  if (role === 'glass') return TURN.glass;
  if (role === 'line') return TURN.heap;
  if (size !== 'big') return stands || role === 'room' ? TURN.life : TURN.fitting;
  if (role === 'room') return TURN.room;
  if (role === 'skin') return TURN.skin;
  return stands ? TURN.foot : TURN.frame;
}

const CELL = 0.12;
/** Two places on two surfaces that are closer than this touch. The places are 10 cm apart. */
const REACH = 0.11;
const keyOf = (x: number, y: number, z: number): number =>
  (Math.floor(x / CELL) + 4096) * 67108864 +
  (Math.floor(y / CELL) + 4096) * 8192 +
  (Math.floor(z / CELL) + 4096);
/** A cell and those that share a side with it. */
const AROUND = [0, 1, -1, 8192, -8192, 67108864, -67108864];

/** Sorts all surfaces into cells of a hand's width, and notes who shares one with whom. */
function findTouching(items: readonly Item[]): void {
  const cells = new Map<number, { item: Item; x: number; y: number; z: number }[]>();
  const own = items.map((item) => {
    const places = new Map<number, [number, number, number]>();
    // A field of sand would fill the memory, and it lies under everything anyway.
    const spacing = Math.max(CELL * 0.8, Math.sqrt(item.part.areaSquareMeters / 20000));
    item.part.eachPlace(spacing, (x, y, z) => {
      const key = keyOf(x, y, z);
      if (places.has(key)) return;
      places.set(key, [x, y, z]);
      const list = cells.get(key);
      if (list) list.push({ item, x, y, z });
      else cells.set(key, [{ item, x, y, z }]);
    });
    item.cells = Math.max(1, places.size);
    return places;
  });
  items.forEach((item, i) => {
    for (const [key, [x, y, z]] of own[i]!) {
      const met = new Set<Item>();
      for (const step of AROUND)
        for (const other of cells.get(key + step) ?? [])
          if (Math.hypot(other.x - x, other.y - y, other.z - z) < REACH) met.add(other.item);
      met.delete(item);
      for (const other of met) {
        const contact = item.touches.get(other) ?? { count: 0, at: new Vector3() };
        contact.count += 1;
        contact.at.x += x;
        contact.at.y += y;
        contact.at.z += z;
        item.touches.set(other, contact);
      }
    }
    for (const contact of item.touches.values()) contact.at.divideScalar(contact.count);
  });
}

interface Arrangement {
  sequence: Item[];
  /** Small things, and what they ride on. */
  riders: [Item, Item][];
  shades: Item[];
  carriers: Map<Item, Item>;
}

/**
 * Decides who follows whom. Nothing comes before what carries it, and small things ride on their
 * carrier, so that a skin and its ring move as one.
 */
function arrange(items: readonly Item[], named: ReadonlyMap<Part, Settled>): Arrangement {
  const riders: [Item, Item][] = [];
  const working: Item[] = [];
  const shades = items.filter(({ role, part }) => role === 'shade' && !named.has(part));
  const isThere = new Set(items.filter(({ part }) => named.has(part)));
  for (const item of items) {
    if (isThere.has(item) || item.role === 'shade') continue;
    const host = hostOf(item);
    if (host) riders.push([item, host]);
    else working.push(item);
  }
  const carriers = findCarriers([...isThere, ...working], new Map(riders));
  promote(working, carriers);
  const whole = bodyOf(items.map(({ part }) => part));
  const { low, high } = whole;
  gather(working, carriers, bigFor(whole) * 1.3, riders);
  const lengthwise = high.x - low.x >= high.z - low.z ? 'x' : 'z';
  // The heaviest foot comes first, a frame from low to high, and small things along the building.
  const rank = ({ turn, part }: Item): number => {
    if (turn === TURN.foot) return -part.areaSquareMeters;
    return turn < TURN.heap ? part.low.y : part.middle[lengthwise];
  };
  working.sort((a, b) => a.turn - b.turn || rank(a) - rank(b) || a.part.id - b.part.id);
  const sequence: Item[] = [];
  const riding = new Set(riders.map(([item]) => item));
  const waiting = working.filter((item) => !riding.has(item));
  while (waiting.length > 0) {
    const next = waiting.findIndex((item) => {
      const carrier = carriers.get(item);
      return carrier ? isThere.has(carrier) : item.stands;
    });
    const loose = waiting.findIndex((item) => [...item.touches.keys()].some((o) => isThere.has(o)));
    const [item] = waiting.splice(next >= 0 ? next : Math.max(0, loose), 1);
    sequence.push(item!);
    isThere.add(item!);
  }
  return { sequence, riders, shades, carriers };
}

/** What can carry something else. Nobody hangs a dish on its cable. */
const isFirm = ({ role }: Item): boolean => !['line', 'shade', 'glass', 'glow'].includes(role);

/**
 * The way of the weight of each part down to the ground: every part that does not stand gets the
 * one that carries it, on the shortest way through few and large parts.
 */
function findCarriers(items: readonly Item[], hosts: ReadonlyMap<Item, Item>): Map<Item, Item> {
  const known = new Set(items);
  const cost = new Map<Item, number>();
  const carriers = new Map<Item, Item>();
  // A bolt between two things joins them, and whoever carries the bolt carries the other one.
  const joined = new Map<Item, Set<Item>>(
    items.map((item) => [item, new Set(item.touches.keys())]),
  );
  for (const [rider, host] of hosts)
    for (const other of rider.touches.keys()) {
      const far = hosts.get(other) ?? other;
      joined.get(host)?.add(far);
      joined.get(far)?.add(host);
    }
  const layers: Item[][] = [items.filter((item) => item.stands && isFirm(item))];
  for (const item of layers[0]!) cost.set(item, 0);
  for (let far = 0; far < layers.length; far += 1)
    for (const item of layers[far] ?? []) {
      if (cost.get(item) !== far) continue;
      for (const other of joined.get(item)!) {
        if (!known.has(other) || other === item || other.stands) continue;
        const next =
          far + (item.role === 'skin' || item.role === 'soil' ? 9 : item.size === 'big' ? 1 : 3);
        if (next >= (cost.get(other) ?? Infinity)) continue;
        cost.set(other, next);
        carriers.set(other, item);
        if (isFirm(other)) (layers[next] ??= []).push(other);
      }
    }
  return carriers;
}

/** The small block below a mast is as urgent as the mast. */
function promote(items: readonly Item[], carriers: ReadonlyMap<Item, Item>): void {
  for (const item of items) {
    if (item.size !== 'big' || item.role === 'glass') continue;
    let carrier = carriers.get(item);
    while (carrier) {
      if (carrier.size !== 'big' && carrier.role !== 'soil')
        carrier.turn = Math.min(carrier.turn, item.turn);
      carrier = carriers.get(carrier);
    }
  }
}

/**
 * A bench or a pot with its plant is set down as one thing, up to `limit` meters. Otherwise each
 * board would wait for the one before, and a hundred small waits would eat the time of the walls.
 */
function gather(
  working: readonly Item[],
  carriers: Map<Item, Item>,
  limit: number,
  riders: [Item, Item][],
): void {
  const roots = new Map<Item, Item>();
  const boxes = new Map<Item, Body>();
  const rootOf = (item: Item): Item => {
    const known = roots.get(item);
    if (known) return known;
    const carrier = carriers.get(item);
    let root = item;
    if (carrier) {
      const below = rootOf(carrier);
      carriers.set(item, below);
      if (isSmall(item) && isSmall(below)) {
        const both = joinedBox(boxes.get(below) ?? below.body, item.body);
        if (both.low.distanceTo(both.high) < limit) {
          boxes.set(below, both);
          root = below;
        }
      }
    }
    roots.set(item, root);
    return root;
  };
  for (const item of working) if (rootOf(item) !== item) riders.push([item, rootOf(item)]);
}

const isSmall = ({ size, role, turn }: Item): boolean =>
  size !== 'big' && turn >= TURN.fitting && role !== 'glass' && role !== 'glow' && role !== 'soil';

const joinedBox = (a: Body, b: Body): Body => ({
  ...a,
  low: a.low.clone().min(b.low),
  high: a.high.clone().max(b.high),
});

/** Whoever carries a small part. Chains end at a part that moves on its own. */
function hostOf(item: Item, depth = 0): Item | null {
  if (item.size === 'big' && item.role !== 'hard') return null;
  if (item.role === 'line') return null;
  if (item.role === 'soil' || item.role === 'glow' || depth > 6) return null;
  let best: Item | null = null;
  let most = 0;
  for (const [other, { count }] of item.touches) {
    if (other.part.areaSquareMeters < item.part.areaSquareMeters * 2) continue;
    if (other.role === 'soil' || other.role === 'glow' || other.role === 'shade') continue;
    const weight = count * Math.sqrt(other.part.areaSquareMeters);
    if (weight <= most) continue;
    [best, most] = [other, weight];
  }
  if (!best) return null;
  // A flat ring lies on its skin with its whole length.
  const clings = item.role !== 'glass' && item.touches.get(best)!.count >= item.cells * 0.8;
  const isFlat = item.cells > 8 && item.size !== 'big' && clings;
  if (item.size !== 'tiny' && !isFlat) return null;
  return hostOf(best, depth + 1) ?? best;
}

/** How long a part takes, next to the others. */
function laborOf({ part, size, role }: Item): number {
  const area = part.areaSquareMeters;
  // A bank is moved with shovels, so the heap counts, not only what is seen of it.
  if (role === 'soil') return part.high.y > 0.6 ? area ** 0.7 : area ** 0.25;
  // Rooms are full of things, and few of them are seen from outside.
  const seen = role === 'room' ? 0.4 : 1;
  return seen * (size === 'big' ? area ** 0.8 + 0.4 : 0.15 * area ** 0.5);
}

/** One part after another, by the work in each, with some overlap. */
function firstPlan(sequence: readonly Item[]): Window[] {
  const total = sequence.reduce((sum, item) => sum + laborOf(item), 0.0001);
  let spent = 0;
  return sequence.map((item) => {
    const labor = laborOf(item) / total;
    const length = Math.min(0.4, Math.max(0.05, labor * 2.2));
    const comes = spent * (1 - length);
    spent += labor;
    return [comes, comes + length];
  });
}

/**
 * What waits for its neighbors comes later than planned, so the last would come too late. This draws
 * the plan together, or lets it out by up to `most` if the work would be done too early.
 */
function fitted(windows: readonly Window[], most: number): Window[] {
  const last = Math.max(0.01, ...windows.map(([, done]) => done));
  // A little more than needed, because the shortest moves cannot shrink with the others.
  const pace = last > LAST ? (LAST / last) ** 1.5 : Math.min(most, LAST / last);
  return windows.map(([comes, done]) => [comes * pace, done * pace]);
}

const BINS = 200;
/** Share of the time that passes evenly, however little there is to do. */
const CALM = 0.2;

/** Stretches the clock where much is done at once, so that every tenth of the work shows some. */
function evened(sequence: readonly Item[], windows: readonly Window[]): Window[] {
  const last = Math.max(0.01, ...windows.map(([, done]) => done));
  const effort = new Float64Array(BINS);
  windows.forEach(([comes, done], i) => {
    const [from, to] = [(comes / last) * BINS, (done / last) * BINS];
    for (let bin = Math.floor(from); bin < Math.min(BINS, to); bin += 1)
      effort[bin]! +=
        (laborOf(sequence[i]!) * (Math.min(to, bin + 1) - Math.max(from, bin))) / (to - from);
  });
  const total = effort.reduce((sum, value) => sum + value, 0.0001);
  const clock = [0];
  for (const value of effort)
    clock.push(clock.at(-1)! + (LAST - 0.01) * ((value / total) * (1 - CALM) + CALM / BINS));
  const at = (time: number): number => {
    const place = Math.min(BINS - 0.001, (time / last) * BINS);
    const bin = Math.floor(place);
    return 0.005 + clock[bin]! + (clock[bin + 1]! - clock[bin]!) * (place - bin);
  };
  return windows.map(([comes, done]) => [at(comes), at(done)]);
}

/** Gives every part its way, and a window that waits for what it touches. */
function schedule(
  sequence: readonly Item[],
  plan: readonly Window[],
  settled: Map<Part, Settled>,
  whole: Body,
  carriers: ReadonlyMap<Item, Item>,
  isFinal: boolean,
): Window[] {
  return sequence.map((item, i) => {
    let [comes, done] = plan[i]!;
    const length = Math.max(done - comes, SHORTEST);
    for (const [other, { at }] of item.touches) {
      const how = settled.get(other.part);
      if (!how || isBeside(item, other)) continue;
      comes = Math.max(comes, doneAt(how.field, at));
    }
    const carrier = carriers.get(item);
    const on = carrier?.part;
    const under = carrier && settled.get(carrier.part);
    if (under)
      comes = Math.max(
        comes,
        doneAt(under.field, item.touches.get(carrier)?.at ?? carrier.part.middle),
      );
    done = comes + length;
    if (item.role === 'glow') [comes, done] = LAMPS;
    else if (isFinal && done > LAST) {
      done = LAST;
      comes = Math.min(comes, LAST - SHORTEST);
    }
    settled.set(item.part, { ...wayOf(item, [comes, done], settled, whole), ...(on && { on }) });
    // Lamps have their own time, so the clock of the others must not see them.
    return item.role === 'glow' ? [0, SHORTEST] : [comes, done];
  });
}

/**
 * Two things on the ground do not wait for each other. Something small holds nothing up, unless it
 * is what carries the part. Lamps come last of all, so nothing waits for them either.
 */
const isBeside = (item: Item, other: Item): boolean =>
  (item.stands && other.stands && item.role === 'hard' && item.turn <= other.turn) ||
  other.size !== 'big' ||
  other.role === 'glow';

const probe: Move = { comes: 0, done: 0, goes: 2, x: 0, y: 0, z: 0 };
function doneAt(field: Field, { x, y, z }: Vector3): number {
  field(x, y, z, probe);
  return probe.done;
}

/** The strongest contact with what is there already. */
function anchorOf(item: Item, settled: ReadonlyMap<Part, Settled>): Vector3 | null {
  let best: Contact | null = null;
  let most = 0;
  for (const [other, contact] of item.touches) {
    const weight = contact.count * other.part.areaSquareMeters ** 0.25;
    if (!settled.has(other.part) || weight <= most) continue;
    [best, most] = [contact, weight];
  }
  return best && best.at.clone();
}

function wayOf(
  item: Item,
  window: Window,
  settled: ReadonlyMap<Part, Settled>,
  whole: Body,
): Settled {
  const { body, role, size, stands, part } = item;
  if (role === 'soil') return { way: 'heaped', field: heaped(window) };
  const anchor = anchorOf(item, settled);
  const { slim, axis } = shapeOf(part);
  if (size === 'big' && role !== 'glass') {
    if (stands && slim < 0.12 && axis.y > 0.75 && part.high.y > 3 && role === 'hard')
      return { way: 'raised', field: raise(body, window, { toward: outward(body, whole) }) };
    if (slim < 0.12)
      return {
        way: 'grows',
        field: grown(body, window, { from: endOf(part, axis, anchor), outward: true }),
      };
    const holders = [...item.touches.keys()].filter(
      (other) => settled.has(other.part) && other.role === 'hard' && other.size === 'big',
    );
    if (stands && (role !== 'skin' || holders.length < 2))
      return { way: 'rises', field: risen(body, window, { open: isHollow(part) ? 0.5 : 0 }) };
    // A tank on its legs is jacked up. A sheet is drawn out from where it is held.
    const { x, y, z } = part.high.clone().sub(part.low);
    if (role === 'hard' && y > 0.4 * Math.max(x, z) && part.low.y < 1.5)
      return { way: 'rises', field: risen(body, window) };
    return {
      way: 'drawn out',
      field: drawn(body, window, { along: awayFrom(item, anchor, whole) }),
    };
  }
  if (stands) return { way: 'rises', field: risen(body, window) };
  const from = anchor ?? new Vector3(body.middle.x, body.low.y, body.middle.z);
  return { way: 'grows', field: grown(body, window, { from: from.toArray() }) };
}

/** A wall of many layers, wide enough to stand in. A plain box has nothing between its corners. */
const isHollow = ({ corners, low, high }: Part): boolean =>
  corners.length > 3000 && Math.min(high.x - low.x, high.z - low.z) > 2.5;

/** Soil swells up evenly from below. */
function heaped([comes, done]: Window): Field {
  return (_x, y, _z, out) => {
    [out.comes, out.done] = [comes, done];
    [out.x, out.y, out.z] = [0, Math.min(0, -y - SINK_METERS), 0];
  };
}

/** The longest line of a part, and how wide it is next to that. */
interface Shape {
  slim: number;
  axis: Vector3;
}
const shapes = new WeakMap<Part, Shape>();

function shapeOf(part: Part): Shape {
  const known = shapes.get(part);
  if (known) return known;
  const shape = measure(part);
  shapes.set(part, shape);
  return shape;
}

function measure(part: Part): Shape {
  const step = Math.max(1, Math.floor(part.corners.length / 500));
  const places: Vector3[] = [];
  for (let i = 0; i < part.corners.length; i += step) places.push(part.cornerAt(i, new Vector3()));
  const far = (from: Vector3): Vector3 =>
    places.reduce((a, b) => (b.distanceToSquared(from) > a.distanceToSquared(from) ? b : a));
  const end = far(places[0]!);
  const axis = far(end).clone().sub(end);
  const length = Math.max(axis.length(), 0.0001);
  axis.divideScalar(length);
  if (axis.y < 0) axis.negate();
  const across = new Vector3();
  const width = Math.max(
    ...places.map((place) => {
      across.copy(place).sub(end);
      return across.addScaledVector(axis, -across.dot(axis)).length();
    }),
  );
  return { slim: width / length, axis };
}

/** The end of a rod that is held: the one nearest to its anchor, or the lower one. */
function endOf(part: Part, axis: Vector3, anchor: Vector3 | null): [number, number, number] {
  const body = bodyOf([part]);
  const held = anchor ?? new Vector3(body.middle.x, body.low.y, body.middle.z);
  const corner = new Vector3();
  const [a, b] = [body.middle.clone(), body.middle.clone()];
  let [low, high] = [0, 0];
  for (let i = 0; i < part.corners.length; i += 1) {
    const at = part.cornerAt(i, corner).sub(body.middle).dot(axis);
    low = Math.min(low, at);
    high = Math.max(high, at);
  }
  a.addScaledVector(axis, low);
  b.addScaledVector(axis, high);
  return (a.distanceTo(held) <= b.distanceTo(held) + 0.01 ? a : b).toArray();
}

const outward = ({ middle }: Body, whole: Body): [number, number] => {
  const [x, z] = [middle.x - whole.middle.x, middle.z - whole.middle.z];
  return Math.hypot(x, z) < 0.3 ? [1, 0] : [x, z];
};

/** From where a sheet is held to its free end, along one of the three axes. */
function awayFrom(
  { body, stands }: Item,
  anchor: Vector3 | null,
  whole: Body,
): [number, number, number] {
  const size = body.high.clone().sub(body.low);
  const lean = body.middle.clone().sub(anchor ?? body.middle);
  const axes = ['x', 'y', 'z'] as const;
  const held = axes.find(
    // A hull that reaches the ground follows its spine. Only what hangs is let down.
    (axis) =>
      !(stands && axis === 'y') && Math.abs(lean[axis]) > 0.3 * size[axis] && size[axis] > 0.3,
  );
  const axis = held ?? (size.x >= size.z ? 'x' : 'z');
  const [near, far] = spanAlong(whole, new Vector3(Number(axis === 'x'), 0, Number(axis === 'z')));
  // Without a held edge, it starts at the end that is nearer to the middle of the whole.
  const middle = (near + far) / 2;
  const sign = Math.sign(held ? lean[axis] : body.middle[axis] - middle) || 1;
  return axes.map((name) => (name === axis ? sign : 0)) as [number, number, number];
}
