/**
 * Tells how often somebody who looks for ten minutes meets lightning or a bow, without a picture. It asks
 * the same lists as the page, see `src/view/lightning.ts`.
 *
 *   node tools/storm-light.ts count <worlds> [seeds] [visits]   shares of all visits, for worlds like maren,r212
 *   node tools/storm-light.ts bows <worlds> [seeds] [years]     every shower that has a bow, and how often one is met
 *   node tools/storm-light.ts find <world> <seed> <years> <from> <to>   moments between two days
 */

import { runColony } from '../src/core/colony/engine.ts';
import { createExperiment } from '../src/core/experiment.ts';
import { TAU } from '../src/core/math.ts';
import { FLASH_SLOT, lightningOf } from '../src/core/planet/lightning.ts';
import { derivePlanet } from '../src/core/planet/physics.ts';
import { shapeAt, showerClimate, Showers } from '../src/core/planet/showers.ts';
import { bandFront, courseOn, wayOf, type Course } from '../src/core/planet/weather-course.ts';
import {
  frontOf,
  lightBeneath,
  passedOver,
  tornOver,
  turnedBy,
  type Front,
} from '../src/core/planet/weather-systems.ts';
import { RandomStream } from '../src/core/random.ts';
import { openToward, tornRank } from '../src/view/clouds.ts';
import { DAY_SECONDS, LightningSky, type Lit } from '../src/view/lightning.ts';
import { fallingNow } from '../src/view/rain.ts';
import { rainFactsOf } from '../src/view/rains.ts';
import { starDirection } from '../src/view/sky.ts';
import { bowAngles } from '../src/view/storm-light.ts';
import type { Vector } from '../src/view/terrain.ts';
import { opensUnder, WeatherField } from '../src/view/weather-field.ts';
import { rankOf } from '../src/view/weather-ranks.ts';
import { knownStorms, stormDepthOn, wetStorm } from '../src/view/weather.ts';
import { buildWorld } from '../src/view/world.ts';
import { planetNamed } from './look/from-orbit.ts';

/** Seconds that a visitor stays, and how much of a day passes meanwhile. */
const VISIT = 600;
const YEARS = 20;

/** What there is to see at one moment. */
interface Moment {
  day: number;
  /** Height of the star over the town, as a sine. */
  sine: number;
  /** Part of the shower that has fallen, or NaN. */
  part: number;
  /** How bright a bow is, from 0 to 1. */
  bow: number;
  /** Lightning over the town, behind its horizon, and on the side of the planet that has night. */
  over: Lit[];
  beyond: Lit[];
  byNight: Lit[];
}

/** One colony on one world, whose sky can be asked for any day. */
interface Sky {
  at: (day: number) => Moment;
  /** Showers up to a day behind which the deck tears, so that a star could come under it. */
  tornBefore: (day: number) => { from: number; to: number }[];
}

function skyOf(name: string, seed: number, years: number): Sky {
  const planet = planetNamed(name);
  const { parameters } = planet;
  const facts = derivePlanet(parameters);
  const world = buildWorld(planet, 48);
  const { look, frame, clouds, surface } = world;
  const { liquid } = surface.footing;
  const { state } = runColony(createExperiment(planet, seed, {}, years));
  const front = frontOf(parameters, facts);
  const lightning = new LightningSky(facts, look.stormFog > 0 ? liquid : null);
  const showers =
    liquid && look.stormFog > 0
      ? new Showers(showerClimate(facts, liquid), seed, (day) =>
          wetStorm(look, stormDepthOn(state, day)),
        )
      : null;
  const bowAt = liquid ? bowAngles(liquid, 1)[1] : 0;
  const { radius } = look;
  const { base } = look.cloud;

  const tornBefore = (day: number): { from: number; to: number }[] => {
    if (!showers) return [];
    const { apart } = showers.climate;
    return Array.from({ length: Math.ceil((day * 24) / apart) }, (_, span) => showers.fallIn(span))
      .filter((one) => one !== null && one.tears > 0.05)
      .map((one) => ({
        from: (one!.begins - 0.2) / 24,
        to: (one!.begins + 1.9 * one!.hours) / 24,
      }));
  };
  const at = (day: number): Moment => {
    const hours = facts.site.dayHours;
    const clock = hours > 0 ? (0.5 + (24 * day) / hours) % 1 : 0.5;
    const star = starDirection(parameters, facts, clock);
    const none = { day, sine: star.y, part: NaN, bow: 0, over: [], beyond: [], byNight: [] };
    if (!clouds) return none;
    const { kind, ranks } = clouds;
    const key = [...kind.key, seed];
    const coursesOn = (on: number): Course[] =>
      knownStorms(look, state, on).flatMap(
        (storm) => courseOn(key, parameters, facts, kind.winds, storm, on) ?? [],
      );
    const courses = coursesOn(day);
    const wet = showers?.at(day);
    const shower =
      wet && Number.isFinite(wet.part)
        ? fallingNow(
            { ...wet, tears: wet.tears * opensUnder(look.cloud.coverage), shown: 1 },
            liquid!,
            rainFactsOf({ facts }),
          )
        : null;
    const band = shower
      ? bandFront(courses, front, wayOf(kind.winds), day - wet!.begins / 24)
      : null;
    const lit = lightning.at({
      ...{ seed, day, isLiving: true, isStill: false, shower, band, coursesOn, clouds, frame },
      second: day * DAY_SECONDS,
      turn: -kind.winds.drift * day,
      ...{ radius, base },
    });
    const horizon = Math.sqrt(2 * radius * base);
    const flat = ({ at: [x, , z] }: Lit): number => Math.hypot(x, z);
    const isUp = ({ at: [x, y, z] }: Lit): boolean =>
      y + radius > 0 && Math.hypot(x, z) < horizon * 1.1;
    const isDark = ({ at: [x, y, z] }: Lit): boolean =>
      x * star.x + (y + radius) * star.y + z * star.z < 0;

    let bow = 0;
    if (shower && band && star.y > 0.02 && star.y < Math.sin(bowAt)) {
      const field = new WeatherField({ ...kind, key }, day, courses, ranks);
      const { east, up, south } = field.town;
      const rankAt = ([x, y, z]: Vector): number =>
        tornRank(
          rankOf(
            field.normalAt(
              [0, 1, 2].map((i) => east[i]! * x + up[i]! * y + south[i]! * z) as unknown as Vector,
            ),
          ),
          look.cloud.coverage,
          shower.tears * tornOver(band, shower.part, [x, y, z]),
        );
      const open = openToward(rankAt, look, [star.x, star.y, star.z]);
      if (open > 0.05) bow = open * rainInLight(band, shower.part, star, radius, base);
    }
    return {
      ...none,
      part: shower?.part ?? NaN,
      bow,
      over: lit.filter((one) => isUp(one) && flat(one) < 8 * base),
      beyond: lit.filter((one) => isUp(one) && flat(one) >= 8 * base),
      byNight: lit.filter(isDark),
    };
  };
  return { at, tornBefore };
}

/** Meters from the town at which rain is looked for, opposite to the star, and how far beside it. */
const LOOKS = { away: [800, 1800, 3500, 6000], beside: [-0.45, 0, 0.45] };

/** How much of the rain opposite to the star has its light, from 0 to 1. */
function rainInLight(
  { front, way }: { front: Front; way: number },
  part: number,
  star: { x: number; y: number; z: number },
  radius: number,
  base: number,
): number {
  const [s, c] = [Math.sin(way), Math.cos(way)];
  const placeOf = (x: number, z: number): [number, number] => [
    (x * s + z * c) / radius / front.reach,
    (front.turns * (x * c - z * s)) / radius / front.reach,
  ];
  const along = radius * star.y;
  const lies = Math.sqrt(along ** 2 + (radius + base) ** 2 - radius ** 2) - along;
  // The eye itself has to stand where it does not look through a wall of rain.
  const angle = Math.atan2(star.x, star.z) + Math.PI;
  let best = 0;
  for (const away of LOOKS.away)
    for (const beside of LOOKS.beside) {
      const [x, z] = [away * Math.sin(angle + beside), away * Math.cos(angle + beside)];
      const falls = shapeAt(passedOver(front, ...placeOf(x, z), turnedBy(part)), 0.5);
      const light = lightBeneath(front, part, ...placeOf(x + star.x * lies, z + star.z * lies));
      best = Math.max(best, Math.min(1, falls) * light);
    }
  return best;
}

/** Shares of visits at any time that meet each thing, in percent. */
function count(names: readonly string[], seeds: number, visits: number): void {
  console.log(
    'world          rate/min  over town  far  from orbit  bow  storms in %   days between visits with: town, bow',
  );
  for (const name of names) {
    const facts = derivePlanet(planetNamed(name).parameters);
    const met = { over: 0, beyond: 0, orbit: 0, bow: 0, rain: 0 };
    let all = 0;
    for (let seed = 1; seed <= seeds; seed += 1) {
      const sky = skyOf(name, seed, YEARS);
      const lot = new RandomStream('visits', name, seed);
      for (let i = 0; i < visits; i += 1) {
        const from = lot.between(30, YEARS * 365 - 5);
        const seen = { over: false, beyond: false, orbit: false, bow: false, rain: false };
        for (let second = 0; second < VISIT; second += FLASH_SLOT) {
          // In the middle of the time in which a flash is bright.
          const slot = Math.floor(from * (DAY_SECONDS / FLASH_SLOT)) + second / FLASH_SLOT;
          const now = sky.at(((slot + 0.35) * FLASH_SLOT) / DAY_SECONDS);
          const isNight = now.sine < 0;
          seen.over ||= now.over.length > 0;
          seen.beyond ||= isNight && now.beyond.length > 0;
          seen.orbit ||= now.byNight.length > 0;
          seen.bow ||= now.bow > PLAIN;
          seen.rain ||= now.part > 0 && now.part < 1;
        }
        all += 1;
        for (const kind of ['over', 'beyond', 'orbit', 'bow', 'rain'] as const)
          if (seen[kind]) met[kind] += 1;
      }
    }
    const share = (n: number): string => ((100 * n) / all).toFixed(1).padStart(6);
    const every = (n: number): string => (n ? (all / n).toFixed(0) : `over ${all}`).padStart(8);
    const rate = lightningOf(facts, buildWorld(planetNamed(name), 48).surface.footing.liquid);
    console.log(
      name.padEnd(14),
      (rate?.perMinute ?? 0).toFixed(2).padStart(8),
      ...[met.over, met.beyond, met.orbit, met.bow, met.rain].map(share),
      every(met.over),
      every(met.bow),
    );
  }
}

const brightest = ({ over, beyond }: Moment): number =>
  Math.max(0, ...[...over, ...beyond].map(({ power }) => power));

/** As bright as this, everybody sees a bow. */
const PLAIN = 0.25;

/** Prints every shower that has a bow, and the share of all visits that meet one, worked out exactly. */
function bows(names: readonly string[], seeds: number, years: number): void {
  const visit = VISIT / DAY_SECONDS;
  for (const name of names) {
    let [met, all, count, torn] = [0, 0, 0, 0];
    for (let seed = 1; seed <= seeds; seed += 1) {
      const sky = skyOf(name, seed, years);
      const days = years * 365;
      let until = 0;
      for (const { from, to } of sky.tornBefore(days)) {
        torn += 1;
        const seen = [...Array(80).keys()]
          .map((i) => sky.at(from + ((to - from) * i) / 80))
          .filter(({ bow }) => bow > PLAIN);
        if (seen.length === 0) continue;
        count += 1;
        const [first, last] = [seen[0]!.day, seen.at(-1)!.day];
        met += last - Math.max(first - visit, until);
        until = last;
        const best = seen.reduce((a, b) => (b.bow > a.bow ? b : a));
        const seconds = ((last - first) * DAY_SECONDS).toFixed(0);
        if (count <= 12)
          console.log(
            `  ${name} seed ${seed} day ${best.day.toFixed(5)} bow ${best.bow.toFixed(2)} sine ${best.sine.toFixed(2)} part ${best.part.toFixed(2)}, for ${seconds} s`,
          );
      }
      all += days;
    }
    const every = met > 0 ? `one visit in ${(all / met).toFixed(0)}` : 'none met';
    console.log(`${name}: ${count} bows behind ${torn} torn decks in ${all / 365} years, ${every}`);
  }
}

/** Prints every flash and every bow between two days. */
function find(name: string, seed: number, years: number, from: number, to: number): void {
  const sky = skyOf(name, seed, years);
  const first = Math.floor((from * DAY_SECONDS) / FLASH_SLOT);
  for (let slot = first; (slot * FLASH_SLOT) / DAY_SECONDS < to; slot += 1) {
    const at = (share: number): Moment => sky.at(((slot + share) * FLASH_SLOT) / DAY_SECONDS);
    // Every flash of a slot is alight at this moment, and the brightest of a few tells how it looks.
    const one = at(0.35);
    const now =
      one.over.length + one.beyond.length === 0
        ? one
        : [...Array(18).keys()]
            .map((i) => at(i / 20))
            .reduce((best, next) => (brightest(next) > brightest(best) ? next : best), one);
    const { over, bow, part, sine, beyond } = now;
    if (over.length === 0 && bow < 0.2 && beyond.length === 0) continue;
    const flashes = [...over, ...beyond].map(({ at: [x, , z], power, strikes }) => {
      const bearing = ((Math.atan2(x, z) / TAU) * 360).toFixed(0);
      return `${Math.hypot(x, z).toFixed(0)} m at ${bearing}, ${power.toFixed(2)}${strikes ? ' strikes' : ''}`;
    });
    console.log(
      now.day.toFixed(6),
      `part ${part.toFixed(2)} sine ${sine.toFixed(2)} bow ${bow.toFixed(2)}`,
      flashes.join('; '),
    );
  }
}

const [what, name = 'maren', ...numbers] = process.argv.slice(2);
const values = numbers.map(Number);
if (what === 'count') count(name.split(','), values[0] ?? 4, values[1] ?? 100);
else if (what === 'bows') bows(name.split(','), values[0] ?? 4, values[1] ?? YEARS);
else if (what === 'find') {
  const [seed = 1, years = YEARS, from = 0, to = 1] = values;
  find(name, seed, years, from, to);
} else console.log('What should it do? See the top of tools/storm-light.ts.');
