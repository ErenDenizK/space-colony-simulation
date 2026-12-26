/**
 * Whether the pictures of a grown town stay cheap enough for a laptop. If one does not, run
 * `npm run cost -- <view>` to see what in it costs so much.
 */

import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { LAPTOP, overBudget } from '../../tools/cost/budget.ts';
import { totalOf } from '../../tools/cost/shares.ts';
import { measureViews, type Job, type Measured } from '../../tools/cost/views.ts';
import { makeObjects } from '../../tools/objects/make.ts';

/** The same views as in `npm run cost`. */
const jobs = (JSON.parse(readFileSync('tools/measure.json', 'utf8')) as Job[]).map(
  ({ load, shots }) => ({ load: { ...load, quality: LAPTOP.quality }, shots }),
);
const names = jobs.flatMap(({ shots }) => shots.map(({ name }) => name));

describe('a picture of a town that goes on living', () => {
  let found: Measured[] = [];
  beforeAll(async () => {
    const { files } = await makeObjects();
    found = await measureViews(jobs, files, LAPTOP, { times: false, passing: false });
  }, 900_000);

  it.each(names)('%s stays within the budget', (name) => {
    const { living } = found.find((one) => one.name === name)!;
    expect(overBudget(totalOf(living))).toBeNull();
    // A scene that has lost its town would be cheap as well.
    expect(totalOf(living).triangles).toBeGreaterThan(300_000);
  });
});
