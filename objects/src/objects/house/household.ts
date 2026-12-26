import type { Color } from 'three';
import { blend, PALETTE } from '../../kit/palette';

/** What stands or hangs in one bay under the eaves at the back. */
export type RearUse =
  | 'tanks'
  | 'stores'
  | 'curtain'
  | 'mat'
  | 'pockets'
  | 'ladder'
  | 'bench'
  | 'seat'
  | 'line'
  | 'none';

/**
 * Who lives here, as far as one can tell from outside. The size of a house and the number of its
 * windows say how many people it was given to, and the rest follows from what they do all day.
 */
export interface Household {
  /** Cloth of the roof. With two of them, the bays take turns. */
  roofs: readonly Color[];
  /** Cloth of everything small that they sewed: awning, storm flap, curtain. */
  cloth: Color;
  crate: Color;
  /** How far the roof reaches past the back wall, in meters. */
  eaveMeters: number;
  /** The filled cover on the roof lies over the berths: one bay of it for each pair of them. */
  cover: { sides: 'both' | 'back'; bays: 1 | 2; isNew: boolean };
  /** One use for each bay, from the crate to the tall end. The bay with the round light has none. */
  rear: readonly RearUse[];
  /** The bays, from and to, where the eave at the back is propped up on poles like a second hood. */
  raised: readonly [number, number] | null;
  /** The bay whose wall was mended, if one was. */
  mendedBay: number | null;
  hasStoresOnCrate: boolean;
}

const { accent, ballast, canvas, clay, ink, shell, shellDark, fitting, webbing, wool } = PALETTE;

/** A family that grows seedlings at home. Water is what they use most, and the town fills their drums. */
const GARDENERS: Household = {
  roofs: [blend(shell, webbing, 0.12)],
  cloth: blend(clay, webbing, 0.4),
  crate: shell,
  eaveMeters: 0.5,
  cover: { sides: 'both', bays: 2, isNew: false },
  rear: ['none', 'tanks', 'none', 'none', 'none', 'mat'],
  raised: null,
  mendedBay: 3,
  hasStoresOnCrate: false,
};

/** Two who came with the last ship. Nothing has been dyed, mended, or put down behind the house yet. */
const NEWCOMERS: Household = {
  roofs: [blend(canvas, ballast, 0.45)],
  cloth: blend(ballast, canvas, 0.3),
  crate: blend(shell, fitting, 0.35),
  eaveMeters: 0.42,
  cover: { sides: 'back', bays: 1, isNew: true },
  rear: ['none', 'none', 'none', 'none'],
  raised: null,
  mendedBay: null,
  hasStoresOnCrate: false,
};

/** Five people in the longest house. They need the most stores, and some of those ride on the crate. */
const LARGE_FAMILY: Household = {
  roofs: [blend(clay, ballast, 0.34)],
  cloth: blend(webbing, canvas, 0.12),
  crate: blend(shell, shellDark, 0.55),
  eaveMeters: 0.52,
  cover: { sides: 'both', bays: 2, isNew: false },
  rear: ['ladder', 'stores', 'none', 'none', 'none', 'none', 'mat'],
  raised: null,
  mendedBay: 5,
  hasStoresOnCrate: true,
};

/** They repair pumps for the neighbors. The bench stands outside, so that the grit stays there. */
const MENDERS: Household = {
  roofs: [blend(ink, canvas, 0.06)],
  cloth: blend(accent, ballast, 0.35),
  crate: blend(shell, shellDark, 0.3),
  eaveMeters: 0.5,
  cover: { sides: 'back', bays: 2, isNew: false },
  rear: ['none', 'none', 'bench', 'pockets', 'none'],
  raised: [2, 4],
  mendedBay: null,
  hasStoresOnCrate: false,
};

/** Theirs is the side from which the wind comes. A curtain gives them a place to sit out of it. */
const WINDWARD: Household = {
  roofs: [blend(accent, canvas, 0.24)],
  cloth: blend(ink, canvas, 0.2),
  crate: blend(shell, ink, 0.6),
  eaveMeters: 0.62,
  cover: { sides: 'both', bays: 2, isNew: false },
  rear: ['none', 'seat', 'none', 'curtain', 'none', 'none'],
  raised: null,
  mendedBay: 4,
  hasStoresOnCrate: false,
};

/** Their roof is pieced from the cloth of two ships. Bedding airs on a line: that light kills what grows in it. */
const WEAVERS: Household = {
  roofs: [blend(ink, canvas, 0.17), blend(canvas, ballast, 0.25)],
  cloth: blend(wool, ballast, 0.4),
  crate: blend(shell, ink, 0.3),
  eaveMeters: 0.56,
  cover: { sides: 'back', bays: 1, isNew: false },
  rear: ['pockets', 'none', 'line', 'none', 'mat'],
  raised: null,
  mendedBay: null,
  hasStoresOnCrate: false,
};

/** The household for a size of house, in bays, and a number of front windows. */
export function householdOf(bays: number, windows: number): Household {
  const isSecond = windows >= 2;
  if (bays >= 7) return LARGE_FAMILY;
  if (bays === 5) return isSecond ? WEAVERS : MENDERS;
  if (bays <= 4) return NEWCOMERS;
  return isSecond ? WINDWARD : GARDENERS;
}
