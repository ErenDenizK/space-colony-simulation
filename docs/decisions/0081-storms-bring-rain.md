# 0081: Storms bring rain

- **Status:** proposed. It runs in the page on a branch, and nothing of it is published
- **Date:** 2026-12-28
- **Belongs to:** water in [the brief](../brief.md), and one account of water for street, sea, and sky

## Context

A storm on a world with clouds took power and light from a colony, and the page drew it as gray air. Nothing fell, and the ground stayed as dry as before. A viewer who did not know what to expect watched a first version of rain and did not believe it: the sky was exchanged instead of coming nearer, the drops could hardly be seen, puddles appeared at once, and it rained under the roof.

## Decision

**Showers follow from the planet.** `src/core/planet/showers.ts` works out from the heat, the air, and the star how much one shower brings, how long it lasts, and how far they lie apart. Seed and day draw the single ones, so each colony has the same rain at the same hour on every device. Colony rules do not read any of it. No shower brings more than the star has lifted since the last one.

**The cloud of a shower is a place, not a state of the sky.** The wind carries a band of cloud over the land. How much of it has passed over the town is the only number that moves. The dark front, the light below it, the far curtain, the first drops, and the bright rear all follow from that number and from where one looks. So a shower arrives and leaves in one direction, and the picture gets darker before it gets wet.

**Water on the ground has one account.** `showers.ts` counts millimeters. The first ones leave single dark spots, then all of the ground is dark, then it shines, and only then water stands in what is lowest. High places turn pale first. Mounds keep a dull sheen and no puddle. Roofs drip on after the rain.

**Drops keep their place in the world.** A map that looks along the rain says what each of them hits first. Between houses, rain falls more steeply than in the open, so a porch stays dry except for its outer edge. Rafts are looked up as if the sea were calm, and ride again when they are drawn.

**There is a limit to how many drops are drawn.** Where it rains harder, the thinnest are left to the veil. The limit goes by the hardest rain of a shower, so no drop changes its size while it falls.

**People hurry.** Whoever is outside in heavy rain walks up to 40 percent faster. The rules decide who goes out at all, and in a strong storm on Maren nobody does.

## What is invented

- The cloud of a shower was 37.5 km long at first, whatever the wind. Since step 1 of [one weather](../working/one-weather.md), it is a piece of a band that turns around the low of the storm and can be seen from space ([0084](0084-one-weather.md)). Its length follows from the planet: 11 km on Maren. True ones measure 5 to 30 km.
- A drop shows ten times the light that it would, and those very close to the eye a little more. A still picture has to show what a film shows by motion.
- Wind between houses has 30 percent of its strength in the open.
- The ground holds 6 mm before water stands, and lets 1.6 mm through in an hour. With [`?water=new`](0104-water-answers.md), what it lets through follows from the liquid and its weight.

## Consequences

- Rain can be seen only where a storm is cloud and its liquid can fall: Maren, Undine, and a TRAPPIST-1e that is not frozen at its site. Mars, Venus, and Titan have none, because their storms are dust by the rules. The lab can draw methane rain.
- It is rare. A colony on Maren has a storm with rain about once in ten years, and it rains for 7 to 8 percent of that storm.
- On the page a week takes an hour, so a shower on Maren lasts about 37 seconds. Everything that comes before and after it is as fast.
- While years pass quickly, the ground is only damp, and no shower is shown.
- Suits get wet like all other things. Boots make no splash, canvas gets darker but does not sag, and nobody waits under a roof for the rain to end.
