/** What stands in the trays of the three keys: ways of seeing, ways of stepping in, and questions. */

import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import { make } from '../dom.ts';
import type { IconName } from '../frost/icons.ts';
import type { Play } from '../play/play.ts';
import type { Thing } from '../play/things.ts';
import {
  DEED_TOOLS,
  SIGHTS,
  deedOf,
  type DeedName,
  type DeedTool,
  type Sight,
} from '../play/tools.ts';
import type { Offer, Visit } from '../visit.ts';
import { statusAt } from '../../view/windows.ts';
import { heldKey } from './held-key.ts';
import { key } from './parts.ts';

export const TOOL_SIGNS: Record<DeedName, IconName> = {
  break: 'break',
  renew: 'renew',
  storm: 'storm',
  spares: 'spares',
  people: 'people',
  burn: 'fire',
  home: 'home',
  'no ships': 'noShip',
  'all ships': 'ship',
};

/**
 * The tools that could do something on the shown day. `play.tools` answers the same, but it tries
 * each of them on every building, which takes a quarter of a second in a large town. One standing
 * machine is enough to know.
 */
export function toolsOf(visit: Visit): DeedTool[] {
  const { run, other, followed, shared, day, experiment } = visit;
  if (!run || other || followed || shared) return [];
  const { state } = run;
  const machine = state.structures.find(
    (one) => one.kind !== 'house' && one.builtDay <= day && statusAt(one, day) !== 'ruined',
  );
  const target: Thing | null = machine ? { kind: 'structure', structure: machine.id } : null;
  return DEED_TOOLS.filter(
    ({ name, aims }) => deedOf(name, aims ? target : null, state, experiment, day) !== null,
  );
}

export type TrayName = 'eyes' | 'hands' | 'compare';

/** What a tray needs beside the visit. */
export interface TrayOptions {
  /** The way back from what was done last, while nothing else offers it. */
  readonly takeBack: Offer | undefined;
  /** The comparison with what would have been without it, likewise. */
  readonly without: Offer | undefined;
  /** Runs before a choice does its work, so that the tray goes back into its key. */
  readonly close: () => void;
}

export function trayOf(
  name: TrayName,
  visit: Visit,
  play: Play,
  options: TrayOptions,
): HTMLElement {
  if (name === 'eyes') return sights(play, options);
  return name === 'hands' ? tools(visit, play, options) : questions(visit, options);
}

function sights(play: Play, { close }: TrayOptions): HTMLElement {
  const row = ({ eye, name, words }: Sight): HTMLElement => {
    const node = key({
      class: `line${play.sight === eye ? ' lit' : ''}`,
      sign: eye ?? 'day',
      words: name,
      note: words,
      data: { tool: eye ?? 'day' },
      act: () => {
        play.see(eye);
        close();
      },
    });
    node.setAttribute('aria-pressed', String(play.sight === eye));
    return node;
  };
  return make('div', { class: 'sheet tray-list told-list' }, ...SIGHTS.map(row));
}

function tools(visit: Visit, play: Play, { takeBack, close }: TrayOptions): HTMLElement {
  const row = ({ name, words, effect, aims, isHeavy }: DeedTool): HTMLElement =>
    (isHeavy ? heldKey : key)({
      class: 'line',
      sign: TOOL_SIGNS[name],
      words,
      name: effect,
      note: isHeavy ? `Hold to ${effect}.` : effect,
      data: { tool: name },
      act: () => {
        close();
        if (aims) play.hold(name);
        else play.use(name, null);
      },
    });
  const deed = visit.run?.deeds.at(-1);
  const back =
    takeBack &&
    deed &&
    key({
      class: 'line',
      sign: 'undo',
      words: 'Take it back',
      name: `What you did last: ${deed.label.toLowerCase()}`,
      act: () => {
        close();
        takeBack.act();
      },
    });
  return make('div', { class: 'sheet tray-list told-list' }, back, ...toolsOf(visit).map(row));
}

/** The beginning of the sentence that each question ends, or why there is none to ask. */
function headOf({ questions, day }: Visit, without: Offer | undefined): string {
  // The step of days that a question is about can begin in the year before the one that is shown.
  if (questions.length > 0) return `What if, in year ${Math.floor(day / DAYS_PER_YEAR)},`;
  return without ? 'What if' : 'Nobody is left to ask about.';
}

function questions(visit: Visit, { without, close }: TrayOptions): HTMLElement {
  const all = visit.questions;
  const row = (words: string, act: () => void): HTMLElement =>
    key({
      class: 'line',
      words,
      act: () => {
        close();
        act();
      },
    });
  return make(
    'div',
    { class: 'sheet tray-list questions' },
    make('p', {
      class: 'tray-head',
      text: headOf(visit, without),
    }),
    without && row('you had not stepped in?', without.act),
    ...all.map((question) => row(question.text, () => void visit.ask(question))),
  );
}
