/** Runs colonies of the main line, read-only, and keeps what happened by day. node histories.ts <preset> <seed> [years] */
import { writeFileSync } from 'node:fs';
const LEAD = '/tmp/claude-0/s/271196344001/scratchpad/build/lead/src/core/';
const { findPreset } = await import(LEAD + 'planet/presets.ts');
const { createExperiment } = await import(LEAD + 'experiment.ts');
const { runColony } = await import(LEAD + 'colony/engine.ts');
const [id, seed, years] = process.argv.slice(2);
const t = Date.now();
const { state } = runColony(createExperiment(findPreset(id), Number(seed), {}, Number(years ?? 100)));
const events = state.log.map((e: any) => ({ d: Math.round(e.trueDay ?? e.day), k: e.kind, w: e.weight, t: e.text, s: e.shortage, p: e.people.length, h: e.structures.length }));
const last = state.clock.day;
writeFileSync(new URL(`histories/${id}-${seed}.json`, import.meta.url), JSON.stringify({ id, seed: Number(seed), last, outcome: state.outcome?.kind, events }));
console.log(id, seed, state.outcome?.kind, 'day', last, events.length, 'events', Date.now() - t, 'ms');
