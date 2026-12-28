/**
 * What a visit needs from the page. A visit knows what is shown and what can be done; a face
 * decides how that looks. `main.ts` lists them all.
 */

import type { Report } from '../core/colony/report.ts';
import type { ColonyState } from '../core/colony/types.ts';
import type { Life } from './lives.ts';
import type { TimelineContent } from './timeline.ts';

export type Page = 'planet' | 'colony' | 'story';

/** Shares of the picture that the page covers, so that the eye looks at the middle of the rest. */
export interface Covered {
  left: number;
  bottom: number;
}

export interface Face {
  /** Whether somebody can do something to a colony here, and not only ask what if. */
  readonly canStepIn: boolean;
  /** Most pictures in a second, for a face that stays open for hours. */
  readonly picturesPerSecond?: number;
  /**
   * Seconds between two moments of a colony that lives by the real clock. In between, only the light
   * goes on. Without it, everything does.
   */
  readonly secondsPerMoment?: number;
  /** How far one planet has left, or the next one has come, after a share of the time for it. */
  slideShare?(passed: number, isLeaving: boolean): number;
  /**
   * Draws once behind a still picture what the browser would otherwise learn to draw while somebody watches.
   * Resolves when that is done.
   */
  rehearse?(picture: HTMLImageElement): Promise<void>;
  /** Another planet has been chosen. `words` is what the page says to somebody new there. */
  showPlanet(words: string): void;
  /** What follows from the values of the planet has changed. */
  showFacts(): void;
  /** All values of the planet and the colony have changed at once. */
  showControls(): void;
  showColonyControls(): void;
  /** Something can be done now that could not be done before, or the other way around. */
  showActions(): void;
  showHour(): void;
  showSummary(): void;
  showResident(): void;
  /** The answer to whoever pointed at something in the picture, or its end. */
  showAnswer(): void;
  /** The questions that can be asked on the shown day. */
  showQuestions(): void;
  /** Puts a colony on the line of years. */
  showYears(content: TimelineContent): void;
  /** Keeps only the years of a colony whose conditions have just been changed. */
  showEarlierYears(state: ColonyState): void;
  /** Tells the story of the whole colony. `earlier` is how the one before a change ended. */
  tell(earlier?: Report): void;
  /** Tells two futures, with `answer` once both have been seen. */
  tellBoth(answer: HTMLElement): void;
  tellLife(life: Life): void;
  /** The shown day has changed. */
  move(day: number): void;
  openPage(page: Page, fromTheTop?: boolean): void;
  /** Says that something went wrong. */
  fail(words: string): void;
  /** Measures what the page covers. Asked before each picture. */
  covered(): Covered;
  /** Puts what follows the eye in its place, once per frame. */
  follow(now: number): void;
  /** Draws what stands over the picture, after it was drawn. */
  drawOver(): void;
  /** Puts what stands beside a thing in its place, after every picture, or it would trail behind. */
  placeOver(now: number): void;
}
