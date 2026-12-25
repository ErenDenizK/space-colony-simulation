/** The wheel, the mouse, and the finger on the picture: they pull the eye, and they ask. */

import type { Pointer } from '../view/asking.ts';
import type { Visit } from './visit.ts';

/** Pause, in milliseconds, after which the wheel begins a new pull. */
const PULL_PAUSE = 250;
/** Way that a finger may tremble while it points at something, in pixels. */
const TREMBLE = 6;
/** Pause between two looks at what lies under the mouse, in milliseconds. */
const HOVER_PAUSE = 80;

const pointerOf = ({ clientX, clientY, pointerType }: PointerEvent): Pointer => ({
  ...{ x: clientX, y: clientY, width: innerWidth, height: innerHeight },
  isFinger: pointerType === 'touch',
});

/** The finger or mouse that pulls the eye up and down. */
interface Pull {
  id: number;
  from: [x: number, y: number];
  y: number;
  /** Whether it has moved further than a finger trembles. */
  pulls: boolean;
  reach: [number, number] | null;
}

/** What a click does, and where the pointer shows that one would do something. */
export interface Click {
  isOver(pointer: Pointer): boolean;
  pick(pointer: Pointer): void;
}

/** Lets a visitor reach into the picture. `moved` runs after each pull. */
export function takeHands(
  visit: Visit,
  moved: () => void,
  click: Click = {
    isOver: (pointer) => visit.isAnswering(pointer),
    pick: (pointer) => visit.answerAt(pointer),
  },
): void {
  const { canvas } = visit;
  let reach: [number, number] = [0, 1];
  let lastWheel = -Infinity;
  let lastHover = -Infinity;
  let pull: Pull | null = null;

  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      if (!visit.worldReady) return;
      const now = performance.now();
      if (now - lastWheel > PULL_PAUSE) reach = visit.reachFrom(event.deltaY);
      lastWheel = now;
      const lines = event.deltaMode === 1 ? 30 : 1;
      visit.pullBy(event.deltaY * lines * 0.00016, reach);
      moved();
    },
    { passive: false },
  );
  canvas.addEventListener('pointerdown', (event) => {
    // A touch alone is enough to be free, on any way. The eye glides to a stop.
    visit.setFree();
    if (pull) return;
    const { pointerId: id, clientX, clientY: y } = event;
    pull = { id, from: [clientX, y], y, pulls: false, reach: null };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    const isLook = !pull && event.pointerType === 'mouse' && visit.run !== null;
    if (isLook && event.timeStamp - lastHover > HOVER_PAUSE) {
      lastHover = event.timeStamp;
      canvas.classList.toggle('answers', click.isOver(pointerOf(event)));
    }
    if (pull?.id !== event.pointerId || !visit.worldReady || event.clientY === pull.y) return;
    const [x, y] = pull.from;
    pull.pulls ||= Math.hypot(event.clientX - x, event.clientY - y) >= TREMBLE;
    if (!pull.pulls) return;
    const by = ((pull.y - event.clientY) / innerHeight) * 0.6;
    visit.pullBy(by, (pull.reach ??= visit.reachFrom(by)));
    pull.y = event.clientY;
    moved();
  });
  for (const end of ['pointerup', 'pointercancel'] as const)
    canvas.addEventListener(end, (event) => {
      if (pull?.id !== event.pointerId) return;
      const { pulls } = pull;
      pull = null;
      if (end === 'pointerup' && !pulls) click.pick(pointerOf(event));
    });
}
