/**
 * What is said beside things in the land. The name of whatever the mouse rests on comes up beside
 * it, and a click lets that same name grow into the card about it. From a name in the card, the
 * next thing comes into the same card. There is never a second card, only the next name.
 */

import type { Play } from '../play/play.ts';
import { isSame, type Thing } from '../play/things.ts';
import type { Visit } from '../visit.ts';
import type { Name } from './card.ts';
import { advanceHeld } from './held-key.ts';
import { Leaf } from './leaf.ts';
import type { Marks } from './marks.ts';
import { Outline, type Box } from './outline.ts';
import type { Room } from './room.ts';

export class Beside {
  private readonly play: Play;
  private readonly outline: Outline;
  private readonly marks: Marks;
  private card: Leaf;
  private name: Leaf;
  private thing: Thing | null = null;
  private wasDone = false;

  constructor(room: Room, visit: Visit, play: Play, marks: Marks) {
    this.play = play;
    this.marks = marks;
    this.outline = new Outline(visit);
    this.card = new Leaf(room, visit, play);
    this.name = new Leaf(room, visit, play);
  }

  /** Writes what there is to say about the chosen thing. Runs only when something has changed. */
  update(): void {
    const { play } = this;
    const { thing, card, done } = play;
    if (!thing || !card) {
      if (this.thing) this.card.fold();
      this.thing = null;
      return;
    }
    const isAnswer = isSame(thing, this.thing) && !this.wasDone && done !== null;
    this.wasDone = done !== null;
    if (thing === this.thing) this.card.tell(card);
    else {
      this.thing = thing;
      if (!this.card.isOpen || !this.card.page.leadsOn) this.takeOther(thing);
      this.card.open(thing, card, this.boxNow());
    }
    if (isAnswer) this.marks.answer();
  }

  /** Whatever was said here before folds up, and the name of the thing becomes its card. */
  private takeOther(thing: Thing): void {
    const { card, name } = this;
    const isNamed = name.isOpen && isSame(name.thing, thing);
    // A card that is just folding up is called back.
    if (!isNamed && isSame(card.thing, thing)) return;
    card.fold();
    this.swap();
  }

  private swap(): void {
    [this.card, this.name] = [this.name, this.card];
  }

  /** Says the name of what the mouse rests on, or nothing. Runs for every picture. */
  nameThing(thing: Thing | null, name: Name | null, box: Box | null): void {
    if (!thing || !name || !box) {
      this.name.fold();
      return;
    }
    // The card that was just closed is still there as a name.
    if (!this.thing && !this.name.isOpen && isSame(this.card.thing, thing)) this.swap();
    this.name.nameThing(thing, name, box);
  }

  private boxNow(): Box | null {
    const { thing, play } = this;
    const spot = thing && play.spot();
    return thing && spot && this.outline.read(thing, play.future, spot);
  }

  /** Runs for every picture: the thing or the eye may have moved. */
  place(seconds: number): void {
    const { play, marks, thing, card, name } = this;
    const box = this.boxNow();
    marks.find(thing, box);
    marks.light(play.marks());
    marks.advance(seconds);
    advanceHeld(seconds);
    if (thing) {
      const { isUnseen } = card;
      card.stay(box, play.wayTo());
      // Nobody has to be led to what is in the picture.
      if (isUnseen && !card.isUnseen) play.refresh();
    }
    card.advance(seconds);
    name.advance(seconds);
  }
}
