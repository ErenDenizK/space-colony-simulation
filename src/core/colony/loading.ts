/**
 * Lands a ship that somebody has loaded: the people whom they chose, what nobody lands without,
 * and then crate after crate for as long as there is room. The rest stays on the pier.
 */

import { exp, clamp } from '../math.ts';
import type { PlanetFacts } from '../planet/physics.ts';
import {
  CRATES,
  CRATE_TYPES,
  DOSES_IN_A_CRATE,
  FOOD_IN_A_CRATE,
  SEEDS_IN_A_CRATE,
  SPARES_IN_A_CRATE,
  WELLS_IN_A_CRATE,
  sayCrates,
} from './cargo.ts';
import { CAN, CRAFTS, canGo, candidatesOf, type Candidate } from './candidates.ts';
import { addStructure, countOf, fate, listOf, living, move, record } from './colony.ts';
import { findings } from './survey.ts';
import { addPerson } from './systems/population.ts';
import {
  DAYS_PER_YEAR,
  type ColonyContext,
  type ColonyState,
  type Crate,
  type Experiment,
  type LoadState,
  type Person,
  type StructureKind,
} from './types.ts';

/** What a first ship always carries, whoever loads it: what people need to be alive in a year. */
export const NOBODY_LANDS_WITHOUT: ReadonlySet<StructureKind> = new Set([
  'house',
  'greenhouse',
  'water-plant',
  'oxygen-plant',
  'solar-field',
  'reactor',
  'heat-well',
  'wind-turbine',
  'high-kite',
  'battery-bank',
  'lifting-envelope',
  'raft',
  'workshop',
  'foundry',
]);
/** One of each of these is enough to begin with. */
const ONE_IS_ENOUGH: ReadonlySet<StructureKind> = new Set(['workshop', 'foundry']);

export const isBase = (kind: StructureKind, have: number): boolean =>
  NOBODY_LANDS_WITHOUT.has(kind) && !(have > 0 && ONE_IS_ENOUGH.has(kind));

/** Days of food that everybody takes along. */
export const BASE_FOOD_DAYS = 450;
/** Years of medicine that everybody takes along. */
const BASE_MEDICINE_YEARS = 2;
/**
 * Room beside what nobody lands without, for as many people as the ship was planned for: a part
 * that is the same for every town, because a drill weighs the same for twenty and for a hundred,
 * and a part for each person. The choice at the pier lives in this room (invented).
 */
export const ROOM_TO_CHOOSE = { kilograms: 38_000, perPerson: 350 } as const;

/** The water under a site is less certain than the program says to itself. */
export function waterLuckOf(experiment: Experiment): number {
  return clamp(exp(fate(experiment, 'survey', 'ice').normal(0, 0.42)), 0.5, 2.6);
}

/** What it takes from somebody to leave these people behind for good (invented). */
const GRIEF = { partner: 0.32, child: 0.38, parent: 0.12 } as const;

interface Parting {
  person: Person;
  partner: Candidate | null;
  children: Candidate[];
}

/** Puts the chosen people ashore, with all that they are to each other. */
export function landChosen(context: ColonyContext): Parting[] {
  const { experiment } = context;
  const list = candidatesOf(experiment);
  const chosen = canGo(list, new Set(experiment.colony.load!.people));
  const landed = new Map<number, Person>();
  for (const id of chosen) {
    const one = list[id]!;
    landed.set(
      id,
      addPerson(context, {
        name: one.name,
        female: one.female,
        ageYears: one.ageYears,
        bornHere: false,
        occupation: one.occupation,
        skill: one.skill,
        ...(one.craft ? { craft: one.craft } : {}),
      }),
    );
  }
  const partings: Parting[] = [];
  for (const [id, person] of landed) {
    const one = list[id]!;
    const partner = one.partner === null ? undefined : landed.get(one.partner);
    if (partner) {
      person.partner = partner.id;
      person.partners.push({
        id: partner.id,
        from: -Math.round(one.togetherYears * DAYS_PER_YEAR),
        until: null,
        end: null,
      });
    }
    const parents = one.parents.flatMap((parent) => landed.get(parent) ?? []);
    if (parents.length > 0) {
      person.parents = parents.map((parent) => parent.id);
      for (const parent of parents) parent.children.push(person.id);
    }
    const left = {
      partner: one.partner !== null && !partner ? list[one.partner]! : null,
      children: one.children.filter((child) => !landed.has(child)).map((child) => list[child]!),
    };
    if (left.partner || left.children.length > 0) partings.push({ person, ...left });
    person.grief =
      (left.partner ? GRIEF.partner : 0) +
      (left.children.length > 0 ? GRIEF.child : 0) +
      (one.parents.length > parents.length ? GRIEF.parent : 0);
  }
  // Whoever has a craft that the town needs is spoken of first.
  return partings.sort(
    (a, b) =>
      Number(b.person.craft !== undefined) - Number(a.person.craft !== undefined) ||
      b.children.length - a.children.length,
  );
}

/** Puts what is in a crate where it belongs. */
export function openCrate(context: ColonyContext, load: LoadState, crate: Crate): void {
  const { state } = context;
  switch (crate) {
    case 'food':
      move(state, 'crates', { food: FOOD_IN_A_CRATE });
      break;
    case 'spares':
      move(state, 'crates', SPARES_IN_A_CRATE);
      break;
    case 'reactor':
      state.supply.reactorKits += 1;
      break;
    case 'drill':
      load.sets.bits += WELLS_IN_A_CRATE;
      break;
    case 'machine-tools':
      load.sets.tools += 1;
      break;
    case 'chip-line':
      load.sets.chips += 1;
      break;
    case 'clinic':
      addStructure(context, 'clinic');
      break;
    case 'medicine':
      load.medicine += DOSES_IN_A_CRATE;
      break;
    case 'seed-vault':
      load.seedLines += SEEDS_IN_A_CRATE;
      break;
    case 'library':
      load.hasLibrary = true;
  }
  load.crates[crate] = (load.crates[crate] ?? 0) + 1;
}

/** The books of a town about what it owes to home, before anything has been opened. */
export function beginLoad(state: ColonyState): LoadState {
  const known: LoadState['known'] = {};
  for (const { id, craft } of state.people) if (craft) (known[craft] ??= []).push(id);
  return {
    event: 0,
    crates: {},
    stayed: {},
    sets: { tools: 0, bits: 0, chips: 0 },
    making: { tools: 0, bits: 0, chips: 0 },
    medicine: living(state).length * BASE_MEDICINE_YEARS,
    seedLines: 1,
    hasLibrary: false,
    lessons: [],
    known,
    lost: {},
    barred: {},
    noMedicine: null,
    sent: [],
    lastLeft: null,
  };
}

/** Carries crates aboard in their order, and returns the room that is left and what stayed. */
export function carryAboard(
  context: ColonyContext,
  load: LoadState,
  room: number,
): { room: number; stayed: Partial<Record<Crate, number>> } {
  const stayed: Partial<Record<Crate, number>> = {};
  for (const { crate, count } of context.experiment.colony.load!.crates)
    for (let i = 0; i < count; i += 1) {
      const { kilograms } = CRATE_TYPES[crate];
      if (kilograms > room) {
        stayed[crate] = (stayed[crate] ?? 0) + 1;
        continue;
      }
      room -= kilograms;
      openCrate(context, load, crate);
    }
  return { room, stayed };
}

const kinOf = ({ partner, children }: Parting): string =>
  [
    ...(partner ? ['a partner'] : []),
    ...(children.length > 0 ? [countOf(children.length, 'child', 'children')] : []),
  ].join(' and ');

/** Writes down what was chosen, whom it parted, and what the place turns out to be. */
export function tellLoad(
  context: ColonyContext,
  survey: PlanetFacts,
  partings: readonly Parting[],
  stayedOnPier: Partial<Record<Crate, number>>,
): void {
  const { experiment, state } = context;
  const load = state.load!;
  const chosen = new Set(experiment.colony.load!.people);
  for (const { id, craft, name } of candidatesOf(experiment))
    if (craft && !chosen.has(id)) (load.stayed[craft] ??= []).push(name);
  const crates = sayCrates(load.crates);
  const never = CRATES.filter((crate) => !load.crates[crate]);
  const left = sayCrates(stayedOnPier);
  load.event = record(state, {
    kind: 'decision',
    weight: 2,
    text: `${countOf(state.people.length, 'person', 'people')} were chosen from a list of ${candidatesOf(experiment).length}${crates.length > 0 ? `, and beside what nobody lands without, the ship carries ${listOf(crates)}` : ''}.`,
    causes: [
      { fact: `Those at home chose, and called it “${experiment.colony.load!.name}”.` },
      ...(left.length > 0 ? [{ fact: `There was no room any more for ${listOf(left)}.` }] : []),
      ...(never.length > 0
        ? [
            {
              fact: `Nothing of this kind is aboard: ${listOf(never.map((crate) => CRATE_TYPES[crate].label.toLowerCase()))}.`,
            },
          ]
        : []),
    ],
    people: state.people.map(({ id }) => id),
  });
  for (const craft of CRAFTS) {
    const here = load.known[craft] ?? [];
    if (here.length !== 1) continue;
    const { name } = state.people[here[0]!]!;
    const [other] = load.stayed[craft] ?? [];
    record(state, {
      kind: 'knowledge',
      weight: 1,
      text: `${name} is the only one here who can ${CAN[craft]}.`,
      causes: [
        { event: load.event },
        ...(other ? [{ fact: `${other} could do it too, and stayed at home.` }] : []),
      ],
      people: here,
    });
  }
  partings.slice(0, 3).forEach((parting) => {
    const { person } = parting;
    record(state, {
      kind: 'tie',
      weight: 1,
      text: `${person.name} has left ${kinOf(parting)} at home.`,
      causes: [
        { event: load.event },
        {
          fact: person.craft
            ? `${person.female ? 'She' : 'He'} was chosen because ${person.female ? 'she' : 'he'} can ${CAN[person.craft]}.`
            : 'There were not enough places for all of them.',
        },
      ],
      people: [person.id],
    });
  });
  const kinds = new Set(state.structures.map(({ kind }) => kind));
  for (const { text, causes, bad } of findings(
    survey,
    context.facts,
    state.site.waterLuck,
    kinds,
  ).slice(0, 2))
    record(state, { kind: 'milestone', weight: bad ? 2 : 1, text, causes });
}
