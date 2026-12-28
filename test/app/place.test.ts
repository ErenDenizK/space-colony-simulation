import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { standsSince, wordsForCard, wordsForFirstDraws } from '../../src/app/arrival/words.ts';
import { wantsWhole } from '../../src/app/device.ts';
import type { Notes } from '../../src/app/leaving.ts';
import { notedPlace, notePlace } from '../../src/app/place.ts';

function notes(): Notes {
  const kept = new Map<string, string>();
  return {
    getItem: (name) => kept.get(name) ?? null,
    setItem: (name, text) => void kept.set(name, text),
    removeItem: (name) => void kept.delete(name),
  };
}
const address = (query: string): URLSearchParams => new URLSearchParams(query);

describe('the place of a page that is loaded anew', () => {
  const place = { day: 12_110, clock: 0.74, at: 'window' } as const;

  it('is known for the same colony, whatever else the address says', () => {
    const kept = notes();
    notePlace(kept, address('planet=maren&seed=1&settle=yes&still=30&ui=edges'), place);
    expect(notedPlace(kept, address('planet=maren&seed=1&settle=yes'))).toEqual(place);
  });

  it('is forgotten for another luck, another deed, and a planet without a colony', () => {
    const kept = notes();
    notePlace(kept, address('planet=maren&seed=1&settle=yes'), place);
    for (const other of ['seed=2&settle=yes', 'seed=1&settle=yes&did=x', 'seed=1'])
      expect(notedPlace(kept, address(`planet=maren&${other}`))).toBeNull();
    kept.setItem('place', 'written by a later build');
    expect(notedPlace(kept, address('planet=maren&seed=1&settle=yes'))).toBeNull();
  });
});

describe('the links of the start page', () => {
  const page = readFileSync('start/index.html', 'utf8');
  const linkTo = /function linkTo\(place, isLight\) \{[^]*?\n {8}\}/.exec(page)![0];

  it('lead to pictures that give way when the card falls behind, also the plain ones', () => {
    const maren = { id: 'maren', planet: 'maren', seed: 1, still: 30 };
    const context = { URLSearchParams, location: { search: '' }, maren };
    for (const isLight of [false, true]) {
      const link = runInNewContext(`${linkTo}; linkTo(maren, ${isLight})`, context) as string;
      const options = address(link.split('?')[1]!);
      expect(options.get('quality')).toBe(isLight ? 'low' : null);
      expect(wantsWhole(options)).toBe(false);
    }
    expect(wantsWhole(address('quality=medium&pace=no'))).toBe(true);
  });
});

describe('the words while a town is on its way', () => {
  it('tell of the year that is coming, and count what is done', () => {
    expect(standsSince(33.2)).toContain('year 33');
    expect(wordsForCard({ done: 40, all: 120 })).toContain('40 of 120');
    expect(wordsForCard({ done: 120, all: 120 })).not.toContain('120');
    expect(wordsForFirstDraws({ done: 5, all: 28 })).toContain('5 of 28');
  });
});
