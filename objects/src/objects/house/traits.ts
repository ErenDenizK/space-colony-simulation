import type { Color } from 'three';
import type { Footing } from '../../contract';
import { PALETTE } from '../../kit/palette';
import type { PartBin } from '../../kit/shapes';
import type { HouseForm } from './form';
import type { Ground } from './ground';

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
  /** For everything small: the order of books, the turn of a mug, the fill of a bag. */
  seed: number;
}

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
): Traits {
  // One draw each and always in this order, so that a parameter never reshuffles the rest.
  const draws = Array.from({ length: 10 }, random);
  const cloths = [PALETTE.wool, PALETTE.ink, PALETTE.leaf, PALETTE.accent, PALETTE.clay] as const;
  const first = Math.floor(draws[0]! * cloths.length);
  const second = (first + 1 + Math.floor(draws[1]! * (cloths.length - 1))) % cloths.length;
  const sillPlant = pick<Traits['sillPlant']>(['broad', 'upright', 'herbs'], draws[5]!);
  // Nobody who already grows a box of herbs puts sprouts beside it.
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
    seed: draws[8]! * 100,
  };
}
