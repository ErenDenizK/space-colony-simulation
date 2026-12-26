/** The page: one planet, one colony, one line of time, and one way down. */

import '@fontsource-variable/atkinson-hyperlegible-next';
import './style.css';
import { spokenDays } from '../core/colony/colony.ts';
import {
  questionsAt,
  readQuestion,
  writeQuestion,
  type Question,
} from '../core/colony/questions.ts';
import type { Report } from '../core/colony/report.ts';
import { DAYS_PER_YEAR, type ColonyParameters, type ColonyState } from '../core/colony/types.ts';
import { readChanges, writeChanges, type Choices } from '../core/changes.ts';
import { RULES_VERSION } from '../core/colony/engine.ts';
import { createExperiment, defaultColony } from '../core/experiment.ts';
import { clamp, smoothstep } from '../core/math.ts';
import { describeBelow } from '../core/planet/below.ts';
import { checkPlanet, type PlanetIssue } from '../core/planet/check.ts';
import { generatePlanet } from '../core/planet/generate.ts';
import type { Planet, PlanetParameters } from '../core/planet/parameters.ts';
import { derivePlanet, type PlanetFacts } from '../core/planet/physics.ts';
import { FIRST_WORLD, PRESETS, findPreset } from '../core/planet/presets.ts';
import { arrivalClock, eclipseClock, eveningClock } from '../view/sky.ts';
import { Pace, SCALES } from '../view/pace.ts';
import { QUALITIES, type Quality } from '../view/stage.ts';
import type { Pointer } from '../view/asking.ts';
import { ColonyView } from '../view/view.ts';
import type { WorldData } from '../view/world.ts';
import { Telling, chooseBeats, tellBoth } from './beats.ts';
import { answerTo, type Reply } from './answers.ts';
import { Chart } from './chart.ts';
import { colonyControls, planetControls } from './controls.ts';
import { make, spoken } from './dom.ts';
import { nextShip, remarks, type Remark } from './far.ts';
import { foundingLine } from './founding.ts';
import { Jobs } from './jobs.ts';
import { hostOn, known, knownLine } from './known.ts';
import { lifeOf, whatRemains, type Life } from './lives.ts';
import { Opening } from './opening.ts';
import { farewell, portrait, type Portrait } from './people.ts';
import { openShared, wayIn, written } from './shared.ts';
import { Story, inNumbers } from './story.ts';
import { colonyToday } from './today.ts';
import { Timeline, endOf, lastDayOf } from './timeline.ts';
import { isNow, nextStep, wordsFor, type Watching } from './watching.ts';
import { Answer, LUCKS, questionList } from './whatif.ts';

const YEARS = 100;
/** Seconds for the way down, or back up. */
const DESCENT_SECONDS = 19;
/** The same way after a landing, while the years wait for the eye. */
const ARRIVAL_SECONDS = 14;
/** Seconds for a first look at the place before the years hurry on. */
const FIRST_LOOK_SECONDS = 3;
/** Rest of a way, as a share of all of it, at which the eye counts as arrived. It ends slowly. */
const NEARLY_THERE = 0.02;
/** Seconds in which one window for ships passes, or one year where nobody comes, seen from outside. */
const WINDOW_SECONDS = 10;
/** Pause, in milliseconds, after which the wheel begins a new pull. */
const PULL_PAUSE = 250;
/** Height of the star, as a sine, when a planet appears: enough light to see what the place is. */
const ARRIVAL_SINE = 0.34;
/** Height of the star once people live there: dusk, so that their windows can be seen. */
const SETTLED_SINE = -0.1;
/** Seconds in which the first evening falls, for an eye on its way down, and for one in place. */
const EVENING_ON_THE_WAY = 9;
const EVENING_SECONDS = 4;
/** Seconds for the way through a night to the hour at which a giant covers the star. */
const ECLIPSE_SECONDS = 8;

type Page = 'planet' | 'colony' | 'story';

const options = new URLSearchParams(location.search);

function chooseQuality(): Quality {
  const wish = options.get('quality');
  if (wish === 'low' || wish === 'medium' || wish === 'high') return QUALITIES[wish];
  const small = Math.min(screen.width, screen.height) < 600;
  return QUALITIES[small ? 'low' : 'medium'];
}

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const sheet = document.querySelector<HTMLElement>('#sheet')!;
const quality = chooseQuality();
const jobs = new Jobs();
/** The colony that lives by the real calendar, if the address asks for it. */
const shared = openShared(options, (source, today) => jobs.shared(source, today));
const view = new ColonyView(canvas, quality, () => {
  // An object has arrived in more detail.
  dirty = true;
});
view.stage.onRefusal = (reason) => {
  console.error('The graphics card refuses a program.', reason);
  purpose.textContent = 'Your graphics card cannot draw a part of this picture.';
};
view.stage.keepLand(options.get('land') === 'pages');
view.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Whether the sheet lies below the picture, as in style.css. */
const upright = matchMedia('(max-width: 760px) and (max-aspect-ratio: 1)');

let base: Planet = findPreset(FIRST_WORLD);
let planet: Planet = base;
let facts: PlanetFacts = derivePlanet(planet.parameters);
let seed = 1;
let colony: ColonyParameters = defaultColony(planet, seed);
/** A colony that has lived, with everything that it takes to bring it back. */
interface Lived {
  planet: Planet;
  colony: ColonyParameters;
  seed: number;
  state: ColonyState;
  report: Report;
  telling: Telling;
}
let run: Lived | null = null;
/** Another future of the same colony, in which one thing is different from some day on. */
interface Other {
  question: Question;
  state: ColonyState;
  report: Report;
  telling: Telling;
}
let other: Other | null = null;

/** A single life that is told instead of the whole story, with the eye at its window. */
interface Followed {
  life: Life;
  telling: Telling;
}
let followed: Followed | null = null;
/** Days that the window of someone who has died is still watched. */
const AFTER_LIFE_DAYS = 60;
/** Whether the page of the story shows the questions that can be asked. */
let asking = false;
/** Place of the border between two futures, as a share of the free width of the picture. */
let border = 0.5;
/** When the border began to move in from the side, or null once someone can move it. */
let borderStart: number | null = null;
/** The colony that lived before something was changed, to compare the next one with. */
let earlier: Lived | null = null;
/** A question from the address, until it has been asked. */
let sharedQuestion = options.get('if');
/** Someone whose life the address asks for, until it is told. */
let sharedLife = options.has('life') ? Number(options.get('life')) : null;

let day = 0;
let clock = 0.8;
let playing = false;
/** Whether the years begin by themselves as soon as the eye has come to where it is going. */
let awaited = false;
const opening = new Opening();
/** Whom the window at the end of the way down belongs to, as long as they live here. */
let host: number | null = null;
/** Whether the way down bends to each new house of theirs. */
let keepsUp = false;
/** Seconds of the telling that have passed, where time follows the story. */
let toldSeconds = 0;
let running = false;
let worldReady = false;
/**
 * Where the eye is going: 1 is the window, 0 is orbit, -1 is far outside, 'rest' is the lookout,
 * null stays put.
 */
let heading: number | 'rest' | null = null;
/** Speed of the eye along the way, in ways per second. */
let drift = 0;
/** Whether the eye passes through orbit without stopping there. */
let passing = false;
/** The way of the star to another hour: the first evening after the landing, or an eclipse. */
let evening: { from: number; to: number; start: number; seconds: number } | null = null;
let dirty = true;
/** Counts the runs, so that a stopped one cannot speak for the next. */
let runTicket = 0;

// ---------------------------------------------------------------------------
// The sheet

const planetName = make('h1');
const planetSummary = make('p');
const residentName = make('h1');
const residentLife = make('p');
const nextWindow = make('button', {
  class: 'quiet',
  text: 'Another window',
  attributes: { type: 'button' },
  on: {
    click: () => {
      say(null);
      if (followed) letGo();
      leaveHost();
      view.retarget(true);
      stopYears();
      heading = 1;
      showResident();
      showActions();
    },
  },
});
const followButton = make('button', {
  class: 'quiet',
  attributes: { type: 'button' },
  on: {
    click: () => {
      const person = whoIsMeant();
      if (run && person !== null) follow(lifeOf(run.state, run.state.people[person]!));
    },
  },
});
const letGoButton = make('button', {
  class: 'quiet',
  attributes: { type: 'button' },
  on: { click: () => letGo() },
});
/** What the picture answers when somebody points at it. It takes the place of the line above it. */
const answerLine = make('p', { class: 'answer', attributes: { 'aria-live': 'polite' } });
let answer: Reply | null = null;
const heads = [
  make('div', { class: 'head' }, planetName, planetSummary),
  make('div', { class: 'head' }, residentName, residentLife),
] as const;

/** Heights of the two heads. The room above the tabs grows from one to the other on the way down. */
const headHeights = [0, 0];
const headRoom = make('div', { class: 'heads' }, ...heads);
const headWatch = new ResizeObserver(() => {
  heads.forEach((head, i) => (headHeights[i] = head.offsetHeight));
  dirty = true;
});
for (const head of heads) headWatch.observe(head);

const switcher = make('nav', { class: 'switcher', attributes: { 'aria-label': 'Planets' } });
const choices = new Map<string, HTMLButtonElement>();
for (const preset of PRESETS) {
  const button = make('button', {
    text: preset.name.replace('The s', 'S').replace(/,.*/, ''),
    attributes: { type: 'button' },
    on: { click: () => void showPlanet(preset) },
  });
  choices.set(preset.id, button);
}
const another = make('button', {
  class: 'imagine',
  text: 'Imagine a new one',
  attributes: { type: 'button' },
  on: { click: () => void showPlanet(generatePlanet(1 + Math.floor(Math.random() * 99_999))) },
});
const elsewhere = (text: string, href: string): HTMLElement =>
  make('a', { text, attributes: { href } });
/** Whoever is alive just now stands above the worlds that somebody can settle. */
const alive = wayIn();
switcher.append(
  ...(shared
    ? [elsewhere('Settle a planet yourself', `?planet=${FIRST_WORLD}`)]
    : [...(alive ? [elsewhere(alive, '?shared')] : []), ...choices.values(), another]),
);

const pages: Record<Page, HTMLElement> = {
  planet: make('section', { class: 'page' }),
  colony: make('section', { class: 'page' }),
  story: make('section', { class: 'page' }),
};
const tabs = new Map<Page, HTMLButtonElement>();
const tabRow = make('div', { class: 'tabs' });
for (const [key, label] of [
  ['planet', 'Planet'],
  ['colony', 'Colony'],
  ['story', 'Story'],
] as const) {
  const button = make('button', {
    text: label,
    attributes: { type: 'button' },
    on: { click: () => openPage(key) },
  });
  tabs.set(key, button);
  tabRow.append(button);
}

/** What the planet is like. While a colony is told, the first page says it, and not the head. */
const about = make('p', { class: 'about' });
const factList = make('dl', { class: 'facts' });
const origins = make('p', {
  class: 'origins',
  text: 'All of this is derived from the values below.',
});
const warnings = make('div', { class: 'warnings' });
const planetRows = make('div');
const INVITATION = `Settle this planet and watch ${YEARS} years pass. Every person has a name, and nobody knows how it ends.`;
const OLD_LINK =
  'This link was made with older rules, so its story, or even its planet, may have changed.';
const purpose = make('p', { class: 'purpose' });
pages.planet.append(about, factList, origins, warnings, purpose, planetRows);

const story = new Story(
  (target) => {
    stopYears();
    moveTo(target);
  },
  shared ? null : (question) => void ask(question),
  (life) => follow(life),
);
const questions = make('div');
const emptyStory = make('p', {
  class: 'hint',
  text: 'Nobody has settled here yet. The story begins when the first people land.',
});
pages.story.append(emptyStory, questions, story.node);

const timeline = new Timeline((target) => {
  stopYears();
  moveTo(target);
});
const playButton = make('button', {
  class: 'quiet play',
  attributes: { type: 'button' },
  on: { click: () => togglePlay() },
});
timeline.node.querySelector('.timeline-words')!.append(playButton);

const hourSlider = make('input', {
  attributes: { type: 'range', min: '0', max: '240', step: '1', 'aria-label': 'Time of day' },
  on: {
    input: () => {
      say(null);
      const share = Number(hourSlider.value) / 240;
      // Where the star never moves, the slider moves the neighbors through the days.
      if (view.skyLength > 0) view.skyDays = share * view.skyLength;
      else {
        clock = share;
        evening = null;
        view.setMoment(day, clock);
      }
      showHour();
      dirty = true;
    },
  },
});
const hourWords = make('span');
const hourRow = make('label', { class: 'hour' }, hourWords, hourSlider);

/** Years play at dusk, so nobody would meet an eclipse. Whoever pauses is told its hour. */
const eclipseButton = make('button', {
  class: 'quiet eclipse',
  attributes: { type: 'button' },
  on: {
    click: () => {
      const goal = eclipseClock(planet.parameters, facts);
      if (goal === null) return;
      say(null);
      // Forward through the night: the star rises, and the giant takes it away.
      const to = goal > clock ? goal : goal + 1;
      evening = {
        from: clock,
        to,
        start: performance.now(),
        seconds: view.calm ? 0.01 : ECLIPSE_SECONDS,
      };
      // The heap is the place from which people see it.
      if (awaited) stopYears();
      if (run && !followed) heading = 'rest';
      dirty = true;
    },
  },
});

const mainButton = make('button', {
  class: 'main',
  attributes: { type: 'button' },
  on: { click: () => act() },
});
const againButton = make('button', {
  class: 'quiet',
  text: 'Try other luck',
  attributes: { type: 'button' },
  on: {
    click: () => {
      seed = 1 + (seed % 1000);
      earlier = null;
      colony = { ...colony, name: defaultColony(planet, seed).name };
      buildColonyPage();
      void settle();
    },
  },
});
const ifButton = make('button', {
  class: 'quiet',
  attributes: { type: 'button' },
  on: { click: () => openQuestions() },
});
const undoButton = make('button', {
  class: 'quiet',
  text: 'Undo the change',
  attributes: { type: 'button' },
  on: { click: () => void undo() },
});
/** On a phone, the names of the planets make room for the story, so the way onward is here. */
const onwardButton = make('button', {
  class: 'quiet onward',
  text: 'New planet',
  attributes: { type: 'button' },
  on: { click: () => another.click() },
});
const spaceButton = make('button', {
  class: 'quiet',
  attributes: { type: 'button' },
  on: {
    click: () => {
      const out = mayGoOut() && !isOutside() && (isInOrbit() || arrival() !== null);
      say(null);
      // Years that have begun go on in orbit. Those that wait for the eye do not begin there.
      if (awaited || out || isOutside()) stopYears();
      passing = out && view.position > 0;
      heading = out ? -1 : 0;
      showActions();
    },
  },
});
const foldButton = make('button', {
  class: 'fold',
  attributes: { type: 'button', 'aria-label': 'Fold the sheet away', 'aria-expanded': 'true' },
  on: { click: () => fold() },
});

const history = make('div', { class: 'history' }, make('div', {}, timeline.node));
const footer = make(
  'footer',
  {},
  history,
  hourRow,
  eclipseButton,
  make('div', { class: 'actions' }, mainButton),
  make(
    'div',
    { class: 'others' },
    spaceButton,
    nextWindow,
    followButton,
    letGoButton,
    onwardButton,
    ifButton,
    againButton,
    undoButton,
  ),
);
const body = make('div', { class: 'pages' }, pages.planet, pages.colony, pages.story);
sheet.append(switcher, headRoom, tabRow, body, footer, foldButton);

// What stays in reach while the sheet is folded away.
const smallWords = make('span');
const smallButton = make('button', { attributes: { type: 'button' }, on: { click: () => act() } });
const small = make('div', { class: 'small' }, smallButton, smallWords);
sheet.after(small);

/** What is written over the picture once the eye is on its way out. */
const chart = new Chart();
canvas.after(chart.node);

/** The line between two futures. It can be moved, so that either can be seen whole. */
const borderWas = make('span', { text: 'As it was' });
const borderNow = make('span');
const borderLine = make(
  'div',
  {
    class: 'border',
    attributes: {
      role: 'slider',
      tabindex: '0',
      'aria-label': 'Border between the two futures',
      'aria-valuemin': '0',
      'aria-valuemax': '100',
    },
    on: {
      pointerdown: (event) => borderLine.setPointerCapture(event.pointerId),
      pointermove: (event) => {
        if (!borderLine.hasPointerCapture(event.pointerId)) return;
        const { left } = view.covered;
        moveBorder((event.clientX / innerWidth - left) / (1 - left));
      },
      keydown: (event) => {
        const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
        if (step !== 0) moveBorder(border + step * 0.05);
      },
    },
  },
  borderWas,
  borderNow,
);
borderLine.hidden = true;
canvas.after(borderLine);

function moveBorder(share: number): void {
  borderStart = null;
  border = clamp(share, 0, 1);
  dirty = true;
}

const today = make('dl', { class: 'facts' });
const begun = make('div');
pages.colony.append(today, begun);

function showToday(): void {
  if (!run || !pages.colony.classList.contains('open')) return;
  const read = ({ state, report }: { state: ColonyState; report: Report }): [string, string][] => [
    ...colonyToday(state, day),
    ...(day >= lastDay() - 1 ? inNumbers(report) : []),
  ];
  // Where two futures differ, the second value belongs to the one with the change.
  const now = new Map(other && day > other.question.day ? read(other) : []);
  const rows = new Map(read(run));
  for (const label of now.keys()) if (!rows.has(label)) rows.set(label, '–');
  today.replaceChildren(
    ...[...rows].map(([label, value]) =>
      make(
        'div',
        {},
        make('dt', { text: label }),
        make(
          'dd',
          { text: value },
          now.has(label) &&
            now.get(label) !== value &&
            make('span', { class: 'other', text: now.get(label)! }),
        ),
      ),
    ),
  );
}

function openPage(next: Page): void {
  sheet.dataset['page'] = next;
  for (const [key, node] of Object.entries(pages) as [Page, HTMLElement][]) {
    node.classList.toggle('open', key === next);
    node.inert = key !== next;
    tabs.get(key)!.setAttribute('aria-current', String(key === next));
  }
  showToday();
}

function fold(): void {
  const folded = sheet.classList.toggle('folded');
  showActions();
  foldButton.setAttribute('aria-expanded', String(!folded));
  foldButton.setAttribute('aria-label', folded ? 'Open the sheet' : 'Fold the sheet away');
  // Keep drawing while the sheet slides, so that the picture moves along.
  movingUntil = performance.now() + 700;
}

function pressure(bar: number): string {
  if (bar < 0.0005) return 'Almost none';
  return bar < 0.01 ? `${spoken(bar * 1000)} millibars` : `${spoken(bar)} bar`;
}

function celsius(kelvin: number): string {
  const value = Math.round(kelvin - 273.15);
  return `${value < 0 ? '−' : ''}${Math.abs(value)} °C`;
}

/** What the giant and the way from home mean for this world, where it has them. */
function neighborEntries(): [string, string][] {
  const { giant, supply } = facts;
  const entries: [string, string][] = [];
  if (giant) {
    entries.push([
      'Giant in the sky',
      `${Math.round(giant.widthDegrees / 0.52)} times as wide as our Moon`,
    ]);
    if (giant.eclipseHours > 0 && giant.heightDegrees > 0)
      entries.push(['Longest eclipse', `${spoken(giant.eclipseHours)} hours`]);
  }
  if (describeBelow(facts))
    entries.push(['Molten rock', `${spoken(facts.moltenKilometers)} km down`]);
  if (supply) {
    entries.push(['Ships', `Every ${spokenDays(supply.intervalDays)}`]);
    entries.push(['Flight from home', spokenDays(supply.flightDays)]);
  }
  return entries;
}

function showFacts(): void {
  const p = planet.parameters;
  const site = facts.site;
  const entries: [string, string][] = [
    ['Gravity', `${spoken(facts.gravity / 9.81)} of Earth’s`],
    ['Temperature', celsius(site.temperatureKelvin)],
    ['Air pressure', pressure(site.pressureBar)],
    ['Starlight', facts.star ? `${spoken(facts.insolationEarth)} of Earth’s` : 'None'],
    [
      'Day',
      !facts.star
        ? 'No sun rises'
        : p.tidallyLocked
          ? 'Never ends'
          : site.dayHours <= 0
            ? 'None in this season'
            : site.dayHours > 72
              ? `${spoken(site.dayHours / 24)} days`
              : `${spoken(site.dayHours)} hours`,
    ],
    ['Year', facts.yearDays === null ? 'None' : `${spoken(facts.yearDays)} days`],
    ...neighborEntries(),
  ];
  factList.replaceChildren(
    ...entries.map(([label, value]) =>
      make('div', {}, make('dt', { text: label }), make('dd', { text: value })),
    ),
  );
  warnings.replaceChildren(
    ...checkPlanet(p, facts, planet.companions).map((issue) =>
      make('p', { class: issue.severity, text: issue.message }),
    ),
  );
}

function buildColonyPage(): void {
  begun.replaceChildren(
    make('h3', { text: 'What the first ship brings' }),
    colonyControls(colony, defaultColony(base, seed), seed, (next, luck) => {
      colony = { ...next, name: luck === seed ? next.name : defaultColony(planet, luck).name };
      seed = luck;
      forget();
      rememberInAddress();
    }),
  );
}

function showHour(): void {
  // Far outside, no hour of the day can be seen.
  const days = view.skyLength;
  const cycle =
    !shared &&
    facts.star !== null &&
    (days > 0 || !planet.parameters.tidallyLocked) &&
    !isOutside();
  hourRow.classList.toggle('open', cycle);
  hourSlider.disabled = !cycle;
  hourSlider.setAttribute('aria-label', days > 0 ? 'Days in the sky' : 'Time of day');
  hourSlider.value = String(Math.round((days > 0 ? view.skyDays / days : clock) * 240));
  const covered = eclipseClock(planet.parameters, facts);
  // While the years wait for the eye, it would push them aside when it leaves.
  const offered = cycle && !playing && !awaited && covered !== null;
  eclipseButton.classList.toggle('open', offered);
  eclipseButton.inert = !offered;
  if (covered !== null)
    eclipseButton.textContent = `The giant covers the sun at ${hourOf(covered)}`;
  if (days > 0) {
    hourWords.textContent = `Day ${Math.round(view.skyDays)}`;
    return;
  }
  hourWords.textContent = hourOf(clock);
}

function hourOf(share: number): string {
  const minutes = Math.round(share * 24 * 6) * 10;
  return `${Math.floor(minutes / 60) % 24}:${String(minutes % 60).padStart(2, '0')}`;
}

/** Where on its way the eye comes to the lookout. */
function restOn(): number {
  return view.restOn(innerWidth / innerHeight);
}

/** Whether the eye is at the window, or on the way there. */
function isDown(): boolean {
  // The opening only passes by the window, on its way to the hill.
  if (opening.isOn) return false;
  return heading === null ? view.position > 0.7 : heading === 1;
}

/** Whether the eye is on its way out into the system, or already there. */
function isOutside(): boolean {
  return heading === null ? view.position < -0.02 : heading === -1;
}

/** Whether the eye is in orbit, or on its way there. */
function isInOrbit(): boolean {
  return heading === null ? Math.abs(view.position) <= 0.02 : heading === 0;
}

/**
 * Two futures share one sky, but not their ships, and whoever follows a life stays at its window.
 * So the way out is only there for one whole colony, or for a planet without one.
 */
function mayGoOut(): boolean {
  return worldReady && !other && !followed;
}

/**
 * Says when the ship lands that is under way on this day. It is the way out for those who would
 * not look for one. While years pass, it would change all the time, so it waits for a pause.
 */
function arrival(): string | null {
  if (!run || playing || awaited || !mayGoOut()) return null;
  const next = nextShip(run.state, facts, day);
  if (next.kind !== 'flying') return null;
  return next.landsIn < 1 ? 'Ship lands today' : `Ship in ${spokenDays(next.landsIn)}`;
}

function showActions(): void {
  const down = isDown();
  const outside = isOutside();
  const waiting = isWaiting();
  const hopeless = !run && checkPlanet(planet.parameters, facts).some(isImpossible);
  mainButton.disabled = running || !worldReady || hopeless;
  mainButton.textContent = running
    ? run
      ? 'Living it once more'
      : `Living through ${YEARS} years`
    : !run
      ? hopeless
        ? 'Nobody can settle here'
        : earlier
          ? 'Settle again with this change'
          : 'Settle here'
      : waiting
        ? 'Let the years begin'
        : down
          ? 'Back to space'
          : `Go down to ${hostToday() === null ? 'a' : `${firstName(hostToday()!)}’s`} window`;
  // The ruins can be watched for years after the end, but the story is over then.
  const over = run !== null && day >= overDay();
  sheet.classList.toggle('settled', run !== null);
  sheet.classList.toggle('over', over && !down);
  sheet.classList.toggle('changed', run === null && earlier !== null);
  againButton.disabled = running;
  const orbiting = isInOrbit();
  spaceButton.hidden = down || (orbiting && !mayGoOut());
  const ship = down || outside ? null : arrival();
  spaceButton.textContent = outside
    ? 'Back to the planet'
    : (ship ?? (orbiting ? 'See the system' : 'Back to space'));
  sheet.classList.toggle('reaching', !run && !spaceButton.hidden);
  showHour();
  nextWindow.hidden = !down || view.litHomes < 2;
  const there = whoIsMeant();
  followButton.hidden = there === null;
  if (run && there !== null) followButton.textContent = `Follow ${firstName(there)}`;
  letGoButton.hidden = followed === null;
  if (followed) letGoButton.textContent = `Leave ${firstName(followed.life.person)}`;
  smallButton.textContent = mainButton.textContent;
  small.classList.toggle('open', run !== null && sheet.classList.contains('folded'));
  small.inert = !small.classList.contains('open');
  today.hidden = run === null;
  history.classList.toggle('open', run !== null || earlier !== null);
  undoButton.hidden = run !== null || earlier === null;
  // Beside another future, there is one thing to do next, and that is to ask again. Whoever has
  // just asked about somebody can follow them, and four actions do not fit on a phone.
  againButton.hidden =
    run === null || other !== null || followed !== null || there !== null || down;
  ifButton.hidden = run === null || asking || followed !== null;
  ifButton.disabled = running;
  ifButton.textContent = other ? 'What if something else' : 'What if…';
  // The main button says the same.
  playButton.hidden = run === null || waiting;
  about.hidden = run === null;
  // The end is where someone looks for the next planet.
  onwardButton.hidden = down || !over || other !== null || followed !== null;
  playButton.textContent = wordsFor(watching());
  emptyStory.hidden = run !== null;
  story.node.hidden = run === null || asking;
  questions.hidden = !asking;
  if (!shared) return;
  mainButton.hidden = run === null;
  for (const button of [ifButton, againButton, undoButton, onwardButton]) button.hidden = true;
}

// ---------------------------------------------------------------------------
// What the visitor does

/** Stops the years, or keeps them from beginning by themselves. */
function stopYears(): void {
  playing = false;
  awaited = false;
  if (opening.end()) heading = 'rest';
}

/** Whether a colony has landed, and its years wait for the eye. */
function isWaiting(): boolean {
  return awaited && !followed && !other;
}

/**
 * Begins the years, wherever the eye is. The first moment could be read on the way, so whoever has
 * waited for the eye, or no longer wants to, gives it only a first look.
 */
function beginYears(look = FIRST_LOOK_SECONDS): void {
  stopYears();
  togglePlay();
  const { telling } = (followed ?? other ?? run)!;
  toldSeconds = Math.max(toldSeconds, telling.afterReading(day) - look);
}

/** The one whom the visitor got to know, while they live here and only one future is shown. */
function hostToday(): number | null {
  if (!run || other || followed) return null;
  return hostOn(run.state, shared?.person ?? null, day);
}

/** Points the way down at the window of somebody known, or at the best one if they are gone. */
function chooseWindow(): void {
  // Whoever follows a life comes back to its window.
  if (followed) {
    view.retarget();
    return;
  }
  host = hostToday();
  keepsUp = host !== null;
  view.follow(host);
  if (host === null) view.retarget();
}

/** Gives the window at the end of the way down back to whoever lives there. */
function leaveHost(): void {
  if (host !== null) view.follow(null);
  host = null;
  keepsUp = false;
}

/** Sends the eye somewhere, and lets the years begin once it is there. */
function playFrom(goal: 1 | 'rest'): void {
  const still = options.has('still');
  const place = goal === 'rest' ? restOn() : goal;
  if (view.position < 0 || goal === 1 || (!still && view.position < place)) heading = goal;
  passing = view.position < 0;
  awaited = !still && Math.abs(place - view.position) > NEARLY_THERE && heading === goal;
  playing = !still && !awaited;
}

/** Stops a run that nobody waits for any more. */
function stopRunning(): void {
  runTicket += 1;
  running = false;
  jobs.stopRun();
}

/** Last day that can be looked at in any of the futures that are shown. */
function lastDay(): number {
  if (run && followed) return Math.min(lastDayOf(run.state), followed.life.until + AFTER_LIFE_DAYS);
  if (run && shared) return shared.lastDay;
  return Math.max(run ? lastDayOf(run.state) : 0, other ? lastDayOf(other.state) : 0);
}

function watching(): Watching {
  const apart = followed !== null || other !== null;
  return { shared: shared !== null, playing, apart, day, lastDay: lastDay() };
}

/** Whether the shared colony is shown as it is at this moment, or is still on its way. */
function isToday(): boolean {
  return isNow(watching());
}

/** Day from which on nothing new is told: everyone is gone, or the last year has passed. */
function overDay(): number {
  if (followed) return lastDay() - 1;
  if (run && shared) return endOf(run.state) ?? Infinity;
  const ends = [run, other].map((future) => (future ? (endOf(future.state) ?? Infinity) : 0));
  return Math.min(Math.max(...ends), lastDay() - 1);
}

/** Who lives behind the window that the way down ends at, or lived there last. */
function whoIsThere(): number | null {
  const [there] = view.residents;
  return there?.resident ?? there?.last ?? null;
}

/** Whoever can be followed from here on: somebody whom the visitor asked about, or the resident. */
function whoIsMeant(): number | null {
  if (followed || other) return null;
  return answer?.person ?? (isDown() ? whoIsThere() : null);
}

/**
 * Puts an answer under the name on the sheet, or gives the place back to what it says otherwise.
 * Every move through time or space has to clear the answer, because it holds for one moment.
 */
function say(next: Reply | null): void {
  if (!next && !answer) return;
  answer = next;
  const near = view.position > 0.77 ? 1 : 0;
  if (next) heads[near].append(answerLine);
  answerLine.textContent = next?.text ?? '';
  planetSummary.hidden = next !== null && near === 0;
  residentLife.hidden = next !== null && near === 1;
  showResident();
  showActions();
}

function firstName(person: number): string {
  return run?.state.people[person]?.name.split(' ')[0] ?? '';
}

/** Tells the life of one person, and keeps the eye at their window through all their homes. */
function follow(life: Life): void {
  if (!run) return;
  dropOther();
  host = null;
  const { state } = run;
  followed = { life, telling: new Telling([state], life.moments) };
  timeline.show({ state, years: YEARS, marks: life.moments, today: shared?.lastDay });
  story.showInstead(
    state,
    lastDay(),
    life.moments,
    make(
      'div',
      {},
      make('h2', { text: life.name }),
      make('p', { text: whatRemains(state, state.people[life.person]!) }),
      make(
        'p',
        {},
        make('button', {
          class: 'quiet',
          text: 'Back to the whole story',
          attributes: { type: 'button' },
          on: { click: () => letGo() },
        }),
      ),
    ),
  );
  rememberInAddress();
  openPage('story');
  pages.story.scrollTop = 0;
  moveTo(life.from);
  view.follow(life.person);
  view.furnished = true;
  playFrom(1);
  toldSeconds = followed.telling.secondsAt(life.from);
  showResident();
  showActions();
}

/** Goes back from one life to the story of the whole town. */
function letGo(): void {
  if (run) showAlone(run, day);
}

/** Shows one colony by itself again. Years that are passing go on from the same day. */
function showAlone(lived: Lived, at: number): void {
  dropOther();
  show(lived);
  moveTo(at);
  toldSeconds = lived.telling.secondsAt(day);
}

/** Lets go of the other future, or of the one life. The run that was lived stays. */
function dropOther(): void {
  if (followed) view.follow(null);
  followed = null;
  other = null;
  asking = false;
  jobs.stopLucks();
  borderLine.hidden = true;
}

/** Shows what could have been different on the day that is shown. */
function openQuestions(): void {
  if (!run) return;
  stopYears();
  asking = true;
  openPage('story');
  // Once all is over, the time to ask about is some years before the end.
  const end = endOf(run.state);
  if (day >= (end ?? lastDayOf(run.state)) - 1)
    moveTo(end === null ? day * 0.5 : Math.max(end * 0.6, end - 15 * DAYS_PER_YEAR));
  else showQuestions();
  showActions();
  pages.story.scrollTop = 0;
}

function showQuestions(): void {
  if (!run || !asking) return;
  questions.replaceChildren(
    questionList(
      questionsAt(run.state, createExperiment(planet, seed, colony, YEARS), day),
      (question) => void ask(question),
      () => {
        asking = false;
        showActions();
      },
    ),
  );
}

/** Lives the colony again with one thing changed, and shows both futures from `start` on. */
async function ask(question: Question, start = question.day): Promise<void> {
  const lived = run;
  // Nothing can change what happens to the shared colony.
  if (!lived || running || shared) return;
  // The picture must not show a future that nobody can ask about any more.
  if (other) showAlone(lived, day);
  dropOther();
  leaveHost();
  running = true;
  stopYears();
  showActions();
  const experiment = createExperiment(planet, seed, colony, YEARS);
  runTicket += 1;
  const ticket = runTicket;
  let result: Awaited<ReturnType<Jobs['fork']>> = null;
  try {
    result = await jobs.fork(experiment, question);
  } catch (error) {
    if (ticket === runTicket) fail('This run broke off. Ask something else.', error);
  }
  if (ticket !== runTicket) return;
  running = false;
  if (!result) {
    showActions();
    return;
  }
  // Somebody may have been followed meanwhile, whose life belongs to what was shown before.
  dropOther();
  const states = [lived.state, result.state];
  const founding = foundingLine(lived.state, planet.parameters, facts);
  const telling = new Telling(states, tellBoth(lived.state, result.state, question, founding));
  other = { question, ...result, telling };
  view.setRun(lived.state, result.state);
  timeline.show({
    state: lived.state,
    years: YEARS,
    marks: telling.beats,
    other: { state: result.state, day: question.day },
  });
  const answer = new Answer(lived, result, question, YEARS, () => {
    showAlone(lived, day);
  });
  story.showInstead(lived.state, overDay(), telling.beats, answer.node);
  jobs.tryLucks(experiment, question, LUCKS, (trial) => {
    if (other?.question === question) answer.add(trial);
  });
  borderNow.textContent = question.label;
  borderLine.hidden = false;
  borderStart = performance.now();
  rememberInAddress();
  openPage('story');
  pages.story.scrollTop = 0;
  moveTo(start);
  playFrom('rest');
  toldSeconds = telling.secondsAt(start);
  showActions();
}

/** Forgets the run, because its conditions no longer hold. */
function forget(): void {
  if (running) {
    stopRunning();
    showActions();
  }
  if (!run) return;
  dropOther();
  earlier = run;
  run = null;
  timeline.showEarlier(earlier.state);
  keepLastFrame();
  view.clearRun();
  stopYears();
  host = null;
  say(null);
  day = 0;
  showSummary();
  // Whoever changes a planet from far outside wants to see the orbits change.
  if ((heading !== null && heading !== -1) || view.position > 0) heading = 0;
  showActions();
}

function changeParameters(parameters: PlanetParameters, resting: boolean): void {
  planet = {
    ...planet,
    parameters,
  };
  facts = derivePlanet(parameters);
  showFacts();
  if (!resting) return;
  forget();
  rememberInAddress();
  void loadWorld(false);
}

async function loadWorld(chosen: boolean): Promise<void> {
  // An edit of a planet that is still on its way has to bring it into the picture as well.
  const arriving = chosen || slideEnd === 1;
  worldReady = false;
  showActions();
  const wanted = planet;
  let world: WorldData | null;
  try {
    world = await jobs.world(wanted, quality.terrainSegments);
    if (arriving) await gone;
  } catch (error) {
    fail('This planet could not be built. Change a value or choose another one.', error);
    return;
  }
  // Someone has chosen another planet in the meantime.
  if (!world || wanted !== planet) return;
  if (!arriving) keepLastFrame();
  view.setWorld(wanted, world);
  if (arriving) clock = shared?.clock ?? arrivalClock(wanted.parameters, facts, ARRIVAL_SINE);
  view.setMoment(0, clock);
  worldReady = true;
  // Nobody has to wait for bad weather.
  void jobs.stormAir(world.look).then((storms) => {
    if (storms && view.setStormAir(wanted, storms)) dirty = true;
  }, console.error);
  if (arriving) slideTo(-1, 0);
  showHour();
  showActions();
  dirty = true;
}

/** Brings a planet into the picture. `changes` holds what someone changed about it before. */
async function showPlanet(next: Planet, changes = '', words = INVITATION): Promise<void> {
  purpose.textContent = words;
  base = next;
  const chosen = readChanges(changes, untouched());
  planet = { ...next, parameters: chosen.parameters };
  colony = chosen.colony;
  facts = derivePlanet(planet.parameters);
  stopRunning();
  dropOther();
  run = null;
  earlier = null;
  stopYears();
  host = null;
  say(null);
  evening = null;
  day = 0;
  heading = null;
  view.resting = false;
  drift = 0;
  for (const [id, button] of choices) button.setAttribute('aria-current', String(id === next.id));
  another.setAttribute('aria-current', String(!choices.has(next.id)));
  rememberInAddress();
  planetName.textContent = next.name;
  about.textContent = next.summary;
  showSummary();
  showFacts();
  planetRows.replaceChildren(planetControls(planet, base, changeParameters));
  buildColonyPage();
  openPage('planet');
  body.scrollTop = 0;
  gone = worldShown ? leave() : Promise.resolve();
  worldShown = true;
  showActions();
  await loadWorld(true);
}

/** The planet and the colony as they are offered before anyone changes something. */
function untouched(): Choices {
  return { parameters: base.parameters, colony: defaultColony(base, seed) };
}

/** Keeps the address in step, so that a planet worth keeping can be opened and shared again. */
function rememberInAddress(): void {
  // The shared colony has one address, whatever somebody looks at there.
  if (shared) return;
  const address = new URL(location.href);
  address.searchParams.set('planet', base.id.replace('random-', 'r'));
  // The luck belongs to the address only once someone has lived with it.
  if (run) {
    address.searchParams.set('seed', String(seed));
    address.searchParams.set('rules', String(RULES_VERSION));
  } else {
    address.searchParams.delete('seed');
    address.searchParams.delete('rules');
  }
  const changes = writeChanges(untouched(), { parameters: planet.parameters, colony });
  if (other) address.searchParams.set('if', writeQuestion(other.question));
  else address.searchParams.delete('if');
  if (followed) address.searchParams.set('life', String(followed.life.person));
  else address.searchParams.delete('life');
  if (changes) address.searchParams.set('change', changes);
  else address.searchParams.delete('change');
  window.history.replaceState(null, '', address);
}

/** Lets the star sink after the landing. Where it never moves, nothing happens. */
function startEvening(): void {
  if (!facts.star || planet.parameters.tidallyLocked) return;
  const goal = eveningClock(planet.parameters, facts, SETTLED_SINE);
  const seconds = awaited ? EVENING_ON_THE_WAY : EVENING_SECONDS;
  evening = { from: clock, to: goal, start: performance.now(), seconds };
}

function isImpossible(issue: PlanetIssue): boolean {
  return issue.severity === 'impossible';
}

/** Says that something went wrong, in the one place that is always on the first page. */
function fail(words: string, error: unknown): void {
  console.error(error);
  purpose.textContent = words;
  openPage('planet');
  showActions();
}

async function settle(): Promise<void> {
  if (checkPlanet(planet.parameters, facts).some(isImpossible)) return;
  dropOther();
  running = true;
  stopYears();
  showActions();
  const experiment = createExperiment(planet, seed, colony, YEARS);
  runTicket += 1;
  const ticket = runTicket;
  let result: Awaited<ReturnType<Jobs['run']>> = null;
  try {
    result = await jobs.run(experiment);
  } catch (error) {
    if (ticket === runTicket) fail('This run broke off. Try other luck or another value.', error);
  }
  if (ticket !== runTicket) return;
  running = false;
  if (!result) {
    showActions();
    return;
  }
  // Somebody may have been followed meanwhile, whose life belongs to what was shown before.
  dropOther();
  const founding = foundingLine(result.state, planet.parameters, facts);
  show({
    planet,
    colony,
    seed,
    ...result,
    telling: new Telling([result.state], chooseBeats(result.state, founding)),
  });
  openPage('story');
  // Whoever follows a link to two futures sees both, from the landing on.
  const question = sharedQuestion && readQuestion(result.state, sharedQuestion);
  sharedQuestion = null;
  const person = result.state.people[sharedLife ?? -1];
  sharedLife = null;
  const asked = options.has('still') || Boolean(question) || person !== undefined;
  opening.begin({ world: base.id, asked, calm: view.calm });
  moveTo((Number(options.get('still')) || 0) * DAYS_PER_YEAR);
  if (opening.isOn) chooseWindow();
  playFrom(opening.isOn ? 1 : 'rest');
  if (!options.has('hour')) startEvening();
  toldSeconds = 0;
  showActions();
  if (question) await ask(question, day);
  if (person && !question) follow(lifeOf(result.state, person));
}

/** Puts a colony on the planet, on the line of years, and into the story. */
function show(lived: Lived): void {
  leaveHost();
  run = lived;
  if (shared) {
    view.grow(lived.state);
    timeline.show({
      state: lived.state,
      years: 0,
      marks: lived.telling.beats,
      today: shared.lastDay,
      seen: shared.lastDay,
    });
    story.showSoFar(lived.state, lived.telling.beats);
    return;
  }
  view.setRun(lived.state);
  timeline.show({
    state: lived.state,
    years: YEARS,
    marks: lived.telling.beats,
    earlier: earlier?.state,
  });
  story.show(lived.state, lived.report, lived.telling.beats, earlier?.report);
  rememberInAddress();
}

/** Brings back the planet and the colony from before the last change. */
async function undo(): Promise<void> {
  if (!earlier) return;
  const old = earlier;
  earlier = null;
  stopRunning();
  run = null;
  stopYears();
  ({ planet, colony, seed } = old);
  facts = derivePlanet(planet.parameters);
  showFacts();
  planetRows.replaceChildren(planetControls(planet, base, changeParameters));
  buildColonyPage();
  await loadWorld(false);
  if (planet !== old.planet || !worldReady) return;
  show(old);
  openPage('story');
  moveTo(lastDayOf(old.state));
}

function act(): void {
  if (!run) {
    void settle();
    return;
  }
  say(null);
  if (isWaiting()) beginYears();
  else if (isDown()) {
    // A life that still waits for the eye would begin in orbit, where nobody sees it.
    if (awaited) stopYears();
    heading = 0;
  } else {
    stopYears();
    passing = view.position < 0;
    view.furnished = true;
    chooseWindow();
    heading = 1;
  }
  showActions();
}

function togglePlay(): void {
  if (!run) return;
  say(null);
  asking = false;
  const step = nextStep(watching());
  if (step === 'back to now') {
    moveTo(lastDay());
    return;
  }
  // With two futures, the story starts where they part, and a life starts with its first day.
  if (step === 'begin') moveTo(followed?.life.from ?? other?.question.day ?? 0);
  // Whoever asks for the years does not have to wait for the eye.
  awaited = false;
  playing = step !== 'pause';
  // The years would pass in the shadow of the giant.
  const covered = eclipseClock(planet.parameters, facts);
  if (!shared && playing && covered !== null && Math.abs(clock - covered) < 0.03) startEvening();
  toldSeconds = (followed ?? other ?? run).telling.secondsAt(day);
  showActions();
}

function moveTo(target: number): void {
  if (!run) return;
  const last = lastDay();
  say(null);
  day = clamp(target, 0, last);
  // Whoever is gone leaves the room to others.
  if (host !== null && host !== hostToday()) leaveHost();
  view.setMoment(day, clock);
  timeline.move(day);
  story.move(day);
  showSummary();
  showResident();
  showToday();
  showQuestions();
  if (day >= last) playing = false;
  showActions();
  dirty = true;
}

/**
 * The line under the name of the planet: what the place is like, and once people live there, what
 * became of the one whom the visitor got to know. While the years pass, it changes only together
 * with a new moment, so that nothing has to be read twice.
 */
function showSummary(): void {
  if (shared) {
    if (greeted !== shared.greeting) planetSummary.replaceChildren(written(shared.greeting));
    greeted = shared.greeting;
    return;
  }
  let line = base.summary;
  const person = run && known(run.state);
  if (run && person) {
    const told = (other ?? run).telling.beats.map((beat) => beat.day).filter((one) => one <= day);
    const at = playing ? (told.at(-1) ?? 0) : day;
    const before = told.findLast((one) => one < at) ?? 0;
    line = knownLine(run.state, person, at, before);
    const now = other ? knownLine(other.state, person, at, before) : line;
    if (now !== line) {
      planetSummary.replaceChildren(...bothFutures(line, now));
      return;
    }
  }
  if (planetSummary.textContent !== line) planetSummary.textContent = line;
}

/** Milliseconds between two moments of the shared colony. Its sun moves by a fifth of a degree. */
const MOMENT_MILLISECONDS = 4000;
/** What the page has said on top last. */
let greeted: object | null = null;
let lastAttended = -Infinity;

/** Shows the shared colony as it is now: at first, and after each step that it has taken since. */
async function liveOn(): Promise<void> {
  if (!shared) return;
  const isFirst = run === null;
  running = isFirst;
  const lived = await shared.catchUp(isToday);
  running = false;
  if (lived) {
    const { state } = lived;
    const founding = foundingLine(state, planet.parameters, facts);
    const telling = new Telling([state], chooseBeats(state, founding));
    const isKnown = isFirst || host !== null;
    show({ planet, colony, seed, ...lived, telling });
    moveTo(lastDay());
    if (isKnown) chooseWindow();
    if (isFirst) {
      openPage('story');
      heading = 'rest';
    }
  }
  showSummary();
  showActions();
}

/**
 * Lets the real clock move the sun, and the colony when its next step is over. Whoever looks at the
 * past or at one life is not disturbed, and finds the news on the way back to today.
 */
function attend(now: number): void {
  if (!shared || !worldReady || now - lastAttended < MOMENT_MILLISECONDS) return;
  lastAttended = now;
  clock = shared.clock;
  const isLive = isToday();
  if (isLive && shared.hasNews) void liveOn();
  if (isLive) shared.remember(view.position > 0.95 ? whoIsThere() : null);
  view.setMoment(isLive ? shared.day : day, clock);
  dirty = true;
}

/** Two sentences about one thing, each with the future that it belongs to. */
function bothFutures(was: string, now: string): HTMLElement[] {
  const both = [['As it was', was] as const, [other!.question.label, now] as const];
  return both.map(([future, text]) =>
    make('span', { class: 'life' }, make('span', { class: 'future', text: `${future}: ` }), text),
  );
}

/** Who is behind the window that the way down ends at, in one of the futures. */
function atWindow(state: ColonyState, index: number): Portrait {
  const { resident = null, last = null } = view.residents[index] ?? {};
  if (resident !== null) return portrait(state, resident, day);
  if (last !== null) return farewell(state, last, day);
  return { name: 'An empty room', lines: ['Nobody has lived here yet.'] };
}

function showResident(): void {
  // Whoever the eye moves away from keeps their words, so that nothing changes while it fades.
  const isLeft = heading === 'rest' && view.position > restOn() && !followed && !other;
  if (run && !(isLeft && residentName.textContent)) {
    const who = followed ? portrait(run.state, followed.life.person, day) : atWindow(run.state, 0);
    const twin = other && atWindow(other.state, 1);
    const same = !twin || twin.lines.join() === who.lines.join();
    residentName.textContent = same || twin.name === who.name ? who.name : 'One window, two lives';
    const said = ({ name, lines }: Portrait): string =>
      `${name === residentName.textContent ? '' : `${name}. `}${lines.join(' ')}`;
    residentLife.replaceChildren(
      ...(same ? [who.lines.join(' ')] : bothFutures(said(who), said(twin))),
    );
  }
  smallWords.textContent =
    answer?.text ?? (view.position > 0.77 ? residentName.textContent : timeline.words);
}

// ---------------------------------------------------------------------------
// Movement

let movingUntil = 0;
let worldShown = false;
let gone: Promise<void> = Promise.resolve();
let slideFrom = 0;
let slideEnd = 0;
let slideStart = 0;
let slideDone: (() => void) | null = null;
const SLIDE_MILLISECONDS = 900;
/** Time in which the border between two futures comes in from the side. */
const BORDER_MILLISECONDS = 1600;

/** Puts the border between two futures where the picture has it. */
function placeBorder(): void {
  if (!other) return;
  const { left, bottom } = view.covered;
  view.split = left + border * (1 - left);
  borderLine.style.left = `${view.split * 100}%`;
  borderLine.style.bottom = `${bottom * 100}%`;
  borderLine.setAttribute('aria-valuenow', String(Math.round(border * 100)));
}

function slideTo(from: number, to: number): void {
  slideFrom = from;
  slideEnd = to;
  slideStart = performance.now();
  view.slide = from;
}

function leave(): Promise<void> {
  // Whoever chooses twice in a row finds the picture leaving or already gone.
  if (slideDone) return gone;
  if (view.slide === 1) return Promise.resolve();
  // The way back to space and the way out of the picture happen as one move.
  slideTo(view.slide, 1);
  return new Promise((resolve) => {
    slideDone = resolve;
  });
}

const still = make('canvas', { class: 'still', attributes: { 'aria-hidden': 'true' } });
canvas.after(still);

/** Lays the last picture over the new one and lets it fade, so that an edit changes gently. */
function keepLastFrame(): void {
  view.render(canvas.width / canvas.height);
  still.width = canvas.width;
  still.height = canvas.height;
  still.getContext('2d')!.drawImage(canvas, 0, 0);
  still.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, easing: 'ease-in-out' });
}

/** The stretch of the way that one pull of the wheel or the finger may cover. */
let reach: [number, number] = [0, 1];
let lastWheel = -Infinity;

/**
 * A pull ends in orbit. Only a new one goes on to the other side, so that nobody falls out of
 * orbit, or down from it, without wanting to.
 */
function reachFrom(by: number): [number, number] {
  const outward = view.position < 0 || (view.position === 0 && by < 0);
  if (outward) return mayGoOut() ? [-1, 0] : [0, 0];
  return run ? [0, 1] : [0, 0];
}

/** Moves the eye along its way by hand. */
function pullBy(by: number): void {
  say(null);
  stopYears();
  heading = null;
  passing = false;
  view.resting = false;
  drift = 0;
  if (view.position === 0 && by > 0 && reach[1] > 0) chooseWindow();
  // A pull covers the same part of a distance on both sides of the orbit.
  const pace = reach[0] < 0 ? DESCENT_SECONDS / view.outwardSeconds(innerWidth / innerHeight) : 1;
  view.position = clamp(view.position + by * pace, ...reach);
}

canvas.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault();
    if (!worldReady) return;
    const now = performance.now();
    if (now - lastWheel > PULL_PAUSE) reach = reachFrom(event.deltaY);
    lastWheel = now;
    const lines = event.deltaMode === 1 ? 30 : 1;
    pullBy(event.deltaY * lines * 0.00016);
    showResident();
    showActions();
    dirty = true;
  },
  { passive: false },
);

/** Way that a finger may tremble while it points at something, in pixels. */
const TREMBLE = 6;
/** Pause between two looks at what lies under the mouse, in milliseconds. */
const HOVER_PAUSE = 80;
let lastHover = -Infinity;

const pointerOf = ({ clientX, clientY, pointerType }: PointerEvent): Pointer => ({
  ...{ x: clientX, y: clientY, width: innerWidth, height: innerHeight },
  isFinger: pointerType === 'touch',
});

/** Answers whoever points at somebody, a stone, or a building. The years wait meanwhile. */
function answerAt(event: PointerEvent): void {
  if (!run || !worldReady || view.ask(pointerOf(event), false) === null) return;
  stopYears();
  view.playing = false;
  const found = view.ask(pointerOf(event));
  const state = found?.future === 1 ? other!.state : run.state;
  say(found && answerTo(state, found.asked, day));
  showActions();
  dirty = true;
}

/**
 * The finger or mouse that pulls the eye up and down. Others are ignored. It pulls once it has
 * moved further than a finger trembles.
 */
let pull: {
  id: number;
  from: [x: number, y: number];
  y: number;
  pulls: boolean;
  reach: [number, number] | null;
} | null = null;
canvas.addEventListener('pointerdown', (event) => {
  // A touch alone is enough to be free, on any way. The eye glides to a stop.
  if (awaited || heading !== null) {
    stopYears();
    heading = null;
    passing = false;
    showActions();
  }
  if (pull) return;
  const { pointerId: id, clientX, clientY: y } = event;
  pull = { id, from: [clientX, y], y, pulls: false, reach: null };
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', (event) => {
  if (!pull && event.pointerType === 'mouse' && run && event.timeStamp - lastHover > HOVER_PAUSE) {
    lastHover = event.timeStamp;
    canvas.classList.toggle('answers', view.ask(pointerOf(event), false) !== null);
  }
  if (pull?.id !== event.pointerId || !worldReady || event.clientY === pull.y) return;
  const [x, y] = pull.from;
  pull.pulls ||= Math.hypot(event.clientX - x, event.clientY - y) >= TREMBLE;
  if (!pull.pulls) return;
  const by = ((pull.y - event.clientY) / innerHeight) * 0.6;
  reach = pull.reach ??= reachFrom(by);
  pullBy(by);
  pull.y = event.clientY;
  dirty = true;
  showActions();
});
for (const end of ['pointerup', 'pointercancel'] as const) {
  canvas.addEventListener(end, (event) => {
    if (pull?.id !== event.pointerId) return;
    const { pulls } = pull;
    pull = null;
    if (end === 'pointerup' && !pulls) answerAt(event);
  });
}

/**
 * How fine the pictures are while things move. It works only for those who ask for `pace` in the
 * address, because small pictures still leave rows of dots while the eye moves. `scale` there holds
 * one size, to look at it.
 */
const pace = options.has('pace') ? new Pace() : null;
/** Whether the last step of the clock drew a picture in which something moved. */
let hasMoved = false;
/** Where the eye was when the pace began to learn what the card can do there. */
let pacedAt = 0;

function resize(): void {
  view.stage.resize(innerWidth, innerHeight, Math.min(devicePixelRatio, quality.pixelRatio));
  dirty = true;
}

function setScale(): void {
  const asked = Number(options.get('scale')) || 1;
  const scale = pace?.scale ?? clamp(asked, SCALES.at(-1)!, 1);
  view.stage.setScale(scale, pace !== null || options.has('scale'));
}

/** Learns from the time since the last picture how fine the next ones can be. */
function keepPace(elapsed: number): void {
  if (!pace) return;
  if (Math.abs(view.position - pacedAt) > 0.15) {
    pacedAt = view.position;
    pace.forget();
  }
  if (!hasMoved) pace.pause();
  else if (pace.take(elapsed)) setScale();
}

let said: Remark[] = [];

/** Draws orbits, names, and sentences where the picture has just put the planets. */
function showChart(): void {
  const { left, bottom } = view.covered;
  const seen = view.chart(innerWidth / innerHeight);
  // A planet that slides out of the picture takes its own words along.
  if (seen && view.slide === 0) said = remarks(facts, run?.state ?? null, day, view.homeAu);
  const edge = innerWidth > 760 ? 28 : 20;
  // What stands above the lower edge: the few words of a folded sheet, or the tab that folds it.
  const folded = small.classList.contains('open') ? 48 : bottom > 0 ? 16 : 0;
  chart.node.style.opacity = String(Math.max(0, 1 - Math.abs(view.slide) * 3));
  chart.show(seen, said, innerWidth, innerHeight, {
    left: left * innerWidth + edge,
    right: innerWidth - edge,
    top: edge,
    bottom: (1 - bottom) * innerHeight - edge - folded,
  });
}

let last = performance.now();
let lastMoment = 0;

function frame(now: number): void {
  const elapsed = now - last;
  const seconds = Math.min(0.1, elapsed / 1000);
  last = now;
  let moving = now < movingUntil;
  attend(now);

  if (playing && run && view.position < 0) {
    // Out here, a year takes long enough to follow the planets around and to see a ship arrive.
    const { supply, yearDays } = facts;
    day = Math.min(
      day + (seconds * (supply?.windowDays ?? yearDays ?? 365)) / WINDOW_SECONDS,
      lastDay(),
    );
    view.setSky(day);
    moving = true;
    if (now - lastMoment > 90 || day >= lastDay()) {
      lastMoment = now;
      toldSeconds = (followed ?? other ?? run).telling.secondsAt(day);
      moveTo(day);
    }
  } else if (playing && run) {
    const end = lastDay();
    toldSeconds += seconds;
    day = (followed ?? other ?? run).telling.dayAt(toldSeconds);
    if (now - lastMoment > 90 || day >= end) {
      lastMoment = now;
      moveTo(day);
    }
  }
  // Nobody sees an evening from outside, so it waits until the eye is back.
  if (evening && view.position < 0) evening.start = now;
  else if (evening) {
    const passed = Math.min(1, (now - evening.start) / 1000 / evening.seconds);
    clock = (evening.from + (evening.to - evening.from) * smoothstep(0, 1, passed)) % 1;
    if (passed >= 1) evening = null;
    showHour();
    view.setMoment(day, clock);
    moving = true;
  }
  if (heading !== null) {
    view.resting = false;
    const goal = heading === 'rest' ? restOn() : heading;
    const way = goal - view.position;
    // From a window back to the hill, as at the end of the opening.
    const isWithdrawing = heading === 'rest' && way < 0;
    const wholeWay =
      view.position < 0 || goal < 0
        ? view.outwardSeconds(innerWidth / innerHeight)
        : awaited || isWithdrawing
          ? ARRIVAL_SECONDS
          : DESCENT_SECONDS;
    if (awaited && !opening.isOn && Math.abs(way) < NEARLY_THERE) beginYears();
    // Both ways are slow where they meet, in orbit. Whoever only passes there does not wait.
    const hurry = passing ? 1 + 2 * Math.max(0, 1 - Math.abs(view.position) / 0.14) : 1;
    // The way itself is slow at both ends. Anywhere else, the eye slows down before it stops.
    const wanted =
      heading === 'rest' ? Math.min(hurry, Math.abs(way) * 9 + 0.03) / wholeWay : hurry / wholeWay;
    drift += (Math.sign(way) * wanted - drift) * Math.min(1, seconds * 3);
    const next = clamp(view.position + drift * seconds, -1, 1);
    const there = drift * way > 0 && Math.abs(next - view.position) >= Math.abs(way);
    view.position = there ? goal : next;
    if (there) {
      view.resting = heading === 'rest';
      heading = null;
      passing = false;
      drift = 0;
    }
    showResident();
    showActions();
    moving = true;
  } else if (opening.stay(seconds)) {
    heading = 'rest';
    // The first days pass while the eye withdraws, and the years when it has come to the hill.
    beginYears(Infinity);
  } else if (drift !== 0) {
    drift *= Math.exp(-seconds * 5);
    if (Math.abs(drift) < 0.002) drift = 0;
    view.position = clamp(view.position + drift * seconds, view.position < 0 ? -1 : 0, 1);
    moving = true;
  }
  // From the lookout nobody sees into the rooms, and years pass more smoothly without them.
  const seesRooms = view.position > restOn() + 0.05;
  view.furnished = heading === 1 || seesRooms;
  // On its last steps to the hill, the eye would rise over the town if the host moved house.
  if (host !== null && keepsUp !== (seesRooms || heading !== 'rest')) {
    keepsUp = !keepsUp;
    view.follow(keepsUp ? host : null);
  }
  view.playing = playing;
  if (view.advance(seconds)) moving = true;
  if (view.slide !== slideEnd) {
    const slid = Math.min(1, (now - slideStart) / SLIDE_MILLISECONDS);
    view.slide = slideFrom + (slideEnd - slideFrom) * smoothstep(0, 1, slid);
    if (slid >= 1 && slideDone) {
      slideDone();
      slideDone = null;
      view.position = 0;
    }
    moving = true;
  }

  const turned = smoothstep(0.66, 0.88, view.position);
  const [above, below] = headHeights as [number, number];
  headRoom.style.height = `${above + (below - above) * turned}px`;
  heads[0].style.transform = `translateY(${-turned * above}px)`;
  heads[1].style.transform = `translateY(${(1 - turned) * above}px)`;
  heads[0].style.visibility = turned >= 1 ? 'hidden' : 'visible';
  heads[1].style.visibility = turned <= 0 ? 'hidden' : 'visible';
  sheet.classList.toggle('near', turned > 0);

  if (borderStart !== null) {
    const passed = Math.min(1, (now - borderStart) / BORDER_MILLISECONDS);
    border = 1 - 0.5 * smoothstep(0, 1, passed);
    view.centered = Math.max(view.centered, smoothstep(0, 1, passed));
    if (passed >= 1) borderStart = null;
    moving = true;
  } else if (!other && view.centered > 0) {
    view.centered = Math.max(0, view.centered - seconds);
    moving = true;
  }
  if (moving || dirty) {
    const bounds = sheet.getBoundingClientRect();
    const wide = !upright.matches;
    view.covered.left = wide ? clamp(bounds.right / innerWidth, 0, 0.6) : 0;
    view.covered.bottom = wide ? 0 : clamp((innerHeight - bounds.top) / innerHeight, 0, 0.7);
    placeBorder();
    view.render(innerWidth / innerHeight);
    showChart();
    if (moving) keepPace(elapsed);
    dirty = false;
  } else if (view.stage.isUnfinished) view.render(innerWidth / innerHeight, undefined, true);
  hasMoved = moving;
  requestAnimationFrame(frame);
}

addEventListener('resize', resize);
setScale();
resize();
canvas.addEventListener('webglcontextrestored', () => {
  dirty = true;
});

function planetFromAddress(): Planet {
  const name = options.get('planet') ?? FIRST_WORLD;
  const number = /^(?:r|random-)(\d{1,9})$/.exec(name);
  if (number) return generatePlanet(Number(number[1]));
  return PRESETS.find((preset) => preset.id === name) ?? findPreset(FIRST_WORLD);
}

seed = options.has('seed')
  ? clamp(Math.round(Number(options.get('seed'))) || 1, 1, 1000)
  : 1 + Math.floor(Math.random() * 1000);
const oldLink = options.has('rules') && Number(options.get('rules')) !== RULES_VERSION;
if (shared) {
  const { experiment } = shared;
  void showPlanet(experiment.planet, '', '');
  ({ colony, seed } = experiment);
  planetName.textContent = colony.name;
  planetRows.hidden = begun.hidden = origins.hidden = true;
} else
  void showPlanet(
    planetFromAddress(),
    options.get('change') ?? '',
    oldLink ? OLD_LINK : INVITATION,
  ).then(() => {
    if (options.has('settle')) void settle();
  });
requestAnimationFrame(frame);

/** For tools that drive the page. */
declare global {
  interface Window {
    page: { view: ColonyView; moveTo: (day: number) => void; ready: () => boolean };
  }
}
window.page = { view, moveTo, ready: () => worldReady && !running && view.slide === 0 };
