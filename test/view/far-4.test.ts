import { readFileSync } from 'node:fs';
import { it } from 'vitest';
import { World } from './doubt-probe.ts';
it('live', { timeout: 6000000 }, () => {
  const jobs = JSON.parse(readFileSync('test/view/far-jobs.json', 'utf8')) as string[];
  const job = jobs[4]; if (!job) return;
  const [r, from, secs] = job.split(':').map(Number);
  const w = new World(r!, from!); w.run(secs!);
  process.stdout.write(`\n== rehearsal ${r} from ${from} for ${secs}s to ${w.living.day.toFixed(2)}\n${w.report()}\n`);
});
