/**
 * What the record of a colony says about any day, found fast. A finished run never changes, so each
 * list is sorted once. Everything here was known on the day that somebody asks for: what the
 * record writes down ahead of time, such as the end of a storm, stays inside.
 */

import { eventsOf } from '../../../core/colony/colony.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyEvent,
  type ColonyState,
  type EventKind,
  type Person,
  type Sample,
  type ShortageKind,
  type Structure,
  type StructureKind,
} from '../../../core/colony/types.ts';
import { Days, Spans, Sums, upTo, type Span } from './spans.ts';

/** A value on a day, for a small line. */
export interface Point {
  readonly day: number;
  readonly value: number;
}

/** Below this age, people count as children, as everywhere on the page. */
export const GROWN_UP_YEARS = 16;

/** One shortage, from the day on which it was told until it was over. */
interface Lack {
  readonly from: number;
  to: number;
  /** What the log said of it, first how it began and then how it got worse. */
  readonly told: ColonyEvent[];
  over: ColonyEvent | null;
}

const dayOf = ({ day }: { readonly day: number }): number => day;

type Kinds = Map<StructureKind, Spans>;

function spansOf(kinds: Kinds, kind: StructureKind): Spans {
  let spans = kinds.get(kind);
  if (!spans) kinds.set(kind, (spans = new Spans()));
  return spans;
}

function onAll(kinds: Kinds, day: number): number {
  let count = 0;
  for (const spans of kinds.values()) count += spans.on(day);
  return count;
}

export class Past {
  readonly state: ColonyState;

  readonly people = new Spans();
  readonly children = new Spans();
  readonly natives = new Spans();
  readonly births = new Days();
  readonly deaths = new Days();
  readonly arrivals = new Days();
  readonly departures = new Days();
  /** The days of birth of everybody who lives here, added up. */
  private readonly birthDays = new Sums();

  /** Broken machines for which there are no spare parts yet, and those that somebody repairs. */
  readonly waiting = new Spans();
  readonly repairs = new Spans();
  readonly breakdowns = new Days();
  private readonly working: Kinds = new Map();
  private readonly standing: Kinds = new Map();
  /** When each reactor got its fuel, and when it was gone. */
  private readonly fueled: Span[] = [];

  readonly ships = new Days();
  readonly shipsLost = new Days();

  private readonly lacks = new Map<ShortageKind, Lack[]>();
  private readonly lines = new Map<string, readonly Point[]>();

  constructor(state: ColonyState) {
    this.state = state;
    for (const person of state.people) this.readPerson(person);
    for (const structure of state.structures) this.readStructure(structure);
    this.renewFuel();
    for (const { day } of eventsOf(state, 'ship-arrived')) this.ships.add(day);
    for (const { day } of eventsOf(state, 'ship-lost')) this.shipsLost.add(day);
    const told = [...eventsOf(state, 'shortage'), ...eventsOf(state, 'shortage-ended')];
    for (const event of told.sort((a, b) => a.id - b.id)) this.readLack(event);
  }

  private readPerson({ arrivedDay, bornDay, bornHere, end }: Person): void {
    const to = end?.day ?? Infinity;
    this.people.add(arrivedDay, to);
    this.children.add(arrivedDay, Math.min(to, bornDay + GROWN_UP_YEARS * DAYS_PER_YEAR));
    this.birthDays.add(arrivedDay, bornDay);
    if (end) {
      this.birthDays.add(end.day, -bornDay);
      (end.kind === 'died' ? this.deaths : this.departures).add(end.day);
    }
    if (bornHere) {
      this.natives.add(arrivedDay, to);
      this.births.add(arrivedDay);
    }
    // Those who came first are the colony, and nobody counts them as newcomers.
    else if (arrivedDay > 0) this.arrivals.add(arrivedDay);
  }

  private readStructure({ kind, builtDay, timeline }: Structure): void {
    let ruined = Infinity;
    timeline.forEach(({ day, status, workFrom }, i) => {
      const to = timeline[i + 1]?.day ?? Infinity;
      if (status === 'working') spansOf(this.working, kind).add(day, to);
      else if (status === 'ruined') ruined = Math.min(ruined, day);
      else {
        this.breakdowns.add(day);
        const begun = Math.min(workFrom ?? to, to);
        // Work begins in the step after a break. Whatever still stands still then waits for
        // parts, but for an empty house, which nobody repairs because nobody needs it.
        const looked = Math.min(day + STEP_DAYS, begun);
        if (kind !== 'house') {
          this.repairs.add(day, looked);
          this.waiting.add(looked, begun);
        }
        this.repairs.add(begun, to);
      }
    });
    spansOf(this.standing, kind).add(builtDay, ruined);
    if (kind === 'reactor') this.fueled.push({ from: builtDay, to: ruined });
  }

  /** A visitor can make a reactor new, and it then has fuel for a whole life. */
  private renewFuel(): void {
    const { structures } = this.state;
    for (const { day, structures: ids } of eventsOf(this.state, 'intervention')) {
      const [id] = ids;
      const structure = id === undefined ? undefined : structures[id];
      if (structure?.kind !== 'reactor') continue;
      const to = structure.timeline.find(({ status }) => status === 'ruined')?.day ?? Infinity;
      this.fueled.push({ from: day, to });
    }
  }

  private readLack(event: ColonyEvent): void {
    const { shortage, day, kind } = event;
    if (!shortage) return;
    const all = this.lacks.get(shortage) ?? [];
    this.lacks.set(shortage, all);
    const last = all.at(-1);
    const open = last?.over === null ? last : null;
    if (kind === 'shortage-ended') {
      if (!open) return;
      open.to = day;
      open.over = event;
    } else if (open) open.told.push(event);
    else all.push({ from: day, to: Infinity, told: [event], over: null });
  }

  /** The mean age of everybody who lives here, in years. */
  meanAge(day: number): number {
    const people = this.people.on(day);
    return people === 0 ? 0 : (day - this.birthDays.until(day) / people) / DAYS_PER_YEAR;
  }

  // -------------------------------------------------------------------------
  // What stands

  /** How many work, of one kind or of all. */
  works(day: number, kind?: StructureKind): number {
    return kind ? spansOf(this.working, kind).on(day) : onAll(this.working, day);
  }

  /** The same for all that stand, with those that are broken. */
  stands(day: number, kind?: StructureKind): number {
    return kind ? spansOf(this.standing, kind).on(day) : onAll(this.standing, day);
  }

  /** How many of a kind have stood, with those that are gone. */
  stood(day: number, kind: StructureKind): number {
    return spansOf(this.standing, kind).begun(day);
  }

  /** The fullest reactor on a day, or the last one that was there when none stands any more. */
  lastReactor(day: number): Span | null {
    const there = this.fueled.filter(({ from }) => from <= day);
    const standing = there.filter(({ to }) => to > day);
    if (standing.length > 0) return standing.reduce((a, b) => (b.from > a.from ? b : a));
    return there.length > 0 ? there.reduce((a, b) => (b.to > a.to ? b : a)) : null;
  }

  // -------------------------------------------------------------------------
  // What was counted

  /** The last time that the town was counted, or undefined before the first time. */
  sampleOn(day: number): Sample | undefined {
    const { history } = this.state;
    return history[upTo(history, day, dayOf) - 1];
  }

  /** The mean of a value over the last counts of the town, or 0 before the first one. */
  meanOf(day: number, counts: number, read: (sample: Sample) => number): number {
    const { history } = this.state;
    const to = upTo(history, day, dayOf);
    const from = Math.max(0, to - counts);
    let sum = 0;
    for (let i = from; i < to; i += 1) sum += read(history[i]!);
    return to > from ? sum / (to - from) : 0;
  }

  /**
   * The past of one reading up to a day, by its name. `read` is only asked once for each count of
   * the town, so it must not depend on the day that is shown. `landed` is its value at the landing.
   */
  lineOf(
    name: string,
    day: number,
    read: (sample: Sample) => number,
    landed: number | null = null,
  ): readonly Point[] {
    let line = this.lines.get(name);
    if (!line) {
      const first = landed === null ? [] : [{ day: 0, value: landed }];
      const { history } = this.state;
      line = [...first, ...history.map((sample) => ({ day: sample.day, value: read(sample) }))];
      this.lines.set(name, line);
    }
    return line.slice(0, upTo(line, day, dayOf));
  }

  /**
   * The same for something that the record knows of any day. So it begins at the landing, and ends
   * with the shown day itself.
   */
  dailyLineOf(name: string, day: number, on: (day: number) => number): readonly Point[] {
    const line = this.lineOf(name, day, (sample) => on(sample.day), on(0));
    return line.at(-1)!.day < day ? [...line, { day, value: on(day) }] : line;
  }

  // -------------------------------------------------------------------------
  // What was told

  /** The last event of a kind up to a day, no older than some days, that passes a test. */
  last(
    kind: EventKind,
    day: number,
    within = Infinity,
    test: (event: ColonyEvent) => boolean = () => true,
  ): ColonyEvent | null {
    const events = eventsOf(this.state, kind);
    for (let i = upTo(events, day, dayOf) - 1; i >= 0; i -= 1) {
      const event = events[i]!;
      if (event.day < day - within) return null;
      if (test(event)) return event;
    }
    return null;
  }

  /** All events of a kind in the days up to a day, the latest first. */
  recent(kind: EventKind, day: number, within: number): ColonyEvent[] {
    const events = eventsOf(this.state, kind);
    const found: ColonyEvent[] = [];
    for (let i = upTo(events, day, dayOf) - 1; i >= 0 && events[i]!.day > day - within; i -= 1)
      found.push(events[i]!);
    return found;
  }

  /** How the shortage of something that holds on a day was last told, or null while there is none. */
  lack(kind: ShortageKind, day: number): { since: number; told: ColonyEvent } | null {
    const last = this.lastLack(kind, day);
    if (!last || last.to <= day) return null;
    return { since: last.from, told: last.told.findLast((event) => event.day <= day)! };
  }

  /** The end of the last shortage of something, if that was in the days up to a day. */
  relief(kind: ShortageKind, day: number, within: number): ColonyEvent | null {
    const last = this.lastLack(kind, day);
    return last && last.to <= day && last.to > day - within ? last.over : null;
  }

  private lastLack(kind: ShortageKind, day: number): Lack | undefined {
    const all = this.lacks.get(kind) ?? [];
    return all[upTo(all, day, ({ from }) => from) - 1];
  }
}
