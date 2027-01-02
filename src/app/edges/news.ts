/**
 * The upper right corner: what has just happened. A told moment comes, leads to its place, and once
 * there was time to read it, it goes back into the sign from which the whole story opens. The story
 * grows out of the same glass, and the sign stays under the hand.
 *
 * Whoever comes back to a living colony first reads here what happened meanwhile, once the land has
 * been seen. It stays while they follow its lines, and goes when they close it or let years pass.
 */

import { sayUnsolved } from '../../core/colony/cause-words.ts';
import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import { accountOf, onlyNote } from '../account.ts';
import type { Beat } from '../beats.ts';
import { make } from '../dom.ts';
import type { Pane } from '../frost/pane.ts';
import { inNumbers, type Story } from '../story.ts';
import { isHere, known } from '../known.ts';
import type { Thing } from '../play/things.ts';
import { threeSince } from '../three-words.ts';
import type { Moment } from '../visit-words.ts';
import type { LastLamp, Stop } from '../last-lamp.ts';
import type { Lived, Said, Visit } from '../visit.ts';
import { isNow } from '../watching.ts';
import { Find } from './find.ts';
import { WayBack } from './last-lamp.ts';
import { Layers } from './layers.ts';
import { linkKey, offerLink } from './link-key.ts';
import { key, mark, show } from './parts.ts';
import { ReadAccount, ReadMoments, type StillNew } from './read-before.ts';
import { BAR, KEY, type Room, edge, isNarrow, newsRow } from './room.ts';
import { SecondLine } from './second-line.ts';
import { whileAway } from './while-away.ts';

/** Seconds that the land has for itself, once the eye has arrived, before the account comes. */
const LAND_FIRST = 2;

/** Where the lines lead to, and what the key under them does. */
export interface NewsWays {
  readonly goTo: (beat: Beat) => void;
  readonly goToMoment: (moment: Moment) => void;
  /** Chooses a thing and brings the eye there. */
  readonly goToThing: (thing: Thing) => void;
  /** Goes to the last lamp of a town that ended, or to a stop on the way back from it. */
  readonly goToLamp: (lamp: LastLamp) => void;
  readonly goToStop: (stop: Stop) => void;
  /** Shows the last days of a living colony once more. */
  readonly recall: () => void;
}

export class News {
  readonly pane: Pane;
  private readonly visit: Visit;
  private readonly room: Room;
  /** The note and the story share one piece of glass, so that one grows out of the other. */
  private readonly layers = new Layers('news', BAR, () => this.pane.measure(), BAR + KEY);
  private readonly storyKey: HTMLButtonElement;
  private readonly findKey: HTMLButtonElement;
  private readonly find: Find;
  /** Whether somebody looks for something. */
  private isFinding = false;
  private isHushed = false;
  private readonly page: HTMLElement;
  /** Stands below the story until the end, which offers the same with all that it tells. */
  private readonly linkKey = linkKey('link-to-here');
  /** How many came, were born, and died, once all of it is over. */
  private readonly numbers = make('div', { class: 'in-numbers' });
  private numbersOf: object | null = null;
  private readonly story: Story;
  private readonly ways: NewsWays;
  /** Whether the story lies open. */
  isStory = false;
  private note: HTMLElement | null = null;
  private shown = '';
  private told: readonly [beat: Beat | undefined, failure: string] = [undefined, ''];
  /** Whether what is told has been read, so that only the sign is left. */
  private isRead = false;
  /** At an end, what can be done next stays there, unless the story lies open. */
  private isEnd = false;
  /** What happened while the visitor was away, the greeting that it is made of, and how much of it. */
  /** Who was last, and the way back from there, for the colony that is shown. */
  private wayBack: WayBack | null = null;
  /** Counts them, so that the note is written anew for each. */
  private waysBack = 0;
  private readonly secondLine: SecondLine;
  /** Until which day the shown colony has been seen. */
  private seen: { readonly of: Lived | null; day: number } = { of: null, day: 0 };
  private account: {
    readonly node: HTMLElement;
    readonly greeting: object;
    readonly tells: StillNew;
  } | null = null;
  private readAccount = new ReadAccount();
  private readMoments = new ReadMoments();
  /** The living colony that all of this is about. */
  private living: Visit['shared'];
  /** Seconds for which the land has been seen. */
  private seenFor = 0;

  constructor(room: Room, visit: Visit, story: Story, ways: NewsWays) {
    this.visit = visit;
    this.living = visit.shared;
    this.room = room;
    this.ways = ways;
    this.story = story;
    this.secondLine = new SecondLine(visit, () => this.seen.day);
    story.besides = (event) => this.secondLine.of(event);
    this.page = make(
      'section',
      { class: 'story-page', attributes: { 'aria-label': 'The story' } },
      make('div', { class: 'scroll' }, story.node, this.numbers, this.linkKey),
    );
    this.storyKey = key({
      sign: 'story',
      name: 'The whole story',
      data: { open: 'story' },
      act: () => this.toggleStory(),
    });
    this.find = new Find(visit, {
      goToThing: (thing) => {
        this.closeFind(true);
        ways.goToThing(thing);
      },
      goToMoment: (beat) => {
        this.closeFind(true);
        ways.goTo(beat);
      },
    });
    this.findKey = key({
      sign: 'find',
      name: 'Find somebody or something',
      letter: '/',
      data: { open: 'find' },
      act: () => this.toggleFind(),
    });
    this.layers.node.append(make('div', { class: 'bar' }, this.findKey, this.storyKey));
    this.pane = room.page('piece');
    this.pane.node.setAttribute('role', 'group');
    this.pane.node.setAttribute('aria-label', 'News');
    this.pane.fill(this.layers.node);
  }

  settle(): void {
    if (this.pane.isOpen) this.pane.follow(this.place);
  }

  /** Lets time pass. Runs for every picture. */
  advance(seconds: number): void {
    this.layers.advance(seconds, this.pane.node);
    const { visit } = this;
    if (!visit.shared || this.seenFor >= LAND_FIRST) return;
    if (!visit.run || !visit.worldReady || visit.isTravelling || visit.view.slide !== 0) return;
    this.seenFor += seconds;
    if (this.seenFor >= LAND_FIRST) this.update(...this.told);
  }

  // -------------------------------------------------------------------------
  // What happened meanwhile

  /** Somebody has had what stands there before their eyes, so that it does not come back by itself. */
  private markRead(): void {
    const { shared } = this.visit;
    if (shared) this.readAccount.read(shared.since, shared.greeting.note ?? null);
  }

  private updateAccount(): void {
    const { visit, ways } = this;
    const { shared, run, playing, isRecalling, followed } = visit;
    // Years that pass are another story. The last days belong to this one.
    const isElsewhere = followed !== null || (playing && !isRecalling);
    if (playing && !isRecalling && this.account) this.markRead();
    // Nobody has read what did not stand there yet. It waits until the years rest.
    if (!shared || !run || isElsewhere || this.seenFor < LAND_FIRST) {
      this.account = null;
      return;
    }
    const { greeting, since } = shared;
    const note = greeting.note ?? null;
    const tells = this.readAccount.stillNew(since, note);
    if (tells === 'nothing') {
      this.account = null;
      return;
    }
    if (this.account?.greeting === greeting && this.account.tells === tells) return;
    const account =
      tells === 'note' ? onlyNote(note) : accountOf(greeting, run.state, run.report.chain);
    const hasChanged = account.outcome !== null && visit.lastDay > 0 && !visit.isOver;
    const three = tells === 'note' ? null : threeSince(run.state, since);
    const node = whileAway(
      account,
      {
        goTo: ways.goToMoment,
        recall: hasChanged ? ways.recall : null,
        close: () => this.closeAccount(),
      },
      three,
    );
    this.account = { node, greeting, tells };
  }

  /** Lets go of what happened meanwhile. Returns whether it was there. */
  closeAccount(): boolean {
    if (!this.account || this.isStory) return false;
    const isByKeyboard = this.account.node.contains(document.activeElement);
    this.markRead();
    this.update(...this.told);
    if (isByKeyboard) this.room.afterwards(() => this.storyKey.focus({ preventScroll: true }));
    return true;
  }

  private get place(): { left: number; top: number; x: number; y: number } {
    return { left: innerWidth - edge.right, top: isNarrow() ? newsRow() : edge.top, x: 1, y: 0 };
  }

  private toggleStory(): void {
    this.isRead = true;
    this.isFinding = false;
    this.isStory = !this.isStory;
    offerLink(this.linkKey);
    if (this.isStory) this.room.call(this);
    // Whoever came with the keyboard goes on inside, and comes back to the sign.
    const isByKeyboard = this.pane.node.contains(document.activeElement);
    // Inside, somebody may have found out what the note calls unknown.
    this.update(...this.told);
    if (!isByKeyboard) return;
    this.room.afterwards(() => {
      const first = this.page.querySelector<HTMLElement>('.report.open button, .lines button');
      (this.isStory && first ? first : this.storyKey).focus({ preventScroll: true });
    });
  }

  closeStory(): boolean {
    if (!this.isStory) return false;
    this.toggleStory();
    return true;
  }

  toggleFind(): void {
    if (this.isFinding) {
      this.closeFind();
      return;
    }
    if (!this.visit.run) return;
    this.isStory = false;
    this.isFinding = true;
    this.room.call(this);
    this.find.begin();
    this.draw();
    // Only within the click that has called it does a tablet bring its keyboard.
    this.find.focus();
    // Glass that is only on its way takes no letters yet.
    this.room.afterwards(() => this.isFinding && this.find.focus());
  }

  /**
   * Puts the search away. Returns whether it was there. Whoever has found something is done with its
   * key as well, and the next press of Space belongs to the years.
   */
  closeFind(hasFound = false): boolean {
    if (!this.isFinding) return false;
    const isInside = this.find.node.contains(document.activeElement);
    this.isFinding = false;
    this.draw();
    if (isInside && !hasFound) this.findKey.focus({ preventScroll: true });
    else if (isInside) (document.activeElement as HTMLElement).blur();
    return true;
  }

  /** Gives its room to something else. */
  close(): void {
    if (!this.closeFind()) this.closeStory();
  }

  /** Whether something lies open here that a narrow window has no room for beside another thing. */
  get isOpen(): boolean {
    return this.isStory || this.isFinding;
  }

  /** `beat` is what was told last. `failure` is said instead, where something went wrong. */
  update(beat: Beat | undefined, failure: string): void {
    const { visit, pane } = this;
    this.told = [beat, failure];
    if (visit.shared !== this.living) {
      // Nobody has read anything about a colony that has only just been founded or opened.
      this.living = visit.shared;
      this.readAccount = new ReadAccount();
      this.readMoments = new ReadMoments();
      this.seenFor = 0;
    }
    if (!visit.run) {
      this.secondLine.forget();
      this.wayBack = null;
      this.isStory = false;
      this.isFinding = false;
      this.shown = '';
      this.account = null;
      if (pane.isOpen) pane.vanish();
      return;
    }
    const wayBack = this.findWayBack();
    const isEnd = (visit.isOver && !visit.followed) || wayBack !== null;
    this.isEnd = isEnd;
    const shows =
      failure ||
      (wayBack && `the way back ${this.waysBack}`) ||
      `${beat?.day} ${beat?.text} ${beat?.future ?? ''} ${isEnd} ${this.story.verdict} ${JSON.stringify(this.ofKnown)}`;
    if (shows !== this.shown) {
      this.shown = shows;
      this.isRead = this.isStory;
      this.note = beat || failure ? this.write(beat, failure, isEnd) : null;
    }
    if (wayBack) this.story.doubts?.findOut();
    // It is told for as long as the years wait for whoever reads it. When they stand still, it stays.
    if (beat && visit.playing && !isEnd && !this.isRead) {
      const { telling, day } = visit;
      this.isRead = telling.secondsAt(day) > telling.afterReading(beat.day) + 1;
    }
    // Whoever looks at a living colony as it is now is not told what was new years ago.
    const isOld = visit.shared !== null && this.readMoments.isOld(beat?.day, isNow(visit.watching));
    if (isOld && beat && !failure && !isEnd) this.isRead = true;
    this.updateAccount();
    if (this.isFinding) this.find.write();
    this.draw();
    if (!pane.isOpen) pane.stand(this.place);
  }

  /** Folds the note into its sign, for as long as something else needs its room in a narrow window. */
  hush(isHushed: boolean): void {
    if (isHushed === this.isHushed) return;
    this.isHushed = isHushed;
    if (this.pane.isOpen) this.draw();
  }

  /** The way back, from the end of a town on and for as long as somebody walks along it. */
  private findWayBack(): WayBack | null {
    const { visit, story, secondLine, ways, seen } = this;
    const { run, day } = visit;
    if (seen.of === run) seen.day = Math.max(seen.day, day);
    else {
      // Nobody goes on living for a colony that is no longer shown.
      secondLine.forget();
      this.seen = { of: run, day };
    }
    const isAlone = !visit.other && !visit.followed && !visit.shared;
    if (!isAlone || (visit.playing && !visit.isOver)) {
      if (this.wayBack) this.wayBack.isWalked = false;
      return null;
    }
    if (visit.isOver && !this.wayBack?.isOf(run, story)) {
      this.wayBack = WayBack.of(visit, story, secondLine, ways);
      this.waysBack += 1;
    }
    const { wayBack } = this;
    return wayBack?.isOf(run, story) && (visit.isOver || wayBack.isWalked) ? wayBack : null;
  }

  private draw(): void {
    const { layers, storyKey, findKey, find, page, isStory, isFinding, account, told } = this;
    const isTold = this.isEnd || !this.isRead;
    const [, failure] = told;
    const words = account && !failure ? account.node : isTold ? this.note : null;
    const note = this.isHushed ? null : words;
    const { isOver, shared } = this.visit;
    show(this.linkKey, !isOver && !shared?.ownPlan);
    if (isStory) this.writeNumbers();
    layers.show(isStory ? page : isFinding ? find.node : note);
    mark(storyKey, 'aria-expanded', String(isStory));
    mark(findKey, 'aria-expanded', String(isFinding));
    this.pane.node.classList.toggle('telling', this.isOpen || note !== null);
    this.pane.measure();
  }

  private writeNumbers(): void {
    const { visit, numbers } = this;
    const { run, isOver, followed, other, shared } = visit;
    const isTold = run !== null && isOver && !followed && !other && !shared;
    show(numbers, isTold);
    if (!isTold || this.numbersOf === run.report) return;
    this.numbersOf = run.report;
    numbers.replaceChildren(
      make('h3', { text: 'In numbers' }),
      make(
        'dl',
        {},
        ...inNumbers(run.report).flatMap(([label, value]) => [
          make('dt', { text: label }),
          make('dd', { text: value }),
        ]),
      ),
    );
  }

  /** What is known about why a colony ended, or null where nobody can find out. */
  private get verdict(): string | null {
    const { other, run, shared } = this.visit;
    if (other || shared || !run || run.report.outcome === 'alive') return null;
    return this.story.verdict ?? sayUnsolved(run.report);
  }

  /** What the story answers at the end. */
  private get storyWords(): string {
    const { other, run } = this.visit;
    if (other) return 'What came of it';
    if (run?.report.outcome === 'alive') return 'The story';
    return this.verdict === null || this.story.verdict ? 'Why' : 'Find out';
  }

  /**
   * What became of the one whom the visitor got to know, for as long as the years stand still. In a
   * living colony, the account of the time between two visits tells of them.
   */
  private get ofKnown(): Said | null {
    const { run, playing, shared, followed, summary } = this.visit;
    return !run || playing || shared || followed || !known(run.state) ? null : summary;
  }

  private writeKnown(): HTMLElement | null {
    const { ofKnown, visit } = this;
    const person = visit.run && known(visit.run.state)?.id;
    if (!ofKnown || person == null) return null;
    const who = visit.run!.state.people[person]!;
    const node = make('button', {
      class: 'moment known',
      attributes: { type: 'button', 'data-tip': 'Go to them', 'data-do': 'known' },
      on: {
        click: () => {
          const { day } = visit;
          // Whoever has died is at their stone, and no longer at home.
          const isDead = who.end?.kind === 'died' && !isHere(who, day);
          this.ways.goToThing({ kind: isDead ? 'stone' : 'person', person });
        },
      },
    });
    const said = typeof ofKnown === 'string' ? ofKnown : ofKnown.map(({ text }) => text).join(' ');
    // Whoever has forgotten them reads who they are, unless the line says it itself.
    if (!said.includes('first ship'))
      node.append(make('span', { class: 'when', text: `${who.name}, from the first ship.` }), ' ');
    if (typeof ofKnown === 'string') node.append(ofKnown);
    else
      node.append(
        ...ofKnown.map(({ future, text }) =>
          make('span', { class: 'in-future' }, make('span', { class: 'when', text: future }), text),
        ),
      );
    return node;
  }

  private write(beat: Beat | undefined, failure: string, isEnd: boolean): HTMLElement {
    const { visit } = this;
    if (failure || !beat) return make('p', { class: 'moment', text: failure });
    const year = `Year ${Math.floor(beat.day / DAYS_PER_YEAR)}${beat.future ? `, ${beat.future}` : ''}`;
    const told = make('button', {
      class: 'moment',
      attributes: { type: 'button', 'data-tip': 'Go there' },
      on: { click: () => this.ways.goTo(beat) },
    });
    told.append(make('span', { class: 'when', text: year }), ' ', beat.text);
    const ofKnown = this.writeKnown();
    if (!isEnd) return make('div', { class: 'note' }, this.withSecondLine(told, beat), ofKnown);
    const wayBack = this.findWayBack();
    const offer = (name: 'other luck' | 'new planet', words: string): HTMLElement | null => {
      // The living colony is the same for everybody, and no other one takes its place.
      const one = visit.shared ? null : visit.offers.find((each) => each.name === name);
      return one ? key({ words, act: () => one.act() }) : null;
    };
    return make(
      'div',
      { class: 'ended' },
      wayBack ? wayBack.node : told,
      !wayBack && this.verdict !== null && make('p', { class: 'unsolved', text: this.verdict }),
      !wayBack && ofKnown,
      make(
        'div',
        { class: 'deeds' },
        key({
          words: wayBack ? 'The story' : this.storyWords,
          name: 'How it came to this',
          act: () => this.toggleStory(),
        }),
        offer('other luck', 'Other luck'),
        offer('new planet', 'New planet'),
      ),
    );
  }

  /** A moment that somebody could take out of the past, with the key that does so below it. */
  private withSecondLine(told: HTMLElement, { event, future }: Beat): HTMLElement {
    const { visit, secondLine } = this;
    const happened = event === null || future ? undefined : visit.run?.state.log[event];
    const undoing = secondLine.undoingOf(happened);
    // Of what has just happened, nobody can see yet what it has changed.
    const isFresh = !happened || this.seen.day < happened.day + DAYS_PER_YEAR;
    if (!undoing || isFresh) return told;
    const ask = key({
      class: 'ask-without',
      sign: 'compare',
      words: undoing.label,
      name: 'How it would have been',
      act: () => {
        visit.stopYears();
        const lines = secondLine.of(happened);
        if (!lines) return;
        const isByKeyboard = document.activeElement === ask;
        ask.replaceWith(lines);
        lines.tabIndex = -1;
        if (isByKeyboard) lines.focus({ preventScroll: true });
      },
    });
    return make('div', { class: 'told-moment' }, told, ask);
  }
}
