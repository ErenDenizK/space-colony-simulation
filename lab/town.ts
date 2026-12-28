/** A town of people, ties, tables, and marks over a plain account of food, air, power, parts, and beds. One step is a month. */
import { C, type Constants } from './constants.ts';
import { MATTERS, KIND_IDS, TRADES } from './matters.ts';
import { exp, log as ln, cos, power, TAU } from './math.ts';
import { nameOf } from './names.ts';
import type { Sky } from './sky.ts';

export type Form = 'all' | 'five' | 'one' | 'hears';
export type Count = 'most' | 'second' | 'approval';
export interface Options {
  sky: Sky; crew: number; luck: number; kin?: number; n?: number; months?: number; first?: Form; count?: Count; c?: Partial<Constants>; off?: string;
  center?: number[]; spread?: number; ages?: [number, number]; log?: boolean; force?: Record<string, string>; turn?: number; turnKind?: string; obey?: boolean; calm?: [number, number]; leave?: boolean; probe?: (t: any) => void; watch?: (t: any) => void;
}
export interface Entry { id: number; m: number; kind: string; cause: number[]; who: number[]; by: number[]; a?: number; first?: number[]; final?: number[]; hands?: number; form?: Form; n?: number; x?: any; weight: number }
export interface Result {
  months: number; alive: boolean; pop: number; popAt: number[]; falls: number; fallMonths: number[]; failed: number; forms: Record<Form, number>; lastForm: Form; formChanges: number;
  centers: number[][]; spreads: number[][]; crossShare: number; gap: number; partedMonths: number; apart: number; parted: number; joined: number; sentences: number; made: number; wrongs: number;
  taken: Record<string, number[]>; matters: number; under: number; ranked: number; ways: number[]; losses: Record<string, number>; deaths: Record<string, number>;
  blame: number[]; twoNames: number; twoNamesOf: number; moveFar: number[]; moveNear: number[]; log: Entry[]; names: (i: number) => string; people: number; seat: any; after: any[]; firstMatters: { m: number; kind: string; a: number; second: number }[]; customs: number; bench: number;
}
const T = 14, M = 8, A = 6, CAP = 7000;
const NOBODY = -1, SEAT = -2, HOME = -3;
const FORMS: Form[] = ['all', 'five', 'one', 'hears'];
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const mix = (v: number) => { let h = v | 0; h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return h ^ (h >>> 16); };
const key = (h: number, v: number) => mix(Math.imul(h ^ (v | 0), 0x9e3779b1) + 0x7f4a7c15);
const uni = (h: number) => (mix(h ^ 0x5bd1e995) >>> 0) / 4294967296;
const gauss = (h: number) => Math.sqrt(-2 * ln(1 - uni(key(h, 1)) * 0.999999)) * cos(TAU * uni(key(h, 2)));
/** Chance in a month that a strain breaks. */
const breaks = (s: number, w: number, years: number) => 1 - exp(-exp((s - 1) / w) / years / 12);

export function runTown(o: Options): Result {
  const K: Constants = { ...C, ...(o.c ?? {}) };
  const off = new Set((o.off ?? '').split(' '));
  const sky = o.sky, N0 = o.n ?? 40, MONTHS = Math.min(o.months ?? 1200, sky.months), counting: Count = o.count ?? 'most';
  const skySeed = key(11, sky.seed), crewSeed = key(22, o.crew), kinSeed = key(33, o.kin ?? o.crew), luckSeed = key(44, o.luck);
  // luck by purpose, month, and person
  const L = (purpose: number, a: number, b: number) => uni(key(key(key(luckSeed, purpose), a), b));
  // ---- people
  const f = (n = CAP) => new Float64Array(n), i32 = (n = CAP) => new Int32Array(n), i8 = (n = CAP) => new Int8Array(n);
  const born = i32(), mom = i32().fill(-1), dad = i32().fill(-1), mate = i32().fill(-1), woman = i8(), same = i8(), skin = f(), own = i32(), meas = f(), measN = f(), alive = i8();
  const lean = f(CAP * 4), view = f(CAP * 4), kid = f(CAP * 12), kidN = f(); // kid: mean of parents, sum of tables, own draw
  const weary = f(), grief = f(), griefHalf = f(), trade = i8().fill(-1), skill = f(), row = i32(), table = i32().fill(-1), crewOf = i32().fill(-1), seatTie = f(), take = f();
  const tw = i32(CAP * T).fill(-1), tv = f(CAP * T);
  const mEv = i32(CAP * M).fill(-1), mKind = i8(CAP * M), mAt = i32(CAP * M), mG = f(CAP * M), mP = f(CAP * M * 4), mName = i32(CAP * M), mTold = i8(CAP * M);
  const hand = f(), got = f(), stand = i8(), mute = i32(), jail = i32().fill(-1), good = i32(), pupil = i32(), lastBirth = i32().fill(-99), look = f(), kids = i32(), late = i32(), byDad = i8();
  const hist = i8(CAP * 6).fill(-1), noted = i8();
  let next = 0; let live: number[] = [];
  const feelBy = f(400), nameBy = f(1300);
  for (let i = 0; i < 400; i += 1) feelBy[i] = i > 90 ? 0 : power(0.5, i / K.halfFeel);
  for (let i = 0; i < 1300; i += 1) nameBy[i] = power(0.5, i / K.halfName);
  // ---- the town
  let m = 0;
  const seats = { form: (o.first ?? 'five') as Form, who: [] as number[], since: 0 };
  let food = 200 * N0, air = 60, parts = 20, panels = 1, seedLeft = -999, roster = -999, shortUntil = -99, beautiful = 0, crowdRule = 0, benches = 0;
  let rows = 0; const rStrain = f(400), rShut = i32(400).fill(-1), rGone = i8(400), rSign = i32(400).fill(-1), rSignAt = i32(400).fill(-999), rMend = f(400).fill(-1), rBroke = i32(400).fill(-1);
  for (let i = 0; i < Math.ceil((N0 * 1.2) / 12); i += 1) { rStrain[rows] = 0.1; rows += 1; }
  let ration = { rule: -1, until: -1, hands: 1, ev: -1 }, darkRule = { rule: 0, ev: -1, on: false, row: -1 };
  const jobs: { kind: string; row: number; left: number; speed: number; ev: number }[] = [];
  const rec: Record<string, { a: number; n: number; first: number; m: number; out: number; taken: boolean; ev: number }> = {};
  const lastSix: { win: number[]; first: number; kind: string; a: number; ev: number; form: Form }[] = [];
  let slot = 0; const askedAt: Record<string, number> = {}; const paper = i8(6), cap = f(6).fill(1);
  let anySeatMark = -99, rising = -99, risingEv = -1, lastFall = -99; const fallen = new Map<number, number>();
  let glass = 0, emptyHall = -99, meeting = 0, lastEv: Record<string, number> = {}, orderPoor = -99, orderPoorEv = -1, terms = 0;
  let hungry = 0, need = 1, have = 1, watchFull = 1, cropShare = 1, homeShare = 1, days = 200, beds = 0, wantMaker = false;
  const wrongs: { by: number; to: number; ev: number; open: boolean }[] = [];
  const lackFor = i32(6);
  let whole = 0, split = 0, isParted = false, partEv = -1, apartRun = 0;
  const entries: Entry[] = [];
  const res: Result = { months: 0, alive: true, pop: N0, popAt: [], falls: 0, fallMonths: [], failed: 0, forms: { all: 0, five: 0, one: 0, hears: 0 }, lastForm: seats.form, formChanges: 0, centers: [], spreads: [], crossShare: 0, gap: 1, partedMonths: 0, apart: 0, parted: 0, joined: 0, sentences: 0, made: 0, wrongs: 0, taken: {}, matters: 0, under: 0, ranked: 0, ways: [0, 0], losses: { life: 0, craft: 0, seed: 0, row: 0, left: 0 }, deaths: {}, blame: [0, 0, 0, 0], twoNames: 0, twoNamesOf: 0, moveFar: [0, 0, 0], moveNear: [0, 0], log: entries, names: (i) => nameOf(i, o.crew % 97), people: 0, seat: seats, after: [], firstMatters: [], customs: 0, bench: 0 };
  for (const k of KIND_IDS) res.taken[k] = MATTERS[k]!.answers.map(() => 0);

  function put(kind: string, weight: number, cause: number[], who: number[] = [], more: Partial<Entry> = {}): number {
    const id = entries.length;
    entries.push({ id, m, kind, weight, cause: cause.filter((c) => c >= 0), who, by: [], ...more });
    lastEv[kind] = id; return id;
  }
  const ageOf = (p: number) => (m - born[p]!) / 12;
  const grown = (p: number) => m - born[p]! >= 192;
  function tie(p: number, q: number): number { const b = p * T; for (let j = b; j < b + T; j += 1) if (tw[j] === q) return tv[j]!; return 0; }
  const isKin = (p: number, q: number) => mom[p] === q || dad[p] === q || mom[q] === p || dad[q] === p || mate[p] === q || (mom[p]! >= 0 && (mom[p] === mom[q] || dad[p] === dad[q]));
  function warm(p: number, q: number, by: number): void { // the weakest goes from a full list, never kin
    if (p === q) return; const b = p * T; let free = -1, weak = -1, wv = 9;
    for (let j = b; j < b + T; j += 1) {
      if (tw[j] === q) { tv[j] = clamp(tv[j]! + by, -1, 1); return; }
      if (tw[j]! < 0) { if (free < 0) free = j; } else { const v = Math.abs(tv[j]!); if (v < wv && !isKin(p, tw[j]!)) { wv = v; weak = j; } }
    }
    if (free < 0) { if (weak < 0 || wv >= Math.abs(by)) return; free = weak; }
    tw[free] = q; tv[free] = clamp(by, -1, 1);
  }
  function seatLike(who: number[], p: number): number { if (!who.length) { let s = 0, n = 0; for (let j = p * T; j < p * T + T; j += 1) if (tw[j]! >= 0) { s += tv[j]!; n += 1; } return n ? s / n : 0; } let s = 0; for (const q of who) s += q === p ? 1 : tie(p, q); return s / who.length; }

  function addPerson(at: number, mo: number, da: number, home: number): number {
    const p = next; next += 1; alive[p] = 1; born[p] = at; mom[p] = mo; dad[p] = da; mate[p] = -1; row[p] = home; live.push(p);
    const k = mo < 0 ? key(key(crewSeed, 500 + m), p) : key(key(kinSeed, own[mo]!), kids[mo]!); own[p] = k;
    skin[p] = off.has('skin') ? 1 : clamp(exp(K.sdSkin * gauss(key(k, 3))), 0.5, 2);
    woman[p] = uni(key(k, 4)) < 0.5 ? 1 : 0; same[p] = uni(key(k, 5)) < 0.06 ? 1 : 0; meas[p] = 1;
    for (let d = 0; d < 4; d += 1) {
      const z = gauss(key(k, 10 + d));
      if (mo < 0) lean[p * 4 + d] = clamp((o.center?.[d] ?? K.sdCenter * gauss(key(key(crewSeed, 90 + d), m > 0 ? m : 0))) + (o.spread ?? K.sdLean) * z, -1, 1);
      else { const mean = (lean[mo * 4 + d]! + lean[(da < 0 ? mo : da) * 4 + d]!) / 2; kid[p * 12 + d] = mean; kid[p * 12 + 8 + d] = off.has('own') ? 0 : K.sdChild * z; lean[p * 4 + d] = mean; }
    }
    weary[p] = mo < 0 ? 0.3 : 0.1; seatTie[p] = 0.1; griefHalf[p] = 4; late[p] = m;
    if (mo >= 0) { kids[mo]! += 1; for (const q of [mo, da]) if (q >= 0) { warm(p, q, 0.5); warm(q, p, 0.5); } byDad[p] = da >= 0 && uni(key(k, 6)) < 0.5 ? 1 : 0; table[p] = table[byDad[p] ? da : mo]!; }
    return p;
  }
  // ---- landing
  {
    const order = Array.from({ length: N0 }, (_, i) => i).sort((a, b) => uni(key(key(crewSeed, 7), a)) - uni(key(key(crewSeed, 7), b)));
    const share = [14, 6, 6, 2, 4, 8]; const jobsOf: number[] = [];
    share.forEach((n, t) => { for (let i = 0; i < Math.round((n * N0) / 40); i += 1) jobsOf.push(t); });
    while (jobsOf.length < N0) jobsOf.push(0);
    for (let i = 0; i < N0; i += 1) {
      const p = addPerson(-Math.round(((o.ages?.[0] ?? 20) + ((o.ages?.[1] ?? 45) - (o.ages?.[0] ?? 20)) * uni(key(key(crewSeed, 8), i))) * 12), -1, -1, i % rows);
      trade[p] = jobsOf[order[i]!]!; skill[p] = 0.7; table[p] = Math.floor(i / 10);
    }
    let first = true; for (const p of live) if (trade[p] === 3) { if (!first) { skill[p] = 0.5; break; } first = false; }
    for (const p of live) for (let j = 0; j < 6; j += 1) { const q = table[p]! * 10 + Math.floor(10 * uni(key(key(crewSeed, 20 + j), p))); if (q < N0) warm(p, q, 0.25); }
  }
  // ---- groups
  let tables: number[][] = [], crews: number[][] = [], sleepers: number[][] = [];
  function group(): void {
    tables = []; crews = []; sleepers = [];
    for (const p of live) {
      const t = table[p]!; if (t >= 0) (tables[t] ??= []).push(p);
      const c = crewOf[p]!; if (c >= 0) (crews[c] ??= []).push(p);
      (sleepers[row[p]!] ??= []).push(p);
    }
  }
  function joinCrew(p: number): void { // the smallest crew of the trade that has room, else a new one
    const t = trade[p]!; const n = new Map<number, number>(); for (const q of live) if (q !== p && trade[q] === t && crewOf[q]! >= 0) n.set(crewOf[q]!, (n.get(crewOf[q]!) ?? 0) + 1);
    let best = -1, bn = 10; for (const [c, k] of n) if (k < bn) { bn = k; best = c; }
    if (best < 0) { best = t; while (n.has(best)) best += 6; } crewOf[p] = best;
  }
  for (const p of live) joinCrew(p);
  group();
  const voiceOf = (t: number): number => { let b = -1, bv = -1; for (const p of tables[t] ?? []) if (grown(p) && look[p]! > bv) { bv = look[p]!; b = p; } return b; };
  function looks(): void { for (const p of live) look[p] = 0; for (const p of live) if (grown(p)) for (let j = p * T; j < p * T + T; j += 1) if (tw[j]! >= 0 && tv[j]! > 0) look[tw[j]!]! += tv[j]!; }
  function topPeople(n: number): number[] { const l = live.filter((p) => grown(p) && ageOf(p) < 80 && m - (fallen.get(p) ?? -999) > 48); if (!l.length) l.push(...live.filter(grown)); l.sort((a, b) => look[b]! - look[a]! || a - b); return l.slice(0, n); }
  function fiveVoices(): number[] {
    if (off.has('looked')) { const l = live.filter(grown); return l.sort((a, b) => L(71, m, own[a]!) - L(71, m, own[b]!)).slice(0, 5); }
    const l = tables.map((x, t) => ({ t, n: x ? x.filter(grown).length : 0 })).filter((x) => x && x.n > 0).sort((a, b) => b.n - a.n || a.t - b.t); const out: number[] = [];
    for (const x of l) { const v = voiceOf(x.t); if (v >= 0 && m - (fallen.get(v) ?? -999) > 48) out.push(v); if (out.length === 5) break; }
    if (out.length < 5) for (const p of topPeople(9)) if (!out.includes(p) && out.length < 5) out.push(p);
    if (out.length < 3) for (const p of live.filter(grown).sort((a, b) => look[b]! - look[a]! || a - b)) if (!out.includes(p) && out.length < 3) out.push(p); // so many have fallen that somebody sits a second time
    return out;
  }
  looks();
  const seatOf = (form: Form, second = false): number[] => { if (form === 'all') return []; if (form === 'five') return fiveVoices(); const t = off.has('looked') ? fiveVoices() : topPeople(2); return second ? t.slice(1, 2) : t.slice(0, 1); };
  seats.who = seatOf(seats.form);

  // ---- marks
  const goalH = [0, 0, 0, 0];
  function addMark(p: number, ev: number, kind: number, g: number, name: number, h: readonly number[], told: boolean): void {
    if (off.has('marks')) return; const b = p * M; let at = -1, weak = 0, wv = 9;
    for (let j = b; j < b + M; j += 1) { if (mEv[j]! < 0) { at = j; break; } const v = mG[j]! * nameBy[m - mAt[j]!]!; if (v < wv) { wv = v; weak = j; } }
    if (at < 0) { if (g < wv) return; at = weak; }
    mEv[at] = ev; mKind[at] = kind; mAt[at] = m; mG[at] = g; mName[at] = name; mTold[at] = told ? 1 : 0;
    for (let d = 0; d < 4; d += 1) { const x = view[p * 4 + d]!, k = h[d]!; mP[at * 4 + d] = k === 0 ? 0 : (g * Math.abs(k) * (Math.sign(k) - x)) / 2; }
    if (name === SEAT && kind !== 60) anySeatMark = m;
  }
  function weightOf(p: number, kind: number, size: number, near: number): number {
    let n = 0; for (let j = p * M; j < p * M + M; j += 1) if (mEv[j]! >= 0 && mKind[j] === kind) n += 1;
    return Math.min(K.markCap, (size * K.markSize * near * skin[p]! * (0.7 + 0.6 * uni(key(own[p]!, 200 + kind))) * (off.has('wearyMarks') ? 0.8 : 0.6 + 0.8 * weary[p]!)) / (1 + 0.5 * n));
  }
  const NAMECOST = K.blameCost;
  /** Who is blamed: the best supported name that one does not like. The tie pays for it. */
  function blameOf(p: number, g: number, cands: readonly [number, number][], known: number): number {
    if (off.has('name')) return NOBODY; let best = NOBODY, bv = K.blameNobody;
    for (const [who, e] of cands) { if (who === p) continue; const t = off.has('blameTies') ? 0 : who >= 0 ? tie(p, who) : who === SEAT ? seatTie[p]! : 0; const s = e * known - K.blameTie * t; if (s > bv) { bv = s; best = who; } }
    if (best >= 0) warm(p, best, -NAMECOST * g); else if (best === SEAT) { seatTie[p] = clamp(seatTie[p]! - NAMECOST * g, -1, 1); if (seats.form === 'one' || seats.form === 'hears') for (const q of seats.who) warm(p, q, -0.5 * NAMECOST * g); }
    return best;
  }
  const flag = i8(), there = i8();
  /** A blow reaches the town: `struck` are those it hit, `inside` those who were there. */
  function strike(ev: number, kind: string, size: number, struck: readonly number[], inside: readonly number[], cands: readonly [number, number][], how: { shut?: boolean; dare?: number; thank?: number; plain?: boolean; here?: number; share?: number; onlyNear?: boolean } = {}): void {
    const kd = KIND_IDS.indexOf(kind) >= 0 ? KIND_IDS.indexOf(kind) : kind === 'death' ? 40 : kind === 'break' ? 41 : kind === 'storm' ? 42 : kind === 'illness' ? 43 : 44;
    for (const p of struck) flag[p] = 1; for (const p of inside) there[p] = 1;
    const names = new Map<number, Map<number, number>>();
    for (const p of live) {
      if (m - born[p]! < 96) continue; let near = there[p] || flag[p] ? 1 : 0.1;
      if (near < 1 && struck.length) { if (struck.length < 12) { for (const q of struck) if (isKin(p, q)) { near = 1; break; } } if (near < 1) for (let j = p * T; j < p * T + T; j += 1) if (tw[j]! >= 0 && flag[tw[j]!] && tv[j]! > 0.3) { near = isKin(p, tw[j]!) ? 1 : 0.4; if (near === 1) break; } }
      if (how.onlyNear && near < 0.4) continue;
      const g = weightOf(p, kd, size, near); let known = near === 1 ? 1 : 0.5;
      if (known < 1 && table[p]! >= 0) for (const q of tables[table[p]!] ?? []) if (there[q]) { known = 1; break; }
      goalH[0] = goalH[1] = goalH[2] = goalH[3] = 0; const lost = struck.length > 0 && near === 1 && !there[p];
      if (!how.plain) {
        if (lost || (there[p] && how.shut)) { let sum = 0, n = 0; if (table[p]! >= 0) for (const q of tables[table[p]!] ?? []) if (q !== p) { sum += tie(p, q); n += 1; } if (how.shut || n === 0 || sum / n < 0.2) { goalH[0] -= 0.6; goalH[2] -= 0.6; } else goalH[0] += 0.6; }
        else goalH[0] += 0.6;
      }
      if (how.share) goalH[0] += how.share; if (how.here) goalH[3] += how.here; if (how.dare) goalH[2] += how.dare;
      let name = NOBODY; if (cands.length) { name = blameOf(p, g, cands, known); if (near < 1 || !lost) res.blame[name === NOBODY ? 0 : name === SEAT ? 1 : name === HOME ? 2 : 3]! += 1; if (table[p]! >= 0 && grown(p)) { const t = names.get(table[p]!) ?? new Map(); t.set(name, (t.get(name) ?? 0) + 1); names.set(table[p]!, t); } }
      if (name >= 0) goalH[1] += 0.6; else if (name === SEAT) goalH[1] -= 0.6; else if (name === HOME) goalH[3] += 0.6;
      if (how.thank !== undefined && how.thank >= 0 && how.thank !== p) warm(p, how.thank, 0.8 * g);
      for (let d = 0; d < 4; d += 1) goalH[d] = clamp(goalH[d]!, -1, 1);
      addMark(p, ev, kd, g, name, goalH, false);
      if (grown(p)) { let mv = 0; for (let d = 0; d < 4; d += 1) mv = Math.max(mv, 4 * Math.abs((g * Math.abs(goalH[d]!) * (Math.sign(goalH[d]!) - view[p * 4 + d]!)) / 2)); /* the leaning it moves most */ if (kind !== 'death') { /* only what a death does is measured */ } else if (near === 1) { res.moveNear[0]! += mv / 4; res.moveNear[1]! += 1; } else if (near < 0.4) { res.moveFar[0]! += mv / 4; res.moveFar[1]! += 1; } }
    }
    if (cands.length && struck.length) { const tops: number[] = []; for (const [, t] of names) { let n = 0, b = -9, bn = 0; for (const [who, k] of t) { n += k; if (k > bn) { bn = k; b = who; } } if (n >= 4) tops.push(b); } if (tops.length > 1) { let same2 = 0, all = 0; for (let i = 0; i < tops.length; i += 1) for (let j = i + 1; j < tops.length; j += 1) { all += 1; if (tops[i] !== tops[j]) same2 += 1; } res.twoNames += same2 / all; res.twoNamesOf += 1; if (entries[ev]) (entries[ev]!.x ??= {}).tops = tops; } }
    for (const p of struck) flag[p] = 0; for (const p of inside) there[p] = 0;
  }

  // ---- deaths
  let gone = false, seatDeath = -1; const seatGone: number[] = []; // who of those who decide is dead or gone, and by which entry
  /** One entry for all who die of one cause in one month. Returns its number. */
  function die(who: number[], why: string, cause: number[]): number {
    if (!who.length) return -1; const ev = put('death', who.length > 2 ? 3 : why === 'age' ? 0 : 2, cause, who, { x: { why, ages: who.map((p) => Math.floor(ageOf(p))), kin: who.map((p) => mate[p]!) } });
    res.deaths[why] = (res.deaths[why] ?? 0) + who.length;
    for (const p of who) { alive[p] = 0; flag[p] = 1; if (trade[p]! >= 0 && skill[p]! > 0.5) lastDeathOf[trade[p]!] = ev; }
    for (const p of live) if (alive[p]) for (let j = p * T; j < p * T + T; j += 1) { const q = tw[j]!; if (q >= 0 && flag[q] && tv[j]! > 0.3) { grief[p] = Math.min(K.griefMost, grief[p]! + K.grief * tv[j]!); const u = L(1, own[p]!, q); const h = u < 0.65 ? 4 : u < 0.85 ? 12 : 48; if (h > griefHalf[p]! || grief[p]! < 0.2) griefHalf[p] = h; } }
    for (const p of who) { flag[p] = 0; const q = mate[p]!; if (q >= 0) mate[q] = -1; }
    gone = true; return ev;
  }
  function bury(): void { // names leave the lists after the marks were made
    if (!gone) return; gone = false; live = live.filter((p) => alive[p]);
    for (const p of live) for (let j = p * T; j < p * T + T; j += 1) if (tw[j]! >= 0 && !alive[tw[j]!]) { tw[j] = -1; tv[j] = 0; }
    group(); const before = seats.who.length; for (const q of seats.who) if (!alive[q]) { seatGone.push(q); seatDeath = entries.findLast((e) => (e.kind === 'death' || e.kind === 'left') && e.who.includes(q))?.id ?? seatDeath; } seats.who = seats.who.filter((p) => alive[p]);
    if (seats.who.length < before && seats.form === 'five' && seats.who.length >= 3) { for (const v of fiveVoices()) if (!seats.who.includes(v) && seats.who.length < 5) seats.who.push(v); seatGone.length = 0; }
  }
  /** What an answer led to. A death within a year counts against it. */
  function wentWrong(kind: string, within = 12): void { const r = rec[kind]; if (r && m - r.m <= within) { r.out = -1; r.n = 0; r.taken = false; if (entries[r.ev]) { (entries[r.ev]!.x ??= {}).bad = true; lastBad = r.ev; } } }

  // ---- a matter
  const W = f(CAP * A), W2 = f(CAP * A), H = f(CAP * A), first = i8(), pick = i8(), goes = f();
  const sumT = f(2100 * A), nT = f(2100), awayT = f(2100), aw2 = f(2100);
  const ok = [true, true, true, true, true, true];
  let decidedHands = 1;
  /** People want the answer nearest to how they see things, not the farthest one in their direction. */
  const bow = (l: readonly number[]) => (K.near * (l[0]! * l[0]! + l[1]! * l[1]! + l[2]! * l[2]! + l[3]! * l[3]!)) / 2;
  const best = (p: number, na: number) => { let b = -1, bv = -99; for (let a = 0; a < na; a += 1) if (ok[a] && W[p * A + a]! > bv) { bv = W[p * A + a]!; b = a; } return b; };
  function tally(l: readonly number[], na: number, way: Count, tiebreak: number): number {
    const c = f(A); for (const p of l) c[pick[p]!]! += 1;
    const argmax = (v: Float64Array) => { let b = -1; for (let a = 0; a < na; a += 1) if (ok[a] && (b < 0 || v[a]! > v[b]! || (v[a] === v[b] && a === tiebreak))) b = a; return b; };
    if (way === 'most') return argmax(c);
    if (way === 'approval') { const ap = f(A); for (const p of l) { const top = W[p * A + pick[p]!]!; for (let a = 0; a < na; a += 1) if (ok[a] && W[p * A + a]! > top - 0.25) ap[a]! += 1; } return argmax(ap); }
    const x = argmax(c); let y = -1; for (let a = 0; a < na; a += 1) if (ok[a] && a !== x && (y < 0 || c[a]! > c[y]!)) y = a; if (y < 0) return x;
    let s = 0; for (const p of l) s += W[p * A + x]! >= W[p * A + y]! ? 1 : -1; return s >= 0 ? x : y;
  }
  /** Asks a matter, lets people talk, decides by the present form, and lets them carry it or not. Returns the answer. */
  function decide(kind: string, cause: number[], harm: (at: Float64Array) => void, ownAir: ((p: number) => boolean) | null, who: number[] = [], needsHands = true): number {
    const mt = MATTERS[kind]!, na = mt.answers.length, voters = live.filter((p) => grown(p) && jail[p]! < m); if (!voters.length) return 0;
    for (const p of live) for (let a = 0; a < A; a += 1) H[p * A + a] = 0; harm(H);
    let hsum = [0, 0, 0, 0, 0, 0]; for (const p of live) for (let a = 0; a < na; a += 1) { const v = clamp(H[p * A + a]!, 0, 1); H[p * A + a] = v; hsum[a]! += v / live.length; }
    const r = rec[kind], fresh = !r || r.a < 0; const luckKey = key(key(luckSeed, 300 + KIND_IDS.indexOf(kind)), m);
    for (const p of voters) {
      for (let a = 0; a < na; a += 1) {
        const l = mt.answers[a]!.lean; let their = 0; if (!off.has('ties')) for (let j = p * T; j < p * T + T; j += 1) { const q = tw[j]!; if (q >= 0) their += tv[j]! * (H[q * A + a]! - hsum[a]!); }
        their = clamp(their + K.anybody * hsum[a]!, -1, 1); // whom it hits harder than others, and what it does to everybody
        let w = K.wLean * (l[0] * view[p * 4]! + l[1] * view[p * 4 + 1]! + l[2] * view[p * 4 + 2]! + l[3] * view[p * 4 + 3]! - bow(l)) - K.wHarm * H[p * A + a]! - K.wTheirs * their;
        if (!fresh && r!.a === a && born[p]! < r!.m - 96 && late[p]! < r!.m) w += K.wLast * r!.out * nameBy[m - r!.m]!;
        if (!fresh && r!.a === a && !off.has('custom')) w += K.wCustom * Math.min(4, r!.n);
        W[p * A + a] = w + K.wLuck * (2 * uni(key(luckKey, own[p]! ^ (a * 7919))) - 1);
      }
      first[p] = best(p, na);
    }
    // whoever speaks for an answer: the most looked-to who wants it
    const speaker = [-1, -1, -1, -1, -1, -1]; for (const p of voters) { const a = first[p]!, s = speaker[a]!; if (s < 0 || look[p]! > look[s]!) speaker[a] = p; }
    if (!off.has('ties')) for (const p of voters) for (let a = 0; a < na; a += 1) if (speaker[a]! >= 0 && speaker[a] !== p) W[p * A + a]! += K.wSpeaker * tie(p, speaker[a]!);
    talk(voters, na, mt.rounds);
    let won = 0; for (const p of voters) pick[p] = best(p, na);
    const c1 = new Array(na).fill(0), c2 = new Array(na).fill(0); for (const p of voters) { c1[first[p]!]! += 1; c2[pick[p]!]! += 1; }
    let custom = r && r.taken && ok[r.a] && kind !== 'who'; if (custom && c1[r!.a] / voters.length < K.customBreaks) { custom = false; r!.taken = false; r!.n = 2; put('asked anew', 1, [r!.ev], [speaker.reduce((b, p, a) => (a !== r!.a && p >= 0 && (b < 0 || c1[a] > c1[first[b]!]) ? p : b), -1)].filter((p) => p >= 0), { x: { kind, a: r!.a, why: 'wish' } }); }
    const topTie = r && ok[r.a] ? r.a : na - 1;
    const comers = seats.form === 'all' ? voters.filter(comes) : voters, wins = { all: tally(comers.length > 2 ? comers : voters, na, counting, topTie), five: 0, one: 0, one2: 0, hears: 0 };
    const five = (seats.form === 'five' ? seats.who : fiveVoices()).filter((p) => voters.includes(p) || (grown(p) && jail[p]! < m)); const tp = seats.form === 'one' || seats.form === 'hears' ? [seats.who[0]!, ...topPeople(2).filter((p) => p !== seats.who[0])] : topPeople(2);
    wins.five = five.length ? tally(five, na, counting, pick[five[0]!]!) : wins.all; if (tp[0] !== undefined) { wins.one = pick[tp[0]]!; const l = tp[0]; let b = -1, bv = -99; for (let a = 0; a < na; a += 1) if (ok[a]) { const v = W[l * A + a]! + c2[a]! / voters.length; if (v > bv) { bv = v; b = a; } } wins.hears = b; } if (tp[1] !== undefined) wins.one2 = pick[tp[1]]!;
    const form: Form = kind === 'who' || (seats.form !== 'all' && !seats.who.length) ? 'all' : seats.form;
    won = custom ? r!.a : wins[form]!;
    if (!custom && na > 2) { const other = tally(voters, na, 'most', topTie), sec = tally(voters, na, 'second', topTie); res.ways[0]! += 1; if (other !== sec) res.ways[1]! += 1; }
    const great = mt.great && (kind !== 'food' || ok[3]!); let second = -1;
    { const share = na && !custom ? c1[won]! / voters.length : 1; if (!custom) { res.matters += 1; if (share < 0.5) res.under += 1; if (form === 'all') { meeting += (0.5 + 0.03 * voters.length) * (comers.length / voters.length); if (comers.length < voters.length / 3) emptyHall = m; } }
      const rank = (a: number) => (form === 'one' || form === 'hears' ? W[seats.who[0]! * A + a]! : c2[a]! + c1[a]! * 0.01); for (let a = 0; a < na; a += 1) if (ok[a] && a !== won && (second < 0 || rank(a) > rank(second))) second = a; }
    if (great && !custom) { if ((o.turn === res.firstMatters.length || o.turnKind === 'who') && second >= 0) won = second; res.firstMatters.push({ m, kind, a: won, second }); }
    if (o.turnKind === kind) { let b = -1; for (let a = 0; a < na; a += 1) if (ok[a] && a !== won && (b < 0 || c2[a]! + c1[a]! * 0.01 > c2[b]! + c1[b]! * 0.01)) b = a; if (b >= 0) won = b; }
    const forced = o.force?.[kind]; if (forced) { const a = mt.answers.findIndex((x) => x.id === forced); if (ok[a]) won = a; }
    // those who lost, and those who do not obey
    const by = custom ? [] : form === 'all' ? (speaker[won]! >= 0 ? [speaker[won]!] : []) : seats.who.slice(); let handsAll = 0, handsGo = 0; nT.fill(0); awayT.fill(0);
    for (const p of voters) { const asked = !custom && ((form === 'all' && comes(p)) || form === 'hears' || (form === 'five' && table[p]! >= 0 && seats.who.some((q) => table[q] === table[p]))); const loss = custom ? 0 : W[p * A + pick[p]!]! - W[p * A + won]!; goes[p] = K.going + K.goSeat * seatTie[p]! + (asked ? K.goAsked : 0) - loss - K.goWeary * weary[p]! + (ownAir?.(p) ? K.goOwn : 0); H[p * A + 5] = loss; H[p * A + 4] = asked ? 1 : 0; if (table[p]! >= 0) nT[table[p]!]! += 1; }
    if (needsHands && !o.obey) for (let it = 0; it < 20; it += 1) { let changed = 0; aw2.fill(0); for (const p of voters) if (table[p]! >= 0) { const t = table[p]!; if (goes[p]! - (K.goTable * awayT[t]!) / Math.max(1, nT[t]!) < -0.2) aw2[t]! += 1; } for (let t = 0; t < 2100; t += 1) if (aw2[t] !== awayT[t]) { awayT[t] = aw2[t]!; changed += 1; } if (!changed) break; }
    let stay = 0; for (const p of voters) { const h = Math.max(0.05, hand[p]!); handsAll += h; const g = goes[p]! - (table[p]! >= 0 ? (K.goTable * awayT[table[p]!]!) / Math.max(1, nT[table[p]!]!) : 0); const k = !needsHands || o.obey || g >= 0 ? 1 : g >= -0.2 ? 0.5 : 0; handsGo += h * k; if (k === 0) stay += 1; }
    const share = handsAll > 0 ? handsGo / handsAll : 1; decidedHands = custom && !o.obey ? Math.max(share, 0.9) : share;
    const ev = put(kind, custom ? 0 : great ? 2 : 1, cause, who, { a: won, first: c1, final: c2, hands: decidedHands, form, by, n: voters.length, x: { custom, stay, second, speaker: speaker.slice(0, na), wins: { ...wins } } });
    res.taken[kind]![won]! += 1;
    if (!custom) {
      for (const p of voters) { const loss = H[p * A + 5]!; if (loss > 0.0001) { if (!off.has('seat')) seatTie[p] = clamp(seatTie[p]! - K.seatLoss * loss * skin[p]! * (H[p * A + 4] ? 0.5 : 1), -1, 1); } else if (!off.has('seat')) seatTie[p] = clamp(seatTie[p]! + K.seatGain, -1, 1); }
      stoodTogether(voters, won);
      if (kind !== 'who') { lastSix[slot] = { win: [wins.all, wins.five, wins.one, wins.one2, wins.hears], first: 0, kind, a: won, ev, form }; for (const p of live) hist[p * 6 + slot] = -1; for (const p of voters) hist[p * 6 + slot] = first[p]!; slot = (slot + 1) % 6; if (decidedHands < 0.6) { orderPoor = m; orderPoorEv = ev; } }
    }
    if (kind !== 'who') { if (!r || r.a !== won) rec[kind] = { a: won, n: 1, first: m, m, out: K.wentFine, taken: false, ev }; else { r.n += 1; r.m = m; r.ev = ev; if (r.out < 0) { r.out = K.wentFine; } if (r.n >= K.customAt && !r.taken && c1[won] / voters.length >= K.customShare && !off.has('custom')) { r.taken = true; res.customs += 1; put('custom', 1, [ev], [], { x: { kind, a: won } }); } if (r.taken) { let old = 0; for (const p of voters) if (born[p]! < r.first - 96 && late[p]! <= r.first) old += 1; if (old / voters.length < K.customWitness) { r.taken = false; r.n = 2; r.first = m; put('asked anew', 1, [ev], [], { x: { kind, a: won, why: 'witness' } }); } } } }
    askedAt[kind] = m; for (let a = 0; a < A; a += 1) ok[a] = true;
    return won;
  }
  /** Whoever stood where I stood grows closer. Whoever took from me what I wanted grows colder. Opinions stay. */
  function stoodTogether(voters: readonly number[], won: number): void {
    if (off.has('sides')) return; for (const p of voters) isVoter[p] = 1;
    for (const p of voters) { const mine = pick[p]!, loss = mine === won ? 0 : Math.max(0, W[p * A + mine]! - W[p * A + won]!); for (let j = p * T; j < p * T + T; j += 1) { const q = tw[j]!; if (q < 0 || !isVoter[q]) continue; if (pick[q] === mine) tv[j] = Math.min(1, tv[j]! + K.sideWarm * (1 - tv[j]!)); else if (loss > 0 && pick[q] === won) tv[j] = Math.max(-1, tv[j]! - K.sideCool * Math.min(0.5, loss) * skin[p]! * (isKin(p, q) ? 0.5 : 1)); } }
    for (const p of voters) isVoter[p] = 0;
  }
  const isVoter = i8();
  /** An evening for eighty, a week for a thousand: who still comes when everybody is asked. */
  const evening = (n: number) => (0.5 + 0.03 * n) / 20;
  const comes = (p: number) => K.comeBase + K.goSeat * seatTie[p]! - 0.5 * weary[p]! - evening(live.length) > 0;
  function talk(voters: readonly number[], na: number, rounds: number): void {
    if (off.has('talk')) return;
    for (let round = 0; round < rounds; round += 1) {
      sumT.fill(0); nT.fill(0); for (const p of voters) { const t = table[p]!; if (t >= 0) { nT[t]! += 1; for (let a = 0; a < na; a += 1) sumT[t * A + a]! += W[p * A + a]!; } }
      for (const p of voters) {
        const t = table[p]!; let ws = t >= 0 ? 0.1 * (nT[t]! - 1) : 0; const b = p * A; for (let a = 0; a < na; a += 1) W2[b + a] = t >= 0 ? 0.1 * (sumT[t * A + a]! - W[b + a]!) : 0;
        if (!off.has('ties')) for (let j = p * T; j < p * T + T; j += 1) { const q = tw[j]!, v = tv[j]!; if (q < 0 || !grown(q) || jail[q]! >= m) continue; if (v <= 0.1) continue; const w = v; ws += w; for (let a = 0; a < na; a += 1) W2[b + a]! += w * W[q * A + a]!; }
        if (ws > 0) for (let a = 0; a < na; a += 1) W2[b + a] = (1 - K.talk) * W[b + a]! + (K.talk * W2[b + a]!) / ws; else for (let a = 0; a < na; a += 1) W2[b + a] = W[b + a]!;
      }
      for (const p of voters) for (let a = 0; a < na; a += 1) W[p * A + a] = W2[p * A + a]!;
    }
  }
  const decidersOf = (ev: number, e: number): [number, number][] => { const x = entries[ev]; if (!x) return []; return x.form === 'all' ? (x.by.length ? [[x.by[0]!, e * 0.8], [SEAT, e * 0.5]] : [[SEAT, e * 0.5]]) : [[SEAT, e]]; };
  const risk = (c: number) => 1 - exp(-4 * c);
  function sentence(ev: number, p: number): void {
    res.sentences += 1; const g = weightOf(p, 50, 0.5, 1); const name = blameOf(p, g, [[SEAT, 0.7]], 1); addMark(p, ev, 50, g, name, name === SEAT ? [0, -0.6, 0, 0] : [0, 0, 0, 0], false);
    for (const q of live) if (q !== p && grown(q) && (tie(q, p) > 0.3 || isKin(q, p))) { const g2 = weightOf(q, 50, 0.5, 0.4); const n2 = blameOf(q, g2, [[SEAT, 0.7]], 1); if (n2 === SEAT) addMark(q, ev, 50, g2, SEAT, [0, -0.6, 0, 0], false); }
  }
  function moveRows(): void { // who has no bed looks for one
    const c = i32(rows); for (const p of live) if (row[p]! >= 0) c[row[p]!]! += 1;
    for (const p of live) { const r = row[p]!; if (!rGone[r] && c[r]! <= 12) continue; let b = -1, bn = 12; for (let x = 0; x < rows; x += 1) if (!rGone[x] && c[x]! < bn) { bn = c[x]!; b = x; } if (b < 0 && rGone[r]) { bn = 1e9; for (let x = 0; x < rows; x += 1) if (!rGone[x] && c[x]! < bn) { bn = c[x]!; b = x; } } if (b >= 0) { c[r]! -= 1; c[b]! += 1; row[p] = b; } }
  }
  function seamBreaks(r: number): void {
    const sig = rSign[r]!, signed = sig >= 0 && m - rSignAt[r]! <= 36, jolted = lastEv.quake !== undefined && m - entries[lastEv.quake]!.m <= 3;
    const br = put('break', 1, [signed ? sig : -1, jolted ? lastEv.quake! : lastEv.storm !== undefined && m - entries[lastEv.storm]!.m <= 6 ? lastEv.storm : -1, parts < 1 ? lastEv['craft lost'] ?? -1 : -1], [], { n: r, x: { parts: parts >= 1, strain: rStrain[r] } });
    rBroke[r] = br; rStrain[r] = 0.3; rShut[r] = m + 3; rMend[r] = -1; air -= 5; if (signed) { wentWrong('wall', 36); rSign[r] = -1; }
    const inside = (sleepers[r] ?? []).filter((p) => alive[p] && L(2, m, own[p]!) < 0.08); const bed = (sleepers[r] ?? []).filter((p) => alive[p]);
    const why: [number, number][] = []; if (signed) why.push(...decidersOf(sig, 0.9)); else if (parts < 1) why.push(sky.ships ? [HOME, 0.6] : [NOBODY, 0]); if (lastEv.watch !== undefined && !signed && watchFull < 0.95) why.push([SEAT, 0.4]);
    if (!inside.length) { strike(br, 'break', 0.2, [], bed, why, { plain: true, dare: signed ? -0.5 : 0 }); return; }
    // whoever stands there
    const isIn = new Set(inside); const ks = live.filter((p) => alive[p] && grown(p) && trade[p] === 1 && !isIn.has(p)); const pool = ks.length ? ks : live.filter((p) => alive[p] && grown(p) && !isIn.has(p)); if (!pool.length) { die(inside, 'air', [br]); return; }
    let k = pool[0]!; for (const p of pool) if (L(3, m, own[p]!) < L(3, m, own[k]!)) k = p;
    const theirs = (p: number, h: number) => { let s = 0; for (const q of inside) s += (tie(p, q) + 0.1 + (isKin(p, q) ? 0.3 : 0)) * h; return clamp(s, -1, 1); };
    const li = (p: number, a: number) => { const l = MATTERS.door!.answers[a]!.lean; return K.wLean * (l[0] * view[p * 4]! + l[1] * view[p * 4 + 1]! + l[2] * view[p * 4 + 2]! + l[3] * view[p * 4 + 3]! - bow(l)); };
    let goer = -1, gv = -99; for (const p of live) if (alive[p] && !isIn.has(p) && grown(p) && p !== k && (trade[p] === 1 || trade[p] === 2 || inside.includes(mate[p]!) || inside.some((q) => mom[q] === p || dad[q] === p))) { const v = li(p, 1) - K.wHarm * risk(0.15) + K.wTheirs * theirs(p, risk(0.85)) + 0.2; if (v > gv) { gv = v; goer = p; } }
    const can = [true, goer >= 0 && gv > 0, air > 30]; const w = [0, 1, 2].map((a) => { const r2 = rec.door; let v = li(k, a) - K.wTheirs * theirs(k, risk([0.85, 0.25, 0.1][a]!)) - (a === 1 && goer >= 0 ? K.wTheirs * tie(k, goer) * risk(0.15) : 0) - (a === 2 ? K.wHarm * clamp((65 - air) / 50, 0, 1) : 0); if (r2 && r2.a === a) v += K.wLast * r2.out * nameBy[m - r2.m]!; return v + K.wLuck * (2 * L(4, m, a) - 1); });
    let won = 0, sec = -1; for (let a = 1; a < 3; a += 1) if (can[a] && w[a]! > w[won]!) won = a; for (let a = 0; a < 3; a += 1) if (can[a] && a !== won && (sec < 0 || w[a]! > w[sec]!)) sec = a;
    if ((o.turn === res.firstMatters.length || o.turnKind === 'door') && sec >= 0) won = sec; res.firstMatters.push({ m, kind: 'door', a: won, second: sec }); const fo = o.force?.door; if (fo) { const a = MATTERS.door!.answers.findIndex((x) => x.id === fo); if (can[a]) won = a; }
    res.taken.door![won]! += 1; res.matters += 1; const ev = put('door', 2, [br], inside, { a: won, by: [k], form: seats.form, x: { goer: won === 1 ? goer : -1, second: sec, alone: true } });
    const die1 = [0.85, 0.25, 0.1][won]!; const dead = inside.filter((p) => L(5, m, own[p]!) < die1); const back = inside.filter((p) => !dead.includes(p)); air -= [-3, 1, 20][won]!;
    if (won === 1 && L(6, m, own[goer]!) < 0.15) dead.push(goer); rec.door = { a: won, n: 1, first: m, m, out: dead.length ? -1 : 0.5, taken: false, ev };
    if (won === 1) back.push(goer); const thank = won === 1 && alive[goer] && !dead.includes(goer) ? goer : won === 2 ? k : -1;
    if (won === 0) why.unshift([k, 0.8]);
    if (dead.length) { const d = die(dead, 'air', [ev, br]); res.losses.life! += dead.length; strike(d, 'death', dead.length > 1 ? 0.7 : 0.5, dead, back, why, { shut: won === 0, thank, dare: signed ? -0.5 : 0 }); bury(); }
    else { entries[ev]!.x.saved = true; strike(ev, 'break', 0.5, [], back, signed ? why : [], { shut: won === 0, thank }); }
  }
  function sleepOnWatch(): void {
    if (o.calm && m >= o.calm[0] && m < o.calm[1]) return;
    for (const p of live) if (trade[p] === 1 && grown(p) && stand[p]! < 2 && L(7, m, own[p]!) < breaks(weary[p]!, K.sleepW, K.sleepT)) {
      const sl = put('slept', 1, [ration.ev, lastEv.dark !== undefined && darkRule.on ? darkRule.ev : -1], [p], { x: { w: weary[p] } }); air -= 2;
      if (L(8, m, own[p]!) >= K.sleepKills) continue; let v = -1; for (const q of live) if (q !== p && (v < 0 || L(9, m, own[q]!) < L(9, m, own[v]!))) v = q; if (v < 0) continue;
      const d = die([v], 'watch', [sl]); res.losses.life! += 1; wentWrong('watch', 24); const old = rec.watch && m - rec.watch.m < 48 && rec.watch.a === 2 ? decidersOf(rec.watch.ev, 0.6) : [];
      strike(d, 'death', 0.5, [v], [], [[p, 0.9], [SEAT, 0.4 + 0.5 * weary[p]!], ...old]); bury(); looks();
      if (!alive[p]) return;
      const a = decide('watch', [d], (h) => { for (const q of live) { h[q * A] = q === p ? 0.5 : 0.04; h[q * A + 1] = trade[q] === 1 ? 0 : 0.05; h[q * A + 2] = trade[q] === 1 ? 0.02 : 0.08; } }, null, [p]); const ev = lastEv.watch!;
      if (a === 0) { trade[p] = 0; skill[p] = 0.35; joinCrew(p); sentence(ev, p); } else if (a === 1) roster = m + 120;
      return;
    }
  }
  function takeFood(): void {
    if (food < 10) return; // an empty store cannot be robbed
    for (const p of live) {
      if (!grown(p)) continue; const u = Math.max(0.3, meas[p]!);
      take[p] = Math.max(0, take[p]! + 0.3 * Math.max(0, 1 - got[p]! / u) + 0.1 * Math.max(0, topPlate - got[p]!) + 0.02 * Math.max(0, -seatTie[p]!) - 0.02);
      if (take[p]! < 0.2 || L(10, m, own[p]!) >= breaks(take[p]!, K.takeW, K.takeT)) continue;
      take[p] = 0.2; food -= 10; if (L(11, m, own[p]!) >= 0.4) { put('missing', 0, [ration.ev], []); continue; }
      let v = -1; for (const q of live) if (q !== p && grown(q) && table[q] !== table[p] && (v < 0 || L(12, m, own[q]!) < L(12, m, own[v]!))) v = q; if (v < 0) continue;
      const t = put('taken', 1, [ration.ev], [p, v]); const wr = { by: p, to: v, ev: t, open: true }; wrongs.push(wr); res.wrongs += 1; strike(t, 'taking', 0.15, [], [v], [[p, 0.9]], { plain: true }); warm(v, p, -0.3); looks();
      const a = decide('taking', [t], (h) => { for (const q of live) { if (q === p) { h[q * A] = 0.17; h[q * A + 1] = 0.35; h[q * A + 2] = 0.5; } else if (q === v) { h[q * A + 3] = 0.35; h[q * A] = 0.05; } h[q * A + 2]! += 0.05; } }, null, [p, v]); const ev = lastEv.taking!;
      if (a === 0) { good[p] = m + 6; if (tie(v, p) > -0.35) { wr.open = false; warm(v, p, 0.2); res.made += 1; put('made good', 1, [ev], [p, v]); } }
      else if (a === 1) { mute[p] = m + 6; table[p] = -1; for (const q of live) if (tie(q, p) !== 0) warm(q, p, -0.3); } else if (a === 2) jail[p] = m + 3;
      if (a < 3) sentence(ev, p); return;
    }
  }
  let topPlate = 1;
  const plate = (p: number): number => {
    if (ration.rule < 0) return 1; const child = m - born[p]! < 192, w = trade[p]! >= 0 && trade[p]! <= 2; const r = ration.rule === 0 ? 0.7 : ration.rule === 1 ? (w ? 0.9 : 0.5) : ration.rule === 2 ? (child ? 1 : 0.6) : 1; return 1 - (1 - r) * ration.hands;
  };
  const whoCause: number[] = []; let lastBad = -1;
  /** Who decides now? All are asked, by the present way of counting. People take the form that would have served them. */
  function whoDecides(cause: number[], empty: boolean, onlyAsk = false): number {
    looks(); const voters = live.filter((p) => grown(p) && jail[p]! < m); if (voters.length < 2) return 0; const na = 6, top = topPeople(2); if (off.has('looked')) { const x = fiveVoices(); top[0] = x[0]!; top[1] = x[1] ?? x[0]!; }
    const five = fiveVoices(); const sits: number[][] = [[], five, [top[0]!], [top[1] ?? top[0]!], [top[0]!], seats.who]; for (let a = 0; a < 6; a += 1) ok[a] = true; ok[5] = !empty; if (seats.form === 'all') ok[0] = m === 0; // what was just brought down does not come back the same evening
    if (top.length < 2) ok[3] = false;
    const lk = key(key(luckSeed, 399), m), winOf = [0, 1, 2, 3, 4, seats.form === 'all' ? 0 : seats.form === 'five' ? 1 : seats.form === 'one' ? 2 : 4]; const like = f(6), served = f(6);
    let went = 0, wn = 0; for (const x of lastSix) if (x && x.form === seats.form && m - entries[x.ev]!.m < 96) { went += entries[x.ev]!.x.bad ? -1 : 0.2; wn += 1; } if (wn) went /= wn; const nowAt = winOf[5]!;
    for (const p of voters) {
      let ls = 0, ss = 0, n = 0;
      for (let a = 0; a < na; a += 1) if (ok[a]) { like[a] = seatLike(sits[a]!, p); let s = 0, c = 0; for (let j = 0; j < 6; j += 1) if (lastSix[j] && hist[p * 6 + j]! >= 0) { c += 1; if (lastSix[j]!.win[winOf[a]!] === hist[p * 6 + j]) s += 1; } served[a] = c ? s / c : 0.5; ls += like[a]!; ss += served[a]!; n += 1; }
      const at = [K.atAll, K.atFive, K.atOne, K.atOne, K.atHears, seats.form === 'all' ? K.atAll : seats.form === 'five' ? K.atFive : seats.form === 'one' ? K.atOne : K.atHears], hv = view[p * 4 + 1]!; // the nearest form, not the farthest
      for (let a = 0; a < na; a += 1) W[p * A + a] = ok[a] ? K.whoHand * (at[a]! * hv - (at[a]! * at[a]!) / 2) + K.whoServed * (served[a]! - ss / n) + K.whoLiking * (like[a]! - ls / n) + (winOf[a] === nowAt ? K.whoWent * went * (0.6 + 0.8 * weary[p]!) : 0) - (winOf[a] === 0 ? K.whoEvening * evening(live.length) : 0) + (a === 5 ? K.whoSame + 0.3 * seatTie[p]! : 0) + K.wLuck * (2 * uni(key(lk, own[p]! ^ (a * 7919))) - 1) : -9;
      first[p] = best(p, na);
    }
    if (onlyAsk) { let other = 0; const c = f(6); for (const p of voters) if (first[p] !== 5) { other += 1; c[first[p]!]! += 1; } for (let a = 0; a < 6; a += 1) ok[a] = true; return other / voters.length; }
    talk(voters, na, 3); const c1 = new Array(6).fill(0), c2 = new Array(6).fill(0); for (const p of voters) { pick[p] = best(p, na); c1[first[p]!] += 1; c2[pick[p]!] += 1; }
    // first how, then who: two names for one seat do not split its votes
    const saved = new Map<number, number>(); for (const p of voters) if (pick[p] === 3) { saved.set(p, 3); pick[p] = 2; if (W[p * A + 2]! < W[p * A + 3]!) W[p * A + 2] = W[p * A + 3]!; }
    let won = tally(voters, na, counting, ok[5] ? 5 : 1), second = -1; for (const [p, a] of saved) pick[p] = a; if (won === 2 && c2[3] > c2[2]) won = 3; for (let a = 0; a < na; a += 1) if (ok[a] && a !== won && (second < 0 || c2[a] > c2[second])) second = a;
    if ((o.turn === res.firstMatters.length || o.turnKind === 'who') && second >= 0) won = second; res.firstMatters.push({ m, kind: 'who', a: won, second }); const fo = o.force?.who; if (fo) { const a = MATTERS.who!.answers.findIndex((x) => x.id === fo); if (ok[a]) won = a; }
    res.taken.who![won]! += 1; res.matters += 1; if (c1[won] / voters.length < 0.5) res.under += 1; if (counting) { const x = tally(voters, na, 'most', 1), y = tally(voters, na, 'second', 1); res.ways[0]! += 1; if (x !== y) res.ways[1]! += 1; }
    const was = seats.form; const form: Form = won === 5 ? was : won === 0 ? 'all' : won === 1 ? 'five' : won === 4 ? 'hears' : 'one'; const who = won === 5 ? seats.who : sits[won]!;
    const ev = put('who', 2, cause, who, { a: won, first: c1, final: c2, form: 'all', n: voters.length, by: [], x: { was, form, second, gone: seatGone.splice(0) } }); if (form !== was) res.formChanges += 1;
    seats.form = form; seats.who = who.slice(); seats.since = m; for (let a = 0; a < 6; a += 1) ok[a] = true;
    if (won !== 5) for (const p of live) seatTie[p] = off.has('seat') ? 0.1 : clamp(0.5 * seatLike(seats.who, p), -1, 1); stoodTogether(voters, won); anySeatMark = -99; askedAt.who = m; whoCause.length = 0; whoCause.push(ev); orderPoor = -99; return 1;
  }
  function risings(): void {
    if (off.has('rising') || m - anySeatMark > 3 || (o.calm && m >= o.calm[0] && m < o.calm[1])) { if (rising >= 0) endRising(); else for (const p of live) stand[p] = 0; return; } // a whiff of discontent passes, and the hands come back
    looks(); const voters = live.filter((p) => grown(p) && jail[p]! < m && !seats.who.includes(p)); const all = Math.max(1, voters.length); let n = 0; for (const p of voters) if (stand[p] === 2) n += 1; const before = n;
    nTab.fill(0); sTab.fill(0); for (const p of voters) if (table[p]! >= 0) { nTab[table[p]!]! += 1; if (stand[p] === 2) sTab[table[p]!]! += 1; }
    const airFear = air < 15 ? K.riseAir : 0;
    for (let it = 0; it < 20; it += 1) { let ch = 0; for (const p of voters) { if (stand[p] === 2) continue; const t = table[p]!; const r = -seatTie[p]! + (t >= 0 ? (K.riseTable * sTab[t]!) / Math.max(1, nTab[t]!) : 0) + (K.riseTown * n) / all - (K.riseBase - K.riseDare * view[p * 4 + 2]!) - airFear - (failedAt[p]! > -900 ? K.riseTired * power(0.5, (m - failedAt[p]!) / 36) : 0); if (r > 0) { stand[p] = 2; n += 1; if (t >= 0) sTab[t]! += 1; ch += 1; } else stand[p] = r > -0.15 ? 1 : 0; } if (!ch) break; }
    if (n < Math.max(3, K.riseLeast * all) && rising < 0) { for (const p of voters) if (stand[p] === 2) stand[p] = 1; return; } if (rising < 0) { // somebody has to begin, and it is whoever carries a fresh wrong
      let b = -1, bv = 0, seatMark = -1; for (const p of voters) if (stand[p] === 2) for (let j = p * M; j < p * M + M; j += 1) if (mEv[j]! >= 0 && mName[j] === SEAT && mKind[j] !== 60 && !mTold[j] && m - mAt[j]! <= 3 && mG[j]! > bv) { bv = mG[j]!; b = p; seatMark = mEv[j]!; }
      if (b < 0) { for (const p of voters) if (stand[p] === 2) stand[p] = 1; return; } rising = m; risingEv = put('rising', 2, [seatMark, lastEv.who ?? -1], [b, ...voters.filter((p) => stand[p] === 2 && p !== b).slice(0, 4)], { n, by: seats.who.slice(), form: seats.form }); }
    entries[risingEv]!.n = Math.max(entries[risingEv]!.n ?? 0, n);
    // it holds as long as those who did not rise can fill the posts that cannot stand empty
    let warmN = 0, warmS = 0; for (const q of seats.who) for (let j = q * T; j < q * T + T; j += 1) if (tw[j]! >= 0 && tv[j]! > 0.2 && grown(tw[j]!) && !seats.who.includes(tw[j]!)) { warmN += 1; if (stand[tw[j]!] === 2) warmS += 1; }
    let w = 0, g = 0; for (const p of live) if (grown(p) && stand[p]! < 2) { const h = strength(p); if (trade[p] === 1) w += h; else if (trade[p] === 0) g += h; }
    let rest = 0; for (const p of live) if (grown(p) && stand[p]! < 2 && trade[p] !== 1) rest += strength(p); const out = w + 0.15 * rest < 0.8 * (K.watch0 + K.watchP * live.length) || g + 0.2 * (rest - g) < (0.5 * live.length) / (sky.fed * K.fed) || n > 0.5 * all;
    if (seats.who.length && warmN > 0 && warmS > warmN / 2) fall('stepped down', n, all); else if (out && n > before * 0 + 1 && n / all > 0.15) fall('thrown out', n, all);
    else if (m - rising >= 3) endRising();
  }
  const strength = (p: number) => { const a = ageOf(p); return (a < 10 ? 0 : a < 16 ? 0.25 : a < 65 ? 1 : a < 75 ? 0.6 : a < 83 ? 0.3 : 0) * (1 - 0.4 * weary[p]!); };
  const nTab = i32(1100), sTab = i32(1100);
  const failedAt = i32().fill(-999);
  function endRising(): void {
    if (rising < 0) return; rising = -99; const who: number[] = []; for (const p of live) if (stand[p] === 2) who.push(p); if (!who.length) { for (const p of live) stand[p] = 0; return; }
    res.failed += 1; const ev = put('rising failed', 2, [risingEv], who.slice(0, 5), { n: who.length, by: seats.who.slice(), form: seats.form });
    for (const p of who) { const g = weightOf(p, 60, 0.4, 1); addMark(p, ev, 60, g, SEAT, [0, -0.6, 0, 0], false); seatTie[p] = clamp(seatTie[p]! - 0.1, -1, 1); failedAt[p] = m; } for (const p of live) stand[p] = 0; anySeatMark = -99;
    // a large one that fails is still heard: the town is asked who decides
    if (who.length >= K.riseHeard * live.filter(grown).length && m - (askedAt.who ?? -99) > 6) whoDecides([ev], false);
  }
  function fall(how: string, n: number, all: number): void {
    const who: number[] = []; for (const p of live) if (stand[p] === 2) who.push(p); const ev = put('fell', 3, [risingEv], seats.who.slice(), { n, by: who.slice(0, 6), form: seats.form, x: { how, all } });
    res.falls += 1; res.fallMonths.push(m); lastFall = m; res.after.push({ m, days, w: live.reduce((s, p) => s + weary[p]!, 0) / live.length }); for (const p of seats.who) fallen.set(p, m); for (const p of live) stand[p] = 0; rising = -99; anySeatMark = -99; whoDecides([ev], true);
  }
  // ---- one month
  /** What nobody knows any more is done at half worth, by whoever tries. */
  const eff = (p: number) => (trade[p]! >= 0 && cap[trade[p]!] === 0.5 ? K.lostCraft : 0.5 + 0.7 * skill[p]!);
  const supply = f(6), needs = f(6), goodAt = f(6); let calmNow = false;
  function month(): void {
    calmNow = !!o.calm && m >= o.calm[0] && m < o.calm[1]; const P = live.length;
    // who grows up, who dies
    const old: number[] = [], mishap: number[] = [], ill: number[] = []; const mis = sky.mishap[m]!, sick = sky.ill[m]!;
    for (const p of live) {
      const a = ageOf(p); const u = L(13, m, own[p]!); const base = 0.0008 * (1 + weary[p]!), aged = 0.000022 * exp(0.098 * a) * (1 + weary[p]!);
      if (u < aged / 12) old.push(p); else if (u > 1 - base / 12) mishap.push(p); else if (mis > 0 && grown(p) && a < 70 && L(14, m, own[p]!) < mis * 1.4) mishap.push(p); else if (sick && L(15, m, own[p]!) < 0.0025 * (a > 60 || a < 3 ? 4 : 1) * (1 + weary[p]!)) ill.push(p);
      if (m - born[p]! === 192) comeOfAge(p);
    }
    for (const b of blowsAt[m] ?? []) if (!(calmNow && b.kind === 'storm')) { const ev = put(b.kind, b.size >= 3 ? 1 : 0, [], [], { n: b.size, x: { text: b.text } }); if (b.kind === 'storm' && b.size >= 3) strike(ev, 'storm', 0.1, [], [], [], {}); }
    if (old.length) { const d = die(old, 'age', []); strike(d, 'death', 0.4, old, [], [], { onlyNear: true }); }
    if (mishap.length) { const d = die(mishap, 'mishap', []); strike(d, 'death', 0.5, mishap, [], [], { onlyNear: P > 200 }); }
    if (ill.length) { const d = die(ill, 'illness', [lastEv.illness ?? -1]); strike(d, 'death', ill.length > 1 ? 0.7 : 0.5, ill, [], [], { onlyNear: P > 200 }); }
    bury(); if (live.length < 4) return;
    // births
    const N = live.length; beds = 0; for (let r = 0; r < rows; r += 1) if (!rGone[r] && (rShut[r]! < m) && !(darkRule.on && darkRule.row === r)) beds += 12; beds = Math.max(6, beds);
    if (N < 1000 && next < CAP - 40) for (let i = 0; i < N; i += 1) {
      const p = live[i]!, q = mate[p]!; if (q < 0 || !woman[p] || woman[q] || m - lastBirth[p]! < 24) continue; const a = ageOf(p); if (a < 20 || a >= 42) continue;
      if (L(16, m, own[p]!) < (K.births / 12) * (1 - weary[p]!) * Math.min(1, beds / N) * Math.min(1, 0.25 + days / 120)) { lastBirth[p] = m; const c = addPerson(m, p, q, row[p]!); put('birth', 0, [], [c, p, q]); }
    }
    group();
    // views of today, and what settles
    const part = off.has('anchor') ? [1, 1, 1] : K.goodSettle;
    for (const p of live) {
      const b = p * 4, a = m - born[p]! < 300 ? 0 : m - born[p]! < 600 ? 1 : 2; let x0 = 0, x1 = 0, x2 = 0, x3 = 0;
      for (let j = p * M; j < p * M + M; j += 1) { if (mEv[j]! < 0) continue; const g = m - mAt[j]!; if (g > 90) continue; const now = feelBy[g]!, lost = g > 0 ? (feelBy[g - 1]! - now) * part[a]! : 0, k = j * 4; const y0 = mP[k]!, y1 = mP[k + 1]!, y2 = mP[k + 2]!, y3 = mP[k + 3]!; x0 += y0 * now; x1 += y1 * now; x2 += y2 * now; x3 += y3 * now; if (lost) { lean[b]! += lost * y0; lean[b + 1]! += lost * y1; lean[b + 2]! += lost * y2; lean[b + 3]! += lost * y3; } }
      for (let d = 0; d < 4; d += 1) lean[b + d] = clamp(lean[b + d]!, -1, 1);
      view[b] = clamp(lean[b]! + x0, -1, 1); view[b + 1] = clamp(lean[b + 1]! + x1, -1, 1); view[b + 2] = clamp(lean[b + 2]! + x2, -1, 1); view[b + 3] = clamp(lean[b + 3]! + x3, -1, 1);
    }
    economy(); if (live.length < 4) return;
    ties(); if (m % 3 === 0) { looks(); if (!off.has('told')) tell(); season(); }
    if (!off.has('told') && m % 3 !== 0) tell();
    // blows on the seams, the watch, the store
    for (let r = 0; r < rows; r += 1) if (!rGone[r] && !calmNow && uni(key(key(key(skySeed, 5), m), r)) < breaks(rStrain[r]!, 0.12, 1)) { seamBreaks(r); if (live.length < 4) return; }
    sleepOnWatch(); takeFood(); if (live.length < 4) return;
    matters(); risings(); ship(); mends();
  }
  function comeOfAge(p: number): void { let t = 0, b = -9; for (let x = 0; x < 6; x += 1) { const l = (needs[x]! + 0.3) / (supply[x]! + 0.3); if (l > b) { b = l; t = x; } } trade[p] = t; skill[p] = 0.3; joinCrew(p); late[p] = born[p]!; supply[t]! += 0.8; const q = byDad[p] ? dad[p]! : mom[p]!; if (q >= 0 && table[p] !== table[q] && table[p]! < 0) table[p] = table[q]!; }
  function economy(): void {
    const N = live.length; supply.fill(0); let all = 0, small = 0, guard = 0; const lost = meeting / 180; meeting = 0; const shorter = m < shortUntil ? 0.93 : 1;
    for (const p of live) { let h = strength(p) * (1 - Math.min(0.4, lost)) * shorter; if (m - born[p]! < 120) small += 1; if (stand[p] === 2) h = 0; else if (stand[p] === 1) h *= 0.5; if (jail[p]! > m) { h = 0; guard += 0.5; } if (pupil[p]! > m) h *= 0.5; if (good[p]! > m) h *= 1.1; hand[p] = h; all += h; const t = trade[p]!; if (t >= 0) supply[t]! += h * eff(p); }
    days = food / N; const fed = sky.fed * K.fed, hungerPush = days < 120 ? 1 + (120 - days) / 360 : 1;
    let cnt = 0; for (let r = 0; r < rows; r += 1) if (!rGone[r] && rStrain[r]! > K.mendAt) cnt += 1;
    let dig = 0, wallJob = 0; for (const j of jobs) { if (j.kind === 'wall') wallJob += Math.min(j.left, 12 * j.speed); else dig += Math.min(j.left, 10 * j.speed); }
    needs[0] = (N / fed) * hungerPush; needs[1] = (K.watch0 + K.watchP * N) * (m < roster ? 1.2 : 1); needs[2] = (cnt * K.mend) / 6 + (panels < 0.95 ? N / 40 : 0); needs[3] = 1 + N / 100; needs[4] = 0.1 * small + guard; needs[5] = dig;
    need = needs[0]! + needs[1]! + needs[2]! + needs[3]! + needs[4]! + needs[5]! + wallJob; have = Math.max(1, all);
    // the surplus helps elsewhere at .6, but not on the watch
    const use = f(6); let pool = 0; for (let t = 0; t < 6; t += 1) { use[t] = Math.min(supply[t]!, needs[t]!); pool += Math.max(0, supply[t]! - needs[t]!) * K.elsewhere; }
    use[0]! -= wallJob * 0.9; { const w = Math.max(0, needs[1]! - use[1]!); let g = Math.min(pool * K.strange, w); use[1]! += g; pool -= g / K.strange; const more = Math.min(use[0]! * 0.8, (w - g) / K.strange); if (more > 0) { use[0]! -= more; use[1]! += more * K.strange; } } for (const t of days < 120 ? [0, 4, 2, 3, 5] : [4, 2, 0, 3, 5]) { const w = Math.max(0, needs[t]! - use[t]!), g = Math.min(pool, w); use[t]! += g; pool -= g; } if (days < K.storeMax) use[0]! += pool; if (days < 90) { const k = clamp((90 - days) / 45, 0, 1); for (const [t, part] of [[5, 0.9], [3, 0.5], [2, 0.6]] as const) { const g = use[t]! * part * k; use[t]! -= g; use[0]! += g * K.elsewhere; } } use[0] = Math.max(0, use[0]!);
    watchFull = use[1]! / needs[1]!; for (let t = 0; t < 6; t += 1) if (supply[t]! < (t === 1 ? 1 : 0.8) * needs[t]! && t !== 5) lackFor[t]! += t === 1 ? 3 : 1; else lackFor[t] = 0;
    // power
    const light = calmNow ? 1 : sky.light[m]!; panels = Math.max(0.1, panels - K.panelWear - (calmNow ? 0 : 0.03 * Math.min(6, sky.burnt[m]!) * (40 / Math.max(40, N)))); parts = Math.max(0, parts - (calmNow ? 0 : Math.min(4, sky.burnt[m]!)));
    const pw = Math.min(1, light * (0.15 + 0.85 * panels) * 1.05); cropShare = 1; homeShare = 1; let shop = 1; darkRule.row = -1;
    if (pw < 0.85 && !darkRule.on) { darkRule.on = true; darkRule.ev = -1; }
    if (pw >= 0.9) darkRule.on = false; if (pw < 0.85 && darkRule.on && darkRule.ev < 0) askDark(pw);
    if (pw < 1) { const [c, h, s] = shareOut(darkRule.on ? darkRule.rule : 0, pw); if (darkRule.on && darkRule.rule === 3) darkRule.row = darkRow(); cropShare = clamp(c, 0, 1); homeShare = clamp(h, 0, 1); shop = clamp(s, 0, 1); }
    // food, air, parts
    const seedCut = m - seedLeft <= 12 ? 0.67 : 1; glass = glass === 0 ? use[0]! : use[0]! > glass ? glass + 0.04 * (use[0]! - glass) : glass * 0.997; const yieldOf = clamp(power(Math.max(0.2, glass / Math.max(0.5, use[0]!)), K.glass), 0.8, 1.45); food += use[0]! * fed * yieldOf * 30 * cropShare * (calmNow ? 1 : sky.harvest[m]!) * seedCut; food = Math.min(food, K.storeMax * N);
    if (watchFull >= 0.999) air = Math.min(60, air + 3); else air = Math.max(0, air - 20 * (1 - watchFull)); air = Math.max(0, air);
    let craft = 0; for (const p of live) if (trade[p] === 3) craft = Math.max(craft, skill[p]!); const q = craft > 0.5 ? craft : paper[3] ? 0.25 : 0; parts = Math.min(40 + N / 20, parts + K.parts * use[3]! * q * shop * sky.made[m]!);
    // seams, and the word that is not passed on
    let cold = 0, tiesN = 0; for (const p of live) if (trade[p] === 1 || trade[p] === 2) for (let j = p * T; j < p * T + T; j += 1) if (tw[j]! >= 0 && crewOf[tw[j]!] === crewOf[p]) { tiesN += 1; if (tv[j]! < -0.3) cold += 1; }
    const fill = calmNow ? 0 : sky.fill * K.fill * sky.wear[m]! * (1 + (tiesN ? (0.5 * cold) / tiesN : 0)); let mendHands = use[2]!;
    if (sky.jolt[m]! > 0 && !calmNow) { let left = sky.jolt[m]!; for (let k = 0; k < 5 && left > 0; k += 1) { const r = Math.floor(rows * uni(key(key(key(skySeed, 6), m), k))); rStrain[r]! += Math.min(0.25, left); left -= 0.25; } }
    if (panels < 0.95 && parts >= N / 40) { const h = Math.min(mendHands, N / 40); mendHands -= h; const gain = (0.03 * h) / (N / 40); panels = Math.min(1, panels + gain); parts -= (gain * N) / 60; }
    const queue: number[] = []; for (let r = 0; r < rows; r += 1) if (!rGone[r]) { rStrain[r]! += fill; if (rStrain[r]! > K.mendAt || rMend[r]! >= 0) queue.push(r); } queue.sort((a, b) => rStrain[b]! - rStrain[a]! || a - b);
    for (const r of queue) { if (mendHands <= 0) break; if (rMend[r]! < 0) rMend[r] = K.mend; const h = Math.min(mendHands, rMend[r]!, 15); rMend[r]! -= h; mendHands -= h; if (rMend[r]! <= 0.01) { rMend[r] = -1; if (parts >= 1) { parts -= 1; rStrain[r] = 0.1; } else rStrain[r] = 0.45; rSign[r] = -1; } }
    // plates
    let sum = 0; topPlate = 0; for (const p of live) { got[p] = plate(p); if (jail[p]! > m) got[p]! *= 0.9; sum += got[p]!; if (got[p]! > topPlate) topPlate = got[p]!; } const share = food >= sum * 30 ? 1 : food / (sum * 30); food = Math.max(0, food - sum * 30); hungry = share < 1 ? hungry + 1 : 0; if (share < 1) { topPlate *= share; if (hungry === 1) put('empty', 2, [lastEv.food !== undefined && m - entries[lastEv.food]!.m < 24 ? lastEv.food : -1, lastEv.storm !== undefined && m - entries[lastEv.storm]!.m < 12 ? lastEv.storm : -1, lastEv.blight !== undefined && m - entries[lastEv.blight]!.m < 12 ? lastEv.blight : -1]); }
    const starved: number[] = [], frozen: number[] = [], choked: number[] = []; const crowd = Math.max(0, N / beds - 1);
    let newest: number[] | null = null; if (crowdRule === 2 && crowd > 0) { newest = live.filter(grown).sort((a, b) => late[b]! - late[a]! || born[b]! - born[a]!).slice(0, Math.ceil(N - beds)); for (const p of newest) flag[p] = 1; }
    const work = K.loadWork * clamp(need / have - 0.8, 0, K.workMax) * (m < shortUntil ? 0.7 : 1), coldNow = sky.cold[m]! + (1 - homeShare);
    for (const p of live) {
      got[p]! *= share; const age = m - born[p]!; if (age >= 96 && age <= 240) { measN[p]! += 1; meas[p] = clamp(off.has('measure') || mom[p]! < 0 ? 1 : meas[p]! + (got[p]! - meas[p]!) / Math.max(1, measN[p]!), 0.5, 1); }
      const frail = age < 36 || age > 780 ? 2 : 1; const hr = (share < 1 ? 0.15 * (1 - got[p]!) : 0.04 * Math.max(0, 0.7 - got[p]!)) * frail; if (hr > 0 && L(17, m, own[p]!) < hr) starved.push(p); else if (air <= 0 && L(18, m, own[p]!) < 0.2) choked.push(p); else if (coldNow > 0.5 && L(19, m, own[p]!) < 0.015 * (coldNow - 0.5) * frail) frozen.push(p);
      const alone = table[p]! < 0 || (tables[table[p]!]?.length ?? 0) < 2;
      const load = K.loadBase + work * (age >= 192 ? 1 : 0.3) - (m < roster && trade[p] === 1 ? 0.1 : 0) - (m < shortUntil ? 0.05 : 0) + K.loadHunger * Math.max(0, 1 - got[p]! / meas[p]!) + K.loadCrowd * (newest ? (flag[p] ? Math.min(2, crowd * 3 + 0.5) : 0) : crowd) + (alone ? K.loadAlone : 0) + K.loadCold * coldNow * (darkRule.row >= 0 ? 0.8 : 1) + (sky.ill[m]! ? 0.1 : 0) + grief[p]!;
      const d = K.wear * (load - weary[p]!); weary[p] = off.has('wearyAll') ? 0.3 : clamp(weary[p]! + (d > 0 ? d * skin[p]! : d), 0, 1); grief[p]! *= griefHalf[p] === 4 ? 0.8409 : griefHalf[p] === 12 ? 0.9439 : 0.9857;
    }
    if (newest) for (const p of newest) flag[p] = 0;
    // skill goes toward the best hands that still live
    goodAt.fill(0); for (const p of live) if (trade[p]! >= 0 && skill[p]! > goodAt[trade[p]!]!) goodAt[trade[p]!] = skill[p]!;
    // whoever was once taught beside their own work steps in
    if (m > 0) for (let t = 0; t < 6; t += 1) if (goodAt[t]! <= 0.5 && cap[t] === 1) { let b = -1; for (const p of live) if (learnt[p] === t && trade[p] !== t && pupil[p]! <= m && ageOf(p) < 70 && (b < 0 || born[p]! > born[b]!)) b = p; if (b >= 0) { trade[b] = t; skill[b] = 0.6; goodAt[t] = 0.6; joinCrew(b); put('stepped in', 2, [learntEv[b]!, lastDeathOf[t]!], [b], { n: t }); } }
    for (let t = 0; t < 6; t += 1) if (goodAt[t]! <= 0.5 && cap[t] === 1 && m > 0) { cap[t] = 0.5; res.losses.craft! += 1; put('craft lost', 3, [lastEv['last hands'] ?? -1, lastDeathOf[t]!], [], { n: t }); } else if (goodAt[t]! > 0.5) cap[t] = 1;
    for (const p of live) { const t = trade[p]!; if (t >= 0) { const top = cap[t] === 1 ? goodAt[t]! : 0.5; if (skill[p]! < top) skill[p] = Math.min(top, skill[p]! + 0.01); } }
    if (starved.length) { res.losses.life! += starved.length; wentWrong('food', 24); const seed = m - seedLeft <= 24; const d = die(starved, 'hunger', [ration.ev, lastEv.empty ?? -1]); const rk = ration.ev >= 0 ? decidersOf(ration.ev, seed ? 0.8 : ration.rule === 1 ? 0.7 : 0.4) : [[SEAT, 0.35] as [number, number]]; strike(d, 'death', starved.length > 1 ? 0.7 : 0.5, starved, [], rk, {}); }
    if (choked.length) { res.losses.life! += choked.length; const d = die(choked, 'no air', [lastEv.slept ?? -1, lastEv.rising ?? -1]); strike(d, 'death', 0.7, choked, [], [[SEAT, 0.6]], {}); }
    if (frozen.length) { res.losses.life! += frozen.length; wentWrong('dark', 12); const d = die(frozen, 'cold', [darkRule.ev]); strike(d, 'death', frozen.length > 1 ? 0.7 : 0.5, frozen, [], darkRule.ev >= 0 ? decidersOf(darkRule.ev, 0.6) : [], {}); }
    bury();
  }
  const lastDeathOf = i32(6).fill(-1);
  const darkRow = () => { let b = 0, bn = 1e9; for (let r = 0; r < rows; r += 1) if (!rGone[r]) { const n = sleepers[r]?.length ?? 0; if (n < bn) { bn = n; b = r; } } return b; };
  /** Who gets how much of the power, crops, homes, and workshop, once the air has its part. */
  function shareOut(r: number, pw: number): [number, number, number] {
    const x = Math.max(0, pw - 0.15); if (r === 0) return [x / 0.85, x / 0.85, x / 0.85];
    if (r === 1) { const h = Math.min(1, x / 0.25), y = Math.max(0, x - 0.25), c = Math.min(1, y / 0.45); return [c, h, Math.max(0, y - 0.45) / 0.15]; }
    if (r === 2) { const c = Math.min(1, x / 0.45), y = Math.max(0, x - 0.45), h = Math.min(1, y / 0.25); return [c, h, Math.max(0, y - 0.25) / 0.15]; }
    const left = 1 - 1 / Math.max(2, rows), hh = 0.25 * left, h = Math.min(1, x / (hh + 0.25)), y = Math.max(0, x - h * hh); return [Math.min(1, y / 0.45), h, Math.max(0, y - 0.45) / 0.15];
  }
  function askDark(pw: number): void {
    if (days > K.darkAsk) { darkRule.rule = 1; return; } // with a full store the crops can wait, and nobody has to be asked
    looks(); const dr = darkRow(); const pain = [0, 1, 2, 3].map((r) => { const [c, h, s] = shareOut(r, pw); return 0.45 * clamp((90 * (1 - c)) / (days + 30), 0, 1) + 0.2 * (1 - h) + 0.05 * (1 - s); }); const cause = panels < 0.8 ? (parts < 1 ? lastEv['craft lost'] ?? -1 : lastEv.flare ?? -1) : lastEv.storm ?? -1;
    darkRule.rule = decide('dark', [cause], (h) => { for (const p of live) for (let a = 0; a < 4; a += 1) h[p * A + a] = pain[a]! + (a === 3 && row[p] === dr ? 0.45 : 0) + (a === 1 && trade[p] === 3 ? 0.1 : 0); }, null, [], false); darkRule.ev = lastEv.dark!;
    if (darkRule.rule === 3) { const inR = sleepers[dr] ?? []; strike(darkRule.ev, 'dark', 0.2, [], inR, decidersOf(darkRule.ev, 0.7), { plain: true, share: -0.4 }); }
  }
  const far4 = (p: number, q: number) => { const a = p * 4, b = q * 4; return (Math.abs(view[a]! - view[b]!) + Math.abs(view[a + 1]! - view[b + 1]!) + Math.abs(view[a + 2]! - view[b + 2]!) + Math.abs(view[a + 3]! - view[b + 3]!)) / 4; };
  const goalOf = (p: number, q: number, kin: boolean) => clamp(K.goal0 - K.goalDist * far4(p, q) - (K.goalWeary * (weary[p]! + weary[q]!)) / 2 + (kin ? K.goalKin : 0), -0.8, 0.9);
  function ties(): void {
    if (off.has('ties')) return; if (m % 3 === 0 && !off.has('seat')) { for (const p of live) if (grown(p)) seatTie[p]! += 3 * K.seatDrift * (seatLike(seats.who, p) - seatTie[p]!); }
    for (const p of live) {
      const t = table[p]!, c = crewOf[p]!, r = row[p]!, mp = mom[p]!, dp = dad[p]!;
      for (let j = p * T; j < p * T + T; j += 1) {
        const q = tw[j]!; if (q < 0) continue; const kin = mate[p] === q || mom[q] === p || dad[q] === p || (mp >= 0 && (mp === q || dp === q || mom[q] === mp || dad[q] === dp)); const h = (t >= 0 && table[q] === t ? 0.5 : 0) + (c >= 0 && crewOf[q] === c ? 0.3 : 0) + (row[q] === r ? 0.2 : 0);
        if (h > 0 || kin) tv[j]! += K.tieSpeed * Math.max(h, kin ? 0.2 : 0) * (goalOf(p, q, kin) - tv[j]!); else tv[j]! *= tv[j]! > 0 ? 0.9715 : 0.9885;
      }
      if (m - born[p]! < 48) continue; const u = L(20, m, own[p]!); const pool = u < 0.5 ? (t >= 0 ? tables[t] : undefined) : u < 0.8 ? (c >= 0 ? crews[c] : undefined) : sleepers[r]; if (!pool || pool.length < 2) continue;
      const q = pool[Math.floor(pool.length * L(21, m, own[p]!))]!; if (q === p || !alive[q]) continue; const g = goalOf(p, q, false); warm(p, q, K.meet * Math.sign(g)); warm(q, p, K.meet * Math.sign(g));
    }
  }
  /** Each tells the heaviest thing they carry to the warmest at the table who does not carry it. */
  function tell(who?: (p: number) => number): void {
    for (const p of live) {
      if (!grown(p)) continue; let b = -1, bv = 0.02; for (let j = p * M; j < p * M + M; j += 1) if (mEv[j]! >= 0) { const v = mG[j]! * nameBy[m - mAt[j]!]!; if (v > bv) { bv = v; b = j; } } if (b < 0) continue;
      let q = -1; if (who) q = who(p); else { const t = table[p]!; if (t < 0) continue; let tvb = 0.05; for (let j = p * T; j < p * T + T; j += 1) { const x = tw[j]!; if (x >= 0 && table[x] === t && tv[j]! > tvb && m - born[x]! > 144) { let has = false; for (let k = x * M; k < x * M + M; k += 1) if (mEv[k] === mEv[b]) has = true; if (!has) { tvb = tv[j]!; q = x; } } } }
      if (q >= 0) hear(q, b);
    }
  }
  function hear(q: number, b: number): void { for (let k = q * M; k < q * M + M; k += 1) if (mEv[k] === mEv[b]) return; const g = mG[b]! * nameBy[m - mAt[b]!]! * 0.4; if (g < 0.01) return; const h = [0, 0, 0, 0]; for (let d = 0; d < 4; d += 1) h[d] = Math.sign(mP[b * 4 + d]!) * 0.6; const was = anySeatMark; addMark(q, mEv[b]!, mKind[b]!, g, mName[b]!, h, true); anySeatMark = was; }
  function worth(p: number, t: number, joining: boolean): number { let s = 0; for (let j = p * T; j < p * T + T; j += 1) if (tw[j]! >= 0 && table[tw[j]!] === t) s += tv[j]!; return s / 4 - 0.25 * Math.max(0, (tables[t]?.length ?? 0) + (joining ? 1 : 0) - 10); }
  const leaveTable = (p: number) => { const t = table[p]!; if (t >= 0) { const l = tables[t]!; l.splice(l.indexOf(p), 1); } table[p] = -1; };
  const sit = (p: number, t: number) => { leaveTable(p); table[p] = t; (tables[t] ??= []).push(p); };
  const freeTable = () => { let t = 0; while (tables[t]?.length) t += 1; return t; };
  const nearV = f(T + 1), nearW = i32(T + 1), orderKey = f();
  function season(): void {
    const N = live.length, order = live.slice(); for (const p of live) orderKey[p] = L(22, m, own[p]!); order.sort((a, b) => orderKey[a]! - orderKey[b]!);
    if (!off.has('tables')) for (const p of order) {
      const age = m - born[p]!; if (age < 144) { const h1 = byDad[p] ? dad[p]! : mom[p]!, h2 = byDad[p] ? mom[p]! : dad[p]!, q = alive[h1] ? h1 : alive[h2] ? h2 : -1; /* a child eats with one of the two, by lot and not always with the mother */ if (q >= 0) { if (table[q] !== table[p]) { if (table[q]! >= 0) sit(p, table[q]!); else leaveTable(p); } continue; } }
      if (mute[p]! > m) continue; const t = table[p]!, room = 0.1 + 0.4 * weary[p]!; let b = -1, bv = room; if (t >= 0) { const v = worth(p, t, false) + 0.15; if (v >= bv) { bv = v; b = t; } }
      let nn = 0; for (let j = p * T; j < p * T + T; j += 1) { const v = tv[j]!; if (tw[j]! < 0 || v <= 0) continue; let k = nn; while (k > 0 && nearV[k - 1]! < v) { nearV[k] = nearV[k - 1]!; nearW[k] = nearW[k - 1]!; k -= 1; } nearV[k] = v; nearW[k] = tw[j]!; nn += 1; } const mine = t >= 0 ? worth(p, t, false) + 0.15 : -9;
      for (let k = 0; k < nn && k < 5; k += 1) { const q = nearW[k]!; const x = table[q]!; if (x >= 0 && x !== t && x !== b) { const v = worth(p, x, true); if (v > bv) { bv = v; b = x; } } }
      if (b === t && t >= 0) continue; if (b >= 0) { sit(p, b); continue; }
      // nobody's table is worth more than the room: two who like each other start one
      let mateFor = -1; for (let k = 0; k < nn; k += 1) { const v = nearV[k]!, q = nearW[k]!; if (v > 0.2 && table[q]! < 0 && mute[q]! <= m && m - born[q]! >= 144) { mateFor = q; break; } else if (v > 0.4 && t >= 0 && table[q] === t && tie(q, p) > 0.4 && worth(q, t, false) + 0.15 < 0.1 + 0.4 * weary[q]! && mine < room) { mateFor = q; break; } }
      if (mateFor >= 0) { const x = freeTable(); sit(p, x); sit(mateFor, x); } else if (t >= 0) leaveTable(p);
    }
    for (const p of live) { const t = table[p]!; if (t >= 0 && tables[t]!.length < 2) leaveTable(p); }
    // children take half from who raised them and half from whom they sat with
    for (const p of live) { const a = m - born[p]!; if (a < 48 || a > 192 || mom[p]! < 0) continue; const t = table[p]!; let n = 0; const s = [0, 0, 0, 0]; if (t >= 0) for (const q of tables[t]!) if (grown(q)) { n += 1; for (let d = 0; d < 4; d += 1) s[d]! += view[q * 4 + d]!; } if (n) { kidN[p]! += 1; for (let d = 0; d < 4; d += 1) kid[p * 12 + 4 + d]! += s[d]! / n; } const k = (a - 48) / 144; for (let d = 0; d < 4; d += 1) { const par = kid[p * 12 + d]!, tab = kidN[p] ? kid[p * 12 + 4 + d]! / kidN[p]! : par; lean[p * 4 + d] = clamp(par + ((par + tab) / 2 + kid[p * 12 + 8 + d]! - par) * k, -1, 1); }
      if (a >= 144 && a < 147 && !off.has('told')) for (const q of [mom[p]!, dad[p]!]) if (q >= 0 && alive[q]) { let b = -1, bv = 0; for (let j = q * M; j < q * M + M; j += 1) if (mEv[j]! >= 0) { const v = mG[j]! * nameBy[Math.min(1299, m - mAt[j]!)]!; if (v > bv) { bv = v; b = j; } } if (b >= 0) hear(p, b); } }
    // pairs. Whoever is alone looks beyond their own table
    { const free = live.filter((p) => mate[p]! < 0 && ageOf(p) >= 18 && ageOf(p) <= 45); if (free.length > 1 && !off.has('ties')) for (const p of free) { const q = free[Math.floor(free.length * L(29, m, own[p]!))]!; if (q !== p && !isKin(p, q)) { const g = goalOf(p, q, false); warm(p, q, 0.15 * Math.sign(g - 0.1)); warm(q, p, 0.15 * Math.sign(g - 0.1)); } } }
    for (const p of order) { if (mate[p]! >= 0) continue; const a = ageOf(p); if (a < 18 || a > 45) continue; let b = -1, bv = K.pairAt; for (let j = p * T; j < p * T + T; j += 1) { const q = tw[j]!; if (q < 0 || mate[q]! >= 0 || tv[j]! <= bv) continue; const c = ageOf(q); if (c < 18 || c > 45 || isKin(p, q) || tie(q, p) <= K.pairAt) continue; const fits = same[p] ? same[q] && woman[q] === woman[p] : !same[q] && woman[q] !== woman[p]; if (fits) { bv = tv[j]!; b = q; } } if (b >= 0) { mate[p] = b; mate[b] = p; if (row[p] !== row[b]) row[p] = row[b]!; put('pair', 0, [], [p, b], { x: { across: table[p] !== table[b] } }); } }
    if (beds - 12 > 1.25 * N && rows > 2) { let e = -1; for (let x = 0; x < rows; x += 1) if (!rGone[x] && (e < 0 || (sleepers[x]?.length ?? 0) < (sleepers[e]?.length ?? 0))) e = x; if (e >= 0) { rGone[e] = 1; rMend[e] = -1; put('closed row', 1, [lastEv.death ?? -1], [], { n: e }); } }
    moveRows();
    // crews and trades
    for (const p of live) { if (trade[p]! < 0) continue; let sour = false; for (let j = p * T; j < p * T + T; j += 1) if (tw[j]! >= 0 && tv[j]! < -0.4 && crewOf[tw[j]!] === crewOf[p]) sour = true; if (sour && L(23, m, own[p]!) < 0.5) { const was = crewOf[p]!; const others = new Set<number>(); for (const q of live) if (trade[q] === trade[p] && crewOf[q] !== was && crewOf[q]! >= 0) others.add(crewOf[q]!); let c = -1; for (const x of others) if ((crews[x]?.length ?? 0) < 12) { c = x; break; } if (c < 0 && (crews[was]?.length ?? 0) >= 6) { c = trade[p]!; while (others.has(c) || c === was) c += 6; } if (c >= 0) crewOf[p] = c; } }
    for (let t = 0; t < 5; t += 1) if (lackFor[t]! >= 3) { let ft = -1, fv = t === 1 || (t === 0 && days < 90) ? 0 : 0.9; for (let x = 0; x < 6; x += 1) if (x !== t && !(t === 0 && x === 1)) { const v = t === 1 ? supply[x]! : supply[x]! / Math.max(0.5, needs[x]!); if (v > fv && supply[x]! > 1.5) { fv = v; ft = x; } } if (ft < 0) continue;
      const l = live.filter((p) => trade[p] === ft && ageOf(p) < 65 && grown(p)).sort((a, b) => skill[a]! - skill[b]! || a - b); let moved = 0, asked = 0; for (const p of l) { if (moved >= Math.max(1, N / 80)) break; asked += 1; if (K.going + K.goSeat * seatTie[p]! - K.goWeary * weary[p]! - 0.15 > 0) { trade[p] = t; skill[p] = 0.35; joinCrew(p); moved += 1; } } if (!moved && asked) put('refused trade', 1, [lastEv.fell ?? lastEv.who ?? -1], l.slice(0, 3), { n: t }); }
    group();
    if (m % 6 === 0) measureCircles();
  }
  let bridge = -1; const A2b = f(90000), coldb = f(90000);
  const side = f(1100), side2 = f(1100); let apartness = 1;
  /** Do the tables fall into two halves that hardly know each other warmly? The halves are found by the ties alone. */
  function measureCircles(): void {
    const ids: number[] = []; tables.forEach((l, t) => { if (l && ids.length < 300 && l.filter(grown).length >= 2) ids.push(t); }); const nT2 = ids.length, idx = new Map(ids.map((t, i) => [t, i])), A2 = A2b.subarray(0, nT2 * nT2).fill(0), cold = coldb.subarray(0, nT2 * nT2).fill(0), deg = f(nT2), n = ids.map((t) => tables[t]!.filter(grown).length); let warmAll = 0, leave = 0, sum = 0, all = 0; for (const x of n) all += x;
    for (const p of live) { if (!grown(p)) continue; const a = idx.get(table[p]!); for (let j = p * T; j < p * T + T; j += 1) { const q = tw[j]!; if (q < 0 || !grown(q)) continue; const b = idx.get(table[q]!); if (tv[j]! > 0.3) { warmAll += 1; if (table[q] !== table[p]) leave += 1; } if (a === undefined || b === undefined) continue; const v = tv[j]!; if (v > 0.3) { A2[a * nT2 + b]! += v; A2[b * nT2 + a]! += v; deg[a]! += v; deg[b]! += v; sum += 2 * v; } else if (v < -0.1) { cold[a * nT2 + b]! -= v; cold[b * nT2 + a]! -= v; } } }
    res.crossShare = warmAll ? leave / warmAll : 0; if (m >= 48 && warmAll > 10 && leave / warmAll < 0.1) { apartRun += 6; if (apartRun >= 12) res.apart += apartRun === 12 ? 12 : 6; } else apartRun = 0;
    if (m < 60 || nT2 < 3 || sum <= 0) return;
    // the two halves: the leading direction of who is tied to whom beyond what chance gives, colds pushing apart
    for (let a = 0; a < nT2; a += 1) side[a] = (side[a] || 0) * 0 + (uni(key(17, ids[a]!)) - 0.5); for (let it = 0; it < 16; it += 1) { let dot = 0; for (let a = 0; a < nT2; a += 1) dot += deg[a]! * side[a]!; let big = 0; for (let a = 0; a < nT2; a += 1) { let s = 0; for (let b = 0; b < nT2; b += 1) s += (A2[a * nT2 + b]! - cold[a * nT2 + b]!) * side[b]!; s = s - (deg[a]! * dot) / sum + deg[a]! * side[a]!; side2[a] = s; big = Math.max(big, Math.abs(s)); } for (let a = 0; a < nT2; a += 1) side[a] = big > 0 ? side2[a]! / big : 0; }
    let n1 = 0, d1 = 0, across = 0; for (let a = 0; a < nT2; a += 1) { if (side[a]! > 0) { n1 += n[a]!; d1 += deg[a]!; } for (let b = 0; b < nT2; b += 1) if (side[a]! > 0 !== side[b]! > 0) across += A2[a * nT2 + b]!; }
    const chance = (2 * d1 * (sum - d1)) / sum; apartness = chance > 0 ? across / chance : 1; res.gap = apartness; const small = Math.min(n1, all - n1); const two = small >= Math.max(5, 0.2 * all) && apartness < K.partAt;
    if (two) { split += 1; whole = 0; } else if (apartness > K.joinAt || small < 0.15 * all) { whole += 1; split = 0; } else { split = Math.max(0, split - 1); whole = Math.max(0, whole - 1); }
    if (isParted) res.partedMonths += 6;
    if (!isParted && split >= 2) { isParted = true; res.parted += 1; const half = (c: boolean) => { const l: number[] = []; ids.forEach((t, i) => { if (side[i]! > 0 === c) l.push(...tables[t]!.filter(grown)); }); return l; }; let A1 = half(true), B1 = half(false); if (B1.length > A1.length) [A1, B1] = [B1, A1];
      // what stands between them: the matter on which the two sides wanted different things most
      let bestD = 0, bestEv = -1; for (let j = 0; j < 6; j += 1) { const x = lastSix[j]; if (!x || m - entries[x.ev]!.m > 60) continue; /* a matter of decades ago parts nobody today */ const share = (l: number[]) => { const c = f(6); let k = 0; for (const p of l) { const h = hist[p * 6 + j]!; if (h >= 0) { c[h]! += 1; k += 1; } } return c.map((v) => v / Math.max(1, k)); }; const a = share(A1), b = share(B1); let d = 0; for (let q = 0; q < 6; q += 1) d += Math.abs(a[q]! - b[q]!) / 2; if (d > bestD) { bestD = d; bestEv = x.ev; } }
      const topOf = (l: number[]) => l.reduce((a, b) => (look[b]! > look[a]! ? b : a), l[0]!); const d2 = f(4); for (const p of A1) for (let d = 0; d < 4; d += 1) d2[d]! += view[p * 4 + d]! / A1.length; for (const p of B1) for (let d = 0; d < 4; d += 1) d2[d]! -= view[p * 4 + d]! / B1.length;
      const lostBridge = bridge >= 0 && !alive[bridge] ? entries.findLast((e) => e.kind === 'death' && e.who.includes(bridge))?.id ?? -1 : -1;
      partEv = put('parted', 2, [bestD > 0.35 ? bestEv : -1, lostBridge], [topOf(A1), topOf(B1)], { n: all, x: { sizes: [A1.length, B1.length], diff: [...d2], gap: bestD } }); }
    else if (isParted && whole >= 2) { isParted = false; res.joined += 1; const c = entries.findLast((e) => e.id > partEv && e.m >= m - 12 && ((e.kind === 'pair' && e.x?.across) || (e.kind === 'good' && e.a === 0) || (e.kind === 'door' && e.a === 1))); put('joined', 2, [c?.id ?? -1, partEv], c?.who.slice(0, 2) ?? []); }
    if (!isParted) { let b = -1, bv = 0; for (const p of live) { if (!grown(p)) continue; let v = 0; for (let j = p * T; j < p * T + T; j += 1) if (tw[j]! >= 0 && tv[j]! > 0.3 && table[tw[j]!] !== table[p]) v += tv[j]!; if (v > bv) { bv = v; b = p; } } bridge = b; }
    // old wrongs: they end by a tie that grows warm again, or with one of the two
    for (const w of wrongs) if (w.open) { if (!alive[w.by] || !alive[w.to]) w.open = false; else if (tie(w.to, w.by) > 0.1 && m - entries[w.ev]!.m > 12) { w.open = false; res.made += 1; put('made up', 1, [w.ev], [w.by, w.to]); } }
  }
  let lastNet = 0, lastDays = 200, badOrder = false;
  function matters(): void {
    let asked = 0; const N = live.length; days = food / N; lastNet = 0.7 * lastNet + 0.3 * (days - lastDays); lastDays = days; if (ration.rule >= 0 && days >= 90) ration = { rule: -1, until: -1, hands: 1, ev: -1 };
    const murmur = !off.has('murmur') && m % 12 === 7 && m - (askedAt.who ?? -99) >= 24 && whoDecides([], false, true) > K.murmur;
    const empty = seats.form !== 'all' && (seats.who.length === 0 || (seats.form === 'five' && seats.who.length < 3)); const hall = seats.form === 'all' && m - emptyHall <= 1 && m - (askedAt.who ?? -99) >= 24; const poor = m - orderPoor <= 1 && m - anySeatMark <= 3 && m - (askedAt.who ?? -99) > 6;
    if (empty || (seats.form === 'five' && m - seats.since >= 48) || poor || hall || murmur) { const c = empty ? [seatDeath] : poor ? [orderPoorEv] : hall ? [put('empty hall', 1, [], [])] : murmur ? [put('murmur', 1, [lastBad], [])] : []; whoDecides(c, empty); asked += 1; }
    looks();
    // the wall that can wait
    let wr = -1; for (let r = 0; r < rows; r += 1) if (!rGone[r] && rStrain[r]! > K.mendAt + 0.1 && rMend[r]! < 0 && m - rSignAt[r]! > 12 && (wr < 0 || rStrain[r]! > rStrain[wr]!)) wr = r;
    if (wr >= 0 && !jobs.some((j) => j.kind === 'wall') && asked < 2) {
      asked += 1; const r = wr, bed = new Set(sleepers[r] ?? []), left = rows - rGone.reduce((a, b) => a + b, 0); ok[2] = left > 1;
      const chance = clamp(0.12 * (rStrain[r]! + 0.2), 0.03, 0.2); const a = decide('wall', [parts < 1 ? lastEv['craft lost'] ?? -1 : lastEv.storm ?? -1], (h) => { for (const p of live) { h[p * A] = trade[p] === 0 || trade[p] === 2 ? 0.12 : 0.04; h[p * A + 1] = bed.has(p) ? risk(chance) : 0.05; h[p * A + 2] = bed.has(p) ? 0.55 : clamp(N / Math.max(12, beds - 12) - 1, 0, 1) * 0.5; } }, (p) => bed.has(p)); const ev = lastEv.wall!;
      if (a === 0) { jobs.push({ kind: 'wall', row: r, left: K.mend, speed: Math.max(0.1, decidedHands), ev }); } else if (a === 1) { rSign[r] = ev; rSignAt[r] = m; } else { rGone[r] = 1; res.losses.row! += 1; strike(ev, 'break', 0.25, [], sleepers[r] ?? [], decidersOf(ev, 0.7), { plain: true, share: -0.3 }); moveRows(); group(); }
    }
    if (days < K.foodAsk && ration.rule < 0 && m - (askedAt.food ?? -99) >= 4 && asked < 2) {
      asked += 1; ok[3] = m - seedLeft > 120; const net = lastNet, r0 = net < -0.5 ? clamp(1 - days / -net / 12, 0.05, 1) * 0.9 : 0.1; const c = lastEv.blight !== undefined && m - entries[lastEv.blight]!.m < 9 ? lastEv.blight : lastEv.storm !== undefined && m - entries[lastEv.storm]!.m < 12 ? lastEv.storm : -1;
      const a = decide('food', [c], (h) => { for (const p of live) { const u = meas[p]!, w = trade[p]! >= 0 && trade[p]! <= 2, ch = !grown(p); const cut = (r: number) => (Math.max(0, u - r) / u) * 1.33; h[p * A] = cut(0.7) + 0.3 * r0; h[p * A + 1] = cut(w ? 0.9 : 0.5) + 0.25 * r0; h[p * A + 2] = cut(ch ? 1 : 0.6) + 0.35 * r0; h[p * A + 3] = 0.12 + 0.5 * r0; h[p * A + 4] = r0; } }, null); const ev = lastEv.food!;
      if (a === 3) { seedLeft = m; food += 40 * N; res.losses.seed! += 1; } if (a < 3) { ration = { rule: a, until: 90, hands: decidedHands, ev }; const less = live.filter((p) => m - born[p]! >= 96 && plate(p) < 0.68); if (a > 0) strike(ev, 'food', 0.25, [], less, decidersOf(ev, 0.6), { plain: true, share: -0.6 }); else strike(ev, 'food', 0.12, [], [], [], { plain: true, share: 0.4 }); } else ration = { rule: a, until: 90, hands: 1, ev };
    }
    if (N / beds > 1.05 && m - (askedAt.beds ?? -99) >= 24 && asked < 2) {
      asked += 1; const crowd = N / beds - 1; const last = new Set(live.filter(grown).sort((a, b) => late[b]! - late[a]! || a - b).slice(0, Math.ceil(N - beds)));
      const a = decide('beds', [lastEv.wall !== undefined && entries[lastEv.wall]!.a === 2 ? lastEv.wall : lastEv.birth ?? -1], (h) => { for (const p of live) { h[p * A] = trade[p] === 5 ? 0.2 : 0.08; h[p * A + 1] = Math.min(1, 0.04 + crowd); h[p * A + 2] = last.has(p) ? 0.95 : 0.05; } }, null); const ev = lastEv.beds!; crowdRule = a;
      if (a === 0) { const n = clamp(Math.ceil((N * 1.1 - beds) / 12), 1, 8); jobs.push({ kind: 'dig', row: -1, left: K.dig * n, speed: Math.max(0.1, decidedHands), ev }); } else if (a === 2) strike(ev, 'beds', 0.2, [], [...last], decidersOf(ev, 0.6), { plain: true, share: -0.5 });
    }
    if (m % 6 === 0 && asked < 2) for (let t = 0; t < 6; t += 1) {
      const know = live.filter((p) => trade[p] === t && skill[p]! > 0.5); if (!(know.length === 1 && ageOf(know[0]!) >= 50) && !(know.length === 2 && know.every((p) => ageOf(p) >= 50))) continue; const q = 'last' + t; if (m - (askedAt[q] ?? -999) < 60) continue; askedAt[q] = m;
      if (pupilOf[t]! > m) continue; const lh = put('last hands', 1, [lastDeathOf[t]!], know, { n: t }); ok[2] = sky.ships; ok[1] = !paper[t]; const young = live.filter((p) => grown(p) && trade[p] !== t && ageOf(p) < 35).sort((a, b) => supply[trade[b]!]! / Math.max(1, needs[trade[b]!]!) - supply[trade[a]!]! / Math.max(1, needs[trade[a]!]!) || ageOf(a) - ageOf(b)).slice(0, 2); ok[0] = young.length > 0; if (+ok[0] + +ok[1] + +ok[2] < 1) { for (let x = 0; x < A; x += 1) ok[x] = true; break; }
      const a = decide('craft', [lh], (h) => { for (const p of live) { h[p * A] = young.includes(p) ? 0.3 : 0.1; h[p * A + 1] = know.includes(p) ? 0.1 : 0.03; h[p * A + 2] = know.includes(p) ? 0.25 : 0.05; h[p * A + 3] = t === 3 || t === 1 ? 0.25 : 0.15; } }, null, know); const ev = lastEv.craft!; entries[ev]!.x.t = t;
      if (a === 0) { for (const p of young) { learnt[p] = t; learntEv[p] = ev; pupil[p] = m + 36; } pupilOf[t] = m + 36; entries[ev]!.who = [...know, ...young]; } else if (a === 1) paper[t] = 1; else if (a === 2) wantTrade = t; group(); break;
    }
    if (days > K.goodYear && need / have < 0.8 && sky.light[m] === 1 && m - (askedAt.good ?? -99) >= 12 && asked < 2) {
      const a = decide('good', [lastEv.birth ?? -1], (h) => { for (const p of live) { h[p * A + 1] = 0.25 * weary[p]!; h[p * A + 2] = trade[p] === 5 ? 0.15 : 0.05; } }, null, [], true); const ev = lastEv.good!;
      if (a === 0) { food = Math.max(0, food - 25 * N); for (const p of live) weary[p] = Math.max(0, weary[p]! - 0.15); const l = live.slice().sort((x, y) => L(24, m, own[x]!) - L(24, m, own[y]!)); for (let i = 0; i < l.length; i += 10) { const g = l.slice(i, i + 10); for (const p of g) for (let k = 0; k < 5; k += 1) { const q = g[Math.floor(g.length * L(25 + k, m, own[p]!))]!; if (q !== p) { const x = goalOf(p, q, false); warm(p, q, 0.04 * x + 0.05); warm(q, p, 0.04 * x + 0.05); } } } const at = new Map(l.map((p, i) => [p, i])); if (!off.has('told')) tell((p) => { const i = at.get(p)!; return l[i % 10 === 9 ? i - 1 : i + 1] ?? -1; }); strike(ev, 'good', 0.15, [], live, [], { plain: true, share: 0.3, here: 0.3 }); }
      else if (a === 2) jobs.push({ kind: 'beauty', row: -1, left: 20 * Math.max(1, N / 80), speed: Math.max(0.1, decidedHands), ev }); else if (a === 3) shortUntil = m + 6;
    }
  }
  const pupilOf = i32(6), learnt = i8().fill(-1), learntEv = i32().fill(-1); let wantTrade = -1;
  function mends(): void {
    for (let i = jobs.length - 1; i >= 0; i -= 1) { const j = jobs[i]!; j.left -= Math.min(j.left, (j.kind === 'wall' ? 12 : 10) * j.speed); if (j.left > 0.01) continue; jobs.splice(i, 1);
      if (j.kind === 'wall') { if (!rGone[j.row]) { rStrain[j.row] = parts >= 1 ? 0.1 : 0.3; if (parts >= 1) parts -= 1; else panels = Math.max(0.1, panels - 0.08); rMend[j.row] = -1; rSign[j.row] = -1; } }
      else if (j.kind === 'dig') { const n = Math.max(1, Math.round((entries[j.ev]!.x.rows = clamp(Math.ceil((live.length * 1.1 - beds) / 12), 1, 8)))); for (let k = 0; k < n && rows < 390; k += 1) { rStrain[rows] = 0; rows += 1; } crowdRule = 1; put('dug', 1, [j.ev], [], { n }); moveRows(); group(); }
      else { benches += 1; res.bench += 1; const b = put('built', 1, [j.ev], []); const l = live.filter((p) => trade[p] === 5); for (const p of l) for (const q of l) if (p !== q && tie(p, q) !== 0) warm(p, q, 0.05); strike(b, 'good', 0.15, [], live.filter(grown), [], { plain: true, here: 0.6 }); } }
  }
  function ship(): void {
    const n = sky.ship[m]!; if (n < 0) return; food += 60 * 40; parts = Math.min(40, parts + 10); const came: number[] = [];
    for (let i = 0; i < n; i += 1) { const p = addPerson(m - Math.round((22 + 20 * L(40, m, i)) * 12), -1, -1, 0); let t = 0, b = -9; for (let x = 0; x < 6; x += 1) { const l = (needs[x]! + 0.3) / (supply[x]! + 0.3); if (l > b) { b = l; t = x; } } if (i === 0 && wantTrade >= 0) { t = wantTrade; wantTrade = -1; } trade[p] = t; skill[p] = 0.7; joinCrew(p); supply[t]! += 0.8; came.push(p); let c = 1e9; for (let r = 0; r < rows; r += 1) if (!rGone[r] && (sleepers[r]?.length ?? 0) < c) { c = sleepers[r]?.length ?? 0; row[p] = r; } }
    const goers: number[] = []; if (o.leave !== false && m > 12) { const out = new Set<number>(); const l = live.filter((p) => grown(p) && !came.includes(p)).sort((a, b) => L(41, m, own[a]!) - L(41, m, own[b]!)); for (let it = 0; it < 2; it += 1) for (const p of l) { if (out.has(p) || out.size >= 8) continue; const best3 = [0, 0, 0]; for (let j = p * T; j < p * T + T; j += 1) if (tw[j]! >= 0 && !out.has(tw[j]!)) { const v = tv[j]!; if (v > best3[0]!) { best3[2] = best3[1]!; best3[1] = best3[0]!; best3[0] = v; } else if (v > best3[1]!) { best3[2] = best3[1]!; best3[1] = v; } else if (v > best3[2]!) best3[2] = v; } let sh = 0; const t = table[p]!; if (t >= 0) { for (const q of tables[t]!) if (out.has(q)) sh += 1; sh /= tables[t]!.length; } const wish = -0.5 * view[p * 4 + 3]! + 0.6 * weary[p]! - (0.8 * (best3[0]! + best3[1]! + best3[2]!)) / 3 - 0.3 * seatTie[p]! + 0.3 * sh; if (wish > 0.35) out.add(p); } goers.push(...out); }
    const s = put('landed', came.length || goers.length ? 1 : 0, [], came, { n: came.length }); if (goers.length) { for (const p of goers) { alive[p] = 0; if (mate[p]! >= 0) mate[mate[p]!] = -1; } gone = true; res.losses.left! += goers.length; put('left', 1, [s, lastEv.fell !== undefined && m - entries[lastEv.fell]!.m < 24 ? lastEv.fell : -1], goers); bury(); } else group();
  }
  // ---- the years
  const blowsAt: Record<number, typeof sky.blows> = {}; for (const b of sky.blows) (blowsAt[b.m] ??= []).push(b);
  function measure(): void {
    const g = live.filter(grown); const c = [0, 0, 0, 0], s = [0, 0, 0, 0]; for (const p of g) for (let d = 0; d < 4; d += 1) c[d]! += lean[p * 4 + d]! / g.length; for (const p of g) for (let d = 0; d < 4; d += 1) s[d]! += (lean[p * 4 + d]! - c[d]!) ** 2 / g.length; res.centers.push(c); res.spreads.push(s.map(Math.sqrt)); res.popAt.push(live.length);
  }
  for (const p of live) for (let d = 0; d < 4; d += 1) view[p * 4 + d] = lean[p * 4 + d]!;
  o.probe?.({ W, pick, ok, tally, A, live, tie, warm, lean, view, weary, table, crewOf, row, mom, dad, skin });
  measure(); if (o.first === undefined) whoDecides([], true);
  for (m = 0; m < MONTHS; m += 1) {
    month(); if (live.length < 4) { res.alive = false; put('empty town', 3, [lastEv.death ?? -1], live.slice()); break; }
    air = clamp(air, 0, 60); food = Math.max(0, food);
    res.forms[seats.form] += 1; if ((m + 1) % 300 === 0) measure();
    for (const a of res.after) if (m - a.m === 12) { a.days12 = days; a.w12 = live.reduce((s, p) => s + weary[p]!, 0) / live.length; }
    o.watch?.({ m, res, live, food, days, air, parts, panels, rows, beds, need, have, woman, mate, weary, stand, anySeatMark, rising, entries, look, jail, seatTie, tables, lean, view, supply, needs, seats, tie, table, skill, trade, watchFull, rStrain, rGone, tw, tv, T, born, mEv, mName, mG, mAt, M, meas, grown, skin, grief });
  }
  res.months = m; res.pop = live.length < 4 ? 0 : live.length; res.lastForm = seats.form; res.people = next; while (res.popAt.length < 5) { res.popAt.push(res.pop); }
  return res;
}
