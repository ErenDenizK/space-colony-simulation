import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { COT } from '../src/body/life/acts.ts';
import { COVER_BONES, rigOf } from '../src/body/life/cover.ts';
import { BONE_COUNT, BONE_NUMBERS, BONES, rigOf } from '../src/body/life/figure.ts';
import { Household } from '../src/body/life/life.ts';
import { sitterOf } from '../src/objects/living/figures';
import { selfOf, worldOf } from '../src/objects/living/set';
it('x', () => {
  const l = (v: number, act: any, more: any = {}) => ({ figure: sitterOf(v).life, self: selfOf({ key: v + 1 }), at: [0, 0, 0] as const, heading: 0, scale: 1, ...(act && { act }), ...more });
  const h = (ls: any[], g = 9.81, t?: number) => new Household({ seed: 7, world: worldOf(g), celsius: 21, eye: [0, 1.5, 4], ...(t && { tableMeters: t }) }, ls);
  const cases: [string, Household, number][] = [
    ['sleep', h([l(2, { kind: 'asleep', bed: COT })]), 1],
    ['low', h([l(9, { kind: 'asleep', bed: COT }, { self: selfOf({ key: 6, morale: 0.15 }) })], 1.62), 1],
    ['ill', h([l(2, { kind: 'ill', bed: COT, sickness: 0.8 }), l(8, { kind: 'beside', whom: 0 }, { at: [-0.86, 0, -0.3], heading: 1.32 })]), 2],
    ['apart', h([l(2, { kind: 'apart', from: 1 }, { at: [-0.73, 0, 0], heading: 1.25 }), l(8, { kind: 'apart', from: 0 }, { at: [0.73, 0, 0], heading: -1.25 })], 9.81, 0.74), 2],
    ['nest', h([l(2, undefined, { at: [-0.14, 0, 0], heading: 0.1 }), l(20, { kind: 'nestled', against: 0 }, { at: [0.24, 0, 0.03], heading: 0.05 })]), 2],
    ['play', h([l(18, { kind: 'playing' })]), 1],
  ];
  let text = '';
  { const [, hh] = cases[0]!; const o = new Float32Array(2000); for (const [nm, f] of [['at', (t: number) => hh.at(t, o)], ['cover', (t: number) => hh.cover(0, t, o)], ['pose', (t: number) => hh.pose(0, t)]] as const) { for (let i = 0; i < 300; i++) f(i); const a = performance.now(); for (let i = 0; i < 500; i++) f(i * 0.7); text += nm + ' ' + ((performance.now() - a) / 500).toFixed(3) + ' ms\n'; } }
  for (const [name, house, n] of cases) {
    const N = n * BONE_COUNT * BONE_NUMBERS;
    const at = (t: number) => { const o = new Float32Array(N + COVER_BONES * 12); house.at(t, o); house.cover(0, t, o, N); return o; };
    const rigs = house.company.present.map((x) => rigOf(x.lodger.figure));
    const worst = new Map<string, [number, number]>();
    let last = at(0);
    for (let i = 1; i < 190 * 60; i++) {
      const now = at(i / 60);
      for (let k = 0; k < now.length; k++) {
        if (k % 4 !== 3) continue; const bb = Math.floor(k / 12), rr = k % 12 - 3, body = bb < n * BONE_COUNT;
        const nm = body ? BONES[bb % BONE_COUNT]! : ''; if (/eye|lid|part/.test(nm)) continue;
        const pp = body ? (rigs[Math.floor(bb / BONE_COUNT)]!.bind as any)[nm].p : (() => { const c = bb - n * BONE_COUNT - 1; return c < 0 ? [0, 0, 0] : [(c % 3 - 1) * 0.2, 0, -0.5 + 1.43 * Math.floor(c / 3) / 19]; })();
        const val = (o: Float32Array) => o[bb * 12 + rr]! * pp[0] + o[bb * 12 + rr + 1]! * pp[1] + o[bb * 12 + rr + 2]! * pp[2] + o[bb * 12 + rr + 3]!;
        const d = Math.abs(val(now) - val(last));
        if (d < 0.02 || (k < N && BONES[Math.floor(k / 12) % BONE_COUNT]!.startsWith("eye"))) continue;
        const b = Math.floor(k / 12);
        const key = b < n * BONE_COUNT ? `${Math.floor(b / BONE_COUNT)}${BONES[b % BONE_COUNT]}` : `cover${b - n * BONE_COUNT}`;
        const id = `${key}@${Math.round(i / 60)}`;
        const w = worst.get(id); if (!w || w[0] < d) worst.set(id, [d, k % 12]);
      }
      last = now;
    }
    text += name + ' ' + [...worst].sort((a, b) => b[1][0] - a[1][0]).slice(0, 14).map(([k, [d, c]]) => `${k}:${d.toFixed(3)}/${c}`).join(' ') + '\n';
  }
  const s = h([l(2, { kind: 'asleep', bed: COT }, { self: selfOf({ key: 3, ageYears: 36, tired: 0.1, morale: 0.8 }) })]);
  let lastWay = 0; for (let t = 0; t < 900; t += 0.5) { const y = s.pose(0, t).pelvisTurn[1]; const w = Math.abs(y) < 0.5 ? 0 : Math.sign(y); if (w !== lastWay) text += `turn ${t} ${w}; `; lastWay = w; }
  writeFileSync('/tmp/claude-0/s/104269722786/scratchpad/folk-work/acts/r/jumps.txt', text);
}, 600000);
