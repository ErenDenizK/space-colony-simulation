/**
 * Every reading there is, in one small instrument that can be pulled anywhere. It stays until
 * somebody closes it, so that the town can be watched beside its numbers.
 *
 * Its keys are the four questions that people ask. Each has a page of a few rows, and one row, at
 * first the most telling, stands open. Whatever says more about a reading stands inside of its row.
 * Nothing here moves while the years pass but the numbers and the lines themselves, and what comes
 * and goes, such as an illness, has its row at the end.
 */

import { clamp } from '../../core/math.ts';
import { make } from '../dom.ts';
import type { Fade } from '../frost/fade.ts';
import type { Pane, Place } from '../frost/pane.ts';
import { CLOSING, OPENING, type Feel } from '../frost/spring.ts';
import { FIELDS, type Field, type MeasureName } from '../play/measures.ts';
import { asideOf } from './aside.ts';
import { Detail, type Reach, type Size } from './detail.ts';
import { key, mark, originOf } from './parts.ts';
import { isTrouble, type Shown } from './reading.ts';
import { GAP, HAS_FINGERS, type Room, edge, inset, isLying, isNarrow, underTop } from './room.ts';
import { Turn } from './one-line.ts';

const QUESTIONS: Record<Field, { readonly words: string; readonly asks: string }> = {
  people: { words: 'Life', asks: 'How do they fare?' },
  needs: { words: 'Needs', asks: 'What keeps them alive?' },
  machines: { words: 'Machines', asks: 'What works?' },
  outside: { words: 'World', asks: 'What is it like out there?' },
};
const ALL_FIELDS = Object.keys(QUESTIONS) as Field[];

/** For a mouse. Two futures need room for two numbers in each row. */
const SIZE: Size = { width: 240, row: 24, small: 18, number: 72 };
const DOUBLE: Partial<Size> = { width: 300, number: 128 };
/** For a finger. */
const LARGE: Partial<Size> = { row: 44, small: 36 };
/** Width that the larger questions need beside the key that closes them. */
const WIDE = 300;
const WIDEST = 420;
/** Height of the questions above the rows, for a mouse, and room below the rows. */
const HEAD = 32;
const FOOT = 6;
/** How far a pointer has to go before it pulls the window and no longer means a key. */
const PULL = 4;

type All = ReadonlyMap<MeasureName, Shown>;

/** One reading that people ask for, with all that says more about it. */
class Row {
  readonly names: readonly MeasureName[];
  readonly detail: Detail;
  /** Which of them it tells of, if that is not the one that leads. */
  told: MeasureName | null = null;
  isThere = false;

  constructor(names: readonly MeasureName[], detail: Detail) {
    this.names = names;
    this.detail = detail;
  }

  write(family: readonly Shown[], day: number, flows: boolean): void {
    const told = family.find(({ now }) => now.name === this.told);
    if (!told) this.told = null;
    const [lead, ...others] = family;
    this.detail.write(told ?? lead!, day, flows, family);
    const isHidden = others.some(({ now }) => isTrouble(now)) && !told;
    this.detail.head.classList.toggle('troubled', isHidden);
  }
}

/** All readings that answer one question. */
class Page {
  readonly node = make('div', { class: 'reading-page', attributes: { role: 'group' } });
  readonly tab: HTMLButtonElement;
  readonly fade: Fade;
  readonly rows: Row[] = [];
  opened: Row | null = null;
  /** Whether somebody has closed every row, and wants to see it like that. */
  private isShut = false;
  private readonly field: Field;
  private readonly born: (names: readonly MeasureName[], page: Page) => Row;

  constructor(
    room: Room,
    field: Field,
    show: () => void,
    born: (names: readonly MeasureName[], page: Page) => Row,
  ) {
    this.field = field;
    this.born = born;
    const { words, asks } = QUESTIONS[field];
    this.tab = key({ words, name: asks, data: { field, words }, act: show });
    this.node.setAttribute('aria-label', asks);
    this.node.inert = true;
    // It waits for the page before it, and then nothing else has to keep it.
    this.fade = room.fade(this.node, 0);
  }

  /** Whether there is anything to say, and whether some of it is trouble. */
  look(all: All): void {
    const there = FIELDS[this.field].flat().flatMap((name) => all.get(name)?.now ?? []);
    this.tab.classList.toggle('troubled', there.some(isTrouble));
    this.tab.disabled = there.length === 0;
  }

  write(all: All, day: number, flows: boolean): void {
    for (const names of FIELDS[this.field]) {
      const family = names.flatMap((name) => all.get(name) ?? []);
      let row = this.rows.find((one) => one.names === names);
      if (!row && family.length > 0) {
        row = this.born(names, this);
        this.rows.push(row);
        this.rows.sort((a, b) => this.placeOf(a) - this.placeOf(b));
        this.node.insertBefore(
          row.detail.node,
          this.rows[this.rows.indexOf(row) + 1]?.detail.node ?? null,
        );
      }
      if (!row) continue;
      row.isThere = family.length > 0;
      if (row.isThere) row.write(family, day, flows);
      else if (this.opened === row) this.opened = null;
    }
    if (!this.opened && !this.isShut) this.openMostTelling(all);
  }

  private placeOf(row: Row): number {
    return (FIELDS[this.field] as readonly (readonly MeasureName[])[]).indexOf(row.names);
  }

  /** What is worst, or else what comes first. */
  private openMostTelling(all: All): void {
    const there = this.rows
      .filter(({ isThere }) => isThere)
      .flatMap((row) => row.names.flatMap((name) => ({ row, now: all.get(name)?.now })));
    const worst = there.reduce(
      (a, b) => ((b.now?.alarm ?? 0) > (a.now?.alarm ?? 0) ? b : a),
      there[0]!,
    );
    this.open(worst?.now && isTrouble(worst.now) ? worst.row : (there[0]?.row ?? null), null);
  }

  /** Opens one row, and closes the one that was open. */
  open(row: Row | null, told: MeasureName | null): void {
    const isNew = this.opened !== row;
    if (this.opened && isNew) this.opened.told = null;
    this.opened = row;
    this.isShut = row === null;
    if (!row) return;
    row.told = told === row.names[0] ? null : told;
    if (isNew) row.detail.renew();
  }

  /** Height of all rows once they have come to rest. */
  get height(): number {
    return this.rows.reduce(
      (sum, row) => sum + (row.isThere ? row.detail.heightWhen(row === this.opened) : 0),
      0,
    );
  }

  aim(flows: boolean, feel: Feel): void {
    for (const row of this.rows) {
      row.detail.aim(row === this.opened && row.isThere, row.isThere, feel);
      if (!flows) row.detail.settleDown();
    }
    // They have their places before anybody asks where their words are.
    if (!flows) this.advance(0, Infinity);
  }

  /** Lets time pass. `room` is how far the glass goes on below its upper edge. */
  advance(seconds: number, room: number): void {
    let top = 0;
    for (const { detail } of this.rows) {
      const height = detail.advance(seconds);
      detail.draw(top, room - top);
      top += height;
    }
  }
}

export class Readings {
  readonly pane: Pane;
  private readonly reach: Reach;
  private readonly room: Room;
  private readonly content: HTMLElement;
  private readonly head: HTMLElement;
  /** Holds the pages, and lets them scroll where the window has to be lower than they are. */
  private readonly list: HTMLElement;
  private readonly pages: Record<Field, Page>;
  /** The question that was asked last, and the page that is seen until its words are gone. */
  private field: Field = 'people';
  private seen: Page;
  private readonly turn = new Turn();
  private readings: All = new Map();
  private day = 0;
  private size = SIZE;
  private height = 0;
  private isDouble = false;
  /** While everything is written, its height is found out once, at the end. */
  private isWriting = false;
  private isAsked = false;
  private origin: HTMLElement | null = null;
  /** Where its upper left corner stands. */
  private left = edge.left;
  private top = edge.top;
  /** Whether somebody has pulled it to a place of its own. */
  isMoved = false;

  /** Writes what it shows. Runs before it opens, so that it has its size from the start. */
  private readonly refresh: () => void;

  constructor(room: Room, reach: Reach, refresh: () => void) {
    this.room = room;
    this.reach = reach;
    this.refresh = refresh;
    this.pane = room.page('window');
    const page = (field: Field): Page =>
      new Page(
        room,
        field,
        () => this.show(field),
        (names, own) => this.born(names, own),
      );
    this.pages = {
      people: page('people'),
      needs: page('needs'),
      machines: page('machines'),
      outside: page('outside'),
    };
    this.seen = this.pages[this.field];
    const pages = ALL_FIELDS.map((field) => this.pages[field]);
    this.head = make(
      'header',
      { class: 'window-head' },
      make('div', { class: 'reading-tabs' }, ...pages.map(({ tab }) => tab)),
      key({ class: 'small', sign: 'close', name: 'Close', act: () => this.close() }),
    );
    this.list = make('div', { class: 'reading-pages' }, ...pages.map(({ node }) => node));
    this.content = make('section', { class: 'readings' }, this.head, this.list);
    this.pane.fill(this.content);
    this.swap();
    this.takePulls();
  }

  private born(names: readonly MeasureName[], page: Page): Row {
    const row: Row = new Row(
      names,
      new Detail(
        this.room,
        this.reach,
        () => page === this.pages[this.field] && this.settleRows(true),
        () => this.touch(page, row),
        (name) => this.tell(page, row, name === row.told ? null : name),
      ),
    );
    row.detail.fit(this.size);
    return row;
  }

  get isOpen(): boolean {
    return this.pane.isOpen;
  }

  /** Grows out of the key that has called it, at one of the readings if somebody was there. */
  open(from: HTMLElement, name: MeasureName | null = null): void {
    // Whoever came with the keyboard goes on inside, and comes back to the key.
    const isByKeyboard = document.activeElement === from && from.matches(':focus-visible');
    this.room.call(this);
    this.origin = from;
    mark(from, 'aria-expanded', 'true');
    this.refresh();
    if (name) this.choose(name);
    this.pages[this.field].opened?.detail.renew();
    if (!this.isMoved) {
      // It hangs below its key, and ends where the glass with the key does.
      const { right } = from.getBoundingClientRect();
      this.left = isNarrow() ? edge.left : right + 1 - this.size.width;
      // On a phone on its side, the tools stand there.
      if (isLying()) this.left = right + GAP;
      this.top = underTop();
    }
    this.stepAside();
    this.uncover(() => this.pane.open(originOf(from), this.place));
    if (isByKeyboard) this.room.afterwards(() => this.pages[this.field].tab.focus());
  }

  close(): void {
    const { origin, pane } = this;
    if (pane.node.contains(document.activeElement)) origin?.focus({ preventScroll: true });
    if (origin) mark(origin, 'aria-expanded', 'false');
    this.uncover(() => pane.close(origin?.isConnected ? originOf(origin) : undefined));
  }

  /**
   * The glass looks after all words that take room on its page. While it stands open, the rows take
   * none, because they move by themselves and know best what there is room for.
   */
  private uncover(act: () => void): void {
    const { style } = this.seen.node;
    style.height = `${this.seen.height}px`;
    act();
    style.height = '';
  }

  write(readings: readonly Shown[], day: number): void {
    this.readings = new Map(readings.map((one) => [one.now.name, one]));
    this.day = day;
    this.isDouble = readings.some(({ other }) => other !== null);
    for (const field of ALL_FIELDS) this.pages[field].look(this.readings);
    this.fit();
    if (!this.isAsked || this.pages[this.field].tab.disabled) {
      this.isAsked = true;
      this.show(this.mostTelling());
    } else this.writePage(this.isOpen);
  }

  private writePage(flows: boolean): void {
    this.isWriting = true;
    this.pages[this.field].write(this.readings, this.day, flows);
    this.isWriting = false;
    this.settleRows(flows);
  }

  /** The question to begin with: where something is wrong, or how the people are. */
  private mostTelling(): Field {
    const all = [...this.readings.values()].map(({ now }) => now);
    const worst = all.reduce((a, b) => (b.alarm > a.alarm ? b : a));
    if (!isTrouble(worst)) return 'people';
    return this.fieldOf(worst.name);
  }

  private fieldOf(name: MeasureName): Field {
    return ALL_FIELDS.find((field) => FIELDS[field].flat().includes(name as never))!;
  }

  /** Takes the size that the window of the browser and the number of futures ask for. */
  private fit(): void {
    // Beside the larger keys of a finger, the column of distances has to stay free.
    const taken = edge.left + (HAS_FINGERS ? inset.right() : edge.right);
    const width = Math.min(innerWidth - taken, WIDEST);
    const { content, isDouble } = this;
    const size = {
      ...SIZE,
      ...(isDouble && DOUBLE),
      ...(HAS_FINGERS && { ...LARGE, width: WIDE }),
      ...(isNarrow() && { ...LARGE, width }),
    };
    this.size = size;
    this.isWriting = true;
    content.classList.toggle('large', isNarrow() || HAS_FINGERS);
    content.style.width = `${size.width}px`;
    for (const { rows } of Object.values(this.pages))
      for (const { detail } of rows) detail.fit(size);
    this.isWriting = false;
  }

  // -------------------------------------------------------------------------
  // What it shows

  /** Shows one reading in full, wherever it stands. */
  choose(name: MeasureName): void {
    const field = this.fieldOf(name);
    if (field !== this.field) this.show(field);
    const page = this.pages[field];
    const row = page.rows.find(({ names }) => names.includes(name));
    if (row) this.tell(page, row, name);
  }

  /** A row that is touched opens. One that is open goes back to what leads it, and then closes. */
  private touch(page: Page, row: Row): void {
    if (page.opened !== row || row.told) this.tell(page, row, null);
    else this.tell(page, null, null);
  }

  private tell(page: Page, row: Row | null, told: MeasureName | null): void {
    page.open(row, told);
    this.writePage(this.isOpen);
  }

  /** Goes to another question. Its words come when those before them are gone. */
  private show(field: Field): void {
    this.field = field;
    const page = this.pages[field];
    for (const one of Object.values(this.pages))
      mark(one.tab, 'aria-pressed', String(one === page));
    this.writePage(this.isOpen && page === this.seen);
    if (page === this.seen) this.turn.stay(page.fade);
    else if (this.isOpen) this.turn.after(this.seen.fade, () => this.swap());
    else this.swap();
  }

  private swap(): void {
    this.seen.node.classList.remove('on');
    this.seen.node.inert = true;
    this.seen = this.pages[this.field];
    this.list.scrollTop = 0;
    this.seen.node.classList.add('on');
    this.seen.node.inert = false;
    this.turn.stay(this.seen.fade);
  }

  /** Lets every row and the glass go to their new height together. */
  private settleRows(flows: boolean): void {
    if (this.isWriting) return;
    const page = this.pages[this.field];
    const height = this.headHeight + page.height + FOOT;
    const feel = height < this.height ? CLOSING : OPENING;
    page.aim(flows && this.isOpen, feel);
    if (height === this.height) return;
    this.height = height;
    this.content.style.height = `${height}px`;
    this.keepInside();
  }

  private get headHeight(): number {
    return Math.max(HEAD, this.size.row);
  }

  advance(seconds: number): void {
    const { pane, list } = this;
    const { height, opacity } = pane.node.style;
    if (!this.isOpen && Number(opacity) < 0.01) return;
    const glass = parseFloat(height) + list.scrollTop;
    this.turn.look(this.seen.fade);
    this.seen.advance(seconds, glass - this.headHeight);
  }

  // -------------------------------------------------------------------------
  // Its place

  private get place(): Place {
    return { left: this.left, top: this.top, x: 0, y: 0 };
  }

  /** Keeps it inside of a window that has become smaller. */
  settle(): void {
    if (!this.isOpen) return;
    this.fit();
    this.settleRows(false);
    if (isNarrow() && !this.isMoved) [this.left, this.top] = [edge.left, underTop()];
    this.moveTo(this.left, this.top);
    this.pane.follow(this.place);
  }

  /** Takes its new size after a change. If that needs another place, the glass flows there. */
  private keepInside(): void {
    this.pane.measure();
    this.stepAside();
  }

  /** Flows to where no other piece lies over its words. */
  private stepAside(): void {
    const { offsetWidth: width, offsetHeight: height } = this.content;
    this.moveTo(this.left, this.top);
    // A narrow window has no other place for it.
    if (isNarrow()) return;
    const pieces = [...document.querySelectorAll('.pane.piece.open')];
    const { left, top } = asideOf(
      { left: this.left, top: this.top, width, height },
      pieces.map((piece) => piece.getBoundingClientRect()),
      innerWidth,
      innerHeight,
    );
    this.moveTo(left, top);
    this.pane.glide(this.place);
  }

  private moveTo(left: number, top: number): void {
    const { offsetWidth: width, offsetHeight: height } = this.content;
    this.left = Math.round(
      clamp(left, edge.left, Math.max(edge.left, innerWidth - width - edge.right)),
    );
    this.top = Math.round(
      clamp(top, edge.top, Math.max(edge.top, innerHeight - height - edge.bottom)),
    );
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
    // A quick hand is out of the window before it has moved, so the whole page listens.
    addEventListener('pointermove', ({ clientX, clientY, pointerId }) => {
      if (!from) return;
      const left = clientX - from.x;
      const top = clientY - from.y;
      if (!pulls && Math.hypot(left - this.left, top - this.top) < PULL) return;
      if (!pulls) {
        content.setPointerCapture(pointerId);
        // The key below the hand is only a handle now, and Space must not press it afterwards.
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      }
      pulls = true;
      content.classList.add('pulled');
      this.pullTo(left, top);
    });
    for (const end of ['pointerup', 'pointercancel'] as const)
      addEventListener(end, () => {
        if (from && pulls) this.stepAside();
        from = null;
        content.classList.remove('pulled');
      });
    // Whoever has pulled at a key did not mean the key. The keyboard always does.
    content.addEventListener(
      'click',
      (event) => pulls && event.detail > 0 && event.stopPropagation(),
      true,
    );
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
