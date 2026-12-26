# Taking over the newest objects

On 26 December, the 3D session's objects (`0795015` on `claude/youthful-sagan-fspb3n`) were merged once on the local branch `work/big` and taken out of the evening again, because the bake would not have ended in time. They bring backs for halls and homes, doors that open, locks with an inner door, children with bodies of their own, and additions to the houses from the ship. This page says how to repeat the merge, and what does not fit yet. Everything under "What does not fit yet" was read in the code. Nobody has seen it in a picture.

The branch went on after `0795015` and ended the night at `6e3d56d`. It then also held people who sleep, are ill, sit at a bedside, or are silent at a table, and a second version of the town at sea with a newer `handover/sea-page.patch`, still made on `f4a2d86`. Six of its tests fail until `page.patch` is applied, because figure 20 is missing in `people.ts`.

## How to repeat it

1. Merge `claude/youthful-sagan-fspb3n` into the newest state, then run `git apply --3way objects/handover/page.patch` from the root. `objects/handover/README.md` says what the patch is for. `sea-page.patch` is something else and does not fit the newest page.
2. Solve the conflicts:
   - `src/view/objects/catalog.ts`: one line of imports. It is `import { GROWN_IDS, HOUSES } from './homes.ts';`, and the imports for things at sea stay.
   - `src/view/shown.ts`, `growthOf`: the page now asks `wantedOf` how much of a thing should stand, and lets it rise in the visitor's seconds. The branch for things without a structure has to keep `risenBy`, and take from the patch that it ends at `until` and that `on` multiplies it with the growth of the house.
   - `src/view/traffic.ts`: `scaleAt` and `gait` have to stay exported. `scaleAt` takes `growthAt(ageYears)` from the patch, and `gait` takes the `variant` of the figure. `bench-visit.ts` calls `gait` too and draws a figure of its own. It shows up as no conflict, but it has to get its size and `variant` from `outlineFor`, as `traffic.ts` does, or children on the way to the bench are drawn as small grown-ups.
3. Bake with `node tools/objects/make.ts`. All 174 objects are made anew, because the merge changes shared files that their keys are made of. On a busy machine, the bake made 1.4 objects a minute, and 2.2 when it came before all other work. Plan an hour and a half to two hours, and draw nothing in the meantime.
4. Run `tools/objects/thread/glow.test.ts` after the bake. It looks at every window and lamp of every object in every mesh, and found five homes with dark windows that no picture had shown.
5. Look at the homes from 100 to 400 m at night. See the next section.

## What does not fit yet

An addition (`grown`) is a placement without a structure. `on` is the row of its house, and only its growth follows the house so far.

| When the house | the addition now | and should |
|---|---|---|
| collapses | stands upright, because `NeglectRecord.at(null)` knows no wreck | take the neglect and the wreck of the house |
| is taken apart, burns, or cracks | shows none of it, because `MarkRecord.at(null)` is 0 | take the marks of the house |
| is neglected while others still live here | stays clean until the last person of the colony is gone | age like the house |
| is dark | does not matter: additions have no lamps and no windows | get the lights of the house by its row in `windowLights`, once one has a lamp. Now they would burn by the shifts of the halls |
| is clicked where the addition reaches beyond it | does not answer | answer as the house does |

The simplest way for the first three is one function in `shown.ts` that gives the structure of a placement, `placement.structure ?? placements[placement.on]?.structure ?? null`, for `wearOf`, `marks.at`, and the click. The number itself must not go into the placement: `rowOf`, `windowLights`, and the paths look for a house by its structure and could find the addition instead.

Three smaller things:

- An addition throws no soft shade on the ground (`CASTS_SHADE` in `town.ts`). Where it reaches beyond its house, look whether it seems to hover.
- An inner door plays only while no outer door of that building is open, because a building has one motion at a time. Two groups at one greenhouse are worth a look.
- Figures of children have their own size now. `scale` no longer says how tall somebody is compared with a grown-up, so look for everything that reads it that way.

## Homes in the distance

The far meshes of homes in coils have torn walls. These walls are thin rows, and `tools/objects/thread/levels.ts` thins every row out by itself, so gaps open between them.

- By night, the lit rooms show through the gaps. From the front and both front corners, up to 1.5 times as much of them shows at an error of 17 cm as in the finest mesh, 2.6 times at 30 cm, and 3.4 times at 50 cm. The hulls have the same fault, up to 1.6 times.
- By day, the walls of the ones in ice get only about half of their light from the sky from 17 cm on.

`library.ts` skips the mesh of 30 cm for these homes, so they look as they did before there was one. The mesh of 50 cm has always been this way. The repair is a closed wall that stands in for the rows from 9 cm on, as `leaves.ts` does for beds of plants. It changes `bake.ts`, so it is best done just before the bake above. Then the exception in `library.ts` can go. A test should ask that no mesh shows much more of the lit rooms than the finest one: `glow.test.ts` asks whether each window is bright enough, and did not find this.
