/**
 * Carries a stored colony over to newer rules.
 *
 * The shared colony outlives the rules that founded it. New rules go on from the day on which
 * the old ones stopped. They may add what they need and change what is in the stores today, but
 * never what has happened; `past.ts` checks that. `whole.ts` checks that nothing was forgotten.
 */

import { clamp } from '../math.ts';
import { derivePlanet } from '../planet/physics.ts';
import { RandomStream } from '../random.ts';
import { hasOre, metalInStore } from './metal.ts';
import { addGrowth, stakeOut } from './sites.ts';
import { WORKING_AGE } from './systems/labor.ts';
import {
  DAYS_PER_YEAR,
  type Blight,
  type Blow,
  type ColonyEvent,
  type ColonyState,
  type Experiment,
  type PastBlight,
  type Person,
} from './types.ts';

/** A stored colony: what was started, and what became of it. */
export interface Saved {
  experiment: Experiment;
  state: ColonyState;
}
type Way = (saved: Saved) => void;
type Ways = Readonly<Record<number, Way>>;

/**
 * The way from one version of the rules to the next, by the version that it starts from.
 *
 * Whoever raises `RULES_VERSION` adds an entry. It gives every new part of the state or of the
 * planet a value for a colony that has lived without it. If nothing is new, the entry is an
 * empty function. `test/core/shared.test.ts` fails without it.
 */
export const UPGRADES: Ways = {
  13: keepSigns,
  14: knowFriends,
  15: countMetal,
  16: takeToSea,
  17: noteTrades,
  18: stakeSites,
  19: keepBlows,
  20: takeTheSeat,
  21: countPumps,
};

/** Rules 14 write down what the picture needs to show how a colony fares. */
function keepSigns({ state }: Saved): void {
  const { farm, history, log } = state;
  // Of the crop diseases before, only the last one and one that is still there are known.
  const past = [farm.lastBlight, farm.blight]
    .filter((blight) => blight !== null)
    .map((blight) => ({ ...blight, startDay: log[blight.event]!.day }));
  // This is the shape of rules 14, not of today. The ways after this one bring it up to date.
  farm.past = past as unknown as PastBlight[];
  for (const sample of history) {
    // Nobody wrote down who was served first, so everybody got the same share.
    const met = clamp(sample.powerGeneration / Math.max(sample.powerDemand, 1e-9), 0, 1);
    sample.lifeSupport ??= met;
    sample.farming ??= met;
    sample.industry ??= met;
  }
  state.tally = { steps: 0, lifeSupport: 0, farming: 0, industry: 0 };
}

/** What crops fell ill with under rules 14. The log named it, and the state did not. */
const DISEASES_BEFORE = ['gray mold', 'root rot', 'leaf rust', 'mildew', 'strange wilt'];

/**
 * Rules 15 know friends, grief, quarrels, and what the workshops failed to make, and they tell
 * how a shortage or a disease goes on.
 */
function knowFriends({ experiment, state }: Saved): void {
  const { farm, log, people, shortages, society } = state;
  state.works = {
    staffed: state.labor.workshops,
    shortDays: 0,
    empty: null,
    thinning: null,
    missed: { hands: 0, power: 0 },
  };
  for (const shortage of Object.values(shortages)) {
    // Until today, no shortage was told twice, and nobody wrote down how it had begun.
    shortage.opened = shortage.event;
    shortage.told = shortage.first = shortage.depth;
  }
  const complete = (blight: Blight | null): void => {
    if (!blight) return;
    const { day, text } = log[blight.event]!;
    blight.startedDay = day;
    blight.disease = DISEASES_BEFORE.find((name) => text.includes(name)) ?? 'strange wilt';
    blight.turns = [];
  };
  complete(farm.blight);
  complete(farm.lastBlight);
  farm.past = farm.past.map((blight) => ({ ...blight, source: blight.event }));
  // The same weight that recent losses had on everybody's morale before.
  state.ties = { friendships: [], quarrels: [], common: 2.2 * society.recentLoss };
  for (const person of people) {
    person.friends = [];
    person.quarrels = [];
    person.grief = 0;
    person.misses = null;
    person.alone = [];
  }
  findFriends(experiment, state);
}

/**
 * People have long had friends when the record begins to know of them. Without this, everybody
 * without a family would be lonely from one step to the next.
 */
function findFriends({ seed, planet }: Experiment, state: ColonyState): void {
  const { day } = state.clock;
  const { friendships } = state.ties;
  const homeOf = ({ homes }: Person): number | null => homes.at(-1)?.house ?? null;
  const isFamily = (a: Person, b: Person): boolean =>
    a.partner === b.id ||
    a.children.includes(b.id) ||
    b.children.includes(a.id) ||
    Boolean(a.parents?.some((id) => b.parents?.includes(id)));
  const people = state.people.filter(
    ({ end, bornDay }) => end === null && day - bornDay >= 6 * DAYS_PER_YEAR,
  );
  for (const person of people) {
    const random = new RandomStream(seed, planet.id, 'friends before rules 15', person.id);
    const isChild = person.occupation === null;
    const near = people.filter((other) => {
      if (other === person || isChild !== (other.occupation === null)) return false;
      if (isFamily(person, other)) return false;
      if (isChild) return Math.abs(other.bornDay - person.bornDay) < 3 * DAYS_PER_YEAR;
      return other.occupation === person.occupation || homeOf(other) === homeOf(person);
    });
    // Others may have chosen this person already.
    const wanted = random.integer(1, 4);
    for (let i = person.friends.length; i < wanted && near.length > 0; i += 1) {
      const other = random.pick(near);
      if (other.friends.length >= 5 || other.friends.some((id) => person.friends.includes(id)))
        continue;
      const [a, b] = person.id < other.id ? [person.id, other.id] : [other.id, person.id];
      const isHousemate = homeOf(person) !== null && homeOf(person) === homeOf(other);
      person.friends.push(friendships.length);
      other.friends.push(friendships.length);
      friendships.push({
        a,
        b,
        ground: isChild ? 'childhood' : isHousemate ? 'house' : 'work',
        strength: random.between(0.3, 0.6),
        from: day,
        until: null,
      });
    }
  }
}

/** Rules 16 keep books on metal where no rock is in reach. */
function countMetal({ experiment, state }: Saved): void {
  state.stocks.scrap = 0;
  for (const flow of Object.values(state.flows)) flow.scrap = 0;
  // What had become of a wreck by today, nobody wrote down.
  for (const structure of state.structures) structure.clearedDay = null;
  const ore = hasOre(derivePlanet(experiment.planet.parameters));
  for (const sample of state.history) sample.metalShare = ore ? null : 1;
  state.metal = null;
  if (ore) return;
  const first = metalInStore(state);
  // The landing stands for the day on which people saw that there was no rock.
  state.metal = { told: 0, first, least: first, scarce: null, halted: null };
}

/**
 * Rules 18 know since when somebody has had their trade. Before that, only the last trade was
 * written down, so it counts from the landing or from the day on which they grew up. A shrinking
 * town also decides in another way what it closes, and that needs nothing from the past.
 */
function noteTrades({ state }: Saved): void {
  for (const person of state.people) {
    const { occupation, bornHere, bornDay, arrivedDay } = person;
    const day = bornHere ? bornDay + WORKING_AGE * DAYS_PER_YEAR : arrivedDay;
    person.trades = occupation ? [{ day, occupation }] : [];
  }
  // Nor did anybody write down how warm it had been outside.
  for (const sample of state.history) sample.outsideKelvin = null;
}

/**
 * Rules 19 know who builds what, and give a site its place and its number on its first day. Nobody
 * wrote down who built what stands already. A site that was open keeps its work, and whoever comes
 * to it next is the first who is named.
 */
function stakeSites({ state }: Saved): void {
  const { counters, labor, projects, structures } = state;
  labor.free = { engineer: 0, grower: 0, medic: 0, builder: 0, miner: 0, teacher: 0 };
  labor.idle = 0;
  state.ship = null;
  counters.plot = 0;
  for (const structure of structures) {
    const { builtDay, id } = structure;
    const log = state.log.find((event) => event.kind === 'built' && event.structures.includes(id));
    const reason = log?.causes.find((cause) => 'event' in cause);
    const decision = reason && 'event' in reason ? reason.event : null;
    const nobody = { begunDay: null, doneDay: builtDay, lead: null, crew: 0 };
    Object.assign(structure, { plot: counters.plot, decision, ...nobody, spells: [], growth: [] });
    counters.plot += 1;
  }
  const open = projects.splice(0);
  for (const { id, kind, laborDone, decision } of open) {
    const site = stakeOut(state, kind, decision);
    if (laborDone > 0) addGrowth(site, state.clock.day, state.clock.day, laborDone);
    projects.push({ ...site, id, laborDone, haul: 0, decision });
  }
}

/**
 * Rules 20 write down how strong a storm, a quake, or a flare was, and where a new field of water
 * lies. Before that, nobody did, so the old ones keep their days and no numbers. Whoever landed
 * then was a work crew, and an experiment that does not say who lands means just that.
 */
function keepBlows({ state }: Saved): void {
  const { environment, farm, log, site } = state;
  for (const storm of [environment.storm, ...environment.storms]) if (storm) storm.strength = null;
  const blowsOf = (kind: ColonyEvent['kind']): Blow[] =>
    log
      .filter((event) => event.kind === kind)
      .map(({ id, day }) => ({ event: id, day, strength: null }));
  environment.quakes = blowsOf('quake');
  environment.flares = blowsOf('flare');
  site.fields = [];
  // A great failure of the crops could be told by the first line about it.
  const great = log.filter(({ kind, weight }) => kind === 'blight' && weight === 3);
  farm.lastGreat = great.at(-1)?.day ?? null;
  for (const blight of [farm.blight, farm.lastBlight])
    if (blight) blight.great = great.some(({ day }) => day === blight.startedDay);
}

/**
 * Rules 21 know who leads from the landing on, who wanted something else, and what people have not
 * forgotten. Nobody wrote that down before, so a town begins without old grudges. One that has
 * never voted asks somebody to lead within one step.
 */
function takeTheSeat({ state }: Saved): void {
  Object.assign(state.society.council, { matters: [], marks: [], heard: state.log.length });
}

/**
 * Rules 22 charge the water plants for what they win, and let them rest. They also remember who
 * has had the illness that goes around. Nobody wrote that down before, so it may find somebody
 * twice, once. The fuel that a reactor has burned stays burned.
 */
function countPumps({ state }: Saved): void {
  state.power.digging = 1;
  if (state.society.outbreak) state.society.outbreak.had = [];
}

/** Changes a stored colony in place, one version of the rules after the other. */
export function upgradeColony(saved: Saved, from: number, to: number, ways = UPGRADES): void {
  if (from > to) {
    throw new Error(
      `The colony already lives by rules ${from}, and these are ${to}. Rules only go forward, so raise the version.`,
    );
  }
  for (let version = from; version < to; version += 1) {
    const way = ways[version];
    if (!way) {
      throw new Error(
        `No way leads from rules ${version} to ${version + 1}. Add one in src/core/colony/upgrade.ts.`,
      );
    }
    way(saved);
  }
}

/** Rules 17 know towns on rafts. No colony of older rules has ever lived on one. */
function takeToSea({ state }: Saved): void {
  state.afloat = null;
  for (const structure of state.structures) {
    structure.raft = null;
    structure.cell = null;
    structure.sunkDay = null;
  }
}
