/**
 * What a visit needs that began on the page `start/index.html`: a way back to it, and the way down to a town
 * that has stood for years. The address says so with `yer`, the word of that page for a place. The page speaks
 * Turkish to the one person it is for, so this key does too.
 */

import type { Visit } from './visit.ts';

const KEY = `
  <style>
    :host { position: fixed; z-index: 3; top: max(14px, env(safe-area-inset-top)); left: 50%; translate: -50% 0; transition: opacity 0.4s; }
    :host(.away) { opacity: 0; pointer-events: none; }
    a { box-sizing: border-box; text-decoration: none; height: 30px; padding: 0 12px 0 9px; display: flex; align-items: center; gap: 5px; border-radius: 15px;
      font: 460 12px/1 'Atkinson Hyperlegible Next Variable', system-ui, sans-serif; color: rgb(255 255 255 / 0.78); background: rgb(12 13 16 / 0.42); position: relative; }
    a::after { content: ''; position: absolute; inset: -8px -6px; }
    a:hover { color: #fff; background: rgb(12 13 16 / 0.66); }
    a:focus-visible { outline: 2px solid #f3c779; outline-offset: 2px; }
  </style>
  <a href="./start.html" lang="tr" title="Yerler sayfasına dön"><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 2 3.5 6l4 4" /></svg>Yerler</a>`;

/** A small key at the upper edge, in a tree of its own, so that no style of the page reaches it. */
function addWayBack(): void {
  const host = document.createElement('div');
  host.id = 'way-back';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = KEY;
  document.body.append(host);
  // It draws back with the pieces of the page: while somebody only watches, and in the film.
  const { classList } = document.documentElement;
  new MutationObserver(() =>
    host.classList.toggle('away', classList.contains('quietly') || classList.contains('filming')),
  ).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  // In the middle, unless the readings in the corner need that room.
  const stand = (): void => {
    const free = (document.querySelector('.corner')?.getBoundingClientRect().right ?? 0) + 8;
    const half = root.querySelector('a')!.offsetWidth / 2;
    host.style.left = `${Math.round(Math.max(innerWidth / 2, free + half))}px`;
  };
  addEventListener('resize', stand);
  const seen = new ResizeObserver(stand);
  void until(() => document.querySelector('.corner') !== null).then(() => {
    const corner = document.querySelector('.corner')!;
    for (const node of [corner, ...corner.querySelectorAll('*')]) seen.observe(node);
  });
}

/** Asks again and again, because the face and the colony tell nobody that they have come. */
function until(isTrue: () => boolean): Promise<void> {
  return new Promise((done) => {
    const look = setInterval(() => {
      if (!isTrue()) return;
      clearInterval(look);
      done();
    }, 100);
  });
}

/** Leads down to the town that the address asks for, once it stands. */
async function goDown(visit: Visit): Promise<void> {
  const { options } = visit;
  if (!options.has('still')) return;
  await until(() => visit.worldReady && visit.run !== null && !visit.running);
  await until(() => visit.view.slide === 0);
  const light = Number(options.get('light'));
  if (light > 0) visit.chooseHour(light);
  // With `still`, the eye stays in orbit. This is what the key of the town does.
  if (!options.has('if') && !options.has('life')) visit.goTo('town');
  // The next landing of this visit begins at its beginning, as anywhere else.
  for (const name of ['still', 'hour', 'light']) options.delete(name);
}

export function comeFromStart(visit: Visit): void {
  addWayBack();
  void goDown(visit);
}
