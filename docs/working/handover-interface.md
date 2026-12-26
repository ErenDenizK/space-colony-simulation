# Handover: interface

Branch `claude/interface`. The old interface, the sheet, is the default. Others open with a name in the address. `?ui=edges` is the one that is being finished: tiny pieces of frosted glass at the edges of the living picture. `?ui=bare` has almost nothing on it and serves the studio. The first attempt, `?ui=lights`, was refused by the owner as a page over a picture and is deleted.

## How to open it

Run `npm run dev` and open `/?ui=edges`. `/?ui=edges&planet=mars&seed=3&settle&still=25` lands on the hill above a town of 220 people, in year 25, where time stands still until somebody presses play. `?ui=island` and `?ui=near` are the other two layouts. Without `ui`, the old page opens.

**What the owner should try first:** the row of small planets before the landing; "Settle here"; a click on a house, and then on a name in its card; the line of the years, with the mouse resting on it; "Step in", then "Quake" or "Tear open", and "If you had not" to see both lives; the key with three bars, where everything is measured; C for the film.

Read [interface.md](../interface.md) first. It has the owner's words and the rules: the operating system of the simulation, in small pieces of frosted glass.

## Done

- **The logic is shared.** `visit.ts` holds one visit and knows no element of the page. `sheet.ts` is the old face. Three moments of the old page are the same to the last pixel before and after the split.
- **Stepping in.** `visit.stepIn` lives a colony again from a day on with one thing changed, and that becomes its life. It can be seen beside the life without it, and be taken back. The address holds what was done (`did=`). Tried in the browser on Mars with two deeds in a row. The log before the day stays the same, and the link brings back the same people.
- **Towns keep their places** when somebody steps in, because the new faces build them with `view.grow`. With `view.setRun`, a greenhouse jumped 60 meters.
- **Three layouts of the same material,** so that the owner can compare. `?ui=edges`: small pieces at the edges. `?ui=island`: one row in the middle that turns into whatever is asked for. `?ui=near`: a corner that says what is, and a ring at the hand that holds what can be done. Three judges who knew nothing compared them. Two put the island first, and the one who judged with the owner's words put the edges first, because what opens there never covers the town. All three saw the edges with gray stand-ins for the planets. `island/` and `near/` are frozen, with panes of their own, and go when the owner has chosen.
- **What a visitor can do comes from the core.** `play/tools.ts` gives each command of `commandsAt` a short name, a sign, and a sentence, and `play/commands.ts` puts them on the card of a thing. What kills has to be held. Burning the stores, sending half of the people home, and keeping all ships stay questions of "What if", because its people decide about them.
- **What every playable face shares:** `play/`, `frost/`, and `studio/`, as listed in [interface.md](../interface.md).
- **The five pieces of `?ui=edges`,** each built by one helper, doubted by fresh eyes that saw only pictures, and mended: the readings, the time, what appears beside a thing, the worlds and the story, and the eye with the motion of all glass. [interface.md](../interface.md) says why each of them is there, and decisions 0044 to 0047 give the reasons.

## Not there yet in `?ui=edges`

- **Three things that the old page can do:** choose the hour of the day or the day in the sky, go to an eclipse, and copy the link to a colony. The address in the browser is right all the time, so it can be copied by hand.
- **The shared colony** was not opened in any of the new layouts.
- **On a phone** nothing ends the page, but before a landing the row of worlds and the column of distances touch, and a card can lie over an open window.

## Known faults

- After a deed, "If you had not" and "Take it back" stand beside the tools for three years. At the highest speed, that is about two seconds. "Take it back" stays under "Step in".
- Escape does not leave two futures. Their two keys do.
- The news says that 77 people die, and the readings count 75 dead in a year, 59 of them from lack of air. Both are true for their own span, and nobody can tell.
- Warnings about a world speak of kelvin beside a page that says °C. The words stand in `src/core/planet/check.ts`.
- The words of the record write 1235, and the readings 1,235.

## Not tested

A real graphics card, pictures a second, what the blur costs, Safari, Firefox, a screen reader, and touch on a real phone. Films of the studio show the real interface over a photograph, so the land in them does not move.

## Next

1. The owner opens the three layouts and chooses. Then the other two go, with `compared/`.
2. Measure on a real graphics card: pictures a second with and without `?glass=off`.
3. The three things of the old page above.
4. `heat:iron` and `heat:loss`, two more looks of the eye for warmth, have no key yet.

## Lines in files of others

- `src/view/view.ts`: `thingsOf`, one method that returns `answering()` of a future. The new faces need it to stay beside a thing. `sideOf` says which side of a planet the picture shows, for the small planet.
- `src/view/shown.ts`, `src/view/asking.ts`, and `src/view/camera/camera.ts`: the same answers found faster. In a town of 5,500 things, one look at what lies under the mouse took 5.8 ms and now takes 0.7. `isTakenApart` in `shown.ts` may be asked about a structure that this future never builds.

## Surprises

- **A strip that glows is still a chart.** Four ideas were tried, and only the one with exactly one light for each person said something. The owner then refused the page around it, not the lights.
- **Nobody had asked whether it was a page or a game.** Two rounds of polish went into a layout that kept the skeleton of the old one. A list of functions that must not get lost had quietly become the plan of the layout.
- **Worktrees for helpers are cut from `main`,** which is almost empty here. Every helper has to move to `claude/interface` first.
- `docs/architecture.md` says that `awaited` stands in `main.ts`. It stands in `visit.ts` now. The page belongs to the lead.

## What the core could keep

For better readings, in the order of their worth. Each would be a field of `Sample`, or a mark on an event instead of a sentence to match:

1. A count on the day of the landing. 2. Slow drift of the climate, and the light on the panels. 3. Power by source, and what the batteries hold. 4. Workshops staffed, and work done by trade. 5. Nitrogen, scrap, building material, and reactor kits. 6. Harvest, water won, oxygen and parts made. 7. How many are ill, mean health, mean dose. 8. Lift divided by weight on platforms. 9. Rationing and other silent states, and when they end. 10. Ambition and caution of each council. 11. Marks for the vote to go home, for the end of the ships, and for the last fuel. 12. How many machines a flare burned out, and how strong a quake was.

## What a visitor can do today

Nothing on this list may get lost. It was read from the code of the old page and tried in the browser where marked with *.

**Choose a world**
- Pick one of seven worlds*, or imagine a new one. Open the shared colony, once there is one.
- Read what the world is like in a sentence*, and up to eleven facts that follow from its values*, with warnings where it is unlikely or impossible.
- Change 27 values and the mix of five gases. Each has a unit, an effect in words, a source or "Your value", and says when it changes nothing just now.
- Change the crew, cargo, caution, ambition, training, and luck.
- Settle*. Where nobody could live, the button says so.
- After a change: see the old line of years dashed, settle again, or undo.

**Watch**
- The opening: down to one window, back to the hill, and then the years*.
- Years pass at the pace of the story*. Pause, go on, begin again, and drag along the line of years. Marks on the line name what happened there.
- Read the told moments, newest first*, with their reasons. Click one to go there.
- Read everything that happened, by year and month, with reasons that lead to earlier events.
- At the end: why it ended, step by step back to the beginning; what could end it; how the colony before the change ended; and a link to copy.
- Numbers of the town on this day, and at the end how many came, were born, left, and died, and of what.
- A line about the youngest of the first ship, who grows old with the visitor*.

**Move**
- Go down to a window and back to space, by button*, wheel, or finger. Another window. Out into the system, with orbits, names, and sentences. A ship on its way says when it lands.
- Choose the hour of the day*, or the day in the sky where the star never moves. Go to the hour at which a giant covers the sun.
- Fold the sheet away. One action and one line stay.

**Ask**
- Point at a person, a stone, or a building, and get one to three sentences. Follow whoever is meant.
- Follow one life from the first day to the last, at its window. Three lives are offered at the end.
- Ask "What if" about a day, or about a told moment. See both futures in one picture with a border that can be moved, both lines of years, both numbers, the comparison in words, and twenty other lucks as dots.
- Try other luck.

**Around it**
- The address holds planet, seed, changes, question, and life. Old links say that their rules are old. `still`, `hour`, `settle`, and `quality` serve tools.
- The shared colony: what happened since the last visit, today, the past, no questions.
- Keyboard: every control, and the arrow keys on the line of years and on the border. Less motion on request. A phone upright and any low window have a layout of their own.
- Failures say what to do next.
