import { afterEach, describe, expect, it, vi } from 'vitest';

/** Loads the shaders as they are with or without the water of decision 0104. */
async function programs(which: 'new' | 'old') {
  vi.resetModules();
  vi.stubEnv('VITE_WATER', which);
  const { PROGRAMS, filled, variantsOf } = await import('../../tools/cost/programs.ts');
  const { preprocessed } = await import('../../tools/cost/shader-text.ts');
  return [...PROGRAMS].flatMap(([name, source]) =>
    variantsOf(source).map((defines) => ({
      name: `${name} ${Object.keys(defines).join(' ')}`,
      text: preprocessed(filled(source), defines),
    })),
  );
}

/** Places for samplers, and for all other uniforms, that a program asks for. */
function asked(text: string): { textures: number; values: number } {
  const all = [
    ...text.matchAll(/^\s*uniform\s+(?:(?:highp|lowp|mediump)\s+)?(\w+)\s+\w+(?:\[(\d+)\])?;/gm),
  ];
  const size = (type: string, count = '1'): number =>
    Number(count) * Number(/^mat(\d)/.exec(type)?.[1] ?? 1);
  const isMap = (type: string): boolean => type.includes('sampler');
  return {
    textures: all.filter(([, type]) => isMap(type!)).length,
    values: all
      .filter(([, type]) => !isMap(type!))
      .reduce((sum, [, type, count]) => sum + size(type!, count), 0),
  };
}

afterEach(() => vi.unstubAllEnvs());

describe('the switch of the new water', () => {
  it('leaves room in every program of a real card, whichever way it stands', async () => {
    for (const which of ['new', 'old'] as const) {
      const all = await programs(which);
      expect(all.length).toBeGreaterThan(40);
      for (const { name, text } of all) {
        const { textures, values } = asked(text);
        expect(textures, `${which} ${name}`).toBeLessThanOrEqual(16);
        expect(values, `${which} ${name}`).toBeLessThanOrEqual(name.includes('VERTEX') ? 256 : 224);
      }
    }
  });

  it('changes something where it is on', async () => {
    const [changed, before] = [await programs('new'), await programs('old')];
    expect(changed.map(({ name }) => name)).toEqual(before.map(({ name }) => name));
    expect(changed.some(({ text }, i) => text !== before[i]!.text)).toBe(true);
  });
});
