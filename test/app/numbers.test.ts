import { describe, expect, it } from 'vitest';
import { cardIn, PaceMeter } from '../../src/app/numbers.ts';

describe('the line of numbers', () => {
  it('takes the name of a card out of the words around it', () => {
    const mac = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro, Unspecified Version)';
    expect(cardIn(mac)).toBe('Apple M1 Pro');
    expect(cardIn('Apple GPU')).toBe('Apple GPU');
  });

  it('counts pictures, and keeps the longest gap for a while', () => {
    const meter = new PaceMeter();
    const readings = [];
    for (let at = 0; at <= 1000; at += 20) readings.push(meter.note(at));
    const later = [meter.note(1300), meter.note(2100)];
    expect(readings.filter(Boolean)).toEqual([{ rate: 50, longest: 20 }]);
    expect(later).toEqual([null, { rate: 2 / 1.1, longest: 800 }]);
    // Nobody saw the page meanwhile.
    meter.rest();
    expect(meter.note(60_000)).toBeNull();
    expect(meter.note(61_000)?.longest).toBe(1000);
  });
});
