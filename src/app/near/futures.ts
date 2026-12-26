/**
 * Two futures side by side. Each has its name at the foot of the line between them, with how many
 * live in it, and the one key that matters: to live on in this one. Between them lies the answer.
 */

import { make } from '../dom.ts';
import { givesWay } from '../frost/press.ts';
import type { Visit } from '../visit.ts';
import { signKey } from './corner.ts';

/** One of the two: its name, its people, and the way into it. */
class Side {
  readonly node: HTMLElement;
  private readonly name = make('span', { class: 'future-name' });
  private readonly people = make('b');
  private readonly key: HTMLButtonElement;

  constructor(className: string, act: () => void) {
    this.key = make('button', {
      class: 'future-key',
      text: 'Live on here',
      attributes: { type: 'button' },
      on: { click: act },
    });
    givesWay(this.key);
    this.node = make(
      'div',
      { class: `glass future ${className}` },
      this.name,
      this.people,
      this.key,
    );
  }

  show(name: string, people: string): void {
    if (this.name.textContent !== name) {
      this.name.textContent = name;
      this.key.setAttribute('aria-label', `Live on here: ${name}`);
    }
    if (this.people.textContent !== people) this.people.textContent = people;
  }
}

export class Futures {
  private readonly node: HTMLElement;
  private readonly was: Side;
  private readonly now: Side;
  private readonly visit: Visit;
  private left = '';

  constructor(visit: Visit, showAnswer: (key: HTMLElement) => void) {
    this.visit = visit;
    // The way back to one future is the same that leaves a single life.
    this.was = new Side('was', () => visit.letGo());
    this.now = new Side('now', () => visit.offers.find(({ name }) => name === 'live on')?.act());
    const answer = signKey('compare', 'What came of it', '', () => showAnswer(answer));
    this.node = make(
      'div',
      { class: 'futures' },
      this.was.node,
      make('div', { class: 'glass answer-key' }, answer),
      this.now.node,
    );
    this.node.inert = true;
    document.body.append(this.node);
  }

  update(people: readonly string[]): void {
    const { other } = this.visit;
    this.node.classList.toggle('on', other !== null);
    this.node.inert = other === null;
    if (!other) return;
    this.was.show('As it was', people[0] ?? '');
    this.now.show(other.question.label, people[1] ?? people[0] ?? '');
  }

  /** Stands at the line between them, wherever somebody has pulled it. */
  place(split: number): void {
    const left = `${Math.round(split * innerWidth)}px`;
    if (!this.visit.other || left === this.left) return;
    this.left = left;
    this.node.style.transform = `translateX(${left})`;
  }
}
