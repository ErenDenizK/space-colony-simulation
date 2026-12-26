/**
 * A piece of frosted glass that grows out of the place that somebody touched, takes the size of
 * what it holds, and goes back the same way.
 *
 * Its box is moved by springs. So it can be sent elsewhere, filled with something else, or closed at
 * any moment, and it goes on from where it is. Its content never stretches with it: the old words
 * fade while the new ones come up, and both keep their size.
 */

import { smoothstep } from '../../core/math.ts';
import { make } from '../dom.ts';
import { Fade } from './fade.ts';
import { CLOSING, OPENING, Spring, type Feel } from './spring.ts';

/** Where a pane grows from and goes back to, in pixels of the window. */
export interface Origin {
  readonly x: number;
  readonly y: number;
  /** Size of what it grows from: a point, or the key that opened it. */
  readonly width?: number;
  readonly height?: number;
}

/** The corner or side of a pane that stays in its place while its size changes. */
export interface Hold {
  /** 0 is its left edge, 0.5 its middle, 1 its right edge. */
  readonly x: number;
  /** 0 is its upper edge, 1 its lower one. */
  readonly y: number;
}

export interface Place extends Hold {
  /** Where that part of the pane stands in the window. */
  readonly left: number;
  readonly top: number;
}

/** How new words come up while the old ones fade. */
const ARRIVING: Feel = { seconds: 0.3, damping: 1 };
/** How the glass itself comes and goes, and how it goes when another pane takes its place. */
const SHOWING: Feel = { seconds: 0.2, damping: 1 };
const HIDING: Feel = { seconds: 0.24, damping: 1 };
const YIELDING: Feel = { seconds: 0.1, damping: 1 };
/**
 * Words are seen whole while the glass lacks no more than their margin, in pixels. They come up over
 * the last part of its way, and fade over the first part of the way back, as shares of its size.
 */
const MARGIN = 4;
const LAST_PART = { width: 0.14, height: 0.2 };
const FIRST_PART = { width: 0.3, height: 0.3 };

export class Pane {
  readonly node: HTMLElement;
  private readonly x = new Spring(0);
  private readonly y = new Spring(0);
  private readonly width = new Spring(0);
  private readonly height = new Spring(0);
  private readonly shown = new Spring(0);
  private content: HTMLElement | null = null;
  /** Words that something else has replaced, as long as they fade. */
  private readonly leaving = new Map<HTMLElement, Fade>();
  /** How far the words have come that have replaced others. */
  private readonly arrived = new Spring(1);
  private place: Place = { left: 0, top: 0, x: 0.5, y: 0.5 };
  private origin: Origin = { x: 0, y: 0 };
  private readonly watch: ResizeObserver;
  private size = { width: 0, height: 0 };
  isOpen = false;
  /** Whether it has been called since the last picture. */
  isNew = false;
  /** Whether it is so far gone that nobody sees it. Then the browser has nothing to blur. */
  private isAway = false;
  /** Whether it is on its way between its origin and its full size. */
  private grows = false;
  /** With less motion, it is where it should be at once, and only fades. */
  private readonly calm: boolean;

  constructor(className: string, calm: boolean) {
    this.calm = calm;
    this.node = make('div', { class: `glass pane ${className}` });
    this.node.inert = true;
    this.watch = new ResizeObserver(() => this.measure());
    this.draw();
  }

  /** Puts something else into it. A pane that is open changes its size on the way. */
  fill(content: HTMLElement): void {
    if (content === this.content) return;
    const old = this.content;
    // The glass may have to grow for the new words as well.
    if (old && this.isOpen) this.grows = true;
    if (old) {
      this.watch.unobserve(old);
      old.inert = true;
      // With less motion the glass has its new size at once, which may be too small for old words.
      if (this.calm) old.remove();
      else this.leaving.set(old, this.fadeOut(old));
    }
    // What was on its way out can be called back.
    this.leaving.delete(content);
    this.content = content;
    this.arrived.jump(this.isOpen && old ? 0 : 1);
    this.arrived.aim(1, ARRIVING);
    content.classList.add('pane-content');
    content.inert = false;
    this.anchor();
    this.node.append(content);
    // Room that words keep around them counts as well.
    this.watch.observe(content, { box: 'border-box' });
    this.measure();
    this.drawWords();
  }

  private fadeOut(old: HTMLElement): Fade {
    const fade = new Fade(old, true);
    fade.go(() => {
      old.remove();
      this.leaving.delete(old);
    });
    return fade;
  }

  /**
   * Takes the size of its words. It finds out by itself when they have changed, but whoever changes
   * them can say so, and then not even one picture passes in between.
   */
  measure(): void {
    if (!this.content) return;
    const { offsetWidth: width, offsetHeight: height } = this.content;
    if (width === this.size.width && height === this.size.height) return;
    // Glass that draws back has nothing to show, so it does not linger.
    const shrinks = width <= this.size.width && height <= this.size.height;
    this.size = { width, height };
    if (this.isOpen) this.aim(shrinks ? CLOSING : OPENING);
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
    this.measure();
    const [x, y] = this.middle();
    this.open({ x, y, ...this.size }, place);
  }

  /** Grows out of an origin to its place. */
  open(origin: Origin, place: Place): void {
    this.origin = origin;
    this.place = place;
    if (!this.isOpen && this.shown.value < 0.02) {
      const { width = 0, height = 0 } = origin;
      this.x.jump(origin.x);
      this.y.jump(origin.y);
      this.width.jump(width);
      this.height.jump(height);
      this.grows = true;
    }
    this.isNew = !this.isOpen;
    this.isOpen = true;
    this.node.inert = false;
    this.node.classList.add('open');
    this.measure();
    this.aim(OPENING);
    this.shown.aim(1, SHOWING);
  }

  /** Goes back to where it came from, or to where that is now. */
  close(origin: Origin = this.origin): void {
    if (!this.isOpen) return;
    this.origin = origin;
    this.isOpen = false;
    this.node.inert = true;
    this.node.classList.remove('open');
    this.shown.aim(0, HIDING);
    if (this.calm) return;
    this.grows = true;
    const { x, y, width = 0, height = 0 } = origin;
    this.x.aim(x, CLOSING);
    this.y.aim(y, CLOSING);
    this.width.aim(width, CLOSING);
    this.height.aim(height, CLOSING);
  }

  /** Makes room for another pane, so that two of them never darken the same land for long. */
  yield(): void {
    if (!this.isOpen && !this.isAway) this.shown.aim(0, YIELDING);
  }

  /** Fades in its place, because what it told is over and no key called it. */
  vanish(): void {
    const [x, y] = this.middle();
    this.close({ x, y, ...this.size });
  }

  /**
   * Follows something that moves, such as a house while the eye turns. While it is still opening,
   * the spring leads it there. Then it holds on to the thing without a delay.
   */
  follow(place: Place): void {
    const wasThere = this.x.rests && this.y.rests;
    const isSame = place.left === this.place.left && place.top === this.place.top;
    this.place = place;
    if (!this.isOpen || isSame) return;
    const [x, y] = this.middle();
    if (wasThere) {
      this.x.jump(x);
      this.y.jump(y);
      this.draw();
    } else {
      this.x.aim(x);
      this.y.aim(y);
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

  private middle(): [number, number] {
    const { left, top, x, y } = this.place;
    const { width, height } = this.size;
    return [left + (0.5 - x) * width, top + (0.5 - y) * height];
  }

  /**
   * What stays in its place while the pane grows keeps the words beside it in theirs. The browser
   * holds them there by itself, so words that grow never jump before their new size is known.
   */
  private anchor(): void {
    if (!this.content) return;
    const { style } = this.content;
    const { x, y } = this.place;
    const share = (value: number): string => `${value * 100}%`;
    style.left = x === 1 ? 'auto' : share(x);
    style.right = x === 1 ? '0' : 'auto';
    style.top = y === 1 ? 'auto' : share(y);
    style.bottom = y === 1 ? '0' : 'auto';
    style.translate = `${x === 1 ? 0 : share(-x)} ${y === 1 ? 0 : share(-y)}`;
  }

  private aim(feel: Feel): void {
    const [x, y] = this.middle();
    this.anchor();
    this.x.aim(x, feel);
    this.y.aim(y, feel);
    this.width.aim(this.size.width, feel);
    this.height.aim(this.size.height, feel);
    if (!this.calm) return;
    for (const spring of [this.x, this.y, this.width, this.height]) spring.jump(spring.goal);
    // Springs that rest draw nothing by themselves.
    this.draw();
  }

  /** Lets time pass. Returns whether it still moves, so that the picture behind it is drawn. */
  advance(seconds: number): boolean {
    this.isNew = false;
    const box = [this.x, this.y, this.width, this.height];
    // Nobody sees the rest of the way of a pane that is gone.
    if (this.isAway && !this.isOpen) for (const spring of box) spring.jump(spring.goal);
    const moved = box.map((spring) => spring.advance(seconds, 0.2)).includes(true);
    const faded = [this.shown, this.arrived]
      .map((spring) => spring.advance(seconds, 0.004))
      .includes(true);
    const left = [...this.leaving.values()].map((fade) => fade.advance(seconds)).includes(true);
    if (moved || faded) this.draw();
    return moved || faded || left;
  }

  /**
   * The glass goes ahead, and the words come once there is room for them. On the way back they are
   * gone before the glass is small. So nobody ever sees half a word at an edge.
   */
  private drawWords(): void {
    const { content, size, arrived, width, height } = this;
    if (!content) return;
    const lacksWidth = size.width - width.value;
    const lacksHeight = size.height - height.value;
    if (this.isOpen && lacksWidth < MARGIN && lacksHeight < MARGIN) this.grows = false;
    const part = this.isOpen ? LAST_PART : FIRST_PART;
    const fits = this.grows
      ? seen(lacksWidth, part.width * size.width) * seen(lacksHeight, part.height * size.height)
      : 1;
    const { style } = content;
    style.opacity = (fits * smoothstep(0.3, 1, arrived.value)).toFixed(3);
    style.transform =
      arrived.rests || this.calm ? '' : `translateY(${((1 - arrived.value) * 4).toFixed(1)}px)`;
  }

  private draw(): void {
    const { style } = this.node;
    const shown = Math.min(1, Math.max(0, this.shown.value));
    const width = Math.max(0, this.width.value);
    const height = Math.max(0, this.height.value);
    const isAway = shown <= 0.004;
    if (isAway !== this.isAway) this.node.classList.toggle('away', (this.isAway = isAway));
    style.opacity = String(shown);
    style.width = `${width.toFixed(1)}px`;
    style.height = `${height.toFixed(1)}px`;
    this.drawWords();
    const left = this.x.value - width / 2;
    const top = this.y.value - height / 2;
    // On its way, a tenth of a pixel keeps it smooth. At rest, whole pixels keep its words sharp.
    const rests = this.x.rests && this.y.rests && this.width.rests && this.height.rests;
    const digits = rests ? 0 : 1;
    style.transform = `translate(${left.toFixed(digits)}px, ${top.toFixed(digits)}px)`;
  }
}

/** How much of its words a glass shows that lacks some pixels of its size, from 0 to 1. */
const seen = (lacks: number, over: number): number => 1 - smoothstep(MARGIN, MARGIN + over, lacks);
