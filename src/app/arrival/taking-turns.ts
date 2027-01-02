/** Lets two things that go on at once tell of themselves in the one line under the still picture. */

/**
 * Milliseconds after which whoever counts has been silent for so long that the other one may speak.
 * The card still works on its next programs then, and until they are done there is nothing to count. A
 * slow card takes one to two seconds for a single draw, and with less patience both would flicker.
 */
export const SILENT = 2500;

/**
 * What is counted moves more often than the steps of the page, and two that write one line would
 * only hide each other. So the count has the line while it goes on. Once it stands still, the
 * steps have the line again, from wherever they have come to meanwhile.
 */
export class TakingTurns {
  private readonly say: (words: string) => void;
  /** What the page does, also while the line does not say so. */
  private doing: string;
  private counts = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(doing: string, say: (words: string) => void) {
    this.doing = doing;
    this.say = say;
  }

  /** The page does something now. */
  step(words: string): void {
    this.doing = words;
    if (!this.counts) this.say(words);
  }

  /**
   * Something has been counted, and has the line. `isLast` is for a count that nothing goes on
   * beside: it keeps the line, however long its next part takes.
   */
  count(isLast: boolean): void {
    clearTimeout(this.timer);
    this.counts = true;
    if (!isLast) this.timer = setTimeout(() => this.pause(), SILENT);
  }

  /** Nothing can be counted for now. */
  pause(): void {
    clearTimeout(this.timer);
    if (!this.counts) return;
    this.counts = false;
    this.say(this.doing);
  }

  /** Nobody waits for any of it any more. */
  stop(): void {
    clearTimeout(this.timer);
    this.counts = false;
  }
}
