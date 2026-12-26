/** The short lists that open in the pane beside a place: ways of seeing, tools, questions, people. */

import { yearAsked } from '../../core/colony/questions.ts';
import { PRESETS } from '../../core/planet/presets.ts';
import { derivePlanet } from '../../core/planet/physics.ts';
import { arrivalClock } from '../../view/sky.ts';
import { cardIn, deedsIn } from '../compared/cards.ts';
import { make } from '../dom.ts';
import { Globe } from '../frost/globe.ts';
import { icon, type IconName } from '../frost/icons.ts';
import { DEED_TOOLS, SIGHTS } from '../play/tools.ts';
import { fadesAtEdges } from './edge.ts';
import { iconOf, type Context, type PageName } from './subjects.ts';

/** Something that stands in a pane. It says itself anew whenever anything has changed. */
export interface Page {
  readonly node: HTMLElement;
  update(): void;
}

/** Height of the star, as a sine, on the picture of a world in a list. */
const ALIGHT = 0.34;

interface Choice {
  readonly words: string;
  readonly note?: string;
  readonly sign?: IconName | Element;
  readonly tool?: string;
  readonly isLit?: boolean;
  readonly act: () => void;
}

/** One line that can be chosen: a sign, a word, and what it means. */
export function choiceRow({ words, note, sign, tool, isLit = false, act }: Choice): HTMLElement {
  return make(
    'button',
    {
      class: `choice${isLit ? ' lit' : ''}`,
      attributes: {
        type: 'button',
        ...(tool ? { 'data-tool': tool } : {}),
        ...(isLit ? { 'aria-pressed': 'true' } : {}),
      },
      on: { click: act },
    },
    typeof sign === 'string' ? (icon(sign, 16) as never as HTMLElement) : (sign ?? null),
    make(
      'span',
      { class: 'choice-words' },
      make('span', { class: 'what', text: words }),
      note ? make('span', { class: 'why', text: note }) : null,
    ),
  );
}

/** A list that is written again only when what it says has changed. */
function listPage(
  className: string,
  read: () => { key: string; write: () => (HTMLElement | null)[] },
): Page {
  const node = make('div', { class: `list ${className}` });
  fadesAtEdges(node);
  let shown: string | null = null;
  const page = {
    node,
    update(): void {
      const { key, write } = read();
      if (key === shown) return;
      const focused = document.activeElement;
      const at = [...node.querySelectorAll('button')].indexOf(focused as HTMLButtonElement);
      shown = key;
      node.replaceChildren(...write().filter((one) => one !== null));
      // The keyboard stays on the line that it was on.
      if (at >= 0) node.querySelectorAll('button')[at]?.focus();
    },
  };
  page.update();
  return page;
}

function sightsPage({ play }: Context): Page {
  return listPage('sights', () => ({
    key: String(play.sight),
    write: () =>
      SIGHTS.map(({ eye, name, words }) =>
        choiceRow({
          words: name,
          note: words,
          sign: eye ?? 'day',
          tool: eye ?? 'daylight',
          isLit: eye === play.sight,
          act: () => play.see(eye),
        }),
      ),
  }));
}

function toolsPage({ visit, play }: Context, pickUp: (name: (typeof DEED_TOOLS)[number]) => void) {
  return listPage('tools', () => {
    const { tools } = play;
    const last = visit.run?.deeds.at(-1);
    const without = visit.offers.find(({ name }) => name === 'see without');
    const back = visit.offers.find(({ name }) => name === 'take back');
    return {
      key: JSON.stringify([tools.map(({ name }) => name), last?.label, last?.day, visit.running]),
      write: () => [
        ...tools.map((tool) =>
          choiceRow({
            words: tool.words,
            note: tool.effect,
            sign: iconOf(tool.name),
            tool: tool.name,
            act: () => pickUp(tool),
          }),
        ),
        last && without && back
          ? make(
              'div',
              { class: 'foot' },
              make('span', { text: last.label }),
              wordKey('See it without', without.act),
              wordKey('Take it back', back.act),
            )
          : null,
      ],
    };
  });
}

/** A key that is only a word, for what is seldom needed. */
export function wordKey(words: string, act: () => void): HTMLButtonElement {
  return make('button', {
    class: 'word-key',
    text: words,
    attributes: { type: 'button' },
    on: { click: act },
  });
}

function questionsPage({ visit }: Context): Page {
  return listPage('questions', () => {
    const { questions } = visit;
    const [first] = questions;
    // A blow that has just come is asked about in the year in which it came.
    const year = questions.find(({ intervention }) => intervention.kind === 'other-luck') ?? first;
    return {
      key: JSON.stringify(questions.map(({ day, text }) => [day, text])),
      write: () => [
        make('h3', {
          text: year ? `What if, in year ${yearAsked(year)},` : 'Nobody is left to ask about.',
        }),
        ...questions.map((question) =>
          choiceRow({ words: question.text, act: () => void visit.ask(question) }),
        ),
      ],
    };
  });
}

function shipsPage(context: Context): Page {
  const { play } = context;
  return listPage('ships', () => {
    const deeds = deedsIn(play).filter(
      ({ question }) => question.intervention.kind !== 'start-storm',
    );
    return {
      key: deeds.map(({ words }) => words).join(),
      write: () =>
        deeds.map((deed) => {
          const { kind } = deed.question.intervention;
          return choiceRow({
            words: deed.words,
            sign: kind === 'send-ship' ? 'ship' : kind === 'end-ships' ? 'close' : 'renew',
            act: () => context.stepIn(deed),
          });
        }),
    };
  });
}

function residentsPage({ play, choosePerson }: Context): Page {
  return listPage('residents', () => {
    const people = cardIn(play)?.people ?? [];
    return {
      key: people.map(({ person, note }) => `${person} ${note}`).join(),
      write: () =>
        people.map(({ person, name, note }) =>
          choiceRow({ words: name, note, act: () => choosePerson(person) }),
        ),
    };
  });
}

/** The first sentence of what a world is like. */
const inShort = (summary: string): string => /^.*?\.(?= |$)/.exec(summary)?.[0] ?? summary;

export function worldsPage({ visit }: Context): Page {
  return listPage('worlds', () => ({
    key: visit.base.id,
    write: () => [
      ...PRESETS.map((planet) => {
        const facts = derivePlanet(planet.parameters);
        const globe = new Globe(24);
        globe.show(planet, facts, arrivalClock(planet.parameters, facts, ALIGHT));
        return choiceRow({
          words: planet.name,
          note: inShort(planet.summary),
          sign: globe.node,
          isLit: planet.id === visit.base.id,
          act: () => void visit.showPlanet(planet),
        });
      }),
      choiceRow({
        words: 'A new one, drawn by lot',
        note: 'Nobody has ever seen it.',
        sign: 'luck',
        act: () => visit.imagine(),
      }),
    ],
  }));
}

/** Makes what opens behind a bead. The settings of the world are made elsewhere. */
export function pageFor(
  name: Exclude<PageName, 'world'>,
  context: Context,
  pickUp: (tool: (typeof DEED_TOOLS)[number]) => void,
): Page {
  switch (name) {
    case 'eyes':
      return sightsPage(context);
    case 'hands':
      return toolsPage(context, pickUp);
    case 'ships':
      return shipsPage(context);
    case 'residents':
      return residentsPage(context);
    case 'worlds':
      return worldsPage(context);
    case 'compare':
      return questionsPage(context);
  }
}
