/**
 * Finds somebody, a building, or a moment by a few letters. It opens in the glass of the news, like
 * the story. Before a letter is written, it names a few whom one could look for, so that nobody has
 * to know a name first.
 */

import type { ColonyState, Person } from '../../core/colony/types.ts';
import type { Beat } from '../beats.ts';
import { make } from '../dom.ts';
import { isHere, known } from '../known.ts';
import { find, type Found } from '../play/find.ts';
import type { Thing } from '../play/things.ts';
import type { Visit } from '../visit.ts';
import { key, say, show } from './parts.ts';

const NOBODY = 'Nothing here has these letters.';
const WHOM = 'A few to begin with';
const EMPTY = 'Nobody is left here. Ask for a name.';

export interface FindWays {
  readonly goToThing: (thing: Thing) => void;
  readonly goToMoment: (beat: Beat) => void;
}

/** A few who live here on a day, each with the reason to ask for them. Nobody is named twice. */
export function firstToFind(state: ColonyState, day: number): Found[] {
  const here = state.people.filter((person) => isHere(person, day));
  const youngest = known(state);
  const by = (isBefore: (one: Person, other: Person) => boolean): Person | undefined =>
    here.reduce<Person | undefined>(
      (best, one) => (best && !isBefore(one, best) ? best : one),
      undefined,
    );
  const reasons: [Person | null | undefined, string][] = [
    [youngest && isHere(youngest, day) ? youngest : null, 'came with the first ship'],
    [by((one, other) => one.bornDay < other.bornDay), 'the oldest'],
    [by((one, other) => one.bornDay > other.bornDay), 'the youngest'],
  ];
  const named = new Set<number>();
  return reasons.flatMap(([person, note]) => {
    if (!person || named.has(person.id)) return [];
    named.add(person.id);
    return [{ title: person.name, note, to: { kind: 'person', person: person.id } }];
  });
}

export class Find {
  readonly node: HTMLElement;
  private readonly visit: Visit;
  private readonly ways: FindWays;
  private readonly input = make('input', {
    attributes: {
      type: 'search',
      placeholder: 'A name, a building, a word',
      'aria-label': 'Find somebody or something',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      enterkeyhint: 'go',
    },
    on: {
      input: () => this.write(),
      keydown: (event) => this.press(event),
    },
  });
  private readonly list = make('div', {
    class: 'found',
    on: { keydown: (event) => this.walk(event) },
  });
  private readonly words = make('p', { class: 'quiet', attributes: { role: 'status' } });
  private all: readonly Found[] = [];

  constructor(visit: Visit, ways: FindWays) {
    this.visit = visit;
    this.ways = ways;
    this.node = make(
      'section',
      { class: 'find-page', attributes: { 'aria-label': 'Find' } },
      this.input,
      this.words,
      this.list,
    );
  }

  /** Begins anew. The hand that has called it writes at once. */
  begin(): void {
    this.input.value = '';
    this.write();
  }

  /** Has to run within the click, or a tablet brings no keyboard. */
  focus(): void {
    this.input.focus({ preventScroll: true });
  }

  /** Looks again, because the letters or the day have changed. */
  write(): void {
    const { visit, input, words, list } = this;
    // A line that somebody has reached with the keyboard may not be taken away under them.
    if (list.contains(document.activeElement)) return;
    const { run, day, telling } = visit;
    if (!run) return;
    const wanted = input.value.trim();
    // What is still to come stays unknown, also to whoever asks for it by a word.
    const told = telling.beats.filter((beat) => beat.day <= day);
    const all = wanted ? find(wanted, run.state, told, day) : firstToFind(run.state, day);
    if (wanted) say(words, all.length === 0 ? NOBODY : '');
    else say(words, all.length === 0 ? EMPTY : WHOM);
    show(words, words.textContent !== '');
    const isSame = JSON.stringify(all) === JSON.stringify(this.all);
    this.all = all;
    if (!isSame) this.list.replaceChildren(...all.map((one) => this.lineOf(one)));
  }

  private lineOf(found: Found): HTMLElement {
    return key({
      class: 'line',
      words: found.title,
      note: found.note,
      act: () => this.goTo(found),
    });
  }

  private goTo({ to }: Found): void {
    if ('kind' in to) this.ways.goToThing(to);
    else this.ways.goToMoment(to);
  }

  /** The arrows go from line to line, and from the first one back to the letters. */
  private walk(event: KeyboardEvent): void {
    const { target, key: pressed } = event;
    if (!(target instanceof HTMLElement) || !/^Arrow(Up|Down)$/.test(pressed)) return;
    const next =
      pressed === 'ArrowDown'
        ? target.nextElementSibling
        : (target.previousElementSibling ?? this.input);
    if (next instanceof HTMLElement) next.focus({ preventScroll: true });
    event.preventDefault();
    event.stopPropagation();
  }

  /** Enter takes the first one, and the arrows go down into the list. */
  private press(event: KeyboardEvent): void {
    const [first] = this.all;
    if (event.key === 'Enter' && first) this.goTo(first);
    else if (event.key === 'ArrowDown')
      this.list.querySelector('button')?.focus({ preventScroll: true });
    else return;
    event.preventDefault();
  }
}
