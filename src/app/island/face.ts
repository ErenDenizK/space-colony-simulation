/**
 * The island: one small piece of glass at the lower middle of the window that holds everything
 * that belongs to the whole colony. What belongs to one thing in the world stands beside that thing,
 * and nothing else is on the screen.
 *
 * The idea. The row of the island never leaves its place, so the hand learns it. Over it there is
 * room for one idea at a time. It spreads like oil from the piece that was pressed, and draws back
 * into it. A second press, Escape, or a click on the land is the way back. Most ideas stand over
 * the row. The century and a held tool change the row itself, but the pieces that they need stay
 * where they are. While the years pass and nobody moves, the island falls asleep and keeps only the
 * planet, the year, the people, and what is worrying.
 *
 * Why each piece is there, what would be lost without it, and what it was joined with:
 *
 * - The tiny planet: says which world this is. Joined with the century, which it wears as a ring,
 *   and with the place of the eye, which it opens.
 * - The year: everything else holds for it. Pressed, it turns the row into the line of the century,
 *   so no line has to be there all the time.
 * - Play: without it, nobody would know that time is in their hands. The speeds stand on the line
 *   and on the keyboard.
 * - Three readings: how the colony is. The level of each is also what parts it from the last one.
 * - Eyes, hands, what if: the three ways to play. Without them, a still picture says "watch".
 * - What happened: joined with the search, because whoever looks for a name wants to know what
 *   became of it.
 * - News, an end, a resident, a life, and the word after a deed: one form, `told.ts`, and one place.
 *   They come by themselves, lead somewhere, and leave.
 * - The way home: it is there only while the eye is somewhere else.
 *
 * Dropped: a corner for news, a window for all readings, a key for the world after the landing, a
 * search of its own, a legend for the eyes, a key that closes each thing, and lines between groups.
 */

import '../frost/glass.css';
import './island.css';
import { DAYS_PER_YEAR, type Intervention } from '../../core/colony/types.ts';
import { make } from '../dom.ts';
import { yearOf } from '../entries.ts';
import { factRows } from '../facts.ts';
import type { IconName } from '../frost/icons.ts';
import { advancePresses } from '../frost/press.ts';
import type { Measure, MeasureName } from '../play/measures.ts';
import { PlayFace, SPEEDS } from '../play/play-face.ts';
import type { Thing } from '../play/things.ts';
import { cardIn, deedsIn, doDeed } from '../compared/cards.ts';
import type { DeedTool } from '../play/tools.ts';
import { endOf } from '../timeline.ts';
import { INVITATION, type OfferName, type Visit } from '../visit.ts';
import { Aim } from './aim.ts';
import { Panes } from './beside.ts';
import { find, type Found } from './find.ts';
import { LETTERS, type Idea } from './idea.ts';
import { key, Names } from './keys.ts';
import { Marks } from './marks.ts';
import { Outline } from './outline.ts';
import { Place, Values } from './place.ts';
import { Board, Closer, type Reading } from './readings.ts';
import { Row, type State } from './row.ts';
import { Saying } from './saying.ts';
import { Tale } from './tale.ts';
import { Told, type Act } from './told.ts';
import { Asks, DEED_SIGNS, Eyes, Hands } from './tools.ts';
import { BELOW, ROW, Vessel } from './vessel.ts';
import { mark, say } from './write.ts';
import { Years } from './years.ts';

/** Milliseconds without a move after which the island falls asleep, while the years pass. */
const SLEEPY = 4000;

const DEED_KINDS: Partial<Record<Intervention['kind'], IconName>> = {
  'end-ships': 'close',
  'keep-ships': 'ship',
  'send-home': 'home',
  'burn-stores': 'fire',
  renew: 'renew',
  'break-machine': 'break',
  'start-storm': 'storm',
};

const signOf = (change: Intervention): IconName => {
  if (change.kind === 'send-ship') return change.people ? 'people' : 'ship';
  return DEED_KINDS[change.kind] ?? 'hands';
};

export class Island extends PlayFace {
  private readonly vessel: Vessel;
  private readonly row: Row;
  private readonly saying: Saying;
  private readonly marks = new Marks();
  private readonly outline: Outline;
  private readonly aim: Aim;
  private readonly panes: Panes;

  // What is open, and where somebody has pressed for it, in pixels from the middle of the window.
  private idea: Idea | null = null;
  private at = 0;
  /** The reading that is looked at more closely. */
  private closer: MeasureName = 'people';
  /** The moment on the line of years under the pointer. */
  private pointed: { day: number; text: string } | null = null;

  // What opens over the row.
  private readonly told = new Told();
  private readonly moment = make('section', { class: 'told moment' });
  private readonly momentWhen = make('span', { class: 'when' });
  private readonly momentText = make('span');
  private readonly closerRoom = new Closer(() => this.open('board'));
  private readonly board = new Board((reading) => this.look(reading));
  private readonly eyesRoom = new Eyes((eye) => this.play.see(eye));
  private readonly handsRoom = new Hands((tool) => this.take(tool));
  private readonly asksRoom: Asks;
  private readonly taleRoom: Tale;
  private readonly placeRoom = new Place((scale) => this.play.eye.goTo(scale));
  private readonly valuesRoom: Values;

  /** What was measured last, and on which day. */
  private read: (Pick<Visit, 'run' | 'day' | 'facts'> & { readonly all: Measure[] }) | null = null;
  /** Whether the years go on by themselves once the tool has been used or put back. */
  private goesOn = false;
  private chosen: Thing | null = null;
  private isAsleep = false;
  /** Whether it says something by itself. */
  private isSaying = false;
  private isInside = false;
  private touchedAt = performance.now();
  private last = performance.now();

  constructor(visit: Visit) {
    super(visit);
    const { play } = this;
    const { calm } = visit.view;
    const root = document.documentElement;
    root.classList.add('with-glass');
    root.classList.toggle('without-glass', visit.options.get('glass') === 'off');
    this.vessel = new Vessel(calm);
    this.outline = new Outline(play);
    this.aim = new Aim(visit);
    this.panes = new Panes(
      calm,
      () => play.letGo(),
      (person) => play.choose({ kind: 'person', person }, play.future),
    );
    const line = new Years(
      (day) => visit.jumpTo(day),
      (pointed) => {
        this.pointed = pointed;
        this.showMoment();
      },
    );
    this.row = new Row(visit, play, this.vessel, line, {
      toggle: (idea) => this.toggle(idea),
      look: (reading) => this.look(reading),
      togglePlay: () => this.togglePlay(),
      setSpeed: (speed) => this.setSpeed(speed),
      putBack: () => play.hold(null),
      goHome: () => this.goHome(),
    });
    this.saying = new Saying(visit, play, {
      act: (name, sign) => this.act(name, sign),
      show: (idea) => this.open(idea),
      goToNews: (beat) => this.goToNews(beat),
      touch: () => this.touch(),
    });
    this.asksRoom = new Asks((question) => {
      this.fold();
      void visit.ask(question);
    });
    this.taleRoom = new Tale(
      this.story.node,
      (words) => (visit.run ? find(words, visit.run.state, this.news, visit.day) : []),
      (found) => this.lead(found),
    );
    const { worldFacts: facts, worldWarnings: warnings } = this;
    const parts = { facts, warnings, world: this.worldControls, crew: this.crewControls };
    this.valuesRoom = new Values(parts, () => this.fold());
    this.moment.append(
      make('p', { class: 'told-words' }, this.momentWhen, this.momentText),
      key({
        ...{ name: 'Back', letter: 'Esc', sign: 'close', look: 'small away' },
        act: () => this.fold(),
      }),
    );
    const names = new Names(document.body, () => this.vessel.top);
    document.body.append(
      this.marks.node,
      this.panes.node,
      this.vessel.node,
      this.marks.held,
      names.node,
    );
    this.listen();
  }

  // -------------------------------------------------------------------------
  // What somebody does

  private listen(): void {
    const { visit, vessel, marks, play } = this;
    const awake = (): void => {
      this.touchedAt = performance.now();
    };
    addEventListener('pointermove', ({ clientX, clientY, pointerType }) => {
      awake();
      if (pointerType === 'mouse') marks.pointAt(clientX, clientY);
    });
    visit.canvas.addEventListener('pointermove', (event) => {
      if (play.tool) this.aim.move(event);
    });
    addEventListener('pointerdown', awake);
    // The row is measured. Other letters have another width, and another window has other room.
    document.fonts.addEventListener('loadingdone', () => this.touch());
    addEventListener('resize', () => this.touch());
    addEventListener('keydown', (event) => {
      awake();
      this.type(event);
    });
    vessel.node.addEventListener('pointerenter', () => (this.isInside = true));
    vessel.node.addEventListener('pointerleave', () => (this.isInside = false));
    // A mouse leaves the focus where it is. So the space bar goes on to mean the years.
    for (const node of [vessel.node, this.panes.node])
      node.addEventListener('mousedown', (event) => {
        if (!(event.target as Element).closest('input, label, a')) event.preventDefault();
      });
    // Whoever reaches for the land wants to see it. Only the values of a world stay, because
    // somebody who changes them looks at the planet from all sides meanwhile.
    visit.canvas.addEventListener('pointerdown', () => {
      if (this.idea !== 'values') this.fold();
      (document.activeElement as HTMLElement | null)?.blur();
    });
  }

  private type(event: KeyboardEvent): void {
    const { target } = event;
    const letter = event.key.toLowerCase();
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (letter === 'escape') {
      this.letGo();
      return;
    }
    if (target instanceof HTMLInputElement && target.type === 'text') return;
    const speed = SPEEDS[Number(letter) - 1];
    const idea = LETTERS[letter];
    if (letter === ' ') {
      // Whoever walks through the keys with the keyboard presses them with the space bar.
      if (target instanceof HTMLElement && target.matches('button, input')) return;
      event.preventDefault();
      this.togglePlay();
    } else if (speed) this.setSpeed(speed);
    else if (letter === 'h') this.goHome();
    else if (idea && this.mayOpen(idea)) {
      event.preventDefault();
      this.toggle(idea);
    }
  }

  /** Escape lets go of whatever came last: words, what is open, a tool, a thing, other eyes. */
  private letGo(): void {
    const { play } = this;
    if (this.idea === 'tale' && this.taleRoom.clear()) return;
    if (this.idea) this.fold();
    else if (play.tool) play.hold(null);
    else if (play.thing) play.letGo();
    else if (play.sight) play.see(null);
    else this.saying.pass();
  }

  private mayOpen(idea: Idea): boolean {
    const { visit } = this;
    if (visit.running) return false;
    if (idea === 'values') return !visit.shared;
    if (!visit.run) return false;
    if (idea === 'hands' || idea === 'asks') return !visit.shared && !visit.followed;
    return true;
  }

  private toggle(idea: Idea): void {
    if (this.idea === idea) this.fold();
    else this.open(idea);
  }

  private open(idea: Idea): void {
    const { play, visit } = this;
    if (play.tool) play.hold(null);
    this.at = this.row.middleOf(idea, this.closer);
    this.idea = idea;
    this.pointed = null;
    this.saying.pass();
    // The questions are about the day that is shown, so it has to stay.
    if (idea === 'asks') visit.stopYears();
    // A finger would only call the keyboard of its screen.
    if (idea === 'tale' && matchMedia('(hover: hover)').matches)
      requestAnimationFrame(() => this.idea === 'tale' && this.taleRoom.focus());
    this.touch();
  }

  /** Closes what is open over the row. */
  private fold(): void {
    if (!this.idea) return;
    this.idea = null;
    this.taleRoom.clear();
    const focused = document.activeElement as HTMLElement | null;
    if (this.vessel.node.contains(focused)) focused!.blur();
    this.touch();
  }

  /** Looks at one reading more closely, or no longer. */
  private look({ measure, node }: Reading): void {
    const { name } = measure!;
    if (this.idea === 'reading' && this.closer === name) {
      this.fold();
      return;
    }
    const { left, width } = node.getBoundingClientRect();
    this.closer = name;
    this.open('reading');
    this.at = left + width / 2 - innerWidth / 2;
  }

  private togglePlay(): void {
    const { visit, play } = this;
    if (!visit.run || visit.running) return;
    const wasPlaying = visit.playing;
    if (!wasPlaying) {
      // A thing or a tool in the hand keeps the years. Whoever wants them to pass lets go of it,
      // and that may let them go on already.
      this.goesOn = false;
      if (play.tool) play.hold(null);
      play.letGo();
    }
    if (visit.playing === wasPlaying) visit.togglePlay();
    this.touch();
  }

  private setSpeed(speed: number): void {
    const { visit } = this;
    if (!visit.run) return;
    visit.speed = speed;
    if (!visit.playing) this.togglePlay();
    this.touch();
  }

  private goHome(): void {
    const { visit, play } = this;
    this.fold();
    if (visit.followed) {
      play.letGo();
      visit.letGo();
    }
    play.eye.goTo(visit.run ? 'town' : 'planet');
  }

  /** Picks up a tool. One that needs no aim is used at once, and can be taken back. */
  private take({ name, aims }: DeedTool): void {
    const { play, visit } = this;
    this.goesOn = visit.playing;
    this.fold();
    if (aims) play.hold(name);
    else play.use(name, null);
  }

  /** Lets the years go on that only waited for a tool. */
  private goOn(): void {
    const { visit, play } = this;
    if (!this.goesOn || play.tool || play.thing || visit.running) return;
    this.goesOn = false;
    if (visit.run && !visit.playing && !visit.isOver) visit.togglePlay();
  }

  private lead({ to }: Found): void {
    this.fold();
    if ('text' in to) this.goToNews(to);
    else this.play.choose(to);
  }

  /** What is offered under a name, as something that can stand in the island. */
  private act(name: OfferName, sign: IconName): Act[] {
    const offer = this.visit.offers.find((one) => one.name === name);
    if (!offer) return [];
    const run = (): void => {
      this.fold();
      offer.act();
    };
    return [{ words: offer.text, sign, run, isOff: offer.disabled ?? false }];
  }

  // -------------------------------------------------------------------------
  // What there is to read

  protected update(): void {
    const { visit, play, row, vessel, saying } = this;
    this.goOn();
    if (this.idea && !this.mayOpen(this.idea)) this.idea = null;
    this.followChoice();
    saying.hear(this.news[0] ?? null);
    const { words } = saying;
    this.isSaying = words !== null;
    // What opens is as wide as the row, so the row has to be awake before.
    if (this.isBusy) this.isAsleep = false;
    if (!play.tool) this.aim.letGo();
    const { idea, closer, isAsleep, years } = this;
    const next = idea ? this.roomOf(idea) : words && this.told.show(words);
    const above = vessel.widthOver(next);
    const state: State = { idea, closer, isAsleep, years, above, measures: this.measures() };
    row.show(state);
    this.showThing();
    this.marks.carry(play.tool && DEED_SIGNS[play.tool]);
    visit.canvas.classList.toggle('holding', play.tool !== null);
    vessel.arrange(row.slots(state));
    vessel.open(next, idea ? this.at : this.saidAt);
  }

  /** Words about the world come from its sign, and words about the town from its story. */
  private get saidAt(): number {
    if (!this.visit.run) return 0;
    return this.row.middleOf(this.play.eye.scale === 'town' ? 'tale' : 'place', this.closer);
  }

  /** Reads the day only once. On its way, the eye asks for the page to be written every time. */
  protected override measures(): Measure[] {
    const { run, day, facts } = this.visit;
    const { read } = this;
    if (!run || read?.day !== day || read.run !== run || read.facts !== facts)
      this.read = { run, day, facts, all: super.measures() };
    return this.read!.all;
  }

  /** Whoever chooses the next thing looks at that, and no longer at what is open in the island. */
  private followChoice(): void {
    const { thing } = this.play;
    if (thing === this.chosen) return;
    this.chosen = thing;
    if (thing && this.idea !== 'values') this.idea = null;
  }

  private showThing(): void {
    const { play } = this;
    const { thing } = play;
    const card = cardIn(play);
    if (!thing || !card) {
      this.panes.close();
      return;
    }
    const acts: Act[] = deedsIn(play).map(({ words, question }) => ({
      ...{ words, sign: signOf(question.intervention) },
      run: () => void doDeed(play, { question }).then(() => play.letGo()),
    }));
    if (thing.kind === 'person') acts.push(...this.actsFor(thing.person));
    this.panes.show(thing, card, acts);
  }

  /** What can be done with a person: to follow them, or to leave them again. */
  private actsFor(person: number): Act[] {
    const { visit, play } = this;
    const { followed } = visit;
    if (visit.other || (followed && followed.life.person !== person)) return [];
    const name = visit.firstName(person);
    const change = (act: () => void) => (): void => {
      play.letGo();
      act();
    };
    return followed
      ? [{ words: `Leave ${name}`, sign: 'back', run: change(() => visit.letGo()) }]
      : [
          {
            words: `Follow ${name}`,
            sign: 'follow',
            run: change(() => visit.followPerson(person)),
          },
        ];
  }

  /** What opens over the row for an idea, with the words of this day. */
  private roomOf(idea: Idea): HTMLElement {
    const { visit, play } = this;
    switch (idea) {
      case 'time':
        this.showMoment();
        return this.moment;
      case 'reading': {
        const measure = this.measures().find(({ name }) => name === this.closer);
        if (measure) this.closerRoom.show(measure);
        return this.closerRoom.node;
      }
      case 'board':
        this.showBoard();
        return this.board.node;
      case 'eyes':
        this.eyesRoom.show(play.sight);
        return this.eyesRoom.node;
      case 'hands': {
        const last = visit.run?.deeds.at(-1);
        this.handsRoom.show(
          play.tools,
          last ? `${last.label}, since year ${yearOf(last.day)}` : '',
          [...this.act('see without', 'compare'), ...this.act('take back', 'undo')],
        );
        return this.handsRoom.node;
      }
      case 'asks':
        this.asksRoom.show(visit.questions, this.comparison, this.backToLife);
        return this.asksRoom.node;
      case 'tale':
        return this.taleRoom.node;
      case 'place':
        this.showPlace();
        return this.placeRoom.node;
      case 'values':
        return this.valuesRoom.node;
    }
  }

  private showMoment(): void {
    const { pointed, visit } = this;
    const { heard } = this.saying;
    say(this.momentWhen, `Year ${yearOf(pointed?.day ?? heard?.day ?? visit.day)}`);
    say(this.momentText, pointed ? pointed.text : (heard?.text ?? ''));
  }

  private showBoard(): void {
    const { planet, facts } = this.visit;
    const measures = this.measures();
    const town = this.numbers.map(([label, value]): [string, string] => [label, value]);
    // What is measured already does not have to be said again.
    const known = new Set([...measures.map(({ label }) => label), 'Temperature']);
    const rows = [...town, ...factRows(planet.parameters, facts)];
    this.board.show(
      measures,
      rows.filter(([label]) => !known.has(label)),
    );
  }

  /** The way back to some years before the end, when there was still something to change. */
  private get backToLife(): Act | null {
    const { visit } = this;
    const end = visit.run && endOf(visit.run.state);
    if (end === null) return null;
    const day = Math.max(end * 0.6, end - 15 * DAYS_PER_YEAR);
    const run = (): void => visit.jumpTo(day);
    return { words: `Go back to year ${yearOf(day)}`, sign: 'back', run };
  }

  private showPlace(): void {
    const { visit, play } = this;
    const { run, base, shared } = visit;
    const worlds = (): void => void visit.showPlanet(base);
    const acts: Act[] = [
      { words: 'Change it', sign: 'values', run: () => this.open('values') },
      ...this.act('other luck', 'luck'),
      { words: 'Other worlds', sign: 'system', run: worlds },
    ];
    this.placeRoom.show(
      { name: base.name, note: run?.colony.name ?? '', words: base.summary },
      play.eye.scale,
      (scale) => play.eye.canGoTo(scale),
      shared ? [] : acts,
    );
  }

  // -------------------------------------------------------------------------
  // What the visit tells

  override showPlanet(words: string): void {
    super.showPlanet(words);
    // The invitation is in the key that lands. Anything else has to be said.
    if (words && words !== INVITATION) this.saying.warn(words);
  }

  override fail(words: string): void {
    super.fail(words);
    this.saying.warn(words);
  }

  /** The border between two futures ends over the row, so that it does not run through its words. */
  override drawOver(): void {
    const room = { left: 24, right: innerWidth - 24, top: 60, bottom: innerHeight - 84 };
    this.over.draw(room, `${ROW + BELOW}px`);
  }

  // -------------------------------------------------------------------------
  // Every picture

  protected place(now: number): void {
    const seconds = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const { visit, play, vessel, marks } = this;
    if (!this.isInside) this.saying.pass(now);
    this.sleep(now);
    if (visit.running) this.row.spin(now);
    const targets = play.tool ? play.marks() : [];
    const aimed = play.tool ? this.aim.at(targets, now) : null;
    if (play.tool) this.row.aimAt(this.aim.nameOf(aimed));
    const thing = aimed?.thing ?? play.thing;
    const box = this.outline.now(thing, aimed ?? play.spot());
    this.panes.place(aimed ? null : box, vessel.box);
    marks.over(targets);
    marks.around(box, thing ? JSON.stringify(thing) : '');
    marks.advance(seconds);
    this.panes.advance(seconds);
    vessel.advance(seconds);
    advancePresses(seconds);
    mark(document.documentElement, 'data-scale', play.eye.scale);
  }

  /** Whether there is something in the island, or in a hand, that somebody may need it for. */
  private get isBusy(): boolean {
    const { play } = this;
    const isHeld = play.thing !== null || play.tool !== null;
    return this.idea !== null || this.isSaying || isHeld || this.isInside;
  }

  /** While the years pass and nobody moves, the island keeps only what counts. */
  private sleep(now: number): void {
    const isIdle = this.visit.playing && !this.isBusy && now - this.touchedAt > SLEEPY;
    if (isIdle === this.isAsleep) return;
    this.isAsleep = isIdle;
    this.touch();
  }
}
