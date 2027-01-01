/**
 * What every playable face shares. It turns the many small calls of a visit into two: `update`,
 * when something to read or to do has changed, and `place`, once for every picture, for whatever
 * stands beside a thing in the world. How any of it looks is up to the face.
 */

import '@fontsource-variable/atkinson-hyperlegible-next';
import type { Report } from '../../core/colony/report.ts';
import { DAYS_PER_YEAR, type ColonyState } from '../../core/colony/types.ts';
import { defaultColony } from '../../core/experiment.ts';
import { checkPlanet, type PlanetIssue } from '../../core/planet/check.ts';
import type { Pointer } from '../../view/asking.ts';
import type { Beat } from '../beats.ts';
import { colonyControls, planetControls } from '../controls.ts';
import { make } from '../dom.ts';
import type { Covered, Face } from '../face.ts';
import { factRows } from '../facts.ts';
import { takeHands } from '../hands.ts';
import { whatRemains, type Life } from '../lives.ts';
import { Over } from '../over.ts';
import { Story, inNumbers } from '../story.ts';
import { peopleInWords, type TimelineContent } from '../timeline.ts';
import { colonyToday } from '../today.ts';
import type { Moment } from '../visit-words.ts';
import type { Visit } from '../visit.ts';
import { measuresOn, type Measure } from './measures.ts';
import { Play } from './play.ts';

/** How many times faster the years can pass. */
export const SPEEDS = [1, 3, 9] as const;

export abstract class PlayFace implements Face {
  readonly canStepIn = true;
  protected readonly visit: Visit;
  readonly play: Play;
  /** The border between two futures, and what is written over the way out. */
  protected readonly over: Over;

  // Ready parts with everything wired. A face only gives them a place and a look.

  /** The whole story: every told moment, everything that happened, the report, and lives. */
  protected readonly story: Story;
  /** What follows from the values of the world, its warnings, and every value that can change. */
  protected readonly worldFacts = make('dl', { class: 'facts' });
  protected readonly worldWarnings = make('div', { class: 'warnings' });
  protected readonly worldControls = make('div', { class: 'world-controls' });
  protected readonly crewControls = make('div', { class: 'crew-controls' });

  /** What the page says as long as nobody lives here, or when something went wrong. */
  protected greeting = '';
  /** What stands on the line of years: the colony, its told moments, and another future. */
  protected years: TimelineContent | null = null;
  /** The answer to a question, once two futures have been compared. */
  protected comparison: HTMLElement | null = null;
  private isStale = true;

  protected constructor(visit: Visit) {
    this.visit = visit;
    this.play = new Play(visit, () => this.touch());
    this.over = new Over(visit);
    this.story = new Story(
      (target) => visit.jumpTo(target),
      visit.shared ? null : (question) => void visit.ask(question),
      (life) => visit.follow(life),
      visit.shared ? null : visit.doubt,
    );
    document.body.append(this.over.border, this.over.chart.node);
    takeHands(visit, {
      isOver: (pointer: Pointer) => this.play.isOver(pointer),
      pick: (pointer: Pointer) => this.play.pick(pointer),
    });
  }

  /** Writes everything anew that can be read or done. Runs at most once for a picture. */
  protected abstract update(): void;

  /**
   * Puts whatever stands beside something in the world in its place, and lets the panes move on.
   * Runs after every picture, so that nothing trails behind the eye.
   */
  protected abstract place(now: number): void;

  /** Makes sure that `update` runs before the next picture. */
  protected touch(): void {
    this.isStale = true;
  }

  /** The land belongs to the whole window. A face may say that a part of it is covered. */
  covered(): Covered {
    return { left: 0, bottom: 0 };
  }

  follow(): void {
    if (!this.isStale) return;
    this.isStale = false;
    this.over.showActions();
    this.update();
  }

  placeOver(now: number): void {
    this.place(now);
  }

  drawOver(): void {
    const edge = innerWidth > 760 ? 28 : 20;
    const room = { left: edge, right: innerWidth - edge, top: 90, bottom: innerHeight - 110 };
    this.over.draw(room, '0px');
  }

  // -------------------------------------------------------------------------
  // What a face can read

  protected get year(): number {
    return Math.floor(this.visit.day / DAYS_PER_YEAR);
  }

  /** How many live here, in words, in each of the futures that are shown. */
  protected get people(): string[] {
    const { run, other, day } = this.visit;
    if (!run) return [];
    const words = [peopleInWords(run.state, day)];
    if (other && day > other.question.day) words.push(peopleInWords(other.state, day));
    return words;
  }

  /** Everything that is measured on the shown day and at its hour, in one of the futures. */
  protected measures(future = 0): Measure[] {
    const { run, other, day, clock, facts } = this.visit;
    const state = future === 1 ? other?.state : run?.state;
    return state ? measuresOn(state, facts, day, clock) : [];
  }

  /** The numbers of the town on the shown day, and at the end those of its whole life. */
  protected get numbers(): [label: string, value: string, other: string | null][] {
    const { run, other, day, lastDay } = this.visit;
    if (!run) return [];
    const read = (one: { state: ColonyState; report: Report }): [string, string][] => [
      ...colonyToday(one.state, day),
      ...(day >= lastDay - 1 ? inNumbers(one.report) : []),
    ];
    const now = new Map(other && day > other.question.day ? read(other) : []);
    return read(run).map(([label, value]) => {
      const then = now.get(label);
      return [label, value, then === undefined || then === value ? null : then];
    });
  }

  /** What has been told up to the shown day, the latest first. */
  protected get news(): Beat[] {
    const { visit } = this;
    if (!visit.run) return [];
    return visit.telling.beats.filter(({ day }) => day <= visit.day).reverse();
  }

  /** Goes to where and when something happened. */
  protected goToNews(beat: Pick<Beat, 'day' | 'event'>): void {
    const { visit, play } = this;
    visit.jumpTo(beat.day);
    const event = beat.event === null ? undefined : visit.run?.state.log[beat.event];
    const [structure] = event?.structures ?? [];
    if (structure !== undefined) play.choose({ kind: 'structure', structure });
  }

  /** Goes to the moment that a line of the greeting tells of, and to whomever it is about. */
  protected goToMoment(moment: Moment): void {
    if (moment.person === null) {
      this.goToNews(moment);
      return;
    }
    this.visit.jumpTo(moment.day);
    this.play.choose({ kind: 'person', person: moment.person });
  }

  protected get issues(): PlanetIssue[] {
    const { planet, facts } = this.visit;
    return checkPlanet(planet.parameters, facts, planet.companions);
  }

  // -------------------------------------------------------------------------
  // What the visit tells

  showPlanet(words: string): void {
    this.greeting = words;
    this.years = null;
    this.comparison = null;
    this.play.letGo();
    this.showFacts();
    this.showControls();
    this.touch();
  }

  showFacts(): void {
    const { planet, facts } = this.visit;
    this.worldFacts.replaceChildren(
      ...factRows(planet.parameters, facts).map(([label, value]) =>
        make('div', {}, make('dt', { text: label }), make('dd', { text: value })),
      ),
    );
    this.worldWarnings.replaceChildren(
      ...this.issues.map(({ severity, message }) => make('p', { class: severity, text: message })),
    );
    this.touch();
  }

  showControls(): void {
    const { visit } = this;
    this.worldControls.replaceChildren(
      planetControls(visit.planet, visit.base, (parameters, resting) =>
        visit.changeParameters(parameters, resting),
      ),
    );
    this.showColonyControls();
  }

  showColonyControls(): void {
    const { visit } = this;
    const { colony, base, seed } = visit;
    this.crewControls.replaceChildren(
      colonyControls(colony, defaultColony(base, seed), seed, (next, luck) =>
        visit.changeColony(next, luck),
      ),
    );
    this.touch();
  }

  showYears(content: TimelineContent): void {
    this.years = content;
    this.touch();
  }

  /** The years of a colony whose conditions have changed. Nobody lives in the new world yet. */
  showEarlierYears(): void {
    this.years = null;
    this.play.letGo();
    this.touch();
  }

  tell(earlier?: Report): void {
    const { state, report, telling } = this.visit.run!;
    this.comparison = null;
    if (this.visit.shared) this.story.showSoFar(state, telling.beats);
    else this.story.show(state, report, telling.beats, earlier);
    this.touch();
  }

  tellBoth(answer: HTMLElement): void {
    const { run, other, overDay } = this.visit;
    this.comparison = answer;
    this.story.showInstead(run!.state, overDay, other!.telling.beats, answer);
    this.touch();
  }

  tellLife(life: Life): void {
    const { visit } = this;
    const { state } = visit.run!;
    const inner = make(
      'div',
      {},
      make('h2', { text: life.name }),
      make('p', { text: whatRemains(state, state.people[life.person]!) }),
    );
    this.story.showInstead(state, visit.lastDay, life.moments, inner);
    this.play.choose({ kind: 'person', person: life.person });
    this.touch();
  }

  move(day: number): void {
    this.story.move(day);
    this.play.refresh();
  }

  fail(words: string): void {
    this.greeting = words;
    this.touch();
  }

  openPage(): void {
    this.touch();
  }

  showActions(): void {
    this.touch();
  }

  showHour(): void {
    this.touch();
  }

  showSummary(): void {
    this.touch();
  }

  showResident(): void {
    this.touch();
  }

  showAnswer(): void {
    this.touch();
  }

  showQuestions(): void {
    this.touch();
  }
}
