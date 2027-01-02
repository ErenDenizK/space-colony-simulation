/** The colony's years as one line: how many people live there, and when things turned. */

import { DAYS_PER_YEAR, type ColonyState } from '../core/colony/types.ts';
import { make, svg } from './dom.ts';

const WIDTH = 1000;
const HEIGHT = 100;
/** Years that the line goes on after the last person is gone, so that time can be seen to pass. */
const YEARS_AFTER = 25;
/** A moment worth a mark on the line. */
interface Mark {
  readonly day: number;
  readonly text: string;
}

/** Another future of the same colony, from the day on which both part. */
export interface OtherFuture {
  readonly state: ColonyState;
  readonly day: number;
}

export interface TimelineContent {
  readonly state: ColonyState;
  readonly years: number;
  readonly marks: readonly Mark[];
  /** The colony that lived before a change to the planet or the crew. */
  readonly earlier?: ColonyState | undefined;
  readonly other?: OtherFuture | undefined;
  /** Where the line ends if that is today. An empty stretch beyond it would be a promise. */
  readonly today?: number | undefined;
  /** The latest day that the visitor knows of already. Without it, the line begins empty. */
  readonly seen?: number | undefined;
}

/** Distance to a mark, as a share of the line, within which the pointer means the mark. */
const NEAR = 0.012;

/** Everyone who lives in the colony on a day, to the very person. */
export function populationOn(state: ColonyState, day: number): number {
  return state.people.filter(
    ({ arrivedDay, end }) => arrivedDay <= day && (end === null || end.day > day),
  ).length;
}

/** How many people live there on a day, in words. */
export function peopleInWords(state: ColonyState, day: number): string {
  const people = populationOn(state, day);
  if (people === 0) return 'Nobody left';
  return people === 1 ? '1 person' : `${people.toLocaleString('en-US')} people`;
}

/** Day on which nobody was left, or null while people live there. */
export function endOf(state: ColonyState): number | null {
  return state.outcome && state.outcome.kind !== 'alive' ? state.outcome.day : null;
}

/** Last day that a visitor can look at. */
export function lastDayOf(state: ColonyState): number {
  const end = endOf(state);
  return end === null ? state.clock.day : end + YEARS_AFTER * DAYS_PER_YEAR;
}

/**
 * Speed at which a day should pass, from 1 down to a sixth.
 *
 * Time slows where many people are about to die, so that a collapse can be
 * followed and not only noticed.
 */
export function paceAt(state: ColonyState, day: number): number {
  let lost = 0;
  let there = 0;
  for (const { arrivedDay, end } of state.people) {
    if (arrivedDay > day || (end && end.day <= day - 60)) continue;
    there += 1;
    if (end?.kind === 'died' && end.day < day + 240) lost += 1;
  }
  if (there === 0) return 1;
  return 1 / (1 + 5 * Math.min(1, Math.max(0, lost / there - 0.04) * 4));
}

function mostIn(state: ColonyState): number {
  return Math.max(1, populationOn(state, 0), ...state.history.map((sample) => sample.population));
}

export class Timeline {
  readonly node: HTMLElement;
  private readonly slider: HTMLInputElement;
  private readonly year = make('span', { class: 'timeline-year' });
  private readonly people = make('span', { class: 'timeline-people' });
  private readonly otherPeople = make('span', { class: 'timeline-people other' });
  private readonly picture = svg('svg', {
    viewBox: `0 0 ${WIDTH} ${HEIGHT}`,
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
  });
  private readonly seenBox = svg('rect', { x: 0, y: -5, width: 0, height: HEIGHT + 10 });
  private readonly pastBox = svg('rect', { x: 0, y: -5, width: 0, height: HEIGHT + 10 });
  private state: ColonyState | null = null;
  private other: OtherFuture | null = null;
  private turns: readonly Mark[] = [];
  /** The years on the line. It is the same for every run, so it does not tell how long this one is. */
  private lastDay = 1;
  /** The latest day that the visitor has seen. What comes after stays unknown. */
  private seen = 0;
  private day = 0;
  /** Whether a mouse or a finger moves the slider, and not a key. */
  private isPulled = false;

  constructor(move: (day: number) => void) {
    this.slider = make('input', {
      attributes: { type: 'range', min: '0', max: '1000', step: '1', 'aria-label': 'Year' },
      on: {
        input: () => {
          const share = Number(this.slider.value) / 1000;
          // An arrow moves it by less than a mark draws in, and would never come away from one.
          const mark = this.isPulled ? this.markNear(share) : null;
          move(mark?.day ?? share * this.lastDay);
        },
        pointerdown: () => (this.isPulled = true),
        pointerup: () => (this.isPulled = false),
        pointercancel: () => (this.isPulled = false),
        pointermove: (event) => {
          const box = this.slider.getBoundingClientRect();
          const mark = this.markNear((event.clientX - box.left) / box.width);
          if (mark) this.nameMark(mark);
          else this.nameDay();
        },
        pointerleave: () => this.nameDay(),
      },
    });
    this.node = make(
      'div',
      { class: 'timeline' },
      make('div', { class: 'timeline-words' }, this.year, this.people, this.otherPeople),
      make(
        'div',
        { class: 'timeline-picture' },
        this.picture as unknown as HTMLElement,
        this.slider,
      ),
    );
  }

  /** Shows a colony, and with it another one to compare it with, if there is one. */
  show({ state, years, marks, earlier, other, today, seen: known = 0 }: TimelineContent): void {
    this.state = state;
    this.other = other ?? null;
    this.slider.disabled = false;
    this.seen = known;
    this.lastDay = Math.max(
      1,
      today ??
        Math.max(years * DAYS_PER_YEAR, lastDayOf(state), other ? lastDayOf(other.state) : 0),
    );
    const most = Math.max(
      mostIn(state),
      earlier ? mostIn(earlier) : 0,
      other ? mostIn(other.state) : 0,
    );
    const x = (day: number): number => (Math.min(day, this.lastDay) / this.lastDay) * WIDTH;
    const last = x(endOf(state) ?? this.lastDay).toFixed(1);
    const area = `${this.lineOf(state, most)}L${last} ${HEIGHT}L0 ${HEIGHT}Z`;
    this.turns = marks.filter(({ day }) => day > 0);
    const clip = (id: string, box: SVGElement): SVGElement => {
      const path = svg('clipPath', { id });
      path.append(box);
      return path;
    };
    const seen = svg('g', { 'clip-path': 'url(#seen)' });
    seen.append(
      svg('path', { d: area, class: 'ahead' }),
      ...this.turns.map((event) =>
        svg('rect', { x: x(event.day) - 1, y: 0, width: 2, height: HEIGHT, class: 'turn' }),
      ),
    );
    const lived = svg('g', { 'clip-path': 'url(#past)' });
    lived.append(svg('path', { d: area, class: 'lived' }));
    if (other) {
      seen.append(
        svg('path', { d: this.lineOf(other.state, most, other.day), class: 'other-line' }),
      );
      lived.append(
        svg('rect', { x: x(other.day) - 1, y: 0, width: 2, height: HEIGHT, class: 'fork' }),
      );
    }
    this.picture.replaceChildren(
      clip('seen', this.seenBox),
      clip('past', this.pastBox),
      lived,
      seen,
      ...(earlier ? [svg('path', { d: this.lineOf(earlier, most), class: 'earlier-line' })] : []),
      svg('rect', { x: 0, y: HEIGHT - 2, width: WIDTH, height: 2, class: 'ground' }),
    );
    this.move(0);
  }

  /** Keeps only the line of a colony whose conditions have just been changed. */
  showEarlier(state: ColonyState): void {
    this.state = null;
    this.other = null;
    this.otherPeople.textContent = '';
    this.slider.disabled = true;
    this.picture.replaceChildren(
      svg('path', { d: this.lineOf(state, mostIn(state)), class: 'earlier-line' }),
      svg('rect', { x: 0, y: HEIGHT - 2, width: WIDTH, height: 2, class: 'ground' }),
    );
    this.year.textContent = 'Before the change';
    this.people.textContent = '';
  }

  private lineOf(state: ColonyState, most: number, from = 0): string {
    const end = endOf(state);
    const at = (day: number, population: number): string =>
      [
        ((Math.min(day, this.lastDay) / this.lastDay) * WIDTH).toFixed(1),
        (HEIGHT - 2 - (population / most) * (HEIGHT - 8)).toFixed(1),
      ].join(' ');
    const points = state.history
      .filter((sample) => sample.day > from && sample.day <= (end ?? this.lastDay + 100))
      .map((sample) => at(sample.day, sample.population));
    if (end !== null) points.push(at(end, 0));
    return `M${[at(from, populationOn(state, from)), ...points].join('L')}`;
  }

  /** The shown day and its people, in words. */
  get words(): string {
    const other = this.otherPeople.textContent;
    return `${this.year.textContent}, ${this.people.textContent}${other ? `, or ${other}` : ''}`;
  }

  move(day: number): void {
    const { state } = this;
    if (!state) return;
    this.day = day;
    this.seen = Math.max(this.seen, day);
    const share = Math.min(1, day / this.lastDay);
    this.pastBox.setAttribute('width', String(share * WIDTH));
    this.seenBox.setAttribute('width', String((this.seen / this.lastDay) * WIDTH));
    this.slider.value = String(Math.round(share * 1000));
    this.nameDay();
    this.slider.setAttribute('aria-valuetext', this.words);
  }

  /** The turn that a place on the line points at, if the visitor has already lived it. */
  private markNear(share: number): Mark | undefined {
    let best: Mark | undefined;
    let distance = NEAR * this.lastDay;
    for (const event of this.turns) {
      const away = Math.abs(event.day - share * this.lastDay);
      if (event.day > this.seen || away > distance) continue;
      best = event;
      distance = away;
    }
    return best;
  }

  private nameMark(event: Mark): void {
    this.year.textContent = `Year ${Math.floor(event.day / DAYS_PER_YEAR)}`;
    this.people.textContent = event.text;
    this.otherPeople.textContent = '';
  }

  private nameDay(): void {
    const { state, day } = this;
    if (!state) return;
    this.year.textContent = `Year ${Math.floor(day / DAYS_PER_YEAR)}`;
    this.people.textContent = peopleInWords(state, day);
    const { other } = this;
    this.otherPeople.textContent = other && day > other.day ? peopleInWords(other.state, day) : '';
  }
}
