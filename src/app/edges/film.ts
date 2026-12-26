/**
 * The film: only the land, and low on it everybody who ever lived here, each as one light. No glass,
 * and no more words than the year and what has just happened.
 *
 * The way into it is one movement. The glass leaves over the edges of the window, and the line of
 * the years grows out of its row over the whole width. The way back is the same one backward. So
 * nothing appears here that was not there before.
 *
 * Whoever begins far away is flown down to a window first, stays there for a moment, and then sees
 * the years from the hill. Whoever reaches into the land has the eye in their hand, and the glass
 * is back.
 */

import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import { lerp, smoothstep } from '../../core/math.ts';
import type { Beat } from '../beats.ts';
import { make } from '../dom.ts';
import type { Fade } from '../frost/fade.ts';
import { Spring, type Feel } from '../frost/spring.ts';
import type { Play } from '../play/play.ts';
import type { TimelineContent } from '../timeline.ts';
import type { Visit } from '../visit.ts';
import { HandOnStrip } from './hand-on-strip.ts';
import { knownOf } from './meaning.ts';
import { key, say } from './parts.ts';
import { isNarrow, type Room } from './room.ts';
import { Strip, between, type Frame, type Meant } from './strip.ts';

/** Slower than anything else on the page, because the whole picture changes. */
const GOING_IN: Feel = { seconds: 1.15, damping: 1 };
const COMING_BACK: Feel = { seconds: 0.8, damping: 1 };
/** Room beside the line, and height of the line over the lower edge, in pixels. */
const SIDE = 40;
const NARROW_SIDE = 20;
const LINE = 46;
const NARROW_LINE = 60;
/** Height of the lights of one future, and of two. */
const HEIGHT = 88;
const HEIGHT_OF_TWO = 144;
/** Milliseconds for which the way out can be seen after a hand has moved. */
const REMINDER = 2200;
/** Milliseconds at the window before the years begin. */
const AT_THE_WINDOW = 6000;
/** Milliseconds that a told moment stays at least, however fast the years pass. */
const LEAST_TOLD = 2400;

/** How far the shadow of a piece of glass reaches, in pixels. */
const SHADOW = 30;

const HANDS = ['pointermove', 'pointerdown', 'keydown'] as const;

export class Film {
  isOn = false;
  private readonly visit: Visit;
  private readonly play: Play;
  /** Where the line of the years lies in its row, which is where the film comes from. */
  private readonly home: () => { frame: Frame; bloom: number };
  private readonly node: HTMLElement;
  private readonly shade = make('div', { class: 'film-shade' });
  private readonly strip: Strip;
  private readonly hand: HandOnStrip;
  private readonly year = make('b');
  private readonly words = make('span');
  private readonly who = make('span', { class: 'who' });
  private readonly telling: Fade;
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
  private touched = -Infinity;
  private told: { beat: Beat; since: number } | null = null;

  constructor(room: Room, visit: Visit, play: Play, home: () => { frame: Frame; bloom: number }) {
    this.visit = visit;
    this.play = play;
    this.home = home;
    this.from = { frame: { first: 0, last: 1, line: 0 }, bloom: 0 };
    this.strip = new Strip(visit.view.calm);
    this.exit = key({ class: 'leave-film', words: 'Leave', act: () => this.leave() });
    this.exit.append(make('kbd', { text: 'Esc' }));
    const told = make('p', { class: 'film-words' }, this.words, this.who);
    this.telling = room.fade(told, 0);
    this.reminding = room.fade(this.exit, 0);
    const surface = make(
      'div',
      { class: 'film-strip' },
      make('p', { class: 'film-year' }, 'Year ', this.year),
      told,
      this.strip.node,
    );
    this.node = make('div', { class: 'film' }, this.shade, surface, this.exit);
    this.node.hidden = true;
    document.body.append(this.node);
    this.hand = new HandOnStrip(surface, this.strip, {
      isOpen: () => true,
      isOver: () => true,
      mean: (meant) => this.mean(meant),
      goTo: (day) => visit.jumpTo(day),
      pick: (light, day) => {
        this.leave();
        visit.jumpTo(day);
        play.choose({ kind: 'person', person: light.person }, light.future);
      },
    });
    for (const one of HANDS)
      addEventListener(one, () => (this.touched = performance.now()), {
        capture: true,
        passive: true,
      });
  }

  // -------------------------------------------------------------------------
  // In and out

  toggle(): void {
    if (this.isOn) this.leave();
    else this.start();
  }

  start(): void {
    const { visit, play, way } = this;
    if (this.isOn || !visit.run) return;
    this.isOn = true;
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
    this.told = null;
    this.touched = -Infinity;
    this.settle();
    this.write(visit.day, Math.max(this.seen, visit.day));
    this.fly();
  }

  /** Comes back from the film. Returns whether there was one. */
  leave(): boolean {
    if (!this.isOn) return false;
    this.isOn = false;
    this.descent = null;
    this.hand.leave();
    this.telling.go();
    this.reminding.go();
    this.from = this.home();
    this.go(0, COMING_BACK);
    document.documentElement.classList.remove('filmed', 'unattended');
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
    if (scale === 'planet' || scale === 'system') {
      this.descent = 'on the way';
      visit.goTo('window');
      return;
    }
    this.descent = null;
    visit.view.camera.release();
    if (!visit.playing) visit.togglePlay();
  }

  private flyOn(now: number): void {
    const { visit } = this;
    if (this.descent === 'on the way' && !visit.isTravelling) {
      this.descent = 'there';
      this.since = now;
    } else if (this.descent === 'there' && now - this.since > AT_THE_WINDOW) {
      this.descent = null;
      visit.goTo('town');
      if (!visit.playing) visit.togglePlay();
    }
  }

  // -------------------------------------------------------------------------
  // Writing

  show(content: TimelineContent | null, day: number, seen: number): void {
    this.content = content;
    this.seen = seen;
    if (content) this.strip.show(content, day, seen, this.visit.other?.question.label);
    else this.leave();
    this.settle();
  }

  write(day: number, seen: number): void {
    this.seen = seen;
    if (this.node.hidden) return;
    this.strip.write(day, seen);
    if (!this.meant) this.sayYear();
  }

  /** The size of the lights in this window. */
  settle(): void {
    if (this.node.hidden) return;
    this.strip.lay(innerWidth - 2 * sideOf(), this.content?.other ? HEIGHT_OF_TWO : HEIGHT);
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
    this.strip.advance(seconds);
  }

  /** The moment that is told now: it comes with its day, and goes once it could be read. */
  private tell(now: number): void {
    // The year is still on its way to its place, and the words would stand on it.
    if (this.meant || this.way.value < 0.9) return;
    const { visit } = this;
    const { telling, day, playing } = visit;
    if (this.descent) {
      const { resident } = visit;
      const isNear = visit.nearness > 0.6 && resident !== null;
      if (isNear) this.sayMore(`The window of ${resident.name}`);
      this.fade(isNear);
      return;
    }
    const beat = telling.beats.findLast((one) => one.day <= day);
    if (!beat) return;
    if (beat !== this.told?.beat) this.told = { beat, since: now };
    const isRead =
      playing &&
      now - this.told.since > LEAST_TOLD &&
      telling.secondsAt(day) > telling.afterReading(beat.day) + 1;
    if (!isRead) this.sayMore(beat.future ? `${capital(beat.future)}: ${beat.text}` : beat.text);
    this.fade(!isRead);
  }

  private sayYear(): void {
    say(this.year, String(Math.floor(this.visit.day / DAYS_PER_YEAR)));
  }

  private sayMore(words: string, who = ''): void {
    say(this.words, words);
    say(this.who, who);
  }

  private fade(isShown: boolean): void {
    if (isShown) this.telling.come();
    else this.telling.go();
  }

  /** Shows the way out as long as a hand moves, and hides even the pointer when it rests. */
  private remind(now: number): void {
    const isAttended = now - this.touched < REMINDER;
    document.documentElement.classList.toggle('unattended', !isAttended);
    this.exit.inert = !isAttended;
    if (isAttended) this.reminding.come();
    else this.reminding.go();
  }

  private mean(meant: Meant | null): void {
    this.meant = meant;
    this.strip.mean(meant);
    const { content } = this;
    if (!content || !meant) {
      this.sayYear();
      this.told = null;
      return;
    }
    const { year, words, who } = knownOf(content, this.seen, meant);
    say(this.year, year);
    this.sayMore(words, who);
    this.telling.come();
  }

  // -------------------------------------------------------------------------
  // The passage

  private draw(): void {
    const { way, from, node, strip } = this;
    const { value } = way;
    const root = document.documentElement;
    const isGone = way.rests && value === 0;
    // The glass is out of the way before the lights are up.
    root.style.setProperty('--away', smoothstep(0, 0.8, value).toFixed(3));
    root.classList.toggle('filming', !isGone);
    root.classList.toggle('filmed', this.isOn && way.rests);
    node.hidden = isGone;
    this.shade.style.opacity = value.toFixed(3);
    const line = isNarrow() ? NARROW_LINE : LINE;
    const wide = { first: sideOf(), last: innerWidth - sideOf(), line };
    const bloom = lerp(from.bloom, 1, smoothstep(0.12, 1, value));
    // While the glass is still there, the line stays within it.
    const last = lerp(from.frame.last, wide.last, smoothstep(0.16, 1, value));
    strip.place({ ...between(from.frame, wide, value), last }, bloom);
    // The year stays in its row until the keys beside it are gone, and is back before they are.
    node.style.setProperty('--along', smoothstep(0.35, 1, value).toFixed(4));
  }
}

const sideOf = (): number => (isNarrow() ? NARROW_SIDE : SIDE);

const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

/** Tells every piece of glass over which edge of the window it leaves: the nearest one. */
function sendAway(): void {
  for (const pane of document.querySelectorAll<HTMLElement>('.pane.open')) {
    const { left, right, top, bottom } = pane.getBoundingClientRect();
    const ways: [number, number][] = [
      [-right - SHADOW, 0],
      [innerWidth - left + SHADOW, 0],
      [0, -bottom - SHADOW],
      [0, innerHeight - top + SHADOW],
    ];
    const [x, y] = ways.reduce((a, b) => (Math.hypot(...b) < Math.hypot(...a) ? b : a));
    pane.style.setProperty('--out-x', `${Math.round(x)}px`);
    pane.style.setProperty('--out-y', `${Math.round(y)}px`);
  }
}
