import { runTown } from '../lab/town.ts'; import { madeSky } from '../lab/sky.ts';
const out: string[] = []; let live = 0; for (let c = 1; c <= 24; c++) { const r = runTown({ sky: madeSky('hard', 10205), crew: c, luck: 1 }); if (r.alive) live++; out.push(`${c}: ${r.alive ? r.pop : 'ended y' + (r.months / 12).toFixed(0)} falls ${r.falls} ${JSON.stringify(r.forms)}`); }
console.log(live, 'of 24 alive'); console.log(out.join('\n'));
for (const c of [1, 2]) { const p: any[] = []; for (let l = 1; l <= 12; l++) { const r = runTown({ sky: madeSky('hard', 10205), crew: c, luck: l }); p.push(r.alive ? r.pop : 'ended'); } console.log('crew', c, 'other lucks', p.join(' ')); }
