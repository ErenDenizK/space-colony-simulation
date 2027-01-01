/**
 * What somebody has read already, so that nothing of it is told again by itself: which absence, which
 * word about the page, and which moment of a living colony.
 */

/** How much of an account is still new to whoever looks. */
export type StillNew = 'all' | 'note' | 'nothing';

/**
 * The account of an absence, and the word about the page below it. They come and go by themselves: a
 * network that is away for a moment is news, and the days before it are not.
 */
export class ReadAccount {
  /** The day of the visit that the absence began with, or null on a first visit. */
  private since: number | null | undefined = undefined;
  private note: string | null = null;

  stillNew(since: number | null, note: string | null): StillNew {
    if (since !== this.since) return 'all';
    return note === null || note === this.note ? 'nothing' : 'note';
  }

  read(since: number | null, note: string | null): void {
    this.since = since;
    this.note = note ?? this.note;
  }
}

/**
 * The moments of a living colony. What was there when somebody came is no news. Whatever comes while
 * they watch is, until they look at something else.
 */
export class ReadMoments {
  /** The day of the last moment that is no news any more, or null before anybody has looked. */
  private until: number | null = null;
  private latest = 0;

  /** `day` is that of the last moment told. Without one, nothing has happened yet. */
  isOld(day: number | undefined, isNow: boolean): boolean {
    if (!isNow) {
      if (this.until !== null) this.until = this.latest;
      return false;
    }
    this.latest = day ?? -1;
    this.until ??= this.latest;
    return this.latest <= this.until;
  }
}
