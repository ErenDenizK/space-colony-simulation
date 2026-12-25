/** The colony's years as one line: how many people live there, and when things turned. */

import { DAYS_PER_YEAR, type ColonyState } from '../core/colony/types.ts';
import { make, svg } from './dom.ts';

const WIDTH = 1000;
const HEIGHT = 100;
/** Years that the line goes on after the last person is gone, so that time can be seen to pass. */
const YEARS_AFTER = 25;

/** Day on which nobody was left, or null while people live there. */
export function endOf(state: ColonyState): number | null {
  return state.outcome && state.outcome.kind !== 'alive' ? state.outcome.day : null;
}

/** Last day that a visitor can look at. */
export function lastDayOf(state: ColonyState): number {
  const end = endOf(state);
  return end === null ? state.clock.day : end + YEARS_AFTER * DAYS_PER_YEAR;
}

export class Timeline {
  readonly node: HTMLElement;
  private readonly slider: HTMLInputElement;
  private readonly year = make('span', { class: 'timeline-year' });
  private readonly people = make('span', { class: 'timeline-people' });
  private readonly picture = svg('svg', {
    viewBox: `0 0 ${WIDTH} ${HEIGHT}`,
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
  });
  private readonly past = svg('clipPath', { id: 'past' });
  private readonly pastBox = svg('rect', { x: 0, y: -5, width: 0, height: HEIGHT + 10 });
  private state: ColonyState | null = null;
  private lastDay = 1;

  constructor(move: (day: number) => void) {
    this.past.append(this.pastBox);
    this.slider = make('input', {
      attributes: { type: 'range', min: '0', max: '1000', step: '1', 'aria-label': 'Year' },
      on: { input: () => move((Number(this.slider.value) / 1000) * this.lastDay) },
    });
    this.node = make(
      'div',
      { class: 'timeline' },
      make('div', { class: 'timeline-words' }, this.year, this.people),
      make(
        'div',
        { class: 'timeline-picture' },
        this.picture as unknown as HTMLElement,
        this.slider,
      ),
    );
  }

  show(state: ColonyState): void {
    this.state = state;
    this.lastDay = Math.max(1, lastDayOf(state));
    const end = endOf(state);
    const most = Math.max(1, ...state.history.map((sample) => sample.population));
    const x = (day: number): number => (Math.min(day, this.lastDay) / this.lastDay) * WIDTH;
    const y = (population: number): number => HEIGHT - 2 - (population / most) * (HEIGHT - 8);
    const points = state.history
      .filter((sample) => sample.day <= (end ?? this.lastDay + 100))
      .map((sample) => `${x(sample.day).toFixed(1)} ${y(sample.population).toFixed(1)}`);
    if (end !== null) points.push(`${x(end).toFixed(1)} ${y(0).toFixed(1)}`, `${WIDTH} ${y(0)}`);
    const start = `0 ${y(state.history[0]?.population ?? 0).toFixed(1)}`;
    const line = `M${[start, ...points].join('L')}`;
    const area = `${line}L${WIDTH} ${HEIGHT}L0 ${HEIGHT}Z`;
    const turns = state.log.filter((event) => event.weight >= 3);
    const lived = svg('g', { 'clip-path': 'url(#past)' });
    lived.append(svg('path', { d: area, class: 'lived' }));
    this.picture.replaceChildren(
      this.past,
      svg('path', { d: area, class: 'ahead' }),
      lived,
      ...turns.map((event) =>
        svg('rect', { x: x(event.day) - 1, y: 0, width: 2, height: HEIGHT, class: 'turn' }),
      ),
    );
    this.move(0);
  }

  move(day: number): void {
    const { state } = this;
    if (!state) return;
    const share = Math.min(1, day / this.lastDay);
    this.pastBox.setAttribute('width', String(share * WIDTH));
    this.slider.value = String(Math.round(share * 1000));
    const year = Math.floor(day / DAYS_PER_YEAR);
    const sample = state.history.findLast((s) => s.day <= day) ?? state.history[0];
    const over = day >= (endOf(state) ?? Infinity);
    const people = over ? 0 : (sample?.population ?? 0);
    this.year.textContent = `Year ${year}`;
    this.people.textContent =
      people === 0 ? 'Nobody left' : `${people.toLocaleString('en-US')} people`;
    this.slider.setAttribute('aria-valuetext', `Year ${year}, ${this.people.textContent}`);
  }
}
