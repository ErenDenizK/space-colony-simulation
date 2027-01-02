/**
 * The lower middle: what somebody can do here. As long as nobody has landed, these are the worlds
 * and the landing. Then they are three keys: to see differently, to step in, and to ask what if.
 *
 * The keys never move. Whatever is in the hand stands beside them, with the way to put it back.
 * A sign alone tells a stranger nothing, so each key carries its word until somebody has used it.
 * From their next visit on, the sign is enough, and a hand that rests on it still sees the word.
 */

import type { Question } from '../../core/colony/questions.ts';
import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import { make } from '../dom.ts';
import { Globe } from '../frost/globe.ts';
import { icon, type IconName } from '../frost/icons.ts';
import type { Pane, Place } from '../frost/pane.ts';
import type { Play } from '../play/play.ts';
import type { Offer, OfferName, Visit } from '../visit.ts';
import { Drawer } from './drawer.ts';
import { Flyout } from './flyout.ts';
import { isHeldIn } from './held-key.ts';
import { Hour } from './hour.ts';
import { inHand } from './in-hand.ts';
import { remember, remembered } from '../memory.ts';
import { ownKeyWords, ownTray } from './own-tray.ts';
import { key, mark, say, show } from './parts.ts';
import { BAR, GAP, type Room, edge, isStacked } from './room.ts';
import { TOOL_SIGNS, trayOf, type TrayName } from './trays.ts';
import { HOUR, WorldRow } from './worlds.ts';

/** Days for which a deed stands beside the keys with the way to undo it. */
const FRESH_DAYS = 3 * DAYS_PER_YEAR;
/** Where this device remembers which keys its visitor has used. */
const MEMORY = 'keys-used';
/** Seconds for which the glass stays as wide as the row of worlds, until those are gone from it. */
const WORLDS_LEAVE = 0.12;
/** How often the small planet turns in a second while its century is worked out. */
const TURNS = 0.5;

export class Dock {
  readonly pane: Pane;
  private readonly visit: Visit;
  private readonly play: Play;

  private readonly worlds: WorldRow;
  private readonly landKey: HTMLButtonElement;
  /** Leads to a colony of one's own that lives by the real calendar. */
  private readonly ownKey: HTMLButtonElement;
  private readonly undoKey: HTMLButtonElement;
  private readonly landing: HTMLElement;
  /** The chosen planet, whose days fly by while a century is worked out. */
  private readonly turning: Globe;
  private readonly passing: HTMLElement;
  private readonly passingWords = make('span');
  private hour = HOUR;
  private staysWide = 0;

  private readonly keys: Record<TrayName, HTMLButtonElement>;
  private readonly keyBar: HTMLElement;
  private readonly used = remembered(MEMORY);
  private readonly drawer: Drawer;
  private drawerHolds = '';
  /** Whether it said last that the open eye is still being prepared. */
  private isPreparing = false;

  private readonly ownTray: Flyout;
  private readonly tray: Flyout;
  /** Which of the trays stands open, what it was made of, and what it shows. */
  private open: TrayName | null = null;
  private trayHolds = '';
  private trayContent: HTMLElement | null = null;
  private readonly daylight: Hour;

  constructor(room: Room, visit: Visit, play: Play, onArrival: () => void) {
    this.visit = visit;
    this.play = play;
    this.daylight = new Hour(visit);
    this.turning = new Globe(18, visit.view.work);
    this.worlds = new WorldRow(room, visit, onArrival);
    this.landKey = key({ class: 'main', words: 'Settle here', act: () => visit.act() });
    this.undoKey = key({
      sign: 'undo',
      name: 'Undo the change',
      act: () => this.offer('undo')?.act(),
    });
    this.ownKey = key({
      ...{ class: 'own', sign: 'home', words: ownKeyWords(), data: { open: 'own' } },
      name: 'A colony that lives on while you are away',
      act: (own) =>
        this.ownTray.toggle(
          own,
          ownTray(visit, () => this.ownTray.close()),
        ),
    });
    this.landing = make(
      'div',
      { class: 'bar landing' },
      this.worlds.node,
      this.undoKey,
      this.ownKey,
      this.landKey,
    );
    this.passing = make(
      'div',
      { class: 'bar passing', attributes: { role: 'status' } },
      this.turning.node,
      this.passingWords,
    );
    const opens = (tray: TrayName, words: string, name: string): HTMLButtonElement =>
      key({
        ...{ sign: tray, name, data: { open: tray } },
        ...(this.used.has(tray) ? {} : { words }),
        act: (own) => this.toggle(tray, own),
      });
    this.keys = {
      eyes: opens('eyes', 'See', 'See differently'),
      hands: opens('hands', 'Step in', 'Step in'),
      compare: opens('compare', 'What if', 'What if'),
    };
    const { eyes, hands, compare } = this.keys;
    this.keyBar = make('div', { class: 'bar' }, eyes, hands, compare);
    this.drawer = new Drawer(room, 'tools', 'right', this.keyBar);
    this.pane = room.pane('piece dock');
    mark(this.pane.node, 'role', 'group');
    mark(this.pane.node, 'aria-label', 'What can be done here');
    // Over the whole glass, which may have a row of worlds over the key.
    const over = (box: DOMRect): Place => ({
      left: isStacked() ? edge.left : Math.round(box.left + box.width / 2),
      top: this.pane.itself.y - (this.pane.itself.height ?? 0) / 2 - GAP,
      x: isStacked() ? 0 : 0.5,
      y: 1,
    });
    this.ownTray = new Flyout(room, 'tray', over);
    this.tray = new Flyout(room, 'tray', over);
    this.tray.onClose = () => {
      if (this.open === 'compare') visit.closeQuestions();
      this.open = null;
    };
  }

  /** Where the three keys begin. They stand in the middle, whatever comes to stand beside them. */
  get left(): number {
    return Math.round(innerWidth / 2) - Math.round(this.keyBar.offsetWidth / 2);
  }

  private get place(): Place {
    const { run } = this.visit;
    const middle = Math.round(innerWidth / 2);
    const top = innerHeight - edge.bottom;
    // A narrow window has no room beside the line of years.
    if (isStacked()) return { left: edge.left, top: run ? top - BAR - GAP : top, x: 0, y: 1 };
    if (!run) return { left: middle, top, x: 0.5, y: 1 };
    return { left: this.left, top, x: 0, y: 1 };
  }

  settle(): void {
    this.pane.follow(this.place);
    this.tray.settle();
    this.ownTray.settle();
  }

  /** The planet whose century has just been lived through. Time is born out of it. */
  get origin(): Element {
    return this.turning.node.isConnected ? this.turning.node : this.pane.node;
  }

  /** Lets time pass. Runs for every picture. */
  advance(seconds: number): void {
    this.worlds.advance(seconds);
    const { visit } = this;
    // An eye gets ready by itself.
    if (visit.run && this.play.sight && visit.view.isEyePreparing !== this.isPreparing) {
      this.isPreparing = visit.view.isEyePreparing;
      this.updateTools();
    }
    if (visit.run || !visit.running) return;
    if (this.staysWide > 0) {
      this.staysWide -= seconds;
      if (this.staysWide <= 0) this.passing.style.minWidth = '';
    }
    this.hour = (this.hour + seconds * TURNS) % 1;
    this.showTurning();
  }

  private showTurning(): void {
    const { planet, facts, view } = this.visit;
    this.turning.show(planet, facts, this.hour, view.sideOf(planet));
  }

  private offer(name: OfferName): Offer | undefined {
    return this.visit.offers.find((one) => one.name === name);
  }

  // -------------------------------------------------------------------------
  // Writing

  update(): void {
    if (this.visit.run) this.updateTools();
    else this.updateLanding();
  }

  private updateLanding(): void {
    const { visit, landKey, pane } = this;
    this.tray.close();
    if (visit.shared || visit.running) this.ownTray.close();
    // Nobody settles in a living colony: its people are there already, or on their way.
    if (visit.shared) {
      if (pane.isOpen) pane.vanish();
      return;
    }
    pane.node.classList.toggle('choosing', !visit.running);
    if (visit.running) {
      say(this.passingWords, visit.mainWords);
      this.showTurning();
      if (this.landing.offsetWidth > 0 && !this.landing.inert) {
        this.passing.style.minWidth = `${this.landing.offsetWidth}px`;
        this.staysWide = WORLDS_LEAVE;
      }
      this.stand(this.passing);
      return;
    }
    this.hour = HOUR;
    this.worlds.update();
    const { isLeft, undoKey } = this;
    say(landKey.querySelector('span')!, isLeft ? 'Settle here' : visit.mainWords);
    mark(undoKey, 'data-tip', isLeft ? 'Back to the colony' : 'Undo the change');
    mark(undoKey, 'aria-label', undoKey.dataset['tip']!);
    landKey.disabled = !visit.isMainReady;
    const ownWords = ownKeyWords();
    say(this.ownKey.querySelector('span')!, ownWords);
    // In a narrow window only its sign is left.
    mark(this.ownKey, 'aria-label', ownWords);
    show(undoKey, this.offer('undo') !== undefined);
    this.stand(this.landing);
  }

  /** Whether somebody has only left a colony, and changed nothing that it depends on. */
  private get isLeft(): boolean {
    const { earlier, planet, colony, seed } = this.visit;
    return (
      earlier !== null &&
      earlier.planet === planet &&
      earlier.seed === seed &&
      JSON.stringify(earlier.colony) === JSON.stringify(colony)
    );
  }

  private updateTools(): void {
    const { visit, play, keys, pane } = this;
    const { tool, sight } = play;
    pane.node.classList.remove('choosing');
    this.lit(keys.eyes, sight !== null, sight ?? 'eyes');
    this.lit(keys.hands, tool !== null, tool ? TOOL_SIGNS[tool] : 'hands');
    mark(keys.hands, 'aria-pressed', String(tool !== null));
    const { mayStepIn } = this;
    keys.hands.disabled = !mayStepIn;
    const canAsk = this.offer('what if') !== undefined || visit.asking;
    keys.compare.disabled = !canAsk || visit.running;
    keys.compare.classList.toggle('lit', visit.other !== null);
    // In a living colony nobody can ever step in, and a key that stays dark only asks why.
    show(keys.hands, !visit.shared);
    show(keys.compare, !visit.shared);
    this.updateDrawer();
    // The last day may have come while somebody still looked at what they could do.
    if (this.open === 'hands' && !mayStepIn) this.closeTray();
    if (this.open) this.fillTray(this.open);
    this.stand(this.drawer.node);
    this.drawer.fit();
    pane.measure();
  }

  /** Whether anything can be done or undone. What exactly is found out when somebody asks. */
  private get mayStepIn(): boolean {
    const { run, other, followed, shared, running, playing } = this.visit;
    if (!run || other || followed || shared || running) return false;
    // The tray has the way back only once it stands no longer beside the keys.
    if (this.offer('take back') && !this.justDone) return true;
    // To look for all that can be done takes too long for every moment of passing years.
    return playing ? !this.visit.isOver : this.play.tools.length > 0;
  }

  /** A key in use takes the one color, and the sign of what is in use. */
  private lit(node: HTMLButtonElement, isLit: boolean, sign: IconName): void {
    node.classList.toggle('lit', isLit);
    if (node.dataset['sign'] === sign) return;
    node.dataset['sign'] = sign;
    node.querySelector('svg')!.replaceWith(icon(sign, 16));
  }

  private stand(content: HTMLElement): void {
    const { pane } = this;
    const isOther = content.parentElement !== pane.node || content.inert;
    pane.fill(content);
    if (!pane.isOpen) pane.stand(this.place);
    else if (isOther) pane.glide(this.place);
  }

  private updateDrawer(): void {
    const now = inHand(this.visit, this.play, this.justDone);
    const holds = now?.name ?? '';
    if (holds === this.drawerHolds) return;
    this.drawerHolds = holds;
    this.drawer.hold(now && now.make());
  }

  /** What the visitor did a short time ago. Later, the trays still know of it. */
  private get justDone(): Question | undefined {
    const { run, day, followed } = this.visit;
    const deed = run?.deeds.at(-1);
    const isFresh = deed && !followed && day >= deed.day && day < deed.day + FRESH_DAYS;
    return isFresh && this.offer('take back') ? deed : undefined;
  }

  // -------------------------------------------------------------------------
  // The tray

  private toggle(tray: TrayName, own: HTMLElement): void {
    const { visit, play } = this;
    if (this.tray.isOf(own)) {
      this.closeTray();
      return;
    }
    // The same key puts a tool back.
    if (tray === 'hands' && play.tool) {
      play.hold(null);
      return;
    }
    if (this.open === 'compare') visit.closeQuestions();
    if (tray === 'compare') visit.openQuestions();
    this.open = tray;
    this.used.add(tray);
    remember(MEMORY, this.used);
    this.trayHolds = '';
    this.tray.open(own, this.fillTray(tray));
  }

  closeTray(): boolean {
    const open = [this.tray, this.ownTray].find(({ isOpen }) => isOpen);
    open?.close();
    return open !== undefined;
  }

  /** Writes what the open tray holds, if that has changed. */
  private fillTray(open: TrayName): HTMLElement {
    const { visit, play, tray, daylight } = this;
    if (open === 'eyes') daylight.write();
    const isFresh = this.justDone !== undefined;
    const holds = [
      open,
      open === 'eyes' && play.sight,
      open === 'hands' && play.tools.map(({ name }) => name).join(),
      open === 'compare' && visit.questions.map(({ text }) => text).join(),
      visit.run?.deeds.length,
      isFresh,
    ].join('|');
    const { trayContent } = this;
    if (trayContent && (holds === this.trayHolds || isHeldIn(trayContent))) return trayContent;
    this.trayHolds = holds;
    this.trayContent = trayOf(open, visit, play, {
      // As long as a deed is fresh, both stand beside the keys.
      takeBack: isFresh ? undefined : this.offer('take back'),
      without: isFresh ? undefined : this.offer('see without'),
      hour: daylight,
      close: () => this.closeTray(),
    });
    if (tray.isOpen) tray.pane.fill(this.trayContent);
    return this.trayContent;
  }
}
