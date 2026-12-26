/** The heap of soil from which one looks at the town. */

import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import {
  chooseLookout,
  heapGrowth,
  placeOnHeap,
  standOn,
  type Neighbor,
} from '../../src/view/lookout.ts';

/** Forty homes in rows that look to the south. */
const TOWN: readonly Neighbor[] = Array.from({ length: 40 }, (_, i) => ({
  x: ((i % 8) - 3.5) * 28,
  y: 0,
  z: Math.floor(i / 8) * -30,
  radius: 9,
  home: true,
}));

describe('the lookout', () => {
  it('stands in nobody’s way and looks at the front of the homes', () => {
    const lookout = chooseLookout(TOWN, 0, null, () => ({ y: 0, firm: true }))!;
    for (const { x, z, radius } of TOWN)
      expect(Math.hypot(x - lookout.x, z - lookout.z)).toBeGreaterThan(radius + 40);
    expect(lookout.z).toBeGreaterThan(20);
  });

  it('stays away from water and steep ground', () => {
    const lookout = chooseLookout(TOWN, 0, null, (x) => ({ y: 0, firm: x > 60 }))!;
    expect(lookout.x).toBeGreaterThan(60);
    expect(chooseLookout(TOWN, 0, null, () => ({ y: 0, firm: false }))).toBeNull();
  });

  it('has a giant in its view, a little beside the town', () => {
    for (const giant of [Math.PI - 0.4, Math.PI, Math.PI + 0.6]) {
      const firm = () => ({ y: 0, firm: true });
      const { heading } = chooseLookout(TOWN, 0, 1.2, firm, giant)!;
      const beside = Math.abs(Math.atan2(Math.sin(giant - heading), Math.cos(giant - heading)));
      expect(beside).toBeGreaterThan(0.05);
      expect(beside).toBeLessThan(0.36);
    }
  });

  it('has the sea in its view where one place is as good as another', () => {
    for (const side of [-1, 1]) {
      const bay = (x: number) => ({ y: 0, firm: side * x < 190, wet: side * x > 210 });
      const { x, z, heading } = chooseLookout(TOWN, 0, null, bay, null, 0.6)!;
      // At the edge of the picture, the eye still meets the water in front of the horizon.
      const seen = [-0.45, 0.45].some((aside) => {
        const far = (side * 210 - x) / Math.sin(heading + aside);
        return far > 0 && far < 600;
      });
      expect(seen).toBe(true);
      expect(z).toBeGreaterThan(20);
    }
    // The giant still counts for more.
    const west = (x: number) => ({ y: 0, firm: x > -190, wet: x < -210 });
    const giant = Math.PI - 0.5;
    const { heading } = chooseLookout(TOWN, 0, null, west, giant, 0.6)!;
    expect(Math.abs(giant - heading)).toBeLessThan(0.36);
  });

  it('carries the eyes at the height of a person, however large the heap is', () => {
    const lookout = chooseLookout(TOWN, 0, null, () => ({ y: 3, firm: true }))!;
    let before = 0;
    for (const scale of [0, 0.1, 0.4, 0.8, 1.2, 1.8]) {
      const [x, y, z] = standOn(lookout, scale, () => 3).eye;
      expect(y - lookout.y).toBeGreaterThan(before);
      before = y - lookout.y;
      if (scale < 0.1) continue;
      // The ground in front of the feet is hardly higher than the feet, and still there.
      const ahead = placeOnHeap(lookout, scale, 0, Math.min(4, 6 * scale), () => 3);
      expect(Math.hypot(x - ahead.x, z - ahead.z)).toBeLessThan(12);
      expect(y - ahead.y).toBeGreaterThan(1.5);
      expect(y - ahead.y).toBeLessThan(2.1);
    }
  });

  it('grows with the town and never jumps', () => {
    const planet = findPreset('mars')!;
    const { state } = runColony(createExperiment(planet, 791, {}, 30));
    const growth = heapGrowth(state, () => 90);
    let before = growth(0);
    for (let day = 10; day <= 30 * DAYS_PER_YEAR; day += 10) {
      const now = growth(day);
      expect(now).toBeGreaterThanOrEqual(before);
      if (day > 400) expect(now - before).toBeLessThan(0.02);
      before = now;
    }
    expect(before).toBeGreaterThan(0.4);
    expect(before).toBeLessThan(2.5);
  });
});
