/**
 * The worlds that somebody can choose from, each as itself, and one that nobody has seen yet. A
 * world under the mouse rises out of the glass and says what it is. The chosen one flies to the
 * upper left corner, so that everybody sees that the planet up there is this one. A finger that stays on
 * a world hears the same as a mouse, may slide on to the next, and chooses the one it has come down on.
 */

import { clamp, smoothstep } from '../../core/math.ts';
import type { Planet } from '../../core/planet/parameters.ts';
import { derivePlanet } from '../../core/planet/physics.ts';
import { PRESETS } from '../../core/planet/presets.ts';
import { make } from '../dom.ts';
import { Globe } from '../frost/globe.ts';
import { icon } from '../frost/icons.ts';
import type { Pane } from '../frost/pane.ts';
import { Spring, type Feel } from '../frost/spring.ts';
import type { Visit } from '../visit.ts';
import { Flight, cornerGlobe, holdCorner } from './flight.ts';
import { Layers } from './layers.ts';
import { key, mark, show } from './parts.ts';
import { KEY, type Room, edge } from './room.ts';

/** The hour at which the small planets are drawn: most of them in the light. */
export const HOUR = 0.38;
/** Width of a planet in the row and of the one under the mouse, in pixels. */
const SMALL = 18;
const LARGE = 38;
/** Seconds that a finger rests on a world before it is told what it is. */
const PATIENCE = 0.26;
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

const UNKNOWN = { name: 'A world that nobody has seen', line: 'Imagined anew each time.' };

/** What a world is, in fewer words than its own summary, which comes once it is chosen. */
const LINES: Readonly<Record<string, string>> = {
  mars: 'Thin air, dust, and ice.',
  venus: 'A floating town in acid clouds.',
  'trappist-1e': 'The star never sets and never rises.',
  titan: 'Orange haze and lakes of methane.',
  starless: 'No star. Heat comes from below.',
  maren: 'A striped giant stands over the town.',
  undine: 'A sea without a shore.',
};

/** One line about a world. An imagined one is told by the first sentence of its summary. */
export const lineOf = ({ id, summary }: Planet): string =>
  LINES[id] ?? summary.split(/(?<=\.)\s/)[0]!;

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
  private readonly imagined: Globe;
  private imaginedPlanet: Planet | null = null;
  private readonly imaginedPlace: Place;
  private readonly unknown: Place;
  /** The glass over the raised world. It keeps its width, so that only its words change. */
  private readonly words: Pane;
  private readonly told: Layers;
  private readonly onArrival: () => void;
  /** Where the mouse is in the row, in pixels from its left edge, or null. */
  private pointer: number | null = null;
  /** Where a finger is that has come down on the row, and for how many seconds it has stayed. */
  private finger: { x: number; rested: number } | null = null;
  private said: Place | null = null;
  private flight: Flight | null = null;
  /** Seconds that a new world still shows itself. */
  private showsNew = 0;

  /** `onArrival` runs once a chosen world has reached the corner, which may tell of it then. */
  constructor(room: Room, visit: Visit, onArrival: () => void) {
    this.visit = visit;
    this.onArrival = onArrival;
    const { work } = visit.view;
    this.imagined = new Globe(LARGE, work);
    for (const planet of PRESETS) {
      const globe = new Globe(LARGE, work);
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
    // Each world says its name over the row, so no key has to say it once more.
    for (const { key: own } of this.places) delete own.dataset['tip'];
    this.words = room.pane('tip world-words');
    this.told = new Layers('told', 0, () => this.words.measure());
    this.words.fill(this.told.node);
    this.node.addEventListener('pointermove', ({ clientX, pointerType }) => {
      const x = clientX - this.node.getBoundingClientRect().left;
      if (pointerType !== 'touch') this.pointer = x;
      else if (this.finger) this.finger.x = x;
    });
    this.node.addEventListener('pointerleave', () => this.leave());
    this.node.addEventListener('pointerdown', (event) => {
      if (event.pointerType !== 'touch') return;
      const { left } = this.node.getBoundingClientRect();
      this.finger = { x: event.clientX - left, rested: 0 };
    });
    for (const end of ['pointerup', 'pointercancel'] as const)
      this.node.addEventListener(end, ({ pointerType }) => {
        if (pointerType === 'touch') this.leave();
      });
    this.node.addEventListener('focusin', ({ target }) => {
      if (target instanceof HTMLElement && target.matches(':focus-visible'))
        this.pointer = target.offsetLeft + target.offsetWidth / 2;
    });
    this.node.addEventListener('focusout', () => (this.pointer = null));
  }

  private leave(): void {
    this.pointer = null;
    this.finger = null;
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
    if (planet?.id === visit.base.id) return;
    // The corner keeps the world that was there until the chosen one has come.
    const isFlying = this.fly();
    if (!planet) {
      visit.imagine();
      this.beImagined(visit.base);
    } else void visit.showPlanet(planet);
    if (isFlying) this.send(planet ? place : this.imaginedPlace);
  }

  /** A world comes into being beside the sign that it was called from. */
  private beImagined(planet: Planet): void {
    const { imaginedPlace } = this;
    this.imaginedPlanet = planet;
    // It flies to its corner soon, so it has to be there.
    this.imagined.show(planet, derivePlanet(planet.parameters), HOUR, undefined, true);
    mark(imaginedPlace.key, 'aria-label', planet.name);
    show(imaginedPlace.key, true);
    imaginedPlace.born.jump(0);
    imaginedPlace.born.aim(1);
    // It comes up large, and settles into the row once it has shown itself.
    imaginedPlace.raised.jump(1);
    this.showsNew = SHOWN;
    this.draw(imaginedPlace);
  }

  /** Makes the corner wait. Returns whether anything can fly there. */
  private fly(): boolean {
    this.flight?.end();
    this.flight = null;
    const isFlying = !this.visit.view.calm && cornerGlobe() !== null;
    if (isFlying) holdCorner();
    return isFlying;
  }

  /** Sends a copy of a world to the corner in which the shown planet stands. */
  private send({ picture }: Place): void {
    this.flight = new Flight(
      picture as HTMLCanvasElement,
      cornerGlobe()!,
      this.showsNew,
      this.onArrival,
    );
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
    const { finger } = this;
    // A short touch only chooses. Words that come and go with it would be a flicker.
    if (finger && (finger.rested += seconds) > PATIENCE) this.pointer = finger.x;
    const isThere = this.node.isConnected && !this.node.inert;
    const pointer = isThere ? this.pointer : null;
    let nearest: Place | null = null;
    this.showsNew = Math.max(0, this.showsNew - seconds);
    for (const place of this.places) {
      if (place.key.hidden) continue;
      const away =
        pointer === null
          ? Infinity
          : Math.abs(pointer - place.key.offsetLeft - place.key.offsetWidth / 2) / KEY;
      if (away <= 0.5) nearest = place;
      const isNew = place === this.imaginedPlace && this.showsNew > 0;
      place.raised.aim(isNew ? 1 : smoothstep(0, 1, 1 - away / REACH));
      const moved = [place.raised, place.born].map((one) => one.advance(seconds, 0.004));
      if (moved.includes(true)) this.draw(place);
    }
    if (nearest !== this.said) this.say(nearest);
    this.told.advance(seconds, this.words.node);
  }

  private draw({ key: own, picture, raised, born }: Place): void {
    // The row makes room for a new world while it grows.
    own.classList.toggle('being-born', !born.rests);
    own.style.width = born.rests ? '' : `${KEY * Math.min(1, born.value)}px`;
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
    const { words, told } = this;
    if (!place) {
      words.vanish();
      told.show(null);
      return;
    }
    const planet = place.planet();
    const { name, line } = planet ? { name: planet.name, line: lineOf(planet) } : UNKNOWN;
    told.show(make('div', {}, make('b', { text: name }), make('p', { text: line })));
    words.measure();
    const { left, top, width, height } = place.key.getBoundingClientRect();
    const half = told.node.offsetWidth / 2 + edge.left;
    const at = {
      left: clamp(left + width / 2, half, innerWidth - half),
      top: top + height / 2 - RISE - LARGE / 2 - AWAY,
      x: 0.5,
      y: 1,
    };
    if (words.isOpen) words.glide(at);
    else words.stand(at);
  }
}
