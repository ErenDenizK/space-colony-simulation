/**
 * The first half minute after a landing. The eye goes from space to the window of one person,
 * stays for as long as it takes to read who that is, and moves away to the hill while the years
 * begin. It happens once on each planet, and whoever takes the picture into their own hands ends it.
 */

/** Seconds at the window. The name has been in view since the last part of the way down. */
const AT_THE_WINDOW_SECONDS = 3;

/** What speaks against an opening, as the page knows it when a colony has landed. */
export interface Arrival {
  /** The planet, by its name in the address. */
  world: string;
  /** Whether the address asks for a moment, a life, or a question of its own. */
  asked: boolean;
  /** Whether the visitor wishes for less movement. */
  calm: boolean;
}

/** Keeps in mind on which planets somebody has been met, and how long the eye stays with them. */
export class Opening {
  private readonly met = new Set<string>();
  /** Seconds that are left at the window, or null while there is no opening. */
  private left: number | null = null;

  get isOn(): boolean {
    return this.left !== null;
  }

  /**
   * Whether the page may choose the first day by its sky, within the first days of a colony: on the first
   * visit to a planet, unless the address asks for something. Ask before `begin`, which ends the first visit.
   */
  choosesDay({ world, asked }: Pick<Arrival, 'world' | 'asked'>): boolean {
    return !this.met.has(world) && !asked;
  }

  /** Begins, unless this is a further colony on the same planet or somebody came for more. */
  begin({ world, asked, calm }: Arrival): boolean {
    const isFirst = !this.met.has(world);
    this.met.add(world);
    this.left = isFirst && !asked && !calm ? AT_THE_WINDOW_SECONDS : null;
    return this.isOn;
  }

  /** Lets time pass at the window. Returns true at the moment when the eye should move away. */
  stay(seconds: number): boolean {
    if (this.left === null) return false;
    this.left -= seconds;
    if (this.left > 0) return false;
    this.left = null;
    return true;
  }

  /** Ends it at once. Returns whether there was one. */
  end(): boolean {
    const { isOn } = this;
    this.left = null;
    return isOn;
  }
}
