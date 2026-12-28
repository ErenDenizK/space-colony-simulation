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
    if (/ShaderModule::CreateFunction/.test(name))
      lines.push([ts, `${(dur / 1000).toFixed(0)} ms ${name} ${String(args?.label ?? JSON.stringify(args ?? {})).slice(0, 400)}`]);
    else if (dur > 60_000) lines.push([ts, `${(dur / 1000).toFixed(0)} ms long ${name}`]);
  }
  say(`TRACE ${step}: ${all.length} events`);
  for (const [at, words] of lines.sort((a, b) => a[0] - b[0]))
    say(`TRACE ${step} ${((at - begun) / 1e6).toFixed(2)} ${words}`);
}

/** Trial only: how long the card works on each draw while a world arrives. */
export function weighDraws(): void {
  const proto = WebGL2RenderingContext.prototype as unknown as Record<string, (...words: unknown[]) => unknown>;
  const state = { program: null as unknown, target: null as unknown, isOn: false, lines: [] as string[], own: null as WebGLFramebuffer | null, until: 0, frame: 0 };
  (window as unknown as { weighed: string[] }).weighed = state.lines;
  const use = proto.useProgram!;
  proto.useProgram = function (this: unknown, ...words) { state.program = words[0]; return use.apply(this, words); };
  const bind = proto.bindFramebuffer!;
  proto.bindFramebuffer = function (this: unknown, ...words) { if (words[0] !== 0x8ca8) state.target = words[1]; return bind.apply(this, words); };
  let wasUp = true;
  const tick = (): void => {
    requestAnimationFrame(tick);
    state.frame += 1;
    const isUp = document.documentElement.classList.contains('arriving');
    if (wasUp !== isUp && state.isOn) state.lines.push(`-- curtain ${isUp ? 'up' : 'leaves'} at ${performance.now().toFixed(0)}`);
    if (wasUp && !isUp) state.until = performance.now() + 900;
    wasUp = isUp;
    const step = (window as unknown as { weighs?: boolean }).weighs === true;
    state.isOn = step && (isUp || performance.now() < state.until);
  };
  requestAnimationFrame(tick);
  const pixel = new Uint8Array(4);
  const wait = (gl: WebGL2RenderingContext): void => {
    if (!state.own) {
      state.own = gl.createFramebuffer();
      const image = gl.createRenderbuffer();
      const before = gl.getParameter(gl.RENDERBUFFER_BINDING) as WebGLRenderbuffer | null;
      gl.bindRenderbuffer(gl.RENDERBUFFER, image);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 1, 1);
      bind.call(gl, 0x8ca8, state.own);
      gl.framebufferRenderbuffer(0x8ca8, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, image);
      gl.bindRenderbuffer(gl.RENDERBUFFER, before);
    }
    const read = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as unknown;
    bind.call(gl, 0x8ca8, state.own);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    bind.call(gl, 0x8ca8, read);
  };
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'blitFramebuffer', 'generateMipmap', 'clear', 'texSubImage2D', 'texImage2D', 'texSubImage3D', 'texStorage2D', 'texStorage3D', 'bufferData']) {
    const old = proto[name]!;
    proto[name] = function (this: unknown, ...words) {
      if (!state.isOn) return old.apply(this, words);
      const gl = this as WebGL2RenderingContext;
      wait(gl);
      const start = performance.now();
      const result = old.apply(this, words);
      wait(gl);
      const took = performance.now() - start;
      if (took > 4) {
        const stage = (window as unknown as { page?: { view: { stage: { renderer: { info: { programs: { program: unknown; name: string; cacheKey: string }[] } } } } } }).page?.view.stage;
        const known = stage?.renderer.info.programs.find((one) => one.program === state.program);
        const view = gl.getParameter(gl.VIEWPORT) as Int32Array;
        const where = (new Error().stack ?? '').split('\n').slice(2, 14).map((one) => /at (\S+)/.exec(one)?.[1] ?? '').filter((one) => !/^(WebGL|Object|http|new)/.test(one)).slice(0, 7).join('<');
        state.lines.push(`${start.toFixed(0)} f${state.frame} ${took.toFixed(1)} ms ${name} ${known?.name ?? ''} ${known?.cacheKey.replace(/\s+/g, ' ').slice(0, 60) ?? ''} ${view[2]}x${view[3]} ${state.target ? '' : 'screen'} ${where}`);
      }
      return result;
    };
  }
}
