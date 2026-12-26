/**
 * The one card about the chosen thing, beside the thing. It is born from it, stays with it while
 * the eye moves, and finds another side near an edge. From one thing to the next it flows, and
 * there is never a second one. When its thing leaves the picture, an arrow is left that leads back.
 */

import { clamp } from '../../core/math.ts';
import type { Pane, Place } from '../frost/pane.ts';
import type { Play } from '../play/play.ts';
import type { Thing } from '../play/things.ts';
import type { Visit } from '../visit.ts';
import { Away } from './away.ts';
import { CardPage } from './card.ts';
import { advanceHeld } from './held-key.ts';
import type { Marks } from './marks.ts';
import { Outline, isInWindow, type Box } from './outline.ts';
import { mark } from './parts.ts';
import { EDGE, INSET, type Room } from './room.ts';
import type { Tip } from './tip.ts';

/** Distance between the pane and the corners around the thing, in pixels. */
const AWAY = 15;
/** Room that another side must have to spare before the card goes there, so that it stays there. */
const SPARE = 28;
/** Sides in the order in which they are tried. */
const SIDES = ['right', 'left', 'above', 'below'] as const;
type Side = (typeof SIDES)[number];

export class Beside {
  private readonly pane: Pane;
  private readonly visit: Visit;
  private readonly play: Play;
  private readonly outline: Outline;
  private readonly marks: Marks;
  private readonly tip: Tip;
  private page: CardPage | null = null;
  /** Stands in place of the page while the thing is not in the picture. */
  private away: Away | null = null;
  private thing: Thing | null = null;
  private side: Side = 'right';
  private box: Box | null = null;
  /** Size of the words when the pane was put beside the thing. */
  private height = 0;
  private hadDone = false;
  /** Whether somebody came to a thing that has not been in the picture since. */
  private isUnseen = false;

  constructor(room: Room, visit: Visit, play: Play, marks: Marks, tip: Tip) {
    this.visit = visit;
    this.play = play;
    this.marks = marks;
    this.tip = tip;
    this.outline = new Outline(visit);
    this.pane = room.pane('beside');
    mark(this.pane.node, 'role', 'group');
    mark(this.pane.node, 'aria-label', 'The chosen thing');
  }

  /** Writes what there is to say. Runs only when something has changed. */
  update(): void {
    const { play, visit, pane } = this;
    const { thing, card, done } = play;
    if (!thing || !card) {
      // Without its thing in the picture, there is nothing to go back into.
      if (this.thing && this.away) pane.vanish();
      else if (this.thing) pane.close(this.box ? middleOf(this.box) : undefined);
      this.thing = null;
      this.away = null;
      return;
    }
    const isAnswer = thing === this.thing && this.hadDone !== (done !== null);
    this.hadDone = done !== null;
    if (thing !== this.thing) {
      this.away = null;
      this.thing = thing;
      const box = this.boxNow();
      this.page = new CardPage(visit, play, box === null);
      this.page.write(card);
      pane.fill(this.page.node);
      // From a card to a thing that is not in the picture, the card stays where it is.
      this.isUnseen = box === null;
      const isHere = pane.isOpen && !box;
      this.box = box ?? this.box ?? somewhere();
      this.side = this.sideFor(this.box, isHere ? this.side : null);
      const origin = this.tip.handOver() ?? middleOf(this.box);
      pane.open(origin, this.placeAt(this.box, this.side));
    } else if (isAnswer) {
      // Its new words come up while the old ones fade, and the corners close in once more.
      this.page = new CardPage(visit, play, this.isUnseen);
      this.page.write(card);
      if (!this.away) pane.fill(this.page.node);
      this.marks.answer();
    } else this.page!.write(card);
  }

  private boxNow(): Box | null {
    const { thing, play } = this;
    const spot = thing && play.spot();
    return thing && spot && this.outline.read(thing, play.future, spot);
  }

  /** Runs for every picture: the thing or the eye may have moved. */
  place(seconds: number): void {
    const { play, marks, thing } = this;
    const box = this.boxNow();
    marks.find(thing, box);
    marks.light(play.marks());
    marks.advance(seconds);
    advanceHeld(seconds);
    if (!thing) return;
    if (box) {
      this.isUnseen = false;
      this.page!.hasSeen();
      this.stayBeside(box);
    } else if (this.isUnseen) this.stayBeside(this.box!);
    else this.pointBack();
  }

  private stayBeside(box: Box): void {
    const { pane, page } = this;
    // It comes back only once enough of the thing is to be seen, and not at the very edge.
    if (this.away && !isInWindow(box, AWAY)) {
      this.pointBack();
      return;
    }
    const wasAway = this.away !== null;
    if (wasAway) {
      this.away = null;
      pane.fill(page!.node);
    }
    this.box = box;
    const side = this.sideFor(box, wasAway ? null : this.side);
    const place = this.placeAt(box, side);
    const { offsetHeight: height } = page!.node;
    // With another side or other words, it goes there on its springs. Else it holds on to the thing.
    if (side === this.side && height === this.height && !wasAway) pane.follow(place);
    else pane.glide(place);
    this.side = side;
    this.height = height;
  }

  /** The card becomes an arrow at the edge, unless its thing has no place in this land at all. */
  private pointBack(): void {
    const { play, pane } = this;
    const way = play.wayTo();
    if (!way || !play.card) return;
    const isNew = !this.away;
    if (!this.away) {
      this.away = new Away(play.card.title, () => play.goThere());
      pane.fill(this.away.node);
    }
    const place = this.away.point(way);
    if (isNew) pane.glide(place);
    else pane.follow(place);
  }

  /** The side with room. The pane stays on the one where it is for as long as it can. */
  private sideFor(box: Box, now: Side | null): Side {
    const { offsetWidth: width, offsetHeight: height } = this.page!.node;
    const spareAt = (side: Side): number => {
      switch (side) {
        case 'right':
          return innerWidth - INSET - box.right - AWAY - width;
        case 'left':
          return box.left - AWAY - width - EDGE;
        case 'above':
          return box.top - AWAY - height - INSET;
        case 'below':
          return innerHeight - INSET - box.bottom - AWAY - height;
      }
    };
    if (now && spareAt(now) >= 0) return now;
    return SIDES.find((side) => spareAt(side) >= (now ? SPARE : 0)) ?? now ?? 'right';
  }

  private placeAt(box: Box, side: Side): Place {
    const { offsetWidth: width, offsetHeight: height } = this.page!.node;
    const middle = (box.left + box.right) / 2;
    const across = (left: number): number =>
      Math.round(clamp(left, EDGE, Math.max(EDGE, innerWidth - INSET - width)));
    const down = (top: number): number =>
      Math.round(clamp(top, INSET, Math.max(INSET, innerHeight - INSET - height)));
    // Beside a thing, the name of it stands at the height of its upper edge. The glass always grows
    // to the right and down, so the first word that anybody sees of it is the name.
    const beside = down(box.top - 5);
    switch (side) {
      case 'right':
        return { left: across(box.right + AWAY), top: beside, x: 0, y: 0 };
      case 'left':
        return { left: across(box.left - AWAY - width), top: beside, x: 0, y: 0 };
      case 'above':
        return {
          left: across(middle - width / 2),
          top: down(box.top - AWAY - height) + height,
          x: 0,
          y: 1,
        };
      case 'below':
        return { left: across(middle - width / 2), top: down(box.bottom + AWAY), x: 0, y: 0 };
    }
  }
}

/** A point in the middle of a thing, from which its pane is born. */
const middleOf = ({ left, right, top, bottom }: Box) => ({
  x: (left + right) / 2,
  y: (top + bottom) / 2,
  width: 0,
  height: 0,
});

/** Where a pane stands for something that is not in the picture. */
const somewhere = (): Box => ({
  left: innerWidth / 2,
  right: innerWidth / 2,
  top: innerHeight / 2,
  bottom: innerHeight / 2,
});
