/**
 * How people come to the bench on the heap, and how they leave it.
 *
 * It stands right in front of the eye, so nobody may be there from one picture to the next. While
 * years pass, a visit would last for less than a picture, so the bench stays empty, and whoever
 * sits there gets up first. Once the years stand still, somebody walks up and sits down.
 */

import { smoothstep } from '../core/math.ts';
import { figureAt } from './figures.ts';
import { figureFor, growthOf, type Appearance } from './appearance.ts';
import type { Sitter } from './bench.ts';
import type { Placement } from './settlement.ts';
import type { Outsider } from './traffic.ts';
import { gait } from './walk.ts';

/** How far somebody goes aside until they are out of the picture, and back toward the eye, in meters. */
const ASIDE = 4.2;
const BACK = 0.8;
/** Whoever has got up stands so far in front of the bench, in meters. */
const BEFORE_BENCH = 0.45;
/** People stroll here, in meters per second. */
const SPEED = 1.1;
/** Meters over which they set off, or come to stand. */
const SETS_OFF = 0.8;
/** The second one follows after so many seconds. */
const LATER = 0.7;
/** Number of the first figure. All others outside count up from zero. */
export const FIRST_FIGURE = -10;

const WAY = Math.hypot(ASIDE, BACK);

/** Somebody on the bench, in the shade of their suit. */
export interface Guest extends Sitter {
  readonly shade: number;
}

export class BenchVisit {
  /** Whoever sits there, comes, or leaves. They keep the suit in which they came. */
  private company: readonly Guest[] = [];
  private doing: 'sit' | 'come' | 'leave' = 'sit';
  private since = 0;

  /** Everybody who sits there, comes, or leaves. */
  get people(): readonly Guest[] {
    return this.company;
  }

  /** People who sit there now. */
  get seated(): readonly Guest[] {
    return this.doing === 'sit' ? this.company : [];
  }

  /**
   * Fits the visit to the moment. `wanted` is who should sit there. With `atOnce`, they do, as in
   * the first picture and after a jump.
   */
  fit(wanted: readonly Guest[], seconds: number, atOnce: boolean): void {
    if (atOnce) {
      this.company = wanted;
      this.doing = 'sit';
      return;
    }
    if (this.doing !== 'sit') {
      const last = (this.company.length - 1) * LATER;
      if (seconds - this.since < WAY / SPEED + last) return;
      if (this.doing === 'leave') this.company = [];
      this.doing = 'sit';
    }
    const isSame =
      wanted.length === this.company.length &&
      wanted.every(({ person }, i) => person === this.company[i]!.person);
    if (isSame) return;
    this.doing = this.company.length > 0 ? 'leave' : 'come';
    if (this.doing === 'come') this.company = wanted;
    this.since = seconds;
  }

  /**
   * Those who are on their way. `seatOf` tells where somebody would sit, `looksOf` what they look
   * like, and `height` how high the heap is.
   */
  walking(
    seconds: number,
    seatOf: (look: number) => Placement | undefined,
    looksOf: (person: number) => Appearance,
    height: (x: number, z: number) => number,
  ): Outsider[] {
    if (this.doing === 'sit') return [];
    const isComing = this.doing === 'come';
    // Whoever sits nearest to the way out leaves first and comes last, so nobody has to pass.
    const outward = this.company.map(({ look }) => {
      const { x = 0, z = 0, heading = 0 } = seatOf(look) ?? {};
      return Math.cos(heading) * x - Math.sin(heading) * z;
    });
    const turnOf = (i: number): number =>
      outward.filter((one) => (isComing ? one < outward[i]! : one > outward[i]!)).length;
    return this.company.flatMap(({ person, look, shade }, i): Outsider[] => {
      const seat = seatOf(look);
      if (!seat) return [];
      const waited = seconds - this.since - turnOf(i) * LATER;
      const gone = Math.min(WAY, Math.max(0, waited) * SPEED);
      const away = isComing ? WAY - gone : gone;
      if (away >= WAY) return [];
      const [sin, cos] = [Math.sin(seat.heading), Math.cos(seat.heading)];
      const left = (away / WAY) * ASIDE;
      const ahead = BEFORE_BENCH - (away / WAY) * BACK;
      const x = seat.x + cos * left + sin * ahead;
      const z = seat.z - sin * left + cos * ahead;
      const way = Math.atan2(cos * ASIDE - sin * BACK, -sin * ASIDE - cos * BACK);
      const looks = looksOf(person);
      const { variant: byHeight, size } = figureFor(growthOf(looks), looks.height);
      const variant = figureAt(byHeight, looks.ageYears);
      return [
        {
          ...{ kind: 'walker', variant, structure: null, shade },
          ...{ x, y: height(x, z), z, heading: isComing ? way + Math.PI : way, scale: size },
          motion: gait(gone / size, smoothstep(0, SETS_OFF, away), variant),
          ...{ figure: FIRST_FIGURE - i, person, errand: null, homeward: !isComing, there: null },
        },
      ];
    });
  }
}
