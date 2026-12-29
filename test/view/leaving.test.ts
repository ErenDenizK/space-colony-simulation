import { beforeAll, describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { ShownColony } from '../../src/view/shown.ts';
import type { Town } from '../../src/view/town.ts';
import { awakeAtHome } from '../../src/view/windows.ts';
import { buildWorld, terrainOf } from '../../src/view/world.ts';

const quiet = new Proxy(
  {},
  { get: (_, key) => (key === 'flotilla' ? null : () => null) },
) as unknown as Town;

const YEARS = 12;
const PICTURE_SECONDS = 0.25;
const DAYS_PER_PICTURE = 20;

describe('the window that the eye goes to', () => {
  let colony: ShownColony;

  beforeAll(() => {
    const planet = findPreset('maren');
    const { state } = runColony(createExperiment(planet, 3, {}, YEARS));
    const world = buildWorld(planet, 120);
    const place = {
      ...{ planet, facts: derivePlanet(planet.parameters), world, terrain: terrainOf(world) },
    };
    colony = new ShownColony(place, quiet, state);
  }, 240_000);

  const show = (day: number, walked: number): void => {
    colony.moveTo(day, 0.8, walked, true);
    colony.appear(true, { walked, seen: true, exact: false, playing: true, calm: false });
  };

  it('is behind no cloth while another home can be seen', () => {
    const { placements } = colony.plan;
    const wrong: string[] = [];
    let atWork = 0;
    for (let picture = 0; picture * DAYS_PER_PICTURE < YEARS * 365; picture += 1) {
      const day = picture * DAYS_PER_PICTURE;
      show(day, picture * PICTURE_SECONDS);
      const covered = new Set(
        colony.covers.filter(({ cover }) => cover > 0.1).map(({ over }) => over),
      );
      const homes = placements.flatMap(({ kind, structure }, row) =>
        kind === 'house' && colony.rowOf(structure!) === row ? [row] : [],
      );
      const isSeen = homes.some((row) => !covered.has(row));
      if (homes.some((row) => covered.has(row)) && isSeen) atWork += 1;
      const chosen = colony.chooseTarget(new Set());
      if (chosen && covered.has(chosen.placement) && isSeen) wrong.push(`day ${day}`);
    }
    expect(atWork).toBeGreaterThan(10);
    expect(wrong).toEqual([]);
  });

  it('keeps its room as it is until the eye has turned away', () => {
    const slotsOf = (person: number): number[] =>
      colony
        .heard(0)
        .stays.filter((stay) => stay.person === person)
        .map(({ slot }) => slot);
    const guest = colony.state.people.find(({ id }) => slotsOf(id).some((slot) => slot > 0))!.id;
    const usual = slotsOf(guest);
    const day = YEARS * 365;
    colony.moveTo(day, 0.8, 1000);
    colony.follow(guest);
    const atFront = slotsOf(guest);
    expect(atFront.every((slot) => slot === 0)).toBe(true);
    const window = { placement: colony.rowOf(colony.followedHouse!) ?? 0, slot: 0 };
    colony.follow(null, true);
    colony.leave(window);
    expect(colony.isLeaving).toBe(true);
    expect(slotsOf(guest)).toEqual(atFront);
    // Until the years go on, nothing changes there, even if the eye is nearer to the next window.
    colony.passMiddle();
    expect(colony.isLeaving).toBe(false);
    colony.moveTo(day, 0.8, 1001);
    expect(slotsOf(guest)).toEqual(atFront);
    colony.moveTo(day, 0.8, 1002, true);
    expect(slotsOf(guest)).toEqual(usual);
    colony.follow(guest);
    colony.follow(null, true);
    colony.leave(window);
    colony.leave(null);
    expect(slotsOf(guest)).toEqual(usual);
    // From far away, nobody sees the change.
    colony.follow(guest);
    colony.follow(null);
    expect(slotsOf(guest)).toEqual(usual);
  });

  it('has somebody in its room, whenever the eye sets out for whoever lives there', () => {
    const day = YEARS * 365 - 40;
    let seconds = 0;
    const lookAt = (clock: number, on = day): Set<number> => {
      seconds += 0.25;
      colony.moveTo(on, clock, seconds);
      colony.appear(false, {
        ...{ walked: seconds, seen: true, exact: false, playing: false, calm: false },
      });
      return new Set(colony.outside.map(({ person }) => person));
    };
    /** People who are outside after half a minute of rest. */
    const after = (clock: number, host: number | null): Set<number> => {
      colony.follow(null);
      colony.host = host;
      // After a leap to another day, everybody is put somewhere anew.
      lookAt(clock, day - 400);
      let out = new Set<number>();
      for (let i = 0; i < 120; i += 1) out = lookAt(clock);
      return out;
    };
    let [hosts, stayed] = [0, 0];
    for (const clock of [0.33, 0.45, 0.75]) {
      const usual = [...after(clock, null)].filter((person) => person >= 0);
      for (const person of usual.slice(0, 4)) {
        hosts += 1;
        // They stay for whoever comes, unless somebody else of the house is up and at home.
        const others = colony
          .heard(0)
          .stays.filter(({ from, to }) => from <= day && day < to)
          .filter((stay, _, all) => {
            const own = all.find((one) => one.person === person);
            const isGrown = day - colony.state.people[stay.person]!.bornDay >= 16 * 365;
            const isUp = awakeAtHome({ person: stay.person, followed: false }, clock);
            return own && stay.house === own.house && stay !== own && isGrown && isUp;
          })
          .map((stay) => stay.person);
        const check = (out: ReadonlySet<number>): void => {
          const isLeft = others.some((one) => colony.goneOut(one) === null);
          if (out.has(person)) expect(isLeft, `${person} at ${clock}`).toBe(true);
          else stayed += 1;
        };
        check(after(clock, person));
        colony.follow(person);
        for (let i = 0; i < 20; i += 1) check(lookAt(clock));
      }
    }
    expect(hosts).toBeGreaterThan(5);
    expect(stayed).toBeGreaterThan(0);
    colony.host = null;
    colony.follow(null);
  });
});
