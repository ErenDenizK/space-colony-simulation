/**
 * Every program of the page for the graphics card, and every way in which it is built. The test of
 * their text (`test/view/shaders.test.ts`) and the tool that compiles them (`tools/shaders.ts`)
 * both read this list, so a program that is missing here is missing in both. The test finds it.
 */

import {
  GROUND_OVER_FRAGMENT,
  groundFragment,
  thingFragment,
} from '../../src/view/eyes/ground-shaders.ts';
import * as eyes from '../../src/view/eyes/shaders.ts';
import * as stores from '../../src/view/eyes/stores-shaders.ts';
import * as blackSky from '../../src/view/shaders/black-sky.ts';
import * as bodies from '../../src/view/shaders/bodies.ts';
import * as causes from '../../src/view/shaders/causes.ts';
import * as cloudShade from '../../src/view/shaders/cloud-shade.ts';
import * as floor from '../../src/view/shaders/floor.ts';
import * as footShade from '../../src/view/shaders/foot-shade.ts';
import * as gather from '../../src/view/shaders/gather.ts';
import * as land from '../../src/view/shaders/land.ts';
import * as mirroredSky from '../../src/view/shaders/mirrored-sky.ts';
import * as object from '../../src/view/shaders/object.ts';
import * as openSea from '../../src/view/shaders/open-sea.ts';
import * as pages from '../../src/view/shaders/pages.ts';
import * as passes from '../../src/view/shaders/passes.ts';
import * as rain from '../../src/view/shaders/rain.ts';
import * as rimSpray from '../../src/view/shaders/rim-spray.ts';
import * as settled from '../../src/view/shaders/settled.ts';
import * as spray from '../../src/view/shaders/spray.ts';
import * as terrain from '../../src/view/shaders/terrain.ts';
import * as unseen from '../../src/view/shaders/unseen.ts';
import * as weatherField from '../../src/view/shaders/weather-field.ts';
import * as weatherMap from '../../src/view/shaders/weather-map.ts';
import * as wornLand from '../../src/view/shaders/worn-land.ts';
import { preprocessed, type Defines } from './shader-text.ts';

/** The eyes borrow the programs of the ground and of things, and give them another end. */
const BORROWED: readonly (readonly [string, string])[] = [
  ['WARM_TERRAIN_FRAGMENT', eyes.warmTerrainFragment()],
  ['WARM_OBJECT_FRAGMENT', eyes.warmObjectFragment()],
  ['WARM_OBJECT_VERTEX', eyes.warmVertex(object.OBJECT_VERTEX)],
  ['GROUND_EYE_FRAGMENT', groundFragment()],
  ['THING_EYE_FRAGMENT', thingFragment()],
  ['QUIET_FRAGMENT', stores.quietFragment()],
];

/** The texts of all programs, by the name under which their file exports them. */
export const PROGRAMS: ReadonlyMap<string, string> = new Map([
  ...[
    blackSky,
    bodies,
    causes,
    cloudShade,
    eyes,
    floor,
    footShade,
    gather,
    land,
    mirroredSky,
    object,
    openSea,
    pages,
    passes,
    rain,
    rimSpray,
    settled,
    spray,
    stores,
    terrain,
    unseen,
    weatherField,
    weatherMap,
    wornLand,
  ].flatMap((file) =>
    Object.entries(file).filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === 'string' && entry[1].includes('void main'),
    ),
  ),
  ['GROUND_OVER_FRAGMENT', GROUND_OVER_FRAGMENT],
  ...BORROWED,
]);

/** Every way in which a program is built: each switch that it asks for, on and off. */
export function variantsOf(source: string): Defines[] {
  const asks = (word: string): boolean => new RegExp(`#.*\\b${word}\\b`).test(source);
  const shapes: Defines[] = [{}];
  if (asks('BAR')) shapes.push({ BAR: 'NEAR' }, { BAR: 'FAR' });
  if (asks('FILM')) shapes.push({ FILM: '1' });
  if (asks('CLOUD_DECK')) shapes.push({ CLOUD_DECK: '1' });
  if (asks('TORN')) shapes.push({ TORN: '1' });
  if (asks('SEA')) shapes.push({ SEA: '1' });
  if (asks('DRY')) shapes.push({ DRY: '1' });
  if (asks('DEEP')) shapes.push({ DEEP: '1' });
  if (asks('FINE')) shapes.push({ FINE: '1' }, { FINE: '1', SEA: '1' });
  if (asks('MILD')) shapes.push({ SEA: '1', MILD: '1' }, { FINE: '1', SEA: '1', MILD: '1' });
  if (asks('DRY') && asks('FINE')) shapes.push({ DRY: '1', FINE: '1' });
  if (asks('BLOCK')) shapes.push({ BLOCK: '1' });
  // Whoever reads pages is never drawn into one, and neither is what an eye sees.
  if (
    asks('PAGE') &&
    !source.includes('uPageTable') &&
    !BORROWED.some(([, text]) => text === source)
  )
    shapes.push({ PAGE: '1' }, { PAGE: '1', DRY: '1' }, { PAGE: '1', SEA: '1' });
  for (const layer of ['WAYS', 'SWEPT', 'THAWED', 'PAD', 'HEAPED', 'BOWL', 'CONTACT', 'SILL'])
    if (asks(layer)) shapes.push({ [layer]: '1' }, { [layer]: '1', CLEARS: '1' });
  if (asks('CONTACT'))
    shapes.push(...['PRESSED', 'VISITED', 'CLOSE'].map((one) => ({ CONTACT: '1', [one]: '1' })));
  if (asks('CLOSE')) shapes.push({ CONTACT: '1', CLOSE: '1', CLEARS: '1' });
  if (asks('BOWL')) shapes.push({ BOWL: '1', WORN: '1' });
  if (asks('SILL')) shapes.push({ SILL: '1', LIMITS: '1' });
  if (asks('INDOORS')) shapes.push({ CONTACT: '1', INDOORS: '1' });
  if (asks('EVER')) shapes.push({ SWEPT: '1', CLEARS: '1', EVER: '1' });
  // What a planet has is built in for all of its ground.
  const planets: Defines[] = asks('CRATERS')
    ? [{}, { CRATERS: '1' }, { VENTS: '1' }, { CRATERS: '1', VENTS: '1' }]
    : [{}];
  // Water that a shower or the tide has brought. Objects have it built in, and no page keeps it.
  if (
    /#if.*\bWETTED\b/.test(source) &&
    !source.includes('#define WETTED') &&
    !BORROWED.some(([, text]) => text === source)
  )
    planets.push(...planets.map((planet) => ({ ...planet, WETTED: '1' })));
  // The tide can bare a bed on each of them.
  if (asks('BARED'))
    planets.push(
      ...planets.filter((one) => 'WETTED' in one).map((planet) => ({ ...planet, BARED: '1' })),
    );
  // Blocks and pages are never drawn as from orbit, and neither is what an eye sees.
  if (asks('AFAR') && !BORROWED.some(([, text]) => text === source))
    shapes.push(
      ...shapes
        .filter((shape) => !('BLOCK' in shape) && !('PAGE' in shape))
        .flatMap((shape) => [
          { ...shape, AFAR: '1' },
          { ...shape, AFAR: '1', ALL_AFAR: '1' },
        ]),
    );
  const hosts = asks('HOSTED') ? [{}, { HOSTED: '1' }] : [{}];
  const all: Defines[] = shapes.flatMap((shape) =>
    planets
      .filter((planet) => !('PAGE' in shape && 'WETTED' in planet))
      // Only a shore has a bed that a tide could bare.
      .filter((planet) => 'SEA' in shape || !('BARED' in planet))
      .flatMap((planet) => hosts.map((host) => ({ ...shape, ...planet, ...host }))),
  );
  // Methane only changes two numbers of the water, so one program for it is enough.
  if (asks('METHANE')) all.push({ ...planets.findLast((one) => !('BARED' in one)), METHANE: '1' });
  return all;
}

/**
 * The corners that a program is drawn with, where the names do not say it. Without an entry, that
 * is the program of the same name, or else the whole screen.
 */
const CORNERS: Readonly<Record<string, readonly string[]>> = {
  BLACK_SKY_FRAGMENT: ['GALAXY_VERTEX'],
  BLACK_STAR_FRAGMENT: ['STAR_VERTEX'],
  DEPTH_FRAGMENT: ['TERRAIN_DEPTH_VERTEX', 'OBJECT_DEPTH_VERTEX'],
  GROUND_EYE_FRAGMENT: ['TERRAIN_VERTEX'],
  LAND_FRAGMENT: ['TERRAIN_VERTEX'],
  QUIET_FRAGMENT: ['OBJECT_VERTEX'],
  SHADES_FRAGMENT: ['FLOOR_VERTEX'],
  SPLASH_FRAGMENT: ['SPLASH_VERTEX'],
  STREAK_FRAGMENT: ['DROP_VERTEX', 'DRIP_VERTEX'],
  SPRAY_FRAGMENT: ['SPRAY_VERTEX', 'RIM_SPRAY_VERTEX'],
  TERRAIN_FRAGMENT: ['TERRAIN_VERTEX', 'PAGE_VERTEX'],
  THING_EYE_FRAGMENT: ['OBJECT_VERTEX'],
  TRACE_FRAGMENT: ['CRATE_VERTEX'],
  WARM_TERRAIN_FRAGMENT: ['TERRAIN_VERTEX'],
};

/** Two texts that the graphics card links to one program, with their switches at the top. */
export interface Link {
  /** Such as "TERRAIN_VERTEX, LAND_FRAGMENT, FINE". */
  name: string;
  vertex: string;
  fragment: string;
}

/** Every program that the page can ask for, each text only once. */
export function links(): Link[] {
  const found = new Map<string, Link>();
  for (const [name, fragment] of PROGRAMS) {
    if (!name.endsWith('_FRAGMENT')) continue;
    const own = name.replace('_FRAGMENT', '_VERTEX');
    for (const corners of CORNERS[name] ?? [PROGRAMS.has(own) ? own : 'SCREEN_VERTEX']) {
      const vertex = PROGRAMS.get(corners)!;
      for (const defines of [...variantsOf(vertex), ...variantsOf(fragment)]) {
        // A page of the ground is drawn with corners of its own, and nothing else is.
        if ('PAGE' in defines !== (corners === 'PAGE_VERTEX')) continue;
        const texts = [vertex, fragment].map((text) => preprocessed(filled(text), defines));
        const key = texts.join('\0');
        if (found.has(key)) continue;
        const head = Object.entries({ ...defines, TILE: '1024' }).map(
          ([word, value]) => `#define ${word} ${value}\n`,
        );
        const whole = (text: string): string => `#version 300 es\n${head.join('')}${filled(text)}`;
        found.set(key, {
          name: [
            corners,
            name,
            ...Object.entries(defines).map(([word, value]) =>
              value === '1' ? word : `${word} ${value}`,
            ),
          ].join(', '),
          vertex: whole(vertex),
          fragment: whole(fragment),
        });
      }
    }
  }
  return [...found.values()];
}

/** Puts a number where the quality of the picture decides how many steps a ray takes. */
export const filled = (source: string): string => source.replaceAll(/__\w+__/g, '8');
