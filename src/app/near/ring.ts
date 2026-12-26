/**
 * Everything that can be done at one place, right there: a few beads of glass in an arc on its
 * left, each a word, and a pane on its right that answers. The beads come out of the place and go
 * back into it. Nothing lies on the thing itself.
 *
 * The directions of the beads never change. Near an edge the whole arc steps aside, and the pane
 * finds another side.
 */

import { icon } from '../frost/icons.ts';
import { Pane, type Place } from '../frost/pane.ts';
import { givesWay } from '../frost/press.ts';
import { make } from '../dom.ts';
import type { Box, Standing } from './standing.ts';
import type { Bead, PageName, Slot, Subject } from './subjects.ts';

/** Height of a bead, and the way from the middle of one to the middle of the next. */
const BEAD = 28;
const PITCH = 35;
/** The arc: how far it stands from the middle of a small thing, and half of its height. */
const REACH = 64;
const HALF = 78;
/** Free room between the thing and what stands beside it, and between the pieces themselves. */
const CLEAR = 14;
const GAP = 8;
/** Free room at the edges of the window. */
const EDGE = 16;
/** Seconds between two beads that open. */
const STAGGER = 0.016;

const clamp = (value: number, low: number, high: number): number =>
  Math.max(low, Math.min(high, value));

/** One bead: a word and its sign. The sign lies in the round end, nearest to the thing. */
class BeadPane {
  readonly pane: Pane;
  readonly key: HTMLButtonElement;
  private readonly word = make('span', { class: 'bead-word' });
  private sign = '';
  bead: Bead;

  constructor(bead: Bead, calm: boolean, act: (bead: Bead) => void, hint: (words: string) => void) {
    this.bead = bead;
    this.pane = new Pane('bead', calm);
    this.key = make(
      'button',
      {
        class: 'bead-key',
        attributes: { type: 'button' },
        on: {
          click: () => act(this.bead),
          pointerenter: () => hint(this.bead.hint),
          pointerleave: () => hint(''),
          focus: () => hint(this.bead.hint),
          blur: () => hint(''),
        },
      },
      this.word,
    );
    givesWay(this.key);
    this.show(bead, false);
    this.pane.fill(this.key);
  }

  show(bead: Bead, isOpen: boolean): void {
    this.bead = bead;
    const { key, word } = this;
    if (word.textContent !== bead.words) word.textContent = bead.words;
    if (this.sign !== bead.icon) {
      this.sign = bead.icon;
      key.querySelector('svg')?.remove();
      key.append(icon(bead.icon, 16));
    }
    if (bead.page) {
      if (bead.page !== 'worlds') key.dataset['open'] = bead.page;
      key.setAttribute('aria-expanded', String(isOpen));
    }
    if (bead.tool) key.dataset['tool'] = bead.tool;
    key.setAttribute('aria-description', bead.hint);
    key.classList.toggle('lit', isOpen || bead.isLit === true);
    key.classList.toggle('main', bead.isMain === true);
  }

  /** Lets time pass. A bead is round first, and its word comes up once there is room for it. */
  advance(seconds: number): boolean {
    if (!this.pane.advance(seconds)) return false;
    const { openness } = this.pane;
    this.word.style.opacity = clamp((openness - 0.6) / 0.35, 0, 1).toFixed(2);
    return true;
  }
}

/** A name, how it is, and a sentence. While a bead is touched, it says what comes of that. */
class Card {
  readonly node: HTMLElement;
  private readonly title = make('h2');
  private readonly state = make('span', { class: 'state' });
  private readonly text = make('p', { class: 'said' });
  private readonly aside = make('p', { class: 'aside' });
  private subject: Subject | null = null;
  private hinted = '';

  constructor() {
    this.node = make(
      'div',
      { class: 'card' },
      make('header', {}, this.title, this.state),
      this.text,
      this.aside,
    );
  }

  show(subject: Subject): void {
    this.subject = subject;
    this.write();
  }

  hint(words: string): void {
    // The glass keeps its height while a hand passes over the beads.
    this.node.style.minHeight = words ? `${this.node.offsetHeight}px` : '';
    this.hinted = words;
    this.write();
  }

  private write(): void {
    const { subject, hinted } = this;
    if (!subject) return;
    const set = (node: HTMLElement, words: string): void => {
      if (node.textContent !== words) node.textContent = words;
      node.hidden = words === '';
    };
    set(this.title, subject.title);
    set(this.state, subject.state);
    set(this.text, hinted || subject.text);
    set(this.aside, hinted ? '' : subject.aside);
    this.node.classList.toggle('trouble', subject.isTrouble);
    this.node.classList.toggle('running', subject.isRunning === true);
  }
}

export class Ring {
  readonly node: HTMLElement;
  readonly key: string;
  private readonly calm: boolean;
  private readonly card = new Card();
  private readonly pane: Pane;
  private readonly beads = new Map<Slot, BeadPane>();
  /** Beads that are on their way back, until nothing of them is left. */
  private leaving: BeadPane[] = [];
  private readonly act: (bead: Bead) => void;
  /** On which side the pane stands. It stays there as long as there is room. */
  private side: 'right' | 'left' | 'below' = 'right';
  private isOpen = false;
  private page: HTMLElement | null = null;
  private pageName: PageName | null = null;

  constructor(key: string, calm: boolean, act: (bead: Bead) => void) {
    this.key = key;
    this.calm = calm;
    this.act = act;
    this.pane = new Pane('beside', calm);
    this.pane.fill(this.card.node);
    this.node = make(
      'div',
      { class: 'ring', attributes: { role: 'group' } },
      // For the keyboard, the way leads through the directions from the top down, then to the pane.
      ...Array.from({ length: 5 }, () => make('div')),
      this.pane.node,
    );
    this.node.addEventListener('keydown', (event) => this.walk(event));
    document.body.append(this.node);
  }

  /** Says what there is, and what can be done. `page` stands in the pane instead of the card. */
  show(subject: Subject, page: HTMLElement | null, pageName: PageName | null): void {
    this.node.setAttribute('aria-label', subject.title);
    this.card.show(subject);
    this.page = page;
    this.pageName = page ? pageName : null;
    this.pane.fill(page ?? this.card.node);
    const wanted = new Map(subject.beads.map((bead) => [bead.slot, bead]));
    for (const [slot, old] of this.beads)
      if (!wanted.has(slot)) {
        this.beads.delete(slot);
        old.pane.close();
        this.leaving.push(old);
        // Nobody can take the pointer off a bead that is gone.
        this.card.hint('');
      }
    for (const [slot, bead] of wanted) {
      let one = this.beads.get(slot);
      if (!one) {
        one = new BeadPane(
          bead,
          this.calm,
          (now) => this.act(now),
          (words) => this.page === null && this.card.hint(words),
        );
        this.beads.set(slot, one);
        this.node.children[bead.slot]!.append(one.pane.node);
      }
      one.show(bead, bead.page !== undefined && bead.page === this.pageName);
    }
  }

  /** Puts the arc and the pane around a thing, wherever that is now. */
  layout({ box: walls, line, isSeen }: Standing, taken: Box | null): void {
    this.node.classList.toggle('lost', !isSeen);
    this.node.inert = !isSeen;
    if (!isSeen && this.isOpen) return;
    // The line around its feet belongs to a thing as well.
    const box = {
      ...walls,
      left: Math.min(walls.left, ...line.map(({ x }) => x)),
      right: Math.max(walls.right, ...line.map(({ x }) => x)),
    };
    const middle = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
    const half = (box.right - box.left) / 2;
    const tall = (box.bottom - box.top) / 2;
    const beads = [...this.beads.values()];
    const { width, height } = this.pane.size;
    const [right, bottom] = [innerWidth - EDGE, innerHeight - EDGE];
    // Right ends of the beads, on an arc around something so wide.
    const arc = (wide: number) =>
      beads.map(({ bead, pane }) => {
        const y = (bead.slot - 2) * PITCH;
        const round = BEAD / 2 - Math.max(REACH, wide + BEAD) * Math.sqrt(1 - (y / HALF) ** 2);
        const isBeside = Math.abs(y) < tall + BEAD / 2 + 4;
        const x = isBeside ? Math.min(round, -wide - GAP) : round;
        return { y, x, left: x - pane.size.width };
      });
    let ends = arc(half);
    let start = Math.min(-half, ...ends.map(({ left }) => left));
    let beside = Math.max(BEAD / 2, half) + CLEAR;
    let shift = 0;
    if (middle.x + start < EDGE) {
      if (half > REACH / 4) {
        // It would lie on the thing if it moved only a little, so it stands beside it.
        ends = arc(0);
        start = Math.min(0, ...ends.map(({ left }) => left));
        shift = half + GAP - start;
        beside = BEAD / 2 + CLEAR;
      } else shift = EDGE - middle.x - start;
    }
    const fitsRight = middle.x + shift + beside + width <= right;
    const fitsLeft = middle.x + shift + start - GAP - width >= EDGE;
    if (this.side === 'right' ? !fitsRight : !fitsLeft)
      this.side = fitsRight ? 'right' : fitsLeft ? 'left' : 'below';

    const rows = ends.map(({ y }) => y);
    const above = Math.min(-BEAD / 2, ...rows.map((y) => y - BEAD / 2));
    const under = Math.max(BEAD / 2, ...rows.map((y) => y + BEAD / 2));
    const isUnder = taken !== null && middle.x + shift + start < taken.right + GAP;
    const top = isUnder ? taken.bottom + GAP : EDGE;
    const y = clamp(middle.y, top - above, Math.max(top - above, bottom - under));

    let left: number;
    let upper: number;
    if (this.side === 'below') {
      left = clamp(middle.x + shift - width / 2, EDGE, Math.max(EDGE, right - width));
      upper = y + under + CLEAR;
      if (upper + height > bottom) upper = Math.max(EDGE, y + above - CLEAR - height);
    } else {
      left =
        this.side === 'right' ? middle.x + shift + beside : middle.x + shift + start - GAP - width;
      const isBeneath = taken !== null && left < taken.right + GAP;
      const ceiling = isBeneath ? taken.bottom + GAP : EDGE;
      upper = clamp(y - height / 2, ceiling, Math.max(ceiling, bottom - height));
    }
    const place: Place = { left: left - middle.x, top: upper - middle.y, x: 0, y: 0 };
    const places = ends.map((end): Place => {
      return { left: shift + end.x, top: y - middle.y + end.y, x: 1, y: 0.5 };
    });
    for (const pane of this.panes) pane.carry(middle.x, middle.y);
    if (!this.isOpen) {
      this.isOpen = true;
      this.pane.open({ x: 0, y: 0 }, place);
    } else this.pane.moveTo(place);
    beads.forEach(({ pane, bead }, i) => {
      if (pane.isOpen) pane.moveTo(places[i]!);
      else pane.open({ x: 0, y: 0 }, places[i]!, 0.02 + bead.slot * STAGGER);
    });
  }

  private get panes(): Pane[] {
    return [this.pane, ...[...this.beads.values(), ...this.leaving].map(({ pane }) => pane)];
  }

  close(): void {
    for (const pane of this.panes) pane.close();
  }

  /** Whether everything has gone back, so that it can be forgotten. */
  get isGone(): boolean {
    return this.panes.every((pane) => pane.isGone);
  }

  advance(seconds: number): boolean {
    const beads = [...this.beads.values(), ...this.leaving];
    const moves = [this.pane, ...beads].map((one) => one.advance(seconds)).includes(true);
    if (this.leaving.length > 0)
      this.leaving = this.leaving.filter(({ pane }) => {
        if (pane.isGone) pane.node.remove();
        return !pane.isGone;
      });
    return moves;
  }

  /** Puts the keyboard on its first bead. Returns whether that is there already. */
  focus(): boolean {
    const [first] = this.node.querySelectorAll<HTMLElement>('.bead-key');
    first?.focus();
    return first === document.activeElement;
  }

  /** The arrows go from bead to bead, and to the right into the pane. */
  private walk(event: KeyboardEvent): void {
    const keys = [...this.node.querySelectorAll<HTMLElement>('.bead-key')];
    const at = keys.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    const by = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (by !== 0) keys[(at + by + keys.length) % keys.length]!.focus();
    else if (event.key === 'ArrowRight')
      this.pane.node.querySelector<HTMLElement>('button, input')?.focus();
    else return;
    event.preventDefault();
  }
}
