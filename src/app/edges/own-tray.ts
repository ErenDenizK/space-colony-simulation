/**
 * What the key of one's own colony opens: what such a colony is and the way to found it on the planet
 * that is shown, or the way back to the one that lives already. Founding another says first what it
 * costs, and the key has to be held, because nobody can bring the old one back.
 */

import { make } from '../dom.ts';
import { ownStore } from '../own.ts';
import { wayIn } from '../shared.ts';
import { endedWords, lastSeenWords } from '../visit-words.ts';
import type { Visit } from '../visit.ts';
import { heldKey } from './held-key.ts';
import { key } from './parts.ts';

const WHAT =
  'People land here now and live by the real calendar. One day for you is half a year for them, also while this page is closed. You can watch, and nobody can change what happens.';
const ONLY_ONE = 'Only one can live at a time. This one would be gone for good.';
const ONLY_ONE_KEPT = 'Only one can be kept at a time. This one would be gone for good.';
const REFUSED = 'This browser keeps nothing, so no colony could live on in it.';
const HOPELESS = 'Nobody can settle on this planet.';

/** What the key says. It does not ask for the whole colony, because it is written often. */
export const ownKeyWords = (): string => (ownStore().plan ? 'Your colony' : 'Start your own');

/** The way to the colony that is the same for everybody, or nothing while nobody has landed there. */
function wayToShared(): HTMLElement | null {
  const words = wayIn();
  if (words === null) return null;
  const address = new URL(location.href);
  const ui = address.searchParams.get('ui');
  address.search = ui === null ? '?shared' : `?ui=${ui}&shared`;
  return make(
    'p',
    { class: 'instead' },
    'One colony is the same for everybody. ',
    make('a', { text: words, attributes: { href: address.href, 'data-do': 'shared' } }),
  );
}

/** `close` runs before anything happens, so that the tray goes back into its key. */
export function ownTray(visit: Visit, close: () => void): HTMLElement {
  const store = ownStore();
  const { plan } = store;
  const node = make('div', { class: 'sheet own-tray' });
  const found = (): void => {
    // Another window may have founded one since this tray was opened. Nobody has asked about that.
    const now = ownStore().plan;
    if (now && !(plan && store.holds(plan))) {
      node.replaceChildren(...ownTray(visit, close).childNodes);
      return;
    }
    if (visit.foundOwn()) close();
    else node.replaceChildren(make('p', { text: REFUSED, attributes: { role: 'alert' } }));
  };
  const shared = wayToShared();
  if (!plan?.experiment) {
    node.append(
      make('p', { text: WHAT }),
      visit.isHopeless
        ? make('p', { class: 'quiet', text: HOPELESS })
        : make(
            'div',
            { class: 'deeds' },
            key({ class: 'main', words: 'Start it here', data: { own: 'found' }, act: found }),
          ),
      ...(shared ? [shared] : []),
    );
    return node;
  }
  const { planet, colony } = plan.experiment;
  const seen = store.lastSeen(plan);
  // Only what a visit has found out already. Whatever came later is told when one goes there.
  const ended = store.label(plan)?.ended ?? null;
  node.append(
    make('b', { text: `${colony.name} on ${planet.name.replace(/^The /, 'the ')}` }),
    make('p', { text: lastSeenWords(plan, seen?.day ?? 0, Date.now()) }),
    ...(ended === null ? [] : [make('p', { class: 'ended', text: endedWords(ended) })]),
    make(
      'div',
      { class: 'deeds' },
      key({
        ...{ class: 'main', words: 'Go there', data: { own: 'go' } },
        act: () => {
          close();
          visit.goToOwn();
        },
      }),
    ),
  );
  if (shared) node.append(shared);
  if (visit.isHopeless) return node;
  node.append(
    make('p', { class: 'quiet instead', text: ended === null ? ONLY_ONE : ONLY_ONE_KEPT }),
    make(
      'div',
      { class: 'deeds' },
      heldKey({
        words: `Let ${colony.name} go and start one here`,
        name: `let ${colony.name} go for good`,
        data: { own: 'instead' },
        act: found,
      }),
    ),
  );
  return node;
}
