/** Says in one plain sentence why a place is proposed. Every word in it follows from the numbers. */

import type { Outlook } from './outlook.ts';
import type { Kind, Proposal, Reason, WaterNear } from './proposals.ts';

export const KIND_WORDS: Readonly<Record<Kind, string>> = {
  live: 'One can live here',
  rich: 'Rich',
  beautiful: 'Beautiful',
  daring: 'Daring',
};

const COMPASS = [
  ...['north', 'north-east', 'east', 'south-east'],
  ...['south', 'south-west', 'west', 'north-west'],
] as const;

const compass = (heading: number): string => COMPASS[Math.round(heading / 45) % 8]!;

/** A length as people say it: `80 m`, `1.4 km`. */
export function lengthWords(meters: number): string {
  if (meters < 100) return `${Math.max(10, Math.round(meters / 10) * 10)} m`;
  if (meters < 1000) return `${Math.round(meters / 50) * 50} m`;
  return `${(meters / 1000).toFixed(meters < 10_000 ? 1 : 0)} km`;
}

const list = (parts: readonly string[]): string =>
  parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;

function waterWords(water: WaterNear): string {
  if (water.from === 'ground') return 'Ice lies in the ground here';
  if (water.from === 'frost') return 'Frost covers the ground here';
  const { liquid, isFrozen, meters } = water;
  const sea = liquid === 'methane' ? 'A sea of methane' : isFrozen ? 'A frozen sea' : 'Open water';
  return `${sea} lies ${lengthWords(meters)} away`;
}

const NUMBERS = ['no', 'one line', 'two lines', 'three lines', 'four lines', 'five lines'] as const;

/** Fewer degrees than this are seen, but nobody would come for them. */
const WORTH = { water: 0.8, wall: 3, layers: 1.6, fall: 60 } as const;

function viewWords({ outlook, star, giant }: Reason & { what: 'view' }): string {
  const { layers, farthest, water, wall, fall, rise, heading }: Outlook = outlook;
  const lines = Math.round(layers);
  const seen = [
    ...(lines >= 2 && layers >= WORTH.layers
      ? [
          `${NUMBERS[Math.min(lines, 5)]!} of land behind each other as far as ${lengthWords(farthest)} away`,
        ]
      : [`land up to ${lengthWords(farthest)} away`]),
    ...(water >= WORTH.water ? ['water'] : []),
    ...(wall >= WORTH.wall && rise > 40 ? [`bare walls that rise ${lengthWords(rise)}`] : []),
    ...(giant ? [`a giant ${Math.round(giant.width)}° wide over the horizon`] : []),
  ];
  const from = fall >= WORTH.fall ? `, over ground that falls ${lengthWords(fall)}` : '';
  const light = {
    evening: ', with the evening star low in the sky',
    morning: ', with the morning star low in the sky',
    still: ', under a star that never rises or sets',
  };
  return `The view to the ${compass(heading)} holds ${list(seen)}${from}${star ? light[star] : ''}.`;
}

/** The sentence for a proposal. */
export function whyWords({ because }: Pick<Proposal, 'because'>): string {
  switch (because.what) {
    case 'home': {
      const { water, shelter, noon, isStill } = because;
      const wall = shelter > 0 ? `, high ground rises ${lengthWords(shelter)} close by` : '';
      const star =
        noon === null
          ? 'no star ever rises'
          : `the star stands ${Math.round(noon)}° high ${isStill ? 'and never moves' : 'on a spring noon'}`;
      return `${waterWords(water)}, the ground is level enough for a town${wall}, and ${star}.`;
    }
    case 'wall':
      return `A wall ${lengthWords(because.height)} high lays the ${because.laid} bare ${lengthWords(because.away)} from here, and what breaks off falls this way.`;
    case 'dug':
      return `An impact has thrown out ${because.laid} from about ${lengthWords(because.depth)} below, and it lies on this rim beside a steep drop.`;
    case 'view':
      return viewWords(because);
    case 'cliff':
      return `The land ends here and falls ${lengthWords(because.fall)} to the ${because.isFrozen ? 'frozen sea' : 'sea'}${because.isSafe ? ', so no wave of a storm reaches this place' : ''}.`;
    case 'ice edge':
      return `The ice of the sea ends at this shore: frozen water to the ${because.frozenNorth ? 'north' : 'south'}, open water to the ${because.frozenNorth ? 'south' : 'north'}.`;
    case 'lip':
      return `This is the lip of a crater ${lengthWords(2 * because.radius)} wide, and its floor lies ${lengthWords(because.depth)} below.`;
    case 'twilight': {
      const milder = because.hottest > 300 && because.kelvin < because.hottest - 8;
      const why = milder
        ? `, and it is ${Math.round(because.hottest - because.kelvin)} °C cooler than below the star`
        : '';
      return `The star stands ${Math.round(because.star)}° over the horizon and never moves${why}.`;
    }
    case 'volcano':
      return `Lava moves ${lengthWords(because.away)} from here, and where it does, heat for a town lies close below the ground.`;
    case 'polar night':
      return `The star stays away for ${Math.round(because.days)} days each year, and at another time of the year it does not set for days.`;
    case 'summit':
      return `This is the highest ground of the planet, ${lengthWords(because.height)} above ${because.over === 'sea' ? 'the sea' : 'half of all the land'}.`;
  }
}
