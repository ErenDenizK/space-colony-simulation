/** What a click does, and what a pointer shows. The camera itself has the gestures that move it. */

import type { Pointer } from '../view/asking.ts';
import { bindGestures } from '../view/camera/gestures.ts';
import type { Visit } from './visit.ts';

/** Pause between two looks at what lies under the mouse, in milliseconds. */
const HOVER_PAUSE = 80;

const pointerOf = ({ clientX, clientY, pointerType }: PointerEvent): Pointer => ({
  ...{ x: clientX, y: clientY, width: innerWidth, height: innerHeight },
  isFinger: pointerType === 'touch',
});

export interface Click {
  isOver(pointer: Pointer): boolean;
  pick(pointer: Pointer): void;
}

/** Lets a visitor reach into the picture. */
export function takeHands(
  visit: Visit,
  click: Click = {
    isOver: (pointer) => visit.isAnswering(pointer),
    pick: (pointer) => visit.answerAt(pointer),
  },
): void {
  const { canvas, view } = visit;
  let lastHover = -Infinity;
  view.camera.onChange = () => visit.changeHands();
  bindGestures(canvas, view.camera, {
    isReady: () => visit.worldReady,
    onMove: () => visit.redraw(),
    onTap: (event) => click.pick(pointerOf(event)),
    // Goes to the building that somebody points at, or goes along with a person.
    onDouble: (event) => {
      const isThere = visit.run !== null && visit.worldReady;
      const asked = isThere ? view.ask(pointerOf(event), false)?.asked : undefined;
      if (asked?.kind === 'walker') return view.camera.follow({ person: asked.person });
      if (asked?.kind === 'structure') return view.camera.goTo({ structure: asked.structure });
      return false;
    },
    onHover: (event) => {
      if (!visit.run || event.timeStamp - lastHover <= HOVER_PAUSE) return;
      lastHover = event.timeStamp;
      canvas.classList.toggle('answers', click.isOver(pointerOf(event)));
    },
  });
}
