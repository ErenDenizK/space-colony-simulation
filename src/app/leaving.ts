/**
 * Finds out whether the last visit ended by itself. When a tablet runs out of memory, it ends the
 * page and loads it again without a word, and the same page would end in the same way again. So the
 * page notes that somebody is inside, and takes the note back when they leave.
 */

const NOTE = 'inside';
/** Milliseconds between two notes, and after which nobody else can still be writing them. */
const BEAT = 5000;
const SILENT = 3 * BEAT;

export interface Notes {
  getItem(name: string): string | null;
  setItem(name: string, text: string): void;
  removeItem(name: string): void;
}

/**
 * Whether the last visit had no end. `own` is what this tab keeps when the page loads anew, and
 * `shared` what all tabs of this browser do. There, a young note may belong to a page beside this one.
 */
export function endedByItself(own: Notes, shared: Notes, now: number): boolean {
  if (own.getItem(NOTE) !== null) return true;
  const noted = shared.getItem(NOTE);
  return noted !== null && now - Number(noted) > SILENT;
}

/** Looks at the note of the last visit and keeps one of this visit. Returns whether that one broke off. */
export function noteVisit(): boolean {
  try {
    const { sessionStorage: own, localStorage: shared } = window;
    const hasEnded = endedByItself(own, shared, Date.now());
    const write = (): void => {
      if (document.hidden) return;
      own.setItem(NOTE, 'yes');
      shared.setItem(NOTE, String(Date.now()));
    };
    // A page that nobody looks at may be ended at any time, and that says nothing about it.
    const leave = (): void => {
      own.removeItem(NOTE);
      shared.removeItem(NOTE);
    };
    leave();
    write();
    setInterval(write, BEAT);
    addEventListener('pagehide', leave);
    addEventListener('pageshow', write);
    document.addEventListener('visibilitychange', () => (document.hidden ? leave() : write()));
    return hasEnded;
  } catch {
    // Without a place to write, every visit is the first one.
    return false;
  }
}
