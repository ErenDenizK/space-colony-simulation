/**
 * Edges. Each kind of thing has one small place at an edge of the window, where the hand finds it
 * without looking. The middle belongs to the land.
 *
 * What stands there all the time, and what would be lost without it:
 *
 * - `state.ts`, upper left: the planet, how many people, and the two readings that count now.
 *   Without it nobody knows how the town is doing. It holds the way to the world and to every
 *   reading, so neither needs a key of its own elsewhere.
 * - `years.ts`, lower left: play, three speeds, the year, and the century as one line. Without it
 *   time could not be touched. The line is its own table of contents, so there is no list of years.
 * - `dock.ts`, lower middle: before a landing the worlds and the landing, later the three tools.
 *   Without it a visitor only watches. It is the one place where something can be done, and it also
 *   says what is in the hand, so no mode needs a banner.
 * - `distance.ts`, lower right: the four distances of the eye. Without it nobody would find the window or
 *   the system. The sign of the town is home, so there is no key for home.
 * - `news.ts`, upper right: what has just happened. It goes back into its sign once it is read.
 *
 * What comes when it is called: the thing that was touched (`about.ts`), the past of a reading, all
 * readings (`readings.ts`), a tray of tools, the world (`world.ts`), and the story.
 *
 * Dropped: a bar for the name of the colony (its planet stands for it), a key for home (the town),
 * a clock for the hour (the light on the small planet), a legend for each way of seeing (one line in
 * the tray), and a box for the end (news with three keys).
 */

import '../frost/glass.css';
import './edges.css';
import { PlayFace } from '../play/play-face.ts';
import { atAGlance } from '../play/measures.ts';
import type { Visit } from '../visit.ts';
import { Beside } from './about.ts';
import { Dock, TOOL_SIGNS } from './dock.ts';
import { Distance } from './distance.ts';
import { News } from './news.ts';
import { pointerWith } from './pointer.ts';
import type { Shown } from './reading.ts';
import { Readings } from './readings.ts';
import { EDGE, INSET, Room, isNarrow } from './room.ts';
import { State } from './state.ts';
import { Tip } from './tip.ts';
import { World } from './world.ts';
import { Years } from './years.ts';

/** Readings at a glance, the people among them. A narrow window has room for fewer. */
const GLANCE = 3;
const NARROW_GLANCE = 2;

export class Edges extends PlayFace {
  private readonly room: Room;
  private readonly state: State;
  private readonly readings: Readings;
  private readonly time: Years;
  private readonly dock: Dock;
  private readonly distance: Distance;
  private readonly told: News;
  private readonly world: World;
  private readonly beside: Beside;
  private readonly tip: Tip;
  /** Words that are said once in place of the news, because something went wrong. */
  private failure = '';

  constructor(visit: Visit) {
    super(visit);
    const { classList } = document.documentElement;
    classList.add('with-glass', 'edges');
    if (visit.options.get('glass') === 'off') classList.add('without-glass');
    const { play } = this;
    this.room = new Room(visit.view.calm);
    this.beside = new Beside(this.room, visit, play);
    this.readings = new Readings(this.room, () => this.writeReadings());
    this.world = new World(this.room, visit, {
      facts: this.worldFacts,
      warnings: this.worldWarnings,
      controls: this.worldControls,
      crew: this.crewControls,
    });
    this.state = new State(this.room, this.readings, (key) => this.openWorld(key));
    this.told = new News(this.room, visit, this.story.node, (beat) => this.goToNews(beat));
    this.dock = new Dock(this.room, visit, play);
    this.time = new Years(this.room, visit);
    this.distance = new Distance(this.room, visit, play);
    this.tip = new Tip(this.room);
    addEventListener('resize', () => this.settle());
    // Whoever reaches into the land is done with the small panes of the keys.
    visit.canvas.addEventListener('pointerdown', () => {
      this.dock.closeTray();
      this.state.closeOne();
    });
    addEventListener('keydown', (event) => this.press(event));
    this.settle();
  }

  /** Puts every piece at its edge. Runs again when the window has changed. */
  private settle(): void {
    this.state.settle();
    this.told.settle();
    this.dock.settle();
    this.time.settle();
    this.distance.settle();
    this.world.settle();
    this.touch();
  }

  private openWorld(key: HTMLElement): void {
    // Both would stand in the same place, unless somebody has pulled one of them away.
    if (this.readings.isOpen && !this.readings.isMoved) this.readings.close();
    this.world.toggle(key);
    this.touch();
  }

  // -------------------------------------------------------------------------
  // Writing

  protected update(): void {
    const { visit, play } = this;
    this.dock.update();
    this.time.write(visit.run ? this.years : null, visit.day, this.dock.origin);
    this.distance.update();
    this.told.update(this.news[0], this.failure);
    this.world.update();
    this.updateState();
    this.beside.update();
    pointerWith(visit.canvas, play.tool && TOOL_SIGNS[play.tool]);
  }

  private updateState(): void {
    const { visit, state, readings } = this;
    const { run, day, planet, facts, clock, base } = visit;
    state.showWorld(planet, facts, clock, run ? '' : base.name);
    const impossible = this.issues.find(({ severity }) => severity === 'impossible');
    state.welcomeTo(
      base.summary,
      impossible?.message ?? this.greeting,
      !run && !this.world.isOpen && !this.readings.isOpen,
    );
    const shown = this.shown;
    const glance = new Set(
      atAGlance(
        shown.map(({ now }) => now),
        isNarrow() ? NARROW_GLANCE : GLANCE,
      ),
    );
    state.showReadings(
      shown.filter(({ now }) => glance.has(now)),
      day,
      run !== null,
    );
    if (!readings.isOpen) return;
    if (run) this.writeReadings();
    else readings.close();
  }

  /** Every reading of the shown day, beside the same one in another future. */
  private get shown(): Shown[] {
    const { other, day } = this.visit;
    const then = new Map(
      (other && day > other.question.day ? this.measures(1) : []).map((one) => [one.name, one]),
    );
    return this.measures().map((now) => ({ now, other: then.get(now.name) ?? null }));
  }

  private writeReadings(): void {
    this.readings.write(this.shown, this.numbers, this.visit.day);
  }

  override fail(words: string): void {
    this.failure = words;
    super.fail(words);
  }

  override move(day: number): void {
    this.failure = '';
    super.move(day);
  }

  // -------------------------------------------------------------------------
  // Every picture

  protected place(now: number): void {
    const seconds = this.room.advance(now);
    this.beside.place(seconds);
    this.distance.look();
    this.distance.advance(seconds);
    this.tip.advance(now);
  }

  /** The border between two futures ends over the tools, and words over the system keep off. */
  override drawOver(): void {
    const room = {
      left: EDGE * 2,
      right: innerWidth - EDGE * 2,
      top: INSET + EDGE,
      bottom: innerHeight - INSET - EDGE,
    };
    this.over.draw(room, `${INSET}px`);
  }

  // -------------------------------------------------------------------------
  // The keyboard

  private press(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const { key, target } = event;
    if (key === 'Escape') {
      this.letGoOfOne();
      return;
    }
    if (key === ' ') {
      // On a key that the keyboard has chosen, Space presses it, as everywhere.
      const isOnKey = target instanceof HTMLElement && target.matches('.key:focus-visible, input');
      if (isOnKey) return;
      event.preventDefault();
      if (!event.repeat) this.visit.togglePlay();
    } else if (key === '1' || key === '2' || key === '3') {
      if (this.visit.run) this.time.go(Number(key) - 1);
    } else if (key === 'h' || key === 'H') this.distance.goHome();
  }

  /** Lets go of one thing at a time, the lightest first. */
  private letGoOfOne(): void {
    const { dock, state, play, told, world, readings } = this;
    if (dock.closeTray() || state.closeOne()) return;
    if (play.tool) play.hold(null);
    else if (play.thing) play.letGo();
    else if (told.closeStory() || world.close()) return;
    else if (readings.isOpen) readings.close();
    else if (play.sight) play.see(null);
  }
}
