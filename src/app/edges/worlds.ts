/**
 * The worlds that somebody can choose from, each as itself, and one that nobody has seen yet. A
 * world under the mouse rises out of the glass and says what it is. The chosen one flies to the
 * upper left corner, so that everybody sees that the planet up there is this one.
 */

import { smoothstep } from '../../core/math.ts';
import type { Planet } from '../../core/planet/parameters.ts';
import { derivePlanet } from '../../core/planet/physics.ts';
import { PRESETS } from '../../core/planet/presets.ts';
import { make } from '../dom.ts';
import { Globe } from '../frost/globe.ts';
import { icon } from '../frost/icons.ts';
import type { Pane } from '../frost/pane.ts';
import { Spring, type Feel } from '../frost/spring.ts';
import type { Visit } from '../visit.ts';
import { Flight } from './flight.ts';
import { key, mark, show } from './parts.ts';
import type { Room } from './room.ts';

/** The hour at which the small planets are drawn: most of them in the light. */
export const HOUR = 0.38;
/** Width of a planet in the row and of the one under the mouse, in pixels. */
const SMALL = 18;
const LARGE = 38;
/** Distance from one world to the next. */
const PITCH = 28;
/** How far from the mouse a world still answers, in worlds. */
const REACH = 1.4;
/** How far the world under the mouse rises, in pixels, and the distance from it to its words. */
const RISE = 17;
const AWAY = 9;
/** How a world answers the mouse, and how a new one comes into being. */
const ANSWER: Feel = { seconds: 0.26, damping: 0.8 };
const BIRTH: Feel = { seconds: 0.62, damping: 0.62 };

/** Seconds for which a new world shows itself before it flies up to its corner. */
const SHOWN = 0.36;

const UNKNOWN = {
  name: 'A world that nobody has seen',
  line: 'Imagined anew each time.',
};

/** The first sentence of what is said about a planet, and one more where that is only a few words. */
function firstLine(summary: string): string {
  const [first = '', second = ''] = summary.split(/(?<=\.)\s/);
  return first.length < 20 ? `${first} ${second}` : first;
}

/** Words in lines of equal length leave room beside them, which their glass should not cover. */
function fitWords(told: HTMLElement): void {
  const { paddingLeft, paddingRight } = getComputedStyle(told);
  const widths = [...told.children].map((one) => {
    const range = document.createRange();
    range.selectNodeContents(one);
    return range.getBoundingClientRect().width;
  });
  const room = Number.parseFloat(paddingLeft) + Number.parseFloat(paddingRight);
  told.style.width = `${Math.ceil(Math.max(...widths) + room) + 1}px`;
}

/** One place in the row: a world, or the sign for all that nobody has seen. */
interface Place {
  readonly key: HTMLButtonElement;
  readonly picture: Element & ElementCSSInlineStyle;
  readonly planet: () => Planet | null;
  /** From 0 at rest to 1 under the mouse. */
  readonly raised: Spring;
  /** From 0 where there is nothing yet to 1. */
  readonly born: Spring;
}

export class WorldRow {
  readonly node = make('div', {
    class: 'worlds',
    attributes: { role: 'group', 'aria-label': 'Worlds' },
  });
  private readonly visit: Visit;
  private readonly places: Place[] = [];
  /** The planet that was imagined last. It stays in the row, so that one can come back to it. */
  private readonly imagined = new Globe(LARGE);
  private imaginedPlanet: Planet | null = null;
  private readonly imaginedPlace: Place;
  private readonly unknown: Place;
  /** What the raised world is. Only the chooser before a landing has it. */
  private readonly words: Pane | null;
  /** Where the mouse is in the row, in pixels from its left edge, or null. */
  private pointer: number | null = null;
  private said: Place | null = null;
  private flight: Flight | null = null;
  /** Seconds that a new world still shows itself. */
  private showsNew = 0;

  /** `rises` lets the worlds rise out of their glass and speak. A row in a list keeps still. */
  constructor(room: Room, visit: Visit, rises: boolean) {
    this.visit = visit;
    for (const planet of PRESETS) {
      const globe = new Globe(LARGE);
      globe.show(planet, derivePlanet(planet.parameters), HOUR);
      this.places.push(this.place(planet.name, globe.node, () => planet));
    }
    this.imaginedPlace = this.place(
      'The world that was imagined',
      this.imagined.node,
      () => this.imaginedPlanet,
    );
    this.unknown = this.place(UNKNOWN.name, icon('unknown', SMALL), () => null);
    this.places.push(this.imaginedPlace, this.unknown);
    this.node.append(...this.places.map(({ key: own }) => own));
    show(this.imaginedPlace.key, false);
    this.words = rises ? room.pane('tip world-words') : null;
    if (!rises) return;
    for (const { key: own } of this.places) delete own.dataset['tip'];
    this.node.classList.add('rising');
    this.node.addEventListener('pointermove', ({ clientX, pointerType }) => {
      if (pointerType !== 'touch') this.pointer = clientX - this.node.getBoundingClientRect().left;
    });
    this.node.addEventListener('pointerleave', () => (this.pointer = null));
    this.node.addEventListener('focusin', ({ target }) => {
      if (target instanceof HTMLElement && target.matches(':focus-visible'))
        this.pointer = target.offsetLeft + PITCH / 2;
    });
    this.node.addEventListener('focusout', () => (this.pointer = null));
  }

  private place(name: string, picture: Place['picture'], planet: Place['planet']): Place {
    const own: Place = {
      picture,
      planet,
      raised: new Spring(0, ANSWER),
      born: new Spring(1, BIRTH),
      key: key({ class: 'globe-key', sign: picture, name, act: () => this.choose(own) }),
    };
    this.draw(own);
    return own;
  }

  private choose(place: Place): void {
    const { visit } = this;
    const planet = place.planet();
    this.pointer = null;
    if (!planet) {
      visit.imagine();
      this.beImagined(visit.base);
    } else if (visit.base.id === planet.id) return;
    else void visit.showPlanet(planet);
    this.fly(planet ? place : this.imaginedPlace);
  }

  /** A world comes into being beside the sign that it was called from. */
  private beImagined(planet: Planet): void {
    const { imaginedPlace } = this;
    this.imaginedPlanet = planet;
    this.imagined.show(planet, derivePlanet(planet.parameters), HOUR);
    imaginedPlace.key.dataset['tip'] = planet.name;
    if (this.words) delete imaginedPlace.key.dataset['tip'];
    mark(imaginedPlace.key, 'aria-label', planet.name);
    show(imaginedPlace.key, true);
    imaginedPlace.born.jump(0);
    imaginedPlace.born.aim(1);
    // It comes up large, and settles into the row once it has shown itself.
    imaginedPlace.raised.jump(1);
    this.showsNew = SHOWN;
    this.draw(imaginedPlace);
  }

  /** Sends a copy of a world to the corner in which the shown planet stands. */
  private fly(place: Place): void {
    const goal = document.querySelector<HTMLElement>('.world-key .globe');
    if (!goal || this.visit.view.calm || !(place.picture instanceof HTMLCanvasElement)) return;
    this.flight?.end();
    this.flight = new Flight(place.picture, goal, this.showsNew);
  }

  /** Marks the world that is shown. */
  update(): void {
    const { base } = this.visit;
    const isKnown = PRESETS.some(({ id }) => id === base.id);
    // Whoever opens a link to an imagined world finds it in the row as well.
    if (!isKnown && this.imaginedPlanet?.id !== base.id) {
      this.beImagined(base);
      this.imaginedPlace.born.jump(1);
      this.imaginedPlace.raised.jump(0);
      this.showsNew = 0;
      this.draw(this.imaginedPlace);
    }
    for (const { key: own, planet } of this.places)
      mark(own, 'aria-pressed', String(planet()?.id === base.id));
  }

  /** Lets time pass. Runs for every picture. */
  advance(seconds: number): void {
    if (this.flight && !this.flight.advance(seconds)) this.flight = null;
    const isThere = this.node.isConnected && !this.node.inert;
    const pointer = isThere ? this.pointer : null;
    let nearest: Place | null = null;
    this.showsNew = Math.max(0, this.showsNew - seconds);
    for (const place of this.places) {
      if (place.key.hidden) continue;
      const away =
        pointer === null
          ? Infinity
          : Math.abs(pointer - place.key.offsetLeft - place.key.offsetWidth / 2) / PITCH;
      if (away <= 0.5) nearest = place;
      const isNew = place === this.imaginedPlace && this.showsNew > 0;
      place.raised.aim(isNew ? 1 : smoothstep(0, 1, 1 - away / REACH));
      const moved = [place.raised, place.born].map((one) => one.advance(seconds, 0.004));
      if (moved.includes(true)) this.draw(place);
    }
    if (nearest !== this.said) this.say(nearest);
  }

  private draw({ key: own, picture, raised, born }: Place): void {
    // The row makes room for a new world while it grows.
    own.classList.toggle('being-born', !born.rests);
    own.style.width = born.rests ? '' : `${PITCH * Math.min(1, born.value)}px`;
    const isGlobe = picture instanceof HTMLCanvasElement;
    const small = isGlobe ? SMALL / LARGE : 1;
    const large = isGlobe ? 1 : 1.5;
    const size = (small + (large - small) * raised.value) * Math.max(0, born.value);
    const rise = -raised.value * (isGlobe ? RISE : RISE * 0.6);
    picture.style.transform = `translateY(${rise.toFixed(2)}px) scale(${size.toFixed(4)})`;
  }

  /** Says what the raised world is, over it. */
  private say(place: Place | null): void {
    this.said = place;
    const { words } = this;
    if (!words) return;
    if (!place) {
      words.vanish();
      return;
    }
    const planet = place.planet();
    const { name, line } = planet
      ? { name: planet.name, line: firstLine(planet.summary) }
      : UNKNOWN;
    const told = make(
      'div',
      { class: 'told' },
      make('b', { text: name }),
      make('p', { text: line }),
    );
    words.fill(told);
    fitWords(told);
    words.measure();
    const { left, top, width } = place.key.getBoundingClientRect();
    const at = {
      left: left + width / 2,
      top: top + PITCH / 2 - RISE - LARGE / 2 - AWAY,
      x: 0.5,
      y: 1,
    };
    if (words.isOpen) words.glide(at);
    else words.stand(at);
  }
}
