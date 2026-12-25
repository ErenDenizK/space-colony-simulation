/** What happened and why, newest first, with the final report on top once the end is reached. */

import type { CauseStep, Report } from '../core/colony/report.ts';
import type { ColonyEvent, ColonyState, DeathCause } from '../core/colony/types.ts';
import { countOf, listOf } from '../core/colony/colony.ts';
import { make } from './dom.ts';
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

/** The greatest losses in one sentence, or an empty text if there were none. */
function byLoss(losses: Report['losses']): string {
  const parts = losses.map(({ cause, count, day }, i) => {
    if (cause === 'left') return `${count} went home from year ${yearOf(day)} on`;
    if (cause === 'split') return `${count} left with their quarter in year ${yearOf(day)}`;
    const again = losses[i - 1]?.cause === cause;
    return `${count} ${again ? 'more' : `died ${IN_NUMBERS[cause]}`} in year ${yearOf(day)}`;
  });
  return parts.length > 0 ? ` ${listOf(parts)}.` : '';
}

/** Joins the numbers of a run into sentences: the arc of the whole life first. */
export function summarize(report: Report): string[] {
  const alive = report.outcome === 'alive';
  const there = alive ? 'here' : 'there';
  const sentences = report.witness ? [report.witness] : [];
  // The headline tells the height of a living colony where it matters.
  if (!alive || report.losses.length > 0) {
    sentences.push(
      `At its height, in year ${Math.round(report.peakYear)}, ${report.peakPopulation} people lived ${there}.${byLoss(report.losses)}`,
    );
  }
  if (report.why) sentences.push(report.why);
  const last = report.lastLosses.map(({ cause, count }) => [cause, count] as const);
  const lost = last.reduce((sum, [, count]) => sum + count, 0);
  if (lost > 0) {
    const when = alive ? 'In the past three years' : 'In its last three years';
    const how = last.length === 1 ? ` ${IN_NUMBERS[last[0]![0]]}` : `: ${byCause(last)}`;
    sentences.push(`${when}, ${countOf(lost, 'person', 'people')} died${how}.`);
  }
  const deaths = (Object.entries(report.deaths) as [DeathCause, number][]).sort(
    (a, b) => b[1] - a[1],
  );
  const total = deaths.reduce((sum, [, count]) => sum + count, 0);
  sentences.push(
    `In all, ${report.arrived} came by ship and ${report.bornHere} ${report.bornHere === 1 ? 'was' : 'were'} born ${there}${
      report.left > 0 ? `, and ${report.left} went home` : ''
    }.${
      report.split > 0 ? ` ${report.split} left with their quarter to live on their own.` : ''
    }${total > lost ? ` ${total} died: ${byCause(deaths)}.` : ''}`,
  );
  return sentences;
}

export class Story {
  readonly node = make('div', { class: 'story' });
  private readonly report = make('section', { class: 'report' });
  private readonly lines = make('ol', { class: 'lines' });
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
  private events: ColonyEvent[] = [];
  private repeated = new Map<number, Set<string>>();
  private entries: Entry[] = [];
  private readonly nodes = new Map<Entry, HTMLElement>();
  private shown = 0;
  private room = PAGE;
  private readonly jump: (day: number) => void;

  constructor(jump: (day: number) => void) {
    this.jump = jump;
    this.node.append(this.report, this.lines, this.earlier);
  }

  /** Tells a colony's story. `earlier` is how the one before a change ended. */
  show(state: ColonyState, report: Report, earlier?: Report): void {
    this.state = state;
    this.events = newsOf(state);
    this.repeated = repeatedFacts(state, this.events);
    this.restart();
    this.fill();
    this.report.classList.remove('open');
    const chain = report.outcome === 'alive' ? [] : report.chain;
    const inner = make(
      'div',
      {},
      make('h2', { text: report.headline }),
      earlier && make('p', { class: 'why', text: `Before the change: ${earlier.headline}` }),
      ...summarize(report).map((text) => make('p', { text })),
      chain.length > 1 && make('h3', { text: 'Why it ended, back to the beginning' }),
      chain.length > 1 && make('ol', { class: 'chain' }, ...this.steps(chain)),
      report.outcome === 'alive' &&
        report.crises.length > 0 &&
        make('h3', { text: report.crises.length > 1 ? 'Its worst times' : 'Its worst time' }),
      report.outcome === 'alive' &&
        make(
          'ol',
          { class: 'chain' },
          ...report.crises.map((crisis) =>
            make(
              'li',
              {},
              this.link(crisis.day, crisis.text),
              crisis.root && make('p', { text: `It began with this: ${crisis.root}` }),
            ),
          ),
        ),
      report.dangers.length > 0 && make('h3', { text: 'What could end it' }),
      ...report.dangers.map((text) => make('p', { text })),
      make('p', {}, this.linkToHere()),
    );
    this.report.replaceChildren(inner);
  }

  /** The way back to the root. A long one keeps its middle folded until someone asks. */
  private steps(chain: readonly CauseStep[]): HTMLElement[] {
    const items = chain.map((step) =>
      make(
        'li',
        {},
        step.event === null ? make('span', { text: step.text }) : this.link(step.day, step.text),
      ),
    );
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
    return make(
      'button',
      { class: 'link', attributes: { type: 'button' }, on: { click: () => this.jump(day) } },
      make('span', { class: 'when', text: `Year ${yearOf(day)}. ` }),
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
      const label = this.nodes.get(entry)?.querySelector('.when');
      if (!label) continue;
      const crowded = perYear.get(entry.year)! >= CROWDED;
      const first = monthOf(entry.events[0]!.day);
      const last = monthOf(entry.events.at(-1)!.day);
      const month = first === last ? `onth ${first}` : `onths ${first} to ${last}`;
      label.textContent =
        entry.year !== above
          ? `Year ${entry.year}${crowded ? `, m${month}` : ''}`
          : crowded
            ? `M${month}`
            : '';
      above = entry.year;
    }
  }

  move(day: number): void {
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
    this.report.classList.toggle('open', day >= (state.outcome?.day ?? state.clock.day) - 1);
  }
}
