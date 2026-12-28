import { it } from 'vitest';
import { World } from './doubt-probe.ts';
import { besideOf } from '../../src/view/routes.ts';
it('blocks', { timeout: 6000000 }, () => {
  const [r, from, plot] = process.env.JOB!.split(':').map(Number);
  const w = new World(r!, from!); w.run(2); const s: any = w.works.sites.get(plot!);
  const f = (n: number) => n.toFixed(2);
  for (const b of (w.works as any).blocks(s, [])) console.log(f(b.x), f(b.z), 'h', f(b.heading), 'w', f(b.width), 'd', f(b.depth), b.isLoose ? 'loose' : '', 'corners', [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, c]) => besideOf(b, (a! * b.width) / 2, (c! * b.depth) / 2).map(f).join()).join(' '));
  console.log('site', s.at.x, s.at.z, s.at.heading, 'way', Array.from(s.way).map((n: any) => f(n)).join(' '));
});
