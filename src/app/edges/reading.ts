/**
 * One reading, in the forms that it takes: a key in the corner, a line in the window of all
 * readings, and its whole past with the reason why it is so.
 */

import { make } from '../dom.ts';
import type { Measure } from '../play/measures.ts';
import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import { key, mark, say, show } from './parts.ts';
import { PastLine } from './past-line.ts';

/** A reading on the shown day, and the same one in another future if two are shown. */
export interface Shown {
  readonly now: Measure;
  readonly other: Measure | null;
}

/** From here on, a reading asks to be looked at. */
const WORRYING = 0.45;

/** Units that belong to the number, and need no space before them. */
const CLOSE = /^[%°]/;

/** A number with its unit, and the number of another future behind a line like that between both. */
class Value {
  readonly node: HTMLElement;
  private readonly number = make('b');
  private readonly unit = make('span', { class: 'unit' });
  private readonly otherNumber = make('b', { class: 'other' });

  constructor() {
    this.node = make('span', { class: 'value' }, this.number, this.otherNumber, this.unit);
  }

  write({ now, other }: Shown, isShort = false): void {
    say(this.number, now.value);
    say(this.otherNumber, other?.value ?? '');
    show(this.otherNumber, other !== null);
    const unit = isShort ? now.unit.split(' ')[0]! : now.unit;
    say(this.unit, unit && (CLOSE.test(unit) ? unit : ` ${unit}`));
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
    this.gauge.write(shown.now);
    say(this.label, shown.now.label);
    this.value.write(shown, true);
    this.node.classList.toggle('worrying', shown.now.alarm > WORRYING);
  }
}

/** The past of one reading, when it holds, and why it is as it is. */
export class ReadingPast {
  readonly node: HTMLElement;
  private readonly label = make('h2');
  private readonly value = new Value();
  private readonly line = new PastLine({ width: 190, height: 36 });
  private readonly years = make(
    'p',
    { class: 'span' },
    make('span', { text: 'Landing' }),
    make('span'),
  );
  private readonly when = make('p', { class: 'quiet' });
  private readonly why = make('p', { class: 'why' });

  constructor() {
    this.node = make(
      'section',
      { class: 'sheet reading-past' },
      make('header', {}, this.label, this.value.node),
      this.when,
      this.line.node as unknown as HTMLElement,
      this.years,
      this.why,
    );
  }

  write(shown: Shown, day: number): void {
    const { now, other } = shown;
    say(this.label, now.label);
    this.value.write(shown);
    const hasPast = now.past.length > 1;
    this.line.node.toggleAttribute('hidden', !hasPast);
    show(this.years, hasPast);
    if (hasPast) this.line.show(now.past, other?.past);
    say(this.years.lastElementChild!, `Year ${Math.floor(day / DAYS_PER_YEAR)}`);
    say(this.when, now.when === 'now' ? '' : sentence(now.when));
    show(this.when, now.when !== 'now');
    say(this.why, now.why);
    show(this.why, now.why !== '');
  }
}

/** A reading in the window of all of them. It opens to its whole past. */
export class ReadingLine {
  readonly node: HTMLElement;
  private readonly head: HTMLButtonElement;
  private readonly gauge = new Gauge();
  private readonly label = make('span', { class: 'label' });
  private readonly line = new PastLine({ width: 48, height: 14 });
  private readonly value = new Value();
  private readonly past = new ReadingPast();
  private isOpen = false;

  constructor(shown: Shown, day: number) {
    this.head = key({ class: 'reading-line', act: () => this.toggle() });
    this.head.append(
      this.gauge.node,
      this.label,
      this.line.node as unknown as HTMLElement,
      this.value.node,
    );
    const fold = make('div', { class: 'fold' }, this.past.node);
    fold.inert = true;
    this.node = make('li', {}, this.head, fold);
    mark(this.head, 'aria-expanded', 'false');
    this.write(shown, day);
  }

  private toggle(): void {
    this.isOpen = !this.isOpen;
    this.node.classList.toggle('open', this.isOpen);
    mark(this.head, 'aria-expanded', String(this.isOpen));
    (this.node.lastElementChild as HTMLElement).inert = !this.isOpen;
  }

  write(shown: Shown, day: number): void {
    const { now, other } = shown;
    this.gauge.write(now);
    say(this.label, now.label);
    this.value.write(shown, true);
    this.line.node.toggleAttribute('hidden', now.past.length < 2);
    this.line.show(now.past, other?.past);
    this.node.classList.toggle('worrying', now.alarm > WORRYING);
    // Nothing but its value is known, so there is nothing to open.
    this.head.disabled = now.past.length < 2 && !now.why && now.when === 'now';
    this.past.write(shown, day);
  }
}

const sentence = (words: string): string => `${words[0]!.toUpperCase()}${words.slice(1)}`;
