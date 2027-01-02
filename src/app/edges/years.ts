/**
 * The lower left corner: time. At rest it is one row: let the years pass, how fast, watch them as a
 * film, the year, and the century as one short line. What has been lived is bright, told moments
 * are marks, and what is still to come stays dark, because nobody knows it.
 *
 * When a hand comes to the years, the line rises out of its row and stretches to both sides, and out
 * of it grows everybody who ever lived here, each as one light. The row says what the hand points
 * at. The glass is only as large as the years and the people that are known, and the keys never move.
 */

import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import { clamp, lerp, smoothstep } from '../../core/math.ts';
import { make, svg } from '../dom.ts';
import { icon } from '../frost/icons.ts';
import type { Pane } from '../frost/pane.ts';
import { OPENING, Spring } from '../frost/spring.ts';
import type { Light } from '../lights/lamps.ts';
import { SPEEDS } from '../play/play-face.ts';
import type { Play } from '../play/play.ts';
import { peopleInWords, type TimelineContent } from '../timeline.ts';
import type { Visit } from '../visit.ts';
import { nextStep } from '../watching.ts';
import { Film } from './film.ts';
import { HandOnStrip } from './hand-on-strip.ts';
import { knownOf, yearOf } from './meaning.ts';
import { key, mark } from './parts.ts';
import { BAR, HAS_FINGERS, type Room, edge, isStacked, LONGER } from './room.ts';
import { Sentence } from './sentence.ts';
import { Strip, between, type Frame, type Meant } from './strip.ts';

/** Room beside the line: from the left edge of the sign to play, and for the point at the end. */
const BEFORE = 12;
const AFTER = 14;
/** Width of the row at rest, in pixels, and where the line lies in it. */
const width = (): number => Math.min(288 + LONGER, innerWidth - edge.left - edge.right);
const rest = (): Frame => ({ first: 158 + LONGER, last: width() - AFTER, line: BAR / 2 });
/** The least width when it has unfolded, which a sentence needs, and the most. */
const NARROWEST = 400;
const WIDEST = 620;
/** Share of the century that has been seen when the glass has all of its width, and its steps. */
const WIDE_FROM = 0.5;
const WIDER = 20;
/** The most that the lights take in height, for one future and for two. */
const HEIGHT = 64;
const HEIGHT_OF_TWO = 104;
/**
 * Height of the line when it has unfolded, and room over the lights. A browser gives the touch of a
 * finger to the nearest key, so for fingers the line lies further away from those below it.
 */
const LINE = BAR + (HAS_FINGERS ? 22 : 7);
const OVER_THE_LIGHTS = 6;
/** The least distance from the glass to the keys in the lower middle. */
const APART = 14;
/** Milliseconds that a hand rests on the years before they unfold, and is gone before they close. */
const COMING = 70;
const LEAVING = 180;
/** Share of the way from which on there is room for the words. */
const ROOM_FOR_WORDS = 0.8;
const SPEED_NAMES = ['Slow', 'Three times faster', 'Nine times faster'] as const;

export class Years {
  readonly pane: Pane;
  readonly film: Film;
  private readonly visit: Visit;
  private readonly play: Play;
  /** Where the keys in the lower middle begin. They are wider as long as they carry their words. */
  private readonly tools: () => number;
  private readonly bar: HTMLElement;
  private readonly playKey: HTMLButtonElement;
  private readonly speeds: HTMLButtonElement[];
  private readonly slider: HTMLInputElement;
  private readonly strip: Strip;
  private readonly hand: HandOnStrip;
  private readonly sentence: Sentence;

  private content: TimelineContent | null = null;
  /** The latest day that has been lived. What comes after stays unknown. */
  private seen = 0;
  /** What the hand points at, while it is on the years. */
  private meant: Meant | null = null;
  /** Whether the row has not said it yet. */
  private isUnsaid = false;
  /** How far the line has unfolded, on the same spring as the glass around it. */
  private readonly unfolding = new Spring(0, OPENING);
  /** Width that it has when it is open. It is chosen on the way, and then no year moves any more. */
  private openWidth = NARROWEST;
  /** Height of the lights for which the glass has its size. */
  private rise = 0;
  /** Whether it should be open, and since when. */
  private wish = { isOpen: false, since: 0 };

  constructor(room: Room, visit: Visit, play: Play, tools: () => number) {
    this.visit = visit;
    this.play = play;
    this.tools = tools;
    this.playKey = key({
      class: 'play',
      sign: icon('play', 16),
      name: 'Let the years pass',
      letter: 'Space',
      act: () => visit.togglePlay(),
    });
    this.playKey.append(icon('pause', 16), again(), toToday());
    this.speeds = SPEEDS.map((_, i) =>
      key({
        class: 'speed',
        sign: angle(),
        name: SPEED_NAMES[i]!,
        letter: String(i + 1),
        act: () => this.go(i),
      }),
    );
    this.slider = make('input', {
      attributes: { type: 'range', min: '0', step: '1', 'aria-label': 'Year' },
    });
    this.strip = new Strip(visit.view.calm);
    this.film = new Film(room, visit, play, () => this.line);
    this.film.onLeave = () => this.strip.write(visit.day, this.seen);
    this.sentence = new Sentence(room);
    this.bar = make(
      'div',
      { class: 'years' },
      this.strip.node,
      this.slider,
      make(
        'div',
        { class: 'keys' },
        this.playKey,
        make('div', { class: 'speeds', attributes: { role: 'group' } }, ...this.speeds),
        key({
          class: 'watch',
          sign: filmSign(),
          name: 'Watch it as a film',
          letter: 'C',
          act: () => this.film.start(),
        }),
      ),
      this.sentence.year,
      this.sentence.words,
    );
    this.pane = room.pane('piece');
    this.pane.node.setAttribute('role', 'group');
    this.pane.node.setAttribute('aria-label', 'Time');
    this.pane.fill(this.bar);
    this.hand = new HandOnStrip(this.bar, this.strip, {
      isOpen: () => this.isOpen,
      isOver: ({ target }) => !(target instanceof Element && target.closest('.keys')),
      // The line unfolds over the name of the year, and the press would go back to the years there.
      isOnName: ({ clientX, clientY }) => {
        const { left, bottom } = this.bar.getBoundingClientRect();
        return clientX - left < rest().first - BEFORE && bottom - clientY < BAR;
      },
      mean: (meant) => this.mean(meant),
      goTo: (day) => visit.pullTo(day),
      pick: (light, day) => this.choose(light, day),
    });
    this.takeKeys();
    // A finger does not leave by itself, so the next touch anywhere else closes the years.
    addEventListener(
      'pointerdown',
      ({ target }) => {
        if (!(target instanceof Node && this.pane.node.contains(target))) this.hand.leave();
      },
      { capture: true },
    );
    this.takeSize();
  }

  settle(): void {
    this.openWidth = this.width;
    this.takeSize();
    this.film.settle();
    if (this.content) this.pane.stand(this.place);
  }

  private get place(): { left: number; top: number; x: number; y: number } {
    return { left: edge.left, top: innerHeight - edge.bottom, x: 0, y: 1 };
  }

  // -------------------------------------------------------------------------
  // The keys

  /** Lets the years pass at one of the speeds. */
  go(speed: number): void {
    const { visit } = this;
    visit.speed = SPEEDS[speed]!;
    if (!visit.playing && visit.run) visit.goOn();
    else this.writeSpeed();
  }

  private writeSpeed(): void {
    const { speed, playing, watching } = this.visit;
    const step = nextStep(watching);
    const isAtEnd = step === 'begin';
    // In a living colony, the one key leads back to today, and the three speeds go on from here.
    const isBefore = step === 'back to now';
    const name = playing
      ? 'Stop the years'
      : isAtEnd
        ? 'Once more from the landing'
        : isBefore
          ? 'Back to today'
          : 'Let the years pass';
    this.bar.classList.toggle('playing', playing);
    this.bar.classList.toggle('at-end', isAtEnd);
    this.bar.classList.toggle('before-today', isBefore);
    mark(this.playKey, 'data-tip', name);
    mark(this.playKey, 'aria-label', name);
    this.speeds.forEach((one, i) => {
      one.classList.toggle('on', SPEEDS[i]! <= speed);
      mark(one, 'aria-pressed', String(SPEEDS[i] === speed));
    });
  }

  // -------------------------------------------------------------------------
  // Writing

  /** Shows the years of a colony up to a day, or goes away while nobody lives here. */
  write(content: TimelineContent | null, day: number, origin: Element | null): void {
    if (content !== this.content) this.begin(content, day, origin);
    this.writeSpeed();
    if (!content) return;
    this.writeDay(day);
    // Years that pass under a hand that stands still become known, or get a mark.
    this.hand.lookAgain();
  }

  private begin(content: TimelineContent | null, day: number, origin: Element | null): void {
    this.content = content;
    this.seen = Math.max(content?.seen ?? 0, day);
    this.meant = null;
    this.film.show(content, day, this.seen);
    if (!content) {
      this.unfold(false);
      this.pane.vanish();
      return;
    }
    this.strip.show(content, day, this.seen, this.visit.futures);
    this.openWidth = this.width;
    this.takeSize();
    if (this.pane.isOpen) return;
    const glass = origin?.closest('.pane');
    if (glass) {
      // It parts from the end of the glass that was pressed, so the two never lie on each other.
      const { left, top, height } = glass.getBoundingClientRect();
      this.pane.open({ x: left, y: top + height / 2, width: 0, height }, this.place);
    } else this.pane.stand(this.place);
  }

  private writeDay(day: number): void {
    const { content } = this;
    if (!content) return;
    this.seen = Math.max(this.seen, day);
    this.film.write(day, this.seen);
    if (!this.film.isOn) this.strip.write(day, this.seen);
    const years = yearOf(day);
    this.sentence.show(years);
    // A crowd that has grown needs a higher glass.
    if (this.isOpen && this.strip.rise !== this.rise) this.takeSize();
    if (this.slider.value === String(years)) return;
    this.slider.value = String(years);
    mark(this.slider, 'aria-valuetext', `Year ${years}, ${peopleInWords(content.state, day)}`);
  }

  /** Lets time pass. Runs for every picture, and does something only while something moves. */
  advance(now: number, seconds: number): void {
    const { visit, wish, unfolding, sentence } = this;
    // The page is told of a new day a few times in a second. The line goes on in every picture.
    if (visit.playing) this.writeDay(visit.day);
    // The glass moves on before this runs. What is asked for now begins with the next picture in
    // both, so the line never runs ahead of the glass that carries it.
    if (unfolding.advance(seconds, 0.002) || this.bloom !== this.strip.placed.bloom) this.unroll();
    // Whoever pulls the short line goes on with it. Another year would jump under the hand.
    const isAsked = this.meant !== null && (this.isOpen || !this.hand.pulls);
    if (isAsked !== wish.isOpen) {
      this.wish = { isOpen: isAsked, since: now };
      if (isAsked) this.prepare();
    } else if (now - wish.since > (isAsked ? COMING : LEAVING)) this.unfold(isAsked);
    this.tell();
    sentence.advance();
    this.strip.advance(seconds);
    this.film.advance(now, seconds);
  }

  // -------------------------------------------------------------------------
  // Unfolding

  private get height(): number {
    return this.content?.other ? HEIGHT_OF_TWO : HEIGHT;
  }

  /** A young colony has few years and few people to show, and gets a small glass. */
  private get width(): number {
    if (isStacked()) return innerWidth - edge.left - edge.right;
    const most = Math.min(WIDEST, this.tools() - APART - edge.left);
    const width = lerp(NARROWEST, most, Math.min(1, this.strip.share / WIDE_FROM));
    return Math.min(Math.floor(most), Math.ceil(width / WIDER) * WIDER);
  }

  private get open(): Frame {
    return { first: BEFORE, last: this.openWidth - AFTER, line: LINE };
  }

  private get isOpen(): boolean {
    return this.unfolding.goal === 1;
  }

  /**
   * Gives everybody a place while nothing moves yet. For a large town that takes longer than one
   * picture. A glass that is called back on its way keeps its width.
   */
  private prepare(): void {
    if (this.unfolding.value > 0) return;
    this.openWidth = this.width;
    this.strip.lay(this.open, this.height);
  }

  private unfold(isOpen: boolean): void {
    if (isOpen === this.isOpen) return;
    const { unfolding, visit } = this;
    if (visit.view.calm) unfolding.jump(isOpen ? 1 : 0);
    else unfolding.aim(isOpen ? 1 : 0);
    this.bar.classList.toggle('open', isOpen);
    this.takeSize();
    this.hand.lookAgain();
  }

  /** Gives the glass its size, open or at rest, and the lights the room that they will have. */
  private takeSize(): void {
    const { bar, strip, openWidth, isOpen } = this;
    if (isOpen) strip.lay(this.open, this.height);
    this.rise = strip.rise;
    const { style } = bar;
    style.width = `${isOpen ? openWidth : width()}px`;
    style.height = `${isOpen ? LINE + strip.rise + OVER_THE_LIGHTS : BAR}px`;
    style.setProperty('--open-width', `${openWidth}px`);
    this.pane.measure();
    this.unroll();
  }

  /** Puts the line where it is on its way out of the row. */
  private unroll(): void {
    this.strip.place(between(rest(), this.open, this.unfolding.value), this.bloom);
  }

  /** How far the lights are up. They fill the glass as high as it is by now, and it never cuts them. */
  private get bloom(): number {
    const height = parseFloat(this.pane.node.style.height) - LINE - OVER_THE_LIGHTS;
    const share = smoothstep(0, 0.4, this.unfolding.value);
    return Number((share * clamp(height / this.strip.rise, 0, 1)).toFixed(3));
  }

  /** Where the line lies in the window, for the film that grows out of it. */
  private get line(): { frame: Frame; bloom: number } {
    const { frame, bloom } = this.strip.placed;
    const { first, last, line } = frame;
    return {
      frame: {
        first: edge.left + first,
        last: edge.left + last,
        line: edge.bottom + line,
      },
      bloom,
    };
  }

  // -------------------------------------------------------------------------
  // Pointing at a year

  /** What was said is gone before the glass closes. */
  private mean(meant: Meant | null): void {
    this.meant = meant;
    this.isUnsaid = meant !== null;
    this.strip.mean(meant);
    if (meant) this.tell();
    else this.sentence.stop();
  }

  /** Says what the hand points at, as soon as there is room for the words. */
  private tell(): void {
    const { content, meant, isUnsaid, unfolding } = this;
    if (!isUnsaid || !content || !meant) return;
    if (!this.isOpen || unfolding.value < ROOM_FOR_WORDS) return;
    this.isUnsaid = false;
    this.sentence.tell(knownOf(content, this.seen, meant));
  }

  /** Goes to the day on which somebody came, and to them. */
  private choose({ person, future }: Light, day: number): void {
    this.visit.jumpTo(day);
    this.play.choose({ kind: 'person', person }, future);
  }

  private takeKeys(): void {
    const { slider, visit } = this;
    const mean = (): void => this.mean({ day: visit.day, told: null, light: null });
    slider.addEventListener('focus', () => {
      if (slider.matches(':focus-visible')) mean();
    });
    slider.addEventListener('blur', () => this.mean(null));
    // Home and End, and whoever moves it through a screen reader.
    slider.addEventListener('input', () => {
      visit.pullTo(Number(slider.value) * DAYS_PER_YEAR);
      mean();
    });
    slider.addEventListener('keydown', (event) => {
      const years = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
      const way = years ?? { PageDown: -10, PageUp: 10 }[event.key];
      if (way === undefined) return;
      event.preventDefault();
      visit.pullTo(visit.day + way * DAYS_PER_YEAR);
      mean();
    });
  }
}

/** One of the three small angles that say how fast the years pass. */
function angle(): SVGSVGElement {
  const node = svg('svg', { width: 7, height: 10, viewBox: '0 0 7 10', 'aria-hidden': 'true' });
  node.append(svg('path', { d: 'M1.9 2.2 4.9 5 1.9 7.8' }));
  return node;
}

/** The years once more: an arrow that comes back to where it began. */
function again(): SVGSVGElement {
  return sign('M15.6 10a5.6 5.6 0 1 1-1.8-4.1M14.4 2.9v3.3h-3.3');
}

/** The way to the last day that there is. */
function toToday(): SVGSVGElement {
  return sign('M5.4 5.4v9.2l6.8-4.6ZM14.8 5.4v9.2');
}

/** What is clapped in front of a camera. */
function filmSign(): SVGSVGElement {
  return sign(
    'M3.2 9.2h13.6v5.4a1.6 1.6 0 0 1-1.6 1.6H4.8a1.6 1.6 0 0 1-1.6-1.6ZM3.2 9 2.6 6.4 15.7 3.4l.6 2.6ZM7 5.4l1.6 2.3M11.2 4.4l1.6 2.3',
  );
}

function sign(path: string): SVGSVGElement {
  const node = icon('play', 16);
  node.firstElementChild!.setAttribute('d', path);
  return node;
}
