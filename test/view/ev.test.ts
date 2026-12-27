import { it } from 'vitest';
import { appendFileSync } from 'node:fs';
import { World } from './doubt-probe.ts';
it('events', { timeout: 6000000 }, () => {
  for (const one of process.env.JOB!.split(' ')) {
  const [r, from, secs, plot] = one.split(':').map(Number);
  const w = new World(r!, from!); let last = ''; let n = 0;
  const out = (t: string): void => appendFileSync(process.env.OUT!, t + '\n');
  out(`== ${one}`);
  w.run(secs!, () => { n += 1; const s: any = w.works.sites.get(plot!); if (!s) { if (last !== 'gone') out(`${(n/12).toFixed(1)} gone`); last = 'gone'; return; }
    const sh = w.works.shown(plot);
    const doing = [...s.doing.values()].map((d: any) => { const b: any = w.living.people.find((p) => p.person === d.by || p.person === d.person); return `${d.act.kind}${d.act.index ?? ''}:${d.share === null ? '-' : 'x'}${d.sticks.filter((k: any) => k.isUp).length}/${d.sticks.length}`; });
    const own = [...w.works.jobs.values()].filter((j: any) => j.plot === plot).map((j: any) => { const p: any = w.living.people.find((p) => p.person === j.person); return `${j.person}${j.held ? 'H' : ''}${j.loads.length ? '[' + j.loads.map((l: any) => l.kind.replace('scaffold-stick', 'st').replace('fork-part', 'f')).join() + ']' : ''}`; });
    const key = `over ${s.over} due ${w.works.due(s)} doing ${[...s.doing.keys()]} ${doing.join(' ')} shown ${sh.scaffold.toFixed(3)}/${sh.cover.toFixed(3)} pile ${s.set - s.taken} jobs ${own.join(' ')}`;
    if (key !== last) out(`${(n / 12).toFixed(1)} d${w.living.day.toFixed(4)} done ${s.done.toFixed(3)} ${key}`); last = key; });
  out(w.report());
  }
});
