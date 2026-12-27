# 0069: A step that nobody sees

- **Status:** proposed, measured without a picture. Eren judges it in the small window.
- **Date:** 2026-12-26, changed on 2026-12-27 after two reviews
- **Belongs to:** scene 1 in [the five scenes](../scenes.md)

## Context

A colony that lives by the calendar takes a step every few hours, and the page gets a later state (decision 0063). The small window stays open for a whole day (decision 0064), so somebody looks at many of these steps. At every one, the picture threw away all that it knew. Everybody outside was gone in one picture and others stood elsewhere, 61 of 61 people over six steps. Lamps, doors, and rotors jumped. A new building stood there whole. A step also took five to eight seconds of work, during which the picture stood still.

Three more faults broke the same promise between two steps. Strangers walked through each other for up to 39 seconds, because everybody keeps to the same line. Groups came to one point at a door. And people vanished behind a door that was still open, or a door snapped shut because a walk was dropped.

## Decision

**What goes on and what is read are two things.**

- `ShownColony` lives as long as the picture of its colony. It holds all that somebody could see going on: walks, doors, how far a thing has risen, how bright a lamp is, who sits on the bench, who is followed.
- `Reading` (`src/view/reading.ts`) holds all that follows from one state: where things stand, records, errands. A step replaces it as a whole.

A field that somebody adds to `ShownColony` is remembered without another line of code. A field in `Reading` cannot be out of date. The other way would have been to go on making a new `ShownColony` and to copy a list of fields into it. A list is what somebody forgets, and the old `succeed` was such a list, with two entries.

**Things have names.** A town that grows is laid out anew, and rows change. Whatever is remembered about a thing goes by its name (`names.ts`): its kind, the structure that it belongs to, or else the spot where it lies. A building site and the building that comes of it must have one name. So both have to carry the number of the structure, and neither may say that it began on another day (`from`), because that is part of the name.

**Streets stay where feet have worn them** (`kept-ways.ts`). The plan looks for the best streets of a whole town, so one new house changed a little of each. When a school came, 838 of 6,199 meters of streets lay elsewhere in the next picture. A later layout now keeps the streets of the one before. They only bend around what stands on them now (`Plot.passedBy`), and whoever is new goes to the nearest of them. The same school moves 72 meters, all right beside it.

**A street bends within a minute** (`streets.ts`). Feet wear the new piece into the ground while dust covers the old one and the prints on it. Each piece of ground goes evenly from as worn as it was to as worn as it will be, in 20 small steps. The number of people would be the wrong thing to change evenly, because the first few wear bare ground far more than the hundredth. Only the ground around a piece that changes is drawn anew. No stone appears where a street has been, for as long as the page is open. While years fly, and in a new picture, all of it is there at once.

**Whoever is on the way walks around what is new.** The line that somebody walks on was laid when they set out, and a step may put a building on it. The rest of the line then bends around the place, from where they are just now (`Traffic.goAround`). A rover changes over to its new track where both tracks are the same, so nobody sees it turn off. Without this, somebody walks through the scaffold of a new house.

**A building site goes on through a step** (`Sites`). Its scaffold keeps its place and its shape, although the town around it is another one and its row has changed.

**What is new begins at nothing** and takes the time that it takes in the film. What is in the way of a new house, such as a rock, sinks away under its old name. A part that takes the place of another one is there at once, or a gap would show.

**Nobody notices a long sleep either.** A page that slept for hours takes all steps at once. Buildings that came meanwhile rise in front of whoever comes back, because whatever lies within one step of the calendar counts as the same moment. The sun does not run after the hours. People are placed anew only after more than a hundred days.

**The work comes in pieces.** The state is read before it is shown, with room for some pictures after each piece (`ColonyView.prepare`). As long as nobody builds, the town keeps its layout, and hardly any work is left.

**People make room** (`crowd.ts`). Whoever comes toward somebody goes to the right, as both do. Whoever catches up waits behind. Where two ways cross, the one who comes from the right goes first. Nobody moves aside faster than they walk, so nobody glides. After seven seconds of waiting, people go on in any case. All of this needs the last picture, so it only happens where pictures follow each other within half a second. After a jump, people are on their lines.

**A door is for one person at a time** (`doors.ts`). A lock holds one suit. Those who go together go in one after the other, and those who are out wait for the rest. Nobody comes out while others go in. A walk ends only once its door is shut. Behind doors that swing inward, people stand where the leaf does not reach.

**Whoever has to wait gets in line** (`doorways.ts`). At first, everybody who came to a busy door waited at the same point. On a morning on Mars, up to 12 people stood in one heap there, two of them for almost six minutes. Now each has a place of their own, one behind the other, in the order in which they came. One group after the other comes out. And nobody sets out for a door where they would have to wait for long.

**The eye rises slowly.** It stands on the heap of soil, and a new building brings soil. The whole picture hopped by up to 16 cm within half a second. While the years stand still, a little soil now takes about ten seconds.

**A rover drives a loop at both ends of its track** (`rovers.ts`) and never turns on the spot. In the town it turns before the square, where people meet around the mast, and it follows whoever walks ahead of it at their pace.

## Consequences

- `test/view/calendar.test.ts` lives through ten steps and compares every number that the picture is told, by name, from one picture to the next, and also the streets and the eye. It fails for whatever jumps. Another test plants 14 faults and expects that each is noticed, because the first version of this guard still passed when everybody turned around at once. If the picture begins to tell its town something new, the test says that it does not know it yet.
- `WEARS` in `reading.ts` lists the fields of a structure that no layout asks for. A new field that changes at every step and is missing there makes each step slow, but never wrong.
- A step in which nobody builds costs 5 to 30 ms. One in which something was built still has two pieces that take 60 to 440 ms of processor time each: `planSettlement` and `waysOf`. The picture stands still for that long, twice, some pictures apart. To get below 50 ms, they would have to learn to stop halfway, or work beside the page.
- Building sites will soon be part of the state from the day on which work begins. The key of a layout then has to hold the kind and the place of each site, but not how far the work is. Otherwise, every step lays the town out anew.
- Streets that were kept for years are not the ones that a fresh plan would choose. After 1,000 days, the trial town has 247 of them instead of 225. A page that is loaded again plans them anew, so they can lie a little differently there.
- A group needs up to half a minute at a door with a lock. That is true to a lock, and it makes streets a little emptier.
- In homes of rammed earth built by the colony (`strata-born`), the leaf fills the lock, and whoever stands there is still in its way. Only another model of the lock can change that.
- Traces of fire and cracks still appear at once at a step, as they do in the film. So does the tilt of a gravestone after a quake, by two degrees.
- The lookout of a town that grows is chosen for the whole heap that it will stand on, so that it stays where it is. On TRAPPIST-1e, this moved it once by 45 meters.

- On the narrow decks of a town at sea, those who go together still come closer than 0.3 m to each other at sharp corners, for a few seconds and 0.7% of the time.
- When the last people of a colony are gone, those who are outside finish their walks. That can take up to eight minutes.

## Rejected

- **Fading the old picture into the new one.** Two half people are worse than one jump, and it happens every 86 minutes.
- **Finding ways around people in the net of ways.** The faults were half a meter wide. A small step to the side is what people do.

## Watched on 27 December

The Mac filmed four steps in the small window, 12 pictures a second at 960 x 600 points, in the real page.

- **Nobody sees the step from the usual place.** The longest gap between two pictures around it was 120 and 192 ms, and 83 is normal. The eye rose 2.8 cm in 26 seconds from a free place, and not at all from the usual one.
- **Near the ground, one thing changed at once:** the street that bends, and with it the slabs of rock beside it, because slabs give way to streets. It is repaired since, see above. The tests know it now, and no film has shown the repair yet. Loose stones on the new piece still go in one picture.
- **Lines before doors look like people who wait.** In seven minutes each, three towns on Mars had 0, 3, and 1 waiting groups, with at most three people at a door for nine seconds. A long line has only been seen by the tests.
- **The light had jumped all along,** with or without a step. The star moved every 0.7 seconds, and the shade of the clouds lagged up to 27 meters. Both now follow every picture, for 0.7 ms.
