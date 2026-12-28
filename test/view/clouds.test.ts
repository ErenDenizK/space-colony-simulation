import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { frontOf, standingPart } from '../../src/core/planet/weather-systems.ts';
import { buildCloudMap, cloudFieldOf, openToward, withFront } from '../../src/view/clouds.ts';
import { createLook } from '../../src/view/look.ts';
import { frameAt } from '../../src/view/terrain.ts';
import { atOnce } from '../../src/view/work.ts';
import { planetNamed } from '../../tools/look/from-orbit.ts';

describe('the weather of a whole planet', () => {
  it('has no tear along the rim of a storm', () => {
    for (const name of ['maren', 'undine', 'r244']) {
      const planet = planetNamed(name);
      const { parameters } = planet;
      const field = cloudFieldOf(createLook(planet, derivePlanet(parameters)), parameters);
      const STEP = 2e-5;
      let steepest = 0;
      for (const longitude of [0.4, 1.7, 3.1, 4.6]) {
        let last = field(-1.2, longitude);
        for (let latitude = -1.2 + STEP; latitude < 1.2; latitude += STEP) {
          const next = field(latitude, longitude);
          steepest = Math.max(steepest, Math.abs(next - last));
          last = next;
        }
      }
      // Where storms squeeze the weather, it rises by 100 per radian, so by 0.002 here. A tear is a
      // step of 0.08, however close two places are.
      expect(steepest, name).toBeLessThan(0.01);
    }
  });

  it('knows for every place where its weather came from, without a jump', () => {
    for (const name of ['maren', 'r244', 'r19']) {
      const planet = planetNamed(name);
      const { parameters } = planet;
      const field = cloudFieldOf(createLook(planet, derivePlanet(parameters)), parameters);
      const steepest = (step: number): number => {
        let most = 0;
        for (const longitude of [0.4, 1.7, 3.1, 4.6]) {
          let last: [number, number, number] = [0, 0, 0];
          field(-1.2, longitude, 0, last);
          for (let latitude = -1.2 + step; latitude < 1.2; latitude += step) {
            const next: [number, number, number] = [0, 0, 0];
            field(latitude, longitude, 0, next);
            most = Math.max(most, Math.hypot(...next.map((v, k) => v - last[k]!)) / step);
            last = next;
          }
        }
        return most;
      };
      // Storms squeeze the weather, up to eight times on r244. A jump would look ten times as steep
      // to somebody who takes steps of a tenth.
      const squeezed = steepest(3e-4);
      expect(squeezed, name).toBeGreaterThan(1.5);
      expect(steepest(3e-5) / squeezed, name).toBeLessThan(1.1);
    }
  });

  it('has no beads along the arms of a storm', () => {
    for (const name of ['undine', 'r18', 'r244']) {
      const planet = planetNamed(name);
      const look = createLook(planet, derivePlanet(planet.parameters));
      const frame = frameAt([1, 0, 0], look.radius);
      const { width, height, data } = buildCloudMap(look, planet.parameters, frame)!;
      let places = 0;
      let beads = 0;
      // Near the poles, texels are narrower than anywhere else.
      for (let row = 100; row < height - 100; row += 1) {
        for (let column = 1; column < width - 1; column += 1) {
          const here = data[row * width + column]!;
          const around = [-1, 0, 1].flatMap((y) =>
            [-1, 0, 1].map((x) => data[(row + y) * width + column + x]!),
          );
          places += 1;
          if (here === Math.max(...around) || here === Math.min(...around)) beads += 1;
        }
      }
      // A bead is a texel that is higher or lower than all eight around it. With swirls narrower than
      // a texel, one in 20 is.
      expect(beads / places, name).toBeLessThan(0.03);
    }
  });
});

describe('a storm in the weather of a planet', () => {
  const planet = planetNamed('maren');
  const { parameters } = planet;
  const facts = derivePlanet(parameters);
  const look = createLook(planet, facts);
  const frame = frameAt([0.6, 0.36, Math.sqrt(1 - 0.6 ** 2 - 0.36 ** 2)], look.radius);
  const calm = buildCloudMap(look, parameters, frame)!;
  const before = calm.data.slice();
  const front = frontOf(parameters, facts);
  const stormy = atOnce(withFront(calm, look, parameters, frame, front, 0));
  /** How far the sky is filled at a way to the south of the town, in reaches, on the map. */
  const southOf = (reaches: number): number => {
    const angle = reaches * front.reach;
    const [up, south] = [Math.cos(angle), Math.sin(angle)];
    const at = [0, 1, 2].map((i) => frame.up[i]! * up + frame.south[i]! * south);
    const longitude = Math.atan2(at[2]!, at[0]!) + calm.turn;
    const turned = longitude / (Math.PI * 2) + 0.5;
    const column = Math.floor((turned - Math.floor(turned)) * calm.width);
    const row = Math.floor((Math.asin(at[1]!) / Math.PI + 0.5) * calm.height);
    return stormy.data[row * calm.width + column]!;
  };

  it('leaves the calm weather alone, and all that lies beyond its reach', () => {
    expect(calm.data).toEqual(before);
    let same = 0;
    for (let i = 0; i < before.length; i += 1) if (stormy.data[i] === before[i]) same += 1;
    expect(same / before.length).toBeGreaterThan(0.3);
    expect(same / before.length).toBeLessThan(0.95);
  });

  it('closes the sky over the town, and opens it before and behind', () => {
    const edge = 1 - look.cloud.coverage;
    expect(southOf(0)).toBeGreaterThan(edge + 0.2);
    // The wind blows to the south here, so what has not come yet lies there.
    const where = (part: number): number => {
      let at = part < 0.5 ? 1.2 : -1.2;
      const step = part < 0.5 ? -0.01 : 0.01;
      while (Math.abs(standingPart(front, at, 0) - part) > 0.03) at += step;
      return at;
    };
    expect(southOf(where(-0.75))).toBeLessThan(edge);
    expect(southOf(where(1.85))).toBeLessThan(edge);
  });
});

describe('openToward', () => {
  it('lets no star through a closed storm, and a low one in where the sky is open', () => {
    const planet = planetNamed('maren');
    const { parameters } = planet;
    const facts = derivePlanet(parameters);
    const look = createLook(planet, facts);
    const frame = frameAt([0.6, 0.36, Math.sqrt(1 - 0.6 ** 2 - 0.36 ** 2)], look.radius);
    const calm = buildCloudMap(look, parameters, frame)!;
    const front = frontOf(parameters, facts);
    const stormy = atOnce(withFront(calm, look, parameters, frame, front, 0));
    expect(openToward(stormy, look, frame, [0, 1, 0])).toBeLessThan(0.05);
    const low = [-3, -2, -1, 0, 1, 2, 3, 4].map((i) => {
      const angle = (i * Math.PI) / 4;
      return openToward(stormy, look, frame, [Math.sin(angle), 0.03, Math.cos(angle)]);
    });
    // Along the arm the cloud goes on beyond the horizon, and across it one sees its edge.
    expect(Math.min(...low)).toBeLessThan(0.2);
    expect(Math.max(...low)).toBeGreaterThan(0.6);
  });
});

describe('a storm over any world', () => {
  // From worlds with a third of the sky under clouds up to those that are closed all around.
  const worlds = ['maren', 'undine', 'trappist-1e', 'r24', 'r32', 'r43'];
  for (const name of worlds)
    it(`closes the sky over the town of ${name} and opens none that is closed`, () => {
      const planet = planetNamed(name);
      const { parameters } = planet;
      const facts = derivePlanet(parameters);
      const look = createLook(planet, facts);
      const frame = frameAt([0.6, 0.36, Math.sqrt(1 - 0.6 ** 2 - 0.36 ** 2)], look.radius);
      const calm = buildCloudMap(look, parameters, frame)!;
      const stormy = atOnce(
        withFront(calm, look, parameters, frame, frontOf(parameters, facts), 0.7),
      );
      const edge = 1 - look.cloud.coverage;
      let thinned = 0;
      const { width, height, data, turn } = stormy;
      for (let row = 0; row < height; row += 1) {
        const latitude = ((row + 0.5) / height - 0.5) * Math.PI;
        for (let column = 0; column < width; column += 1) {
          const longitude = ((column + 0.5) / width - 0.5) * Math.PI * 2 - turn;
          const [x, y, z] = [
            Math.cos(latitude) * Math.cos(longitude),
            Math.sin(latitude),
            Math.cos(latitude) * Math.sin(longitude),
          ];
          const near = x * frame.up[0]! + y * frame.up[1]! + z * frame.up[2]!;
          const at = row * width + column;
          // Up to 2 degrees from the town, which is far more than one sees from there.
          if (near > Math.cos((2 * Math.PI) / 180))
            expect(data[at], `${latitude} ${longitude}`).toBeGreaterThan(edge + 0.1);
          if (calm.data[at]! > edge + 0.05 && data[at]! < edge) thinned += 1;
        }
      }
      const share = thinned / data.length;
      if (look.cloud.coverage > 0.92) expect(share).toBe(0);
      expect(share).toBeLessThan(0.05);
    });
});
