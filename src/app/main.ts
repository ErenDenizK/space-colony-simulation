/** Opens the page: one visit, and one of its faces. */

import type { ColonyView } from '../view/view.ts';
import type { Face } from './face.ts';
import { keepPlace, placeBefore } from './place.ts';
import { Visit } from './visit.ts';

const options = new URLSearchParams(location.search);
/**
 * New faces wait for the owner's word. Until then, the sheet is what everybody sees, and each of the
 * others opens with its name in the address.
 */
const FACES: Record<string, () => Promise<(visit: Visit) => Face>> = {
  edges: () =>
    import('./edges/face.ts').then(
      ({ Edges }) =>
        (made) =>
          new Edges(made),
    ),
  window: () =>
    import('./window/face.ts').then(
      ({ SmallWindow }) =>
        (made) =>
          new SmallWindow(made),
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
const { arrival } = window;
const NOT_LOADED =
  'The simulation could not be loaded. Check the connection and open the page again.';
const NO_CARD =
  'This browser cannot draw the simulation. It needs WebGL 2, which may be switched off in its settings.';
const NOT_STARTED = 'The simulation could not start in this browser.';

/** Opens the visit, or says why there is none. Nothing else on the page could say it. */
async function start(): Promise<void> {
  let makeFace: (visit: Visit) => Face;
  try {
    makeFace = await (FACES[options.get('ui') ?? ''] ?? sheet)();
  } catch (error) {
    console.error(error);
    arrival?.fail(NOT_LOADED);
    return;
  }
  const before = placeBefore(options);
  let face: Face | null = null;
  let visit: Visit;
  try {
    visit = new Visit(
      document.querySelector<HTMLCanvasElement>('#view')!,
      options,
      (made) => (face = makeFace(made)),
      arrival,
    );
    visit.open();
  } catch (error) {
    console.error(error);
    const hasCard = document.createElement('canvas').getContext('webgl2') !== null;
    arrival?.fail(hasCard ? NOT_STARTED : NO_CARD);
    return;
  }
  showToTools(visit, face!);
  keepPlace(() => visit.place);
  const isFromStart = options.has('yer');
  if (isFromStart || before)
    void import('./from-start.ts').then((made) => {
      if (isFromStart) made.addWayBack();
      void made.goDown(visit, before?.at);
    }, console.error);
  if (options.has('numbers'))
    void import('./numbers.ts').then((made) => made.showNumbers(visit), console.error);
}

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
function showToTools(visit: Visit, face: Face): void {
  window.page = {
    visit,
    face,
    view: visit.view,
    moveTo: (day) => visit.moveTo(day),
    ready: () => visit.worldReady && !visit.running && visit.view.slide === 0,
  };
}

await start();
