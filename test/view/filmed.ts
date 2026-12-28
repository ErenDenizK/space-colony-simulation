/**
 * Films a colony without drawing it, and finds whatever jumps from one picture to the next.
 *
 * `ShownColony` hands everything to a town that only takes notes. Each thing is then measured as it
 * would look from the hill, so a jump has a size in pixels and the worst ones can be named.
 */

import { Vector3 } from 'three';
import { chooseBeats, Telling } from '../../src/app/beats.ts';
import { lastDayOf } from '../../src/app/timeline.ts';
import type { ColonyState } from '../../src/core/colony/types.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { fieldOfViewFor } from '../../src/view/orbit-view.ts';
import { FIRST_FIGURE } from '../../src/view/bench-visit.ts';

import type { Flotilla } from '../../src/view/flotilla.ts';
import { isTakenApart } from '../../src/view/marks.ts';
import { wreckIn } from '../../src/view/neglect.ts';
import { MAX_LAMPS } from '../../src/view/objects/model.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import type { RaisedModel } from '../../src/view/objects/raising.ts';
import type { WornPath } from '../../src/view/paths.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { passageOf } from '../../src/view/doors.ts';
import { doorOf, type Pad, type Settling } from '../../src/view/settling.ts';
import { ShownColony } from '../../src/view/shown.ts';
import type { Town } from '../../src/view/town.ts';
import { RACK_STEPS } from '../../src/view/objects/racks.ts';
import { troddenBy, waysOf, type Way } from '../../src/view/ways.ts';
import { buildWorld, terrainOf } from '../../src/view/world.ts';

/** Seconds between two moments that the page shows while years pass. */
export const STEP_SECONDS = 0.09;
/** Height and width of the picture, in pixels. */
const [HIGH, WIDE] = [1080, 1920];
/** Height of a window with a lamp behind it, in meters. */
const WINDOW = 1.2;
/** Width of a way, in meters. */
const WAY = 1.4;

/** Light of a lamp below which nobody sees what is in a room. */
const DARK = 0.12;
/** Nobody walks farther from one moment to the next, in meters. */
const WALKED = 0.25;
/** This close to a door, somebody may come out of it, in meters. */
const AT_DOOR = 2.5;

/** One thing in the picture at one moment. */
interface Thing {
  name: string;
  x: number;
  y: number;
  z: number;
  /** In meters. */
  height: number;
  /** Which object it is. */
  shape: string;
  wreck: number;
  lamps: readonly number[];
  /** Whether somebody is where a door hides them, or lets them out. */
  isAtDoor?: boolean;
  /** Whether cloth hangs all around it, so that nobody sees it. */
  isHidden?: boolean;
  /** For what goes up part by part: how much of it stands, from 0 to 1. */
  raised?: { model: RaisedModel; share: number };
}

/** Something that did not pass smoothly from one moment to the next. */
export interface Jump {
  what: string;
  change: 'comes' | 'goes' | 'grows' | 'moves' | 'turns into another' | 'falls' | 'lamp';
  pixels: number;
  /** Second of the film, and the day that it shows. */
  at: number;
  day: number;
}

/** Notes what it is told, in place of the town that would draw it. */
class NotingTown {
  flotilla: Flotilla | null = null;
  private placements: readonly Placement[] = [];
  private grown: number[] = [];
  private worn: readonly number[] = [];
  private aprons: number[] = [];
  private marks: number[] = [];
  private lights: Float32Array = new Float32Array(0);
  private moving: readonly Placement[] = [];
  private pads: readonly Pad[] = [];
  private paths: readonly WornPath[] | null = null;
  private ways: readonly Way[] = [];

  setSettlement(
    placements: readonly Placement[],
    paths: readonly WornPath[],
    growth: (row: number) => number,
    wear: (row: number) => number,
    marks: (row: number) => number,
    apron: (row: number) => number,
  ): void {
    this.placements = placements;
    this.grown = placements.map((_, row) => growth(row));
    this.worn = placements.map((_, row) => wear(row));
    this.marks = placements.map((_, row) => marks(row));
    this.aprons = placements.map((_, row) => apron(row));
    if (paths !== this.paths) this.ways = paths.length > 0 ? waysOf(placements, paths) : [];
    this.paths = paths;
  }

  /** While years fly, a street is as worn as those who use it have made it, which `ways` tells. */
  tread(): boolean {
    return false;
  }

  setTones(): void {}

  setWear(wear: readonly number[]): void {
    this.worn = wear;
  }

  setLights(lights: Float32Array): void {
    this.lights = Float32Array.from(lights);
  }

  restate(rows: ReadonlyMap<number, { variant: number; grown: number }>): void {
    this.placements = this.placements.map((p, row) => {
      const now = rows.get(row);
      return now ? { ...p, variant: now.variant } : p;
    });
    this.grown = this.grown.map((grown, row) => rows.get(row)?.grown ?? grown);
  }

  setTraffic(moving: readonly Placement[]): void {
    this.moving = moving;
  }

  setSettling({ pads }: Settling): void {
    this.pads = pads;
  }

  setFlotilla(flotilla: Flotilla | null): void {
    this.flotilla = flotilla;
  }

  setWarmth(): void {}
  setStones(): void {}
  act(): void {}
  windowPosition(): Vector3 {
    return new Vector3();
  }

  /** The people behind the window of a house, by where they are, or null where it is dark. */
  room(row: number | null): Map<string, Thing> | null {
    const things = new Map<string, Thing>();
    if (row === null) return null;
    const light = this.lights[row * MAX_LAMPS]!;
    // In the dark, nobody sees who comes or goes.
    if (light < DARK) return null;
    for (const p of this.placements) {
      if (p.host !== row) continue;
      const height = objectModel(p.kind, p.variant).height * p.scale;
      things.set(`${p.x.toFixed(1)}/${p.z.toFixed(1)}`, {
        ...{ name: 'somebody at home', x: p.x, y: p.y, z: p.z, height },
        ...{ shape: `${p.kind}/${p.variant}`, wreck: 0, lamps: [light], isAtDoor: false },
      });
    }
    return things;
  }

  /** Everything that stands in the picture now, by a name that it keeps. */
  things(): Map<string, Thing> {
    const things = new Map<string, Thing>();
    const placeOf = ({ x, z }: Placement): string => `${x.toFixed(1)}/${z.toFixed(1)}`;
    const closed = new Set(
      this.placements.flatMap((p, row) =>
        p.kind === 'site-cloth' && this.grown[row] === 1 ? [placeOf(p)] : [],
      ),
    );
    this.placements.forEach((p, row) => {
      const isAround = p.kind === 'scaffold' || p.kind === 'site-cloth';
      const grown = this.grown[row]!;
      if (grown <= 0) return;
      const model = objectModel(p.kind, p.variant);
      const { height, lamps } = model;
      const raised = isAround ? { model: model as RaisedModel, share: grown } : null;
      const wreck = wreckIn(this.worn[row]!);
      const left = isTakenApart(this.marks[row]!) ? Math.min(1, height) / height : 0.8;
      // One thing in the place of another is still the same thing for whoever looks.
      const isSwapped = p.replaces || p.isReplaced;
      const which = isSwapped || isAround ? placeOf(p) : row;
      things.set(`${p.kind}#${which}`, {
        name: p.kind,
        x: p.x,
        y: p.y,
        z: p.z,
        height: raised ? raised.model.stirs(0, grown) : height * p.scale * grown,
        ...(raised && { raised }),
        shape: `${p.kind}/${p.variant}`,
        wreck: wreck * (1 - left),
        lamps: [...this.lights.subarray(row * MAX_LAMPS, row * MAX_LAMPS + lamps.length)],
        isHidden: !isAround && closed.has(placeOf(p)),
      });
    });
    const count = new Map<string, number>();
    const doors = this.placements.flatMap((p, row) =>
      this.grown[row]! > 0
        ? (passageOf(p, row, () => p.y)?.points.map(([x, , z]) => ({ x, z })) ??
          [doorOf(p) ?? []].flat())
        : [],
    );
    for (const p of this.moving) {
      const nth = count.get(p.kind) ?? 0;
      count.set(p.kind, nth + 1);
      const figure = 'figure' in p ? Number(p.figure) : null;
      const isSitter = p.kind === 'sitter';
      // Whoever gets up from the bench is the same person as before.
      const isVisitor = isSitter || (figure !== null && figure <= FIRST_FIGURE);
      const name = isVisitor
        ? 'somebody at the bench'
        : figure === null
          ? p.kind
          : 'somebody outside';
      const key = isVisitor
        ? `bench#${isSitter ? nth : FIRST_FIGURE - figure!}`
        : figure === null
          ? `moving-${p.kind}#${nth}`
          : `figure#${figure}`;
      things.set(key, {
        name,
        isAtDoor:
          figure !== null && doors.some(({ x, z }) => Math.hypot(x - p.x, z - p.z) < AT_DOOR),
        x: p.x,
        y: p.y,
        z: p.z,
        height: objectModel(p.kind, p.variant).height * p.scale,
        // Whoever walks changes from one pose to the next all the time.
        shape: isSitter ? 'sitting' : name,
        wreck: 0,
        lamps: [],
      });
    }
    const flat = { wreck: 0, lamps: [], shape: '' };
    for (const pad of this.pads)
      things.set(`pad#${pad.x.toFixed(2)}/${pad.z.toFixed(2)}`, {
        ...flat,
        name: 'leveled ground',
        x: pad.x,
        y: 0,
        z: pad.z,
        height: Math.hypot(pad.slope[0] * pad.halfWidth, pad.slope[1] * pad.halfDepth) + pad.sunk,
      });
    this.ways.forEach((way, row) => {
      const share = troddenBy(way, (end) => this.grown[end]! * Math.min(1, 2 * this.aprons[end]!));
      if (share === 0) return;
      const [x, z] = way.points[Math.floor(way.points.length / 2)]!;
      things.set(`way#${row}`, { ...flat, name: 'way', x, y: 0, z, height: WAY * share });
    });
    return things;
  }
}

/** Where something is in the picture, and how large a meter is there. Both in pixels. */
interface Seen {
  across: number;
  down: number;
  scale: number;
}
/** Looks at the town from the hill. What is out of sight has the scale 0. */
type Lens = (at: { x: number; y: number; z: number }) => Seen;

function lens(eye: Vector3, target: Vector3): Lens {
  const ahead = target.clone().sub(eye).normalize();
  const right = new Vector3().crossVectors(ahead, new Vector3(0, 1, 0)).normalize();
  const up = new Vector3().crossVectors(right, ahead);
  const focal = HIGH / 2 / Math.tan((fieldOfViewFor(WIDE / HIGH) * Math.PI) / 360);
  return ({ x, y, z }) => {
    const way = new Vector3(x, y, z).sub(eye);
    const away = Math.max(way.dot(ahead), 0.1);
    const across = (way.dot(right) / away) * focal;
    const down = (-way.dot(up) / away) * focal;
    const isSeen = away > 1 && Math.abs(across) < WIDE / 2 && Math.abs(down) < HIGH / 2 + 40;
    return { across, down, scale: isSeen ? focal / away : 0 };
  };
}

/**
 * Compares two moments, each from where the eye was then. It stands on a heap that grows, and what
 * stands there with it does not move for whoever looks.
 */
function compare(
  [before, was]: readonly [ReadonlyMap<string, Thing>, Lens],
  [now, is]: readonly [ReadonlyMap<string, Thing>, Lens],
  note: (what: string, change: Jump['change'], pixels: number) => void,
): void {
  for (const [key, one] of now) {
    const seen = is(one);
    const old = before.get(key);
    if (seen.scale === 0 || (one.isHidden && old?.isHidden !== false)) continue;
    // People come out of doors, and go in there.
    if (!old && one.isAtDoor) continue;
    if (!old) {
      note(one.name, 'comes', one.height * seen.scale);
      continue;
    }
    // One version of a shelf after the other holds a sixth more.
    const part = one.name === 'stores-rack' ? 1 / RACK_STEPS : 1;
    if (old.shape !== one.shape)
      note(one.name, 'turns into another', part * one.height * seen.scale);
    else {
      const [from, to] = [old.raised, one.raised];
      const meters =
        from && to ? to.model.stirs(from.share, to.share) : Math.abs(one.height - old.height);
      note(one.name, 'grows', meters * seen.scale);
    }
    const ago = was(old);
    // Whatever stays while the eye moves passes as smoothly as the eye.
    const meters = Math.hypot(one.x - old.x, one.y - old.y, one.z - old.z);
    const [onTheHeap, inTheTown] = [
      Math.hypot(seen.across - ago.across, seen.down - ago.down),
      meters * seen.scale,
    ];
    // What comes into the picture from outside was not to be seen before.
    const isWalking = one.name.startsWith('somebody') && meters < WALKED;
    if (ago.scale > 0 && !isWalking) note(one.name, 'moves', Math.min(onTheHeap, inTheTown));
    note(one.name, 'falls', Math.abs(one.wreck - old.wreck) * one.height * seen.scale);
    if (one.lamps.some((light, i) => Math.abs(light - (old.lamps[i] ?? 0)) > 0.5))
      note(one.name, 'lamp', WINDOW * seen.scale);
  }
  for (const [key, old] of before)
    if (!now.has(key) && !old.isAtDoor && !old.isHidden)
      note(old.name, 'goes', old.height * was(old).scale);
}

/** Where nothing is to be seen from. */
const [FAR, NOWHERE] = [new Vector3(0, 60, 200), new Vector3()];
/** Distance of the eye from a window, in meters. */
const BEFORE_WINDOW = 4;

/** Seconds of the story at which the visitor stops the years, and for how long. */
const STOPS = [22, 48];
const STOP_SECONDS = 9;

/**
 * Every change from one picture to the next while the whole story of a colony is told. Twice, the
 * visitor stops the years for a while and lets them go on.
 */
export function filmYears(
  planet: Planet,
  state: ColonyState,
  follow: number | null = null,
  clock = 0.8,
): Jump[] {
  const facts = derivePlanet(planet.parameters);
  const world = buildWorld(planet, 120);
  const town = new NotingTown();
  const place = { planet, facts, world, terrain: terrainOf(world) };
  const colony = new ShownColony(place, town as unknown as Town, state);
  const telling = new Telling([state], chooseBeats(state));
  colony.follow(follow);
  const jumps: Jump[] = [];
  let before: readonly [ReadonlyMap<string, Thing>, Lens] | null = null;
  let told = 0;
  for (let at = 0; ; at += STEP_SECONDS) {
    const isPlaying = !STOPS.some((stop, i) => {
      const from = stop + i * STOP_SECONDS;
      return at >= from && at < from + STOP_SECONDS;
    });
    if (isPlaying) told += STEP_SECONDS;
    const day = telling.dayAt(told);
    colony.moveTo(day, clock, at, isPlaying);
    const house = follow === null ? null : colony.followedHouse;
    const row = house === null ? null : colony.rowOf(house);
    const isElsewhere = (row ?? undefined) !== colony.target?.placement;
    if (follow !== null) colony.target = row === null ? null : { placement: row, slot: 0 };
    colony.appear(follow !== null, {
      walked: at,
      seen: true,
      exact: false,
      playing: isPlaying,
      calm: false,
    });
    const stand = (follow === null ? colony.lookout() : beforeWindow(colony)) ?? {
      eye: FAR,
      target: NOWHERE,
    };
    const things = follow === null ? town.things() : town.room(row);
    if (!things) {
      before = null;
      if (day >= lastDayOf(state)) return jumps;
      continue;
    }
    const now = [things, lens(stand.eye, stand.target)] as const;
    // The eye takes its time to another house, and sees nothing of this one then.
    if (before && (follow === null || !isElsewhere))
      compare(before, now, (what, change, pixels) => {
        if (pixels > 0.5) jumps.push({ what, change, pixels, at, day });
      });
    before = now;
    if (day >= lastDayOf(state)) return jumps;
  }
}

/** An eye some meters in front of the window that the descent ends at. */
function beforeWindow({ target, plan }: ShownColony): { eye: Vector3; target: Vector3 } | null {
  if (!target) return null;
  const { x, y, z, heading, kind, variant } = plan.placements[target.placement]!;
  const { windows, lamps } = objectModel(kind, variant);
  const { center, heading: turned } = windows.find(({ room }) => room === lamps[0]!.room)!;
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const at = (ahead: number): Vector3 => {
    const right = center[0] + Math.sin(turned) * ahead;
    const front = center[2] + Math.cos(turned) * ahead;
    return new Vector3(x + cos * right + sin * front, y + center[1], z - sin * right + cos * front);
  };
  return { eye: at(BEFORE_WINDOW), target: at(0) };
}

/** The jumps above a size, gathered by what they are, the largest first, one line for each. */
export function worstOf(jumps: readonly Jump[], least: number): string[] {
  const groups = new Map<string, Jump[]>();
  for (const jump of jumps) {
    if (jump.pixels < least) continue;
    const key = `${jump.what} ${jump.change}`;
    groups.set(key, [...(groups.get(key) ?? []), jump]);
  }
  return [...groups]
    .map(([key, all]) => ({ key, all: all.toSorted((a, b) => b.pixels - a.pixels) }))
    .sort((a, b) => b.all[0]!.pixels - a.all[0]!.pixels)
    .map(({ key, all }) => {
      const [worst] = all;
      const middle = all[Math.floor(all.length / 2)]!;
      return `${key}: ${all.length} times, ${worst!.pixels.toFixed(0)} pixels at worst (second ${worst!.at.toFixed(1)}, year ${(worst!.day / DAYS_PER_YEAR).toFixed(1)}), ${middle.pixels.toFixed(0)} in the middle`;
    });
}
