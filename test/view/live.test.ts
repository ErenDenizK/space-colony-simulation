import { it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { World } from './doubt-probe.ts';
it('live', { timeout: 6000000 }, () => {
  for (const job of process.env.JOBS!.split(' ')) {
    const [r, from, secs] = job.split(':').map(Number);
    const t = performance.now();
    const w = new World(r!, from!, process.env.WATCH === '1'); w.run(secs!);
    appendFileSync(process.env.OUT!, `== rehearsal ${r} from ${from} for ${secs}s to ${w.living.day.toFixed(2)} (${((performance.now() - t) / 1000).toFixed(0)} s)\n${w.report()}\n`);
  }
});
