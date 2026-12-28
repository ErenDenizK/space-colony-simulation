import { it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { World } from './doubt-probe.ts';
it('carts', { timeout: 6000000 }, () => {
  const [r, from, secs, a, b] = process.env.JOB!.split(':').map(Number);
  const w = new World(r!, from!); let n = 0;
  w.run(secs!, () => { n += 1; const t = n / 12; if (t < a! || t > b!) return;
    const c = w.works.carts.all.filter((c: any) => c.puller !== null).map((c: any) => { const p: any = w.living.people.find((p) => p.person === c.puller); return `${c.kind} ${c.x.toFixed(2)},${c.z.toFixed(2)} h${c.heading.toFixed(2)} by ${c.puller} ${p?.x.toFixed(2)},${p?.z.toFixed(2)} ${p?.errand?.kind} there ${p?.there}`; });
    const m = w.living.told.moving.filter((m: any) => m.kind === process.env.KIND).map((m: any) => `${m.x.toFixed(2)},${m.z.toFixed(2)}`);
    appendFileSync(process.env.OUT!, `${t.toFixed(2)} d${w.living.day.toFixed(4)} ${c.join(' | ')} ${m.join(' ')}\n`); });
});
