/**
 * Which look people outside have.
 *
 * Three looks wait beside the one of today until Eren has chosen. The page shows today's, unless its
 * address asks for another one, such as `?people=weight`. Each look is a set of meshes on the same
 * bones, so everything that people do stays as it is.
 */

/**
 * - `today`: the figures of decision 0010, in one suit for all.
 * - `weight`: thick suits that have been worn for years, with folds, loads, and heavy boots.
 * - `drawn`: slim people in long coats and large hoods, as in a painted film.
 * - `seen`: clear helmets with a lamp, in which one sees a face, and bare colors on the hands.
 */
export const FIGURE_LOOKS = ['today', 'weight', 'drawn', 'seen'] as const;
export type FigureLook = (typeof FIGURE_LOOKS)[number];

let chosen: FigureLook = 'today';

/** The look that everybody outside has now. */
export const figureLook = (): FigureLook => chosen;
/** Whether it is one of those that wait, with poses, shadows, and colors of their own. */
export const isNewLook = (): boolean => chosen !== 'today';

/** Takes another look. Call it before anybody is drawn, because meshes stay as they are. */
export function chooseFigures(name: string | null | undefined): void {
  chosen = FIGURE_LOOKS.find((look) => look === name) ?? 'today';
}

/** Names of the meshes: grown, about five, about ten, and, in a new look, old. */
export const figureIds = (look: FigureLook = chosen): readonly string[] =>
  look === 'today'
    ? ['walker', 'walker-five', 'walker-ten']
    : ['', '-five', '-ten', '-old'].map((age) => `walker-${look}${age}`);

/** Place of the old among the meshes. They have the bones of the grown. */
const OLD = 3;
/** Age from which somebody looks old, in years. */
export const LOOKS_OLD = 62;

/** The mesh for somebody of an age, where their height has chosen `variant`. */
export const figureAt = (variant: number, ageYears: number): number =>
  isNewLook() && variant === 0 && ageYears >= LOOKS_OLD ? OLD : variant;

/** How stout somebody is beside others of their age, as a factor. Today, all have one girth. */
export const buildOf = (lot: number): number => (isNewLook() ? 0.9 + 0.24 * lot : 1);

/** Packs the colors of a person with the shade of their suit, which is from 0 to below 1. */
export const colored = (shade: number, colors: number): number =>
  isNewLook() ? colors + Math.min(shade, 0.999) : shade;
