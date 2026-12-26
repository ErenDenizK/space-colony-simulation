/**
 * The row at the bottom of the island: which pieces stand there, and what they say. Every state of
 * the page is put together from the same pieces, and as many of them as possible stay in their
 * places from one state to the next.
 */

import { make } from '../dom.ts';
import { yearOf } from '../entries.ts';
import { icon, type IconName } from '../frost/icons.ts';
import { givesWay } from '../frost/press.ts';
import { atAGlance, type Measure, type MeasureName } from '../play/measures.ts';
import type { Play } from '../play/play.ts';
import { DEED_TOOLS } from '../play/tools.ts';
import { populationOn, type TimelineContent } from '../timeline.ts';
import type { Visit } from '../visit.ts';
import { PART_OF, type Idea, type Part } from './idea.ts';
import { key, naming } from './keys.ts';
import { PlanetKey, Worlds } from './planet-key.ts';
import { BOARD, Reading } from './readings.ts';
import { DEED_SIGNS } from './tools.ts';
import { Piece, ROOM, type Slot, type Vessel } from './vessel.ts';
import { expand, press, say } from './write.ts';
import { Pace, PlayKey, type Years } from './years.ts';

/** How strong a part of the row is while something else is open. */
const BACK = 0.62;
/** Room between two groups of the row, before a level that parts them, and between two keys. */
const APART = 14;
const TO_LEVEL = 11;
const BESIDE = 2;
/** Alarm from which on a reading stays while the island is asleep. */
const WORRYING = 0.35;
/** Least length of the century, in pixels. */
const LEAST_LINE = 150;
/** Size of the sign on the key of the hand, in pixels. */
const SIGN = 17;

/** What the row needs from the page. */
export interface Doings {
  toggle(idea: Idea): void;
  look(reading: Reading): void;
  togglePlay(): void;
  setSpeed(speed: number): void;
  putBack(): void;
  goHome(): void;
}

/** Everything that decides what stands in the row. */
export interface State {
  readonly idea: Idea | null;
  /** The reading that is looked at more closely. */
  readonly closer: MeasureName;
  readonly isAsleep: boolean;
  readonly measures: readonly Measure[];
  readonly years: TimelineContent | null;
  /** Width of what stays open over the row, in pixels, or 0. */
  readonly above: number;
}

type Name =
  | ('home' | 'planet' | 'year' | 'play' | 'line' | 'pace')
  | ('eyes' | 'hands' | 'asks' | 'tale' | 'held' | 'doing')
  | ('worlds' | 'luck' | 'system' | 'values' | 'main')
  | ('was' | 'now' | 'liveOn' | 'leave');

/** A number over its name, like a reading, but only to be read. */
class Cell {
  readonly value = make('b', { class: 'value' });
  readonly label = make('span', { class: 'label' });
  readonly node = make('div', { class: 'cell' }, this.value, this.label);

  show(value: string, label: string): void {
    say(this.value, value);
    say(this.label, label);
  }
}

export class Row {
  private readonly visit: Visit;
  private readonly play: Play;
  private readonly vessel: Vessel;
  private readonly doings: Doings;
  private readonly line: Years;
  private readonly planetKey: PlanetKey;
  private readonly yearCell = new Cell();
  private readonly playKey: PlayKey;
  private readonly pace: Pace;
  private readonly held = new Cell();
  private readonly was = new Cell();
  private readonly now = new Cell();
  private readonly doing = make('p', { class: 'doing', attributes: { role: 'status' } });
  private readonly worlds: Worlds;
  /** The one main action before anybody lives here. */
  private readonly main = make('button', {
    class: 'key main',
    attributes: { type: 'button' },
    on: { click: () => this.visit.act() },
  });
  private readonly nodes: Record<Name, HTMLElement>;
  private readonly pieces: Record<Name, Piece>;
  private readonly readings = new Map<MeasureName, { reading: Reading; piece: Piece }>();

  constructor(visit: Visit, play: Play, vessel: Vessel, line: Years, doings: Doings) {
    this.visit = visit;
    this.play = play;
    this.vessel = vessel;
    this.doings = doings;
    this.line = line;
    this.planetKey = new PlanetKey(() => doings.toggle('place'));
    this.playKey = new PlayKey(() => doings.togglePlay());
    this.pace = new Pace((speed) => doings.setSpeed(speed));
    this.worlds = new Worlds((planet) => void visit.showPlanet(planet));
    this.nodes = this.makeNodes();
    // The keyboard walks through them in this order.
    this.pieces = Object.fromEntries(
      Object.entries(this.nodes).map(([name, node]) => {
        const piece = new Piece(node);
        vessel.adopt(piece);
        return [name, piece];
      }),
    ) as Record<Name, Piece>;
  }

  private makeNodes(): Record<Name, HTMLElement> {
    const { visit, play, doings } = this;
    const opens = (idea: Idea) => () => doings.toggle(idea);
    const year = make(
      'button',
      { class: 'year', attributes: { type: 'button' }, on: { click: opens('time') } },
      this.yearCell.node,
    );
    year.dataset['open'] = 'time';
    naming(year, 'Go to another year', 'Y');
    givesWay(year);
    givesWay(this.main);
    const out = (): void => play.eye.goTo(play.eye.scale === 'system' ? 'planet' : 'system');
    const liveOn = (): void => visit.offers.find(({ name }) => name === 'live on')?.act();
    return {
      home: key({ name: 'Home', letter: 'H', sign: 'home', act: () => doings.goHome() }),
      planet: this.planetKey.node,
      year,
      play: this.playKey.node,
      line: this.line.node,
      pace: this.pace.node,
      held: this.held.node,
      was: this.was.node,
      now: this.now.node,
      doing: this.doing,
      eyes: key({
        ...{ name: 'See with other eyes', letter: 'E', sign: 'eyes', open: 'eyes' },
        act: opens('eyes'),
      }),
      hands: key({
        ...{ name: 'Step in', letter: 'S', sign: 'hands', open: 'hands' },
        act: () => (play.tool ? doings.putBack() : doings.toggle('hands')),
      }),
      asks: key({
        ...{ name: 'What if', letter: 'C', sign: 'compare', open: 'compare' },
        act: opens('asks'),
      }),
      tale: key({
        ...{ name: 'What happened, and find', letter: 'N', sign: 'story', open: 'story' },
        act: opens('tale'),
      }),
      liveOn: key({
        ...{ name: 'Live on with this', words: 'Live on with this', look: 'main' },
        act: liveOn,
      }),
      leave: key({ name: 'Leave it as it was', sign: 'close', act: () => visit.letGo() }),
      worlds: this.worlds.node,
      luck: key({ name: 'A new world, drawn by lot', sign: 'luck', act: () => visit.imagine() }),
      system: key({ name: 'See the system', sign: 'system', act: out }),
      values: key({
        ...{ name: 'Change this world', letter: 'W', sign: 'values', open: 'world' },
        act: opens('values'),
      }),
      main: this.main,
    };
  }

  /** A reading in the row. Each gets its own piece as soon as it is needed. */
  private readingOf(name: MeasureName): { reading: Reading; piece: Piece } {
    const known = this.readings.get(name);
    if (known) return known;
    const reading = new Reading((one) => this.doings.look(one));
    const next = { reading, piece: new Piece(reading.node) };
    this.vessel.adopt(next.piece, this.pieces.eyes);
    this.readings.set(name, next);
    return next;
  }

  /** The middle of the piece that an idea opens out of, in pixels from the middle of the window. */
  middleOf(idea: Idea, closer: MeasureName): number {
    const { pieces } = this;
    switch (idea) {
      case 'time':
        return pieces.year.middle;
      case 'reading':
        return this.readingOf(closer).piece.middle;
      case 'board':
        return this.readingOf('people').piece.middle;
      case 'place':
        return pieces.planet.middle;
      case 'values':
        return (this.visit.run ? pieces.planet : pieces.values).middle;
      default:
        return pieces[idea].middle;
    }
  }

  /** Names what lies under the held tool, or nothing. */
  aimAt(target: string | null): void {
    say(this.held.label, target ?? 'Choose a machine');
  }

  /** Lets the ring go around as long as the page computes a century. */
  spin(now: number): void {
    this.planetKey.spin(now);
  }

  // -------------------------------------------------------------------------
  // What the pieces say

  show({ idea }: State): void {
    const { visit, play, nodes } = this;
    const { planet, facts, clock, day, run, other } = visit;
    this.planetKey.show(planet, facts, clock, visit.view.sideOf(planet));
    this.planetKey.wear(day, idea === 'place');
    this.yearCell.show(String(yearOf(day)), 'Year');
    expand(nodes.year, idea === 'time');
    this.playKey.show(visit.playing);
    this.pace.show(visit.speed);
    for (const name of ['eyes', 'hands', 'asks', 'tale', 'values'] as const)
      expand(nodes[name], idea === name);
    nodes.eyes.classList.toggle('lit', play.sight !== null);
    nodes.asks.classList.toggle('lit', other !== null);
    this.showHand();
    say(this.doing, visit.mainWords);
    if (other) {
      this.was.show(populationOn(run!.state, day).toLocaleString('en-US'), 'As it was');
      const there = populationOn(other.state, day).toLocaleString('en-US');
      this.now.show(there, other.question.label);
    }
    if (!run) this.showBeginning();
  }

  /** What can be done as long as nobody lives here. */
  private showBeginning(): void {
    const { visit, play } = this;
    const { main } = this;
    const { system } = this.nodes;
    this.worlds.show(visit.base);
    say(main, visit.mainWords);
    if (main.disabled === visit.isMainReady) main.disabled = !visit.isMainReady;
    const isOut = play.eye.scale === 'system';
    press(system, isOut);
    naming(system, isOut ? 'Back to the planet' : 'See the system');
  }

  /** The key of the hand becomes the tool that is in it. */
  private showHand(): void {
    const { hands } = this.nodes;
    const tool = DEED_TOOLS.find(({ name }) => name === this.play.tool);
    const sign: IconName = tool ? DEED_SIGNS[tool.name] : 'hands';
    hands.classList.toggle('lit', tool !== undefined);
    naming(hands, tool ? 'Put it back' : 'Step in', tool ? 'Esc' : 'S');
    if (tool) say(this.held.value, tool.words);
    if (hands.dataset['sign'] === sign) return;
    hands.dataset['sign'] = sign;
    hands.replaceChildren(icon(sign, SIGN));
    this.aimAt(null);
  }

  // -------------------------------------------------------------------------
  // Which of them stand there

  /** Everything that stands in the row now, from left to right. */
  slots(state: State): Slot[] {
    const { visit, pieces, play } = this;
    const { run, other } = visit;
    if (visit.running)
      return [
        { piece: pieces.planet, from: pieces.worlds.x.goal + this.worlds.chosenAt - 1 },
        ...(run ? [{ piece: pieces.year, gap: 6 }] : []),
        { piece: pieces.doing, gap: 12 },
      ];
    if (!run)
      return [
        { piece: pieces.worlds, gap: 1 },
        { piece: pieces.luck, gap: 4 },
        { piece: pieces.system, gap: 8, isSpare: true },
        { piece: pieces.values, gap: BESIDE },
        { piece: pieces.main, gap: 8 },
      ];
    if (state.idea === 'time') return this.century(state);
    if (other)
      return [
        ...this.time(state),
        { piece: pieces.was, gap: 8 },
        { piece: pieces.now, gap: APART },
        { piece: pieces.asks, gap: APART },
        { piece: pieces.tale, gap: BESIDE },
        { piece: pieces.liveOn, gap: 10 },
        { piece: pieces.leave, gap: 4 },
      ];
    return play.tool ? this.tool(state) : this.usual(state);
  }

  /**
   * The row as it is most of the time. It is at least as wide as what opens over it, so that no key
   * moves when something opens, and the tools stand at its end in every colony.
   */
  private usual(state: State): Slot[] {
    const { vessel } = this;
    const left = [...this.time(state), ...this.state(state)];
    if (state.isAsleep) return left;
    const [first, ...rest] = this.tools(state);
    // Words that are open keep their lines when a number below them becomes shorter.
    const wanted = state.idea === 'board' ? BOARD : Math.max(ROOM, state.above);
    const least = Math.min(vessel.limit, wanted);
    const missing = Math.max(0, least - vessel.widthOf([...left, first!, ...rest]));
    return [...left, { ...first!, gap: first!.gap! + missing }, ...rest];
  }

  private presenceOf(part: Part, { idea }: State): number {
    return idea && PART_OF[idea] !== part ? BACK : 1;
  }

  private time(state: State): Slot[] {
    const { pieces, play, visit } = this;
    const isAway = play.eye.scale !== 'town' || visit.followed !== null;
    const presence = this.presenceOf('time', state);
    return [
      ...(isAway ? [{ piece: pieces.home, presence }] : []),
      { piece: pieces.planet, presence, gap: isAway ? BESIDE : 0 },
      { piece: pieces.year, gap: 6, presence },
      ...(state.isAsleep ? [] : [{ piece: pieces.play, gap: 1, presence }]),
    ];
  }

  private tools(state: State): Slot[] {
    const { pieces, visit } = this;
    const presence = this.presenceOf('tools', state);
    const mayDo = !visit.shared && !visit.followed;
    return [
      { piece: pieces.eyes, gap: 9, presence },
      ...(mayDo
        ? [
            { piece: pieces.hands, gap: BESIDE, presence },
            { piece: pieces.asks, gap: BESIDE, presence },
          ]
        : []),
      { piece: pieces.tale, gap: BESIDE, presence },
    ];
  }

  /** The few readings that count now. Asleep, only people and what is worrying stay. */
  private state(state: State): Slot[] {
    const { idea, closer, isAsleep, measures } = state;
    const few = atAGlance(measures, 3).filter(
      ({ name, alarm }) => !isAsleep || name === 'people' || alarm >= WORRYING,
    );
    return few.map((measure, i) => {
      const { reading, piece } = this.readingOf(measure.name);
      const isOpen = idea === 'reading' && closer === measure.name;
      reading.show(measure, isOpen);
      const presence = idea === 'reading' && !isOpen ? BACK : this.presenceOf('state', state);
      return {
        ...{ piece, presence, isSpare: i > 0 },
        gap: i === 0 && !isAsleep ? 8 : measure.level === null ? APART : TO_LEVEL,
        after: isAsleep && i === few.length - 1 ? 9 : 0,
      };
    });
  }

  /** The same row with the words about the tool where the readings are, so that no key moves. */
  private tool(state: State): Slot[] {
    const { pieces, vessel, held } = this;
    const slots = [...this.time(state), { piece: pieces.held, gap: 8 }, ...this.tools(state)];
    const { style } = held.node;
    style.width = '';
    const missing = vessel.widthOf(this.usual(state)) - vessel.widthOf(slots);
    style.width = `${held.node.offsetWidth + Math.max(0, missing)}px`;
    return slots;
  }

  /** The century takes the place of the readings and the tools, and nothing else moves. */
  private century(state: State): Slot[] {
    const { pieces, vessel, line, visit } = this;
    const slots = [
      ...this.time(state),
      { piece: pieces.line, gap: 6 },
      { piece: pieces.pace, gap: 5 },
    ];
    if (state.years) {
      const others = vessel.widthOf(slots) - line.node.offsetWidth;
      const width = Math.max(LEAST_LINE, vessel.widthOf(this.usual(state)) - others);
      line.show(state.years, width, visit.day);
      line.move(visit.day);
    }
    return slots;
  }
}
