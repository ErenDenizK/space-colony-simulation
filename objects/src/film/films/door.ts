import type { ColonyObject, Motion } from '../../contract';
import type { HomeModule } from '../../homes/description';
import type { HomeDoorway } from '../../homes/doorway';
import { homeVersions } from '../../homes/versions';
import { createRandom } from '../../kit/random';
import * as coil from '../../objects/home-coil/index';
import * as eaves from '../../objects/home-eaves/index';
import * as hull from '../../objects/home-hull/index';
import * as strata from '../../objects/home-strata/index';
import { greenhouseDoorway } from '../../objects/greenhouse/door';
import { Hull } from '../../objects/greenhouse/form';
import { definition as greenhouse } from '../../objects/greenhouse/index';
import { definition as house } from '../../objects/house/index';
import { houseDoorway } from '../../objects/house/door';
import type { Film } from '../main';
import type { Studio } from '../studio';
import { enter, somebody, WORLDS } from './walk-one';

const WAYS: Record<string, HomeModule> = { coil, eaves, hull, strata };
/** A door closes this long after somebody is through, in seconds, as on the page. */
const HOLD = 0.6;
const ROOM_TO_TURN = 0.22;

type Named = ColonyObject & { motions: Record<string, Motion>; way: HomeDoorway };

/** `house` and `greenhouse`, or a version of a home, such as `home-coil-landed-ice-light-0`. */
async function build(studio: Studio, id: string, nightness: number, seed: number): Promise<Named> {
  const { surfaces } = studio;
  const version = homeVersions().find((one) => one.id === id);
  const module = version && WAYS[version.way]!;
  const isGreen = id === 'greenhouse';
  const definition = module?.definition ?? (isGreen ? greenhouse : house);
  const footing = version?.footing ?? 'soil';
  const initial = Object.fromEntries(
    Object.entries(definition.parameters ?? {}).map(([name, one]) => [name, one.initial]),
  );
  const values = { ...initial, ...version?.values };
  const random = createRandom(version?.seed ?? seed);
  const built = await definition.build({ surfaces, random, nightness, footing }, values);
  studio.scene.add(built.root);
  const way = module
    ? module.describeHome(built, values, footing).door
    : isGreen
      ? greenhouseDoorway(new Hull(values.length!, 0))
      : houseDoorway(built.root.position.x);
  if (!built.motions?.door || !way) throw new Error(`${id} has no door that opens`);
  return Object.assign(built, { motions: built.motions, way }) as Named;
}

/**
 * Somebody goes in and comes out again. Query: `home`, `world`, `night=1`, and the eye: `turn` in
 * radians from straight ahead, `away` and `up` in meters, `fov`, `aim` for the height it looks at.
 */
export const film: Film = {
  seconds: 16,
  build: async (studio, query) => {
    const number = (name: string, usual: number): number => Number(query.get(name) ?? usual);
    const home = await build(
      studio,
      query.get('home') ?? 'house',
      number('night', 0),
      number('seed', 27),
    );
    const { way, motions } = home;
    const [sin, cos] = [Math.sin(way.heading), Math.cos(way.heading)];
    const place = (out: number): [number, number] => [way.at[0] + sin * out, way.at[2] + cos * out];
    const outOf = (x: number, z: number): number => (x - way.at[0]) * sin + (z - way.at[2]) * cos;
    const height = (x: number, z: number): number => {
      const out = outOf(x, z);
      if (out < 0.1) return way.at[1] + (way.sillMeters ?? 0);
      const share = (way.outMeters - out) / Math.max(0.01, way.outMeters - way.floorMeters);
      return way.at[1] * Math.min(1, Math.max(0, share));
    };
    const { door, inner } = motions;
    const opens = door!.seconds;
    const stay = 2 * opens + 2 * HOLD + (inner ? 2 * inner.seconds + HOLD : 0);
    const world = WORLDS[(query.get('world') ?? 'mars') as keyof typeof WORLDS];
    const walker = await enter(studio, somebody({ key: number('key', 3) }), world, {
      accent: number('accent', 0),
      line: [...place(way.outMeters), ...place(-way.inMeters - ROOM_TO_TURN)],
      options: { back: true, waitHere: opens + 0.2, waitThere: stay, height },
    });
    const { journey } = walker;
    // Whoever comes back stands a little before the end of the line, to have room for the turn.
    const steps = Array.from({ length: 900 }, (_, i) => (i / 899) * journey.seconds);
    const outs = steps.map((time) => {
      const { x, z } = journey.at(time);
      return outOf(x, z);
    });
    const deepest = Math.min(...outs) + 0.3;
    const [inAt, offAt] = [
      steps[outs.findIndex((out) => out < deepest)]!,
      steps[outs.findLastIndex((out) => out < deepest)]!,
    ];
    const backAt = steps.find((time, i) => time > offAt && outs[i]! > outs[0]! - 0.05) ?? 1e9;
    /** How far a leaf is open that opens at one second and begins to close at another. */
    const between = (time: number, from: number, to: number, takes: number): number =>
      Math.min(1, Math.max(0, (time - from) / takes)) -
      Math.min(1, Math.max(0, (time - to) / takes));
    const turn = way.heading + number('turn', 0.45);
    const [away, up] = [number('away', 5.2), number('up', 1.75)];
    const [x, z] = place(number('out', 0.2));
    const y = way.at[1];
    studio.look(
      [x + Math.sin(turn) * away, number('eye', y * 0.6) + up, z + Math.cos(turn) * away],
      [x, y + number('aim', 1), z],
      number('fov', 34),
      6,
    );
    const from = number('at', 0);
    return (elapsed) => {
      const time = (from + elapsed) % journey.seconds;
      const outer =
        between(time, 0, inAt + HOLD, opens) + between(time, offAt - opens, backAt + HOLD, opens);
      const innerAt = inAt + HOLD + opens;
      const second = inner
        ? between(time, innerAt, innerAt + inner.seconds + HOLD, inner.seconds)
        : 0;
      if (outer > 0 || !inner) door!.pose(outer * opens);
      else inner.pose(second * inner.seconds);
      walker.show(time);
    };
  },
};
