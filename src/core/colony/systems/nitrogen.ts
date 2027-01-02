/** Nitrogen, the part of the air that nobody can make: what is won, what is lost, what it costs. */

import {
  dailyNitrogenLoss,
  fillingOf,
  leastFilling,
  loseAir,
  nitrogenCapacity,
  nitrogenFor,
  nitrogenInIce,
  nitrogenNeeded,
  nitrogenSource,
  nitrogenWanted,
  oxygenShare,
  roomsInStore,
  yearsOfNitrogen,
} from '../air.ts';
import { shipTrouble } from '../burden.ts';
import {
  countOf,
  endStructure,
  eventsOf,
  listOf,
  living,
  move,
  pluralOf,
  record,
  spokenDays,
  standing,
  typeOf,
} from '../colony.ts';
import { FOOD_USE, STRUCTURE_TYPES, kindsWhere } from '../content.ts';
import { pumpWork } from '../pumps.ts';
import { updateShortage } from '../trouble.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonySystem,
  type EventCause,
  type Structure,
  type StructureKind,
} from '../types.ts';
import { greenhousesFor } from './planner.ts';
import { SAVED_SHARE } from './retreat.ts';

/** The council looks at the tanks every month, and at the houses once a year. */
const REVIEW_STEPS = 3;
const CLOSING_STEPS = 36;
/** For how long a deadly fire rules what people dare (invented). */
const FEAR_YEARS = 18;
/** People to a house when a careful council has to close some. */
const CLOSEST_LIVING = 6.8;
/** Food that the beds must still be able to grow, relative to what people eat. The planner builds
 * new ones below about 1.25, and nobody closes what would be built again. */
const MOST_FOOD = 1.35;

function tonnes(kilograms: number): string {
  return countOf(Math.max(1, Math.round(kilograms / 1000)), 'tonne');
}

/** Where the nitrogen went, in tonnes, for people who ask why. */
function tally(context: ColonyContext): EventCause {
  const { flows } = context.state;
  const lost = ['nitrogen leaked', 'nitrogen lost in the beds', 'nitrogen lost through holes']
    .map((reason) => -(flows[reason]?.nitrogen ?? 0))
    .reduce((sum, amount) => sum + amount, 0);
  const landed = flows['ship cargo']?.nitrogen ?? 0;
  const won = flows['nitrogen won']?.nitrogen ?? 0;
  const gained =
    landed + won < 1000
      ? 'and nothing here replaces it'
      : won > landed
        ? `and the colony has won ${tonnes(won)}`
        : `and ships have brought ${tonnes(landed)}`;
  return { fact: `Leaks and airlocks have cost ${tonnes(lost)} of nitrogen so far, ${gained}.` };
}

/** Why there is too little, the latest turn first. */
function reasons(context: ColonyContext): EventCause[] {
  const { air } = context.state;
  return [
    ...shipTrouble(context.state),
    ...[air.strict ?? air.origin].flatMap((event) => (event === null ? [] : [{ event }])),
    tally(context),
  ];
}

/** Says in the first weeks what this world lacks, long before anyone misses it. */
function announce(context: ColonyContext): void {
  const { state, facts } = context;
  if (state.clock.step !== 2) return;
  const source = nitrogenSource(facts);
  if (source === 'air') return;
  const rock = 'The rock here holds none, and there is hardly any air outside.';
  state.air.origin = record(state, {
    kind: 'milestone',
    weight: 1,
    text:
      source === 'none'
        ? 'Most of the air in the rooms is nitrogen, and it came with the ship. This world has none to replace it.'
        : 'Most of the air in the rooms is nitrogen. Here it has to be dug out of the ground.',
    causes: [
      {
        fact:
          source === 'none'
            ? rock
            : source === 'frost'
              ? 'The air of this world lies frozen on the ground.'
              : 'The old ice holds a little ammonia, about one part in a hundred.',
        always: true,
      },
    ],
  });
}

function exchange(context: ColonyContext): void {
  const { state } = context;
  const wanted = nitrogenWanted(context);
  const inIce = nitrogenInIce(context.facts);
  const { digging, lifeSupport } = state.power;
  const won = Math.min(
    wanted,
    nitrogenCapacity(context),
    // Out of ice comes no more than what was dug, and paid for, today.
    inIce > 0 ? pumpWork(context).dug * digging * lifeSupport * inIce : Infinity,
  );
  state.air.wonPerDay = won;
  if (won > 0) move(state, 'nitrogen won', { nitrogen: won * STEP_DAYS });
  const { leaks, beds } = dailyNitrogenLoss(context);
  const lose = (reason: string, daily: number): void => {
    const amount = Math.min(state.stocks.nitrogen, daily * STEP_DAYS);
    if (amount > 0) move(state, reason, { nitrogen: -amount });
  };
  lose('nitrogen leaked', leaks);
  lose('nitrogen lost in the beds', beds);
}

/** Tightens the rules before the tanks are empty, and lifts them when there is plenty. */
function reviewRules(context: ColonyContext): void {
  const { state, facts } = context;
  const { air } = state;
  const years = yearsOfNitrogen(context);
  const ships = state.supply.nextShipDay !== null;
  const turn = facts.supply?.intervalYears ?? 0;
  const patience = ships ? 1 + turn : 10 + 25 * state.society.caution;
  if (air.strict === null && years < patience) {
    air.strict = record(state, {
      kind: 'decision',
      weight: 1,
      text: 'The council has every seal checked and every use of an airlock counted, to save nitrogen.',
      causes: [
        ...shipTrouble(state),
        ...(air.origin === null ? [] : [{ event: air.origin }]),
        tally(context),
        { fact: `At this rate the tanks are empty in ${spokenDays(years * DAYS_PER_YEAR)}.` },
      ],
    });
  } else if (
    air.strict !== null &&
    // Where every kilogram came by ship, nobody ever lifts such a rule.
    nitrogenSource(facts) !== 'none' &&
    years === Infinity &&
    air.filling === 1 &&
    state.clock.day - state.log[air.strict]!.day > 15 * DAYS_PER_YEAR
  ) {
    record(state, {
      kind: 'decision',
      weight: 0,
      text: 'The tanks are full of nitrogen, and the council lifts the strict rules at the airlocks.',
      causes: [{ event: air.strict }],
    });
    air.strict = null;
  }
  if (air.asked === null && ships && years < 2 + 2 * turn) {
    air.asked = record(state, {
      kind: 'decision',
      weight: 1,
      text: 'The council asks for nitrogen on every ship. Something else has to stay behind for it.',
      causes: [...(air.strict === null ? [] : [{ event: air.strict }]), tally(context)],
    });
  }
}

/** Stops new buildings while there is nothing to fill them with. */
function reviewGrowth(context: ColonyContext): void {
  const { state } = context;
  const { air } = state;
  const rooms = roomsInStore(context, 'house', leastFilling(state));
  if (air.noNewRooms === null && rooms < 1) {
    air.noNewRooms = record(state, {
      kind: 'decision',
      weight: 1,
      text: 'The council builds no more houses. There is no nitrogen left to fill them.',
      causes: reasons(context),
    });
  } else if (
    air.noNewRooms !== null &&
    rooms >= 4 &&
    // Whoever closes houses in one year does not build new ones in the next.
    air.filling === 1 &&
    state.clock.day - state.log[air.noNewRooms]!.day > 3 * DAYS_PER_YEAR
  ) {
    record(state, {
      kind: 'decision',
      weight: 1,
      text: 'There is nitrogen for new houses again.',
      causes: [{ event: air.noNewRooms }],
    });
    air.noNewRooms = null;
  }
}

/** Halls of which a town may have too many, the least missed first. */
const CLOSED_FIRST = kindsWhere(
  ({ wanted, roomCubicMeters }) => wanted !== 'planner.ts' && roomCubicMeters > 0,
).sort((a, b) => (STRUCTURE_TYPES[a].overboard ?? 0) - (STRUCTURE_TYPES[b].overboard ?? 0));

/**
 * What the colony could live without, the least missed first. It never closes what the planner
 * would build again. Workshops stay, because without parts everything else ends as well.
 */
function spareRooms(context: ColonyContext): Structure[] {
  const { state } = context;
  const people = living(state).length;
  const spare = (kind: StructureKind, kept: number): Structure[] => {
    const all = [...standing(state, kind)].sort(
      (a, b) =>
        Number(b.status === 'working') - Number(a.status === 'working') ||
        b.condition - a.condition ||
        a.id - b.id,
    );
    return all.slice(Math.ceil(kept)).reverse();
  };
  return [
    ...CLOSED_FIRST.flatMap((kind) => {
      const { wanted } = STRUCTURE_TYPES[kind];
      return wanted === 'planner.ts' ? [] : spare(kind, 1 + Math.floor(people / wanted.each));
    }),
    ...spare('greenhouse', greenhousesFor(state, people * FOOD_USE * MOST_FOOD)),
    ...spare('house', people / CLOSEST_LIVING),
  ];
}

const GIVEN_ON = 'air goes to the rooms that stay open.';
const NOTHING_TO_CLOSE = 'There is nothing left to close.';

/**
 * Says once that the council has run out of rooms to give up. From here on the share of oxygen
 * only rises, whatever anyone decides.
 */
function tellOfTheLimit(context: ColonyContext): void {
  const { state } = context;
  if (eventsOf(state, 'decision').some((event) => event.text.startsWith(NOTHING_TO_CLOSE))) return;
  const percent = Math.round(100 * oxygenShare(state.air.filling));
  record(state, {
    kind: 'decision',
    weight: 2,
    text: `${NOTHING_TO_CLOSE} Every room that is left is a home, a bed of crops, or a workshop.`,
    causes: [
      ...reasons(context),
      { fact: `The air holds ${percent}% oxygen, and it will hold more every year.` },
    ],
  });
}

/** Closes rooms and gives their air to the others. */
function closeRooms(context: ColonyContext): void {
  const { state } = context;
  const least = leastFilling(state);
  if (state.air.filling >= least) return;
  // A little more than needed, so that the question does not come up again next year.
  let surplus = nitrogenNeeded(state) - state.stocks.nitrogen / Math.min(1, least + 0.06);
  const most = 1 + Math.floor(standing(state, 'house').length / 4);
  const closed: Structure[] = [];
  for (const structure of spareRooms(context)) {
    if (surplus <= 0 || closed.length >= most) break;
    closed.push(structure);
    surplus -= nitrogenFor(structure.kind);
  }
  if (closed.length === 0) {
    tellOfTheLimit(context);
    return;
  }
  const counts = new Map<StructureKind, number>();
  for (const { kind } of closed) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  const names = [...counts].map(([kind, count]) => {
    const { label } = STRUCTURE_TYPES[kind];
    const name = label.toLowerCase();
    if (count > 1) return `${count} ${pluralOf(label)}`;
    return `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}`;
  });
  let parts = 0;
  let electronics = 0;
  for (const structure of closed) {
    const share = SAVED_SHARE * (0.4 + 0.6 * structure.condition);
    parts += typeOf(structure).parts * share;
    electronics += structure.electronics * share;
  }
  move(state, 'salvaged', { parts, electronics });
  const { fire, noNewRooms } = state.air;
  const percent = Math.round(100 * oxygenShare(state.air.filling));
  // The first time is news, and so is every time after a fire or when a whole street goes.
  const before = eventsOf(state, 'abandoned').findLast((event) => event.text.includes(GIVEN_ON));
  const known = before !== undefined && (fire === null || before.id > fire);
  const event = record(state, {
    kind: 'abandoned',
    weight: closed.length > 3 ? 2 : known ? 0 : 1,
    text: `The council closes ${listOf(names)}. ${closed.length > 1 ? 'Their' : 'Its'} ${GIVEN_ON}`,
    causes: [
      ...(fire === null ? [] : [{ event: fire }]),
      ...(noNewRooms === null ? [] : [{ event: noNewRooms }]),
      { fact: `The air already holds ${percent}% oxygen, and more would burn.` },
    ],
    structures: closed.map(({ id }) => id),
  });
  for (const structure of closed) {
    // The pumps cannot reach the last tenth.
    loseAir(context, structure, 0.1);
    endStructure(state, structure, 'taken apart', event);
  }
}

export const nitrogenSystem: ColonySystem = {
  id: 'nitrogen',
  purpose: 'Follows the nitrogen in the air, which leaks away and which nobody can make.',
  reads: [
    'clock',
    'people',
    'structures',
    'labor',
    'power',
    'society',
    'supply',
    'site',
    'projects',
    'ship',
  ],
  writes: ['air', 'stocks', 'flows', 'structures', 'shortages', 'log'],
  step(context) {
    const { state, facts } = context;
    if (facts.breathable || living(state).length === 0) return;
    const { air } = state;
    announce(context);
    exchange(context);
    air.filling = fillingOf(state);
    if (air.fire !== null && state.clock.day - state.log[air.fire]!.day > FEAR_YEARS * 365)
      air.fire = null;
    if (state.clock.step % REVIEW_STEPS === 0) {
      reviewRules(context);
      reviewGrowth(context);
    }
    if (state.clock.step % CLOSING_STEPS === 0) {
      closeRooms(context);
      air.filling = fillingOf(state);
    }
    updateShortage(context, {
      kind: 'nitrogen',
      depth: 1 - air.filling,
      threshold: 0.15,
      begins:
        'There is too little nitrogen for all the rooms. The share of oxygen rises, and everything burns more easily.',
      ends: 'The rooms are filled with ordinary air again.',
      causes: () => reasons(context),
      otherwise: 'Nitrogen leaks away, and nobody can make it.',
    });
  },
};
