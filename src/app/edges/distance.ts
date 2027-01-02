/**
 * The lower right corner: where the eye is, and how it gets back. Four distances, from a window to
 * the whole system, and a light behind the one where the eye is. It stretches to the next one as
 * soon as somebody goes there. The sign of the town is home, from everywhere. On a phone that lies on
 * its side, the column lies down as well.
 *
 * Two things join it only while they are needed: a needle over the column once somebody has turned
 * the eye, and beside it the name of whoever lives at this window, or whom the eye goes along with.
 */

import { make, svg } from '../dom.ts';
import type { Fade } from '../frost/fade.ts';
import type { Pane, Place } from '../frost/pane.ts';
import { Spring } from '../frost/spring.ts';
import { SCALES, SCALE_WORDS, type Scale, type Stand } from '../play/eye.ts';
import type { Play } from '../play/play.ts';
import { cardOf, type Thing } from '../play/things.ts';
import type { OfferName, Visit } from '../visit.ts';
import { Drawer } from './drawer.ts';
import { FirstSteps } from './first-steps.ts';
import { key, mark, originOf, show } from './parts.ts';
import { BAR, GAP, KEY, type Room, aboveTime, edge, inset, isLying, isStacked } from './room.ts';

/** From far away to close by, as from above to below. */
const ORDER = [...SCALES].reverse();
const STEP = KEY;
/** The side that goes ahead, and the one that is drawn after it. So the light stretches. */
const AHEAD = { seconds: 0.3, damping: 0.95 };
const BEHIND = { seconds: 0.46, damping: 0.95 };

/** Width of a phone on its side from which on a name fits between the years and the distances. */
const ROOM_BETWEEN = 800;

/** Degrees that a hand has to turn the eye before the needle comes, and that count as north. */
const TURNED = 12;
const NORTH = 1;
/** How the eye turns back to the north: without haste, and without passing it. */
const TURNING = { seconds: 0.9, damping: 1 };
/** Degrees by which the eye may differ from its way to the north before a hand has turned it. */
const DISTURBED = 1.5;

/** Whoever stands beside the column, with what can be done about it. */
interface Company {
  readonly name: string;
  readonly thing: Thing | null;
  readonly hasNext: boolean;
  /** The way out of their company, or null where the eye only happens to be with them. */
  readonly leave: { readonly name: string; readonly act: () => void } | null;
}

export class Distance {
  readonly pane: Pane;
  private readonly room: Room;
  private readonly visit: Visit;
  private readonly play: Play;
  private readonly keys: Record<Scale, HTMLButtonElement>;
  private readonly column: HTMLElement;
  private readonly light = make('i', { class: 'light' });
  private readonly upper = new Spring(0, AHEAD);
  private readonly lower = new Spring(STEP, AHEAD);
  private written = '';

  private readonly needle = needle();
  private readonly northKey: HTMLButtonElement;
  private readonly needleComes: Fade;
  /** The direction in which the eye looked before anybody turned it, in degrees. */
  private untouched: number | null = null;
  private isTurned = false;
  private hasNeedle = false;
  /** Degrees that are still missing to the north, while the eye turns back to it. */
  private northward: Spring | null = null;
  private needleAt = '';

  private readonly tag: Pane;
  private readonly tagDrawer: Drawer;
  private readonly next: HTMLButtonElement;
  private readonly leaveKey: HTMLButtonElement;
  private company: Company | null = null;
  private named = '';
  /** The key that the name belongs to. It goes back into it, even if the eye has gone elsewhere. */
  private tagOf: Scale = 'window';

  private readonly firstSteps: FirstSteps;

  constructor(room: Room, visit: Visit, play: Play) {
    this.room = room;
    this.visit = visit;
    this.play = play;
    const one = (scale: Scale): HTMLButtonElement =>
      key({
        sign: scale,
        name: SCALE_WORDS[scale],
        data: { scale },
        act: () => play.eye.goTo(scale),
      });
    this.keys = {
      system: one('system'),
      planet: one('planet'),
      town: one('town'),
      window: one('window'),
    };
    this.northKey = key({
      class: 'north',
      sign: this.needle,
      name: 'Turn to the north',
      letter: 'N',
      act: () => this.turnNorth(),
    });
    this.northKey.inert = true;
    this.needleComes = room.fade(this.northKey);
    this.column = make(
      'div',
      { class: 'distance' },
      make(
        'div',
        { class: 'scales' },
        this.northKey,
        this.light,
        ...ORDER.map((scale) => this.keys[scale]),
      ),
    );
    this.pane = room.pane('piece');
    this.pane.node.setAttribute('role', 'group');
    this.pane.node.setAttribute('aria-label', 'Where the eye is');
    this.pane.fill(this.column);
    this.next = key({
      sign: 'onward',
      name: 'Another window',
      act: () => this.act('another window'),
    });
    this.leaveKey = key({
      sign: 'close',
      name: 'Stay behind',
      letter: 'Esc',
      act: () => this.leave(),
    });
    this.tag = room.pane('piece beside-eye');
    this.tagDrawer = new Drawer(
      room,
      'tag',
      'left',
      make('div', { class: 'bar' }, this.next, this.leaveKey),
    );
    this.tag.fill(this.tagDrawer.node);
    this.firstSteps = new FirstSteps(room, visit.canvas);
  }

  private act(name: OfferName): void {
    this.visit.offers.find((offer) => offer.name === name)?.act();
  }

  settle(): void {
    this.column.classList.toggle('lying', isLying());
    this.drawLight();
    this.pane.stand(this.place);
    if (this.tag.isOpen) this.tag.follow(this.beside(this.tagOf));
    this.firstSteps.settle();
  }

  private get place(): Place {
    const top = innerHeight - aboveTime();
    return { left: innerWidth - edge.right, top, x: 1, y: 1 };
  }

  /** Beside a key of the column. The column stands still, so nothing has to be measured. */
  private beside(scale: Scale): Place {
    const { left, top } = this.place;
    if (isLying()) {
      // Between the years and the distances, or over them where a phone is too short for that.
      if (innerWidth < ROOM_BETWEEN) return { left, top: top - BAR - GAP, x: 1, y: 1 };
      return { left: left - this.column.offsetWidth - GAP, top, x: 1, y: 1 };
    }
    // In a narrow window, the line of years takes the lowest row.
    const lowest = isStacked() ? innerHeight - inset.bottom() - BAR / 2 : Infinity;
    return {
      left: innerWidth - inset.right(),
      top: Math.min(lowest, top - 1 - STEP * (SCALES.indexOf(scale) + 0.5)),
      x: 1,
      y: 0.5,
    };
  }

  /** Writes what can only change when something has happened. */
  update(): void {
    const { visit, play, keys } = this;
    const isLanded = visit.run !== null;
    // Where nobody has landed, there is no town and no window, and the planet is home.
    for (const scale of ['town', 'window'] as const) show(keys[scale], isLanded);
    mark(keys.town, 'data-letter', 'H');
    mark(keys.planet, 'data-letter', isLanded ? '' : 'H');
    for (const scale of SCALES) {
      const isClosed = !play.eye.canGoTo(scale);
      if (keys[scale].disabled !== isClosed) keys[scale].disabled = isClosed;
    }
    const { now } = play.eye;
    this.writeStand(now);
    this.updateTag(now);
  }

  private writeStand({ scale, isAstray }: Stand): void {
    const written = `${scale} ${isAstray}`;
    if (written === this.written) return;
    this.written = written;
    for (const one of SCALES) mark(this.keys[one], 'aria-pressed', String(one === scale));
    // Far from the town, its key leads back to it and does not say that one is there.
    this.column.classList.toggle('astray', isAstray);
    mark(this.keys.town, 'data-tip', isAstray ? 'Back to the town' : SCALE_WORDS.town);
  }

  private companyAt({ scale, heading, followed }: Stand): Company | null {
    const { visit, play } = this;
    const { run, day, facts } = visit;
    if (visit.followed) {
      const { name, person } = visit.followed.life;
      const leave = { name: 'Back to the whole town', act: () => this.act('let go') };
      return { name, thing: { kind: 'person', person }, hasNext: false, leave };
    }
    const card = followed && run && cardOf(followed, run.state, facts, day);
    if (card) {
      const leave = { name: 'Stay behind', act: () => void play.eye.goAlongWith(null) };
      return { name: card.title, thing: followed, hasNext: false, leave };
    }
    // An eye in the hand of a visitor can be as low as a window, and is at nobody's.
    const resident = scale === 'window' && heading === null ? visit.resident : null;
    if (!resident || resident.name === '') return null;
    const [there] = visit.view.residents;
    const person = there?.resident ?? there?.last ?? null;
    return {
      name: resident.name,
      thing: person === null ? null : { kind: 'person', person },
      hasNext: visit.offers.some(({ name }) => name === 'another window'),
      leave: null,
    };
  }

  private updateTag(now: Stand): void {
    const { tag, tagDrawer, keys } = this;
    const company = this.companyAt(now);
    this.company = company;
    if (!company) {
      if (tag.isOpen) tag.close(originOf(keys[this.tagOf]));
      return;
    }
    this.tagOf = now.scale;
    show(this.next, company.hasNext);
    show(this.leaveKey, company.leave !== null);
    if (company.leave) {
      mark(this.leaveKey, 'data-tip', company.leave.name);
      mark(this.leaveKey, 'aria-label', company.leave.name);
    }
    const isAlone = !company.hasNext && !company.leave;
    const named = `${company.name} ${isAlone}`;
    if (named !== this.named) {
      this.named = named;
      // Nobody is seen while the glass opens for somebody else.
      if (!tag.isOpen) tagDrawer.empty();
      tagDrawer.hold(this.nameOf(company, isAlone));
    } else tagDrawer.fit();
    const place = this.beside(now.scale);
    if (!tag.isOpen) tag.open(originOf(keys[now.scale]), place);
    else {
      tag.measure();
      tag.glide(place);
    }
  }

  private nameOf({ name }: Company, isAlone: boolean): HTMLButtonElement {
    return key({
      class: isAlone ? 'who alone' : 'who',
      words: name,
      name: 'Who this is',
      act: () => this.company?.thing && this.play.choose(this.company.thing),
    });
  }

  /** Lets go of whomever the eye goes along with, or whose whole life is told. */
  leave(): void {
    this.company?.leave?.act();
  }

  /** Goes home, from wherever the eye is. */
  goHome(): void {
    this.play.eye.goTo(this.visit.run ? 'town' : 'planet');
  }

  // -------------------------------------------------------------------------
  // The needle

  /** Turns the eye to the north on the shorter way. */
  turnNorth(): void {
    const { eye } = this.play;
    const { heading } = eye.now;
    // To turn would end a flight halfway.
    if (heading === null || eye.isTravelling) return;
    // Whatever still runs on from the last drag ends here.
    eye.turn(0);
    this.northward = new Spring(-signed(heading), TURNING);
    this.northward.aim(0);
  }

  private turnOn(heading: number, seconds: number): void {
    const { northward, play, visit } = this;
    if (!northward) return;
    // Whoever turns the eye meanwhile, or sends it somewhere, has the last word.
    const isDisturbed = Math.abs(signed(heading + northward.value)) > DISTURBED;
    if (isDisturbed || play.eye.isTravelling) {
      this.northward = null;
      return;
    }
    if (visit.view.calm) northward.jump(0);
    else northward.advance(seconds, 0.05);
    play.eye.turn(-northward.value - signed(heading));
    if (northward.rests) this.northward = null;
  }

  private watchNeedle({ heading, scale }: Stand, seconds: number): void {
    if (heading === null) {
      this.untouched = null;
      this.isTurned = false;
      this.northward = null;
    } else {
      this.turnOn(heading, seconds);
      // On a flight, nobody has turned the eye by hand.
      if (this.untouched === null || this.play.eye.isTravelling) this.untouched = heading;
      // Whoever turns all the way around only passes the north.
      const { isAtRest } = this.visit.view.camera;
      const isNorth = isAtRest && Math.abs(signed(heading)) < NORTH;
      if (isNorth) [this.isTurned, this.untouched] = [false, heading];
      else if (Math.abs(signed(heading - this.untouched)) > TURNED) this.isTurned = true;
      const at = `${-Math.round(heading * 2) / 2}deg`;
      if (this.hasNeedle && at !== this.needleAt) this.needle.style.rotate = this.needleAt = at;
    }
    // Among the planets there is no north.
    const isNeeded = this.isTurned && scale !== 'system';
    if (isNeeded === this.hasNeedle) return;
    this.hasNeedle = isNeeded;
    this.northKey.inert = !isNeeded;
    this.column.classList.toggle('turned', isNeeded);
    if (isNeeded) this.needleComes.come();
    else this.needleComes.go();
    this.pane.measure();
  }

  /** Whether the eye rests over a living town, and nobody has begun anything else. */
  private isQuietOver({ scale }: Stand): boolean {
    const { play, room, visit } = this;
    if (!visit.run || visit.isOver || scale !== 'town') return false;
    // Beside another future, "Drag" would seem to be about the border between the two.
    if (visit.other) return false;
    return !play.tool && !play.thing && !room.isAsked && !play.eye.isTravelling;
  }

  // -------------------------------------------------------------------------
  // Every picture

  /** The eye can come somewhere else without anybody having touched a key. */
  advance(now: number, seconds: number): void {
    const { play, upper, lower } = this;
    const stand = play.eye.now;
    if (`${stand.scale} ${stand.isAstray}` !== this.written) {
      this.writeStand(stand);
      this.updateTag(stand);
    }
    this.watchNeedle(stand, seconds);
    this.firstSteps.advance(now, this.isQuietOver(stand));
    const place = ORDER.indexOf(stand.scale) * STEP;
    if (place !== upper.goal) {
      const goesDown = place > upper.goal;
      upper.aim(place, goesDown ? BEHIND : AHEAD);
      lower.aim(place + STEP, goesDown ? AHEAD : BEHIND);
    } else if (upper.rests && lower.rests) return;
    for (const spring of [upper, lower])
      if (this.visit.view.calm) spring.jump(spring.goal);
      else spring.advance(seconds, 0.05);
    this.drawLight();
  }

  private drawLight(): void {
    const { upper, lower, light } = this;
    const from = `${upper.value.toFixed(1)}px`;
    const length = `${Math.max(8, lower.value - upper.value).toFixed(1)}px`;
    const lies = isLying();
    light.style.transform = lies ? `translateX(${from})` : `translateY(${from})`;
    light.style.width = lies ? length : '';
    light.style.height = lies ? '' : length;
  }
}

/** An angle in degrees as the shorter way around, from -180 to 180. */
const signed = (degrees: number): number => ((((degrees + 180) % 360) + 360) % 360) - 180;

/** The needle of a compass. Its bright half points to the north. */
function needle(): SVGSVGElement {
  const node = svg('svg', { width: 16, height: 16, viewBox: '0 0 20 20', 'aria-hidden': 'true' });
  node.append(
    svg('path', { class: 'to-north', d: 'M10 2 12.7 10H7.3Z' }),
    svg('path', { class: 'to-south', d: 'M10 18 12.7 10H7.3Z' }),
  );
  return node;
}
