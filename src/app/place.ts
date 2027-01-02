/**
 * Remembers where somebody is, so that a page that is loaded anew begins there. A tablet throws a page away
 * when it needs the memory, and whoever comes back would otherwise start in orbit, years before.
 */

import type { Notes } from './leaving.ts';

const NOTE = 'place';
/** Milliseconds between two notes. A page that is ended has no time for a last one. */
const EVERY = 2000;
/** Words of the address that say which colony it is. */
const WHOSE = ['planet', 'seed', 'change', 'did', 'if', 'life'];
/** Words of the address that say at which moment it is shown. Tools and the start page use them too. */
export const MOMENT = ['still', 'hour', 'light'] as const;

export interface Place {
  day: number;
  clock: number;
  at: 'window' | 'town' | 'space';
}

const colonyOf = (options: URLSearchParams): string =>
  WHOSE.map((name) => options.get(name) ?? '').join('|');

/** Writes down a place in the colony of this address. */
export function notePlace(notes: Notes, options: URLSearchParams, place: Place): void {
  notes.setItem(NOTE, JSON.stringify({ colony: colonyOf(options), ...place }));
}

/** The place that was noted for the colony of this address, or null. */
export function notedPlace(notes: Notes, options: URLSearchParams): Place | null {
  if (!options.has('settle')) return null;
  try {
    const noted = JSON.parse(notes.getItem(NOTE) ?? 'null') as (Place & { colony: string }) | null;
    if (!noted || noted.colony !== colonyOf(options)) return null;
    const { day, clock, at } = noted;
    return Number.isFinite(day) && Number.isFinite(clock) ? { day, clock, at } : null;
  } catch {
    return null;
  }
}

/**
 * Whether this page was here before and was loaded anew, by a hand or by the browser itself. Safari comes
 * back to a page that it has thrown away as if by its own way back.
 */
function isLoadedAnew(): boolean {
  const [entry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
  const isBack = entry?.type === 'reload' || entry?.type === 'back_forward';
  return isBack || (document as { wasDiscarded?: boolean }).wasDiscarded === true;
}

/**
 * Where to begin, if this page was loaded anew. The address then opens at that moment, and the way down
 * follows as for any other one that names a moment.
 */
export function placeBefore(options: URLSearchParams): Place | null {
  let place: Place | null = null;
  try {
    if (isLoadedAnew()) place = notedPlace(sessionStorage, options);
  } catch {
    // Without a place to write, nothing is known.
  }
  if (!place) return null;
  options.set('still', String(place.day / 365));
  options.set('hour', 'kept');
  options.set('light', String(place.clock));
  return place;
}

/** Goes on writing down where somebody is. `where` answers null as long as there is no colony. */
export function keepPlace(where: () => Place | null): void {
  setInterval(() => {
    const place = where();
    if (!place) return;
    try {
      notePlace(sessionStorage, new URLSearchParams(location.search), place);
    } catch {
      // The next page then begins as the address says.
    }
  }, EVERY);
}

/** Milliseconds after which Safari takes new addresses again. It refuses more than a hundred in ten seconds. */
const REFUSES_FOR = 10_000;
let later: ReturnType<typeof setTimeout> | undefined;

/** Puts another address over the page. A refused one waits, because whatever called this has to go on. */
export function writeAddress(address: URL): void {
  clearTimeout(later);
  try {
    window.history.replaceState(null, '', address);
  } catch {
    later = setTimeout(() => writeAddress(address), REFUSES_FOR);
  }
}
