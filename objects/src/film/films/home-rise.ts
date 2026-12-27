import type { Household } from '../../body/life/life.ts';
import type { BodySelf } from '../../body/traits.ts';
import { furnish, worldOf } from '../../objects/living/set';
import type { Film } from '../main';

const CASES: readonly [gravity: number, self: Partial<BodySelf>][] = [
  [3.7, { bornHere: true }],
  [9.81, {}],
  [14.3, {}],
  [9.81, { ageYears: 80 }],
  [9.81, { tired: 0.95, morale: 0.15, health: 0.5 }],
];

/** The moment at which somebody has just left the seat for the first time, or comes back to it. */
function crossing(household: Household, wantsDown: boolean): number {
  const step = 0.05;
  for (let time = 5; time < 900; time += step) {
    const [now, next] = [household.upright(0, time), household.upright(0, time + step)];
    if (wantsDown ? now > 0.97 && next < now && next <= 0.97 : now < 0.03 && next >= 0.03)
      return time;
  }
  return 0;
}

/**
 * The same woman gets up from the same seat: born under 3.7 m/s2, then at 9.8 and 14.3, and at 9.8
 * with eighty years, and worn out. All of them leave the seat at the same moment. Options: `down=1`
 * for sitting down, `version` for another figure, `turn` for the side in degrees.
 */
export const film: Film = {
  seconds: 5,
  build: async (studio, query) => {
    const number = (name: string, otherwise: number): number =>
      Number(query.get(name) ?? otherwise);
    const wantsDown = number('down', 0) === 1;
    const moves = CASES.map(([gravity, self], i) => {
      const { household, move } = furnish(
        studio,
        [
          {
            version: number('version', 2),
            x: (i - (CASES.length - 1) / 2) * 1.05,
            z: 0,
            heading: (number('turn', 60) * Math.PI) / 180,
            self: { key: 5, ageYears: 36, tired: 0, ...self },
          },
        ],
        { seed: 8, world: worldOf(gravity), celsius: 21, eye: [0, 1.5, 6] },
      );
      const start = crossing(household, wantsDown) - (wantsDown ? 0.4 : 1.6);
      return (time: number): void => move(start + time);
    });
    studio.look([0, 1.4, 7.5], [0, 0.85, 0], 21, 4);
    return (time) => moves.forEach((move) => move(time));
  },
};
