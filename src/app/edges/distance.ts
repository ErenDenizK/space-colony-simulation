/**
 * The lower right corner: how far away the eye is, from a window to the whole system. The light behind the
 * sign flows to where the eye goes. The sign of the town is home, from everywhere.
 *
 * At a window, the name of whoever lives there stands beside its sign.
 */

import { make } from '../dom.ts';
import type { Pane } from '../frost/pane.ts';
import { Spring } from '../frost/spring.ts';
import { SCALES, SCALE_WORDS, type Scale } from '../play/eye.ts';
import type { Play } from '../play/play.ts';
import type { OfferName, Visit } from '../visit.ts';
import { key, mark, originOf, say, show } from './parts.ts';
import { EDGE, GAP, type Room } from './room.ts';

/** From far away to close by, as from above to below. */
const ORDER = [...SCALES].reverse();
const STEP = 28;
/** The side that goes ahead, and the one that is drawn after it. So the light stretches. */
const AHEAD = { seconds: 0.3, damping: 0.95 };
const BEHIND = { seconds: 0.46, damping: 0.95 };

export class Distance {
  readonly pane: Pane;
  private readonly visit: Visit;
  private readonly play: Play;
  private readonly keys: Record<Scale, HTMLButtonElement>;
  private readonly light = make('i', { class: 'light' });
  private readonly upper = new Spring(0, AHEAD);
  private readonly lower = new Spring(STEP, AHEAD);
  /** The distance that the light shows. */
  private scale: Scale | null = null;

  private readonly tag: Pane;
  private readonly who: HTMLButtonElement;
  private readonly next: HTMLButtonElement;
  private readonly leave: HTMLButtonElement;

  constructor(room: Room, visit: Visit, play: Play) {
    this.visit = visit;
    this.play = play;
    const one = (scale: Scale): HTMLButtonElement =>
      key({
        sign: scale,
        name: SCALE_WORDS[scale],
        ...(scale === 'town' ? { letter: 'H' } : {}),
        data: { scale },
        act: () => play.eye.goTo(scale),
      });
    this.keys = {
      system: one('system'),
      planet: one('planet'),
      town: one('town'),
      window: one('window'),
    };
    this.pane = room.pane('piece');
    this.pane.node.setAttribute('role', 'group');
    this.pane.node.setAttribute('aria-label', 'Where the eye is');
    this.pane.fill(
      make('div', { class: 'bar distance' }, this.light, ...ORDER.map((scale) => this.keys[scale])),
    );
    const act = (name: OfferName): void => visit.offers.find((offer) => offer.name === name)?.act();
    this.who = key({
      class: 'who',
      words: 'Somebody',
      name: 'Who lives here',
      act: () => this.meet(),
    });
    this.next = key({ sign: 'onward', name: 'Another window', act: () => act('another window') });
    this.leave = key({ sign: 'close', name: 'Leave this life', act: () => act('let go') });
    this.tag = room.pane('piece');
    this.tag.fill(make('div', { class: 'bar tag' }, this.who, this.next, this.leave));
  }

  settle(): void {
    this.pane.stand({ left: innerWidth - EDGE, top: innerHeight - EDGE, x: 1, y: 1 });
    if (this.tag.isOpen) this.tag.follow(this.beside);
  }

  private get beside(): { left: number; top: number; x: number; y: number } {
    const { left, top, height } = this.keys.window.getBoundingClientRect();
    return { left: left - GAP - 1, top: Math.round(top + height / 2), x: 1, y: 0.5 };
  }

  /** Whoever lives behind this window, chosen like anybody else. */
  private meet(): void {
    const { visit, play } = this;
    const [there] = visit.view.residents;
    const person = visit.followed?.life.person ?? there?.resident ?? there?.last ?? null;
    if (person !== null) play.choose({ kind: 'person', person });
  }

  update(): void {
    const { visit, play, keys, upper, lower } = this;
    const { eye } = play;
    this.scale = eye.scale;
    // Where nobody has landed, there is no town and no window.
    for (const scale of ['town', 'window'] as const) show(keys[scale], visit.run !== null);
    for (const scale of SCALES) {
      keys[scale].disabled = !eye.canGoTo(scale);
      mark(keys[scale], 'aria-pressed', String(eye.scale === scale));
    }
    const place = ORDER.indexOf(eye.scale) * STEP;
    if (place !== upper.goal) {
      const goesDown = place > upper.goal;
      upper.aim(place, goesDown ? BEHIND : AHEAD);
      lower.aim(place + STEP, goesDown ? AHEAD : BEHIND);
    }
    this.updateTag();
  }

  private updateTag(): void {
    const { visit, tag, play } = this;
    const offers = new Set(visit.offers.map(({ name }) => name));
    const name = visit.followed?.life.name ?? visit.resident?.name ?? '';
    const isHere = name !== '' && (visit.followed !== null || play.eye.scale === 'window');
    if (isHere) {
      say(this.who.querySelector('span')!, name);
      show(this.next, offers.has('another window') && !visit.followed);
      show(this.leave, offers.has('let go'));
      if (!tag.isOpen) tag.open(originOf(this.keys.window), this.beside);
    } else tag.close(originOf(this.keys.window));
  }

  /** The eye can come somewhere else without anybody having touched a key. */
  look(): void {
    if (this.play.eye.scale !== this.scale) this.update();
  }

  /** Goes home, from wherever the eye is. */
  goHome(): void {
    this.play.eye.goTo(this.visit.run ? 'town' : 'planet');
  }

  advance(seconds: number): void {
    const { upper, lower, light } = this;
    const moved = [upper, lower].map((spring) => spring.advance(seconds, 0.05)).includes(true);
    if (!moved) return;
    light.style.transform = `translateY(${upper.value.toFixed(1)}px)`;
    light.style.height = `${Math.max(8, lower.value - upper.value).toFixed(1)}px`;
  }
}
