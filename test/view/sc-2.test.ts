import { readFileSync } from 'node:fs';
import { it } from 'vitest';
import { World } from './doubt-probe.ts';
it('ends', { timeout: 6000000 }, () => {
  const jobs = JSON.parse(readFileSync('test/view/sc-jobs.json', 'utf8')) as string[];
  const job = jobs[2]; if (!job) return;
  const [r, from, secs] = job.split(':').map(Number);
  const w = new World(r!, from!); const out: string[] = []; const was = new Map<number, number>(); const done = new Map<number, number>();
  w.run(secs!, () => { const c: any = w.living.colony;
    const now = new Map<number, number>(); for (const cover of c.covers) { const p = c.plan.placements[cover.over]; if (p.kind === 'house') now.set(p.plot, cover.scaffold); }
    for (const [plot] of was) if (!now.has(plot)) out.push(`plot ${plot} gone at ${w.living.day.toFixed(4)}`);
    for (const p of c.state.structures) if (p.doneDay && !done.has(p.plot)) { done.set(p.plot, p.doneDay); if (p.doneDay > from!) out.push(`plot ${p.plot} done ${p.doneDay.toFixed(4)} (told ${w.living.day.toFixed(3)})`); }
    was.clear(); for (const [k, v] of now) was.set(k, v); });
  process.stdout.write(`\n== ${job}\n${out.join('\n')}\n`);
});
