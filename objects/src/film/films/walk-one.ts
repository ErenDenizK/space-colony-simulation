import { Mesh, MeshStandardMaterial, PlaneGeometry } from 'three';
import { outlineOf } from '../../body/stature.ts';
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
  const { size, stature } = outlineOf(self, world.gravity);
  const values = { pose: 1, accent, build: stature.version };
  const figure = (await studio.place(definition, values, { seed })) as Figure;
  figure.root.scale.setScalar(size);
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

/**
 * A line on the ground at every meter under somebody whom the camera follows, so that one sees how
 * far a step goes and that no foot slides. Returns what moves the lines: the place on the way that
 * the camera looks at, and where in the picture that is.
 */
export function meterMarks(
  studio: Studio,
  widthMeters: number,
  depthMeters = 1.1,
): (metersOnWay: number, atX: number, atZ?: number) => void {
  const paint = new MeshStandardMaterial({ color: 0x6f6a61, roughness: 1 });
  const marks = Array.from({ length: Math.floor(widthMeters) + 1 }, () => {
    const mark = new Mesh(new PlaneGeometry(1, depthMeters).rotateX(-Math.PI / 2), paint);
    mark.receiveShadow = true;
    studio.scene.add(mark);
    return mark;
  });
  return (metersOnWay, atX, atZ = 0) => {
    const first = Math.ceil(metersOnWay - widthMeters / 2);
    marks.forEach((mark, i) => {
      const x = first + i - metersOnWay;
      // A line leaves its lane by getting thinner, not by stopping short.
      const left = Math.min(1, (widthMeters / 2 - x) / 0.1, (x + widthMeters / 2) / 0.1);
      mark.visible = left > 0;
      mark.scale.x = 0.035 * Math.max(left, 0.01);
      mark.position.set(atX + x, 0.012, atZ);
    });
  };
}

/**
 * Films several people side by side, each with a camera that keeps their mean speed: from their
 * right, or with `front` from ahead.
 */
export function abreast(
  studio: Studio,
  walkers: readonly { walker: Walker; from: number; atX: number }[],
  seconds: number,
  widthMeters: number,
  front = false,
): (time: number) => void {
  if (front) studio.look([14.5, 2.1, 0], [0, 0.92, 0], 22, 7.5);
  const cast = walkers.map((one) => ({
    ...one,
    mark: front ? meterMarks(studio, 5, widthMeters) : meterMarks(studio, widthMeters),
  }));
  return (time) => {
    for (const { walker, from, atX, mark } of cast) {
      const a = walker.journey.at(from).x;
      const b = walker.journey.at(from + seconds).x;
      const mean = a + ((b - a) * time) / seconds;
      // From ahead, the right of the picture is toward -z.
      const [x, z] = front ? [0, -atX] : [atX, 0];
      walker.show(from + time, mean - x, z);
      mark(mean, x, z);
    }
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
    else studio.look([0.4, 1.6, 7], [0, 0.95, 0], 20, 3);
    const from = number('from', secondsTo(walker.journey, 6));
    const still = query.get('stay') === '1';
    const mark = meterMarks(studio, 6);
    return (time) => {
      const x = still ? number('at', 0) : walker.journey.at(from + time).x;
      walker.show(from + time, x);
      mark(x, 0);
    };
  },
};
