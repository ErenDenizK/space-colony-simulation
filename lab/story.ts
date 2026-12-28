/** Plain dump of a town's log, for the maker and not for a visitor. node story.ts sky seed [minWeight] [crew] [luck] */
import { runTown } from './town.ts'; import { madeSky, realSky } from './sky.ts'; import { MATTERS, TRADES } from './matters.ts';
const [k, s, w, crew, luck] = [process.argv[2]!, Number(process.argv[3]), Number(process.argv[4] ?? 1), Number(process.argv[5] ?? process.argv[3]), Number(process.argv[6] ?? process.argv[3])];
const r = runTown({ sky: ['mild', 'hard', 'thin'].includes(k) ? madeSky(k, s) : realSky(k, s), crew, luck });
const N = (l: number[]) => l.map(r.names).join(', ');
for (const e of r.log) { if (e.weight < w) continue; const mt = MATTERS[e.kind]; const c = e.cause.map((x) => r.log[x]!.kind + '@' + (r.log[x]!.m / 12).toFixed(1)).join('+');
  console.log((e.m / 12).toFixed(1).padStart(5), e.kind.padEnd(13), mt && e.a !== undefined ? mt.answers[e.a]!.id + ' ' + (e.first?.join(':') ?? '') + (e.final ? '>' + e.final.join(':') : '') + ' ' + e.form + (e.x?.custom ? ' custom' : '') + ' hands ' + (e.hands ?? 1).toFixed(2) : '', e.who.length ? '| ' + N(e.who.slice(0, 5)) : '', e.by.length ? '| by ' + N(e.by) : '', e.n !== undefined ? 'n' + e.n : '', e.x?.why ?? '', e.x?.how ?? '', e.x?.saved ? 'all saved' : '', c ? '<- ' + c : ''); }
console.log(r.popAt.join('/'), 'falls', r.falls, 'failed', r.failed, r.forms);
