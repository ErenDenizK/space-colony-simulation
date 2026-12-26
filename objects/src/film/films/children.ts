import { Color, type Mesh, MeshBasicMaterial, type Object3D } from 'three';
import { outlineOf } from '../../body/stature.ts';
import { treadOf, waitOf } from '../../body/walk';
import { definition, type Figure } from '../../objects/person/index';
import type { Film } from '../main';
import type { Studio } from '../studio';
import { somebody, WORLDS } from './walk-one';

/** Paints everything of a figure in one color, to judge nothing but its outline. */
function blacken(root: Object3D): void {
  const ink = new MeshBasicMaterial({ color: new Color(0x23211f) });
  root.traverse((part) => {
    if ((part as Mesh).isMesh) (part as Mesh).material = ink;
    if (part.name === 'gleam' || part.name === 'contact') part.visible = false;
  });
}

/**
 * Children in suits beside a grown person, in place. Options: `ages=34,10,5`, and a minus before an
 * age shows it as the grown figure in that size, as it was before; `turn` in degrees, `world`,
 * `stand=1` for those who wait, `black=1` for outlines, `away` and `fov` for the eye, `high` for the
 * height it looks at, `apart`, `suit` in kilograms, and `born=1`.
 */
export const film: Film = {
  seconds: 6,
  build: async (studio, query) => {
    const number = (name: string, otherwise: number): number =>
      Number(query.get(name) ?? otherwise);
    const world = {
      ...WORLDS[(query.get('world') ?? 'mars') as keyof typeof WORLDS],
      windSpeed: number('wind', 0),
    };
    const ages = (query.get('ages') ?? '34,10,5').split(',').map(Number);
    const apart = number('apart', 1.1);
    const moves = await Promise.all(
      ages.map(async (age, i) => {
        const self = somebody({
          key: 3 + 4 * i,
          ageYears: Math.abs(age),
          bornHere: number('born', 1) === 1 && Math.abs(age) < 18,
          suitKilograms: Math.abs(age) < 14 ? number('suit', 14) : 40,
          morale: 0.9,
        });
        const { size, stature } = outlineOf(self, world.gravity);
        const wasGrown = age < 0;
        const values = { pose: 1, accent: i % 4, build: wasGrown ? 0 : stature.version };
        const figure = await enterAt(studio, values, number('seed', 2) + i);
        const { root } = figure;
        root.scale.setScalar(wasGrown ? (size * stature.meters) / 1.75 : size);
        root.position.set((i - (ages.length - 1) / 2) * apart, 0, 0);
        root.rotation.y = (number('turn', 25) * Math.PI) / 180;
        if (number('black', 0) === 1) blacken(root);
        const tread = number('stand', 0) === 1 ? waitOf(self, world) : treadOf(self, world);
        return (time: number) => figure.show(tread.at(time));
      }),
    );
    const [away, high] = [number('away', 7), number('high', 0.85)];
    studio.look([0, high + number('above', 0.05) * away, away], [0, high, 0], number('fov', 22), 5);
    return (time) => moves.forEach((move) => move(time));
  },
};

const enterAt = async (
  studio: Studio,
  values: Record<string, number>,
  seed: number,
): Promise<Figure> => (await studio.place(definition, values, { seed })) as Figure;
