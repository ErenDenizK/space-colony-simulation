/**
 * How somebody tells of a few people without confusing them: a whole name the first time, then the
 * first one, and "she" only where that can be nobody else. What has been said is said once.
 */

import { wordFor } from '../core/colony/ties.ts';
import type { ColonyState, Person } from '../core/colony/types.ts';
import { capital, first, she, whom } from './three-phrases.ts';

/** A piece of a sentence. One of the three people leads to where they are now. */
export type Part = string | { readonly person: number; readonly name: string };

/** Marks a name in a text until it is cut into parts. No name holds these signs. */
const [OPEN, MIDDLE, CLOSE] = ['\u0001', '\u0002', '\u0003'];

export class Voice {
  /** Everybody who has been named, in this order. */
  readonly named = new Set<number>();
  /** Everybody whom a reader may know, also those who have died or left since. */
  familiar: ReadonlySet<number> = new Set();
  /** In a few words, who somebody is, or null. Asked for once, with the first name. */
  whoIs: (id: number) => string | null = () => null;
  private readonly state: ColonyState;
  private readonly leadsTo: ReadonlySet<number>;
  private readonly told = new Set<string>();
  private readonly explained = new Set<number>();
  /** Whom "she" would be understood as, and who else has been named since. */
  private subject: number | null = null;
  private readonly others = new Set<number>();
  private readonly paragraphs: string[][] = [[]];

  constructor(state: ColonyState, leadsTo: ReadonlySet<number>) {
    this.state = state;
    this.leadsTo = leadsTo;
  }

  private person(id: number): Person {
    return this.state.people[id]!;
  }

  // What has been told

  /** Notes that something is told now. Returns whether it is new. */
  tell(key: string): boolean {
    if (this.told.has(key)) return false;
    this.told.add(key);
    return true;
  }

  has(key: string): boolean {
    return this.told.has(key);
  }

  // Names

  /** The whole name the first time, and then the first one, unless two people have it. */
  name(id: number): string {
    const said = this.named.has(id) ? this.short(id) : this.person(id).name;
    this.named.add(id);
    if (id !== this.subject) this.others.add(id);
    return this.leadsTo.has(id) ? `${OPEN}${id}${MIDDLE}${said}${CLOSE}` : said;
  }

  /** The name, and the first time also who that is. */
  known(id: number): string {
    const isNew = !this.named.has(id) && !this.explained.has(id);
    // What is said of somebody may look at who has been named before them.
    const who = isNew ? this.whoIs(id) : null;
    const name = this.name(id);
    this.explained.add(id);
    return who ? `${name}, ${who},` : name;
  }

  /** From now on, nobody has to say who that is, because the sentence does. */
  explain(...ids: readonly number[]): this {
    for (const id of ids) this.explained.add(id);
    return this;
  }

  private isClear(id: number): boolean {
    const { female } = this.person(id);
    return (
      this.subject === id && [...this.others].every((other) => this.person(other).female !== female)
    );
  }

  /** Begins a sentence about somebody: "She" where that is clear, and else the name. */
  begin(id: number): string {
    if (this.isClear(id)) return capital(she(this.person(id)));
    this.subject = id;
    this.others.clear();
    return this.known(id);
  }

  /** Somebody who a sentence is about, in the middle of it: "she", or the name. */
  middle(id: number): string {
    return this.isClear(id) ? she(this.person(id)) : this.known(id);
  }

  /** Somebody to whom something is done: "her", or the name. */
  object(id: number): string {
    return this.isClear(id) ? whom(this.person(id)) : this.known(id);
  }

  /** The next sentence begins with a name, whoever the last one was about. */
  pause(): void {
    this.subject = null;
    this.others.clear();
  }

  /** The first name of somebody who has been named, or the whole one where two have the same. */
  short(id: number): string {
    const person = this.person(id);
    const isClear = [...this.named].every(
      (other) => other === id || first(this.person(other)) !== first(person),
    );
    return isClear ? first(person) : person.name;
  }

  /** Whether somebody else of this first name has been named, or is one whom a reader may know. */
  isAmbiguous(name: string, id: number): boolean {
    return [...this.named, ...this.familiar].some(
      (other) => other !== id && first(this.person(other)) === name,
    );
  }

  /** What somebody is to one who has been named: "Naomi’s mother", or null. */
  kinOfNamed(id: number): string | null {
    for (const other of this.named) {
      if (other === id || !this.familiar.has(other)) continue;
      const word = wordFor(this.person(other), this.person(id));
      if (word && word !== 'friend') return `${this.short(other)}’s ${word}`;
    }
    return null;
  }

  // Sentences

  get words(): number {
    return this.paragraphs.flat().join(' ').split(/\s+/).filter(Boolean).length;
  }

  say(...sentences: readonly (string | null | false)[]): void {
    for (const one of sentences) {
      if (!one) continue;
      const text = one
        .replace(/,([,.:])/g, '$1')
        .replace(/ +/g, ' ')
        .replace(/ \./g, '.');
      this.paragraphs.at(-1)!.push(text.startsWith(OPEN) ? text : capital(text));
    }
  }

  paragraph(): void {
    if (this.paragraphs.at(-1)!.length > 0) this.paragraphs.push([]);
  }

  parts(): Part[][] {
    return this.paragraphs.filter((one) => one.length > 0).map((one) => cut(one.join(' ')));
  }
}

/** Cuts a text into words and names that lead to somebody. */
function cut(text: string): Part[] {
  return text
    .split(OPEN)
    .flatMap((piece, i): Part[] => {
      if (i === 0) return [piece];
      const [id = '', rest = ''] = piece.split(MIDDLE);
      const [name = '', after = ''] = rest.split(CLOSE);
      return [{ person: Number(id), name }, after];
    })
    .filter((part) => part !== '');
}
