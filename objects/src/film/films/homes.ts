import { Vector3 } from 'three';
import type { Footing, ObjectDefinition } from '../../contract';
import { loadDefinition } from '../../registry';
import type { Film } from '../main';

/**
 * Homes in a row, for one picture: --film homes --still --strip 1 --columns 1
 * --query "row=home-coil?hands=0&weight=0|home-coil?hands=1&weight=0". Encode the row, because its
 * signs mean something in a query too. `seed` and `footing` are read like parameters. Options:
 * `high` is the height of the eye in meters, `turn` the angle in degrees from which it looks.
 */
export const film: Film = {
  seconds: 1,
  build: async (studio, query) => {
    const scale = await loadDefinition('person');
    const row = (query.get('row') ?? 'house').split('|');
    const found: { definition: ObjectDefinition; options: URLSearchParams }[] = await Promise.all(
      row.map(async (one) => {
        const [id = '', options] = one.split('?');
        return { definition: await loadDefinition(id), options: new URLSearchParams(options) };
      }),
    );
    let x = 0;
    for (const { definition, options } of found) {
      const values = Object.fromEntries(
        [...options].filter(([, v]) => !Number.isNaN(Number(v))).map(([k, v]) => [k, Number(v)]),
      );
      const { root } = await studio.place(definition, values, {
        seed: values.seed ?? 1,
        footing: (options.get('footing') ?? 'soil') as Footing,
      });
      // Heaped soil may run far beyond the house.
      const half = Math.min(definition.radiusMeters, 7.5);
      root.position.x = x + half;
      const person = await studio.place(scale, { pose: 0 });
      person.root.position.set(x + 2 * half + 0.3, 0, 2.5);
      x += 2 * half + 1.5;
    }
    const turn = (Number(query.get('turn') ?? 6) * Math.PI) / 180;
    const away = Math.max(14, x);
    const { aspect } = studio.camera;
    // Wide enough for the row, and high enough for a roof.
    const half = Math.max((x / 2) * 1.12, 3.2 * aspect);
    const fovDegrees = (Math.atan(half / away / aspect) * 360) / Math.PI;
    const middle = new Vector3(x / 2 - 0.8, 1.7, 0);
    const from = middle
      .clone()
      .add(new Vector3(Math.sin(turn), 0, Math.cos(turn)).multiplyScalar(away));
    from.y = Number(query.get('high') ?? 3.2);
    studio.look(from.toArray(), middle.toArray(), fovDegrees, x / 2 + 6);
    return () => undefined;
  },
};
