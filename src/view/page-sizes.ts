/** How large the pages of the land are, for the page, the worker, and the shaders. See `pages.ts`. */

/** Texels along a page that belong to it alone. */
export const PAGE_TEXELS = 128;
/** Texels on each side that repeat what lies beside it, for the filter. */
export const PAGE_GUTTER = 6;
export const PAGE_SIDE = PAGE_TEXELS + 2 * PAGE_GUTTER;
/** Width of a texel in the finest pages, in meters. */
export const FINEST_TEXEL = 0.01;
/** Widths of pages. The widest ones hold a planet in four. */
export const PAGE_LEVELS = 18;
/** Cells along each side of the table, for each level. The table repeats beyond them. */
export const TABLE_SIDE = 64;
/** Texels around a page that its relief is drawn for, because hollows and shadows look farther. */
export const SKETCH_MARGIN = 32;
/** Reliefs that are drawn at once, before the pages that need them. As many layers for the color follow. */
export const SKETCHES = 8;
export const SKETCH_SIDE = PAGE_TEXELS + 2 * SKETCH_MARGIN;
/** Longest pixel, in widths, that is read sharp. The graphics card takes as many samples along it. */
export const PAGE_STRETCH = 8;
/** Pixels in a radian of the eye that a page is drawn for. Only what fades with distance needs it. */
export const PAGE_RADIAN = 2000;
/** From this width of a texel on, the relief of the floor has faded to nothing, in meters. */
export const SKETCHED_TO = 5;
