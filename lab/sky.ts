/** What comes from outside, month by month, before anybody lives. Made skies from a seed, or a real history of the main line. */
import { readFileSync } from 'node:fs';
import { exp } from './math.ts';
import { RandomStream } from './random.ts';

export interface Blow { m: number; kind: string; size: number; text?: string }
export interface Sky {
  name: string; seed: number; months: number; fed: number; fill: number;
  light: Float64Array; wear: Float64Array; harvest: Float64Array; ill: Float64Array; made: Float64Array; cold: Float64Array;
  mishap: Float64Array; jolt: Float64Array; ship: Int16Array; burnt: Float64Array; blows: Blow[]; ships: boolean;
}
const KINDS: Record<string, [number, number, number]> = { mild: [5.0, 0.009, 0.02], hard: [4.2, 0.016, 0.03], thin: [4.0, 0.019, 0.04] };

function blank(name: string, seed: number, months: number, fed: number, fill: number): Sky {
  const one = () => new Float64Array(months).fill(1), zero = () => new Float64Array(months);
  return { name, seed, months, fed, fill, light: one(), wear: one(), harvest: one(), ill: zero(), made: one(), cold: zero(), mishap: zero(), jolt: zero(), ship: new Int16Array(months).fill(-1), burnt: zero(), blows: [], ships: false };
}
/** Dust fills up and breaks by the strain law. The same for every town under this sky. */
export function madeSky(kind: string, seed: number, months = 1200, ships = false): Sky {
  const [fed, fill, dust] = KINDS[kind]!;
  const sky = blank(kind, seed, months, fed, fill);
  let strain = 0.1, left = 0;
  for (let m = 0; m < months; m += 1) {
    strain += dust;
    if (left > 0) { left -= 1; sky.light[m] = 0.5; sky.wear[m] = 1.5; }
    else if (new RandomStream(seed, 'dust', m).uniform() < 1 - exp(-exp((strain - 1) / 0.4) / 12)) {
      const off = 0.8 * strain; strain -= off;
      left = Math.max(1, Math.round(4 * off));
      sky.blows.push({ m, kind: 'storm', size: left });
      left -= 1; sky.light[m] = 0.5; sky.wear[m] = 1.5;
    }
    if (ships && m > 0 && m % 26 === 0) { sky.ship[m] = 4; sky.blows.push({ m, kind: 'ship', size: 4 }); }
  }
  sky.ships = ships;
  return sky;
}
/**
 * A real history: storms, flares, quakes, blights, illness, ships, shortages, and deaths by accident as the main line
 * computed them by day. Births and deaths of hunger or cold are not taken over: they follow here from what this town does.
 */
export function realSky(id: string, seed: number, months = 1200): Sky {
  const h = JSON.parse(readFileSync(new URL(`histories/${id}-${seed}.json`, import.meta.url), 'utf8'));
  const sky = blank(`${id}-${seed}`, 5000 + seed + id.length * 100, months, 4.2, 0.009);
  const open = new Map<string, number>();
  let people = 24;
  const month = (d: number) => Math.floor(d / 30.4375);
  const span = (key: string, d: number, f: (m: number) => void) => { const a = open.get(key); if (a === undefined) return; open.delete(key); for (let m = a; m <= Math.min(months - 1, month(d)); m += 1) f(m); };
  const least = (a: Float64Array, m: number, v: number) => { if (v < a[m]!) a[m] = v; };
  for (const e of h.events) {
    const m = month(e.d); if (m >= months) break;
    const t: string = e.t; const number = Number(/(\d+)/.exec(t)?.[1] ?? 1);
    if (e.k === 'landing') people = e.p;
    else if (e.k === 'birth') people += 1;
    else if (e.k === 'death') {
      const n = Math.max(1, e.p); if (/accident/.test(t)) sky.mishap[m]! += n / Math.max(8, people);
      people -= n;
    } else if (e.k === 'departure') people -= Math.max(1, e.p);
    else if (e.k === 'storm') { open.set('storm', m); const great = e.w >= 2; open.set('dark', great && /dust/.test(t) ? 0.45 : great ? 0.75 : /dust/.test(t) ? 0.75 : 0.9); sky.blows.push({ m, kind: 'storm', size: great ? 3 : 1, text: t }); }
    else if (e.k === 'storm-ended') { const dark = open.get('dark') ?? 0.9; span('storm', e.d, (x) => { least(sky.light, x, dark); sky.wear[x] = 1.5; }); }
    else if (e.k === 'flare') { if (/burn/.test(t)) { sky.burnt[m]! += number; sky.blows.push({ m, kind: 'flare', size: number, text: t }); } }
    else if (e.k === 'quake' || e.k === 'impact') { const n = /crack|hit/.test(t) ? number : 0; if (n) { sky.jolt[m]! += Math.min(0.9, 0.12 * n); sky.blows.push({ m, kind: 'quake', size: n, text: t }); } }
    else if (e.k === 'blight') {
      const cut = /most/.test(t) ? 0.4 : /third/.test(t) ? 0.67 : 0.9; const long = cut < 0.9 ? 3 : 1;
      for (let x = m; x < Math.min(months, m + long); x += 1) least(sky.harvest, x, cut);
      if (cut < 0.9) sky.blows.push({ m, kind: 'blight', size: cut < 0.5 ? 2 : 1, text: t });
    } else if (e.k === 'outbreak') { open.set('ill', m); if (e.w >= 1) sky.blows.push({ m, kind: 'illness', size: e.w, text: t }); }
    else if (e.k === 'outbreak-ended') span('ill', e.d, (x) => { sky.ill[x] = 1; });
    else if (e.k === 'shortage') { if (!open.has('s' + e.s)) open.set('s' + e.s, m); if (['food', 'power', 'parts', 'warmth'].includes(e.s)) sky.blows.push({ m, kind: 'lack', size: e.w, text: e.s }); }
    else if (e.k === 'shortage-ended') span('s' + e.s, e.d, (x) => {
      if (e.s === 'power') least(sky.light, x, 0.7); else if (e.s === 'food') least(sky.harvest, x, 0.75);
      else if (e.s === 'parts' || e.s === 'electronics') least(sky.made, x, 0.3); else if (e.s === 'warmth') sky.cold[x] = 0.3;
      else if (e.s === 'water' || e.s === 'oxygen' || e.s === 'nitrogen') least(sky.harvest, x, 0.85);
    });
    else if (e.k === 'ship-arrived') { const n = Number(/(\d+) newcomers/.exec(t)?.[1] ?? (/newcomer/.test(t) ? 1 : 0)); people += n; sky.ship[m] = Math.min(6, n); sky.ships = true; sky.blows.push({ m, kind: 'ship', size: n, text: t }); }
  }
  return sky;
}
