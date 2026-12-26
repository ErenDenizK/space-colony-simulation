import { MeshStandardMaterial } from 'three';
import { COT, type HomeAct } from '../../body/life/acts.ts';
import { definition as cot } from '../../objects/cot/index';
import { furnish, type Guest, tableTop, worldOf } from '../../objects/living/set';
import type { Film } from '../main';
import type { Studio } from '../studio';

type Eye = [number, number, number];
interface Set {
  guests: readonly Guest[];
  tableMeters?: number;
  /** Puts down what stands in the room. */
  dress?: (studio: Studio) => Promise<void>;
  eye: Eye;
  to: Eye;
  fov: number;
}
type Values = (name: string, otherwise: number) => number;

const SIDE = Math.PI / 2;
const WOMAN = { top: 0x70523a, hair: 0x2a1c14, skin: 0xb98362 };
const MAN = { top: 0x4e6152, hair: 0x1c1512, skin: 0x8f5f41, trousers: 0x5a4a3a };

/** A bed across the room, with the pillow on the left. */
const bedAt =
  (x: number, z: number, raised = 0) =>
  async (studio: Studio): Promise<void> => {
    const { root } = await studio.place(cot, { raised });
    root.position.set(x, 0, z);
    root.rotation.y = SIDE;
  };

const abed = (kind: 'asleep' | 'ill', values: Values): HomeAct => {
  const bed = { ...COT, raised: values('raised', 0) };
  return kind === 'ill' ? { kind, bed, sickness: values('sick', 0.8) } : { kind, bed };
};

const SCENES: Record<string, (values: Values) => Set> = {
  /** Somebody asleep. */
  asleep: (values) => ({
    guests: [
      {
        ...{ version: values('who', 2), x: 0, z: 0, heading: SIDE, act: abed('asleep', values) },
        self: selfFrom(values),
        dyes: values('who', 2) === 8 ? MAN : WOMAN,
        wool: values('wool', 0),
      },
    ],
    dress: bedAt(0, 0, values('raised', 0)),
    ...{ eye: [0.1, 1.55, 3.6], to: [0, 0.5, 0], fov: 24 },
  }),
  /** Somebody ill, and somebody who sits there. */
  ill: (values) => ({
    guests: [
      {
        ...{ version: values('who', 2), x: 0, z: 0.1, heading: SIDE, act: abed('ill', values) },
        self: { ...selfFrom(values), health: 1 - values('sick', 0.8) },
        dyes: WOMAN,
        wool: 1,
      },
      {
        ...{ version: values('by', 8), x: -0.3, z: -0.86 + 0.1, heading: values('turn', -0.25) },
        act: { kind: 'beside', whom: 0 },
        self: { ...selfFrom(values), key: 9, tired: values('worn', 0.45), female: false },
        dyes: MAN,
      },
    ],
    dress: bedAt(0, 0.1, values('raised', 0)),
    ...{ eye: [0.1, 1.55, 3.8], to: [-0.05, 0.68, -0.2], fov: 25 },
  }),
  /** Two at one table who do not speak. With `talk=1` the same two do. */
  apart: (values) => {
    const silent = values('talk', 0) === 0;
    return {
      guests: [
        {
          ...{ version: 2, x: -0.78, z: 0, heading: 1.25, dyes: WOMAN },
          self: selfFrom(values),
          ...(silent && { act: { kind: 'apart', from: 1 } as const }),
        },
        {
          ...{ version: 8, x: 0.78, z: 0, heading: -1.25, dyes: MAN },
          self: { ...selfFrom(values), key: 9, female: false },
          ...(silent && { act: { kind: 'apart', from: 0 } as const }),
        },
      ],
      tableMeters: 0.74,
      dress: (studio) => {
        const wood = new MeshStandardMaterial({ color: 0xb79a72, roughness: 0.8 });
        studio.scene.add(tableTop(wood, 0, 0.12, 0.98, 0.7));
        return Promise.resolve();
      },
      ...{ eye: [0.05, 1.5, 4], to: [0, 0.88, 0], fov: 25 },
    };
  },
};

const selfFrom = (values: Values): NonNullable<Guest['self']> => ({
  key: values('key', 3),
  ageYears: values('age', 36),
  tired: values('tired', 0.1),
  morale: values('morale', 0.8),
});

/**
 * What people do at home besides what they hold: `scene=asleep`, `ill`, or `apart`. Options: `g` for
 * the weight, `celsius`, `seed`, `at` for the second at which it begins, `who` for the figure, `tired`,
 * `morale`, `age`, `sick`, `raised` for the head end, and `ex`, `ey`, `ez`, `tx`, `ty`, `tz`, `fov` for
 * another eye.
 */
export const film: Film = {
  seconds: 12,
  build: async (studio, query) => {
    const values: Values = (name, otherwise) => Number(query.get(name) ?? otherwise);
    const scene = SCENES[query.get('scene') ?? 'asleep']!(values);
    const { eye, to, fov, tableMeters, guests, dress } = scene;
    const { move } = furnish(studio, guests, {
      seed: values('seed', 23),
      world: worldOf(values('g', 9.81)),
      celsius: values('celsius', 21),
      eye: [0.1, 1.5, 4.2],
      ...(tableMeters !== undefined && { tableMeters }),
    });
    await dress?.(studio);
    studio.look(
      [values('ex', eye[0]), values('ey', eye[1]), values('ez', eye[2])],
      [values('tx', to[0]), values('ty', to[1]), values('tz', to[2])],
      values('fov', fov),
      2.4,
    );
    const from = values('at', 0);
    return (time) => move(from + time);
  },
};
