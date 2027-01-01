/**
 * The film: only the land, and low on it everybody who ever lived here, each as one light. No glass,
 * and no more words than the year and what has just happened.
 *
 * The way into it is one movement. The glass goes back to its edges and thins away, and the line of
 * the years, with its year, grows out of the row over the whole width. Only then the years begin to
 * pass. The way back is the same one backward. So nothing appears here that was not there before.
 *
 * Whoever begins far away is flown down to a window first, stays there for a moment, and then sees
 * the years from the hill. Whoever reaches into the land has the eye in their hand, and the glass
 * is back.
 */

import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import { clamp, lerp, smoothstep } from '../../core/math.ts';
import type { Beat } from '../beats.ts';
import { make } from '../dom.ts';
import type { Fade } from '../frost/fade.ts';
import { Spring, type Feel } from '../frost/spring.ts';
import type { Play } from '../play/play.ts';
import type { TimelineContent } from '../timeline.ts';
import type { Visit } from '../visit.ts';
import { HandOnStrip } from './hand-on-strip.ts';
import { knownOf, yearOf } from './meaning.ts';
import { key } from './parts.ts';
import { BAR, type Room, edge, isNarrow, LONGER } from './room.ts';
import { Sentence } from './sentence.ts';
import { Strip, between, type Frame, type Meant } from './strip.ts';

/** Slower than anything else on the page, because the whole picture changes. */
const GOING_IN: Feel = { seconds: 1.15, damping: 1 };
const COMING_BACK: Feel = { seconds: 0.8, damping: 1 };
/** Room beside the line, and height of the line over the lower edge, in pixels. */
const SIDE = 40;
const NARROW_SIDE = 20;
const LINE = 46;
const NARROW_LINE = 76;
/** Height of the middle of the words over the lower edge. On a wide window, it is that of the row. */
const words = (): number => edge.bottom + BAR / 2;
const NARROW_WORDS = 60;
/** Where the year begins in the row of the time control, in pixels of the window. */
const yearInRow = (): number => edge.left + 98 + LONGER;
/** Size of the words in the row, as a share of theirs in the film. */
const SIZE_IN_ROW = 12 / 13;
/** How far the shade reaches over the lights, so softly that nobody sees where it begins. */
const SOFTLY = 84;
/** The most that the lights take in height, for one future and for two. */
const HEIGHT = 88;
const HEIGHT_OF_TWO = 116;
/** Milliseconds for which the way out can be seen after a hand has moved. */
const REMINDER = 2200;
/** The same at the beginning, together with the passage. */
const FIRST_REMINDER = 4800;
/** Milliseconds at the window before the years begin. */
const AT_THE_WINDOW = 6000;
/** Milliseconds that a told moment stays at least, however fast the years pass. */
const LEAST_TOLD = 2400;
/** Shares of the passage until the glass is gone, and until the years may pass. */
const GLASS_GONE = 0.4;
const YEARS_PASS = 0.9;
/** How far a piece of glass moves toward its edge while it thins away, in pixels. */
const DRIFT = 14;

const HANDS = ['pointermove', 'pointerdown', 'keydown'] as const;

export class Film {
  isOn = false;
  /** Runs when it ends, by whatever. The row has slept meanwhile, and the years have passed. */
  onLeave: () => void = () => undefined;
  private readonly visit: Visit;
  private readonly play: Play;
  /** Where the line of the years lies in its row, which is where the film comes from. */
  private readonly home: () => { frame: Frame; bloom: number };
  private readonly node: HTMLElement;
  private readonly shade = make('div', { class: 'film-shade' });
  private readonly strip: Strip;
  private readonly hand: HandOnStrip;
  private readonly surface: HTMLElement;
  private readonly sentence: Sentence;
  private readonly reminding: Fade;
  private readonly exit: HTMLButtonElement;

  /** How far the picture has become a film. */
  private readonly way = new Spring(0, GOING_IN);
  private from: { frame: Frame; bloom: number };
  private content: TimelineContent | null = null;
  private seen = 0;
  private meant: Meant | null = null;
  /** Where the eye is on its way down, or null once the years pass. */
  private descent: 'on the way' | 'there' | null = null;
  private since = 0;
  /** Until when the way out can be seen. */
  private attendedUntil = 0;
  /** Whether only the last days of a living colony pass, and the film ends with them. */
  private recalls = false;
  /** Whether the years wait for the end of the passage. */
  private waits = false;
  /** The moment that is told, and since when. */
  private told: { beat: Beat; since: number } | null = null;
  /** What happened before this day is over, and is not told any more. */
  private tellsFrom = 0;

  constructor(room: Room, visit: Visit, play: Play, home: () => { frame: Frame; bloom: number }) {
    this.visit = visit;
    this.play = play;
    this.home = home;
    this.from = { frame: { first: 0, last: 1, line: 0 }, bloom: 0 };
    this.strip = new Strip(visit.view.calm);
    this.exit = key({ class: 'leave-film', words: 'Leave', act: () => this.leave() });
    this.exit.append(make('kbd', { text: 'Esc' }));
    this.sentence = new Sentence(room);
    this.reminding = room.fade(this.exit, 0);
    this.surface = make(
      'div',
      { class: 'film-strip' },
      this.strip.node,
      this.sentence.year,
      this.sentence.words,
    );
    this.node = make('div', { class: 'film' }, this.shade, this.surface, this.exit);
    this.node.hidden = true;
    document.body.append(this.node);
    this.hand = new HandOnStrip(this.surface, this.strip, {
      isOpen: () => true,
      isOver: () => true,
      mean: (meant) => this.mean(meant),
      goTo: (day) => visit.pullTo(day),
      pick: (light, day) => {
        this.leave();
        visit.jumpTo(day);
        play.choose({ kind: 'person', person: light.person }, light.future);
      },
    });
    for (const one of HANDS)
      addEventListener(one, () => this.attend(REMINDER), { capture: true, passive: true });
  }

  // -------------------------------------------------------------------------
  // In and out

  toggle(): void {
    if (this.isOn) this.leave();
    else this.start();
  }

  /** Shows the last days of a living colony once more, and comes back to today by itself. */
  recall(): void {
    this.start(true);
  }

  start(recalls = false): void {
    const { visit, play, way } = this;
    if (this.isOn || !visit.run) return;
    this.isOn = true;
    this.recalls = recalls;
    // Whatever is in the hand would keep the years waiting.
    play.hold(null);
    play.letGo();
    // On the way back from a film, the pieces know already where they go.
    if (way.value === 0) {
      this.from = this.home();
      sendAway();
    }
    this.go(1, GOING_IN);
    this.node.hidden = false;
    this.settle();
    this.write(visit.day, Math.max(this.seen, visit.day));
    this.beginToTell();
    this.attend(FIRST_REMINDER);
    this.fly();
  }

  /** Comes back from the film. Returns whether there was one. */
  leave(): boolean {
    if (!this.isOn) return false;
    this.isOn = false;
    this.descent = null;
    this.waits = false;
    if (this.recalls) this.visit.endRecall();
    this.recalls = false;
    this.hand.leave();
    this.sentence.stop();
    this.reminding.go();
    this.from = this.home();
    this.go(0, COMING_BACK);
    document.documentElement.classList.remove('filmed', 'unattended');
    this.onLeave();
    return true;
  }

  /** Begins the passage. Whoever does not want to see things move is there at once. */
  private go(goal: 0 | 1, feel: Feel): void {
    const { way, visit } = this;
    way.aim(goal, feel);
    if (!visit.view.calm) return;
    way.jump(goal);
    this.draw();
  }

  /** From far away, the eye flies down to a window. From everywhere else, the film goes on here. */
  private fly(): void {
    const { visit, play } = this;
    const { scale } = play.eye;
    this.waits = false;
    const isFar = scale === 'planet' || scale === 'system';
    if (this.recalls && isFar) {
      // What has changed in a few days can only be seen from the town.
      this.descent = null;
      visit.goTo('town');
      this.waits = true;
      return;
    }
    if (isFar) {
      this.descent = 'on the way';
      visit.goTo('window');
      return;
    }
    this.descent = null;
    visit.view.camera.release();
    this.waits = this.recalls || !visit.playing;
  }

  private flyOn(now: number): void {
    const { visit } = this;
    if (this.recalls) {
      this.goThrough();
      return;
    }
    if (this.waits && this.way.value > YEARS_PASS) {
      this.waits = false;
      visit.goOn();
    }
    if (this.descent === 'on the way' && !visit.isTravelling) {
      this.descent = 'there';
      this.since = now;
    } else if (this.descent === 'there' && now - this.since > AT_THE_WINDOW) {
      this.descent = null;
      visit.goTo('town');
      visit.goOn();
    }
  }

  /** The last days begin once the eye is there, and the film ends as they do. */
  private goThrough(): void {
    const { visit } = this;
    if (this.waits) {
      if (this.way.value <= YEARS_PASS || visit.isTravelling) return;
      this.waits = false;
      visit.recallToday();
      this.told = null;
      this.tellsFrom = visit.day;
    } else if (!visit.isRecalling) {
      // A hand that has gone to another day stays in the film, and with that day.
      this.recalls = false;
      if (visit.day >= visit.lastDay) this.leave();
    }
  }

  // -------------------------------------------------------------------------
  // Writing

  show(content: TimelineContent | null, day: number, seen: number): void {
    this.content = content;
    this.seen = seen;
    if (content) this.strip.show(content, day, seen, this.visit.futures);
    else this.leave();
    this.settle();
  }

  write(day: number, seen: number): void {
    this.seen = seen;
    if (this.node.hidden) return;
    this.strip.write(day, seen);
    this.sentence.show(yearOf(day));
    this.drawShade();
    // Years that pass under a hand that stands still become known.
    this.hand.lookAgain();
  }

  /** The size of the lights in this window. */
  settle(): void {
    if (this.node.hidden) return;
    this.strip.lay(wide(), this.content?.other ? HEIGHT_OF_TWO : HEIGHT);
    this.drawShade();
    this.draw();
  }

  /** Lets time pass. Runs for every picture. */
  advance(now: number, seconds: number): void {
    const { visit, play, way, node } = this;
    if (node.hidden) return;
    if (this.isOn) {
      const { isFree, isReturning } = visit.view.camera;
      // Whoever takes the land into their hand is no longer watching.
      if ((isFree && !isReturning && !visit.isTravelling) || play.thing || play.tool) this.leave();
      else {
        this.flyOn(now);
        this.tell(now);
        this.remind(now);
      }
    }
    if (way.advance(seconds, 0.003)) this.draw();
    this.sentence.advance();
    this.strip.advance(seconds);
  }

  /**
   * The moment that is told now, together with its year. It comes with its day and goes once it could
   * be read. The years pass on meanwhile, so whatever happened before the film is not told as news.
   */
  private tell(now: number): void {
    // The year is still on its way to its place, and the words would stand on it.
    if (this.meant || this.way.value < YEARS_PASS) return;
    const { visit, sentence } = this;
    const { telling, day, playing } = visit;
    if (this.descent) {
      const { resident } = visit;
      if (visit.nearness > 0.6 && resident) this.say(day, `The window of ${resident.name}`);
      else sentence.stop();
      return;
    }
    const beat = telling.beats.findLast((one) => one.day <= day);
    if (!beat || beat.day < this.tellsFrom) {
      sentence.stop();
      return;
    }
    if (beat !== this.told?.beat) {
      this.told = { beat, since: now };
      this.say(beat.day, beat.future ? `${capital(beat.future)}: ${beat.text}` : beat.text);
    }
    const isRead =
      playing &&
      now - this.told.since > LEAST_TOLD &&
      telling.secondsAt(day) > telling.afterReading(beat.day) + 1;
    if (isRead) sentence.stop();
  }

  private say(day: number, words: string): void {
    this.sentence.tell({ year: String(yearOf(day)), who: '', words });
  }

  /** From here on, only what happens in the shown year or later is told. */
  private beginToTell(): void {
    this.told = null;
    this.tellsFrom = yearOf(this.visit.day) * DAYS_PER_YEAR;
  }

  private attend(milliseconds: number): void {
    this.attendedUntil = performance.now() + milliseconds;
  }

  /** Shows the way out as long as a hand moves, and hides even the pointer when it rests. */
  private remind(now: number): void {
    const isAttended = now < this.attendedUntil;
    document.documentElement.classList.toggle('unattended', !isAttended);
    this.exit.inert = !isAttended;
    // It comes with the end of the passage, when the glass is no longer in its place.
    if (isAttended && this.way.value > YEARS_PASS) this.reminding.come();
    else this.reminding.go();
  }

  private mean(meant: Meant | null): void {
    this.meant = meant;
    this.strip.mean(meant);
    this.surface.classList.toggle('pointed', meant !== null);
    if (this.content && meant) this.sentence.tell(knownOf(this.content, this.seen, meant));
    else {
      this.sentence.stop();
      this.beginToTell();
    }
  }

  // -------------------------------------------------------------------------
  // The passage

  private draw(): void {
    const { way, from, node, strip, sentence } = this;
    const { value } = way;
    const root = document.documentElement;
    const isGone = way.rests && value === 0;
    root.style.setProperty('--away', smoothstep(0, GLASS_GONE, value).toFixed(3));
    root.classList.toggle('filming', !isGone);
    root.classList.toggle('filmed', this.isOn && way.rests);
    node.hidden = isGone;
    this.shade.style.opacity = value.toFixed(3);
    // The line does not leave its glass before that has begun to thin away.
    const last = lerp(from.frame.last, wide().last, smoothstep(0.1, 1, value));
    const frame = { ...between(from.frame, wide(), value), last };
    strip.place(frame, lerp(from.bloom, 1, smoothstep(0.12, 1, value)));
    // The year waits in its row until the beginning of the line has come to it. From there on, both
    // go together.
    const x = Math.min(yearInRow(), frame.first);
    const share = clamp((yearInRow() - x) / (yearInRow() - sideOf()), 0, 1);
    const y = lerp(words(), isNarrow() ? NARROW_WORDS : words(), share);
    sentence.year.style.transform = `translate(${x.toFixed(1)}px, ${(-y).toFixed(1)}px) translateY(50%) scale(${lerp(SIZE_IN_ROW, 1, share).toFixed(4)})`;
    sentence.words.style.transform = `translateX(${(x - sideOf()).toFixed(1)}px)`;
  }

  /** The land is dark only behind the lights and the words, and no higher than they need it. */
  private drawShade(): void {
    this.shade.style.height = `${wide().line + this.strip.rise + SOFTLY}px`;
  }
}

const sideOf = (): number => (isNarrow() ? NARROW_SIDE : SIDE);

/** Where the line lies in the film. */
const wide = (): Frame => ({
  first: sideOf(),
  last: innerWidth - sideOf(),
  line: isNarrow() ? NARROW_LINE : LINE,
});

const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

/** Tells every piece of glass to which edge of the window it goes back: the nearest one. */
function sendAway(): void {
  for (const pane of document.querySelectorAll<HTMLElement>('.pane.open')) {
    const { left, right, top, bottom } = pane.getBoundingClientRect();
    const ways: [away: number, x: number, y: number][] = [
      [left, -DRIFT, 0],
      [innerWidth - right, DRIFT, 0],
      [top, 0, -DRIFT],
      [innerHeight - bottom, 0, DRIFT],
    ];
    const [, x, y] = ways.reduce((a, b) => (b[0] < a[0] ? b : a));
    pane.style.setProperty('--out-x', `${x}px`);
    pane.style.setProperty('--out-y', `${y}px`);
  }
}
