import { readFileSync } from 'node:fs';
import { it } from 'vitest';
import { FOUNDING_REHEARSAL, SharedLife, sharedExperiment, withWorkUnderWay } from '../../src/core/shared.ts';
import type { Survey } from '../../src/view/survey/survey.ts';
import { Living, placeOn } from './living.ts';

it('goes', { timeout: 200_000 }, () => {
  const survey = JSON.parse(readFileSync('shared/founding-trial.json', 'utf8')) as Survey;
  const life = new SharedLife(FOUNDING_REHEARSAL);
  const place = { ...placeOn(sharedExperiment(FOUNDING_REHEARSAL).planet), survey };
  for (const day of [2.35, 7, 24, 53.4]) {
    const state = structuredClone(withWorkUnderWay(life.on(10 * Math.floor(day / 10))));
    const living = new Living(place, state, day, 1 / 514);
    living.colony.near = { x: -53.5, z: -5 };
    const works = (living.colony as any).works;
    let last = '';
    living.watch(0.1);
    const one = works.sites.get(5);
    if (one) console.log(JSON.stringify(one.counts), JSON.stringify(one.frame).slice(0, 300), one.acts.map((a: any) => `${a.kind[0]}${a.order}:${a.seconds.toFixed(0)}`).join(' '));
    for (let t = 0; t < 700; t += 1) {
      living.watch(1);
      const site = works.sites.get(5);
      const jobs = [...works.jobs.values()].map((j: any) => `${j.person}:${j.next.length}${j.step?.task?.hands ?? '-'}${j.held ? 'H' : ''}`).join(' ');
      const now = site ? `done ${site.done.toFixed(3)} over ${site.over}/${site.acts.length} due ${works.due(site)} pile ${works.pile(5)} told ${site.told} brought ${site.brought} yard ${works.inYard} | ${jobs}` : 'none';
      if (now.replace(/done \S+/, '') !== last) { if (t % 1 === 0) console.log(day, t, living.clock.toFixed(2), now); last = now.replace(/done \S+/, ''); }
    }
  }
});
