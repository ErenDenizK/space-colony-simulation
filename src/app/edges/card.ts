/**
 * The words about one thing. Under the mouse they are only its name and the verdict. Once it is
 * chosen, one sentence comes under them, its small past, whoever belongs to it, and what can be
 * done. While the thing is out of the picture, its name is left, with an arrow that leads back.
 * All three are the same piece, so the name stays the same words from the first moment to the last.
 */

import { make } from '../dom.ts';
import { icon } from '../frost/icons.ts';
import { inGroups, type Near } from '../play/close-by.ts';
import type { Command } from '../play/commands.ts';
import type { Play } from '../play/play.ts';
import { isSame, nameOf, type Card, type Thing } from '../play/things.ts';
import type { Visit } from '../visit.ts';
import { arrow, pointAlong } from './arrow.ts';
import { heldKey } from './held-key.ts';
import { key, say, show } from './parts.ts';
import { ThingLine } from './thing-line.ts';
import { Turning } from './turning.ts';
import { waysBack } from './ways-back.ts';

/** This many lines of names stand there at once. Whoever is less close comes when called. */
const MOST_LINES = 3;
/** The same for a house, where all of them stand in one flow of names. */
const MOST_IN_HOUSE = 9;

export type Form = 'name' | 'card' | 'arrow';

/** What a thing is called and how it is. `Card` has the same words. */
export type Name = Pick<Card, 'title' | 'state' | 'isTrouble'>;

export class CardPage {
  readonly node: HTMLElement;
  form: Form = 'name';
  private readonly visit: Visit;
  private readonly play: Play;
  private readonly title = make('h2');
  private readonly state = make('span', { class: 'state-words' });
  private readonly text = make('p', { class: 'said' });
  private readonly line: ThingLine;
  private readonly near = make('div', { class: 'near' });
  private readonly deeds = make('div', { class: 'deeds' });
  private readonly back: HTMLButtonElement;
  private readonly close: HTMLButtonElement;
  private readonly more: HTMLElement;
  private readonly goThere: HTMLButtonElement;
  private readonly turning: Turning;
  /** What it was about when it was written last. */
  private about: Thing | null = null;
  private wasDone = false;
  private written = '';
  private hasAll = false;
  /** The name that was just touched, or that it goes back from. The next thing comes into this card. */
  private touched: { from?: HTMLElement; to?: Thing } | null = null;

  constructor(visit: Visit, play: Play) {
    this.visit = visit;
    this.play = play;
    this.line = new ThingLine((day) => visit.pullTo(day));
    this.back = key({
      class: 'small back',
      sign: 'back',
      name: 'Back',
      data: { open: 'before' },
      act: () => {
        this.touched = play.thing && { to: play.thing };
        play.goBack();
      },
    });
    this.close = key({
      class: 'small let-go',
      sign: 'close',
      name: 'Let go',
      letter: 'Esc',
      act: () => play.letGo(),
    });
    this.goThere = make('button', {
      class: 'go-there',
      attributes: { type: 'button', 'data-tip': 'Go there' },
      on: { click: () => play.goThere() },
    });
    this.goThere.append(arrow(14));
    this.more = make('div', { class: 'more' }, this.text, this.line.node, this.near, this.deeds);
    this.node = make(
      'section',
      { class: 'about' },
      make('header', {}, this.back, this.title, this.state),
      this.close,
      this.more,
      this.goThere,
    );
    const { back, title, state, text, near, deeds, close, goThere } = this;
    this.turning = new Turning(
      [back, title, state, text, this.line.node, near, deeds, close, goThere],
      { title, column: [text, this.line.node, near, deeds] },
      visit.view.calm,
    );
    this.take('name');
  }

  /** Whether the next thing was called from this card, and has to come into it. */
  get leadsOn(): boolean {
    return this.touched !== null;
  }

  /** Becomes a name, a card, or an arrow. What does not belong to that form fades. */
  take(form: Form): void {
    const { node, more, back, close, goThere, state, turning } = this;
    this.form = form;
    // Somebody who listens hears of what is chosen, and not of all that a mouse passes.
    node.setAttribute('aria-live', form === 'card' ? 'polite' : 'off');
    turning.turn(() => {
      for (const one of ['name', 'card', 'arrow']) node.classList.toggle(`is-${one}`, one === form);
      node.classList.remove('to-the-left');
    });
    for (const part of [more, back, close]) part.inert = form !== 'card';
    goThere.inert = form !== 'arrow';
    turning.drop();
    turning.show((part) => {
      if (part === this.title) return true;
      if (part === state) return form !== 'arrow';
      return part === goThere ? form === 'arrow' : form === 'card';
    });
  }

  /** Writes the name alone, for whoever only points. */
  name(name: Name): void {
    const written = `${name.title}\n${name.state}`;
    if (written === this.written) return;
    this.written = written;
    this.about = null;
    show(this.back, false);
    this.turning.turn(() => this.write(name));
  }

  private write({ title, state, isTrouble }: Name): void {
    say(this.title, title);
    say(this.state, state);
    this.state.classList.toggle('trouble', isTrouble);
    this.goThere.setAttribute('aria-label', `Go to ${title}`);
  }

  /** Turns the arrow at the name, and the one on the key that leads to an unseen thing. */
  point(way: { x: number; y: number }): void {
    const { classList } = this.node;
    const isLeft = this.form === 'arrow' && way.x < 0;
    if (isLeft !== classList.contains('to-the-left'))
      this.turning.turn(() => classList.toggle('to-the-left', isLeft));
    for (const node of this.node.querySelectorAll<SVGSVGElement>('.arrow')) pointAlong(node, way);
  }

  /** Writes everything about the chosen thing, if anything has changed. */
  tell(card: Card, isUnseen: boolean): void {
    const { play, visit } = this;
    const { done, doing, commands, thing, before } = play;
    const isWith = isSame(play.eye.followed, thing);
    const isOther = !isSame(this.about, thing);
    if (isOther) this.hasAll = false;
    const written = JSON.stringify([
      thing,
      card,
      done?.text,
      this.hasAll,
      commands.map(({ words }) => words),
      doing?.label,
      visit.followed?.life.person,
      visit.running,
      isWith,
      play.isSitting,
      this.atWindow(thing),
      isUnseen,
      before,
    ]);
    if (written === this.written) return;
    this.written = written;
    const { touched } = this;
    this.touched = null;
    const isFirst = this.about === null;
    this.about = thing;
    const write = (): void => {
      this.write(card);
      this.writeBack(before);
      this.writePast(card, thing, done?.question.intervention.day ?? null);
      say(this.text, done?.text ?? (card.text || this.atWindow(thing)));
      show(this.text, this.text.textContent !== '');
      this.writeNear(card.near);
      this.deeds.replaceChildren(...this.keys(isWith, isUnseen));
      show(this.deeds, this.deeds.childElementCount > 0);
    };
    const isAnswer = this.wasDone !== (done !== null);
    this.wasDone = done !== null;
    // A name that was there before the card stays as it is, and the rest comes under it. While
    // years pass, numbers only count on.
    if (isFirst || (!isOther && !isAnswer && visit.playing)) {
      write();
      this.turning.measure();
      return;
    }
    const to = touched?.to;
    this.turning.turn(write, {
      from: touched?.from,
      to: to && (() => this.near.querySelector(`[data-thing="${idOf(to)}"]`)),
    });
  }

  /** What the film of a window says of whoever lives there, as long as the eye looks into it. */
  private atWindow(thing: Thing | null): string {
    const { visit } = this;
    if (thing?.kind !== 'person' || !visit.isDown) return '';
    if (visit.view.residents[0]?.resident !== thing.person) return '';
    const text = visit.resident?.text;
    return typeof text === 'string' ? text : '';
  }

  private writeBack(before: Thing | null): void {
    const { back, visit } = this;
    show(back, before !== null);
    const from = before && visit.run && nameOf(before, visit.run.state, visit.day);
    back.dataset['tip'] = from ? `Back to ${from.title}` : 'Back';
  }

  private writePast({ past }: Card, thing: Thing | null, own: number | null): void {
    // Where nothing has happened, the line would say nothing.
    const hasPast = own !== null || past.marks.length > 0;
    show(this.line.node, hasPast);
    const isSomebody = thing?.kind === 'person' || thing?.kind === 'stone';
    if (hasPast) this.line.write(past, own, isSomebody);
  }

  // -------------------------------------------------------------------------
  // Whoever belongs to it

  private writeNear(near: readonly Near[]): void {
    const groups = inGroups(near);
    const isHouse = groups.length === 1 && groups[0]!.word === '';
    let hidden = 0;
    if (!this.hasAll && isHouse) {
      const { members } = groups[0]!;
      if (members.length > MOST_IN_HOUSE + 1) hidden = members.splice(MOST_IN_HOUSE).length;
    } else if (!this.hasAll) {
      const rest = groups.slice(MOST_LINES).flatMap(({ members }) => members);
      // A single name needs no more room than the word that would call it.
      if (rest.length > 1) {
        groups.length = MOST_LINES;
        hidden = rest.length;
      }
    }
    const lines = groups.flatMap(({ word, members }) => [
      word && make('span', { class: 'kin', text: word }),
      make('div', { class: 'names' }, ...members.map((member) => this.nameOf(member))),
    ]);
    const more =
      hidden > 0 &&
      make(
        'button',
        {
          class: 'name rest',
          attributes: { type: 'button' },
          on: {
            click: () => {
              this.hasAll = true;
              this.play.refresh();
            },
          },
        },
        `${hidden} more`,
        icon('onward', 10),
      );
    this.near.classList.toggle('in-lines', !isHouse);
    this.near.replaceChildren(...[...lines, more].filter((one) => one !== '' && one !== false));
    show(this.near, near.length > 0);
  }

  private nameOf({ thing, name, note, isGone, hint }: Near): HTMLElement {
    const node: HTMLElement = make(
      'button',
      {
        class: `name${isGone ? ' gone' : ''}`,
        attributes: {
          type: 'button',
          'data-near': name,
          'data-thing': idOf(thing),
          ...(hint ? { 'data-tip': hint } : {}),
        },
        on: {
          click: () => {
            this.touched = { from: node };
            this.play.goOn(thing);
          },
        },
      },
      make('b', { text: name }),
      note && ` ${note}`,
    );
    return node;
  }

  // -------------------------------------------------------------------------
  // What can be done

  private keys(isWith: boolean, isUnseen: boolean): HTMLElement[] {
    const { play, visit } = this;
    if (play.done) return waysBack(visit);
    const { thing } = play;
    const all =
      thing?.kind === 'person'
        ? this.waysToGoAlong(thing.person, isWith)
        : play.commands.map((command) => this.commandKey(command));
    if (!isUnseen || !play.wayTo()) return all;
    return [key({ words: 'Go there', sign: arrow(12), act: () => play.goThere() }), ...all];
  }

  private commandKey(command: Command): HTMLElement {
    const { doing } = this.play;
    const node = (command.isHeavy ? heldKey : key)({
      class: doing === command.question ? 'doing' : '',
      words: command.words,
      name: command.effect,
      data: { command: command.words },
      act: () => void this.play.do(command),
    });
    node.disabled = doing !== null;
    return node;
  }

  private waysToGoAlong(person: number, isWith: boolean): HTMLElement[] {
    const { visit, play } = this;
    if (visit.other || visit.followed?.life.person === person) return [];
    const { eye } = play;
    const follow = key({
      class: isWith ? 'lit' : '',
      words: isWith ? 'Following' : 'Follow',
      name: isWith ? 'Stay behind' : 'The eye goes along with them',
      act: () => {
        eye.goAlongWith(isWith ? null : { kind: 'person', person });
        play.refresh();
      },
    });
    follow.setAttribute('aria-pressed', String(isWith));
    return [
      ...(play.isSitting ? [] : [follow]),
      key({
        words: 'Whole life',
        name: 'From the first day to the last, at their window',
        act: () => visit.followPerson(person),
      }),
    ];
  }

  /** Lets time pass, on glass of a size. */
  advance(seconds: number, width: number, height: number): void {
    this.turning.advance(seconds, width, height);
  }
}

/** Tells the names in a card apart. */
const idOf = (thing: Thing): string => {
  switch (thing.kind) {
    case 'sky':
      return 'sky';
    case 'remain':
      return `${thing.of} ${thing.event}`;
    case 'structure':
      return `structure ${thing.structure}`;
    default:
      return `${thing.kind} ${thing.person}`;
  }
};
