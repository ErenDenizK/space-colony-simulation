/** A worker whose script did not load is not asked again. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Jobs } from '../../src/app/jobs.ts';
import type { Question } from '../../src/core/colony/questions.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

/** Whether the script of a worker can be fetched just now. */
let isOnline = true;

/** A worker as browsers make them: one whose script did not load says so once, and is deaf from then on. */
class FakeWorker {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  private isOver = false;
  private readonly loads = isOnline;
  constructor() {
    if (!this.loads) setTimeout(() => !this.isOver && this.onerror?.({ message: '' }), 5);
  }
  postMessage(): void {
    if (this.loads)
      setTimeout(
        () => !this.isOver && this.onmessage?.({ data: { kind: 'run', state: {}, report: {} } }),
        5,
      );
  }
  terminate(): void {
    this.isOver = true;
  }
}

const experiment = createExperiment(findPreset('mars'), 4, {}, 30);
const wait = (ms: number): Promise<string> =>
  new Promise((done) => setTimeout(() => done('never answered'), ms));

beforeEach(() => vi.stubGlobal('Worker', FakeWorker));
afterEach(() => {
  vi.unstubAllGlobals();
  isOnline = true;
});

describe('a worker whose script did not load', () => {
  it('is replaced for the next question, after it has failed one', async () => {
    isOnline = false;
    const jobs = new Jobs();
    await expect(jobs.run(experiment)).rejects.toThrow('The worker did not start.');
    isOnline = true;
    expect(await Promise.race([jobs.run(experiment), wait(500)])).not.toBe('never answered');
  });

  it('is replaced as well if it failed before anybody asked', async () => {
    isOnline = false;
    const jobs = new Jobs();
    await wait(30);
    isOnline = true;
    expect(await Promise.race([jobs.run(experiment), wait(500)])).not.toBe('never answered');
  });
});

it('says that the other lucks will never come, where their workers do not start', async () => {
  isOnline = false;
  const [tell, fail] = [vi.fn(), vi.fn()];
  const question = { day: 30, luckDay: 30 } as Question;
  new Jobs().tryLucks([experiment, experiment], question, 20, tell, fail);
  await wait(30);
  expect(tell).not.toHaveBeenCalled();
  expect(fail).toHaveBeenCalled();
});
