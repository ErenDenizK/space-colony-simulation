/** Children who play near the school: who, where, and that they run about and go home. */

import { describe, expect, it } from 'vitest';
import { answerTo } from '../../src/app/answers.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { stonesOf } from '../../src/core/colony/stones.ts';
import { quarrelOf } from '../../src/core/colony/ties.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { passageOf } from '../../src/view/doors.ts';
import { ErrandRecord, type Errand } from '../../src/view/errands.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { Places } from '../../src/view/places.ts';
import { playingOf, type Playing } from '../../src/view/play.ts';
import { planSettlement } from '../../src/view/settlement.ts';
import { bondsOn } from '../../src/view/stance.ts';
import { Traffic, type Outsider } from '../../src/view/traffic.ts';
import { statusAt } from '../../src/view/windows.ts';

const YEAR = 365;
const flat = (): number => 0;
const { state } = runColony(createExperiment(PRESETS[0]!, 2, {}, 45));
const stones = stonesOf(state);
const plan = planSettlement(state.structures, () => ({ y: 0, steep: false }), 'lanes', 0, 'mars', {
  ...{ glow: null, giant: null, scale: 1 },
  stones: stones.map(({ day }) => ({ day, size: 1 })),
});
const places = new Places(plan, stones, flat);
const record = new ErrandRecord(state, stones);
const playingOn = playingOf(state);
const days = Array.from({ length: 40 }, (_, i) => Math.round((i + 4.4) * YEAR));
const ageOn = (id: number, day: number): number => (day - state.people[id]!.bornDay) / YEAR;
const playAt = (day: number, clock: number | null, outdoors = 1): Errand[] =>
  record.on(day, clock, outdoors).errands.filter(({ kind }) => kind === 'play');

describe('children who play', () => {
  it('are two to five friends or siblings of 6 to 13 who all speak', () => {
    let groups = 0;
    for (const day of days) {
      const all = playingOn(day).flatMap(({ members }) => members);
      expect(new Set(all).size).toBe(all.length);
      for (const { members, school } of playingOn(day)) {
        groups += 1;
        expect(members.length).toBeGreaterThanOrEqual(2);
        expect(members.length).toBeLessThanOrEqual(5);
        expect(state.structures[school]!.kind).toBe('school');
        expect(statusAt(state.structures[school]!, day)).toBe('working');
        const knows = (one: number, other: number): boolean => {
          const [a, b] = [state.people[one]!, state.people[other]!];
          const areSiblings = !!a.parents?.some((id) => b.parents?.includes(id));
          const areFriends = a.friends.some((number) => {
            const { from, until, ...pair } = state.ties.friendships[number]!;
            const isNow = from <= day && (until === null || until > day);
            return isNow && [pair.a, pair.b].includes(other);
          });
          return areSiblings || areFriends;
        };
        for (const id of members) {
          expect(ageOn(id, day)).toBeGreaterThanOrEqual(6);
          expect(ageOn(id, day)).toBeLessThan(14);
          const others = members.filter((one) => one !== id);
          expect(others.some((other) => knows(id, other))).toBe(true);
          for (const other of others) expect(quarrelOf(state, id, other, day)).toBeNull();
        }
      }
    }
    expect(groups).toBeGreaterThan(20);
  });

  it('do so after school and before dark, and not in a storm', () => {
    let some = 0;
    for (const day of days) {
      for (const clock of [0.33, 0.6, 0.735, 0.77, 0.9]) expect(playAt(day, clock)).toEqual([]);
      expect(playAt(day, 0.68, 0.6)).toEqual([]);
      if (playAt(day, 0.68).length > 1) some += 1;
      // Until they come out of the school, nobody sees them on the way home from it.
      const [now, before] = [playAt(day, 0.65), record.on(day, 0.6).errands];
      const out = new Set(before.flatMap(({ people }) => people));
      for (const { people, comers } of now) {
        expect(comers).toContain(people[0]);
        expect(out.has(people[0]!)).toBe(false);
      }
    }
    expect(some).toBeGreaterThan(15);
  });

  it('never play alone, and know who has gone home', () => {
    let fewer = 0;
    for (const day of days)
      for (let clock = 0.7; clock < 0.735; clock += 0.0005) {
        const groups = new Map<string, Errand[]>();
        for (const errand of playAt(day, clock)) {
          const { key } = (errand.to as { play: Playing }).play;
          groups.set(key, [...(groups.get(key) ?? []), errand]);
        }
        for (const errands of groups.values()) {
          const out = errands.flatMap(({ people }) => people);
          expect(out.length, `day ${day} at ${clock.toFixed(4)}`).toBeGreaterThanOrEqual(2);
          for (const { comers, to } of errands) {
            expect(comers).toEqual(out);
            if (out.length < (to as { play: Playing }).play.members.length) fewer += 1;
          }
        }
      }
    expect(fewer).toBeGreaterThan(0);
  });

  it('do not where there is no ground for it', () => {
    const day = days.find((one) => playAt(one, 0.68).length > 1)!;
    const { errands, playing } = record.on(day, 0.68, 1, new Set(), undefined, {
      hasGround: () => false,
    });
    expect(errands.some(({ kind }) => kind === 'play')).toBe(false);
    expect(playing).toEqual([]);
  });

  it('say with whom', () => {
    const day = days.find((one) => playAt(one, 0.68).length > 1)!;
    const [errand] = playAt(day, 0.68) as [Errand];
    const [person] = errand.people as [number];
    const { text } = answerTo(state, { kind: 'walker', person, errand, homeward: false }, day)!;
    for (const id of errand.comers!) expect(text).toContain(state.people[id]!.name.split(' ')[0]);
    expect(text).toContain('near the school');
  });
});

describe('a game', () => {
  const PICTURE = 0.1;
  const day = days.find((one) => playAt(one, 0.68).length >= 3)!;
  const crowd = () => {
    const traffic = new Traffic(plan, places, flat, () => 1.1);
    const planAt = (clock: number, seconds: number, anew = false): void => {
      const outings = record.on(day, clock);
      const errands = outings.errands.filter(({ kind }) => kind === 'play');
      traffic.plan(
        {
          outings: { ...outings, errands },
          ...{ seconds, anew, fast: false, near: { x: 0, z: 0 }, bondOf: bondsOn(state, day) },
          stands: (row) => {
            const { structure } = plan.placements[row]!;
            return structure === null || statusAt(state.structures[structure]!, day) === 'working';
          },
        },
        (id) => ({ ageYears: ageOn(id, day), height: 0.75, shade: 0.5 }),
      );
    };
    const look = (seconds: number): Outsider[] =>
      traffic.at(seconds).filter(({ kind }) => kind === 'walker');
    return { traffic, planAt, look };
  };

  it('has ground that is free of walls, near the school', () => {
    const { planAt, look } = crowd();
    planAt(0.68, 0, true);
    const out = look(0.1);
    expect(out.length).toBe(playAt(day, 0.68).length);
    for (const { x, z, errand } of out) {
      const { play } = errand!.to as { play: Playing };
      const school = plan.placements.find(({ structure }) => structure === play.school)!;
      expect(Math.hypot(x - school.x, z - school.z)).toBeLessThan(50);
      for (const { kind, variant, scale, ...thing } of plan.placements) {
        if (thing.until !== undefined && thing.until <= day) continue;
        const { width, depth } = objectModel(kind, variant);
        const [sin, cos] = [Math.sin(thing.heading), Math.cos(thing.heading)];
        const [dx, dz] = [x - thing.x, z - thing.z];
        const right = Math.abs(cos * dx - sin * dz) - (width / 2) * scale;
        const ahead = Math.abs(sin * dx + cos * dz) - (depth / 2) * scale;
        expect(Math.max(right, ahead), `${kind}`).toBeGreaterThan(0.5);
      }
    }
  });

  it('stays on its ground when another one is over', () => {
    let after = 0;
    for (const one of days) {
      const grounds = new Map<string, string>();
      const { homes } = record.on(one, 0.68);
      for (let clock = 0.65; clock < 0.735; clock += 0.001) {
        const { errands, circles, playing } = record.on(one, clock);
        const games = errands.filter(({ kind }) => kind === 'play');
        places.gather(circles!, homes, bondsOn(state, one), playing);
        const keys = new Set<string>();
        for (const { people, to } of games) {
          const place = places.of(to, people[0]!);
          if (!place) continue;
          const { key } = (to as { play: Playing }).play;
          keys.add(key);
          const [, middle] = place.key.split(' at ') as [string, string];
          expect(middle, `${key} on day ${one}`).toBe(grounds.get(key) ?? middle);
          grounds.set(key, middle);
        }
        if (keys.size > 0 && keys.size < grounds.size) after += 1;
      }
    }
    // Some go on while another group is at home already.
    expect(after).toBeGreaterThan(0);
  });

  it('is a run from spot to spot with short stops, each at another moment', () => {
    const { planAt, look } = crowd();
    planAt(0.68, 0, true);
    let last = new Map(look(0).map((one) => [one.person, one]));
    const [stops, moves] = [new Map<number, number>(), new Map<number, number>()];
    let [fastest, closest, allStand] = [0, Infinity, 0];
    const COUNT = 1200;
    for (let i = 1; i <= COUNT; i += 1) {
      const seconds = i * PICTURE;
      if (i % 20 === 0) planAt(0.68, seconds);
      const out = look(seconds);
      expect(out).toHaveLength(last.size);
      let standing = 0;
      for (const one of out) {
        const before = last.get(one.person)!;
        const speed = Math.hypot(one.x - before.x, one.z - before.z) / PICTURE;
        fastest = Math.max(fastest, speed);
        const which = speed < 0.1 ? stops : moves;
        if (speed < 0.1) standing += 1;
        which.set(one.person, (which.get(one.person) ?? 0) + 1);
        for (const other of out)
          if (other !== one)
            closest = Math.min(closest, Math.hypot(one.x - other.x, one.z - other.z));
      }
      if (standing === out.length) allStand += 1;
      last = new Map(out.map((one) => [one.person, one]));
    }
    for (const person of last.keys()) {
      expect(moves.get(person)! / COUNT, `${person}`).toBeGreaterThan(0.3);
      expect(stops.get(person)! / COUNT, `${person}`).toBeGreaterThan(0.1);
    }
    // Faster than they walk, and nobody jumps.
    expect(fastest).toBeGreaterThan(1.3);
    expect(fastest).toBeLessThan(2.6);
    expect(closest).toBeGreaterThan(0.35);
    expect(allStand / COUNT).toBeLessThan(0.35);
  });

  it('begins at the door of the school and ends behind the doors at home', () => {
    const { traffic, planAt, look } = crowd();
    const fromDoor = ({ x, z }: Outsider, structure: number): number => {
      const row = plan.placements.findIndex((one) => one.structure === structure);
      const { points } = passageOf(plan.placements[row]!, row, flat)!;
      return Math.min(...points.map(([a, , b]) => Math.hypot(a - x, b - z)));
    };
    planAt(0.62, 0);
    expect(look(0.1)).toEqual([]);
    const errands = new Map(playAt(day, 0.66).map((one) => [one.people[0]!, one]));
    let last = new Map<number, Outsider>();
    for (let i = 2; i < 6000; i += 1) {
      const seconds = i * PICTURE;
      if (i % 20 === 0) planAt(seconds < 200 ? 0.66 : 0.74, seconds);
      const now = new Map(look(seconds).map((one) => [one.person, one]));
      for (const [person, one] of now) {
        if (last.has(person)) {
          const before = last.get(person)!;
          expect(Math.hypot(one.x - before.x, one.z - before.z)).toBeLessThan(0.3);
          continue;
        }
        const { home, leaves } = errands.get(person)!;
        expect(fromDoor(one, leaves ?? home)).toBeLessThan(2);
      }
      for (const [person, one] of last)
        if (!now.has(person)) expect(fromDoor(one, errands.get(person)!.home)).toBeLessThan(2);
      if (i === 1990) expect(now.size).toBe(errands.size);
      last = now;
    }
    expect(last.size).toBe(0);
    expect(traffic.whereabouts(600).away.size).toBe(0);
    expect([...errands.values()].some(({ leaves }) => leaves !== undefined)).toBe(true);
  });
});
