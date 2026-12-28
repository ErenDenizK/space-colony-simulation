import { readFileSync } from 'node:fs';
import { it } from 'vitest';
import { World } from './doubt-probe.ts';
it('scout', { timeout: 6000000 }, () => {
  const jobs = JSON.parse(readFileSync('test/view/sc-jobs.json', 'utf8')) as string[];
  const job = jobs[4]; if (!job) return;
  const [r, from, secs] = job.split(':').map(Number);
  const w = new World(r!, from!); let n = 0; const out: string[] = [];
  const c: any = w.living.colony;
  w.run(secs!, () => { n += 1; if (n % 24) return;
    const l = (w.living.told.moving as any[]).filter((m) => ['loose-piece', 'bundle', 'dolly', 'cart'].includes(m.kind) && Math.hypot(m.x + 53.5, m.z + 5) < 14).map((m) => `${m.kind}${(m.x + 53.5).toFixed(0)},${(m.z + 5).toFixed(0)}`);
    if (l.length) out.push(`${n / 12} star ${(c.sun ?? c.light ?? '')} ${l.join(' ')}`); });
  process.stdout.write(`\n== ${job}\n${out.join('\n')}\n`);
});
