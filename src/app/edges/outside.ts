/**
 * What one can read and do while the whole system is in view. Words stand beside what they are
 * about: why the day is so long, how much light arrives, where water flows, and where a giant hides
 * the star. Before a landing, the planet itself can be pulled toward its star or away from it, and a
 * small pane says at once what that changes, there and for the people.
 *
 * It lies over the picture and under every key, so a hand in the system turns the eye around it and
 * never takes hold of the land, which is too far away for that.
 */

import { clamp, smoothstep } from '../../core/math.ts';
import { PARAMETER_DEFINITIONS } from '../../core/planet/parameters.ts';
import { derivePlanet, type PlanetFacts } from '../../core/planet/physics.ts';
import type { OnCanvas, SystemChart } from '../../view/view.ts';
import { make } from '../dom.ts';
import { factRows } from '../facts.ts';
import type { Over } from '../over.ts';
import type { Play } from '../play/play.ts';
import type { Visit } from '../visit.ts';
import type { Dial } from './dial.ts';
import { key, say, show } from './parts.ts';
import {
  DRAWN_TOGETHER,
  eclipseInWords,
  forPeople,
  lightInWords,
  tideInWords,
  waterInWords,
  whyDay,
} from './reasons.ts';
import { GAP, aboveBottom, edge, inset, isNarrow, type Room } from './room.ts';
import { dialsOf } from './values.ts';

const ORBIT = PARAMETER_DEFINITIONS.find((one) => one.key === 'orbitAu')!;
/** How much the distance changes, as a power of e, while a hand pulls the planet all the way to its star. */
const PULLS = 1.5;
/** Pixels that a hand may shake before it pulls, and radians that it turns the eye for each pixel. */
const STILL = 3;
const TURNS = 0.005;
/** How much further apart two fingers have to go. */
const PARTS = 1.25;
/** What a wheel has to turn before the eye leaves one place for the other, in its own unit. */
const WHEEL = 160;
/** Places of the way at which the words begin to come, and are all there. */
const COMES = [0.86, 0.98] as const;
/** Room between a thing and its words. */
const BESIDE = 14;

type Row = 'Light' | 'Temperature' | 'Water' | 'Year';
const ROWS: readonly Row[] = ['Light', 'Temperature', 'Water', 'Year'];
type Word = 'day' | 'star' | 'belt' | 'shadow' | 'tide' | 'twin';

/** What a pane of four rows says about a world. */
function rowsOf(visit: Visit, parameters = visit.planet.parameters, facts = visit.facts) {
  const known = new Map(factRows(parameters, facts));
  return {
    Light: lightInWords(facts),
    Temperature: known.get('Temperature')!,
    Water: waterInWords(facts),
    Year: known.get('Year')!,
  } satisfies Record<Row, string>;
}

export class Outside {
  /** Lies over the picture while the system is in view. */
  private readonly layer = make('div', { class: 'outside' });
  private readonly grip: HTMLElement;
  private readonly words: Record<Word, HTMLElement>;
  private readonly visit: Visit;
  private readonly play: Play;
  private readonly over: Over;
  private readonly pane;
  private readonly dial: Dial;
  private readonly numbers: Record<Row, HTMLElement>;
  private readonly people = make('p', { class: 'people', attributes: { role: 'status' } });
  private readonly hint = make('p', {
    class: 'hint',
    text: 'Pull the planet closer to its star, or away.',
  });
  private readonly back: HTMLButtonElement;
  /** What the values were written for, so that nothing is written twice. */
  private written: unknown = null;
  private first: { of: unknown; facts: PlanetFacts } | null = null;
  private hand: { x: number; y: number; orbit: number; hasPulled: boolean } | null = null;
  /** The fingers on the system: one turns it, and two that part lead back to the planet. */
  private readonly fingers = new Map<number, { x: number; y: number }>();
  /** How far two of them were apart when the second one came down. */
  private apart = 0;
  private wheeled = 0;
  /** Where the planet and its star stood in the last picture, in pixels. */
  private seen: { planet: OnCanvas & { radius: number }; star: OnCanvas } | null = null;

  constructor(room: Room, visit: Visit, play: Play, over: Over) {
    this.visit = visit;
    this.play = play;
    this.over = over;
    const word = (name: Word): HTMLElement => make('span', { class: `why ${name}` });
    this.words = {
      day: word('day'),
      star: word('star'),
      belt: word('belt'),
      shadow: word('shadow'),
      tide: word('tide'),
      twin: word('twin'),
    };
    this.grip = make('div', {
      class: 'grip',
      attributes: { 'aria-hidden': 'true', 'data-tip': 'Pull it closer to its star, or away' },
    });
    this.layer.append(...Object.values(this.words), this.grip);
    this.layer.hidden = true;
    document.body.append(this.layer);

    const [dial] = dialsOf({ name: 'Orbit', keys: ['orbitAu'], facts: [] }, visit);
    this.dial = dial!;
    this.numbers = {
      Light: make('dd'),
      Temperature: make('dd'),
      Water: make('dd'),
      Year: make('dd'),
    };
    this.back = key({
      words: 'Put it back',
      name: 'Back to where the planet was',
      // At once: whoever lands right after it would lose the landing to a planet that still moves.
      act: () => this.dial.value.change(this.dial.value.first(), true),
    });
    this.pane = room.pane('piece orbit-pane');
    this.pane.node.setAttribute('role', 'group');
    this.pane.node.setAttribute('aria-label', 'Move the orbit');
    this.pane.fill(
      make(
        'section',
        { class: 'sheet' },
        this.dial.node,
        make(
          'dl',
          { class: 'world-facts' },
          ...ROWS.flatMap((row) => [make('dt', { text: row }), this.numbers[row]]),
        ),
        this.people,
        this.hint,
        make('p', { class: 'fine', text: DRAWN_TOGETHER }),
        this.back,
      ),
    );
    this.listen();
  }

  /** Whether somebody may still move the planet: nobody has landed, and it has a star. */
  private get mayMove(): boolean {
    const { visit } = this;
    return visit.run === null && visit.shared === null && visit.facts.star !== null;
  }

  private listen(): void {
    const { grip, layer, visit, play } = this;
    grip.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !this.mayMove) return;
      event.stopPropagation();
      grip.setPointerCapture(event.pointerId);
      const { orbitAu } = visit.planet.parameters;
      this.hand = { x: event.clientX, y: event.clientY, orbit: orbitAu, hasPulled: false };
    });
    grip.addEventListener('pointermove', (event) => this.pull(event));
    const letGo = (): void => {
      const { hand } = this;
      this.hand = null;
      grip.classList.remove('held');
      if (hand?.hasPulled) this.dial.value.change(this.dial.value.now(), true);
    };
    grip.addEventListener('pointerup', letGo);
    grip.addEventListener('pointercancel', letGo);

    layer.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      layer.setPointerCapture(event.pointerId);
      if (this.fingers.size >= 2) return;
      this.fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      this.apart = this.spread;
    });
    layer.addEventListener('pointermove', ({ pointerId, clientX: x, clientY: y }) => {
      const before = this.fingers.get(pointerId);
      if (!before) return;
      this.fingers.set(pointerId, { x, y });
      if (this.fingers.size === 2) {
        if (this.spread > this.apart * PARTS) {
          this.fingers.clear();
          play.eye.goTo('planet');
        }
        return;
      }
      visit.view.turnOutside((before.x - x) * TURNS, (y - before.y) * TURNS);
      visit.redraw();
    });
    for (const end of ['pointerup', 'pointercancel'] as const)
      layer.addEventListener(end, ({ pointerId }) => this.fingers.delete(pointerId));
    layer.addEventListener('wheel', (event) => this.wheel(event, -1), { passive: false });
    // A hand that goes on away from a planet that is small already wants to see its system.
    visit.canvas.addEventListener('wheel', (event) => this.wheel(event, 1), { passive: true });
  }

  private get spread(): number {
    const [a, b] = this.fingers.values();
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  /** `way` is 1 for a wheel that leads out into the system, and -1 for one that leads back. */
  private wheel(event: WheelEvent, way: 1 | -1): void {
    const { eye } = this.play;
    if (way < 0) event.preventDefault();
    // Whoever stands at a place before the landing has nothing to turn a wheel for.
    const { view, isLooking } = this.visit;
    const isAtEnd = way < 0 || (view.isFarOut && !isLooking);
    if (!isAtEnd || eye.isTravelling || event.deltaY * way <= 0) {
      this.wheeled = 0;
      return;
    }
    this.wheeled += Math.abs(event.deltaY);
    if (this.wheeled < WHEEL) return;
    this.wheeled = 0;
    eye.goTo(way < 0 ? 'planet' : 'system');
  }

  private pull({ clientX, clientY }: PointerEvent): void {
    const { hand, seen } = this;
    if (!hand || !seen) return;
    const [dx, dy] = [clientX - hand.x, clientY - hand.y];
    if (!hand.hasPulled && Math.hypot(dx, dy) < STILL) return;
    hand.hasPulled = true;
    this.grip.classList.add('held');
    const [toX, toY] = [seen.star.x - seen.planet.x, seen.star.y - seen.planet.y];
    const long = Math.max(toX * toX + toY * toY, 1);
    // Every step counts for itself, because the picture moves under the hand.
    hand.x = clientX;
    hand.y = clientY;
    hand.orbit = clamp(
      hand.orbit * Math.exp((-PULLS * (dx * toX + dy * toY)) / long),
      ORBIT.minimum,
      ORBIT.maximum,
    );
    this.dial.value.change(Number(hand.orbit.toPrecision(3)), false);
    this.dial.write();
  }

  /** Writes what holds now, and what held before anybody moved the planet. */
  update(): void {
    const { visit, dial, numbers } = this;
    const { planet, facts, base } = visit;
    if (this.written === facts) return;
    this.written = facts;
    if (this.first?.of !== base) this.first = { of: base, facts: derivePlanet(base.parameters) };
    const before = rowsOf(visit, base.parameters, this.first.facts);
    const now = rowsOf(visit);
    for (const row of ROWS) {
      const isChanged = before[row] !== now[row];
      numbers[row].classList.toggle('changed', isChanged);
      // What both have in common is said once.
      const was = before[row].replace(/ of Earth’s$/, '');
      say(numbers[row], isChanged ? `${was} → ${now[row]}` : now[row]);
    }
    say(this.people, forPeople([planet.parameters, facts], [base.parameters, this.first.facts]));
    show(this.back, dial.isChanged);
    show(this.hint, !dial.isChanged);
    dial.write();
    say(this.words.day, whyDay(planet.parameters, facts));
    const pull = tideInWords(facts) ?? '';
    say(this.words.tide, facts.giant ? pull : '');
    const light = facts.star ? `Light: ${lightInWords(facts)}` : '';
    say(this.words.star, facts.giant ? light : `${light}\n${pull}`.trim());
    say(this.words.twin, `The same ${facts.giant ? 'moon' : 'planet'}, earlier`);
    say(this.words.belt, 'Here, water would flow');
    say(this.words.shadow, eclipseInWords(facts) ?? '');
  }

  /** Lets time pass. Runs after every picture, so that words stay with what they are about. */
  advance(seconds: number): void {
    const { visit, layer, pane, grip, dial } = this;
    const { view } = visit;
    const isThere = view.isCloser && !view.camera.isFree;
    const shown = isThere ? smoothstep(...COMES, -view.position) : 0;
    show(layer, shown > 0);
    document.documentElement.classList.toggle('in-system', shown > 0);
    const opens = shown > 0 && this.mayMove;
    this.over.isExplained = opens;
    if (opens !== pane.isOpen) this.openPane(opens);
    // What swings back comes to its end, also when the eye has left.
    dial.advance(seconds);
    if (shown <= 0) return;
    if (view.moveTo(visit.planet, visit.facts)) visit.redraw();
    this.update();
    const chart = view.chart(innerWidth / innerHeight);
    if (!chart) return;
    layer.style.opacity = shown.toFixed(3);
    this.stand(chart);
    show(grip, this.mayMove);
  }

  private openPane(opens: boolean): void {
    const { pane, seen } = this;
    const from = seen ? seen.planet : { x: innerWidth / 2, y: innerHeight };
    if (opens) pane.open(from, this.place);
    else pane.close(from);
  }

  /** The lower corner on the side of the star, or the upper edge of a narrow window. */
  private get place() {
    // There, the planet stands low, and nothing may lie on what one is to pull.
    if (isNarrow()) return { left: innerWidth / 2, top: inset.top() + GAP, x: 0.5, y: 0 };
    const isRight = (this.seen?.planet.x ?? innerWidth) < innerWidth / 2;
    return {
      left: isRight ? innerWidth - inset.right() - GAP : edge.left,
      top: innerHeight - aboveBottom(),
      x: isRight ? 1 : 0,
      y: 1,
    };
  }

  settle(): void {
    if (this.pane.isOpen) this.pane.follow(this.place);
  }

  /** Puts every word beside its thing, and the grip over the planet. */
  private stand({ marks, notes }: SystemChart): void {
    const inPixels = (at: OnCanvas): OnCanvas => ({ x: at.x * innerWidth, y: at.y * innerHeight });
    const markOf = (kind: string) => {
      const mark = marks.find((one) => one.kind === kind);
      return mark && { ...inPixels(mark), radius: mark.radius * innerHeight };
    };
    const [planet, star] = [markOf('colony'), markOf('star')];
    if (!planet) return;
    const wasRight = this.place.x;
    this.seen = { planet, star: star ?? { x: innerWidth / 2, y: 0 } };
    if (this.place.x !== wasRight) this.settle();
    const { grip, words } = this;
    const size = Math.max(44, planet.radius * 2);
    grip.style.width = grip.style.height = `${size.toFixed(1)}px`;
    grip.style.transform = `translate(${(planet.x - size / 2).toFixed(1)}px, ${(planet.y - size / 2).toFixed(1)}px)`;
    const isLow = planet.y + planet.radius + 60 > innerHeight - aboveBottom();
    this.put(words.day, {
      x: planet.x,
      y: isLow ? planet.y - planet.radius - BESIDE - 42 : planet.y + planet.radius + BESIDE,
    });
    this.put(words.star, star && { x: star.x, y: star.y + star.radius + BESIDE });
    const giant = markOf('giant');
    this.put(words.tide, giant && { x: giant.x, y: giant.y + giant.radius + BESIDE });
    const notesOf = (id: string): OnCanvas[] => notes.filter((one) => one.id === id).map(inPixels);
    // In front of a ball, or under the pane, words would belong to something else.
    const pane = this.pane.itself;
    const half = words.belt.offsetWidth / 2;
    const twins = notesOf('twin');
    const isFree = ({ x, y }: OnCanvas): boolean =>
      x > half + edge.left &&
      x < innerWidth - half - inset.right() &&
      y > inset.top() + 90 &&
      y < innerHeight - inset.bottom() - 30 &&
      [planet, star, giant].every(
        (ball) => !ball || Math.hypot(ball.x - x, ball.y - y) > ball.radius + half + 12,
      ) &&
      // A small one is about as wide as the words are high, and they may pass over or under it.
      twins.every((twin) => Math.abs(twin.x - x) > half + 44 || Math.abs(twin.y - y) > 52) &&
      (!this.pane.isOpen ||
        Math.abs(x - pane.x) > (pane.width ?? 0) / 2 + half ||
        Math.abs(y - pane.y) > (pane.height ?? 0) / 2 + 20);
    this.put(words.belt, notesOf('belt').find(isFree));
    this.put(words.shadow, notesOf('shadow')[0]);
    // The last one is where the world has just been.
    const earlier = twins.at(-1);
    this.put(
      words.twin,
      earlier && { x: earlier.x, y: earlier.y - planet.radius * 0.5 - BESIDE - 14 },
    );
  }

  /** Words stay whole inside of the window, and go where there is no place for them. */
  private put(word: HTMLElement, at: OnCanvas | undefined): void {
    const half = word.offsetWidth / 2;
    const isIn =
      at !== undefined &&
      word.textContent !== '' &&
      at.x > 0 &&
      at.x < innerWidth &&
      at.y > inset.top() &&
      at.y < innerHeight - inset.bottom() - 20;
    word.classList.toggle('open', isIn);
    if (!isIn) return;
    const x = clamp(at.x, half + edge.left, innerWidth - half - inset.right());
    word.style.transform = `translate(${(x - half).toFixed(1)}px, ${at.y.toFixed(1)}px)`;
  }
}
