/** Shows one run on one planet at one moment: the only door between the app and the picture. */

import { Vector3 } from 'three';
import { smoothstep } from '../core/math.ts';
import { DAYS_PER_YEAR, type ColonyState } from '../core/colony/types.ts';
import type { Planet } from '../core/planet/parameters.ts';
import { derivePlanet, type PlanetFacts } from '../core/planet/physics.ts';
import { clearOf, descentPose, type DescentPath, type Obstacle } from './descent.ts';
import { objectModel } from './objects/catalog.ts';
import { MAX_WINDOW_SLOTS } from './objects/model.ts';
import { figureOf } from './objects/people.ts';
import { planTraffic, trafficAt, type Walk } from './traffic.ts';
import { facadeVariant } from './objects/facade.ts';
import { companyOf, facadeFor, isMirrored, lifeAtHome, poseOf, roomFor } from './household.ts';
import { NeglectRecord, packNeglect } from './neglect.ts';
import { planSettlement, type Placement, type SettlementPlan } from './settlement.ts';
import { starDirection } from './sky.ts';
import { Stage, type EyePose, type Quality, type TargetWindow } from './stage.ts';
import type { Terrain } from './terrain.ts';
import { assignWindows, windowLights, type Stay } from './windows.ts';
import { fitPattern } from './look.ts';
import { groundAt, shoreAt, terrainOf, type WorldData } from './world.ts';

/** Days that a new structure takes to rise in the picture. */
const RISE_DAYS = 40;
/** How far from the target window rooms are furnished, in meters. */
const SIGHT = 100;
/** Within this distance, families are drawn together, in meters. */
const COMPANY_SIGHT = 45;
/** Score for ending at the home of the last people alive, once nobody is left. */
const STORY = 10;
/** Days before the end after which a last resident counts only about a third as much. */
const STORY_DAYS = 500;

/** Seconds in which the eye turns from one window to another. */
const TURN_SECONDS = 6;
/** Days that a ship stands on its pad, days that it takes to come down or leave, and how high it goes. */
const SHIP_STAY = 420;
const SHIP_DAYS = 25;
const SHIP_TOP = 2600;
/** How far back up the way the eye rises to clear the roofs between two windows. */
const TURN_RISE = 0.24;

/** Something that stands in a lit or dark room. */
interface Inside {
  key: string;
  light: number;
  placement: Placement;
}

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
  private walks: Walk[] = [];
  /** Seconds that the people outside have been walking. */
  private walked = 0;
  /** Days on which a ship came down. */
  private landings: number[] = [];
  private path: DescentPath | null = null;
  /** The way to the window before, while the eye turns from it to the new one. */
  private oldPath: DescentPath | null = null;
  private turned = 1;
  /** Homes that the eye has already been to. */
  private readonly visited = new Set<number>();
  private closeUp = true;
  /** Homes with a lit front window at this moment. */
  litHomes = 0;
  private target: TargetWindow | null = null;
  private day = 0;
  private clock = 0.8;
  private shownKey = '';
  /** Whether the visitor asked for less movement. Then people outside stand still. */
  calm = false;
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

  /**
   * Height of the ship above its pad, or null while there is none. A ship stays until
   * its way home opens, and the last one leaves an empty pad.
   */
  private shipHeight(): number | null {
    const landed = this.landings.findLast((day) => day <= this.day + SHIP_DAYS);
    if (landed === undefined) return null;
    const since = this.day - landed;
    if (since > SHIP_STAY + SHIP_DAYS) return null;
    const away = Math.max(0, -since, since - SHIP_STAY) / SHIP_DAYS;
    return away * away * SHIP_TOP;
  }

  /** Takes the settlement away, because nobody has settled under these conditions. */
  clearRun(): void {
    this.state = null;
    this.plan = null;
    this.oldPath = null;
    this.visited.clear();
    this.litHomes = 0;
    this.target = null;
    this.path = null;
    this.walks = [];
    this.stage.setTraffic([]);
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
        const { wet, aboveSea } = shoreAt(world, terrain, x, z);
        return { y, steep: lean > 5 || aboveSea < 1.2, wet };
      },
      world.look.cloudWorld ? null : fitPattern(world.look.pattern, world.against),
      world.front,
      this.planet.id,
    );
    this.stays = assignWindows(state.people, state.clock.day);
    this.neglect = new NeglectRecord(state);
    this.landings = [
      0,
      ...state.log.filter((event) => event.kind === 'ship-arrived').map((event) => event.day),
    ];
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
      if (placement.kind === 'landing-ship') return this.shipHeight() === null ? 0 : 1;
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
    this.litHomes = plan.placements.reduce(
      (sum, p, row) => sum + (p.kind === 'house' && lights[row * MAX_WINDOW_SLOTS]! > 0 ? 1 : 0),
      0,
    );
    this.target ??= this.chooseTarget(lights, (row) => growthOf(plan.placements[row]!) >= 1);

    const inside = this.households(lights);
    const flying = this.shipHeight();
    const placements = [
      ...plan.placements.map((p) =>
        p.kind === 'landing-ship' && flying ? { ...p, y: p.y + flying } : p,
      ),
      ...inside.map((p) => p.placement),
    ];
    const allLights = new Float32Array(placements.length * MAX_WINDOW_SLOTS);
    allLights.set(lights);
    inside.forEach((p, i) => {
      allLights[(plan.placements.length + i) * MAX_WINDOW_SLOTS] = p.light;
    });

    // Neglect moves in small steps, so that the settlement is not rebuilt for every day.
    const wear = placements.map((p) => this.wearOf(p));
    const key = [
      ...plan.placements.map((p) => {
        if (p.structure === null) return '';
        return `${Math.round(growthOf(p) * 20)}`;
      }),
      flying,
      ...wear,
      ...inside.map(
        ({ key, placement }) => `${key}/${placement.variant}/${placement.scale.toFixed(2)}`,
      ),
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
    const goal = this.target ? plan.placements[this.target.placement]! : { x: 0, z: 0 };
    this.walks = planTraffic(
      state,
      plan,
      this.stays,
      this.day,
      this.facts?.star && !this.planet?.parameters.tidallyLocked ? this.clock : null,
      (x, z) => groundAt(this.world!, this.terrain!, x, z),
      goal,
    );
    this.stage.setTraffic(trafficAt(this.walks, this.walked));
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

  private facade(houseVariant: number): number {
    const style = facadeFor(this.facts!, this.world!.look.cloudWorld);
    return facadeVariant(style, isMirrored(houseVariant));
  }

  /** Furnishes the homes around the target window, and stands those who are awake in their rooms. */
  private households(lights: Float32Array): Inside[] {
    const { state, plan, target } = this;
    if (!state || !plan || !target || !this.closeUp) return [];
    const center = plan.placements[target.placement]!;
    const homes = new Map<number, { row: number; away: number; stays: Stay[]; last?: Stay }>();
    plan.placements.forEach((p, row) => {
      if (p.kind !== 'house' || p.structure === null) return;
      const away = Math.hypot(p.x - center.x, p.z - center.z);
      if (away < SIGHT) homes.set(p.structure, { row, away, stays: [] });
    });
    for (const stay of this.stays) {
      const home = homes.get(stay.house);
      if (!home || this.day < stay.from) continue;
      if (this.day < stay.to) home.stays.push(stay);
      else if (stay.slot === 0 && stay.to > (home.last?.to ?? 0)) home.last = stay;
    }
    const sample = state.history.findLast((line) => line.day <= this.day);
    const found: Inside[] = [];
    for (const { row, away, stays, last } of homes.values()) {
      const lit = (stay: Stay): boolean => lights[row * MAX_WINDOW_SLOTS + stay.slot]! > 0;
      const resident = stays.find((stay) => stay.slot === 0);
      const owner = state.people[(resident ?? last)?.person ?? -1];
      if (!owner) continue;
      const home = plan.placements[row]!;
      const light = lights[row * MAX_WINDOW_SLOTS]!;
      const life = lifeAtHome(sample, resident !== undefined);
      const awake = stays.filter(lit).map((stay) => stay.person);
      const family = stays.filter(({ person }) =>
        [owner.partner, ...owner.children, ...(owner.parents ?? [])].includes(person),
      ).length;
      const room = roomFor(owner, family, home.variant, life);
      const { x, y, z, heading, structure } = home;
      const place = { x, y, z, heading, structure };
      found.push({
        key: `room ${row}`,
        light,
        placement: { ...place, kind: 'belongings', variant: room, scale: 1 },
      });
      found.push({
        key: `front ${row}`,
        light,
        placement: { ...place, kind: 'facade', variant: this.facade(home.variant), scale: 1 },
      });
      if (!resident || light <= 0) continue;
      const company = away < COMPANY_SIGHT ? companyOf(state, owner, awake, this.day) : [];
      const model = objectModel('belongings', room);
      const sin = Math.sin(home.heading);
      const cos = Math.cos(home.heading);
      for (const [i, id] of [owner.id, ...company].entries()) {
        const stand = model.stands?.[i];
        const person = state.people[id]!;
        const ageYears = (this.day - person.bornDay) / DAYS_PER_YEAR;
        if (!stand || ageYears < 2) continue;
        const pose = poseOf(
          person,
          { first: i === 0, company: company.length > 0, bench: !model.stands![0]!.seated },
          life,
          ageYears,
        );
        const figure = figureOf({ key: id, female: person.female, ageYears }, pose, stand.seated);
        const [dx, dy, dz] = stand.at;
        found.push({
          key: `person ${id}`,
          light,
          placement: {
            kind: 'person',
            variant: figure.variant,
            structure: null,
            x: x + cos * dx + sin * dz,
            y: y + dy,
            z: z - sin * dx + cos * dz,
            heading: heading + stand.heading,
            scale: figure.scale,
          },
        });
      }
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
        (lit ? 12 : 0) +
        this.storyOf(p) -
        (this.visited.has(row) ? 20 : 0) -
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
    const obstacles: Obstacle[] = [];
    if (!world.look.cloudWorld)
      this.plan?.placements.forEach((p) => {
        if (p === placement || Math.hypot(p.x - window.x, p.z - window.z) > 900) return;
        if (p.kind === 'boulder' || p.kind === 'mast' || p.kind === 'wind-turbine') return;
        const model = objectModel(p.kind, p.variant);
        // The ship comes and goes, so the eye always leaves it room.
        obstacles.push({
          x: p.x,
          z: p.z,
          radius: Math.max(model.width, model.depth) * 0.5,
          top: p.y + model.height,
        });
      });
    this.path = clearOf(obstacles, {
      window,
      heading,
      orbitHeading,
      radius: world.look.radius,
      airTop: world.look.airTop,
      floating: world.look.cloudWorld,
      ground: (x, z) => groundAt(world, terrain, x, z),
    });
  }

  /**
   * Lets the descent end at whichever window suits this moment best. The eye turns
   * there within a few seconds, wherever it is. With `another`, it leaves the window it knows.
   */
  retarget(another = false): void {
    if (this.target) {
      // Whoever has seen every home starts over.
      if (this.visited.size >= this.litHomes) this.visited.clear();
      if (another) this.visited.add(this.target.placement);
    }
    const before = this.position > 0.02 ? this.path : null;
    this.target = null;
    this.refresh();
    this.oldPath = before;
    this.turned = before ? 0 : 1;
  }

  /** Whether rooms are furnished. Set it before the eye goes down, because it takes a moment. */
  set furnished(wanted: boolean) {
    if (wanted === this.closeUp) return;
    this.closeUp = wanted;
    this.refresh();
  }

  /** Lets seconds pass for the eye and for the people outside. Returns whether anything moved. */
  advance(seconds: number): boolean {
    // People outside are too small to be seen from high above.
    const walking = this.walks.length > 0 && this.position > 0.4 && !this.calm;
    if (walking) {
      // Nobody sees a shadow lag by a step, and redrawing all of them takes time.
      const step = Math.floor(this.walked * 7);
      this.walked += seconds;
      const stepped = Math.floor(this.walked * 7) > step;
      this.stage.setTraffic(trafficAt(this.walks, this.walked), stepped);
    }
    if (this.turned >= 1) return walking;
    this.turned = Math.min(1, this.turned + seconds / TURN_SECONDS);
    if (this.turned >= 1) this.oldPath = null;
    return true;
  }

  /** The person who lived behind the target window last, once the room is empty. */
  get lastResident(): number | null {
    if (!this.target || !this.plan) return null;
    const house = this.plan.placements[this.target.placement]!.structure;
    let last: Stay | null = null;
    for (const stay of this.stays) {
      if (stay.house !== house || stay.slot !== this.target.slot || stay.to > this.day) continue;
      if (!last || stay.to > last.to) last = stay;
    }
    return last?.person ?? null;
  }

  pose(aspect: number): EyePose | null {
    if (!this.path) return null;
    const { left, right, top, bottom } = this.covered;
    const width = 1 - left - right;
    const height = 1 - top - bottom;
    const free = (aspect * width) / height;
    const rise = this.oldPath
      ? TURN_RISE * this.position * Math.sin(Math.PI * this.turned) ** 2
      : 0;
    const pose = descentPose(this.path, this.position - rise, free);
    if (this.oldPath) {
      const old = descentPose(this.oldPath, this.position - rise, free);
      const k = 1 - smoothstep(0, 1, this.turned);
      pose.position.lerp(old.position, k);
      pose.target.lerp(old.target, k);
    }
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
