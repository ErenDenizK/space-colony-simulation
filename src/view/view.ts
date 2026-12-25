/** Shows one run on one planet at one moment: the only door between the app and the picture. */

import { Vector3 } from 'three';
import { smoothstep } from '../core/math.ts';
import { DAYS_PER_YEAR, type ColonyState } from '../core/colony/types.ts';
import type { Planet } from '../core/planet/parameters.ts';
import { derivePlanet, type PlanetFacts } from '../core/planet/physics.ts';
import { descentPose, type DescentPath } from './descent.ts';
import { objectModel } from './objects/catalog.ts';
import { MAX_WINDOW_SLOTS } from './objects/model.ts';
import { figureOf } from './objects/people.ts';
import { NeglectRecord, packNeglect } from './neglect.ts';
import { planSettlement, type Placement, type SettlementPlan } from './settlement.ts';
import { starDirection } from './sky.ts';
import { Stage, type EyePose, type Quality, type TargetWindow } from './stage.ts';
import type { Terrain } from './terrain.ts';
import { assignWindows, windowLights, type Stay } from './windows.ts';
import { groundAt, terrainOf, type WorldData } from './world.ts';

/** Days that a new structure takes to rise in the picture. */
const RISE_DAYS = 40;
/** How far from the target window people are drawn, in meters. */
const SIGHT = 130;
/** Score for ending at the home of the last people alive, once nobody is left. */
const STORY = 10;
/** Days before the end after which a last resident counts only about a third as much. */
const STORY_DAYS = 500;

export class ColonyView {
  readonly stage: Stage;
  private planet: Planet | null = null;
  private facts: PlanetFacts | null = null;
  private world: WorldData | null = null;
  private terrain: Terrain | null = null;
  private state: ColonyState | null = null;
  private plan: SettlementPlan | null = null;
  private stays: Stay[] = [];
  private neglect: NeglectRecord | null = null;
  private path: DescentPath | null = null;
  private target: TargetWindow | null = null;
  private day = 0;
  private clock = 0.8;
  private shownKey = '';
  /** 0 in orbit, 1 at the window. */
  position = 0;
  /** Part of the canvas that something else covers, as shares of its width and height. */
  readonly covered = { left: 0, right: 0, top: 0, bottom: 0 };
  /** Moves the planet sideways out of the picture. 1 is far enough to hide it. */
  slide = 0;

  constructor(canvas: HTMLCanvasElement, quality: Quality) {
    this.stage = new Stage(canvas, quality);
  }

  setWorld(planet: Planet, world: WorldData): void {
    this.planet = planet;
    this.facts = derivePlanet(planet.parameters);
    this.world = world;
    this.terrain = terrainOf(world);
    this.stage.setWorld(world);
    this.clearRun();
    this.stage.setStar(starDirection(planet.parameters, this.facts, this.clock));
    this.updatePath();
  }

  /** Takes the settlement away, because nobody has settled under these conditions. */
  clearRun(): void {
    this.state = null;
    this.plan = null;
    this.target = null;
    this.path = null;
    this.stage.setSettlement(
      [],
      [],
      () => 0,
      () => 0,
    );
    this.stage.setLights(new Float32Array(0), null);
  }

  /** Shows the settlement of a finished run. */
  setRun(state: ColonyState): void {
    if (!this.world || !this.terrain || !this.planet) throw new Error('Set a world first.');
    this.state = state;
    const world = this.world;
    const terrain = this.terrain;
    this.plan = planSettlement(
      state.structures,
      (x, z) => {
        const y = groundAt(world, terrain, x, z);
        const lean = Math.max(
          Math.abs(groundAt(world, terrain, x + 14, z) - y),
          Math.abs(groundAt(world, terrain, x, z + 14) - y),
        );
        return { y, steep: lean > 5 };
      },
      world.look.cloudWorld ? null : world.look.pattern,
      world.front,
      this.planet.id,
    );
    this.stays = assignWindows(state.people, state.clock.day);
    this.neglect = new NeglectRecord(state);
    this.shownKey = '';
    this.target = null;
  }

  /** Moves to a day of the run and an hour of the day, from 0 at midnight to 1. */
  setMoment(day: number, clock: number): void {
    this.day = day;
    this.clock = clock;
    if (!this.planet || !this.facts) return;
    this.stage.setStar(starDirection(this.planet.parameters, this.facts, clock));
    this.refresh();
  }

  private refresh(): void {
    const { state, plan } = this;
    if (!state || !plan) return;
    const growthOf = (placement: Placement): number => {
      if (placement.structure === null) return 1;
      const structure = state.structures[placement.structure]!;
      const risen =
        structure.builtDay <= 0 ? 1 : smoothstep(-RISE_DAYS, 0, this.day - structure.builtDay);
      if (placement.until === undefined) return risen;
      // The wreck is gone before the new walls rise.
      return risen * smoothstep(-RISE_DAYS, -2 * RISE_DAYS, this.day - placement.until);
    };
    const lights = windowLights({
      placements: plan.placements,
      structures: state.structures,
      stays: this.stays,
      history: state.history,
      day: this.day,
      clock: this.facts?.star && !this.planet?.parameters.tidallyLocked ? this.clock : null,
    });
    plan.placements.forEach((p, row) => {
      if (growthOf(p) < 1) lights.fill(0, row * MAX_WINDOW_SLOTS, (row + 1) * MAX_WINDOW_SLOTS);
    });
    this.target ??= this.chooseTarget(lights, (row) => growthOf(plan.placements[row]!) >= 1);

    const people = this.peopleAtHome(lights);
    const placements = [...plan.placements, ...people.map((p) => p.placement)];
    const allLights = new Float32Array(placements.length * MAX_WINDOW_SLOTS);
    allLights.set(lights);
    people.forEach((p, i) => {
      allLights[(plan.placements.length + i) * MAX_WINDOW_SLOTS] = p.light;
    });

    // Neglect moves in small steps, so that the settlement is not rebuilt for every day.
    const wear = placements.map((p) => this.wearOf(p));
    const key = [
      ...plan.placements.map((p) => {
        if (p.structure === null) return '';
        return `${Math.round(growthOf(p) * 20)}`;
      }),
      ...wear,
      ...people.map((p) => `${p.id}/${p.placement.variant}/${p.placement.scale.toFixed(2)}`),
    ].join();
    if (key !== this.shownKey) {
      this.shownKey = key;
      this.stage.setSettlement(
        placements,
        plan.paths,
        (row) => growthOf(placements[row]!),
        (row) => wear[row]!,
      );
    }
    this.stage.setLights(allLights, this.target);
    this.updatePath();
  }

  /** How neglected a thing looks, packed into one number. Rocks and people never do. */
  private wearOf(placement: Placement): number {
    if (!this.neglect || placement.kind === 'boulder' || placement.kind === 'person') return 0;
    return packNeglect(this.neglect.at(placement.structure, this.day));
  }

  /** How much a house has to do with the end of the colony. 0 while people still live here. */
  private storyOf(placement: Placement): number {
    const { neglect, day } = this;
    if (!neglect || placement.structure === null || day < neglect.endedDay) return 0;
    const last = neglect.lastResidentDay(placement.structure, day);
    const story = last === null ? 0 : STORY * Math.exp((last - neglect.endedDay) / STORY_DAYS);
    // A wreck leans, so its window is a poor place to end.
    return story - 4 * neglect.at(placement.structure, day).wreck;
  }

  /** Stands everyone who is awake behind their own window, as far as the eye could make them out. */
  private peopleAtHome(
    lights: Float32Array,
  ): { id: number; light: number; placement: Placement }[] {
    const { state, plan, target } = this;
    if (!state || !plan || !target) return [];
    const center = plan.placements[target.placement]!;
    const rows = new Map<number, number>();
    plan.placements.forEach((p, row) => {
      if (p.structure !== null && Math.hypot(p.x - center.x, p.z - center.z) < SIGHT)
        rows.set(p.structure, row);
    });
    const found: { id: number; light: number; placement: Placement }[] = [];
    for (const stay of this.stays) {
      if (this.day < stay.from || this.day >= stay.to) continue;
      const row = rows.get(stay.house);
      if (row === undefined) continue;
      const light = lights[row * MAX_WINDOW_SLOTS + stay.slot] ?? 0;
      const home = plan.placements[row]!;
      const stand = objectModel(home.kind, home.variant).windows[stay.slot]?.stand;
      if (light <= 0 || !stand) continue;
      const person = state.people[stay.person]!;
      const ageYears = (this.day - person.bornDay) / DAYS_PER_YEAR;
      if (ageYears < 2) continue;
      const figure = figureOf({ key: person.id, female: person.female, ageYears });
      const s = Math.sin(home.heading);
      const c = Math.cos(home.heading);
      const [x, y, z] = stand.at;
      found.push({
        id: person.id,
        light,
        placement: {
          kind: 'person',
          variant: figure.variant,
          structure: null,
          x: home.x + c * x + s * z,
          y: home.y + y,
          z: home.z - s * x + c * z,
          // Whoever does not water the plant turns halfway toward the window.
          heading: home.heading + stand.heading * (figure.watering ? 1 : 0.45),
          scale: figure.scale,
        },
      });
    }
    return found;
  }

  /**
   * Picks a lit front window with a free view, so that the eye can come close.
   * Once nobody is left, it prefers a home of the last people alive.
   */
  private chooseTarget(
    lights: Float32Array,
    stands: (row: number) => boolean,
  ): TargetWindow | null {
    const plan = this.plan!;
    const star = this.facts!.star
      ? starDirection(this.planet!.parameters, this.facts!, this.clock)
      : new Vector3(0, -1, 0);
    let best: TargetWindow | null = null;
    let bestScore = -Infinity;
    plan.placements.forEach((p, row) => {
      if (p.kind !== 'house' || !stands(row)) return;
      const lit = (lights[row * MAX_WINDOW_SLOTS] ?? 0) > 0;
      const sin = Math.sin(p.heading);
      const cos = Math.cos(p.heading);
      let blocked = 0;
      for (const [index, other] of plan.placements.entries()) {
        if (
          other === p ||
          !stands(index) ||
          other.kind === 'lifting-envelope' ||
          other.kind === 'mast'
        )
          continue;
        const dx = other.x - p.x;
        const dz = other.z - p.z;
        const ahead = dx * sin + dz * cos;
        const aside = Math.abs(dx * cos - dz * sin);
        const model = objectModel(other.kind, other.variant);
        const reach = Math.max(model.width, model.depth) * 0.5 * other.scale;
        if (other.kind === 'platform') {
          // Between decks, the eye needs a wide way in below their envelopes.
          if (ahead > 40 && ahead < 420 && aside < 42 + ahead * 0.22) blocked += 0.8;
        } else if (other.kind === 'boulder') {
          if (ahead > 4 && ahead < 45 && aside < reach + 2.5) blocked += other.scale * 0.5;
        } else if (ahead > 4 && ahead < 130 && aside < reach + 5 + ahead * 0.1) blocked += 1;
      }
      const facing = Math.cos(p.heading - plan.front);
      // A lit window shows best in a wall that the star does not reach.
      const shade = star.y > -0.02 ? -(sin * star.x + cos * star.z) : 0;
      const score =
        (lit ? 6 : 0) +
        this.storyOf(p) -
        blocked * 3 +
        facing * 2 +
        shade * 1.5 -
        Math.hypot(p.x, p.z) * 0.002;
      if (score > bestScore) {
        bestScore = score;
        best = { placement: row, slot: 0 };
      }
    });
    return best;
  }

  /** Person who lives behind the window that the descent ends at. */
  get resident(): number | null {
    if (!this.target || !this.plan) return null;
    const house = this.plan.placements[this.target.placement]!.structure;
    const stay = this.stays.find(
      (s) =>
        s.house === house && s.slot === this.target!.slot && s.from <= this.day && this.day < s.to,
    );
    return stay ? stay.person : null;
  }

  private updatePath(): void {
    const { world, terrain } = this;
    if (!world || !terrain) return;
    const placement = this.target ? this.plan!.placements[this.target.placement]! : null;
    const window = this.target ? this.stage.windowPosition(this.target) : new Vector3(0, 2, 0);
    const heading = placement ? placement.heading : world.front;
    const star = starDirection(this.planet!.parameters, this.facts!, this.clock);
    let orbitHeading = heading + 0.5;
    if (this.facts!.star) {
      // Keep the lit side at the left or right edge, whichever is closer to the window's side.
      const toStar = Math.atan2(star.x, star.z);
      const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
      const left = wrap(toStar - 1.75 - heading);
      const right = wrap(toStar + 1.75 - heading);
      orbitHeading = heading + (Math.abs(left) < Math.abs(right) ? left : right);
    }
    this.path = {
      window,
      heading,
      orbitHeading,
      radius: world.look.radius,
      airTop: world.look.airTop,
      floating: world.look.cloudWorld,
      ground: (x, z) => groundAt(world, terrain, x, z),
    };
  }

  /** Lets the next descent end at whichever window suits this moment best. */
  retarget(): void {
    this.target = null;
    this.refresh();
  }

  pose(aspect: number): EyePose | null {
    if (!this.path) return null;
    const { left, right, top, bottom } = this.covered;
    const width = 1 - left - right;
    const height = 1 - top - bottom;
    const pose = descentPose(this.path, this.position, (aspect * width) / height);
    // The free part of the canvas keeps its full field of view, and the rest continues it.
    const half = Math.tan((pose.fieldOfView * Math.PI) / 360) / height;
    return {
      ...pose,
      fieldOfView: (Math.atan(half) * 360) / Math.PI,
      shift: [
        pose.shift[0] * width - (left - right) / 2 + this.slide * 1.5,
        pose.shift[1] * height + (bottom - top) / -2,
      ],
    };
  }

  render(aspect: number, override?: EyePose): void {
    const pose = override ?? this.pose(aspect);
    if (pose) this.stage.render(pose);
  }
}
