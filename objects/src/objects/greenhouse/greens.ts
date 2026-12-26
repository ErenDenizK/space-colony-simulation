import { Color } from 'three';
import { shade } from '../../kit/palette';
import type { Foliage, Outline } from './foliage';

/**
 * Greens far enough apart that one bay can be told from the next across a town: yellow-green,
 * leaf green, and blue-green. They are stronger than in a garden, because film and dust pale them.
 */
export const GREEN = {
  lettuce: new Color(0x9ccb3e),
  chard: new Color(0x3f8a34),
  leek: new Color(0x5fa277),
  kale: new Color(0x567f58),
  tomato: new Color(0x4a9038),
  bean: new Color(0x77ba3c),
  maize: new Color(0x98c43f),
  clover: new Color(0x4d9238),
} as const;
export const PALE = new Color(0xd5dca0);
/** Red salad, which stays red in orange light because it is almost violet. */
export const RED = new Color(0x762a40);
export const TOMATO = new Color(0xc73f24);
export const STRAW = new Color(0xd8b85c);

export interface Planting {
  foliage: Foliage;
  random: () => number;
  /** 0 is just planted, 1 is ready for harvest. */
  growth: number;
}

export const vary = (color: Color, random: () => number, by = 0.14): Color =>
  shade(color, 1 - by + random() * by * 2);

/** The leaflets of both climbers, and their width as a share of their length. */
export const LEAFLET = {
  // Round at the stalk, widest before its middle, and with a short tip.
  bean: {
    outline: [
      [0.12, 0.34],
      [0.46, 0.5],
      [0.8, 0.29],
    ],
    wide: 0.84,
  },
  // Narrow, with a long tip.
  tomato: {
    outline: [
      [0.24, 0.5],
      [0.62, 0.32],
    ],
    wide: 0.6,
  },
} as const satisfies Record<string, { outline: Outline; wide: number }>;
