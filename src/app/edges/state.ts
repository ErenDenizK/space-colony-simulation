/**
 * The upper left corner: the state of the world, as the clock and the charge stand in the corner of
 * a computer. The planet itself comes first, because everything else follows from it.
 */

import type { Planet } from '../../core/planet/parameters.ts';
import type { PlanetFacts } from '../../core/planet/physics.ts';
import { make } from '../dom.ts';
import { Globe } from '../frost/globe.ts';
import { icon } from '../frost/icons.ts';
import type { Pane } from '../frost/pane.ts';
import type { MeasureName } from '../play/measures.ts';
import { Flyout } from './flyout.ts';
import { key, mark, say, show } from './parts.ts';
import { ReadingKey, ReadingPast, type Shown } from './reading.ts';
import type { Readings } from './readings.ts';
import { EDGE, underTop, type Room } from './room.ts';

/** Parts of a day after which the light on the small planet is drawn anew. */
const HOURS = 48;

export class State {
  readonly pane: Pane;
  /** Opens the world. */
  readonly worldKey: HTMLButtonElement;
  private readonly globe = new Globe(18);
  private readonly name = make('span', { class: 'world-name' });
  /** What the place is like, for whoever has not landed yet. It stands on the sky, without glass. */
  private readonly welcome = make(
    'div',
    { class: 'welcome', attributes: { role: 'status' } },
    make('p'),
    make('p', { class: 'quiet' }),
  );
  private readonly place = make('div', { class: 'reading-keys' });
  private readonly keys = new Map<MeasureName, ReadingKey>();
  private readonly allKey: HTMLButtonElement;
  private readonly past: Flyout;
  private pastWords = new ReadingPast();
  private readonly all: Readings;
  /** The reading of which the past is shown. */
  private open: ReadingKey | null = null;
  private globeShows = '';
  private day = 0;

  constructor(room: Room, all: Readings, openWorld: (key: HTMLElement) => void) {
    this.all = all;
    this.worldKey = key({
      class: 'world-key',
      sign: this.globe.node,
      name: 'This world',
      data: { open: 'world' },
      act: openWorld,
    });
    this.worldKey.append(this.name, icon('world', 14));
    this.allKey = key({
      sign: 'readings',
      name: 'All readings',
      data: { open: 'readings' },
      act: (own) => this.toggleAll(own),
    });
    this.past = new Flyout(room, 'below', (box) => {
      const left = Math.max(EDGE, box.left);
      return { left, top: underTop(), x: 0, y: 0 };
    });
    this.past.onClose = () => (this.open = null);
    const row = make('div', { class: 'bar state' }, this.worldKey, this.place, this.allKey);
    this.pane = room.pane('piece');
    this.pane.node.setAttribute('role', 'group');
    this.pane.node.setAttribute('aria-label', 'The state of the world');
    this.pane.fill(row);
    document.body.append(this.welcome);
  }

  settle(): void {
    this.pane.stand({ left: EDGE, top: EDGE, x: 0, y: 0 });
    this.past.settle();
    this.all.settle();
  }

  /** The planet, the hour at which it is seen, and its name while nothing else tells of it. */
  showWorld(planet: Planet, facts: PlanetFacts, clock: number, name: string): void {
    const shows = `${planet.id} ${JSON.stringify(planet.parameters)} ${Math.round(clock * HOURS)}`;
    if (shows !== this.globeShows) {
      this.globeShows = shows;
      this.globe.show(planet, facts, clock);
    }
    say(this.name, name);
    show(this.name, name !== '');
    mark(this.worldKey, 'data-tip', name ? 'Change this world' : planet.name);
    mark(this.worldKey, 'aria-label', name ? `${name}. Change this world` : planet.name);
  }

  /** Tells somebody new where they are and what can be done, or falls silent. */
  welcomeTo(place: string, words: string, isShown: boolean): void {
    const [first, second] = this.welcome.children;
    if (isShown) {
      say(first!, place);
      say(second!, words);
    }
    this.welcome.classList.toggle('on', isShown);
  }

  /** The few readings that count now, and the past of the one that somebody has touched. */
  showReadings(glance: readonly Shown[], day: number, hasMore: boolean): void {
    const names = new Set(glance.map(({ now }) => now.name));
    for (const [name, one] of this.keys) {
      if (names.has(name)) continue;
      if (one === this.open) this.past.close();
      one.node.remove();
      this.keys.delete(name);
    }
    glance.forEach((shown, i) => {
      let one = this.keys.get(shown.now.name);
      if (one) one.write(shown);
      else {
        one = new ReadingKey(shown, (own) => this.toggle(own));
        this.keys.set(shown.now.name, one);
      }
      if (this.place.children[i] !== one.node)
        this.place.insertBefore(one.node, this.place.children[i] ?? null);
    });
    show(this.place, glance.length > 0);
    show(this.allKey, hasMore);
    this.pane.measure();
    if (this.open) this.pastWords.write(this.open.shown, day);
    this.day = day;
  }

  private toggle(own: ReadingKey): void {
    if (this.past.isOf(own.node)) {
      this.past.close();
      return;
    }
    this.open = own;
    // Each reading has a page of its own, so that one fades into the other.
    this.pastWords = new ReadingPast();
    this.pastWords.write(own.shown, this.day);
    this.past.open(own.node, this.pastWords.node);
  }

  private toggleAll(own: HTMLElement): void {
    if (this.all.isOpen) this.all.close();
    else {
      this.past.close();
      this.all.open(own);
    }
  }

  /** Closes what stands open here. Returns whether something did. */
  closeOne(): boolean {
    if (!this.past.isOpen) return false;
    this.past.close();
    return true;
  }
}
