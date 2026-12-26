/**
 * At the hand. The screen is nearly empty, and the interface comes to where the hand is.
 *
 * Two pieces of glass, and no third: **the corner says what is, the hand finds what can be done.**
 *
 * | Piece | Why it is there | Lost without it | Joined with |
 * |---|---|---|---|
 * | Corner | The state is always there, as on any system | Nobody knows the year or the need | - |
 * | Line of years | It is the way to another year, and it holds the told moments | A film without a way back | It is also the ground of every past, so there is no second chart |
 * | Sayings | News, reasons, and the end | Nobody learns why | They unfold from the corner, instead of messages elsewhere |
 * | Ring | What can be done, at the place that it concerns | A row of tools at an edge | It is also the card of a thing, and the menu of the land |
 * | Marks on the ground | They say what is meant, in the world itself | A pane without a thing | The same line marks what a tool can be used on |
 * | Whisper | It names a thing before the click | Nobody would know that the land can be touched | It also names the keys and their letters |
 * | Record | Story, readings, and world in full | Depth | Three windows became one |
 * | Keys at the border | Choosing between two futures is done where they meet | A choice in a list | - |
 *
 * Dropped: a bar of tools, a panel of layers, a separate time line, a card without actions, a
 * minimap, labels for all houses at once, and messages that go away by the clock.
 */

import '../frost/glass.css';
import './near.css';
import type { Vector3 } from 'three';
import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import type { Beat } from '../beats.ts';
import { make } from '../dom.ts';
import { factRows } from '../facts.ts';
import type { Origin } from '../frost/pane.ts';
import { advancePresses } from '../frost/press.ts';
import { atAGlance, measuresOn, type Measure, type MeasureName } from '../play/measures.ts';
import type { Scale } from '../play/eye.ts';
import { PlayFace, SPEEDS } from '../play/play-face.ts';
import { isSame } from '../play/things.ts';
import { DEED_TOOLS, SIGHTS, type DeedTool } from '../play/tools.ts';
import type { Visit } from '../visit.ts';
import { Century, type Curve } from './century.ts';
import { Corner, type Saying } from './corner.ts';
import { Futures } from './futures.ts';
import { Hand, nameOf } from './hand.ts';
import { Marks, type Aim } from './marks.ts';
import { pageFor, type Page } from './pages.ts';
import { RecordWindow, readingsPage, type Chapter } from './record.ts';
import { Ring } from './ring.ts';
import {
  Finder,
  groundAt,
  pieceNear,
  pointAt,
  standingAt,
  standingOf,
  type Point,
  type Standing,
} from './standing.ts';
import {
  iconOf,
  IN,
  OUT,
  thingSubject,
  townSubject,
  windowSubject,
  worldSubject,
  type Bead,
  type Context,
  type PageName,
  type Subject,
} from './subjects.ts';
import { childrenOn, housesOn } from './town.ts';
import { WorldPage } from './world-page.ts';

/** A place that is no thing: a spot on the ground, or one of the window where there is no ground. */
type Place = { readonly ground: Vector3 } | { readonly spot: Point };

/** Where the first ring opens over a world on which nobody has landed, as shares of the window. */
const GREETING = { x: 0.47, y: 0.56 };
/** Days for which a deed of the visitor is still what matters most. */
const FRESH_DAYS = 3 * DAYS_PER_YEAR;

export class Near extends PlayFace {
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly corner: Corner;
  private readonly century: Century;
  private readonly record: RecordWindow;
  private readonly marks: Marks;
  private readonly hand: Hand;
  private readonly futures: Futures;
  private readonly finder = new Finder();
  private readonly pages: Record<Chapter, Page>;
  private readonly worldPage: WorldPage;
  private readonly context: Context;

  private ring: Ring | null = null;
  /** Rings that are on their way back into the place that they came from. */
  private leaving: { ring: Ring; at: Standing }[] = [];
  /** Where a ring is open that belongs to no thing. */
  private called: Place | null = null;
  private page: { name: PageName; page: Page } | null = null;
  /** The reading whose past is shown, and whether somebody has asked for it by its name. */
  private chosen: MeasureName | null = null;
  private isAsked = false;
  private pointed: { readonly day: number; readonly text: string } | null = null;
  private trouble = '';
  /** Whether something was open when the button of the mouse went down. */
  private wasOpen = false;
  /** Whether the years stand still only because a ring is open or a tool is held. */
  private resumes = false;
  /** Whether somebody has touched the land since the landing, and knows that this works. */
  private knowsLand = false;
  private shownRun: Visit['run'] = null;
  private shownOther: Visit['other'] = null;
  private shownYears: object | null = null;
  private wantedDay: number | null = null;
  private needsPlace = true;
  private scale: Scale = 'planet';
  private last = 0;

  constructor(visit: Visit) {
    super(visit);
    document.documentElement.classList.add('with-glass');
    document.documentElement.classList.toggle(
      'without-glass',
      visit.options.get('glass') === 'off',
    );
    document.body.classList.add('near');
    this.context = this.makeContext();
    this.century = new Century(
      this.calm,
      (day) => (this.wantedDay = day),
      (mark) => {
        this.pointed = mark;
        this.touch();
      },
      () => {
        this.chosen ??= 'people';
        this.isAsked = false;
        this.touch();
      },
    );
    this.corner = new Corner(
      visit,
      this.century,
      {
        showWorld: () => this.showRecord('world', '.world-key'),
        showRecord: () => this.showRecord('story', '.glance [data-open="story"]'),
        goHome: () => this.goHome(),
        play: () => this.playOrPause(),
        chooseSpeed: (index) => this.chooseSpeed(index),
        chooseMeasure: (name) => {
          this.chosen = this.chosen === name && this.isAsked ? null : name;
          this.isAsked = this.chosen !== null;
          this.touch();
        },
      },
      this.calm,
    );
    document.body.append(this.corner.node);
    this.record = new RecordWindow(
      this.calm,
      (chapter) => {
        this.record.chapter = chapter;
        this.touch();
      },
      () => this.closeRecord(),
    );
    this.worldPage = new WorldPage(
      visit,
      {
        facts: this.worldFacts,
        warnings: this.worldWarnings,
        planet: this.worldControls,
        crew: this.crewControls,
      },
      () => this.showWorlds(),
    );
    this.pages = this.makePages();
    this.marks = new Marks((thing) => {
      if (this.play.tool) this.play.use(this.play.tool, thing);
    });
    this.futures = new Futures(visit, (key) => this.showRecord('answer', key));
    this.hand = new Hand(visit, {
      press: () => (this.wasOpen = this.isBusy),
      click: (x, y) => this.click(x, y),
      over: () => (this.needsPlace = true),
      putBack: () => this.play.hold(null),
    });
    new ResizeObserver(() => {
      this.shownYears = null;
      this.touch();
    }).observe(this.century.line);
    this.takeKeys();
  }

  private makeContext(): Context {
    const { visit, play } = this;
    const greeting = (): string => this.greeting;
    const trouble = (): string => this.trouble;
    return {
      visit,
      play,
      get greeting() {
        return greeting();
      },
      get trouble() {
        return trouble();
      },
      stepIn: (deed) => {
        this.letGo();
        void play.do(deed.question);
      },
      choosePerson: (person) => play.choose({ kind: 'person', person }, play.future),
      chooseHouse: (structure) => play.choose({ kind: 'structure', structure }, play.future),
    };
  }

  private makePages(): Record<Chapter, Page> {
    const { visit } = this;
    const answer = make('div', { class: 'answer' });
    return {
      answer: {
        node: answer,
        update: () => {
          const { comparison } = this;
          if (comparison && answer.firstChild !== comparison) answer.replaceChildren(comparison);
        },
      },
      story: { node: this.story.node, update: () => undefined },
      readings: readingsPage(
        () => this.measures(),
        // Two of them are measured in the sky already.
        () =>
          factRows(visit.planet.parameters, visit.facts).filter(
            ([label]) => label !== 'Temperature' && label !== 'Air pressure',
          ),
      ),
      world: this.worldPage,
    };
  }

  // -------------------------------------------------------------------------
  // What a hand does

  /** Whether the hand holds something: a thing, a place, or a tool. */
  private get isBusy(): boolean {
    const { play, called } = this;
    return play.thing !== null || play.tool !== null || called !== null;
  }

  /** Runs after a click on the picture, once whatever lay there has been chosen. */
  private click(x: number, y: number): void {
    const { visit, play } = this;
    this.touch();
    if (!visit.worldReady) return;
    if (play.thing) {
      // Whoever stands in a room means the room, and not the house around them.
      if (play.eye.scale !== 'window' || this.finder.find(play)?.isSeen) return;
      play.thing = null;
      play.refresh();
    }
    if (this.wasOpen) this.called = null;
    else this.call({ x, y });
  }

  /** Opens the ring of the land, of a window, or of a whole world at a place. */
  private call(spot: Point): void {
    const { visit, play } = this;
    const { scale } = play.eye;
    const { camera } = visit.view.stage;
    this.called = visit.run && scale === 'town' ? { ground: groundAt(spot, camera) } : { spot };
    if (visit.playing) {
      this.resumes = true;
      visit.stopYears();
      visit.view.playing = false;
    }
    this.touch();
  }

  /** Puts everything down that the hand holds. */
  private letGo(): void {
    this.called = null;
    this.play.hold(null);
    // Years that waited only for this go on in `settle`.
    this.play.letGo();
    this.touch();
  }

  /** What a touched bead does. */
  private use(bead: Bead): void {
    const { visit, play } = this;
    if (bead.page) {
      const isOpen = this.page?.name === bead.page;
      this.closePage();
      if (!isOpen) this.openPageOf(bead.page);
    } else {
      const { scale } = play.eye;
      bead.act?.();
      if (visit.followed) this.resumes = false;
      // Whoever goes somewhere else leaves this place behind.
      if ((bead.slot === IN || bead.slot === OUT) && !bead.tool && !visit.running) {
        this.resumes &&= play.eye.scale === 'planet' || play.eye.scale === 'town';
        if (play.eye.scale !== scale) this.letGo();
      }
    }
    this.touch();
  }

  private openPageOf(name: PageName): void {
    const { visit } = this;
    if (name === 'world') {
      this.record.pane.close();
      // The record shows the same values, so the pane gets them in a frame of its own.
      const { worldPage } = this;
      const node = make('div', {}, worldPage.node);
      this.page = { name, page: { node, update: () => worldPage.update() } };
      return;
    }
    if (name === 'compare') visit.openQuestions();
    this.page = {
      name,
      page: pageFor(name, this.context, (tool) => this.pickUp(tool)),
    };
  }

  private closePage(): void {
    if (this.page?.name === 'compare' && this.visit.asking) this.visit.closeQuestions();
    this.page = null;
  }

  private pickUp({ name, aims }: DeedTool): void {
    const { play } = this;
    this.called = null;
    if (aims) play.hold(name);
    else {
      play.use(name);
      play.letGo();
    }
    this.touch();
  }

  private playOrPause(): void {
    this.resumes = false;
    this.visit.togglePlay();
    this.touch();
  }

  private chooseSpeed(index: number): void {
    const { visit } = this;
    visit.speed = SPEEDS[index]!;
    if (!visit.playing && visit.run) this.playOrPause();
    this.touch();
  }

  /** One act that leads back to the town from everywhere, with empty hands. */
  private goHome(): void {
    const { visit, play } = this;
    this.letGo();
    if (visit.followed) visit.letGo();
    const home = visit.run ? 'town' : 'planet';
    if (play.eye.scale !== home) play.eye.goTo(home);
    this.touch();
  }

  /** Puts away one thing, the nearest to the hand first. */
  private escape(): void {
    const { visit, play, record } = this;
    if (play.tool) play.hold(null);
    else if (this.page) this.closePage();
    else if (this.ring) this.letGo();
    else if (record.isOpen) this.closeRecord();
    else if (this.chosen) this.chosen = null;
    else if (play.sight) play.see(null);
    else if (visit.followed) visit.letGo();
    this.touch();
  }

  private takeKeys(): void {
    const { canvas } = this.visit;
    addEventListener('keydown', (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const { target, key } = event;
      const isOnKey = target instanceof Element && target.closest('button, a') !== null;
      if (key === 'Escape') {
        const hadFocus = this.ring?.node.contains(document.activeElement);
        this.escape();
        if (hadFocus && !this.page) canvas.focus();
      } else if (key === ' ' && !isOnKey) this.playOrPause();
      else if (key === 'Enter' && target === canvas) {
        this.wasOpen = this.isBusy;
        this.click(innerWidth / 2, innerHeight * 0.6);
        this.hand.whisperAt('', '', 0, 0);
        this.wantsKeyboard = this.called !== null;
      } else if (key === '1' || key === '2' || key === '3') this.chooseSpeed(Number(key) - 1);
      else if (key === 'h' || key === 'H') this.goHome();
      else return;
      event.preventDefault();
    });
    // A key that was clicked does not keep the keyboard, so that Space still means pause.
    addEventListener('click', ({ detail, target }) => {
      const key = target instanceof Element ? target.closest('button') : null;
      if (detail > 0) key?.blur();
    });
  }

  // -------------------------------------------------------------------------
  // The record

  private get chapters(): Chapter[] {
    const { visit, comparison } = this;
    if (!visit.run) return ['world'];
    const all: Chapter[] = ['story', 'readings', 'world'];
    return visit.other && comparison ? ['answer', ...all] : all;
  }

  /** Opens the record at a chapter, out of the key that was touched, or closes it again. */
  private showRecord(chapter: Chapter, from: string | HTMLElement): void {
    const { record } = this;
    if (record.isOpen && record.chapter === chapter) {
      this.closeRecord();
      return;
    }
    const key =
      typeof from === 'string' ? this.corner.node.querySelector<HTMLElement>(from)! : from;
    const box = key.getBoundingClientRect();
    if (this.page?.name === 'world') this.closePage();
    record.chapter = chapter;
    record.show(chapter, this.chapters, this.pages[chapter]);
    const origin: Origin = {
      x: box.left + box.width / 2,
      y: box.top + box.height / 2,
      width: box.width,
      height: box.height,
    };
    if (this.corner.node.contains(key))
      record.openUnder(origin, this.corner.node.getBoundingClientRect());
    else record.openOver(origin, box.top);
    this.touch();
  }

  private closeRecord(): void {
    this.record.pane.close();
    if (!this.visit.run) this.greet();
    this.touch();
  }

  /** Leads from the values of a world to the other worlds, without going there. */
  private showWorlds(): void {
    const { visit } = this;
    this.record.pane.close();
    if (!visit.run) this.greet();
    else if (!this.called) this.call({ x: innerWidth * GREETING.x, y: innerHeight * GREETING.y });
    this.openPageOf('worlds');
    this.touch();
  }

  /** The ring that is open when somebody comes to a world. It teaches where everything is. */
  private greet(): void {
    this.called = { spot: { x: innerWidth * GREETING.x, y: innerHeight * GREETING.y } };
  }

  // -------------------------------------------------------------------------
  // What the visit tells

  override showPlanet(words: string): void {
    super.showPlanet(words);
    this.trouble = '';
    this.chosen = null;
    if (!this.record.isOpen) this.greet();
  }

  override fail(words: string): void {
    super.fail(words);
    this.trouble = words;
  }

  override openPage(): void {
    if (this.visit.running) this.trouble = '';
    super.openPage();
  }

  /** Notices what has begun or ended since the last look. */
  private notice(): void {
    const { visit, play } = this;
    const { run, other, followed } = visit;
    if (run !== this.shownRun) {
      // Somebody has just landed, or the world was changed under a colony.
      if ((run === null) !== (this.shownRun === null)) {
        this.called = null;
        this.closePage();
        this.chosen = null;
        this.knowsLand = false;
        if (!run && !this.record.isOpen) this.greet();
      }
      this.shownRun = run;
      this.trouble = '';
    }
    if (other !== this.shownOther) {
      this.shownOther = other;
      this.called = null;
      this.closePage();
      this.resumes = false;
      this.chosen = other ? 'people' : null;
      this.isAsked = false;
      // The key that the answer came from is gone with the other future.
      if (!other && this.record.chapter === 'answer') this.record.pane.close();
    }
    // Whoever follows a life goes to its window, and needs no ring on the way.
    if (followed && play.thing?.kind === 'person' && play.thing.person === followed.life.person) {
      play.thing = null;
      play.refresh();
    }
    if (play.thing) this.called = null;
    if (run && this.ring) this.knowsLand = true;
    if (this.resumes && !this.isBusy && !visit.running) {
      this.resumes = false;
      if (!visit.playing && run) visit.togglePlay();
    }
    if (visit.playing) this.resumes = false;
  }

  private get subject(): Subject | null {
    const { visit, play, context } = this;
    if (play.tool) return null;
    if (play.thing) return thingSubject(context);
    if (!this.called) return null;
    if (!visit.run) return worldSubject(context);
    return play.eye.scale === 'window' ? windowSubject(context) : townSubject(context);
  }

  protected override update(): void {
    this.notice();
    const { visit, play, corner } = this;
    this.updateRing();
    this.updateCorner();
    const { record } = this;
    if (record.isOpen) {
      const { chapters } = this;
      const chapter = chapters.includes(record.chapter) ? record.chapter : chapters[0]!;
      record.show(chapter, chapters, this.pages[chapter]);
    }
    this.futures.update(this.people);
    // Over a world where nobody lives, the ring says it all.
    corner.hide(!visit.run && this.ring !== null);
    if (!play.tool) this.hand.hold(null, '');
    this.needsPlace = true;
  }

  private updateRing(): void {
    const { subject } = this;
    if (this.ring && this.ring.key !== subject?.key) {
      this.ring.close();
      this.leaving.push({ ring: this.ring, at: this.ringAt });
      this.ring = null;
      this.closePage();
    }
    if (!subject) return;
    this.ring ??= new Ring(subject.key, this.calm, (bead) => this.use(bead));
    // A page that is no longer offered goes with its bead.
    if (this.page && !subject.beads.some(({ page }) => page === this.page!.name)) this.closePage();
    const { page } = this;
    page?.page.update();
    this.ring.show(subject, page?.page.node ?? null, page?.name ?? null);
  }

  // -------------------------------------------------------------------------
  // The corner

  private updateCorner(): void {
    const { visit, play, corner, century } = this;
    const { run, day } = visit;
    const measures = this.measures();
    const others = visit.other && day > visit.other.question.day ? this.measures(1) : [];
    const chosen = measures.find(({ name }) => name === this.chosen);
    corner.update(this.year, atAGlance(measures, 3), others, chosen?.name ?? null);
    corner.showHome(play.eye.scale !== (run ? 'town' : 'planet') && visit.worldReady);
    if (this.years && this.years !== this.shownYears) {
      this.shownYears = this.years;
      century.show(this.years, corner.lineWidth);
    }
    if (run) {
      century.move(day);
      if (chosen) century.draw(chosen.name, this.curveOf(chosen, others));
      else century.clear();
    }
    corner.say(this.sayings(chosen));
  }

  /** The past of a reading, how it went on as far as the visitor knows, and in the other future. */
  private curveOf({ name, past }: Measure, others: readonly Measure[]): Curve {
    const { visit, century } = this;
    const { run, facts, day, other } = visit;
    const known = century.seenDay;
    const after =
      known > day
        ? (measuresOn(run!.state, facts, known).find((one) => one.name === name)?.past ?? [])
        : [];
    const beside = others.find((one) => one.name === name)?.past ?? [];
    return {
      past,
      after: after.filter((one) => one.day > day),
      other: beside.filter((one) => one.day >= (other?.question.day ?? Infinity)),
    };
  }

  /** Everything that the corner has to say now. Each holds for days of the colony, not seconds. */
  private sayings(chosen: Measure | undefined): Saying[] {
    const { visit, play, trouble } = this;
    const { run, other, followed } = visit;
    const said: Saying[] = [];
    if (!run) return said;
    if (trouble) said.push({ id: 'trouble', text: trouble });
    if (visit.running) said.push({ id: 'running', text: visit.mainWords, isRunning: true });
    const sight = play.sight && SIGHTS.find(({ eye }) => eye === play.sight);
    if (sight)
      said.push({
        id: 'sight',
        icon: sight.eye ?? 'day',
        isLit: true,
        text: sight.name,
        keys: [{ words: 'Daylight', act: () => play.see(null) }],
      });
    const tool = play.tool && DEED_TOOLS.find(({ name }) => name === play.tool);
    if (tool)
      said.push({
        id: 'tool',
        icon: iconOf(tool.name),
        isLit: true,
        text: tool.words,
        keys: [{ words: 'Put back', act: () => play.hold(null) }],
      });
    if (followed)
      said.push({
        id: 'followed',
        icon: 'follow',
        isLit: true,
        text: followed.life.name,
        keys: [{ words: 'Let go', act: () => visit.letGo() }],
      });
    const told = this.told;
    if (chosen && this.isAsked && !this.pointed) said.push(this.aboutReading(chosen));
    else if (told) said.push(told);
    else if (visit.isOver && !other && !followed) said.push(this.end);
    else if (said.length === 0 && play.eye.scale === 'window' && visit.resident && !this.ring) {
      const { name, text } = visit.resident;
      said.push({
        id: 'resident',
        text: `${name}.`,
        after: typeof text === 'string' ? text : text[0]!.text,
      });
    } else if (said.length === 0 && !this.knowsLand)
      said.push({ id: 'hint', text: '', after: 'Click on a house, the ground, or the sky.' });
    return said;
  }

  private readonly asKey = ({ text, act }: { text: string; act: () => void }) => ({
    words: text,
    act,
  });

  /** What a reading means, when it holds, and why it is so. */
  private aboutReading({ name, value, unit, when, why }: Measure): Saying {
    const { state } = this.visit.run!;
    const { day } = this.visit;
    const words =
      name === 'people'
        ? `${childrenOn(state, day)} under 16, in ${housesOn(state, day)}.`
        : when.startsWith('if')
          ? `It would last that long ${when}.`
          : unit.includes(' ')
            ? `${value} ${unit}, ${when}.`
            : when === 'now'
              ? ''
              : `${when.startsWith('mean') ? 'The ' : ''}${when}.`;
    return {
      id: 'reading',
      text: '',
      after: [words && `${words[0]!.toUpperCase()}${words.slice(1)}`, why]
        .filter(Boolean)
        .join(' '),
      keys: [
        {
          words: 'All readings',
          open: 'readings',
          act: () => this.showRecord('readings', '[data-open="readings"]'),
        },
      ],
    };
  }

  /** The moment under the pointer, what the visitor has just done, or what has just happened. */
  private get told(): Saying | null {
    const { visit, pointed } = this;
    const { run, day, other, followed } = visit;
    const yearOf = (one: number): string => `Year ${Math.floor(one / DAYS_PER_YEAR)}`;
    if (pointed) return { id: 'told', when: yearOf(pointed.day), text: pointed.text };
    const deed = run!.deeds.at(-1);
    if (deed && !other && !followed && day >= deed.day && day < deed.day + FRESH_DAYS)
      return {
        id: 'deed',
        when: yearOf(deed.day),
        text: `${deed.label}.`,
        keys: visit.offers
          .filter(({ name }) => name === 'see without' || name === 'take back')
          .map(this.asKey),
      };
    const [latest] = this.news;
    if (!latest || day > latest.day + Math.max(latest.span, DAYS_PER_YEAR / 2)) return null;
    // What came of it stands in the record. Here it would be too much to read in passing.
    return {
      id: 'told',
      text: latest.text,
      go: () => this.lead(latest),
    };
  }

  private lead(beat: Beat): void {
    this.resumes ||= this.visit.playing;
    this.goToNews(beat);
  }

  private get end(): Saying {
    const { visit } = this;
    const { report } = visit.run!;
    return {
      id: 'end',
      text: report.headline,
      keys: [
        {
          words: report.outcome === 'alive' ? 'The whole story' : 'Why it ended',
          act: () => this.showRecord('story', '.saying-keys .word-key'),
        },
        ...visit.offers.filter(({ name }) => name === 'other luck').map(this.asKey),
        { words: 'Worlds', act: () => this.showWorlds() },
      ],
    };
  }

  // -------------------------------------------------------------------------
  // For every picture

  /** Where the open ring stands now. */
  private get ringAt(): Standing {
    const { play, called, visit } = this;
    const { camera } = visit.view.stage;
    const found = play.thing ? this.finder.find(play) : null;
    if (found) return found;
    if (called && 'ground' in called) return standingAt(called.ground, camera);
    return pointAt(called ? called.spot : { x: innerWidth / 2, y: innerHeight / 2 });
  }

  /** Puts everything that belongs to the world where the picture has just put the world. */
  private fasten(): void {
    const { visit, play, ring, hand, marks } = this;
    const { camera } = visit.view.stage;
    const at = ring ? this.ringAt : null;
    if (this.called && at && !at.isSeen) {
      // The eye has turned away from the place where somebody called.
      this.letGo();
    } else if (ring && at) {
      const { left, top, right, bottom } = this.corner.node.getBoundingClientRect();
      ring.layout(at, visit.run ? { left, top, right, bottom } : null);
    }
    const { thing, future } = hand;
    const isNear = this.scale === 'town' || this.scale === 'window';
    const isNew = thing && !play.tool && !isSame(thing, play.thing) && thing.kind !== 'sky';
    const piece = isNew && isNear ? pieceNear(visit, thing, future, hand.at) : null;
    const under = piece ? standingOf(piece, camera) : null;
    marks.show(at, under);
    if (under?.isSeen) {
      const { box } = under;
      const name = nameOf(visit, thing!, future);
      hand.whisperAt(name, '', (box.left + box.right) / 2, box.top);
    } else if (this.whispers) hand.whisperAt('', '', 0, 0);
    this.whispers = under?.isSeen === true;
    marks.aim(play.tool ? this.aims() : []);
    if (!play.tool) return;
    const canUse = thing && play.marks().some((mark) => isSame(mark.thing, thing));
    hand.hold(play.tool, canUse ? nameOf(visit, thing, future) : '');
  }

  private whispers = false;
  /** Whether the ring was called by a key, and takes the keyboard as soon as it can be seen. */
  private wantsKeyboard = false;

  /** Everything that the tool in the hand can be used on. */
  private aims(): Aim[] {
    const { visit, play } = this;
    return play.marks().flatMap(({ thing, x, y }) => {
      const piece = pieceNear(visit, thing, 0, { x, y });
      if (!piece) return [];
      const standing = standingOf(piece, visit.view.stage.camera);
      return [{ thing, name: `${play.tool} ${nameOf(visit, thing, 0)}`, standing }];
    });
  }

  protected override place(now: number): void {
    const seconds = Math.min(0.1, Math.max(0, now - this.last) / 1000);
    this.last = now;
    // A hand or the visit itself may have moved the eye to another of its places.
    const { scale } = this.play.eye;
    if (scale !== this.scale) {
      this.scale = scale;
      // What was opened at one of them has no place at the next.
      if (this.visit.run && !this.visit.awaited) this.letGo();
      this.touch();
    }
    if (this.wantedDay !== null) {
      this.visit.jumpTo(this.wantedDay);
      this.wantedDay = null;
      this.resumes = false;
    }
    const moves = [
      this.corner.advance(seconds),
      this.ring?.advance(seconds) ?? false,
      this.record.advance(seconds, this.corner.node),
      advancePresses(seconds),
    ].includes(true);
    if (this.wantsKeyboard && this.ring) this.wantsKeyboard = !this.ring.focus();
    if (moves || this.needsPlace) {
      this.needsPlace = false;
      this.fasten();
    }
    if (this.leaving.length === 0) return;
    for (const { ring } of this.leaving) {
      ring.advance(seconds);
      if (ring.isGone) ring.node.remove();
    }
    this.leaving = this.leaving.filter(({ ring }) => !ring.isGone);
  }

  /** The picture has been drawn, so the eye may have moved. */
  override drawOver(): void {
    const { visit } = this;
    const { chart } = this.over;
    // In the town there is nothing to write over the picture, so nothing is written at all.
    if (visit.other || visit.view.position < 0 || !chart.node.hidden) {
      const room = { left: 24, right: innerWidth - 24, top: 120, bottom: innerHeight - 24 };
      this.over.draw(room, '0px');
    }
    this.futures.place(visit.view.split);
    this.fasten();
  }
}
