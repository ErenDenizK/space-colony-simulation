/**
 * The first day of a founding that takes time.
 *
 * The ship brings the same cargo to both foundings. Here most of it is still in crates: robots
 * have set up what nobody can live without for a week, and the people build the rest.
 */

import { isAfloat, moor } from './afloat.ts';
import {
  addStructure,
  ageYears,
  countOf,
  listOf,
  materialFor,
  move,
  pluralOf,
  setStatus,
  structuresOf,
} from './colony.ts';
import { FOUNDRY_OUTPUT, GENERATORS, STRUCTURE_TYPES } from './content.ts';
import { landedShip } from './home-ship.ts';
import { WORKING_AGE } from './systems/labor.ts';
import { measurePowerDemand, measurePowerSupply, usablePower } from './systems/power.ts';
import type {
  ColonyContext,
  ColonyState,
  EventCause,
  HomeShip,
  Structure,
  StructureKind,
} from './types.ts';

/** Days that the robots worked before anybody came. */
export const ROBOT_DAYS = 730;
/** All the wall panels that one foundry casts in that time, in kilograms. */
export const ROBOT_PANELS = FOUNDRY_OUTPUT * ROBOT_DAYS;

/** Whether what already stands keeps everybody alive, by day and by night. */
function keepsAlive(context: ColonyContext, built: Structure[]): boolean {
  if (!built.some(({ kind }) => GENERATORS.includes(kind))) return false;
  const { state } = context;
  const planned = state.structures;
  state.structures = built;
  const { lifeSupport } = measurePowerDemand(context);
  const usable = usablePower(context, measurePowerSupply(context), lifeSupport);
  state.structures = planned;
  return usable >= lifeSupport;
}

/**
 * What robots set up out of everything that is planned: whatever the town floats on or hangs
 * from, one plant each for water and oxygen, and the generators that these and the people need,
 * with a battery for each solar field where there is a night.
 */
function setUpByRobots(context: ColonyContext): Structure[] {
  const planned = context.state.structures;
  const first = (kind: StructureKind): Structure[] =>
    planned.filter((structure) => structure.kind === kind).slice(0, 1);
  const built = [
    ...planned.filter(({ kind }) => kind === 'lifting-envelope' || kind === 'raft'),
    ...first('water-plant'),
    ...first('oxygen-plant'),
  ];
  const count = (kind: StructureKind): number => built.filter((one) => one.kind === kind).length;
  const machines = planned.filter(
    ({ kind }) => GENERATORS.includes(kind) || kind === 'battery-bank',
  );
  while (machines.length > 0 && !keepsAlive(context, built)) {
    const isDark =
      context.facts.site.nightHours > 0 && count('battery-bank') < count('solar-field');
    const next = machines.findIndex(({ kind }) => (kind === 'battery-bank') === isDark);
    built.push(...machines.splice(Math.max(0, next), 1));
  }
  return built.sort((a, b) => a.id - b.id);
}

/** How many of each kind were planned. */
function countKinds(structures: readonly Structure[]): HomeShip['plan'] {
  const plan: HomeShip['plan'] = {};
  for (const { kind } of structures) plan[kind] = (plan[kind] ?? 0) + 1;
  return plan;
}

/**
 * Takes a finished town apart again and puts it back into the hold, down to what robots can set
 * up. The town becomes the plan. Its parts and electronics come out of the same cargo, so nothing
 * is added. Its walls were never cargo, and here people have only the panels that robots can
 * really have cast. `spare` is what they cast beyond the plan, in kilograms.
 */
export function packAgain(context: ColonyContext, spare: number): void {
  const { state } = context;
  const planned = state.structures;
  const built = setUpByRobots(context);
  const crates = { parts: 0, electronics: 0 };
  let panels = 0;
  for (const structure of planned) {
    if (built.includes(structure)) continue;
    crates.parts += STRUCTURE_TYPES[structure.kind].parts;
    crates.electronics += structure.electronics;
    panels += materialFor(context, structure.kind);
    if (structure.kind === 'reactor') state.supply.reactorKits += 1;
  }
  state.structures = [];
  state.counters.structure = 0;
  state.counters.plot = 0;
  for (const { kind } of built) addStructure(context, kind);
  if (isAfloat(context)) moor(state);
  move(state, 'first cargo', crates);
  move(state, 'cast by robots', { material: Math.min(panels + spare, ROBOT_PANELS) });
  if (context.facts.site.kind === 'ground') leaveFoundry(context);
  state.ship = landedShip(state, state.people.length, countKinds(planned));
}

/**
 * The machine that cast the panels stands where it stopped. It is a wreck like any other: nobody
 * can run it, no rule asks for it, and where there is no rock to dig, its metal is worth taking.
 */
function leaveFoundry(context: ColonyContext): void {
  const { state } = context;
  const foundry = addStructure(context, 'foundry');
  foundry.condition = 0;
  foundry.electronics = 0;
  setStatus(state, foundry, 'ruined');
  foundry.timeline.at(-1)!.ending = 'spent';
}

/** Whether a structure is the foundry that robots wore out before anybody came. */
export function isRobotsFoundry({ ship }: ColonyState, structure: Structure): boolean {
  const { kind, builtDay, timeline } = structure;
  const last = timeline.at(-1);
  return ship !== null && kind === 'foundry' && builtDay === 0 && isSpent(last);
}

const isSpent = (last: Structure['timeline'][number] | undefined): boolean =>
  last?.ending === 'spent' && last.day === 0;

/**
 * The foundry that robots have worn out, for as long as it stands there. Null where nobody left
 * one, and once people have taken it apart for its metal (see `clearedDay`).
 */
export function robotsFoundry({ state }: Pick<ColonyContext, 'state'>): Structure | null {
  return (
    structuresOf(state, 'foundry', 'ruined').find(
      (one) => one.clearedDay === null && isRobotsFoundry(state, one),
    ) ?? null
  );
}

/** "80 people land at Harbor", and how many of them are children, if any are. */
export function whoLands({ experiment, state }: ColonyContext, what: string): string {
  const children = state.people.filter((person) => ageYears(state, person) < WORKING_AGE).length;
  const { crew, load } = experiment.colony;
  const who = countOf(load ? state.people.length : crew, 'person', 'people');
  return `${who} ${what}${children === 0 ? '' : `, ${children} of them ${children === 1 ? 'a child' : 'children'}`}`;
}

/** The first line of a gradual founding, and what people find where they land. */
export function describeLanding(context: ColonyContext): {
  text: string;
  causes: EventCause[];
} {
  const { experiment, facts, state } = context;
  const { name } = experiment.colony;
  const kinds = [...new Set(state.structures.map(({ kind }) => kind))].flatMap((kind) => {
    const count = structuresOf(state, kind).length;
    const label = STRUCTURE_TYPES[kind].label.toLowerCase();
    return count === 0 ? [] : [count === 1 ? `one ${label}` : `${count} ${pluralOf(label)}`];
  });
  const tonnes = (kilograms = 0): number => Math.round(kilograms / 1000);
  const panels = tonnes(state.flows['cast by robots']?.material);
  const brought = tonnes(state.ship?.panels);
  const where = facts.site.kind === 'sea' ? 'tie their ship to the first raft of' : 'land at';
  return {
    text: `${whoLands(context, `${where} ${name}`)}. They will live in their ship until they have built houses.`,
    causes: [
      {
        fact: `Robots worked here for two years. They set up ${listOf(kinds)}, and cast ${panels} tonnes of wall panels.`,
      },
      ...(robotsFoundry({ state })
        ? [{ fact: 'The foundry that cast the panels is worn out and stands still.' }]
        : []),
      {
        fact: `Everything else for the town lies in the hold of the ship${brought > 0 ? `, with ${brought} tonnes of wall panels from home` : ''}.`,
      },
    ],
  };
}
