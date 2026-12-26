/**
 * One reading in its small forms: a key in the corner, and a cell among all readings. What it was
 * before, and why it is as it is, stands in `detail.ts`.
 */

import { make } from '../dom.ts';
import type { Measure, MeasureName, Words } from '../play/measures.ts';
import { ASKS, DANGER } from '../play/measuring/alarms.ts';
import { key, mark, say, show } from './parts.ts';
import { PastLine, type Past } from './past-line.ts';

/** A reading on the shown day, and the same one in another future if two are shown. */
export interface Shown {
  readonly now: Measure;
  readonly other: Measure | null;
  /** The past as far as it has been seen, also when somebody has gone back in time. */
  readonly seen: Past;
  readonly otherSeen: Past;
}

/** The longest past that anybody has seen, by its first moment, which only this past has. */
const longest = new WeakMap<Past[number], Past>();

function seenOf(past: Past): Past {
  const [first] = past;
  if (!first) return past;
  const known = longest.get(first);
  if (known && known.at(-1)!.day >= past.at(-1)!.day) return known;
  longest.set(first, past);
  return past;
}

export const shownOf = (now: Measure, other: Measure | null): Shown => ({
  now,
  other,
  seen: seenOf(now.past),
  otherSeen: seenOf(other?.past ?? NOTHING),
});

const NOTHING: Past = [];

/** What is left of an alarm counts as long as there is hardly anything there. */
const HARDLY_ANY = 0.25;

/**
 * Whether something is wrong now. An alarm keeps a reading in sight for some years after its
 * trouble, and a full store must not look like trouble in that time.
 */
export const isTrouble = ({ alarm, level }: Measure): boolean =>
  alarm > ASKS || (alarm === ASKS && level !== null && level < HARDLY_ANY);

/** Trouble shows in the number itself: it stands on light, and on more of it if people die. */
function markTrouble(node: Element, now: Measure | null): void {
  node.classList.toggle('worrying', now !== null && isTrouble(now));
  node.classList.toggle('dire', now !== null && now.alarm >= DANGER);
}

/** Units that belong to the number, and need no space before them. */
const CLOSE = /^[%°]/;
/** What is left of a unit where the name of the reading says the rest: "%", "of 290", "days". */
const BRIEF = /^(?:%|of \d+(?!,)|mSv|[^\s]+$)/;
/** Beside another future, a number stands alone where its unit only counts what there is. */
const ALONE = /^of /;

const briefly = (unit: string): string => (unit === 'tonnes' ? 't' : (BRIEF.exec(unit)?.[0] ?? ''));

const spaced = (unit: string): string => unit && (CLOSE.test(unit) ? unit : ` ${unit}`);

/** A number with its unit, and that of another future behind a line between both. */
export class Value {
  readonly node: HTMLElement;
  private readonly number = make('b');
  private readonly unit = make('span', { class: 'unit' });
  private readonly other = make('span', { class: 'other' });
  private readonly otherNumber = make('b');
  private readonly otherUnit = make('span', { class: 'unit' });
  private readonly isBrief: boolean;
  /** Room that is kept for digits, so that nothing beside them moves while they change. */
  private room = 0;

  constructor(isBrief: boolean) {
    this.isBrief = isBrief;
    this.other.append(this.otherNumber, this.otherUnit);
    this.node = make('span', { class: 'value' }, this.number, this.unit, this.other);
  }

  write(now: Words, other: Words | null): void {
    // Where both futures agree, there is nothing to compare.
    const isTwo = other !== null && (other.value !== now.value || other.unit !== now.unit);
    const unitOf = ({ unit }: Words): string => {
      const brief = briefly(unit);
      if (isTwo) return ALONE.test(brief) ? '' : brief;
      return this.isBrief ? brief : unit;
    };
    say(this.number, now.value);
    show(this.other, isTwo);
    // A unit that both share is said once.
    say(this.unit, isTwo && unitOf(other) === unitOf(now) ? '' : spaced(unitOf(now)));
    if (isTwo) {
      say(this.otherNumber, other.value);
      say(this.otherUnit, spaced(unitOf(other)));
    }
    this.keepRoom(now.value);
  }

  /** One digit less leaves its room behind, because it mostly comes back. */
  private keepRoom(value: string): void {
    const digits = /^[\d,]+$/.test(value) ? value.replace(',', '').length : 0;
    const room = Math.max(digits, Math.min(this.room, digits && digits + 1));
    if (room === this.room) return;
    this.room = room;
    // The style writes these digits where nobody sees them. No unit is as wide as a real one.
    mark(this.number, 'data-room', '0'.repeat(room));
  }
}

/** How full something is, as a small column. It says more at a glance than its number. */
class Gauge {
  readonly node: HTMLElement;
  private readonly column = make('i');
  private written = '';

  constructor() {
    this.node = make(
      'span',
      { class: 'gauge', attributes: { 'aria-hidden': 'true' } },
      this.column,
    );
  }

  write({ level }: Measure): void {
    show(this.node, level !== null);
    const height = `${Math.round((level ?? 0) * 10)}px`;
    if (height === this.written) return;
    this.written = height;
    this.column.style.height = height;
  }
}

/** A reading that always stands in the corner. */
export class ReadingKey {
  readonly node: HTMLButtonElement;
  private readonly gauge = new Gauge();
  private readonly label = make('span', { class: 'label' });
  private readonly value = new Value(true);
  shown: Shown;

  constructor(shown: Shown, act: (one: ReadingKey) => void) {
    this.shown = shown;
    this.node = key({
      class: 'reading-key',
      data: { reading: shown.now.name },
      act: () => act(this),
    });
    this.node.append(this.gauge.node, this.label, this.value.node);
    this.node.setAttribute('aria-expanded', 'false');
    this.write(shown);
  }

  write(shown: Shown): void {
    this.shown = shown;
    this.gauge.write(shown.now);
    say(this.label, shown.now.label);
    this.value.write(shown.now, shown.other);
    markTrouble(this.node, shown.now);
  }
}

/** Width of the past in a cell, in pixels. */
const CELL_LINE = 130;

/** What stands where nothing is measured on the shown day, such as a storm in calm weather. */
const NONE: Words = { value: '–', unit: '' };

/** A reading among all of them: its name, its value, and its past as the ground below both. */
export class ReadingCell {
  readonly node: HTMLButtonElement;
  private readonly label = make('span', { class: 'label' });
  private readonly line = new PastLine({ width: CELL_LINE, height: 8 });
  private readonly value = new Value(true);

  /** `label` stands there until something is measured. */
  constructor(name: MeasureName, label: string, act: () => void) {
    this.node = key({ class: 'reading-cell', data: { cell: name }, act });
    say(this.label, label);
    this.node.append(this.line.node, this.label, this.value.node);
  }

  /** Its line is only drawn where somebody sees it. */
  write({ now, other, seen, otherSeen }: Shown, isSeen: boolean): void {
    say(this.label, now.label);
    this.value.write(now, other);
    if (isSeen)
      this.line.show(now.past, other?.past, {
        until: Math.max(seen.at(-1)?.day ?? 1, otherSeen.at(-1)?.day ?? 1),
        fits: true,
      });
    markTrouble(this.node, now);
    this.node.disabled = false;
  }

  /** It keeps its place, so that no other reading has to move. */
  rest(): void {
    this.value.write(NONE, null);
    this.line.show(NOTHING);
    markTrouble(this.node, null);
    this.node.disabled = true;
  }

  choose(isChosen: boolean): void {
    mark(this.node, 'aria-pressed', String(isChosen));
  }
}

/** A share is seen against the whole, and anything else against the most that it has been. */
export const leastOf = ({ unit }: Measure): number => (unit.startsWith('%') ? 1 : 0);
