import { readFileSync, rmSync } from 'node:fs';
interface Event { name: string; ph: string; ts: number; dur?: number; pid: number; tid: number; cat: string; args?: Record<string, unknown> }
export const told: string[] = [];
const say = (words: string): void => void told.push(words);
/** Trial only: what every thread did in each gap that the page has marked. */
export function tellTrace(path: string, step: string, least: number): void {
  const { traceEvents: all } = JSON.parse(readFileSync(path, 'utf8')) as { traceEvents: Event[] };
  rmSync(path);
  const processes = new Map<number, string>();
  const threads = new Map<string, string>();
  for (const one of all) {
    if (one.name === 'process_name') processes.set(one.pid, String(one.args?.name));
    if (one.name === 'thread_name') threads.set(`${one.pid} ${one.tid}`, String(one.args?.name));
  }
  const lanes = new Map<string, Event[]>();
  const open = new Map<string, Event[]>();
  const marks: { at: number; ms: number }[] = [];
  let begun = Infinity;
  for (const one of all.sort((a, b) => a.ts - b.ts)) {
    if (one.ts > 0 && one.ph !== 'M') begun = Math.min(begun, one.ts);
    const gap = /^flow gap ([\d.]+)$/.exec(one.name);
    if (gap) marks.push({ at: one.ts, ms: Number(gap[1]) });
    const key = `${one.pid} ${one.tid}`;
    if (!lanes.has(key)) lanes.set(key, []);
    if (one.ph === 'X') lanes.get(key)!.push(one);
    if (one.ph === 'B') open.set(key, [...(open.get(key) ?? []), one]);
    if (one.ph === 'E') {
      const start = open.get(key)?.pop();
      if (start) lanes.get(key)!.push({ ...start, dur: one.ts - start.ts });
    }
  }
  say(`\nTRACE ${step}: ${all.length} events, ${marks.length} marks`);
  for (const { at, ms } of marks) {
    if (ms < least) continue;
    const from = at - ms * 1000;
    say(`TRACE gap of ${ms.toFixed(0)} ms at ${((from - begun) / 1e6).toFixed(2)} s`);
    for (const [key, events] of lanes) {
      const [pid] = key.split(' ');
      const inside = events
        .map((one) => ({ one, own: Math.min(one.ts + one.dur!, at) - Math.max(one.ts, from) }))
        .filter(({ own }) => own > 0);
      const long = inside.filter(({ own }) => own >= 4000).sort((a, b) => a.one.ts - b.one.ts || b.one.dur! - a.one.dur!);
      if (long.length === 0) continue;
      say(`TRACE  ${processes.get(Number(pid))} / ${threads.get(key)}`);
      const stack: Event[] = [];
      let line = '';
      let lines = 0;
      const flush = (): void => {
        if (line && lines < 45) say(line);
        if (line) lines += 1;
        line = '';
      };
      let last: Event | null = null;
      for (const { one, own } of long) {
        while (stack.length > 0 && stack.at(-1)!.ts + stack.at(-1)!.dur! < one.ts + one.dur!) stack.pop();
        const words = JSON.stringify(one.args ?? {});
        const said = words.length > 2 ? ` ${words.slice(0, 140)}` : '';
        if (last && stack.at(-1) === last && last.dur! - one.dur! < 1500) line += ` > ${one.name}${said.length < 60 ? said : ''}`;
        else {
          flush();
          line = `TRACE   ${'  '.repeat(stack.length)}+${((one.ts - from) / 1000).toFixed(0)} ${(own / 1000).toFixed(0)} ms ${one.name}${said}`;
        }
        stack.push(one);
        last = one;
      }
      flush();
      const sums = new Map<string, [number, number]>();
      for (const { one, own } of inside) {
        const [n, sum] = sums.get(one.name) ?? [0, 0];
        sums.set(one.name, [n + 1, sum + own]);
      }
      const most = [...sums].sort((a, b) => b[1][1] - a[1][1]).slice(0, 25).filter(([, [, sum]]) => sum > 1000);
      say(`TRACE    sums: ${most.map(([name, [n, sum]]) => `${name} ${n}x ${(sum / 1000).toFixed(0)}`).join('; ')}`);
    }
  }
}
/** Trial only: every program that the browser builds for itself, with its time, and the gaps. */
export function tellPipes(path: string, step: string): void {
  const { traceEvents: all } = JSON.parse(readFileSync(path, 'utf8')) as { traceEvents: Event[] };
  rmSync(path);
  const open = new Map<string, Event[]>();
  let begun = Infinity;
  const lines: [number, string][] = [];
  for (const one of all.sort((a, b) => a.ts - b.ts)) {
    if (one.name === 'flow begin') begun = one.ts;
    if (one.ts > 0 && one.ph !== 'M') begun = Math.min(begun, one.ts);
    const gap = /^flow gap ([\d.]+)$/.exec(one.name);
    if (gap) lines.push([one.ts - Number(gap[1]) * 1000, `GAP ${gap[1]}`]);
    const key = `${one.pid} ${one.tid}`;
    if (one.ph === 'B') open.set(key, [...(open.get(key) ?? []), one]);
    let done: Event | undefined = one.ph === 'X' ? one : undefined;
    if (one.ph === 'E') {
      const start = open.get(key)?.pop();
      if (start) done = { ...start, dur: one.ts - start.ts };
    }
    if (!done) continue;
    const { name, args, ts, dur = 0 } = done;
    if (/CreateFunction|InitializeImpl|Pipeline/.test(name) && dur > 1000)
      lines.push([ts, `${(dur / 1000).toFixed(0)} ms ${name} ${String(args?.label ?? JSON.stringify(args ?? {})).slice(0, 300)}`]);
    else if (dur > 60_000) lines.push([ts, `${(dur / 1000).toFixed(0)} ms long ${name}`]);
  }
  say(`TRACE ${step}: ${all.length} events`);
  for (const [at, words] of lines.sort((a, b) => a[0] - b[0]))
    say(`TRACE ${step} ${((at - begun) / 1e6).toFixed(2)} ${words}`);
}
