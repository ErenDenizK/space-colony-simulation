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

**No click is lost.** A colony needs no land to be computed, so "Settle here" begins at once, and the page says that the colony lands by itself. The same holds for an address with `settle`. Until its town has landed, the address stays as it was asked for, so that a reload in between does not lose the town.

**Each program draws once out of sight** (`src/view/first-draws.ts`): one triangle without size, into a tiny image of the same kind, with corners that lie in memory the same way. Most of it happens behind the still picture, and the rest while nobody touches anything or while the eye waits on its way down. There is one at a time, and the next waits until the card is done with the last.

**Such a draw is as long as the one that it spares, so there are few of them.** The card builds the program while the whole browser waits, also when nobody sees the triangle. Three things keep their number low:

- All objects lay out their corners in one way, whether they stay, move, or go up piece by piece (`src/view/objects/at-rest.ts`). Those without joints share the numbers that say so. Before, each program was built twice or three times.
- Only what a picture can use is drawn. People have no films and do not fall apart, no fine ground around the eye is ever seen from orbit, and from there, the land looks the same with its pages and without.
- What another program can stand in for waits for a calm moment (`isLater`): ground without craters, parts that are gone, the ground of two towns side by side. They leave the card alone for four times as long as they held it.

**The first visit to a world on a device waits longer, and says so.** A card that has built these programs before is done within a moment. Once the draws above 120 ms have taken 250 ms together, the card is new to them. One alone says nothing: a program that a card knew took a little longer than that, and somebody who came back waited 11 s instead of 7. On a new card, the still picture stays until all of them are done, also those of the other eyes, 30 s at most. A line fills with their count, and below it stands that only the first visit to a world on this device takes this long. Until 28 December the wait ended after 14 s, and the rest came one by one into the live town: six or seven stops of 0.2 to 0.6 s in the first days. Waiting for something that is counted is not the same as a page that freezes under one's hand.

**The card begins before the world is there** (since 2027-01-01). It had nothing to do for the 4 to 5 s in which a worker builds the planet. Nearly a third of these draws are the same for every world, 37 of 122 on Maren (`sharedUses` in `src/view/stage.ts`), so it is sent those at once, and draws with them as soon as the noise is there and the glass has been drawn once. The glass takes the first 3 s of that time. Drawing beside it would stretch it beyond the 6 s that it may take, and it would be taken for the time of a draw. Before the world is there, nobody knows how many draws there will be, so the line says "7 so far". The 30 s still count from when the world is there, so nobody waits longer than before, and a machine that builds the world slowly loses none of them. What is left after them waits for a calm moment, as before.

**The first picture is one of those who wait.** It needs 17 programs itself, and met all at once, they stopped the page for four seconds before anything was counted. So the draws come before it, and nothing is drawn behind the still picture meanwhile.

**A long draw never follows a long one,** as far as there are short ones to come between them. While the card builds a program, the whole graphics process of Chrome stands still, also with everything that moves by CSS alone. A film of the opening showed it: in each long gap, no new frame came to the screen. So no sign can move by itself, and the order has to give one: after every draw above 40 ms, the page gets 20 ms to show the count. Between two long ones, it gets until it has shown a new picture, and 100 ms at most (since 2027-01-01, before that always 100).

**An eye meets one new program in each picture.** The first real draw with a program still takes the M1 Pro 45 to 75 ms, although a triangle without size was drawn with exactly the same settings before. Why is not known. Five in one picture stood still for a third of a second. At first it counted materials. Every design has its own, but nearly all share a few programs, so a town came in piece by piece over more than a hundred pictures. While an eye opens, its picture is still faint, so what comes a moment later is hardly seen. Of four stops of 0.27 to 0.34 s, one of 0.26 to 0.29 s is left, when somebody opens the first eye. Its first picture draws only the ground, and that did not make it shorter.

**In the live picture, a first draw comes only when somebody waits for it or when nobody is there.** Once a draw has shown that the card is new, the rest waits until nobody has touched anything for three seconds, time stands still, and no way is under way. A card that has shown nothing of the kind goes on as before, in calm moments, because each draw takes it some milliseconds.

**A page remembers that its card is slow** (`machine` in the storage of the page). A slow card is spared the programs that only save some time. Without the memory, the second visit would meet a card that seems quick, and try them out in the live town.

**Worlds without a still picture are covered as well,** with the words on black, as at the opening. Before, they slid in and tried out everything while somebody watched.

**Rain comes later.** A shower needs programs of its own, and ground that knows of water. Until all of them have drawn once, no drop falls, and the ground stays dry.

**The shore goes first.** Its program holds land, waves, water, and ice, and its first draw takes an M1 Pro 1.7 s, while plain ground takes 0.46 s and an object 0.8. Nothing that runs beside it makes it longer, and no single part of it is to blame: without the light of the water, it would still take 1.4 s. So it is drawn behind the still picture. The one with the land from far above in it does all of the way down. The smaller ones would only make each picture a little cheaper, so a card that takes more than 0.4 s for a first draw never gets to them. Whoever puts more into this program should measure that time. Since 2027-01-01, such a card is also spared what can only draw land seen from orbit (`ALL_AFAR`), and what the eyes would make of it: the ground itself with both in it stands in there. Pairs of five worlds from four heights, drawn by an M1 Pro: Maren and two drawn worlds differ nowhere by more than 1 of 255, and Mars by no more than the same code drawn twice. On TRAPPIST-1e, 13 pixels of two pictures differ by 2 to 4. A page of the land may not stand in there, as it did at first: it differs by up to 63.

**Only a page in front learns about its card.** A browser slows a hidden page down, and one slow draw in it would make a known card look like a new one. So the page forgets the times of draws during which it was hidden (`src/view/front.ts`).

**Until a program is warm, a picture does without it.** The ground takes the next larger program (`drawersOf` in `src/view/afar.ts`), the maps of the town stay as they were, and things of the town are left out as long as the eye waits high above them.

**The other eyes get their programs when all else is done.** On a card that is new to them, that is behind the still picture. Whoever is faster keeps the ordinary picture until the eye can open by itself, and its programs then come before all others. Meanwhile, "is being prepared" stands beside the name of the eye.

## What else was considered

- **Drawing the programs ahead only while nobody touches anything.** Then the first visit would be live after 15 s. But somebody who clicks around never leaves three quiet seconds, and would meet the stops one by one where they hurt.
- **Showing each eye as being prepared, and building it only then.** It stays as the net below the rest. As the rule, each eye would cost 2 to 4 s at the moment in which somebody is curious.
- **Drawing behind the still picture until pictures come quickly.** It was meant to hide a gap of 0.24 s after the opening. Instead, the way back to a known world took 7.1 s instead of 3.4 and then stood still for 0.8 s, in two walks out of two.
- **A sign that the browser moves without the page.** It stops together with the card. See above.
- **A small blurred picture in the file for every world.** It would be there a little sooner on a slow line and then change in front of the visitor.
- **A drawing or the sign of the planet in place of a picture.** It would be true for imagined worlds too, but turning into the live one, it would jump. For worlds without a still picture it is still open. They open black, with the words.
- **Drawing the first triangles into the real images.** They cannot be read and drawn into at the same time, and the page's own canvas would lose its picture.

## Consequences

- Whoever changes a planet, the sky, or the clouds seen from orbit runs `node tools/stills.ts` and looks at the result. The test only knows the numbers of a planet and not its shaders.
- A new kind of image, blending, or layout of corners belongs in `Stage.firstUses`, or its first draw is a stop again.

## What is not known

- Nothing of this was seen on an iPad or in Safari. There, what moves by CSS alone may go on while the card works.
- When a browser forgets the programs that a card has built is not documented. A new version of the browser or of the system probably makes the card new again.
- Sparks still draw for the first time in the picture. Their program is small.
- On another machine, the same program may take the card longer. Nothing can split a single one.
