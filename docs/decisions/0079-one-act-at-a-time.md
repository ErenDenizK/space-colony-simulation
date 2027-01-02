# 0079: One act at a time

- **Status:** proposed. It runs for the houses of a founding while the ship is a home, and nothing of it is published
- **Date:** 2026-12-27, with the changes after a review on 2026-12-28
- **Belongs to:** scene 1 in [the five scenes](../scenes.md), and steps 4 to 6 of [the picture of a founding](../working/founding-picture.md), for the first house alone

## Context

A real hour in front of the quiet window is a week there. A scaffold that follows the share of the labor creeps out of the ground for hours with nobody near it, and a pile of panels grows by itself. The state says all of that rightly, and one still sees that nobody does it.

## Decision

**The state says what is due, and somebody has to do it.** `src/view/works.ts` keeps what people at a site have really done in the picture. An act is due when the share of the labor has reached it, and never before. It begins when somebody stands at its place, and takes 6 to 18 seconds. Between two acts nothing moves but people. So the picture may be a few minutes behind the state, and it never says anything else.

- **A scaffold is put up in acts of one or two poles, the bars of one or two fields, one bar over the roof, or one strip of cloth.** They go around the house once for each kind of work, and come down in the reverse order. `Raising` gives each part to an act, and a copy rests at shares at which no part is on its way.
- **What goes up just now is a copy of its own.** A copy knows 63 steps between nothing and all, because the program for objects has no room for more. For a whole scaffold, that is one step for each act. With all 63 steps for one act, a pole moves by centimeters. So only the act that somebody is at is drawn apart, among the things that move.
- **All poles and cloth stand at a share of 0.34, and they come down between 0.91 and 0.975.** The first panel goes from the pile into the house at 0.35, and by then the cloth has to be closed. The last act is due a while before all is done, because somebody has to walk to each of them.
- **Whatever moves is in somebody's hands.** A wagon brings all bars, all cloth, a lamp, a rake, and three forks from the yard, and takes them back at the end. A bar or a roll goes from the wagon over a shoulder to its place, and the hands are where it is (`carrying.ts`, `holding.ts`). It is drawn alone until its act is over.
- **What is higher than two arms goes up on a fork.** Its pole has three parts that slide in each other. Nobody can stand below the middle of a roof, and a pole from the edge would go through the eave. So the inner bar goes to the eave first, the outer one behind it, and both are pushed in together (`lifting.ts`).
- **A cart follows whoever pulls it,** as something stiff on wheels does (`carts.ts`). It never turns by itself. It is parked beside the way and not on it, and whoever turns back with it walks a small loop.
- **What stands about is in the way of everybody.** Carts, racks, piles, and the lamp are blocks for `routeAround`, like walls. Where a way is so narrow that nothing else is free, only the smallest of them is left out. People stop before a cart that crosses their line.
- **Between two acts people rake, tie knots, and look for a moment.** Nobody waits in one pose for the next act.
- **Whoever steps aside for somebody else stops before a scaffold,** and rovers turn before the carts that wait in the yard.
- **A fork, a rake, or a rammer belongs to one person at a time.** It is kept for them from the moment they set out to fetch it.
- **Whoever is in the middle of an act keeps their errand** when the calendar takes a step. Otherwise another figure would go on with their tools, somewhere else. That also holds for a house that was done right before the step, although the plan has no site there any more. The last cloth and poles come down, and the wagon goes back. If nobody works there or is on the way for 40 seconds, the rest is put away at once, because nobody else would ever come.
- **The town is laid out anew only when something else has changed.** It is told what people have done, act by act, and nothing more.
- **Bars and strips of cloth are cut out of one drawing** of the whole, which is kept for the last four sites.
- **Panels come on a cart, and roll on a dolly.** One panel weighs 1.7 t, so nobody carries it anywhere. Two carts wait in the yard. Somebody rolls one or two panels onto one, pulls it over, and puts each on its rack. From each place to the next, also through the door, a panel rolls on a dolly that somebody pulls. The number on a rack changes when a hand takes a panel or puts it away. The cart has a bar at both ends and is never turned around.
- **A pole is tamped.** After it stands, somebody goes around with a rammer and packs the ground at its foot.
- **Those who move out carry bundles,** and wait for each other at the foot of the ramp.
- **A porch of cloth stands before the door.** People carry the pieces in through it, so nobody walks through cloth, and nobody sees a panel end.
- **Such a site has no decks, hoist, or ladder.** They would stand where people walk around the house, and nobody would climb them.
- **Carts and wagons stay when the ship is empty,** as long as people build by hand (`isByHand`).
- **Two people work through the night,** by a lamp on a stand, because the labor goes on through it.
- **Those who move out sleep aboard until they are over there.** When the state has given them the house, they wait for the day, walk over in groups of up to three, and go in at the door. Until then, `homeOf` answers with the ship, their cabin stays lit, and their windows stay dark.
- **Whoever looks after a jump finds everything done that is due.** A computer that has slept for more than a minute makes such a jump. So does a page that learns only later what has happened in the meantime, because it knows the day before it knows the state. While years pass, nobody could follow an act, and scaffolds rise as they do in every other town.

## What was tried

- **Acts within the old scaffold alone.** A pole would have come in two steps of the 63.
- **Corners at 0.42 m from the cloth.** People cut a corner by half a meter and walked through the cloth. They now go around 0.85 m away from it where there is room.

- **A wider limit in the test for bars above people.** It hid that bars for the roof hung in the air up to 7.5 m from whoever put them there. The fork replaced it.
- **Tests of what had been built, and not of what had been promised.** They asked whether bars are near people, and never whether people are in cloth, in carts, or at the same fork. The review found all three. `works.test.ts` asks each of them in every picture now, for rehearsals 0, 1, and 4.
- **Carts parked on the way.** Everybody who came past walked through them. Then they stood close to the road of the gate, and rovers met them.
- **Poles for a roof that stood 3.5 m high on the dolly.** Their ends came out through the cloth of the porch. They are 2.45 m long now, and a test measures every piece against it. The empty dolly came out through the front as well when somebody turned around, so the porch is 1.75 m deep now, and a test looks at its front in every picture.
- **A scaffold drawn anew for each bar in a hand.** An act stopped the picture for 12 to 54 ms, and at worst for 300. A piece now takes 0.1 to 0.5 ms, once the whole has been drawn.
- **A rake that takes the shortest way from a shoulder to the ground.** Its teeth looked to the other side in one picture. It goes around the upright now.

## What it costs, and where it ends

- The carts, the porch, a loose panel, the bars, the rolls, and the tools are made on the page. Nothing has to be baked for them.
- Seven worlds after 30 years, the finished trial on days 0 and 2,000, and the founding on days 1,500 and 4,000 agree with the commit before in plan, ways, errands, growth, wear, marks, lamps, and people, by a hash.
- **Only houses are built like this,** and only while the ship is a home. Since [0095](0095-one-table-for-all-that-is-built-by-hand.md), that holds for all that goes up behind cloth, also after the ship is empty, and only wells and fields of film follow the labor as before. Of the later houses, no act of a roof has been watched.
- **Bars stand a little above the ground** when they are short, because a fork cannot be shorter than 1.95 m.
- **Cloth begins to rise** while whoever pulls it takes their last step.
- **Whoever empties the hold has empty hands.** The yard and the shelves change by themselves when these people bring something.
- **The carts and wagons stand in the yard from the first picture on,** and nobody brought them there. Empty racks vanish when the house is handed over.
- **An act may be late by up to eight minutes** at the beginning of a site or when it is taken down, because somebody has to walk there first. The last pole is gone within three seconds of the moment at which the state calls the house done.
- **People still brush a cart that is being pulled.** In 91,000 pictures of six stretches from four rehearsals, somebody touched one in about 190, by up to half a meter, mostly at the corner of the yard. A parked one was touched in 35. Before, it was some 1,500 pictures in a single stretch.
- **Two people who pass in a narrow lane overlap for a moment.** That is as it was before.
- **Somebody who dies in the middle of an errand finishes it.** The other choice was a figure that vanishes with a pole in its hands.
- **When a colony ends, its carts vanish,** and a page that is loaded again after that may show other cloth on a site that nobody will finish.
- **One person pulls a whole strip of cloth up or down alone,** and poles stand in the ground without a hole that anybody dug.
- **A picture of a site costs more.** On this computer it took 1.7 ms to work out where everybody is and what they hold, without drawing. The height of the ground below parked tools was half of 3.3 ms before it was kept for two seconds.
