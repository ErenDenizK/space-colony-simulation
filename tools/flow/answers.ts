/**
 * Finds out when the page has answered a hand. A picture alone is no answer, because the pictures go on while
 * nothing in them has to do with the hand. What counts is a change that belongs to it:
 *
 * - something on the page that had kept still until then, or
 * - a turn in the way of the eye that is far above what it did before by itself, or
 * - a leap in the years.
 *
 * It runs in the page, so `watchHands` can use nothing from outside of itself.
 */

/** Something that a hand did, and how long it waited until it saw that. */
export interface Answered {
  step: string;
  kind: string;
  /** What the hand was on. */
  on: string;
  /** When the hand came, by the clock of the page. */
  at: number;
  ms: number;
  /** Whether an answer came. If not, `ms` is the time for which one was looked for. */
  isAnswered: boolean;
}

/** How the page stood in one picture. */
export interface Stand {
  /** Where the eye was, as numbers that change alike for alike moves. */
  eye: readonly number[];
  day: number;
}

export interface Hands {
  /** Has to be called once each picture is done. */
  look(now: number, stand: Stand | null): void;
  /** Gives up whatever still waits, because the step ends. */
  end(now: number): Answered[];
}

export function watchHands(stepNow: () => string): Hands {
  /** Whatever changed so long before a hand came counts as changing by itself. */
  const CALM_MS = 1000;
  /** After so long without an answer, none is looked for any more. */
  const PATIENCE_MS = 6000;
  /** Wheels, moves, and keys that follow each other so closely are one. */
  const APART_MS = 400;
  /** The eye has to change its pace by so much a millisecond, whatever it did before. */
  const LEAST_TURN = 2e-6;
  /** Changes that nobody sees. */
  const UNSEEN = ['title', 'tabindex', 'aria-label', 'aria-description', 'data-tip'];
  interface Pending extends Pick<Answered, 'step' | 'kind' | 'on' | 'at'> {
    /** What the eye did by itself until then. */
    pace: readonly number[];
    usual: number;
    usualDays: number;
    isSeen: boolean;
  }
  let pending: Pending[] = [];
  let answers: Answered[] = [];
  let stood: { now: number; stand: Stand } | null = null;
  let pace: readonly number[] = [];
  /** How much the pace of the eye, and the day, changed from one picture to the next. */
  let turns: number[] = [];
  let days: number[] = [];
  const lastCame = new Map<string, number>();
  const lastChanged = new WeakMap<Node, number>();
  const largest = (values: readonly number[]): number => Math.max(0, ...values);
  const apart = (a: readonly number[], b: readonly number[]): number =>
    Math.hypot(...a.map((value, i) => value - (b[i] ?? 0)));

  const isShown = (node: Node): boolean => {
    const element = node instanceof Element ? node : node.parentElement;
    if (!element || element.closest('#numbers, [class*="tip"]')) return false;
    const { width, height } = element.getBoundingClientRect();
    return width > 0 && height > 0;
  };
  new MutationObserver((changes) => {
    const now = performance.now();
    for (const { target, attributeName } of changes) {
      if (attributeName !== null && UNSEEN.includes(attributeName)) continue;
      const before = lastChanged.get(target) ?? -Infinity;
      lastChanged.set(target, now);
      for (const one of pending)
        // The first change after the hand. Later ones of the same thing find a time after it.
        if (!one.isSeen && before < one.at - CALM_MS && isShown(target)) one.isSeen = true;
    }
  }).observe(document, {
    ...{ subtree: true, childList: true, characterData: true, attributes: true },
  });

  const nameOf = (target: EventTarget | null): string => {
    if (!(target instanceof Element)) return 'the page';
    const key = target.closest('button, input, a') ?? target;
    const words = key.getAttribute('aria-label') ?? key.textContent ?? '';
    return (words.trim() || key.tagName.toLowerCase()).slice(0, 40);
  };
  const came = (event: Event, kind: string, on = nameOf(event.target)): void => {
    const at = event.timeStamp;
    const isMore = at - (lastCame.get(kind) ?? -Infinity) < APART_MS;
    lastCame.set(kind, at);
    // A row of clicks is a row of wishes. Everything else goes on.
    if (isMore && kind !== 'click') return;
    pending.push({
      ...{ step: stepNow(), kind, on, at, pace, isSeen: false },
      ...{ usual: largest(turns), usualDays: largest(days) },
    });
  };
  const how = { capture: true, passive: true };
  addEventListener('click', (event) => came(event, 'click'), how);
  addEventListener('wheel', (event) => came(event, 'wheel'), how);
  addEventListener(
    'keydown',
    (event) => {
      if (!event.repeat) came(event, 'key', event.code);
    },
    how,
  );
  addEventListener(
    'pointermove',
    (event) => {
      if (event.buttons !== 0) came(event, 'drag');
    },
    how,
  );

  return {
    look(now, stand) {
      let turn = 0;
      let leap = 0;
      let next = pace;
      if (stand && stood) {
        const ms = Math.max(1, now - stood.now);
        const { eye, day } = stood.stand;
        next = stand.eye.map((value, i) => (value - (eye[i] ?? 0)) / ms);
        turn = apart(next, pace);
        leap = Math.abs(stand.day - day);
      }
      pending = pending.filter((one) => {
        const isTurned = apart(next, one.pace) > 2 * one.usual + LEAST_TURN;
        const isLeap = leap > 5 * one.usualDays + 5;
        const ms = now - one.at;
        const isAnswered = one.isSeen || isTurned || isLeap;
        if (!isAnswered && ms < PATIENCE_MS) return true;
        const { step, kind, on, at } = one;
        answers.push({ step, kind, on, at, ms, isAnswered });
        return false;
      });
      if (!stand) return;
      stood = { now, stand };
      pace = next;
      turns = [...turns.slice(-9), turn];
      days = [...days.slice(-9), leap];
    },
    end(now) {
      for (const { step, kind, on, at } of pending)
        answers.push({ step, kind, on, at, ms: now - at, isAnswered: false });
      pending = [];
      const all = answers;
      answers = [];
      return all;
    },
  };
}
