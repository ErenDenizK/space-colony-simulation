import { readFileSync, rmSync } from 'node:fs';
interface Event { name: string; ph: string; ts: number; dur?: number; pid: number; tid: number; cat: string; args?: Record<string, unknown> }
/** Says what the graphics process did: the sums, and what lies in each piece of work above 60 ms. */
export function tellTrace(path: string, step: string): void {
  const text = readFileSync(path, 'utf8');
  const { traceEvents: all } = JSON.parse(text) as { traceEvents: Event[] };
  rmSync(path);
  const names = new Map<number, string>();
  const threads = new Map<string, string>();
  for (const one of all) {
    if (one.name === 'process_name') names.set(one.pid, String(one.args?.name));
    if (one.name === 'thread_name') threads.set(`${one.pid} ${one.tid}`, String(one.args?.name));
  }
  const done: Event[] = [];
  const open = new Map<string, Event[]>();
  for (const one of all.sort((a, b) => a.ts - b.ts)) {
    if (names.get(one.pid) !== 'GPU Process') continue;
    const key = `${one.pid} ${one.tid}`;
    if (one.ph === 'X') done.push(one);
    if (one.ph === 'B') open.set(key, [...(open.get(key) ?? []), one]);
    if (one.ph === 'E') {
      const begun = open.get(key)?.pop();
      if (begun) done.push({ ...begun, dur: one.ts - begun.ts });
    }
  }
  const first = Math.min(...done.slice(0, 1).map(({ ts }) => ts), Infinity);
  let last = 0;
  for (const { ts, dur = 0 } of done) last = Math.max(last, ts + dur);
  console.log(`\nTRACE ${step}: ${all.length} events, ${((last - first) / 1e6).toFixed(1)} s`);
  const sums = new Map<string, { n: number; ms: number; most: number }>();
  for (const { name, dur = 0, pid, tid } of done) {
    const key = `${threads.get(`${pid} ${tid}`)} / ${name}`;
    const sum = sums.get(key) ?? { n: 0, ms: 0, most: 0 };
    sums.set(key, { n: sum.n + 1, ms: sum.ms + dur / 1000, most: Math.max(sum.most, dur / 1000) });
  }
  for (const [key, { n, ms, most }] of [...sums].sort((a, b) => b[1].ms - a[1].ms).slice(0, 45))
    console.log(`TRACE   ${ms.toFixed(0)} ms in ${n}, at most ${most.toFixed(1)}: ${key}`);
  const long = done.filter(({ name, dur = 0 }) => dur > 70_000 && !/Graphics.Pipeline|ScheduleOverlays|SchedulED|RunTask|::Dawn|SwapBuffers/.test(name)).sort((a, b) => a.ts - b.ts).slice(0, 60);
  for (const { name, ts, dur = 0, pid, tid, args } of long)
    console.log(`TRACE   long at ${((ts - first) / 1000).toFixed(0)}: ${(dur / 1000).toFixed(0)} ms ${threads.get(`${pid} ${tid}`)} / ${name} ${JSON.stringify(args ?? {}).slice(0, 160)}`);
  const swaps = done.filter(({ name }) => name === 'SkiaOutputSurfaceImplOnGpu::SwapBuffers').sort((a, b) => a.ts - b.ts);
  const said = (one: Event): string => `${((one.ts - first) / 1000).toFixed(0)}+${((one.dur ?? 0) / 1000).toFixed(0)} ${threads.get(`${one.pid} ${one.tid}`)}/${one.name} ${JSON.stringify(one.args ?? {}).slice(0, 120)}`;
  for (let i = 1; i < swaps.length; i += 1) {
    const [from, to] = [swaps[i - 1]!.ts, swaps[i]!.ts];
    if (to - from < 170_000) continue;
    console.log(`TRACE   no picture from ${((from - first) / 1000).toFixed(0)} for ${((to - from) / 1000).toFixed(0)} ms`);
    const inside = done.filter((one) => one.ts + (one.dur ?? 0) > from && one.ts < to);
    for (const one of inside.filter(({ dur = 0 }) => dur > 12_000).sort((a, b) => a.ts - b.ts).slice(0, 40)) console.log(`TRACE       ${said(one)}`);
    const sums = new Map<string, number>();
    for (const { name, dur = 0 } of inside) sums.set(name, (sums.get(name) ?? 0) + dur / 1000);
    console.log(`TRACE       sums ${[...sums].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${v.toFixed(0)} ${k}`).join(', ')}`);
  }
}
