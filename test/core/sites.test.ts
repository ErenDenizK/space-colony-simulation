/** Sites: who works where, and what a building remembers of the people who built it. */

import { describe, expect, it } from 'vitest';
import { living } from '../../src/core/colony/colony.ts';
import { STRUCTURE_TYPES } from '../../src/core/colony/content.ts';
import { foundColony, stepColony, SYSTEMS } from '../../src/core/colony/engine.ts';
import { crewOn, MOST_NAMES, openSites, shareDone } from '../../src/core/colony/sites.ts';
import { freeHands } from '../../src/core/colony/systems/labor.ts';
import {
  STEP_DAYS,
  type ColonyContext,
  type Project,
  type Spell,
  type Structure,
} from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';

const YEARS = 25;
const start = (index: number): ColonyContext =>
  foundColony(createExperiment(PRESETS[index]!, index + 2, {}, YEARS));
const WORLDS = PRESETS.map((_, index) => index);

const built = ({ state }: ColonyContext): Structure[] =>
  state.structures.filter(({ begunDay }) => begunDay !== null);
const workOn = ({ spells }: Pick<Structure, 'spells'>): number =>
  spells.reduce((sum, { days }) => sum + days, 0);

describe('the hands that are left for building', () => {
  it('are the free days of all people together, in every step', () => {
    for (const world of WORLDS) {
      const context = start(world);
      const { state } = context;
      while (!state.outcome) {
        state.clock.step += 1;
        state.clock.day += STEP_DAYS;
        for (const system of SYSTEMS) {
          if (system.id === 'construction' && living(state).length > 0) {
            const hands = freeHands(context);
            const sum = hands.reduce((all, { days }) => all + days, 0);
            expect(sum).toBeCloseTo(state.labor.spare, 6);
            expect(new Set(hands.map(({ person }) => person)).size).toBe(hands.length);
          }
          system.step(context);
          if (state.outcome) break;
        }
        if (state.clock.day >= YEARS * 365) break;
      }
    }
  });
});

describe('a site', () => {
  const lives = WORLDS.map((world) => {
    const context = start(world);
    const seen = new Map<number, Project[]>();
    while (!context.state.outcome) {
      stepColony(context);
      for (const project of context.state.projects) {
        const past = seen.get(project.plot) ?? [];
        past.push(structuredClone(project));
        seen.set(project.plot, past);
      }
    }
    return { context, seen };
  });

  it('keeps its place and its number from the first stake to the finished building', () => {
    for (const { context, seen } of lives) {
      const { structures, projects } = context.state;
      const plots = [...structures, ...projects].map(({ plot }) => plot);
      expect(new Set(plots).size).toBe(plots.length);
      expect(Math.max(...plots)).toBe(context.state.counters.plot - 1);
      const names = [...structures, ...projects].map(({ kind, number }) => `${kind} ${number}`);
      expect(new Set(names).size).toBe(names.length);
      for (const structure of built(context))
        for (const { kind, number } of seen.get(structure.plot) ?? [])
          expect([kind, number]).toEqual([structure.kind, structure.number]);
      for (const { decision, begunDay } of built(context)) {
        const event = context.state.log[decision!]!;
        expect(event.kind).toBe('decision');
        expect(event.day).toBeLessThanOrEqual(begunDay!);
      }
    }
  });

  it('is finished on a day of the step that its log entry ends', () => {
    let within = 0;
    for (const { context } of lives)
      for (const { builtDay, doneDay, begunDay, spells } of built(context)) {
        expect(doneDay).toBeGreaterThan(builtDay - STEP_DAYS);
        expect(doneDay).toBeLessThanOrEqual(builtDay);
        expect(begunDay).toBeLessThan(doneDay);
        for (const { from, until } of spells) {
          expect(from).toBeGreaterThanOrEqual(begunDay!);
          expect(until).toBeLessThanOrEqual(doneDay);
        }
        if (doneDay < builtDay) within += 1;
      }
    expect(within).toBeGreaterThan(50);
  });

  it('got all of its work from the people that it names', () => {
    let named = 0;
    for (const { context, seen } of lives) {
      for (const structure of built(context)) {
        const { crew, spells, lead, kind, builtDay } = structure;
        expect(lead).not.toBeNull();
        if (crew > MOST_NAMES && builtDay < context.state.clock.day) {
          expect(spells.every(({ person }) => person === lead)).toBe(true);
          continue;
        }
        named += 1;
        expect(new Set(spells.map(({ person }) => person)).size).toBe(crew);
        const { labor } = STRUCTURE_TYPES[kind];
        expect(Math.abs(workOn(structure) - labor)).toBeLessThan(0.02 * spells.length + 0.5);
      }
      for (const past of seen.values())
        for (const project of past)
          expect(Math.abs(workOn(project) - project.laborDone)).toBeLessThan(
            0.02 * project.spells.length + 0.5,
          );
    }
    expect(named).toBeGreaterThan(100);
  });

  it('has nobody in two places at once, and nobody who is dead', () => {
    for (const { context } of lives) {
      const { people } = context.state;
      const spells = built(context).flatMap((one) => one.spells);
      const byPerson = new Map<number, Spell[]>();
      for (const spell of spells)
        byPerson.set(spell.person, [...(byPerson.get(spell.person) ?? []), spell]);
      for (const [person, own] of byPerson) {
        own.sort((a, b) => a.from - b.from);
        own.forEach(({ from }, i) => {
          if (i > 0) expect(from).toBeGreaterThanOrEqual(own[i - 1]!.until - 0.011);
        });
        const { end, arrivedDay } = people[person]!;
        expect(own[0]!.from).toBeGreaterThanOrEqual(arrivedDay);
        if (end) expect(own.at(-1)!.until).toBeLessThanOrEqual(end.day);
      }
    }
  });

  it('is led by a builder, and a well by a miner, as long as there is one', () => {
    let right = 0;
    let all = 0;
    for (const { context } of lives)
      for (const { kind, lead, begunDay } of built(context)) {
        const trade = context.state.people[lead!]!.trades.findLast(({ day }) => day <= begunDay!);
        all += 1;
        if (trade?.occupation === (kind === 'heat-well' ? 'miner' : 'builder')) right += 1;
      }
    expect(right / all).toBeGreaterThan(0.8);
  });

  it('grows from day to day, and says who is there', () => {
    for (const { context, seen } of lives) {
      for (const structure of built(context).slice(0, 40)) {
        const { begunDay, doneDay, kind, plot } = structure;
        const { labor } = STRUCTURE_TYPES[kind];
        let before = 0;
        for (let i = 0; i <= 40; i += 1) {
          const day = begunDay! + ((doneDay - begunDay!) * i) / 40;
          const share = shareDone(structure, day, labor);
          expect(share).toBeGreaterThanOrEqual(before);
          before = share;
        }
        expect(before).toBe(1);
        expect(shareDone(structure, begunDay!, labor)).toBe(0);
        for (const project of seen.get(plot) ?? []) {
          // Nobody may have come in its first steps.
          const until = project.growth.at(-1)?.day ?? context.state.log[project.decision]!.day;
          expect(shareDone(project, until, labor)).toBeCloseTo(project.laborDone / labor, 4);
          // What the finished building says of that day is what the site said then.
          expect(shareDone(structure, until, labor)).toBeCloseTo(project.laborDone / labor, 4);
          expect(openSites(context.state, until).map((site) => site.plot)).toContain(plot);
        }
      }
      const [first] = built(context).filter(({ crew }) => crew <= MOST_NAMES);
      const middle = (first!.begunDay! + first!.doneDay) / 2;
      expect(crewOn(first!, middle)).toContain(first!.lead);
      expect(crewOn(first!, first!.doneDay + 1)).toEqual([]);
    }
  });
});
