/** What the page says while a world is on its way. Each line names what is really being done. */

import type { WorldStep } from '../../view/world.ts';

/** How the name of a world stands inside a sentence. */
function inside(name: string): string {
  return name.replace(/,.*$/, '').replace(/^The /, 'the ');
}

export function wordsForStep(step: WorldStep, world: string): string {
  const name = inside(world);
  switch (step) {
    case 'place':
      return `Looking for a place to live on ${name}`;
    case 'air':
      return `Working out the air of ${name}`;
    case 'site':
      return `Surveying the ground around the landing site on ${name}`;
    case 'land':
      return `Raising the land of ${name}`;
    case 'surf':
      return `Letting the waves run up the shores of ${name}`;
    case 'clouds':
      return `Gathering the clouds of ${name}`;
  }
}

/** The longest step of all. How many of its parts are done is counted, and no promise about the time. */
export function wordsForCard({ done, all }: { done: number; all: number }): string {
  const words = 'Preparing the graphics card for the first picture';
  return done < all ? `${words}: ${done} of ${all}` : words;
}

/** The last step for a card that knows its programs. */
export const FIRST_PICTURE = 'Drawing the first picture';

/**
 * A card that is new to these programs draws once with each of them, before a visitor could see it stop for
 * them. Browsers keep the result, so this is mostly said on a first visit.
 */
export function wordsForFirstDraws({ done, all }: { done: number; all: number | null }): string {
  // How many it will be depends on the world, which may still be on its way.
  const count = all === null ? `${done} so far` : `${done} of ${all}`;
  return `Trying everything out once, so that nothing stops later: ${count}`;
}

/** Every world has some programs of its own, so a new one takes a while as well. */
export const ONLY_ONCE = 'Only the first visit to a world on this device takes this long.';

/** For whoever has settled before there is land. */
export const LANDS_BY_ITSELF = 'The colony lands by itself as soon as the planet is there.';

/** For whoever comes to a town that has stood for years. Nobody lands there any more. */
export const standsSince = (year: number): string =>
  `The town is being drawn as it stands in year ${Math.floor(year)}.`;
