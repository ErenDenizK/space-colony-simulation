/**
 * How the decks of a floating town hang in the air.
 *
 * Nobody draws a plan for such a town. Decks are moored one behind the other into rafts, and every
 * new raft ties up beside one that is already there, because water, power, and people come over that
 * line. So a town grows as a mussel bank does: in clumps, with open air between them, and dense
 * where it is old. Three things keep the clumps in order. All envelopes point into the wind that is left
 * between the drifting town and the air around it. Nobody hangs a deck in front of a neighbor's windows.
 * And ships need a lane by which they can come in.
 *
 * In front of all this, on the windward side, hangs a small deck with nothing but a railing and a
 * bench: the watch. From there people read the wind and the clouds, and see their whole town.
 */

import { lerp, smoothstep } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';

/** Length and depth of a deck, in meters. Its envelope hangs above it. */
export const DECK = { length: 34, depth: 15 };
/** From the surface of a deck to the ridge of its envelope, in meters. */
export const DECK_TOP = 24.4;
/** Decks of a raft lie one behind the other, this far from middle to middle. */
export const DECK_STEP = 27;
/** Rafts lie so far apart that no envelope ever touches another: to the side, or ahead. */
const APART = { right: 48, ahead: 25 };
/** Open air that a home keeps in front of its windows, in meters, and half the width of it. */
const OUTLOOK = { far: 95, half: 24 };

/** The watch, in meters to the right of the middle of the town, ahead of it, and above it. */
const WATCH = { right: 90.5, ahead: 142, up: 5 };
/** The first raft that ties up near the watch. From there it fills one edge of the view. */
const NEIGHBOR = { right: 109, ahead: 78, up: -2.5 };
/** Half the width of the lane that is kept open for ships, in meters where it begins, and in radians. */
const LANE = { half: 13, spread: 0.075, far: 700 };
/** Angle between the middle of the view and the lane, to the right of it, in radians. */
const LANE_ASIDE = 0.13;
/** The view passes the middle of the town by this much, in radians. The town lies to the left. */
const VIEW_ASIDE = 0.14;

/**
 * Somebody on the step outside of the railing: to the right of the middle of the watch, ahead, and
 * up, in meters. See `objects/pulpit.ts`.
 */
const EYE = { right: 10.35, ahead: -9, up: 1.65 };
/** How far below the horizontal the eye looks, in radians. It sees the town above and the clouds below. */
const LOOKS_DOWN = 0.235;

/** A place seen from the middle of the town, whose homes look ahead. */
interface Spot {
  right: number;
  ahead: number;
}

/** A deck that hangs in the air. */
export interface Deck {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Which raft it belongs to, and its place there, from the front. */
  raft: number;
  row: number;
}

/** Where somebody stands on the watch. */
export interface Watch {
  deck: { x: number; y: number; z: number; heading: number };
  eye: [number, number, number];
  target: [number, number, number];
  /** The step on which they stand. */
  pulpit: { x: number; y: number; z: number; heading: number };
  /** All other decks that the town ever gets. */
  town: readonly Deck[];
}

interface Raft extends Spot {
  y: number;
  /** Turn against the others, in radians. */
  turn: number;
  rows: number;
  homes: boolean;
  /** The raft that it is tied to. */
  parent: number | null;
}

/** What is to be put on a deck. */
export interface Load {
  home: boolean;
  /** Foundries, tanks, and reactors go onto decks of their own, which hang lower. */
  heavy: boolean;
  /** Whether it fills a deck. Otherwise two of them share one. */
  whole: boolean;
}

/** Turns meters to the right and ahead into the frame of the picture. */
export function inFrame(heading: number, right: number, ahead: number): { x: number; z: number } {
  const s = Math.sin(heading);
  const c = Math.cos(heading);
  return { x: right * c + ahead * s, z: ahead * c - right * s };
}

const RESERVED: Raft = {
  right: NEIGHBOR.right,
  ahead: NEIGHBOR.ahead,
  y: NEIGHBOR.up,
  rows: 2,
  turn: 0.02,
  homes: true,
  parent: 0,
};

/** Direction from the watch over the town, against the direction in which homes look. */
const VIEW = Math.atan2(WATCH.right + EYE.right, WATCH.ahead + EYE.ahead) - VIEW_ASIDE;

/**
 * Where the homes of a floating town look, as an angle around y. Such a town can turn as it likes,
 * so it turns its windows to the morning. In the evening, \`glow\` then stands behind the town for
 * whoever is on the watch, in the lane that is open.
 */
export function frontAloft(glow: number | null): number {
  if (glow === null) return 0.6;
  const front = glow - Math.PI - VIEW + LANE_ASIDE;
  return Math.atan2(Math.sin(front), Math.cos(front));
}

/** Direction from which the air comes that slides past a town with this front. Noses point there. */
export const windwardAloft = (front: number): number => front + Math.PI / 2;

/** Where the deck of a raft lies, seen from the middle of the town. */
function rowOf({ right, ahead, turn }: Raft, row: number): Spot {
  return {
    right: right - Math.sin(turn) * row * DECK_STEP,
    ahead: ahead - Math.cos(turn) * row * DECK_STEP,
  };
}

/** Whether a place lies in the lane that is kept open, or too close to the watch. */
function isKeptOpen({ right, ahead }: Spot): boolean {
  const [r, a] = [right - WATCH.right - EYE.right, ahead - WATCH.ahead - EYE.ahead];
  const lane = VIEW - LANE_ASIDE;
  const along = -r * Math.sin(lane) - a * Math.cos(lane);
  const aside = Math.abs(r * Math.cos(lane) - a * Math.sin(lane));
  const reach = DECK.length * 0.5;
  if (along > 0 && along < LANE.far && aside < LANE.half + along * LANE.spread + reach) return true;
  // Nobody hangs between the watch and the town, or in front of it.
  return Math.hypot(r, a) < 95 || (ahead > 24 && right > -70 && right < 70) || ahead > 84;
}

export class Rafts {
  readonly rafts: Raft[] = [];
  readonly decks: Deck[] = [];
  private readonly free: number[] = [];
  private readonly front: number;
  private readonly key: string;
  /** Rafts that the present clump still gets, and where it began. */
  private left = 0;
  private clump = 0;

  constructor(front: number, key: string) {
    this.front = front;
    this.key = key;
  }

  /** Finds room for one more thing, and hangs another raft if there is none. Null if the air is full. */
  place({ home, heavy, whole }: Load): { deck: number; right: number } | null {
    for (let round = 0; round < 3; round += 1) {
      const deck = this.decks.findIndex((one, i) => {
        const fits = whole ? this.free[i] === 2 : this.free[i]! > 0;
        if (!fits) return false;
        const { homes } = this.rafts[one.raft]!;
        // Homes take the front of a raft, where the view is open. The rest goes behind them.
        return home ? homes && one.row === 0 : heavy ? !homes : !homes || one.row > 0;
      });
      if (deck >= 0) {
        const right = whole ? 0 : this.free[deck] === 2 ? -8.4 : 8.4;
        this.free[deck] = whole ? 0 : this.free[deck]! - 1;
        return { deck, right };
      }
      if (!this.hang(home)) return null;
    }
    return null;
  }

  /** Hangs the next raft where it has the shortest way to the others. */
  private hang(homes: boolean): boolean {
    const { rafts, decks, free, front } = this;
    const index = rafts.length;
    const random = new RandomStream(this.key, 'raft', index);
    const rows = homes
      ? 1 + random.weighted([0.3, 0.34, 0.24, 0.12])
      : 2 + random.weighted([0.35, 0.4, 0.25]);
    const turn = random.normal(0, 0.022);
    const own = { turn, rows: index === 0 ? 3 : rows, homes };
    const raft =
      index === 0
        ? { ...own, right: 0, ahead: 0, y: 0, parent: null }
        : index === 2 && homes
          ? RESERVED
          : this.nextTo(own, random);
    if (!raft) return false;
    rafts.push(raft);
    for (let row = 0; row < raft.rows; row += 1) {
      const { right, ahead } = rowOf(raft, row);
      const at = inFrame(front, right, ahead);
      decks.push({ ...at, y: raft.y, heading: front + raft.turn, raft: index, row });
      free.push(2);
    }
    return true;
  }

  private nextTo(own: Pick<Raft, 'turn' | 'rows' | 'homes'>, random: RandomStream): Raft | null {
    const { rafts } = this;
    // A clump is done after some rafts. The next one keeps its distance.
    const isNew = this.left <= 0;
    if (isNew) {
      this.left = random.integer(3, 7);
      this.clump = rafts.length;
    }
    this.left -= 1;
    const gap = isNew ? random.between(1.5, 2.1) : random.between(1, 1.16);
    const parents = rafts
      .map((raft, i) => ({ raft, i }))
      .filter(({ i }) => isNew || i >= this.clump || rafts.length < 5);
    for (const all of [parents, rafts.map((raft, i) => ({ raft, i }))]) {
      const spots = all.flatMap(({ raft, i }) =>
        WAYS.map(([right, ahead]) => {
          const back = ahead < -40 ? ahead - (raft.rows - 1) * DECK_STEP : ahead;
          const spot = {
            right: raft.right + right * gap + random.between(-3, 3),
            ahead: raft.ahead + back * gap + random.between(-9, 9),
          };
          const cost = this.costOf(spot, own.homes) + random.between(0, 26);
          return { ...spot, cost, parent: i };
        }),
      );
      spots.sort((a, b) => a.cost - b.cost);
      const spot = spots.find((one) => this.isFree({ ...own, ...one, y: 0 }));
      if (!spot) continue;
      const { right, ahead, parent } = spot;
      const best: Raft = { ...own, right, ahead, parent, y: 0 };
      const { y } = rafts[parent]!;
      const far = Math.hypot(best.right, best.ahead);
      // Works weigh more and find their balance lower down. Whoever hangs behind wants to look over
      // the others.
      const level = own.homes ? lerp(-3, 20, smoothstep(60, 420, far)) : -26;
      const step = isNew ? random.normal(0, 13) : random.normal(0, 6);
      best.y = lerp(y, level, isNew ? 0.85 : 0.35) + step;
      // Close to the watch, nothing hangs above the horizon of its clouds and before the town.
      if (best.ahead > -30 && best.right > 0) best.y = Math.min(best.y, 3);
      best.y = Math.max(-58, Math.min(44, best.y));
      return best;
    }
    return null;
  }

  /** How far out of the way a place is. The town bends around the watch like a bay. */
  private costOf({ right, ahead }: Spot, homes: boolean): number {
    const behind = -ahead + 0.12 * Math.abs(right);
    return homes
      ? Math.hypot(right * 0.86, behind > 0 ? behind * 1.05 : behind * 1.7)
      : Math.hypot(right * 0.95, behind - 110);
  }

  private isFree(raft: Raft): boolean {
    for (let row = 0; row < raft.rows; row += 1) if (isKeptOpen(rowOf(raft, row))) return false;
    // The place beside the watch is kept until somebody moves in.
    const others = this.rafts.length < 3 ? [...this.rafts, RESERVED] : this.rafts;
    return others.every((other) => {
      for (let row = 0; row < raft.rows; row += 1)
        for (let k = 0; k < other.rows; k += 1) {
          const [a, b] = [rowOf(raft, row), rowOf(other, k)];
          const right = Math.abs(a.right - b.right);
          const ahead = b.ahead - a.ahead;
          const lean = Math.abs(raft.turn - other.turn) * 20 + 1;
          if (right < APART.right + lean && Math.abs(ahead) < APART.ahead + lean) return false;
          // Seen from the front row of one, the other must not hang before its windows.
          const before = raft.homes && row === 0 ? ahead : 0;
          const behind = other.homes && k === 0 ? -ahead : 0;
          for (const far of [before, behind])
            if (far > 0 && far < OUTLOOK.far && right < OUTLOOK.half) return false;
        }
      return true;
    });
  }

  /** The watch, once there is a town to look at. */
  watch(): Watch {
    const { front } = this;
    const deck = { ...inFrame(front, WATCH.right, WATCH.ahead), y: WATCH.up, heading: front };
    const at = inFrame(front, EYE.right, EYE.ahead);
    const eye: [number, number, number] = [deck.x + at.x, deck.y + EYE.up, deck.z + at.z];
    const far = Math.hypot(WATCH.right, WATCH.ahead);
    const look = inFrame(front, -Math.sin(VIEW) * far, -Math.cos(VIEW) * far);
    return {
      deck,
      eye,
      pulpit: { x: eye[0], y: deck.y, z: eye[2], heading: front + Math.PI + VIEW },
      town: this.decks,
      target: [eye[0] + look.x, eye[1] - Math.tan(LOOKS_DOWN) * far, eye[2] + look.z],
    };
  }
}

/** Where the next raft can tie up, seen from the one it is tied to: beside, or behind and beside. */
const WAYS: readonly (readonly [right: number, ahead: number])[] = [-1, 1]
  .flatMap((side) =>
    [52, 60].flatMap((right) =>
      [26, 10, -8, -24, -40].map((ahead) => [side * right, ahead] as const),
    ),
  )
  .concat([
    [-14, -58],
    [14, -58],
    [-34, -64],
    [34, -64],
  ]);

/**
 * The tallest clouds around the town, as somebody on the watch sees them when the town arrives: angle
 * to the left of the middle of the view in radians, distance, and how far they rise above the others,
 * in meters. One stands beside the lane, where its height can be read against the horizon.
 */
const TOWERS = [
  { aside: -0.235, away: 3700, rise: 430 },
  { aside: 0.06, away: 6600, rise: 520 },
  { aside: 0.47, away: 2300, rise: 300 },
] as const;

/** Where these clouds stand, in the frame of the picture, and how far they rise. */
export function towersAround(front: number): { x: number; z: number; rise: number }[] {
  const eye = inFrame(front, WATCH.right + EYE.right, WATCH.ahead + EYE.ahead);
  return TOWERS.map(({ aside, away, rise }) => {
    const at = inFrame(front + Math.PI + VIEW + aside, 0, away);
    return { x: eye.x + at.x, z: eye.z + at.z, rise };
  });
}

/** Room between the eye and what it passes, in meters. */
const ROOM = 0.9;

/** Tells whether a place lies in or close to an envelope, a deck, or what stands on it. */
export function blockedBy(
  { deck: watch, town }: Watch,
  /** The house to which the eye goes. It may come close to what stands on the same deck. */
  goal: { x: number; z: number },
  room = ROOM,
): (x: number, y: number, z: number) => boolean {
  const all = [watch, ...town].map((deck) => ({
    ...deck,
    s: Math.sin(deck.heading),
    c: Math.cos(deck.heading),
    isWatch: deck === watch,
    own: Math.hypot(goal.x - deck.x, goal.z - deck.z) < DECK.depth,
  }));
  return (x, y, z) =>
    all.some((deck) => {
      const up = y - deck.y;
      if (up < -1.5 || up > DECK_TOP + room) return false;
      const [dx, dz] = [x - deck.x, z - deck.z];
      const right = Math.abs(dx * deck.c - dz * deck.s);
      const ahead = Math.abs(dx * deck.s + dz * deck.c);
      if (right > DECK.length / 2 + 2 + room || ahead > DECK.depth / 2 + room * 0.5) return false;
      if (up > BELLY - room) return true;
      if (!deck.isWatch) return !deck.own && up < ROOFS;
      // Whoever leaves the watch goes over its railing.
      return up < (right > RAILS.right || ahead > RAILS.ahead ? RAILS.top : 0.3);
    });
}
/** Heights above a deck, in meters: the lowest place of an envelope, and the highest roof. */
export const BELLY = 11;
const ROOFS = 6;
/** From where on something is in the way at the edge of an empty deck, in meters. */
const RAILS = { right: 16.2, ahead: 6.8, top: 1.15 };

/** How far around a deck its height still counts, in meters. */
const LEVELS = 30;

/**
 * Height of the town at a place: that of the deck there, and between decks something between them.
 * Nobody stands on it, but an eye that slides over the town needs a ground.
 */
export function levelAt(
  decks: readonly { x: number; y: number; z: number }[],
  x: number,
  z: number,
) {
  // Far from every deck, the middle of the town counts, which hangs at 0.
  let [sum, weight] = [0, 1e-4];
  for (const deck of decks) {
    const far = Math.hypot(deck.x - x, deck.z - z) / LEVELS;
    const share = Math.exp(-far * far * 2);
    sum += deck.y * share;
    weight += share;
  }
  return sum / weight;
}

/** Places on the watch, to the right of its middle and ahead, in meters. */
export const ON_WATCH = {
  bench: { right: 2.9, ahead: -4.6 },
  pennant: { right: -14.6, ahead: -6.3 },
};
