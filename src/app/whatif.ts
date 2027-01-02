/** Asks "What if?", and says what came of it: two futures of one colony, and many lucks. */

import {
  compareFutures,
  judgeLuck,
  judgeLucks,
  fateOf,
  type Fate,
  type Future,
  type Trial,
} from '../core/colony/compare.ts';
import { yearAsked, type Question } from '../core/colony/questions.ts';
import { DAYS_PER_YEAR } from '../core/colony/types.ts';
import { make, svg } from './dom.ts';

/** Other lucks under which a question is asked again. */
export const LUCKS = 20;

const WIDTH = 190;
const DOT = 3.2;
/** Room for one dot, sideways and upward. */
const PITCH = 7.4;

/** The questions that can be asked about the shown day, each as the end of one sentence. */
export function questionList(
  questions: readonly Question[],
  ask: (question: Question) => void,
  leave: () => void,
): HTMLElement {
  const [first] = questions;
  // A blow that has just come is asked about in the year in which it came.
  const year = questions.find(({ intervention }) => intervention.kind === 'other-luck') ?? first;
  return make(
    'section',
    { class: 'questions' },
    make('h2', {
      text: year ? `What if, in year ${yearAsked(year)},` : 'Nobody is left to ask about.',
    }),
    make(
      'ol',
      { class: 'lines' },
      ...questions.map((question) =>
        make(
          'li',
          { class: 'row' },
          make('button', {
            class: 'row-head',
            text: question.text,
            attributes: { type: 'button' },
            on: { click: () => ask(question) },
          }),
        ),
      ),
    ),
    make('p', {
      class: 'why',
      text: year
        ? 'Move along the line of years below to ask about another time.'
        : 'Move back along the line of years below.',
    }),
    make('button', {
      class: 'quiet',
      text: 'Never mind',
      attributes: { type: 'button' },
      on: { click: leave },
    }),
  );
}

/** One row of dots: each is a life of the colony, and stands at the year in which it ended. */
export class Row {
  readonly node: HTMLElement;
  private readonly picture = svg('svg', { width: WIDTH, role: 'img' });
  private readonly count = make('span', { class: 'lucks-count' });
  /** The years at both ends of the line. Only a face with room for them shows them. */
  private readonly ends = make('span', { class: 'lucks-ends' });
  private readonly label: string;
  private readonly tallest: number;

  /** Above `tallest` dots, those that ended in one year go on in the column of the next. */
  constructor(label: string, tallest = Infinity) {
    this.label = label;
    this.tallest = tallest;
    this.node = make(
      'div',
      { class: 'lucks-row' },
      make('span', { text: label }),
      this.picture as unknown as HTMLElement,
      this.count,
      this.ends,
    );
  }

  /** `from` and `to` are the days at both ends of the line. */
  show(fates: readonly Fate[], from: number, to: number): void {
    const columns = new Map<number, number>();
    const alive = fates.filter((fate) => fate.alive).length;
    const last = Math.floor((WIDTH - PITCH) / PITCH);
    const spots = fates.map((fate) => {
      // Those that hold on stand in a block of their own at the end of the line.
      const share = Math.min(1, Math.max(0, (fate.day - from) / Math.max(1, to - from)));
      let column = fate.alive ? last : Math.min(last - 4, Math.round(share * (last - 4)));
      const isFull = (): boolean => (columns.get(column) ?? 0) >= this.tallest;
      while (!fate.alive && isFull() && column < last - 4) column += 1;
      while (!fate.alive && isFull() && column > 0) column -= 1;
      const row = columns.get(column) ?? 0;
      columns.set(column, row + 1);
      return fate.alive
        ? { alive: true, column: last - (row % 4), row: Math.floor(row / 4) }
        : { alive: false, column, row };
    });
    const height = PITCH * (1 + Math.max(2, ...spots.map(({ row }) => row)));
    this.picture.setAttribute('height', String(height + 1));
    // A face may draw it larger than it is.
    this.picture.setAttribute('viewBox', `0 0 ${WIDTH} ${height + 1}`);
    this.picture.replaceChildren(
      ...spots.map(({ alive: lives, column, row }) =>
        svg('circle', {
          cx: (column + 0.5) * PITCH,
          cy: height - (row + 0.5) * PITCH,
          r: DOT,
          class: lives ? 'holds' : 'ends',
        }),
      ),
      svg('rect', { x: 0, y: height, width: WIDTH, height: 1, class: 'ground' }),
    );
    this.picture.setAttribute('aria-label', `${this.label}: ${alive} of ${fates.length} hold on.`);
    this.count.textContent = String(alive);
    this.count.dataset['of'] = String(fates.length);
    this.ends.replaceChildren(
      ...[from, to].map((day) => make('span', { text: `${Math.floor(day / DAYS_PER_YEAR)}` })),
    );
  }
}

/** The answer to one question, told once both futures have been seen. */
export class Answer {
  readonly node: HTMLElement;
  readonly question: Question;
  private readonly rows: Row[];
  private readonly words = make('p', { class: 'why' });
  private readonly verdict = make('p');
  private readonly trials: Trial[] = [];
  private readonly shown: Trial;
  private readonly lastDay: number;
  /** Whether some of the lives will never come. */
  private hasFailed = false;

  constructor(was: Future, now: Future, question: Question, years: number, leave: () => void) {
    this.question = question;
    this.lastDay = years * DAYS_PER_YEAR;
    this.shown = { luck: 0, was: fateOf(was.state), now: fateOf(now.state) };
    const { headline, sentences } = compareFutures(was, now, question);
    // Where only luck is different, both rows would show the same.
    this.rows = this.onlyLuck
      ? [new Row(question.label)]
      : [new Row('As it was'), new Row(question.label)];
    this.node = make(
      'div',
      {},
      make('h2', { text: headline }),
      ...sentences.map((text) => make('p', { text })),
      make('h3', { text: 'Was it only luck?' }),
      this.words,
      make('div', { class: 'lucks' }, ...this.rows.map(({ node }) => node)),
      this.verdict,
      make(
        'p',
        { class: 'leave' },
        make('button', {
          class: 'link',
          text: 'Leave it as it was',
          attributes: { type: 'button' },
          on: { click: leave },
        }),
      ),
    );
    this.write();
  }

  private get onlyLuck(): boolean {
    return this.question.intervention.kind === 'other-luck';
  }

  /** Adds the end of one more pair of lives. */
  add(trial: Trial): void {
    this.trials.push(trial);
    this.trials.sort((a, b) => a.luck - b.luck);
    this.write();
  }

  /** Says that some lives will never come. What is known already stays. */
  fail(): void {
    this.words.textContent =
      'The other lucks could not be lived through. Check the connection and ask again.';
    this.hasFailed = true;
  }

  private write(): void {
    const { trials, question } = this;
    const year = yearAsked(question);
    const done = trials.length >= LUCKS;
    const dots = `A dot is a colony, at the year of its end.${done ? ' The bright ones hold on.' : ''}`;
    if (!this.hasFailed)
      this.words.replaceChildren(
        done
          ? `Twenty other lucks from year ${year} on${this.onlyLuck ? '' : ', each lived twice'}. ${dots}`
          : `Living through twenty other lucks from year ${year} on.`,
        done ? '' : make('span', { class: 'meaning', text: ` ${dots}` }),
        done
          ? ''
          : make('span', {
              class: 'progress',
              text: ` ${trials.length} ${trials.length === 1 ? 'is' : 'are'} done.`,
            }),
      );
    this.rows.at(-1)!.show(
      trials.map((trial) => (this.onlyLuck ? trial.was : trial.now)),
      question.day,
      this.lastDay,
    );
    if (!this.onlyLuck)
      this.rows[0]!.show(
        trials.map((trial) => trial.was),
        question.day,
        this.lastDay,
      );
    this.verdict.textContent = !done
      ? ''
      : this.onlyLuck
        ? judgeLuck(trials)
        : judgeLucks(trials, this.shown, question.label);
  }
}
