import type { PartBin } from '../../kit/shapes';
import type { AirlockForm } from './form';

export interface Traits {
  wear: number;
  dust: number;
  isLit: boolean;
  /** 0 is shut, 1 is as far as the leaf goes. */
  open: number;
  /** Small differences between two airlocks: a number for noise, how things hang. */
  seed: number;
  sway: number;
}

/** What every part of the airlock may know. */
export interface Airlock {
  parts: PartBin;
  form: AirlockForm;
  traits: Traits;
}
