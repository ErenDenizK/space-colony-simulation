/** What happened and why, newest first, with the final report on top once the end is reached. */

import type { Report } from '../core/colony/report.ts';
import {
  DAYS_PER_YEAR,
  type ColonyEvent,
  type ColonyState,
  type DeathCause,
} from '../core/colony/types.ts';
import { make } from './dom.ts';

const LONGEST = 90;

function yearOf(day: number): string {
  return `Year ${Math.floor(day / DAYS_PER_YEAR)}`;
}

function list(items: readonly string[]): string {
  if (items.length < 2) return items.join('');
  return `${items.slice(0, -1).join(', ')}${items.length > 2 ? ',' : ''} and ${items.at(-1)}`;
}

/** Joins the numbers of a run into sentences. */
export function summarize(report: Report): string[] {
  const sentences: string[] = [];
  const peak = `At most ${report.peakPopulation} people lived there, in year ${Math.round(report.peakYear)}.`;
  sentences.push(peak);
  sentences.push(
    `${report.arrived} came by ship, ${report.bornHere} were born there${
      report.left > 0 ? `, and ${report.left} went home` : ''
    }.`,
  );
  const deaths = (Object.entries(report.deaths) as [DeathCause, number][]).sort(
    (a, b) => b[1] - a[1],
  );
  const total = deaths.reduce((sum, [, count]) => sum + count, 0);
  if (total > 0) {
    const most = deaths.slice(0, 3).map(([cause, count]) => `${count} of ${cause}`);
    sentences.push(`${total} died, ${list(most)}.`.replace(', and', ' and'));
  }
  return sentences;
}

export class Story {
  readonly node = make('div', { class: 'story' });
  private readonly report = make('section', { class: 'report' });
  private readonly lines = make('ol', { class: 'lines' });
  private state: ColonyState | null = null;
  private events: ColonyEvent[] = [];
  private shown = 0;
  private readonly jump: (day: number) => void;

  constructor(jump: (day: number) => void) {
    this.jump = jump;
    this.node.append(this.report, this.lines);
  }

  show(state: ColonyState, report: Report): void {
    this.state = state;
    this.events = state.log.filter((event) => event.weight >= 1);
    this.shown = 0;
    this.lines.replaceChildren();
    this.report.classList.remove('open');
    const chain = report.outcome === 'alive' ? [] : report.chain;
    const inner = make(
      'div',
      {},
      make('h2', { text: report.headline }),
      ...summarize(report).map((text) => make('p', { text })),
      chain.length > 1 && make('h3', { text: 'Why it ended, back to the beginning' }),
      chain.length > 1 &&
        make(
          'ol',
          { class: 'chain' },
          ...chain.map((step) =>
            make(
              'li',
              {},
              step.event === null
                ? make('span', { text: step.text })
                : this.link(step.day, step.text),
            ),
          ),
        ),
      report.dangers.length > 0 && make('h3', { text: 'What could end it' }),
      ...report.dangers.map((text) => make('p', { text })),
    );
    this.report.replaceChildren(inner);
  }

  private link(day: number, text: string): HTMLElement {
    return make(
      'button',
      { class: 'link', attributes: { type: 'button' }, on: { click: () => this.jump(day) } },
      make('span', { class: 'when', text: `${yearOf(day)}. ` }),
      text,
    );
  }

  private line(event: ColonyEvent): HTMLElement {
    const state = this.state!;
    const reasons = event.causes.map((cause) => {
      if ('fact' in cause) return make('span', { text: cause.fact });
      const source = state.log[cause.event];
      if (!source) return null;
      return make('button', {
        class: 'link',
        text: source.text,
        title: `Go to ${yearOf(source.day).toLowerCase()}`,
        attributes: { type: 'button' },
        on: { click: () => this.jump(source.day) },
      });
    });
    return make(
      'li',
      {
        class: `line weight-${event.weight}`,
        attributes: { 'data-year': String(Math.floor(event.day / DAYS_PER_YEAR)) },
      },
      make(
        'div',
        {},
        make('p', { class: 'when', text: yearOf(event.day) }),
        make('p', { class: 'what', text: event.text }),
        make('p', { class: 'why' }, ...reasons.flatMap((r, i) => (i > 0 ? [' ', r] : [r]))),
      ),
    );
  }

  move(day: number): void {
    const { state } = this;
    if (!state) return;
    let index = this.events.findIndex((event) => event.day > day);
    if (index < 0) index = this.events.length;
    if (index < this.shown || index > this.shown + LONGEST) {
      const from = Math.max(0, index - LONGEST);
      this.lines.replaceChildren(
        ...this.events
          .slice(from, index)
          .reverse()
          .map((event) => this.line(event)),
      );
    } else {
      for (const event of this.events.slice(this.shown, index)) {
        const line = this.line(event);
        line.classList.add('new');
        this.lines.prepend(line);
      }
      while (this.lines.childElementCount > LONGEST) this.lines.lastElementChild!.remove();
    }
    this.shown = index;
    // A year is named once, above its newest line.
    let above = '';
    for (const line of this.lines.children as HTMLCollectionOf<HTMLElement>) {
      const year = line.dataset['year']!;
      line.classList.toggle('same-year', year === above);
      above = year;
    }
    this.report.classList.toggle('open', day >= (state.outcome?.day ?? state.clock.day) - 1);
  }
}
