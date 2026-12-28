import { it } from 'vitest';
import { World } from './doubt-probe.ts';
it('floats', { timeout: 6000000 }, () => {
  const w = new World(0, 13.2);
  const f = (n: number) => n.toFixed(2);
  w.run(610, () => { if (w.living.day < 14.3750 || w.living.day > 14.379) return;
    const y = Math.min(...w.living.people.map((p) => p.y));
    console.log(w.living.day.toFixed(5), [...w.works.jobs.values()].filter((j: any) => j.loads.length || j.inWork.length).map((j: any) => { const p: any = w.living.people.find((p) => p.person === j.person); return `${j.person} ${p && f(p.x)},${p && f(p.z)} step ${j.began === null ? 'walks' : f(w.living.passed - j.began)} ` + [...new Set([...j.loads, ...j.inWork])].map((l: any) => `${l.kind}${l.variant}(${f(l.rod.at[0])},${f(l.rod.at[1] - y)},${f(l.rod.at[2])} way ${l.rod.way.map(f)})`).join(' '); }).join(' | '));
  });
});
