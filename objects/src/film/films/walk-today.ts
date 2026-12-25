import { definition } from '../../objects/person/index';
import { WALK_METERS_PER_SECOND } from '../../objects/person/poses';
import type { Film } from '../main';

/** The walk that every world had: the yardstick for a better one. */
export const film: Film = {
  seconds: 5,
  build: async (studio) => {
    const person = await studio.place(definition, { pose: 1 }, { seed: 3 });
    person.root.rotation.y = Math.PI / 2;
    studio.look([0, 1.25, 7], [0, 0.95, 0], 32, 4);
    return (time) => {
      person.root.position.x = (time - 2.5) * WALK_METERS_PER_SECOND;
      person.update?.(time);
    };
  },
};
