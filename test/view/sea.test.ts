import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { LIQUID_METHANE, SEA_WATER } from '../../src/core/planet/waves.ts';
import {
  CHOP_SIZE,
  buildChop,
  deviationOf,
  icePush,
  iceReach,
  openDepth,
  phaseAt,
  seaScale,
  seaState,
  swellAt,
  type SeaCauses,
} from '../../src/view/sea.ts';
import { createLook } from '../../src/view/look.ts';
import { ICE_LOOK } from '../../src/view/shaders/ice.ts';
import { SWELL, WATER } from '../../src/view/shaders/sea.ts';
import type { Lay } from '../../src/view/shore.ts';
import { Water } from '../../src/view/water.ts';

const CAUSES: SeaCauses = {
  wind: 9,
  gravity: 8,
  airDensity: 1.2,
  liquid: SEA_WATER,
  fetchMeters: 1_000_000,
  stormDepth: 4,
  heading: 0.6,
  mirror: 0.02,
  swallow: [0.5, 0.2, 0.2],
};
const SCALE = seaScale(CAUSES);
/** A map of nothing, for a place far out at sea. */
const OPEN: Lay = {
  values: new Float32Array(4),
  size: 1,
  half: 0,
  beach: 0.06,
  plane: [0, 0],
  beyond: [0, 0],
};

/** Runs the shader's own sum over the waves, word for word, with the numbers that it gets. */
function shaderHeight(waves: Float32Array, x: number, z: number): number {
  const line = /height \+= (.*) \* smoothstep/.exec(SWELL)?.[1];
  expect(line).toBe('w.z * (cos(angle) + 0.5 * w.z * number * cos(2.0 * angle))');
  expect(SWELL).toContain('float angle = dot(w.xy, at) + w.w;');
  let height = 0;
  for (let i = 0; i < waves.length; i += 4) {
    const [kx, kz, tall, turn] = waves.subarray(i, i + 4) as unknown as number[];
    const angle = kx! * x + kz! * z + turn!;
    const number = Math.hypot(kx!, kz!);
    height += tall! * (Math.cos(angle) + 0.5 * tall! * number * Math.cos(2 * angle));
  }
  return height;
}

describe('the long waves', () => {
  it('has slopes that are the derivative of its height', () => {
    const state = seaState(CAUSES, SCALE, 2);
    const step = 1e-3;
    for (const [x, z, t] of [
      [0, 0, 0],
      [130, -70, 12.5],
      [-400, 333, 4000],
    ] as const) {
      const at = swellAt(state, x, z, t, 0.7);
      const east = swellAt(state, x + step, z, t, 0.7).height;
      const west = swellAt(state, x - step, z, t, 0.7).height;
      const south = swellAt(state, x, z + step, t, 0.7).height;
      const north = swellAt(state, x, z - step, t, 0.7).height;
      expect(at.slopeX).toBeCloseTo((east - west) / (2 * step), 5);
      expect(at.slopeZ).toBeCloseTo((south - north) / (2 * step), 5);
    }
  });

  it('gives a raft the same height that the shader draws', () => {
    const water = new Water(CAUSES, OPEN, 40_000, 0, { ratio: 0.01, least: 2 });
    water.setStorm(3);
    water.setTime(1234.5);
    for (const [x, z] of [
      [0, 0],
      [57, -31],
      [-820, 640],
    ] as const)
      expect(water.ride(x, z).height).toBeCloseTo(shaderHeight(water.uniforms.uWave, x, z), 3);
  });

  it('holds most of the height that the wind gives to the sea', () => {
    for (const storm of [0, 4]) {
      const { swell, heightMeters } = seaState(CAUSES, SCALE, storm);
      const energy = swell.reduce((sum, { amplitude }) => sum + amplitude ** 2 / 2, 0);
      const height = 4 * Math.sqrt(energy);
      expect(height).toBeLessThanOrEqual(heightMeters * 1.001);
      expect(height).toBeGreaterThan(heightMeters * 0.85);
    }
  });

  it('rises in a storm without any jump of the waves', () => {
    const calm = seaState(CAUSES, SCALE, 0);
    const storm = seaState(CAUSES, SCALE, 4);
    expect(storm.heightMeters).toBeGreaterThan(calm.heightMeters * 2);
    expect(storm.whitecaps).toBeGreaterThan(calm.whitecaps * 4);
    storm.swell.forEach((wave, i) => {
      expect(phaseAt(wave, 777)).toBe(phaseAt(calm.swell[i]!, 777));
      expect(wave.x).toBe(calm.swell[i]!.x);
    });
  });

  it('dies out at the shore, and does not move under ice', () => {
    const state = seaState(CAUSES, SCALE, 4);
    expect(swellAt(state, 10, 10, 3, 0).height).toBe(0);
    expect(openDepth(state.heightMeters)).toBeGreaterThan(1);
    const frozen = new Water(CAUSES, OPEN, 40_000, 1, { ratio: 0.01, least: 2 });
    expect(Math.abs(frozen.ride(10, 20).height)).toBe(0);
  });

  it('stays finite for a sea of methane in still air', () => {
    const lake = {
      ...CAUSES,
      liquid: LIQUID_METHANE,
      wind: 0.1,
      gravity: 1.4,
      fetchMeters: 3000,
      stormDepth: 0,
    };
    const state = seaState(lake, seaScale(lake), 0);
    expect(state.whitecaps).toBe(0);
    for (const { x, z, amplitude, frequency } of state.swell)
      expect([x, z, amplitude, frequency].every(Number.isFinite)).toBe(true);
    expect(Number.isFinite(deviationOf(state.whitecaps))).toBe(true);
  });
});

describe('the short waves', () => {
  const levels = buildChop();

  it('repeat without a seam and take less than a megabyte', () => {
    const texels = levels.reduce((sum, { size }) => sum + size * size, 0);
    expect(levels[0]!.size).toBe(CHOP_SIZE);
    expect(texels * 8).toBeLessThan(1_000_000);
    // A step across the seam is no larger than the largest step elsewhere.
    const { data, size } = levels[0]!;
    const step = (y: number, x: number): number =>
      Math.abs(data[(y * size + ((x + 1) % size)) * 4]! - data[(y * size + x) * 4]!);
    let inside = 0;
    let seam = 0;
    for (let y = 0; y < size; y += 1) {
      seam = Math.max(seam, step(y, size - 1));
      for (let x = 0; x < size - 1; x += 1) inside = Math.max(inside, step(y, x));
    }
    expect(seam).toBeLessThanOrEqual(inside);
  });

  it('keep the steepness of what they average away', () => {
    for (const { data } of levels) {
      let sum = 0;
      for (let at = 3; at < data.length; at += 4) sum += data[at]!;
      expect(sum / (data.length / 4)).toBeCloseTo(1, 1);
    }
    expect(WATER).toContain('chop.w - dot(chop.xy, chop.xy)');
  });
});

describe('a frozen sea', () => {
  it('is pushed ashore by wind and by nothing else', () => {
    // Generated planet 104 has a frozen sea and no air. On 22, a wind of 8 m/s blows.
    const [still, windy] = [104, 22].map((seed) => derivePlanet(generatePlanet(seed).parameters));
    expect(still!.site.windMetersPerSecond).toBe(0);
    expect(iceReach(still!)).toBeLessThan(0.6);
    expect(iceReach(windy!)).toBeGreaterThan(iceReach(still!) + 0.4);
    const { sea } = createLook(generatePlanet(22), windy!);
    expect(sea.iceReach).toBe(iceReach(windy!));
  });

  it('gets one push from the wind, for its heaps, its cracks, and its drifts', () => {
    const step = { ratio: 0.01, least: 2 };
    const uniformsAt = (wind: number, airless = 0) => {
      const causes = { ...CAUSES, wind };
      return new Water(causes, OPEN, 40_000, 1, step, step, airless).uniforms;
    };
    let before = -1;
    for (const wind of [0, 2, 4, 6, 9]) {
      const { uIce, uSheet } = uniformsAt(wind);
      expect(uSheet[0]).toBeCloseTo(icePush({ ...CAUSES, wind }), 6);
      expect(uIce[1]).toBeGreaterThan(before);
      before = uIce[1]!;
    }
    // Without air, the sheet still grows and shrinks between noon and night, and lifts its rim.
    expect(uniformsAt(0, 1).uIce[1]).toBeGreaterThan(uniformsAt(0).uIce[1]!);
    // Without a push, a drift is not longer along the wind than across it.
    expect(ICE_LOOK).toContain('mix(vec2(34.0, 7.0), vec2(90.0, 17.0), uSheet.x)');
  });
});
