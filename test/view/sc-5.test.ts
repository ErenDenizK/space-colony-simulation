import { readFileSync } from 'node:fs';
import { it } from 'vitest';
import { World } from './doubt-probe.ts';
it('scout', { timeout: 6000000 }, () => {
  const jobs = JSON.parse(readFileSync('test/view/sc-jobs.json', 'utf8')) as string[];
  const job = jobs[5]; if (!job) return;
  const [r, from, secs] = job.split(':').map(Number);
  const w = new World(r!, from!); let n = 0; const out: string[] = []; const seen = new Map<string, number>(); let close = 0; let hour = 0;
  w.run(secs!, () => { n += 1; const c: any = w.living.colony; hour = c.hour ?? 0;
    const near = w.living.people.filter((p) => Math.hypot(p.x + 53.5, p.z + 5) < 14); close += near.length;
    for (const j of w.works.jobs.values()) { const t = `${j.held ? 'PANEL' : ''}${[...new Set(j.loads.map((l: any) => l.kind))].join('+')}`; if (t) seen.set(t, (seen.get(t) ?? 0) + 1); }
    for (const m of w.living.told.moving as any[]) if (m.kind === 'cloth-act' || m.kind === 'porch' && m.built < 1) seen.set(m.kind, (seen.get(m.kind) ?? 0) + 1);
    if (n % 120 === 0) { out.push(`${n / 12} d${w.living.day.toFixed(3)} h${(hour * 24).toFixed(1)} near ${(close / 120).toFixed(1)} ${[...seen].map(([k, v]) => `${k}:${Math.round(v / 12)}`).join(' ')}`); seen.clear(); close = 0; } });
  process.stdout.write(`\n== ${job}\n${out.join('\n')}\n`);
});
