/**
 * The world itself, called from its small planet: every value that can change, in groups, and what
 * follows from it at once. The planet in the panel answers while a hand still pulls. It comes when
 * it is called, and goes when it is done.
 */

import { checkPlanet, type PlanetIssue } from '../../core/planet/check.ts';
import { hasGiant, settle } from '../../core/planet/neighbors.ts';
import type { Planet, PlanetParameters } from '../../core/planet/parameters.ts';
import { derivePlanet } from '../../core/planet/physics.ts';
import { make } from '../dom.ts';
import { factRows } from '../facts.ts';
import { Globe } from '../frost/globe.ts';
import type { OfferName, Visit } from '../visit.ts';
import type { Dial } from './dial.ts';
import { Flyout } from './flyout.ts';
import { key, mark, say, show } from './parts.ts';
import { EDGE, underTop, type Room } from './room.ts';
import { GROUPS, dialsOf, type Group } from './values.ts';
import { WorldRow } from './worlds.ts';

/** Width of the planet in the panel, in pixels. */
const GLOBE = 60;
/** Lines beside it, and what they tell where a group has less to say. */
const LINES = 4;
const ALWAYS = ['Gravity', 'Temperature', 'Air pressure', 'Starlight'];
/** What the panel says while nobody asks about a line. */
const HOW = 'Pull a line to change it. The further your hand is from the line, the finer it pulls.';
const ANEW = 'Whatever you change here begins the century anew.';

/** Two warnings are the same, whatever numbers they hold. */
const kindOf = ({ message }: PlanetIssue): string => message.replace(/[\d.,]+/g, '');

/** One group of values with its key. Its lines are made when somebody opens it first. */
interface Shelf {
  readonly group: Group;
  readonly key: HTMLButtonElement;
  dials: Dial[] | null;
}

export class World {
  private readonly visit: Visit;
  private readonly flyout: Flyout;
  private readonly page: HTMLElement;
  private readonly globe = new Globe(GLOBE);
  private readonly name = make('h2');
  private readonly facts = make('dl', { class: 'world-facts' });
  private readonly warnings = make('div', { class: 'warnings' });
  private readonly list = make('div', { class: 'dials' });
  private readonly locked: HTMLInputElement;
  private readonly lockedRow: HTMLElement;
  private readonly words = make('p', { class: 'words' });
  private readonly others: HTMLElement;
  private readonly worlds: WorldRow;
  private readonly luckKey: HTMLButtonElement;
  private readonly shelves: Shelf[];
  private shelf: Shelf;
  /** The line that the mouse rests on, and the one that somebody has clicked. */
  private pointed: Dial | null = null;
  private chosen: Dial | null = null;

  constructor(room: Room, visit: Visit) {
    this.visit = visit;
    this.worlds = new WorldRow(room, visit, false);
    this.luckKey = key({
      sign: 'luck',
      name: 'The same world with other luck',
      act: () => {
        const offer = this.offer('other luck');
        this.close();
        offer?.act();
      },
    });
    this.shelves = GROUPS.map((group) => ({
      group,
      dials: null,
      key: key({ class: 'tab', words: group.name, act: () => this.leafTo(group) }),
    }));
    this.shelf = this.shelves[0]!;
    this.locked = make('input', {
      attributes: { type: 'checkbox' },
      on: {
        change: () => {
          const { parameters } = visit.planet;
          const next = { ...parameters, tidallyLocked: this.locked.checked };
          visit.changeParameters(settle(next), true);
        },
      },
    });
    this.lockedRow = make(
      'label',
      { class: 'dial-choice' },
      make('span', { text: 'One side always faces the star' }),
      this.locked,
    );
    this.others = make('div', { class: 'other-worlds' }, this.worlds.node, this.luckKey);
    this.page = make(
      'section',
      { class: 'sheet world' },
      make(
        'div',
        { class: 'scroll' },
        make('header', {}, this.globe.node, make('div', {}, this.name, this.facts)),
        this.warnings,
        make('div', { class: 'tabs' }, ...this.shelves.map((shelf) => shelf.key)),
        this.list,
        this.words,
        this.others,
      ),
    );
    this.list.addEventListener('pointerover', ({ target }) => this.point(target));
    this.list.addEventListener('pointerleave', () => this.point(null));
    this.list.addEventListener('focusin', ({ target }) => this.choose(target));
    this.list.addEventListener('click', ({ target }) => this.choose(target));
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
    if (!this.isOpen) this.turnTo(this.shelf.group);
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

  /** Lets needles swing back. Runs for every picture. */
  advance(seconds: number): void {
    this.worlds.advance(seconds);
    for (const dial of this.shelf.dials ?? []) dial.advance(seconds);
  }

  // -------------------------------------------------------------------------
  // The lines

  /** Turns to another group. Its lines come from the side on which its key lies. */
  private leafTo(group: Group): void {
    const side = Math.sign(GROUPS.indexOf(group) - GROUPS.indexOf(this.shelf.group));
    this.turnTo(group);
    if (side === 0 || this.visit.view.calm) return;
    this.list.animate(
      [
        { opacity: 0, transform: `translateX(${side * 10}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 220, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' },
    );
  }

  private turnTo(group: Group): void {
    this.shelf = this.shelves.find((one) => one.group === group)!;
    const { shelf, visit } = this;
    shelf.dials ??= dialsOf(group, visit);
    this.pointed = this.chosen = null;
    this.list.replaceChildren(
      ...shelf.dials.map(({ node }) => node),
      ...(group.name === 'Star' ? [this.lockedRow] : []),
    );
    this.write();
  }

  private dialOf(target: EventTarget | null): Dial | null {
    const node = target instanceof Element ? target.closest('.dial') : null;
    return this.shelf.dials?.find((dial) => dial.node === node) ?? null;
  }

  private point(target: EventTarget | null): void {
    // A hand that pulls may be anywhere. The words stay with what it holds.
    if (this.shelf.dials?.some(({ isHeld }) => isHeld)) return;
    this.pointed = this.dialOf(target);
    this.say();
  }

  /** The words stay with a line that was clicked, so that its source can be reached. */
  private choose(target: EventTarget | null): void {
    this.chosen = this.dialOf(target);
    this.say();
  }

  // -------------------------------------------------------------------------
  // Writing

  private write(): void {
    const { visit, shelf } = this;
    const { run, planet, facts, clock, view } = visit;
    // Before a landing, its key says the name already.
    say(this.name, planet.name);
    show(this.name, run !== null);
    this.globe.show(planet, facts, clock, view.sideOf(planet));
    this.writeFacts();
    for (const one of this.shelves) mark(one.key, 'aria-pressed', String(one === shelf));
    for (const dial of shelf.dials!) dial.write();
    this.locked.checked = planet.parameters.tidallyLocked;
    this.locked.disabled = hasGiant(planet.parameters);
    this.lockedRow.classList.toggle('idle', this.locked.disabled);
    this.writeWarnings();
    this.say();
    show(this.others, run !== null);
    this.worlds.update();
    this.luckKey.disabled = !this.offer('other luck');
  }

  /** What follows from the values of this group, and changes while they are pulled. */
  private writeFacts(): void {
    const { planet, facts } = this.visit;
    const rows = new Map(factRows(planet.parameters, facts));
    const wanted = [...this.shelf.group.facts, ...ALWAYS];
    const names = [...new Set(wanted)]
      .filter((name) => rows.has(name))
      .slice(0, this.visit.run ? LINES - 1 : LINES);
    if (this.facts.childElementCount !== 2 * names.length)
      this.facts.replaceChildren(...names.flatMap(() => [make('dt'), make('dd')]));
    names.forEach((name, i) => {
      // Two lines below stands the air at the ground, and a town that floats has less of it.
      say(this.facts.children[2 * i]!, name === 'Air pressure' ? 'Air at the town' : name);
      // Beside the planet there is no room for a sentence.
      const words = rows.get(name)!.replace(' times as wide as our Moon', ' Moons wide');
      say(this.facts.children[2 * i + 1]!, words);
    });
  }

  /** A warning stands under the value that brought it. What was always so stands above all values. */
  private writeWarnings(): void {
    const { visit, shelf, shelves } = this;
    const { planet, facts } = visit;
    const issues = checkPlanet(planet.parameters, facts, planet.companions);
    const blamed = new Map(issues.map((issue) => [issue, this.blame(issue)]));
    for (const { group, key: own } of shelves)
      own.classList.toggle('warns', [...blamed.values()].includes(group));
    for (const dial of shelf.dials!) {
      const own = issues.filter((issue) => this.isFrom(issue, dial));
      this.writeIssues(dial.warning, own);
      for (const issue of own) blamed.delete(issue);
    }
    this.writeIssues(this.warnings, [...blamed.keys()]);
  }

  /** One at a time, the gravest. Whoever has dealt with it finds the next. */
  private writeIssues(place: HTMLElement, issues: readonly PlanetIssue[]): void {
    const gravest =
      issues.findLast(({ severity }) => severity === 'impossible') ??
      issues.findLast(({ severity }) => severity === 'unlikely') ??
      issues.at(-1);
    say(place, gravest?.message ?? '');
    show(place, gravest !== undefined);
    place.classList.toggle('impossible', gravest?.severity === 'impossible');
  }

  /** Whether an issue goes away as soon as a line goes back to its notch. */
  private isFrom(issue: PlanetIssue, { isChanged, value }: Dial): boolean {
    if (!isChanged || !value.without) return false;
    return !hasIssue(this.visit.planet, value.without(), issue);
  }

  /** The group that an issue comes from, or null where no single one is to blame. */
  private blame(issue: PlanetIssue): Group | null {
    const { planet, base } = this.visit;
    if (hasIssue(planet, base.parameters, issue)) return null;
    return (
      GROUPS.find(({ keys, holds }) => {
        const old = Object.fromEntries(keys.map((name) => [name, base.parameters[name]]));
        const air = holds === 'gases' ? { air: base.parameters.air } : {};
        return !hasIssue(planet, { ...planet.parameters, ...old, ...air }, issue);
      }) ?? null
    );
  }

  /** Says what a line does, why it does nothing now, and where its value comes from. */
  private say(): void {
    const { words, visit } = this;
    const dial = this.pointed ?? this.chosen;
    if (!dial) {
      say(words, visit.run ? ANEW : HOW);
      return;
    }
    const { value } = dial;
    const idle = value.idle();
    const source = make('span', { class: 'source' });
    if (dial.isChanged && dial.value.label !== 'Luck')
      source.textContent = 'Your value. A double click sets it back.';
    else value.source(source);
    words.replaceChildren(idle ?? value.effect, ' ', source);
  }
}

/** Whether a planet would have the same issue with other values. */
function hasIssue(planet: Planet, parameters: PlanetParameters, issue: PlanetIssue): boolean {
  const settled = settle(parameters);
  const found = checkPlanet(settled, derivePlanet(settled), planet.companions);
  return found.some((one) => kindOf(one) === kindOf(issue));
}
