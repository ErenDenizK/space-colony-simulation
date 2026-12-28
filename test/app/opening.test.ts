import { describe, expect, it } from 'vitest';
import { Opening } from '../../src/app/opening.ts';

const first = { world: 'maren', asked: false, calm: false };

describe('the opening', () => {
  it('happens once on each planet', () => {
    const opening = new Opening();
    expect(opening.begin(first)).toBe(true);
    expect(opening.begin(first)).toBe(false);
    expect(opening.isOn).toBe(false);
    expect(opening.begin({ ...first, world: 'mars' })).toBe(true);
  });

  it('does not stand in the way of somebody who came for something, or wants no movement', () => {
    expect(new Opening().begin({ ...first, asked: true })).toBe(false);
    expect(new Opening().begin({ ...first, calm: true })).toBe(false);
  });

  it('chooses a day by its sky only for a first visit that asks for none', () => {
    const opening = new Opening();
    expect(opening.choosesDay(first)).toBe(true);
    expect(opening.choosesDay({ ...first, asked: true })).toBe(false);
    opening.begin({ ...first, calm: true });
    expect(opening.choosesDay(first)).toBe(false);
    expect(opening.choosesDay({ ...first, world: 'mars' })).toBe(true);
  });

  it('leaves the window once, after a few seconds', () => {
    const opening = new Opening();
    opening.begin(first);
    let seconds = 0;
    while (!opening.stay(0.05)) seconds += 0.05;
    expect(seconds).toBeGreaterThan(2);
    expect(seconds).toBeLessThan(6);
    expect(opening.isOn).toBe(false);
    expect(opening.stay(0.05)).toBe(false);
  });

  it('is over as soon as anybody ends it', () => {
    const opening = new Opening();
    opening.begin(first);
    expect(opening.end()).toBe(true);
    expect(opening.isOn).toBe(false);
    expect(opening.stay(100)).toBe(false);
    expect(opening.end()).toBe(false);
  });
});
