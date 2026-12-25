# Handover: interface

Branch `claude/interface`. The old interface is the default. The new one opens with `?ui=lights`.

## Done

- **The logic is shared.** `visit.ts` holds one visit: what is shown, on which day, from where, and what can be done next. It knows no element of the page. A `Face` (`face.ts`) shows it. `sheet.ts` is the old face, `hands.ts` reads wheel, mouse, and finger for both. Three moments of the old page (planet, descent, year 8) are the same to the last pixel before and after the split.

## Half done

- The new face: see "Next".

## Next

1. The strip of lights and the language around it.
2. The main screen of the new face, then the first minute, the comparison, the settings, the way through a life, and the cinematic mode.

## Surprises

- `docs/architecture.md` says that `awaited` stands in `main.ts`. It stands in `visit.ts` now. The page belongs to the lead, so the line is still to be changed.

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
