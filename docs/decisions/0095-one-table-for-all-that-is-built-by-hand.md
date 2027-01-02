# 0095: One table for all that is built by hand

- **Status:** accepted by the lead's helper of the night of 2 January 2027, and open to a change of taste
- **Date:** 2027-01-02
- **Belongs to:** steps 4 to 6 of [the picture of a founding](../working/founding-picture.md), and [decision 0079](0079-one-act-at-a-time.md), which was for houses alone

## Context

Only houses went up by hand. Scaffolds of oxygen plants and greenhouses grew with nobody near them, and the cloth of a greenhouse fell within two seconds once the state had it. `works.ts` named the house in its numbers: when poles go up, where the porch hangs, and where people stand.

## Decision

- **What differs from kind to kind is in one table,** `src/view/by-hand.ts`: shares of the labor between which poles go up, panels go in, and cloth comes down, the parts of a building, and the wall with the porch. `works.ts` asks for no kind. Ten kinds are in the table. Heat wells, fields of film, batteries, and turbines are not, and they follow the labor as before.
- **Two tunnels of a greenhouse go up behind one cloth.** They stand end to end, 0.9 m apart, and nobody can work between them. People build the two outer rows first, so panels go in from the free ground in the middle, and then the last row, whose porch is at its end.
- **What lies low around a building comes when its last scaffold is gone,** within half a minute. Before that it would go through the cloth, and people need the lanes between the rows of a greenhouse.
- **A copy can show 62 acts, and no longer 31.** The parts of an act use half of a step, and both ends of the step are still. A model with more acts joins some of one stage. The foundry has 32 and would have stopped the page.
- **The porch hangs where the cloth behind it is high enough,** if the racks leave room for that.
- **The place of a panel on a pile is looked at again on arrival.** Only one person at a time changes a pile. If it has changed since they set out, they go to the new place first.
- **Whoever does not come back leaves one thing after another,** a second each, and nobody looks for the ways of somebody who is not there.
- **Stakes and racks wait for a person.** They come when somebody is on the plot for the first time. Racks go when the last panel is in the walls.
- **Racks stand up to 0.65 m farther from a building that fills its lot,** so that somebody fits between them and the scaffold.
- **Work on all of this goes on by night,** because the labor does. Two people with a lamp are there.
- **It does not end with the ship.** A town stakes only three kinds before day 300 and the clinic on about day 390, and the ship is empty ten to thirty days later. If sites then went up by themselves again, the town would lose its builders on the day on which it became one. So the whole of a gradual founding is built by hand, and decision 0079 is changed in this point.
- **A site that is far behind has not been watched.** If more than six tenths of a scaffold are missing, years have flown past or a page has slept, and everything stands at once where the state has it.
- **People begin with the first panel,** and not with the first pole, so no pile grows by itself.
- **Where nobody may go outside, machines build as before.** On such a world an act would wait for somebody who never comes.

The same greenhouse on day 216 [before](../look/founding/greenhouse-before.jpg) and [after](../look/founding/greenhouse-poles.jpg), and [on day 228](../look/founding/greenhouse-down.jpg), when its first scaffold comes down.

## What the watch counts

`node tools/founding-watch.ts` lived through days 0 to 300 of three worlds and looked at some 39,000 pictures of each, in stretches of a minute. Cases, and in how many pictures:

| World | Before | After |
|---|---|---|
| Maren, known | 129 (5,320) | 17 (462) |
| Lot 1, drawn | 130 (1,419) | 14 (14) |
| Lot 2, drawn | not counted | 13 (375) |

What is left after are shelves, hold, and racks of the yard that change while nobody stands right beside them, and somebody in a rack once, which was repaired after that count. The watch learned in between that what lies low around a building is not there before its scaffold is gone, that crates stand on pallets, and that people go into the hold.

## What was tried

- **A cloth around each tunnel.** Two people could not pass in the lanes, and the end walls of the left tunnels were out of reach.
- **Racks where they stood for houses.** Before an oxygen plant there was a lane of half a meter, and people cut through the cloth.

## Where it ends

- Towns that stood finished on the day of the landing, and the film of years that fly past, keep the scaffolds that they had.
- At sea and in the air, a gradual founding runs in the rules, and the picture shows neither a ship that people live in nor an open site.
- A town stakes three kinds before day 300 in every rehearsal that was counted: oxygen plant, house, and greenhouse. The clinic follows between day 350 and 395, then the foundry or the water plant.
- After years have flown past, somebody on the way to a greenhouse may cross its racks for some seconds. The ways of a town know buildings, and no racks.
- Nobody measured what a picture costs on a real card.
