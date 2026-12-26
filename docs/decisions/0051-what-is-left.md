# 0051: What is left

- **Status:** proposed
- **Date:** 2026-12-26

## Context

Colonies die for want of something, and the log says so in words. A visitor should be able to ask the picture: what do they still have? A first design filled the buildings like gauges and hung a ball of ice under the town. Two reviewers took it apart. A gauge needs a legend, the ball grew where there was less ice, and the vessels filled up while people died, because the record counts food in days for whoever is left.

## Decision

An eye for the stores makes the ground around the town as clear and dark as the ice of a lake at night. The homes keep their ordinary lit windows. Everything else goes quiet. In the clear ground lie the stores themselves, as things.

**Each thing is one tonne, and its shape says what it is.** Straw-colored sacks on a pallet are food. Copper cases with a toothed wheel and bars on them are spare parts. Pale blue round tanks are water. A Mars town of 350 people has about 360 of them, and one that has just landed about 70. They are as large as such a load is in its packing: about 2.6 cubic meters for food and parts, and 1.5 for a tank.

**What is gone leaves its place.** When a store shrinks, loads vanish one by one from the far end. An outline in the color of that store stays on the floor, up to the most that this town has had by that day. So rows of empty copper places say "the spare parts are gone" without a number or a word.

**Under them lies what the ground still gives.** It is a pale, uneven layer of ice, brighter where a kilogram of water costs less energy. Below each water plant it has a dark hollow.

| What | Where its number comes from |
|---|---|
| First day | The first cargo in the books of the colony |
| Spare parts | `partsKilograms` of the sample |
| Food and water | Days of use, times the need of the people alive on that day and of the working greenhouses |
| Rations | Not on record. They follow from the rule by which the council sets them: the day on which the log says that it rations, and how long the stores last after that |
| Between two samples (100 days) | The log names the day on which a ship lands, a fire burns the stores, a building is begun, or the town draws together. The store jumps there, and only the rest is spread evenly |
| After the end | `state.stocks`, because the last sample counts days for nobody and says 0 |
| Water taken | Use and growth of the store, fitted to what the log says each time a field ran out, and to the total today |
| Hollow | Volume of the ground that held the water: 917 kg per cubic meter times the share of ice, and 27 kg in dry ground |
| Light of the ice | `1 / (1 + kWh per kg / 1.5)` |

Compared with what the simulation really had in 13 runs, parts are exact on the days of the samples, and so are food and water without rations. In a famine, food and water were wrong by less than 5% on nearly every sample, and by 17% on the worst. After every step of ten days, in towns of ordinary size, at most 2% of the steps after day 100 are wrong by five loads or more. In two very large towns with up to 600 loads of parts, up to 13% are. In the first 100 days, the tanks fill faster than shown. The water taken is wrong by at most 2% of the total in the runs that the tests cover.

## What is a choice of display

- **That the stores lie in the ground, and where.** The simulation has one stock for the whole town. The crates lie in yards of paired rows in open ground, turned like the houses beside them, food on the left, parts in the middle, and water on the right for whoever stands on the heap. They begin where the edge of the heap no longer hides the ground, and prefer places that no building hides from there and that have open ground around them.
- **The shapes of the loads.** Nobody knows how a colony packs its flour.
- **The cracks.** Clear lake ice shows itself by white cracks that go down as pale walls. They say "you look into ice" and nothing about the colony.
- **The colors, and that light comes from above and sinks away with depth.**
- **The shape of a hollow** (half a ball with a rough edge), the depth of the ice, its lumps, and its white seams.
- **How much each plant has dug.** The total is shared by the days that each plant has worked.
- **How far the ground is clear:** about 50 m around what people use.

## Reasons for the details

- **Nothing glows.** Gold light already means lamps and power. A store is matt, and only a little of its color lies in the ice around it. Lamplight is as pale as cream here, so that only the stores have a strong color.
- **Shapes, and not only colors.** Somebody who saw the first pictures could not tell what three colors of the same box stood for.
- **A yard stays where it is.** Each one draws its own chance. When a colony is laid out once more, because it has grown or has another future, the yards of the first time are kept, and only one that is built over moves.
- **The spare parts lie in the middle**, because they often go first, years before the food. In a survey of 45 colonies that died out, one year before the end, the water is still there nearly always, while food or parts, or both, are gone in about two thirds of the colonies that died out. In about a fifth of them nothing was short, and this eye has no answer.
- **Ice bends a flat look down** (index 1.31), so even from the heap one sees what lies below a place. The crates are drawn without that.
- **Lamplight stays.** By night, what is more golden than its surroundings keeps some of its light on the ice and on the homes, or the town would lose the warmth that tells where people live.
- **At sea** the loads lie in the clear water below the decks, all three kinds under each, and two layers under those of the first day. The floors are as clear as the ground, and only the edges of the decks stay.
- **In the air** they hang in tall nets from the edge of a deck, over nothing. The nets fill from above, and empty ones keep their ropes.

## What the simulation does not know, or the record does not say

- **Scrap.** Where no rock is in reach, metal is what is left. The record holds only the least share so far, which never grows back, and not the scrap in store on a past day. So it is not shown.
- **Building material, electronics, oxygen, and nitrogen** are not shown. Material is not on record, and air was never what a town lacked.
- **How thick the ice is.** It fades out, and no border is drawn. On shore, where people drink the sea, the ground gives nothing and stays dark.

## What is weak

- From the watch of a town at sea, the loads below the decks cannot be seen. From above they can. In the air it is the other way around: from above, the balloons hide most of the nets.
- From the heap, a flat look hides some yards behind houses, and in orbit only a dark spot is left.
- A load is one or two pixels wide when the picture is more than about 500 meters high. Then the yards read as patches of color, and nobody sees the shapes.
- Two futures build their towns a little differently. Where the second one has a house on a yard of the first, that yard lies somewhere else, also before the day on which they part.

## Consequences

- `Sight` can bring objects of its own (`extra`), which stand in the scene only while that eye is drawn.
- The last pass of an eye runs once for each town in the picture, because each has its own ground.
- While it is open, the scene is drawn a second time without its ground, together with one copy of a shape of up to 512 triangles for each load, and one more pass follows with about 60 reads for the ice and the light of the lamps.
- How smoothly this runs on a real graphics card has not been measured.
