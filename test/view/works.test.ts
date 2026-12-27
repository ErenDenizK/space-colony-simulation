import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Triple } from '../../objects/src/body/skeleton.ts';
import type { ColonyState } from '../../src/core/colony/types.ts';
import {
  FOUNDING_REHEARSAL,
  sharedExperiment,
  SharedLife,
  withWorkUnderWay,
} from '../../src/core/shared.ts';
import { ABOARD } from '../../src/view/errands.ts';
import { objectModel, type ObjectKind } from '../../src/view/objects/catalog.ts';
import { FORK_LONG } from '../../src/view/objects/haulage.ts';
import { MAX_LAMPS } from '../../src/view/objects/model.ts';
import { piecesOn, RACK } from '../../src/view/objects/plots.ts';
import { afterActs, MOST_ACTS, type RaisedModel } from '../../src/view/objects/raising.ts';
import { besideOf, isThrough, routeAround, type Block } from '../../src/view/routes.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { isBehind } from '../../src/view/sites.ts';
import { panelsAt } from '../../src/view/survey/panels.ts';
import type { Survey } from '../../src/view/survey/survey.ts';
import { Living, placeOn } from './living.ts';

const survey = JSON.parse(readFileSync('shared/founding-trial.json', 'utf8')) as Survey;
const life = new SharedLife(FOUNDING_REHEARSAL);
const place = { ...placeOn(sharedExperiment(FOUNDING_REHEARSAL).planet), survey };
const stateOn = (day: number): ColonyState => structuredClone(withWorkUnderWay(life.on(day)));
/** A week there takes an hour in front of the quiet window. */
const DAYS_PER_SECOND = 7 / 3600;
/** The first house of the rehearsal: its plot, and the day on which the state has it. */
const PLOT = 5;
const BUILT = 60;

/** The town on some day, as the small window shows it. */
function townOn(day: number): Living {
  const living = new Living(place, stateOn(Math.floor(day)), day, DAYS_PER_SECOND);
  living.colony.near = { x: -53.5, z: -5 };
  living.watch(0.1);
  return living;
}
const moving = ({ told }: Living, kind: ObjectKind): Placement[] =>
  told.moving.filter((one) => one.kind === kind);
/** Where something that lies along x is, so many meters from its beginning. */
const placeOnBar = ({ x, y, z, heading, roll = 0 }: Placement, at: number): Triple => [
  x + Math.cos(heading) * Math.cos(roll) * at,
  y + Math.sin(roll) * at,
  z - Math.sin(heading) * Math.cos(roll) * at,
];
/**
 * How far something has moved. The middle of a bar counts, because its ends swing around whoever
 * turns with it on their shoulder.
 */
function stepOf(old: Placement, now: Placement): number {
  const half = now.kind === 'scaffold-stick' ? objectModel(now.kind, now.variant).width / 4 : 0;
  const [a, b] = [placeOnBar(old, half), placeOnBar(now, half)];
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
/** Whether the upper end of a fork is at a bar. */
function isAtEnd(fork: Placement, bar: Placement): boolean {
  const end = placeOnBar(fork, FORK_LONG);
  const long = objectModel(bar.kind, bar.variant).width / 2;
  const at = Array.from({ length: 41 }, (_, i) => placeOnBar(bar, (i / 40) * long));
  return at.some((p) => Math.hypot(p[0] - end[0], p[1] - end[1], p[2] - end[2]) < 0.15);
}
const PIECES = new Set<ObjectKind>(['cloth-act', 'porch']);
/** Nobody works on something whose middle is farther from theirs than this, in meters. */
const AT_HAND = 1.2;
/** What only moves while somebody has hold of it, and how far away their middle may be, in meters.
 * Somebody who bends over a wagon reaches farthest. */
const HELD = new Map<ObjectKind, number>([
  ['scaffold-stick', AT_HAND],
  ['fork-part', AT_HAND],
  ['cart', 2.2],
  ['gear-wagon', 2.9],
  ['deck-lamp', AT_HAND],
  ['rake', AT_HAND],
]);
/** Nothing in a hand gets farther than this from one picture to the next, in meters. */
const MOST_STEP = 0.4;

/** What goes up at a site or comes down, with its place, and how much of it is there. */
function actsOf(living: Living): { name: string; x: number; z: number; built: number }[] {
  return living.told.moving.flatMap((one) => {
    if (!PIECES.has(one.kind)) return [];
    const name = `${one.kind} ${one.variant}`;
    const { built = 1 } = one;
    if (one.kind === 'porch') {
      const [x, z] = besideOf(one, 0, 1.6);
      return [{ name, x, z, built }];
    }
    const { acts } = objectModel('site-cloth', Math.floor(one.variant / MOST_ACTS)) as RaisedModel;
    const { at } = acts[one.variant % MOST_ACTS]!;
    const [x, z] = besideOf(one, at[0], at[2]);
    return [{ name, x, z, built }];
  });
}

/** Looks at every picture for what may never be, and returns how many acts it has seen. */
function watchClosely(living: Living, seconds: number): { acts: number; carried: number } {
  const seen = new Set<string>();
  let before = new Map<string, number>();
  let held: Placement[] = [];
  let still = '';
  let carried = 0;
  living.watch(seconds, () => {
    const acts = actsOf(living);
    for (const { name, x, z, built } of acts) {
      if (built <= 0 || built >= 1 || built === before.get(name)) continue;
      seen.add(name);
      const nearest = Math.min(...living.people.map((p) => Math.hypot(p.x - x, p.z - z)));
      expect(nearest, `beside ${name} on day ${living.day}`).toBeLessThan(AT_HAND);
    }
    before = new Map(acts.map(({ name, built }) => [name, built]));
    /** Whether the end of a fork holds a bar. */
    const isForked = (bar: Placement): boolean =>
      moving(living, 'fork-part').some((part) => part.variant === 2 && isAtEnd(part, bar));
    /** Whether a bar on a fork ends where another one begins. */
    const isPushed = (bar: Placement): boolean =>
      moving(living, 'scaffold-stick').some((other) => {
        const end = placeOnBar(other, objectModel(other.kind, other.variant).width / 2);
        const isNear = Math.hypot(end[0] - bar.x, end[1] - bar.y, end[2] - bar.z) < 0.25;
        return other !== bar && isNear && isForked(other);
      });
    /** Whether something rides on a wagon that somebody pulls. */
    const rides = ({ x, z }: Placement): boolean =>
      moving(living, 'gear-wagon').some(
        (wagon) =>
          Math.hypot(wagon.x - x, wagon.z - z) < 1.6 &&
          !held.some(
            (old) =>
              old.kind === 'gear-wagon' &&
              (['x', 'z', 'heading'] as const).every((key) => old[key] === wagon[key]),
          ),
      );
    for (const one of living.told.moving) {
      const reach = HELD.get(one.kind);
      if (reach === undefined) continue;
      const kind = `${one.kind} ${one.variant}`;
      // Things of one kind look the same, so each is the one that was nearest to it.
      const [was] = held
        .filter((old) => old.kind === one.kind && old.variant === one.variant)
        .map((old) => ({ ...old, step: stepOf(old, one) }))
        .sort((a, b) => a.step - b.step);
      if (!was) continue;
      // A lamp that stood until now was not among what moves.
      const step = one.kind === 'deck-lamp' && was.step > 5 ? 0 : was.step;
      if (step < 1e-6 && was.heading === one.heading && was.roll === one.roll) continue;
      expect(step, `${kind} jumps on day ${living.day}`).toBeLessThan(MOST_STEP);
      // A fork carries a high bar, which may push another one ahead of it.
      if (one.kind === 'scaffold-stick' && (isForked(one) || isPushed(one))) continue;
      if (one.kind !== 'gear-wagon' && rides(one)) continue;
      // Its lowest part is the one in the hands, and the others slide out of it.
      if (one.kind === 'fork-part' && one.variant > 0) continue;
      // The nearest place of a bar counts.
      const isBar = ['scaffold-stick', 'fork-part', 'rake'].includes(one.kind);
      const long = isBar ? objectModel(one.kind, one.variant).width / 2 : 0;
      const flat = long * Math.cos(one.roll ?? 0);
      const nearest = Math.min(
        ...living.people.flatMap((p) =>
          [0, 0.25, 0.5, 0.75, 1].map((share) =>
            Math.hypot(
              p.x - one.x - Math.cos(one.heading) * flat * share,
              p.z - one.z + Math.sin(one.heading) * flat * share,
            ),
          ),
        ),
      );
      expect(nearest, `${kind} moves alone on day ${living.day}`).toBeLessThan(reach);
      seen.add(kind);
    }
    held = living.told.moving.filter(({ kind }) => HELD.has(kind));
    const covers = living.colony.covers.map((c) => `${c.over} ${c.scaffold} ${c.cover}`).join();
    // What stands still changes only by the very act that has just been over.
    if (still && covers !== still) expect(living.people.length).toBeGreaterThan(0);
    still = covers;
    carried += moving(living, 'loose-piece').length > 0 ? 1 : 0;
    const racks = living.told.placements.filter(
      ({ kind, plot }) => kind === 'panels' && plot === PLOT,
    );
    for (const { person, x, z } of living.people) {
      for (const cover of living.colony.covers)
        expect(isBehind(cover, x, z, 0.1), `${person} in a wall on day ${living.day}`).toBe(false);
      for (const rack of racks) {
        const block: Block = { ...rack, width: RACK.width, depth: RACK.depth };
        const isIn = isThrough(block, [x, z], [x, z]);
        expect(isIn, `${person} in a rack on day ${living.day}`).toBe(false);
      }
    }
  });
  return { acts: seen.size, carried };
}

describe('ways around what stands close together', () => {
  const block: Block = { x: 0, z: 0, heading: 0.4, width: 4, depth: 2 };
  it('lead around a box, and straight on where nothing is', () => {
    const way = routeAround([block], [0, -5], [0, 5]);
    expect(way.length).toBeGreaterThan(2);
    way.slice(1).forEach((to, i) => expect(isThrough(block, way[i]!, to)).toBe(false));
    expect(routeAround([block], [5, -5], [5, 5])).toEqual([
      [5, -5],
      [5, 5],
    ]);
  });
});

describe('a house that people build act by act', { timeout: 240_000 }, () => {
  it('gets its panels on a cart, and its pile grows only when one is set down', () => {
    const living = townOn(4.2);
    const far: number[] = [];
    let before = -1;
    let set = 0;
    const seen = watchClosely(living, 1);
    living.watch(900, () => {
      const pile = living.told.placements
        .filter(({ kind, plot }) => kind === 'panels' && plot === PLOT)
        .reduce((sum, { variant }) => sum + piecesOn(variant), 0);
      const { state } = living.colony;
      const project = state.projects.find(({ plot }) => plot === PLOT)!;
      const loose = moving(living, 'loose-piece').length;
      if (before >= 0 && pile !== before) {
        expect(pile - before).toBe(1);
        set += 1;
      }
      before = pile;
      if (loose === 0) far.push(Math.abs(panelsAt(project, state, living.day) - pile));
    });
    expect(seen.acts).toBe(0);
    expect(set).toBeGreaterThan(1);
    expect(Math.max(...far)).toBeLessThanOrEqual(1);
  });

  it('moves only where somebody stands beside it, by day and by night', () => {
    for (const [day, seconds] of [
      [13.2, 700],
      [16.9, 420],
    ] as const) {
      const living = townOn(day);
      expect(watchClosely(living, seconds).acts, `on day ${day}`).toBeGreaterThan(0);
    }
  });

  it('comes out of its cloth before its last day, and stands dark and shut', () => {
    const living = townOn(55.2);
    expect(watchClosely(living, 600).acts).toBeGreaterThan(2);
    const row = living.colony.plan.placements.findIndex(
      ({ kind, plot }) => kind === 'house' && plot === PLOT,
    );
    expect(living.colony.covers.some(({ over }) => over === row)).toBe(false);
    expect(living.told.growth[row]).toBe(1);
    const lamps = living.told.lights.slice(row * MAX_LAMPS, (row + 1) * MAX_LAMPS);
    expect(Math.max(...lamps)).toBe(0);
    expect(living.told.acts.has(row)).toBe(false);
  });

  it('is as far as the state says after a leap that nobody has followed', () => {
    const living = townOn(54.45);
    const isCovered = (): boolean =>
      living.colony.covers.some(({ over }) => living.colony.plan.placements[over]!.plot === PLOT);
    expect(isCovered()).toBe(true);
    // The clock leaps, and the page itself has counted no seconds in between.
    living.day = 57.2;
    living.watch(5);
    expect(isCovered()).toBe(false);
  });

  it('gets its people from the ship, who have one home at any moment', () => {
    const living = townOn(BUILT - 0.02);
    const { colony, told } = living;
    let isBuilt = false;
    const look = (): void => {
      const row = colony.plan.placements.findIndex(
        ({ kind, plot }) => kind === 'house' && plot === PLOT,
      );
      if (!isBuilt) expect(told.acts.has(row)).toBe(false);
      const homes = colony.state.people
        .filter(({ end }) => !end)
        .map(({ id }) => colony.homeOf(id));
      expect(homes).not.toContain(null);
      const isLit = told.lights
        .slice(row * MAX_LAMPS, (row + 1) * MAX_LAMPS)
        .some((one) => one > 0);
      const living5 = homes.filter((home) => home === colony.plan.placements[row]!.structure);
      if (isLit) expect(living5.length).toBeGreaterThan(0);
    };
    living.watch(10, look);
    living.grow(stateOn(BUILT));
    isBuilt = true;
    const { homes } = colony.state.people[28]!;
    const house = homes.at(-1)!.house!;
    const movers = colony.state.people.filter((p) => p.homes.at(-1)?.house === house);
    expect(movers).toHaveLength(5);
    expect(movers.map(({ id }) => colony.homeOf(id))).toEqual(movers.map(() => ABOARD));
    const walked = new Set<number>();
    let hasOpened = false;
    living.watch(620, () => {
      look();
      for (const { person, errand } of living.people)
        if (errand?.kind === 'move in') walked.add(person);
      const row = colony.plan.placements.findIndex(({ structure }) => structure === house);
      hasOpened ||= told.acts.has(row);
    });
    expect([...walked].sort((a, b) => a - b)).toEqual(movers.map(({ id }) => id));
    expect(hasOpened).toBe(true);
    expect(movers.map(({ id }) => colony.homeOf(id))).toEqual(movers.map(() => house));
  });
});

describe('the acts of a scaffold', () => {
  it('leave no part on its way between two of them', () => {
    const living = townOn(13.2);
    const [cover] = living.colony.covers.filter(
      ({ over }) => living.colony.plan.placements[over]!.kind === 'house',
    );
    for (const kind of ['scaffold', 'site-cloth'] as const) {
      const { acts, levels } = objectModel(kind, cover!.at.variant) as RaisedModel;
      expect(acts.length).toBeGreaterThan(10);
      const { geometry } = levels[1]!.mesh!;
      const turns = geometry.getAttribute('origin').array;
      for (let done = 0; done <= acts.length; done += 1) {
        const share = afterActs(done, acts.length);
        for (let i = 3; i < turns.length; i += 4) {
          const begins = Math.floor(turns[i]!) / 1000;
          const takes = turns[i]! % 1;
          expect(share <= begins + 1e-3 || share >= begins + takes - 1e-3).toBe(true);
        }
      }
    }
  });
});
