import { expect, it } from 'vitest';
import { summarize } from '../../src/app/story.ts';
import type { Report } from '../../src/core/colony/report.ts';

it('names the year of the greatest number as the timeline counts years', () => {
  const report = { outcome: 'died-out', peakYear: 31.9, peakPopulation: 140, losses: [] };
  expect(summarize(report as unknown as Report)).toContain(
    'At its height, in year 31, 140 people lived there.',
  );
});
