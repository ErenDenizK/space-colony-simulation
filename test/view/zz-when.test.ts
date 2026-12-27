import { readFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { FOUNDING_REHEARSAL, SharedLife, sharedExperiment, withWorkUnderWay } from '../../src/core/shared.ts';
import type { Survey } from '../../src/view/survey/survey.ts';
import { Living, placeOn } from './living.ts';
it('when', { timeout: 200_000 }, () => {
  const survey = JSON.parse(readFileSync('shared/founding-trial.json', 'utf8')) as Survey;
  const life = new SharedLife(FOUNDING_REHEARSAL);
  const place = { ...placeOn(sharedExperiment(FOUNDING_REHEARSAL).planet), survey };
  const out: string[] = [];
  for (const [day, seconds] of [[8.2, 420], [9.25, 380], [15.35, 420], [29.6, 420], [54.45, 380], [59.98, 460]] as const) {
    const living = new Living(place, structuredClone(withWorkUnderWay(life.on(Math.floor(day)))), day, 7 / 3600);
    living.colony.near = { x: -53.5, z: -5 };
    let last = '';
    for (let t = 0; t < seconds; t += 1) {
      living.watch(1);
      if (living.isOld) living.grow(structuredClone(withWorkUnderWay(life.on(60))));
      const now = living.told.moving.filter((p) => ['scaffold-act', 'cloth-act', 'porch', 'loose-piece'].includes(p.kind)).map((p) => p.kind + (p.kind === 'porch' ? ((p.built ?? 1) < 1 ? '*' : '') : p.kind === 'loose-piece' ? '' : '*')).join(' ') + ' in:' + living.people.filter((p) => p.errand?.kind === 'move in').length;
      if (now !== last) out.push(`${day} t${t + 1} day ${living.day.toFixed(2)} h${(living.clock * 24).toFixed(1)} ${now}`);
      last = now;
    }
  }
  writeFileSync('/tmp/claude-0/s/271196344001/scratchpad/one-house/when.txt', out.join('\n'));
});
