/** A trial: people at home, posed live. */
import { Household } from '../../objects/src/body/life/life.ts';
import { sitterOf } from '../../objects/src/objects/living/figures.ts';
import { MOTIONS, type Movement } from './objects/motions.ts';
import { objectModel } from './objects/catalog.ts';
import type { Placement } from './settlement.ts';

const BUFFER = new Float32Array(31 * 12);
let homes: { key: string; rows: number[]; home: Household }[] = [];
let places: number[] = [];
const spent: number[] = [];
let known: readonly Placement[] | null = null;

export function livingMoves(placements: readonly Placement[], seconds: number): Map<number, Movement> {
  const moves = new Map<number, Movement>();
  if (new URLSearchParams(location.search).has('still') || (globalThis as any).isStillTrial) return moves;
  if (known !== placements) {
    known = placements;
    MOTIONS.release(places);
    places = [];
    const byHouse = new Map<number, number[]>();
    placements.forEach((p, row) => {
      if (p.kind === 'person' && p.host !== undefined) byHouse.set(p.host, [...(byHouse.get(p.host) ?? []), row]);
    });
    homes = [...byHouse].map(([host, rows]) => {
      const house = placements[host]!;
      const [sin, cos] = [Math.sin(house.heading), Math.cos(house.heading)];
      return {
        key: String(host),
        rows,
        home: new Household(
          { seed: host, world: { gravity: 9.1, airDensity: 1.2, windSpeed: 0, windHeading: 0, storm: 0, footing: 'deck' }, celsius: 21, eye: [0, 1.6, 6] },
          rows.map((row) => {
            const p = placements[row]!;
            const [dx, dz] = [p.x - house.x, p.z - house.z];
            return {
              figure: sitterOf(p.variant).life,
              self: { key: row, female: true, ageYears: 34, bornHere: false, yearsHere: 6, health: 1, morale: 0.8, tired: 0.1, suitKilograms: 0 },
              at: [cos * dx - sin * dz, p.y - house.y, sin * dx + cos * dz] as [number, number, number],
              heading: p.heading - house.heading,
              scale: p.scale,
            };
          }),
        ),
      };
    });
  }
  const began = performance.now();
  let i = 0;
  for (const { rows, home } of homes)
    rows.forEach((row, who) => {
      const { joints } = objectModel('person', placements[row]!.variant);
      if (!joints) return;
      joints.request();
      if (!joints.binds || joints.address === null) return;
      if (places.length <= i) places.push(...MOTIONS.claim(1));
      const place = places[i];
      if (place === undefined) return;
      i += 1;
      home.bones(who, seconds, BUFFER);
      MOTIONS.pose(place, joints, BUFFER);
      moves.set(row, { live: place });
    });
  spent.push(performance.now() - began);
  (globalThis as any).living = { people: i, homes: homes.length, spent };
  return moves;
}
