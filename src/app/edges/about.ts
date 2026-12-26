/**
 * What there is to say about the chosen thing, beside the thing. The pane is born from it, stays
 * with it while the eye moves, finds another side near an edge, and never lies on it.
 */

import type { Question } from '../../core/colony/questions.ts';
import { clamp } from '../../core/math.ts';
import { make } from '../dom.ts';
import type { Pane, Place } from '../frost/pane.ts';
import type { Play } from '../play/play.ts';
import type { Card, Thing } from '../play/things.ts';
import { DEED_TOOLS, type DeedName, type DeedTool } from '../play/tools.ts';
import { TOOL_SIGNS } from './trays.ts';
import type { Visit } from '../visit.ts';
import type { Marks } from './marks.ts';
import { Outline, type Box } from './outline.ts';
import { key, mark, say, show } from './parts.ts';
import { EDGE, INSET, type Room } from './room.ts';

/** Distance between the pane and the corners around the thing, in pixels. */
const AWAY = 15;
/** Sides in the order in which they are tried. */
const SIDES = ['right', 'left', 'above', 'below'] as const;
type Side = (typeof SIDES)[number];

/** What is done to a thing has the same name and the same sign as the tool that does it. */
const TOOLS: Partial<Record<Question['intervention']['kind'], DeedName>> = {
  'end-ships': 'no ships',
  'keep-ships': 'all ships',
  'send-home': 'home',
  'burn-stores': 'burn',
  renew: 'renew',
  'break-machine': 'break',
  'start-storm': 'storm',
};

function toolOf({ intervention }: Question): DeedTool | undefined {
  const name =
    intervention.kind === 'send-ship'
      ? intervention.people
        ? 'people'
        : 'spares'
      : TOOLS[intervention.kind];
  return DEED_TOOLS.find((tool) => tool.name === name);
}

/** The words about one thing. Another thing gets a page of its own. */
class About {
  readonly node: HTMLElement;
  private readonly title = make('h2');
  private readonly state = make('span', { class: 'state-words' });
  private readonly text = make('p');
  private readonly deeds = make('div', { class: 'deeds' });
  private readonly people = make('ul', { class: 'people' });
  private readonly rows = make('p', { class: 'quiet' });
  private written = '';

  constructor(letGo: () => void) {
    this.node = make(
      'section',
      { class: 'sheet about', attributes: { 'aria-live': 'polite' } },
      key({ class: 'small corner', sign: 'close', name: 'Let go', letter: 'Esc', act: letGo }),
      make('header', {}, this.title, this.state),
      this.text,
      this.rows,
      this.deeds,
      this.people,
    );
  }

  write(card: Card, play: Play, visit: Visit): void {
    const { thing, deeds } = play;
    say(this.title, card.title);
    // In a house, the key to its people says how many they are.
    say(this.state, card.people.length > 0 ? '' : card.state);
    this.state.classList.toggle('trouble', card.isTrouble);
    // The record names the thing again, which stands here already.
    const text = card.text.startsWith(`${card.title}. `)
      ? card.text.slice(card.title.length + 2)
      : card.text;
    say(this.text, text);
    show(this.text, text !== '');
    // How it came here is part of the text. No fact is torn apart at the end of a line.
    const facts = card.rows
      .filter(([label]) => label !== 'Built')
      .map(([label, value]) => `${label} ${value}`.replaceAll(' ', '\u00a0'));
    say(this.rows, facts.join(' · '));
    show(this.rows, facts.length > 0);
    const written = JSON.stringify([
      deeds.map(({ words }) => words),
      card.people,
      visit.followed?.life.person,
    ]);
    if (written === this.written) return;
    this.written = written;
    this.people.replaceChildren(
      ...card.people.map(({ person, name, note }) => {
        const own = key({
          class: 'line',
          words: name,
          act: () => play.choose({ kind: 'person', person }, play.future),
        });
        own.append(make('span', { class: 'note', text: note }));
        return make('li', {}, own);
      }),
    );
    this.people.inert = true;
    const residents = this.whoLivesHere(card);
    const follows =
      thing?.kind === 'person' && !visit.other && visit.followed?.life.person !== thing.person
        ? [
            key({
              sign: 'follow',
              words: 'Follow',
              name: 'Their whole life, from their window',
              act: () => visit.followPerson(thing.person),
            }),
          ]
        : [];
    this.deeds.replaceChildren(
      ...residents,
      ...follows,
      ...deeds.map(({ words, question }) => {
        const tool = toolOf(question);
        return key({
          ...(tool ? { sign: TOOL_SIGNS[tool.name] } : {}),
          words: tool?.words ?? words,
          name: tool ? `${words}. ${tool.effect}` : words,
          act: () => void play.do(question),
        });
      }),
    );
    show(this.deeds, this.deeds.childElementCount > 0);
  }

  /** The key that unfolds everybody in a house. Until then, the pane stays small. */
  private whoLivesHere({ people, state }: Card): HTMLElement[] {
    show(this.people, false);
    if (people.length === 0) return [];
    const own = key({
      sign: 'people',
      words: state,
      name: 'Who lives here',
      act: () => {
        const isOpen = this.people.hasAttribute('hidden');
        show(this.people, isOpen);
        this.people.inert = !isOpen;
        mark(own, 'aria-expanded', String(isOpen));
      },
    });
    mark(own, 'aria-expanded', 'false');
    return [own];
  }
}

export class Beside {
  private readonly pane: Pane;
  private readonly visit: Visit;
  private readonly play: Play;
  private readonly outline: Outline;
  private readonly marks: Marks;
  private about: About | null = null;
  private thing: Thing | null = null;
  private side: Side = 'right';
  private box: Box | null = null;
  /** Height of the words when the pane was put beside the thing. */
  private height = 0;

  constructor(room: Room, visit: Visit, play: Play, marks: Marks) {
    this.visit = visit;
    this.play = play;
    this.marks = marks;
    this.outline = new Outline(visit);
    this.pane = room.pane('beside');
    mark(this.pane.node, 'role', 'group');
    mark(this.pane.node, 'aria-label', 'The chosen thing');
  }

  /** Writes what there is to say. Runs only when something has changed. */
  update(): void {
    const { play, visit, pane } = this;
    const { thing, card } = play;
    if (!thing || !card) {
      if (this.thing) pane.close(this.box ? middleOf(this.box) : undefined);
      this.thing = null;
      return;
    }
    if (thing !== this.thing) {
      this.about = new About(() => play.letGo());
      this.about.write(card, play, visit);
      pane.fill(this.about.node);
      this.thing = thing;
      const spot = play.spot();
      this.box = (spot && this.outline.read(thing, play.future, spot)) ?? this.box ?? somewhere();
      this.side = this.sideFor(this.box, null);
      pane.open(middleOf(this.box), this.placeAt(this.box, this.side));
    } else this.about!.write(card, play, visit);
  }

  /** Runs for every picture: the thing or the eye may have moved. */
  place(seconds: number): void {
    const { play, marks, pane } = this;
    const { thing } = this;
    const spot = thing && play.spot();
    const box = thing && spot ? this.outline.read(thing, play.future, spot) : null;
    marks.find(thing, box);
    marks.light(play.marks());
    marks.advance(seconds);
    if (!thing || !box) return;
    this.box = box;
    const side = this.sideFor(box, this.side);
    const place = this.placeAt(box, side);
    const { offsetHeight: height } = this.about!.node;
    // With another side or other words, it goes there on its springs. Else it holds on to the thing.
    if (side === this.side && height === this.height) pane.follow(place);
    else pane.glide(place);
    this.side = side;
    this.height = height;
  }

  /** The side with room. The pane stays on the one where it is for as long as it can. */
  private sideFor(box: Box, now: Side | null): Side {
    const { offsetWidth: width, offsetHeight: height } = this.about!.node;
    const fits = (side: Side): boolean => {
      switch (side) {
        case 'right':
          return box.right + AWAY + width <= innerWidth - INSET;
        case 'left':
          return box.left - AWAY - width >= EDGE;
        case 'above':
          return box.top - AWAY - height >= INSET;
        case 'below':
          return box.bottom + AWAY + height <= innerHeight - INSET;
      }
    };
    if (now && fits(now)) return now;
    return SIDES.find(fits) ?? now ?? 'right';
  }

  private placeAt(box: Box, side: Side): Place {
    const { offsetWidth: width, offsetHeight: height } = this.about!.node;
    const middle = (box.left + box.right) / 2;
    // Beside a thing, the name of it stands at the height of its upper edge.
    const top = clamp(box.top - 5, INSET, Math.max(INSET, innerHeight - INSET - height));
    const left = clamp(middle - width / 2, EDGE, Math.max(EDGE, innerWidth - INSET - width));
    switch (side) {
      case 'right':
        return { left: Math.round(box.right + AWAY), top: Math.round(top), x: 0, y: 0 };
      case 'left':
        return { left: Math.round(box.left - AWAY), top: Math.round(top), x: 1, y: 0 };
      case 'above':
        return { left: Math.round(left), top: Math.round(box.top - AWAY), x: 0, y: 1 };
      case 'below':
        return { left: Math.round(left), top: Math.round(box.bottom + AWAY), x: 0, y: 0 };
    }
  }
}

/** A point in the middle of a thing, from which its pane is born. */
const middleOf = ({ left, right, top, bottom }: Box) => ({
  x: (left + right) / 2,
  y: (top + bottom) / 2,
  width: 0,
  height: 0,
});

/** Where a pane stands for something that is not in the picture. */
const somewhere = (): Box => ({
  left: innerWidth / 2,
  right: innerWidth / 2,
  top: innerHeight / 2,
  bottom: innerHeight / 2,
});
