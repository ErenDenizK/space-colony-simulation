/** The worlds that somebody can choose from, each as itself, and one that nobody has seen yet. */

import { derivePlanet } from '../../core/planet/physics.ts';
import { PRESETS } from '../../core/planet/presets.ts';
import { make } from '../dom.ts';
import { Globe } from '../frost/globe.ts';
import type { Visit } from '../visit.ts';
import { key, mark } from './parts.ts';

/** The hour at which the small planets are drawn: most of them in the light. */
const HOUR = 0.38;

export class WorldRow {
  readonly node = make('div', {
    class: 'worlds',
    attributes: { role: 'group', 'aria-label': 'Worlds' },
  });
  private readonly visit: Visit;
  private readonly keys = new Map<string, HTMLButtonElement>();
  private readonly unknown: HTMLButtonElement;

  constructor(visit: Visit) {
    this.visit = visit;
    for (const planet of PRESETS) {
      const globe = new Globe(18);
      globe.show(planet, derivePlanet(planet.parameters), HOUR);
      const own = key({
        class: 'globe-key',
        sign: globe.node,
        name: planet.name,
        act: () => {
          if (visit.base.id !== planet.id) void visit.showPlanet(planet);
        },
      });
      this.keys.set(planet.id, own);
      this.node.append(own);
    }
    this.unknown = key({
      class: 'globe-key',
      sign: 'unknown',
      name: 'A world that nobody has seen',
      act: () => visit.imagine(),
    });
    this.node.append(this.unknown);
  }

  /** Marks the world that is shown. */
  update(): void {
    const { id } = this.visit.base;
    const isKnown = this.keys.has(id);
    for (const [name, own] of this.keys) mark(own, 'aria-pressed', String(name === id));
    mark(this.unknown, 'aria-pressed', String(!isKnown));
  }
}
