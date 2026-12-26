# Handover: interface

Branch `claude/interface`. The old interface, the sheet, is the default. Others open with a name in the address: `?ui=lights` is the first attempt, which the owner refused as a page over a picture. It stays only for comparison. Nobody works on it.

Read [interface.md](../interface.md) first. It has the owner's words and the rules: the operating system of the simulation, in small pieces of frosted glass.

## Done

- **The logic is shared.** `visit.ts` holds one visit and knows no element of the page. `sheet.ts` is the old face. Three moments of the old page are the same to the last pixel before and after the split.
- **Stepping in.** `visit.stepIn` lives a colony again from a day on with one thing changed, and that becomes its life. It can be seen beside the life without it, and be taken back. The address holds what was done (`did=`). Tried in the browser on Mars with two deeds in a row. The log before the day stays the same, and the link brings back the same people.
- **Towns keep their places** when somebody steps in, because the new faces build them with `view.grow`. With `view.setRun`, a greenhouse jumped 60 meters.
- **What every playable face shares:** `play/`, `frost/`, and `studio/`, as listed in [interface.md](../interface.md).

## Half done, each on a local branch in `.claude/worktrees/`

- Three layouts from the same material: `?ui=edges`, `?ui=island`, `?ui=near`. Judges who know nothing compare them. The best one becomes the base, and the other two stay for the owner to compare.
- The tiny planet (`frost/globe.ts`) and the readings (`play/measures.ts`), which exist as first versions.
- The engine of the strip of lights, for the time control and the film mode.

## Next

1. Choose the base, take over the best parts of the others, and finish piece by piece.
2. The free camera, once `src/view/camera/` is there. `play/eye.ts` stands in for it.
3. `break-machine` with a target and `start-storm`, once the core has words for them in `questions.ts`. Both tools appear by themselves then.

## Lines in files of others

- `src/view/view.ts`: `thingsOf`, one method that returns `answering()` of a future. The new faces need it to stay beside a thing.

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
