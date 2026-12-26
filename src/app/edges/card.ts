/**
 * The words about one thing: its name and the verdict, one sentence, its small past, whoever
 * belongs to it, and what can be done. Nothing stands here twice, and what is empty is left out.
 */

import { make } from '../dom.ts';
import { inGroups, type Near } from '../play/close-by.ts';
import type { Command } from '../play/commands.ts';
import type { Play } from '../play/play.ts';
import { isSame, nameOf, type Card } from '../play/things.ts';
import type { OfferName, Visit } from '../visit.ts';
import { heldKey } from './held-key.ts';
import { key, say, show } from './parts.ts';
import { ThingLine } from './thing-line.ts';

/** This many names stand there at once. The rest comes when it is called. */
const MOST_NAMES = 9;

export class CardPage {
  readonly node: HTMLElement;
  private readonly visit: Visit;
  private readonly play: Play;
  private readonly title = make('h2');
  private readonly state = make('span', { class: 'state-words' });
  private readonly text = make('p');
  private readonly line: ThingLine;
  private readonly near = make('div', { class: 'near' });
  private readonly deeds = make('div', { class: 'deeds' });
  private readonly back: HTMLButtonElement;
  /** Whether the thing has not been in the picture since somebody came to it. */
  private isUnseen: boolean;
  private written = '';
  private hasAll = false;

  constructor(visit: Visit, play: Play, isUnseen: boolean) {
    this.visit = visit;
    this.play = play;
    this.isUnseen = isUnseen;
    this.line = new ThingLine((day) => visit.jumpTo(day));
    this.back = key({
      class: 'small',
      sign: 'back',
      name: 'Back',
      data: { open: 'before' },
      act: () => play.goBack(),
    });
    show(this.back, play.before !== null);
    const from = play.before && visit.run && nameOf(play.before, visit.run.state, visit.day);
    if (from) this.back.dataset['tip'] = `Back to ${from.title}`;
    this.node = make(
      'section',
      { class: 'sheet about', attributes: { 'aria-live': 'polite' } },
      make(
        'div',
        { class: 'corner' },
        this.back,
        key({
          class: 'small',
          sign: 'close',
          name: 'Let go',
          letter: 'Esc',
          act: () => play.letGo(),
        }),
      ),
      make('header', {}, this.title, this.state),
      this.text,
      this.line.node,
      this.near,
      this.deeds,
    );
    this.node.classList.toggle('has-back', play.before !== null);
  }

  /** The thing has come into the picture, so nobody has to go there any more. */
  hasSeen(): void {
    if (!this.isUnseen) return;
    this.isUnseen = false;
    this.play.refresh();
  }

  write(card: Card): void {
    const { play, visit } = this;
    const { done, doing, commands, thing } = play;
    say(this.title, card.title);
    say(this.state, card.state);
    this.state.classList.toggle('trouble', card.isTrouble);
    const text = done?.did ?? card.text;
    say(this.text, text);
    show(this.text, text !== '');
    const own = done && done.question.intervention.day;
    this.line.write(card.past, own);
    // A sky without a storm has no past to show.
    show(this.line.node, thing?.kind !== 'sky' || own !== null || card.past.marks.length > 0);
    const isWith = isSame(play.eye.followed, thing);
    const written = JSON.stringify([
      card.near,
      this.hasAll,
      commands.map(({ words }) => words),
      doing?.label,
      done?.question.label,
      visit.followed?.life.person,
      visit.running,
      isWith,
      play.isSitting,
      this.isUnseen,
    ]);
    if (written === this.written) return;
    this.written = written;
    this.writeNear(card.near);
    this.deeds.replaceChildren(...this.keys(isWith));
    show(this.deeds, this.deeds.childElementCount > 0);
  }

  // -------------------------------------------------------------------------
  // Whoever belongs to it

  private writeNear(near: readonly Near[]): void {
    const hidden = this.hasAll || near.length <= MOST_NAMES + 1 ? 0 : near.length - MOST_NAMES;
    const nodes = inGroups(near.slice(0, near.length - hidden)).flatMap(({ word, members }) => {
      const [one, ...others] = members.map((member) => this.nameOf(member));
      // A word never stands at the end of a line without the first name that it belongs to.
      return [word ? make('span', { class: 'kin' }, word, one) : one!, ...others];
    });
    const more = make('button', {
      class: 'name',
      text: `${hidden} more`,
      attributes: { type: 'button' },
      on: {
        click: () => {
          this.hasAll = true;
          this.play.refresh();
        },
      },
    });
    this.near.replaceChildren(...nodes, ...(hidden > 0 ? [more] : []));
    show(this.near, near.length > 0);
  }

  private nameOf({ thing, name, note, isGone, hint }: Near): HTMLElement {
    return make(
      'button',
      {
        class: `name${isGone ? ' gone' : ''}`,
        attributes: { type: 'button', 'data-tip': hint, 'data-near': name },
        on: { click: () => this.play.goOn(thing) },
      },
      make('b', { text: name }),
      note && ` ${note}`,
    );
  }

  // -------------------------------------------------------------------------
  // What can be done

  private keys(isWith: boolean): HTMLElement[] {
    const { play } = this;
    if (play.done) return this.waysBack();
    const { thing } = play;
    if (thing?.kind === 'person') return this.waysToGoAlong(thing.person, isWith);
    const commands = play.commands.map((command) => this.commandKey(command));
    if (!this.isUnseen || !play.wayTo()) return commands;
    const goThere = key({ words: 'Go there', act: () => play.goThere() });
    return [goThere, ...commands];
  }

  private commandKey(command: Command): HTMLElement {
    const { doing } = this.play;
    const isDone = doing === command.question;
    const make = command.isHeavy ? heldKey : key;
    const node = make({
      class: isDone ? 'doing' : '',
      words: command.words,
      name: command.effect,
      data: { command: command.words },
      act: () => void this.play.do(command),
    });
    node.disabled = doing !== null;
    return node;
  }

  /** What was done here just now can be compared with its absence, and taken back. */
  private waysBack(): HTMLElement[] {
    const { visit } = this;
    const act = (name: OfferName) => (): void =>
      visit.offers.find((offer) => offer.name === name)?.act();
    return [
      key({
        words: 'See it without',
        name: 'Both futures side by side',
        act: act('see without'),
      }),
      key({
        words: 'Take it back',
        name: 'It never happened',
        act: act('take back'),
      }),
    ];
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
}
