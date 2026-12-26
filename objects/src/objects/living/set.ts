import {
  type BufferGeometry,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  type Scene,
  SphereGeometry,
  Vector3,
} from 'three';
import { type HomeAct, liesDown } from '../../body/life/acts.ts';
import { COVER_BONES } from '../../body/life/cover.ts';
import { BONE_COUNT, BONE_NUMBERS } from '../../body/life/figure.ts';
import { Household } from '../../body/life/life.ts';
import type { LifeRoom, Lodger } from '../../body/life/room.ts';
import type { BodySelf, BodyWorld } from '../../body/traits.ts';
import { rod, softBox } from '../../kit/shapes';
import type { SurfaceKit } from '../../kit/surfaces';
import { LivingCover } from '../cover/index';
import { sitterOf } from './figures';
import { type Dyes, LivingPerson } from './person';

/** A world with nothing special but its weight. */
export const worldOf = (gravity: number): BodyWorld => ({
  gravity,
  airDensity: 1.2,
  windSpeed: 0,
  windHeading: 0,
  storm: 0,
  footing: 'deck',
});

export const selfOf = (values: Partial<BodySelf> = {}): BodySelf => ({
  key: 1,
  female: true,
  ageYears: 34,
  bornHere: false,
  yearsHere: 6,
  health: 1,
  morale: 0.8,
  tired: 0.1,
  suitKilograms: 0,
  ...values,
});

export interface Guest {
  version: number;
  self?: Partial<BodySelf>;
  x: number;
  z: number;
  heading?: number;
  scale?: number;
  dyes?: Partial<Dyes>;
  act?: HomeAct;
  /** Leaves out the stool, for whoever sits on something that is there already. */
  noStool?: boolean;
  /** Color of the blanket. */
  wool?: number;
}

interface Place {
  scene: Scene;
  surfaces: SurfaceKit;
}

const SEAT_METERS = 0.45;
/** A folding stool for those who sit. */
export const stoolParts = (): BufferGeometry[] => [
  softBox([0.42, 0.045, 0.36], [0, SEAT_METERS - 0.03, -0.02], 0.02),
  ...[-0.17, 0.17].flatMap((x) =>
    [-1, 1].map((s) =>
      rod(new Vector3(x, 0, s * 0.15), new Vector3(x, SEAT_METERS - 0.04, -s * 0.15), 0.011),
    ),
  ),
];

/** People in a room for a film: figures, stools under those who sit, and one household for all. */
export function furnish(
  { scene, surfaces }: Place,
  guests: readonly Guest[],
  room: Omit<LifeRoom, 'seed'> & { seed?: number },
): { household: Household; move: (seconds: number) => void } {
  const canvas = new MeshStandardMaterial({ color: 0x9a8c74, roughness: 0.95 });
  const water = new MeshStandardMaterial({ color: 0xbfd4dc, roughness: 0.2 });
  const lodgers = guests.map((guest, i): Lodger => ({
    figure: sitterOf(guest.version).life,
    self: selfOf({ key: i + 3, ...guest.self }),
    at: [guest.x, 0, guest.z],
    heading: guest.heading ?? 0,
    scale: guest.scale ?? 1,
    ...(guest.act && { act: guest.act }),
  }));
  const household = new Household({ seed: 1, ...room }, lodgers);
  const drops: Object3D[][] = [];
  const people = guests.map(({ version, dyes }, i) => {
    const person = new LivingPerson(surfaces, version, dyes);
    const { at, heading, scale, figure } = lodgers[i]!;
    person.root.position.set(...at);
    person.root.rotation.y = heading;
    person.root.scale.setScalar(scale);
    scene.add(person.root);
    if (figure.seated && !guests[i]!.noStool && !liesDown(guests[i]!.act)) {
      person.root.add(...stoolParts().map((part) => new Mesh(part, canvas)));
    }
    if (figure.doing === 'working') person.root.add(tableTop(canvas, 0, 0.52, 0.9, 0.62));
    drops.push(
      figure.things[0]?.name === 'can'
        ? Array.from({ length: 24 }, () => {
            const drop = new Mesh(new SphereGeometry(0.0042, 6, 5), water);
            person.root.add(drop);
            return drop;
          })
        : [],
    );
    return person;
  });
  const covers = guests.map(({ act, wool }, i) => {
    if (!liesDown(act)) return null;
    const cover = new LivingCover(surfaces, wool);
    cover.root.position.set(...lodgers[i]!.at);
    cover.root.rotation.y = lodgers[i]!.heading;
    scene.add(cover.root);
    return cover;
  });
  const folds = new Float32Array(COVER_BONES * BONE_NUMBERS);
  const numbers = new Float32Array(people.length * BONE_COUNT * BONE_NUMBERS);
  return {
    household,
    move: (seconds) => {
      household.at(seconds, numbers);
      people.forEach((person, i) => {
        person.follow(numbers, i * BONE_COUNT * BONE_NUMBERS);
        if (household.cover(i, seconds, folds)) covers[i]!.follow(folds);
        const places = drops[i]!.length > 0 ? household.drops(i, seconds) : [];
        drops[i]!.forEach((drop, d) => {
          drop.visible = places.length > d * 3;
          if (drop.visible)
            drop.position.set(places[d * 3]!, places[d * 3 + 1]!, places[d * 3 + 2]!);
        });
      });
    },
  };
}

export const TABLE_METERS = 0.74;
export function tableTop(
  material: MeshStandardMaterial,
  x: number,
  z: number,
  wide: number,
  deep: number,
): Mesh {
  const top = new Mesh(softBox([wide, 0.035, deep], [x, TABLE_METERS - 0.018, z], 0.012), material);
  top.castShadow = true;
  top.receiveShadow = true;
  for (const [dx, dz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    const foot = top.position
      .clone()
      .set(x + dx * (wide / 2 - 0.06), 0, z + dz * (deep / 2 - 0.05));
    top.add(new Mesh(rod(foot, foot.clone().setY(TABLE_METERS - 0.03), 0.016), material));
  }
  return top;
}
