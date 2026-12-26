/**
 * The record: everything that happened, everything that is measured, and the world itself with all
 * of its values. One window holds all three, because whoever asks for one of them soon wants
 * another. It opens where it was called, and it can be moved out of the way.
 */

import { icon } from '../frost/icons.ts';
import { Pane, type Origin } from '../frost/pane.ts';
import { givesWay } from '../frost/press.ts';
import { make, svg } from '../dom.ts';
import type { Field, Measure } from '../play/measures.ts';
import { fadesBelow } from './edge.ts';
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
    fadesBelow(this.body);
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

  /**
   * Grows out of a key. Unless it is open already, it stands at a place of its own at first, and
   * nothing of it reaches below `floor`.
   */
  open(origin: Origin, at: { left: number; top: number }, floor: number): void {
    if (!this.isOpen) {
      this.at = at;
      this.floor = floor;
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

  /** Follows its content when that has grown over the edge of the window. */
  advance(seconds: number): boolean {
    const { height } = this.pane.size;
    const floor = Math.min(this.floor, innerHeight) - EDGE;
    if (this.isOpen && this.at.top + height > floor && this.at.top > EDGE) this.settle();
    return this.pane.advance(seconds);
  }
}

const FIELDS: readonly (readonly [Field, string])[] = [
  ['town', 'Town'],
  ['stores', 'Stores'],
  ['works', 'Works'],
  ['sky', 'Sky'],
];
/** Size of the small line that shows the past of a reading, in pixels. */
const SPARK = { width: 64, height: 16 };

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
  private readonly value = make('b');
  private readonly unit = make('span', { class: 'unit' });
  private readonly why = make('p', { class: 'why' });
  private shown = '';

  constructor(label: string) {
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
      make('span', { text: label }),
      picture as never as HTMLElement,
      make('span', { class: 'amount' }, this.value, this.unit),
    );
    this.node = make('div', { class: 'reading-line' }, head, detail);
  }

  show({ value, unit, when, why, past, alarm }: Measure): void {
    const key = `${value} ${unit} ${when} ${why} ${past.length}`;
    if (key === this.shown) return;
    this.shown = key;
    this.value.textContent = value;
    this.unit.textContent = unit;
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
        ...FIELDS.flatMap(([field, words]) => {
          const own = measures.filter((measure) => measure.field === field);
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
