/**
 * One small piece of glass beside one thing. It comes as the name of what the mouse rests on, grows
 * into the card once the thing is chosen, and shrinks to an arrow while the thing is out of the
 * picture. There are two of them, so that the next thing can be pointed at while a card is open.
 */

import { clamp } from '../../core/math.ts';
import type { Pane } from '../frost/pane.ts';
import type { Play } from '../play/play.ts';
import { isSame, type Card, type Thing } from '../play/things.ts';
import type { Visit } from '../visit.ts';
import { CardPage, type Name } from './card.ts';
import { isInWindow, type Box } from './outline.ts';
import { type Room, aboveBottom, edge, inset, isNarrow, underTop, type Corner } from './room.ts';

/** Distance between the glass and the thing, with room for the corners, in pixels. */
const AWAY = 15;
/** Room that another side must have to spare before the card goes there, so that it stays there. */
const SPARE = 28;
/** Size of a usual card. A name stands where its card will have room, so that it need not move. */
const USUAL = { width: 220, height: 132 };
/**
 * What the pieces at the edges take away above and below. In a narrow window, the news stands under
 * the state of the world, and the tools over the line of years.
 */
const above = (): number => (isNarrow() ? underTop() : inset.top());
/** Sides in the order in which they are tried. */
const SIDES = ['right', 'left', 'above', 'below'] as const;
type Side = (typeof SIDES)[number];

export class Leaf {
  readonly page: CardPage;
  private readonly room: Room;
  private readonly pane: Pane;
  /** What it stands beside, or what it stood beside while it fades. */
  thing: Thing | null = null;
  private side: Side = 'right';
  private box: Box | null = null;
  /** Which way it had to give for what is open. */
  private aside = -1;
  /** Size of the words when the glass was put beside the thing. */
  private size = { width: 0, height: 0 };
  /** Whether somebody came to a thing that has not been in the picture since. */
  isUnseen = false;

  constructor(room: Room, visit: Visit, play: Play) {
    this.room = room;
    this.page = new CardPage(visit, play);
    this.pane = room.pane('beside is-name');
    this.pane.node.setAttribute('role', 'group');
    this.pane.node.setAttribute('aria-label', 'A thing in the land');
    this.pane.fill(this.page.node);
  }

  get isOpen(): boolean {
    return this.pane.isOpen;
  }

  /** Lets the words follow the glass. Runs for every picture, after the glass has moved. */
  advance(seconds: number): void {
    const { width, height } = this.pane.drawn;
    this.page.advance(seconds, width, height);
  }

  private take(form: CardPage['form']): void {
    if (this.page.form === form) return;
    this.page.take(form);
    this.pane.node.classList.toggle('is-name', form === 'name');
  }

  // -------------------------------------------------------------------------
  // The name

  /** Says the name of a thing beside it. Runs for every picture, because the thing may walk. */
  nameThing(thing: Thing, name: Name, box: Box): void {
    const isOther = !isSame(thing, this.thing) || !this.isOpen;
    this.thing = thing;
    if (isOther) this.take('name');
    this.page.name(name);
    this.standBeside(box, isOther);
  }

  // -------------------------------------------------------------------------
  // The card

  /** Opens as the card of a thing, or goes on to it from the thing before. */
  open(thing: Thing, card: Card, box: Box | null): void {
    const wasCard = this.isOpen && this.page.form === 'card';
    const isNamed = this.isOpen && isSame(thing, this.thing);
    this.thing = thing;
    this.isUnseen = box === null;
    if (!wasCard && !isNamed) this.page.name(card);
    this.take('card');
    this.page.tell(card, this.isUnseen);
    if (box) this.standBeside(box, !isNamed);
    // From a card to a thing that is not in the picture, the card stays where it is.
    else if (!wasCard) this.standBeside(somewhere(), true);
  }

  tell(card: Card): void {
    this.page.tell(card, this.isUnseen);
  }

  /** Runs for every picture while it is the card: the thing or the eye may have moved. */
  stay(box: Box | null, way: { x: number; y: number } | null): void {
    if (way) this.page.point(way);
    // It comes back only once enough of the thing is to be seen, and not at the very edge.
    const isBack = box && (this.page.form === 'card' || isInWindow(box, AWAY));
    if (isBack) {
      this.isUnseen = false;
      const wasArrow = this.page.form === 'arrow';
      this.take('card');
      this.standBeside(box, wasArrow);
    } else if (this.isUnseen) this.standBeside(this.box!, false);
    else if (way) this.pointBack(way);
  }

  /** Folds up to its name, and fades. */
  fold(): void {
    if (!this.isOpen) return;
    this.take('name');
    this.pane.measure();
    this.pane.vanish();
  }

  // -------------------------------------------------------------------------
  // Where it stands

  private standBeside(box: Box, isNew: boolean): void {
    const { pane, page } = this;
    this.box = box;
    pane.measure();
    const { offsetWidth: width, offsetHeight: height } = page.node;
    const wasOpen = pane.isOpen;
    const side = this.sideFor(box, isNew ? null : this.side, height);
    const { left, top, aside } = this.room.beside(
      this.placeAt(box, side, width, height),
      width,
      height,
    );
    const place = { left, top, x: 0, y: 0 };
    const isSettled =
      side === this.side &&
      aside === this.aside &&
      width === this.size.width &&
      height === this.size.height;
    this.side = side;
    this.aside = aside;
    this.size = { width, height };
    if (!wasOpen) pane.stand(place);
    // With another side or other words, it goes there on its springs. Else it holds on to the thing.
    else if (isSettled && !isNew) pane.follow(place);
    else pane.glide(place);
  }

  /** The card becomes an arrow at the edge of the window, on the way to its thing. */
  private pointBack(way: { x: number; y: number }): void {
    const { page, pane } = this;
    const isNew = page.form !== 'arrow';
    this.take('arrow');
    page.point(way);
    pane.measure();
    const { offsetWidth: width, offsetHeight: height } = page.node;
    // The distance of the eye stands at the right edge, so the arrow stays beside it.
    const [left, right] = [edge.left, innerWidth - inset.right() - width];
    const [top, bottom] = [above(), innerHeight - aboveBottom() - height];
    const share = Math.min(
      (right - left) / 2 / Math.max(1e-3, Math.abs(way.x)),
      (bottom - top) / 2 / Math.max(1e-3, Math.abs(way.y)),
    );
    const { aside, ...corner } = this.room.beside(
      {
        left: Math.round((left + right) / 2 + way.x * share),
        top: Math.round((top + bottom) / 2 + way.y * share),
      },
      width,
      height,
    );
    const place = { ...corner, x: 0, y: 0 };
    const isStep = aside !== this.aside;
    this.aside = aside;
    if (isNew || isStep || width !== this.size.width) pane.glide(place);
    else pane.follow(place);
    this.size = { width, height };
  }

  /** The side with room for a card. It stays on the one where it is for as long as it can. */
  private sideFor(box: Box, now: Side | null, own: number): Side {
    const { width } = USUAL;
    const height = Math.max(own, USUAL.height);
    const spareAt = (side: Side): number => {
      switch (side) {
        case 'right':
          return innerWidth - inset.right() - box.right - AWAY - width;
        case 'left':
          return box.left - AWAY - width - edge.left;
        case 'above':
          return box.top - AWAY - height - above();
        case 'below':
          return innerHeight - aboveBottom() - box.bottom - AWAY - height;
      }
    };
    if (now && spareAt(now) >= 0) return now;
    return SIDES.find((side) => spareAt(side) >= (now ? SPARE : 0)) ?? now ?? 'right';
  }

  /**
   * The upper left corner of the glass. Its first words are the name, so they are what stays in its
   * place while the rest grows to the right and down.
   */
  private placeAt(box: Box, side: Side, width: number, height: number): Corner {
    const middle = (box.left + box.right) / 2;
    const at = (left: number, top: number): Corner => {
      const low = innerHeight - aboveBottom() - Math.max(height, USUAL.height);
      return {
        left: Math.round(
          clamp(left, edge.left, Math.max(edge.left, innerWidth - inset.right() - width)),
        ),
        top: Math.round(clamp(top, above(), Math.max(above(), low))),
      };
    };
    // Beside a thing, the name of it stands at the height of its upper edge.
    const beside = box.top - 5;
    switch (side) {
      case 'right':
        return at(box.right + AWAY, beside);
      case 'left':
        return at(box.left - AWAY - width, beside);
      case 'above':
        return at(middle - width / 2, box.top - AWAY - height);
      case 'below':
        return at(middle - width / 2, box.bottom + AWAY);
    }
  }
}

/** Where a card stands for something that is not in the picture. */
const somewhere = (): Box => ({
  left: innerWidth / 2,
  right: innerWidth / 2,
  top: innerHeight / 2,
  bottom: innerHeight / 2,
});
