/**
 * One yes or no of the world on a line of its own. Its words stand in the same place as those of
 * the lines that can be pulled, so whoever rests on it reads what it does, or why it cannot be had.
 */

import { make } from '../dom.ts';
import type { IsFixed, Value } from './dial.ts';
import { mark } from './parts.ts';

/** What a yes or no shows and changes. All of it is asked anew whenever the world has changed. */
export interface Answer extends Pick<Value, 'label' | 'effect' | 'idle' | 'source'> {
  readonly now: () => boolean;
  /** What it was before anybody changed it. */
  readonly first: () => boolean;
  readonly change: (value: boolean) => void;
}

export class Choice {
  readonly node: HTMLElement;
  readonly value: Answer;
  private readonly input: HTMLInputElement;
  private readonly isFixed: IsFixed;

  constructor(value: Answer, isFixed: IsFixed = () => false) {
    this.value = value;
    this.isFixed = isFixed;
    this.input = make('input', {
      attributes: { type: 'checkbox' },
      on: {
        change: () => {
          if (!isFixed()) value.change(this.input.checked);
          this.write();
        },
      },
    });
    this.node = make(
      'label',
      { class: 'dial-choice' },
      make('span', { text: value.label }),
      this.input,
    );
    this.write();
  }

  /** Whether somebody has changed it. */
  get isChanged(): boolean {
    return this.value.now() !== this.value.first();
  }

  /** Shows what holds now. Another line may just have changed it, so it is asked at any moment. */
  write(): void {
    const { input, node, value } = this;
    const isIdle = value.idle() !== null;
    const isChecked = value.now();
    if (input.checked !== isChecked) input.checked = isChecked;
    if (input.disabled !== isIdle) input.disabled = isIdle;
    const isFixed = this.isFixed();
    mark(input, 'aria-readonly', String(isFixed));
    node.classList.toggle('fixed', isFixed);
    node.classList.toggle('idle', isIdle);
  }
}
