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

export const WORDS_FOR_CARD = 'Preparing the graphics card for the first picture';

/** For whoever has settled before there is land. */
export const LANDS_BY_ITSELF = 'The colony lands by itself as soon as the planet is there.';
