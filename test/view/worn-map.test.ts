import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { staleOf, wornShare } from '../../src/view/worn-map.ts';

const turned = (angle: number): Vector3 => new Vector3(Math.cos(angle), Math.sin(angle), 0);

describe('the map of the worn land', () => {
  it('is drawn whole for a new world and when the star jumps', () => {
    expect(staleOf([null, null], turned(0))).toBe('all');
    expect(staleOf([turned(0), turned(0)], turned(0.5))).toBe('all');
    expect(staleOf([turned(0), null], turned(0))).toBe('all');
  });

  it('rests while the star hardly moves, and then draws what is oldest', () => {
    expect(staleOf([turned(0), turned(0)], turned(0.002))).toBe('none');
    expect(staleOf([turned(0.004), turned(0)], turned(0.006))).toBe(1);
    expect(staleOf([turned(0), turned(0.001)], turned(0.006))).toBe(0);
  });

  it('has nothing to draw where no land is worn', () => {
    expect(staleOf([], turned(0))).toBe('none');
  });

  it('makes way for the planet as it looks from space', () => {
    expect(wornShare(24_000)).toBe(1);
    expect(wornShare(29_000)).toBeCloseTo(0.5);
    expect(wornShare(34_000)).toBe(0);
  });
});
