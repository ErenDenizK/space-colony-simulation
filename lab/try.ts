import { runTown } from './town.ts'; import { madeSky } from './sky.ts';
const kind = process.argv[2] ?? 'hard';
for (let s = 1; s <= Number(process.argv[3] ?? 3); s += 1) { const t = Date.now(); const r = runTown({ sky: madeSky(kind, s), crew: s, luck: s });
  console.log(kind, s, r.alive ? 'alive' : 'ended ' + Math.round(r.months / 12), 'pop', r.popAt.join('/'), 'falls', r.falls, 'failed', r.failed, 'forms', Object.values(r.forms).map((x) => Math.round(x / 12)).join('/'), 'matters', r.matters, 'under', r.under, 'sent', r.sentences, 'part', r.parted, r.joined, 'apart', r.apart, JSON.stringify(r.losses), JSON.stringify(r.deaths), Date.now() - t, 'ms'); }
