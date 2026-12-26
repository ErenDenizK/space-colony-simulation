/**
 * Every reading there is, in one window that can be pulled anywhere. It stays until somebody closes
 * it, so that the town can be watched beside its numbers.
 */

import { make } from '../dom.ts';
import type { Pane, Place } from '../frost/pane.ts';
import { clamp } from '../../core/math.ts';
import type { Field, MeasureName } from '../play/measures.ts';
import { key, mark, originOf, say } from './parts.ts';
import { ReadingLine, type Shown } from './reading.ts';
import type { Room } from './room.ts';
import { EDGE, underTop } from './room.ts';

/** The groups of the window, each with what it holds. */
const GROUPS: readonly { readonly words: string; readonly fields: readonly Field[] }[] = [
  { words: 'People', fields: ['town'] },
  { words: 'Machines and stores', fields: ['works', 'stores'] },
  { words: 'Outside', fields: ['sky'] },
];

/** Facts that stand here as readings already. */
const MEASURED: ReadonlySet<string> = new Set(['People', 'Food', 'Power', 'Spare parts', 'Mood']);

/** How many of the people are children, which the reading of all people does not say. */
function childrenOf(fact: Fact): Fact {
  const [label, value, other] = fact;
  const pattern = /, (\d+) under (\d+)$/;
  const [, count, age] = pattern.exec(value) ?? [];
  if (label !== 'People' || count === undefined) return fact;
  return [`Under ${age}`, count, other === null ? null : (pattern.exec(other)?.[1] ?? '0')];
}

/** A plain fact about the colony, which has no past to show. */
type Fact = readonly [label: string, value: string, other: string | null];

export class Readings {
  readonly pane: Pane;
  private readonly content: HTMLElement;
  private readonly groups = new Map<Field, HTMLElement>();
  private readonly lines = new Map<MeasureName, ReadingLine>();
  private readonly facts = make('dl', { class: 'reading-facts' });
  private readonly head: HTMLElement;
  private origin: HTMLElement | null = null;
  /** Where its upper left corner stands. */
  private left = EDGE;
  private top = underTop();
  /** Whether somebody has pulled it to a place of its own. */
  isMoved = false;

  /** Writes what it shows. Runs before it opens, so that it has its size from the start. */
  private readonly refresh: () => void;

  constructor(room: Room, refresh: () => void) {
    this.refresh = refresh;
    this.pane = room.pane('window');
    this.head = make(
      'header',
      { class: 'window-head' },
      make('h2', { text: 'All readings' }),
      key({ class: 'small', sign: 'close', name: 'Close', act: () => this.close() }),
    );
    const list = make('div', { class: 'scroll' });
    for (const { words, fields } of GROUPS) {
      const group = make('ul', { class: 'reading-group', attributes: { 'aria-label': words } });
      for (const field of fields) this.groups.set(field, group);
      list.append(group);
      if (fields.includes('town')) list.append(this.facts);
    }
    this.content = make('section', { class: 'sheet readings' }, this.head, list);
    this.pane.fill(this.content);
    this.takePulls();
  }

  get isOpen(): boolean {
    return this.pane.isOpen;
  }

  /** Grows out of the key that has called it. */
  open(from: HTMLElement): void {
    this.origin = from;
    this.refresh();
    this.pane.open(originOf(from), this.place);
  }

  close(): void {
    const { origin, pane } = this;
    if (pane.node.contains(document.activeElement)) origin?.focus({ preventScroll: true });
    pane.close(origin?.isConnected ? originOf(origin) : undefined);
  }

  write(readings: readonly Shown[], facts: readonly Fact[], day: number): void {
    const names = new Set(readings.map(({ now }) => now.name));
    for (const [name, line] of this.lines) {
      if (names.has(name)) continue;
      line.node.remove();
      this.lines.delete(name);
    }
    for (const shown of readings) {
      const line = this.lines.get(shown.now.name);
      if (line) line.write(shown, day);
      else {
        const made = new ReadingLine(shown, day);
        this.lines.set(shown.now.name, made);
        this.groups.get(shown.now.field)!.append(made.node);
      }
    }
    this.writeFacts(facts);
  }

  private writeFacts(all: readonly Fact[]): void {
    const facts = all.map(childrenOf).filter(([label]) => !MEASURED.has(label));
    const { children } = this.facts;
    while (children.length > facts.length) this.facts.lastElementChild!.remove();
    facts.forEach(([label, value, other], i) => {
      const row = children[i] ?? make('div', {}, make('dt'), make('dd'));
      if (!row.parentElement) this.facts.append(row);
      say(row.firstElementChild!, label);
      say(row.lastElementChild!, other === null ? value : `${value} | ${other}`);
    });
  }

  private get place(): Place {
    return { left: this.left, top: this.top, x: 0, y: 0 };
  }

  /** Keeps it inside of a window that has become smaller. */
  settle(): void {
    this.moveTo(this.left, this.top);
  }

  private moveTo(left: number, top: number): void {
    const { offsetWidth: width, offsetHeight: height } = this.content;
    this.left = Math.round(clamp(left, EDGE, Math.max(EDGE, innerWidth - width - EDGE)));
    this.top = Math.round(clamp(top, EDGE, Math.max(EDGE, innerHeight - height - EDGE)));
    this.pane.follow(this.place);
  }

  /** Its head can be pulled with a pointer, or with the arrows of the keyboard. */
  private takePulls(): void {
    const { head } = this;
    mark(head, 'tabindex', '0');
    mark(head, 'role', 'group');
    mark(head, 'aria-label', 'All readings. The arrows move this window.');
    let from: { x: number; y: number } | null = null;
    head.addEventListener('pointerdown', (event) => {
      if (event.target instanceof Element && event.target.closest('.key')) return;
      from = { x: event.clientX - this.left, y: event.clientY - this.top };
      head.setPointerCapture(event.pointerId);
    });
    head.addEventListener('pointermove', (event) => {
      if (!from) return;
      this.isMoved = true;
      this.moveTo(event.clientX - from.x, event.clientY - from.y);
    });
    for (const end of ['pointerup', 'pointercancel'] as const)
      head.addEventListener(end, () => (from = null));
    head.addEventListener('keydown', (event) => {
      const way = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      }[event.key];
      if (!way || event.target !== head) return;
      event.preventDefault();
      this.isMoved = true;
      this.moveTo(this.left + way[0]! * 16, this.top + way[1]! * 16);
    });
  }
}
