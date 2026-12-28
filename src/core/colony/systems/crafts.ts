/**
 * Keeps the crafts and the few things that home alone can make: who teaches whom, what the last
 * one takes along, and how long the medicine lasts.
 */

import { CAN, CRAFTS } from '../candidates.ts';
import {
  ageYears,
  eventsOf,
  living,
  move,
  record,
  spokenDays,
  standing,
  structuresOf,
} from '../colony.ts';
import {
  CRAFT_FOR,
  SET_FOR,
  barTo,
  hasCraft,
  oneOf,
  holders,
  pupilFor,
  whyBarred,
  whyNobody,
} from '../crafts.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type ColonySystem,
  type Craft,
  type EventCause,
  type LoadState,
  type StructureKind,
} from '../types.ts';
import { STRUCTURE_TYPES } from '../content.ts';
import { assessNeeds, bestGenerator, bestIfNobodyWereMissing } from './planner.ts';

/** Years until a pupil can do alone what the teacher can (invented: a long apprenticeship). */
const LEARNING_YEARS = 8;
/** How much faster it goes with drawings and books, and how slow it is with nothing else. */
const WITH_BOOKS = 0.65;
const BOOKS_ALONE = 2.4;
/** Teachers near this age begin to look for somebody who comes after them. */
const OLD_TEACHER = 58;
/** Person-days of building in one step below which nobody can be spared for lessons (invented). */
const HANDS_FOR_LESSONS = 14;
/** Nobody teaches while the first town is still going up. */
const FIRST_LESSON_DAY = 1.5 * DAYS_PER_YEAR;

const isUseful = (context: ColonyContext, craft: Craft): boolean =>
  craft !== 'wells' || context.facts.site.kind === 'ground';

/** Whether a third of the people are gone within two years, so that every craft goes with them. */
function isFallingApart(state: ColonyState): boolean {
  const since = state.clock.day - 2 * DAYS_PER_YEAR;
  const most = state.history.reduce(
    (best, { day, population }) => (day >= since ? Math.max(best, population) : best),
    0,
  );
  return living(state).length < most * 0.67;
}

/** Notices who has a craft now, and says so when the last one is gone. */
function keepCount(context: ColonyContext, load: LoadState): void {
  const { state } = context;
  for (const craft of CRAFTS) {
    const known = load.known[craft];
    if (!known) continue;
    const here = known.some((id) => state.people[id]!.end === null);
    if (here) {
      delete load.lost[craft];
      continue;
    }
    if (load.lost[craft] !== undefined) continue;
    const last = known
      .map((id) => state.people[id]!)
      .reduce((a, b) => (b.end!.day > a.end!.day ? b : a));
    const lesson = load.lessons.find((one) => one.craft === craft);
    const pupil = lesson ? state.people[lesson.pupil]! : null;
    const stayed = load.stayed[craft]?.[0];
    const gone = last.end!.kind === 'died' ? 'is dead' : 'has gone home';
    load.lost[craft] = record(state, {
      kind: 'knowledge',
      weight: isUseful(context, craft) ? (isFallingApart(state) ? 1 : 2) : 0,
      text: `Nobody here can ${CAN[craft]} any more. ${last.name} was the last who could, and ${gone}.`,
      causes: [
        { event: last.end!.event },
        { event: load.event },
        {
          fact: pupil
            ? `${pupil.name} had learned from ${last.female ? 'her' : 'him'} for ${spokenDays(state.clock.day - lesson!.since)}, and it takes years.`
            : known.length === 1
              ? `${last.name.split(' ')[0]} was the only one aboard who knew it, and had taught nobody.`
              : 'Nobody had begun to learn it in time.',
        },
        ...(stayed ? [{ fact: `${stayed} could do it too, and stayed at home.` }] : []),
      ],
      people: [last.id, ...(pupil ? [pupil.id] : [])],
    });
  }
}

/** Moves every lesson on, and ends those that are over, one way or the other. */
function goOnLearning(context: ColonyContext, load: LoadState): void {
  const { state } = context;
  const years = STEP_DAYS / DAYS_PER_YEAR;
  const isHere = (id: number | null): boolean => id !== null && state.people[id]!.end === null;
  load.lessons = load.lessons.filter((lesson) => {
    const { craft, teacher, pupil } = lesson;
    if (!isHere(pupil)) return false;
    // Whoever has had a teacher for a while goes on with the drawings, if there are any.
    if (teacher !== null && !isHere(teacher)) {
      const next = holders(state, craft).find(
        ({ id }) => !load.lessons.some((one) => one.teacher === id),
      );
      if (!next && !load.hasLibrary) return false;
      lesson.teacher = next?.id ?? null;
    }
    const pace =
      lesson.teacher === null
        ? BOOKS_ALONE
        : (load.hasLibrary ? WITH_BOOKS : 1) * (1.25 - 0.4 * state.people[lesson.teacher]!.skill);
    lesson.done += years / (LEARNING_YEARS * pace);
    if (lesson.done < 1) return true;
    const person = state.people[pupil]!;
    person.craft = craft;
    (load.known[craft] ??= []).push(pupil);
    const from = lesson.teacher === null ? null : state.people[lesson.teacher]!;
    const lost = load.lost[craft];
    record(state, {
      kind: 'knowledge',
      weight: lost !== undefined ? 2 : isUseful(context, craft) ? 1 : 0,
      text: from
        ? `${person.name} can now ${CAN[craft]}. ${from.name}${from.children.includes(pupil) ? `, ${person.female ? 'her' : 'his'} ${from.female ? 'mother' : 'father'},` : ''} has taught ${person.female ? 'her' : 'him'}.`
        : `${person.name} can ${CAN[craft]}, out of the books that the ship brought.`,
      causes: [
        ...(lost === undefined ? [] : [{ event: lost }]),
        ...(from ? [] : [{ event: load.event }]),
        { fact: `It took ${spokenDays(state.clock.day - lesson.since)}.` },
      ],
      people: [pupil, ...(from ? [from.id] : [])],
    });
    delete load.lost[craft];
    return false;
  });
}

/** Whether there is time for lessons: enough hands, and nobody hungry, cold, or out of breath. */
function hasTime({ clock, shortages, labor }: ColonyState): boolean {
  if (clock.day < FIRST_LESSON_DAY) return false;
  if (shortages.food || shortages.oxygen || shortages.water || shortages.warmth) return false;
  return labor.spare > HANDS_FOR_LESSONS;
}

function beginLessons(context: ColonyContext, load: LoadState): void {
  const { state } = context;
  if (state.clock.step % 9 !== 0 || !hasTime(state)) return;
  const wanted = 2 + Math.floor(living(state).length / 120);
  for (const craft of CRAFTS) {
    if (!isUseful(context, craft)) continue;
    const here = holders(state, craft);
    const lasting = here.filter((person) => ageYears(state, person) < OLD_TEACHER).length;
    const learning = load.lessons.filter((one) => one.craft === craft).length;
    if (lasting + learning >= wanted) continue;
    const teacher =
      here.find(({ id, health }) => health > 0.4 && !load.lessons.some((l) => l.teacher === id)) ??
      null;
    if (!teacher && (here.length > 0 || !load.hasLibrary || learning > 0)) continue;
    const pupil = pupilFor(state, craft, teacher);
    if (!pupil) return;
    load.lessons.push({
      craft,
      teacher: teacher?.id ?? null,
      pupil: pupil.id,
      since: state.clock.day,
      done: 0,
    });
    // One lesson at a time is as much as a council decides on in a season.
    return;
  }
}

/** Years that one maker needs for a set, and what it takes (invented). */
const MAKING: Record<keyof LoadState['sets'], { years: number; parts: number }> = {
  bits: { years: 1.2, parts: 700 },
  tools: { years: 3.5, parts: 3_000 },
  chips: { years: 9, parts: 6_000 },
};
/** Knowledge from which on somebody dares to build a line for chips, and with drawings. */
const DARES_CHIPS = { alone: 0.36, withDrawings: 0.28 } as const;
/** How much faster it goes with drawings. */
const FROM_DRAWINGS = 1.7;

/** Whoever can make tools makes the set that is missing, one after another. */
function makeSets(context: ColonyContext, load: LoadState): void {
  const { state } = context;
  const makers = holders(state, 'tools').length;
  if (makers === 0 || structuresOf(state, 'workshop').length === 0) return;
  const dares = load.hasLibrary ? DARES_CHIPS.withDrawings : DARES_CHIPS.alone;
  const next = (['tools', 'bits', 'chips'] as const).find((set) => {
    if (load.sets[set] >= 1) return false;
    if (set === 'bits') return load.crates.drill !== undefined && hasCraft(state, 'wells');
    if (set === 'chips') return hasCraft(state, 'chips') && state.society.technology > dares;
    return true;
  });
  if (!next) return;
  const { years, parts } = MAKING[next];
  load.making[next] +=
    (STEP_DAYS / DAYS_PER_YEAR / years) *
    state.power.industry *
    state.labor.workshops *
    Math.sqrt(makers) *
    (load.hasLibrary ? FROM_DRAWINGS : 1);
  if (load.making[next] < 1 || state.stocks.parts < parts * 1.5) return;
  move(state, 'building', { parts: -parts });
  load.making[next] = 0;
  load.sets[next] += 1;
  if (next !== 'chips') return;
  const [maker] = holders(state, 'tools');
  const barred = load.barred['electronics-works'];
  record(state, {
    kind: 'milestone',
    weight: 2,
    text: `${maker!.name} has built a line for chips, the first that was not made at home.`,
    causes: [
      ...(barred === undefined ? [] : [{ event: barred }]),
      {
        fact: load.hasLibrary
          ? 'The drawings that the ship brought show how.'
          : 'It took years of trying, with the tools of one workshop.',
      },
    ],
    people: [maker!.id],
  });
}

/** Years of medicine for one person that a surgeon makes in a year, for each clinic (invented). */
const HERBS_PER_CLINIC = 14;
/** How much more an outbreak uses up. */
const IN_AN_OUTBREAK = 5;

function useMedicine(context: ColonyContext, load: LoadState): void {
  const { state } = context;
  const years = STEP_DAYS / DAYS_PER_YEAR;
  const people = living(state).length;
  const made = hasCraft(state, 'surgery')
    ? HERBS_PER_CLINIC * structuresOf(state, 'clinic').length * (1 + 3 * state.society.technology)
    : 0;
  const used = people * (state.society.outbreak ? IN_AN_OUTBREAK : 1);
  const had = load.medicine > 0;
  load.medicine = Math.max(0, load.medicine + (made - used) * years);
  if (load.medicine > people * 2) load.noMedicine = null;
  if (!had || load.medicine > 0 || load.noMedicine !== null) return;
  load.noMedicine = record(state, {
    kind: 'milestone',
    weight: 2,
    text: `The last medicine from home is used up. ${people} people live here.`,
    causes: [
      ...(state.society.outbreak ? [{ event: state.society.outbreak.event }] : []),
      { event: load.event },
      ...(made > 0
        ? [{ fact: 'What the clinic makes out of plants is not enough for so many.' }]
        : whyNobody(state, 'surgery').filter((cause) => 'fact' in cause)),
    ],
  });
}

/** Chance that a sick harvest takes a whole kind of crop, for each share that is lost (invented). */
const LINE_LOST = 0.6;
/** Years in which somebody breeds a new kind (invented). */
const BREEDING_YEARS = 9;
const MOST_LINES = 4;

function keepSeeds(context: ColonyContext, load: LoadState): void {
  const { state } = context;
  const { blight } = state.farm;
  // Decided once for each sickness, on the day when it breaks out.
  if (blight && blight.startedDay === state.clock.day && load.seedLines > 0) {
    // The share itself is chance already, so nothing else has to be drawn.
    if (blight.share * LINE_LOST > 0.3) {
      load.seedLines -= 1;
      record(state, {
        kind: 'knowledge',
        weight: load.seedLines === 0 ? 2 : 1,
        text:
          load.seedLines === 0
            ? `The seed of the last good kind is sick. From now on, the beds give less.`
            : `One kind of crop is gone for good. ${load.seedLines} ${load.seedLines === 1 ? 'is' : 'are'} left.`,
        causes: [
          { event: blight.event },
          ...(load.crates['seed-vault'] ? [] : [{ event: load.event }]),
          {
            fact: load.crates['seed-vault']
              ? 'The vault had other kinds.'
              : 'No seed vault was aboard.',
          },
        ],
      });
    }
  }
  if (load.seedLines >= MOST_LINES || blight || !hasCraft(state, 'seeds')) return;
  // One breeder brings out a new kind every so many years, on days that everybody could count.
  const every = Math.round((BREEDING_YEARS * DAYS_PER_YEAR) / STEP_DAYS);
  if (state.clock.step % every !== 0) return;
  load.seedLines += 1;
  const breeder = holders(state, 'seeds')[0]!;
  record(state, {
    kind: 'knowledge',
    weight: load.seedLines === 1 ? 2 : 0,
    text: `${breeder.name} has bred a new kind of crop. The beds hold ${load.seedLines} now.`,
    causes: [{ fact: `${breeder.name} breeds seed that a sickness does not know.` }],
    people: [breeder.id],
  });
}

/** What the council would build and cannot, said once for as long as it is so. */
function noteBars(context: ColonyContext, load: LoadState): void {
  const { state } = context;
  if (state.clock.step % 6 !== 0) return;
  const wanted = new Map<StructureKind, EventCause[]>();
  const best = bestIfNobodyWereMissing(context);
  if (best !== null && best !== bestGenerator(context))
    wanted.set(best, [
      { fact: `Nothing would give them power more cheaply here than ${oneOf(best)}.` },
    ]);
  for (const { kind, reason, have } of assessNeeds(context))
    // One line for chips is enough to live by, so nobody mourns a second one.
    if (kind === 'electronics-works' && have > 0) continue;
    else if (kind in SET_FOR || (kind in CRAFT_FOR && state.supply.reactorKits > 0))
      wanted.set(kind, [{ fact: reason }]);
  for (const kind of new Set([
    ...Object.keys(SET_FOR),
    ...Object.keys(CRAFT_FOR),
  ]) as Set<StructureKind>) {
    const bar = barTo(state, kind);
    if (bar === null) {
      delete load.barred[kind];
      continue;
    }
    const reasons = wanted.get(kind);
    if (!reasons || load.barred[kind] !== undefined) continue;
    const label = STRUCTURE_TYPES[kind].label.toLowerCase();
    const wish = `The council wants ${standing(state, kind).length > 0 ? `another ${label}` : oneOf(kind)}, and`;
    const said = eventsOf(state, 'decision').some(({ text }) => text.startsWith(wish));
    load.barred[kind] = record(state, {
      kind: 'decision',
      weight: said ? 0 : 2,
      text: `${wish} ${bar === 'craft' ? 'nobody here can build one' : 'there is nothing to build it with'}.`,
      causes: [...whyBarred(state, kind, bar), ...reasons],
    });
  }
}

export const craftsSystem: ColonySystem = {
  id: 'crafts',
  purpose: 'Keeps what home alone can give: crafts, tools, medicine, and seed.',
  reads: [
    'clock',
    'structures',
    'labor',
    'power',
    'society',
    'shortages',
    'farm',
    'supply',
    'projects',
    'site',
    'air',
    'rules',
    'environment',
    'ship',
  ],
  writes: ['load', 'people', 'stocks', 'flows', 'log'],
  step(context) {
    const { load } = context.state;
    if (!load || living(context.state).length === 0) return;
    keepCount(context, load);
    goOnLearning(context, load);
    beginLessons(context, load);
    makeSets(context, load);
    useMedicine(context, load);
    keepSeeds(context, load);
    noteBars(context, load);
  },
};
