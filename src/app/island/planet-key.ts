/** The tiny planet that wears its century as a ring, and the row of worlds to choose from. */

import { YEARS } from '../visit.ts';
import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import type { Planet } from '../../core/planet/parameters.ts';
import { derivePlanet, type PlanetFacts } from '../../core/planet/physics.ts';
import { PRESETS } from '../../core/planet/presets.ts';
import { make, svg } from '../dom.ts';
import { Globe } from '../frost/globe.ts';
import type { Side } from '../frost/globe-eye.ts';
import { givesWay } from '../frost/press.ts';
import { naming } from './keys.ts';
import { expand, mark, press } from './write.ts';

/** Size of the ring, and radius of its line, in pixels. */
const RING = 30;
const RADIUS = 14;
const AROUND = 2 * Math.PI * RADIUS;
/** Seconds in which the ring goes around once while a century is being computed. */
const TURN_SECONDS = 1.6;

export class PlanetKey {
  readonly node: HTMLButtonElement;
  private readonly globe = new Globe(20);
  private readonly lived = svg('circle', {
    cx: RING / 2,
    cy: RING / 2,
    r: RADIUS,
    class: 'lived',
    'stroke-dasharray': `0 ${AROUND.toFixed(1)}`,
    transform: `rotate(-90 ${RING / 2} ${RING / 2})`,
  });

  constructor(act: () => void) {
    const ring = svg('svg', { width: RING, height: RING, class: 'ring', 'aria-hidden': 'true' });
    ring.append(
      svg('circle', { cx: RING / 2, cy: RING / 2, r: RADIUS, class: 'whole' }),
      this.lived,
    );
    this.node = make(
      'button',
      { class: 'planet-key', attributes: { type: 'button' }, on: { click: act } },
      this.globe.node,
      ring as unknown as HTMLElement,
    );
    this.node.dataset['open'] = 'place';
    givesWay(this.node);
  }

  /** `side` is the part of the planet that the picture shows. */
  show(planet: Planet, facts: PlanetFacts, clock: number, side: Side | undefined): void {
    this.globe.show(planet, facts, clock, side);
    naming(this.node, planet.name, 'P');
    mark(this.node, 'aria-label', `${planet.name}: where the eye is`);
  }

  /** Wears the years that have been lived as a ring. */
  wear(day: number, isOpen: boolean): void {
    expand(this.node, isOpen);
    this.draw(Math.min(1, day / (YEARS * DAYS_PER_YEAR)), 0);
  }

  /** Goes around while the page computes a century. */
  spin(now: number): void {
    this.draw(0.22, ((now / 1000 / TURN_SECONDS) % 1) * 360);
  }

  private draw(share: number, turned: number): void {
    const length = share * AROUND;
    mark(this.lived, 'stroke-dasharray', `${length.toFixed(1)} ${AROUND.toFixed(1)}`);
    const turn = `rotate(${(turned - 90).toFixed(0)} ${RING / 2} ${RING / 2})`;
    mark(this.lived, 'transform', turn);
  }
}

/** The worlds that there are, as one row of tiny planets. */
export class Worlds {
  readonly node = make('div', {
    class: 'worlds',
    attributes: { role: 'group', 'aria-label': 'Worlds' },
  });
  private readonly keys = new Map<string, HTMLButtonElement>();
  private drawn: Planet | null = null;
  private readonly drawnByLot = new Globe(20);
  private readonly lot: HTMLButtonElement;

  constructor(choose: (planet: Planet) => void) {
    const keyOf = (name: string, globe: Globe, act: () => void): HTMLButtonElement => {
      const node = make(
        'button',
        { class: 'world', attributes: { type: 'button', 'aria-label': name }, on: { click: act } },
        globe.node,
      );
      naming(node, name);
      givesWay(node);
      return node;
    };
    for (const planet of PRESETS) {
      const globe = new Globe(20);
      globe.show(planet, derivePlanet(planet.parameters), MORNING);
      this.keys.set(
        planet.id,
        keyOf(planet.name, globe, () => choose(planet)),
      );
    }
    this.lot = keyOf('', this.drawnByLot, () => this.drawn && choose(this.drawn));
    this.lot.hidden = true;
    this.node.append(...this.keys.values(), this.lot);
  }

  /** Marks the world that is shown. One that was drawn by lot joins the row. */
  show(planet: Planet): void {
    if (!this.keys.has(planet.id) && this.drawn !== planet) {
      this.drawn = planet;
      this.drawnByLot.show(planet, derivePlanet(planet.parameters), MORNING);
      naming(this.lot, planet.name);
      mark(this.lot, 'aria-label', planet.name);
      this.lot.hidden = false;
    }
    for (const [id, node] of this.keys) press(node, id === planet.id);
    press(this.lot, !this.keys.has(planet.id));
  }

  /** Where the chosen one stands, in pixels from the left edge of the row. */
  get chosenAt(): number {
    return this.node.querySelector<HTMLElement>('[aria-pressed="true"]')?.offsetLeft ?? 0;
  }
}

/** The hour at which a small world shows its light side and its dark one. */
const MORNING = 0.4;
