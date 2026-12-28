import { runTown } from '../lab/town.ts'; import { madeSky } from '../lab/sky.ts';
for (const [crew, names] of [[1, ['Galo Tarn', 'Cato Hollis', 'Sena Wold', 'Ines Tarn']], [2, ['Iris Garrow', 'Jun Pike', 'Kavi Rook', 'Udo Vale', 'Cole Winter']]] as [number, string[]][]) {
  const r = runTown({ sky: madeSky('hard', 10205), crew, luck: 1 });
  console.log('== crew', crew, r.popAt.join('/'), r.forms, r.deaths);
  const all = new Map<string, number[]>(); for (let i = 0; i < r.people; i++) { const n = r.names(i); all.set(n, [...(all.get(n) ?? []), i]); }
  for (const n of names) console.log(n, 'ids', all.get(n));
  const ids = new Set(names.flatMap((n) => all.get(n)!));
  for (const e of r.log) if ([...e.who, ...e.by].some((p) => ids.has(p)) || (e.x?.goer !== undefined && ids.has(e.x.goer))) if (e.kind !== 'pair' || true) console.log((e.m / 12).toFixed(1), e.kind, 'a', e.a, 'who', e.who.slice(0, 5).map((p) => p + r.names(p)).join(','), 'by', e.by.slice(0, 3).map((p) => p + r.names(p)).join(','), 'goer', e.x?.goer, e.x?.why ?? '', 'ages', e.x?.ages?.slice(0,4)?.join('/') ?? '', 'cause', e.cause.map((c) => r.log[c]!.kind + '@' + (r.log[c]!.m / 12).toFixed(1)).join('+'));
}
