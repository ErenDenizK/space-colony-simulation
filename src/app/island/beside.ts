/**
 * The small panes that are born from a thing in the world. Each stays beside its thing while the
 * eye moves, finds another side near an edge, and never lies on the thing or on the island.
 *
 * Whoever clicks on the next thing sees the first pane go back into its own, while another one
 * grows out of the new one. So no pane ever flies across the land.
 */

import { make } from '../dom.ts';
import { Pane, type Origin, type Place } from './pane.ts';
import type { Card } from '../compared/cards.ts';
import type { Thing } from '../play/things.ts';
import { key } from './keys.ts';
import type { Box } from './outline.ts';
import { actsOf, type Act } from './told.ts';
import { hold, say } from './write.ts';

/** Room between a thing and its pane, and between a pane and the edge of the window. */
const GAP = 16;
const EDGE = 12;
/** Residents that are named at once. */
const NAMED = 4;
/** Actions that are shown at once. */
const MOST_ACTS = 3;

type Side = 'right' | 'left' | 'above';

/** What there is to say about a thing: a name, how it is, one sentence, and what can be done. */
class Content {
  readonly node: HTMLElement;
  private readonly title = make('h2');
  private readonly state = make('p', { class: 'state' });
  private readonly text = make('p', { class: 'text' });
  private readonly rows = make('dl', { class: 'facts' });
  private readonly people = make('p', { class: 'residents' });
  private readonly acts = make('div');
  private readonly more: HTMLButtonElement;
  private isWhole = false;
  private card: Card | null = null;
  private all: readonly Act[] = [];
  private written = '';
  private readonly meet: (person: number) => void;

  constructor(leave: () => void, meet: (person: number) => void) {
    this.meet = meet;
    this.more = key({
      name: 'More about it',
      words: 'More',
      act: () => {
        this.isWhole = true;
        if (this.card) this.show(this.card, this.all);
      },
      look: 'plain',
    });
    this.node = make(
      'section',
      { class: 'about' },
      make(
        'header',
        {},
        this.title,
        key({ name: 'Let go', letter: 'Esc', sign: 'close', act: leave, look: 'small' }),
      ),
      this.state,
      this.text,
      this.rows,
      this.people,
      this.acts,
    );
  }

  show(card: Card, acts: readonly Act[]): void {
    this.card = card;
    this.all = acts;
    const { isWhole } = this;
    // The record begins with the name, which stands above already.
    const [first = '', ...rest] = card.text
      .split(/(?<=[.!?]) (?=[A-Z0-9])/)
      .filter((sentence) => sentence !== `${card.title}.`);
    say(this.title, card.title);
    say(this.state, card.state);
    this.state.classList.toggle('trouble', card.isTrouble);
    const words = isWhole ? [first, ...rest].join(' ') : first;
    const most = isWhole ? acts.length : Math.min(acts.length, MOST_ACTS);
    const hasMore = !isWhole && (rest.length > 0 || card.rows.length > 0 || most < acts.length);
    if (this.text.firstChild?.textContent !== words || this.more.isConnected !== hasMore)
      this.text.replaceChildren(words, ...(hasMore ? [' ', this.more] : []));
    this.text.hidden = words === '' && !hasMore;
    this.rows.hidden = !isWhole || card.rows.length === 0;
    hold(this.rows, []);
    if (!this.rows.hidden)
      this.rows.replaceChildren(
        ...card.rows.map(([label, value]) =>
          make('div', {}, make('dt', { text: label }), make('dd', { text: value })),
        ),
      );
    this.showPeople(card, isWhole);
    const shown = acts.slice(0, most);
    const written = shown.map((act) => act.words).join('|');
    this.acts.hidden = shown.length === 0;
    if (written === this.written) return;
    this.written = written;
    this.acts.replaceChildren(actsOf(shown));
  }

  private showPeople({ people }: Card, isWhole: boolean): void {
    const named = isWhole ? people : people.slice(0, NAMED);
    const left = people.length - named.length;
    this.people.hidden = people.length === 0;
    const text = `${named.map(({ person }) => person).join()} ${left}`;
    if (this.people.dataset['who'] === text) return;
    this.people.dataset['who'] = text;
    this.people.replaceChildren(
      ...named.map(({ person, name, note }) =>
        make(
          'button',
          { attributes: { type: 'button' }, on: { click: () => this.meet(person) } },
          make('span', { class: 'who', text: name }),
          make('span', { class: 'note', text: note }),
        ),
      ),
      ...(left > 0
        ? [
            make('button', {
              class: 'others',
              text: `${left} more`,
              attributes: { type: 'button' },
              on: {
                click: () => {
                  this.isWhole = true;
                  if (this.card) this.show(this.card, this.all);
                },
              },
            }),
          ]
        : []),
    );
  }
}

/** One pane with its thing. */
interface Beside {
  readonly pane: Pane;
  thing: Thing | null;
  content: Content | null;
  side: Side;
  /** Where its thing was last, so that it goes back in there. */
  origin: Origin;
  /** The last place at which its thing could be seen, or null as long as nobody has seen it. */
  seen: Box | null;
}

export class Panes {
  readonly node = make('div', { class: 'panes' });
  private readonly all: Beside[] = [];
  private current: Beside | null = null;
  private readonly calm: boolean;
  private readonly leave: () => void;
  private readonly meet: (person: number) => void;

  constructor(calm: boolean, leave: () => void, meet: (person: number) => void) {
    this.calm = calm;
    this.leave = leave;
    this.meet = meet;
  }

  /** Says what there is to say about a chosen thing. A new thing gets a pane of its own. */
  show(thing: Thing, card: Card, acts: readonly Act[]): void {
    if (this.current?.thing !== thing) {
      this.close();
      this.current = this.free();
      this.current.thing = thing;
      this.current.content = new Content(this.leave, this.meet);
    }
    const { pane, content } = this.current!;
    content!.show(card, acts);
    pane.fill(content!.node);
  }

  /** Lets the pane go back into its thing. */
  close(): void {
    this.current?.pane.close(this.current.origin);
    this.current = null;
  }

  private free(): Beside {
    const free = this.all.find(({ pane }) => pane.isGone);
    if (free) {
      free.seen = null;
      return free;
    }
    const next: Beside = {
      pane: new Pane('beside', this.calm),
      ...{ thing: null, content: null, side: 'right', origin: { x: 0, y: 0 } },
      seen: null,
    };
    this.all.push(next);
    this.node.append(next.pane.node);
    return next;
  }

  /** Keeps the pane beside its thing. `island` is what the glass in the middle covers. */
  place(box: Box | null, island: { left: number; right: number; top: number }): void {
    const { current } = this;
    if (!current) return;
    const { pane } = current;
    if (box) current.seen = kept(box);
    // A thing that was never in the picture has no side. Its pane waits over the island.
    const about = current.seen ?? {
      left: innerWidth / 2,
      right: innerWidth / 2,
      top: island.top - 4,
      bottom: island.top - 4,
    };
    const x = (about.left + about.right) / 2;
    const y = (about.top + about.bottom) / 2;
    current.side = current.seen ? this.sideOf(current, about, island) : 'above';
    const place = placeOn(current.side, about, pane.extent, island);
    const [width, height] = [(about.right - about.left) / 2, (about.bottom - about.top) / 2];
    current.origin = { x, y, width, height };
    if (pane.isOpen) pane.follow(place, { x, y });
    else pane.open(current.origin, place, { x, y });
  }

  /** Stays on its side as long as there is room, so that nothing jumps to and fro. */
  private sideOf(
    { pane, side }: Beside,
    box: Box,
    island: { left: number; right: number; top: number },
  ): Side {
    const sides: Side[] = ['right', 'left', 'above'];
    const wanted = pane.isOpen ? [side, ...sides] : sides;
    return (
      wanted.find((one) => {
        const { left, top, x, y } = placeOn(one, box, pane.extent, island);
        const { width, height } = pane.extent;
        const [l, t] = [left - x * width, top - y * height];
        const isInside = l >= EDGE && l + width <= innerWidth - EDGE && t >= EDGE;
        const isFree =
          t + height + EDGE <= island.top ||
          l > island.right + EDGE ||
          l + width < island.left - EDGE;
        return isInside && isFree;
      }) ?? 'above'
    );
  }

  advance(seconds: number): void {
    for (const { pane } of this.all) pane.advance(seconds);
  }
}

/**
 * The part of a box that is in the window. Of a thing that has left the picture, it is the place at
 * the edge where it went out, and that is where its pane waits for it.
 */
function kept({ left, right, top, bottom }: Box): Box {
  const inside = (value: number, most: number): number => Math.max(0, Math.min(most, value));
  return {
    left: inside(left, innerWidth),
    right: inside(right, innerWidth),
    top: inside(top, innerHeight),
    bottom: inside(bottom, innerHeight),
  };
}

/** Where a pane stands on one side of a box, moved along the side to stay in the window. */
function placeOn(
  side: Side,
  box: Box,
  { width, height }: { width: number; height: number },
  island: { left: number; right: number; top: number },
): Place {
  if (side === 'above') {
    const middle = (box.left + box.right) / 2;
    const left = Math.max(EDGE + width / 2, Math.min(innerWidth - EDGE - width / 2, middle));
    return { left, top: Math.max(EDGE + height, box.top - GAP), x: 0.5, y: 1 };
  }
  const left = side === 'right' ? box.right + GAP : box.left - GAP;
  const x = side === 'right' ? 0 : 1;
  const [from, to] = side === 'right' ? [left, left + width] : [left - width, left];
  const isOverIsland = from < island.right + EDGE && to > island.left - EDGE;
  const lowest = isOverIsland ? island.top - EDGE : innerHeight - EDGE;
  const top = Math.max(EDGE, Math.min(lowest - height, box.top - 6));
  return { left, top, x, y: 0 };
}
