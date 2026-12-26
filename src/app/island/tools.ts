/** The tools that lie ready in the island: ways of seeing, ways of stepping in, and what if. */

import type { Question } from '../../core/colony/questions.ts';
import { yearAsked } from '../../core/colony/questions.ts';
import { make } from '../dom.ts';
import type { IconName } from '../frost/icons.ts';
import { SIGHTS, type DeedName, type DeedTool, type SightKind } from '../play/tools.ts';
import { key } from './keys.ts';
import { actsOf, type Act } from './told.ts';
import { hold, press, say } from './write.ts';

export const DEED_SIGNS: Record<DeedName, IconName> = {
  break: 'break',
  renew: 'renew',
  storm: 'storm',
  tear: 'tear',
  strike: 'strike',
  flare: 'flare',
  quake: 'quake',
  illness: 'illness',
  people: 'people',
  spares: 'ship',
  reactors: 'reactors',
  'lose ship': 'loseShip',
  'no ships': 'close',
};

/** A line of words that explains whichever key the pointer rests on. */
class Explained {
  readonly node = make('p', { class: 'explained' });
  private usual = '';

  /** What it says while the pointer rests on nothing. */
  set rest(words: string) {
    if (words === this.usual) return;
    if (this.node.textContent === this.usual) say(this.node, words);
    this.usual = words;
  }

  on(node: HTMLElement, words: string): void {
    for (const begin of ['pointerenter', 'focus'] as const)
      node.addEventListener(begin, () => say(this.node, words));
    for (const end of ['pointerleave', 'blur'] as const)
      node.addEventListener(end, () => say(this.node, this.usual));
  }
}

/** Ways of seeing the same land. */
export class Eyes {
  readonly node: HTMLElement;
  private readonly keys: HTMLButtonElement[];
  private readonly explained = new Explained();

  constructor(see: (eye: SightKind | null) => void) {
    this.keys = SIGHTS.map(({ eye, name, words }) => {
      const node = key({
        name,
        words: name,
        sign: eye ?? 'day',
        act: () => see(eye),
        look: 'tool',
        tool: eye ?? 'day',
      });
      this.explained.on(node, words);
      return node;
    });
    this.node = make(
      'section',
      { class: 'eyes' },
      this.explained.node,
      make('div', { class: 'tools' }, ...this.keys),
    );
  }

  show(sight: SightKind | null): void {
    this.keys.forEach((node, i) => press(node, SIGHTS[i]!.eye === sight));
    this.explained.rest = SIGHTS.find(({ eye }) => eye === sight)!.words;
  }
}

/** Ways of stepping in, and the way back from the last one. */
export class Hands {
  readonly node: HTMLElement;
  private readonly keys = new Map<DeedName, HTMLButtonElement>();
  private readonly grid = make('div', { class: 'tools' });
  private readonly explained = new Explained();
  private readonly back = make('div', { class: 'back' });
  private readonly take: (tool: DeedTool) => void;
  private done = '';

  constructor(take: (tool: DeedTool) => void) {
    this.take = take;
    this.node = make('section', { class: 'hands' }, this.explained.node, this.grid, this.back);
  }

  show(tools: readonly DeedTool[], last: string, acts: readonly Act[]): void {
    hold(
      this.grid,
      tools.map((tool) => this.keyOf(tool)),
    );
    this.explained.rest =
      tools.length > 0
        ? 'Step in. The colony lives on from here with what you do.'
        : 'There is nothing left that could be done here.';
    this.back.hidden = last === '';
    if (last === this.done) return;
    this.done = last;
    this.back.replaceChildren(make('span', { text: last }), actsOf(acts));
  }

  private keyOf(tool: DeedTool): HTMLButtonElement {
    const known = this.keys.get(tool.name);
    if (known) return known;
    const { name, words, effect } = tool;
    const sign = DEED_SIGNS[name];
    const node = key({
      ...{ name: words, words, sign, look: 'tool', tool: name },
      act: () => this.take(tool),
    });
    this.explained.on(node, effect);
    this.keys.set(name, node);
    return node;
  }
}

/** What could have been different on this day, and once two futures are shown, what came of it. */
export class Asks {
  readonly node: HTMLElement;
  private readonly answer = make('div', { class: 'answer' });
  private readonly heading = make('h3');
  private readonly list = make('ol', { class: 'lines' });
  private readonly ask: (question: Question) => void;
  private written: string | null = null;

  constructor(ask: (question: Question) => void) {
    this.ask = ask;
    this.node = make(
      'section',
      { class: 'asks scrolls' },
      this.answer,
      make('div', { class: 'questions' }, this.heading, this.list),
    );
  }

  /** `back` leads to a year in which there is still somebody to ask about. */
  show(questions: readonly Question[], answer: HTMLElement | null, back: Act | null): void {
    hold(this.answer, answer ? [answer] : []);
    this.answer.hidden = answer === null;
    const written = questions.map(({ day, text }) => `${day} ${text}`).join('|');
    if (written === this.written) return;
    this.written = written;
    const [first] = questions;
    say(
      this.heading,
      first
        ? `What if, in year ${yearAsked(questions.at(-1) ?? first)},`
        : 'Nobody is left to ask about.',
    );
    if (!first) {
      this.list.replaceChildren(...(back ? [make('li', {}, actsOf([back]))] : []));
      return;
    }
    this.list.replaceChildren(
      ...questions.map((question) =>
        make(
          'li',
          { class: 'row' },
          make('button', {
            class: 'row-head',
            text: question.text,
            attributes: { type: 'button' },
            on: { click: () => this.ask(question) },
          }),
        ),
      ),
    );
  }
}
