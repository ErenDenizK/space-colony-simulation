/** The first face of the page: a sheet beside the picture, with three pages. */

import '@fontsource-variable/atkinson-hyperlegible-next';
import './sheet.css';
import type { ColonyState } from '../core/colony/types.ts';
import type { Report } from '../core/colony/report.ts';
import { defaultColony } from '../core/experiment.ts';
import { clamp } from '../core/math.ts';
import { checkPlanet } from '../core/planet/check.ts';
import { FIRST_WORLD, PRESETS } from '../core/planet/presets.ts';
import { eclipseClock } from '../view/sky.ts';
import { Chart } from './chart.ts';
import { colonyControls, planetControls } from './controls.ts';
import { make } from './dom.ts';
import type { Covered, Face, Page } from './face.ts';
import { factRows, hourOf } from './facts.ts';
import { remarks, type Remark } from './far.ts';
import { takeHands } from './hands.ts';
import { whatRemains, type Life } from './lives.ts';
import { wayIn, written } from './shared.ts';
import { Story, inNumbers } from './story.ts';
import { Timeline, type TimelineContent } from './timeline.ts';
import { colonyToday } from './today.ts';
import type { OfferName, Said, Visit } from './visit.ts';
import { wordsFor } from './watching.ts';
import { questionList } from './whatif.ts';

const OFFERS: readonly OfferName[] = [
  'space',
  'another window',
  'follow',
  'let go',
  'new planet',
  'what if',
  'other luck',
  'undo',
];

/** Writes one sentence, or both of two futures, each with the name of its own. */
function write(place: HTMLElement, said: Said): void {
  if (typeof said === 'string') {
    if (place.textContent !== said) place.textContent = said;
    return;
  }
  place.replaceChildren(
    ...said.map(({ future, text }) =>
      make('span', { class: 'life' }, make('span', { class: 'future', text: `${future}: ` }), text),
    ),
  );
}

export class Sheet implements Face {
  private readonly visit: Visit;
  private readonly sheet = make('main', { attributes: { id: 'sheet' } });
  /** Whether the sheet lies below the picture, as in sheet.css. */
  private readonly upright = matchMedia('(max-width: 760px) and (max-aspect-ratio: 1)');

  private readonly planetName = make('h1');
  private readonly planetSummary = make('p');
  private readonly residentName = make('h1');
  private readonly residentLife = make('p');
  /** What the picture answers when somebody points at it. It takes the place of the line above it. */
  private readonly answerLine = make('p', {
    class: 'answer',
    attributes: { 'aria-live': 'polite' },
  });
  private readonly heads = [
    make('div', { class: 'head' }, this.planetName, this.planetSummary),
    make('div', { class: 'head' }, this.residentName, this.residentLife),
  ] as const;
  /** Heights of the two heads. The room above the tabs grows from one to the other on the way down. */
  private readonly headHeights: [number, number] = [0, 0];
  private readonly headRoom = make('div', { class: 'heads' }, ...this.heads);

  private readonly choices = new Map<string, HTMLButtonElement>();
  private readonly another = make('button', {
    class: 'imagine',
    text: 'Imagine a new one',
    attributes: { type: 'button' },
    on: { click: () => this.visit.imagine() },
  });

  private readonly pages: Record<Page, HTMLElement> = {
    planet: make('section', { class: 'page' }),
    colony: make('section', { class: 'page' }),
    story: make('section', { class: 'page' }),
  };
  private readonly tabs = new Map<Page, HTMLButtonElement>();
  /** What the planet is like. While a colony is told, the first page says it, and not the head. */
  private readonly about = make('p', { class: 'about' });
  private readonly factList = make('dl', { class: 'facts' });
  private readonly warnings = make('div', { class: 'warnings' });
  private readonly planetRows = make('div');
  private readonly purpose = make('p', { class: 'purpose' });
  private readonly today = make('dl', { class: 'facts' });
  private readonly begun = make('div');
  private readonly story: Story;
  private readonly questions = make('div');
  private readonly emptyStory = make('p', {
    class: 'hint',
    text: 'Nobody has settled here yet. The story begins when the first people land.',
  });

  private readonly timeline = new Timeline((target) => this.visit.jumpTo(target));
  private readonly playButton = make('button', {
    class: 'quiet play',
    attributes: { type: 'button' },
    on: { click: () => this.visit.togglePlay() },
  });
  private readonly hourSlider = make('input', {
    attributes: { type: 'range', min: '0', max: '240', step: '1', 'aria-label': 'Time of day' },
    on: { input: () => this.visit.chooseHour(Number(this.hourSlider.value) / 240) },
  });
  private readonly hourWords = make('span');
  private readonly hourRow = make('label', { class: 'hour' }, this.hourWords, this.hourSlider);
  private readonly eclipseButton = make('button', {
    class: 'quiet eclipse',
    attributes: { type: 'button' },
    on: { click: () => this.visit.watchEclipse() },
  });
  private readonly mainButton = make('button', {
    class: 'main',
    attributes: { type: 'button' },
    on: { click: () => this.visit.act() },
  });
  private readonly offerButtons = new Map<OfferName, HTMLButtonElement>();
  private readonly foldButton = make('button', {
    class: 'fold',
    attributes: {
      type: 'button',
      'aria-label': 'Fold the sheet away',
      'aria-expanded': 'true',
    },
    on: { click: () => this.fold() },
  });
  private readonly history = make('div', { class: 'history' }, make('div', {}, this.timeline.node));
  private readonly body = make('div', { class: 'pages' });

  // What stays in reach while the sheet is folded away.
  private readonly smallWords = make('span');
  private readonly smallButton = make('button', {
    attributes: { type: 'button' },
    on: { click: () => this.visit.act() },
  });
  private readonly small = make('div', { class: 'small' }, this.smallButton, this.smallWords);

  /** What is written over the picture once the eye is on its way out. */
  private readonly chart = new Chart();
  private said: Remark[] = [];

  /** The line between two futures. It can be moved, so that either can be seen whole. */
  private readonly borderNow = make('span');
  private readonly borderLine: HTMLElement;
  /** What the page has said on top last in the shared colony. */
  private greeted: object | null = null;

  constructor(visit: Visit) {
    this.visit = visit;
    const { shared } = visit;
    this.story = new Story(
      (target) => visit.jumpTo(target),
      shared ? null : (question) => void visit.ask(question),
      (life) => visit.follow(life),
    );
    this.borderLine = this.makeBorder();
    this.build();
    takeHands(visit, () => {
      this.showResident();
      this.showActions();
    });
  }

  private build(): void {
    const { visit, sheet, pages } = this;
    const { shared } = visit;
    const headWatch = new ResizeObserver(() => {
      this.heads.forEach((head, i) => (this.headHeights[i] = head.offsetHeight));
      visit.redraw();
    });
    for (const head of this.heads) headWatch.observe(head);

    for (const preset of PRESETS)
      this.choices.set(
        preset.id,
        make('button', {
          text: preset.name.replace('The s', 'S').replace(/,.*/, ''),
          attributes: { type: 'button' },
          on: { click: () => void visit.showPlanet(preset) },
        }),
      );
    const elsewhere = (text: string, href: string): HTMLElement =>
      make('a', { text, attributes: { href } });
    // Whoever is alive just now stands above the worlds that somebody can settle.
    const alive = wayIn();
    const switcher = make(
      'nav',
      { class: 'switcher', attributes: { 'aria-label': 'Planets' } },
      ...(shared
        ? [elsewhere('Settle a planet yourself', `?planet=${FIRST_WORLD}`)]
        : [alive ? elsewhere(alive, '?shared') : null, ...this.choices.values(), this.another]),
    );

    const tabRow = make('div', { class: 'tabs' });
    for (const [key, label] of [
      ['planet', 'Planet'],
      ['colony', 'Colony'],
      ['story', 'Story'],
    ] as const) {
      const button = make('button', {
        text: label,
        attributes: { type: 'button' },
        on: { click: () => this.openPage(key) },
      });
      this.tabs.set(key, button);
      tabRow.append(button);
    }
    const origins = make('p', {
      class: 'origins',
      text: 'All of this is derived from the values below.',
    });
    pages.planet.append(
      this.about,
      this.factList,
      origins,
      this.warnings,
      this.purpose,
      this.planetRows,
    );
    pages.colony.append(this.today, this.begun);
    pages.story.append(this.emptyStory, this.questions, this.story.node);
    if (shared) this.planetRows.hidden = this.begun.hidden = origins.hidden = true;

    this.timeline.node.querySelector('.timeline-words')!.append(this.playButton);
    for (const name of OFFERS)
      this.offerButtons.set(
        name,
        make('button', {
          class: name === 'new planet' ? 'quiet onward' : 'quiet',
          attributes: { type: 'button' },
          on: { click: () => visit.offers.find((offer) => offer.name === name)?.act() },
        }),
      );
    const footer = make(
      'footer',
      {},
      this.history,
      this.hourRow,
      this.eclipseButton,
      make('div', { class: 'actions' }, this.mainButton),
      make('div', { class: 'others' }, ...this.offerButtons.values()),
    );
    this.body.append(pages.planet, pages.colony, pages.story);
    sheet.append(switcher, this.headRoom, tabRow, this.body, footer, this.foldButton);
    document.body.append(this.borderLine, this.chart.node, sheet, this.small);
  }

  private makeBorder(): HTMLElement {
    const { visit } = this;
    const line = make(
      'div',
      {
        class: 'border',
        attributes: {
          role: 'slider',
          tabindex: '0',
          'aria-label': 'Border between the two futures',
          'aria-valuemin': '0',
          'aria-valuemax': '100',
        },
        on: {
          pointerdown: (event) => line.setPointerCapture(event.pointerId),
          pointermove: (event) => {
            if (!line.hasPointerCapture(event.pointerId)) return;
            const { left } = visit.view.covered;
            visit.moveBorder((event.clientX / innerWidth - left) / (1 - left));
          },
          keydown: (event) => {
            const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
            if (step !== 0) visit.moveBorder(visit.border + step * 0.05);
          },
        },
      },
      make('span', { text: 'As it was' }),
      this.borderNow,
    );
    line.hidden = true;
    return line;
  }

  showPlanet(words: string): void {
    const { base, shared } = this.visit;
    this.purpose.textContent = words;
    for (const [id, button] of this.choices)
      button.setAttribute('aria-current', String(id === base.id));
    this.another.setAttribute('aria-current', String(!this.choices.has(base.id)));
    this.planetName.textContent = shared ? shared.experiment.colony.name : base.name;
    this.about.textContent = base.summary;
    this.showSummary();
    this.showFacts();
    this.showControls();
    this.openPage('planet');
    this.body.scrollTop = 0;
  }

  showFacts(): void {
    const { planet, facts } = this.visit;
    this.factList.replaceChildren(
      ...factRows(planet.parameters, facts).map(([label, value]) =>
        make('div', {}, make('dt', { text: label }), make('dd', { text: value })),
      ),
    );
    this.warnings.replaceChildren(
      ...checkPlanet(planet.parameters, facts, planet.companions).map((issue) =>
        make('p', { class: issue.severity, text: issue.message }),
      ),
    );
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
    if (!run || !this.pages.colony.classList.contains('open')) return;
    const read = ({
      state,
      report,
    }: {
      state: ColonyState;
      report: Report;
    }): [string, string][] => [
      ...colonyToday(state, day),
      ...(day >= lastDay - 1 ? inNumbers(report) : []),
    ];
    // Where two futures differ, the second value belongs to the one with the change.
    const now = new Map(other && day > other.question.day ? read(other) : []);
    const rows = new Map(read(run));
    for (const label of now.keys()) if (!rows.has(label)) rows.set(label, '–');
    this.today.replaceChildren(
      ...[...rows].map(([label, value]) =>
        make(
          'div',
          {},
          make('dt', { text: label }),
          make(
            'dd',
            { text: value },
            now.has(label) &&
              now.get(label) !== value &&
              make('span', { class: 'other', text: now.get(label)! }),
          ),
        ),
      ),
    );
  }

  openPage(next: Page, fromTheTop = false): void {
    this.sheet.dataset['page'] = next;
    for (const [key, node] of Object.entries(this.pages) as [Page, HTMLElement][]) {
      node.classList.toggle('open', key === next);
      node.inert = key !== next;
      this.tabs.get(key)!.setAttribute('aria-current', String(key === next));
    }
    if (fromTheTop) this.pages[next].scrollTop = 0;
    this.showToday();
  }

  private fold(): void {
    const folded = this.sheet.classList.toggle('folded');
    this.showActions();
    this.foldButton.setAttribute('aria-expanded', String(!folded));
    this.foldButton.setAttribute('aria-label', folded ? 'Open the sheet' : 'Fold the sheet away');
    // Keep drawing while the sheet slides, so that the picture moves along.
    this.visit.keepDrawing(700);
  }

  showHour(): void {
    const { visit, hourSlider, eclipseButton } = this;
    const { view, clock, hasHours, eclipseHour } = visit;
    const days = view.skyLength;
    this.hourRow.classList.toggle('open', hasHours);
    hourSlider.disabled = !hasHours;
    hourSlider.setAttribute('aria-label', days > 0 ? 'Days in the sky' : 'Time of day');
    hourSlider.value = String(Math.round((days > 0 ? view.skyDays / days : clock) * 240));
    eclipseButton.classList.toggle('open', eclipseHour !== null);
    eclipseButton.inert = eclipseHour === null;
    // The words stay while the button folds away.
    const covered = eclipseClock(visit.planet.parameters, visit.facts);
    if (covered !== null)
      eclipseButton.textContent = `The giant covers the sun at ${hourOf(covered)}`;
    this.hourWords.textContent = days > 0 ? `Day ${Math.round(view.skyDays)}` : hourOf(clock);
  }

  showActions(): void {
    const { visit, sheet, small } = this;
    const { run, earlier, isDown, asking, shared, isOver } = visit;
    this.mainButton.disabled = !visit.isMainReady;
    this.mainButton.textContent = this.smallButton.textContent = visit.mainWords;
    this.mainButton.hidden = shared !== null && run === null;
    sheet.classList.toggle('settled', run !== null);
    sheet.classList.toggle('over', isOver && !isDown);
    sheet.classList.toggle('changed', run === null && earlier !== null);
    const { offers } = visit;
    for (const [name, button] of this.offerButtons) {
      const offer = offers.find((one) => one.name === name);
      button.hidden = !offer;
      if (!offer) continue;
      button.textContent = offer.text;
      button.disabled = offer.disabled ?? false;
    }
    sheet.classList.toggle('reaching', !run && offers.some(({ name }) => name === 'space'));
    this.showHour();
    small.classList.toggle('open', run !== null && sheet.classList.contains('folded'));
    small.inert = !small.classList.contains('open');
    this.today.hidden = run === null;
    this.history.classList.toggle('open', run !== null || earlier !== null);
    // The main button says the same.
    this.playButton.hidden = run === null || visit.isWaiting;
    this.playButton.textContent = wordsFor(visit.watching);
    this.about.hidden = run === null;
    this.emptyStory.hidden = run !== null;
    this.story.node.hidden = run === null || asking;
    this.questions.hidden = !asking;
    this.borderLine.hidden = visit.other === null;
  }

  showSummary(): void {
    const { shared, summary } = this.visit;
    if (!shared) {
      write(this.planetSummary, summary);
      return;
    }
    if (this.greeted !== shared.greeting)
      this.planetSummary.replaceChildren(written(shared.greeting));
    this.greeted = shared.greeting;
  }

  showResident(): void {
    const { visit, residentName } = this;
    const { answer, resident, isLeavingWindow } = visit;
    if (resident && !(isLeavingWindow && residentName.textContent)) {
      residentName.textContent = resident.name;
      write(this.residentLife, resident.text);
    }
    this.smallWords.textContent =
      answer?.text ?? (visit.view.position > 0.77 ? residentName.textContent : this.timeline.words);
  }

  showAnswer(): void {
    const { answer, view } = this.visit;
    const near = view.position > 0.77 ? 1 : 0;
    if (answer) this.heads[near].append(this.answerLine);
    this.answerLine.textContent = answer?.text ?? '';
    this.planetSummary.hidden = answer !== null && near === 0;
    this.residentLife.hidden = answer !== null && near === 1;
  }

  showQuestions(): void {
    const { visit } = this;
    if (!visit.run || !visit.asking) return;
    this.questions.replaceChildren(
      questionList(
        visit.questions,
        (question) => void visit.ask(question),
        () => visit.closeQuestions(),
      ),
    );
  }

  showYears(content: TimelineContent): void {
    this.timeline.show(content);
  }

  showEarlierYears(state: ColonyState): void {
    this.timeline.showEarlier(state);
  }

  tell(earlier?: Report): void {
    const { state, report, telling } = this.visit.run!;
    if (this.visit.shared) this.story.showSoFar(state, telling.beats);
    else this.story.show(state, report, telling.beats, earlier);
  }

  tellBoth(answer: HTMLElement): void {
    const { run, other, overDay } = this.visit;
    this.story.showInstead(run!.state, overDay, other!.telling.beats, answer);
    this.borderNow.textContent = other!.question.label;
  }

  tellLife(life: Life): void {
    const { visit } = this;
    const { state } = visit.run!;
    this.story.showInstead(
      state,
      visit.lastDay,
      life.moments,
      make(
        'div',
        {},
        make('h2', { text: life.name }),
        make('p', { text: whatRemains(state, state.people[life.person]!) }),
        make(
          'p',
          {},
          make('button', {
            class: 'quiet',
            text: 'Back to the whole story',
            attributes: { type: 'button' },
            on: { click: () => visit.letGo() },
          }),
        ),
      ),
    );
  }

  move(day: number): void {
    this.timeline.move(day);
    this.story.move(day);
    this.showToday();
  }

  fail(words: string): void {
    this.purpose.textContent = words;
    this.openPage('planet');
  }

  covered(): Covered {
    const bounds = this.sheet.getBoundingClientRect();
    if (!this.upright.matches) return { left: clamp(bounds.right / innerWidth, 0, 0.6), bottom: 0 };
    return { left: 0, bottom: clamp((innerHeight - bounds.top) / innerHeight, 0, 0.7) };
  }

  follow(): void {
    const { heads, headHeights } = this;
    const turned = this.visit.nearness;
    const [above, below] = headHeights;
    this.headRoom.style.height = `${above + (below - above) * turned}px`;
    heads[0].style.transform = `translateY(${-turned * above}px)`;
    heads[1].style.transform = `translateY(${(1 - turned) * above}px)`;
    heads[0].style.visibility = turned >= 1 ? 'hidden' : 'visible';
    heads[1].style.visibility = turned <= 0 ? 'hidden' : 'visible';
    this.sheet.classList.toggle('near', turned > 0);
  }

  /** Puts the border, orbits, names, and sentences where the picture has just put the rest. */
  drawOver(): void {
    const { visit, borderLine, chart } = this;
    const { view, facts, run, day } = visit;
    const { left, bottom } = view.covered;
    if (visit.other) {
      borderLine.style.left = `${view.split * 100}%`;
      borderLine.style.bottom = `${bottom * 100}%`;
      borderLine.setAttribute('aria-valuenow', String(Math.round(visit.border * 100)));
    }
    const seen = view.chart(innerWidth / innerHeight);
    // A planet that slides out of the picture takes its own words along.
    if (seen && view.slide === 0) this.said = remarks(facts, run?.state ?? null, day, view.homeAu);
    const edge = innerWidth > 760 ? 28 : 20;
    // What stands above the lower edge: the few words of a folded sheet, or the tab that folds it.
    const folded = this.small.classList.contains('open') ? 48 : bottom > 0 ? 16 : 0;
    chart.node.style.opacity = String(Math.max(0, 1 - Math.abs(view.slide) * 3));
    chart.show(seen, this.said, innerWidth, innerHeight, {
      left: left * innerWidth + edge,
      right: innerWidth - edge,
      top: edge,
      bottom: (1 - bottom) * innerHeight - edge - folded,
    });
  }
}
