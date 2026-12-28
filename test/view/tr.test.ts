import { it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { World } from './doubt-probe.ts';
it('trace', { timeout: 6000000 }, () => {
  const [r, from, secs, who, a, b] = process.env.JOB!.split(':').map(Number);
  const w = new World(r!, from!); let last = -1; let n = 0;
  w.run(secs!, () => { n += 1; const t = n / 12; if (t < a! || t > b! || Math.floor(t * 2) === last) return; last = Math.floor(t * 2);
    const p: any = w.living.people.find((p) => p.person === who); const j: any = w.works.jobs.get(who); if (!p) return;
    const c = w.works.carts.all.find((c: any) => c.puller === who) ?? [...w.works.carts.all].sort((a: any, b: any) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    const walk = (w.living.colony as any).traffic.walks.find((x: any) => x.figures.some((f: any) => f.person === who));
    const key = walk.to.key; const path = key !== (w as any).key ? ' LINE ' + Array.from({ length: walk.line.points.length / 3 }, (_, i) => `${walk.line.points[3 * i].toFixed(1)},${walk.line.points[3 * i + 2].toFixed(1)}`).join(' ') : ''; (w as any).key = key;
    appendFileSync(process.env.OUT!, `${t.toFixed(1)} d${w.living.day.toFixed(4)} ${p.x.toFixed(2)},${p.z.toFixed(2)} h${p.heading.toFixed(2)} aside ${walk.figures[0].aside.toFixed(2)} narrow ${walk.to.narrow?.map((n: number) => n.toFixed(1))} there ${p.there} held ${!!j?.held} loads ${j?.loads.map((l: any) => l.kind)} ${c ? `${c.kind} ${c.x.toFixed(2)},${c.z.toFixed(2)} h${c.heading.toFixed(2)}` : ''}${path}\n`); });
  appendFileSync(process.env.OUT!, w.report());
});
