/**
 * What is measured, at three depths: a few small readings in the row, one of them with its past and
 * its reason, and all of them on one board.
 */

import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import { make, spoken, svg } from '../dom.ts';
import { yearOf } from '../entries.ts';
import { givesWay } from '../frost/press.ts';
import { FIELDS, type Field, type Measure, type MeasureName } from '../play/measures.ts';
import { key, naming } from './keys.ts';
import { expand, hold, mark, say } from './write.ts';

/** What a reading counts, as short as a small place needs it. Up close, it stands in full. */
function shortOf(unit: string): string {
  if (unit.startsWith('%')) return '%';
  return unit === 'tonnes' ? 't' : unit;
}

/** One reading: its number over its name, beside a level that fills up. */
export class Reading {
  readonly node: HTMLButtonElement;
  measure: Measure | null = null;
  private readonly value = make('b');
  private readonly unit = make('span', { class: 'unit' });
  private readonly label = make('span', { class: 'label' });
  private readonly level = make('i', { class: 'level' });

  constructor(open: (reading: Reading) => void) {
    this.node = make(
      'button',
      { class: 'reading', attributes: { type: 'button' }, on: { click: () => open(this) } },
      this.level,
      make('span', { class: 'value' }, this.value, this.unit),
      this.label,
    );
    givesWay(this.node);
  }

  show(measure: Measure, isOpen: boolean): void {
    this.measure = measure;
    const { name, value, unit, label, level, alarm } = measure;
    mark(this.node, 'data-reading', name);
    const counted = shortOf(unit);
    say(this.value, value);
    say(this.unit, counted === '%' ? counted : counted && ` ${counted}`);
    say(this.label, label);
    this.level.hidden = level === null;
    const filled = `${Math.round((level ?? 0) * 100)}%`;
    if (level !== null && this.level.style.getPropertyValue('--level') !== filled)
      this.level.style.setProperty('--level', filled);
    // Whatever is well steps back a little, so that trouble needs no color to stand out.
    this.node.classList.toggle('calm', alarm < 0.35);
    mark(this.node, 'aria-label', `${label}: ${value} ${unit}`.trim());
    expand(this.node, isOpen);
  }
}

/** The number of a day in the past, in the unit that the measure has today. */
function spokenPast({ unit }: Measure, value: number): string {
  if (unit.startsWith('%')) return `${Math.round(value * 100)}%`;
  if (unit === 'tonnes') return `${spoken(value / 1000)} tonnes`;
  if (/^(day|year)/.test(unit))
    return value >= 2 * DAYS_PER_YEAR
      ? `${spoken(value / DAYS_PER_YEAR)} years`
      : `${Math.round(value)} days`;
  return `${spoken(value)} ${unit}`.trim();
}

type Past = Measure['past'];

/** The past as a line, drawn into a box of a size in pixels. */
function lineOf(past: Past, width: number, height: number): string {
  const first = past[0]!.day;
  const span = Math.max(1, past.at(-1)!.day - first);
  const most = Math.max(1e-9, ...past.map(({ value }) => value));
  // More points than pixels would only cost time.
  const step = Math.max(1, Math.floor(past.length / width));
  return past
    .filter((_, i) => i % step === 0 || i === past.length - 1)
    .map(
      ({ day, value }) =>
        `${(((day - first) / span) * (width - 4) + 2).toFixed(1)} ${(height - 1.5 - (value / most) * (height - 5)).toFixed(1)}`,
    )
    .join('L');
}

const CURVE = { width: 350, height: 44 };

/** One reading with its past, and why it is so. */
export class Closer {
  readonly node: HTMLElement;
  private readonly name = make('h2');
  private readonly when = make('span', { class: 'when' });
  private readonly line = svg('path', { class: 'past-line' });
  private readonly area = svg('path', { class: 'past-area' });
  private readonly point = svg('circle', { r: 2.6, class: 'past-point' });
  private readonly curve = svg('svg', {
    viewBox: `0 0 ${CURVE.width} ${CURVE.height}`,
    height: CURVE.height,
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
  });
  private readonly picture: HTMLElement;
  private readonly from = make('span');
  private readonly to = make('span');
  private readonly holds = make('span', { class: 'holds' });
  private readonly ends = make('div', { class: 'ends' }, this.from, this.holds, this.to);
  private readonly why = make('p', { class: 'why' });
  private measure: Measure | null = null;

  constructor(all: () => void) {
    this.curve.append(this.area, this.line, this.point);
    this.picture = make(
      'div',
      {
        class: 'past',
        on: {
          pointermove: ({ clientX }) => this.readAt(clientX),
          pointerleave: () => this.rest(),
        },
      },
      this.curve as unknown as HTMLElement,
    );
    this.node = make(
      'section',
      { class: 'closer' },
      make(
        'header',
        {},
        this.name,
        this.when,
        key({ name: 'All readings', words: 'All readings', act: all, look: 'plain', open: 'all' }),
      ),
      this.picture,
      this.ends,
      this.why,
    );
  }

  show(measure: Measure): void {
    this.measure = measure;
    const { past, label, why } = measure;
    say(this.name, label);
    this.picture.hidden = this.ends.hidden = past.length < 2;
    if (past.length >= 2) {
      const line = lineOf(past, CURVE.width, CURVE.height);
      mark(this.line, 'd', `M${line}`);
      mark(this.area, 'd', `M2 ${CURVE.height}L${line}L${CURVE.width - 2} ${CURVE.height}Z`);
      say(this.from, `Year ${yearOf(past[0]!.day)}`);
      say(this.to, `Year ${yearOf(past.at(-1)!.day)}`);
    }
    this.why.hidden = why === '';
    say(this.why, why);
    this.rest();
  }

  /** Reads the past under the pointer. */
  private readAt(clientX: number): void {
    const { past } = this.measure!;
    const box = this.picture.getBoundingClientRect();
    const share = Math.max(0, Math.min(1, (clientX - box.left) / box.width));
    const day = past[0]!.day + share * (past.at(-1)!.day - past[0]!.day);
    const one = past.findLast((sample) => sample.day <= day) ?? past[0]!;
    say(this.when, `Year ${yearOf(one.day)}: ${spokenPast(this.measure!, one.value)}`);
    this.put(one);
  }

  /** Says what holds today, and under the curve since when. */
  private rest(): void {
    const { when, past, value, unit } = this.measure!;
    const holds = when === 'now' ? '' : when;
    const today = `${value}${unit.startsWith('%') ? '' : ' '}${unit}`;
    say(this.when, past.length < 2 ? `${today} ${holds}`.trim() : today);
    say(this.holds, holds);
    if (past.length >= 2) this.put(past.at(-1)!);
  }

  private put(one: Past[number]): void {
    const { past } = this.measure!;
    const first = past[0]!.day;
    const most = Math.max(1e-9, ...past.map(({ value }) => value));
    const share = (one.day - first) / Math.max(1, past.at(-1)!.day - first);
    mark(this.point, 'cx', (share * (CURVE.width - 4) + 2).toFixed(1));
    mark(
      this.point,
      'cy',
      (CURVE.height - 1.5 - (one.value / most) * (CURVE.height - 5)).toFixed(1),
    );
  }
}

const SPARK = { width: 38, height: 18 };

/** Width that the board needs, in pixels. */
export const BOARD = 452;

/** What the rows of the board are called, in the order in which they stand there. */
const HEADINGS: readonly (readonly [Field, string])[] = [
  ['people', 'Life'],
  ['needs', 'Needs'],
  ['machines', 'Machines'],
  ['outside', 'World'],
];
const isAbout = (field: Field, { name }: Measure): boolean =>
  (FIELDS[field].flat() as readonly MeasureName[]).includes(name);

interface Cell {
  readonly reading: Reading;
  readonly spark: SVGPathElement;
}

/** Every reading there is, each with its past in small, and below it what the world itself is. */
export class Board {
  readonly node: HTMLElement;
  private readonly groups = new Map<Field, HTMLElement>();
  private readonly more = make('dl', { class: 'facts' });
  private readonly cells = new Map<MeasureName, Cell>();
  private readonly open: (reading: Reading) => void;
  private written = '';

  constructor(open: (reading: Reading) => void) {
    this.open = open;
    const rows = HEADINGS.map(([field, name]) => {
      const group = make('div', { class: 'board-cells' });
      this.groups.set(field, group);
      return make('div', { class: 'board-row' }, make('h3', { text: name }), group);
    });
    this.node = make('section', { class: 'board scrolls' }, ...rows, this.more);
  }

  show(measures: readonly Measure[], rows: readonly (readonly [string, string])[]): void {
    for (const [field, group] of this.groups) {
      const nodes = measures
        .filter((measure) => isAbout(field, measure))
        .map((measure) => {
          const { reading, spark } = this.cellOf(measure.name);
          reading.show(measure, false);
          const { past, label, value, unit } = measure;
          // Long words are cut in a cell. The pointer that rests there reads them in full.
          naming(reading.node, `${label}: ${value} ${unit}`.trim());
          mark(spark, 'd', past.length < 2 ? null : `M${lineOf(past, SPARK.width, SPARK.height)}`);
          return reading.node;
        });
      hold(group, nodes);
      if (group.parentElement!.hidden !== (nodes.length === 0))
        group.parentElement!.hidden = nodes.length === 0;
    }
    const text = rows.map((row) => row.join()).join();
    if (this.written === text) return;
    this.written = text;
    this.more.replaceChildren(
      ...rows.map(([label, value]) =>
        make('div', {}, make('dt', { text: label }), make('dd', { text: value })),
      ),
    );
  }

  private cellOf(name: MeasureName): Cell {
    const known = this.cells.get(name);
    if (known) return known;
    const reading = new Reading((one) => this.open(one));
    const picture = svg('svg', { ...SPARK, class: 'spark', 'aria-hidden': 'true' });
    const spark = svg('path', { class: 'past-line' });
    picture.append(spark);
    reading.node.append(picture);
    const cell = { reading, spark };
    this.cells.set(name, cell);
    return cell;
  }
}
