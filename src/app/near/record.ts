/**
 * The record: everything that happened, everything that is measured, and the world itself with all
 * of its values. One window holds all three, because whoever asks for one of them soon wants
 * another. It opens where it was called, and it can be moved out of the way.
 */

import { icon } from '../frost/icons.ts';
import { Pane, type Origin } from './pane.ts';
import { givesWay } from '../frost/press.ts';
import { make, svg } from '../dom.ts';
import { FIELDS, type Field, type Measure, type MeasureName } from '../play/measures.ts';
import { fadesAtEdges } from './edge.ts';
import type { Page } from './pages.ts';

export type Chapter = 'answer' | 'story' | 'readings' | 'world';
export const CHAPTER_WORDS: Record<Chapter, string> = {
  answer: 'What came of it',
  story: 'Story',
  readings: 'Readings',
  world: 'World',
};

/** Free room at the edges of the window. */
const EDGE = 16;
/** Free room between the corner and the record that hangs under it. */
const GAP = 8;
const LEAST_WIDTH = 288;

export class RecordWindow {
  readonly pane: Pane;
  chapter: Chapter = 'story';
  private readonly tabs = make('div', { class: 'tabs', attributes: { role: 'tablist' } });
  private readonly head: HTMLElement;
  private readonly body = make('div', { class: 'record-body' });
  private readonly content: HTMLElement;
  private at = { left: EDGE, top: 0 };
  /** The lowest that it may reach on its own, in pixels. A hand may pull it further. */
  private floor = innerHeight;
  /** Whether it hangs under the corner, as long as no hand has taken it away from there. */
  private hangs = false;
  private shown = '';

  constructor(calm: boolean, choose: (chapter: Chapter) => void, close: () => void) {
    this.pane = new Pane('record', calm);
    const closing = make(
      'button',
      {
        class: 'sign-key small',
        attributes: { type: 'button', 'aria-label': 'Close' },
        on: { click: close },
      },
      icon('close', 14),
    );
    givesWay(closing);
    this.head = make('header', { class: 'record-head' }, this.tabs, closing);
    this.content = make('div', { class: 'record-content' }, this.head, this.body);
    this.pane.node.setAttribute('role', 'dialog');
    this.pane.node.setAttribute('aria-label', 'The record');
    fadesAtEdges(this.body);
    this.pane.fill(this.content);
    this.tabs.addEventListener('click', ({ target }) => {
      const { chapter } = (target as HTMLElement).dataset;
      if (chapter) choose(chapter as Chapter);
    });
    this.letMove();
    document.body.append(this.pane.node);
  }

  get isOpen(): boolean {
    return this.pane.isOpen;
  }

  /** Lets a hand take the window by its head. */
  private letMove(): void {
    const { head } = this;
    let grip: { x: number; y: number } | null = null;
    head.addEventListener('pointerdown', (event) => {
      if ((event.target as HTMLElement).closest('button')) return;
      head.setPointerCapture(event.pointerId);
      grip = { x: event.clientX - this.at.left, y: event.clientY - this.at.top };
      this.floor = innerHeight;
      this.hangs = false;
    });
    head.addEventListener('pointermove', (event) => {
      if (!grip) return;
      this.at = { left: event.clientX - grip.x, top: event.clientY - grip.y };
      this.pane.pullTo({ ...this.at, x: 0, y: 0 });
    });
    for (const end of ['pointerup', 'pointercancel'] as const)
      head.addEventListener(end, () => {
        grip = null;
        this.settle();
      });
  }

  /** Comes back into the window if somebody has pulled it over the edge. */
  private settle(): void {
    const { width, height } = this.pane.size;
    const within = (value: number, room: number): number =>
      Math.max(EDGE, Math.min(value, room - EDGE));
    this.at = {
      left: within(this.at.left, innerWidth - width),
      top: within(this.at.top, Math.min(this.floor, innerHeight) - height),
    };
    this.pane.moveTo({ ...this.at, x: 0, y: 0 });
  }

  /** Grows out of a key of the corner, and hangs under it until a hand takes it away. */
  openUnder(origin: Origin, corner: DOMRect): void {
    if (!this.isOpen) {
      const width = Math.max(LEAST_WIDTH, Math.round(corner.width));
      this.content.style.setProperty('--record-width', `${width}px`);
      this.hangs = true;
      this.at = { left: corner.left, top: corner.bottom + GAP };
      this.floor = innerHeight;
    }
    this.pane.open(origin, { ...this.at, x: 0, y: 0 });
  }

  /** Grows out of a key that stands lower, and stands above it. */
  openOver(origin: Origin, floor: number): void {
    if (!this.isOpen) {
      const { width, height } = this.pane.size;
      this.hangs = false;
      this.floor = floor;
      this.at = { left: origin.x - width / 2, top: floor - EDGE - height };
    }
    this.pane.open(origin, { ...this.at, x: 0, y: 0 });
  }

  /** Shows a chapter, and the names of those that there are. */
  show(chapter: Chapter, chapters: readonly Chapter[], page: Page): void {
    this.chapter = chapter;
    const key = `${chapter} ${chapters.join()}`;
    if (key !== this.shown) {
      this.shown = key;
      this.tabs.replaceChildren(
        ...chapters.map((one) =>
          make('button', {
            class: `tab${one === chapter ? ' on' : ''}`,
            text: CHAPTER_WORDS[one],
            attributes: {
              type: 'button',
              role: 'tab',
              'aria-selected': String(one === chapter),
              'data-chapter': one,
            },
          }),
        ),
      );
    }
    page.update();
    if (this.body.firstElementChild === page.node) return;
    this.body.replaceChildren(page.node);
    this.body.scrollTop = 0;
    page.node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
  }

  /** Gives way to the corner, and to the edge of the window when its content has grown. */
  advance(seconds: number, corner: HTMLElement): boolean {
    if (this.isOpen && this.hangs) {
      const top = corner.offsetTop + corner.offsetHeight + GAP;
      if (top !== this.at.top) {
        this.at = { ...this.at, top };
        this.pane.moveTo({ ...this.at, x: 0, y: 0 });
      }
    } else if (this.isOpen) {
      const floor = Math.min(this.floor, innerHeight) - EDGE;
      if (this.at.top + this.pane.size.height > floor && this.at.top > EDGE) this.settle();
    }
    return this.pane.advance(seconds);
  }
}

const HEADINGS: readonly (readonly [Field, string])[] = [
  ['people', 'Life'],
  ['needs', 'Needs'],
  ['machines', 'Machines'],
  ['outside', 'World'],
];
const isAbout = (field: Field, { name }: Measure): boolean =>
  (FIELDS[field].flat() as readonly MeasureName[]).includes(name);
/** Size of the small line that shows the past of a reading, in pixels. */
const SPARK = { width: 52, height: 16 };

function spark(past: Measure['past']): string {
  if (past.length < 2) return '';
  const from = past[0]!.day;
  const span = Math.max(1, past.at(-1)!.day - from);
  const most = Math.max(...past.map(({ value }) => value), 1e-9);
  const { width, height } = SPARK;
  return `M${past
    .map(
      ({ day, value }) =>
        `${(((day - from) / span) * width).toFixed(1)} ${(height - 1 - (Math.max(0, value) / most) * (height - 2)).toFixed(1)}`,
    )
    .join('L')}`;
}

/** One reading: what it is, its past, and its value. A touch says when it holds, and why. */
class Reading {
  readonly node: HTMLElement;
  private readonly line = svg('path');
  private readonly name: HTMLElement;
  private readonly value = make('span', { class: 'amount' });
  private readonly unit = make('span', { class: 'unit' });
  private readonly why = make('p', { class: 'why' });
  private shown = '';

  constructor(label: string) {
    this.name = make('span', { text: label });
    const picture = svg('svg', { class: 'spark', ...SPARK, 'aria-hidden': 'true' });
    picture.append(this.line);
    const detail = make('div', { class: 'reading-why' }, this.why);
    detail.hidden = true;
    const head = make(
      'button',
      {
        class: 'reading-head',
        attributes: { type: 'button', 'aria-expanded': 'false' },
        on: {
          click: () => {
            detail.hidden = !detail.hidden;
            head.setAttribute('aria-expanded', String(!detail.hidden));
          },
        },
      },
      this.name,
      picture as never as HTMLElement,
      this.value,
      this.unit,
    );
    this.node = make('div', { class: 'reading-line' }, head, detail);
  }

  show({ value, unit, when, why, past, alarm }: Measure): void {
    const key = `${value} ${unit} ${when} ${why} ${past.length}`;
    if (key === this.shown) return;
    this.shown = key;
    // Some values bring their unit along, such as "14 months". All units stand under each other.
    const [amount = '', ...own] = value.split(' ');
    this.value.textContent = amount;
    this.unit.textContent = unit || own.join(' ');
    this.name.classList.toggle('long', past.length < 2);
    this.line.setAttribute('d', spark(past));
    this.why.textContent = [when && `${when[0]!.toUpperCase()}${when.slice(1)}.`, why]
      .filter(Boolean)
      .join(' ');
    this.node.classList.toggle('alarm', alarm >= 0.5);
  }
}

/** Everything that is measured, in one place. */
export function readingsPage(
  read: () => readonly Measure[],
  facts: () => readonly (readonly [string, string])[],
): Page {
  const node = make('div', { class: 'readings' });
  const lines = new Map<string, Reading>();
  const world = make('dl', { class: 'facts' });
  let shown = '';
  return {
    node,
    update(): void {
      const measures = read();
      const key = measures.map(({ name, label }) => name + label).join();
      for (const measure of measures) {
        const id = measure.name + measure.label;
        let line = lines.get(id);
        if (!line) lines.set(id, (line = new Reading(measure.label)));
        line.show(measure);
      }
      if (key === shown) return;
      shown = key;
      world.replaceChildren(
        ...facts().map(([label, value]) =>
          make('div', {}, make('dt', { text: label }), make('dd', { text: value })),
        ),
      );
      node.replaceChildren(
        ...HEADINGS.flatMap(([field, words]) => {
          const own = measures.filter((measure) => isAbout(field, measure));
          return own.length === 0
            ? []
            : [
                make('h3', { text: words }),
                ...own.map(({ name, label }) => lines.get(name + label)!.node),
              ];
        }),
        make('h3', { text: 'World' }),
        world,
      );
    },
  };
}
