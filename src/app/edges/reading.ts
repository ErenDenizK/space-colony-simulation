/**
 * What all readings share, wherever they stand: a value on a day, how it is written, and how
 * trouble shows. The small form is a key in the corner. The one in full is in `detail.ts`.
 */

import { make } from '../dom.ts';
import type { Measure, MeasureName, Words } from '../play/measures.ts';
import { ASKS, DANGER } from '../play/measuring/alarms.ts';
import { key, mark, say, show } from './parts.ts';
import type { Past } from './past-line.ts';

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
  otherSeen: seenOf(other?.past ?? []),
});

// -------------------------------------------------------------------------
// Trouble

/** What is left of an alarm counts as long as there is hardly anything there. */
const HARDLY_ANY = 0.25;

/**
 * Whether something is wrong now. An alarm keeps a reading in sight for some years after its
 * trouble, and a full store must not look like trouble in that time.
 */
export const isTrouble = ({ alarm, level }: Measure): boolean =>
  alarm > ASKS || (alarm === ASKS && level !== null && level < HARDLY_ANY);

/** These are only there while something is wrong. */
const ALWAYS_TROUBLE: ReadonlySet<MeasureName> = new Set([
  'illness',
  'strike',
  'leaving',
  'crops',
  'frost',
]);

/** Trouble shows in the number itself: it stands on light, and on more of it if people die. */
function markTrouble(node: Element, now: Measure | null): void {
  const isWrong = now !== null && (isTrouble(now) || ALWAYS_TROUBLE.has(now.name));
  node.classList.toggle('worrying', isWrong);
  node.classList.toggle('dire', now !== null && now.alarm >= DANGER);
}

// -------------------------------------------------------------------------
// Words

/** Units that belong to the number, and need no space before them. */
const CLOSE = /^[%°]/;
/** What is left of a unit where the name of the reading says the rest: "%", "of 290", "days". */
const BRIEF = /^(?:%|of \d+(?!\d*,)|mSv|[^\s]+$)/;
/** Beside another future, a number stands alone where its unit only counts what there is. */
const ALONE = /^of /;

const briefly = (unit: string): string => (unit === 'tonnes' ? 't' : (BRIEF.exec(unit)?.[0] ?? ''));

const spaced = (unit: string): string => unit && (CLOSE.test(unit) ? unit : ` ${unit}`);

/** What the short unit has left out, and when the number holds, as one line below it. */
export function aboutOf({ unit, when }: Measure): string {
  const rest = unit === 'tonnes' ? '' : unit.slice(briefly(unit).length).trim();
  const words = [rest, when === 'now' ? '' : when].filter(Boolean).join(', ');
  return words && `${words[0]!.toUpperCase()}${words.slice(1)}`;
}

/** The number of one future with its unit. */
class Part {
  readonly node: HTMLElement;
  readonly number = make('b');
  private readonly unit = make('span', { class: 'unit' });

  constructor(className: string) {
    this.node = make('span', { class: className }, this.number, this.unit);
  }

  write({ value }: Words, unit: string, trouble: Measure | null): void {
    say(this.number, value);
    say(this.unit, spaced(unit));
    markTrouble(this.node, trouble);
  }
}

/** A number with its unit, and that of another future beside it, on a line like that of its past. */
export class Value {
  readonly node: HTMLElement;
  private readonly one = new Part('part');
  private readonly other = new Part('part other');
  /** Room that is kept for digits, so that nothing beside them moves while they change. */
  private room = 0;

  constructor() {
    this.node = make('span', { class: 'value' }, this.one.node, this.other.node);
  }

  /** `trouble` holds the readings of the day of which the words speak, which may be long ago. */
  write(
    now: Words,
    other: Words | null,
    trouble: { now: Measure | null; other: Measure | null },
    isBrief = true,
  ): void {
    // Where both futures agree, there is nothing to compare.
    const isTwo = other !== null && (other.value !== now.value || other.unit !== now.unit);
    const unitOf = ({ unit }: Words): string => {
      const brief = briefly(unit);
      if (isTwo) return ALONE.test(brief) ? '' : brief;
      return isBrief ? brief : unit;
    };
    // A unit that both share is said once.
    const isShared = isTwo && unitOf(other) === unitOf(now);
    this.one.write(now, isShared ? '' : unitOf(now), trouble.now);
    show(this.other.node, isTwo);
    if (isTwo) this.other.write(other, unitOf(other), trouble.other);
    this.keepRoom(now.value);
  }

  /** One digit less leaves its room behind, because it mostly comes back. */
  private keepRoom(value: string): void {
    const digits = /^[\d,]+$/.test(value) ? value.replace(',', '').length : 0;
    const room = Math.max(digits, Math.min(this.room, digits && digits + 1));
    if (room === this.room) return;
    this.room = room;
    // The style writes these digits where nobody sees them. No unit is as wide as a real one.
    mark(this.one.number, 'data-room', '0'.repeat(room));
  }
}

// -------------------------------------------------------------------------
// In the corner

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
  private readonly value = new Value();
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
    const { now, other } = shown;
    this.gauge.write(now);
    say(this.label, now.label);
    this.value.write(now, other, { now, other });
  }
}
