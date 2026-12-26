import { Color } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';

/** What the ship brought: sage paint, birch, and tiles pressed from the soil of the place. */
export const SAGE = new Color(0x8fa698);
export const BIRCH = blend(PALETTE.wood, PALETTE.linen, 0.28);
export const TILE = blend(PALETTE.woodDark, PALETTE.shellDark, 0.62);
export const BEAM = blend(blend(PALETTE.woodDark, PALETTE.wood, 0.25), PALETTE.shell, 0.38);

/** What the greenhouses give: cane, reed, cloth. */
export const CANE = blend(blend(PALETTE.wood, PALETTE.canvasSoil, 0.5), PALETTE.webbing, 0.18);
export const REED = blend(PALETTE.ballast, PALETTE.webbing, 0.4);
export const REED_NEW = blend(PALETTE.ballast, PALETTE.accent, 0.25);
export const CORD = blend(PALETTE.rope, PALETTE.webbing, 0.25);

/** What the ground gives: rammed layers, fired clay, ice. */
const SOIL = blend(blend(PALETTE.canvasSoil, PALETTE.clay, 0.12), PALETTE.linen, 0.2);
export const EARTH = [
  blend(SOIL, PALETTE.clay, 0.13),
  blend(SOIL, PALETTE.linen, 0.2),
  blend(SOIL, PALETTE.woodDark, 0.2),
  SOIL,
] as const;
export const FIRED = blend(blend(PALETTE.clay, PALETTE.woodDark, 0.4), PALETTE.canvasSoil, 0.36);
/** Doors and window frames: cane pressed to boards and oiled every spring. */
export const OILED = blend(PALETTE.woodDark, PALETTE.webbing, 0.32);
export const PLASTER = blend(PALETTE.lining, PALETTE.linen, 0.35);
export const ICE = new Color(0xc3d8dc);
export const ICE_DEEP = new Color(0xa4c2ca);
/** Ice that carries, seen without a lamp behind it. */
export const BLOCK = blend(new Color(0xb2ccd3), PALETTE.linen, 0.22);
/** Snow, rime, and the sawn edge of a block. */
export const FROST = blend(ICE, PALETTE.linen, 0.62);
export const STONE = blend(PALETTE.shellInside, PALETTE.shell, 0.45);

/** A tone nobody could mix twice. */
export const vary = (color: Color, amount: number, random: () => number): Color =>
  shade(color, 1 + (random() * 2 - 1) * amount);
