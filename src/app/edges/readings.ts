/**
 * Every reading there is, in one small instrument that can be pulled anywhere. It stays until
 * somebody closes it, so that the town can be watched beside its numbers.
 *
 * Its keys are the four questions that people ask. Each has a page of cells, and one of them, at
 * first the most telling, stands below in full. Nothing here moves while the years pass but the
 * numbers and the lines themselves.
 */

import { clamp } from '../../core/math.ts';
import { make } from '../dom.ts';
import type { Fade } from '../frost/fade.ts';
import type { Pane, Place } from '../frost/pane.ts';
import { OPENING, Spring } from '../frost/spring.ts';
import { FIELDS, type Field, type MeasureName } from '../play/measures.ts';
import { Detail, type Reach } from './detail.ts';
import { Light } from './light.ts';
import { key, mark, originOf } from './parts.ts';
import { isTrouble, ReadingCell, type Shown } from './reading.ts';
import type { Room } from './room.ts';
import { EDGE, underTop } from './room.ts';

const QUESTIONS: Record<Field, { readonly words: string; readonly asks: string }> = {
  people: { words: 'Life', asks: 'How do they fare?' },
  needs: { words: 'Needs', asks: 'What keeps them alive?' },
  machines: { words: 'Machines', asks: 'What works?' },
  outside: { words: 'World', asks: 'What is it like out there?' },
};
const ALL_FIELDS = Object.keys(QUESTIONS) as Field[];

/** Width of the window, in pixels, and the one that two numbers for each reading need. */
const WIDTH = 300;
const DOUBLE_WIDTH = 374;
/** How far a page comes from the side of its key, in pixels. */
const SLIDE = 12;
/** How far a pointer has to go before it pulls the window and no longer means a key. */
const PULL = 4;

/**
 * What comes and goes, its name, and the reading beside which it stands from the first day on. So a
 * storm fills a cell that was there before, and moves nothing.
 */
const COMES_AND_GOES: Partial<Record<MeasureName, readonly [string, MeasureName]>> = {
  illness: ['Illness', 'mood'],
  strike: ['Strike', 'mood'],
  crops: ['Crop disease', 'greenhouses'],
  frost: ['Frost indoors', 'houses'],
  storm: ['Storm', 'wind'],
  'storm-strength': ['Storm force', 'wind'],
};

/** All readings that answer one question. */
class Page {
  readonly node = make('ul', { class: 'reading-cells' });
  readonly tab: HTMLButtonElement;
  readonly fade: Fade;
  readonly x = new Spring(0);
  readonly light = new Light();
  readonly cells = new Map<MeasureName, ReadingCell>();
  chosen: MeasureName | null = null;
  private readonly names: readonly MeasureName[];

  constructor(room: Room, field: Field, open: () => void) {
    this.names = FIELDS[field];
    const { words, asks } = QUESTIONS[field];
    this.tab = key({ words, name: asks, data: { field }, act: open });
    this.node.setAttribute('aria-label', words);
    this.node.append(this.light.node);
    // It follows the one that goes at once, so that the glass is never empty between them.
    this.fade = room.fade(this.node, 0);
  }

  /** Forgets what it has shown, because it now belongs to another colony. */
  clear(): void {
    for (const { node } of this.cells.values()) node.parentElement!.remove();
    this.cells.clear();
  }

  write(
    readings: ReadonlyMap<MeasureName, Shown>,
    isSeen: boolean,
    choose: (name: MeasureName) => void,
  ): void {
    let isTroubled = false;
    for (const name of this.names) {
      const shown = readings.get(name);
      const [label = '', beside = name] = COMES_AND_GOES[name] ?? [];
      if (!this.cells.has(name) && (shown || readings.has(beside))) {
        this.cells.set(name, new ReadingCell(name, label, () => choose(name)));
        this.order();
      }
      const cell = this.cells.get(name);
      if (shown) cell!.write(shown, isSeen);
      else cell?.rest();
      isTroubled ||= shown !== undefined && isTrouble(shown.now);
    }
    this.tab.classList.toggle('troubled', isTroubled);
    this.tab.disabled = this.cells.size === 0;
    if (!this.chosen || !readings.has(this.chosen)) this.chosen = this.mostTelling(readings);
  }

  /** What is worst, or else what comes first. */
  mostTelling(readings: ReadonlyMap<MeasureName, Shown>): MeasureName | null {
    const there = this.names.flatMap((name) => readings.get(name)?.now ?? []);
    const worst = there.reduce((a, b) => (b.alarm > a.alarm ? b : a), there[0]!);
    if (!worst) return null;
    return isTrouble(worst) ? worst.name : there[0]!.name;
  }

  private order(): void {
    for (const name of this.names) {
      const node = this.cells.get(name)?.node;
      if (node) this.node.append(node.parentElement ?? make('li', {}, node));
    }
  }

  /** Puts the light behind the chosen cell. */
  lightUp(flows: boolean): void {
    for (const [name, cell] of this.cells) cell.choose(name === this.chosen);
    this.light.to(this.cells.get(this.chosen!)?.node.parentElement ?? null, flows);
  }

  advance(seconds: number): void {
    this.light.advance(seconds);
    if (!this.x.advance(seconds, 0.05)) return;
    this.node.style.transform = this.x.rests ? '' : `translateX(${this.x.value.toFixed(1)}px)`;
  }
}

export class Readings {
  readonly pane: Pane;
  private readonly glass: Room;
  private readonly content: HTMLElement;
  private readonly head: HTMLElement;
  /** Holds the page that is shown, and the one that fades. */
  private readonly room: HTMLElement;
  private readonly tabs = new Light();
  private readonly pages: Record<Field, Page>;
  private readonly detail: Detail;
  /** Where the reading in full stands under its page, and how far from there it is still seen. */
  private detailTop = 0;
  private readonly detailAway = new Spring(0, OPENING);
  private field: Field | null = null;
  private readings: ReadonlyMap<MeasureName, Shown> = new Map();
  private day = 0;
  /** What the shown past begins with. Another colony has another one. */
  private colony: object | undefined;
  private origin: HTMLElement | null = null;
  /** Where its upper left corner stands. */
  private left = EDGE;
  private top = underTop();
  /** Whether somebody has pulled it to a place of its own. */
  isMoved = false;

  /** Writes what it shows. Runs before it opens, so that it has its size from the start. */
  private readonly refresh: () => void;

  constructor(room: Room, reach: Reach, refresh: () => void) {
    this.glass = room;
    this.refresh = refresh;
    this.pane = room.pane('window');
    const page = (field: Field): Page => new Page(room, field, () => this.show(field));
    this.pages = {
      people: page('people'),
      needs: page('needs'),
      machines: page('machines'),
      outside: page('outside'),
    };
    const pages = ALL_FIELDS.map((field) => this.pages[field]);
    this.head = make(
      'header',
      { class: 'window-head' },
      make('div', { class: 'reading-tabs' }, this.tabs.node, ...pages.map(({ tab }) => tab)),
      key({ class: 'small', sign: 'close', name: 'Close', act: () => this.close() }),
    );
    this.detail = new Detail(room, WIDTH, reach);
    this.room = make('div', { class: 'reading-pages' }, ...pages.map(({ node }) => node));
    this.content = make('section', { class: 'readings' }, this.head, this.room, this.detail.node);
    this.pane.fill(this.content);
    this.takePulls();
  }

  get isOpen(): boolean {
    return this.pane.isOpen;
  }

  /** Grows out of the key that has called it, at one of the readings if somebody was there. */
  open(from: HTMLElement, name: MeasureName | null = null): void {
    // Whoever came with the keyboard goes on inside, and comes back to the key.
    const isByKeyboard = document.activeElement === from && from.matches(':focus-visible');
    this.origin = from;
    mark(from, 'aria-expanded', 'true');
    this.refresh();
    if (name) this.choose(name);
    this.pane.open(originOf(from), this.place);
    if (isByKeyboard) this.glass.afterwards(() => this.pages[this.field!].tab.focus());
  }

  close(): void {
    const { origin, pane } = this;
    if (pane.node.contains(document.activeElement)) origin?.focus({ preventScroll: true });
    if (origin) mark(origin, 'aria-expanded', 'false');
    pane.close(origin?.isConnected ? originOf(origin) : undefined);
  }

  write(readings: readonly Shown[], day: number): void {
    this.readings = new Map(readings.map((one) => [one.now.name, one]));
    this.day = day;
    const people = readings[0]?.now;
    const colony = people?.past[0];
    // After the last death nobody measures any more, and what they measured goes with them.
    const isOther = colony !== this.colony || (people?.value === '0') !== this.isEmpty;
    this.colony = colony;
    this.isEmpty = people?.value === '0';
    for (const field of ALL_FIELDS) {
      if (isOther) this.pages[field].clear();
      this.writePage(field);
    }
    this.fit(readings.some(({ other }) => other !== null) ? DOUBLE_WIDTH : WIDTH);
    if (!this.field || this.pages[this.field].tab.disabled) this.show(this.mostTelling());
    else this.showChosen(false);
    this.keepInside();
  }

  private isEmpty = false;

  private writePage(field: Field): void {
    this.pages[field].write(this.readings, field === this.field, (name) => this.choose(name));
  }

  /** The question to begin with: where something is wrong, or how the people are. */
  private mostTelling(): Field {
    const worst = [...this.readings.values()].reduce((a, b) =>
      b.now.alarm > a.now.alarm ? b : a,
    ).now;
    if (!isTrouble(worst)) return 'people';
    return ALL_FIELDS.find((field) => this.pages[field].cells.has(worst.name)) ?? 'people';
  }

  private fit(width: number): void {
    // A phone held upright has no room for more.
    const free = Math.min(width, innerWidth - 2 * EDGE);
    this.content.style.width = `${free}px`;
    this.detail.fit(free);
  }

  /** Shows one reading in full, wherever it stands. */
  choose(name: MeasureName): void {
    const field = ALL_FIELDS.find((one) => this.pages[one].cells.has(name));
    if (!field) return;
    this.pages[field].chosen = name;
    if (field === this.field) this.showChosen(this.isOpen);
    else this.show(field);
    this.keepInside();
  }

  /** Goes to another question. Its page comes from the side on which its key stands. */
  private show(field: Field): void {
    const old = this.field && this.pages[this.field];
    const page = this.pages[field];
    if (old === page) return;
    const way = this.field && ALL_FIELDS.indexOf(field) < ALL_FIELDS.indexOf(this.field) ? -1 : 1;
    this.field = field;
    this.writePage(field);
    if (old) {
      old.node.classList.add('leaving');
      old.node.inert = true;
      old.fade.go(() => old.node.classList.remove('on'));
      old.x.aim(-way * SLIDE);
    }
    page.node.classList.remove('leaving');
    page.node.classList.add('on');
    page.node.inert = false;
    page.fade.come();
    page.x.jump(this.isOpen ? way * SLIDE : 0);
    page.x.aim(0);
    for (const one of Object.values(this.pages))
      mark(one.tab, 'aria-pressed', String(one === page));
    this.tabs.to(page.tab, this.isOpen);
    this.showChosen(false);
    this.keepInside();
  }

  private showChosen(flows: boolean): void {
    const page = this.pages[this.field!];
    page.lightUp(flows);
    const shown = page.chosen && this.readings.get(page.chosen);
    if (shown) this.detail.write(shown, this.day, this.isOpen);
  }

  /** The page above ends where the reading in full begins, so that no words lie on others. */
  private drawDetail(): void {
    const { detail, detailAway, room } = this;
    const { value, rests } = detailAway;
    detail.node.style.transform = rests ? '' : `translateY(${value.toFixed(1)}px)`;
    room.style.clipPath = rests ? '' : `inset(0 -${SLIDE}px ${(-value).toFixed(1)}px)`;
  }

  advance(seconds: number): void {
    if (!this.isOpen) return;
    if (this.detailAway.advance(seconds, 0.05)) this.drawDetail();
    this.tabs.advance(seconds);
    this.detail.advance(seconds);
    for (const page of Object.values(this.pages)) page.advance(seconds);
  }

  // -------------------------------------------------------------------------
  // Its place

  private get place(): Place {
    return { left: this.left, top: this.top, x: 0, y: 0 };
  }

  /** Keeps it inside of a window that has become smaller. */
  settle(): void {
    this.moveTo(this.left, this.top);
    this.pane.follow(this.place);
  }

  /** Takes its new size after a change. Whatever finds another place flows there with the glass. */
  private keepInside(): void {
    const { left, top, detailAway } = this;
    this.pane.measure();
    const { offsetTop } = this.detail.node;
    if (offsetTop !== this.detailTop) {
      detailAway.jump(this.isOpen ? detailAway.value + this.detailTop - offsetTop : 0);
      detailAway.aim(0);
      this.detailTop = offsetTop;
      this.drawDetail();
    }
    this.moveTo(left, top);
    if (left !== this.left || top !== this.top) this.pane.glide(this.place);
  }

  private moveTo(left: number, top: number): void {
    const { offsetWidth: width, offsetHeight: height } = this.content;
    this.left = Math.round(clamp(left, EDGE, Math.max(EDGE, innerWidth - width - EDGE)));
    this.top = Math.round(clamp(top, EDGE, Math.max(EDGE, innerHeight - height - EDGE)));
  }

  private pullTo(left: number, top: number): void {
    this.isMoved = true;
    this.moveTo(left, top);
    this.pane.follow(this.place);
  }

  /** A mouse can pull it wherever there is no line of the past, and a finger at its head. */
  private takePulls(): void {
    const { head, content } = this;
    mark(head, 'tabindex', '0');
    mark(head, 'role', 'group');
    mark(head, 'aria-label', 'All readings. The arrows move this window.');
    let from: { x: number; y: number } | null = null;
    let pulls = false;
    content.addEventListener('pointerdown', (event) => {
      const { target, pointerType, clientX, clientY } = event;
      pulls = false;
      if (!(target instanceof Element) || target.closest('.past-plot')) return;
      if (pointerType === 'mouse' || head.contains(target))
        from = { x: clientX - this.left, y: clientY - this.top };
    });
    content.addEventListener('pointermove', ({ clientX, clientY, pointerId }) => {
      if (!from) return;
      const left = clientX - from.x;
      const top = clientY - from.y;
      if (!pulls && Math.hypot(left - this.left, top - this.top) < PULL) return;
      if (!pulls) content.setPointerCapture(pointerId);
      pulls = true;
      content.classList.add('pulled');
      this.pullTo(left, top);
    });
    for (const end of ['pointerup', 'pointercancel'] as const)
      content.addEventListener(end, () => {
        from = null;
        content.classList.remove('pulled');
      });
    // Whoever has pulled at a key did not mean the key.
    content.addEventListener('click', (event) => pulls && event.stopPropagation(), true);
    head.addEventListener('keydown', (event) => {
      const way = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      }[event.key];
      if (!way || event.target !== head) return;
      event.preventDefault();
      this.pullTo(this.left + way[0]! * 16, this.top + way[1]! * 16);
    });
  }
}
