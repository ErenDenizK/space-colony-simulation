/**
 * People of whom one sees who they are: a bowl of clear glass around the whole head, a close
 * overall that shows how somebody stands, and pale gloves that show what the hands say.
 */
import { Color, Vector3 } from 'three';
import { PALETTE, shade } from '../../kit/palette';
import { gridSurface, rope, softBox } from '../../kit/shapes';
import { enamel, hoop, oval } from '../person/parts';
import { curve } from '../person/sculpt';
import { figureOf, type Sculpt } from './figure';
import { addBody, bodyOf } from './seen-body';
import { addHead } from './seen-head';
import { addBoots, addGloves } from './seen-limbs';

/** Radius of the bowl by the height over the collar. */
const BOWL = curve([
  [0.018, 0.102],
  [0.05, 0.134],
  [0.1, 0.16],
  [0.165, 0.168],
  [0.23, 0.157],
  [0.285, 0.13],
  [0.322, 0.086],
  [0.34, 0.042],
  [0.345, 0.001],
]);
const BOWL_ROWS = [0.018, 0.045, 0.08, 0.125, 0.17, 0.215, 0.258, 0.295, 0.322, 0.337, 0.345];
const BACK = -0.006;

const bowlAt = (height: number, angle: number, out = 0): Vector3 => {
  const r = BOWL(height) + out;
  return new Vector3(Math.sin(angle) * r, height, Math.cos(angle) * r + BACK);
};

/** A clear bowl in a low ring, a slim spine behind it, and a line of light in front of the chin. */
function addBowl({ bin }: Sculpt): void {
  const sides = 30;
  bin.addTo(
    'head',
    'glass',
    gridSurface(
      BOWL_ROWS.map((height) =>
        Array.from({ length: sides }, (_, i) => bowlAt(height, (i / sides) * Math.PI * 2)),
      ),
      { closed: true },
    ),
    new Color(1, 1, 1),
  );
  const ring = hoop(
    oval(0.104, 0.104),
    [
      [-0.006, -0.016],
      [0.011, -0.014],
      [0.0145, -0.01],
      [0.0145, 0.008],
      [0.011, 0.014],
      [-0.006, 0.0155],
    ],
    30,
    false,
  ).translate(0, 0.002, BACK);
  bin.addTo('head', 'hard', ring, enamel(PALETTE.shellInside, bin.wear));
  const seal = hoop(
    oval(0.104, 0.104),
    [
      [0.0, -0.022],
      [0.0125, -0.02],
      [0.0125, -0.0125],
    ],
    30,
    false,
  );
  bin.addTo('head', 'canvas', seal.translate(0, 0.002, BACK), PALETTE.rubber);

  // Outside of the glass, so that no pane ever lies in front of it.
  const lit = Array.from({ length: 23 }, (_, i) => {
    const angle = (i / 22 - 0.5) * 4.3;
    const r = 0.1145;
    return new Vector3(Math.sin(angle) * r, 0.0175, Math.cos(angle) * r + BACK);
  });
  bin.addTo('head', 'glow', rope(lit, 0.0042, 5), new Color(1, 1, 1));

  const spine = [0.012, 0.08, 0.15, 0.215, 0.265, 0.295, 0.311];
  const rows = spine.map((height, i) => {
    const half = 0.24 - 0.02 * i;
    const wide = Math.min(half, 0.021 / Math.max(0.02, BOWL(height)) + 0.02);
    return [-1, -0.8, 0.8, 1].map((t) =>
      bowlAt(height, Math.PI - t * wide, Math.abs(t) === 1 ? 0.001 : 0.0085),
    );
  });
  bin.addTo(
    'head',
    'hard',
    gridSurface(rows, { flip: true }),
    enamel(PALETTE.shellInside, bin.wear),
  );
}

/** A slim pack that lies close to the back, with one pale lid. */
function addPack({ bin, age }: Sculpt): void {
  const hump = age === 'old' ? 0.018 : 0;
  const shell = softBox([0.235, 0.34, 0.075], [0, 0.175, -0.164 - hump], 0.028, [0, 0, 0], 2);
  shell.deleteAttribute('uv');
  bin.addTo('pack', 'hard', shell, enamel(PALETTE.shell, bin.wear));
  const lid = softBox([0.18, 0.2, 0.018], [0, 0.205, -0.203 - hump], 0.0089);
  lid.deleteAttribute('uv');
  bin.addTo('pack', 'hard', lid, enamel(shade(PALETTE.shellInside, 0.9), bin.wear));
}

function sculpt(on: Sculpt): void {
  addBody(on, bodyOf(on));
  addGloves(on);
  addBoots(on);
  addHead(on);
  addBowl(on);
  addPack(on);
}

export const definition = figureOf('person-seen', 'Person behind clear glass', sculpt);
