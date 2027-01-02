/** What the sound of the page takes from the main thread, out of a profile of the processor. */

import type { Profile } from '../flow/profile.ts';

/** Time in our own code without a pause, in milliseconds. `at` counts from the start of the profile. */
export interface Span {
  at: number;
  ms: number;
  /** The functions in it, with those that they call, the longest first. */
  parts: { name: string; ms: number }[];
}

/** Code that runs only because of sound. */
export const isOfSound = (name: string): boolean =>
  /src\/(sound\/|view\/heard\.ts|app\/edges\/sound\.ts)/.test(name);

/** Samples that are less than this apart, in milliseconds, belong to one span. */
const TOGETHER = 1;

/** Every stretch of time in which a function that `isOurs` was running, or something that it called. */
export function spansOf(
  { nodes, startTime, samples = [], timeDeltas = [] }: Profile,
  nameOf: (frame: Profile['nodes'][0]['callFrame']) => string,
  isOurs: (name: string) => boolean = isOfSound,
): Span[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const parents = new Map(
    nodes.flatMap(({ id, children = [] }) => children.map((child) => [child, id] as const)),
  );
  const ways = new Map<number, string[]>();
  const wayTo = (id: number): string[] => {
    const known = ways.get(id);
    if (known) return known;
    const above = parents.get(id);
    const way = [...(above === undefined ? [] : wayTo(above)), nameOf(byId.get(id)!.callFrame)];
    ways.set(id, way);
    return way;
  };
  const spans: { at: number; until: number; parts: Map<string, number> }[] = [];
  let micros = startTime;
  samples.forEach((id, i) => {
    micros += timeDeltas[i] ?? 0;
    const way = wayTo(id);
    const from = way.findIndex(isOurs);
    if (from < 0) return;
    const at = (micros - startTime) / 1000;
    const ms = (timeDeltas[i + 1] ?? 0) / 1000;
    let span = spans.at(-1);
    if (!span || at - span.until > TOGETHER) {
      span = { at, until: at, parts: new Map() };
      spans.push(span);
    }
    span.until = at + ms;
    for (const name of new Set(way.slice(from)))
      span.parts.set(name, (span.parts.get(name) ?? 0) + ms);
  });
  return spans.map(({ at, until, parts }) => ({
    at,
    ms: until - at,
    parts: [...parts].map(([name, ms]) => ({ name, ms })).sort((a, b) => b.ms - a.ms),
  }));
}
