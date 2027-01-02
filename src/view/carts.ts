/**
 * The carts for wall panels and the wagons with poles and cloth. They wait before the yard, and follow
 * whoever pulls them on a stiff bar, so they never turn faster than somebody walks around them.
 */

import type { Triple } from '../../objects/src/body/skeleton.ts';
import { clamp } from '../core/math.ts';
import type { Bearer } from './carrying.ts';
import type { Handling } from './holding.ts';
import { CART, CART_SLOT, WAGON } from './objects/haulage.ts';
import { besideOf, isThrough, type Block } from './routes.ts';
import type { Spot } from './together.ts';
import { turnTo } from './walk.ts';

/** From the bar in the hands of somebody to the middle of their body, in meters. */
const BEHIND = 0.33;
/** Beyond what somebody walks, a cart makes up for so many meters and radians in one picture. */
const EVENS = { meters: 0.015, turn: 0.012 };
/** Carts of a town. All others are wagons. */
const CARTS = 2;
/**
 * Where each of them waits before the yard: so far to the left of whoever comes in at its gate, in
 * meters. The way to the gate stays free, and beside a cart there is room to roll a panel onto it.
 */
const BAYS: readonly number[] = [-3.6, 4.3, -6.6, 7.2, -8.5, -10.4];
/** Nobody meets among them: so far around their bays and before the gate, in meters. */
const PARKED = { aside: 1.3, ahead: 6.4 };
/** Whether a place is where carts wait before the gate of a yard. */
export function isAmongCarts({ spot, heading }: Stand, [x, z]: Spot): boolean {
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const [dx, dz] = [x - spot[0], z - spot[1]];
  const [right, ahead] = [cos * dx - sin * dz, sin * dx + cos * dz];
  const [from, to] = [Math.min(...BAYS) - PARKED.aside, Math.max(...BAYS) + PARKED.aside];
  return right > from && right < to && ahead < 0 && ahead > -PARKED.ahead;
}
/** Whoever brings one stops so far before the racks, and as far before the end of the way to a site. */
const BEFORE = { yard: 1, site: [0.3, 1.8, 3.5, 5.5] };
/** At a site, a cart stands so far beside the way, in meters. */
const BESIDE_WAY = [1.6, 2.2, 3, 3.8, 4.6];
/** Between the middle of a cart and what stands beside it, there is room for a panel, in meters. */
const ROOM_BESIDE = 1.2;
/** A rake leans on a wagon, and two hands hold a bar so far apart, in meters. */
const HANDS_APART = 0.22;

/** A piece on its way: where its foot is, how high above the ground, and where its face looks. */
export interface Pose {
  x: number;
  z: number;
  up: number;
  face: number;
}
/** A panel or a part of a frame that is on no rack. */
export interface Piece {
  readonly variant: number;
  pose: Pose;
}
/** A cart for panels, or a wagon with all that a scaffold is made of. */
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
  /** Whether its dolly hangs below it. */
  hasDolly: boolean;
}
/** Where somebody stands, and where they look. */
export interface Stand {
  spot: Spot;
  heading: number;
}

const barOf = ({ kind }: Pick<Cart, 'kind'>): number => (kind === 'cart' ? CART.bar : WAGON.bar);
/** The ground below a cart. */
const sizeOf = (cart: Pick<Cart, 'kind'>): Pick<Block, 'width' | 'depth'> => ({
  width: CART.width + 0.1,
  depth: 2 * barOf(cart) + 0.1,
});
/** From somebody who pulls a cart to its middle. */
export const reachOf = (cart: Pick<Cart, 'kind'>): number => barOf(cart) + BEHIND;

/** The carts and wagons of a town, in the yard and at its sites. */
export class Carts {
  readonly all: Cart[] = [];

  /** The middle of the gate of the yard, with the direction into it. */
  private gate: Stand | null = null;

  /** Puts them before the gate of a yard, or takes all of them away. */
  await(gate: Stand | null): void {
    this.gate = gate;
    if (!gate) this.all.length = 0;
    else if (this.all.length === 0) this.recall();
  }

  /** All of them wait in the yard, as if nobody had used them. */
  recall(): void {
    this.all.splice(0, Infinity, ...BAYS.map((_, bay) => this.waiting(bay)));
  }

  /** One of them waits there again, as if nobody had used it. */
  putBack(cart: Cart): void {
    Object.assign(cart, this.waiting(cart.bay));
  }

  private waiting(bay: number): Cart {
    const kind = bay < CARTS ? 'cart' : 'gear-wagon';
    return {
      ...{ kind, ...this.poseAt({ kind }, this.bayOf(bay)), puller: null, user: null, led: null },
      ...{ bay, plot: null, hooks: 1, hasDolly: true, pieces: [null, null] },
    };
  }

  /** Where a cart is that stands straight behind somebody who has brought it. */
  poseAt(cart: Pick<Cart, 'kind'>, { spot, heading }: Stand): Pick<Cart, 'x' | 'z' | 'heading'> {
    const [x, z] = besideOf({ x: spot[0], z: spot[1], heading }, 0, -reachOf(cart));
    return { x, z, heading };
  }

  /** Where somebody stops who brings a cart back to its place in the yard. */
  bayOf(bay: number): Stand {
    const { spot, heading } = this.gate!;
    return {
      spot: besideOf({ x: spot[0], z: spot[1], heading }, BAYS[bay]!, -BEFORE.yard),
      heading,
    };
  }

  /**
   * The same at the end of the way to a site: they walk in along it with the cart behind them, and
   * leave it beside the way, where nothing else is. `way` begins at the site.
   */
  standAt(way: readonly Spot[], cart: Cart, blocks: readonly Block[]): Stand {
    const [end] = way as [Spot];
    const on =
      way.find((spot) => Math.hypot(spot[0] - end[0], spot[1] - end[1]) > 2.5) ?? way.at(-1)!;
    const heading = Math.atan2(end[0] - on[0], end[1] - on[1]);
    // Each of the two carts looks on its own side first.
    const side = cart.bay % 2 === 0 ? -1 : 1;
    const stands = BESIDE_WAY.flatMap((lane) =>
      [side, -side].flatMap((left) =>
        BEFORE.site.map((before): Stand => ({
          spot: besideOf({ x: end[0], z: end[1], heading }, left * lane, -before),
          heading,
        })),
      ),
    );
    const isFree = (stand: Stand): boolean => {
      const { x, z } = this.poseAt(cart, stand);
      const long = barOf(cart) + 0.3;
      const [front, back] = [long, -long].map((ahead) => besideOf({ x, z, heading }, 0, ahead));
      return (
        blocks.every((block) => !isThrough(block, front!, back!, ROOM_BESIDE)) &&
        way
          .slice(1)
          .every((spot, i) => !isThrough({ x, z, heading, ...sizeOf(cart) }, way[i]!, spot, 0.3))
      );
    };
    return stands.find(isFree) ?? stands[0]!;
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
        ...{ ...sizeOf(cart), isLoose: true },
      }));
  }

  /** All of them, as others see them who have to walk around: three places along each. */
  get bodies(): { puller: number | null; x: number; z: number; heading: number }[] {
    return this.all.flatMap((cart) => {
      const { puller, led, x, z } = cart;
      const heading = led ? Math.atan2(led[0] - x, led[1] - z) : cart.heading;
      return [0.7, 0, -0.7].map((share) => {
        const ahead = share * barOf(cart);
        const [atX, atZ] = besideOf({ x, z, heading }, 0, ahead);
        return { puller, x: atX, z: atZ, heading };
      });
    });
  }

  /**
   * Lets somebody put a cart straight that they have brought, with their hands on its bar, after a
   * share of the time. `was` is where it stood when they began.
   */
  straighten(cart: Cart, was: Pick<Cart, 'x' | 'z' | 'heading'>, to: Stand, share: number): void {
    const goal = this.poseAt(cart, to);
    // It may have come with its other end ahead.
    const turn = turnTo(was.heading, goal.heading);
    const half = Math.abs(turn) > Math.PI / 2 ? Math.sign(turn) * Math.PI : 0;
    const t = share * share * (3 - 2 * share);
    cart.x = was.x + (goal.x - was.x) * t;
    cart.z = was.z + (goal.z - was.z) * t;
    cart.heading = was.heading + (turn - half) * t;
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
