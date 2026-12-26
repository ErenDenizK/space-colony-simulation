/** Opens the page: one visit, and one of its two faces. */

import type { ColonyView } from '../view/view.ts';
import type { Face } from './face.ts';
import { Visit } from './visit.ts';

const options = new URLSearchParams(location.search);
/**
 * New faces wait for the owner's word. Until then, the sheet is what everybody sees, and each of the
 * others opens with its name in the address.
 */
const FACES: Record<string, () => Promise<(visit: Visit) => Face>> = {
  lights: () =>
    import('./lights/face.ts').then(
      ({ Lights }) =>
        (made) =>
          new Lights(made),
    ),
  island: () =>
    import('./island/face.ts').then(
      ({ Island }) =>
        (made) =>
          new Island(made),
    ),
  bare: () =>
    import('./bare/face.ts').then(
      ({ Bare }) =>
        (made) =>
          new Bare(made),
    ),
};
const sheet = (): Promise<(visit: Visit) => Face> =>
  import('./sheet.ts').then(
    ({ Sheet }) =>
      (made) =>
        new Sheet(made),
  );
let face: Face | null = null;
const makeFace = await (FACES[options.get('ui') ?? ''] ?? sheet)();
const visit = new Visit(document.querySelector<HTMLCanvasElement>('#view')!, options, (made) => {
  face = makeFace(made);
  return face;
});
visit.open();

/** For tools that drive the page. */
declare global {
  interface Window {
    page: {
      visit: Visit;
      face: Face;
      view: ColonyView;
      moveTo: (day: number) => void;
      ready: () => boolean;
    };
  }
}
window.page = {
  visit,
  face: face!,
  view: visit.view,
  moveTo: (day) => visit.moveTo(day),
  ready: () => visit.worldReady && !visit.running && visit.view.slide === 0,
};
