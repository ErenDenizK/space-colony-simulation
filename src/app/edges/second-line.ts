/**
 * Two lines of people under something that happened: the town as it was, and the same town without
 * it. The second line grows while it is lived. Below them, one sentence says what it comes to.
 */

import { DAYS_PER_YEAR, type ColonyEvent } from '../../core/colony/types.ts';
import { undoingOf, type Undoing } from '../../core/colony/undo.ts';
import { make, svg } from '../dom.ts';
import { lineOf, peopleAt, type Line } from '../line-of-people.ts';
import { lastDayOf } from '../timeline.ts';
import type { Lived, Visit } from '../visit.ts';
import { sayWithout, SecondLives, type GrowingLine, type NoLine } from '../without.ts';

const WIDTH = 240;
const HEIGHT = 58;
/** Room above the highest point, so that no line is cut. */
const ABOVE = 3;

const yearOf = (day: number): number => Math.floor(day / DAYS_PER_YEAR);

export class SecondLine {
  private readonly visit: Visit;
  /** Until which day the shown colony has been seen. Nothing later may be told. */
  private readonly seen: () => number;
  private lives: { of: Lived; second: SecondLives } | null = null;

  constructor(visit: Visit, seen: () => number) {
    this.visit = visit;
    this.seen = seen;
  }

  /** How an event can be taken out of the shown colony, or null where nobody can. */
  undoingOf(event: ColonyEvent | undefined): Undoing | null {
    const { run, other, shared } = this.visit;
    // The luck of a living colony is the same for everybody, and nobody tries it.
    return run && !other && !shared && event ? undoingOf(run.state, event) : null;
  }

  /** Lets go of every life, because another colony is shown. */
  forget(): void {
    this.lives?.second.dismiss();
    this.lives = null;
  }

  /** The two lines and their sentence, which grow by themselves. Null where there is no second one. */
  of(event: ColonyEvent): HTMLElement | null {
    const { visit } = this;
    const { run } = visit;
    const undoing = this.undoingOf(event);
    if (!run || !undoing) return null;
    if (this.lives?.of !== run) {
      this.forget();
      this.lives = { of: run, second: new SecondLives(visit.experiment) };
    }
    const end = run.state.outcome;
    const isOver = end !== null && this.seen() >= end.day - 1;
    const until = isOver ? lastDayOf(run.state) : this.seen();
    // How many of them will die may not be known yet.
    const isKnown = (undoing.intervention.people ?? []).every(
      (id) => (run.state.people[id]?.end?.day ?? 0) <= until,
    );
    const label = isKnown ? undoing.label : 'Without these deaths';
    const was = lineOf(run.state, until);
    const { name } = run.report;
    const picture = svg('svg', {
      viewBox: `0 0 ${WIDTH} ${HEIGHT + 1}`,
      width: WIDTH,
      height: HEIGHT + 1,
      role: 'img',
    });
    const years = make('div', { class: 'years-of-lines' });
    const words = make('p', { class: 'without-words', attributes: { 'aria-live': 'polite' } });
    const names = make(
      'p',
      { class: 'names-of-lines' },
      make('span', { class: 'as-it-was', text: 'As it was' }),
      make('span', { class: 'without-it', text: label }),
    );
    const node = make(
      'div',
      { class: 'second-line' },
      names,
      picture as unknown as HTMLElement,
      years,
      words,
      make('p', { class: 'one-life', text: 'One life, with the same luck in everything else.' }),
    );
    const draw = (now: Line, isDone: boolean): void => {
      const lived = now.end?.day ?? now.counts.at(-1)?.[0] ?? 0;
      const last = isDone && !now.end ? until : Math.max(lived, was.end?.day ?? until, 1);
      const most = Math.max(1, ...[was, now].flatMap(({ counts }) => counts.map(([, n]) => n)));
      const x = (day: number): string => ((day / last) * WIDTH).toFixed(1);
      const y = (people: number): string =>
        (HEIGHT - (people / most) * (HEIGHT - ABOVE)).toFixed(1);
      const path = (line: Line, from: number): string => {
        const points = line.counts.filter(
          ([day]) => day >= from && (!line.end || day < line.end.day),
        );
        const all = [
          [from, peopleAt(line, from)] as const,
          ...points,
          ...(line.end
            ? [[line.end.day, points.at(-1)?.[1] ?? 0] as const, [line.end.day, 0] as const]
            : []),
        ];
        return all
          .map(([day, people], i) => `${i === 0 ? 'M' : 'L'}${x(day)} ${y(people)}`)
          .join('');
      };
      picture.replaceChildren(
        svg('rect', { x: 0, y: HEIGHT, width: WIDTH, height: 1, class: 'ground' }),
        svg('rect', { x: x(undoing.until), y: 0, width: 1, height: HEIGHT, class: 'parting' }),
        svg('path', { d: path(was, 0), class: 'as-it-was' }),
        svg('path', { d: path(now, undoing.day), class: 'without-it' }),
      );
      years.replaceChildren(
        make('span', { text: 'Year 0' }),
        make('span', { text: `Year ${yearOf(last)}` }),
      );
    };
    const tell = (line: GrowingLine | NoLine): void => {
      if (typeof line === 'string') {
        words.textContent =
          line === 'left'
            ? 'You asked something else before this was known.'
            : 'Something went wrong here, so nobody knows how it would have been.';
        return;
      }
      draw(line, line.isDone);
      const text = line.isDone
        ? sayWithout(name, label, was, line, until, !isOver)
        : 'The town lives these years once more.';
      if (words.textContent !== text) {
        words.textContent = text;
        // Below a long way back, the sentence would stand under the edge of the glass.
        node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
      if (line.isDone) picture.setAttribute('aria-label', `People who live there. ${text}`);
    };
    draw({ counts: [], end: null }, false);
    words.textContent = 'The town lives these years once more.';
    this.lives.second.ask(undoing, until, tell);
    return node;
  }
}
