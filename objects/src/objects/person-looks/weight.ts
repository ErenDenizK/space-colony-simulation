/**
 * People in heavy suits that have been worn for years. Their outline says what they carry: a hard
 * yoke on the shoulders, a tall pack, cloth that hangs and piles up, and big dusty boots.
 */

import { figureOf, type Sculpt } from './figure';
import { cutOf } from './weight-cloth';
import { addBoots, addGauntlets } from './weight-ends';
import {
  addBelt,
  addPack,
  addShawl,
  addShoulders,
  addSmallPack,
  addVest,
  addYoke,
} from './weight-gear';
import { addHead, addHelmet } from './weight-head';
import { addGaiters, addKnees, addSuit, createSuit } from './weight-suit';

function sculpt(on: Sculpt): void {
  const cut = cutOf(on);
  const suit = createSuit(on.rest, cut);
  addKnees(on, suit, cut);
  addGaiters(on, cut);
  addBoots(on, cut);
  addGauntlets(on, cut);
  addBelt(on, cut);
  if (cut.child) addVest(on, suit);
  else if (cut.old) {
    addShawl(on, suit, cut);
    addSmallPack(on);
  } else {
    addYoke(on, suit);
    addShoulders(on, suit);
    addPack(on);
  }
  // Last, since it leaves out what the others cover.
  addSuit(on, suit, cut);
  addHelmet(on, cut);
  addHead(on, cut);
}

/** The look of people outside that tells the weight of their suits. */
export const definition = figureOf('person-weight', 'Person in a heavy suit', sculpt);
