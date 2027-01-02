/**
 * One value of the world on one line: its name, its number with a unit, and a fine line below with
 * a needle. The whole line can be pulled. The further away the hand goes from it, the finer it
 * pulls. A double click lets the needle swing back to the notch, where the value was at first.
 */

import { clamp } from '../../core/math.ts';
import type { PlanetParameters } from '../../core/planet/parameters.ts';
import { make, spoken } from '../dom.ts';
import { Spring, type Feel } from '../frost/spring.ts';
import { scaleOf, type Range, type Scale } from '../scale.ts';
import { mark, say } from './parts.ts';

/** How the needle swings back. */
const BACK: Feel = { seconds: 0.5, damping: 0.9 };
/** Pixels that a hand may shake before it pulls. */
const STILL = 2;
/** The same for a finger, which may as well have come to scroll. By then, a browser knows which. */
const FINGER_STILL = 10;
/** Distance from the line within which the hand pulls at full speed, and what halves the speed. */
const NEAR = 18;
const FINER = 26;
/** Share of the line around the notch that draws the needle in, unless a hand pulls finely. */
const DRAWN_IN = 0.012;
const STEPS = 1000;

/** Whether a value can only be read, as in a living colony. It is asked anew at any moment. */
export type IsFixed = () => boolean;

/** What a line shows and changes. All of it is asked anew whenever the world has changed. */
export interface Value extends Range {
  readonly label: string;
  readonly unit: string;
  /** How much that is, for a value of which the number alone tells nobody anything. */
  readonly inWords?: (value: number) => string;
  /** Whether it is something that is not there at all, and never was. */
  readonly isAbsent?: () => boolean;
  /** One sentence on what it does. */
  readonly effect: string;
  readonly now: () => number;
  /** What it was before anybody changed it. */
  readonly first: () => number;
  /** Why it changes nothing just now, or null. */
  readonly idle: () => string | null;
  /** The planet as it would be with the first value, to find out what this one is to blame for. */
  readonly without?: () => PlanetParameters;
  /** Writes where the first value comes from. */
  readonly source: (place: HTMLElement) => void;
  /** Runs while it moves, and once more when it rests. */
  readonly change: (value: number, isResting: boolean) => void;
}

export class Dial {
  readonly node: HTMLElement;
  readonly value: Value;
  private readonly isFixed: IsFixed;
  private readonly scale: Scale;
  private readonly number = make('b');
  private readonly amount = make('span', { class: 'amount' });
  private readonly line = make('div', { class: 'dial-line' });
  private readonly input: HTMLInputElement;
  /** The hand on it: where it is, and which place on the line it has reached. */
  private hand: {
    x: number;
    y: number;
    share: number;
    hasPulled: boolean;
    isFinger: boolean;
    /** The value that it has taken hold of. */
    from: number;
  } | null = null;
  private readonly swing = new Spring(0, BACK);
  private swings = false;

  constructor(value: Value, isFixed: IsFixed = () => false) {
    this.value = value;
    this.isFixed = isFixed;
    this.scale = scaleOf(value);
    this.input = make('input', {
      attributes: {
        type: 'range',
        min: '0',
        max: String(STEPS),
        step: '1',
        'aria-label': value.label,
      },
    });
    this.line.append(
      make('i', { class: 'notch' }),
      make('i', { class: 'way' }),
      make('i', { class: 'needle' }),
    );
    this.node = make(
      'div',
      { class: 'dial' },
      make(
        'div',
        { class: 'dial-hand' },
        make('span', { class: 'dial-name', text: value.label }),
        make(
          'span',
          { class: 'dial-value' },
          this.amount,
          this.number,
          value.unit && ` ${value.unit}`,
        ),
        this.line,
        this.input,
      ),
    );
    this.listen(this.node.firstElementChild as HTMLElement);
    this.write();
  }

  /** Whether somebody has changed it. */
  get isChanged(): boolean {
    return this.value.now() !== this.value.first();
  }

  get isAbsent(): boolean {
    return this.value.isAbsent?.() ?? false;
  }

  get isHeld(): boolean {
    return this.hand?.hasPulled === true || this.swings;
  }

  private listen(hand: HTMLElement): void {
    const { input } = this;
    hand.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || this.value.idle() || this.isFixed()) return;
      hand.setPointerCapture(event.pointerId);
      this.hand = {
        ...{ x: event.clientX, y: event.clientY, share: this.share, hasPulled: false },
        ...{ isFinger: event.pointerType === 'touch', from: this.value.now() },
      };
    });
    hand.addEventListener('pointermove', (event) => this.pull(event));
    const letGo = (): void => {
      const pulled = this.hand?.hasPulled;
      this.hand = null;
      if (pulled) this.value.change(this.value.now(), true);
      this.write();
    };
    hand.addEventListener('pointerup', letGo);
    // The browser has taken the finger to scroll with, or the system for itself. Nobody has chosen a value.
    hand.addEventListener('pointercancel', () => {
      const { hand: held } = this;
      this.hand = null;
      if (held?.hasPulled) this.value.change(held.from, true);
      this.write();
    });
    hand.addEventListener('dblclick', () => this.swingBack());
    input.addEventListener('input', () => this.set(Number(input.value) / STEPS, false));
    input.addEventListener('change', () => this.set(Number(input.value) / STEPS, true));
    input.addEventListener('keydown', ({ key }) => {
      if (key === 'Backspace' || key === 'Delete') this.swingBack();
    });
  }

  private get share(): number {
    return clamp(this.scale.shareOf(this.value.now()), 0, 1);
  }

  private get firstShare(): number {
    return clamp(this.scale.shareOf(this.value.first()), 0, 1);
  }

  private pull({ clientX, clientY }: PointerEvent): void {
    const { hand } = this;
    if (!hand) return;
    let moved = clientX - hand.x;
    if (!hand.hasPulled) {
      const { isFinger } = hand;
      if (Math.abs(moved) < (isFinger ? FINGER_STILL : STILL)) return;
      // Whoever pushes the list up or down never moves quite straight.
      if (isFinger && Math.abs(moved) <= Math.abs(clientY - hand.y)) return;
      // The way that only said what the finger wants does not move the needle.
      if (isFinger) moved = 0;
    }
    if (this.swings) {
      this.swings = false;
      hand.share = this.share;
    }
    hand.hasPulled = true;
    hand.x = clientX;
    const box = this.line.getBoundingClientRect();
    const away = Math.max(0, Math.abs(clientY - box.top) - NEAR);
    hand.share = clamp(hand.share + moved / box.width / (1 + away / FINER), 0, 1);
    const isDrawnIn = away === 0 && Math.abs(hand.share - this.firstShare) < DRAWN_IN;
    this.set(isDrawnIn ? this.firstShare : hand.share, false);
  }

  private set(share: number, isResting: boolean): void {
    if (this.isFixed()) {
      // The keyboard has moved the hidden needle already.
      this.write();
      return;
    }
    const isFirst = share === this.firstShare;
    const value = isFirst ? this.value.first() : this.scale.valueAt(clamp(share, 0, 1));
    if (!isResting && value === this.value.now()) return;
    this.value.change(value, isResting);
    this.write();
  }

  /** Lets it go back to what it was before anybody changed it. */
  swingBack(): void {
    if (!this.isChanged || this.isFixed()) return;
    this.hand = null;
    this.swings = true;
    this.swing.jump(this.share);
    this.swing.aim(this.firstShare);
  }

  /** Lets time pass. */
  advance(seconds: number): void {
    const { swing, value } = this;
    if (!this.swings) return;
    swing.advance(seconds, 0.002);
    if (!swing.rests) {
      this.set(swing.value, false);
      return;
    }
    this.swings = false;
    value.change(value.first(), true);
    this.write();
  }

  /** Shows what holds now. */
  write(): void {
    const { value, node, line, input } = this;
    const now = value.now();
    const words = spoken(now);
    say(this.number, words);
    say(this.amount, value.inWords ? `${value.inWords(now)} ` : '');
    line.style.setProperty('--at', this.share.toFixed(4));
    line.style.setProperty('--first', this.firstShare.toFixed(4));
    const isFixed = this.isFixed();
    if (document.activeElement !== input || this.isHeld || isFixed)
      input.value = String(Math.round(this.share * STEPS));
    mark(input, 'aria-valuetext', `${this.amount.textContent}${words} ${value.unit}`.trim());
    const isIdle = value.idle() !== null;
    input.disabled = isIdle;
    mark(input, 'aria-readonly', String(isFixed));
    node.classList.toggle('fixed', isFixed);
    node.classList.toggle('idle', isIdle);
    node.classList.toggle('changed', this.isChanged);
    node.classList.toggle('pulled', this.isHeld);
  }
}
