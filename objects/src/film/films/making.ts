import { Color, PMREMGenerator, Scene } from 'three';
import type { Footing } from '../../contract';
import { makingOf } from '../../kit/making';
import { planFor } from '../../making';
import { loadDefinition } from '../../registry';
import { showMaking } from '../../stage/making-view';
import type { Film } from '../main';

const SECONDS = 12;

/**
 * An object from bare ground to its first day in use, while the camera walks slowly around it:
 * --query "object=home-coil&p.shape=2". Options: `seed`, `footing`, `from` and `turn` (where the
 * camera begins and how far it walks, in degrees), `high` (of the eye, in meters), `near` (1 frames
 * the whole object, less comes closer), `plain=1` (leaves out what the object says about its
 * making), `down=1` (backwards), and `report=1` (prints which part comes when; `least` is the smallest size
 * in meters).
 */
export const film: Film = {
  seconds: SECONDS,
  build: async (studio, query) => {
    const number = (name: string, otherwise: number): number =>
      Number(query.get(name) ?? otherwise);
    // Solar cells mirror the sky, and without one their shader does not compile.
    const sky = new Scene();
    sky.background = new Color(0xb9b6ae);
    studio.scene.environment = new PMREMGenerator(studio.renderer).fromScene(sky).texture;
    studio.scene.environmentIntensity = 0.12;
    const id = query.get('object') ?? 'antenna';
    const definition = await loadDefinition(id);
    const values = Object.fromEntries(
      [...query]
        .filter(([key]) => key.startsWith('p.'))
        .map(([key, value]) => [key.slice(2), Number(value)]),
    );
    const built = await studio.place(definition, values, {
      seed: number('seed', 1),
      footing: (query.get('footing') ?? 'soil') as Footing,
    });
    const making = makingOf(built, number('plain', 0) === 1 ? {} : planFor(id, built));
    if (number('report', 0) === 1)
      console.info(
        making.report
          .filter(({ sizeMeters }) => sizeMeters > number('least', 0.9))
          .sort((a, b) => a.comes - b.comes)
          .map(({ mesh, stage, way, comes, done, middle, sizeMeters, on }) =>
            [mesh, stage || '-', way, comes, done, ...middle, sizeMeters, on]
              .map((value) => (typeof value === 'number' ? value.toFixed(2) : value))
              .join(' '),
          )
          .join('\n'),
      );
    const show = showMaking(built.root, making);
    const height = definition.heightMeters;
    const radius = Math.max(definition.radiusMeters, height * 0.6);
    const away = Math.max(definition.radiusMeters * 3.6, height * 2.7) * number('near', 1);
    const start = number('from', 10);
    const turn = number('turn', 50);
    const high = number('high', Math.max(2.5, height * 0.8));
    return (time) => {
      const share = Math.min(1, time / SECONDS);
      const angle = ((start + turn * share) * Math.PI) / 180;
      studio.look(
        [Math.sin(angle) * away, high, Math.cos(angle) * away],
        [0, height * 0.47, 0],
        30,
        radius * 1.4,
      );
      built.update?.(time);
      show(number('down', 0) === 1 ? 1 - share : share);
    };
  },
};
