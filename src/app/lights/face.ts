/**
 * The second face of the page: the picture fills the window, and everything that is said or done
 * stands on it as light in the dark. `docs/interface.md` has the rules and their reasons.
 */

import '@fontsource-variable/atkinson-hyperlegible-next';
import './lights.css';
import type { Report } from '../../core/colony/report.ts';
import type { ColonyState } from '../../core/colony/types.ts';
import { defaultColony } from '../../core/experiment.ts';
import { clamp } from '../../core/math.ts';
import { checkPlanet } from '../../core/planet/check.ts';
import { eclipseClock, starDirection } from '../../view/sky.ts';
import { colonyControls, planetControls } from '../controls.ts';
import { make } from '../dom.ts';
import type { Covered, Face, Page } from '../face.ts';
import { factRows, hourOf } from '../facts.ts';
import { takeHands } from '../hands.ts';
import { whatRemains, type Life } from '../lives.ts';
import { Over } from '../over.ts';
import { wayIn, written } from '../shared.ts';
import { Story, inNumbers } from '../story.ts';
import type { TimelineContent } from '../timeline.ts';
import { colonyToday } from '../today.ts';
import type { Said, Visit } from '../visit.ts';
import { wordsFor } from '../watching.ts';
import { questionList } from '../whatif.ts';
import { DayRing } from './day-ring.ts';
import { Moment } from './moment.ts';
import { sixLights } from './six.ts';
import { Strip, type Meant } from './strip.ts';
import { Worlds } from './worlds.ts';

/** How many times faster the years can pass. Each step lights one more light. */
const SPEEDS = [1, 3, 9];
/** Longest time in which the page moves a part of itself over the picture. */
const MOVING_MILLISECONDS = 700;

const button = (className: string, act: () => void, text = ''): HTMLButtonElement =>
  make('button', { class: className, text, attributes: { type: 'button' }, on: { click: act } });

/** Writes one sentence, or both of two futures, each with the name of its own. */
function write(place: HTMLElement, said: Said): void {
  if (typeof said === 'string') {
    if (place.textContent !== said) place.textContent = said;
    return;
  }
  place.replaceChildren(
    ...said.map(({ future, text }) =>
      make('span', { class: 'life' }, make('b', { text: `${future}: ` }), text),
    ),
  );
}

export class Lights implements Face {
  readonly canStepIn = true;
  private readonly visit: Visit;
  private readonly root = make('main', { class: 'lights' });

  // Who and where: the upper left corner.
  private readonly name = make('h1');
  private readonly line = make('p');
  private readonly residentName = make('h1');
  private readonly residentLine = make('p');
  private readonly heads = [
    make('div', { class: 'head' }, this.name, this.line),
    make('div', { class: 'head' }, this.residentName, this.residentLine),
  ] as const;
  private readonly words = new Map<Page, HTMLButtonElement>();
  private readonly otherWorlds = button('word', () => this.showWorlds(!this.choosing), 'Worlds');

  // What can be read and changed: a page below the name, opened by its word.
  private readonly pages: Record<Page, HTMLElement> = {
    planet: make('section', { class: 'page' }),
    colony: make('section', { class: 'page' }),
    story: make('section', { class: 'page' }),
  };
  private readonly room = make('div', { class: 'room' });
  private page: Page | null = null;
  private readonly facts = make('dl', { class: 'facts' });
  private readonly warnings = make('div', { class: 'warnings' });
  private readonly planetRows = make('div');
  private readonly today = make('dl', { class: 'facts' });
  private readonly begun = make('div');
  private readonly questions = make('div');
  private readonly story: Story;

  // The sky: the upper right corner.
  private readonly ring: DayRing;
  private readonly eclipse = button('word', () => this.visit.watchEclipse());
  private readonly sky = make('div', { class: 'sky' });
  /** The hours of light are asked for only when the planet has changed. */
  private ringOf: object | null = null;

  // Time and what can be done: the lower edge.
  private readonly moment: Moment;
  private readonly worlds: Worlds;
  private readonly strip: Strip;
  private readonly named = make('p', { class: 'strip-named' });
  private readonly main = button('main', () => this.visit.act());
  private readonly offers = make('div', { class: 'offers' });
  private readonly six = sixLights();
  private readonly playWords = make('span');
  private readonly play = make(
    'button',
    { class: 'play', attributes: { type: 'button' }, on: { click: () => this.visit.togglePlay() } },
    this.six.node,
    this.playWords,
  );
  private readonly speed = make('button', {
    class: 'speed',
    attributes: { type: 'button' },
    on: { click: () => this.changeSpeed() },
  });
  private readonly alone = button('alone', () => this.leaveOnlyLights());
  private readonly time = make('div', { class: 'time' }, this.play, this.speed, this.alone);
  private readonly foot = make('footer');
  private choosing = true;

  private readonly answer = make('div', { class: 'answer', attributes: { role: 'status' } });
  private readonly over: Over;
  private greeted: object | null = null;
  private last = performance.now();

  constructor(visit: Visit) {
    this.visit = visit;
    const { shared, view } = visit;
    this.over = new Over(visit);
    this.ring = new DayRing((share) => visit.chooseHour(share));
    this.strip = new Strip(
      {
        go: (day, meant) => this.goTo(day, meant),
        look: (meant, x) => this.nameMeant(meant, x),
      },
      view.calm,
    );
    this.story = new Story(
      (target) => visit.jumpTo(target),
      shared ? null : (question) => void visit.ask(question),
      (life) => visit.follow(life),
    );
    this.moment = new Moment(
      visit,
      () => this.openPage('story', true),
      (question) => void visit.ask(question),
    );
    this.worlds = new Worlds(visit, wayIn());
    this.build();
    takeHands(visit, () => {
      this.showResident();
      this.showActions();
    });
  }

  private build(): void {
    const { visit, pages, root } = this;
    document.documentElement.classList.add('with-lights');
    const words = make('nav', { class: 'words', attributes: { 'aria-label': 'Read and change' } });
    for (const [page, text] of [
      ['planet', 'World'],
      ['colony', 'Colony'],
      ['story', 'Story'],
    ] as const) {
      const word = button('word', () => this.openByHand(page), text);
      this.words.set(page, word);
      words.append(word);
    }
    words.append(this.otherWorlds);
    pages.planet.append(this.facts, this.warnings, this.planetRows);
    pages.colony.append(this.today, this.begun);
    pages.story.append(this.questions, this.story.node);
    if (visit.shared) this.planetRows.hidden = this.begun.hidden = true;
    this.room.append(pages.planet, pages.colony, pages.story);
    this.room.inert = true;
    this.sky.append(this.ring.node, this.eclipse);
    const spine = make('div', { class: 'spine' }, this.worlds.node, this.strip.node, this.named);
    const doing = make('div', { class: 'doing' }, this.main, this.offers, this.time);
    this.foot.append(spine, doing);
    root.append(
      make('header', {}, make('div', { class: 'heads' }, ...this.heads), words),
      this.room,
      this.sky,
      this.moment.node,
      this.foot,
      this.answer,
    );
    this.speed.append(...SPEEDS.map(() => make('i')));
    this.alone.append(...Array.from({ length: 5 }, () => make('i')));
    this.showSpeed();
    document.body.append(this.over.border, this.over.chart.node, root);
    addEventListener('keydown', (event) => this.press(event));
  }

  private press(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (root().contains('only-lights')) this.leaveOnlyLights();
      else if (this.page) this.close();
      return;
    }
    const isElsewhere = (event.target as HTMLElement).closest('button, a, input, [role=slider]');
    if (event.key === ' ' && !isElsewhere) {
      event.preventDefault();
      this.visit.togglePlay();
    }
  }

  // -------------------------------------------------------------------------
  // Pages

  private openByHand(page: Page): void {
    if (this.page === page && !this.visit.asking) this.close();
    else this.openPage(page, true);
  }

  /** The visit asks for the story whenever one begins. Here the moment tells it, not a page. */
  openPage(page: Page, byHand = false): void {
    if (!byHand || (page === 'story' && !this.visit.run)) {
      this.close();
      return;
    }
    if (this.visit.asking && page !== 'story') this.visit.closeQuestions();
    this.page = page;
    this.showPage();
    const node = this.pages[page];
    // The story ends beside the strip, where its latest moment has just been read.
    const report = node.querySelector<HTMLElement>('.report.open');
    if (page !== 'story' || this.visit.asking) node.scrollTop = 0;
    else node.scrollTop = report ? report.offsetTop - node.offsetTop : node.scrollHeight;
  }

  private close(): void {
    if (this.visit.asking) this.visit.closeQuestions();
    this.page = null;
    this.showPage();
  }

  private showPage(): void {
    const { page, room } = this;
    this.root.classList.toggle('reading', page !== null);
    room.inert = page === null;
    for (const [key, node] of Object.entries(this.pages) as [Page, HTMLElement][]) {
      node.classList.toggle('open', key === page);
      node.inert = key !== page;
      this.words.get(key)!.setAttribute('aria-expanded', String(key === page));
    }
    this.showToday();
    this.visit.keepDrawing(MOVING_MILLISECONDS);
  }

  /** Puts the worlds in the place of the strip, or the strip back in its own. */
  private showWorlds(choosing: boolean): void {
    this.choosing = choosing;
    this.root.classList.toggle('choosing', choosing);
    this.worlds.node.inert = !choosing;
    this.strip.node.inert = choosing;
    this.otherWorlds.setAttribute('aria-expanded', String(choosing));
    if (choosing) this.worlds.show(this.visit.base.id);
  }

  /** Takes everything away but the picture and the strip, or brings it back. */
  private leaveOnlyLights(): void {
    const only = root().toggle('only-lights');
    if (only) this.close();
    this.alone.setAttribute('aria-pressed', String(only));
    this.visit.keepDrawing(MOVING_MILLISECONDS);
  }

  private changeSpeed(): void {
    const { visit } = this;
    visit.speed = SPEEDS[(SPEEDS.indexOf(visit.speed) + 1) % SPEEDS.length]!;
    this.showSpeed();
  }

  private showSpeed(): void {
    const { speed } = this.visit;
    [...this.speed.children].forEach((light, i) =>
      light.classList.toggle('lit', SPEEDS[i]! <= speed),
    );
    const words = speed === 1 ? 'Years pass as they are read' : `${speed} times faster`;
    this.speed.setAttribute('aria-label', `Speed: ${words}`);
    this.speed.title = words;
  }

  // -------------------------------------------------------------------------
  // The strip

  private goTo(day: number, meant: Meant | null): void {
    const { visit } = this;
    visit.jumpTo(day);
    this.named.textContent = '';
    if (meant?.kind !== 'person') return;
    visit.introduce(meant.person, meant.future, this.strip.placeOfLight(meant));
  }

  /** Says whose light, or which moment, lies under the mouse. */
  private nameMeant(meant: Meant | null, x: number): void {
    const { run, other } = this.visit;
    const state = meant?.kind === 'person' && meant.future === 1 ? other?.state : run?.state;
    this.named.textContent =
      meant === null
        ? ''
        : meant.kind === 'mark'
          ? meant.text
          : (state?.people[meant.person]?.name ?? '');
    this.named.style.setProperty('--at', `${x}px`);
    this.named.classList.toggle('late', x > innerWidth * 0.6);
  }

  // -------------------------------------------------------------------------
  // What the visit tells

  showPlanet(words: string): void {
    const { base, shared } = this.visit;
    this.name.textContent = shared ? shared.experiment.colony.name : base.name;
    this.moment.greet(words);
    this.strip.clear();
    this.showSummary();
    this.showFacts();
    this.showControls();
    this.close();
    this.showWorlds(shared === null);
    this.worlds.show(base.id);
  }

  showFacts(): void {
    const { planet, facts } = this.visit;
    this.facts.replaceChildren(
      ...factRows(planet.parameters, facts).map(([label, value]) =>
        make('div', {}, make('dt', { text: label }), make('dd', { text: value })),
      ),
    );
    this.warnings.replaceChildren(
      ...checkPlanet(planet.parameters, facts, planet.companions).map((issue) =>
        make('p', { class: issue.severity, text: issue.message }),
      ),
    );
    this.ringOf = null;
  }

  showControls(): void {
    const { visit } = this;
    this.planetRows.replaceChildren(
      planetControls(visit.planet, visit.base, (parameters, resting) =>
        visit.changeParameters(parameters, resting),
      ),
    );
    this.showColonyControls();
  }

  showColonyControls(): void {
    const { colony, base, seed } = this.visit;
    this.begun.replaceChildren(
      make('h3', { text: 'What the first ship brings' }),
      colonyControls(colony, defaultColony(base, seed), seed, (next, luck) =>
        this.visit.changeColony(next, luck),
      ),
    );
  }

  private showToday(): void {
    const { run, other, day, lastDay } = this.visit;
    this.today.hidden = run === null;
    if (!run || this.page !== 'colony') return;
    const read = (one: { state: ColonyState; report: Report }): [string, string][] => [
      ...colonyToday(one.state, day),
      ...(day >= lastDay - 1 ? inNumbers(one.report) : []),
    ];
    // Where two futures differ, the second value belongs to the one with the change.
    const now = new Map(other && day > other.question.day ? read(other) : []);
    const rows = new Map(read(run));
    for (const label of now.keys()) if (!rows.has(label)) rows.set(label, '–');
    this.today.replaceChildren(
      ...[...rows].map(([label, value]) => {
        const then = now.get(label);
        const differs = then !== undefined && then !== value;
        return make(
          'div',
          {},
          make('dt', { text: label }),
          make('dd', { text: value }, differs && make('span', { class: 'other', text: then })),
        );
      }),
    );
  }

  showHour(): void {
    const { visit, ring, eclipse, sky } = this;
    const { view, clock, hasHours, eclipseHour, planet, facts } = visit;
    const days = view.skyLength;
    sky.classList.toggle('open', hasHours);
    sky.inert = !hasHours;
    const covered = eclipseClock(planet.parameters, facts);
    const content = {
      share: days > 0 ? view.skyDays / days : clock,
      words: days > 0 ? `Day ${Math.round(view.skyDays)}` : hourOf(clock),
      label: days > 0 ? 'Days in the sky' : 'Time of day',
      isDay: (share: number) => days > 0 || starDirection(planet.parameters, facts, share).y > 0,
      special: days > 0 ? null : covered,
    };
    if (this.ringOf !== planet && hasHours) {
      ring.showDay(content);
      this.ringOf = planet;
    }
    ring.show(content);
    eclipse.classList.toggle('open', eclipseHour !== null);
    eclipse.inert = eclipseHour === null;
    // The words stay while the button fades.
    if (covered !== null) eclipse.textContent = `The giant covers the sun at ${hourOf(covered)}`;
  }

  showActions(): void {
    const { visit, root, main } = this;
    const { run, shared, asking, watching, earlier } = visit;
    main.disabled = !visit.isMainReady;
    if (main.textContent !== visit.mainWords) main.textContent = visit.mainWords;
    main.hidden = shared !== null && run === null;
    root.classList.toggle('living', visit.running);
    root.classList.toggle('settled', run !== null);
    root.classList.toggle('outside', visit.isOutside);
    this.showOffers();
    this.time.classList.toggle('open', run !== null);
    this.time.inert = run === null;
    // The main action says the same.
    this.play.hidden = visit.isWaiting;
    this.six.show(watching.playing);
    const words = wordsFor(watching);
    if (this.playWords.textContent !== words) this.playWords.textContent = words;
    this.words.get('story')!.hidden = run === null;
    this.otherWorlds.hidden = (run === null && earlier === null) || shared !== null;
    this.story.node.hidden = run === null || asking;
    this.questions.hidden = !asking;
    this.over.showActions();
    this.moment.show();
    this.showHour();
  }

  /** Keeps a button for as long as it is offered, so that nobody loses the focus on it. */
  private showOffers(): void {
    const { offers } = this.visit;
    const known = new Map(
      [...this.offers.children].map((node) => [(node as HTMLElement).dataset['name'], node]),
    );
    const wanted = offers.map(({ name, text, disabled }) => {
      const old = known.get(name) as HTMLButtonElement | undefined;
      const node =
        old ?? button('word', () => this.visit.offers.find((offer) => offer.name === name)?.act());
      node.dataset['name'] = name;
      if (node.textContent !== text) node.textContent = text;
      node.disabled = disabled ?? false;
      return node;
    });
    const isSame =
      wanted.length === this.offers.childElementCount &&
      wanted.every((node, i) => this.offers.children[i] === node);
    if (!isSame) this.offers.replaceChildren(...wanted);
  }

  showSummary(): void {
    const { shared, summary } = this.visit;
    if (!shared) {
      write(this.line, summary);
      return;
    }
    if (this.greeted !== shared.greeting) this.line.replaceChildren(written(shared.greeting));
    this.greeted = shared.greeting;
  }

  showResident(): void {
    const { resident, isLeavingWindow } = this.visit;
    if (!resident || (isLeavingWindow && this.residentName.textContent)) return;
    this.residentName.textContent = resident.name;
    write(this.residentLine, resident.text);
  }

  /** Writes the answer beside what was pointed at. */
  showAnswer(): void {
    const { answer, answerPlace } = this.visit;
    this.answer.classList.toggle('open', answer !== null);
    if (!answer) return;
    this.answer.replaceChildren(make('p', { text: answer.text }));
    const { x, y } = answerPlace ?? { x: innerWidth / 2, y: innerHeight / 2 };
    this.answer.style.left = `${x}px`;
    this.answer.style.top = `${y}px`;
    this.answer.classList.toggle('leftward', x > innerWidth * 0.55);
    this.answer.classList.toggle('upward', y > innerHeight * 0.45);
  }

  showQuestions(): void {
    const { visit } = this;
    if (!visit.run || !visit.asking) return;
    this.questions.replaceChildren(
      questionList(
        visit.questions,
        (question) => void visit.ask(question),
        () => this.close(),
      ),
    );
  }

  showYears(content: TimelineContent): void {
    this.showWorlds(false);
    this.strip.show(content);
  }

  showEarlierYears(state: ColonyState): void {
    this.strip.showEarlier(state);
  }

  tell(earlier?: Report): void {
    const { state, report, telling } = this.visit.run!;
    if (this.visit.shared) this.story.showSoFar(state, telling.beats);
    else this.story.show(state, report, telling.beats, earlier);
  }

  tellBoth(answer: HTMLElement): void {
    const { run, other, overDay } = this.visit;
    this.story.showInstead(run!.state, overDay, other!.telling.beats, answer);
    this.close();
  }

  tellLife(life: Life): void {
    const { visit } = this;
    const { state } = visit.run!;
    const remains = make('p', { text: whatRemains(state, state.people[life.person]!) });
    const inner = make('div', {}, make('h2', { text: life.name }), remains);
    this.story.showInstead(state, visit.lastDay, life.moments, inner);
    this.close();
  }

  move(day: number): void {
    this.strip.move(day);
    this.story.move(day);
    this.moment.show();
    this.showToday();
  }

  fail(words: string): void {
    this.moment.greet(words);
  }

  // -------------------------------------------------------------------------
  // The picture

  covered(): Covered {
    const isWide = innerWidth > 760;
    const { right, top } = this.room.getBoundingClientRect();
    const foot = this.foot.getBoundingClientRect().top;
    const below = root().contains('only-lights') ? 0 : (innerHeight - foot) / innerHeight;
    if (isWide) return { left: clamp(right / innerWidth, 0, 0.5), bottom: clamp(below, 0, 0.4) };
    const page = clamp((innerHeight - top) / innerHeight, 0, 0.62);
    return { left: 0, bottom: Math.max(page, clamp(below, 0, 0.5)) };
  }

  follow(now: number): void {
    const seconds = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.strip.advance(seconds);
    const turned = this.visit.nearness;
    // The name of the world leaves upward while the name behind the window comes from below.
    const [world, resident] = this.heads;
    const shown = String(turned);
    if (this.root.dataset['near'] === shown) return;
    this.root.dataset['near'] = shown;
    world.style.opacity = String(1 - clamp(turned * 2, 0, 1));
    world.style.transform = `translateY(${-turned * 28}px)`;
    resident.style.opacity = String(clamp(turned * 2 - 1, 0, 1));
    resident.style.transform = `translateY(${(1 - turned) * 28}px)`;
    world.style.visibility = turned >= 1 ? 'hidden' : 'visible';
    resident.style.visibility = turned <= 0 ? 'hidden' : 'visible';
  }

  drawOver(): void {
    const { left } = this.visit.view.covered;
    const style = getComputedStyle(this.root);
    const edge = parseFloat(style.paddingLeft);
    const floor = this.foot.getBoundingClientRect().top;
    const room = {
      left: Math.max(edge, left * innerWidth + edge),
      right: innerWidth - edge,
      top: edge + 90,
      bottom: floor - edge / 2,
    };
    this.over.draw(room, `${innerHeight - floor}px`);
  }
}

/** The classes of the whole page. */
function root(): DOMTokenList {
  return document.documentElement.classList;
}
