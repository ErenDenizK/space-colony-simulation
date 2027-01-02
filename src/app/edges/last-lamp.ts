/**
 * The end of a town, in the glass of the news: who was last and in which house, and the way back
 * from there to where it could still have turned. Every stop leads to its day, and shows the same
 * town without it. While somebody walks back, the whole way stays in view.
 */

import { sayPhase } from '../../core/colony/cause-words.ts';
import type { Findings } from '../../core/colony/causes.ts';
import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import { eveningClock } from '../../view/sky.ts';
import { make } from '../dom.ts';
import {
  lastLampOf,
  LOOKING,
  wayBackOf,
  type LastLamp,
  type Stop,
  type Turn,
} from '../last-lamp.ts';
import type { Story } from '../story.ts';
import type { Why } from '../why.ts';
import type { Lived, Visit } from '../visit.ts';
import type { SecondLine } from './second-line.ts';

const yearOf = (day: number): number => Math.floor(day / DAYS_PER_YEAR);

/** Height of the star, as a sine, at which a lamp behind a window can be seen. */
const DUSK = -0.1;

/** Lets the star sink, so that the last lamp is seen. Where it never moves, nothing happens. */
export function bringDusk(visit: Visit): void {
  const { facts, planet, view, hasHours } = visit;
  if (!hasHours || view.skyLength > 0) return;
  visit.passTo(eveningClock(planet.parameters, facts, DUSK));
}

export class WayBack {
  readonly node: HTMLElement;
  /** Whether somebody has touched a stop, and walks back along the way. */
  isWalked = false;
  private readonly run: Lived;
  /** Who finds out why it ended, and whom this listens to. */
  private readonly doubts: Why | null;
  private readonly secondLine: SecondLine;
  private readonly goToLamp: (lamp: LastLamp) => void;
  private readonly goToStop: (stop: Stop) => void;
  private readonly way = make('ol', { class: 'lamp-way' });
  private readonly looking = make('p', { class: 'looking', attributes: { 'aria-live': 'polite' } });
  /** The stop below which the two lines stand. */
  private touched: { event: number; beside: HTMLElement | null } | null = null;

  private constructor(
    run: Lived,
    lamp: LastLamp,
    story: Story,
    secondLine: SecondLine,
    ways: { goToLamp: (lamp: LastLamp) => void; goToStop: (stop: Stop) => void },
  ) {
    this.run = run;
    this.secondLine = secondLine;
    this.goToLamp = ways.goToLamp;
    this.goToStop = ways.goToStop;
    this.node = make(
      'div',
      { class: 'last-lamp' },
      make('p', { class: 'headline', text: run.report.headline }),
      make('button', {
        class: 'who-was-last',
        text: lamp.title,
        attributes: { type: 'button', 'data-tip': 'Go to the last lamp' },
        on: { click: () => this.walk(() => this.goToLamp(lamp)) },
      }),
      ...lamp.lines.map((text) => make('p', { text })),
      this.way,
      this.looking,
    );
    const { doubts } = story;
    this.doubts = doubts;
    this.write(null, false);
    if (!doubts) return;
    doubts.place = this.node;
    doubts.onFindings = (findings, phase, isDone) => {
      this.looking.textContent = isDone ? '' : `${LOOKING} ${sayPhase(phase, findings)}`;
      if (isDone) this.write(findings, true);
    };
    doubts.onFailure = () => {
      this.looking.textContent =
        'Something went wrong here, so nobody knows where it could still have turned.';
    };
    this.looking.textContent = LOOKING;
    if (doubts.latest) doubts.onFindings(...doubts.latest);
  }

  /** The way back of the colony that is shown, or null where it has not ended or nobody was last. */
  static of(
    visit: Visit,
    story: Story,
    secondLine: SecondLine,
    ways: { goToLamp: (lamp: LastLamp) => void; goToStop: (stop: Stop) => void },
  ): WayBack | null {
    const { run } = visit;
    const lamp = run && lastLampOf(run.state);
    return run && lamp ? new WayBack(run, lamp, story, secondLine, ways) : null;
  }

  /** Whether this is about the shown colony, and listens to whoever looks for its turn now. */
  isOf(run: Lived | null, { doubts }: Story): boolean {
    return this.run === run && this.doubts === doubts;
  }

  private walk(go: () => void): void {
    this.isWalked = true;
    go();
  }

  private write(findings: Findings | null, isDone: boolean): void {
    const { state, report } = this.run;
    const { stops, skipped, turn, earlier } = wayBackOf(state, report, findings, isDone);
    const items = stops.map((stop) => this.stop(stop));
    if (skipped > 0)
      items.splice(2, 0, make('li', { class: 'skipped', text: `${skipped} more in the story` }));
    // Whoever walks with the keyboard stays at their stop when the way is written anew.
    const held = document.activeElement?.closest<HTMLElement>('.stop');
    const event = held && this.way.contains(held) ? held.dataset['event'] : undefined;
    this.way.replaceChildren(
      ...items,
      ...(turn ? [turn, ...earlier].map((one) => this.stop(one, one)) : []),
    );
    if (event !== undefined)
      this.way
        .querySelector<HTMLElement>(`.stop[data-event='${event}']`)
        ?.focus({ preventScroll: true });
  }

  private stop(stop: Stop, turn?: Turn): HTMLElement {
    const { day, text, event } = stop;
    const canBeTaken =
      event !== null && this.secondLine.undoingOf(this.run.state.log[event]) !== null;
    const node = make(
      'li',
      { class: turn ? 'turn' : '' },
      turn && make('p', { class: 'head', text: turn.head }),
      make(
        'button',
        {
          class: 'stop',
          attributes: {
            type: 'button',
            'data-event': String(event),
            'data-tip': canBeTaken ? 'Go there, and see the town without it' : 'Go there',
          },
          on: { click: () => this.touch(node, stop) },
        },
        make('span', { class: 'when', text: `Year ${yearOf(day)}` }),
        ' ',
        text,
      ),
      ...(turn?.counts ?? []).map((words) => make('p', { class: 'counts', text: words })),
    );
    // What somebody has opened stays open when the way is written anew.
    if (event !== null && this.touched?.event === event && this.touched.beside)
      node.append(this.touched.beside);
    return node;
  }

  private touch(node: HTMLElement, stop: Stop): void {
    this.walk(() => this.goToStop(stop));
    const { event } = stop;
    const isOpen = event !== null && this.touched?.event === event;
    this.touched?.beside?.remove();
    this.touched = null;
    if (event === null || isOpen) return;
    const beside = this.secondLine.of(this.run.state.log[event]!);
    this.touched = { event, beside };
    if (beside) node.append(beside);
  }
}
