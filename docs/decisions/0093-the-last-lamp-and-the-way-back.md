# 0093: The last lamp, and the way back from it

- **Status:** proposed
- **Date:** 2027-01-02
- **Belongs to:** the new interface (`?ui=edges`), rows R13 and R44 of [the plan](../plan.md), steps 0 to 2 of [worlds worth choosing](../working/worlds-worth-choosing.md)

## The goal, written before anything was built

Twenty towns that end: the five ends of the known worlds with luck 1 and 2 (Mars 1, Venus 1 and 2, Titan 2, Undine 2), and the first fifteen ends of the drawn worlds with luck 1 (planets 1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 14, 15, 16, and 21).

- **Five judges without context** read only what the page says at each end. They name the last person and the turning point.
- **Right** is a person who was there on the last day of the log, and a turning point that a separate search confirms, with up to 100 pairs of lives under lucks that the page has never used. An event counts within one year. "At the landing" counts where at most 15 of 100 such towns hold on, or where nothing later decides.
- **The goal:** both are right in at least 7 of 10 cases. No sentence contradicts the log.
- **The same judges' task with the page of today** is the comparison.
- **The work stops** if fewer than 5 of 10 are right after one round of repair.

## Context

An ended town said "Nobody knows yet why Perch ended." and offered a search. Who was last stood in the story only if the town died out, and never with a house. To see a town without one of its events, a visitor had to let two futures pass side by side.

## Decision

- **The end names a person and a house first.** `lastLampOf()` takes whoever was there on the last day of the log. Two or three are all named. Of more, the oldest is, and the page says that they were many. It says how long the last one was alone, and who went before.
- **From there, the page walks back along the trail of causes,** and stops at the last moment that decided the end: that is where it could still have turned. Earlier ones that decided it as well stand below it. Nothing older is told there, because the whole trail stands in the story.
- **The turning point comes from the search of [0085](0085-causes-that-are-tried.md) and from nothing else.** Where nothing after the landing decided it, the way leads back to the landing and says so. While the search runs, the page says that it is looking.
- **The search begins by itself at the end.** This changes 0085, where somebody had to ask. It still rests while nobody can see the note or the story, and two cores stay free.
- **A touched event shows the same town without it:** two lines of people, and one sentence. Both lives share their luck, so this is one pair, and the page says "One life". What holds under many lucks stands in the counts.
- **Of a town that is not over, both lines end on the last day that the visitor has seen.** So [0074](0074-nobody-knows-the-end.md) holds.
- **The way stays while somebody walks it.** Each stop leads to its day, and the note goes only when the years pass again.
- **The shared colony has neither,** because its luck is nobody's to try.
- **A second life that counts deaths still to come does not say how many.** "Without these deaths" stands there instead.

## What was measured

Five judges without context for each page, models that read only its words. "Today" is the old page with its question already asked, so it is the strongest form of it. 21 and 20 towns make 105 and 100 answers.

| | Person right | Turn right | **Both right** |
|---|---|---|---|
| Rules 20, today | 70 of 100 | 75 | 55 |
| Rules 20, the last lamp | 100 of 100 | 95 | **95** |
| Rules 21, today | 70 of 105 | 85 | 55 |
| Rules 21, the last lamp | 105 of 105 | 95 | **95**, which is 9 of 10 |

- **Rules 21 came in the middle of the work,** and planet 9 no longer ends. Planet 6 took its place by the same rule, and Mars and TRAPPIST-1e with luck 2 joined the known worlds. Titan 2 is not among the 21, because its separate search was not over. That of planet 12 was cut off after 15 minutes, with its event settled.
- **The judges hardly differ,** because they read the same words. So the numbers say how often the page is right, and less how well people understand it.
- **One rule changed after the first look at the answers:** the way back passes by an event without which fewer than half of such towns live on. Without that change, the first result would be 90 of 100. On nine towns that nobody had looked at before (drawn worlds, luck 2), the turn of the page was then confirmed nine times.
- **It is wrong where a town is lost little by little.** On Undine 2 the page says year 57, and the separate search says 60 to 74. On planet 4 it says year 42, and the search says the landing. There, 20 pairs of lives are few.
- **Where nothing single did it, a year within one of the span that the search found counts as right.** The goal had not said so.

An independent checker recomputed 82 ends and 96 second lives from the log. Names, ages, causes, and years were right in all of them. Wrong were a lamp in a house that had been given up, and names of second lives that counted other deaths than the line above them. It also stopped the search for good by taking a change back. All of this is mended, and the last was tried again on the page.

![The last house of Saltmarsh on Venus, one day before the end, with the way back beside it](../look/last-lamp.jpg)

![The same town without the end of its ships, as a second line beside the first](../look/last-lamp-without-the-end-of-the-ships.jpg)

`node tools/last-lamps.ts` writes what the page says for these towns, and with `truth=yes` what a separate search says.

## What is open

- **The last lamp does not always burn in the picture.** Windows follow the power over many days ([step 1](../working/worlds-worth-choosing.md#the-end)), and on a world without evenings no dusk comes. That belongs to `src/view`.
- **40 of 217 stops cannot be taken out.** They only lead to their day, and a hint on the key says which ones do more.
- **Disputes of rules 21 are never a turn,** because what gets built does not change with them ([0091](0091-who-leads-and-who-disagrees.md)).
- **No person has read it yet,** nor has a screen reader. A followed life, one's own colony, and the visitor's own deeds were only read in the code.
