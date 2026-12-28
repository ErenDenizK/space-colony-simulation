import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { stillFor, type Made } from '../../src/app/arrival/stills.ts';
import { wordsForStep } from '../../src/app/arrival/words.ts';
import { findPreset, FIRST_WORLD, PRESETS } from '../../src/core/planet/presets.ts';
import { traitsOf } from '../../tools/stills/traits.ts';

const KEPT = 'src/app/arrival/stills';
const made = JSON.parse(readFileSync(`${KEPT}/stills.json`, 'utf8')) as Record<string, Made>;
const forAddress = (query: string): string | null =>
  stillFor(new URLSearchParams(query), FIRST_WORLD);

describe('the still pictures', () => {
  it.each(PRESETS.map(({ id }) => id))('shows %s as it is now', (id) => {
    // If this fails, a planet has changed: run `node tools/stills.ts`, look at the pictures, commit them.
    expect(made[id]?.traits).toBe(traitsOf(findPreset(id)));
    expect(made[id]?.name).toBe(findPreset(id).name);
    expect(statSync(`${KEPT}/${id}.webp`).size).toBeLessThan(80_000);
  });

  it('belongs to every address that opens with a preset as it is', () => {
    expect(forAddress('')).toBe(FIRST_WORLD);
    expect(forAddress('planet=mars&seed=7&rules=20&settle=yes&ui=edges')).toBe('mars');
  });

  it('stays away where the live picture would be another one', () => {
    expect(forAddress('planet=mars&change=pressure:3')).toBeNull();
    expect(forAddress('shared=trial')).toBeNull();
    expect(forAddress('ui=window')).toBeNull();
  });
});

describe('the words before the first picture', () => {
  it('names each world as a sentence would', () => {
    expect(wordsForStep('land', 'Maren')).toBe('Raising the land of Maren');
    expect(wordsForStep('land', 'The starless planet')).toBe(
      'Raising the land of the starless planet',
    );
    expect(wordsForStep('clouds', 'Venus, 54 km up')).toBe('Gathering the clouds of Venus');
  });
});
