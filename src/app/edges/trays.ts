/** What stands in the trays of the three keys: ways of seeing, ways of stepping in, and questions. */

import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import { make } from '../dom.ts';
import type { IconName } from '../frost/icons.ts';
import type { Play } from '../play/play.ts';
import { SIGHTS, type DeedName, type DeedTool, type Sight } from '../play/tools.ts';
import type { Offer, Visit } from '../visit.ts';
import { heldKey } from './held-key.ts';
import type { Hour } from './hour.ts';
import { key, say } from './parts.ts';

export const TOOL_SIGNS: Record<DeedName, IconName> = {
  break: 'break',
  renew: 'renew',
  tear: 'tear',
  strike: 'strike',
  storm: 'storm',
  flare: 'flare',
  quake: 'quake',
  illness: 'illness',
  people: 'people',
  spares: 'spares',
  reactors: 'reactors',
  'lose ship': 'loseShip',
  'no ships': 'noShip',
};

export type TrayName = 'eyes' | 'hands' | 'compare';

/** What a tray needs beside the visit. */
export interface TrayOptions {
  /** The way back from what was done last, while nothing else offers it. */
  readonly takeBack: Offer | undefined;
  /** The comparison with what would have been without it, likewise. */
  readonly without: Offer | undefined;
  /** The hour belongs to the ways of seeing: it changes the light, and nobody's life. */
  readonly hour: Hour;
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

function sights(play: Play, { close, hour }: TrayOptions): HTMLElement {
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
  return make('div', { class: 'sheet tray-list told-list' }, ...SIGHTS.map(row), hour.node);
}

/** What stands below the tools while the hand rests on none of them. */
const USUAL = 'What you do becomes their life.';

/**
 * The tools stand close together, and one line below them says what the one under the hand does.
 * First those that are used on one thing, and then those that fall on everybody.
 */
function tools(visit: Visit, play: Play, { takeBack, close }: TrayOptions): HTMLElement {
  const said = make('p', { class: 'tray-foot', text: USUAL });
  const row = (tool: DeedTool): HTMLElement => {
    const { name, words, aims } = tool;
    // A tool that is used on a thing is only picked up here, so nothing has to be held yet.
    const node = (tool.isHeavy && !aims ? heldKey : key)({
      class: 'line',
      sign: TOOL_SIGNS[name],
      words,
      name: tool.effect,
      data: { tool: name },
      act: () => {
        close();
        if (aims) play.hold(name);
        else play.use(name, null);
      },
    });
    // The line below says it already.
    delete node.dataset['tip'];
    for (const begin of ['pointerenter', 'focus'] as const)
      node.addEventListener(begin, () => say(said, hintOf(tool)));
    for (const end of ['pointerleave', 'blur'] as const)
      node.addEventListener(end, () => say(said, USUAL));
    return node;
  };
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
  const all = play.tools;
  const group = (those: readonly DeedTool[]): HTMLElement | false =>
    those.length > 0 && make('div', { class: 'deed-grid' }, ...those.map(row));
  return make(
    'div',
    { class: 'sheet tray-list deeds-list' },
    back,
    group(all.filter(({ aims }) => aims)),
    group(all.filter(({ aims }) => !aims)),
    said,
  );
}

/** What a tool does, as one sentence. */
function hintOf({ effect, isHeavy, aims }: DeedTool): string {
  if (!isHeavy) return effect;
  return aims ? `${effect[0]!.toUpperCase()}${effect.slice(1)}.` : `Hold to ${effect}.`;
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
