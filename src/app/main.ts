/** Opens the page: one visit, and one of its two faces. */

import type { ColonyView } from '../view/view.ts';
import { Sheet } from './sheet.ts';
import { Visit } from './visit.ts';

const visit = new Visit(
  document.querySelector<HTMLCanvasElement>('#view')!,
  new URLSearchParams(location.search),
  (made) => new Sheet(made),
);
visit.open();

/** For tools that drive the page. */
declare global {
  interface Window {
    page: { view: ColonyView; moveTo: (day: number) => void; ready: () => boolean };
  }
}
window.page = {
  view: visit.view,
  moveTo: (day) => visit.moveTo(day),
  ready: () => visit.worldReady && !visit.running && visit.view.slide === 0,
};
