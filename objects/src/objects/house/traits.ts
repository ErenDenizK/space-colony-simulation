import type { Color } from 'three';
import type { Footing } from '../../contract';
import { blend, PALETTE, shade } from '../../kit/palette';
import type { PartBin } from '../../kit/shapes';
import type { HouseForm } from './form';
import type { Ground } from './ground';
import type { Household } from './household';

/** What makes this house different from the next one. Everything here is drawn once from the seed. */
export interface Traits {
  /** 0 is just unpacked, 1 has stood for years. */
  wear: number;
  /** 0 after a sweep, 1 after a storm. */
  dust: number;
  isHome: boolean;
  /** Blankets above and below, the cushion on the sill, and the curtain. */
  blanket: Color;
  lowBlanket: Color;
  cushion: Color;
  curtain: Color;
  lantern: 'ball' | 'drum' | 'disc';
  /** What stands in the light of the window. */
  sillPlant: 'broad' | 'upright' | 'herbs';
  sillThing: 'books' | 'radio' | 'sprouts';
  /** Where the canvas was mended, from 0 to 1 along the bays that can show it. */
  repairAt: number;
  /** How high on the wall the patch sits, from 0 to 1, and what cloth was at hand. */
  repairUp: number;
  repairCloth: Color;
  /** The padding of the room: undyed, or one quiet tint of the family. */
  wall: Color;
  /** How far the hood is propped up from level, in radians. Below 0 it leans down over the door. */
  hoodTilt: number;
  /** Cloth for the porch: a roll on the edge of the hood, and a cheek against wind on one side. */
  awning: Color;
  hasRoll: boolean;
  cheek: 'none' | 'left' | 'right';
  /** What covers a part of the window, and which share of it. */
  shadeKind: 'none' | 'blind' | 'left' | 'right';
  shadeShare: number;
  /** What people have left at their door, in the order in which it finds a place. */
  outside: OutsideThing[];
  /** On which side of the porch the first of them stands. */
  outsideFirst: 1 | -1;
  /** For each bay, whether its ballast is one bag, two short ones, or a stack. */
  ballast: ('one' | 'split' | 'stack')[];
  /** For everything small: the order of books, the turn of a mug, the fill of a bag. */
  seed: number;
  /** Cloth of the roof, for one bay after the other. It takes the light and the dust first. */
  roofs: Household['roofs'];
  /** Cloth of the cover on the crate. */
  saddle: Color;
  /** The apron of heavy cloth around the foot of the wall, where blown sand scours. */
  apron: Color;
  /** How high it reaches at the back, in meters: as high as sand has worn this house. */
  apronMeters: number;
  /** How far the roof reaches past the wall, in meters. */
  eaves: { front: number; back: number };
  /** Paint of the crate. Each ship load had its own tone. */
  crate: Color;
  /** The filled cover on the roof, over the beds of those who sleep here. */
  cover: Household['cover'];
  /** What stands or hangs under the eaves at the back, one thing for each bay. */
  rear: Household['rear'];
  raised: Household['raised'];
  mendedBay: Household['mendedBay'];
  hasStoresOnCrate: boolean;
}

export type OutsideThing = 'boots' | 'crates' | 'stool' | 'bottle' | 'shovel';

/** What every part of the house needs to know. */
export interface House {
  parts: PartBin;
  form: HouseForm;
  ground: Ground;
  footing: Footing;
  traits: Traits;
}

const pick = <T>(list: readonly T[], share: number): T =>
  list[Math.min(list.length - 1, Math.floor(share * list.length))]!;

export function drawTraits(
  random: () => number,
  given: { wear: number; dust: number; isHome: boolean },
  household: Household,
): Traits {
  // One draw each and always in this order, so that a parameter never reshuffles the rest.
  const draws = Array.from({ length: 36 }, random);
  const cloths = [PALETTE.wool, PALETTE.ink, PALETTE.leaf, PALETTE.accent, PALETTE.clay] as const;
  const first = Math.floor(draws[0]! * cloths.length);
  const second = (first + 1 + Math.floor(draws[1]! * (cloths.length - 1))) % cloths.length;
  const sillPlant = pick<Traits['sillPlant']>(['broad', 'upright', 'herbs'], draws[5]!);
  // Nobody who already grows a box of herbs puts sprouts beside it.
  const outside: OutsideThing[] = ['boots', 'crates', 'stool', 'bottle', 'shovel'];
  // Fisher and Yates: every order is equally likely.
  for (let i = outside.length - 1; i > 0; i -= 1) {
    const other = Math.floor(draws[20 + i]! * (i + 1));
    [outside[i], outside[other]] = [outside[other]!, outside[i]!];
  }
  const more = Array.from({ length: 20 }, random);
  const things: Traits['sillThing'][] = ['books', 'radio', 'sprouts'];
  return {
    ...given,
    blanket: cloths[second]!,
    lowBlanket: cloths[first]!,
    cushion: pick([PALETTE.wool, PALETTE.ink, PALETTE.leaf, PALETTE.clay], draws[2]!),
    curtain: pick([PALETTE.ink, PALETTE.shell, PALETTE.leafDark], draws[3]!),
    lantern: pick(['ball', 'drum', 'disc'], draws[4]!),
    sillPlant,
    sillThing: pick(sillPlant === 'herbs' ? things.slice(0, 2) : things, draws[6]!),
    repairAt: draws[7]!,
    repairUp: draws[9]!,
    repairCloth: pick([PALETTE.ballast, PALETTE.webbing, PALETTE.shell], draws[10]!),
    wall: pick(
      [
        PALETTE.lining,
        blend(PALETTE.shell, PALETTE.linen, 0.58),
        blend(PALETTE.clay, PALETTE.linen, 0.62),
        blend(PALETTE.ink, PALETTE.linen, 0.6),
        blend(PALETTE.accent, PALETTE.linen, 0.55),
      ],
      draws[11]!,
    ),
    // Low against a low sun, level, or high: three habits, and nobody measures.
    hoodTilt: pick([-0.15, 0.04, 0.25], draws[12]!) + 0.07 * (((draws[12]! * 3) % 1) - 0.5),
    awning: household.cloth,
    hasRoll: draws[14]! < 0.5,
    cheek: pick(['none', 'left', 'none', 'right'], draws[15]!),
    shadeKind: pick(['none', 'blind', 'left', 'right', 'blind'], draws[16]!),
    shadeShare: 0.25 + 0.4 * draws[17]!,
    outside: outside.slice(0, pick([0, 1, 2, 2, 3], draws[18]!)),
    outsideFirst: draws[19]! < 0.5 ? 1 : -1,
    ballast: draws.slice(26, 34).map((draw) => pick(['one', 'one', 'one', 'split', 'stack'], draw)),
    seed: draws[8]! * 100,
    roofs: household.roofs,
    saddle: household.roofs[0]!,
    apron: shade(blend(PALETTE.shell, PALETTE.webbing, 0.15 + 0.25 * more[8]!), 0.96),
    apronMeters: 0.92 + 0.3 * more[9]!,
    eaves: { front: 0.4 + 0.08 * more[10]!, back: household.eaveMeters },
    crate: household.crate,
    cover: household.cover,
    rear: household.rear,
    raised: household.raised,
    mendedBay: household.mendedBay,
    hasStoresOnCrate: household.hasStoresOnCrate,
  };
}
