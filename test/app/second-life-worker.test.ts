import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import type { Order, Reply } from '../../src/app/second-life-worker.ts';
import { Past } from '../../src/core/colony/second-lives.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const scope = {
  onmessage: null as ((event: { data: Order }) => void) | null,
  postMessage: vi.fn<(reply: Reply) => void>(),
};
beforeAll(async () => {
  vi.stubGlobal('self', scope);
  await import('../../src/app/second-life-worker.ts');
});
afterAll(() => void vi.unstubAllGlobals());

it('lives what it is asked for, and says when it cannot', () => {
  const experiment = createExperiment(findPreset('mars'), 1);
  const errand = { day: 900, goal: 2000, luck: 1, without: null, landing: null };
  scope.onmessage!({ data: { kind: 'errand', errand } });
  expect(scope.postMessage.mock.lastCall![0].kind).toBe('error');
  scope.onmessage!({ data: { kind: 'past', experiment } });
  scope.onmessage!({ data: { kind: 'errand', errand } });
  const life = new Past(experiment).live(errand);
  expect(scope.postMessage).toHaveBeenLastCalledWith({ kind: 'life', errand, life });
});
