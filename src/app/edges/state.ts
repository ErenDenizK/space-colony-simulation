/**
 * The upper left corner: the state of the world, as the clock and the charge stand in the corner of
 * a computer. The planet itself comes first, because everything else follows from it. The key of
 * sound stands last, because what is heard is this world as well.
 */

import type { Planet } from '../../core/planet/parameters.ts';
import type { PlanetFacts } from '../../core/planet/physics.ts';
import type { Work } from '../../view/work.ts';
import { make } from '../dom.ts';
import { Globe } from '../frost/globe.ts';
import { icon } from '../frost/icons.ts';
import type { Pane } from '../frost/pane.ts';
import { Detail, type Reach, type Size } from './detail.ts';
import { Flyout } from './flyout.ts';
import { Glance } from './glance.ts';
import { key, mark, say, show } from './parts.ts';
import type { ReadingKey, Shown } from './reading.ts';
import type { Readings } from './readings.ts';
import { type Room, edge, underTop } from './room.ts';

/** Parts of a day after which the light on the small planet is drawn anew. */
const HOURS = 48;
/** Size of the glass with one reading in full. */
const DETAIL: Size = { width: 220, row: 30, small: 0, number: 0 };

export class State {
  readonly pane: Pane;
  /** Opens the world. */
  readonly worldKey: HTMLButtonElement;
  private readonly globe: Globe;
  private readonly name = make('span', { class: 'world-name' });
  /** What the place is like, for whoever has not landed yet. It stands on the sky, without glass. */
  private readonly welcome = make(
    'div',
    { class: 'welcome', attributes: { role: 'status' } },
    make('p'),
    make('p', { class: 'quiet' }),
  );
  private readonly glance: Glance;
  private readonly allKey: HTMLButtonElement;
  private readonly past: Flyout;
  private readonly detail: Detail;
  private readonly all: Readings;
  private readonly makeRoom: () => void;
  /** The reading of which the past is shown. */
  private open: ReadingKey | null = null;
  private globeShows = '';
  private day = 0;

  /** `makeRoom` runs before the past of a reading opens, because the world stands in that place. */
  constructor(
    room: Room,
    work: Work,
    all: Readings,
    reach: Reach,
    openWorld: (key: HTMLElement) => void,
    makeRoom: () => void,
    soundKey: HTMLElement,
  ) {
    this.globe = new Globe(18, work);
    this.all = all;
    this.makeRoom = makeRoom;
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
    // Both move together when a reading needs more room.
    const behind = make('div', { class: 'behind-readings' }, this.allKey, soundKey);
    this.glance = new Glance(
      room,
      behind,
      (own) => this.toggle(own),
      () => this.fit(),
    );
    this.detail = new Detail(room, reach, () => this.fitPast());
    this.past = new Flyout(room, 'below', (box) => {
      const left = Math.max(edge.left, box.left);
      return { left, top: underTop(), x: 0, y: 0 };
    });
    this.past.onClose = () => (this.open = null);
    this.detail.fit(DETAIL);
    const row = make('div', { class: 'bar state' }, this.worldKey, this.glance.node, behind);
    this.pane = room.pane('piece corner');
    this.pane.node.setAttribute('role', 'group');
    this.pane.node.setAttribute('aria-label', 'The state of the world');
    this.pane.fill(row);
    document.body.append(this.welcome);
  }

  settle(): void {
    this.pane.stand({ left: edge.left, top: edge.top, x: 0, y: 0 });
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
    this.day = day;
    this.glance.write(glance);
    show(this.allKey, hasMore);
    this.fit();
    if (!this.open) return;
    if (this.glance.keyOf(this.open.shown.now.name)) this.detail.write(this.open.shown, day, true);
    else this.past.close();
  }

  /** The glass and the keys go to their new places together. */
  private fit(): void {
    this.pane.measure();
    this.glance.settle();
  }

  private fitPast(): void {
    const { detail, past } = this;
    detail.aim(true, true);
    detail.settleDown();
    // The glass wants to know where all of it stands before it opens.
    detail.draw(0, Infinity);
    past.pane.measure();
  }

  private toggle(own: ReadingKey): void {
    if (this.all.isOpen) {
      this.all.choose(own.shown.now.name);
      return;
    }
    if (this.past.isOf(own.node)) {
      this.past.close();
      return;
    }
    this.makeRoom();
    // From one reading to the next, the numbers fade and the line bends.
    this.detail.write(own.shown, this.day, this.past.isOpen);
    this.past.open(own.node, this.detail.node);
    // Only on the page can its words tell how much room they need.
    this.detail.renew();
    this.open = own;
  }

  private toggleAll(own: HTMLElement): void {
    if (this.all.isOpen) {
      this.all.close();
      return;
    }
    const name = this.open?.shown.now.name;
    this.past.close();
    this.all.open(own, name);
  }

  advance(seconds: number): void {
    this.glance.advance(seconds);
    const { height, opacity } = this.past.pane.node.style;
    if (!this.past.isOpen && Number(opacity) < 0.01) return;
    this.detail.advance(seconds);
    this.detail.draw(0, parseFloat(height));
  }

  /** Whether the past of one reading stands open. */
  get isAsked(): boolean {
    return this.past.isOpen;
  }

  /** Closes what stands open here. Returns whether something did. */
  closeOne(): boolean {
    if (!this.past.isOpen) return false;
    this.past.close();
    return true;
  }
}
