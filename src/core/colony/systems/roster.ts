/**
 * Who works where. The labor system says how many days are left for building, and the
 * construction system how many of them go to which site. This gives them names.
 *
 * Somebody leads each site, and whoever was there stays until it is finished. That is how people
 * work, and it is what makes "she built this house" true. Only one rule asks for a name, and only
 * while people sleep in the ship: whoever worked longest on a house moves in first. In a town that
 * stood finished, the colony lives the same life whoever stands on which site.
 */

import { addGrowth, addSpell, roundDay } from '../sites.ts';
import {
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type Occupation,
  type Site,
  type Spell,
} from '../types.ts';
import { freeHands, type Hand } from './labor.ts';

/** What is done in one place in one step. */
export interface Shift {
  /** Null for carrying crates out of the ship. */
  site: Site | null;
  /** Where it is written down who came. */
  spells: Spell[];
  /** Person-days of work. */
  days: number;
  /** All the work that is done here once this is. */
  done: number;
  /** The most that this site could have taken in the whole step, with the hands there were. */
  most: number;
}

/** Somebody on the roster, and the share of the step that is behind them. */
interface Worker extends Hand {
  spent: number;
}

/** The trade that leads a kind of site. Whoever drills knows more of a well than a builder. */
function leadingTrade({ kind }: Site): Occupation {
  return kind === 'heat-well' ? 'miner' : 'builder';
}

const isHere = (state: ColonyState, person: number): boolean => state.people[person]!.end === null;

/** Person-days that a worker can still give in this step. */
const left = ({ days, spent }: Worker): number => days * (1 - spent);

/** How many buildings each person has led so far. */
function sitesLed({ projects, structures }: ColonyState): Map<number, number> {
  const led = new Map<number, number>();
  for (const { lead } of [...structures, ...projects])
    if (lead !== null) led.set(lead, (led.get(lead) ?? 0) + 1);
  return led;
}

/**
 * Whoever leads a site keeps it. A new one gets the best of its trade who leads nothing else. A
 * town that builds itself takes turns, so that more than three people have built it.
 */
function nameLead(state: ColonyState, site: Site, workers: readonly Worker[]): void {
  if (site.lead !== null && isHere(state, site.lead)) return;
  const busy = new Set(state.projects.map(({ lead }) => lead));
  const led = state.ship ? sitesLed(state) : new Map<number, number>();
  const free = workers
    .filter(({ person }) => !busy.has(person.id))
    .sort((a, b) => (led.get(a.person.id) ?? 0) - (led.get(b.person.id) ?? 0));
  const known = new Set(site.spells.map(({ person }) => person));
  const trade = leadingTrade(site);
  const fits = ({ person }: Worker): boolean => person.occupation === trade;
  const next =
    free.find((worker) => fits(worker) && known.has(worker.person.id)) ??
    free.find(fits) ??
    free[0] ??
    workers[0];
  site.lead = next?.person.id ?? null;
}

/**
 * The share of the step at which a crew has done its work, if each begins when they are free. A
 * step is long, so a crew that finishes on its third day goes on to the next site.
 */
function timeFor(crew: readonly Worker[], work: number): number {
  const inOrder = [...crew].sort((a, b) => a.spent - b.spent);
  let now = 0;
  let rate = 0;
  let done = 0;
  for (const { days, spent } of inOrder) {
    if (rate > 0 && done + rate * (spent - now) >= work) break;
    done += rate * (spent - now);
    now = spent;
    rate += days;
  }
  return rate > 0 ? Math.min(1, now + (work - done) / rate) : 1;
}

/**
 * Sends people to the sites of this step and writes down who was there. Returns the day on which
 * the work of each shift was done.
 */
export function sendCrews(context: ColonyContext, shifts: readonly Shift[]): number[] {
  const { state } = context;
  const start = state.clock.day - STEP_DAYS;
  const workers: Worker[] = freeHands(context)
    .map((hand) => ({ ...hand, spent: 0 }))
    .sort(
      (a, b) =>
        Number(b.person.occupation === 'builder') - Number(a.person.occupation === 'builder') ||
        b.person.skill - a.person.skill ||
        a.person.id - b.person.id,
    );
  const byId = new Map(workers.map((worker) => [worker.person.id, worker]));

  // Whoever was at a site when the last step ended goes on there, and so does its lead.
  const placeOf = new Map<Worker, number>();
  const regulars = shifts.map(({ site }, index) => {
    if (!site) return [];
    nameLead(state, site, workers);
    const lead = site.lead === null ? undefined : byId.get(site.lead);
    if (lead) placeOf.set(lead, index);
    return lead ? [lead] : [];
  });
  shifts.forEach(({ spells }, index) => {
    const stayed = spells
      .filter(({ until }) => until >= start)
      .sort((a, b) => b.days - a.days || a.person - b.person);
    for (const { person } of stayed) {
      const worker = byId.get(person);
      if (!worker || placeOf.has(worker)) continue;
      placeOf.set(worker, index);
      regulars[index]!.push(worker);
    }
  });

  // In a town that builds itself, whoever leads a site is the last to leave it.
  const leads = new Set(state.ship ? shifts.map(({ site }) => site?.lead) : []);
  const others = workers.filter(({ person }) => !leads.has(person.id));
  let pool = workers.filter((worker) => !placeOf.has(worker));
  const work = shifts.map((): Spell[] => []);
  /** The last stretch of each worker in this step, if its site is still open at the end of it. */
  const open = new Map<Worker, Spell>();
  const ends = shifts.map(({ site, days, most }, index) => {
    const isLast = days < most - 1e-9;
    const crew = new Set<Worker>();
    let give = 0;
    const take = (from: readonly Worker[]): void => {
      for (const worker of from) {
        if (give >= most - 1e-9) return;
        if (left(worker) <= 1e-9 || crew.has(worker)) continue;
        crew.add(worker);
        give += left(worker);
      }
    };
    take(regulars[index]!);
    // Whoever builds best goes to the sites, and the others carry.
    take(site ? pool : [...pool].reverse());
    // Only when nobody else is free does somebody leave the site where they belong.
    take(site ? others : [...others].reverse());
    take(workers);
    // A crew that finishes early leaves together. Otherwise the last one gives only a part.
    const end = isLast ? timeFor([...crew], days) : 1;
    let needed = days;
    for (const worker of crew) {
      const given = Math.min(needed, worker.days * Math.max(0, end - worker.spent));
      if (given <= 0) continue;
      needed -= given;
      const from = start + worker.spent * STEP_DAYS;
      worker.spent = Math.min(1, worker.spent + given / worker.days);
      const until = start + worker.spent * STEP_DAYS;
      const spell = { person: worker.person.id, from, until, days: given };
      work[index]!.push(spell);
      if (isLast) open.delete(worker);
      else open.set(worker, spell);
    }
    const isFree = (worker: Worker): boolean => left(worker) > 1e-9;
    pool = [
      ...[...crew].filter(isFree),
      ...pool.filter((worker) => !crew.has(worker) && isFree(worker)),
    ];
    return roundDay(start + end * STEP_DAYS);
  });
  // Somebody whom no other site needs does not go home on the fifth day. They take it easier.
  for (const spell of open.values()) spell.until = state.clock.day;
  shifts.forEach(({ site, spells, done }, index) => {
    for (const spell of work[index]!) addSpell(spells, spell);
    if (!site) return;
    site.crew = new Set(site.spells.map(({ person }) => person)).size;
    site.begunDay ??= Math.min(state.clock.day, ...site.spells.map(({ from }) => from));
    addGrowth(site, start, ends[index]!, done);
  });
  return ends;
}
