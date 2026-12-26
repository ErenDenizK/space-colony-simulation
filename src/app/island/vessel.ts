/**
 * The one piece of glass, and the way in which it changes.
 *
 * Its glass and its words are two layers. The words stand still on a sheet that is fixed to the
 * window, and the glass is the opening through which they are seen. So the glass may flow to any
 * size, and no word ever stretches or slides with it.
 *
 * Below is the row: single pieces that every state of the island is put together from. One that is
 * needed in the next state as well glides to its new place, and the others fade. Above the row
 * there is room for one thing at a time. It spreads like oil from the piece that was pressed, and
 * draws back into it.
 */

import { make } from '../dom.ts';
import { Spring, type Feel } from '../frost/spring.ts';

/** Height of the row, in pixels. Half of it is the radius of the glass. */
export const ROW = 42;
/** Room between the glass and the lower edge of the window. */
export const BELOW = 16;
/** Room at both ends of the row. */
const PAD = 7;
/** The largest that the glass can become, and the least width of what opens over the row. */
const SHEET = { width: 560, height: 640 };
export const ROOM = 376;
/** Width of the soft edge with which something spreads. */
const SOFT = 110;

const FLOWS: Feel = { seconds: 0.4, damping: 0.86 };
const GLIDES: Feel = { seconds: 0.36, damping: 1 };
const SPREADS: Feel = { seconds: 0.5, damping: 1 };
const DRAWS_BACK: Feel = { seconds: 0.34, damping: 1 };
const COMES: Feel = { seconds: 0.3, damping: 1 };
const GOES: Feel = { seconds: 0.15, damping: 1 };

/** Words wait until those before them have gone, so that two never lie on each other. */
const seenAt = (shown: number): number => Math.min(1, Math.max(0, (shown - 0.24) / 0.7));
/** Where words begin that do not have to wait, and pieces that have to wait longer. */
const ALONE = 0.2;
const WAITS = -0.5;
/** How far a whole new row comes from the side, in pixels, where nothing of the old one stays. */
const LIFT = 6;

/** One part of the row. It lives as long as the page, whether it is shown or not. */
export class Piece {
  readonly node: HTMLElement;
  /** Its left edge, in pixels from the middle of the window. */
  readonly x = new Spring(0, GLIDES);
  readonly shown = new Spring(0, COMES);
  private isDrawn = true;

  constructor(content: HTMLElement) {
    this.node = make('div', { class: 'piece' }, content);
    this.draw();
  }

  get middle(): number {
    return this.x.goal + this.node.offsetWidth / 2;
  }

  /** Comes to its place, from as far away as the piece beside it does. */
  come(x: number, presence: number, by: number, from?: number): void {
    if (this.isGone) {
      this.x.jump(from ?? x - by);
      // While the others make room for it, it waits.
      this.shown.jump(from === undefined ? (by === 0 ? 0 : WAITS) : 1);
    }
    this.x.aim(x);
    this.shown.aim(presence, COMES);
    this.node.inert = false;
  }

  /** Fades, and keeps its distance to the piece beside it meanwhile. */
  go(by: number): void {
    if (this.shown.goal === 0) return;
    this.x.aim(this.x.goal + by);
    this.shown.aim(0, GOES);
    this.node.inert = true;
  }

  /** Whether nothing of it can be seen. */
  get isGone(): boolean {
    return this.shown.goal === 0 && this.shown.value < 0.02;
  }

  /** Is at its place at once. */
  settle(): void {
    if (this.x.rests) return;
    this.x.jump(this.x.goal);
    this.isDrawn = false;
  }

  advance(seconds: number): void {
    const moves = this.x.advance(seconds, 0.2);
    const fades = this.shown.advance(seconds, 0.004);
    if (moves || fades) this.isDrawn = false;
    if (!this.isDrawn) this.draw();
  }

  private draw(): void {
    const { style } = this.node;
    const shown = seenAt(this.shown.value);
    style.visibility = shown === 0 ? 'hidden' : 'visible';
    style.opacity = shown.toFixed(3);
    // Whole pixels, like the glass, so that words stay sharp on their way.
    const x = Math.round(this.x.value * devicePixelRatio) / devicePixelRatio;
    style.transform = `translateX(${x}px)`;
    this.isDrawn = true;
  }
}

/** A piece in one state of the row. */
export interface Slot {
  readonly piece: Piece;
  /** Room before it, in pixels. */
  readonly gap?: number;
  /** Room after it, for words at the round end of the glass. */
  readonly after?: number;
  /** Where something that looks the same has just been. It goes on from there. */
  readonly from?: number;
  /** How strong it is, from 0 to 1. What the open thing does not need steps back. */
  readonly presence?: number;
  /** Whether it may stay away where the window is narrow. */
  readonly isSpare?: boolean;
}

/** Something that has opened over the row, or is on its way back. */
class Room {
  readonly node: HTMLElement;
  readonly width: number;
  height = 0;
  /** Where it spreads from, in pixels from the middle of the window. */
  from: number;
  readonly shown = new Spring(0, COMES);
  readonly reach = new Spring(0, SPREADS);

  constructor(node: HTMLElement, width: number, from: number) {
    this.node = node;
    this.width = width;
    this.from = from;
    node.classList.add('room');
    node.style.width = `${width}px`;
    node.style.marginLeft = `${-width / 2}px`;
  }

  /** How far its edge has to go until all of it can be seen. */
  get whole(): number {
    const x = this.from + this.width / 2;
    return Math.hypot(Math.max(x, this.width - x), this.height + ROW / 2) + SOFT;
  }

  draw(): void {
    const { style } = this.node;
    const { reach } = this;
    style.opacity = seenAt(this.shown.value).toFixed(3);
    const isWhole = reach.rests && reach.value > 0;
    const x = this.from + this.width / 2;
    const at = reach.value;
    const mask = isWhole
      ? ''
      : `radial-gradient(circle at ${x}px calc(100% + ${ROW / 2}px), #000 ${(at - SOFT).toFixed(1)}px, transparent ${at.toFixed(1)}px)`;
    if (style.maskImage !== mask) style.maskImage = mask;
  }
}

export class Vessel {
  readonly node = make('div', { class: 'island' });
  private readonly glass = make('div', { class: 'glass island-glass' });
  private readonly sheet = make('div', { class: 'island-sheet' });
  private readonly pieces = new Set<Piece>();
  private readonly width = new Spring(0, FLOWS);
  private readonly height = new Spring(ROW, FLOWS);
  private rowWidth = 0;
  private room: Room | null = null;
  private going: Room[] = [];
  private readonly watch = new ResizeObserver(() => this.measure());
  private readonly calm: boolean;
  /** The most that the glass can be wide in this window. */
  limit = SHEET.width;
  private isDrawn = false;

  constructor(calm: boolean) {
    this.calm = calm;
    this.node.append(this.glass, this.sheet);
    addEventListener('resize', () => this.fit());
    this.fit();
  }

  /** How high the glass will reach over the lower edge of the window, in pixels. */
  get top(): number {
    return BELOW + this.height.goal;
  }

  /** Width of something that is open over the row already, in pixels, or 0 if it is not. */
  widthOver(node: HTMLElement | null): number {
    return node && this.room?.node === node ? this.room.width : 0;
  }

  /** What the glass will cover, in pixels of the window. */
  get box(): { left: number; right: number; top: number } {
    const half = this.width.goal / 2;
    return {
      left: innerWidth / 2 - half,
      right: innerWidth / 2 + half,
      top: innerHeight - this.top,
    };
  }

  private fit(): void {
    const width = Math.min(SHEET.width, innerWidth - 16);
    this.limit = width - (width % 2);
    const { style } = this.node;
    style.width = `${this.limit}px`;
    style.height = `${Math.min(SHEET.height, innerHeight - 2 * BELOW)}px`;
    style.left = `${Math.round((innerWidth - this.limit) / 2)}px`;
    style.setProperty('--tallest', `${Math.min(430, innerHeight - ROW - 5 * BELOW)}px`);
    this.isDrawn = false;
  }

  /** How wide a row would be, in pixels, without a move. */
  widthOf(slots: readonly Slot[]): number {
    for (const { piece } of slots) this.adopt(piece);
    return slots.reduce(
      (sum, { piece, gap = 0, after = 0 }) => sum + gap + piece.node.offsetWidth + after,
      2 * PAD,
    );
  }

  /** Takes a piece in. The keyboard walks through them in the order in which they stand here. */
  adopt(piece: Piece, before: Piece | null = null): void {
    if (this.pieces.has(piece)) return;
    this.pieces.add(piece);
    this.sheet.insertBefore(piece.node, before?.node ?? null);
  }

  /**
   * Puts the row together anew. It moves as one body: whatever comes or goes keeps its distance to
   * the nearest piece that stays, so that nothing runs through anything else on the way.
   */
  arrange(wanted: readonly Slot[]): void {
    let slots = wanted;
    let total = this.widthOf(slots);
    while (total > this.limit) {
      const spare = slots.findLast(({ isSpare }) => isSpare);
      if (!spare) break;
      slots = slots.filter((slot) => slot !== spare);
      total = this.widthOf(slots);
    }
    // Half of an odd number would put every word between two pixels.
    total += total % 2;
    let x = PAD - total / 2;
    const places = new Map<Piece, number>();
    for (const { piece, gap = 0, after = 0 } of slots) {
      places.set(piece, x + gap);
      x += gap + piece.node.offsetWidth + after;
    }
    const staying = [...places].filter(([piece]) => !piece.isGone);
    const moves = staying.map(([piece, to]) => ({ from: piece.x.goal, to, by: to - piece.x.goal }));
    const near = (end: 'from' | 'to', at: number): number =>
      moves.reduce(
        (best, move) => (Math.abs(move[end] - at) < Math.abs(best[end] - at) ? move : best),
        moves[0] ?? { from: 0, to: 0, by: this.isDrawn ? LIFT : 0 },
      ).by;
    for (const piece of this.pieces) if (!places.has(piece)) piece.go(near('from', piece.x.goal));
    for (const { piece, presence = 1, from } of slots) {
      const to = places.get(piece)!;
      piece.come(to, presence, near('to', to), from);
    }
    this.rowWidth = total;
    this.aim();
  }

  /** Opens something over the row, in the place of whatever is there. Null closes it. */
  open(node: HTMLElement | null, from: number): void {
    const { room } = this;
    if (room?.node === node) return;
    if (room) {
      room.shown.aim(0, node ? GOES : { ...GOES, seconds: 0.22 });
      room.reach.aim(0, DRAWS_BACK);
      room.node.inert = true;
      this.watch.unobserve(room.node);
      this.going.push(room);
      this.room = null;
    }
    if (node) {
      // Whoever changes their mind finds it on its way back, and it turns around.
      const last = this.going.find((one) => one.node === node);
      this.going = this.going.filter((one) => one !== last);
      // A room is as wide as the row, so the glass only rises.
      const width = Math.min(this.limit, Math.max(this.rowWidth, ROOM));
      const next = last ?? new Room(node, width, from);
      next.node.inert = false;
      if (!last) {
        this.sheet.append(node);
        // With nothing to wait for, the first words come with the glass.
        next.reach.jump(SOFT);
        if (!room) next.shown.jump(ALONE);
      }
      this.room = next;
      next.height = node.offsetHeight;
      next.shown.aim(1, COMES);
      next.reach.aim(next.whole, SPREADS);
      this.watch.observe(node);
    }
    this.aim();
  }

  private measure(): void {
    const { room } = this;
    if (!room || room.node.offsetHeight === room.height) return;
    room.height = room.node.offsetHeight;
    if (!room.reach.rests) room.reach.aim(room.whole);
    this.aim();
  }

  private aim(): void {
    this.width.aim(Math.max(this.rowWidth, this.room?.width ?? 0));
    this.height.aim(ROW + (this.room?.height ?? 0));
    if (this.width.value === 0) this.width.jump(this.width.goal);
    if (!this.calm) return;
    // With less motion, everything is where it belongs at once, and only fades.
    this.width.jump(this.width.goal);
    this.height.jump(this.height.goal);
    this.isDrawn = false;
    this.room?.reach.jump(this.room.whole);
    this.room?.draw();
    for (const piece of this.pieces) piece.settle();
  }

  /** Lets time pass. */
  advance(seconds: number): void {
    for (const piece of this.pieces) piece.advance(seconds);
    for (const room of this.room ? [this.room, ...this.going] : this.going) {
      const spreads = room.reach.advance(seconds, 0.5);
      const fades = room.shown.advance(seconds, 0.004);
      if (spreads || fades) room.draw();
    }
    this.going = this.going.filter((room) => {
      if (!room.shown.rests) return true;
      room.node.remove();
      return false;
    });
    const wider = this.width.advance(seconds, 0.2);
    const higher = this.height.advance(seconds, 0.2);
    if (wider || higher || !this.isDrawn) this.draw();
  }

  private draw(): void {
    this.isDrawn = true;
    // The blur behind the glass ends on whole pixels. Its edge has to end there as well, or a dark
    // line flickers beside it while it moves.
    const width = 2 * Math.round(Math.min(this.limit, Math.max(ROW, this.width.value)) / 2);
    const height = Math.round(Math.max(ROW, this.height.value));
    const side = (this.limit - width) / 2;
    this.glass.style.width = `${width}px`;
    this.glass.style.height = `${height}px`;
    this.glass.style.left = `${side}px`;
    this.sheet.style.clipPath = `inset(calc(100% - ${height}px) ${side}px 0 round ${ROW / 2}px)`;
  }
}
