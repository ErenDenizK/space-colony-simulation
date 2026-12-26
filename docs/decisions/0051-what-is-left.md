# 0051: What is left

- **Status:** proposed
- **Date:** 2026-12-26

## Context

Colonies die for want of something, and the log says so in words. A visitor should be able to ask the picture: what do they still have? A first design filled the buildings like gauges and hung a ball of ice under the town. Two reviewers took it apart. A gauge needs a legend, the ball grew where there was less ice, and the vessels filled up while people died, because the record counts food in days for whoever is left.

## Decision

An eye for the stores makes the ground around the town as clear and dark as the ice of a lake at night. The homes keep their ordinary lit windows. Everything else goes quiet. In the clear ground lie the stores themselves, as crates.

**A crate is one tonne.** Straw-colored cases are food, copper ones with two straps are spare parts, and pale blue tanks are water. A Mars town of 350 people has about 360 of them, and one that has just landed about 80. They are as large as such a load is in its packing: 2.5 cubic meters for food and parts, and 1.8 for a tank with its cage.

**What is gone leaves its place.** When a store shrinks, crates vanish one by one from the far end. A faint outline stays, up to the most that this town has had by that day. So rows of empty places say "nearly gone" without a number.

**Under them lies what the ground still gives.** It is a pale, uneven layer of ice, brighter where a kilogram of water costs less energy. Below each water plant it has a dark hollow.

| What | Where its number comes from |
|---|---|
| Spare parts | `partsKilograms` of the sample |
| Food and water | Days of use, times the need of the people alive on that day and of the working greenhouses |
| After the end | `state.stocks`, because the last sample counts days for nobody and says 0 |
| Water taken | Use and growth of the store, fitted to what the log says each time a field ran out, and to the total today |
| Hollow | Volume of the ground that held the water: 917 kg per cubic meter times the share of ice, and 27 kg in dry ground |
| Light of the ice | `1 / (1 + kWh per kg / 1.5)` |

Compared with what seven runs really had, food, water, and parts are exact on every day without rations, and the water taken is wrong by at most 1.3% of the total in runs of about 40 years or more, and 3.4% in one of 8 years.

## What is a choice of display

- **That the stores lie in the ground, and where.** The simulation has one stock for the whole town. The crates lie in yards of paired rows in open ground, turned like the houses beside them, food on the left, parts in the middle, and water on the right for whoever stands on the heap. They begin where the edge of the heap no longer hides the ground.
- **The colors, and that light comes from above and sinks away with depth.**
- **The shape of a hollow** (half a ball with a rough edge), the depth of the ice, its lumps, and its white seams.
- **How much each plant has dug.** The total is shared by the days that each plant has worked.
- **How far the ground is clear:** about 50 m around what people use.

## Reasons for the details

- **Nothing glows.** Gold light already means lamps and power. A store is matt, so an empty one does not look like a blackout.
- **The spare parts lie in the middle**, because they often go first, years before the food. In a survey of 45 colonies that died out, one year before the end, the water is still there nearly always, while food or parts, or both, are gone in about two thirds of the colonies that died out. In about a fifth of them nothing was short, and this eye has no answer.
- **Ice bends a flat look down** (index 1.31), so even from the heap one sees what lies below a place. The crates are drawn without that.
- **Lamplight stays.** By night, what is more golden than its surroundings keeps some of its light on the ice and on the homes, or the town would lose the warmth that tells where people live.
- **At sea and in the air** the crates hang below the decks, all three kinds under each, and two loads under those of the first day. The floors are as clear as the ground, and only the edges of the decks stay. Under a floating town in the clouds there is nothing else, and that is the message.

## What the simulation does not know, or the record does not say

- **Rations.** They lower the need by up to 30%, and nobody writes down when. In a famine, this eye can show up to 43% too much food and somewhat too much water. By then little is left of the food.
- **Scrap.** Where no rock is in reach, metal is what is left. The record holds only the least share so far, which never grows back, and not the scrap in store on a past day. So it is not shown.
- **Building material, electronics, oxygen, and nitrogen** are not shown. Material is not on record, and air was never what a town lacked.
- **How thick the ice is.** It fades out, and no border is drawn. On shore, where people drink the sea, the ground gives nothing and stays dark.

## What is weak

- From the watch of a town at sea, the crates below the decks cannot be seen. From above they can.
- From the heap, a flat look hides some yards behind houses, and in orbit only a dark spot is left.
- A crate is one or two pixels wide when the picture is more than about 500 meters high. Then the yards read as patches of color.

## Consequences

- `Sight` can bring objects of its own (`extra`), which stand in the scene only while that eye is drawn.
- The last pass of an eye runs once for each town in the picture, because each has its own ground.
- While it is open, the scene is drawn a second time without its ground, together with one instanced box for each crate, and one more pass follows with 45 reads for the ice and the light of the lamps.
- How smoothly this runs on a real graphics card has not been measured.
