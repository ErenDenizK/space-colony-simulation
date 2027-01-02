/**
 * Slim people in long coats and large hoods, as in a hand-painted film: a few large shapes with one
 * clear curve each, light painted in broad washes, and no small parts. They still breathe from a
 * bottle, behind a pane.
 */
import type { Color } from 'three';
import { softBox } from '../../kit/shapes';
import { addCoat, addScarf, addShawl, addSleeves, addStrap } from './drawn-coat';
import { addHead } from './drawn-head';
import { addBoots, addHands, addLegs } from './drawn-limbs';
import { at, CREAM, INK, LEATHER, type Sheet, sheetOf, through, tubeAlong } from './drawn-sheet';
import { figureOf, type Sculpt } from './figure';

const RADIUS = 0.052;

/** One slim bottle across the back, and the hose from it to the hood. */
function addBottle({ bin, age }: Sculpt): void {
  const back = age === 'old' ? 0.315 : age === 'five' ? 0.2 : 0.172;
  // Round at both ends. It leans, so that it reads as one stroke from behind.
  const length = 0.37;
  const bottle: Sheet = (u, v) => {
    const y = length * v;
    const end = Math.min(y, length - y, RADIUS);
    const r = Math.sqrt(Math.max(0, RADIUS ** 2 - (RADIUS - end) ** 2));
    const angle = u * Math.PI * 2;
    const lean = at(0.055 - 0.1 * v, 0.345 - y, -back - 0.012 * v);
    return lean.add(at(r * Math.sin(angle), 0, r * Math.cos(angle)));
  };
  const put = (down: readonly [number, number], rows: number, color: Color): void => {
    bin.addTo('pack', 'hard', sheetOf(bottle, 12, rows, { down }), color);
  };
  put([0, 0.24], 4, CREAM);
  put([0.24, 0.36], 1, LEATHER);
  put([0.36, 1], 6, CREAM);
  const hose = tubeAlong(
    through([
      at(0.05, 0.33, -back),
      at(0.06, 0.4, -back - 0.02),
      at(0.05, 0.47, -back + 0.02),
      at(0.03, 0.49, -0.1),
    ]),
    () => [0.011, 0.011],
    at(1, 0, 0),
  );
  bin.addTo('chest', 'canvas', sheetOf(hose, 5, 7, { turned: true }), INK);
}

function sculpt(on: Sculpt): void {
  const { bin, age } = on;
  addLegs(on);
  addBoots(on);
  addCoat(on);
  addSleeves(on);
  addHands(on);
  addHead(on);
  addBottle(on);
  if (age === 'old') addShawl(on);
  else addScarf(on);
  if (age === 'grown') addStrap(on, 1.0, LEATHER);
  if (age === 'ten') {
    const { x, y } = addStrap(on, 0.9, LEATHER);
    const bag = softBox([0.07, 0.15, 0.19], [x - 0.025, y - 0.06, 0], 0.03);
    bin.add('canvas', bag, LEATHER.clone().multiplyScalar(2.6), 'pelvis');
  }
}

export const definition = figureOf('person-drawn', 'Person in a long coat', sculpt);
