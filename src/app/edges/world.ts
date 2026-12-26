/**
 * The world itself, called from its small planet: what follows from its values, every value that
 * can change, and other worlds. It comes when it is called, and goes when it is done.
 */

import { make } from '../dom.ts';
import type { OfferName, Visit } from '../visit.ts';
import { Flyout } from './flyout.ts';
import { key, say, show } from './parts.ts';
import { EDGE, underTop, type Room } from './room.ts';
import { WorldRow } from './worlds.ts';

/** Ready parts that the face lends to this pane. */
export interface WorldParts {
  readonly facts: HTMLElement;
  readonly warnings: HTMLElement;
  readonly controls: HTMLElement;
  readonly crew: HTMLElement;
}

export class World {
  private readonly visit: Visit;
  private readonly flyout: Flyout;
  private readonly page: HTMLElement;
  private readonly name = make('h2');
  private readonly summary = make('p');
  private readonly worlds: WorldRow;
  private readonly hint = make('p', { class: 'quiet' });
  private readonly luckKey: HTMLButtonElement;

  constructor(room: Room, visit: Visit, parts: WorldParts) {
    this.visit = visit;
    this.worlds = new WorldRow(visit);
    this.luckKey = key({
      sign: 'luck',
      words: 'Try other luck',
      name: 'The same world and the same crew, with other storms, accidents, and children',
      act: () => {
        const offer = this.offer('other luck');
        this.close();
        offer?.act();
      },
    });
    this.page = make(
      'section',
      { class: 'sheet world' },
      make(
        'div',
        { class: 'scroll' },
        make('header', {}, this.name, this.summary),
        parts.warnings,
        parts.facts,
        make('div', { class: 'deeds' }, this.luckKey),
        this.hint,
        this.worlds.node,
        make('h3', { text: 'The first ship' }),
        parts.crew,
        parts.controls,
      ),
    );
    this.flyout = new Flyout(room, 'world-pane', () => ({
      left: EDGE,
      top: underTop(),
      x: 0,
      y: 0,
    }));
  }

  private offer(name: OfferName) {
    return this.visit.offers.find((one) => one.name === name);
  }

  get isOpen(): boolean {
    return this.flyout.isOpen;
  }

  toggle(origin: HTMLElement): void {
    this.write();
    this.flyout.toggle(origin, this.page);
  }

  close(): boolean {
    if (!this.flyout.isOpen) return false;
    this.flyout.close();
    return true;
  }

  settle(): void {
    this.flyout.settle();
  }

  update(): void {
    if (this.isOpen) this.write();
  }

  private write(): void {
    const { visit } = this;
    const { run, base, colony } = visit;
    // Before a landing, its key says the name already.
    say(this.name, base.name);
    show(this.name, run !== null);
    say(this.summary, run ? `${colony.name} stands here. ${base.summary}` : base.summary);
    show(this.worlds.node, run !== null);
    this.worlds.update();
    show(this.luckKey.parentElement!, this.offer('other luck') !== undefined);
    say(this.hint, run ? 'Whatever you change here begins the century anew.' : '');
    show(this.hint, run !== null);
  }
}
