/**
 * The lower left corner: time. At rest it is one row: let the years pass, how fast, watch them as a
 * film, the year, and the century as one short line. What has been lived is bright, told moments
 * are marks, and what is still to come stays dark, because nobody knows it.
 *
 * When a hand comes to the years, the line rises out of its row and unfolds, and over it stands
 * everybody who ever lived here, each as one light. The row says what the hand points at. The keys
 * never move.
 */

import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import { make, svg } from '../dom.ts';
import type { Fade } from '../frost/fade.ts';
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
import { knownOf } from './meaning.ts';
import { key, mark, say } from './parts.ts';
import { BAR, EDGE, isNarrow, type Room } from './room.ts';
import { Strip, between, type Frame, type Meant } from './strip.ts';

/** Width of the row at rest, in pixels, and where the line lies in it. */
const WIDTH = 288;
const REST: Frame = { first: 158, last: 274, line: BAR / 2 };
/** The most that the lights take in width, and their height for one future and for two. */
const WIDEST = 620;
const HEIGHT = 64;
const HEIGHT_OF_TWO = 104;
/** Room beside the line when it has unfolded, over the row, and over the lights. */
const SIDE = 20;
const OVER_THE_ROW = 7;
const OVER_THE_LIGHTS = 5;
/** What the keys in the lower middle need, from the middle of the window to the left. */
const TOOLS = 43 + 14;
/** Milliseconds that a hand rests on the years before they unfold, and is gone before they close. */
const COMING = 70;
const LEAVING = 180;
/** Share of the way from which on the years lie still enough under a hand to say one of them. */
const STILL = 0.95;
/** Height of one line of words, in pixels. Two of them have to keep off the edge of the glass. */
const LINE_HEIGHT = 14;
const SPEED_NAMES = ['Slow', 'Three times faster', 'Nine times faster'] as const;

export class Years {
  readonly pane: Pane;
  readonly film: Film;
  private readonly visit: Visit;
  private readonly play: Play;
  private readonly bar: HTMLElement;
  private readonly playKey: HTMLButtonElement;
  private readonly speeds: HTMLButtonElement[];
  private readonly year = make('b');
  private readonly slider: HTMLInputElement;
  private readonly strip: Strip;
  private readonly hand: HandOnStrip;
  private readonly words = make('span');
  private readonly who = make('span', { class: 'who' });
  private readonly told = make('p', { class: 'told' }, this.words, this.who);
  private readonly telling: Fade;

  private content: TimelineContent | null = null;
  /** The latest day that has been lived. What comes after stays unknown. */
  private seen = 0;
  /** What the hand points at, while it is on the years. */
  private meant: Meant | null = null;
  /** How far the line has unfolded, on the same spring as the glass around it. */
  private readonly unfolding = new Spring(0, OPENING);
  /** Whether the row says what the hand points at, and not the day that is shown. */
  private tells = false;
  /** Whether it should be open, and since when. */
  private wish = { isOpen: false, since: 0 };

  constructor(room: Room, visit: Visit, play: Play) {
    this.visit = visit;
    this.play = play;
    this.playKey = key({
      class: 'play',
      sign: icon('play', 16),
      name: 'Let the years pass',
      letter: 'Space',
      act: () => visit.togglePlay(),
    });
    this.playKey.append(icon('pause', 16), again());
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
      make('span', { class: 'year' }, 'Year ', this.year),
      this.told,
    );
    this.telling = room.fade(this.told, 0);
    this.pane = room.pane('piece');
    this.pane.node.setAttribute('role', 'group');
    this.pane.node.setAttribute('aria-label', 'Time');
    this.pane.fill(this.bar);
    this.hand = new HandOnStrip(this.bar, this.strip, {
      isOpen: () => this.isOpen,
      isOver: ({ target }) => !(target instanceof Element && target.closest('.keys')),
      mean: (meant) => this.mean(meant),
      goTo: (day) => visit.jumpTo(day),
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
    this.takeSize();
    this.film.settle();
    if (this.content) this.pane.stand(this.place);
  }

  private get place(): { left: number; top: number; x: number; y: number } {
    return { left: EDGE, top: innerHeight - EDGE, x: 0, y: 1 };
  }

  // -------------------------------------------------------------------------
  // The keys

  /** Lets the years pass at one of the speeds. */
  go(speed: number): void {
    const { visit } = this;
    visit.speed = SPEEDS[speed]!;
    if (!visit.playing && visit.run) visit.togglePlay();
    else this.writeSpeed();
  }

  private writeSpeed(): void {
    const { speed, playing, watching } = this.visit;
    const isAtEnd = nextStep(watching) === 'begin';
    const name = playing
      ? 'Stop the years'
      : isAtEnd
        ? 'Once more from the landing'
        : 'Let the years pass';
    this.bar.classList.toggle('playing', playing);
    this.bar.classList.toggle('at-end', isAtEnd);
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
    this.takeSize();
    this.strip.show(content, day, this.seen, this.visit.other?.question.label);
    if (this.pane.isOpen) return;
    if (origin) {
      const { left, top, width, height } = origin.getBoundingClientRect();
      this.pane.open({ x: left + width / 2, y: top + height / 2, width, height }, this.place);
    } else this.pane.stand(this.place);
  }

  private writeDay(day: number): void {
    const { content } = this;
    if (!content) return;
    this.seen = Math.max(this.seen, day);
    if (this.film.isOn) this.film.write(day, this.seen);
    else this.strip.write(day, this.seen);
    const years = Math.floor(day / DAYS_PER_YEAR);
    if (!this.tells) say(this.year, String(years));
    if (this.slider.value === String(years)) return;
    this.slider.value = String(years);
    mark(this.slider, 'aria-valuetext', `Year ${years}, ${peopleInWords(content.state, day)}`);
  }

  /** Lets time pass. Runs for every picture, and does something only while something moves. */
  advance(now: number, seconds: number): void {
    const { visit, wish, unfolding } = this;
    // The page is told of a new day a few times in a second. The line goes on in every picture.
    if (visit.playing) this.writeDay(visit.day);
    // The glass moves on before this runs. What is asked for now begins with the next picture in
    // both, so the line never runs ahead of the glass that carries it.
    if (unfolding.advance(seconds, 0.002)) this.unroll();
    if (this.isOpen && !this.tells && unfolding.value > STILL) this.beginToTell();
    const isAsked = this.meant !== null;
    if (isAsked !== wish.isOpen) this.wish = { isOpen: isAsked, since: now };
    else if (now - wish.since > (isAsked ? COMING : LEAVING)) this.unfold(isAsked);
    this.strip.advance(seconds);
    this.film.advance(now, seconds);
  }

  // -------------------------------------------------------------------------
  // Unfolding

  private get height(): number {
    return this.content?.other ? HEIGHT_OF_TWO : HEIGHT;
  }

  private get width(): number {
    const room = isNarrow() ? innerWidth - 2 * EDGE : innerWidth / 2 - TOOLS - EDGE;
    return Math.round(Math.min(WIDEST, room));
  }

  private get isOpen(): boolean {
    return this.unfolding.goal === 1;
  }

  private unfold(isOpen: boolean): void {
    if (isOpen === this.isOpen) return;
    const { unfolding, visit } = this;
    if (visit.view.calm) unfolding.jump(isOpen ? 1 : 0);
    else unfolding.aim(isOpen ? 1 : 0);
    if (!isOpen) this.stopTelling();
    this.bar.classList.toggle('open', isOpen);
    this.takeSize();
  }

  /** Gives the glass its size, open or at rest, and the lights the room that they will have. */
  private takeSize(): void {
    const { bar, strip, width } = this;
    strip.lay(width - 2 * SIDE, this.height);
    const height = BAR + OVER_THE_ROW + strip.rise + OVER_THE_LIGHTS;
    bar.style.width = `${this.isOpen ? width : WIDTH}px`;
    bar.style.height = `${this.isOpen ? height : BAR}px`;
    bar.style.setProperty('--open-width', `${width}px`);
    this.pane.measure();
    this.unroll();
  }

  /** Puts the line where it is on its way out of the row. */
  private unroll(): void {
    const { value } = this.unfolding;
    const open = { first: SIDE, last: this.width - SIDE, line: BAR + OVER_THE_ROW };
    this.strip.place(between(REST, open, value), value);
  }

  /** Where the line lies in the window, for the film that grows out of it. */
  private get line(): { frame: Frame; bloom: number } {
    const { frame, bloom } = this.strip.placed;
    const { first, last, line } = frame;
    return { frame: { first: EDGE + first, last: EDGE + last, line: EDGE + line }, bloom };
  }

  // -------------------------------------------------------------------------
  // Pointing at a year

  private mean(meant: Meant | null): void {
    this.meant = meant;
    // What was said stays until the glass closes, and goes with it.
    if (meant && this.tells) this.tell(meant);
  }

  /** The years have come to rest. Until now, another one was under the hand in every picture. */
  private beginToTell(): void {
    this.tells = true;
    this.telling.come();
    this.hand.lookAgain();
    if (this.meant) this.tell(this.meant);
  }

  private stopTelling(): void {
    this.tells = false;
    this.telling.go();
    this.strip.mean(null);
    say(this.year, String(Math.floor(this.visit.day / DAYS_PER_YEAR)));
  }

  private tell(meant: Meant): void {
    if (!this.content) return;
    this.strip.mean(meant);
    const { year, words, who } = knownOf(this.content, this.seen, meant);
    say(this.year, year);
    say(this.words, words);
    say(this.who, who);
    this.told.classList.toggle('long', this.words.offsetHeight > LINE_HEIGHT);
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
    slider.addEventListener('keydown', (event) => {
      const years = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
      const way = years ?? { PageDown: -10, PageUp: 10 }[event.key];
      if (way === undefined) return;
      event.preventDefault();
      visit.jumpTo(visit.day + way * DAYS_PER_YEAR);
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
