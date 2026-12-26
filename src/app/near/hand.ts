/**
 * What the hand of the visitor does over the world. It names a thing before anybody clicks on it,
 * it tells a click on the land from a pull, and it carries the tool that has been picked up. So
 * nobody has to be told that everything here can be touched.
 */

import type { Pointer } from '../../view/asking.ts';
import { typeOf } from '../../core/colony/colony.ts';
import { make } from '../dom.ts';
import { icon } from '../frost/icons.ts';
import { DEED_TOOLS, type DeedName } from '../play/tools.ts';
import { isSame, thingOf, type Thing } from '../play/things.ts';
import type { Visit } from '../visit.ts';
import { iconOf } from './subjects.ts';

/** Way that a click may tremble, in pixels. As in `hands.ts`. */
const TREMBLE = 6;
/** Pause between two looks at what lies under the mouse, in milliseconds. */
const PAUSE = 60;

export interface HandActs {
  /** Somebody is about to click. */
  readonly press: () => void;
  /** Somebody has clicked on the picture, wherever that was. */
  readonly click: (x: number, y: number) => void;
  /** Another thing lies under the pointer, or none. */
  readonly over: () => void;
  readonly putBack: () => void;
}

/** A short name for a thing, for the moment before it is chosen. */
export function nameOf(visit: Visit, thing: Thing, future: number): string {
  const state = future === 1 ? visit.other?.state : visit.run?.state;
  if (!state) return '';
  if (thing.kind === 'sky') return 'The sky';
  if (thing.kind !== 'structure') return state.people[thing.person]?.name ?? '';
  const structure = state.structures[thing.structure];
  return structure ? `${typeOf(structure).label} ${structure.number}` : '';
}

export class Hand {
  /** What lies under the pointer now. */
  thing: Thing | null = null;
  future = 0;
  private readonly visit: Visit;
  private readonly acts: HandActs;
  /** A name beside the pointer. It also names the keys of the page. */
  private readonly whisper = make('div', {
    class: 'glass whisper',
    attributes: { role: 'tooltip' },
  });
  private readonly held: HTMLButtonElement;
  private readonly heldWord = make('span');
  private tool: DeedName | null = null;
  /** Where the pointer is, in pixels of the window. */
  at = { x: innerWidth / 2, y: innerHeight / 2 };
  private lastLook = -Infinity;
  private from: { x: number; y: number } | null = null;

  constructor(visit: Visit, acts: HandActs) {
    this.visit = visit;
    this.acts = acts;
    this.held = make(
      'button',
      {
        class: 'glass held',
        attributes: { type: 'button', 'aria-label': 'Put the tool back' },
        on: { click: acts.putBack },
      },
      this.heldWord,
    );
    document.body.append(this.whisper, this.held);
    const { canvas } = visit;
    canvas.tabIndex = 0;
    canvas.dataset['tip'] = 'What can be done here';
    canvas.dataset['letter'] = 'Enter';
    canvas.addEventListener('pointerdown', (event) => {
      this.from = { x: event.clientX, y: event.clientY };
      acts.press();
    });
    canvas.addEventListener('pointerup', (event) => {
      const { from } = this;
      this.from = null;
      const { clientX: x, clientY: y } = event;
      if (!from || Math.hypot(x - from.x, y - from.y) >= TREMBLE) return;
      acts.click(x, y);
      this.look(event);
    });
    canvas.addEventListener('pointercancel', () => (this.from = null));
    canvas.addEventListener('pointerleave', () => this.point(null, 0));
    addEventListener('pointermove', (event) => {
      this.at = { x: event.clientX, y: event.clientY };
      this.carry(event.pointerType);
      if (event.target !== canvas || event.pointerType !== 'mouse') return;
      if (event.timeStamp - this.lastLook < PAUSE) return;
      this.lastLook = event.timeStamp;
      this.look(event);
    });
    this.nameKeys();
  }

  private look(event: PointerEvent): void {
    const { visit } = this;
    if (!visit.run || !visit.worldReady || event.buttons > 0) return this.point(null, 0);
    const pointer: Pointer = {
      ...{ x: event.clientX, y: event.clientY, width: innerWidth, height: innerHeight },
      isFinger: event.pointerType === 'touch',
    };
    const found = visit.meantBy(pointer, false);
    this.point(found && thingOf(found.asked), found?.future ?? 0);
  }

  private point(thing: Thing | null, future: number): void {
    if (isSame(thing, this.thing) && future === this.future) return;
    this.thing = thing;
    this.future = future;
    this.acts.over();
  }

  /** Writes a name at a place of the window, or takes it away. */
  whisperAt(words: string, letter: string, x: number, y: number, isBelow = false): void {
    const { whisper } = this;
    const isOn = words !== '';
    whisper.classList.toggle('on', isOn);
    if (!isOn) return;
    if (whisper.dataset['says'] !== words + letter) {
      whisper.dataset['says'] = words + letter;
      whisper.replaceChildren(words, ...(letter ? [make('kbd', { text: letter })] : []));
    }
    const { offsetWidth: width, offsetHeight: height } = whisper;
    const left = Math.max(8, Math.min(innerWidth - width - 8, x - width / 2));
    const top = isBelow ? y + 8 : Math.max(8, y - height - 8);
    whisper.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  /** Each key of the page says its name and its letter when the pointer rests on it. */
  private nameKeys(): void {
    const show = (target: EventTarget | null): void => {
      const key = target instanceof Element ? target.closest<HTMLElement>('[data-tip]') : null;
      if (!key) return this.whisperAt('', '', 0, 0);
      const { left, right, bottom } = key.getBoundingClientRect();
      const { tip = '', letter = '' } = key.dataset;
      // The picture says in its middle what the keyboard can do there.
      if (key === this.visit.canvas)
        return this.whisperAt(tip, letter, innerWidth / 2, innerHeight * 0.6);
      this.whisperAt(tip, letter, (left + right) / 2, bottom, true);
    };
    addEventListener('pointerover', (event) => {
      if (event.pointerType === 'mouse' && event.target !== this.visit.canvas) show(event.target);
    });
    addEventListener('focusin', ({ target }) => {
      if (target instanceof Element && target.matches(':focus-visible')) show(target);
    });
    addEventListener('focusout', () => this.whisperAt('', '', 0, 0));
  }

  /** Shows the tool that has been picked up, right at the pointer. */
  hold(tool: DeedName | null, target: string): void {
    const { held, heldWord, visit } = this;
    visit.canvas.classList.toggle('holding', tool !== null);
    visit.canvas.classList.toggle('aims', tool !== null && target !== '');
    if (tool !== this.tool) {
      this.tool = tool;
      held.classList.toggle('on', tool !== null);
      held.tabIndex = tool ? 0 : -1;
      if (tool) {
        held.querySelector('svg')?.remove();
        held.prepend(icon(iconOf(tool), 16));
        this.carry('mouse');
      }
    }
    if (!tool) return;
    const { words } = DEED_TOOLS.find(({ name }) => name === tool)!;
    const says = target ? `${words} ${target}` : words;
    if (heldWord.textContent !== says) heldWord.textContent = says;
  }

  private carry(pointerType: string): void {
    // Where there is no pointer to carry it, it waits at the lower edge.
    this.held.classList.toggle('waits', pointerType !== 'mouse');
    if (!this.tool || pointerType !== 'mouse') return;
    const { x, y } = this.at;
    this.held.style.transform = `translate(${Math.round(x + 14)}px, ${Math.round(y + 14)}px)`;
  }
}
