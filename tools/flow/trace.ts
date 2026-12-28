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
}
