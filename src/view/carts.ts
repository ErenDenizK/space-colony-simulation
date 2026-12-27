/**
 * The carts for wall panels and the wagons with poles and cloth. They wait in the yard, and follow
 * whoever pulls them on a stiff bar, so they never turn faster than somebody walks around them.
 */

import type { Triple } from '../../objects/src/body/skeleton.ts';
import { clamp } from '../core/math.ts';
import type { Bearer } from './carrying.ts';
import type { Handling } from './holding.ts';
import { CART, CART_SLOT, WAGON } from './objects/haulage.ts';
import { besideOf, type Block } from './routes.ts';
import type { Spot } from './together.ts';
import { turnTo } from './walk.ts';

/** From the bar in the hands of somebody to the middle of their body, in meters. */
const BEHIND = 0.33;
/** Beyond what somebody walks, a cart makes up for so many meters and radians in one picture. */
const EVENS = { meters: 0.015, turn: 0.012 };
/** Carts and wagons of a town, and how far apart they wait. */
const CARTS = 2;
const WAGONS = 4;
const BAYS = 1.75;
/** A rake leans on a wagon, and two hands hold a bar so far apart, in meters. */
const HANDS_APART = 0.22;

/** A piece on its way: where its foot is, how high above the ground, and where its face looks. */
export interface Pose {
  x: number;
  z: number;
  up: number;
  face: number;
}
export interface Piece {
  readonly variant: number;
  pose: Pose;
}
export interface Cart {
  readonly kind: 'cart' | 'gear-wagon';
  x: number;
  z: number;
  heading: number;
  /** Who has hold of it, or who has taken it and is beside it. */
  puller: number | null;
  user: number | null;
  /** Where its puller was in the last picture. */
  led: Spot | null;
  readonly pieces: (Piece | null)[];
  readonly bay: number;
  /** The site for which a wagon is there. */
  plot: number | null;
  /** The side with the forks: 1 is its left one. */
  hooks: 1 | -1;
}
/** Where somebody stands, and where they look. */
export interface Stand {
  spot: Spot;
  heading: number;
}

const barOf = ({ kind }: Pick<Cart, 'kind'>): number => (kind === 'cart' ? CART.bar : WAGON.bar);
/** From somebody who pulls a cart to its middle. */
export const reachOf = (cart: Pick<Cart, 'kind'>): number => barOf(cart) + BEHIND;

export class Carts {
  readonly all: Cart[] = [];

  /** Brings them out to the end of a way, as x and z of its corners, or takes all of them away. */
  await(way: ArrayLike<number> | null): void {
    if (!way) this.all.length = 0;
    else if (this.all.length === 0)
      for (let bay = 0; bay < CARTS + WAGONS; bay += 1) this.all.push(this.waiting(way, bay));
  }

  /** All of them wait in the yard, as if nobody had used them. */
  recall(way: ArrayLike<number>): void {
    this.all.splice(0, Infinity, ...this.all.map(({ bay }) => this.waiting(way, bay)));
  }

  private waiting(way: ArrayLike<number>, bay: number): Cart {
    const kind = bay < CARTS ? 'cart' : 'gear-wagon';
    const { spot, heading } = this.standAt(way, bay);
    const [x, z] = besideOf({ x: spot[0], z: spot[1], heading }, 0, -reachOf({ kind }));
    return {
      ...{ kind, x, z, heading, puller: null, user: null, led: null, bay, plot: null, hooks: 1 },
      pieces: [null, null],
    };
  }

  /**
   * Where somebody stands who has brought a cart to the end of a way: they walk in along it, on the
   * lane of the cart, with the cart behind them.
   */
  standAt(way: ArrayLike<number>, bay: number): Stand {
    const end: Spot = [way[0]!, way[1]!];
    let on: Spot = end;
    for (let i = 2; i < way.length && Math.hypot(on[0] - end[0], on[1] - end[1]) <= 2.5; i += 2)
      on = [way[i]!, way[i + 1]!];
    const heading = Math.atan2(end[0] - on[0], end[1] - on[1]);
    // Two carts wait in the middle, and the wagons on both sides of them.
    const lane =
      bay < CARTS ? bay - 0.5 : (bay % 2 === 0 ? 1 : -1) * (1.5 + Math.floor((bay - CARTS) / 2));
    return {
      spot: besideOf({ x: end[0], z: end[1], heading }, lane * BAYS, -0.9),
      heading,
    };
  }

  /** The end of a cart from which somebody pulls it away, as far as possible from a place. */
  handle(cart: Cart, from: Spot): Stand {
    const ends = [0, Math.PI].map((turn): Stand => ({
      spot: besideOf({ ...cart, heading: cart.heading + turn }, 0, reachOf(cart)),
      heading: cart.heading + turn,
    }));
    const apart = ({ spot }: Stand): number => Math.hypot(spot[0] - from[0], spot[1] - from[1]);
    return ends.reduce((a, b) => (apart(a) > apart(b) ? a : b));
  }

  /** Where a panel stands on a cart. */
  slot(cart: Cart, i: number): Pose {
    const face = cart.heading + (i === 0 ? 1 : -1) * (Math.PI / 2);
    const [x, z] = besideOf({ ...cart, heading: face }, 0, CART_SLOT);
    return { x, z, up: CART.bed, face };
  }

  /** Where somebody stands beside a wagon, on the side of a place, and `along` its middle. */
  beside(cart: Cart, to: Spot, along = 0): Stand {
    return [1, -1]
      .map((side): Stand => ({
        spot: besideOf(cart, side * (WAGON.width / 2 + 0.36), along),
        heading: cart.heading - (side * Math.PI) / 2,
      }))
      .reduce((a, b) =>
        Math.hypot(a.spot[0] - to[0], a.spot[1] - to[1]) <
        Math.hypot(b.spot[0] - to[0], b.spot[1] - to[1])
          ? a
          : b,
      );
  }

  /** The ground that each of them takes, but for those that somebody pulls. */
  get blocks(): Block[] {
    return this.all
      .filter(({ puller }) => puller === null)
      .map((cart): Block => ({
        ...{ x: cart.x, z: cart.z, heading: cart.heading },
        ...{ width: CART.width + 0.1, depth: 2 * barOf(cart) + 0.1 },
      }));
  }

  /** The cart follows whoever pulls it, as something stiff on wheels does. */
  pull(cart: Cart, { x, z }: Pick<Bearer, 'x' | 'z'>): void {
    const walked = cart.led ? Math.hypot(x - cart.led[0], z - cart.led[1]) : 0;
    cart.led = [x, z];
    const long = reachOf(cart);
    // It has no front, so its nearer end is the one that somebody holds.
    const ahead = Math.atan2(x - cart.x, z - cart.z);
    const isFront = Math.abs(turnTo(cart.heading, ahead)) <= Math.PI / 2;
    const facing = cart.heading + (isFront ? 0 : Math.PI);
    const most = walked / long + EVENS.turn;
    const heading = facing + clamp(turnTo(facing, ahead), -most, most);
    const [toX, toZ] = [x - Math.sin(heading) * long, z - Math.cos(heading) * long];
    const [dx, dz] = [toX - cart.x, toZ - cart.z];
    const share = Math.min(1, (walked + EVENS.meters) / Math.max(Math.hypot(dx, dz), 1e-6));
    cart.x += dx * share;
    cart.z += dz * share;
    cart.heading = heading + (isFront ? 0 : -Math.PI);
  }

  /** The hands of somebody on the bar behind them. */
  grips(cart: Cart, by: Bearer): Handling {
    const isFront =
      Math.abs(turnTo(cart.heading, Math.atan2(by.x - cart.x, by.z - cart.z))) <= Math.PI / 2;
    const bar = barOf(cart) * (isFront ? 1 : -1);
    const left = Math.cos(by.heading - cart.heading) > 0 ? HANDS_APART : -HANDS_APART;
    const at = (right: number): Triple => {
      const [x, z] = besideOf(cart, right, bar);
      return [x, by.y + CART.barHeight, z];
    };
    return { grips: { L: at(left), R: at(-left) }, stoop: 0, isBehind: true };
  }
}
