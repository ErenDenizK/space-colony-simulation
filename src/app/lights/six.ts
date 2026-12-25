/** Six lights that stand as an arrow or as two bars. They move from one to the other. */

import { make } from '../dom.ts';

export interface Six {
  readonly node: HTMLElement;
  show(plays: boolean): void;
}

export function sixLights(): Six {
  const node = make(
    'span',
    { class: 'six', attributes: { 'aria-hidden': 'true' } },
    ...Array.from({ length: 6 }, () => make('i')),
  );
  return { node, show: (plays) => node.classList.toggle('bars', plays) };
}
