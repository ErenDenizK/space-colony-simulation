/**
 * The colony in a small window that stays open beside other work.
 *
 * It lives by the real clock, and nobody has to do anything. The eye stands at one place that was
 * chosen for this town, as a camera on a tripod would. There are no words in the picture. Whoever
 * moves the pointer over it finds one key: it lets the last two days pass within some seconds.
 */

import './window.css';
import { make, svg } from '../dom.ts';
import type { Covered, Face } from '../face.ts';
import type { Visit } from '../visit.ts';
import { postOf, type Outlook } from './posts.ts';

/** Real days that pass once more, and the seconds that they take. */
const RECALLED_DAYS = 2;
const RECALLED_SECONDS = 20;
/**
 * Pictures in a second. From this far away, somebody who walks moves by half a pixel from one of the
 * quiet ones to the next, so more of them would only cost power. Days that fly by need more.
 */
const QUIET = 12;
const FLYING = 30;
/**
 * Pictures with a quarter of the pixels add up to a whole one, for less than half the power. While
 * days fly by, whatever has just moved shows for a moment how few pixels there were. So the film
 * gets whole pictures, but only on a canvas on which a card can draw enough of them.
 */
const SMALL = 0.5;
const WHOLE_FILM_PIXELS = 1_000_000;
/**
 * Seconds after which shadows, lamps, and people follow the light. The star of Maren moves by one
 * degree in that time, and the shadow of a roof by less than one pixel.
 */
const MOMENT_SECONDS = 4;

export class SmallWindow implements Face {
  readonly canStepIn = false;
  readonly secondsPerMoment = MOMENT_SECONDS;
  private readonly visit: Visit;
  private readonly key: HTMLButtonElement;
  /** What the eye was given its place for, or null as long as it has none. */
  private placed: { outlook: Outlook | null; aspect: number } | null = null;
  private isUp = false;

  constructor(visit: Visit) {
    this.visit = visit;
    document.documentElement.classList.add('small-window');
    const icon = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
    // An arrow that runs back around a clock.
    icon.append(
      svg('path', { d: 'M4.6 9.2A8 8 0 1 1 4 13' }),
      svg('path', { d: 'M4 4.6v4.8h4.8' }),
    );
    icon.append(svg('path', { d: 'M12 8v4.4l3 1.8' }));
    this.key = make(
      'button',
      {
        class: 'recall',
        attributes: { type: 'button' },
        on: { click: () => this.recall() },
      },
      icon,
      make('span', { text: 'The last two days' }),
    );
    this.key.hidden = true;
    document.body.append(this.key);
  }

  get picturesPerSecond(): number {
    return this.visit.playing ? FLYING : QUIET;
  }

  /** Whoever asks for a size in the address gets that one. */
  private chooseScale(): void {
    const { options, playing, canvas, view } = this.visit;
    if (options.has('scale') || options.has('pace')) return;
    const isWhole = playing && canvas.width * canvas.height <= WHOLE_FILM_PIXELS;
    view.stage.setScale(isWhole ? 1 : SMALL, !isWhole);
  }

  private recall(): void {
    const { shared } = this.visit;
    if (!shared || this.visit.playing) return;
    this.visit.recall(RECALLED_DAYS * shared.daysPerDay, RECALLED_SECONDS);
    this.showActions();
  }

  showActions(): void {
    const { run, playing } = this.visit;
    this.key.hidden = !run;
    this.key.disabled = playing;
  }

  /**
   * Puts the eye in its place as soon as there is a town. The picture comes up when the card can
   * draw all of it: elsewhere the eye waits high in the air for the houses, but here it is close.
   * A window of another shape needs another place, or it would cut the town off.
   */
  follow(): void {
    this.chooseScale();
    const { run, worldReady, view } = this.visit;
    if (!run || !worldReady || view.slide !== 0) return;
    const aspect = innerWidth / innerHeight;
    if (this.placed?.aspect !== aspect) {
      const outlook = this.placed ? this.placed.outlook : view.outlook;
      // Whoever drew the town also chose where one stands to look at it.
      const { surveyed } = view;
      if (surveyed) view.standOn(surveyed, aspect);
      else {
        const { x, z, size, heading, lean } = postOf(outlook, aspect);
        view.camera.place(x, z, size, heading, lean);
      }
      this.visit.changeHands();
      this.placed = { outlook, aspect };
    }
    if (this.isUp || !view.stage.isComplete) return;
    this.isUp = true;
    document.documentElement.classList.add('stands');
  }

  fail(words: string): void {
    document.body.append(make('p', { class: 'failure', text: words }));
    document.documentElement.classList.add('stands');
  }

  covered(): Covered {
    return { left: 0, bottom: 0 };
  }

  // Nothing else is said here.
  showPlanet(): void {}
  showFacts(): void {}
  showControls(): void {}
  showColonyControls(): void {}
  showHour(): void {}
  showSummary(): void {}
  showResident(): void {}
  showAnswer(): void {}
  showQuestions(): void {}
  showYears(): void {}
  showEarlierYears(): void {}
  tell(): void {}
  tellBoth(): void {}
  tellLife(): void {}
  move(): void {}
  openPage(): void {}
  drawOver(): void {}
  placeOver(): void {}
}
