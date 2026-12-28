/** The worker answers again and again while it lives more lives, and hears a newer question. */

import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { Request, Response } from '../../src/app/worker.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

type Why = Response & { kind: 'why' };
const answers: Why[] = [];
const scope = {
  postMessage: (answer: Response) => void (answer.kind === 'why' && answers.push(answer)),
  onmessage: null as ((message: { data: Request }) => void) | null,
};

beforeAll(async () => {
  vi.stubGlobal('self', scope);
  await import('../../src/app/worker.ts');
});
afterAll(() => void vi.unstubAllGlobals());

const experiment = createExperiment(findPreset('mars'), 1);
const { log } = runColony(experiment).state;
const hand = { index: 0, of: 1 };
const storm = log.findIndex(({ kind, weight }) => kind === 'storm' && weight === 2);

it('grows an answer, drops it for a newer question, and stops when it is enough', async () => {
  const ask = (data: Request): void => scope.onmessage!({ data });
  ask({ kind: 'why', experiment, event: null, hand });
  await vi.waitUntil(() => answers.length > 1, { timeout: 30_000 });
  const [first, second] = answers;
  expect(second!.findings.lives).toBeGreaterThan(first!.findings.lives);

  ask({ kind: 'why', experiment, event: storm, hand });
  await vi.waitUntil(() => (answers.at(-1)!.cause?.pairs.of ?? 0) > 3, { timeout: 30_000 });
  const about = answers.map(({ event }) => event);
  // From the first answer about the storm on, nothing else is told.
  expect(new Set(about.slice(about.indexOf(storm)))).toEqual(new Set([storm]));

  ask({ kind: 'enough' });
  const { length } = answers;
  await new Promise((resolve) => setTimeout(resolve, 600));
  expect(answers.length - length).toBeLessThan(2);
}, 60_000);
