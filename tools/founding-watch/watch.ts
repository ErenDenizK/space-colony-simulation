/** Lives the founding of one world without drawing it, and looks at it in many short stretches. */

import { readFile } from 'node:fs/promises';
import { lastStepDay } from '../../src/core/shared.ts';
import { STEP_DAYS } from '../../src/core/colony/types.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { allArrived, setReader } from '../../src/view/objects/library.ts';
import { Living } from '../../test/view/living.ts';
import { Eye, type SiteSeen } from './eye.ts';
import { Ledger, type Line } from './ledger.ts';
import { solidOf } from './solids.ts';
import { duesOf, stretchesFor } from './stretches.ts';
import { foundingOn } from './worlds.ts';

/** A week there takes an hour in front of the quiet window. */
const DAYS_PER_SECOND = 7 / 3600;
/** Seconds after which everybody is on their way, and the eye begins to look. */
const SETTLES = 2;

export interface Wish {
  world: string;
  luck: number;
  from: number;
  until: number;
  every: number;
  /** How long a stretch lasts, in seconds. */
  seconds: number;
}

/** What was found in one world. */
export interface Found {
  world: string;
  planet: string;
  /** The ship that people live in, only the hull that lies beside a town at sea, or nothing. */
  ship: 'home' | 'hull' | null;
  isSurveyed: boolean;
  stretches: number;
  pictures: number;
  /** How many people are outside on average. */
  outside: number;
  lines: Line[];
  sites: Record<string, { isByHand: boolean; counted: number; people: Record<string, number> }>;
  /** Kinds of buildings that go up act by act, and those that do not. */
  byHand: string[];
  byNobody: string[];
}

export function readObjectsFrom(files: ReadonlyMap<string, string>): void {
  setReader(async (file) => Uint8Array.from(await readFile(files.get(file)!)).buffer);
}

/** @param say Hears how far the tool is, in words. */
export async function watchFounding(wish: Wish, say: (text: string) => void): Promise<Found> {
  const { world, luck, from, until, every, seconds } = wish;
  const founding = foundingOn(world, luck);
  const states = [];
  for (let day = lastStepDay(from); day <= until; day += STEP_DAYS) states.push(founding.on(day));
  const stretches = stretchesFor(duesOf(states), {
    ...{ from, until, every, seconds, perDay: 1 / DAYS_PER_SECOND },
  });
  const ledger = new Ledger();
  const sites = new Map<string, SiteSeen>();
  let [passed, pictures, outside] = [0, 0, 0];
  let ship: Found['ship'] = null;
  const began = performance.now();
  for (const [i, stretch] of stretches.entries()) {
    const start = Math.max(0, stretch.from - SETTLES * DAYS_PER_SECOND);
    const state = founding.on(lastStepDay(start));
    const living = new Living(founding.place, state, start, DAYS_PER_SECOND);
    const { ship: home, eye: window } = founding.survey ?? {};
    // The eye of the quiet window looks at the ground between itself and the ship.
    if (home && window)
      living.colony.near = { x: (home.x + window.x) / 2, z: (home.z + window.z) / 2 };
    living.watch(SETTLES);
    for (const { kind, variant } of living.colony.plan.placements) objectModel(kind, variant);
    for (const { kind, variant } of living.colony.plan.placements)
      if (kind !== 'boulder') solidOf(kind, variant);
    await allArrived();
    const eye = new Eye(living, ledger, stretch.from, passed);
    while (living.day < stretch.until) {
      living.watch(1, () => eye.look());
      if (living.isOld) living.grow(founding.on(lastStepDay(living.day)));
    }
    passed += living.passed + 60;
    pictures += eye.pictures;
    outside += eye.outside;
    if (living.colony.plan.placements.some(({ kind }) => kind === 'home-ship')) ship = 'home';
    if (living.told.moving.some(({ kind }) => kind === 'ship-hull')) ship ??= 'hull';
    for (const [key, site] of eye.sites) addSite(sites, key, site);
    const spent = (performance.now() - began) / 1000;
    const left = (spent / (i + 1)) * (stretches.length - i - 1);
    say(
      `${world}: day ${stretch.from}, ${i + 1} of ${stretches.length} stretches, ` +
        `${spent.toFixed(0)} s, about ${left.toFixed(0)} s to go (${stretch.why.join(', ')})`,
    );
  }
  const all = [...sites.values()];
  const kinds = [...new Set(all.map(({ kind }) => kind))].sort();
  const isByHand = (kind: string): boolean =>
    all.some((site) => site.kind === kind && site.isByHand);
  return {
    ...{ world, planet: founding.planet.name, ship, isSurveyed: founding.survey !== null },
    ...{ stretches: stretches.length, pictures, outside: outside / pictures, lines: ledger.all() },
    sites: Object.fromEntries(
      [...sites].map(([key, { people, isByHand, counted }]) => [
        key,
        { isByHand, counted, people: Object.fromEntries(people) },
      ]),
    ),
    byHand: kinds.filter(isByHand),
    byNobody: kinds.filter((kind) => !isByHand(kind)),
  };
}

function addSite(sites: Map<string, SiteSeen>, key: string, site: SiteSeen): void {
  const known = sites.get(key);
  if (!known) {
    sites.set(key, site);
    return;
  }
  known.isByHand ||= site.isByHand;
  known.counted += site.counted;
  for (const [name, count] of site.people)
    known.people.set(name, (known.people.get(name) ?? 0) + count);
}
