# Plan

One page: what stands, what comes next, and what could go wrong. The batch that this plan serves is [depth](batches/02-depth.md), after [the working foundation](batches/01-foundation.md). [Opportunities](opportunities.md) ranks what is built next and says why.

## What stands

- **Simulation core** (`src/core/colony`): 23 systems run in ten-day steps. Every event names its causes, stocks always equal the sum of what moved, and one seed gives one result.
- **Planets** (`src/core/planet`): 27 numbers, one switch, and the air mix describe any planet. Six presets carry their sources. A generator draws consistent new ones.
- **Picture** (`src/view`): light, air, ground, landforms, and the plan of the settlement follow from the parameters, with no code per planet.
- **Descent**: one number moves the eye from space to a lit window. One terrain mesh and fixed shadow maps leave nothing to switch on the way. Recordings of the first four presets and an imagined planet, 200 frames each, showed no jump.
- **Town and rooms** (`src/view/household.ts`, `traffic.ts`): the last window shows the home of a certain person, with their work, their family, and the state of the stores. People and rovers use the paths outside.
- **Page** (`src/app`): choose, imagine, or edit a planet, with the origin of every value and a word where a value changes nothing. Settle it, watch a hundred years pass, read why, go down, and share all of it as a link. At any moment, ask what would have happened if one thing had been different, and see both futures side by side.
- **Many runs** (`tools/sweep.ts`): several hundred planets so far. About two of three colonies live through a hundred years. The first causes of the others spread over more than twenty kinds. No preset had a certain outcome when this was last measured, with the rules of the first batches: of 40 colonies each, 28 lived on Mars, 29 on Venus, 36 on TRAPPIST-1e, and 30 on the starless planet.

## What comes next

1. Another round over whatever fresh reviewers name as the weakest part.
2. More planets, with an eye on outcomes that are always the same. Of 192 colonies that once passed 200 people, 4 ended. Plagues now take a share of large towns, but seldom the town.
3. Final objects from [batch 1b](batches/01b-objects.md), through the interface in [objects](objects.md). They need time in the interface to move, and finer surface textures.
4. The laboratory: fork a moment, repeat it, and compare. The page asks one question at a time and tries it with twenty other lucks. It cannot yet compare over many seeds, or change two things at once.
5. The shared colony that lives by the real calendar.

## Risks

- **No graphics card here.** Every picture comes from a software renderer. Whether the descent is smooth on a real machine is unknown.
- **Sources.** Most measured values were read in search excerpts, not in the opened papers. They need a check by a person.
- **Browsers.** CI compares the results in Chromium, Firefox, and WebKit, and they agree. The page itself was only looked at in Chromium.
- **Generous assumptions.** Reactors are light for their power, electronics can be made by about 30 people, and a floating settlement on a locked planet stays where it is. [The model](model.md) lists them.
