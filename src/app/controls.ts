/** The list of everything that can be changed about a planet and its colony. */

import { COLONY_LIMITS } from '../core/changes.ts';
import type { ColonyParameters } from '../core/colony/types.ts';
import {
  PARAMETER_DEFINITIONS,
  type AirMix,
  type Basis,
  type NumericParameterKey,
  type Planet,
  type PlanetParameters,
  type Provenance,
} from '../core/planet/parameters.ts';
import { GAS_NAMES } from '../core/planet/physics.ts';
import { make, spoken } from './dom.ts';

/** A visitor's own value counts as invented, and the page says whose it is. */
type Origin = Basis | 'yours';

interface RowOptions {
  label: string;
  unit: string;
  effect: string;
  value: number;
  minimum: number;
  maximum: number;
  logarithmic?: boolean;
  whole?: boolean;
  origin: Origin | null;
  source?: string | undefined;
  /** Runs while the control moves, and once more when it rests. */
  change: (value: number, resting: boolean) => void;
}

const STEPS = 1000;

const GROUPS: readonly { key: (typeof PARAMETER_DEFINITIONS)[number]['group']; label: string }[] = [
  { key: 'star', label: 'Star and orbit' },
  { key: 'body', label: 'Planet' },
  { key: 'air', label: 'Air' },
  { key: 'ground', label: 'Ground' },
  { key: 'site', label: 'Settlement and supply' },
];

const GASES: Record<keyof AirMix, string> = {
  co2: 'Carbon dioxide',
  n2: 'Nitrogen',
  o2: 'Oxygen',
  h2: 'Hydrogen',
  ch4: 'Methane',
};

let openRow: HTMLElement | null = null;

function row(options: RowOptions): HTMLElement {
  const { minimum, maximum } = options;
  // Orders of magnitude need a lowest value, so the first step of the control stands for zero.
  const lowest = minimum > 0 ? minimum : maximum * 1e-6;
  const toStep = (value: number): number => {
    if (!options.logarithmic) return ((value - minimum) / (maximum - minimum)) * STEPS;
    if (value <= lowest) return 0;
    return (Math.log(value / lowest) / Math.log(maximum / lowest)) * STEPS;
  };
  const fromStep = (step: number): number => {
    let value: number;
    if (!options.logarithmic) value = minimum + (step / STEPS) * (maximum - minimum);
    else if (step <= 0) value = minimum;
    else value = lowest * Math.pow(maximum / lowest, step / STEPS);
    return options.whole ? Math.round(value) : Number(value.toPrecision(3));
  };

  const number = make('span', { class: 'row-number', text: spoken(options.value) });
  const slider = make('input', {
    attributes: {
      type: 'range',
      min: '0',
      max: String(STEPS),
      step: '1',
      value: String(Math.round(toStep(options.value))),
      'aria-label': options.label,
    },
  });
  const origin = make('span', { class: 'row-origin' });
  const showOrigin = (kind: Origin | null, source?: string): void => {
    origin.replaceChildren();
    if (kind === null) return;
    if (kind === 'yours') origin.append('Your value.');
    else if (source && /^https?:/.test(source)) {
      const words = kind[0]!.toUpperCase() + kind.slice(1);
      origin.append(
        `${words}, `,
        make('a', {
          text: new URL(source).hostname.replace(/^www\./, ''),
          attributes: { href: source, target: '_blank', rel: 'noreferrer' },
        }),
        '.',
      );
    } else origin.append(`${kind[0]!.toUpperCase()}${kind.slice(1)}.`);
  };
  showOrigin(options.origin, options.source);

  const say = (): string => `${number.textContent} ${options.unit}`;
  const update = (resting: boolean): void => {
    const value = fromStep(Number(slider.value));
    number.textContent = spoken(value);
    slider.setAttribute('aria-valuetext', say());
    if (options.origin !== null) showOrigin('yours');
    options.change(value, resting);
  };
  slider.setAttribute('aria-valuetext', say());
  slider.addEventListener('input', () => update(false));
  slider.addEventListener('change', () => update(true));

  const detail = make(
    'div',
    { class: 'row-detail' },
    make('div', {}, slider, make('p', { text: options.effect + ' ' }, origin)),
  );
  detail.inert = true;
  const head = make(
    'button',
    { class: 'row-head', attributes: { type: 'button', 'aria-expanded': 'false' } },
    make('span', { text: options.label }),
    make(
      'span',
      { class: 'row-value' },
      number,
      make('span', { class: 'row-unit', text: options.unit }),
    ),
  );
  const node = make('div', { class: 'row' }, head, detail);
  const toggle = (open: boolean): void => {
    node.classList.toggle('open', open);
    head.setAttribute('aria-expanded', String(open));
    detail.inert = !open;
  };
  head.addEventListener('click', () => {
    const opening = openRow !== node;
    openRow?.querySelector<HTMLElement>('.row-head')?.dispatchEvent(new Event('fold'));
    openRow = opening ? node : null;
    toggle(opening);
  });
  head.addEventListener('fold', () => toggle(false));
  return node;
}

function choice(
  label: string,
  effect: string,
  value: boolean,
  change: (value: boolean) => void,
): HTMLElement {
  const box = make('input', { attributes: { type: 'checkbox' }, title: effect });
  box.checked = value;
  box.addEventListener('change', () => change(box.checked));
  return make('label', { class: 'row row-choice' }, make('span', { text: label }), box);
}

export type ParameterChange = (parameters: PlanetParameters, resting: boolean) => void;

/**
 * Lists the parameters of a planet. `change` receives a complete new set each time.
 * `base` is the planet as it was before anyone changed it.
 */
export function planetControls(planet: Planet, base: Planet, change: ParameterChange): HTMLElement {
  let current = planet.parameters;
  const apply = (changes: Partial<PlanetParameters>, resting: boolean): void => {
    current = { ...current, ...changes };
    change(current, resting);
  };
  const node = make('div', { class: 'controls' });
  for (const group of GROUPS) {
    node.append(make('h3', { text: group.label }));
    for (const definition of PARAMETER_DEFINITIONS.filter((d) => d.group === group.key)) {
      const provenance: Provenance = planet.provenance[definition.key] ?? { basis: 'invented' };
      node.append(
        row({
          ...definition,
          value: planet.parameters[definition.key],
          origin:
            planet.parameters[definition.key] === base.parameters[definition.key]
              ? provenance.basis
              : 'yours',
          source: provenance.source,
          change: (value, resting) =>
            apply(
              { [definition.key]: value } as Partial<Record<NumericParameterKey, number>>,
              resting,
            ),
        }),
      );
    }
    if (group.key === 'star') {
      node.append(
        choice(
          'One side always faces the star',
          'The day lasts forever on one side, and the night on the other.',
          planet.parameters.tidallyLocked,
          (value) => apply({ tidallyLocked: value }, true),
        ),
      );
    }
    if (group.key === 'air') {
      const provenance = planet.provenance.air ?? { basis: 'invented' };
      const total = GAS_NAMES.reduce((sum, gas) => sum + planet.parameters.air[gas], 0) || 1;
      for (const gas of GAS_NAMES) {
        node.append(
          row({
            label: GASES[gas],
            unit: '% before mixing',
            effect: 'The shares are scaled so that they add up to the whole.',
            value: (planet.parameters.air[gas] / total) * 100,
            minimum: 0,
            maximum: 100,
            origin:
              planet.parameters.air[gas] === base.parameters.air[gas] ? provenance.basis : 'yours',
            source: provenance.source,
            change: (value, resting) =>
              apply({ air: { ...current.air, [gas]: value / 100 } }, resting),
          }),
        );
      }
    }
  }
  return node;
}

export function colonyControls(
  colony: ColonyParameters,
  seed: number,
  change: (colony: ColonyParameters, seed: number) => void,
): HTMLElement {
  let current = colony;
  let luck = seed;
  const apply = (changes: Partial<ColonyParameters>): void => {
    current = { ...current, ...changes };
    change(current, luck);
  };
  const share = (value: number): number => value * 100;
  return make(
    'div',
    { class: 'controls' },
    row({
      label: 'First crew',
      unit: 'people',
      effect: 'More hands and more trades, but more mouths from the first day.',
      value: colony.crew,
      ...COLONY_LIMITS.crew,
      logarithmic: true,
      whole: true,
      origin: null,
      change: (crew) => apply({ crew }),
    }),
    row({
      label: 'First cargo',
      unit: 'tonnes',
      effect: 'Food, spare parts, and machines for the first years.',
      value: colony.cargoTonnes,
      ...COLONY_LIMITS.cargoTonnes,
      logarithmic: true,
      origin: null,
      change: (cargoTonnes) => apply({ cargoTonnes }),
    }),
    row({
      label: 'Caution',
      unit: '%',
      effect: 'Careful councils keep reserves and spare machines, and grow more slowly.',
      value: share(colony.caution),
      minimum: 0,
      maximum: 100,
      whole: true,
      origin: null,
      change: (value) => apply({ caution: value / 100 }),
    }),
    row({
      label: 'Ambition',
      unit: '%',
      effect: 'Ambitious colonies invite more people and build sooner.',
      value: share(colony.ambition),
      minimum: 0,
      maximum: 100,
      whole: true,
      origin: null,
      change: (value) => apply({ ambition: value / 100 }),
    }),
    row({
      label: 'Training',
      unit: '%',
      effect: 'Skilled crews waste less time and make fewer mistakes.',
      value: share(colony.training),
      minimum: 0,
      maximum: 100,
      whole: true,
      origin: null,
      change: (value) => apply({ training: value / 100 }),
    }),
    row({
      label: 'Luck',
      unit: '',
      effect: 'The same number always brings the same storms, accidents, and children.',
      value: seed,
      minimum: 1,
      maximum: 1000,
      whole: true,
      origin: null,
      change: (value) => {
        luck = value;
        change(current, luck);
      },
    }),
  );
}
