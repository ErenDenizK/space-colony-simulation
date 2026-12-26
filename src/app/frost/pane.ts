/**
 * A piece of frosted glass that grows out of the place that somebody touched, takes the size of
 * what it holds, and goes back the same way.
 *
 * Its box is moved by springs. So it can be sent elsewhere, filled with something else, or closed at
 * any moment, and it goes on from where it is. Its words never stretch or ride along with it. They
 * stand where they will be read, and the glass uncovers them (`words.ts`).
 */

import { make } from '../dom.ts';
import { CLOSING, OPENING, Spring, WIDENING, type Feel } from './spring.ts';
import { Words, snap, type Hold } from './words.ts';

/** Where a pane grows from and goes back to, in pixels of the window. */
export interface Origin {
  readonly x: number;
  readonly y: number;
  /** Size of what it grows from: a point, or the key that opened it. */
  readonly width?: number;
  readonly height?: number;
}

export interface Place extends Hold {
  /** Where that part of the pane stands in the window. */
  readonly left: number;
  readonly top: number;
}

/** How the glass itself comes and goes, and how it goes when another pane takes its place. */
const SHOWING: Feel = { seconds: 0.2, damping: 1 };
const HIDING: Feel = { seconds: 0.26, damping: 1 };
const YIELDING: Feel = { seconds: 0.1, damping: 1 };
/** Pixels by which glass may lag behind words that grow before they have to wait for it. */
const SLACK = 6;
/** Seconds after which words are seen in any case, once the glass has come to rest. */
const PATIENCE = 0.15;

export class Pane {
  readonly node: HTMLElement;
  /** Where the side stands that the pane is held by, and how large it is. */
  private readonly x = new Spring(0);
  private readonly y = new Spring(0);
  private readonly width = new Spring(0);
  private readonly height = new Spring(0);
  private readonly shown = new Spring(0);
  private words: Words | null = null;
  /** Words that something else has replaced, as long as they fade. */
  private readonly leaving = new Map<HTMLElement, Words>();
  private place: Place = { left: 0, top: 0, x: 0.5, y: 0.5 };
  /** The side that the springs of its place belong to. */
  private held: Hold = { x: 0.5, y: 0.5 };
  private origin: Origin = { x: 0, y: 0 };
  private readonly watch: ResizeObserver;
  isOpen = false;
  /** Whether it has been called since the last picture. */
  isNew = false;
  /** Whether it is so far gone that nobody sees it. Then the browser has nothing to blur. */
  private isAway = false;
  /** Whether its glass does not cover all of its words yet, or any more. */
  private uncovers = false;
  private restedFor = 0;
  /** With less motion, it is where it should be at once, and only fades. */
  private readonly calm: boolean;

  constructor(className: string, calm: boolean) {
    this.calm = calm;
    this.node = make('div', { class: `glass pane ${className}` });
    this.node.inert = true;
    this.watch = new ResizeObserver(() => this.measure());
    this.draw(0);
  }

  /** Puts something else into it. A pane that is open changes its size on the way. */
  fill(content: HTMLElement): void {
    const { words: old, isOpen } = this;
    if (content === old?.node) return;
    if (old) this.dismiss(old);
    // What was on its way out can be called back.
    const isAlone = !old || !isOpen || this.calm;
    const words = this.leaving.get(content) ?? new Words(content, isAlone, () => this.draw(0));
    this.leaving.delete(content);
    this.words = words;
    words.come();
    content.classList.add('pane-content');
    content.inert = false;
    this.node.append(content);
    // Room that words keep around them counts as well.
    this.watch.observe(content, { box: 'border-box' });
    words.measure();
    if (!isOpen) return;
    this.uncover(1);
    this.aim(OPENING);
  }

  private dismiss(old: Words): void {
    const { node } = old;
    this.watch.unobserve(node);
    node.inert = true;
    // With less motion the glass has its new size at once, which may be too small for old words.
    if (this.calm || !this.isOpen) {
      old.hide();
      node.remove();
      return;
    }
    old.find(1);
    old.leave();
    this.leaving.set(node, old);
  }

  /** From now on, words are only seen where the glass covers them. */
  private uncover(seen: number): void {
    if (this.calm) return;
    this.uncovers = true;
    this.restedFor = 0;
    this.words?.find(seen);
  }

  /**
   * Takes the size of its words. It finds out by itself when they have changed, but whoever changes
   * them can say so, and then not even one picture passes in between.
   */
  measure(): void {
    const { words, width, height } = this;
    if (!words) return;
    const before = words.size;
    if (!words.measure() || !this.isOpen) return;
    const { size } = words;
    const lacks = Math.max(size.width - width.value, size.height - height.value);
    const draws = Math.max(before.width - size.width, before.height - size.height);
    if (this.uncovers || lacks > SLACK || draws > SLACK) this.uncover(1);
    // Glass that draws back has nothing to show, so it does not linger.
    const shrinks = size.width <= before.width && size.height <= before.height;
    this.aim(shrinks ? CLOSING : OPENING);
  }

  /**
   * Is there without having been called, such as a piece that stands at an edge all the time. It
   * comes up in its own place and in its own size.
   */
  stand(place: Place): void {
    if (this.isOpen) {
      this.follow(place);
      return;
    }
    this.place = place;
    this.words?.measure();
    this.open(this.itself, place);
  }

  /** Grows out of an origin to its place. */
  open(origin: Origin, place: Place): void {
    const { words, isOpen } = this;
    this.origin = origin;
    this.place = place;
    words?.measure();
    if (!isOpen && this.shown.value < 0.02) {
      this.startFrom(origin);
      if (origin.width !== words?.size.width || origin.height !== words?.size.height)
        this.uncover(0);
    } else if (!isOpen) this.uncover(1);
    this.isNew = !isOpen;
    this.isOpen = true;
    this.node.inert = false;
    this.node.classList.add('open');
    this.aim(OPENING);
    this.shown.aim(1, SHOWING);
  }

  private startFrom(origin: Origin): void {
    const { width = 0, height = 0 } = origin;
    this.x.jump(origin.x + (this.held.x - 0.5) * width);
    this.y.jump(origin.y + (this.held.y - 0.5) * height);
    this.width.jump(width);
    this.height.jump(height);
  }

  /** Goes back to where it came from, or to where that is now. */
  close(origin: Origin = this.origin): void {
    if (!this.isOpen) return;
    if (!this.uncovers) this.uncover(1);
    this.leave(origin);
  }

  private leave(origin: Origin): void {
    this.origin = origin;
    this.isOpen = false;
    this.node.inert = true;
    this.node.classList.remove('open');
    this.shown.aim(0, HIDING);
    if (this.calm) return;
    const { held } = this;
    const { x, y, width = 0, height = 0 } = origin;
    this.x.aim(x + (held.x - 0.5) * width, CLOSING);
    this.y.aim(y + (held.y - 0.5) * height, CLOSING);
    this.width.aim(width, CLOSING);
    this.height.aim(height, CLOSING);
  }

  /** Makes room for another pane, so that two of them never darken the same land for long. */
  yield(): void {
    if (!this.isOpen && !this.isAway) this.shown.aim(0, YIELDING);
  }

  /** Fades in its place, because what it told is over and no key called it. */
  vanish(): void {
    if (this.isOpen) this.leave(this.itself);
  }

  /**
   * Follows something that moves, such as a house while the eye turns. While it is still opening,
   * the spring leads it there. Then it holds on to the thing without a delay.
   */
  follow(place: Place): void {
    const { x, y, words, place: before } = this;
    const isSame = place.left === before.left && place.top === before.top;
    const isHeldAsBefore = place.x === before.x && place.y === before.y;
    if (this.isOpen && !isHeldAsBefore) {
      this.glide(place);
      return;
    }
    const wasThere = x.rests && y.rests;
    this.place = place;
    if (!this.isOpen || isSame) return;
    if (wasThere) {
      x.jump(place.left);
      y.jump(place.top);
      words?.follow(place.left, place.top);
      this.draw(0);
    } else {
      x.aim(place.left);
      y.aim(place.top);
      words?.aim(place.left, place.top);
    }
  }

  /** Goes to another place on its springs, such as the other side of a thing near an edge. */
  glide(place: Place): void {
    this.place = place;
    if (this.isOpen) this.aim(OPENING);
  }

  /** Its size in this picture, for words that wait until the glass reaches around them. */
  get drawn(): { readonly width: number; readonly height: number } {
    return { width: this.width.value, height: this.height.value };
  }

  /** The box that it has at rest, from its middle. Others keep off it while it still opens. */
  get itself(): Origin {
    const { left, top, x, y } = this.place;
    const { width, height } = this.words?.size ?? { width: 0, height: 0 };
    return { x: left + (0.5 - x) * width, y: top + (0.5 - y) * height, width, height };
  }

  private holdBy(hold: Hold): void {
    const { held, x, y, width, height } = this;
    x.shift((hold.x - held.x) * width.value, (hold.x - held.x) * width.speed);
    y.shift((hold.y - held.y) * height.value, (hold.y - held.y) * height.speed);
    this.held = { x: hold.x, y: hold.y };
    this.words?.holdBy(hold);
  }

  private aim(feel: Feel): void {
    const { place, words, x, y, width, height } = this;
    if (!words) return;
    const wide = feel === OPENING ? WIDENING : feel;
    this.holdBy(place);
    x.aim(place.left, wide);
    y.aim(place.top, feel);
    width.aim(words.size.width, wide);
    height.aim(words.size.height, feel);
    words.aim(place.left, place.top, wide, feel);
    if (this.calm) {
      for (const spring of [x, y, width, height]) spring.jump(spring.goal);
      words.follow(place.left, place.top);
    }
    // The browser may show the page before the next step of the springs.
    this.draw(0);
  }

  /** Lets time pass. Returns whether it still moves, so that the picture behind it is drawn. */
  advance(seconds: number): boolean {
    this.isNew = false;
    const { words, leaving } = this;
    const box = [this.x, this.y, this.width, this.height];
    // Nobody sees the rest of the way of a pane that is gone.
    if (this.isAway && !this.isOpen) for (const spring of box) spring.jump(spring.goal);
    const moves = [
      ...box.map((spring) => spring.advance(seconds, 0.2)),
      this.shown.advance(seconds, 0.004),
      words?.advance(seconds),
      ...[...leaving.values()].map((one) => one.advance(seconds)),
    ].includes(true);
    if (moves) this.restedFor = 0;
    else if (this.uncovers) this.restedFor += seconds;
    else return false;
    this.draw(seconds);
    return true;
  }

  private draw(seconds: number): void {
    const { style, classList } = this.node;
    const { held, words, leaving } = this;
    const shown = Math.min(1, Math.max(0, this.shown.value));
    const isAway = !this.isOpen && shown <= 0.004;
    if (isAway !== this.isAway) classList.toggle('away', (this.isAway = isAway));
    // Whole pixels keep the side that it is held by in its place, and all of its edges sharp.
    const width = sizeOf(this.width.value, held.x, words?.size.width ?? 0);
    const height = sizeOf(this.height.value, held.y, words?.size.height ?? 0);
    const left = snap(this.x.value - held.x * width);
    const top = snap(this.y.value - held.y * height);
    style.opacity = String(shown);
    style.width = `${width}px`;
    style.height = `${height}px`;
    style.transform = `translate(${left}px, ${top}px)`;
    const glass = { left, top, right: left + width, bottom: top + height };
    for (const [node, old] of leaving) {
      old.draw(glass, seconds);
      if (!old.isGone && !isAway) continue;
      old.hide();
      node.remove();
      leaving.delete(node);
    }
    const isWhole = words?.draw(glass, seconds) ?? true;
    if (isAway) words?.hide();
    else if (!this.uncovers || (!(this.isOpen && isWhole) && this.restedFor < PATIENCE)) return;
    else words?.settle();
    this.uncovers = false;
  }
}

/** Where glass grows on both sides, both of them keep whole pixels. */
const sizeOf = (value: number, hold: number, goal: number): number =>
  Math.max(0, hold === 0.5 ? goal - 2 * snap((goal - value) / 2) : snap(value));
