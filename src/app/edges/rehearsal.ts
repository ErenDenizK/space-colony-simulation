/**
 * Glass that nobody sees, so that the glass that somebody calls is there at once.
 *
 * On a Mac, Chrome draws the page itself with small programs, one for each way in which glass, words,
 * shadows, and masks can lie over each other. It has a program built when a picture first needs it, for
 * 0.05 to 0.2 s each, and everything that is drawn waits for that, the land as well. The browser keeps
 * them, so each of them stops a visitor once: at the first tray, at the first eye, at the first film. Here
 * all that this face does with its glass happens once behind the still picture of the opening, where
 * nothing moves that could stop.
 *
 * It has to use the panes and the styles of the page, because a way of drawing that only looks the same
 * is another program.
 */

import { make } from '../dom.ts';
import { icon } from '../frost/icons.ts';
import { Pane } from '../frost/pane.ts';
import { key } from './parts.ts';

/**
 * What happens, in seconds after the beginning. The rest is as long as in the style, because glass and shadows are
 * blurred by another program for every few pixels on the way.
 */
const ACTS = {
  fills: 0.3,
  rests: 0.6,
  grows: 0.8,
  films: 2.1,
  returns: 2.4,
  closes: 2.5,
  ends: 2.8,
};
/** A picture of the page counts as no more than this, in seconds, so that no act is passed over. */
const LONGEST = 0.034;
/** Nobody waits longer than this for it, in milliseconds, such as behind other windows. */
const MOST = 6000;
const ROWS = 14;
/** The edges of the picture that let something through, as a share of it. The style of the arrival knows more. */
const SOFT = 0.05;
/** What the glass needs with its shadow, in pixels of the window. */
const ROOM = { width: 500, height: 420 };

const line = (words: string, note?: string): HTMLElement =>
  key({ class: 'line', sign: 'eyes', words, ...(note && { note }), act: () => undefined });

const list = (count: number): HTMLElement[] =>
  Array.from({ length: count }, (_, i) => line(`Line ${i}`, 'What comes of it, in some words'));

/** Something that is drawn by a script, such as the land or the small planet in its key. */
function drawn(width: number, height: number, name = ''): HTMLCanvasElement {
  const canvas = make('canvas', { class: name });
  [canvas.width, canvas.height] = [width, height];
  canvas.getContext('2d')?.fillRect(0, 0, width, height);
  return canvas;
}

/** The part of the window that a picture hides, without its soft edges. Null if the glass would look out of it. */
function hiddenBy(picture: DOMRect): DOMRect | null {
  const [left, top] = [
    Math.max(0, picture.left + SOFT * picture.width),
    Math.max(0, picture.top + SOFT * picture.height),
  ];
  const right = Math.min(innerWidth, picture.right - SOFT * picture.width);
  const bottom = Math.min(innerHeight, picture.bottom);
  if (right - left < ROOM.width || bottom - top < ROOM.height) return null;
  return new DOMRect(left, top, right - left, bottom - top);
}

/** Runs behind a picture, and resolves when all has been drawn, or when the picture hides nothing any more. */
export async function rehearse(picture: HTMLImageElement): Promise<void> {
  const { src } = picture;
  const hides = (): boolean =>
    picture.src === src && !picture.hidden && !picture.classList.contains('goes');
  try {
    // Until then, it would be seen: the picture may still be on its way over the line or into the window.
    await picture.decode();
    await Promise.all(picture.getAnimations().map((one) => one.finished));
  } catch {
    return;
  }
  const area = hides() ? hiddenBy(picture.getBoundingClientRect()) : null;
  if (area) await play(picture, area, hides);
}

/** Lets the glass do all that it does in an area of the window, as long as the picture before it `hides` it. */
function play(picture: HTMLElement, area: DOMRect, hides: () => boolean): Promise<void> {
  const tray = new Pane('flyout tray', false);
  const piece = new Pane('piece', false);
  const late = new Pane('piece', false);
  const [x, y] = [
    Math.round(area.x + area.width / 2),
    Math.round(area.y + (area.height + ROOM.height) / 2 - 70),
  ];
  const name = make('span', { class: 'far-name open', text: 'Far' });
  const far = make('div', { class: 'far' }, name);
  far.style.cssText = 'position: absolute';
  name.style.cssText = 'left: 50%; top: 50%';
  const shade = make('div', { class: 'film-shade' });
  shade.style.height = '60%';
  const land = drawn(64, 64);
  land.style.cssText = 'position: absolute; width: 100%; height: 100%; will-change: transform';
  const corners = ['a', 'b', 'c', 'd'].map((corner) => make('i', { class: corner }));
  const finder = make('div', { class: 'finder' }, ...corners);
  finder.style.cssText = 'left: 50%; top: 40%; width: 60px; height: 60px; opacity: 0.8';
  const stage = make('div', { attributes: { 'aria-hidden': 'true' } }, land, shade, far, finder);
  stage.append(piece.node, tray.node, late.node);
  stage.style.cssText = `position: fixed; z-index: 0; pointer-events: none; left: ${area.x}px; top: ${area.y}px; width: ${area.width}px; height: ${area.height}px`;
  stage.inert = true;
  // The edges of the picture are soft, so the browser takes it for glass and draws what lies below it.
  picture.before(stage);

  const bar = (...words: string[]): HTMLElement =>
    make(
      'div',
      { class: 'bar' },
      drawn(18, 18, 'globe'),
      ...words.map((one) => key({ sign: 'hands', words: one, act: () => undefined })),
    );
  piece.fill(bar('See', 'Step in'));
  tray.fill(make('div', { class: 'sheet tray-list told-list' }, ...list(5)));
  piece.stand({ left: x, top: y, x: 0.5, y: 1 });
  const above = { left: x, top: y - 40, x: 0.5, y: 1 };
  tray.open({ x, y: y - 14, width: 60, height: 28 }, above);

  const wider = bar('See', 'Step in', 'What if', 'Take it back');
  // What fades by itself, such as a new reading, is uncovered by a filter. See `reveal` in `words.ts`.
  for (const one of wider.querySelectorAll<HTMLElement>('.key')) one.style.opacity = '0.9';
  const long = make('div', { class: 'scroll' }, ...list(ROWS));
  long.style.maxHeight = '180px';
  const other = make(
    'div',
    { class: 'sheet tray-list' },
    make('p', { class: 'tray-head', text: 'What if, in some year,' }),
    make('p', { class: 'running', text: 'A century passes' }),
    long,
    icon('eyes', 16),
  );
  const acts: [at: number, act: () => void][] = [
    [ACTS.fills, () => tray.fill(other)],
    [ACTS.rests, () => stage.classList.add('quietly')],
    // Words that fade while their glass grows are cut by its edge, which is another way again.
    [
      ACTS.grows,
      () => {
        piece.fill(wider);
        // Glass that comes while the rest is quiet, as with the years, takes long to become dull. A blur of less
        // than two pixels is drawn by programs that no other glass needs.
        late.fill(bar('Year 1'));
        late.stand({ left: x, top: y + 36, x: 0.5, y: 1 });
      },
    ],
    [ACTS.films, () => stage.classList.replace('quietly', 'filming')],
    [ACTS.returns, () => stage.classList.remove('filming')],
    [
      ACTS.closes,
      () => {
        tray.close();
        piece.vanish();
        late.vanish();
      },
    ],
  ];

  return new Promise((done) => {
    let [passed, last, isOver] = [0, performance.now(), false];
    const end = (): void => {
      if (isOver) return;
      isOver = true;
      stage.remove();
      done();
    };
    setTimeout(end, MOST);
    const step = (now: number): void => {
      if (isOver) return;
      if (!hides()) {
        end();
        return;
      }
      const seconds = Math.min(LONGEST, Math.max(0, (now - last) / 1000));
      last = now;
      passed += seconds;
      while (acts[0] && acts[0][0] <= passed) acts.shift()![1]();
      const away = (passed - ACTS.films) / (ACTS.returns - ACTS.films);
      stage.style.setProperty('--away', `${Math.min(1, Math.max(0, away))}`);
      for (const pane of [piece, tray, late]) pane.advance(seconds);
      if (passed >= ACTS.ends) end();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
