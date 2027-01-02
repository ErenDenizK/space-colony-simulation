/** What blows leave behind in the streets, each in all versions that the log of a town may ask for. */

import { clamp } from '../../core/math.ts';
import { RandomStream } from '../../core/random.ts';
import type { ObjectModel } from './model.ts';
import { burnedStores } from './remains/burned-stores.ts';
import { council } from './remains/council.ts';
import { death } from './remains/death.ts';
import { emptied } from './remains/emptied.ts';
import { fire } from './remains/fire.ts';
import { flare } from './remains/flare.ts';
import { hunger } from './remains/hunger.ts';
import { illness } from './remains/illness.ts';
import { REMAIN_KINDS, type Draw, type RemainKind, type Who } from './remains/kinds.ts';
import { quake } from './remains/quake.ts';
import { storm } from './remains/storm.ts';
import { Shape } from './shape.ts';
import { modelOf } from './stand-in.ts';

const DRAWINGS: Readonly<Record<RemainKind, Draw>> = {
  ...{ quake, hunger, illness, flare, fire, storm, emptied, council, death },
  'burned-stores': burnedStores,
};

const ONE: Who = { grown: 1, small: 0 };
/** Most chairs that fit before a door, and most of them for each size. */
const MOST_CHAIRS = { grown: 4, small: 3, together: 5 };
/** Most helmets that fit on one heap of stones. */
const MOST_HELMETS = 3;

/** The people that a kind can show who come closest to those who were there. */
function shownOf(kind: RemainKind, { grown, small }: Who): Who {
  if (kind === 'death') return { grown: clamp(grown + small, 1, MOST_HELMETS), small: 0 };
  if (kind !== 'emptied' || grown + small < 1) return ONE;
  const large = clamp(grown, 0, MOST_CHAIRS.grown);
  return {
    grown: large,
    small: clamp(small, 0, Math.min(MOST_CHAIRS.small, MOST_CHAIRS.together - large)),
  };
}

const keyOf = (kind: RemainKind, { grown, small }: Who): string => `${kind} ${grown} ${small}`;

/** Everybody who could be asked for. Those that look the same are one version. */
const EVERYBODY = Array.from({ length: MOST_CHAIRS.grown + 1 }, (_, grown) =>
  Array.from({ length: MOST_CHAIRS.small + 1 }, (_unused, small): Who => ({ grown, small })),
).flat();
const VERSIONS = [
  ...new Map(
    REMAIN_KINDS.flatMap((kind) =>
      EVERYBODY.map((asked) => {
        const who = shownOf(kind, asked);
        return [keyOf(kind, who), { kind, who }] as const;
      }),
    ),
  ).values(),
];
const ROWS = new Map(VERSIONS.map(({ kind, who }, row) => [keyOf(kind, who), row]));

/** How many versions there are, of all kinds together. */
export const REMAINS_VARIANTS = VERSIONS.length;

/** The version that tells of something, and of these people where it tells of single ones. */
export const remainVariant = (kind: RemainKind, who: Who = ONE): number =>
  ROWS.get(keyOf(kind, shownOf(kind, who)))!;

/** What a version tells of. */
export const remainKind = (variant: number): RemainKind => VERSIONS[variant]!.kind;

/** Draws a version. It looks the same each time. */
export function remains(variant: number): ObjectModel {
  const { kind, who } = VERSIONS[variant]!;
  const shape = new Shape();
  const extent = DRAWINGS[kind](shape, new RandomStream('remains', kind), who);
  return modelOf({ mesh: shape.build(), ...extent, windows: [] });
}
