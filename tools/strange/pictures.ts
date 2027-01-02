/** Asks for pictures of strange worlds, and measures whether one can see anything in them. */

import { readdirSync, readFileSync } from 'node:fs';
import { readPng, type Picture } from '../look/picture.ts';
import type { StrangeWorld } from './draw.ts';

/** From space, from the hill at noon and in the evening, and in front of a house. */
const SHOTS = [
  { name: 'space', s: 0, clock: 0.5 },
  { name: 'noon', rest: true, clock: 0.5 },
  { name: 'evening', rest: true, sine: 0.12 },
  { name: 'house', s: 0.75, clock: 0.42 },
];

/** What `shoot.ts` needs to draw one world. */
export const jobOf = ({ name, planet }: StrangeWorld) => ({
  load: {
    planet: name,
    custom: planet,
    seed: 1,
    years: 13,
    quality: 'low',
    width: 640,
    height: 400,
  },
  shots: SHOTS.map((shot) => ({
    ...shot,
    name: `${name.replaceAll(':', '-')}-${shot.name}`,
    year: 12,
  })),
});

/** Codes from 0 to 255 below which nobody sees a thing, and above which nothing is left to see. */
const [DARK, WHITE] = [6, 250];

export interface Light {
  /** Shares of the picture that are black, and that are burnt to white. */
  black: number;
  blown: number;
  /** Mean brightness, and how far the middle nine tenths of it reach, both from 0 to 255. */
  mean: number;
  spread: number;
}

export function measured({ codes }: Picture): Light {
  const histogram = new Uint32Array(256);
  for (let i = 0; i < codes.length; i += 3)
    histogram[Math.round(codes[i]! * 0.2126 + codes[i + 1]! * 0.7152 + codes[i + 2]! * 0.0722)]! +=
      1;
  const pixels = codes.length / 3;
  const upTo = (share: number): number => {
    let sum = 0;
    return histogram.findIndex((count) => (sum += count) >= share * pixels);
  };
  const share = (from: number, to: number): number =>
    histogram.slice(from, to).reduce((a, b) => a + b, 0) / pixels;
  return {
    black: share(0, DARK),
    blown: share(WHITE, 256),
    mean: histogram.reduce((sum, count, code) => sum + count * code, 0) / pixels,
    spread: upTo(0.95) - upTo(0.05),
  };
}

/** One line for each picture, with a word where it is at fault. Space is black by itself. */
export function lightOf(folder: string): string[] {
  return readdirSync(folder)
    .filter((name) => name.endsWith('.png'))
    .map((name) => {
      const { black, blown, mean, spread } = measured(readPng(readFileSync(`${folder}/${name}`)));
      const isSpace = name.includes('-space');
      const fault = [
        black > (isSpace ? 0.97 : 0.5) && 'BLACK',
        blown > 0.2 && 'BLOWN OUT',
        spread < 24 && !isSpace && 'EMPTY',
      ].filter(Boolean);
      const percent = (share: number): string => `${Math.round(share * 100)}%`;
      return `${name}\tblack ${percent(black)}\tblown ${percent(blown)}\tmean ${mean.toFixed(0)}\tspread ${spread}\t${fault.join(', ')}`;
    });
}
