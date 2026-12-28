import { readFile } from 'node:fs/promises';
import manifest from 'virtual:objects';
import { expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { allArrived, setReader } from '../../src/view/objects/library.ts';
import type { Settling } from '../../src/view/settling.ts';
import { ShownColony } from '../../src/view/shown.ts';
import type { Town } from '../../src/view/town.ts';
import { makeObjects } from '../../tools/objects/make.ts';
import { placeOn } from './living.ts';

it('settles the ground against things whose outline came only at the second try', async () => {
  const { files } = await makeObjects();
  const outlines = new Set(
    Object.values(manifest).flatMap(({ outline }) => outline.contact?.file ?? []),
  );
  let isDown = true;
  setReader(async (file) => {
    if (isDown && outlines.has(file)) throw new Error('no net');
    return Uint8Array.from(await readFile(files.get(file)!)).buffer;
  });
  const planet = findPreset('mars');
  const { state } = runColony(createExperiment(planet, 924, {}, 32));
  let told: Settling | null = null;
  const town = new Proxy(
    {},
    {
      get: (_, key) =>
        key === 'flotilla'
          ? null
          : key === 'setSettling'
            ? (settling: Settling) => (told = settling)
            : () => null,
    },
  ) as Town;
  const colony = new ShownColony(placeOn(planet), town, state);
  colony.moveTo(30 * 365, 0.4);
  colony.appear(false, {
    ...{ walked: 0, seen: false, exact: true, playing: false, calm: false },
  });
  const touching = (): number => told!.touching.length;
  const without = touching();
  await allArrived();
  colony.refine();
  expect(touching()).toBe(without);
  isDown = false;
  // The town rests. Only `refine` comes with each picture, and nothing is built.
  await expect
    .poll(
      () => {
        colony.refine();
        return told!.vague.length;
      },
      { timeout: 20_000, interval: 100 },
    )
    .toBe(0);
  expect(touching()).toBeGreaterThan(10 * without);
}, 200_000);
