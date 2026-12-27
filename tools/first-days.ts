/**
 * The first days of a colony that lives by the real clock, hour by hour, as somebody would find it
 * who looks at it now and then: who builds what, what is finished, who moves out, how many still
 * sleep aboard, and what the council has decided and why.
 *
 *   node tools/first-days.ts
 *   node tools/first-days.ts --days 3 --zone 3 --luck 7 --out days.txt
 *
 * `--zone` is how many hours the clock on the wall is ahead of UTC. `--luck` tries out another
 * rehearsal of the trial colony. Nothing is drawn, so any computer with Node 22.18 can run it.
 */

import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { countOf, structureName } from '../src/core/colony/colony.ts';
import { STRUCTURE_TYPES } from '../src/core/colony/content.ts';
import { crewOn, openSites, shareDone } from '../src/core/colony/sites.ts';
import type { ColonyEvent, ColonyState } from '../src/core/colony/types.ts';
import { millisOfDay, SharedLife, FOUNDING_TRIAL, withWorkUnderWay } from '../src/core/shared.ts';

const { values } = parseArgs({
  options: {
    days: { type: 'string', default: '14' },
    zone: { type: 'string', default: '0' },
    // Not that of the trial itself: nobody should know its future.
    luck: { type: 'string', default: '7' },
    out: { type: 'string' },
  },
});
const zone = Number(values.zone);
const realHours = Number(values.days) * 24;
const plan = { ...FOUNDING_TRIAL, rehearsal: Number(values.luck) };
const { daysPerDay } = FOUNDING_TRIAL;

const HOUR = 3_600_000;
const at = (millis: number): Date => new Date(millis + zone * HOUR);
const clock = (millis: number): string => at(millis).toISOString().slice(11, 16);
const date = (millis: number): string =>
  at(millis).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
const startOf = (hour: number): number => millisOfDay(plan, 0, daysPerDay) + hour * HOUR;

/** Every site that people see on a day, with whoever leads it and how far it is. */
function sitesOn(state: ColonyState, day: number): string[] {
  return openSites(state, day).map((site) => {
    const share = shareDone(site, day, STRUCTURE_TYPES[site.kind].labor);
    const here = crewOn(site, day);
    const lead = site.lead === null ? null : state.people[site.lead]!.name;
    const others = here.filter((id) => id !== site.lead).length;
    const crew = lead && here.length > 0 ? `, ${lead}${others > 0 ? ` and ${others}` : ''}` : '';
    return `${structureName(site)} ${share < 1 ? `${Math.round(share * 100)}%` : 'done'}${crew}`;
  });
}

function shipOn({ ship }: ColonyState, day: number): string[] {
  const now = ship?.days.findLast((one) => one.day <= day);
  if (!now || (now.aboard === 0 && now.holdTonnes === 0)) return [];
  return [
    `${now.aboard} aboard`,
    ...(now.holdTonnes > 0 ? [`${Math.round(now.holdTonnes)} t in the hold`] : []),
    ...(now.aboard > 0 ? [`air for ${Math.round(now.filterDays / now.aboard)} days`] : []),
  ];
}

/** Why no site is open, for a day on which people wait for wall panels. */
function waitOn({ ship }: ColonyState, day: number): string[] {
  const halt = ship?.halts.find(({ from, until }) => from <= day && day < (until ?? Infinity));
  if (!halt) return [];
  const why = {
    'no foundry': 'there is no foundry yet',
    slow: 'the foundry casts more slowly than they build',
    broken: 'the foundry is broken',
  }[halt.why];
  return [`Nobody can build, because the wall panels are gone and ${why}`];
}

/** The day on which people saw something, which can lie in the middle of a step. */
const seenOn = ({ day, trueDay }: ColonyEvent): number => trueDay ?? day;

const life = new SharedLife(plan);
const lines: string[] = [];
const news = new Map<number, { day: number; event: ColonyEvent }[]>();
const states: { day: number; ship: string[]; sites: string[] }[] = [];
for (let hour = 0; hour <= realHours; hour += 1) {
  const day = (hour * daysPerDay!) / 24;
  const shown = withWorkUnderWay(life.on(day));
  states.push({
    day,
    ship: shipOn(shown, day),
    sites: [...waitOn(shown, day), ...sitesOn(shown, day)],
  });
}
const { state } = life.on((realHours * daysPerDay!) / 24);
for (const event of state.log) {
  const day = seenOn(event);
  const hour = Math.floor((day * 24) / daysPerDay!);
  news.set(hour, [...(news.get(hour) ?? []), { day, event }]);
}

const say = ({ event, day }: { day: number; event: ColonyEvent }): string[] => {
  const facts = event.causes.flatMap((cause) => ('fact' in cause ? [cause.fact] : []));
  const built = event.kind === 'built' ? event.causes.find((cause) => 'event' in cause) : undefined;
  const asked =
    built && 'event' in built ? ` It was decided on day ${state.log[built.event]!.day}.` : '';
  return [
    `    ${clock(millisOfDay(plan, day, daysPerDay))}  ${event.text}${asked}`,
    ...(facts.length > 0 ? [`           ${facts.join(' ')}`] : []),
  ];
};

for (const [hour, { day, ship, sites }] of states.entries()) {
  const now = startOf(hour);
  if (hour === 0 || clock(now) === '00:00') lines.push('', `# ${date(now)}`, '');
  lines.push(
    `${clock(now)}  day ${Math.floor(day)}  ${[...ship, ...sites].join(' | ') || 'No site is open.'}`,
  );
  if (hour === realHours) break;
  for (const one of (news.get(hour) ?? []).sort((a, b) => a.day - b.day || a.event.id - b.event.id))
    lines.push(...say(one));
}
const head = `The first ${countOf(Number(values.days), 'day')} of the trial colony, luck ${values.luck}. An hour is ${daysPerDay! / 24} days there.`;
const text = `${[head, ...lines].join('\n')}\n`;
if (values.out) writeFileSync(values.out, text);
else process.stdout.write(text);
