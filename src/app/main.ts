/** Opens the page: one visit, and one of its two faces. */

import type { ColonyView } from '../view/view.ts';
import type { Face } from './face.ts';
import { Visit } from './visit.ts';

const options = new URLSearchParams(location.search);
/** The lights are new and wait for the owner's word. Until then, the sheet is what everybody sees. */
const makeFace: (made: Visit) => Face =
  options.get('ui') === 'lights'
    ? await import('./lights/face.ts').then(
        ({ Lights }) =>
          (made) =>
            new Lights(made),
      )
    : await import('./sheet.ts').then(
        ({ Sheet }) =>
          (made) =>
            new Sheet(made),
      );
const visit = new Visit(document.querySelector<HTMLCanvasElement>('#view')!, options, makeFace);
visit.open();

/** For tools that drive the page. */
declare global {
  interface Window {
    page: { visit: Visit; view: ColonyView; moveTo: (day: number) => void; ready: () => boolean };
  }
}
window.page = {
  visit,
  view: visit.view,
  moveTo: (day) => visit.moveTo(day),
  ready: () => visit.worldReady && !visit.running && visit.view.slide === 0,
};
