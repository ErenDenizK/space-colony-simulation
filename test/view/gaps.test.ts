import { describe, expect, it } from 'vitest';
import { smoothstep } from '../../src/core/math.ts';
import { gapsIn, SINKS } from '../../src/view/clouds.ts';
import { buildNoiseBlock } from '../../src/view/noise.ts';

const cloudOf = (coverage: number) =>
  ({ coverage, base: 1000, top: 1400, fair: 0, opticalDepth: 3, color: [1, 1, 1] }) as const;

describe('the gaps between clouds', () => {
  it('leaves a closed deck closed, and a clear sky clear', () => {
    expect(gapsIn(cloudOf(0.97), true)[0]).toBe(0);
    expect(gapsIn(cloudOf(1), true)[0]).toBe(0);
    expect(gapsIn(cloudOf(0), true)[0]).toBe(0);
    expect(gapsIn(cloudOf(0.5), true)[0]).toBe(1);
  });

  it('keeps the cover that the simulation counts on', () => {
    // The same sum as in `cloudBorder`, over places that have nothing to do with each other.
    const size = 32;
    const block = buildNoiseBlock(size);
    const texels = size ** 3;
    const count = 40_000;
    for (const coverage of [0.2, 0.4, 0.6, 0.85]) {
      const [apart, , grown] = gapsIn(cloudOf(coverage), true);
      let [before, after] = [0, 0];
      for (let i = 0; i < count; i += 1) {
        const at = (way: number, channel: number) =>
          block[(Math.floor(i * way) % texels) * 4 + channel]! / 255;
        const cells = 0.5 * at(7919, 1) + 0.3 * at(104_729, 0) + 0.2 * at(15_485, 3);
        const border = ((i + 0.5) / count - 1 + coverage + 0.06) / 0.46;
        const sinks = Math.max(cells - SINKS.from, 0);
        const torn = border + apart * (grown - SINKS.by * sinks * smoothstep(0, 0.1, sinks));
        before += smoothstep(0, 1, border) / count;
        after += smoothstep(0, 1, torn) / count;
      }
      expect(Math.abs(after - before), `cover ${coverage}`).toBeLessThan(0.05);
    }
  });
});
