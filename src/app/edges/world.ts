/**
 * The world itself, called from its small planet: every value that can change, in groups, and what
 * follows from it at once. The planet in the panel answers while a hand still pulls. It comes when
 * it is called, and goes when it is done.
 */

import { checkPlanet, type PlanetIssue } from '../../core/planet/check.ts';
import { hasGiant, settle } from '../../core/planet/neighbors.ts';
import type { Planet, PlanetParameters } from '../../core/planet/parameters.ts';
import { derivePlanet } from '../../core/planet/physics.ts';
import { CREW_ROWS } from '../controls.ts';
import { make } from '../dom.ts';
import { factRows } from '../facts.ts';
import { Globe } from '../frost/globe.ts';
import { copyLink } from '../link.ts';
import { ownStore } from '../own.ts';
import type { Visit } from '../visit.ts';
import { Choice } from './choice.ts';
import type { Dial } from './dial.ts';
import { Flyout } from './flyout.ts';
import { heldKey } from './held-key.ts';
import { Hour } from './hour.ts';
import { key, mark, say, show } from './parts.ts';
import { type Room, edge, underTop } from './room.ts';
import { GROUPS, dialsOf, familiesOf, type Group } from './values.ts';

/** Width of the planet in the panel, in pixels. */
const GLOBE = 60;
/** Lines beside it, and what they tell where a group has less to say. */
const LINES = 4;
const ALWAYS = ['Gravity', 'Temperature', 'Air pressure', 'Starlight'];
/** What the panel says while nobody asks about a line. */
const HOW = 'Pull a line to change it. The further your hand is from the line, the finer it pulls.';
const ANEW = 'Whatever you change here begins the century anew.';
const SHARED = 'Nobody can change what happens here.';
const LINK = 'Copy the link';

/** The line below which it stands whether families land. */
const PEOPLE_ABOARD = CREW_ROWS.find(({ key }) => key === 'crew')!.label;

/** Percent of the air that a gas gets when somebody adds it. */
const FIRST_SHARE = 1;

/** Two warnings are the same, whatever numbers they hold. */
const kindOf = ({ message }: PlanetIssue): string => message.replace(/[\d.,−]+/g, '');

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
  private readonly globe: Globe;
  private readonly name = make('h2');
  private readonly facts = make('dl', { class: 'world-facts' });
  private readonly list = make('div', { class: 'dials' });
  private readonly locked: HTMLInputElement;
  private readonly lockedRow: HTMLElement;
  private readonly families: Choice;
  /** Gases that are not in the air, each as a key that adds it. */
  private readonly absent = make('div', { class: 'absent' });
  /** The one place for words. A warning takes it from the rest, so that no line ever moves. */
  private readonly words = make('p', { class: 'words', attributes: { role: 'status' } });
  private readonly deeds: HTMLElement;
  /** What somebody can do with a colony of their own: leave it alone, or let it go. */
  private readonly ownDeeds: HTMLElement;
  private readonly luckKey: HTMLButtonElement;
  private readonly letGoKey: HTMLButtonElement;
  private readonly linkKey: HTMLButtonElement;
  /** The hour at which the planet is seen from space. In a town it stands with the ways of seeing. */
  private readonly hour: Hour;
  private readonly shelves: Shelf[];
  private shelf: Shelf;
  /** The line that the mouse rests on, and the one that somebody has clicked. */
  private pointed: Dial | Choice | null = null;
  private chosen: Dial | Choice | null = null;
  /** What cannot be so, or hardly, by the line that is to blame. The rest is nobody's in this group. */
  private readonly blamed = new Map<Dial | Choice, PlanetIssue>();
  private gravest: PlanetIssue | undefined;

  /** `onClose` runs whenever the panel goes, so that what had to give way to it can come back. */
  constructor(room: Room, visit: Visit, onClose: () => void) {
    this.visit = visit;
    this.globe = new Globe(GLOBE, visit.view.work);
    this.luckKey = key({
      words: 'Other luck',
      name: 'Live through this world once more, with other luck',
      act: () => {
        this.close();
        afterPicture(() => this.luck?.act());
      },
    });
    const leaveKey = key({
      words: 'Another world',
      name: 'Back to space, where all worlds are',
      act: () => {
        this.close();
        // The colony ends where its conditions change, even if they stay the same.
        afterPicture(() => visit.changeColony(visit.colony, visit.seed));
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
          if (this.isFixed) {
            this.locked.checked = parameters.tidallyLocked;
            return;
          }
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
    this.families = new Choice(familiesOf(visit), () => this.isFixed);
    this.hour = new Hour(visit);
    this.linkKey = key({
      words: LINK,
      name: 'Whoever opens it comes to the same place',
      data: { do: 'link' },
      act: (own) => void copyLink().then((words) => say(own.querySelector('span')!, words)),
    });
    this.deeds = make('div', { class: 'deeds' }, this.luckKey, leaveKey);
    const leave = (isForGood: boolean): void => {
      const plan = visit.shared?.ownPlan;
      this.close();
      if (plan && isForGood) void ownStore().letGo(plan);
      afterPicture(() => visit.leaveLiving());
    };
    this.letGoKey = heldKey({
      ...{ words: 'Let it go', data: { own: 'let go' } },
      name: 'let this colony go for good',
      act: () => leave(true),
    });
    this.ownDeeds = make(
      'div',
      { class: 'deeds' },
      key({
        ...{ words: 'Other worlds', data: { own: 'leave' } },
        name: 'Back to where all worlds are. This colony lives on',
        act: () => leave(false),
      }),
      this.letGoKey,
    );
    this.page = make(
      'section',
      { class: 'sheet world' },
      make(
        'div',
        { class: 'scroll' },
        make('header', {}, this.globe.node, make('div', {}, this.name, this.facts)),
        this.hour.node,
        make('div', { class: 'tabs' }, ...this.shelves.map((shelf) => shelf.key)),
        this.list,
        this.words,
        make(
          'div',
          { class: 'foot' },
          this.deeds,
          this.ownDeeds,
          make('div', { class: 'deeds' }, this.linkKey),
        ),
      ),
    );
    this.list.addEventListener('pointerover', ({ target }) => this.point(target));
    this.list.addEventListener('pointerleave', () => this.point(null));
    this.list.addEventListener('focusin', ({ target }) => this.choose(target));
    this.list.addEventListener('click', ({ target }) => this.choose(target));
    this.list.addEventListener('change', () => this.say());
    this.flyout = new Flyout(room, 'world-pane', () => ({
      left: edge.left,
      top: underTop(),
      x: 0,
      y: 0,
    }));
    this.flyout.onClose = onClose;
  }

  /** Nobody changes a living colony. Its world can only be read. */
  private get isFixed(): boolean {
    return this.visit.shared !== null;
  }

  private get luck() {
    return this.visit.offers.find(({ name }) => name === 'other luck');
  }

  get isOpen(): boolean {
    return this.flyout.isOpen;
  }

  toggle(origin: HTMLElement): void {
    if (!this.isOpen) {
      this.turnTo(this.shelf.group);
      say(this.linkKey.querySelector('span')!, LINK);
    }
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
    for (const dial of this.shelf.dials ?? []) dial.advance(seconds);
    // How many people land decides whether they can bring their families.
    this.families.write();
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
      ...shelf.dials
        .filter(({ isAbsent }) => !isAbsent)
        .flatMap(({ node, value }) =>
          value.label === PEOPLE_ABOARD ? [node, this.families.node] : [node],
        ),
      ...(group.name === 'Star' ? [this.lockedRow] : []),
      this.absent,
    );
    this.write();
  }

  /** Gives a gas its line as soon as there is some of it. It keeps the line until somebody leafs. */
  private layGases(): void {
    const { list, absent, shelf } = this;
    const isOut = (dial: Dial): boolean => !dial.node.isConnected && dial.node.parentNode !== list;
    for (const dial of shelf.dials!)
      if (isOut(dial) && !dial.isAbsent) list.insertBefore(dial.node, absent);
    const out = shelf.dials!.filter(isOut);
    show(absent, out.length > 0 && !this.isFixed);
    const names = out.map(({ value }) => value.label).join();
    if (absent.dataset['holds'] === names) return;
    absent.dataset['holds'] = names;
    absent.replaceChildren(
      ...out.map(({ value }) =>
        key({
          words: `+ ${value.label}`,
          name: `Add some ${value.label.toLowerCase()} to the air`,
          act: () => {
            value.change(FIRST_SHARE, true);
            this.waitForGlass();
          },
        }),
      ),
    );
  }

  /** What stands below a new line comes again once the glass has grown for it. */
  private waitForGlass(): void {
    for (const node of [this.words, this.deeds])
      node.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], {
        duration: 420,
      });
  }

  private dialOf(target: EventTarget | null): Dial | Choice | null {
    const node = target instanceof Element ? target.closest('.dial, .dial-choice') : null;
    if (node === this.families.node) return this.families;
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
    this.layGases();
    for (const dial of shelf.dials!) dial.write();
    this.locked.checked = planet.parameters.tidallyLocked;
    this.locked.disabled = hasGiant(planet.parameters);
    this.lockedRow.classList.toggle('idle', this.locked.disabled);
    mark(this.locked, 'aria-readonly', String(this.isFixed));
    this.lockedRow.classList.toggle('fixed', this.isFixed);
    this.families.write();
    this.findIssues();
    this.say();
    show(this.deeds, run !== null && !this.visit.shared);
    show(this.ownDeeds, visit.shared !== null);
    const isOwn = visit.shared?.ownPlan != null;
    show(this.letGoKey, isOwn);
    // One's own colony lives in this browser, and a link leads nobody else to it.
    show(this.linkKey, !isOwn);
    if (run) show(this.hour.node, false);
    else this.hour.write();
    this.luckKey.disabled = !this.luck;
  }

  /** What follows from the values of this group, and changes while they are pulled. */
  private writeFacts(): void {
    const { planet, facts } = this.visit;
    const rows = new Map(factRows(planet.parameters, facts));
    const { facts: own, keys } = this.shelf.group;
    // Where a line below says it already, it is not said twice.
    const isBelow = (name: string): boolean =>
      name === 'Air pressure' && keys.includes('pressureBar');
    const names = [...new Set([...own, ...ALWAYS])]
      .filter((name) => rows.has(name) && !isBelow(name))
      .slice(0, this.visit.run ? LINES - 1 : LINES);
    if (this.facts.childElementCount !== 2 * names.length)
      this.facts.replaceChildren(...names.flatMap(() => [make('dt'), make('dd')]));
    names.forEach((name, i) => {
      // The group of the air has the pressure at the ground, and a town that floats has less of it.
      say(this.facts.children[2 * i]!, name === 'Air pressure' ? 'Air at the town' : name);
      // Beside the planet there is no room for a sentence.
      const words = rows.get(name)!.replace(' times as wide as our Moon', ' Moons wide');
      say(this.facts.children[2 * i + 1]!, words);
    });
  }

  /** Finds what cannot be so, and marks the line and the group that it comes from. */
  private findIssues(): void {
    const { visit, shelf, shelves, blamed } = this;
    const { planet, facts } = visit;
    const issues = checkPlanet(planet.parameters, facts, planet.companions);
    this.gravest = gravestOf(issues);
    for (const one of shelves) {
      const own = gravestOf(issues.filter((issue) => this.blame(issue) === one.group));
      // The open group marks its lines instead.
      const isMarked = own !== undefined && one !== shelf;
      one.key.classList.toggle('warns', isMarked);
      if (isMarked) one.key.dataset['tip'] = own.message;
      else delete one.key.dataset['tip'];
    }
    blamed.clear();
    for (const dial of shelf.dials!) {
      const own = gravestOf(issues.filter((issue) => this.isFrom(issue, dial)));
      if (own) blamed.set(dial, own);
      dial.node.classList.toggle('warns', own !== undefined);
    }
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

  /**
   * Says what is wrong because of a line. If nothing is, it says what the line does, why it does
   * nothing now, and where its value comes from.
   */
  private say(): void {
    const { words, visit, blamed } = this;
    const dial = this.shelf.dials?.find(({ isHeld }) => isHeld) ?? this.pointed ?? this.chosen;
    const issue = dial ? blamed.get(dial) : this.gravest;
    words.classList.toggle('impossible', issue?.severity === 'impossible');
    if (issue || !dial) {
      say(words, issue?.message ?? (this.isFixed ? SHARED : visit.run ? ANEW : HOW));
      return;
    }
    const { value } = dial;
    const source = make('span', { class: 'source' });
    const isOwn = dial.isChanged && value.label !== 'Luck';
    if (isOwn && (dial instanceof Choice || this.isFixed)) source.textContent = 'Your value.';
    else if (isOwn) source.textContent = 'Your value. A double click sets it back.';
    else value.source(source);
    words.replaceChildren(value.idle() ?? value.effect, ' ', source);
  }
}

/** One warning at a time is enough. Whoever has dealt with it finds the next. */
const gravestOf = (issues: readonly PlanetIssue[]): PlanetIssue | undefined =>
  issues.findLast(({ severity }) => severity === 'impossible') ??
  issues.findLast(({ severity }) => severity === 'unlikely') ??
  issues.at(-1);

/** Whether a planet would have the same issue with other values. */
function hasIssue(planet: Planet, parameters: PlanetParameters, issue: PlanetIssue): boolean {
  const settled = settle(parameters);
  const found = checkPlanet(settled, derivePlanet(settled), planet.companions);
  return found.some((one) => kindOf(one) === kindOf(issue));
}

/**
 * Does something once a picture has shown that it was asked for. A town that goes is drawn once more
 * and kept as a picture, and that alone can take a tenth of a second.
 */
function afterPicture(does: () => void): void {
  requestAnimationFrame(() => requestAnimationFrame(does));
}
