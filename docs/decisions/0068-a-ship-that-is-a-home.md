# 0068: A ship that is a home

- **Status:** proposed, and nothing uses it yet
- **Belongs to:** scene 1 in [the five scenes](../scenes.md)

## Context

A colony no longer begins as a finished town. People arrive with one tall ship, live in it for the first months, and move out house by house. On the first evening nothing else is lit. Later its windows go dark one after another while the town lights up, and it stands on as the oldest thing in town. Whoever watches the small window sees it for days.

## Decision

**A cloak that hangs from a mast** (`objects/src/objects/home-ship/`). Quilted cloth sweeps from a wide ring up to the head of a plumb, dark mast. It is the roof of the houses, stood on end. From two kilometers away that one curved side beside one straight side is all that one needs to know it by.

Two others were built as rough models and seen at dusk beside a house:

- **Crates stacked on a spine.** Easy to believe and easy to unload, but it read as a block of flats, and nothing in it was related to the houses.
- **A long hull that lies on the ground.** Best in wind, but houses hide it, and it is no tower of windows.

### Cross-section of the ship for 80

| Part | From | To | What is there |
|---|---|---|---|
| Hold | 1.15 m | 6.2 m | Hard crate of 9.4 by 9.4 m. Floor at 1.4 m, wide door of 4.2 by 4.2 m whose leaf is the ramp, small door with a lock and a stair of seven treads |
| Common room | 6.55 m | 9.7 m | One deck, 10.8 to 12.6 m wide, with the large window |
| Wide cabins | 9.7 m | 15.1 m | Two decks of four cabins |
| Narrow cabins | 15.1 m | 26 m | Three, three, and two cabins, and the water in the point |
| Mast | 0 m | 28.3 m | Its jib ends at 29.6 m |

A deck is 2.65 m high with its floor. Sixteen cabins with five bunks each give 80 beds: three above each other on one side, and two on the other. From the lock, a stair leads up to the common room behind an inner door with a pane. From the hold, a ladder leads to a hatch. Between the lining and the stairs, 778 cubic meters of air are left, 9.7 for each person.

### How it came down

It landed with its cloth drawn down behind an umbrella that braked it in the air. Four engines on four tanks took the last 330 m/s (invented), and four legs took the blow. The mast then drew the cloth up. Nobody needs the umbrella any more: some of its scorched bays are the roof over the ramp, others keep the wind from the hold, and later people cut one up for patches. The feet are screwed down. Empty, with 95 tonnes and without the screws, it would tip in a wind of 62 m/s on Maren, 68 on Undine, 82 above the clouds of Venus, and 14 on Titan. The usual wind there blows with 6, 11, 1.5, and 0.6 m/s. This is a rough sum with a drag of one, and gusts are not in it.

### How it grows

What a larger crew needs is one more mast, not a wider room. Where the cloak stands gives each ship its own outline.

| Crew | Shape | Air for each |
|---|---|---|
| 12 | One tent, with the whole umbrella raised around it and the load on the ground below | 12.2 m³ |
| 36 (40 beds) | The cloak stands on the ground beside its hold, as a house beside its crate | 9.7 m³ |
| 80 | The cloak stands on the hold | 9.7 m³ |
| 200 | The ship for 80, and two lower cloaks that step down beside it, joined by passages. The last one is turned toward the ramp, so that the three stand around a yard with a roof of cloth and a string of lamps | 9.7 m³ |

### Its windows

In the first form, 37 windows of one size stood in level rows, and from 300 m away the ship was a block of flats. So a cabin now has one or two windows, in two sizes, and some have a curtain or a lid. The cloth is cut along straps that run up to the masthead, so windows stand low where the cloak sweeps out and high beside the mast. Every deck has a wide gap where only bunks are. From afar, a cabin is one point of light. The common room and the hold stay the largest and brightest lights.

### What the ground remembers

Four engines blew at the ground for a few seconds: each left a shallow bowl of 17 cm, a rim on the side where the dust could fly away, and soot (sizes invented). Wind fills them at a quarter of its usual pace, because the ship shelters them. A way from the stair and one from the ramp are trodden from the first day on, and fade out where everybody goes another way.

### Why it comes in pieces

An object of the page has at most eight lamps, and a window goes dark when its lamp does. So hull, cabins, and load are objects of their own that stand on each other. Lamp `i` of a piece with cabins is cabin `i`. The load goes from full to empty in six steps without anything else being drawn anew. Two pieces with cabins serve every ship from 36 on. A third one, with the same cut but other windows, stands on the middle cloak of the ship for 200, so that its towers are no copies.

`plan.ts` holds all sizes and imports nothing, so the page reads the same numbers as the design.

### What a second pair of eyes found

An art director drew the first form in 39 pictures from the page. The design was to stay, and twelve things were to be repaired before anybody sees it. The six that weighed most:

- At 60 pixels it was the block of flats for which the crates had been turned down.
- Behind the large window stood a blank wall, and its flower pots hung in the air.
- Soil lay on its cloth 10 and 15 m above the ground, because each piece counted its height from its own foot.
- Feet, ramp, and screws were one flat orange, brighter than the ground.
- It had 64 beds for 80 people, and no way up from the lock.
- From the middle distance its cloth looked crumpled, and its ropes fell apart into dots.

All of them are repaired. Soft dark smudges beside some frames are left, and the ramp still turns orange in a town that nobody has lived in for years.

## Consequences

- At its finest, a ship for 80 has 149,000 triangles, as many as four houses and twice what was planned. From afar it falls to 1,200. `node tools/objects/make.ts` prints the numbers.
- A ship needs one height for all its pieces: that of the ground below its middle, or its cloth comes apart on a slope.
- The cloth of each piece is made in two versions, new and worn. Between them, a ship gets old piece by piece, from below.
- A piece that stands on another one needs its height above the ground in `up`, or soil climbs up its cloth in the air.
