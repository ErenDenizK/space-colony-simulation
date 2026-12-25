import { describe, expect, it } from 'vitest';
import { EVENT_TYPES } from '../../src/core/colony/events.ts';
import { runColonyUntil } from '../../src/core/colony/engine.ts';
import type { EventKind } from '../../src/core/colony/types.ts';
import { findLived, lived } from './lived.ts';

const KINDS = Object.keys(EVENT_TYPES) as EventKind[];

describe('every kind of event', () => {
  it('that a visitor can take away stays away', () => {
    for (const kind of KINDS.filter((one) => EVENT_TYPES[one].without)) {
      const { experiment, state } = findLived(`has a ${kind}`, (context) =>
        context.state.log.some((event) => event.kind === kind && event.weight > 0),
      );
      const { day } = state.log.find((event) => event.kind === kind && event.weight > 0)!;
      const spared = { ...experiment, interventions: [{ day, kind: 'spare' as const }] };
      const { log } = runColonyUntil(spared, day).state;
      expect(
        log.some((event) => event.day === day && event.kind === kind),
        `A ${kind} comes although it was taken away. Ask isSpared before chance strikes.`,
      ).toBe(false);
      expect(log.at(-1)!.day).toBeLessThanOrEqual(day);
    }
  });

  it('that can end a colony has a name for the list of blows', () => {
    const named = new Set<EventKind>();
    for (let i = 0; i < 8; i += 1)
      for (const event of lived(i).state.log) {
        const name = EVENT_TYPES[event.kind].blow?.(event, event.structures.length);
        if (name === undefined || event.weight < 3) continue;
        named.add(event.kind);
        expect(name, event.text).toMatch(/^an? [a-z]/);
      }
    expect(named.size).toBeGreaterThan(1);
  });
});
