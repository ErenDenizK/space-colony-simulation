/** Draws a survey from above, as a planner would pin it to the wall. */

import { pilesOf, SCAFFOLD_METERS } from '../../src/view/survey/approach.ts';
import { isBeforeEye, seenByEye, soilAt, type Site } from '../../src/view/survey/lay.ts';
import {
  beside,
  cornersOf,
  lengthOf,
  placeAlong,
  spotsIn,
  type Box,
  type Spot,
} from '../../src/view/survey/plane.ts';
import type { Sized } from '../../src/view/survey/sizes.ts';
import { lotsOf, type Survey } from '../../src/view/survey/survey.ts';

/** What the plan shows, in meters east and south of the square. */
const EDGE = { west: -335, north: -320, east: 330, south: 170 };
const PIXELS_PER_METER = 3;
/** One patch of ground on the plan. */
const PATCH = 3;

/** Color of each kind, and what stands in front of its number. */
const SHOWN: Record<Sized, [fill: string, name: string]> = {
  house: ['#dca57f', ''],
  greenhouse: ['#8fbf7f', 'greenhouse '],
  'oxygen-plant': ['#8fb6cf', 'O₂ '],
  'water-plant': ['#6796be', 'water '],
  'heat-well': ['#c0604a', 'h'],
  workshop: ['#bba98a', 'workshop '],
  foundry: ['#8d7c6f', 'foundry '],
  clinic: ['#f4f2ec', 'clinic '],
  school: ['#e3c65b', 'school '],
  'electronics-works': ['#a493bd', 'el. '],
  reactor: ['#d8d8d8', 'reactor '],
  'battery-bank': ['#cfd6a8', 'battery '],
  'high-kite': ['#e6b8c4', 'kite '],
  'wind-turbine': ['#e4e4ea', 'turbine '],
  'solar-field': ['#5a6480', 'panels '],
};

/** The plan as a drawing with vectors. */
export function planOf(survey: Survey, { probe }: Site): string {
  const px = (meters: number): string => (meters * PIXELS_PER_METER).toFixed(1);
  const at = ([x, z]: Spot): string => `${px(x - EDGE.west)},${px(z - EDGE.north)}`;
  const area = (spots: readonly Spot[], look: string): string =>
    `<polygon points="${spots.map(at).join(' ')}" ${look}/>`;
  const line = (spots: readonly Spot[], look: string): string =>
    `<polyline points="${spots.map(at).join(' ')}" fill="none" stroke-linejoin="round" ${look}/>`;
  const disk = (x: number, z: number, radius: number, look: string): string =>
    `<circle cx="${px(x - EDGE.west)}" cy="${px(z - EDGE.north)}" r="${px(radius)}" ${look}/>`;
  const word = (x: number, z: number, text: string, size: number, more = ''): string =>
    `<text x="${px(x - EDGE.west)}" y="${px(z - EDGE.north)}" font-size="${size}" ${more}>${text}</text>`;
  const box = (one: Box, look: string, room = 0): string => area(cornersOf(one, room), look);
  const drawn: string[] = [];

  // The land, lit from the northwest, with the ground that storms flood in a paler color.
  const heights = new Map<string, number>();
  const heightAt = (x: number, z: number): number => {
    const key = `${x} ${z}`;
    let y = heights.get(key);
    if (y === undefined) heights.set(key, (y = probe(x, z).y));
    return y;
  };
  for (let z = EDGE.north; z < EDGE.south; z += PATCH)
    for (let x = EDGE.west; x < EDGE.east; x += PATCH) {
      const { y, wet, flooded, steep } = probe(x, z);
      const slope = (heightAt(x + PATCH, z) + heightAt(x, z + PATCH) - 2 * y) / PATCH;
      const light = Math.max(-46, Math.min(46, -slope * 190));
      const rise = Math.max(0, Math.min(1, y / 14));
      const base = wet
        ? [104, 150, 166]
        : flooded
          ? [214, 204, 174]
          : [226 - 26 * rise, 217 - 30 * rise, 198 - 42 * rise];
      const color = (steep && !flooded ? [190, 142, 122] : base).map((value) =>
        Math.round(Math.max(0, Math.min(255, value + (wet ? 0 : light)))),
      );
      drawn.push(
        `<rect x="${px(x - EDGE.west)}" y="${px(z - EDGE.north)}" width="${px(PATCH + 0.2)}" ` +
          `height="${px(PATCH + 0.2)}" fill="rgb(${color.join()})"/>`,
      );
    }

  // What the quiet window sees, and the ground right in front of it.
  const { eye } = survey;
  const spot: Spot = [eye.x, eye.z];
  const around = Array.from({ length: 720 }, (_, i) => (i / 720) * 2 * Math.PI);
  const rays = around.map((turn) => beside(spot, turn, 0, 400));
  const seen = rays
    .map((one) => ({ one, ...seenByEye(survey, one) }))
    .filter(({ isInPicture }) => isInPicture)
    .sort((a, b) => a.aside - b.aside);
  drawn.push(
    area([spot, ...seen.map(({ one }) => one)], 'fill="#fff6c8" fill-opacity="0.25"'),
    ...around
      .filter((_, i) => i % 6 === 0)
      .flatMap((turn) => [20, 40, 58].map((far) => beside(spot, turn, 0, far)))
      .filter((one) => isBeforeEye(survey, one))
      .map(([x, z]) => disk(x, z, 0.5, 'fill="#c9a227" fill-opacity="0.7"')),
    disk(eye.x, eye.z, 2.2, 'fill="#7a5c00"'),
    word(eye.x, eye.z + 8, 'eye of the quiet window', 13),
  );

  const { heap, pad, ship, yard, shelves, square, stones, streets, ways } = survey;
  /** Where the soil of the full heap ends, seen from the middle of its ridge. */
  const ridge = [0, -30, -60, -90, -120].map((ahead) =>
    beside([heap.x, heap.z], heap.heading, 0, ahead),
  );
  const soil = ridge.map((middle) =>
    around
      .filter((_, i) => i % 12 === 0)
      .map((turn) => {
        let far = 0;
        while (far < 90 && soilAt(survey, beside(middle, turn, 0, far)) > 0.3) far += 1;
        return beside(middle, turn, 0, far);
      }),
  );
  drawn.push(
    ...soil.map((edge) => area(edge, 'fill="#b39a78"')),
    disk(heap.x, heap.z, 2.2, 'fill="#5a4128"'),
    line(
      [[heap.x, heap.z], beside([heap.x, heap.z], heap.heading, 0, 110)],
      'stroke="#5a4128" stroke-dasharray="2 5"',
    ),
    word(...ridge[2]!, 'heap, full grown', 15),
    word(heap.x - 6, heap.z - 6, 'where people look from', 12),
    disk(pad.x, pad.z, pad.radius, 'fill="none" stroke="#666" stroke-dasharray="7 6"'),
    disk(pad.x, pad.z, 14, 'fill="#8f8f8b"'),
    word(pad.x, pad.z, 'pad', 15),
    ...streets.map(({ half, line: corners }) =>
      line(
        spotsIn(corners),
        `stroke="#f1e6cc" stroke-width="${px(2 * half)}" stroke-linecap="round"`,
      ),
    ),
    disk(square.x, square.z, square.radius, 'fill="#f1e6cc"'),
    ...lotsOf(survey).map(({ way }) =>
      line(spotsIn(way), 'stroke="#8d6b3f" stroke-opacity="0.35" stroke-width="1.6"'),
    ),
    ...ways.map(({ line: corners }) =>
      line(spotsIn(corners), 'stroke="#a5402d" stroke-opacity="0.55" stroke-width="1.8"'),
    ),
    disk(ship.x, ship.z, ship.radius, 'fill="#fff" fill-opacity="0.55" stroke="#555"'),
    word(ship.x, ship.z, 'ship', 16),
    box(yard, 'fill="#d3c6ae" stroke="#555"'),
    word(yard.x, yard.z, 'yard', 12),
    box(shelves, 'fill="#bdbdb0" stroke="#555"'),
    word(shelves.x, shelves.z, 'shelves', 11),
  );
  for (let i = 0; i < stones.length; i += 3)
    drawn.push(disk(stones[i]!, stones[i + 1]!, 0.5, 'fill="#333"'));
  drawn.push(word(stones[0]! - 24, stones[1]! - 24, 'the dead', 12));

  for (const lot of lotsOf(survey)) {
    const [fill, name] = SHOWN[lot.kind as Sized];
    const label = `${name}${lot.number}`;
    const across = cornersOf(lot).map(([x]) => x);
    const room = (Math.max(...across) - Math.min(...across)) * PIXELS_PER_METER;
    drawn.push(
      box(
        lot,
        'fill="none" stroke="#444" stroke-width="0.7" stroke-dasharray="3 2"',
        SCAFFOLD_METERS,
      ),
      box(lot, `fill="${fill}" stroke="#4a3b2e"`),
      ...pilesOf(lot).map((pile) =>
        box(pile, 'fill="#efeae0" stroke="#4a3b2e" stroke-width="0.5"'),
      ),
      word(lot.x, lot.z, label, Math.min(13, (1.5 * room) / label.length)),
    );
  }
  for (const { name, line: corners } of streets) {
    const spots = spotsIn(corners);
    const { at: middle, heading } = placeAlong(spots, lengthOf(spots) * 0.56);
    const turn = ((90 - (heading * 180) / Math.PI + 450) % 180) - 90;
    const [x, y] = at(middle).split(',');
    drawn.push(
      word(
        ...middle,
        name,
        11,
        `font-style="italic" fill="#6b4b1f" transform="rotate(${turn.toFixed(0)} ${x} ${y})"`,
      ),
    );
  }

  const [wide, high] = [EDGE.east - EDGE.west, EDGE.south - EDGE.north];
  drawn.push(
    line(
      [
        [EDGE.east - 65, EDGE.south - 12],
        [EDGE.east - 15, EDGE.south - 12],
      ],
      'stroke="#222" stroke-width="3"',
    ),
    word(EDGE.east - 40, EDGE.south - 17, '50 m', 14),
    line(
      [
        [EDGE.east - 14, EDGE.north + 26],
        [EDGE.east - 14, EDGE.north + 12],
        [EDGE.east - 17, EDGE.north + 17],
      ],
      'stroke="#222" stroke-width="2.5"',
    ),
    word(EDGE.east - 14, EDGE.north + 31, 'N', 15),
  );
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${px(wide)}" height="${px(high)}" ` +
    'font-family="DejaVu Sans, sans-serif" fill="#241c14" text-anchor="middle" ' +
    `dominant-baseline="central">${drawn.join('\n')}</svg>\n`
  );
}
