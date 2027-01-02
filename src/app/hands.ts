/** What a click does, and what a pointer shows. The camera itself has the gestures that move it. */

import { targetOf, type Pointer } from '../view/asking.ts';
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
  canvas.addEventListener(
    'wheel',
    ({ deltaY }) => {
      if (view.isCloser && deltaY < 0 && !visit.isTravelling) visit.goTo('planet');
    },
    { passive: true },
  );
  bindGestures(canvas, view.camera, {
    // Where the whole system is in view, the film has the eye, and no hand reaches the land. Whoever stands
    // at a place only looks around: `edges/places.ts` turns their head.
    isReady: () => visit.worldReady && !view.isCloser && !visit.isLooking,
    onMove: () => visit.redraw(),
    onTap: (event) => click.pick(pointerOf(event)),
    // Goes to the building that somebody points at, or goes along with a person.
    onDouble: (event) => {
      const isThere = visit.run !== null && visit.worldReady;
      const asked = isThere ? view.ask(pointerOf(event), false)?.asked : undefined;
      const target = asked ? targetOf(asked) : null;
      if (!target) return false;
      return 'person' in target ? view.camera.follow(target) : view.camera.goTo(target);
    },
    onHover: (event) => {
      if (!visit.run || event.timeStamp - lastHover <= HOVER_PAUSE) return;
      lastHover = event.timeStamp;
      canvas.classList.toggle('answers', click.isOver(pointerOf(event)));
    },
  });
}
