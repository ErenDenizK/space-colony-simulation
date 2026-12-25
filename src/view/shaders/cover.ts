/**
 * What lies on the rock at a place, and how it looks.
 *
 * Three hands change it in turn, each in its own file: the land itself (`coverAt` here), whatever
 * stands or walks there (`settle` in `settled.ts`), and the sea (`wash` in `sea.ts`). Only then
 * does `coverColor` turn it into a color. So wet sand is dry sand made wet, and never a third kind.
 */

export const COVER = /* glsl */ `
struct Cover {
  float deep;   // meters of loose ground over the rock. Below 0, rock stands out
  float coarse; // 0 is dust or sand, 0.5 gravel, 1 blocks
  float damp;   // 0 is dry, 1 soaked
  float packed; // pressed by feet and wheels, from 0 to 1
};
`;
