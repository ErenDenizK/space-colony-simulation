import type { BodySelf, BodyWorld } from '../../body/traits';
import {
  type Journey,
  type JourneyOptions,
  journeyOf,
  type Line,
  type Moment,
} from '../../body/walk';
import { definition, type Figure } from '../../objects/person/index';
import type { Film } from '../main';
import type { Studio } from '../studio';

const place = (gravity: number, airDensity: number, windSpeed: number, storm = 0): BodyWorld => ({
  gravity,
  airDensity,
  windSpeed,
  // Against the chest of whoever walks to the right in the picture.
  windHeading: -Math.PI / 2,
  storm,
  footing: 'soil',
});

/** The worlds of the simulation, as a body feels them. */
export const WORLDS = {
  moon: place(1.6, 0, 0),
  thick: place(2.6, 3, 4),
  mars: place(3.7, 0.015, 7),
  windy: place(5.1, 1.3, 11),
  trappist: place(8, 1.2, 9),
  venus: place(8.9, 1, 2),
  dark: place(14.3, 0.033, 2),
  giant: place(18.2, 1.6, 7),
} as const;

export const somebody = (change: Partial<BodySelf> = {}): BodySelf => ({
  key: 3,
  female: false,
  ageYears: 34,
  bornHere: false,
  yearsHere: 8,
  health: 1,
  morale: 0.7,
  tired: 0.1,
  suitKilograms: 40,
  ...change,
});

export interface Walker {
  journey: Journey;
  figure: Figure;
  /** Shows a second of the journey, seen from a point that may move along. */
  show: (seconds: number, seenFromX?: number, atZ?: number) => Moment;
}

/** Brings somebody into the studio. By default they walk to the right, for as long as it takes. */
export async function enter(
  studio: Studio,
  self: BodySelf,
  world: BodyWorld,
  look: { accent?: number; seed?: number; line?: Line; options?: JourneyOptions } = {},
): Promise<Walker> {
  const { accent = 0, seed = 1, line = [0, 0, 60, 0], options = { back: false } } = look;
  const journey = journeyOf(self, world, line, options);
  const figure = (await studio.place(definition, { pose: 1, accent }, { seed })) as Figure;
  figure.root.scale.setScalar(journey.scale);
  return {
    journey,
    figure,
    show: (seconds, seenFromX = 0, atZ = 0) => {
      const moment = journey.at(seconds);
      figure.root.position.set(moment.x - seenFromX, moment.y, moment.z + atZ);
      figure.root.rotation.y = moment.heading;
      figure.show(moment.pose);
      return moment;
    },
  };
}

/** Seconds that a journey needs to cover some meters. */
export function secondsTo(journey: Journey, meters: number): number {
  let [low, high] = [0, journey.seconds];
  for (let i = 0; i < 30; i += 1) {
    const middle = (low + high) / 2;
    if (journey.at(middle).distance < meters) low = middle;
    else high = middle;
  }
  return high;
}

/**
 * One person from the side, with the camera walking along. Query: `world`, `from` (seconds of the
 * journey), and any value of a body, such as `ageYears=80&tired=0.9&bornHere=1&storm=0.3`.
 * `view=front` looks into the face.
 */
export const film: Film = {
  seconds: 4,
  build: async (studio, query) => {
    const number = (name: string, usual: number): number => Number(query.get(name) ?? usual);
    const world = {
      ...WORLDS[(query.get('world') ?? 'mars') as keyof typeof WORLDS],
      ...(query.has('storm') && { storm: number('storm', 0) }),
      ...(query.has('windHeading') && { windHeading: number('windHeading', 0) }),
    };
    const usual = somebody();
    const self = somebody({
      key: number('key', usual.key),
      female: number('female', 0) > 0,
      ageYears: number('ageYears', usual.ageYears),
      bornHere: number('bornHere', 0) > 0,
      yearsHere: number('yearsHere', usual.yearsHere),
      tired: number('tired', usual.tired),
      suitKilograms: number('suit', usual.suitKilograms),
    });
    const walker = await enter(studio, self, world, {
      line: [0, 0, number('length', 60), 0],
      options: { back: query.get('back') === '1' },
    });
    if (query.get('view') === 'front') studio.look([6, 1.1, 0.6], [0, 0.95, 0], 22, 3);
    else studio.look([0.4, 1.15, 7], [0, 0.95, 0], 20, 3);
    const from = number('from', secondsTo(walker.journey, 6));
    const still = query.get('stay') === '1';
    return (time) => {
      const { x } = walker.journey.at(from + time);
      walker.show(from + time, still ? number('at', 0) : x);
    };
  },
};
