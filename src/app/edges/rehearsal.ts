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
const ACTS = { fills: 0.3, rests: 0.6, films: 2.1, returns: 2.4, closes: 2.5, ends: 2.8 };
/** A picture of the page counts as no more than this, in seconds, so that no act is passed over. */
const LONGEST = 0.034;
/** Nobody waits longer than this for it, in milliseconds, such as behind other windows. */
const MOST = 6000;
const ROWS = 14;

const line = (words: string, note?: string): HTMLElement =>
  key({ class: 'line', sign: 'eyes', words, ...(note && { note }), act: () => undefined });

const list = (count: number): HTMLElement[] =>
  Array.from({ length: count }, (_, i) => line(`Line ${i}`, 'What comes of it, in some words'));

/** Something that is drawn by a script, such as the land or the small planet in its key. */
function drawn(width: number, height: number, name = ''): HTMLCanvasElement {
  const canvas = make('canvas', { class: name });
  [canvas.width, canvas.height] = [width, height];
  const ink = canvas.getContext('2d');
  if (ink) {
    ink.fillStyle = '#865';
    ink.fillRect(0, 0, width, height);
  }
  return canvas;
}

/** Runs behind a picture that covers it, and resolves when all of it has been drawn. */
export function rehearse(cover: HTMLElement): Promise<void> {
  const tray = new Pane('flyout tray', false);
  const piece = new Pane('piece', false);
  const far = make('div', { class: 'far' }, make('span', { class: 'far-name open', text: 'Far' }));
  const shade = make('div', { class: 'film-shade' });
  shade.style.height = '60%';
  const land = drawn(64, 64);
  land.style.cssText = 'position: absolute; width: 100%; height: 100%; will-change: transform';
  const corners = ['a', 'b', 'c', 'd'].map((name) => make('i', { class: name }));
  const finder = make('div', { class: 'finder' }, ...corners);
  finder.style.cssText = 'left: 50%; top: 40%; width: 60px; height: 60px; opacity: 0.8';
  const stage = make('div', { attributes: { 'aria-hidden': 'true' } }, land, shade, far, finder);
  stage.append(piece.node, tray.node);
  stage.style.cssText = 'position: fixed; z-index: 0; inset: 0; pointer-events: none';
  stage.inert = true;
  // The edges of the picture are soft, so the browser takes it for glass and draws what lies below it.
  cover.before(stage);

  const { left, top, width, height } = cover.getBoundingClientRect();
  const [x, y] = [Math.round(left + width / 2), Math.round(top + height / 2)];
  piece.fill(
    make(
      'div',
      { class: 'bar' },
      drawn(18, 18, 'globe'),
      ...['See', 'Step in'].map((words) => key({ sign: 'hands', words, act: () => undefined })),
    ),
  );
  tray.fill(make('div', { class: 'sheet tray-list told-list' }, ...list(5)));
  piece.stand({ left: x, top: y, x: 0.5, y: 1 });
  const above = { left: x, top: y - 40, x: 0.5, y: 1 };
  tray.open({ x, y: y - 14, width: 60, height: 28 }, above);

  const head = make('p', { class: 'tray-head', text: 'What if, in some year,' });
  // Words with an opacity of their own fade another way. See `words.ts`.
  head.style.opacity = '0.9';
  const long = make('div', { class: 'scroll' }, ...list(ROWS));
  long.style.maxHeight = '180px';
  const other = make(
    'div',
    { class: 'sheet tray-list' },
    head,
    make('p', { class: 'running', text: 'A century passes' }),
    long,
    icon('eyes', 16),
  );
  const acts: [at: number, act: () => void][] = [
    [ACTS.fills, () => tray.fill(other)],
    [ACTS.rests, () => stage.classList.add('quietly')],
    [ACTS.films, () => stage.classList.replace('quietly', 'filming')],
    [ACTS.returns, () => stage.classList.remove('filming')],
    [
      ACTS.closes,
      () => {
        tray.close();
        piece.vanish();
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
      const seconds = Math.min(LONGEST, Math.max(0, (now - last) / 1000));
      last = now;
      passed += seconds;
      while (acts[0] && acts[0][0] <= passed) acts.shift()![1]();
      const away = (passed - ACTS.films) / (ACTS.returns - ACTS.films);
      stage.style.setProperty('--away', `${Math.min(1, Math.max(0, away))}`);
      for (const pane of [piece, tray]) pane.advance(seconds);
      if (passed >= ACTS.ends) end();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
