import { runTown } from './town.ts'; import { madeSky } from './sky.ts';
const c: any = {}; for (const a of process.argv.slice(2)) { const [k, v] = a.split('='); c[k!] = +v!; }
const n: any = {}; const f = [0,0,0,0,0,0], g=[0,0,0,0,0,0]; for (let s = 1; s <= 60; s++) { const r = runTown({ sky: madeSky('mild', s), crew: s, luck: s, months: 2, c }); const e = r.log.find((x) => x.kind === 'who')!; n[r.lastForm] = (n[r.lastForm] ?? 0) + 1; e.first!.forEach((x, i) => f[i] += x); e.final!.forEach((x, i) => g[i] += x); }
console.log(JSON.stringify(c), n, 'first', f.join(' '), 'final', g.join(' '));
