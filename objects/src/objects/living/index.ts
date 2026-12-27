import { DoubleSide, Mesh } from 'three';
import { BONE_COUNT, BONE_NUMBERS, rigOf, writeBones } from '../../body/life/figure.ts';
import { Household } from '../../body/life/life.ts';
import { loopedPose } from '../../body/life/loop.ts';
import type { BodySelf } from '../../body/traits.ts';
import type { Motion, ObjectDefinition } from '../../contract';
import { FIGURE_COUNT, sitterOf } from './figures';
import { LivingPerson } from './person';
import { selfOf, stoolParts, worldOf } from './set';

const LOOP = { from: 6, seconds: 24 };

/**
 * One of the twenty people at home, alive. In a window a `Household` moves them, which never repeats
 * and lets them talk with each other; the motions here are stretches of it that close.
 */
export const definition = {
  id: 'living',
  title: 'Person at home',
  radiusMeters: 0.7,
  heightMeters: 1.8,
  parameters: {
    version: { label: 'Who', min: 0, max: FIGURE_COUNT - 1, step: 1, initial: 2 },
    gravity: { label: 'Gravity, m/s²', min: 1, max: 20, step: 0.1, initial: 9.8 },
    age: { label: 'Age in years', min: 4, max: 95, step: 1, initial: 36 },
    years: { label: 'Years here', min: 0, max: 40, step: 0.5, initial: 6 },
    tired: { label: 'Tiredness', min: 0, max: 1, step: 0.05, initial: 0.1 },
    stool: { label: 'Stool to sit on', min: 0, max: 1, step: 1, initial: 1 },
    warmth: { label: 'Warmth of the room, °C', min: 0, max: 24, step: 1, initial: 21 },
  },
  shots: {
    close: { position: [0.5, 1.35, 2.9], target: [0, 0.82, 0.05], fovDegrees: 32 },
    hands: { position: [0.35, 1.15, 1.35], target: [0, 0.85, 0.1], fovDegrees: 30 },
    profile: { position: [2.9, 1.2, 0.3], target: [0, 0.8, 0.1], fovDegrees: 32 },
  },
  build: ({ surfaces }, values) => {
    const {
      version = 2,
      gravity = 9.8,
      age = 36,
      years = 6,
      tired = 0.1,
      warmth = 21,
      stool = 1,
    } = values;
    const who = Math.round(version);
    const { life } = sitterOf(who);
    const person = new LivingPerson(surfaces, who);
    if (life.seated && stool > 0.5) {
      const canvas = surfaces.createSurface({ color: 0x9a8c74, side: DoubleSide, roughness: 0.95 });
      person.root.add(...stoolParts().map((part) => new Mesh(part, canvas)));
    }
    const homeOf = (self: Partial<BodySelf>, celsius: number): Household =>
      new Household({ seed: 1, world: worldOf(gravity), celsius, eye: [0, 1.5, 4] }, [
        {
          figure: life,
          self: selfOf({ key: who, ageYears: age, yearsHere: years, tired, ...self }),
          at: [0, 0, 0],
          heading: 0,
          scale: 1,
        },
      ]);
    const rig = rigOf(life);
    const numbers = new Float32Array(BONE_COUNT * BONE_NUMBERS);
    const loop = (home: Household): Motion => ({
      seconds: LOOP.seconds,
      loops: true,
      pose: (time) => {
        writeBones(rig, loopedPose(home, 0, LOOP, time), numbers);
        person.follow(numbers);
      },
    });
    const home = homeOf({}, warmth);
    return {
      root: person.root,
      update: (time) => {
        home.bones(0, time, numbers);
        person.follow(numbers);
      },
      motions: {
        [life.seated ? 'sit' : 'stand']: loop(home),
        tired: loop(homeOf({ tired: 1, morale: 0.2, health: 0.5 }, warmth)),
        old: loop(homeOf({ ageYears: 80 }, warmth)),
        cold: loop(homeOf({ morale: 0.3 }, 4)),
      },
    };
  },
} satisfies ObjectDefinition;
