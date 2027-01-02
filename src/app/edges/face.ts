/**
 * Edges. Each kind of thing has one small place at an edge of the window, where the hand finds it
 * without looking. The middle belongs to the land.
 *
 * What stands there all the time, what would be lost without it, and what it has taken in:
 *
 * - `state.ts`, upper left: the planet, how many people, and the two readings that count now.
 *   Without it nobody knows how the town is doing. The name, the hour, and the world went into the
 *   small planet, and all readings into the key beside them. Sound is turned on here: `sound.ts`.
 * - `years.ts`, lower left: play, three speeds, the film, the year, and the century as one line.
 *   Without it nobody could touch time. The chart of the people and the list of moments went into
 *   the line, which unfolds under a hand into one light for everybody who ever lived here.
 * - `dock.ts`, lower middle: before a landing the worlds and the landing, later three tools.
 *   Without it a visitor only watches. Every mode says here what it is and how to leave it.
 * - `distance.ts`, lower right: how far away the eye is. Without it nobody would find the window or
 *   the system. The way home went into the sign of the town. A needle joins it once somebody has
 *   turned the eye, and `first-steps.ts` tells a first visitor that the eye is theirs.
 * - `outside.ts`, in the system only: why a day is as long as it is, and the orbit to pull at.
 * - `news.ts`, upper right: what has just happened. Without it a death would be a smaller number
 *   and nothing else. Once it is read, only the sign of the story is left.
 *
 * What comes when it is called, and goes when it is done:
 *
 * - `about.ts`: the thing that was touched, beside the thing. It is the reason to touch anything.
 *   Under the mouse it is a name, and the click lets that name grow into the card. One card leads
 *   from a house to its people, to their children, to a stone, and back. While its thing is not in
 *   the picture, only an arrow is left of it at the edge.
 * - `trays.ts`: what each of the three tools can do. `in-hand.ts`: what is in use.
 * - `detail.ts`: one reading in full, with its past and why it is so. `readings.ts`: all of them.
 * - `places.ts`: where the ship may come down, behind a switch that is off.
 * - `world.ts`: the values of the world, other worlds, and other luck.
 * - The story, out of its sign.
 * - `tip.ts`: the name of a key, so that no key needs words.
 *
 * Whoever only watches gets the land alone: `quiet.ts`. The film goes further: no glass is left,
 * and the line of the years grows over the whole width: `film.ts`.
 *
 * Dropped as too weak: a bar with the name of the colony, a key for home, a clock for the hour, a
 * legend for each way of seeing, a panel for the end, and a table of facts beside each thing.
 */

import '../frost/glass.css';
// Each piece has its style beside its name. They stand in the order in which they count.
import './css/base.css';
import './css/state.css';
import './css/years.css';
import './css/dock.css';
import './css/distance.css';
import './css/news.css';
import './css/last-lamp.css';
import './css/opened.css';
import './css/trays.css';
import './css/about.css';
import './css/marks.css';
import './css/readings.css';
import './css/world.css';
import './css/story.css';
import './css/over.css';
import './css/outside.css';
import './css/film.css';
import './css/places.css';
import { PlayFace } from '../play/play-face.ts';
import { atAGlance, measuresOn } from '../play/measures.ts';
import { INVITATION, type Visit } from '../visit.ts';
import { Beside } from './about.ts';
import type { Reach } from './detail.ts';
import { Dock } from './dock.ts';
import { Distance } from './distance.ts';
import { isCornerHeld } from './flight.ts';
import { thingsOf } from './leads.ts';
import { bringDusk } from './last-lamp.ts';
import { Marks } from './marks.ts';
import { Places, mayChoosePlaces } from './places.ts';
import { Outside } from './outside.ts';
import { News } from './news.ts';
import { pointerWith } from './pointer.ts';
import { Pointing } from './pointing.ts';
import { Quiet } from './quiet.ts';
import { shownOf, type Shown } from './reading.ts';
import { Readings } from './readings.ts';
import { rehearse } from './rehearsal.ts';
import {
  HAS_FINGERS,
  Room,
  aboveBottom,
  edge,
  inset,
  isLying,
  isNarrow,
  isSlim,
  isStacked,
  measureEdges,
} from './room.ts';
import { Seeking } from './seeking.ts';
import { State } from './state.ts';
import { SoundKey } from './sound.ts';
import { Tip } from './tip.ts';
import { TOOL_SIGNS } from './trays.ts';
import { World } from './world.ts';
import { Years } from './years.ts';

/** What stands in place of the invitation once a colony has been lived, and left or changed. */
const BEFORE = 'The colony before this:';
/** The invitation in words that are read before anybody has decided to read. */
const IN_SHORT = 'Settle here and watch 100 years pass. Nobody knows how they end.';

/** Readings at a glance, the people among them. A narrow window has room for fewer. */
const GLANCE = 3;
const NARROW_GLANCE = 2;

export class Edges extends PlayFace {
  private readonly room: Room;
  private readonly state: State;
  private readonly readings: Readings;
  private readonly time: Years;
  private readonly dock: Dock;
  /** Where the ship may come down. Null as long as its switch is off. */
  private readonly places: Places | null;
  private readonly distance: Distance;
  private readonly outside: Outside;
  private readonly told: News;
  private readonly world: World;
  private readonly beside: Beside;
  private readonly tip: Tip;
  private readonly pointing: Pointing;
  private readonly seeking: Seeking;
  private readonly quiet = new Quiet();
  private readonly sound: SoundKey;
  /** Words that are said once in place of the news, because something went wrong. */
  private failure = '';
  /** Whether the story lay open in the last picture. */
  private wasStory = false;
  /** Whether the window was that of a phone on its side. */
  private wasLying = isLying();
  /** Whether a colony lived in the last picture. */
  private wasLived = false;

  constructor(visit: Visit) {
    super(visit);
    const { classList } = document.documentElement;
    classList.add('with-glass', 'edges');
    classList.toggle('fingers', HAS_FINGERS);
    if (visit.options.get('glass') === 'off') classList.add('without-glass');
    const { play } = this;
    this.room = new Room(visit.view.calm);
    this.outside = new Outside(this.room, visit, play, this.over);
    const marks = new Marks();
    this.tip = new Tip(this.room);
    this.beside = new Beside(this.room, visit, play, marks);
    const reach: Reach = {
      goTo: (day) => visit.pullTo(day),
      on: (name, day, future) => {
        const run = future === 1 ? visit.other : visit.run;
        if (!run) return null;
        return measuresOn(run.state, visit.facts, day).find((one) => one.name === name) ?? null;
      },
      thingsOf: ({ now }) => (visit.run ? thingsOf(now.name, visit.run.state, visit.day) : []),
      choose: (thing) => play.choose(thing),
    };
    this.readings = new Readings(this.room, reach, () => {
      this.world.close();
      this.writeReadings();
    });
    this.world = new World(this.room, visit, () => this.touch());
    this.sound = new SoundKey(() => visit.view.heard());
    this.state = new State(
      this.room,
      visit.view.work,
      this.readings,
      reach,
      (key) => this.openWorld(key),
      () => this.world.close(),
      this.sound.node,
    );
    this.told = new News(this.room, visit, this.story, {
      goTo: (beat) => this.goToNews(beat),
      goToMoment: (moment) => this.goToMoment(moment),
      recall: () => this.time.film.recall(),
      goToThing: (thing) => this.seeking.goTo(thing),
      goToLamp: ({ day, who, house }) => {
        // On the last day itself, nobody is there any more.
        visit.jumpTo(day - 1);
        play.choose(
          house === null
            ? { kind: 'person', person: who.id }
            : { kind: 'structure', structure: house },
        );
        play.goThere();
        bringDusk(visit);
      },
      goToStop: (stop) => this.goToNews(stop),
    });
    this.dock = new Dock(this.room, visit, play, () => this.touch());
    this.places = mayChoosePlaces(visit) ? new Places(this.room, visit) : null;
    this.time = new Years(this.room, visit, play, () => this.dock.left);
    this.distance = new Distance(this.room, visit, play);
    this.seeking = new Seeking(play);
    this.pointing = new Pointing(visit, play, marks, this.beside);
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
    measureEdges();
    this.keepOne();
    document.documentElement.classList.toggle('stacked', isStacked());
    this.state.settle();
    this.told.settle();
    this.dock.settle();
    this.places?.settle();
    this.time.settle();
    this.distance.settle();
    this.outside.settle();
    this.world.settle();
    this.touch();
  }

  /** A phone that is turned while several things lie open keeps one, or they would lie on each other. */
  private keepOne(): void {
    const isTurned = this.wasLying !== isLying();
    this.wasLying = isLying();
    const { dock, state, world, readings, told } = this;
    // They stand beside other pieces in each of the two, and come back with one touch.
    if (isTurned && readings.isOpen) readings.close();
    if (!isNarrow() && !isLying()) return;
    const ways = [
      () => dock.closeTray(),
      () => state.closeOne(),
      () => world.close(),
      () => told.closeFind() || told.closeStory(),
      () => (readings.isOpen ? (readings.close(), true) : false),
    ];
    const open = (): number => this.room.asked + Number(readings.isOpen) + Number(told.isOpen);
    for (const close of ways) if (open() > 1) close();
  }

  /**
   * One reading opens where the values of the world stand. And a narrow window has room for the
   * story, or the search, or for what another key has called, but not for two of them. Whatever was called last stays.
   */
  private makeRoom(): void {
    const { room, told, readings, world, state, dock, wasStory } = this;
    // The world lets go of an open reading by itself, so here the reading came later.
    if (state.isAsked && world.isOpen) world.close();
    this.wasStory = told.isOpen;
    told.hush((isNarrow() || isLying()) && (state.isAsked || world.isOpen || readings.isOpen));
    if (!isNarrow() || !told.isOpen || !(room.isAsked || readings.isOpen)) return;
    if (wasStory) {
      this.wasStory = !(told.closeFind() || told.closeStory());
      return;
    }
    dock.closeTray();
    state.closeOne();
    world.close();
    readings.close();
  }

  private openWorld(key: HTMLElement): void {
    // Both would stand in the same place, unless somebody has pulled one of them away.
    if (this.readings.isOpen && !this.readings.isMoved) this.readings.close();
    this.state.closeOne();
    this.world.toggle(key);
    if (this.world.isOpen) this.touch();
  }

  // -------------------------------------------------------------------------
  // Writing

  protected update(): void {
    const { visit, play } = this;
    // Whoever has settled wants to see the land, and not the values that led there.
    const isLived = visit.run !== null;
    if (isLived && !this.wasLived) this.world.close();
    this.wasLived = isLived;
    this.dock.update();
    this.places?.update();
    this.time.write(visit.run ? this.years : null, visit.day, this.dock.origin);
    this.distance.update();
    this.told.update(this.news[0], this.failure);
    this.world.update();
    this.updateState();
    this.beside.update();
    pointerWith(visit.canvas, play.tool && TOOL_SIGNS[play.tool]);
  }

  private updateState(): void {
    if (isCornerHeld()) return;
    const { visit, state, readings } = this;
    const { run, day, planet, facts, clock, base, shared } = visit;
    state.showWorld(planet, facts, clock, run ? '' : base.name);
    const impossible = this.issues.find(({ severity }) => severity === 'impossible');
    state.welcomeTo(
      visit.worldLine,
      shared
        ? this.failure || [shared.greeting.opening, ...shared.greeting.lines].join(' ')
        : (impossible?.message ?? this.invitation),
      !run && !this.world.isOpen && !this.readings.isOpen,
    );
    const shown = this.shown;
    const glance = new Set(
      atAGlance(
        shown.map(({ now }) => now),
        isSlim() ? NARROW_GLANCE : GLANCE,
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

  /** How the last colony went, as long as somebody can still go back to it, or what can be done. */
  private get invitation(): string {
    const { earlier } = this.visit;
    if (earlier) return `${BEFORE} ${earlier.report.headline}`;
    return this.greeting === INVITATION ? IN_SHORT : this.greeting;
  }

  /** Every reading of the shown day, beside the same one in another future. */
  private get shown(): Shown[] {
    const { other, day } = this.visit;
    const then = new Map(
      (other && day > other.question.day ? this.measures(1) : []).map((one) => [one.name, one]),
    );
    return this.measures().map((now) => shownOf(now, then.get(now.name) ?? null));
  }

  private writeReadings(): void {
    this.readings.write(this.shown, this.visit.day);
  }

  readonly rehearse = rehearse;

  /** One planet leaves faster and faster, and the next one comes to rest, so space is hardly empty. */
  slideShare(passed: number, isLeaving: boolean): number {
    return isLeaving ? passed * passed : 1 - (1 - passed) ** 2;
  }

  /** The panel of the world has instruments of its own. */
  override showControls(): void {
    this.touch();
  }

  override showColonyControls(): void {
    this.touch();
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
    const seconds = this.room.secondsTo(now);
    this.makeRoom();
    // It reads sizes, and the room writes them. In this order nothing is laid out twice.
    this.beside.place(seconds);
    this.distance.advance(now, seconds);
    this.outside.advance(seconds);
    this.time.advance(now, seconds);
    this.dock.advance(seconds);
    this.places?.advance();
    this.world.advance(seconds);
    this.told.advance(seconds);
    this.room.advance(seconds);
    // Their words come once the glass of this very picture has room for them.
    this.state.advance(seconds);
    this.readings.advance(seconds);
    this.pointing.advance(now);
    this.seeking.advance(seconds);
    this.tip.advance(now);
    this.sound.advance();
    const { visit, play } = this;
    this.quiet.advance(now, visit.playing && !play.tool && !play.thing);
  }

  /** The border between two futures ends over the tools, and words over the system keep off. */
  override drawOver(): void {
    const room = {
      left: edge.left * 2,
      right: innerWidth - edge.right * 2,
      top: inset.top() + edge.top,
      // In a narrow window the tools stand in a row of their own, over the line of the years.
      bottom: innerHeight - aboveBottom() - edge.bottom,
    };
    this.over.chart.hush(this.visit.playing);
    this.over.draw(room, `${inset.bottom()}px`);
  }

  // -------------------------------------------------------------------------
  // The keyboard

  private press(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const { key, target } = event;
    // Whoever writes a name means its letters, and only Escape leads out.
    const isWriting = target instanceof HTMLInputElement && target.type === 'search';
    if (isWriting && key !== 'Escape') return;
    if (key === 'Escape') {
      if (!this.time.film.leave()) this.letGoOfOne();
      return;
    }
    if (key === ' ') {
      // On a key or a name that the keyboard has chosen, Space presses it, as everywhere.
      const isOnKey =
        target instanceof HTMLElement && target.matches('button:focus-visible, input');
      if (isOnKey) return;
      event.preventDefault();
      if (!event.repeat) this.visit.togglePlay();
    } else if (key === '1' || key === '2' || key === '3') {
      if (this.visit.run) this.time.go(Number(key) - 1);
    } else if (key === 'm' || key === 'M') {
      if (!event.repeat) this.sound.toggle();
    } else if (key === 'c' || key === 'C') this.time.film.toggle();
    else if (key === 'h' || key === 'H') this.distance.goHome();
    else if (key === 'n' || key === 'N') this.distance.turnNorth();
    else if (key === '/' && !this.time.film.isOn) {
      // The sign itself does not belong to the name.
      event.preventDefault();
      this.told.toggleFind();
    }
  }

  /** Lets go of one thing at a time, the lightest first. */
  private letGoOfOne(): void {
    const { dock, state, play, told, world, readings } = this;
    if (told.closeFind() || dock.closeTray() || state.closeOne() || this.places?.leave()) return;
    if (play.tool) play.hold(null);
    else if (play.thing) play.letGo();
    else if (told.closeStory() || world.close()) return;
    else if (readings.isOpen) readings.close();
    else if (told.closeAccount()) return;
    else if (play.sight) play.see(null);
    else this.distance.leave();
  }
}
