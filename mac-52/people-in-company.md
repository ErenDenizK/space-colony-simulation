# People in company: the design

Goal: a stranger who looks at the square of a town in the evening, from 8 m and from a small window farther away, sees who belongs together, and nobody says "bus stop". Everything comes from the record. Where the simulation does not know something, the picture claims nothing.

Main files: `src/view/errands.ts` (who goes out and why), `traffic.ts` and `walk.ts` (figures on their way), `together.ts`, `places.ts`, `crowd.ts`, `walkers.ts`, `windows.ts`, `rooms.ts`, `household.ts`, `shown.ts` (`moveTo`, `appear`, `sendOut`, `households`), `town.ts` (`luckOf`), `src/app/answers.ts` (what a figure answers when somebody points at it).

Laws that stay: nobody appears, vanishes, jumps, or glides in sight. Any day asked again gives the same errands, whether time runs forward, backward, or jumps. Errands are pure functions of the finished run, the day, the hour, and who has to stay in. One lamp in a home is one person who is awake there. Not more than `MOST_WALKERS` outside. A plan costs milliseconds, so nothing may ask for all ties of all people more than once in a plan: work them out once for a day and keep them.

## A. Small and true at once

1. **Height by person.** Today every grown person outside has one height (`scaleAt` in traffic.ts). `heightOf` and `statureAt` in objects/src/body/stature.ts know height by sex, person, and age. Children are told by their age and never again by their height (`isChild`, `sameShape`, `peopleOf`, `take`): a short woman must not become a child, nor get the figure of a child from `outlineFor`. The feet must still fit the ground, so look at how walkers.ts uses `scale` and `STATURES[variant].joints`, and at `speedOf`. Heights may still ease when a figure changes hands while years fly.
2. **On a slow day nobody becomes somebody else.** `handOver` and `letGo` give a visible figure another person. While years fly by, that stays as it is. When they do not (`fast` is false and `anew` is false), a figure keeps its person until it has gone in at a door: whoever has a new errand is redirected as themselves, everybody else goes home as themselves, and nobody is outside twice (an errand waits until the old figure of the same person is in). A group may be split only behind a door.
3. **One shade of suit for a household.** `luckOf` in town.ts is chance by person. The luck now belongs to the household: the house on that day, and for those who live aboard the ship the family (a stable key, such as the smallest id among partners, parents, and children who are here). Each person may differ a very little inside it (the shader takes the dye from `luck > 0.75` and the fading from `fract(luck * 7)`), but never by the other dye. All who are drawn in suits get it: walkers, sitters on the bench, people who build. A figure outside keeps its shade until it is out of sight, even if its person moves house. Pass it in the placement instead of looking it up in town.ts.
4. **Stance by the tie.** One table, in a small module of its own, from the tie of two people to how they stand and walk:
   partner, or parent with a small child: 0.7 m; other family: 0.8 m; friends: 0.9 m, less for a strong friendship, within 0.1 m; people who work together: 1.2 to 1.4 m, half turned to the work; strangers who wait at the same place: 2 m or more; two who do not speak: never in one group, and at a gathering at opposite ends.
   Suits with packs do not come closer than 0.7 m. Two or more who have arrived somewhere to be with each other stand in an open arc and face its middle; the open side looks to the town, or to what they came for. Before a stone all of them look at the stone, close together. Those who came to a door still look at the door. So `spots` of a walk need a heading each. Walking pairs keep the distance of their tie as well (`COMPANY`), within what decks and paths allow.
5. **The square.** Today a couple there looks outward, away from its middle. They stand together, turned to each other and half to the middle of the square.
6. **The sick stay in.** `state.ship.sick` lists who is seriously ill, from the day of its event until `until`. They have no errand, are not in `idle`, and nobody builds or carries with them. The list holds only for the end of the computed time. For the last computed day, a person whose health is below what the rules call sick stays in too. Say nothing about earlier days: the record does not hold it.
7. **Two who do not speak are never put into one group**: work, school, ships, stones, everywhere a group is made.

## B. Together

1. **Circles**, in a module of their own, `src/view/circles.ts`:
   ```ts
   /** People who meet, always at the same place and hour. */
   export interface Circle { key: string; members: readonly number[]; host: number; ... }
   export type CirclesOn = (day: number) => readonly Circle[];
   ```
   Today they are read from friendships and family of that day. Later the core will hold circles as things with members, and then only this one function changes. So nothing outside of this module may assume where a circle comes from.
   Rules: 3 to 7 members, all grown up, each in at most one circle; every member has a tie with at least half of the others, and all speak with each other. Built greedily from the oldest friendships of the day (oldest first, then smallest id), so that a circle stays the same for years and changes by one when somebody dies, leaves, or quarrels. Its key comes from its oldest tie, and its place and hour from the key. Partners may come along when that keeps the rules.
2. **They meet**: errand `together`. Everybody comes from their own home (members of one house come together, at most three to a walk), stands in the arc of the circle at a place that is theirs as long as the circle stays the same, and leaves when the meeting is over, each to their own home. Small differences in when they set out. A meeting lasts as long as its hours, so nobody goes back and forth: people stay, and go home when the errand is over. The evening begins at 0.66 of the day, as on the bench (`isEvening`), because the large page stands still at about 0.68 to 0.69 of the day. A place without days has shifts (`Here.hour`), and needs somebody together at any time.
   Places: before the door of the host, on the square, at the edge of the yard, at the rail of a town at sea. A place has to be free: nobody stands in a wall, on a stone, in a doorway, or in the middle of a path, and two circles are at least 5 m apart. Towns on rafts and on decks have little room: find what is free there, or let the circle be smaller, or skip it. A circle shows as a whole (three or more on their way there) or not at all.
   How many: rare errands first, then the circles nearest to where the eye goes, up to about half of `MOST_WALKERS`; in a town of 36 there should be one on most evenings if the record has one, and in a town of 600 three to five.
3. **Visits.** One visit is one visit: whoever has gone in stays until the errand is over, and does not walk to and fro every 60 s. Only somebody who is at home, awake, and not out is visited, and that person then has no errand. The guest is seen in the room of the host, and lights a lamp there (a free one; their own at home is dark because they are out). In the room that is drawn, host and guest come before the others of the house. Nobody is in two places: a guest is drawn in the room only once the figure has gone in at the door, or when nobody has seen the way (`anew`). The lamp and the people of a room change only as rooms.ts allows.
4. **Children play.** Children of 6 to 13 who are friends from childhood (or siblings of the same age) play near the school after its hours, before dark, in small groups of 2 to 5. They run between a few spots a few meters apart, with short stops, each at another moment, a bit faster than they walk. Not in storms, outbreaks, or on decks without room. The seam for later is the same as for circles.

## C. Whoever you follow goes out and comes home

Today the followed person and everybody in the house looked at are kept in (`stayIn` in `sendOut`), so nobody ever comes home to the window that one watches.
- Residents of the watched house may go out as everybody else, with two limits: the room that is looked at never becomes empty because of it while the eye is there (whoever the page follows as the host of this window stays while nobody else is awake at home), and who is drawn in the room now leaves only through the usual change of a room.
- **Somebody comes home.** When the eye has come to rest at a window in the evening, one resident who was out by their habit or their work comes home within about 20 to 60 s, on foot, in at the door, and then the room shows them. It is the ordinary way back of an errand of that day. Not every time: only if the record has such a person. Not again and again.
- Whoever is followed through their life (`followed` with a story, `src/app/visit.ts`) goes out too when their day says so, while the days are slow, and comes back. While years fly by, they stay as today.
- What the page says about them has to stay true (`answers.ts`, the lines about the followed person).

## D. A strike that one can see

The core says only that half of the colony does not work, and not who. So a seam: `strikersOn(day): ReadonlySet<number> | null`, null as long as nobody knows. Today the log tells on which days there was a strike (`strikeOn` in src/app/play/measuring/trouble.ts; move what both need to a place that both may import).
- While nobody knows who: fewer people on their way to work (half), and half of the workshops dark. No figure stands for a striker. Building sites stay as the record has them, because it names who had a turn.
- As soon as names are there: those people have no errand of work, and up to about a dozen of them stand together by day in groups of three to seven, on the square, with the stances of A. Written and tested with an invented set of names, and switched off by null.

## What stays out

No half circle around a leader, no colors of a faction, no council table, no mourning customs that the record does not know, no bones for people at home.
