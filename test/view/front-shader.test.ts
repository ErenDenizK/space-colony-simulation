import { describe, expect, it } from 'vitest';
import { smoothstep } from '../../src/core/math.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { armOver, frontOf, turnedBy } from '../../src/core/planet/weather-systems.ts';
import { SHOWER } from '../../src/view/shaders/air.ts';

/** `armOver` as the shaders have it, run as a script. Its few lines mean the same in both languages. */
function armOf(turned: number, wound: number): (ahead: number, away: number) => [number, number] {
  const body = /vec2 armOver\(vec2 low\) \{([^}]*)\}/.exec(SHOWER)![1]!;
  const script = body.replaceAll('float ', 'const ');
  const glsl = {
    vec2: (x: number, y: number) => [x, y],
    log: Math.log,
    max: Math.max,
    pow: Math.pow,
    atan: Math.atan2,
    length: ({ x, y }: { x: number; y: number }) => Math.hypot(x, y),
    mod: (a: number, b: number) => a - b * Math.floor(a / b),
    smoothstep,
    uShower: { x: turned },
    uVeil: { w: wound },
  };
  const run = new Function('low', ...Object.keys(glsl), script) as (
    ...all: unknown[]
  ) => [number, number];
  return (x, y) => run({ x, y }, ...Object.values(glsl));
}

describe('the band of a shower', () => {
  it('has the same shape in the shaders as in the rules', () => {
    for (const { id, parameters } of PRESETS) {
      const front = frontOf(parameters, derivePlanet(parameters));
      for (const part of [-0.6, 0.2, 0.9, 1.6]) {
        const shader = armOf(turnedBy(part), front.wound);
        for (const ahead of [-1.7, -0.6, 0.01, 0.8, 2.1])
          for (const aside of [-1.2, 0.03, 0.7, 1.4, 2.6]) {
            const [passed, angle] = shader(ahead, aside - 1);
            const over = armOver(front, ahead, aside, turnedBy(part));
            expect(passed, `${id} ${part} ${ahead} ${aside}`).toBeCloseTo(over.part, 2);
            expect(angle, `${id} ${part} ${ahead} ${aside}`).toBeCloseTo(over.behind, 2);
          }
      }
    }
  });
});
