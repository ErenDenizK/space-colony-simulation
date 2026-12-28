/**
 * What a town cannot do without the right person or the right thing from home.
 *
 * Every rule here holds only where somebody chose the load (`state.load`). Elsewhere everybody can
 * do everything, as in every colony from before.
 */

import { CAN, TRADE_OF } from './candidates.ts';
import { ageYears, living } from './colony.ts';
import { STRUCTURE_TYPES } from './content.ts';
import type { ColonyState, Craft, EventCause, LoadState, Person, StructureKind } from './types.ts';

/** Who has to be there to build it, or to run it. */
export const CRAFT_FOR: Partial<Record<StructureKind, Craft>> = {
  'heat-well': 'wells',
  reactor: 'fuel',
  'electronics-works': 'chips',
};
/** The set that each new one uses up. */
export const SET_FOR: Partial<Record<StructureKind, keyof LoadState['sets']>> = {
  workshop: 'tools',
  'heat-well': 'bits',
  'electronics-works': 'chips',
};

/** Everybody alive who has a craft. */
export function holders(state: ColonyState, craft: Craft): Person[] {
  return living(state).filter((person) => person.craft === craft);
}

/** Whether somebody can do what a kind of structure asks for. True where nobody chose a load. */
export function hasHandsFor(state: ColonyState, kind: StructureKind): boolean {
  const craft = CRAFT_FOR[kind];
  return !state.load || !craft || living(state).some((person) => person.craft === craft);
}

export type Bar = 'craft' | 'set' | null;

/** Why nobody can build a kind of structure now, or null if they can. */
export function barTo(state: ColonyState, kind: StructureKind): Bar {
  if (!state.load) return null;
  if (!hasHandsFor(state, kind)) return 'craft';
  const set = SET_FOR[kind];
  return set && state.load.sets[set] < 1 ? 'set' : null;
}

/** How many of a kind the sets in store are enough for. */
export function setsFor(state: ColonyState, kind: StructureKind): number {
  const set = SET_FOR[kind];
  return state.load && set ? state.load.sets[set] : Infinity;
}

const THINGS: Record<keyof LoadState['sets'], { crate: string; none: string; used: string }> = {
  tools: {
    crate: 'machine-tools',
    none: 'The ship brought no machine tools beside those of the first workshop.',
    used: 'All the machine tools that the ship brought are in use, and nobody has made new ones.',
  },
  bits: {
    crate: 'drill',
    none: 'No drill was aboard.',
    used: 'The last bits of the drill are worn down.',
  },
  chips: {
    crate: 'chip-line',
    none: 'No line for chips was aboard.',
    used: 'The line for chips that the ship brought is in use, and there is no second one.',
  },
};

/** Why a craft is missing: whoever had it, or that nobody ever did, and who had stayed at home. */
export function whyNobody({ load }: ColonyState, craft: Craft): EventCause[] {
  const lost = load!.lost[craft];
  if (lost !== undefined) return [{ event: lost }];
  const stayed = load!.stayed[craft] ?? [];
  const [first] = stayed;
  const who =
    first === undefined
      ? `Nobody on the list could ${CAN[craft]}.`
      : `${first} could ${CAN[craft]}${stayed.length > 1 ? `, and so could ${stayed.length - 1} more` : ''}, and stayed at home.`;
  return [{ event: load!.event }, { fact: who }];
}

/** Why a kind of structure cannot be built, for the log. */
export function whyBarred(state: ColonyState, kind: StructureKind, bar: Bar): EventCause[] {
  const load = state.load!;
  if (bar === 'craft') return whyNobody(state, CRAFT_FOR[kind]!);
  const thing = THINGS[SET_FOR[kind]!];
  const brought = (load.crates[thing.crate as keyof LoadState['crates']] ?? 0) > 0;
  const makers = state.load!.lost.tools;
  return [
    { event: load.event },
    { fact: brought ? thing.used : thing.none },
    ...(makers === undefined ? [] : [{ event: makers }]),
  ];
}

/** Says of a shortage that it could not be answered, with the entry that tells why. */
export function barsBehind({ load }: ColonyState, kinds: readonly StructureKind[]): EventCause[] {
  if (!load) return [];
  return kinds.flatMap((kind) => {
    const event = load.barred[kind];
    return event === undefined ? [] : [{ event }];
  });
}

/** The log entry that says that nobody can run a kind of works any more. */
export function lostCraft({ load }: ColonyState, kind: StructureKind): EventCause[] {
  const craft = CRAFT_FOR[kind];
  const event = craft ? load?.lost[craft] : undefined;
  return event === undefined ? [] : [{ event }];
}

/** What care is worth without medicine, and without somebody who can operate (invented). */
const WITHOUT_MEDICINE = 0.55;
const WITH_HERBS = 0.75;
const WITHOUT_SURGERY = 0.88;

/** Factor on the care that the clinics give. */
export function careFactor(state: ColonyState): number {
  const { load } = state;
  if (!load) return 1;
  const surgeon = hasCraft(state, 'surgery');
  const medicine = load.medicine > 0 ? 1 : surgeon ? WITH_HERBS : WITHOUT_MEDICINE;
  return medicine * (surgeon ? 1 : WITHOUT_SURGERY);
}

export function hasCraft(state: ColonyState, craft: Craft): boolean {
  return living(state).some((person) => person.craft === craft);
}

/** Share of a sick harvest that is still lost with so many kinds of crops (invented). */
const LOSS_BY_LINES = [1, 1, 0.75, 0.58, 0.48] as const;
/** What the beds give once no healthy seed of the old kinds is left (invented). */
const POOR_SEED = 0.78;

export function blightFactor({ load }: ColonyState): number {
  if (!load) return 1;
  return LOSS_BY_LINES[Math.min(load.seedLines, LOSS_BY_LINES.length - 1)]!;
}

export function harvestFactor({ load }: ColonyState): number {
  return load && load.seedLines < 1 ? POOR_SEED : 1;
}

/** Share of their working days that a lesson takes from teacher and pupil (invented). */
const LESSON_SHARE = 0.3;

export function timeForWork({ load }: ColonyState, person: Person): number {
  if (!load || load.lessons.length === 0) return 1;
  return load.lessons.some(({ teacher, pupil }) => teacher === person.id || pupil === person.id)
    ? 1 - LESSON_SHARE
    : 1;
}

/** Who could learn a craft: young, without one, first a child of the teacher, then of the trade. */
export function pupilFor(state: ColonyState, craft: Craft, teacher: Person | null): Person | null {
  const busy = new Set(state.load!.lessons.map(({ pupil }) => pupil));
  const fit = living(state).filter((person) => {
    const age = ageYears(state, person);
    return (
      person.craft === undefined &&
      person.occupation !== null &&
      age >= 16 &&
      age < 42 &&
      person.health > 0.5 &&
      !busy.has(person.id)
    );
  });
  const rank = (person: Person): number =>
    (teacher?.children.includes(person.id) ? 2 : 0) +
    (person.occupation === TRADE_OF[craft] ? 1 : 0) +
    person.skill * 0.5 -
    ageYears(state, person) / 60;
  return fit.reduce<Person | null>(
    (best, person) => (best === null || rank(person) > rank(best) ? person : best),
    null,
  );
}

/** "a workshop" or "an electronics works". */
export function oneOf(kind: StructureKind): string {
  const label = STRUCTURE_TYPES[kind].label.toLowerCase();
  return `${/^[aeio]/.test(label) ? 'an' : 'a'} ${label}`;
}
