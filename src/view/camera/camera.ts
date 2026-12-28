/**
 * The eye that a visitor moves by hand: turn, slide, come nearer, go somewhere, stay with somebody.
 *
 * It knows nothing about pages and pointers; `gestures.ts` binds those. `ColonyView` asks it for the
 * eye of each picture while it is free. The way down that the page flies as a film lies beside it,
 * and each can take over from the other in the middle of a move.
 */

import { Quaternion, Matrix4, Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../../core/math.ts';
import { fieldOfViewFor } from '../orbit-view.ts';
import type { OutwardPath } from '../outward.ts';
import type { EyePose, RidesWith } from '../stage.ts';
import { beyond, outsideShare, swing, widest } from './beyond.ts';
import { flight, type Flight } from './flight.ts';
import { besideWall, riseAt, riseOver, STEPS } from './over-roofs.ts';
import {
  carry,
  copyOf,
  eyeOf,
  headingOf,
  leastSteep,
  square,
  turnBy,
  usualSteep,
  type Eye,
  type Orbit,
  steepOf,
} from './orbit.ts';

/** A place in the picture, as shares of its width and height from the top left corner. */
export interface Spot {
  x: number;
  y: number;
}

/** Something that the eye may not go through: a block that stands on the ground. */
export interface Wall {
  x: number;
  y: number;
  z: number;
  heading: number;
  width: number;
  height: number;
  depth: number;
  /** Whether it hangs in the air, so that the eye may also pass below it. */
  hangs?: boolean;
}

/** Where something is that the eye goes to or stays with. */
export interface Whereabouts {
  position: Vector3;
  /** Height of the picture that shows it well, in meters. */
  size: number;
  /** Direction that it faces, as an angle around y, if one should see it from the front. */
  facing?: number;
  /** All that should be in the picture, instead of one place. `size` is then the least height. */
  among?: readonly Vector3[];
}

/** What the eye can go to. Places are meters east and south of the middle of the town. */
export type CameraTarget =
  | 'town'
  | 'planet'
  | 'system'
  | { person: number }
  | { structure: number }
  | { x: number; z: number; size?: number };

export type CameraScale = 'window' | 'home' | 'town' | 'land' | 'planet' | 'system';

export interface CameraPlace {
  scale: CameraScale;
  /** Height of the eye above the ground, in meters of the picture. */
  height: number;
  /** Height of the picture where the eye looks, in meters. */
  size: number;
  /** Direction in which it looks, clockwise from north, in radians. */
  heading: number;
  followed: CameraTarget | null;
  /** The place on the ground that a free eye looks at, or null while the film has it. */
  focus: Vector3 | null;
}

/** What the camera has to know about the world around it. `ColonyView` answers. */
export interface Surroundings {
  center: Vector3;
  radius: number;
  airTop: number;
  /** Distance of the ground from the center in a direction. Finer than `spacing` meters is left out. */
  ground: (up: Vector3, spacing: number) => number;
  /** Height of the smallest picture that the ground there is good for, in meters. */
  finest: (up: Vector3) => number;
  walls: () => readonly Wall[];
  /** The way out, or null while there is none. */
  beyond: () => OutwardPath | null;
  whereIs: (target: CameraTarget) => Whereabouts | null;
  /** What a visitor means who takes the eye now, if it is not what the film looks at. */
  meant?: () => Vector3 | null;
  /** The eye of the film at this moment. */
  film: (aspect: number) => EyePose | null;
}

/** Room between the eye and the ground, in meters. */
const HEADROOM = 1.6;
/** Room above a roof, and how far from a wall the eye begins to rise over it, in meters. */
const OVER_ROOF = 1.6;
const BESIDE_WALL = 2.6;
/** The eye never comes closer than for a picture of this height, in meters. */
const CLOSEST = 1.9;
/** Share of the places at each side that may run out of a picture of all of them. */
const LEFT_OUT = 0.02;
/** Room around them. What is close to the eye is larger than what is far, and roofs stand up. */
const MARGIN = 1.32;
/** What the film looks at counts as lying on the ground if it is this close to it, in meters. */
const NEAR_GROUND = 30;
/** How fast the eye follows what a visitor asks for, per second. */
const ZOOMS = 9;
const FOLLOWS = 5;
const SETTLES = 7;
/** How fast the eye comes down from over the roofs once somebody has ended its flight, per second. */
const SINKS = 1.2;
/** How fast a push dies down once nobody holds the ground, per second. */
const RUNS_OUT = 3.6;
/**
 * Whoever comes nearer to a town ends with something of it in the picture. The nearest wall may be so far
 * from its middle, in heights of the picture. Larger pictures than `below` meters are left alone.
 */
const IN_SIGHT = { near: 0.5, far: 1, below: 1500 };
/** Seconds in which the eye goes over from the film to the hand. */
const HANDOVER = 0.9;
/** Share of its flight back from which on the eye goes over to the film. */
export const FILM_FROM = 0.55;
/** What a held key does in one second: shares of the picture, radians, and powers of e. */
const STEER = { slide: 0.85, turn: 1.1, tilt: 0.7, nearer: 1.3 };
/** No hand moves the picture faster than this, in its own heights per second. */
const FASTEST = 6;

/** What keys that are held down ask for, each from -1 to 1. */
export interface Steering {
  right: number;
  ahead: number;
  turn: number;
  tilt: number;
  nearer: number;
}
const STILL: Steering = { right: 0, ahead: 0, turn: 0, tilt: 0, nearer: 0 };

/** The difference between two eyes, so that one can melt into the other. */
interface Seam {
  offset: Vector3;
  turn: Quaternion;
  lens: number;
  shift: readonly [number, number];
  size: number;
  left: number;
}

interface Held {
  spot: Spot;
  /** The point of the ground under the finger, from the center. */
  point: Vector3;
}

export class ViewCamera {
  /** Called when the camera goes free or goes back to the film, and when it follows somebody else. */
  onChange: () => void = () => {};
  /** Whether the visitor asked for less movement. Then the eye is there at once. */
  calm = false;
  private world: Surroundings | null = null;
  private free = false;
  private orbit: Orbit = blank();
  /** Distance of the ground below the middle of the picture from the center, as the eye takes it. */
  private floor = 1;
  /** Height that the eye has been lifted by, over roofs and hills. */
  private wanted = 1;
  private zoomAt: Held | null = null;
  private held: Held | null = null;
  private push = { axis: new Vector3(0, 1, 0), speed: 0, turn: 0, tilt: 0 };
  private moved = { angle: 0, turn: 0, tilt: 0 };
  private steering: Steering = STILL;
  private steered: Steering = { ...STILL };
  private flying: {
    flight: Flight;
    passed: number;
    goal: CameraTarget | null;
    /** How far it rises over the roofs on its way. */
    rise: Float32Array | null;
  } | null = null;
  /** What is left of the rise of a flight that somebody has ended halfway, in meters. */
  private lifted = 0;
  private followed: CameraTarget | null = null;
  private seam: Seam | null = null;
  private returning = false;
  private aspect = 1.6;

  /** Whether the visitor holds the eye, and not the film. */
  get isFree(): boolean {
    return this.free;
  }

  /** Whether the eye flies to something that it has been sent to. */
  get isFlying(): boolean {
    return this.flying !== null;
  }

  /** Whether the eye is on its way back to the film. */
  get isReturning(): boolean {
    return this.returning;
  }

  /** How far the eye has come back to the film, from 0 where it sets off to 1 once it is there. */
  get returned(): number {
    if (!this.free) return 1;
    const { flying } = this;
    return this.returning && flying ? Math.min(1, flying.passed / flying.flight.seconds) : 0;
  }

  /** Where a free eye is, or null while the film has it. */
  get standsAt(): Vector3 | null {
    return this.free && this.world ? this.eye(this.aspect).position : null;
  }

  /** A place of the whole canvas as one of the part that nothing covers. See `covered` of the view. */
  spotIn: (x: number, y: number) => Spot = (x, y) => ({ x, y });

  /** Where the eye is and what it sees. */
  get at(): CameraPlace {
    const { orbit, world } = this;
    const radius = world?.radius ?? 1;
    const { size } = orbit;
    const far = orbit.up.distanceTo(TOWN_UP) * radius;
    const scale: CameraScale =
      size < 5
        ? 'window'
        : size < 40
          ? 'home'
          : size < 3000 && far < 1500 + size
            ? 'town'
            : size < 0.5 * radius
              ? 'land'
              : size < 5 * radius
                ? 'planet'
                : 'system';
    const heightNow = (): number => this.height;
    return {
      scale,
      // Finding it looks at every wall, and most of those who ask for every picture do not need it.
      get height() {
        return heightNow();
      },
      size,
      heading: headingOf(orbit),
      followed: this.followed,
      focus: this.focus,
    };
  }

  private get height(): number {
    const { world } = this;
    return world ? this.eye(this.aspect).position.distanceTo(world.center) - this.floor : 0;
  }

  /** The place on the ground that the eye looks at, or null while it belongs to the film. */
  get focus(): Vector3 | null {
    if (!this.free || !this.world) return null;
    return this.world.center.clone().addScaledVector(this.orbit.up, this.floor);
  }

  /** Whether nobody moves the eye just now, and nothing carries it on. */
  get isAtRest(): boolean {
    const { push, steered } = this;
    return (
      !this.flying &&
      !this.held &&
      push.speed === 0 &&
      push.turn === 0 &&
      push.tilt === 0 &&
      Object.values(steered).every((share) => Math.abs(share) < 0.01) &&
      Math.abs(Math.log(this.wanted / this.orbit.size)) < 0.01
    );
  }

  /** Turns with the fixed stars by an angle while the years pass, as far out as they are seen. */
  carry(angle: number): void {
    const path = this.free && angle !== 0 ? this.world?.beyond() : null;
    if (path) this.orbit.round -= angle * outsideShare(path, this.orbit.size);
  }

  /** Comes to another world, or lets go of the last one. The film has the eye then. */
  setWorld(world: Surroundings | null): void {
    this.world = world;
    this.orbit = blank();
    this.stop();
    this.lifted = 0;
    this.seam = null;
    this.followed = null;
    const wasFree = this.free;
    this.free = false;
    this.returning = false;
    if (wasFree) this.onChange();
  }

  /** Takes the eye out of the film, where it is just now. Every gesture does this by itself. */
  take(): void {
    if (!this.world) return;
    if (this.free) {
      if (!this.returning) return;
      // Near the end of its way back, the picture is the film's already.
      const shown = this.returned > FILM_FROM ? this.pose(this.aspect) : null;
      this.interrupt();
      if (shown) this.begin(shown, shown.target);
    } else {
      const film = this.world.film(this.aspect);
      if (!film) return;
      this.begin(film, this.world.meant?.() ?? film.target);
    }
    this.onChange();
  }

  /** Goes on from a picture of the film, which looks at `target`. */
  private begin(film: EyePose, target: Vector3): void {
    this.orbit = this.fit({ ...film, target });
    this.wanted = this.orbit.size;
    this.free = true;
    this.lifted = 0;
    this.settle();
    this.seam = this.seamTo(film);
  }

  /** Puts the eye somewhere at once, for tools. Angles are in degrees, clockwise from north. */
  place(x: number, z: number, size: number, heading: number, lean = 0): void {
    const { world } = this;
    if (!world) return;
    this.stop();
    this.lifted = 0;
    this.seam = null;
    this.free = true;
    const up = new Vector3(x, 0, z).sub(world.center).normalize();
    const angle = (heading * Math.PI) / 180;
    const orbit: Orbit = {
      ...blank(),
      up,
      ahead: new Vector3(Math.sin(angle), 0, -Math.cos(angle)),
      size,
      lean: (lean * Math.PI) / 180,
    };
    square(orbit);
    this.orbit = orbit;
    this.wanted = size;
    this.settle();
  }

  /** Gives the eye back to the film at once, for tools. */
  leave(): void {
    this.stop();
    this.lifted = 0;
    this.free = false;
    this.seam = null;
  }

  /** Gives the eye back to the film. It flies there. */
  release(): void {
    if (!this.free || this.returning || !this.world) return;
    const film = this.world.film(this.aspect);
    this.stop();
    // Whoever hears that nobody is followed any more has to know that no hand has done it.
    this.returning = true;
    this.setFollowed(null);
    if (!film || this.calm) {
      this.returning = false;
      this.free = false;
      this.lifted = 0;
      this.onChange();
      return;
    }
    this.fly(this.fit(film), null, 1.3);
    this.returning = true;
  }

  /** Slides over the ground by shares of the picture's height: what lies on the right comes nearer. */
  slide(right: number, ahead: number): void {
    this.take();
    this.interrupt();
    this.setFollowed(null);
    this.slideBy(right, ahead);
  }

  /** Turns around what is in the middle, and looks down more steeply, both in radians. */
  turn(angle: number, tilt = 0): void {
    this.take();
    this.interrupt();
    this.turnEye(angle, tilt);
    this.moved.turn += angle;
    this.moved.tilt += tilt;
  }

  /** Comes nearer by a factor, toward what lies under `spot`. Below 1, the eye goes away. */
  nearer(factor: number, spot?: Spot): void {
    this.take();
    this.interrupt();
    if (!this.world) return;
    const point = spot && !this.followed ? this.under(spot) : null;
    this.zoomAt = point && spot ? { spot, point } : null;
    this.wanted = this.within(this.wanted / factor);
  }

  /** Takes hold of the ground under a finger. It stays there until `drop`. */
  grab(spot: Spot): void {
    this.take();
    this.interrupt();
    this.zoomAt = null;
    const point = this.under(spot);
    this.held = point && { spot, point };
    this.moved = { angle: 0, turn: 0, tilt: 0 };
  }

  /** Moves the finger that holds the ground. */
  drag(spot: Spot): void {
    if (!this.held) return;
    this.setFollowed(null);
    this.held.spot = spot;
    this.pull(this.held);
  }

  /** Lets go. With `runsOn`, the ground runs on for a moment. */
  drop(runsOn = true): void {
    this.held = null;
    if (!runsOn || this.calm) this.push = { ...this.push, speed: 0, turn: 0, tilt: 0 };
  }

  /** What keys that are held down ask for, until they say something else. */
  steer(steering: Partial<Steering>): void {
    const next = { ...STILL, ...steering };
    if (Object.values(next).some((value) => value !== 0)) {
      this.take();
      this.interrupt();
      if (next.right !== 0 || next.ahead !== 0) this.setFollowed(null);
    }
    this.steering = next;
  }

  /** Flies to a place, a building, or a person. Returns whether there is such a thing now. */
  goTo(target: CameraTarget): boolean {
    this.take();
    const goal = this.orbitFor(target);
    if (!goal) return false;
    this.setFollowed(null);
    this.returning = false;
    this.fly(goal, target);
    return true;
  }

  /** Flies to the place under a spot of the picture, and comes nearer by a factor. */
  leapTo(spot: Spot, factor: number): void {
    this.take();
    const point = this.world && this.under(spot);
    if (!point) return;
    const goal = copyOf(this.orbit);
    carry(goal, goal.up, point.normalize());
    goal.lift = 0;
    goal.size = this.within(goal.size / factor);
    this.keepTown(goal, this.orbit.size, this.townFrom(this.orbit));
    this.setFollowed(null);
    this.returning = false;
    this.fly(goal, null, 1.4);
  }

  /** Flies to somebody or something and stays with them. Null lets them go. */
  follow(target: CameraTarget | null): boolean {
    if (target === null) {
      this.setFollowed(null);
      return true;
    }
    if (!this.goTo(target)) return false;
    this.setFollowed(target);
    return true;
  }

  /** Lets seconds pass. Returns whether the eye moved. */
  advance(seconds: number): boolean {
    const { world, orbit } = this;
    if (!this.free || !world || seconds <= 0) return false;
    let moving = false;
    if (this.seam) {
      this.seam.left -= seconds / HANDOVER;
      if (this.seam.left <= 0) this.seam = null;
      moving = true;
    }
    if (this.lifted > 0) {
      const left = this.calm ? 0 : this.lifted * Math.exp(-seconds * SINKS);
      this.lifted = left < 0.01 ? 0 : left;
      moving = true;
    }
    if (this.flying) {
      this.flyOn(seconds);
      return true;
    }
    const { push, held } = this;
    if (held) {
      this.pull(held);
      // How fast the hand was in the last moments, for when it lets go.
      const keep = Math.exp(-seconds * 18);
      push.speed = lerp(this.moved.angle / seconds, push.speed, keep);
    } else if (push.speed !== 0) {
      const most = (FASTEST * orbit.size) / world.radius;
      push.speed = clamp(push.speed, -most, most) * Math.exp(-seconds * RUNS_OUT);
      if (Math.abs(push.speed) * world.radius < orbit.size * 0.004) push.speed = 0;
      this.turnGlobe(push.axis, push.speed * seconds);
      moving = true;
    }
    if (this.moved.turn !== 0 || this.moved.tilt !== 0) {
      const keep = Math.exp(-seconds * 18);
      push.turn = lerp(this.moved.turn / seconds, push.turn, keep);
      push.tilt = lerp(this.moved.tilt / seconds, push.tilt, keep);
      moving = true;
    } else if (push.turn !== 0 || push.tilt !== 0) {
      const left = this.calm ? 0 : Math.exp(-seconds * RUNS_OUT * 1.4);
      push.turn = Math.abs(push.turn * left) < 0.004 ? 0 : push.turn * left;
      push.tilt = Math.abs(push.tilt * left) < 0.004 ? 0 : push.tilt * left;
      this.turnEye(push.turn * seconds, push.tilt * seconds);
      moving = true;
    }
    this.moved = { angle: 0, turn: 0, tilt: 0 };
    if (this.steerOn(seconds)) moving = true;

    this.wanted = this.within(this.wanted);
    if (Math.abs(Math.log(this.wanted / orbit.size)) > 1e-4) {
      const share = this.calm ? 1 : 1 - Math.exp(-seconds * ZOOMS);
      const [before, town] = [orbit.size, this.followed ? null : this.townFrom(orbit)];
      orbit.size = Math.exp(lerp(Math.log(orbit.size), Math.log(this.wanted), share));
      if (this.zoomAt) this.pull(this.zoomAt, this.wanted < orbit.size * 1.0001 ? 1 : 0.6);
      if (this.keepTown(orbit, before, town) && this.zoomAt)
        this.zoomAt.point = this.under(this.zoomAt.spot) ?? this.zoomAt.point;
      moving = true;
    } else this.zoomAt = null;
    if (this.stayWith(seconds)) moving = true;
    if (this.sinkOnto(1 - Math.exp(-seconds * SETTLES))) moving = true;
    return moving;
  }

  /** The eye of this picture. Call it only while the camera is free. */
  pose(aspect: number): EyePose | null {
    const { world, orbit } = this;
    this.aspect = aspect;
    if (!world) return null;
    const eye = this.eye(aspect);
    const pose = this.poseOf(eye);
    if (this.returning && this.flying) {
      const film = world.film(aspect);
      return film ? mixed(pose, film, smoothstep(FILM_FROM, 1, this.returned)) : pose;
    }
    const { seam } = this;
    if (!seam) return pose;
    const share = smoothstep(0, 1, seam.left);
    const turn = new Quaternion().slerp(seam.turn, share);
    const look = eye.look.clone().applyQuaternion(turn);
    pose.position.addScaledVector(seam.offset, (share * orbit.size) / seam.size);
    return {
      ...pose,
      target: look.multiplyScalar(eye.distance).add(pose.position),
      up: eye.up.clone().applyQuaternion(turn),
      fieldOfView: pose.fieldOfView * Math.pow(seam.lens, share),
      shift: [seam.shift[0] * share, seam.shift[1] * share],
      // The light and the clouds go over from the film as softly as the eye does.
      ...(pose.hand && { hand: { ...pose.hand, share: 1 - share } }),
    };
  }

  // What moves the eye.

  private setFollowed(target: CameraTarget | null): void {
    if (this.followed === target) return;
    this.followed = target;
    this.onChange();
  }

  /** Whoever takes hold of the eye ends its flight and its own runs. */
  private interrupt(): void {
    if (this.flying) this.wanted = this.orbit.size;
    this.lifted = this.riseNow;
    this.flying = null;
    this.returning = false;
    this.push = { ...this.push, speed: 0, turn: 0, tilt: 0 };
  }

  private stop(): void {
    this.interrupt();
    this.held = null;
    this.zoomAt = null;
    this.steering = STILL;
    this.steered = { ...STILL };
  }

  private fly(goal: Orbit, target: CameraTarget | null, hurry = 1): void {
    this.stop();
    if (this.calm) {
      this.orbit = goal;
      this.wanted = goal.size;
      this.settle();
      return;
    }
    const way = flight(this.orbit, goal, this.world!.radius, hurry);
    this.flying = { flight: way, passed: 0, goal: target, rise: this.riseOn(way) };
  }

  /** How far the eye is above its way now, for the roofs. */
  private get riseNow(): number {
    const { flying, lifted } = this;
    if (!flying) return lifted;
    return Math.max(lifted, riseAt(flying.rise, flying.passed / flying.flight.seconds));
  }

  /** Looks for roofs below a flight before it begins. */
  private riseOn(way: Flight): Float32Array | null {
    const world = this.world!;
    const walls = world.walls();
    if (walls.length === 0) return null;
    const places = Array.from({ length: STEPS + 1 }, (_, k) => {
      const orbit = way.at(k / STEPS);
      const floor = world.ground(orbit.up, Math.max(2, orbit.size / 24));
      const middle = world.center.clone().addScaledVector(orbit.up, floor + orbit.lift);
      return eyeOf(orbit, middle, world.radius, this.aspect).position;
    });
    return riseOver(places, walls);
  }

  private flyOn(seconds: number): void {
    const flying = this.flying!;
    flying.passed += seconds;
    const share = Math.min(1, flying.passed / flying.flight.seconds);
    this.orbit = flying.flight.at(share);
    this.wanted = this.orbit.size;
    this.sinkOnto(1 - Math.exp(-seconds * SETTLES * 2));
    if (share < 1) return;
    this.flying = null;
    if (!this.returning) return;
    this.returning = false;
    this.free = false;
    this.lifted = 0;
    this.onChange();
  }

  /** Stays with whoever is followed. A visitor may turn and come nearer meanwhile. */
  private stayWith(seconds: number): boolean {
    const { world, followed, orbit } = this;
    if (!world || !followed) return false;
    const there = world.whereIs(followed);
    // Somebody who has gone in or away for a moment is not lost: the eye waits where it is.
    if (!there) return false;
    const goal = there.position.clone().sub(world.center);
    const lift = goal.length() - world.ground(goal.clone().normalize(), 2);
    const share = 1 - Math.exp(-seconds * FOLLOWS);
    const angle = orbit.up.angleTo(goal);
    const far = angle * world.radius;
    if (far < 0.004 && Math.abs(lift - orbit.lift) < 0.004) return false;
    const up = swing(orbit.up, goal.normalize(), share);
    carry(orbit, orbit.up.clone(), up);
    orbit.lift = lerp(orbit.lift, lift, share);
    return true;
  }

  private steerOn(seconds: number): boolean {
    const { steering, steered } = this;
    const share = this.calm ? 1 : 1 - Math.exp(-seconds * 8);
    let any = false;
    for (const key of Object.keys(steered) as (keyof Steering)[]) {
      steered[key] = lerp(steered[key], steering[key], share);
      if (Math.abs(steered[key]) < 0.002 && steering[key] === 0) steered[key] = 0;
      if (steered[key] !== 0) any = true;
    }
    if (!any) return false;
    this.slideBy(steered.right * STEER.slide * seconds, steered.ahead * STEER.slide * seconds);
    this.turnEye(steered.turn * STEER.turn * seconds, steered.tilt * STEER.tilt * seconds);
    if (steered.nearer !== 0)
      this.wanted = this.within(this.wanted * Math.exp(-steered.nearer * STEER.nearer * seconds));
    return true;
  }

  /** How far the eye has left the world for the system, from 0 to 1. */
  private get outside(): number {
    const path = this.world?.beyond();
    return path ? outsideShare(path, this.orbit.size) : 0;
  }

  private slideBy(right: number, ahead: number): void {
    const { orbit, world } = this;
    if (!world) return;
    const { outside } = this;
    orbit.round += 1.6 * right * outside;
    orbit.over = clamp(orbit.over - 1.2 * ahead * outside, -1.4, 0.65);
    if (outside >= 1) return;
    const side = new Vector3().crossVectors(orbit.ahead, orbit.up);
    const way = side.multiplyScalar(right).addScaledVector(orbit.ahead, ahead);
    const length = way.length();
    if (length === 0) return;
    // From afar the globe turns as if a hand lay on it, and no faster.
    const angle = Math.min((length * orbit.size) / world.radius, 1.4 * length) * (1 - outside);
    const axis = new Vector3().crossVectors(orbit.up, way).normalize();
    this.turnGlobe(axis, angle);
  }

  private turnGlobe(axis: Vector3, angle: number): void {
    turnBy(this.orbit, axis, angle);
  }

  private turnEye(angle: number, tilt: number): void {
    const { orbit, world } = this;
    if (!world) return;
    const { outside } = this;
    orbit.round -= angle * outside;
    orbit.over = clamp(orbit.over + tilt * outside, -1.4, 0.65);
    orbit.ahead.applyAxisAngle(orbit.up, -angle * (1 - outside));
    square(orbit);
    const usual = usualSteep(orbit.size, world.radius);
    const steep = clamp(
      usual + orbit.lean + tilt * (1 - outside),
      leastSteep(orbit.size, world.radius),
      Math.PI / 2,
    );
    // What is beyond the end is forgotten, so that the way back begins at once.
    orbit.lean = steep - usual;
  }

  /** Brings the point that a finger holds back under it. */
  private pull({ spot, point }: Held, most = 1): void {
    const { orbit, world } = this;
    if (!world) return;
    const { outside } = this;
    const now = this.onBall(spot, point.length());
    if (!now) return;
    const before = orbit.up.clone();
    const reach = (1.5 * orbit.size) / world.radius;
    const angle = now.angleTo(point);
    if (angle < 1e-13) return;
    const share = Math.min(1, reach / angle) * most * (1 - outside);
    const { axis } = carry(orbit, now, swingTo(now, point, share));
    if (this.held) {
      this.push.axis = axis;
      this.moved.angle += before.angleTo(orbit.up);
    }
    if (outside > 0 && this.held) {
      // The system has no ground to hold, so it turns with the finger.
      const last = this.lastSpot ?? spot;
      orbit.round -= 3.2 * (spot.x - last.x) * outside;
      orbit.over = clamp(orbit.over + 2.2 * (spot.y - last.y) * outside, -1.4, 0.65);
    }
    this.lastSpot = spot;
  }
  private lastSpot: Spot | null = null;

  /** The nearest wall to the middle of the picture: how far it is, and the way there in meters. */
  private townFrom({ up, size }: Orbit): { gap: number; x: number; z: number } | null {
    const { world, floor } = this;
    if (!world || size > IN_SIGHT.below) return null;
    let nearest: { gap: number; x: number; z: number } | null = null;
    for (const wall of world.walls()) {
      const [x, z] = wayTo(wall, up.x * floor, up.z * floor);
      const gap = Math.hypot(x, z);
      if (!nearest || gap < nearest.gap) nearest = { gap, x, z };
    }
    return nearest;
  }

  /**
   * Moves the middle of a picture that has come nearer, so that it does not leave the town behind: what lies
   * under a pointer beside a house is often a slope far behind it. Whoever has begun out in the land is
   * free. `before` and `town` are the size and the nearest wall from before.
   */
  private keepTown(orbit: Orbit, before: number, town: { gap: number } | null): boolean {
    const share = (town?.gap ?? Infinity) / before;
    if (share > IN_SIGHT.far || orbit.size >= before) return false;
    // A house at the edge of the picture comes toward the middle little by little.
    const most = Math.max(IN_SIGHT.near, share * Math.sqrt(orbit.size / before)) * orbit.size;
    const now = this.townFrom(orbit);
    if (!now || now.gap <= most) return false;
    const by = 1 - most / now.gap;
    const to = orbit.up.clone().multiplyScalar(this.floor);
    carry(orbit, orbit.up.clone(), to.add(new Vector3(now.x * by, 0, now.z * by)).normalize());
    return true;
  }

  private within(size: number): number {
    const { world, orbit } = this;
    if (!world) return size;
    const path = world.beyond();
    const most = path ? widest(path) : 2.4 * world.radius;
    return clamp(size, Math.max(CLOSEST, world.finest(orbit.up)), most);
  }

  // Where the eye is.

  /** Takes the height of the ground at once. */
  private settle(): void {
    this.sinkOnto(1);
  }

  /** Follows the ground below the middle of the picture. A large picture knows no small hills. */
  private sinkOnto(share: number): boolean {
    const { world, orbit } = this;
    if (!world) return false;
    const goal = world.ground(orbit.up, Math.max(2, orbit.size / 24));
    const missing = goal - this.floor;
    if (Math.abs(missing) < orbit.size * 2e-5) return false;
    this.floor += missing * share;
    return true;
  }

  private eye(aspect: number): Eye {
    const { orbit } = this;
    const world = this.world!;
    const middle = world.center.clone().addScaledVector(orbit.up, this.floor + orbit.lift);
    const near = eyeOf(orbit, middle, world.radius, aspect);
    if (orbit.size < 0.4 * world.radius) this.clear(near, middle);
    const path = world.beyond();
    return path ? beyond(near, orbit, path) : near;
  }

  /** Lifts the eye out of hills and over roofs. It goes on looking at the same place. */
  private clear(eye: Eye, middle: Vector3): void {
    const world = this.world!;
    const from = eye.position.clone().sub(world.center);
    const away = from.length();
    const up = from.clone().divideScalar(away);
    const floor = world.ground(up, 2) + HEADROOM;
    const soft = Math.min(12, eye.distance * 0.12);
    const missing = floor - away;
    let rise = missing > soft ? missing : missing > -soft ? (missing + soft) ** 2 / (4 * soft) : 0;
    let fall = 0;
    rise = Math.max(rise, this.riseNow);
    if (eye.position.lengthSq() < 4e6)
      for (const wall of world.walls()) {
        const gap = besideWall(wall, eye.position);
        if (gap >= BESIDE_WALL) continue;
        const isBelow = wall.hangs && eye.position.y < wall.y + wall.height / 2;
        if (isBelow) {
          const under = eye.position.y - (wall.y - OVER_ROOF);
          if (under > 0) fall = Math.max(fall, under * smoothstep(BESIDE_WALL, 0.8, gap));
          continue;
        }
        const over = wall.y + wall.height + OVER_ROOF - eye.position.y;
        if (over > 0) rise = Math.max(rise, over * smoothstep(BESIDE_WALL, 0.8, gap));
      }
    if (rise <= 0 && fall === 0) return;
    eye.position.addScaledVector(up, rise > 0 ? rise : -fall);
    const look = middle.clone().sub(eye.position);
    eye.distance = look.length();
    eye.look.copy(look.divideScalar(eye.distance));
    const side = new Vector3().crossVectors(eye.look, eye.up);
    eye.up.crossVectors(side, eye.look).normalize();
  }

  private poseOf(eye: Eye): EyePose {
    const world = this.world!;
    const { orbit } = this;
    const from = eye.position.clone().sub(world.center);
    const altitude = Math.max(1, from.length() - world.radius);
    const above = Math.max(HEADROOM, from.length() - this.floor);
    const path = world.beyond();
    // Through a narrow lens the eye stands higher for the same picture, and should not notice.
    const closer = Math.min(
      1,
      Math.tan((eye.lens * Math.PI) / 360) /
        Math.tan((fieldOfViewFor(this.aspect) * Math.PI) / 360),
    );
    return {
      position: eye.position.clone(),
      target: eye.position.clone().addScaledVector(eye.look, eye.distance),
      up: eye.up.clone(),
      fieldOfView: eye.lens,
      shift: [0, 0],
      // Roofs may stand closer to the eye than what it looks at.
      clearance: Math.min(eye.distance, Math.max(1.4, 0.9 * (above - 12))),
      focus: eye.distance,
      height: smoothstep(
        Math.log(world.airTop * 0.12),
        Math.log(world.radius * 0.7),
        Math.log(altitude * closer),
      ),
      outside: path ? smoothstep(0.5, 1, outsideShare(path, orbit.size)) : 0,
      hand: {
        focus: world.center.clone().addScaledVector(orbit.up, this.floor),
        up: orbit.up.clone(),
        size: orbit.size,
        above,
        closer,
      },
    };
  }

  /** Direction from the eye through a place in the picture. */
  private rayAt(spot: Spot): { from: Vector3; way: Vector3 } {
    const pose = this.pose(this.aspect)!;
    const look = pose.target.clone().sub(pose.position).normalize();
    const right = new Vector3().crossVectors(look, pose.up).normalize();
    const up = new Vector3().crossVectors(right, look);
    const high = Math.tan((pose.fieldOfView * Math.PI) / 360);
    const x = (spot.x - 0.5 + pose.shift[0]) * 2 * high * this.aspect;
    const y = (0.5 - spot.y + pose.shift[1]) * 2 * high;
    return {
      from: pose.position.sub(this.world!.center),
      way: look.addScaledVector(right, x).addScaledVector(up, y).normalize(),
    };
  }

  /** Where a line of sight meets a ball around the center, or comes closest to it. */
  private onBall(spot: Spot, radius: number): Vector3 | null {
    const { from, way } = this.rayAt(spot);
    const along = -from.dot(way);
    if (along <= 0) return null;
    const nearest = from.clone().addScaledVector(way, along);
    const inside = radius * radius - nearest.lengthSq();
    // Beside the globe, the finger holds its edge.
    if (inside <= 0) return nearest.setLength(radius);
    const near = along - Math.sqrt(inside);
    return near > 0 ? from.addScaledVector(way, near) : null;
  }

  /** The point of the ground below a place in the picture, from the center. */
  private under(spot: Spot): Vector3 | null {
    const world = this.world!;
    let point = this.onBall(spot, this.floor);
    if (!point) return null;
    // Hills and hollows: each step meets the ball that the ground lies on where the last one ended.
    for (let i = 0; i < 6; i += 1) {
      const spacing = Math.max(2, this.orbit.size / 60);
      const next = this.onBall(spot, world.ground(point.clone().normalize(), spacing));
      if (!next) break;
      if (next.distanceTo(point) < this.orbit.size * 1e-4) break;
      point = next;
    }
    return point;
  }

  /** The place under a spot of the picture, for whoever wants to go there. */
  placeUnder(spot: Spot): { x: number; z: number } | null {
    if (!this.world) return null;
    const point = this.free ? this.under(spot) : null;
    if (!point) return null;
    const { x, z } = point.add(this.world.center);
    return { x, z };
  }

  /** The view that comes closest to a picture of the film. */
  private fit(film: EyePose): Orbit {
    const world = this.world!;
    const orbit = blank();
    const look = film.target.clone().sub(film.position);
    const length = look.length();
    look.divideScalar(length);
    const from = film.position.clone().sub(world.center);
    const path = world.beyond();
    const high = 2 * Math.tan((film.fieldOfView * Math.PI) / 360);
    const isOver = from.length() < 3.2 * world.radius;
    let middle: Vector3;
    if (isOver) {
      // The film looks at the town or a window, over whatever lies in front of them. Where it looks
      // past everything, or through the ground, what counts is the ground in the middle.
      middle = film.target.clone().sub(world.center);
      const ground = world.ground(middle.clone().normalize(), 2);
      if (Math.abs(middle.length() - ground) > Math.max(NEAR_GROUND, 0.2 * high * length)) {
        const along = -from.dot(look);
        const nearest = from.clone().addScaledVector(look, along);
        const inside = ground ** 2 - nearest.lengthSq();
        const hit = along > 0 && inside > 0 ? along - Math.sqrt(inside) : Infinity;
        if (hit > 1 && hit < Infinity) middle = from.clone().addScaledVector(look, hit);
      }
      orbit.size = high * from.distanceTo(middle);
    } else {
      middle = from.clone();
      orbit.size = high * from.length();
    }
    orbit.up.copy(middle).normalize();
    if (isOver) {
      const lift = middle.length() - world.ground(orbit.up, 2);
      orbit.lift = lift > 0 && lift < 30 ? lift : 0;
    }
    const steep = Math.asin(clamp(-look.dot(orbit.up), -1, 1));
    orbit.ahead.copy(steep > 1.45 ? film.up : look);
    square(orbit);
    const usual = usualSteep(orbit.size, world.radius);
    orbit.lean = clamp(steep, leastSteep(orbit.size, world.radius), Math.PI / 2) - usual;
    if (path) {
      const { plane } = path;
      const out = look.clone().negate();
      const high_ = Math.asin(clamp(out.dot(plane), -1, 1));
      orbit.over = clamp(high_ - (50 * Math.PI) / 180, -1.4, 0.65);
      const level = orbit.up.clone().addScaledVector(plane, -orbit.up.dot(plane));
      const there = out.addScaledVector(plane, -out.dot(plane));
      if (level.lengthSq() > 1e-4 && there.lengthSq() > 1e-4)
        orbit.round = Math.atan2(
          new Vector3().crossVectors(level, there).dot(plane),
          level.dot(there),
        );
      if (!isOver) {
        orbit.lean = 0;
        orbit.size = Math.min(orbit.size, widest(path));
      }
    }
    return orbit;
  }

  /** What the film shows other than this eye just now. */
  private seamTo(film: EyePose): Seam {
    const eye = this.eye(this.aspect);
    const look = film.target.clone().sub(film.position).normalize();
    const turn = facing(look, film.up).multiply(facing(eye.look, eye.up).invert());
    return {
      offset: film.position.clone().sub(eye.position),
      turn,
      lens: film.fieldOfView / eye.lens,
      shift: film.shift,
      size: this.orbit.size,
      left: 1,
    };
  }

  private orbitFor(target: CameraTarget): Orbit | null {
    const { world, orbit } = this;
    if (!world) return null;
    const goal = { ...copyOf(orbit), lean: 0, lift: 0, over: 0 };
    if (target === 'planet') {
      goal.size = 2.5 * world.radius * Math.max(1, 1 / this.aspect);
      return goal;
    }
    if (target === 'system') {
      const path = world.beyond();
      goal.size = path ? widest(path) / 1.25 : 2.4 * world.radius;
      return goal;
    }
    const there =
      typeof target === 'object' && 'x' in target
        ? { position: new Vector3(target.x, 0, target.z), size: target.size ?? orbit.size / 3 }
        : world.whereIs(target);
    if (!there) return null;
    const from = there.position.clone().sub(world.center);
    goal.up.copy(from).normalize();
    // The eye goes on looking the way it looked, also at the other end of the world.
    const along = copyOf(orbit);
    carry(along, orbit.up, goal.up);
    goal.ahead.copy(along.ahead);
    if ('facing' in there && there.facing !== undefined)
      goal.ahead.set(-Math.sin(there.facing), 0, -Math.cos(there.facing));
    square(goal);
    if ('among' in there && there.among && there.among.length > 0) {
      this.takeIn(goal, there.among, there.size);
      return goal;
    }
    const lift = from.length() - world.ground(goal.up, 2);
    if (typeof target === 'object' && !('x' in target)) goal.lift = Math.max(0, lift);
    goal.size = clamp(there.size, Math.max(CLOSEST, world.finest(goal.up)), 2.4 * world.radius);
    return goal;
  }

  /**
   * Moves a view so that nearly all of some places are in it, and as large as they can be. The few
   * that lie farthest out may run out of the picture, or a single house would make a town tiny.
   */
  private takeIn(goal: Orbit, among: readonly Vector3[], least: number): void {
    const { center, radius } = this.world!;
    goal.size = least;
    // A larger picture looks down more steeply, and then it needs another size.
    for (let i = 0; i < 6; i += 1) {
      const right = new Vector3().crossVectors(goal.ahead, goal.up);
      const middle = center.clone().addScaledVector(goal.up, this.world!.ground(goal.up, 2));
      const [west, east] = spanOf(among.map((place) => place.clone().sub(middle).dot(right)));
      const [near, far] = spanOf(among.map((place) => place.clone().sub(middle).dot(goal.ahead)));
      const steep = steepOf(goal, radius);
      const high = Math.max(
        ((east - west) * MARGIN) / this.aspect,
        (far - near) * Math.sin(steep) * MARGIN,
      );
      goal.size = clamp(high, least, 2.4 * radius);
      const up = middle
        .addScaledVector(right, (west + east) / 2)
        .addScaledVector(goal.ahead, (near + far) / 2)
        .sub(center)
        .normalize();
      carry(goal, goal.up, up);
      square(goal);
    }
  }
}

const TOWN_UP = new Vector3(0, 1, 0);

/** Smallest and largest of some numbers, without the few at both ends. */
function spanOf(numbers: readonly number[]): [number, number] {
  const sorted = numbers.toSorted((a, b) => a - b);
  const left = Math.floor(sorted.length * LEFT_OUT);
  return [sorted[left]!, sorted[sorted.length - 1 - left]!];
}

function blank(): Orbit {
  return {
    up: new Vector3(0, 1, 0),
    ahead: new Vector3(0, 0, -1),
    lift: 0,
    size: 300,
    lean: 0,
    round: 0,
    over: 0,
  };
}

/** The turn that brings an eye that looks along -z into a view. */
function facing(look: Vector3, up: Vector3): Quaternion {
  const right = new Vector3().crossVectors(look, up).normalize();
  const over = new Vector3().crossVectors(right, look);
  return new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(right, over, look.clone().negate()),
  );
}

/** A point on the way from one point of a ball to another. */
/** The shortest way from a place to a wall, along x and z, in meters. Nothing inside of it. */
function wayTo({ x, z, heading, width, depth }: Wall, fromX: number, fromZ: number) {
  const [dx, dz] = [fromX - x, fromZ - z];
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const beyondSide = (at: number, half: number): number => at - clamp(at, -half, half);
  const side = beyondSide(cos * dx - sin * dz, width / 2);
  const ahead = beyondSide(sin * dx + cos * dz, depth / 2);
  return [-(cos * side + sin * ahead), -(cos * ahead - sin * side)] as const;
}

function swingTo(from: Vector3, to: Vector3, share: number): Vector3 {
  return swing(from.clone().normalize(), to.clone().normalize(), share);
}

/** What an eye between two others rides with. */
function ridesBetween(a: EyePose, b: EyePose, share: number): RidesWith[] {
  const part = ({ ridesWith = [] }: EyePose, of: number): RidesWith[] =>
    ridesWith.map((one) => ({ ...one, share: one.share * of }));
  return [...part(a, 1 - share), ...part(b, share)].filter((one) => one.share > 0);
}

/** An eye between two others that see nearly the same. */
export function mixed(a: EyePose, b: EyePose, share: number): EyePose {
  if (share <= 0) return a;
  const lookOf = ({ position, target }: EyePose): Vector3 => target.clone().sub(position);
  const [from, to] = [lookOf(a), lookOf(b)];
  const length = lerp(from.length(), to.length(), share);
  const look = swing(from.normalize(), to.normalize(), share);
  const position = a.position.clone().lerp(b.position, share);
  return {
    position,
    target: look.multiplyScalar(length).add(position),
    up: swing(a.up.clone().normalize(), b.up.clone().normalize(), share),
    fieldOfView: lerp(a.fieldOfView, b.fieldOfView, share),
    shift: [lerp(a.shift[0], b.shift[0], share), lerp(a.shift[1], b.shift[1], share)],
    clearance: Math.exp(lerp(Math.log(a.clearance), Math.log(b.clearance), share)),
    focus: Math.exp(lerp(Math.log(a.focus), Math.log(b.focus), share)),
    height: lerp(a.height, b.height, share),
    ...(a.hand && { hand: { ...a.hand, share: 1 - share } }),
    outside: lerp(a.outside ?? 0, b.outside ?? 0, share),
    ...(b.ridesWith && { ridesWith: a.hand ? b.ridesWith : ridesBetween(a, b, share) }),
  };
}
