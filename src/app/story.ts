/**
 * What happened and why, newest first, with the final report on top once the end is reached.
 *
 * The story is told in a few moments, at the pace of someone who reads. Everything else that
 * happened waits one step behind them.
 */

import { questionAbout, type Question } from '../core/colony/questions.ts';
import type { CauseStep, Report } from '../core/colony/report.ts';
import type { ColonyEvent, ColonyState, DeathCause } from '../core/colony/types.ts';
import { listOf } from '../core/colony/colony.ts';
import type { Beat } from './beats.ts';
import { make } from './dom.ts';
import { findLives, type Life } from './lives.ts';
import {
  addEvent,
  describeEntry,
  IN_NUMBERS,
  monthOf,
  newsOf,
  reasonsOf,
  repeatedFacts,
  weightOf,
  yearOf,
  type Entry,
} from './entries.ts';
import { Why, type Doubt } from './why.ts';

/** Lines that are shown at first, and added with each look further back. */
const PAGE = 60;
/** A chain of causes with more steps than this is folded in the middle. */
const LONG_CHAIN = 9;
/** A year with this many lines is told month by month. */
const CROWDED = 4;

function byCause(counts: readonly (readonly [DeathCause, number])[]): string {
  const listed = counts.slice(0, 3).map(([cause, count]) => `${count} ${IN_NUMBERS[cause]}`);
  const rest = counts.slice(3).reduce((sum, [, count]) => sum + count, 0);
  if (rest > 0) listed.push(`${rest} of other causes`);
  return listOf(listed);
}

/** The greatest losses in one sentence. */
function byLoss(losses: Report['losses']): string {
  const parts = losses.map(({ cause, count, day }, i) => {
    if (cause === 'left') return `${count} went home from year ${yearOf(day)} on`;
    const again = losses[i - 1]?.cause === cause;
    return `${count} ${again ? 'more' : `died ${IN_NUMBERS[cause]}`} in year ${yearOf(day)}`;
  });
  const text = listOf(parts);
  return `${text[0]!.toUpperCase()}${text.slice(1)}.`;
}

/** The arc of a whole life in a few sentences, without why it ended. Its numbers stand on the page of the colony. */
export function summarize(report: Report): string[] {
  const alive = report.outcome === 'alive';
  const sentences = report.witness ? [report.witness] : [];
  if (!alive)
    sentences.push(
      `At its height, in year ${Math.floor(report.peakYear)}, ${report.peakPopulation} people lived there.`,
    );
  else if (report.losses.length > 0) sentences.push(byLoss(report.losses));
  if (report.withoutStone === 1) sentences.push('Nobody was left to set a stone for the last one.');
  else if (report.withoutStone > 1)
    sentences.push(`Nobody was left to set a stone for the last ${report.withoutStone}.`);
  return sentences;
}

/** The numbers of a finished run, each with its label. */
export function inNumbers(report: Report): [string, string][] {
  const deaths = (Object.entries(report.deaths) as [DeathCause, number][]).sort(
    (a, b) => b[1] - a[1],
  );
  const total = deaths.reduce((sum, [, count]) => sum + count, 0);
  const rows: [string, string][] = [
    ['Came by ship', String(report.arrived)],
    ['Born here', String(report.bornHere)],
  ];
  if (report.left > 0) rows.push(['Went home', String(report.left)]);
  if (total > 0) rows.push(['Died', `${total}: ${byCause(deaths)}`]);
  return rows;
}

/**
 * Writes when something happened. The number of the year stands by itself, so that a face can put
 * the years into a column of their own and leave the words around them out.
 */
function writeWhen(place: HTMLElement, year: number | null, rest = ''): void {
  const aside = (text: string): HTMLElement => make('span', { class: 'aside', text });
  place.replaceChildren(
    ...(year === null ? [] : [aside('Year '), make('span', { class: 'number', text: `${year}` })]),
    ...(year !== null && rest ? [aside(', ')] : []),
    ...(rest ? [make('span', { class: 'rest', text: rest })] : []),
  );
}

/** A face can name a future once for all the moments of it that follow each other. */
const sideOf = ({ future }: Beat): string =>
  !future
    ? ''
    : future === 'as it was'
      ? ' of-was'
      : future === 'in both'
        ? ' of-both'
        : ' of-other';

export class Story {
  readonly node = make('div', { class: 'story' });
  private readonly report = make('section', { class: 'report', attributes: { inert: '' } });
  private readonly beatList = make('ol', { class: 'lines beats' });
  private readonly lines = make('ol', { class: 'lines all' });
  private readonly depth = make('button', {
    class: 'quiet depth',
    attributes: { type: 'button' },
    on: { click: () => this.goDeeper(!this.deep) },
  });
  private readonly earlier = make('button', {
    class: 'quiet earlier',
    text: 'Show earlier years',
    attributes: { type: 'button' },
    on: {
      click: () => {
        this.room += PAGE;
        this.fill();
      },
    },
  });
  private state: ColonyState | null = null;
  private beats: readonly Beat[] = [];
  private readonly moments = new Map<Beat, HTMLElement>();
  /** What lies below a moment that somebody has touched. */
  private beside: { readonly beat: Beat; readonly node: HTMLElement } | null = null;
  private told = 0;
  /** Whether every line is shown, and not only the moments that carry the story. */
  private deep = false;
  private day = 0;
  private events: ColonyEvent[] = [];
  private repeated = new Map<number, Set<string>>();
  private entries: Entry[] = [];
  private readonly nodes = new Map<Entry, HTMLElement>();
  private shown = 0;
  private room = PAGE;
  /** The day on which everything has been seen, and the report on top can say what came of it. */
  private over = Infinity;
  private readonly jump: (day: number) => void;
  private readonly ask: ((question: Question) => void) | null;
  private readonly follow: (life: Life) => void;
  private readonly doubt: (() => Doubt) | null;
  /** Finds out what ended the colony that is told, where its past can be lived again. */
  private why: Why | null = null;
  /** The same, also while something else than the whole colony is told. */
  private lastWhy: Why | null = null;

  /**
   * Where nothing can be changed, nobody can `ask` what would have been different, and without a
   * `doubt` nobody can live the past again to find out what decided the end.
   */
  constructor(
    jump: (day: number) => void,
    ask: ((question: Question) => void) | null,
    follow: (life: Life) => void,
    doubt: (() => Doubt) | null = null,
  ) {
    this.jump = jump;
    this.ask = ask;
    this.follow = follow;
    this.doubt = doubt;
    this.node.append(this.report, this.beatList, this.depth, this.lines, this.earlier);
    this.goDeeper(false);
  }

  /** What a visitor has found out about the end, or null. */
  get verdict(): string | null {
    return this.why?.verdict ?? null;
  }

  /** Who can find out why it ended, or null where nobody can. */
  get doubts(): Why | null {
    return this.why;
  }

  /** What a face shows below a moment that somebody has touched, or null where there is nothing. */
  besides: (event: ColonyEvent) => HTMLElement | null = () => null;

  private goDeeper(deep: boolean): void {
    this.deep = deep;
    this.node.classList.toggle('deep', deep);
    this.depth.textContent = deep ? 'Only the turning points' : 'Everything that happened';
    if (this.state) this.moveLog(this.day);
  }

  /** Tells a colony's story. `earlier` is how the one before a change ended. */
  show(state: ColonyState, report: Report, beats: readonly Beat[], earlier?: Report): void {
    this.node.classList.remove('apart');
    this.over = (state.outcome?.day ?? state.clock.day) - 1;
    // The report on top tells the end.
    this.begin(
      state,
      beats.filter((beat) => beat.day < this.over),
    );
    this.events = newsOf(state);
    this.repeated = repeatedFacts(state, this.events);
    this.fill();
    const chain = report.outcome === 'alive' ? [] : report.chain;
    const lives = findLives(state);
    // Whoever has looked at one life, or at another future, comes back to what they have found out.
    if (!this.lastWhy?.isAbout(state))
      this.lastWhy =
        this.doubt && report.outcome !== 'alive'
          ? new Why(state, report.name, chain, this.node, this.doubt)
          : null;
    this.why = this.lastWhy;
    const { why } = this;
    const trail = chain.length > 1;
    const inner = make(
      'div',
      {},
      // Nobody knows by itself what decided an end, so the page begins with that.
      why ? why.headline : make('h2', { text: report.headline }),
      why && make('p', { text: report.headline }),
      earlier && make('p', { class: 'why', text: `Before the change: ${earlier.headline}` }),
      ...summarize(report).map((text) => make('p', { text })),
      !trail && report.why && make('p', { text: report.why }),
      why && why.whole,
      trail && make('h3', { text: 'What led to what, back to the beginning' }),
      // The steps below say the same, so a face may leave it out.
      trail && report.why && make('p', { class: 'trail', text: report.why }),
      trail &&
        make('p', {
          class: 'caution',
          text: why
            ? 'Each step led to the one above it. Whether it decided anything is another question.'
            : 'Each step led to the one above it.',
        }),
      trail && make('ol', { class: 'chain' }, ...this.steps(chain)),
      report.dangers.length > 0 && make('h3', { text: 'What could end it' }),
      ...report.dangers.map((text) => make('p', { text })),
      lives.length > 0 && make('h3', { text: 'Follow someone from the first day to the last' }),
      lives.length > 0 && make('ul', { class: 'lives' }, ...lives.map((life) => this.offer(life))),
      make('p', {}, this.linkToHere()),
    );
    this.report.replaceChildren(inner);
  }

  /**
   * Tells something else than the whole story of one colony: two futures side by side, or a single
   * life. The answer stands on top once everything has been seen.
   */
  showInstead(state: ColonyState, over: number, beats: readonly Beat[], answer: HTMLElement): void {
    this.node.classList.add('apart');
    this.over = over - 1;
    this.goDeeper(false);
    this.begin(state, beats);
    this.report.replaceChildren(answer);
  }

  /** Tells the story of a colony that still lives. Nobody knows how it goes on, so no report does. */
  showSoFar(state: ColonyState, beats: readonly Beat[]): void {
    this.node.classList.remove('apart');
    this.over = Infinity;
    this.begin(state, beats);
    this.events = newsOf(state);
    this.repeated = repeatedFacts(state, this.events);
    this.fill();
    this.report.replaceChildren();
  }

  private offer(life: Life): HTMLElement {
    const share = (day: number): string => (day / this.state!.clock.day).toFixed(3);
    return make(
      'li',
      {},
      make(
        'button',
        { attributes: { type: 'button' }, on: { click: () => this.follow(life) } },
        make('span', { class: 'who', text: life.name }),
        make('span', { class: 'why', text: `${life.hook[0]!.toUpperCase()}${life.hook.slice(1)}` }),
        // A face can draw here which part of the whole time this life takes up.
        make('span', {
          class: 'lived',
          attributes: { style: `--from: ${share(life.from)}; --until: ${share(life.until)}` },
        }),
      ),
    );
  }

  private begin(state: ColonyState, beats: readonly Beat[]): void {
    this.state = state;
    this.beats = beats;
    this.told = 0;
    this.moments.clear();
    this.beatList.replaceChildren();
    this.events = [];
    this.why?.stop();
    this.why = null;
    this.restart();
    this.fill();
    this.open(false);
  }

  private open(open: boolean): void {
    this.report.classList.toggle('open', open);
    this.report.inert = !open;
  }

  /** The way back to the root. A long one keeps its middle folded until someone asks. */
  private steps(chain: readonly CauseStep[]): HTMLElement[] {
    const items = chain.map((step, i) => {
      const isSameYear = i > 0 && yearOf(step.day) === yearOf(chain[i - 1]!.day);
      return make(
        'li',
        isSameYear ? { class: 'same-year' } : {},
        step.event === null
          ? // What only held then has no day to go to, but a face may show its year.
            make('span', { text: step.text, attributes: { 'data-year': `${yearOf(step.day)}` } })
          : this.link(step.day, step.text),
        this.why?.offerFor(step.event),
      );
    });
    if (items.length <= LONG_CHAIN) return items;
    const middle = items.slice(4, -3);
    const more = make('li');
    more.append(
      make('button', {
        class: 'link',
        text: `${middle.length} more steps`,
        attributes: { type: 'button' },
        on: { click: () => more.replaceWith(...middle) },
      }),
    );
    return [...items.slice(0, 4), more, ...items.slice(-3)];
  }

  private restart(): void {
    this.shown = 0;
    this.room = PAGE;
    this.entries = [];
    this.nodes.clear();
  }

  private link(day: number, text: string): HTMLElement {
    const when = make('span', { class: 'when' });
    writeWhen(when, yearOf(day));
    when.append(make('span', { class: 'aside', text: '. ' }));
    return make(
      'button',
      { class: 'link', attributes: { type: 'button' }, on: { click: () => this.jump(day) } },
      when,
      text,
    );
  }

  /** The address holds the planet, the luck, and every change, so it is all that a friend needs. */
  private linkToHere(): HTMLElement {
    const button = make('button', {
      class: 'link',
      text: 'Copy a link to this colony',
      attributes: { type: 'button' },
      on: {
        click: () => {
          navigator.clipboard.writeText(location.href).then(
            () => (button.textContent = 'The link is copied'),
            () => (button.textContent = 'Copy the address of this page to share it'),
          );
        },
      },
    });
    return button;
  }

  /** Writes the content of a line anew, because another event of the same kind has joined it. */
  private write(entry: Entry, node: HTMLElement): void {
    const state = this.state!;
    const repeated = this.repeated.get(entry.events[0]!.id);
    const reasons = reasonsOf(entry).flatMap((cause) => {
      if ('fact' in cause)
        return repeated?.has(cause.fact) ? [] : [make('span', { text: cause.fact })];
      const source = state.log[cause.event];
      if (!source) return [];
      return make('button', {
        class: 'link',
        text: source.text,
        title: `Go to year ${yearOf(source.day)}`,
        attributes: { type: 'button' },
        on: { click: () => this.jump(source.day) },
      });
    });
    node.className = `line weight-${weightOf(entry)}`;
    node.replaceChildren(
      make(
        'div',
        {},
        make('p', { class: 'when' }),
        make('p', { class: 'what', text: describeEntry(state, entry) }),
        make('p', { class: 'why' }, ...reasons.flatMap((r, i) => (i > 0 ? [' ', r] : [r]))),
      ),
    );
  }

  private line(entry: Entry): HTMLElement {
    const known = this.nodes.get(entry);
    if (known) return known;
    const node = make('li');
    this.write(entry, node);
    this.nodes.set(entry, node);
    return node;
  }

  /** Puts the newest entries on the page, as many as there is room for. */
  private fill(): void {
    const from = Math.max(0, this.entries.length - this.room);
    this.lines.replaceChildren(
      ...this.entries
        .slice(from)
        .reverse()
        .map((entry) => this.line(entry)),
    );
    this.nameYears();
  }

  /** A year is named once, above its newest line. Crowded years also name their months. */
  private nameYears(): void {
    const visible = this.entries.slice(-this.room).reverse();
    this.earlier.classList.toggle('open', this.entries.length > visible.length);
    const perYear = new Map<number, number>();
    for (const { year } of visible) perYear.set(year, (perYear.get(year) ?? 0) + 1);
    let above = -1;
    for (const entry of visible) {
      const label = this.nodes.get(entry)?.querySelector<HTMLElement>('.when');
      if (!label) continue;
      const crowded = perYear.get(entry.year)! >= CROWDED;
      const first = monthOf(entry.events[0]!.day);
      const last = monthOf(entry.events.at(-1)!.day);
      const month = first === last ? `month ${first}` : `months ${first} to ${last}`;
      const isNamed = entry.year !== above;
      const rest = !crowded ? '' : isNamed ? month : `M${month.slice(1)}`;
      writeWhen(label, isNamed ? entry.year : null, rest);
      above = entry.year;
    }
  }

  move(day: number): void {
    const { state } = this;
    if (!state) return;
    this.day = day;
    const told = this.beats.filter((beat) => beat.day <= day).length;
    if (told < this.told) this.beatList.replaceChildren();
    for (const beat of this.beats.slice(told < this.told ? 0 : this.told, told))
      this.beatList.prepend(this.moment(beat, told - this.told === 1));
    this.told = told;
    if (this.deep) this.moveLog(day);
    this.open(day >= this.over);
  }

  private moment(beat: Beat, fresh: boolean): HTMLElement {
    const { ask } = this;
    const when = make('p', { class: 'when' });
    writeWhen(when, yearOf(beat.day), beat.future);
    const event = beat.event === null || beat.future ? undefined : this.state!.log[beat.event];
    const question = event && questionAbout(this.state!, event);
    const node = make(
      'li',
      { class: `line weight-${beat.weight}${fresh ? ' new' : ''}${sideOf(beat)}` },
      make(
        'div',
        {},
        when,
        make(
          'p',
          { class: 'what' },
          make('button', {
            text: beat.text,
            attributes: { type: 'button' },
            on: {
              click: () => {
                this.jump(beat.day);
                if (event) this.layBeside(beat, event);
              },
            },
          }),
        ),
        beat.after && make('p', { class: 'why', text: beat.after }),
        // Only the newest moment asks, because it is the one that the picture shows.
        ask &&
          question &&
          make('button', {
            class: 'quiet if',
            text: `What if ${question.text}`,
            attributes: { type: 'button' },
            on: { click: () => ask(question) },
          }),
      ),
    );
    this.moments.set(beat, node);
    return node;
  }

  /** Shows what a face has to say of a touched moment below it. A second touch takes it away. */
  private layBeside(beat: Beat, event: ColonyEvent): void {
    const isOpen = this.beside?.beat === beat && this.beside.node.isConnected;
    this.beside?.node.remove();
    this.beside = null;
    const node = isOpen ? null : this.besides(event);
    if (!node) return;
    this.beside = { beat, node };
    // On the way to an earlier day, the line may have been written anew.
    this.moments.get(beat)?.append(node);
  }

  /** Brings the full list of lines up to a day. */
  private moveLog(day: number): void {
    const { state } = this;
    if (!state) return;
    let index = this.events.findIndex((event) => event.day > day);
    if (index < 0) index = this.events.length;
    const far = index < this.shown || index > this.shown + PAGE;
    if (index < this.shown) this.restart();
    if (index !== this.shown) {
      for (const event of this.events.slice(this.shown, index)) {
        const count = this.entries.length;
        const entry = addEvent(this.entries, state, event);
        if (far) continue;
        const node = this.line(entry);
        if (this.entries.length > count) {
          node.classList.add('new');
          this.lines.prepend(node);
        } else this.write(entry, node);
      }
      this.shown = index;
      if (far) this.fill();
      else {
        while (this.lines.childElementCount > this.room) this.lines.lastElementChild!.remove();
        this.nameYears();
      }
    }
  }
}
