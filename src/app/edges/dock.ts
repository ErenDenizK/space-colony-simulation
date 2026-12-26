/**
 * The lower middle: what somebody can do here. As long as nobody has landed, these are the worlds
 * and the landing. Then they are three keys: to see differently, to step in, and to ask what if.
 *
 * The keys never move. Whatever is in the hand stands beside them, with the way to put it back.
 */

import { yearAsked, type Question } from '../../core/colony/questions.ts';
import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import { make } from '../dom.ts';
import { icon, type IconName } from '../frost/icons.ts';
import type { Pane } from '../frost/pane.ts';
import type { Play } from '../play/play.ts';
import { DEED_TOOLS, SIGHTS, type DeedName, type DeedTool, type Sight } from '../play/tools.ts';
import type { Offer, OfferName, Visit } from '../visit.ts';
import { Drawer } from './drawer.ts';
import { Flyout } from './flyout.ts';
import { key, mark, say, show } from './parts.ts';
import { BAR, EDGE, GAP, isNarrow, type Room } from './room.ts';
import { WorldRow } from './worlds.ts';

export const TOOL_SIGNS: Record<DeedName, IconName> = {
  break: 'break',
  renew: 'renew',
  storm: 'storm',
  spares: 'spares',
  people: 'people',
  burn: 'fire',
  home: 'home',
  'no ships': 'noShip',
  'all ships': 'ship',
};

/** Days for which a deed stands beside the keys with the way to undo it. */
const FRESH_DAYS = 3 * DAYS_PER_YEAR;

/** Half of the width of the three keys, with the edge of the glass. */
const HALF = 43;

type Tray = 'eyes' | 'hands' | 'compare';

export class Dock {
  readonly pane: Pane;
  private readonly visit: Visit;
  private readonly play: Play;
  private readonly tray: Flyout;
  /** Which of the trays stands open. */
  private open: Tray | null = null;
  private trayHolds = '';

  private readonly worlds: WorldRow;
  private readonly landKey: HTMLButtonElement;
  private readonly undoKey: HTMLButtonElement;
  private readonly landing: HTMLElement;

  private readonly keys: Record<Tray, HTMLButtonElement>;
  private readonly drawer: Drawer;
  private drawerHolds = '';

  constructor(room: Room, visit: Visit, play: Play) {
    this.visit = visit;
    this.play = play;
    this.worlds = new WorldRow(visit);
    this.landKey = key({ class: 'main', words: 'Settle here', act: () => visit.act() });
    this.undoKey = key({
      sign: 'undo',
      name: 'Undo the change',
      act: () => this.offer('undo')?.act(),
    });
    this.landing = make(
      'div',
      { class: 'bar landing' },
      this.worlds.node,
      this.undoKey,
      this.landKey,
    );
    const opens = (tray: Tray, sign: IconName, name: string): HTMLButtonElement =>
      key({ sign, name, data: { open: tray }, act: (own) => this.toggle(tray, own) });
    this.keys = {
      eyes: opens('eyes', 'eyes', 'See differently'),
      hands: opens('hands', 'hands', 'Step in'),
      compare: opens('compare', 'compare', 'What if'),
    };
    const { eyes, hands, compare } = this.keys;
    this.drawer = new Drawer('tools', 'right', make('div', { class: 'bar' }, eyes, hands, compare));
    this.pane = room.pane('piece dock');
    this.pane.node.setAttribute('role', 'toolbar');
    this.pane.node.setAttribute('aria-label', 'What can be done here');
    this.tray = new Flyout(room, 'tray', (box) => ({
      left: isNarrow() ? EDGE : Math.round(box.left + box.width / 2),
      top: box.top - GAP - 1,
      x: isNarrow() ? 0 : 0.5,
      y: 1,
    }));
    this.tray.onClose = () => {
      if (this.open === 'compare') visit.closeQuestions();
      this.open = null;
    };
  }

  private get place(): { left: number; top: number; x: number; y: number } {
    const { run } = this.visit;
    const middle = Math.round(innerWidth / 2);
    const top = innerHeight - EDGE;
    // A narrow window has no room beside the line of years.
    if (isNarrow()) return { left: EDGE, top: run ? top - BAR - GAP : top, x: 0, y: 1 };
    return run ? { left: middle - HALF, top, x: 0, y: 1 } : { left: middle, top, x: 0.5, y: 1 };
  }

  settle(): void {
    this.pane.follow(this.place);
    this.tray.settle();
  }

  /** The key that has just let somebody land. Time is born out of it. */
  get origin(): Element {
    return this.landKey;
  }

  private offer(name: OfferName): Offer | undefined {
    return this.visit.offers.find((one) => one.name === name);
  }

  // -------------------------------------------------------------------------
  // Writing

  update(): void {
    const { visit } = this;
    if (visit.run) this.updateTools();
    else this.updateLanding();
  }

  private updateLanding(): void {
    const { visit, landKey } = this;
    this.closeTray();
    this.worlds.update();
    say(landKey.querySelector('span')!, visit.mainWords);
    landKey.disabled = !visit.isMainReady;
    landKey.classList.toggle('running', visit.running);
    show(this.undoKey, this.offer('undo') !== undefined);
    this.stand(this.landing);
  }

  private updateTools(): void {
    const { visit, play, keys } = this;
    const { tool, sight } = play;
    this.lit(keys.eyes, sight !== null, sight ?? 'eyes');
    this.lit(keys.hands, tool !== null, tool ? TOOL_SIGNS[tool] : 'hands');
    mark(keys.hands, 'aria-pressed', String(tool !== null));
    keys.hands.disabled = play.tools.length === 0 && !visit.run?.deeds.length;
    const canAsk = this.offer('what if') !== undefined || visit.asking;
    keys.compare.disabled = !canAsk || visit.running;
    keys.compare.classList.toggle('lit', visit.other !== null);
    this.updateDrawer();
    if (this.open) this.fillTray();
    this.stand(this.drawer.node);
    this.drawer.fit();
    this.pane.measure();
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

  /** What is in the hand, or what is shown beside the town, and how to let go of it. */
  private updateDrawer(): void {
    const { visit, play, drawer } = this;
    const tool = DEED_TOOLS.find(({ name }) => name === play.tool);
    const sight = SIGHTS.find(({ eye }) => eye !== null && eye === play.sight);
    const deed = this.justDone;
    const holds = visit.running
      ? 'running'
      : visit.other
        ? `other ${visit.other.question.label}`
        : (tool?.name ??
          sight?.eye ??
          (deed ? `done ${visit.run?.deeds.length} ${deed.label}` : ''));
    if (holds === this.drawerHolds) return;
    this.drawerHolds = holds;
    const putBack = (name: string, act: () => void): HTMLElement =>
      key({ class: 'small', sign: 'close', name, letter: 'Esc', act });
    if (!holds) drawer.hold(null);
    else if (visit.running)
      drawer.hold(make('p', { class: 'running', text: `${visit.mainWords}` }));
    else if (visit.other)
      drawer.hold(
        make(
          'div',
          { class: 'futures' },
          key({
            words: 'Live on with this',
            name: `Go on in the future “${visit.other.question.label}”`,
            act: () => this.offer('live on')?.act(),
          }),
          key({ words: 'Leave it as it was', act: () => visit.letGo() }),
        ),
      );
    else if (tool)
      drawer.hold(
        make(
          'p',
          { class: 'held' },
          make('b', { text: tool.words }),
          'Choose a machine',
          putBack('Put it back', () => play.hold(null)),
        ),
      );
    else if (sight)
      drawer.hold(
        make(
          'p',
          { class: 'held' },
          make('b', { text: sight.name }),
          putBack('Back to daylight', () => play.see(null)),
        ),
      );
    else if (deed)
      drawer.hold(
        make(
          'div',
          { class: 'done' },
          make('span', { text: deed.label }),
          key({ words: 'Take it back', act: () => this.offer('take back')?.act() }),
          key({ words: 'See it without', act: () => this.offer('see without')?.act() }),
        ),
      );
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

  private toggle(tray: Tray, own: HTMLElement): void {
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
    this.trayHolds = '';
    this.tray.open(own, this.fillTray());
  }

  closeTray(): boolean {
    if (!this.tray.isOpen) return false;
    this.tray.close();
    return true;
  }

  /** Writes what the open tray holds, if that has changed. */
  private fillTray(): HTMLElement {
    const { visit, play, open } = this;
    const holds = [
      open,
      open === 'eyes' && play.sight,
      open === 'hands' && play.tools.map(({ name }) => name).join(),
      open === 'compare' && visit.questions.map(({ text }) => text).join(),
      visit.run?.deeds.length,
      this.justDone !== undefined,
    ].join('|');
    if (holds !== this.trayHolds || !this.trayContent) {
      this.trayHolds = holds;
      this.trayContent =
        open === 'eyes' ? this.sights() : open === 'hands' ? this.tools() : this.questions();
      if (this.tray.isOpen) this.tray.pane.fill(this.trayContent);
    }
    return this.trayContent;
  }

  private trayContent: HTMLElement | null = null;

  private sights(): HTMLElement {
    const { play } = this;
    const row = ({ eye, name, words }: Sight): HTMLElement => {
      const node = key({
        class: `line${play.sight === eye ? ' lit' : ''}`,
        sign: eye ?? 'day',
        words: name,
        name: words,
        data: { tool: eye ?? 'day' },
        act: () => {
          play.see(eye);
          this.closeTray();
        },
      });
      node.setAttribute('aria-pressed', String(play.sight === eye));
      return node;
    };
    return make('div', { class: 'sheet tray-list' }, ...SIGHTS.map(row));
  }

  private tools(): HTMLElement {
    const { play, visit } = this;
    const row = ({ name, words, effect, aims }: DeedTool): HTMLElement =>
      key({
        class: 'line',
        sign: TOOL_SIGNS[name],
        words,
        name: effect,
        data: { tool: name },
        act: () => {
          this.closeTray();
          if (aims) play.hold(name);
          else play.use(name, null);
        },
      });
    // As long as the deed is fresh, the way back stands beside the keys.
    const last = this.justDone ? undefined : this.offer('take back');
    const deed = visit.run?.deeds.at(-1);
    return make(
      'div',
      { class: 'sheet tray-list' },
      last &&
        deed &&
        key({
          class: 'line last',
          sign: 'undo',
          words: 'Take it back',
          name: `What you did last: ${deed.label.toLowerCase()}`,
          act: () => {
            this.closeTray();
            last.act();
          },
        }),
      ...play.tools.map(row),
    );
  }

  private questions(): HTMLElement {
    const { visit } = this;
    const { questions } = visit;
    const without = this.justDone ? undefined : this.offer('see without');
    const row = (words: string, act: () => void): HTMLElement =>
      key({
        class: 'line',
        words,
        act: () => {
          this.closeTray();
          act();
        },
      });
    return make(
      'div',
      { class: 'sheet tray-list questions' },
      make('p', {
        class: 'tray-head',
        text: questions[0]
          ? `What if, in year ${yearAsked(questions.at(-1)!)},`
          : 'Nobody is left to ask about.',
      }),
      without && row('you had not stepped in?', without.act),
      ...questions.map((question) => row(question.text, () => void visit.ask(question))),
    );
  }
}
