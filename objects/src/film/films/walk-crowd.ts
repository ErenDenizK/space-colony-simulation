import type { BodySelf } from '../../body/traits';
import type { Film } from '../main';
import { enter, somebody, type Walker, WORLDS } from './walk-one';

/** Ages in a colony some years after the landing, and who of them was born there. */
function crowdOf(year: number): BodySelf[] {
  // They landed between 22 and 45 years old, and had their children from the second year on.
  const landed = [24, 29, 33, 37, 41, 45].map((age) => age + year).filter((age) => age < 86);
  const born = [1, 4, 8, 13, 19, 26, 32].map((after) => year - after).filter((age) => age > 5);
  // The older a colony is, the fewer of its founders are left in it.
  const left = landed.slice(0, Math.max(2, 7 - Math.round(year / 10) - (born.length > 2 ? 1 : 0)));
  return [
    ...left.map((ageYears, i) =>
      somebody({ key: 3 + i * 5, ageYears, yearsHere: year, female: i % 2 === 1, tired: 0.12 * i }),
    ),
    ...born.map((ageYears, i) =>
      somebody({
        key: 41 + i * 3,
        ageYears,
        yearsHere: ageYears,
        bornHere: true,
        female: i % 2 === 0,
        tired: 0.05 * i,
        suitKilograms: ageYears < 14 ? 20 : 40,
      }),
    ),
  ].slice(0, 7);
}

/**
 * A whole crowd as the page shows it, from 8 to 30 meters away and a little from above: in the first
 * year (left), the 15th (middle), and the 40th (right). Mars unless the query says `world=`.
 */
export const film: Film = {
  seconds: 8,
  build: async (studio, query) => {
    const sky = WORLDS[(query.get('world') ?? 'mars') as keyof typeof WORLDS];
    const world = { ...sky, windHeading: Math.PI / 5 };
    studio.look([0, 6.2, 15], [0, 0.4, -2], 34, 12);
    const cast: { walker: Walker; from: number; x: number; z: number }[] = [];
    for (const [group, year] of [1, 15, 40].entries()) {
      for (const [i, self] of crowdOf(year).entries()) {
        const toward = i % 2 === 0 ? 1 : -1;
        const walker = await enter(studio, self, world, {
          accent: group,
          seed: i + 1,
          // Toward the camera or away from it, at a slant that shows the side as well.
          line: [0, 0, toward * 20, toward * 56],
          options: { back: false, waitHere: 0.5 },
        });
        // Three groups that spread like the view of the camera, so nobody hides the others.
        const z = 2.5 - i * 2.3;
        const x = (15 - z) * (0.3 * (group - 1) + 0.045 * (((i * 2) % 5) - 2));
        cast.push({ walker, from: 5 + i * 1.3, x, z });
      }
    }
    return (time) => {
      for (const { walker, from, x, z } of cast) {
        const half = walker.journey.at(from + film.seconds / 2);
        walker.show(from + time, half.x - x, z - half.z);
      }
    };
  },
};
