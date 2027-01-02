import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { ColonyState } from '../../src/core/colony/types.ts';
import {
  FOUNDING_REHEARSAL,
  FOUNDING_TRIAL,
  SharedLife,
  sharedExperiment,
  TRIAL,
  withWorkUnderWay,
} from '../../src/core/shared.ts';
import { loadOn, sleepersOn, unloadedBy } from '../../src/view/aboard.ts';
import { passageOf } from '../../src/view/doors.ts';
import { Hearing } from '../../src/view/heard.ts';
import { NeglectRecord } from '../../src/view/neglect.ts';
import { MAX_LAMPS } from '../../src/view/objects/model.ts';
import { LOADS, PANEL, PANELS_IN_STACK, piecesOn } from '../../src/view/objects/plots.ts';
import { touchdownsOf } from '../../src/view/pad.ts';
import { Reading, type Place } from '../../src/view/reading.ts';
import { atOnce } from '../../src/view/work.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { apart, awayFromBox, gapBetween, type Box } from '../../src/view/survey/plane.ts';
import { panelsAt, panelsInYard, racksInYard, stacked } from '../../src/view/survey/panels.ts';
import { lotsOf, type Survey } from '../../src/view/survey/survey.ts';
import { Living, placeOn, Watcher } from './living.ts';

const survey = JSON.parse(readFileSync('shared/founding-trial.json', 'utf8')) as Survey;
const planet = sharedExperiment(FOUNDING_TRIAL).planet;
let place: Place;
/** Finished towns take half a minute, and longer on a computer that others use as well. */
const SLOW = 240_000;
beforeAll(() => {
  place = { ...placeOn(planet), survey };
}, SLOW);

const flat = { lift: () => 0, floor: () => 0 };
const read = (state: ColonyState, at: Place = place, earlier?: Reading): Reading =>
  atOnce(Reading.of(at, state, true, flat, earlier && { reading: earlier, isThere: () => false }));
/** The state that the page shows on a day, in a rehearsal of the trial. */
const life = new SharedLife(FOUNDING_REHEARSAL);
const stateOn = (day: number): ColonyState => structuredClone(withWorkUnderWay(life.on(day)));
const evening = 0.8;
/** The town on some day, in the evening, as the small window shows it. */
function townOn(day: number, state = stateOn(day)): Living {
  const living = new Living(place, state, day, 1 / 86_400);
  living.skipTo(evening);
  living.watch(0.2);
  return living;
}
const rowsOf = ({ told }: Living, kind: string): { p: Placement; row: number }[] =>
  told.placements.flatMap((p, row) => (p.kind === kind ? [{ p, row }] : []));
const lampsOf = ({ told }: Living, row: number): number[] => [
  ...told.lights.slice(row * MAX_LAMPS, (row + 1) * MAX_LAMPS),
];

describe('a town that people build on its survey', () => {
  it('begins with the ship on its place, and nothing on the pad', () => {
    const { plan } = read(stateOn(0)).layout;
    const [hull] = plan.placements.filter(({ kind }) => kind === 'home-ship');
    expect(apart([hull!.x, hull!.z], [survey.ship.x, survey.ship.z])).toBeLessThan(0.01);
    expect(hull!.heading).toBe(survey.ship.heading);
    const kinds = new Set(plan.placements.map(({ kind }) => kind));
    for (const kind of ['landing-ship', 'landing-pad'] as const) expect(kinds).not.toContain(kind);
    expect(touchdownsOf(stateOn(0))).toEqual([]);
    // In a town that stood finished, the first ship still comes down on the pad.
    const finished = new SharedLife(TRIAL).on(0).state;
    expect(touchdownsOf(finished)).toEqual([0]);
    expect(finished.ship).toBeNull();
  });

  it('puts every building and every site on its own lot, and stakes out what comes next', () => {
    for (const day of [0, 40, 460, 1_500]) {
      const state = stateOn(day);
      const { plan } = read(state).layout;
      const staked = plan.placements.filter(({ kind }) => kind === 'stakes');
      expect(staked).toHaveLength(state.projects.length);
      const lots = lotsOf(survey);
      for (const { kind, plot, x, z } of plan.placements) {
        if (plot === undefined || kind === 'panels') continue;
        const lot = lots.filter((one) => awayFromBox(one, [x, z]) < 0);
        expect(lot, `${kind} on plot ${plot} on day ${day}`).toHaveLength(1);
      }
    }
  });

  it('lets no rock lie in a lot, on a street, in the yard, or at the ship', () => {
    const { plan } = read(stateOn(1_500)).layout;
    const taken: Box[] = [
      ...plan.placements
        .filter(({ plot, kind }) => plot !== undefined && kind !== 'panels')
        .map(({ x, z }) => lotsOf(survey).find((lot) => awayFromBox(lot, [x, z]) < 0)!),
      survey.yard,
      survey.shelves,
      { ...survey.ship, width: 16, depth: 16 },
    ];
    for (const { kind, x, z, scale } of plan.placements) {
      if (kind !== 'boulder') continue;
      const rock = { x, z, heading: 0, width: scale, depth: scale };
      expect(taken.every((box) => gapBetween(rock, box) > 0)).toBe(true);
    }
  });

  it('keeps the name, the place, and the look of a site when it becomes a building', () => {
    let before: Reading | undefined;
    const seen = new Map<string, string>();
    let became = 0;
    for (let day = 0; day <= 300; day += 10) {
      const reading = read(stateOn(day), place, before);
      reading.layout.plan.placements.forEach(({ kind, plot, variant, structure, x, z }, row) => {
        if (plot === undefined || kind === 'panels' || kind === 'stakes') return;
        const name = reading.layout.names[row]!;
        const look = [kind, variant, x, z].join(' ');
        expect(seen.get(name) ?? look, name).toBe(look);
        if (seen.has(name) && structure !== null) became += 1;
        seen.set(name, look);
      });
      before = reading;
    }
    expect(became).toBeGreaterThan(100);
  });

  it('shows a site up to its closed cloth, and no walls before people have finished them', () => {
    const living = townOn(80);
    const { projects } = living.colony.state;
    const open = projects.filter(({ begunDay }) => begunDay !== null);
    expect(open.length).toBeGreaterThan(1);
    expect(living.colony.covers.length).toBeGreaterThan(1);
    living.told.placements.forEach((p, row) => {
      if (p.plot === undefined || p.structure !== null) return;
      if (p.kind !== 'panels' && p.kind !== 'stakes') expect(living.told.growth[row]).toBe(0);
    });
  });

  it('puts as many panels into the yard and beside the sites as the state has', () => {
    for (const day of [0, 40, 130, 460]) {
      const state = stateOn(day);
      const living = townOn(day, state);
      const piles = rowsOf(living, 'panels');
      const lying = (of: typeof piles): number =>
        of.reduce((sum, { p }) => sum + piecesOn(p.variant), 0);
      expect(lying(piles.filter(({ p }) => p.plot === undefined)), `day ${day}`).toBe(
        panelsInYard(state, living.day),
      );
      for (const project of state.projects)
        expect(lying(piles.filter(({ p }) => p.plot === project.plot))).toBe(
          panelsAt(project, state, living.day),
        );
    }
    // What robots cast before the landing: 241 tonnes.
    expect(panelsInYard(stateOn(0), 0) * PANEL.kilograms).toBeCloseTo(241_000, -4);
    expect(stacked(12, 3, 10)).toEqual([8, 4, 0]);
  });

  it('keeps no row of racks in the yard that holds no panels, except for the last one', () => {
    expect([0, 48, 49, 142, 999].map((panels) => racksInYard(panels, 25))).toEqual([
      7, 7, 7, 19, 25,
    ]);
    for (const day of [0, 460, 1_500]) {
      const living = townOn(day);
      const yard = rowsOf(living, 'panels').filter(({ p }) => p.plot === undefined);
      const standing = yard.filter(({ row }) => living.told.growth[row]! > 0);
      const full = yard.filter(({ p }) => piecesOn(p.variant) > 0);
      expect(
        full.every((one) => standing.includes(one)),
        `day ${day}`,
      ).toBe(true);
      expect(standing.length).toBeLessThanOrEqual(Math.max(7, full.length + 5));
    }
  });

  it(
    'has people between hold, yard, and sites by day, and none of them jumps at a step',
    () => {
      const pace = FOUNDING_TRIAL.daysPerDay! / 86_400;
      const living = new Living(place, stateOn(30), 39.98, pace);
      const watcher = new Watcher(living);
      const seen: number[] = [];
      const look = (): void => {
        seen.push(living.people.length);
        watcher.look();
      };
      living.watch((40 - living.day) / pace - 0.5, look);
      living.day = 40.001;
      living.grow(stateOn(40));
      living.watch(90, look);
      // The hold and the shelves empty by whole crates, so these may change at a step.
      const stocks = /^(home-ship-load|stores-rack) .* turns from/;
      expect(watcher.jumps.filter(({ what }) => !stocks.test(what))).toEqual([]);
      expect(Math.min(...seen.slice(100))).toBeGreaterThanOrEqual(3);
    },
    SLOW,
  );

  it(
    'begins every way at the foot of the door that people go through',
    () => {
      const { plan } = townOn(1500).colony;
      const starts = plan.paths.flatMap(({ placement: row, points }) => {
        const passage = passageOf(plan.placements[row]!, row, () => 0);
        if (!passage) return [];
        const [x, , z] = passage.points[0]!;
        return [
          { kind: plan.placements[row]!.kind, away: apart([x, z], [points[0]!, points[1]!]) },
        ];
      });
      expect(starts.filter(({ away }) => away > 0.05)).toEqual([]);
      expect(new Set(starts.map(({ kind }) => kind))).toContain('greenhouse');
      expect(new Set(starts.map(({ kind }) => kind))).toContain('home-ship');
    },
    SLOW,
  );

  it('has in its yard whatever a house is made of', () => {
    const yard = rowsOf(townOn(0), 'panels').filter(
      ({ p }) => p.plot === undefined && piecesOn(p.variant) > 0,
    );
    const loads = yard.map(({ p }) => LOADS[Math.floor(p.variant / (PANELS_IN_STACK + 1))]);
    expect(new Set(loads)).toEqual(new Set(LOADS));
  });

  it('puts up the tunnels of a greenhouse two by two, the outer rows first', () => {
    // People work on the first greenhouse from day 210 to day 265.
    for (const [day, done, under] of [
      [220, [], 0],
      [240, [0, 1], 4],
      [260, [0, 1, 4, 5], 2],
    ] as const) {
      const living = townOn(day);
      const { covers } = living.colony;
      const { plot } = living.colony.state.projects.find(({ kind }) => kind === 'greenhouse')!;
      const tunnels = rowsOf(living, 'greenhouse').filter(({ p }) => p.plot === plot);
      expect(tunnels).toHaveLength(6);
      const cloth = tunnels.map(({ row }) => covers.find(({ over }) => over === row)?.cover ?? 0);
      // One cloth hangs over two of them, and it is around the first one.
      expect(
        cloth.flatMap((cover, i) => (cover > 0 ? [i] : [])),
        `day ${day}`,
      ).toEqual([under]);
      const open = tunnels.flatMap(({ row }, i) =>
        living.told.growth[row] === 1 && i !== under && i !== under + 1 ? [i] : [],
      );
      expect(open, `day ${day}`).toEqual(done);
    }
  });

  it('leaves the hold emptier from day to day, and never fuller', () => {
    const { ship } = stateOn(460);
    const steps = Array.from({ length: 24 }, (_, i) => loadOn(ship!, 20 * i));
    expect(steps[0]).toBe(0);
    expect(steps.at(-1)).toBe(5);
    expect(steps).toEqual(steps.toSorted((a, b) => a - b));
    expect(unloadedBy(stateOn(0).ship!, 0)).toBe(0);
  });

  it('puts out one cabin after another as people move out, from the top down', () => {
    let before = Infinity;
    for (const day of [0, 150, 200, 310, 360, 460]) {
      const living = townOn(day);
      const aboard = sleepersOn(living.colony.state, day);
      expect(aboard).toHaveLength(living.colony.state.ship!.aboard);
      const lit = rowsOf(living, 'home-ship-cabins').flatMap(({ row }) => lampsOf(living, row));
      const cabins = Math.ceil(aboard.length / 5);
      expect(
        lit.slice(cabins).every((level) => level === 0),
        `day ${day}`,
      ).toBe(true);
      // Somebody is awake in nearly every cabin in the evening.
      const burning = lit.filter((level) => level > 0).length;
      expect(burning).toBeGreaterThanOrEqual(cabins - 2);
      expect(burning).toBeLessThanOrEqual(before);
      before = burning;
    }
  });

  it('keeps one lamp at the door of the empty ship until its reactor is out', () => {
    const lamps = (day: number): number[] => {
      const living = townOn(day);
      return living.told.placements.flatMap(({ kind }, row) =>
        kind.startsWith('home-ship') ? lampsOf(living, row).filter((level) => level > 0) : [],
      );
    };
    expect(lamps(470)).toHaveLength(1);
    expect(lamps(5_120)).toEqual([]);
  });

  it('takes the ship for the middle of the town until people have a house', () => {
    const at = townOn(0).colony.middle;
    expect(apart([at.x, at.z], [survey.ship.x, survey.ship.z])).toBeLessThan(0.01);
    const later = townOn(1_500).colony.middle;
    expect(apart([later.x, later.z], [survey.ship.x, survey.ship.z])).toBeGreaterThan(60);
  });

  it('hears its bell in the ship until people have a house, and then among the houses', () => {
    const { facts, world, terrain } = place;
    const bellOn = (day: number): number => {
      const { bell } = new Hearing(facts, world, terrain).at({
        ...{ town: townOn(day).colony.heard(0), eye: { x: 0, y: 3, z: 0 }, facing: 0 },
        ...{ storm: 0, seaSeconds: 0, playing: false },
      });
      return apart([bell!.x, bell!.z], [survey.ship.x, survey.ship.z]);
    };
    expect(bellOn(0)).toBeLessThan(0.01);
    // Sites for houses are no homes yet.
    expect(bellOn(40)).toBeLessThan(0.01);
    expect(bellOn(460)).toBeGreaterThan(20);
  });

  it('shows in the foundry of the robots that it cast by day and by night for two years', () => {
    const state = stateOn(0);
    const [foundry] = state.structures.filter(({ kind }) => kind === 'foundry');
    const { neglect, wreck } = new NeglectRecord(state).at(foundry!.id, 0);
    expect(neglect).toBeGreaterThan(0.4);
    expect(neglect).toBeLessThan(0.6);
    // It has no metal left to cast with, but nothing of it has fallen down.
    expect(wreck).toBe(0);
    for (const { kind, id } of state.structures)
      if (kind !== 'foundry') expect(new NeglectRecord(state).at(id, 0).neglect).toBe(0);
  });

  it('keeps the free eye out of the ship, up to its top', () => {
    const { x, z } = survey.ship;
    const over = townOn(0)
      .colony.walls()
      .filter((wall) => apart([wall.x, wall.z], [x, z]) < 4);
    const foot = Math.min(...over.map(({ y }) => y));
    expect(Math.max(...over.map(({ y, height }) => y + height)) - foot).toBeGreaterThan(20);
  });

  it(
    'plans a town that stood finished as it always did, with a survey or without one',
    () => {
      const state = new SharedLife(TRIAL).on(0).state;
      const own = placeOn(sharedExperiment(TRIAL).planet);
      const planOf = (at: Place): string => JSON.stringify(read(state, at).layout.plan);
      expect(planOf({ ...own, survey })).toBe(planOf(own));
    },
    SLOW,
  );
});
