import { Vector3 } from 'three';
import { describe, it, vi } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { smoothstep } from '../../src/core/math.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import type { Flotilla } from '../../src/view/flotilla.ts';
import { MOST_TURNING } from '../../src/view/camera/turning.ts';
import { MAX_LAMPS } from '../../src/view/objects/model.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import type { TargetWindow } from '../../src/view/town.ts';
import type { Placement } from '../../src/view/settlement.ts';
import type { ShownColony } from '../../src/view/shown.ts';
import { seaScale, seaState } from '../../src/view/sea.ts';
import { QUALITIES } from '../../src/view/stage.ts';
import { arrivalClock, eveningClock } from '../../src/view/sky.ts';
import { ColonyView } from '../../src/view/view.ts';
import { buildWorld } from '../../src/view/world.ts';
import { Told } from './living.ts';

/** A town that nobody draws. It knows where its windows are, and counts how often it is laid out. */
class Plain extends Told {
  laid = 0;

  override setSettlement(...told: Parameters<Told['setSettlement']>): void {
    this.laid += 1;
    super.setSettlement(...told);
  }
  override windowPosition(target?: TargetWindow): Vector3 {
    const { kind, variant, x, y, z, heading, scale } = this.placements[target!.placement]!;
    const { lamps, windows } = objectModel(kind, variant);
    const { center } = windows.find(({ room }) => room === lamps[target!.slot]!.room)!;
    return new Vector3(...center)
      .applyAxisAngle(new Vector3(0, 1, 0), heading)
      .multiplyScalar(scale)
      .add(new Vector3(x, y, z));
  }
  modelsAt(): [] {
    return [];
  }
}

/** Something that takes every call and does nothing. */
const deaf = (known: object): object =>
  new Proxy(known, { get: (own, name) => (Reflect.get(own, name) as unknown) ?? (() => false) });

vi.mock('../../src/view/stage.ts', async (original) => ({
  ...(await original<object>()),
  Stage: class {
    constructor() {
      const eyes = { set: () => {}, advance: () => false };
      const own = { town: deaf(new Plain()), eyes, heaves: false, mayRain: false };
      return deaf(own);
    }
  },
}));

/** Pictures in a second, and for how many seconds a turn may take. */
const PICTURES = 30;
const LONGEST = 15;
interface In {
  rooms: { rooms: Map<number, { key: string; people: { key: string; house: number }[]; late: string | null }>; waiting: Set<number> };
  traffic: { people: ReadonlySet<number> };
  households(): { key: string; house: number; placement: { variant: number; x: number; z: number } }[];
  lights: Float32Array; leaving: unknown; isBehind: boolean; isOutdated: boolean;
}
const looks = (all: ReturnType<In['households']>, house: number): string =>
  all.filter((o) => o.house === house).map(({ key, placement: { variant, x, z } }) => `${key}/${variant}/${x.toFixed(2)}/${z.toFixed(2)}`).join();

type Step = (view: ColonyView, i: number, c: { clock: number; day: number }) => void;
function run(name: string, planetId: string, years: number, live: number, from: 'window' | 'orbit', step: Step, after = 25): void {
  const planet = findPreset(planetId);
  const facts = derivePlanet(planet.parameters);
  const { state } = runColony(createExperiment(planet, 3, {}, years + 10));
  const c = { day: years * DAYS_PER_YEAR, clock: 0 };
  const view = new ColonyView({} as HTMLCanvasElement, QUALITIES.high);
  view.setWorld(planet, buildWorld(planet, 60));
  view.setRun(state);
  c.clock = facts.star && !planet.parameters.tidallyLocked ? arrivalClock(planet.parameters, facts, 0.34) : 0.8;
  view.setMoment(c.day, c.clock);
  for (let i = 0; i < 6 * PICTURES; i += 1) {
    if (i === 2 * PICTURES && facts.star && !planet.parameters.tidallyLocked) { c.clock = eveningClock(planet.parameters, facts, -0.1); view.setMoment(c.day, c.clock); }
    view.advance(1 / PICTURES);
  }
  view.furnished = true;
  view.retarget();
  const down = (from === 'window' ? 16 : 0) * PICTURES;
  for (let i = 0; i <= down; i += 1) {
    if (down) view.position = i / down;
    view.advance(1 / PICTURES);
    if (live && i % PICTURES === 0) view.setMoment(c.day, c.clock);
  }
  const colony = (view as unknown as { colonies: [ShownColony] }).colonies[0];
  const x = colony as unknown as In;
  const first = colony.house!;
  const log = new Map<string, number>();
  const note = (what: string): void => void log.set(what, (log.get(what) ?? 0) + 1);
  const state0 = (): string => {
    const inRooms = [...x.rooms.rooms.values()].flatMap((r) => r.people);
    const out = inRooms.filter(({ key }) => x.traffic.people.has(Number(key.split(' ')[1])));
    const seen = new Set<string>(); const twice = inRooms.filter(({ key }) => seen.has(key) || !seen.add(key));
    const all = x.households();
    const stale = [...x.rooms.rooms].filter(([h, r]) => r.key !== looks(all, h)).map(([h, r]) => `${h}${r.late !== null ? 'L' : ''}`);
    return `rooms ${x.rooms.rooms.size} people ${inRooms.length} alsoOutside ${out.map((o) => `${o.key}@${o.house}`)} twice ${twice.length} stale [${stale}] waiting [${[...x.rooms.waiting]}] leaving ${x.leaving !== null} behind ${x.isBehind} outdated ${x.isOutdated}`;
  };
  console.log(`== ${name} ${planetId} first ${first}\n  before: ${state0()}`);
  const keyOf = (h: number): string | undefined => x.rooms.rooms.get(h)?.key;
  let prev = new Map<number, string | undefined>();
  let ended = -1;
  let turnedOnce = false;
  let pos: Vector3 | null = null; let jump = 0; let heaved = 0; let lifted: number | null = null; let shareOff = 0; let refreshed = 0; let cost = 0;
  const w = (view as any).place.world; const swell = w.sea && seaState(w.sea, seaScale(w.sea), 0);
  const own = (view as any).refresh.bind(view); (view as any).refresh = () => { const t = performance.now(); own(); cost += performance.now() - t; refreshed += 1; };
  for (let i = 0; i < 60 * PICTURES; i += 1) {
    step(view, i, c);
    view.advance(1 / PICTURES);
    if (live && i % PICTURES === 0) { c.clock += live; view.setMoment(c.day, c.clock); }
    const pose = view.pose(1.6);
    if (pose) { if (pos && i > 1) jump = Math.max(jump, pose.position.distanceTo(pos)); pos = pose.position.clone();
      const fl = swell ? (colony.town as any).flotilla : null;
      if (fl) { fl.ride({ state: swell, seconds: i / PICTURES }); const lift = fl.aboard(pose).y - pose.position.y; if (lifted !== null && Math.abs(lift - lifted) > heaved) { heaved = Math.abs(lift - lifted); if (heaved > 0.08) note(`heave ${heaved.toFixed(2)} @${(i / PICTURES).toFixed(2)}`); } lifted = lift; }
      if (pose.ridesWith) shareOff = Math.max(shareOff, Math.abs(1 - pose.ridesWith.reduce((sum: number, o: { share: number }) => sum + o.share, 0))); }
    const now = new Map<number, string | undefined>();
    for (const h of [first, colony.house!]) {
      const row = colony.rowOf(h); if (row === null) continue;
      now.set(h, keyOf(h));
      const lamp = x.lights[row * MAX_LAMPS]!;
      const who = h === first ? 'left' : 'next';
      if (lamp < 0.5) note(`${who} lamp down`);
      if (prev.has(h) && prev.get(h) !== now.get(h) && lamp > 0.05 && prev.get(h) !== undefined) note(`${who} cut in light @${(i / PICTURES).toFixed(1)}s ${now.get(h) === undefined ? 'gone' : 'changed'}`);
    }
    prev = now;
    if (view.isTurning) { turnedOnce = true; ended = -1; }
    else if (turnedOnce && ended < 0) { ended = i; console.log(`  turn over ${(i / PICTURES).toFixed(1)}s house ${colony.house}: ${state0()}`); }
    if ((ended >= 0 && i > ended + after * PICTURES)) break;
  }
  console.log(`  ${after}s later: ${state0()}\n  greatest step ${jump.toFixed(2)} m; heaved ${heaved.toFixed(3)} shares off ${shareOff.toExponential(1)}; refreshed ${refreshed} x ${(cost / Math.max(1, refreshed)).toFixed(1)} ms; notes ${JSON.stringify([...log])}`);
}
const press: Step = (view, i) => { if (i === 0) view.retarget(true); };
const S = PICTURES;
const all: [string, Step, 'window' | 'orbit'][] = [
  ['plain', press, 'window'],
  ['second at 2 s', (v, i) => { if (i === 0 || i === 2 * S) v.retarget(true); }, 'window'],
  ['second at 6 s', (v, i) => { if (i === 0 || i === 6 * S) v.retarget(true); }, 'window'],
  ['many', (v, i) => { if (i % 20 === 0 && i < 200) v.retarget(true); }, 'window'],
  ['day jump at 2 s', (v, i, c) => { press(v, i, c); if (i === 2 * S) { c.day += 400; v.setMoment(c.day, c.clock); } }, 'window'],
  ['day jump at 6 s', (v, i, c) => { press(v, i, c); if (i === 6 * S) { c.day += 400; v.setMoment(c.day, c.clock); } }, 'window'],
  ['stopped by a hand at 2 s', (v, i, c) => { press(v, i, c); if (i === 2 * S) { v.camera.nearer(0.95); } }, 'window'],
  ['tab hidden at 2 s', (v, i, c) => { press(v, i, c); if (i === 2 * S) { v.advance(600); } }, 'window'],
  ['from orbit', (v, i, c) => { if (i === 0) v.retarget(true); if (i < 480) v.position = i / 480; else v.position = 1; }, 'orbit'],
  ['orbit then press on the way', (v, i, c) => { if (i === 0 || i === 270) v.retarget(true); if (!v.isTurning || v.position < 0.6) v.position = Math.min(1, v.position + 1 / 480); }, 'orbit'],
  ['years play at 2 s for 3 s', (v, i, c) => { press(v, i, c); v.playing = i > 2 * S && i < 5 * S; if (v.playing && i % 3 === 0) { c.day += 60; v.setMoment(c.day, c.clock); } }, 'window'],
];
all.push(['taken apart at 2 s', (v, i, c) => { press(v, i, c); if (i === 2 * S) { const col = (v as any).colonies[0]; const h = col.house; const orig = col.isTakenApart.bind(col); col.isTakenApart = (x: number) => x === h || orig(x); console.log('  apart', h, col.hasLostTarget); v.setMoment(c.day, c.clock); } }, 'window']);
all.push(['taken apart at rest', (v, i, c) => { if (i === 0) { const col = (v as any).colonies[0]; const h = col.house; const orig = col.isTakenApart.bind(col); col.isTakenApart = (x: number) => x === h || orig(x); console.log('  apart', h, col.hasLostTarget); v.setMoment(c.day, c.clock); } }, 'window']);
all.push(['hand and back', (v, i, c) => { press(v, i, c); if (i === 2 * S) v.camera.nearer(0.95); if (i === 4 * S) v.giveBack(1); }, 'window']);
all.push(['calm', (v, i, c) => { v.calm = true; press(v, i, c); }, 'window']);
const wanted = (process.env.PROBE ?? '').split(',').filter(Boolean);
const worlds = (process.env.WORLDS ?? 'mars').split(',');
describe('probe', () => {
  for (const world of worlds)
    for (const [name, step, from] of all)
      if (!wanted.length || wanted.includes(name))
        it(`${name} ${world}`, () => run(name, world, Number(process.env.YEARS ?? 90), Number(process.env.LIVE ?? 0.0005), from, step), 240_000);
});
