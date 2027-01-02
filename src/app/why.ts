/**
 * Lets a visitor find out why a colony ended, by living its past again.
 *
 * One question looks for whatever decided it. The others doubt a single step of the trail. Each
 * answer grows below its question: a dot is a town, and it stands at the year of its end.
 */

import {
  sayCause,
  sayCauseInShort,
  sayFindings,
  sayPhase,
  sayUnsolved,
  whatHoldingOnMeans,
  type Ended,
  type Turn,
} from '../core/colony/cause-words.ts';
import { isSettled, LONGER_DAYS, whatDecided, type Findings } from '../core/colony/causes.ts';
import { promiseOf, SUSPECT, type Phase } from '../core/colony/inquiry.ts';
import type { CauseStep } from '../core/colony/report.ts';
import type { Life } from '../core/colony/second-lives.ts';
import { DAYS_PER_YEAR, type ColonyEvent, type ColonyState } from '../core/colony/types.ts';
import { undoingOf, type Undoing } from '../core/colony/undo.ts';
import { make } from './dom.ts';
import type { Progress, Search } from './search.ts';
import { Row } from './whatif.ts';

/** What the search needs of itself, so that a test can stand in for it. */
export type Doubt = Pick<
  Search,
  'ask' | 'rest' | 'stop' | 'findings' | 'phase' | 'causeOf' | 'suggest'
>;

/** Milliseconds between two pictures of an answer that grows, and between two looks at the page. */
const DRAW_EVERY = 120;
const LOOK_EVERY = 400;

/** Dots that stand on each other. More of them would push the words out of the page. */
const TALLEST = 5;

const yearOf = (day: number): number => Math.floor(day / DAYS_PER_YEAR);
/** One line of an answer. An event stands beside its year, and below it what came of it. */
const lineOf = (line: string | Turn): HTMLElement =>
  typeof line === 'string'
    ? make('p', { text: line })
    : make(
        'p',
        { class: 'turn' },
        make('span', { class: 'when', text: `Year ${line.year}` }),
        ' ',
        make('span', { class: 'what', text: line.text }),
        ' ',
        make('span', { class: 'counts', text: line.counts }),
      );

/** Whether somebody can see a part of the page. */
function isInWindow(node: HTMLElement): boolean {
  if (!node.isConnected) return false;
  if (node.checkVisibility && !node.checkVisibility({ visibilityProperty: true })) return false;
  const { left, right, top, bottom } = node.getBoundingClientRect();
  return right > 0 && bottom > 0 && left < innerWidth && top < innerHeight;
}

/** One question with room for its answer below. */
class Question {
  readonly node: HTMLElement;
  /** What is known for good, or what the search does. It is read aloud when it changes. */
  private readonly words = make('div', { class: 'told', attributes: { 'aria-live': 'polite' } });
  /** Where the dots grow. They change many times, so nobody reads them aloud. */
  private readonly rows = make('div', { class: 'lucks' });
  private readonly meaning = make('p', { class: 'meaning-of-dots' });
  private readonly after = make('div', { class: 'after' });
  private readonly button: HTMLButtonElement;
  private readonly known = new Map<string, Row>();
  private written = '';
  private isClosed = false;

  constructor(text: string, look: string, hint: string, ask: () => void) {
    this.button = make(
      'button',
      {
        class: look,
        attributes: { type: 'button' },
        on: {
          click: () => {
            // It keeps the focus of the keyboard, so it is never taken away.
            if (!this.isClosed) ask();
          },
        },
      },
      text,
    );
    this.node = make(
      'div',
      { class: 'question' },
      hint !== '' && make('p', { class: 'hint', text: hint }),
      this.button,
      this.words,
      this.rows,
      this.meaning,
      this.after,
    );
  }

  focus(): void {
    this.button.focus({ preventScroll: true });
    this.node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /** Once somebody has searched the whole past, no step is a better guess than another. */
  dropHint(): void {
    this.node.classList.add('no-hint');
  }

  /** The question has been asked, and can be asked again only if nobody has answered it. */
  close(isClosed: boolean): void {
    this.isClosed = isClosed;
    this.node.classList.toggle('asked', isClosed);
    this.button.setAttribute('aria-disabled', String(isClosed));
  }

  say(lines: readonly (string | Turn)[]): void {
    const text = JSON.stringify(lines);
    if (text === this.written) return;
    this.written = text;
    this.words.replaceChildren(...lines.map(lineOf));
  }

  /** Shows rows of towns by their names, from one day to another, and says what a dot means. */
  draw(
    rows: readonly (readonly [string, readonly Life[], number])[],
    to: number,
    meaning: string,
  ): void {
    const shown = rows.filter(([, lives]) => lives.length > 0);
    this.meaning.textContent = shown.length > 0 ? meaning : '';
    this.rows.replaceChildren(
      ...shown.map(([label, lives, from]) => {
        const row = this.known.get(label) ?? new Row(label, TALLEST);
        this.known.set(label, row);
        row.show(
          lives.map(({ livesOn, day }) => ({ alive: livesOn, day, people: 0 })),
          from,
          to,
        );
        return row.node;
      }),
    );
  }

  put(...nodes: HTMLElement[]): void {
    this.after.replaceChildren(...nodes);
  }
}

export class Why {
  /** "Nobody knows yet why Kestrel ended", until somebody has found out. */
  readonly headline: HTMLElement;
  /** The question about the whole past, which stands above everything else. */
  readonly whole: HTMLElement;
  private readonly wholeQuestion: Question;
  private readonly town: Ended;
  private readonly state: ColonyState;
  private readonly page: HTMLElement;
  private readonly begin: () => Doubt;
  private search: Doubt | null = null;
  /** The questions beside the steps of the trail, by the event that they take out. */
  private readonly steps = new Map<number, Question>();
  /** Beside which step each of them stands. The ship that comes for them follows from a vote. */
  private readonly places = new Map<number, number>();
  private readonly event = (undoing: Undoing): ColonyEvent => this.state.log[undoing.event]!;
  private growing: Question | null = null;
  /** Whether something broke. Then only a hand on the question begins again. */
  private hasFailed = false;
  private drawnAt = -Infinity;
  private watch: ReturnType<typeof setInterval> | undefined;
  private readonly look = (): void => this.search?.rest(!this.isSeen);
  /** Whether the search for whatever decided it is over. */
  private isSolved = false;
  /** Hears what the open search knows, whenever it knows more. */
  onFindings: (findings: Findings, phase: Phase, isDone: boolean) => void = () => {};
  /** Hears that the open search broke off, and that nobody will know. */
  onFailure: () => void = () => {};
  /** What the open search has told last, for whoever begins to listen later. */
  latest: Parameters<Why['onFindings']> | null = null;
  /** Another place on the page that shows what the search finds, beside the story. */
  place: HTMLElement | null = null;
  /** What most likely decided it among the steps of the trail, if any of them promises it. */
  private readonly first: number | null;

  /** `page` is what has to be seen while lives are lived. */
  constructor(
    state: ColonyState,
    name: string,
    chain: readonly CauseStep[],
    page: HTMLElement,
    begin: () => Doubt,
  ) {
    this.state = state;
    this.town = { name, day: state.outcome?.day ?? state.clock.day };
    this.page = page;
    this.begin = begin;
    this.headline = make('h2', {
      text: sayUnsolved(this.town),
      attributes: { 'aria-live': 'polite' },
    });
    const whole = (this.wholeQuestion = new Question('What decided it?', 'ask-whole', '', () =>
      this.askWhole(whole),
    ));
    whole.say(['The town lives its past again, many times, each time with other luck.']);
    this.whole = whole.node;
    const questions = new Map<string, number>();
    const doubtful = chain.flatMap(({ event }) => {
      const undoing = event === null ? null : undoingOf(state, state.log[event]!);
      if (!undoing) return [];
      const isKnown = this.places.has(undoing.event);
      // A store that runs low and then empty is one question. It stands beside the earlier step.
      const same = undoing.isGift ? questions.get(undoing.question) : undefined;
      if (same !== undefined && !isKnown) this.places.delete(same);
      questions.set(undoing.question, undoing.event);
      if (!isKnown || event === undoing.event) this.places.set(undoing.event, event!);
      return isKnown ? [] : [undoing];
    });
    const offered = doubtful.filter(({ event }) => this.places.has(event));
    const [best] = offered
      .map((undoing) => ({ undoing, promise: promiseOf(this.event(undoing)) }))
      // The last deaths and breakdowns hardly ever decided anything, so nobody is sent there.
      .filter(({ promise }) => promise >= SUSPECT)
      .sort((a, b) => b.promise - a.promise);
    this.first = best && offered.length > 1 ? best.undoing.event : null;
  }

  /** The question beside a step of the trail, or null where nothing can be taken out. */
  offerFor(id: number | null): HTMLElement | null {
    const event = id === null ? undefined : this.state.log[id];
    const undoing = event ? undoingOf(this.state, event) : null;
    if (!undoing || this.places.get(undoing.event) !== id) return null;
    const known = this.steps.get(undoing.event);
    if (known) return known.node;
    const hint = undoing.event === this.first ? 'Best asked first' : '';
    const question = new Question(undoing.question, 'ask-step', hint, () =>
      this.askAbout(question, undoing),
    );
    this.steps.set(undoing.event, question);
    return question.node;
  }

  /** Whether this asks about a colony. What it has found out stays true, whatever is shown. */
  isAbout(state: ColonyState): boolean {
    return this.state === state;
  }

  /** What is known about the end, or null as long as nobody has found out. */
  get verdict(): string | null {
    return this.isSolved ? this.headline.textContent : null;
  }

  /** Lets everybody go who works for an answer. It can be asked for again. */
  stop(): void {
    clearInterval(this.watch);
    if (this.watch !== undefined) document.removeEventListener('visibilitychange', this.look);
    this.watch = undefined;
    this.search?.stop();
    this.growing?.close(false);
    this.growing?.say(['You left before this was known.']);
    this.growing = null;
  }

  /** Asks what decided it, unless somebody has asked already or asks something else just now. */
  findOut(): void {
    if (!this.isSolved && !this.growing && !this.hasFailed) this.askWhole(this.wholeQuestion);
  }

  /** Whether somebody can see the page of the story, or the other place, wherever it is scrolled to. */
  private get isSeen(): boolean {
    return !document.hidden && [this.page, this.place].some((node) => node && isInWindow(node));
  }

  private ask(
    question: Question,
    event: ColonyEvent | null,
    tell: (search: Doubt, progress: Progress) => void,
  ): void {
    if (this.growing && this.growing !== question) {
      this.growing.close(false);
      this.growing.say(['You asked something else before this was known.']);
    }
    this.growing = question;
    question.close(true);
    const search = (this.search ??= this.begin());
    if (this.watch === undefined) {
      this.watch = setInterval(this.look, LOOK_EVERY);
      document.addEventListener('visibilitychange', this.look);
    }
    this.drawnAt = -Infinity;
    search.ask(event, (progress) => {
      if (this.growing !== question) return;
      const now = performance.now();
      if (progress === 'growing' && now - this.drawnAt < DRAW_EVERY) return;
      this.drawnAt = now;
      if (progress === 'failed') {
        this.hasFailed = true;
        question.close(false);
        question.say(['Something went wrong here, so nobody knows more than before.']);
        if (question === this.wholeQuestion) this.onFailure();
      } else tell(search, progress);
      if (progress !== 'growing') this.growing = null;
    });
  }

  private get dots(): string {
    return `Each dot is a town, at the year of its end. The bright ones held on. ${whatHoldingOnMeans(this.town)}`;
  }

  private askWhole(question: Question): void {
    const { town } = this;
    const goal = town.day + LONGER_DAYS;
    this.ask(question, null, (search, progress) => {
      const findings = search.findings();
      const isDone = progress === 'done';
      const answer = whatDecided(findings, isDone);
      const { headline, lines } = sayFindings(findings, town, isDone);
      if (headline) this.headline.textContent = headline;
      question.say(isDone ? lines : [...lines, sayPhase(search.phase, findings)]);
      const { phase } = search;
      this.latest = [findings, phase, isDone];
      this.onFindings(findings, phase, isDone);
      // Of several things, the one that cost the most is drawn, and until then the one in doubt.
      const turn =
        !isDone && phase.kind === 'event'
          ? findings.causes.find(({ undoing }) => undoing.event === phase.undoing.event)
          : answer.kind === 'event'
            ? answer.causes.reduce((most, one) => (one.cost > most.cost ? one : most))
            : undefined;
      if (turn) {
        const { undoing, was, now } = turn;
        // Until its first pair has lived, the picture before it stays.
        if (isDone || now.length > 0)
          question.draw(
            [
              [`As it was from year ${yearOf(undoing.until)} on`, was, undoing.until],
              [undoing.label, now, undoing.until],
            ],
            goal,
            this.dots,
          );
      } else {
        const [landing] = findings.chances;
        const later =
          answer.kind === 'slowly'
            ? answer.to
            : !isDone && phase.kind === 'years' && phase.from > 0
              ? findings.chances.find(({ day }) => day === phase.from)
              : undefined;
        question.draw(
          [
            ['From the landing on', landing?.lives ?? [], 0],
            ...(later
              ? ([[`From year ${yearOf(later.day)} on`, later.lives, later.day]] as const)
              : []),
          ],
          goal,
          this.dots,
        );
      }
      if (!isDone) return;
      this.isSolved = true;
      for (const step of this.steps.values()) {
        step.dropHint();
        // The answer stands above, so nobody has to be led to it.
        step.put();
      }
      // Nobody has to ask again for what is known already.
      for (const [id, step] of this.steps) {
        const cause = search.causeOf(this.state.log[id]!);
        if (!cause || !isSettled(cause.pairs)) continue;
        step.close(true);
        step.say([sayCauseInShort(cause)]);
      }
    });
  }

  private askAbout(question: Question, undoing: Undoing): void {
    const event = this.event(undoing);
    const { until, label } = undoing;
    const goal = this.town.day + LONGER_DAYS;
    this.ask(question, event, (search, progress) => {
      const cause = search.causeOf(event);
      if (!cause) return;
      const isDone = progress === 'done';
      question.draw(
        [
          [`As it was from year ${yearOf(until)} on`, cause.was, until],
          [label, cause.now, until],
        ],
        goal,
        this.dots,
      );
      question.say(
        isDone
          ? sayCause(cause, this.town)
          : [
              `They live on from year ${yearOf(until)} again and again. Half of the towns are as it was, and half are ${label[0]!.toLowerCase()}${label.slice(1)}.`,
            ],
      );
      if (isDone && cause.verdict !== 'decided' && !this.isSolved) this.lead(question, search);
    });
  }

  /** Whoever hears that it changed nothing is led to a better question. */
  private lead(from: Question, search: Doubt): void {
    const next = search.suggest();
    if (!next) return;
    const { day, text } = this.event(next);
    const place = make('p', {
      class: 'elsewhere',
      text: `Better ask about year ${yearOf(day)}. ${text}`,
    });
    const known = this.steps.get(next.event);
    // In a long trail, the step may still be folded away.
    if (known && !known.node.isConnected) {
      from.put(place, known.node);
      return;
    }
    if (known) {
      const go = make('button', {
        class: 'ask-step',
        text: `Ask this next: ${next.question}`,
        attributes: { type: 'button' },
        on: {
          click: () => {
            from.put();
            known.focus();
            this.askAbout(known, next);
          },
        },
      });
      from.put(go);
      return;
    }
    const question = new Question(next.question, 'ask-step', '', () =>
      this.askAbout(question, next),
    );
    this.steps.set(next.event, question);
    from.put(place, question.node);
  }
}
