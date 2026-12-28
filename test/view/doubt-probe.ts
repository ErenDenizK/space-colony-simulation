import { readFileSync } from 'node:fs';
import { FOUNDING_REHEARSAL, sharedExperiment, SharedLife, withWorkUnderWay, lastStepDay } from '../../src/core/shared.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { RACK, piecesOn } from '../../src/view/objects/plots.ts';
import { isBehind } from '../../src/view/sites.ts';
import { panelsAt, panelsInYard } from '../../src/view/survey/panels.ts';
import { Living, placeOn, Watcher } from './living.ts';
export const RATE = 7 / 3600;
export const survey = JSON.parse(readFileSync('shared/founding-trial.json', 'utf8'));
export const place: any = { ...placeOn(sharedExperiment(FOUNDING_REHEARSAL).planet), survey };
export class World {
  life: SharedLife; living: Living; tally = new Map<string, { n: number; worst: number; first: string; w: string }>();
  prevMoving = new Map<string, any[]>(); prevRacks = new Map<string, any>(); prevCov = new Map<number, any>(); prevFig = new Map<number, any>();
  watcher: any; pictures = 0; ms = 0; hist = new Map<number, number[][]>();
  constructor(public r: number, day: number, watcher = false, public mutate: (s: any) => any = (s) => s) {
    this.life = new SharedLife({ ...FOUNDING_REHEARSAL, rehearsal: r });
    this.living = new Living(place, this.state(day), day, RATE);
    this.living.colony.near = { x: -53.5, z: -5 };
    if (watcher) this.watcher = new Watcher(this.living);
  }
  state(day: number): any { return this.mutate(structuredClone(withWorkUnderWay(this.life.on(lastStepDay(day))))); }
  stub: any = { sites: new Map(), jobs: new Map(), carts: { all: [] }, has: () => false, yard: null };
  get works(): any { return (this.living.colony as any).works ?? this.stub; }
  note(key: string, worst: number, text: string): void {
    const t = this.tally.get(key) ?? { n: 0, worst: -Infinity, first: text + ` day ${this.living.day.toFixed(4)}`, w: '' };
    t.n += 1; if (worst > t.worst) { t.worst = worst; t.w = text + ` day ${this.living.day.toFixed(4)}`; } this.tally.set(key, t);
  }
  run(seconds: number, extra: () => void = () => undefined): void {
    let left = seconds;
    while (left > 0) {
      if (this.living.isOld) this.living.grow(this.state(this.living.day));
      const s = Math.min(left, 2); left -= s;
      let t = performance.now();
      this.living.watch(s, () => { this.ms += performance.now() - t; this.pictures += 1; this.look(); extra(); t = performance.now(); });
    }
  }
  forget(): void { this.prevMoving.clear(); this.prevRacks.clear(); this.prevCov.clear(); this.prevFig.clear(); this.watcher?.lookAway(); }
  look(): void {
    const { living, works } = this; const { told, colony } = living; const people = living.people;
    const at = (o: any, s: number) => [o.x + Math.cos(o.heading) * Math.cos(o.roll ?? 0) * s, o.z - Math.sin(o.heading) * Math.cos(o.roll ?? 0) * s];
    const near = (o: any, long = 0) => { let b = Infinity; for (const p of people) for (const s of [0, .25, .5, .75, 1]) { const [x, z] = at(o, long * s); b = Math.min(b, Math.hypot(p.x - x!, p.z - z!)); if (!long) break; } return b; };
    const now = new Map<string, any[]>();
    for (const m of told.moving as any[]) { if (['walker', 'rover', 'bench', 'boulder', 'spoil-heap'].includes(m.kind)) continue; const k = `${m.kind} ${m.variant}`; now.set(k, [...(now.get(k) ?? []), m]); }
    if (this.prevMoving.size) for (const k of new Set([...now.keys(), ...this.prevMoving.keys()])) {
      const olds = [...(this.prevMoving.get(k) ?? [])]; const news = now.get(k) ?? []; const rest: any[] = [];
      const same = (a: any, b: any) => a.x === b.x && a.z === b.z && a.y === b.y && a.heading === b.heading && a.roll === b.roll && a.built === b.built;
      for (const n of news) { const i = olds.findIndex((o) => same(o, n)); if (i >= 0) olds.splice(i, 1); else rest.push(n); }
      const kind = k.split(' ')[0]!; const isBar = ['scaffold-stick', 'fork-part', 'rake', 'rammer', 'dolly', 'cloth-roll'].includes(kind);
      const long = isBar ? objectModel(kind as any, +k.split(' ')[1]!).width / 2 : 0;
      for (const n of rest) {
        const d = near(n, long);
        let best = -1, bd = Infinity; olds.forEach((o, i) => { const e = Math.hypot(o.x - n.x, o.z - n.z, o.y - n.y); if (e < bd) { bd = e; best = i; } });
        const lim = kind === 'cloth-act' || kind === 'porch' ? 12 : kind.startsWith('gear') || kind === 'cart' || ['dolly','rake','rammer','deck-lamp'].includes(kind) ? 4.2 : 2.2;
        if (best < 0) { if (d > lim) this.note(`appears alone ${kind}`, d, `${k} at ${n.x.toFixed(1)},${n.z.toFixed(1)}`); continue; }
        const o = olds.splice(best, 1)[0];
        if (d > lim) this.note(`moves alone ${kind}`, d, `${k} step ${bd.toFixed(3)} at ${n.x.toFixed(1)},${n.z.toFixed(1)}`);
        const mid = Math.hypot(at(o, long / 2)[0]! - at(n, long / 2)[0]!, at(o, long / 2)[1]! - at(n, long / 2)[1]!, n.y - o.y);
        if (mid > 0.5) this.note(`leaps ${kind}`, mid, `${k} at ${n.x.toFixed(1)},${n.z.toFixed(1)}`);
        if ((kind === 'cloth-act' || kind === 'porch') && Math.abs((n.built ?? 1) - (o.built ?? 1)) > 0.08) this.note(`rises at once ${kind}`, Math.abs(n.built - o.built), k);
      }
      for (const o of olds) { const d = near(o, long); if (d > 3.2 && kind !== 'cloth-act') this.note(`vanishes alone ${kind}`, d, `${k} at ${o.x.toFixed(1)},${o.z.toFixed(1)}`); }
    }
    this.prevMoving = now;
    // racks
    const racks = new Map<string, any>();
    told.placements.forEach((p: any, row) => { if (p.kind === 'panels') racks.set(`${p.plot ?? 'yard'} ${p.x.toFixed(1)} ${p.z.toFixed(1)}`, { p, n: piecesOn(p.variant), g: told.growth[row] }); });
    if (this.prevRacks.size) for (const [k, v] of racks) { const o = this.prevRacks.get(k); if (!o || (o.g ?? 0) <= 0 || v.g <= 0) continue; if (o.n !== v.n) { const d = near(v.p); const where = k.startsWith('yard') ? 'yard' : this.works.has(+k.split(' ')[0]!) ? 'site' : 'other plot'; if (d > 2.6) this.note(`pile changes alone ${where}`, d, `${k} ${o.n}->${v.n}`); if (Math.abs(o.n - v.n) > 1) this.note(`pile leaps ${where}`, Math.abs(o.n - v.n), `${k} ${o.n}->${v.n}`); } }
    if (this.prevRacks.size) for (const [k, o] of this.prevRacks) if (!racks.has(k) && o.g > 0 && o.n > 0) this.note('rack with panels gone', o.n, k);
    this.prevRacks = racks;
    const cov = new Map<number, any>();
    for (const c of colony.covers as any[]) { const p: any = colony.plan.placements[c.over]; if (p.plot === undefined || !works.has(p.plot)) continue; cov.set(p.plot, { s: c.scaffold, c: c.cover, at: c.at, frame: c.frame }); }
    for (const [plot, c] of cov) { const o = this.prevCov.get(plot); if (!o) continue; if (o.s !== c.s || o.c !== c.c) { const d = near(c.at) - Math.hypot(c.frame.xs.at(-1), c.frame.zs.at(-1)); if (d > 3) this.note('scaffold changes alone', d, `plot ${plot} ${o.s.toFixed(3)}/${o.c.toFixed(3)} -> ${c.s.toFixed(3)}/${c.c.toFixed(3)}`); if (Math.abs(o.s - c.s) + Math.abs(o.c - c.c) > 0.2) this.note('scaffold leaps', Math.abs(o.s - c.s) + Math.abs(o.c - c.c), `plot ${plot} ${o.s.toFixed(3)}/${o.c.toFixed(3)} -> ${c.s.toFixed(3)}/${c.c.toFixed(3)}`); } }
    for (const [plot, o] of this.prevCov) if (!cov.has(plot) && (o.s > 0 || o.c > 0)) this.note('scaffold vanishes', o.s, `plot ${plot} ${o.s} ${o.c}`);
    this.prevCov = cov;
    // state
    const pileNow = (plot: number) => works.sites.get(plot).set - works.sites.get(plot).taken;
    for (const s of works.sites.values()) {
      const pr = colony.state.projects.find((p: any) => p.plot === s.plot); if (!pr) continue;
      const loose = [...works.jobs.values()].filter((j: any) => j.plot === s.plot && j.held).length + works.carts.all.filter((c: any) => c.plot === s.plot || [...works.jobs.values()].some((j: any) => j.person === c.user && j.plot === s.plot)).flatMap((c: any) => c.pieces).filter(Boolean).length;
      const off = Math.abs(panelsAt(pr, colony.state, living.day) - pileNow(s.plot)); if (off > 1) this.note('pile differs from state', off, `plot ${s.plot} state ${panelsAt(pr, colony.state, living.day)} pile ${pileNow(s.plot)} loose ${loose}`);
      const late = works.due(s) - s.over; if (late > 6) this.note('acts late', late, `plot ${s.plot} due ${works.due(s)} over ${s.over} doing ${s.doing.size} jobs ${[...works.jobs.values()].filter((j: any) => j.plot === s.plot).length} wagon ${!!s.wagon}`);
    }
    if (works.yard) { const off = Math.abs(panelsInYard(colony.state, living.day) - works.inYard); if (off > 3) this.note('yard differs from state', off, `state ${panelsInYard(colony.state, living.day)} shown ${works.inYard}`); if (works.inYard < 0) this.note('yard below nothing', -works.inYard, ''); }
    // doubles and losses
    for (const s of works.sites.values()) {
      const own = [...works.jobs.values()].filter((j: any) => j.plot === s.plot);
      const slots = own.flatMap((j: any) => j.loads.filter((l: any) => l.kind === 'fork-part' && l.variant === 0).map((l: any) => [j.person, l.slot]));
      for (let i = 0; i < slots.length; i += 1) for (let k = i + 1; k < slots.length; k += 1) if (slots[i]![1] === slots[k]![1]) this.note('two hold one fork', 1, `plot ${s.plot} ${slots[i]![0]} ${slots[k]![0]} slot ${slots[i]![1]}`);
      const rakes = own.filter((j: any) => j.loads.some((l: any) => l.kind === 'rake')); if (rakes.length > 1) this.note('two hold one rake', 1, `${rakes.map((j: any) => j.person)}`);
      const due = works.due(s); const h = (this.hist.get(s.plot) ?? []); if (!h.length || h.at(-1)![0] < due) h.push([due, living.passed]); this.hist.set(s.plot, h);
      const first = h.find((e: number[]) => e[0]! > s.over); if (first && living.passed - first[1]! > 60) this.note('act late, seconds', living.passed - first[1]!, `plot ${s.plot} done ${s.done.toFixed(3)} due ${due} over ${s.over} doing ${[...s.doing.keys()]} jobs ${own.length} wagon ${!!s.wagon}`);
      if (s.wagon && !works.carts.all.includes(s.wagon)) this.note('site has a wagon that is gone', 1, `plot ${s.plot} yard ${!!works.yard} jobs ${own.length} done ${s.done.toFixed(3)}`);
    }
    for (const j of works.jobs.values()) { const by = people.find((p) => p.person === j.person); const old = this.prevFig.get(j.person); if (!by && old && (j.held || j.loads.length || j.step?.task)) this.note('worker gone in the middle', 1, `${j.person} plot ${j.plot} ${old.errand?.kind} last at ${old.x.toFixed(1)},${old.z.toFixed(1)} held ${!!j.held} loads ${j.loads.map((l: any) => l.kind)} next ${j.next.length} clock ${living.clock.toFixed(2)}`); const pr = colony.state.people[j.person]!; if (pr.end) this.note('the dead work', 1, `${j.person}`); }
    // people
    const job = (id: number) => { const j = works.jobs.get(id); return j ? `job plot ${j.plot} task ${!!j.step?.task}` : 'no job'; };
    people.forEach((p, i) => {
      for (const c of colony.covers as any[]) { if (c.scaffold <= 0 && c.cover <= 0) continue; if (isBehind(c, p.x, p.z, 0.1)) { const [s, k] = [Math.sin(c.at.heading), Math.cos(c.at.heading)]; const [dx, dz] = [p.x - c.at.x, p.z - c.at.z]; const [a, b] = [k * dx - s * dz, s * dx + k * dz]; const xs = c.frame.xs, zs = c.frame.zs; const deep = Math.min(a - xs[0], xs.at(-1) - a, b - zs[0], zs.at(-1) - b); this.note(`person in cloth (${(colony.plan.placements[c.over] as any).kind} ${(colony.plan.placements[c.over] as any).plot}, ${works.jobs.get(p.person)?.plot === (colony.plan.placements[c.over] as any).plot ? 'its builder' : 'other'}${p.there ? ' standing' : ''})`, deep, `local ${a.toFixed(2)},${b.toFixed(2)} box ${xs[0].toFixed(1)}..${xs.at(-1).toFixed(1)} ${zs[0].toFixed(1)}..${zs.at(-1).toFixed(1)} held ${!!works.jobs.get(p.person)?.held} loads ${works.jobs.get(p.person)?.loads.map((l: any) => l.kind)} ${p.person} ${p.errand?.kind} ${job(p.person)} at ${p.x.toFixed(1)},${p.z.toFixed(1)}`); } }
      for (let k = i + 1; k < people.length; k += 1) { const q = people[k]!; const d = Math.hypot(p.x - q.x, p.z - q.z); if (d < 0.35 && Math.abs(p.y - q.y) < 1) this.note(`two in one ${p.there && q.there ? 'standing' : 'walking'}`, 1 - d, `${p.person} ${p.errand?.kind} ${job(p.person)} & ${q.person} ${q.errand?.kind} ${job(q.person)} d ${d.toFixed(2)} at ${p.x.toFixed(1)},${p.z.toFixed(1)}`); }
      const inBox = (o: any, w: number, d: number, m = 0) => { const [s, c] = [Math.sin(o.heading), Math.cos(o.heading)]; const [dx, dz] = [p.x - o.x, p.z - o.z]; const rx = c * dx - s * dz, az = s * dx + c * dz; const deep = Math.min(w / 2 + m - Math.abs(rx), d / 2 + m - Math.abs(az)); return deep > 0.08 ? deep : 0; };
      for (const { p: r, g, n } of racks.values()) if (g > 0 && n > 0 && inBox(r, RACK.width, RACK.depth)) this.note('person in rack', inBox(r, RACK.width, RACK.depth) as number, `there ${p.there} pile ${n} ${p.person} ${p.errand?.kind} ${job(p.person)} at ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
      for (const c of works.carts.all) if (c.puller !== p.person && inBox(c, c.kind === 'cart' ? 1.06 : 1.1, c.kind === 'cart' ? 2.3 : 2.9)) this.note(`person in ${c.kind}${c.puller !== null ? ' pulled' : ''}${p.there ? ' standing' : ''} (${job(p.person) === 'no job' ? 'others' : 'builders'})`, inBox(c, c.kind === 'cart' ? 1.06 : 1.1, c.kind === 'cart' ? 2.3 : 2.9) as number, `there ${p.there} ${p.person} ${p.errand?.kind} ${job(p.person)} at ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
    });
    for (const c of works.carts.all) { for (const v of colony.covers as any[]) if ((v.scaffold > 0 || v.cover > 0) && isBehind(v, c.x, c.z, 0.3)) this.note(`${c.kind} in cloth`, 1, `at ${c.x.toFixed(1)},${c.z.toFixed(1)} plot ${(colony.plan.placements[v.over] as any).plot} of ${c.plot}`);
      if (c.puller !== null) told.placements.forEach((p: any, row) => { if (told.growth[row]! <= 0.02 || ['stakes', 'scaffold', 'site-cloth'].includes(p.kind)) return; const m = SOLID.get(p.kind); if (!m) return; const [s, k] = [Math.sin(p.heading), Math.cos(p.heading)]; const [dx, dz] = [c.x - p.x, c.z - p.z]; if (Math.abs(k * dx - s * dz) < m[0]! && Math.abs(s * dx + k * dz) < m[1]!) this.note(`${c.kind} in ${p.kind}`, 1, `at ${c.x.toFixed(1)},${c.z.toFixed(1)}`); }); }
    // homes
    if (this.pictures % 12 === 0) for (const p of colony.state.people) { if (p.end || (p.arrivedDay ?? 0) > living.day) continue; const h = (colony as any).homeOf ? colony.homeOf(p.id) : 0; if (h === null) this.note('nobody home', 1, `${p.id} homes ${JSON.stringify(p.homes.slice(-1))}`); const out = people.find((o) => o.person === p.id); void out; }
    const fig = new Map<number, any>(); for (const p of people) fig.set(p.person, p);
    if (fig.size !== people.length) for (const p of people) { const q = fig.get(p.person); if (q !== p) { const d = Math.hypot(p.x - q.x, p.z - q.z); this.note('person twice', d, `${p.person} ${p.errand?.kind} ${JSON.stringify(p.errand?.to)} ${p.x.toFixed(1)},${p.z.toFixed(1)} and ${q.errand?.kind} ${JSON.stringify(q.errand?.to)} ${q.x.toFixed(1)},${q.z.toFixed(1)} ${job(p.person)}`); } }
    for (const [id, p] of this.prevFig) { const q = fig.get(id); if (q) { const g = Math.hypot(q.x - p.x, q.z - p.z); if (g > 0.4) this.note(p.figure === q.figure ? 'person leaps' : 'person is another figure elsewhere', g, `${id} ${p.errand?.kind} -> ${q.errand?.kind} ${job(id)} ${p.x.toFixed(1)},${p.z.toFixed(1)} -> ${q.x.toFixed(1)},${q.z.toFixed(1)}`); } }
    this.prevFig = fig;
    this.watcher?.look();
  }
  report(): string {
    const out = [...this.tally].sort().map(([k, t]) => `  ${k}: n ${t.n} worst ${t.worst.toFixed(2)} [${t.w}] first [${t.first}]`);
    if (this.watcher) { const m = new Map<string, { n: number; w: any }>(); for (const j of this.watcher.jumps) { const k = j.what.replace(/-?\d+(\.\d+)?/g, '#').slice(0, 60); const o = m.get(k) ?? { n: 0, w: j }; o.n += 1; if (j.times > o.w.times) o.w = j; m.set(k, o); } for (const [k, v] of m) out.push(`  W ${k}: n ${v.n} [${v.w.what} x${v.w.times.toFixed(1)} at ${v.w.at.toFixed(1)}s]`); }
    return `ms per picture ${(this.ms / this.pictures).toFixed(2)} of ${this.pictures}\n` + out.join('\n');
  }
}
const SOLID = new Map<string, number[]>([['house', [3, 3]], ['greenhouse', [2.5, 6]], ['panels', [RACK.width / 2, RACK.depth / 2]]]);
