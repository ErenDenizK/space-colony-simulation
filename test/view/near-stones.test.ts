import { describe, expect, it } from 'vitest';
import { deriveFooting } from '../../src/core/planet/footing.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { outcropAt } from '../../src/view/cover.ts';
import { NearStones, type NearStone } from '../../src/view/near-stones.ts';
import type { FallenBlock } from '../../src/view/scree.ts';
import type { Placement } from '../../src/view/settlement.ts';

const { parameters } = findPreset('mars');
const blocks: FallenBlock[] = Array.from({ length: 400 }, (_, i) => ({
  x: Math.sin(i * 2.4) * i * 0.8,
  z: Math.cos(i * 2.4) * i * 0.8,
  size: 0.7 + (i % 9),
  variant: i % 6,
  chance: (i % 256) / 255,
  deep: 0.1,
  heading: i,
  roll: 0,
}));

const made = (): NearStones =>
  new NearStones({
    heightAt: (x, z) => 0.1 * x - 0.05 * z,
    aboveSea: () => Infinity,
    footing: deriveFooting(parameters, derivePlanet(parameters)),
    wind: 0.7,
    blocks,
    key: 'test',
  });

const footingReach = deriveFooting(parameters, derivePlanet(parameters)).windReach;
const placeOf = ({ x, z }: NearStone): string => `${x.toFixed(4)} ${z.toFixed(4)}`;
const loose = (stones: readonly NearStone[]): NearStone[] =>
  stones.filter(
    ({ chance, x }) => !blocks.some((block) => block.x === x && block.chance === chance),
  );

describe('stones around the eye', () => {
  it('stay where they are while somebody walks past, and none appears at once', () => {
    const near = made();
    let before = new Map<string, NearStone>();
    let most = 0;
    for (let x = 0; x < 60; x += 1.5) {
      const { stones } = near.around(x, 5, 1.7)!;
      expect(near.around(x + 0.2, 5, 1.7)).toBeNull();
      const now = new Map(loose(stones).map((stone) => [placeOf(stone), stone]));
      for (const place of new Set([...before.keys(), ...now.keys()])) {
        const one = (now.get(place) ?? before.get(place))!;
        const change = Math.abs((now.get(place)?.scale ?? 0) - (before.get(place)?.scale ?? 0));
        const away = Math.hypot(one.x - x, one.z - 5);
        // In radians. A picture of 60 degrees and 1600 pixels shows about 1500 of them per radian.
        if (before.size > 0) most = Math.max(most, change / away);
      }
      before = now;
      expect(now.size).toBeGreaterThan(20);
    }
    expect(most).toBeLessThan(0.012);
  });

  it('take the place of every block that the ground takes away', () => {
    const { x, z, within, stones } = made().around(31, -12, 1.7)!;
    const bodies = new Set(stones.map(({ x, z }) => `${x} ${z}`));
    for (const block of blocks)
      // A corner of a block lies at most this far from its middle, see `scree.ts`.
      if (Math.hypot(block.x - x, block.z - z) - 0.6 * block.size < within)
        expect(bodies.has(`${block.x} ${block.z}`)).toBe(true);
  });

  it('leave houses and ways free, and are not there for an eye high above', () => {
    const near = made();
    const house: Placement = {
      ...{ kind: 'house', variant: 0, structure: 1, x: 8, y: 0, z: 4, heading: 1, scale: 1 },
    } as const;
    const way = {
      from: [-30, 0],
      to: [-27, 0],
      half: 1,
      load: 1,
      loads: 0,
      meets: [0, 0],
    } as const;
    near.avoid([house], [way]);
    const stones = loose(near.around(0, 0, 1.7)!.stones);
    expect(stones.length).toBeGreaterThan(20);
    for (const { x, z } of stones) {
      expect(Math.hypot(x - house.x, z - house.z)).toBeGreaterThan(5);
      expect(x > -30 && x < -27 && Math.abs(z) < 1).toBe(false);
    }
    expect(near.around(0, 0, 200)).toEqual({ x: 0, z: 0, within: 0, stones: [] });
  });

  it('are broken plates beside bare rock, but not where water has filled the gaps', () => {
    const slabsOn = (world: string): number => {
      const { parameters } = findPreset(world);
      const near = new NearStones({
        heightAt: () => 0,
        aboveSea: () => Infinity,
        footing: deriveFooting(parameters, derivePlanet(parameters)),
        ...{ wind: 0.7, blocks: [], key: 'test', outcrop: () => 0 },
      });
      return near.around(0, 0, 1.7)!.stones.filter(({ flat }) => flat !== undefined).length;
    };
    expect(slabsOn('mars')).toBeGreaterThan(100);
    expect(slabsOn('maren')).toBe(0);
    expect(slabsOn('trappist-1e')).toBe(0);
  });

  it('are no plates where snow hides the rock, or where hardly any looks out', () => {
    const footing = deriveFooting(parameters, derivePlanet(parameters));
    const slabsOn = (snow: number, share: number): number =>
      new NearStones({
        heightAt: () => 0,
        aboveSea: () => Infinity,
        footing: { ...footing, snow },
        ...{ wind: 0.7, blocks: [], key: 'test', outcrop: outcropAt([0.1, 0.2, 0.3], share) },
      })
        .around(0, 0, 1.7)!
        .stones.filter(({ flat }) => flat !== undefined).length;
    expect(slabsOn(0, 0.2)).toBeGreaterThan(100);
    expect(slabsOn(1, 0.2)).toBe(0);
    expect(slabsOn(0, 0.004)).toBe(0);
  });

  it('lie singly on open ground only where no sand travels over them', () => {
    const lying = (windReach: number): number => {
      const footing = deriveFooting(parameters, derivePlanet(parameters));
      const near = new NearStones({
        heightAt: () => 0,
        aboveSea: () => Infinity,
        footing: { ...footing, windReach },
        ...{ wind: 0.7, blocks: [], key: 'test' },
      });
      return near.around(0, 0, 1.7)!.stones.length;
    };
    expect(lying(3)).toBeLessThan(0.5 * lying(footingReach));
  });

  it('are found in pieces beforehand, and let go of behind the eye', () => {
    const [near, other] = [made(), made()];
    const pieces = [...near.gather(20, 5)].length;
    expect(pieces).toBeGreaterThan(3);
    expect(near.around(20, 5, 1.7)).toEqual(other.around(20, 5, 1.7));
    const kept = (): number =>
      (near as unknown as { lying: Map<number, unknown>[] }).lying.reduce(
        (sum, { size }) => sum + size,
        0,
      );
    const first = kept();
    for (let x = 0; x < 900; x += 15) near.around(x, 5, 1.7);
    expect(kept()).toBeLessThan(3 * first);
    // Whoever comes back finds the same stones.
    expect(near.around(20, 5, 1.7)).toEqual(made().around(20, 5, 1.7));
  });

  it('stay beside a long way, and do not leave a circle as wide as it is long', () => {
    const near = made();
    const beside = (): number =>
      loose(near.around(0, 0, 1.7)!.stones).filter(
        ({ x, z }) => Math.abs(x) < 20 && Math.abs(z) > 4 && Math.abs(z) < 16,
      ).length;
    const before = beside();
    near.avoid([], [{ from: [-30, 0], to: [30, 0], half: 1, load: 1, loads: 0, meets: [0, 0] }]);
    expect(before).toBeGreaterThan(10);
    expect(beside()).toBeGreaterThan(0.8 * before);
    for (const { x, z, scale } of loose(near.around(1.5, 0, 1.7)!.stones))
      if (Math.abs(x) < 30) expect(Math.abs(z)).toBeGreaterThan(1 + 0.4 * scale);
  });

  it('go from a building site bit by bit before anybody digs there', () => {
    const near = made();
    const house: Placement = {
      ...{ kind: 'house', variant: 0, structure: 1, x: 8, y: 0, z: 4, heading: 1, scale: 1 },
    } as const;
    near.avoid([house], [], [], { placement: () => 1000, way: () => 1000 });
    const sizeOn = (day: number): number =>
      loose(near.around(8, 4, 1.7, day)?.stones ?? [])
        .filter(({ x, z }) => Math.hypot(x - 8, z - 4) < 4)
        .reduce((sum, { scale }) => sum + scale, 0);
    const [before, during, after] = [900, 970, 1000].map(sizeOn);
    expect(before).toBeGreaterThan(0);
    expect(during).toBeLessThan(before!);
    expect(during).toBeGreaterThan(0);
    expect(after).toBe(0);
  });

  it('go bit by bit while a house rises that somebody looks at', () => {
    const near = made();
    const house: Placement = {
      ...{ kind: 'house', variant: 0, structure: 1, x: 8, y: 0, z: 4, heading: 1, scale: 1 },
    } as const;
    near.avoid([house], [], [], { placement: (row) => ({ row }), way: () => 0 });
    const sizes: number[] = [];
    for (let risen = 0; risen <= 0.5; risen += 0.01) {
      const seen = near.around(8, 4, 1.7, 5000, () => risen);
      if (!seen) continue;
      const there = seen.stones.filter(({ x, z }) => Math.hypot(x - 8, z - 4) < 4);
      sizes.push(loose(there).reduce((sum, { scale }) => sum + scale, 0));
    }
    expect(sizes.length).toBeGreaterThan(10);
    expect(sizes[0]).toBeGreaterThan(1);
    expect(sizes.at(-1)).toBe(0);
    for (const [i, size] of sizes.slice(1).entries())
      expect(sizes[i]! - size).toBeLessThan(0.15 * sizes[0]!);
  });
});
