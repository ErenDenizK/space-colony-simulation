/**
 * What the shared colony says to somebody who opens the page: what became of the people that they
 * had looked at, and of the town, since they were here.
 *
 * A list of events would be empty every second week, and it would read like a report. So the page
 * speaks of people first, says at most four things, and says nothing about what is still to come.
 */

import { listOf, structureName, tradeOn } from '../core/colony/colony.ts';
import {
  DAYS_PER_YEAR,
  type ColonyEvent,
  type ColonyState,
  type Person,
} from '../core/colony/types.ts';
import {
  COLONY_DAYS_PER_DAY,
  landingMillis,
  lastStepDay,
  millisOfDay,
  sharedDay,
  type SharedPlan,
  type Landing,
} from '../core/shared.ts';
import {
  aboardOn,
  builtBetween,
  nightsLeft,
  newestWork,
  proudOf,
  sharesOf,
  sleepsAboard,
} from './building-words.ts';
import { isHere } from './known.ts';
import { HOW_ONE_DIES } from './people.ts';
import { endOf, populationOn } from './timeline.ts';

/** What a browser remembers of the last visit. It never leaves the device. */
export interface Visit {
  /** The landing of the colony that was visited. */
  begins: string;
  /** The day of the colony, with its fraction. */
  day: number;
  /** Whose window the eye ended at, if it went down to one. */
  person: number | null;
}

/** Where a line leads to. */
export interface Moment {
  readonly day: number;
  /** Number of the event in the log that the line tells of, or null. */
  readonly event: number | null;
  /** The person whom it tells of, or null where it is about the town. */
  readonly person: number | null;
}

/** The words on top of the page. */
export interface Greeting {
  /** When somebody was here, or what this place is. */
  opening: string;
  /** At most four, the closest to the visitor first. */
  lines: string[];
  /** The moment of each line, or null for one that has none. */
  moments?: readonly (Moment | null)[];
  /** A word about the page itself. It is the last one of the lines as well. */
  note?: string;
}

/** One line with the moment that it leads to. */
export interface Line {
  readonly text: string;
  readonly moment: Moment | null;
}

const momentOf = ({ day, id }: ColonyEvent): Moment => ({ day, event: id, person: null });

const SMALL = [
  'no',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
];
const inWords = (count: number): string => SMALL[count] ?? count.toLocaleString('en-US');
const capital = (text: string): string => `${text[0]!.toUpperCase()}${text.slice(1)}`;
const counted = (count: number, one: string, many = `${one}s`): string =>
  count === 1 ? `${/^[aeiou]/.test(one) ? 'an' : 'a'} ${one}` : `${inWords(count)} ${many}`;

const first = (person: Person): string => person.name.split(' ')[0]!;
const ageOn = (person: Person, day: number): number =>
  Math.floor((day - person.bornDay) / DAYS_PER_YEAR);
const homeOn = (person: Person, day: number): number | null =>
  person.homes.findLast((home) => home.day <= day)?.house ?? null;
const she = (person: Person): string => (person.female ? 'she' : 'he');
const her = (person: Person): string => (person.female ? 'her' : 'his');
const childWord = (child: Person): string => (child.female ? 'daughter' : 'son');

/** A stretch of the colony's time, as somebody would say it: "a month", "seven months". */
function stretch(days: number): string {
  if (days < 25) return counted(Math.max(1, Math.round(days)), 'day');
  if (days < 340) return counted(Math.round(days / 30.4), 'month');
  return counted(Math.max(1, Math.round(days / DAYS_PER_YEAR)), 'year');
}

const isOne = (stretchOfTime: string): boolean => /^an? /.test(stretchOfTime);

/** The real date of a moment where the visitor is. */
function dateOf(millis: number): string {
  return new Date(millis).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

/** How many midnights lie between two moments where the visitor is. */
function midnightsBetween(before: number, now: number): number {
  const dayOf = (millis: number): number =>
    Math.floor((millis - new Date(millis).getTimezoneOffset() * 60_000) / 86_400_000);
  return dayOf(now) - dayOf(before);
}

/** Says how long ago somebody was here, by the days of their own calendar. */
export function whenItWas(before: number, now: number): string {
  const days = midnightsBetween(before, now);
  if (days <= 0) return 'You were here today.';
  if (days === 1) return 'You were here yesterday.';
  if (days < 60) return `You were here ${inWords(days)} days ago.`;
  if (days < 700) return `You were here ${inWords(Math.round(days / 30.4))} months ago.`;
  return `You were here ${inWords(Math.round(days / 365))} years ago.`;
}

/** When somebody was last with a colony of their own, by a day of that colony. */
export function lastSeenWords(plan: SharedPlan, day: number, now: number): string {
  return whenItWas(millisOfDay(plan, day, plan.daysPerDay), now).replace(' here ', ' there ');
}

/** What is said of a colony of one's own, before one goes there, once nobody lives in it. */
export function endedWords(day: number): string {
  const years = Math.max(1, Math.round(day / DAYS_PER_YEAR));
  return `Nobody lives there now. It came to its end after ${counted(years, 'year')} of theirs.`;
}

/** The people of the town as somebody finds them who was last here on one day and comes on another. */
interface Absence {
  state: ColonyState;
  from: number;
  to: number;
  /** Everybody whose news has been told, so that nobody is named twice for the same thing. */
  told: Set<number>;
  /** Events that have been told as part of somebody's life. */
  blows: Set<number>;
}

function peopleOf({ people }: ColonyState, ids: readonly number[]): Person[] {
  return ids.map((id) => people[id]).filter((one) => one !== undefined);
}

const during = ({ from, to }: Absence, day: number): boolean => day > from && day <= to;

/** Who lives in a house now, those first who are closest to somebody who has gone. */
function heirsOf(absence: Absence, person: Person): Person[] {
  const { state, to } = absence;
  const house = homeOn(person, to);
  if (house === null) return [];
  const partner = person.partners.at(-1)?.id;
  const nearness = (other: Person): number =>
    other.id === partner ? 0 : person.children.includes(other.id) ? 1 : 2;
  return state.people
    .filter((other) => other !== person && isHere(other, to) && homeOn(other, to) === house)
    .sort((a, b) => nearness(a) - nearness(b) || a.bornDay - b.bornDay);
}

/** What a home is like after its owner has gone. */
function afterwards(absence: Absence, person: Person): string {
  const [heir] = heirsOf(absence, person);
  const { state, to } = absence;
  if (sleepsAboard(state, homeOn(person, to), Math.min(to, person.end?.day ?? to))) return '';
  if (!heir) return 'Nobody lives there now.';
  absence.told.add(heir.id);
  if (heir.id === person.partners.at(-1)?.id) return `${heir.name} still lives there.`;
  if (person.children.includes(heir.id))
    return `${capital(her(person))} ${childWord(heir)} ${first(heir)} lives there now.`;
  return `${heir.name} lives there now.`;
}

/** What became of the person whose window somebody had looked into, or null if nothing did. */
/** The last vote up to a day. Whoever won an earlier one leads no more. */
const lastVoteOf = ({ state, to }: Absence): ColonyEvent | undefined =>
  state.log.findLast(({ kind, day }) => kind === 'election' && day <= to);

function changeFor(absence: Absence, person: Person): string | null {
  const { state, from, to, told } = absence;
  const known = `${person.name}, whose window you looked into,`;
  const { end } = person;
  if (end && end.day <= to) {
    const long = to - end.day > 2 * DAYS_PER_YEAR ? ` ${stretch(to - end.day)} ago` : '';
    const gone =
      end.kind === 'left'
        ? `${known} went home by ship${long}.`
        : `${known} died${long}${end.cause === 'old age' ? '' : ` ${HOW_ONE_DIES[end.cause!]}`}. ${capital(she(person))} was ${ageOn(person, end.day)}.`;
    return `${gone} ${afterwards(absence, person)}`.trimEnd();
  }

  const ill = aboutTheirIllness(absence, person);
  const mate = coupleSince(absence, person);
  const loss = aboutTheirLoss(absence, person);
  if (loss) {
    // Both can be true of somebody, and neither takes anything from the loss.
    if (mate && !ill) told.add(mate.id);
    const more = ill ?? (mate ? `and ${mate.name} are a couple now.` : null);
    return [`${known} ${loss}`, ...(more ? [`${capital(she(person))} ${more}`] : [])].join(' ');
  }
  if (ill) return `${known} ${ill}`;
  const born = peopleOf(state, person.children).filter(
    (child) => during(absence, child.bornDay) && isHere(child, to),
  );
  if (born.length > 0) {
    for (const child of born) told.add(child.id);
    if (born.length === 1) return `${known} has a ${childWord(born[0]!)} now, ${first(born[0]!)}.`;
    return `${known} has ${inWords(born.length)} more children now, ${listOf(born.map(first))}.`;
  }
  if (mate) {
    told.add(mate.id);
    return `${known} and ${mate.name} are a couple now.`;
  }
  const vote = lastVoteOf(absence);
  if (vote && during(absence, vote.day) && vote.people[0] === person.id)
    return `${known} leads the council now.`;
  const grandchild = peopleOf(
    state,
    peopleOf(state, person.children).flatMap((child) => child.children),
  ).find((one) => during(absence, one.bornDay) && isHere(one, to));
  if (grandchild) {
    told.add(grandchild.id);
    return `${known} has a grand${childWord(grandchild)} now, ${first(grandchild)}.`;
  }
  const broken = aboutTheirHouse(absence, person);
  if (broken) return broken;
  const [then, now] = [homeOn(person, from), homeOn(person, to)];
  if (then !== now && now !== null) {
    if (!sleepsAboard(state, then, from)) return `${known} has moved to another house.`;
    const isTheirs = sharesOf(state, person.id, to).some(
      ({ site }) => site.plot === state.structures[now]!.plot,
    );
    return `${known} has moved from the ship into ${structureName(state.structures[now]!)}${isTheirs ? `, which ${she(person)} helped to build` : ''}.`;
  }

  const age = ageOn(person, to);
  if (age >= GROWN_UP && ageOn(person, from) < GROWN_UP && tradeOn(person, to))
    return `${known} ${atWork(person, to)}.`;
  const latest = sharesOf(state, person.id, to).findLast(({ isLead }) => isLead);
  if (latest && latest.last > from) return `${known} ${proudOf(state, person.id, to)[0]}.`;
  return null;
}

/** The partner whom somebody has found in the absence, or null. */
function coupleSince(absence: Absence, { partners }: Person): Person | null {
  const bond = partners.at(-1);
  if (!bond || bond.until !== null || !during(absence, bond.from)) return null;
  return absence.state.people[bond.id]!;
}

/**
 * Everybody of their own whom somebody has lost, as the end of "Ada Kim ...", or null. Whoever
 * comes back hears of all of them at once: a second child must not stand among the strangers.
 */
function aboutTheirLoss(absence: Absence, person: Person): string | null {
  const { state, told } = absence;
  const bond = person.partners.findLast(
    ({ until, end }) => until !== null && end !== null && during(absence, until),
  );
  const partner = bond ? state.people[bond.id]! : null;
  const children = peopleOf(state, person.children).filter(
    ({ end }) => end?.kind === 'died' && during(absence, end.day),
  );
  for (const one of [...(partner ? [partner] : []), ...children]) told.add(one.id);
  const [child] = children;
  const areTheirs = children.every(({ parents }) => parents?.includes(partner?.id ?? -1));
  const names = (whose: string): string =>
    children.length === 1
      ? `${whose} ${childWord(child!)} ${first(child!)}`
      : `${whose} ${inWords(children.length)} children ${listOf(children.map(first))}`;
  if (partner && bond!.end === 'left') {
    const stayed = `stayed when ${first(partner)} went home by ship`;
    return child ? `${stayed}, and has lost ${names(her(person))}.` : `${stayed}.`;
  }
  if (partner) {
    const died = `has lost ${first(partner)}, who died ${HOW_ONE_DIES[partner.end!.cause!]}`;
    return child ? `${died}, and ${names(areTheirs ? 'their' : her(person))}.` : `${died}.`;
  }
  if (!child) return null;
  return children.length === 1
    ? `has lost ${names(her(person))}.`
    : `has lost ${inWords(children.length)} children, ${listOf(children.map(first))}.`;
}

/** An illness that began or ended in somebody's absence, as the end of "Ada Kim ...", or null. */
function aboutTheirIllness({ state, from, to }: Absence, person: Person): string | null {
  const event = state.log.findLast(
    ({ kind, day, people }) =>
      (kind === 'illness' || kind === 'illness-ended') && day <= to && people[0] === person.id,
  );
  if (event?.kind === 'illness') {
    const medic = state.people[event.people[1] ?? -1];
    const care = medic
      ? ` ${medic.name}, a medic, looks after ${person.female ? 'her' : 'him'}.`
      : '';
    return `is seriously ill.${care}`;
  }
  return event && event.day > from ? 'was seriously ill, and is well again.' : null;
}

/** Somebody for whom nothing changed but the years. */
function stillThere(absence: Absence, person: Person): string {
  const { state, from, to } = absence;
  const still = `${person.name} is still there.`;
  const grew = (one: Person): boolean => ageOn(one, from) < ageOn(one, to);
  const child = peopleOf(state, person.children).findLast(
    (one) => isHere(one, to) && ageOn(one, to) < GROWN_UP && grew(one),
  );
  if (child)
    return `${still} ${capital(her(person))} ${childWord(child)} ${first(child)} is ${inWords(ageOn(child, to))} now.`;
  const bond = person.partners.at(-1);
  const years = bond?.until === null ? roundYears(absence, bond.from, 5) : null;
  if (bond && years)
    return `${still} ${capital(she(person))} and ${first(state.people[bond.id]!)} have been together for ${inWords(years)} years.`;
  // What somebody has done here says more about them than their age. Whoever comes every day hears
  // first what is new, then of a birthday, and then of one building after the other.
  const proud = proudOf(state, person.id, to);
  const turn = Math.floor(to / (DAYS_PER_YEAR / 2)) % (proud.length + 1);
  const work = newestWork(state, person.id, from, to) ?? (grew(person) ? null : proud[turn]);
  if (work) return `${still} ${capital(she(person))} ${work}.`;
  return `${still} ${capital(she(person))} is ${inWords(ageOn(person, to))}${grew(person) ? ' now' : ''}.`;
}

/** A round number of years since a day that was reached in somebody's absence, or null. */
function roundYears({ from, to }: Absence, since: number, step: number): number | null {
  const years = Math.floor((to - since) / DAYS_PER_YEAR / step) * step;
  return years > 0 && since + years * DAYS_PER_YEAR > from ? years : null;
}

/** What can break a house from outside, and how people speak of it. */
const BLOWS: Partial<Record<ColonyEvent['kind'], string>> = {
  quake: 'when the ground shook',
  impact: 'when a rock came down',
  storm: 'in a storm',
};

/** The house behind the window has been hit. Then it is their story, and not one of the town. */
function aboutTheirHouse(absence: Absence, person: Person): string | null {
  const { state, from, to, blows } = absence;
  const house = state.structures[homeOn(person, from) ?? -1];
  const blow =
    house &&
    state.log.findLast(
      ({ day, kind, structures }) =>
        during(absence, day) && kind in BLOWS && structures.includes(house.id),
    );
  if (!house || !blow) return null;
  blows.add(blow.id);
  const whole = house.timeline.findLast(({ day }) => day <= to)?.status === 'working';
  const away = person.homes.some(
    ({ day, house: other }) => during(absence, day) && other !== house.id,
  );
  const back = homeOn(person, to) === house.id;
  const now = !back
    ? `${capital(she(person))} lives in another one now.`
    : !whole
      ? 'It is not mended yet.'
      : away
        ? `It is mended, and ${she(person)} is back.`
        : 'It is mended now.';
  return `${person.name} is still there. ${capital(her(person))} house cracked ${BLOWS[blow.kind]}. ${now}`;
}

/** Age at which children begin to work, as in the rules. */
const GROWN_UP = 16;

/** What a child has become who works now. */
function atWork(person: Person, day: number): string {
  const trade = tradeOn(person, day);
  return `is grown up now, and works as ${trade === 'engineer' ? 'an' : 'a'} ${trade}`;
}

/** Turns a sentence of the log, which stands in the present, into one about the past. */
const PAST: readonly (readonly [RegExp, string])[] = [
  [/\bis born\b/, 'was born'],
  [/\bmoves? from the ship\b/, 'moved from the ship'],
  [/\bmoves? in with them\b/g, 'moved in with them'],
  [/\bNobody can build now\. There are\b/, 'For a while, nobody could build. There were'],
  [/\bcome down the ramp\b/, 'came down the ramp'],
  [/\bleaves the ship\b.*/, 'left the ship.'],
  [/\bbegins to build\b/, 'began to build'],
  [/ leads it, at\b/, ' led it, at'],
  [/\bis the last to leave it\b/, 'was the last to leave it'],
  [/\bare used up\b/, 'were used up'],
  [/\bflies home\b/, 'flew home'],
  [/\bhas burned its fuel\b/, 'had burned its fuel'],
  [/\bThere is no house yet\b/, 'There was no house yet'],
  [/\b(people|person) sleeps?\b/, '$1 slept'],
  [/\bha(?:ve|s) to move in\b/, 'had to move in'],
  [/\bis back and takes\b/, 'came back and took'],
  [/\bis back in\b/, 'came back to'],
  [/\bcomes back with\b/, 'came back with'],
  [/\bPlants sicken\b/, 'Plants fell ill'],
  [/\bbeds sicken\b/, 'beds sickened'],
  [/\bbeds are sown, and it is\b/, 'beds were sown, and it was'],
  [/\bstay under cover\b/, 'stayed under cover'],
  [/\btakes\b/, 'took'],
  [/\bshakes\b/, 'shook'],
  [/\bcrack\b/, 'cracked'],
  [/\bcracks\b/, 'cracked'],
  [/\brises and hides\b/, 'rose and hid'],
  [/\brises\b/, 'rose'],
  [/\bspreads\b/, 'spread'],
  [/\bflares\b/, 'flared'],
  [/\bburn out\b/, 'burned out'],
  [/\bpeople die\b/, 'people died'],
  [/\bdies\b/, 'died'],
  [/\bloses its air\b/, 'lost its air'],
  [/\bruns out\b/, 'ran out'],
  [/\bdoes not close\b/, 'did not close'],
  [/\bcreeps\b/, 'crept'],
  [/\bis carried\b/, 'was carried'],
  [/\bis lost\b/, 'was lost'],
  [/\bThe program ends\b/, 'The program ended'],
  [/\bvotes\b/, 'voted'],
  [/\basks for a rule and gets it\b/, 'asked for a rule and got it'],
  [/\bis sinking\b/, 'sank'],
  [/\bcan no longer\b/, 'could no longer'],
  [/\bFamilies share\b/, 'Families shared'],
  [/\bare empty\b/, 'were empty'],
  [/\bis elected to lead\b.*/, 'leads the council now.'],
  [/\bis not enough\b/, 'was not enough'],
  [/\bare not enough\b/, 'were not enough'],
  [/\bswitches off what it can do\b/, 'switched off what it could do'],
  [/\bare running out\b/, 'ran out'],
  [/\bare being shared out\b/, 'were shared out'],
  [/\bgives up\b/, 'gave up'],
  [/\bkeeps their\b/, 'kept their'],
  [/\bdraws together\b/, 'drew together'],
  [/\bbreaks down\b.*/, 'broke down.'],
];

export function inThePast(text: string): string {
  return capital(
    PAST.reduce((said, [now, then]) => said.replace(now, then), text).replace(
      /\b(\d{1,2})(?= (?:people|buildings?|houses|machines)\b)/g,
      (count) => inWords(Number(count)),
    ),
  );
}

/** Small things that somebody who was away wants to hear of. Of other kinds, only serious ones. */
const SMALL_NEWS: ReadonlySet<ColonyEvent['kind']> = new Set([
  'outbreak',
  'milestone',
  'knowledge',
  'election',
]);
/** What is told in another place, or is no news to anyone who comes from far away. */
const NO_NEWS: ReadonlySet<ColonyEvent['kind']> = new Set(['landing', 'birth', 'built', 'end']);
/** Colony days after which two things have happened that are worth a line, and not only one. */
const LONG_ABSENCE = 100;
/** Years after which one blow is only one of many, and the first generation has grown old. */
const HALF_A_LIFE = 10;

/** The most serious things that happened, in their order. At most one of each kind. */
function newsOf(absence: Absence): Line[] {
  const { state, from, to, told, blows } = absence;
  const known = (event: ColonyEvent): boolean =>
    event.people.length > 0 && event.people.every((id) => told.has(id));
  const lastVote = lastVoteOf(absence);
  const all = state.log.filter(
    (event) =>
      during(absence, event.day) &&
      event.weight > (SMALL_NEWS.has(event.kind) ? 0 : 1) &&
      !NO_NEWS.has(event.kind) &&
      !blows.has(event.id) &&
      // Only the last one who was elected leads.
      !(event.kind === 'election' && event !== lastVote) &&
      // Whoever dies alone is named below.
      !(event.kind === 'death' && event.people.length < 2) &&
      !known(event),
  );
  const away = to - from;
  // While the town is being built, what was finished gets a line of its own.
  const isSettling = aboardOn(state, from) > 0;
  const most = away > LONG_ABSENCE && away < HALF_A_LIFE * DAYS_PER_YEAR && !isSettling ? 2 : 1;
  const chosen: ColonyEvent[] = [];
  const toll = (event: ColonyEvent): number =>
    10 * event.weight + (event.kind === 'death' ? Math.min(9, event.people.length) : 0);
  for (const event of [...all].sort((a, b) => toll(b) - toll(a) || b.id - a.id)) {
    if (chosen.length >= most) break;
    // One small thing is enough to say, and nothing small beside something serious.
    if (chosen.length > 0 && event.weight < 2) break;
    if (!chosen.some(({ kind }) => kind === event.kind)) chosen.push(event);
  }
  return chosen
    .sort((a, b) => a.id - b.id)
    .map((event) => {
      if (event.kind === 'death') for (const id of event.people) told.add(id);
      // What still lasts is told in the present.
      const lasts = event.shortage && state.shortages[event.shortage]?.event === event.id;
      return { text: lasts ? event.text : inThePast(event.text), moment: momentOf(event) };
    });
}

/** How many of the first ship are left, once that says how long somebody was away. */
function foundersLeft({ state, from, to }: Absence): string | null {
  if (to - from < HALF_A_LIFE * DAYS_PER_YEAR) return null;
  const founders = state.people.filter(({ bornHere, arrivedDay }) => !bornHere && arrivedDay <= 0);
  const left = founders.filter((person) => isHere(person, to)).length;
  if (founders.every((person) => !isHere(person, from))) return null;
  return left === 0
    ? 'Nobody who came with the first ship is there any more.'
    : `Of the ${founders.length} people who landed, ${inWords(left)} ${left === 1 ? 'is' : 'are'} still there.`;
}

/** Names that somebody can still take in at once. */
const FEW = 3;

/** The last time that somebody died whom nothing has told of yet, or else was born, or null. */
function lastTurn(absence: Absence): Moment | null {
  const people = absence.state.people.filter(({ id }) => !absence.told.has(id));
  const died = people.filter(({ end }) => end?.kind === 'died' && during(absence, end.day));
  const dead = died.sort((a, b) => a.end!.day - b.end!.day).at(-1);
  if (dead) return { day: dead.end!.day, event: dead.end!.event, person: dead.id };
  const child = people.findLast(({ bornHere, bornDay }) => bornHere && during(absence, bornDay));
  return child ? { day: child.bornDay, event: null, person: child.id } : null;
}

/**
 * Children who were born and people who died, by name while they are few. How many live there now is
 * only said if nothing else has said it.
 */
function comingAndGoing(absence: Absence, said: readonly Line[] = []): string | null {
  const { state, to, told } = absence;
  const untold = state.people.filter((person) => !told.has(person.id));
  const born = untold.filter((person) => person.bornHere && during(absence, person.bornDay));
  const died = untold.filter(({ end }) => end?.kind === 'died' && during(absence, end.day));
  const [child] = born;
  const [dead] = died;
  const count = `${populationOn(state, to).toLocaleString('en-US')} people live`;
  const now = said.some(({ text }) => text.startsWith(count)) ? '' : ` ${count} there now.`;
  const many = (count: number, one: string, more: string): string =>
    `${count === 1 ? one : inWords(count)} ${count === 1 ? '' : more}`.trim();
  if (born.length > FEW || died.length > FEW) {
    const parts = [
      born.length > 0 &&
        `${many(born.length, 'a child', 'children')} ${born.length === 1 ? 'was' : 'were'} born`,
      died.length > 0 && `${many(died.length, 'one person', 'people')} died`,
    ].filter((part) => part !== false);
    return `${capital(parts.join(', and '))}.${now}`;
  }
  const names = (people: readonly Person[]): string =>
    listOf(people.length === 1 ? [people[0]!.name] : people.map(first));
  if (!child && !dead) return null;
  if (!dead) {
    if (born.length > 1) return `${names(born)} were born.`;
    if (state.people.find((person) => person.bornHere) === child)
      return `${child!.name} was born, the first child of this world.`;
    const parents = peopleOf(state, child!.parents ?? []);
    return `${first(child!)} was born, the ${childWord(child!)} of ${listOf(parents.map(first))}.`;
  }
  if (!child) {
    if (died.length > 1) return `${listOf(died.map(({ name }) => name))} died.`;
    const age = ageOn(dead, dead.end!.day);
    const how = dead.end!.cause === 'old age' ? '' : ` ${HOW_ONE_DIES[dead.end!.cause!]}`;
    return `${dead.name} died${how}${age < 1 ? ', not yet a year old' : `. ${capital(she(dead))} was ${age}`}.`;
  }
  return `${names(born)} ${born.length === 1 ? 'was' : 'were'} born, and ${listOf(died.map(({ name }) => name))} died.`;
}

/** Who still sleeps aboard on a day, and for how much longer they can. */
function stillAboard(state: ColonyState, day: number): string | null {
  const [aboard, nights] = [aboardOn(state, day), nightsLeft(state, day)];
  if (nights === null) return null;
  const who = aboard === 1 ? 'one person' : `${inWords(aboard)} people`;
  const air =
    nights < 10
      ? 'the air filters there are nearly used up'
      : `the air filters there last another ${stretch(nights).replace(/^an? /, '')}`;
  return `${capital(who)} still ${aboard === 1 ? 'sleeps' : 'sleep'} aboard the ship, and ${air}.`;
}

/** What they have built since, and what became of those who still lived in the ship. */
function settlingIn(absence: Absence): string | null {
  const { state, from, to, blows } = absence;
  const { ship } = state;
  if (!ship || aboardOn(state, from) === 0) return null;
  const built = builtBetween(state, from, to);
  // How long the air lasts is said as of today, and not as of the day of the warning.
  if (ship.warned !== null) blows.add(ship.warned);
  const end = ship.ended === null ? undefined : state.log[ship.ended];
  const isEmpty = end !== undefined && during(absence, end.day);
  if (isEmpty) blows.add(end.id);
  const words = [
    built && `They have finished ${built}.`,
    isEmpty ? inThePast(end.text) : stillAboard(state, to),
  ].filter((one) => one);
  return words.length > 0 ? words.join(' ') : null;
}

/** The day on which the last building of an absence was finished, or null. */
function lastBuilt(absence: Absence): Moment | null {
  const event = absence.state.log.findLast(
    ({ kind, day }) => kind === 'built' && during(absence, day),
  );
  return event ? momentOf(event) : null;
}

/** What there is to say of a time in which nobody was born, died, or was in danger. */
function smallNews({ state, from, to, told }: Absence): string {
  const built = builtBetween(state, from, to);
  if (built) return `They have finished ${built}.`;
  const grown = state.people.filter(
    (one) =>
      !told.has(one.id) &&
      isHere(one, to) &&
      ageOn(one, from) < GROWN_UP &&
      ageOn(one, to) >= GROWN_UP &&
      tradeOn(one, to) !== null,
  );
  const [one] = grown;
  if (!one) return 'It was a quiet time.';
  if (grown.length === 1) return `${one.name} ${atWork(one, to)}.`;
  const who = grown.length > FEW ? inWords(grown.length) : listOf(grown.map(first));
  return `${capital(who)} are grown up now, and work.`;
}

/** What the page needs to know to greet somebody. */
export interface Arrival extends Landing {
  state: ColonyState;
  /** Name of the world for the middle of a sentence. The town's own name stands above the words. */
  world: string;
  now: number;
  before: Visit | null;
  /** Days that pass there in one real day. Without it, as many as in the shared colony. */
  daysPerDay?: number | undefined;
}

/** How fast it goes there, for whoever has never been there. */
const paceFor = (daysPerDay = COLONY_DAYS_PER_DAY): string =>
  `one day for us is ${stretch(daysPerDay)}`;

/** The end of a colony, for everybody who comes after it. */
function farewellTo(arrival: Arrival, end: number): string {
  const { state, daysPerDay } = arrival;
  const years = Math.max(1, Math.round(end / DAYS_PER_YEAR));
  const how =
    state.outcome?.kind === 'abandoned' ? 'The last people left' : 'The last of them died';
  return `Nobody lives here now. ${how} on ${dateOf(millisOfDay(arrival, end, daysPerDay))}, after ${counted(years, 'year')} of theirs.`;
}

function farewellWith(opening: string, arrival: Arrival, end: number): Greeting {
  const moment = { day: end, event: arrival.state.outcome?.event ?? null, person: null };
  return { opening, lines: [farewellTo(arrival, end)], moments: [moment] };
}

/** What there is to say while the ship is still on its way. */
export function greetBeforeLanding(
  world: string,
  landing: string | Landing,
  daysPerDay?: number,
): Greeting {
  return {
    opening: `A ship is on its way to ${world}. It lands on ${dateOf(landingMillis(landing))}.`,
    lines: [`From then on, ${paceFor(daysPerDay)} for the people on board.`],
  };
}

/** What stands there while the page computes the days that have passed. */
export function catchingUp(days: number): Greeting {
  const passed = stretch(days);
  return {
    opening: `${capital(passed)} ${isOne(passed) ? 'is' : 'are'} being caught up.`,
    lines: [],
  };
}

/** Greets whoever opens the shared colony, for the first time or again. */
export function greet(arrival: Arrival): Greeting {
  const { state, world, begins, now, daysPerDay } = arrival;
  const day = sharedDay(arrival, now, daysPerDay);
  const end = endOf(state);
  const over = end !== null && end <= day;
  // A visit to another colony, or by a clock that has been set back, says nothing about this one.
  const before =
    arrival.before?.begins === begins && arrival.before.day <= day ? arrival.before : null;

  if (!before) {
    // Whoever founds a colony of their own is there when it lands.
    const landed =
      day < 1
        ? `People have just landed on ${world}.`
        : `People landed on ${world} on ${dateOf(landingMillis(arrival))}. For them, that was ${stretch(day)} ago.`;
    if (over) return farewellWith(landed, arrival, end);
    const aboard = aboardOn(state, day);
    return {
      opening: landed,
      lines: [
        ...(aboard > 0
          ? [
              `They are building their town now. ${capital(inWords(aboard))} of them sleep in the ship.`,
            ]
          : []),
        `${capital(paceFor(daysPerDay))} for them. Nobody can change what happens here.`,
      ],
    };
  }

  const when = whenItWas(millisOfDay(arrival, before.day, daysPerDay), now);
  if (over) {
    // Whoever knows already is told once more, and nothing else.
    if (end <= before.day) return farewellWith(when, arrival, end);
    const then = populationOn(state, before.day);
    const who = capital(then === 1 ? 'one person' : `${inWords(then)} people`);
    return farewellWith(`${when} ${who} lived here then.`, arrival, end);
  }
  const from = lastStepDay(before.day);
  const to = Math.min(state.clock.day, lastStepDay(day));
  if (to <= from) return { opening: `${when} Nothing has changed but the light.`, lines: [] };

  const absence: Absence = { state, from, to, told: new Set(), blows: new Set() };
  const person = before.person === null ? undefined : state.people[before.person];
  if (person) absence.told.add(person.id);
  const change = person ? changeFor(absence, person) : null;
  const line = (text: string | null, moment: Moment | null): Line[] =>
    text === null ? [] : [{ text, moment }];
  const settling = line(settlingIn(absence), lastBuilt(absence));
  const news = newsOf(absence);
  const town = [
    ...settling,
    ...news,
    ...line(foundersLeft(absence), null),
    ...line(comingAndGoing(absence, news), lastTurn(absence)),
  ];
  const own = person
    ? line(change ?? stillThere(absence, person), whereToMeet(absence, person))
    : [];
  const told = [...own, ...town];
  // Whoever has just read of a death or a child would not call it quiet.
  if (!change && town.length === 0) told.push(...line(smallNews(absence), lastBuilt(absence)));
  const passed = stretch(day - before.day);
  return {
    opening: `${when} ${capital(passed)} ${isOne(passed) ? 'has' : 'have'} passed there.`,
    lines: told.map(({ text }) => text),
    moments: told.map(({ moment }) => moment),
  };
}

/** Where a line about somebody leads to: to them, or to the day on which they went. */
function whereToMeet(absence: Absence, { id, end }: Person): Moment {
  const { to } = absence;
  if (!end || end.day > to) return { day: to, event: null, person: id };
  // Whoever went long ago is no news, and weighs nothing beside what has happened since.
  return { day: end.day, event: during(absence, end.day) ? end.event : null, person: id };
}

/** Whose window the way down leads to after an absence, or null for the one the eye finds itself. */
export function whoToVisit(state: ColonyState, before: Visit | null, day: number): number | null {
  const person = before?.person == null ? undefined : state.people[before.person];
  if (!before || !person) return null;
  const to = lastStepDay(day);
  if (isHere(person, to)) return person.id;
  const absence = {
    state,
    from: before.day,
    to,
    told: new Set<number>(),
    blows: new Set<number>(),
  };
  return heirsOf(absence, person)[0]?.id ?? null;
}
