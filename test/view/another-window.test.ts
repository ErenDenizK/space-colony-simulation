import { Vector3 } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { smoothstep } from '../../src/core/math.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import type { Flotilla } from '../../src/view/flotilla.ts';
import { MOST_TURNING } from '../../src/view/camera/turning.ts';
import { MAX_LAMPS, type ObjectModel } from '../../src/view/objects/model.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import type { TargetWindow } from '../../src/view/town.ts';
import type { Placement } from '../../src/view/settlement.ts';
import type { ShownColony } from '../../src/view/shown.ts';
import { seaScale, seaState } from '../../src/view/sea.ts';
import { QUALITIES } from '../../src/view/stage.ts';
import { arrivalClock, eveningClock } from '../../src/view/sky.ts';
import { ColonyView } from '../../src/view/view.ts';
import { buildWorld } from '../../src/view/world.ts';
import { Told } from './living.ts';

/** A town that nobody draws. It knows where its windows are, and counts how often it is laid out. */
class Plain extends Told {
  laid = 0;
  /** What stands in the room that the eye comes to. */
  room: readonly ObjectModel[] = [];

  override setSettlement(...told: Parameters<Told['setSettlement']>): void {
    this.laid += 1;
    super.setSettlement(...told);
  }
  override windowPosition(target?: TargetWindow): Vector3 {
    const { kind, variant, x, y, z, heading, scale } = this.placements[target!.placement]!;
    const { lamps, windows } = objectModel(kind, variant);
    const { center } = windows.find(({ room }) => room === lamps[target!.slot]!.room)!;
    return new Vector3(...center)
      .applyAxisAngle(new Vector3(0, 1, 0), heading)
      .multiplyScalar(scale)
      .add(new Vector3(x, y, z));
  }
  modelsAt(): readonly ObjectModel[] {
    return this.room;
  }
}

/** Something that takes every call and does nothing. */
const deaf = (known: object): object =>
  new Proxy(known, { get: (own, name) => (Reflect.get(own, name) as unknown) ?? (() => false) });

vi.mock('../../src/view/stage.ts', async (original) => ({
  ...(await original<object>()),
  Stage: class {
    constructor() {
      const eyes = { set: () => {}, advance: () => false };
      const own = { town: deaf(new Plain()), eyes, heaves: false, mayRain: false };
      return deaf(own);
    }
  },
}));

/** Pictures in a second, and for how many seconds a turn may take. */
const PICTURES = 30;
const LONGEST = 15;

/** What a visitor sees who asks for another window many times. */
interface Turn {
  house: number;
  /** The homes with a lit window that they had not been to yet in this round through the town. */
  unseen: readonly number[];
  seconds: number;
  /** The fastest that the look turned, in radians per second. */
  turning: number;
  /** The least height above the ground, in meters. */
  above: number;
  /** The seconds after the click at which the town was laid out anew. */
  laid: number[];
  /** The seconds until the eye had gone the first two centimeters. */
  answered: number;
  /** The most that the sea lifted or dropped the eye from one picture to the next, in meters. */
  heaved: number;
}

/**
 * With a `hill`, one of so many meters rises in the middle between two homes that are far apart, and
 * the visitor goes to and fro between these.
 */
function turnsOf(
  { planetId, years, day }: { planetId: string; years: number; day: number },
  count: number,
  hill = 0,
): Turn[] {
  const planet = findPreset(planetId);
  const { state } = runColony(createExperiment(planet, 3, {}, years));
  const view = new ColonyView({} as HTMLCanvasElement, QUALITIES.high);
  const world = buildWorld(planet, 60);
  view.setWorld(planet, world);
  view.setRun(state);
  view.furnished = true;
  view.position = 1;
  view.setMoment(day, 0.85);
  const swell = world.sea && seaState(world.sea, seaScale(world.sea), 0);
  let seconds = 0;
  const pass = (): { position: Vector3; look: Vector3; lift: number } => {
    view.advance(1 / PICTURES);
    seconds += 1 / PICTURES;
    const pose = view.pose(1.6)!;
    const { position, target } = pose;
    const flotilla = swell ? (town.flotilla as Flotilla) : null;
    flotilla?.ride({ state: swell!, seconds });
    const lift = flotilla ? flotilla.aboard(pose).y - position.y : 0;
    return { position: position.clone(), look: target.clone().sub(position).normalize(), lift };
  };
  const { colonies, visited } = view as unknown as {
    colonies: readonly ShownColony[];
    visited: Set<number>;
  };
  const [colony] = colonies;
  const town = colony!.town as unknown as Plain;
  let { look: before, lift: lifted, position: last } = pass();
  for (let i = 0; i < 10 * PICTURES; i += 1)
    ({ look: before, lift: lifted, position: last } = pass());
  const homes = colony!.plan.placements.filter(({ kind, structure }) => {
    return kind === 'house' && colony!.hasNew(new Set(), (house) => house === structure);
  });
  const far = (one: Placement, other: Placement): number =>
    Math.hypot(one.x - other.x, one.z - other.z);
  const [first] = homes;
  const farthest = homes.reduce((best, one) => (far(one, first!) > far(best, first!) ? one : best));
  if (hill > 0) {
    const [x, z] = [(first!.x + farthest.x) / 2, (first!.z + farthest.z) / 2];
    const { floorAt } = colony!;
    vi.spyOn(colony!, 'floorAt').mockImplementation(
      (atX, atZ) =>
        floorAt.call(colony, atX, atZ) +
        hill * smoothstep(far(first!, farthest) / 3, 0, Math.hypot(atX - x, atZ - z)),
    );
  }
  const lit = (): number[] =>
    colony!.plan.placements.flatMap(({ structure }) =>
      structure !== null && colony!.hasNew(new Set(), (house) => house === structure)
        ? [structure]
        : [],
    );
  const seen = new Set<number>();
  return Array.from({ length: count }, () => {
    seen.add(colony!.house!);
    let unseen = lit().filter((house) => !seen.has(house));
    if (unseen.length === 0) {
      // Whoever has seen every home starts over.
      seen.clear();
      seen.add(colony!.house!);
      unseen = lit().filter((house) => !seen.has(house));
    }
    if (hill > 0) {
      for (const { structure } of homes) visited.add(structure!);
      visited.delete((colony!.house === first!.structure ? farthest : first!).structure!);
    }
    view.retarget(true);
    const turn = {
      seconds: 0,
      turning: 0,
      above: Infinity,
      laid: [] as number[],
      heaved: 0,
      answered: 0,
    };
    const from = last;
    do {
      const { laid } = town;
      const { position, look, lift } = pass();
      if (town.laid > laid) turn.laid.push(turn.seconds);
      turn.turning = Math.max(turn.turning, look.angleTo(before) * PICTURES);
      turn.above = Math.min(turn.above, position.y - colony!.floorAt(position.x, position.z));
      turn.seconds += 1 / PICTURES;
      turn.heaved = Math.max(turn.heaved, Math.abs(lift - lifted));
      if (turn.answered === 0 && position.distanceTo(from) > 0.02) turn.answered = turn.seconds;
      [before, lifted, last] = [look, lift, position];
    } while (view.isTurning && turn.seconds < LONGEST);
    return { ...turn, unseen, house: colony!.house! };
  });
}

/** What the tests know about the inside of a town. */
interface Inside {
  rooms: { rooms: Map<number, { key: string; people: readonly { key: string; house: number }[] }> };
  households(): { house: number }[];
  traffic: { people: ReadonlySet<number> };
  staysNow: readonly { person: number; house: number; from: number; to: number }[];
  lights: Float32Array;
}

/** What a visitor sees behind the window that they leave. */
interface Left {
  /** Just before they ask for another window. */
  before: string;
  /** In every picture of the turn, although everybody there goes out meanwhile. */
  during: Set<string>;
  /** Some seconds after the turn. */
  after: string;
  /** The darkest that the lamp has been since it was lit on the way down. */
  darkest: number;
  /** Those who are in a room and outside at once, before the turn. */
  twice: string[];
}

/**
 * Leaves a window. The visitor comes down from orbit to a home of which somebody was outside when they
 * arrived, and looks into it for some `seconds`. The hour stands still from then on.
 */
function roomLeft({ planetId, years }: { planetId: string; years: number }, seconds: number): Left {
  const planet = findPreset(planetId);
  const facts = derivePlanet(planet.parameters);
  const { state } = runColony(createExperiment(planet, 3, {}, years + 10));
  const day = years * DAYS_PER_YEAR;
  const view = new ColonyView({} as HTMLCanvasElement, QUALITIES.high);
  view.setWorld(planet, buildWorld(planet, 60));
  view.setRun(state);
  // They arrive in the afternoon, and it is evening when they press the key.
  view.setMoment(day, arrivalClock(planet.parameters, facts, 0.34));
  for (let i = 0; i < 15 * PICTURES; i += 1) {
    if (i === 4 * PICTURES) view.setMoment(day, eveningClock(planet.parameters, facts, -0.1));
    view.advance(1 / PICTURES);
  }
  const { colonies, visited } = view as unknown as {
    colonies: readonly [ShownColony];
    visited: Set<number>;
  };
  const [colony] = colonies;
  const inside = colony as unknown as Inside;
  const { people } = inside.traffic;
  const { house } = inside.staysNow.find(
    (stay) =>
      stay.from <= day &&
      day < stay.to &&
      people.has(stay.person) &&
      colony.hasNew(new Set(), (one) => one === stay.house),
  )!;
  for (const { structure } of colony.plan.placements)
    if (structure !== null && structure !== house) visited.add(structure);
  view.furnished = true;
  view.retarget();
  expect(colony.house).toBe(house);
  const lamp = (): number => inside.lights[colony.rowOf(house)! * MAX_LAMPS]!;
  let [wasLit, darkest] = [false, 1];
  const begun = view.position;
  for (let i = 0; i < seconds * PICTURES; i += 1) {
    view.position = Math.min(1, begun + ((1 - begun) * i) / (16 * PICTURES));
    view.advance(1 / PICTURES);
    wasLit ||= lamp() > 0.99;
    if (wasLit) darkest = Math.min(darkest, lamp());
  }
  const shown = (): string =>
    `${inside.rooms.rooms.get(house)?.key} with a lamp of ${lamp().toFixed(2)}`;
  const before = shown();
  // A guest is out of their own house, and rightly in the room of somebody else.
  const homeOf = (id: number): number | undefined =>
    inside.staysNow.find(({ person, from, to }) => person === id && from <= day && day < to)?.house;
  const twice = [...inside.rooms.rooms.values()]
    .flatMap(({ people }) => people)
    .filter(({ key, house: room }) => {
      const id = Number(key.replace('person ', ''));
      return inside.traffic.people.has(id) && homeOf(id) === room;
    })
    .map(({ key }) => key);
  const during = new Set<string>();
  visited.clear();
  visited.add(house);
  view.retarget(true);
  const { households } = inside;
  vi.spyOn(inside, 'households').mockImplementation(() =>
    households.call(inside).filter((one) => one.house !== house),
  );
  view.setMoment(day, eveningClock(planet.parameters, facts, -0.1));
  do {
    view.advance(1 / PICTURES);
    during.add(shown());
  } while (view.isTurning);
  for (let i = 0; i < 5 * PICTURES; i += 1) view.advance(1 / PICTURES);
  return { before, during, after: shown(), darkest, twice };
}

/** How long a turn takes to a window whose room is there, or never comes. */
function secondsTo(isThere: boolean): number {
  const planet = findPreset('undine');
  const { state } = runColony(createExperiment(planet, 3, {}, 20));
  const view = new ColonyView({} as HTMLCanvasElement, QUALITIES.high);
  view.setWorld(planet, buildWorld(planet, 60));
  view.setRun(state);
  view.furnished = true;
  view.position = 1;
  view.setMoment(20 * DAYS_PER_YEAR, 0.85);
  const { colonies } = view as unknown as { colonies: readonly [ShownColony] };
  const nothing = { levels: [{ error: 0.001, mesh: null, request: () => {} }] };
  if (!isThere) (colonies[0].town as unknown as Plain).room = [nothing as unknown as ObjectModel];
  view.retarget(true);
  let seconds = 0;
  for (; view.isTurning && seconds < 30; seconds += 1 / PICTURES) {
    view.advance(1 / PICTURES);
    view.pose(1.6);
  }
  return seconds;
}

describe('a room that is not there yet', () => {
  it('lets the eye come slowly, but not wait forever', () => {
    const late = secondsTo(false) - secondsTo(true);
    expect(late).toBeGreaterThan(3);
    expect(late).toBeLessThan(7);
  }, 120_000);
});

describe('the room that the eye leaves', () => {
  let left: Left;

  beforeAll(() => {
    left = roomLeft({ planetId: 'mars', years: 90 }, 32);
  }, 240_000);

  it('holds everybody from the beginning, and nobody who is outside', () => {
    // In orbit, nobody plans anew who is outside. Somebody who has come home since was missing.
    expect(left.before).toContain('person');
    expect(left.darkest).toBeGreaterThan(0.99);
    // Neighbors who go out as the eye comes down once stayed behind their window as well.
    expect(left.twice).toEqual([]);
  });

  it('stays the same one until nobody can look in', () => {
    expect([...left.during]).toEqual([left.before]);
  });

  it('changes like all others once the eye has come to the next window', () => {
    // Each person has their own lamp, from 0.72 to 1.12.
    expect(left.after).toMatch(/^ with a lamp of (0\.[7-9]|1)/);
  });
});

describe('a turn to another window', () => {
  let [streets, hill]: Turn[][] = [];

  beforeAll(() => {
    // Here every home stands behind another one, and many face nearly the same way.
    streets = turnsOf({ planetId: 'undine', years: 60, day: 21_800 }, 12);
    // And here a hill like that of the lookout stands between two homes.
    hill = turnsOf({ planetId: 'mars', years: 40, day: 14_600 }, 4, 25);
  }, 240_000);

  it('always leads to a home that the visitor has not seen, while there is one', () => {
    // How many windows are lit depends on who is out, so the first round tells how long it is.
    expect(streets![0]!.unseen.length).toBeGreaterThan(7);
    for (const { house, unseen } of streets!) expect(unseen).toContain(house);
    streets!.forEach(({ house }, i) => expect(house).not.toBe(streets![i - 1]?.house));
  });

  it('never whips the picture around, and comes to its end', () => {
    for (const { turning, seconds } of [...streets!, ...hill!]) {
      expect(turning).toBeLessThan(1.1 * MOST_TURNING);
      expect(seconds).toBeLessThan(LONGEST);
    }
  });

  it('rides softly from one raft to the next', () => {
    const most = Math.max(...streets!.map(({ heaved }) => heaved));
    expect(most).toBeGreaterThan(0);
    // At every edge of a raft the eye once jumped by up to four meters.
    expect(most).toBeLessThan(0.08);
  });

  it('answers the key at once, though softly', () => {
    for (const { answered } of [...streets!, ...hill!]) {
      expect(answered).toBeGreaterThan(0.1);
      expect(answered).toBeLessThan(0.25);
    }
  });

  it('leads over the ground, and over the hill', () => {
    expect(new Set(hill!.map(({ house }) => house)).size).toBe(2);
    for (const { above } of [...streets!, ...hill!]) expect(above).toBeGreaterThan(0.2);
  });

  it('lays out no town while the eye flies', () => {
    // Lamps go out and people change places right after the click, before the eye has left.
    for (const { laid } of [...streets!, ...hill!])
      for (const seconds of laid) expect(seconds).toBeLessThan(1);
  });
});
