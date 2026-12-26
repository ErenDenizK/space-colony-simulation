/**
 * What came of a deed up to a day, in one sentence. On the day itself, the record says what it did.
 * Later on, its last consequence counts more: machines that wait for the parts that were burned, or
 * whatever the record leads back to the deed.
 */

import { countOf } from '../../core/colony/colony.ts';
import type { Question } from '../../core/colony/questions.ts';
import { YOURS } from '../../core/colony/systems/interventions.ts';
import type { ColonyEvent, ColonyState, Intervention } from '../../core/colony/types.ts';

const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

/** Everything on record that began with an event, without the event itself. */
function followersOf(event: ColonyEvent, since: readonly ColonyEvent[]): ColonyEvent[] {
  const known = new Set([event.id]);
  return since.filter(({ id, causes }) => {
    const follows = causes.some((cause) => 'event' in cause && known.has(cause.event));
    if (follows) known.add(id);
    return follows;
  });
}

/** Machines that broke after a day and stand still, because nobody has the parts to mend them. */
const waitingSince = ({ structures }: ColonyState, from: number, day: number): number =>
  structures.filter(({ timeline }) => {
    const last = timeline.findLast((change) => change.day <= day);
    return last?.status === 'broken' && last.day >= from && day < (last.workFrom ?? 0);
  }).length;

/** Of these, the words for the deed say everything already. */
const TOLD: ReadonlySet<Intervention['kind']> = new Set<Intervention['kind']>([
  'renew',
  'break-machine',
  'end-ships',
  'keep-ships',
]);

/** What the record says about the day itself, without what the visitor has read as the deed. */
const firstWords = ({ text }: ColonyEvent): string =>
  capital(
    text
      .replace(/^A fire burns the stores, and (.*) of spare parts and electronics/, '$1 of parts')
      .replace(/^A ship lands/, 'It lands')
      .replace(/^The program ends\. /, '')
      .replace(/^\d+ people board a ship and go home\. /, '')
      // Whoever has just read "You made it new" knows all of it.
      .replace(/^.* is replaced in time\. It is as good as new\.$/, ''),
  );

export function cameOf(state: ColonyState, { intervention }: Question, day: number): string {
  const { day: from, kind } = intervention;
  const since = state.log.filter((event) => event.day >= from && event.day <= day);
  const own = since.find(
    (event) =>
      event.day === from && event.causes.some((one) => 'fact' in one && one.fact === YOURS),
  );
  if (kind === 'burn-stores') {
    const waiting = waitingSince(state, from, day);
    if (waiting > 0) return `Now ${countOf(waiting, 'machine waits', 'machines wait')} for parts.`;
  }
  if (!own) return '';
  const last = followersOf(own, since).findLast((one) => one.day > from && one.weight > 0);
  if (last) return last.text.split(/(?<=\.) /)[0]!;
  return TOLD.has(kind) ? '' : firstWords(own);
}
