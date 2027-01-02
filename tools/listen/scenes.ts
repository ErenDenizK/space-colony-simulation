/** Places to listen at, as moments of worlds that have really been simulated. */

import { runColonyUntil } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR, type ColonyState } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { derivePlanet, type PlanetFacts } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { Listening, playsStrings, type Score } from '../../src/sound/listening.ts';
import type { Machine, Moment } from '../../src/sound/moment.ts';
import { inFrame } from '../../src/view/aloft.ts';
import { Hearing, type TownNow } from '../../src/view/heard.ts';
import { homesOf } from '../../src/view/homes.ts';
import { rotorOf } from '../../src/view/rotors.ts';
import { planSettlement, type Placement } from '../../src/view/settlement.ts';
import { probeOf } from '../../src/view/ground-probe.ts';
import { SignRecord } from '../../src/view/signs.ts';
import { stormDepthOn } from '../../src/view/weather.ts';
import { assignWindows, windowLights } from '../../src/view/windows.ts';
import { buildWorld, groundAt, terrainOf, type WorldData } from '../../src/view/world.ts';

/** Seconds between two looks at a moment, as in `src/sound/sound.ts`. */
export const STEP_SECONDS = 0.1;

export interface SceneWish {
  name: string;
  /** Number of an imagined planet, or the name of a preset. */
  planet: string | number;
  seed?: number;
  years?: number;
  /** Hour as a share of the day. */
  hour?: number;
  seconds?: number;
  /** Storm in units of a usual one. Without it, that of the day. */
  storm?: number;
  /** What the ear stands at, how far in front of it, and how high. */
  at?: Placement['kind'] | 'shore';
  /** Which one of them, counted from 0. */
  nth?: number;
  meters?: number;
  /** Only a home where somebody practices an instrument. */
  strings?: boolean;
  up?: number;
  /** Turns the ear away from what it stands at. */
  turned?: number;
  /** Second at which all power fails, and at which it comes back. */
  fails?: number;
  returns?: number;
  /** Second at which something happens: a quake, an impact, a landing, or an alarm. */
  happens?: { kind: Moment['happened'][number]['kind']; at: number; force?: number }[];
  /** A storm that comes or goes: from one second to another, and from one strength to another. */
  storms?: { from: number; to: number; before: number; after: number };
  /** Seconds at which two people come out of a door 14 m away and walk past the ear. */
  street?: number;
  /** Second at which whoever plays or hammers begins. Without it, they are at it from the start. */
  begins?: number;
  /** Writes the second of every single sound into the log. */
  log?: boolean;
  /** Leaves out what happens, who plays, and who walks by, to measure what they add. */
  without?: boolean;
  /** Doors that somebody goes through, as the seconds at which they open. */
  doors?: number[];
  /** Way of the ear from orbit down, in meters above the ground at the beginning. */
  from?: number;
}

export interface Scene {
  name: string;
  seconds: number;
  steps: Score[];
  /** For the log: what was heard how loud, in the middle of the scene. */
  notes: string;
  /** Milliseconds that one step took to work out, without the first one. */
  cost: number;
}

interface Built {
  planet: Planet;
  facts: PlanetFacts;
  world: WorldData;
  hearing: Hearing;
  terrain: ReturnType<typeof terrainOf>;
}
const worlds = new Map<string | number, Built>();

function worldOf(name: string | number): Built {
  const known = worlds.get(name);
  if (known) return known;
  const planet = typeof name === 'number' ? generatePlanet(name) : findPreset(name);
  const facts = derivePlanet(planet.parameters);
  const world = buildWorld(planet, 24);
  const terrain = terrainOf(world);
  const built = { planet, facts, world, terrain, hearing: new Hearing(facts, world, terrain) };
  worlds.set(name, built);
  return built;
}

const colonies = new Map<string, ColonyState>();

function townOf(wish: SceneWish, built: Built): TownNow {
  const { planet, facts, world, terrain } = built;
  const { seed = 1, years = 30, hour = 0.5 } = wish;
  const key = `${wish.planet} ${seed} ${years}`;
  const state =
    colonies.get(key) ??
    runColonyUntil(createExperiment(planet, seed), years * DAYS_PER_YEAR).state;
  colonies.set(key, state);
  const { look } = world;
  const placements = planSettlement(
    state.structures,
    probeOf(world, terrain),
    look.landless ? 'sea' : look.cloudWorld ? null : 'lanes',
    world.front,
    planet.id,
    undefined,
    world.surface.wind + Math.PI,
    homesOf(state, facts),
  ).placements;
  const { day } = state.clock;
  const signs = new SignRecord(state, placements);
  const stays = assignWindows(state.people, day);
  const clock = facts.star && !planet.parameters.tidallyLocked ? hour : null;
  const populated = !state.outcome || state.outcome.kind === 'alive';
  const wind = facts.site.windMetersPerSecond;
  return {
    state,
    placements,
    day,
    hour: clock,
    stays,
    signs,
    populated,
    walked: 0,
    doors: new Map(),
    stands: ({ kind }) => kind !== 'landing-ship',
    rotors: placements.flatMap((p, row) =>
      p.kind === 'wind-turbine' ? (rotorOf(p, row, state, day, wind) ?? []) : [],
    ),
    lights: windowLights({
      placements,
      structures: state.structures,
      stays,
      signs,
      populated,
      day,
      clock,
    }),
  };
}

/** The same machines without power. The wind does not ask for any. */
const stopped = (machines: readonly Machine[]): Machine[] =>
  machines.map((one) => (one.kind === 'wind-turbine' ? one : { ...one, runs: 0 }));

/** Lets an ear stand somewhere for a while, and writes down what the player would be told. */
export function sceneOf(wish: SceneWish): Scene {
  const built = worldOf(wish.planet);
  const { facts, world, terrain, hearing } = built;
  const { seconds = 25, at = 'house', nth = 0, meters = 6, up = 1.7, turned = 0 } = wish;
  const town = townOf(wish, built);
  const usual = Math.max(facts.stormOpticalDepth, 0.1);
  const stormAt = (second: number): number | null => {
    if (!wish.storms) return null;
    const { from, to, before, after } = wish.storms;
    const share = Math.max(0, Math.min(1, (second - from) / (to - from)));
    return (before + (after - before) * share) * usual;
  };
  const depth = wish.storm === undefined ? stormDepthOn(town.state, town.day) : wish.storm * usual;
  const flat = world.look.cloudWorld || world.look.landless;
  const eyeAt = (): { x: number; y: number; z: number; facing: number } => {
    if (at === 'shore') {
      const from = hearing.at({
        town,
        eye: { x: 0, y: groundAt(world, terrain, 0, 0) + 2, z: 0 },
        facing: 0,
        storm: 0,
        seaSeconds: 0,
        playing: false,
      });
      const [first] = from.breakers;
      if (!first) throw new Error(`${wish.name}: no shore near the town.`);
      const away = Math.hypot(first.x, first.z);
      const share = Math.max(0, away - meters) / away;
      const [x, z] = [first.x * share, first.z * share];
      return { x, z, y: groundAt(world, terrain, x, z) + up, facing: Math.atan2(first.x, first.z) };
    }
    const lit = (p: Placement): boolean =>
      p.kind !== 'house' ||
      town.lights[town.placements.indexOf(p) * (town.lights.length / town.placements.length)]! > 0;
    const those = town.placements.filter(
      ({ kind, structure }) =>
        kind === at && structure !== null && (!wish.strings || playsStrings(structure)),
    );
    const awake = those.filter(lit);
    const all = awake.length > 0 ? awake : those;
    const place = all[Math.min(nth, all.length - 1)];
    if (!place) throw new Error(`${wish.name}: no ${at} in the town.`);
    const side = inFrame(place.heading, 0, meters + 5);
    const [x, z] = [place.x + side.x, place.z + side.z];
    const y = flat ? place.y : groundAt(world, terrain, x, z);
    return { x, y: y + up, z, facing: place.heading + Math.PI };
  };
  const eye = eyeAt();
  const listening = new Listening(wish.name);
  const steps: Score[] = [];
  let notes = '';
  let dark: Machine[] | null = null;
  let spent = 0;
  for (let step = 0; step * STEP_SECONDS < seconds; step += 1) {
    const now = step * STEP_SECONDS;
    // Down from above, slower and slower.
    const height = wish.from ? wish.from * Math.max(0, 1 - now / (seconds * 0.8)) ** 3 : 0;
    const began = process.cpuUsage().user;
    const moment = hearing.at({
      town: { ...town, walked: now },
      eye: { x: eye.x, y: eye.y + height, z: eye.z },
      facing: eye.facing + turned,
      storm: stormAt(now) ?? depth,
      seaSeconds: now + 40,
      playing: false,
    });
    const isDark = now >= (wish.fails ?? Infinity) && now < (wish.returns ?? Infinity);
    const door = moment.machines.find(({ kind }) => kind === 'house');
    const heard: Moment = {
      ...moment,
      machines: isDark ? (dark ??= stopped(moment.machines)) : moment.machines,
      rooms: isDark
        ? []
        : moment.rooms.filter(
            ({ key }) =>
              (!wish.without && now >= (wish.begins ?? 0)) || !wish.strings || !playsStrings(key),
          ),
      atWork: moment.atWork && now >= (wish.begins ?? 0),
      outside: [0, 1].flatMap((key) => {
        const past = now - (wish.street ?? Infinity);
        if (past < 0 || wish.without) return [];
        // They come from ahead and walk past the right side.
        const ahead = 14 - 1.3 * past;
        const aside = 3 + 0.8 * key;
        const [sin, cos] = [Math.sin(eye.facing), Math.cos(eye.facing)];
        const [x, z] = [eye.x + sin * ahead - cos * aside, eye.z + cos * ahead + sin * aside];
        return [{ key, x, y: eye.y, z, walks: true }];
      }),
      happened: (wish.without ? [] : (wish.happens ?? [])).flatMap(
        ({ kind, at: second, force = 0.7 }, id) =>
          now >= second ? [{ id, kind, force, at: null }] : [],
      ),
      doors: (wish.without ? [] : (wish.doors ?? [])).flatMap((second, key) => {
        const past = now - second;
        if (past < -1 || past > 5 || !door) return [];
        const open = Math.max(0, Math.min(1, past / 0.8, (3.4 - past) / 0.8));
        return [{ key, open, x: eye.x + 4, y: eye.y, z: eye.z + 5 }];
      }),
    };
    const score = listening.hear(heard, now);
    // The machine may be busy with other work, so only its own time counts.
    if (step > 0) spent += (process.cpuUsage().user - began) / 1000;
    steps.push(score);
    if (step === Math.floor(seconds / STEP_SECONDS / 2)) {
      const { carries, slow, density } = moment.world.air;
      notes = [
        `air ${density.toPrecision(2)} kg/m³, sound ${slow.toFixed(0)} m/s, carries ${carries.toFixed(2)}`,
        `ear ${moment.ear.height.toFixed(1)} m up, ${moment.machines.length} machines, ${moment.rooms.length} rooms`,
        `${moment.breakers.length} breakers`,
        ...Object.entries(score.voices)
          .filter(([, { gain }]) => gain > 0)
          .map(
            ([name, { gain, hertz }]) =>
              `${name} ${(20 * Math.log10(gain)).toFixed(0)} dB ${hertz.toFixed(0)} Hz`,
          ),
      ].join(', ');
    }
  }
  const struck = new Map<string, number[]>();
  for (const { sound, gain } of steps.flatMap(({ strokes }) => strokes))
    struck.set(sound, [...(struck.get(sound) ?? []), 20 * Math.log10(gain)]);
  if (wish.log)
    steps.forEach(({ strokes }, step) =>
      strokes.forEach(({ sound, inSeconds, gain }) => {
        const second = (step * STEP_SECONDS + inSeconds).toFixed(1);
        notes += `\n  ${sound} at ${second} s, ${(20 * Math.log10(gain)).toFixed(0)} dB`;
      }),
    );
  for (const [sound, levels] of struck)
    notes += `, ${levels.length} x ${sound} up to ${Math.max(...levels).toFixed(0)} dB`;
  return { name: wish.name, seconds, steps, notes, cost: spent / steps.length };
}
