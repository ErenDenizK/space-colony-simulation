/**
 * How people who walk outside make room for each other.
 *
 * Everybody keeps to a line, and strangers share the same few lines. So whoever comes toward
 * somebody goes a bit farther to the right, as both do. Whoever catches up falls in behind, and
 * where two ways cross, one of them lets the other pass. Whoever stands is walked around.
 */

import { clamp } from '../core/math.ts';

/** Somebody outside at one moment. */
export interface Body {
  /** Those who go together keep their own order. */
  group: object;
  x: number;
  z: number;
  /** Direction in which they walk or look, as an angle around y. */
  heading: number;
  /** Meters per second at this moment, and when nothing is in the way. */
  speed: number;
  usual: number;
  /** How much farther to each side than a body it reaches, in meters, for a cart. */
  wide?: number;
  /** Whether it only stands there, as a cart does that nobody pulls. */
  isThing?: boolean;
  /** Whether their way already leads around such a thing. */
  leadsAround?: (thing: Body) => boolean;
  /** Whether they are on open ground and on their way, so that they can give way. */
  isFree: boolean;
  /** Meters to the place where they stop. Nobody goes around somebody who stands beyond it. */
  stopsIn?: number;
  /**
   * The line in which they stand, and their ticket. Whoever has a higher one waits behind them, and
   * everybody else walks around. See `doorways.ts`.
   */
  line: string | null;
  ticket: number;
}

/** What somebody should do about everybody else. */
export interface Advice {
  /** How far they may go to the left and to the right of where they are now, in meters. */
  left: number;
  right: number;
  /** How fast they may walk, as a share of their usual speed. */
  pace: number;
  /** Whether their group should walk one behind the other. */
  inFile: boolean;
  /** Whether they have to go around something wide. */
  isWide: boolean;
  /** The sides on which a thing stands that only their own way leads around, so they keep to it. */
  isShut?: { left?: boolean; right?: boolean };
}

/** People see each other from this far away, in meters. */
const SEES = 6;
/** The same for a cart that somebody pulls, because the way around it is longer. */
const SEES_CART = 10;
/** Between the middles of two bodies who pass each other, in meters. */
const PASSES = 0.8;
/** From the middle of a cart to whoever walks past its end, in meters. */
const CART_REACHES = 1.9;
/** Between two who walk one behind the other, in meters. */
const FOLLOWS = 1.15;
/** Two who walk beside each other this far apart are in nobody's way, in meters. */
const BESIDE = 0.6;
/** As a cosine: more than this against each other, and more than that the same way. */
const [AGAINST, ALONG] = [-0.35, 0.45];
/** Whoever is slower than this stands, in meters per second. */
const STANDS = 0.12;
/** Two whose ways cross look so many seconds ahead. */
const FORESEES = 3;
/** How fast somebody goes who lets another one pass, as a share of their usual speed. */
const LETS_PASS = 0.3;

/** Tells everybody how to go on without running into anybody. */
export function makeRoom(bodies: readonly Body[]): Advice[] {
  const advice = bodies.map((): Advice => ({
    left: Infinity,
    right: Infinity,
    pace: 1,
    inFile: false,
    isWide: false,
  }));
  bodies.forEach((one, i) => {
    if (!one.isFree) return;
    const [sin, cos] = [Math.sin(one.heading), Math.cos(one.heading)];
    const own = advice[i]!;
    bodies.forEach((other, k) => {
      if (other.group === one.group) return;
      const [dx, dz] = [other.x - one.x, other.z - one.z];
      const sees = other.wide && other.speed > STANDS ? SEES_CART : SEES;
      if (Math.abs(dx) > sees || Math.abs(dz) > sees) return;
      const ahead = dx * sin + dz * cos;
      // Positive to the right of whoever looks ahead.
      const beside = dz * sin - dx * cos;
      if (other.isThing && one.leadsAround?.(other)) {
        // Only their own way does. Somebody else may have sent them to the side, and into it.
        if (Math.abs(beside) < CART_REACHES && Math.abs(ahead) < 0.6 * SEES)
          own.isShut = { ...own.isShut, [beside > 0 ? 'right' : 'left']: true };
        return;
      }
      const along = Math.cos(other.heading - one.heading);
      const passes = PASSES + (other.wide ?? 0);
      const isInLine = one.line !== null && one.line === other.line;
      const waits = isInLine && other.ticket < one.ticket;
      if (other.speed < STANDS && !waits) {
        if (ahead - passes < (one.stopsIn ?? Infinity)) walkAround(own, ahead, beside, passes);
      } else if (along < AGAINST && !waits) pass(own, ahead, beside, passes);
      else if (along > ALONG || waits)
        follow(own, one, {
          ...{ ahead, beside, speed: other.speed * along },
          isFirst: isInLine ? waits : k < i,
          wide: other.wide ?? 0,
        });
      else if (yields(one, other, { dx, dz, beside, passes })) {
        // Nobody steps in front of a cart, and whoever is there already does not wait for it.
        const off = Math.abs(dx * Math.cos(other.heading) - dz * Math.sin(other.heading));
        own.pace = Math.min(own.pace, !other.wide ? LETS_PASS : off > passes ? 0 : 1);
      }
    });
  });
  return advice;
}

/** Both go to the right until there is room between them, so each does half of it. */
function pass(own: Advice, ahead: number, beside: number, passes: number): void {
  if (ahead < -0.3 || beside > passes) return;
  own.inFile ||= ahead > 0;
  const missing = beside + passes;
  // Whoever pulls a cart keeps to their way, so the other one does all of it.
  const isCart = passes > PASSES;
  own.isWide ||= isCart;
  own.left = Math.min(own.left, missing > 0 && !isCart ? -missing / 2 : -missing);
}

/** Goes around somebody who stands there, on the side on which there is more room. */
function walkAround(own: Advice, ahead: number, beside: number, passes: number): void {
  if (ahead < -0.3 || ahead > 0.6 * SEES || Math.abs(beside) > passes) return;
  own.isWide ||= passes > PASSES;
  if (beside < 0.1) own.left = Math.min(own.left, -(beside + passes));
  else own.right = Math.min(own.right, beside - passes);
}

function follow(
  own: Advice,
  one: Body,
  other: { ahead: number; beside: number; speed: number; isFirst: boolean; wide: number },
): void {
  const { ahead, beside, speed, isFirst, wide } = other;
  const apart = FOLLOWS + wide;
  if (Math.abs(beside) > BESIDE + wide || ahead > 2 * apart) return;
  // Of two in the same place, the later one waits, and everybody lets a cart go first.
  if (ahead < (wide > 0 ? -apart : isFirst ? -FOLLOWS / 4 : FOLLOWS / 4)) return;
  const wanted = Math.max(0, speed) + (ahead - apart) * 1.5;
  own.pace = Math.min(own.pace, clamp(wanted / Math.max(0.1, one.usual), 0, 1));
}

/** Whether somebody lets another one pass who comes from the side. */
function yields(
  one: Body,
  other: Body,
  { dx, dz, beside, passes }: { dx: number; dz: number; beside: number; passes: number },
): boolean {
  // As they would go on, not as slowly as they walk while they let somebody pass.
  const [vx, vz] = [
    Math.sin(other.heading) * other.speed - Math.sin(one.heading) * one.usual,
    Math.cos(other.heading) * other.speed - Math.cos(one.heading) * one.usual,
  ];
  const closing = -(dx * vx + dz * vz) / Math.max(1e-6, vx * vx + vz * vz);
  if (closing < 0 || closing > FORESEES) return false;
  const least = Math.hypot(dx + vx * closing, dz + vz * closing);
  // Whoever comes from the right goes first, and a cart before anybody else.
  return least < passes && (beside > 0 || passes > PASSES);
}
