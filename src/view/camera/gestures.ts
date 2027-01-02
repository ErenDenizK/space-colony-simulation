/**
 * Binds fingers, a mouse, and keys to the camera, in the way in which people move a map.
 *
 * | What | Does |
 * | --- | --- |
 * | One finger, or the left button | Slides the ground, which stays under the finger |
 * | Two fingers | Come nearer, turn, and tilt, all at once |
 * | Right button, or the left one with Shift or Ctrl | Turns and tilts |
 * | Wheel, or a pinch on a pad | Comes nearer to what lies under the pointer |
 * | Double click or double tap | Goes there |
 * | W A S D or arrows, Q and E, R and F, plus and minus | Slide, turn, tilt, come nearer |
 * | Home, or H | Back to the town, from wherever the eye is |
 */

import type { Spot, Steering, ViewCamera } from './camera.ts';

/** What the page wants to know about, besides what the camera does. */
export interface GestureOptions {
  /** Something was pointed at and not moved. */
  onTap?: (event: PointerEvent) => void;
  /** A mouse moves over the picture without a button. */
  onHover?: (event: PointerEvent) => void;
  /** Anything has begun to move the eye. */
  onMove?: () => void;
  /** Whether the camera may be moved now. */
  isReady?: () => boolean;
  /** Goes to what a double click points at. If it returns false, the eye goes to that place. */
  onDouble?: (event: PointerEvent) => boolean;
}

/** Way that a finger may tremble while it points at something, in pixels. */
const TREMBLE = 6;
/** Two taps within this time and distance are one double tap, in milliseconds and pixels. */
const DOUBLE = { time: 320, apart: 26 };
/** Radians for a drag over the whole height of the canvas. */
const TURNS = 3.4;
const TILTS = 1.9;
/** Powers of e for one pixel of a wheel, and for one of a pinch on a pad. */
const WHEEL = 0.0016;
const PAD = 0.011;
/** How much nearer a double tap comes. */
const LEAP = 2.6;

/** What Safari says of a pinch. No other browser does, and TypeScript does not know it. */
interface Pinch extends MouseEvent {
  /** How far apart the fingers are, against where they began. */
  readonly scale: number;
}

const KEYS: Readonly<Record<string, readonly [keyof Steering, 1 | -1]>> = {
  KeyW: ['ahead', 1],
  ArrowUp: ['ahead', 1],
  KeyS: ['ahead', -1],
  ArrowDown: ['ahead', -1],
  KeyD: ['right', 1],
  ArrowRight: ['right', 1],
  KeyA: ['right', -1],
  ArrowLeft: ['right', -1],
  KeyQ: ['turn', -1],
  KeyE: ['turn', 1],
  KeyR: ['tilt', 1],
  KeyF: ['tilt', -1],
  Equal: ['nearer', 1],
  NumpadAdd: ['nearer', 1],
  Minus: ['nearer', -1],
  NumpadSubtract: ['nearer', -1],
};

/** Where a finger or a button is now, and what kind of pointer it belongs to. */
interface Held {
  x: number;
  y: number;
  kind: string;
}

/** Returns a function that lets go of everything again. */
export function bindGestures(
  canvas: HTMLElement,
  camera: ViewCamera,
  options: GestureOptions = {},
): () => void {
  const { isReady = () => true, onMove = () => {} } = options;
  const ending = new AbortController();
  const { signal } = ending;
  /** Every finger or button that is down. */
  const down = new Map<number, Held>();
  let first: { x: number; y: number; moved: boolean; turns: boolean } | null = null;
  let lastTap = { time: -Infinity, x: 0, y: 0 };
  const held = new Set<string>();

  const spotOf = ({ x, y }: { x: number; y: number }): Spot => {
    const box = canvas.getBoundingClientRect();
    return camera.spotIn((x - box.left) / box.width, (y - box.top) / box.height);
  };
  const at = ({ clientX: x, clientY: y }: MouseEvent): { x: number; y: number } => ({ x, y });
  const pair = (): { x: number; y: number; apart: number; angle: number } => {
    const [a, b] = [...down.values()] as [Held, Held];
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      apart: Math.max(12, Math.hypot(b.x - a.x, b.y - a.y)),
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    };
  };

  const listen = <K extends keyof HTMLElementEventMap>(
    kind: K,
    act: (event: HTMLElementEventMap[K]) => void,
  ): void => canvas.addEventListener(kind, act, { signal, passive: false });

  /** Lets go of everything where it is, without a throw and without a tap. */
  const letGo = (): void => {
    if (down.size === 0) return;
    down.clear();
    first = null;
    camera.drop(false);
  };
  /**
   * A system that takes a finger for itself does not always say that it is gone, and each later drag
   * would be a pinch with a finger that nobody has. The first of a kind comes down alone, so what is
   * left of its kind by then is lost.
   */
  const forgetLost = (kind: string): void => {
    if ([...down.values()].some((one) => one.kind === kind)) letGo();
  };

  canvas.style.touchAction = 'none';
  listen('contextmenu', (event) => event.preventDefault());

  listen('pointerdown', (event) => {
    if (event.isPrimary) forgetLost(event.pointerType);
    if (!isReady() || down.size >= 2) return;
    canvas.setPointerCapture(event.pointerId);
    down.set(event.pointerId, { ...at(event), kind: event.pointerType });
    if (down.size === 1) {
      const turns = event.button === 2 || event.shiftKey || event.ctrlKey;
      first = { ...at(event), moved: false, turns };
    } else {
      if (first) first.moved = true;
      camera.drop(false);
    }
  });

  listen('pointermove', (event) => {
    const before = down.get(event.pointerId);
    if (!before) {
      if (event.pointerType === 'mouse') options.onHover?.(event);
      return;
    }
    if (down.size === 2) {
      const old = pair();
      down.set(event.pointerId, { ...before, ...at(event) });
      const now = pair();
      const high = canvas.clientHeight;
      let turned = now.angle - old.angle;
      turned -= 2 * Math.PI * Math.round(turned / (2 * Math.PI));
      camera.nearer(now.apart / old.apart, spotOf(now));
      camera.turn(-turned, ((now.y - old.y) / high) * TILTS);
      onMove();
      return;
    }
    down.set(event.pointerId, { ...before, ...at(event) });
    if (!first) return;
    if (!first.moved) {
      if (Math.hypot(event.clientX - first.x, event.clientY - first.y) < TREMBLE) return;
      first.moved = true;
      // The ground is held where the finger came down, and not where it began to move.
      if (!first.turns) camera.grab(spotOf(first));
    }
    if (first.turns) {
      const high = canvas.clientHeight;
      camera.turn(
        ((event.clientX - before.x) / high) * TURNS,
        ((event.clientY - before.y) / high) * TILTS,
      );
    } else camera.drag(spotOf(at(event)));
    onMove();
  });

  const lift = (event: PointerEvent): void => {
    if (!down.delete(event.pointerId)) return;
    if (down.size === 1) {
      // The finger that is left takes hold of the ground, so that nothing jumps.
      const [left] = down.values();
      first = { ...left!, moved: true, turns: false };
      camera.grab(spotOf(left!));
      return;
    }
    const was = first;
    first = null;
    camera.drop(event.type === 'pointerup');
    if (!was || was.moved || event.type !== 'pointerup') return;
    const isDouble =
      event.timeStamp - lastTap.time < DOUBLE.time &&
      Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < DOUBLE.apart;
    lastTap = isDouble
      ? { time: -Infinity, x: 0, y: 0 }
      : { time: event.timeStamp, x: event.clientX, y: event.clientY };
    if (!isDouble) {
      options.onTap?.(event);
      return;
    }
    if (!options.onDouble?.(event)) camera.leapTo(spotOf(at(event)), LEAP);
    onMove();
  };
  listen('pointerup', lift);
  listen('pointercancel', lift);
  // After a finger was lifted, this has nothing left to do.
  listen('lostpointercapture', lift);
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) letGo();
    },
    { signal },
  );

  listen('wheel', (event) => {
    event.preventDefault();
    if (!isReady()) return;
    const lines = event.deltaMode === 1 ? 30 : event.deltaMode === 2 ? 400 : 1;
    // A pinch on a pad comes as a wheel with Ctrl held down.
    const by = event.ctrlKey ? PAD : WHEEL;
    const far = Math.max(-240, Math.min(240, event.deltaY * lines));
    camera.nearer(Math.exp(-far * by), spotOf(at(event)));
    onMove();
  });

  // Safari on a Mac sends no wheel for a pinch on a pad, and magnifies the whole page with everything that
  // lies over the picture, unless it is told not to. On a tablet it says the same of fingers, which have
  // moved the eye already.
  let pinched = 1;
  const pinch = (event: Event): void => {
    event.preventDefault();
    const { scale } = event as Pinch;
    if (event.type === 'gesturechange' && event.target === canvas && down.size === 0 && isReady()) {
      camera.nearer(scale / pinched, spotOf(at(event as Pinch)));
      onMove();
    }
    pinched = scale;
  };
  for (const kind of ['gesturestart', 'gesturechange', 'gestureend'])
    document.addEventListener(kind, pinch, { signal, passive: false });

  const steer = (): void => {
    const steering: Partial<Steering> = {};
    for (const code of held) {
      const [what, way] = KEYS[code]!;
      steering[what] = (steering[what] ?? 0) + way;
    }
    camera.steer(steering);
  };
  /** Whoever writes, or moves something else with the arrows, does not mean the camera. */
  const isElsewhere = ({ target }: KeyboardEvent): boolean =>
    target instanceof HTMLElement &&
    target.closest(
      'input, textarea, select, [contenteditable], [role=slider], [role=separator]',
    ) !== null;
  addEventListener(
    'keydown',
    (event) => {
      const isHome = event.code === 'Home' || event.code === 'KeyH';
      if (!isHome && !KEYS[event.code]) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isElsewhere(event) || !isReady()) return;
      event.preventDefault();
      if (isHome) {
        if (!event.repeat) camera.goTo('town');
        onMove();
        return;
      }
      if (held.has(event.code)) return;
      held.add(event.code);
      steer();
      onMove();
    },
    { signal },
  );
  addEventListener(
    'keyup',
    (event) => {
      if (held.delete(event.code)) steer();
    },
    { signal },
  );
  addEventListener(
    'blur',
    () => {
      if (held.size === 0) return;
      held.clear();
      steer();
    },
    { signal },
  );
  return () => ending.abort();
}
