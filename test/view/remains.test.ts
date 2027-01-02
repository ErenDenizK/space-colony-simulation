import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { cardOf, thingOf } from '../../src/app/play/things.ts';
import { aboutRemain, nameOfRemain } from '../../src/app/play/remain-words.ts';
import { runColony, runColonyUntil } from '../../src/core/colony/engine.ts';
import { YOURS } from '../../src/core/colony/events.ts';
import type { ColonyState } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { passageOf } from '../../src/view/doors.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { allArrived, setReader } from '../../src/view/objects/library.ts';
import { remainKind } from '../../src/view/objects/remains.ts';
import { Reading, type Grounds } from '../../src/view/reading.ts';
import { toldBy } from '../../src/view/remains.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { waysOf } from '../../src/view/ways.ts';
import { atOnce } from '../../src/view/work.ts';
import { buildWorld, terrainOf } from '../../src/view/world.ts';
import { makeObjects } from '../../tools/objects/make.ts';
import { storedTown } from './stored.ts';

/** What the log has to say about each kind. */
const LINES = {
  quake: ['quake'],
  hunger: ['shortage'],
  illness: ['outbreak'],
  flare: ['flare'],
  fire: ['fire'],
  storm: ['storm'],
  emptied: ['death'],
  council: ['unrest'],
  death: ['death'],
  'burned-stores': ['intervention'],
} as const;

const { files } = await makeObjects();
setReader(async (file) => Uint8Array.from(await readFile(files.get(file)!)).buffer);
const flat: Grounds = { lift: () => 0, floor: () => 0 };
function townOf(preset: string, state: ColonyState): { placements: Placement[]; reading: Reading } {
  const planet = findPreset(preset);
  const world = buildWorld(planet, 120);
  const place = {
    ...{ planet, facts: derivePlanet(planet.parameters), world, terrain: terrainOf(world) },
  };
  const reading = atOnce(Reading.of(place, state, false, flat));
  return { placements: reading.plan.placements, reading };
}
const mars = storedTown('mars', 3, 60);
const { placements, reading } = townOf('mars', mars);
await allArrived();
const things = placements.filter(({ kind }) => kind === 'remains');

describe('what a town has lived through', () => {
  it('is only what its log tells, and not before its day', () => {
    for (const state of [
      mars,
      storedTown('undine', 1, 60),
      storedTown('starless', 5, 60),
      storedTown('trappist-1e', 3, 100),
    ]) {
      const told = toldBy(state);
      expect(told.length).toBeGreaterThan(2);
      for (const { kind, event, from, until, at } of told) {
        const line = state.log[event]!;
        expect(LINES[kind], line.text).toContain(line.kind);
        expect(from).toBeGreaterThan(line.day);
        expect(until).toBeGreaterThan(from);
        for (const id of at) expect(state.structures[id]!.builtDay).toBeLessThanOrEqual(line.day);
      }
    }
  });

  it('tells one hunger once, however often the log comes back to it', () => {
    const state = storedTown('undine', 1, 60);
    const opened = state.log.filter((one) => one.kind === 'shortage' && one.shortage === 'food');
    const hungers = toldBy(state).filter(({ kind }) => kind === 'hunger');
    for (const { event } of hungers) {
      const { day } = state.log[event]!;
      const before = opened.findLast((one) => one.day < day);
      if (!before) continue;
      const ended = state.log.some(
        (one) =>
          one.kind === 'shortage-ended' &&
          one.shortage === 'food' &&
          one.day >= before.day &&
          one.day <= day,
      );
      expect(ended, `${day}`).toBe(true);
    }
  });

  it('sets out as many chairs as people died in an empty house, and nobody lives there', () => {
    const states = [12, 16].map(
      (number) => runColony(createExperiment(generatePlanet(number), 1, {}, 60)).state,
    );
    let found = 0;
    for (const state of states)
      for (const { at, who, from, kind, until } of toldBy(state)) {
        if (kind !== 'emptied') continue;
        found += 1;
        const gone = state.people.filter(
          ({ end, homes }) => end?.kind === 'died' && homes.at(-1)?.house === at[0],
        );
        expect(who!.grown + who!.small).toBeGreaterThan(0);
        expect(who!.grown + who!.small).toBeLessThanOrEqual(gone.length);
        const day = Math.min(from, until);
        for (const { end, homes, arrivedDay } of state.people) {
          const isHere = arrivedDay <= day && (!end || end.day > day);
          const home = homes.findLast((one) => one.day <= day)?.house;
          expect(isHere && home === at[0]).toBe(false);
        }
      }
    expect(found).toBeGreaterThan(0);
  });

  it('says that it was you, if it was', () => {
    const planet = findPreset('mars');
    const experiment = createExperiment(planet, 3, {}, 20);
    const state = runColony({
      ...experiment,
      interventions: [{ day: 4000, kind: 'burn-stores' }],
    }).state;
    const [burned] = toldBy(state).filter(({ kind }) => kind === 'burned-stores');
    const thing = { kind: 'remain', event: burned!.event, of: 'burned-stores' } as const;
    expect(aboutRemain(thing, state)).toContain(YOURS);
    expect(aboutRemain(thing, state)).toContain('A fire burns the stores');
    expect(nameOfRemain(thing, state, 3000)).toBeNull();
    expect(nameOfRemain(thing, state, 5000)!.state).toBe('Year 10');
  });
});

describe('the things in the street', () => {
  /** The corners of a thing on the ground. */
  const cornersOf = ({ kind, variant, x, z, heading }: Placement): [number, number][] => {
    const { width, depth } = objectModel(kind, variant);
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    return [-0.5, 0, 0.5].flatMap((i) =>
      [-0.5, 0, 0.5].map((k): [number, number] => {
        const [r, a] = [i * width, k * depth];
        return [x + cos * r + sin * a, z - sin * r + cos * a];
      }),
    );
  };

  it('stand beside a building, and each tells another line', () => {
    expect(things.length).toBeGreaterThan(5);
    expect(new Set(things.map(({ tells }) => tells)).size).toBe(things.length);
    for (const { tells, variant, from } of things) {
      expect(LINES[remainKind(variant)]).toContain(mars.log[tells!]!.kind);
      expect(from).toBeGreaterThan(mars.log[tells!]!.day);
    }
  });

  it('say their line of the log when somebody touches them', () => {
    const facts = derivePlanet(findPreset('mars').parameters);
    for (const { tells, variant, from } of things) {
      const line = mars.log[tells!]!;
      const thing = thingOf({ kind: 'remain', event: tells!, of: remainKind(variant) });
      const card = cardOf(thing, mars, facts, from!)!;
      expect(card.text).toBe(line.text);
      expect(card.state).toBe(`Year ${Math.floor(line.day / 365)}`);
      expect(cardOf(thing, mars, facts, line.day - 1)).toBeNull();
    }
  });

  it('leave every way and every door free', () => {
    const ways = waysOf(placements, reading.plan.paths);
    for (const thing of things) {
      const corners = cornersOf(thing);
      let least = Infinity;
      for (const { points } of ways)
        points.slice(1).forEach(([bx, bz], i) => {
          const [ax, az] = points[i]!;
          const long = (bx - ax) ** 2 + (bz - az) ** 2 || 1;
          for (const [x, z] of corners) {
            const share = Math.max(
              0,
              Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / long),
            );
            const away = Math.hypot(ax + share * (bx - ax) - x, az + share * (bz - az) - z);
            least = Math.min(least, away);
          }
        });
      expect(least, `${remainKind(thing.variant)} ${thing.tells}`).toBeGreaterThan(0.5);
      least = Infinity;
      placements.forEach((p, row) => {
        if (p.structure === null || Math.hypot(p.x - thing.x, p.z - thing.z) > 20) return;
        const passage = passageOf(p, row, () => 0);
        if (!passage) return;
        const [x, , z] = passage.points[1]!;
        for (const [cx, cz] of corners) least = Math.min(least, Math.hypot(cx - x, cz - z));
      });
      expect(least, `door ${remainKind(thing.variant)} ${thing.tells}`).toBeGreaterThan(0.6);
    }
  });

  it('leave the view out of every window of their house free', () => {
    for (const thing of things)
      for (const { kind, variant, x, z, heading, structure, scale } of placements) {
        if (structure === null || Math.hypot(x - thing.x, z - thing.z) > 12) continue;
        const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
        for (const pane of objectModel(kind, variant).windows) {
          // One step out of the middle of the glass.
          const [r, a] = [
            pane.center[0] + 2 * Math.sin(pane.heading),
            pane.center[2] + 2 * Math.cos(pane.heading),
          ];
          const at = [
            x + (cos * r + sin * a) * scale - thing.x,
            z + (cos * a - sin * r) * scale - thing.z,
          ] as const;
          const [s, c] = [Math.sin(thing.heading), Math.cos(thing.heading)];
          const { width, depth } = objectModel('remains', thing.variant);
          const isInside =
            Math.abs(c * at[0] - s * at[1]) < width / 2 &&
            Math.abs(s * at[0] + c * at[1]) < depth / 2;
          expect(isInside, `${remainKind(thing.variant)} before a window`).toBe(false);
        }
      }
  });

  it('stay where they are while a town lives on', () => {
    const planet = findPreset('mars');
    const world = buildWorld(planet, 120);
    const place = {
      ...{ planet, facts: derivePlanet(planet.parameters), world, terrain: terrainOf(world) },
    };
    const experiment = createExperiment(planet, 3, {}, 60);
    let earlier: Reading | null = null;
    let compared = 0;
    for (const day of [7500, 7600, 7800, 8200]) {
      const { state } = runColonyUntil(experiment, day);
      const now: Reading = atOnce(
        Reading.of(
          place,
          state,
          true,
          flat,
          earlier ? { reading: earlier, isThere: () => true } : undefined,
        ),
      );
      const spots = new Map(
        now.plan.placements.flatMap((p) =>
          p.kind === 'remains' ? [[`${p.variant} ${p.tells}`, `${p.x} ${p.z}`] as const] : [],
        ),
      );
      for (const p of earlier?.plan.placements ?? []) {
        if (p.kind !== 'remains' || (p.until ?? Infinity) <= state.clock.day) continue;
        compared += 1;
        expect(spots.get(`${p.variant} ${p.tells}`), `${remainKind(p.variant)} ${p.tells}`).toBe(
          `${p.x} ${p.z}`,
        );
      }
      earlier = now;
    }
    expect(compared).toBeGreaterThan(5);
  });
});
