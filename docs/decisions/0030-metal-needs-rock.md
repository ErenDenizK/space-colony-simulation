# 0030: Metal needs rock

- **Status:** accepted. The numbers are open to tuning.
- **Date:** 2026-12-25

## Context

Until now a workshop made spare parts out of any building material. In the clouds of Venus, that is carbon out of the air, and on Titan it is ice. So a town without a gram of ore could renew every machine forever, and living there was as easy as living on rock. Two plans wanted to change this, each with numbers of its own: one for clouds and ice, one for a town at sea. At the same knowledge, they lost metal at rates five times apart.

## Decision

There is one ledger, `src/core/colony/metal.ts`, for every world without rock in reach. `findFarRock` in `src/core/planet/water.ts` is the only place that decides where that is.

- What lands is all there is: the parts, the machines, and the hull of the first ship. Ships bring more, inside the parts that they carry.
- A worn part gives most of its metal back, and more of it as people learn. The rest is gone.
- A town takes its wrecks apart. They are its only mine. A year after its end, nothing is left of a building.
- The council counts. It starts nothing new if the stores could then no longer keep up what stands.

People learn it on the first day: "There is no rock here, only ice. The metal on board is all they will ever have." Later they read that the council stops building, that metal gets scarce, and that spare parts run out, in this order, each pointing at the one before.

## Reasons for the details

- **Nothing changes on rock.** Ore there is no harder to win than the building material, so the old rule stands, and 44 runs on 40 worlds kept every line of their logs.
- **The counting was not planned as the main thing.** With metal alone, the towns of Venus grew as before and then fell within a few years. With a council that holds metal back, they stay about half as large and live. So the rule shows as something that people decide.
- **Reactors stay.** Nobody can touch what is in them. On these worlds they are the only wrecks that a visitor finds.
- **No heap of scrap in the picture, and no ore of different quality.** Both were planned. Neither changed what people decide.

## Consequences

- Towns without rock end about half as large. Of 12 on Venus, 7 live as before, and of 12 on Titan, 6 instead of 7.
- Without rock and without ships, none of six towns lasted a century, and four did before. This follows from the ledger: each round of use loses a little. A larger ship buys decades, not safety.
- The picture gets `Structure.clearedDay` and `Sample.metalShare`. The first says when a wreck is gone, and the second how much metal is left of what landed.
