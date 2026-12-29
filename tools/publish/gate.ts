/** What a build has to pass before it goes out. */

import { broken, limitsFor, unknownIn, type AllLimits, type VisitorKind } from '../flow/numbers.ts';
import { STEPS } from '../flow/steps.ts';
import type { Written } from '../flow/written.ts';

/** That something was passed: when, and by what. */
export interface Passed {
  at: string;
  how: string;
}

type Walked = Passed & Pick<Written, 'card' | 'machine' | 'steps'>;

export interface Gate {
  /** Types, rules of the code, and its format. */
  words?: Passed;
  tests?: Passed;
  shaders?: Passed;
  /** The walk of a visitor who comes back, with all of its numbers. */
  walk?: Walked;
  /** The same on a card that meets every program for the first time. */
  'first-walk'?: Walked;
  /** Somebody has looked at pictures of opening, landing, street, window, and space. */
  seen?: Passed;
}

export const PARTS = ['words', 'tests', 'shaders', 'walk', 'first-walk', 'seen'] as const;
export type Part = (typeof PARTS)[number];

/** The parts that are walks, and who walks there. */
export const WALKS = { walk: 'comes back', 'first-walk': 'new card' } as const satisfies Partial<
  Record<Part, VisitorKind>
>;
export type WalkPart = keyof typeof WALKS;
export const isWalk = (part: Part): part is WalkPart => part in WALKS;

export const missingIn = (gate: Gate): Part[] => PARTS.filter((part) => !gate[part]);

/** What `tools/workshop/send.ts` leaves beside the log of a job. */
export interface Result {
  id: string;
  kind: string;
  code: number;
  /** Stands for the files that the job was sent with. See `checkedOf`. */
  checked?: string;
}

/** Why a result of the workshop does not let a build out, or null. */
export function faultOf(result: Result, kind: string, checked: string): string | null {
  if (result.kind !== kind) return `That is a result for ${result.kind}, not for ${kind}.`;
  if (result.code !== 0) return `That ended with ${result.code}.`;
  if (result.checked !== checked) return 'That was done with other sources than this build has.';
  return null;
}

/** Cards that are none: the processor draws in their place. */
const NO_CARD = /swiftshader|llvmpipe|software/i;

/** Why a walk does not let a build out, or nothing. */
export function faultsOf(
  walk: Written,
  all: AllLimits,
  sources: string,
  visitor: VisitorKind,
): string[] {
  const limits = limitsFor(all, visitor);
  const { wish, steps, troubles, card } = walk;
  const names = steps.map(({ name }) => name);
  const missing = STEPS.filter((name) => !names.includes(name));
  const query = new URLSearchParams(String(wish['query'] ?? ''));
  return [
    ...(walk.sources === sources ? [] : ['The walk was through a page with other sources.']),
    ...(wish['isBlind'] || NO_CARD.test(card) ? ['Nothing was drawn by a real card.'] : []),
    ...(query.get('ui') === 'edges' ? [] : ['The walk was not in the new face (ui=edges).']),
    ...(wish['device'] === 'laptop' ? [] : ['The walk was not in the size of the MacBook.']),
    ...(wish['visitor'] === visitor
      ? []
      : [`The walk was not by somebody of the kind "${visitor}".`]),
    ...(missing.length > 0 ? [`Steps are missing: ${missing.join(', ')}.`] : []),
    ...unknownIn(limits, STEPS).map((name) => `The limits name ${name}, which means nothing.`),
    ...troubles,
    ...broken(steps, limits),
  ];
}
