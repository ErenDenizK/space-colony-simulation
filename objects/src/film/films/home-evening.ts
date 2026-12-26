import { MeshStandardMaterial } from 'three';
import { furnish, tableTop, worldOf } from '../../objects/living/set';
import type { Film } from '../main';

/**
 * An evening: two at a table, and a child with a paper glider. Options: `g`, `tired`, `celsius`,
 * `seed`, `old=1` for two old ones, and `far=1` for the size that they have in the window.
 */
export const film: Film = {
  seconds: 12,
  build: async (studio, query) => {
    const number = (name: string, otherwise: number): number =>
      Number(query.get(name) ?? otherwise);
    const old = number('old', 0) === 1;
    const tired = number('tired', 0.1);
    const ageYears = old ? 76 : 37;
    const { move } = furnish(
      studio,
      [
        {
          version: old ? 13 : 2,
          x: -0.62,
          z: 0.3,
          heading: 0.55,
          self: { ageYears, tired },
          dyes: { top: 0x70523a, hair: 0x2a1c14, skin: 0xb98362 },
        },
        {
          version: old ? 14 : 10,
          x: 0.92,
          z: old ? 0.25 : -0.05,
          heading: -0.6,
          self: { ageYears, tired, female: false },
          dyes: { top: 0x4e6152, hair: 0x1c1512, skin: 0x8f5f41, trousers: 0x5a4a3a },
        },
        {
          version: 17,
          // Close enough to the mother for a hand on the shoulder.
          x: -0.16,
          z: 0.06,
          heading: 0.3,
          self: { ageYears: 10, tired },
          dyes: { top: 0xa9803a, hair: 0x241a14, skin: 0xa4714f },
        },
      ],
      {
        seed: number('seed', 23),
        world: worldOf(number('g', 9.81)),
        celsius: number('celsius', 21),
        eye: [0.1, 1.5, 4.2],
      },
    );
    const wood = new MeshStandardMaterial({ color: 0xb79a72, roughness: 0.8 });
    studio.scene.add(tableTop(wood, -0.75, -0.45, 1.1, 0.62));
    const fov = number('far', 0) === 1 ? 40 : 26;
    studio.look([0.35, 1.5, 4.4], [0.12, 0.92, 0], fov, 3);
    return move;
  },
};
