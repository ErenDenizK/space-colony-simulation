# 0083: The page opens with a picture of its world

- **Status:** proposed. It is built on a branch, and Eren has not seen it yet
- **Date:** 2026-12-28
- **Belongs to:** repairs 5 and 8 in [builds that one can enter](../working/builds.md), and [decision 0082](0082-nothing-freezes.md)

## Context

A visitor saw nothing for almost seven seconds: a black page, then gray keys. The time goes into three things that are all needed: the scripts, a planet that a worker builds, and the programs of the graphics card. None of them can be left out. A click on "Settle here" could only follow when all of it was over.

After the first picture, more stops came. On Apple cards, a finished program still has to be fitted to the image that it draws into when something is drawn with it for the first time, and the picture waits for that.

## Decision

**The page file holds the first picture.** `node tools/stills.ts` lets the program itself draw each preset from the eye at which the live picture begins, 11 to 51 KB each. The first world stands in the file itself. The others lie beside it, and the large scripts wait for them, for 0.7 s at most. `src/view/orbit-view.ts` holds the numbers of that eye for both, so the still picture fits every shape of window and every face. A test fails when a planet has changed and its picture has not.

**One line says what really happens.** The worker reports each step as it begins. After eight seconds in one step, the line adds that this machine needs longer. Nothing claims to know a percentage.

**The live picture comes when the card has drawn it,** not when it was asked for. It fades in from the same eye. A visitor who has asked for less motion gets the same short fade.

**No click is lost.** A colony needs no land to be computed, so "Settle here" begins at once, and the page says that the colony lands by itself. The same holds for an address with `settle`.

**Each program draws once out of sight** (`src/view/first-draws.ts`): one triangle without size, into a tiny image of the same kind, with corners that lie in memory the same way. Most of it happens behind the still picture, and the rest while nobody touches anything or while the eye waits on its way down. There is one at a time, and the next waits until the card is done with the last.

**Such a draw is as long as the one that it spares, so there are few of them.** The card builds the program while the whole browser waits, also when nobody sees the triangle. Three things keep their number low:

- All objects lay out their corners in one way, whether they stay, move, or go up piece by piece (`src/view/objects/at-rest.ts`). Those without joints share the numbers that say so. Before, each program was built twice or three times.
- Only what a picture can use is drawn. People have no films and do not fall apart, no fine ground around the eye is ever seen from orbit, and from there, the land looks the same with its pages and without.
- What another program can stand in for waits for a calm moment (`isLater`): ground without craters, parts that are gone, the ground of two towns side by side. They leave the card alone for four times as long as they held it.

**The first visit to a machine waits longer, and says so.** A card that has built these programs before is done within a moment, and the still picture stays 3 s longer at most. Where one draw takes over 120 ms, the card is new to them. Then the still picture stays until all of them are done, 14 s at most, and counts them. On the M1 Pro, the live picture of a first visitor came after 24 s that way, and that of somebody who comes back after 7. Before, the live picture came earlier, and eight stops of 0.5 to 0.7 s followed after the click on "Settle here", six of them within 9 s. Meanwhile the page draws no live pictures: nobody would see them, and each small draw waited 0.35 s behind them. Waiting for something that is counted is not the same as a page that freezes under one's hand.

**Rain comes later.** A shower needs programs of its own, and ground that knows of water. Until all of them have drawn once, no drop falls, and the ground stays dry.

**The shore goes first.** Its program holds land, waves, water, and ice, and its first draw takes an M1 Pro 1.7 s, while plain ground takes 0.46 s and an object 0.8. Nothing that runs beside it makes it longer, and no single part of it is to blame: without the light of the water, it would still take 1.4 s. So it is drawn behind the still picture. The one with the land from far above in it does all of the way down. The smaller ones would only make each picture a little cheaper, so a card that takes more than 0.4 s for a first draw never gets to them. Whoever puts more into this program should measure that time.

**Until a program is warm, a picture does without it.** The ground takes the next larger program (`drawersOf` in `src/view/afar.ts`), the maps of the town stay as they were, and things of the town are left out as long as the eye waits high above them.

**The other eyes get their programs when all else is done.** Whoever is faster keeps the ordinary picture until the eye can open by itself, and its programs then come before all others.

## What else was considered

- **A small blurred picture in the file for every world.** It would be there a little sooner on a slow line and then change in front of the visitor.
- **A drawing or the sign of the planet in place of a picture.** It would be true for imagined worlds too, but turning into the live one, it would jump. For worlds without a still picture it is still open. They open black, with the words.
- **Drawing the first triangles into the real images.** They cannot be read and drawn into at the same time, and the page's own canvas would lose its picture.

## Consequences

- Whoever changes a planet, the sky, or the clouds seen from orbit runs `node tools/stills.ts` and looks at the result. The test only knows the numbers of a planet and not its shaders.
- A new kind of image, blending, or layout of corners belongs in `Stage.firstUses`, or its first draw is a stop again.

## What is not known

- Nothing of this was seen on an iPad or in Safari.
- Sparks still draw for the first time in the picture. Their program is small.
- On another machine, the same program may take the card longer. Nothing can split a single one.
