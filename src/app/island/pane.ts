/**
 * A piece of frosted glass that grows out of the place that somebody touched, takes the size of
 * what it holds, and goes back the same way.
 *
 * Its box is moved by springs. So it can be sent elsewhere, filled with something else, or closed at
 * any moment, and it goes on from where it is. Its content never stretches with it: the old words
 * fade while the new ones come up, and both keep their size.
 */

import { make } from '../dom.ts';
import { CLOSING, OPENING, Spring, type Feel } from '../frost/spring.ts';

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

/** A point of the window that a pane is tied to, such as a house while the eye turns. */
export interface Anchor {
  readonly x: number;
  readonly y: number;
}

/** Milliseconds in which old words fade. The new ones come while they do. */
const FADE = 130;

export class Pane {
  readonly node: HTMLElement;
  private readonly x = new Spring(0);
  private readonly y = new Spring(0);
  private readonly width = new Spring(0);
  private readonly height = new Spring(0);
  private readonly shown = new Spring(0);
  /** How much of the words can be seen. They come after the glass, and they go before it. */
  private readonly said = new Spring(0);
  private content: HTMLElement | null = null;
  private place: Place = { left: 0, top: 0, x: 0.5, y: 0.5 };
  private origin: Origin = { x: 0, y: 0 };
  /**
   * What the pane is tied to. The springs only know the way from there, so the pane keeps up with
   * its thing without a delay, and may still change to its other side softly at the same moment.
   */
  private anchor: Anchor = { x: 0, y: 0 };
  private isCarried = false;
  /** The hold that its content has been given, so that nothing is written twice. */
  private held = '';
  private readonly watch: ResizeObserver;
  private size = { width: 0, height: 0 };
  isOpen = false;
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
    if (old) {
      this.watch.unobserve(old);
      old.inert = true;
      old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE, fill: 'forwards' });
      setTimeout(() => old.remove(), FADE + 40);
    }
    this.content = content;
    this.held = '';
    content.classList.add('pane-content');
    content.inert = false;
    this.node.append(content);
    if (this.isOpen && old)
      content.animate(
        [
          { opacity: 0, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 220, delay: 60, fill: 'backwards', easing: 'cubic-bezier(0.2, 0, 0, 1)' },
      );
    this.watch.observe(content);
    this.measure();
  }

  private measure(): void {
    if (!this.content) return;
    const { offsetWidth: width, offsetHeight: height } = this.content;
    if (width === this.size.width && height === this.size.height) return;
    this.size = { width, height };
    if (this.isOpen) this.aim(OPENING);
  }

  /** Whether nothing of it can be seen any more. */
  get isGone(): boolean {
    return !this.isOpen && this.shown.rests;
  }

  /** What it holds, in pixels. It has that size as soon as it is open. */
  get extent(): { readonly width: number; readonly height: number } {
    return this.size;
  }

  /** Grows out of an origin to its place, and stays tied to an anchor if there is one. */
  open(origin: Origin, place: Place, anchor: Anchor = { x: 0, y: 0 }): void {
    this.origin = origin;
    this.place = place;
    this.anchor = anchor;
    if (!this.isOpen && this.shown.value < 0.02) {
      const { width = 0, height = 0 } = origin;
      this.x.jump(origin.x - anchor.x);
      this.y.jump(origin.y - anchor.y);
      this.width.jump(width);
      this.height.jump(height);
    }
    this.isOpen = true;
    this.node.inert = false;
    this.node.classList.add('open');
    this.measure();
    this.aim(OPENING);
    this.shown.aim(1, { seconds: 0.2, damping: 1 });
    this.said.aim(1, { seconds: 0.36, damping: 1 });
  }

  /** Goes back to where it came from, or to where that is now. */
  close(origin: Origin = this.origin): void {
    if (!this.isOpen) return;
    this.origin = origin;
    this.isOpen = false;
    this.node.inert = true;
    this.node.classList.remove('open');
    const { x, y, width = 0, height = 0 } = origin;
    this.x.aim(x - this.anchor.x, CLOSING);
    this.y.aim(y - this.anchor.y, CLOSING);
    this.width.aim(width, CLOSING);
    this.height.aim(height, CLOSING);
    this.shown.aim(0, { seconds: 0.24, damping: 1 });
    this.said.aim(0, { seconds: 0.13, damping: 1 });
  }

  /**
   * Follows something that moves, such as a house while the eye turns. The anchor carries the pane
   * along without a delay, and the springs lead it to another side of the thing if it needs one. A
   * pane that is closing still goes back into the thing, wherever that is by now.
   */
  follow(place: Place, anchor: Anchor): void {
    this.isCarried ||= anchor.x !== this.anchor.x || anchor.y !== this.anchor.y;
    this.anchor = anchor;
    if (!this.isOpen) return;
    this.place = place;
    this.aim();
  }

  private middle(): [number, number] {
    const { left, top, x, y } = this.place;
    const { width, height } = this.size;
    return [left + (0.5 - x) * width - this.anchor.x, top + (0.5 - y) * height - this.anchor.y];
  }

  private aim(feel?: Feel): void {
    const [x, y] = this.middle();
    const held = `${this.size.width} ${this.size.height} ${this.place.x} ${this.place.y}`;
    if (this.content && held !== this.held) {
      this.held = held;
      // What stays in its place while the pane grows keeps the words beside it in theirs.
      const { style } = this.content;
      style.left = `calc((100% - ${this.size.width}px) * ${this.place.x})`;
      style.top = `calc((100% - ${this.size.height}px) * ${this.place.y})`;
    }
    this.x.aim(x, feel);
    this.y.aim(y, feel);
    this.width.aim(this.size.width, feel);
    this.height.aim(this.size.height, feel);
    if (!this.calm) return;
    for (const spring of [this.x, this.y, this.width, this.height]) spring.jump(spring.goal);
    // Springs that rest already would not ask for a picture.
    this.draw();
  }

  /** Lets time pass. Returns whether it still moves, so that the picture behind it is drawn. */
  advance(seconds: number): boolean {
    const moved = [this.x, this.y, this.width, this.height]
      .map((spring) => spring.advance(seconds, 0.2))
      .includes(true);
    const faded = [this.shown, this.said]
      .map((spring) => spring.advance(seconds, 0.004))
      .includes(true);
    const isCarried = this.isCarried && !this.isGone;
    const isMoving = moved || faded || isCarried;
    this.isCarried = false;
    if (isMoving) this.draw();
    return isMoving;
  }

  private draw(): void {
    const { style } = this.node;
    const shown = Math.min(1, Math.max(0, this.shown.value));
    const width = Math.max(0, this.width.value);
    const height = Math.max(0, this.height.value);
    style.visibility = shown <= 0.004 ? 'hidden' : 'visible';
    style.opacity = shown.toFixed(3);
    if (this.content) this.content.style.opacity = this.said.value.toFixed(3);
    // The blur behind the glass ends on whole pixels of the screen. Its edge has to end there as
    // well, or a dark line flickers beside it while it moves.
    const whole = (value: number): number =>
      Math.round(value * devicePixelRatio) / devicePixelRatio;
    style.width = `${whole(width)}px`;
    style.height = `${whole(height)}px`;
    const left = whole(this.anchor.x + this.x.value - width / 2);
    const top = whole(this.anchor.y + this.y.value - height / 2);
    style.transform = `translate(${left}px, ${top}px)`;
  }
}
