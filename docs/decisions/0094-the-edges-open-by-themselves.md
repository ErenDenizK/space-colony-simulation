# 0094: The edges open by themselves, and the old page stays beside them

- **Status:** built. The owner has not seen it yet. The last commit of `claude/night-page` makes the switch and nothing else, so it can be left out
- **Date:** 2027-01-02
- **Follows:** [0047](0047-the-edges-carry-the-interface.md), which chose the edges

## Context

The bare address opened the old page, because the edges could not do all that it can. The [list of what may not get lost](../working/handover-interface.md#what-a-visitor-can-do-today) was compared with the edges in the code and in a browser. Eleven things were missing or had no way to them: finding by letters, the hour, the day in the sky, the eclipse, a link at any time, the words about the person one got to know, how the colony before a change went, the numbers of a whole colony, the sentence about whoever lives at a window, the way into the shared colony, and the way out of it.

## Decision

- **Finding stands beside the story,** in the same glass ([0046](0046-one-glass-for-the-note-and-the-story.md)), because both lead into the record. Before a letter is written, it names three people whom one could look for. Nobody has to know a name first. Whatever is chosen is in the picture at once, and the search is gone.
- **The hour is a way of seeing.** It changes the light and nobody's life, so it stands under "See". It is a strip from midnight to midnight that is as bright as the sky is then, worked out from the same direction of the star as the picture. Before a landing there is no "See", so the strip stands under the small planet in the panel of the world, and that planet turns with it.
- **An eclipse is a gap in that strip,** with a key under it that says its hour and lets one watch it come.
- **The line about the person one got to know** stands under the last moment while the years stand still. Nothing has to be read while they pass.
- **The end of the colony before a change is a taller and fainter mark on the years.** The old page drew its whole curve, and the edges have no curve ([0045](0045-one-line-from-the-row-to-the-film.md)). A living one has no mark, because the story says how it went. Until somebody settles again, its outcome stands in place of the invitation.
- **How many came, were born, and died** stands below the story once all of it is over.
- **The link stands at the foot of the world and below the story,** because the world with its luck and its changes is what the address holds. A colony of one's own has none: it lives in one browser, and the link would lead nobody to it.
- **The old page opens with `?ui=old`** until the owner has used the new one. `?ui=edges` goes on working, so no link breaks.

- **Fingers get a layout of their own, and a mouse keeps its own.** On a phone the worlds stand in a row over the keys, and one thing that a key has called closes the one before it. A finger that rests on a world hears its name, as a mouse does.

## Consequences

- `node tools/same-page.ts` walks through both pages, by mouse, by fingers, and at the size of a phone, and fails when the new one lacks something.
- Whoever adds something to the old page has to add it to the walk as well. Better is to add nothing there.
- Once the old page goes, `sheet.ts`, `sheet.css`, `timeline.ts` from `Timeline` on, and the half of the walk that opens it go with it.

## Seen

![The search in the corner, the hour under "See", and Maren in the evening](../look/edges-search-and-hour.jpg)

![The same town on a phone](../look/edges-phone.jpg)

A guest who knew nothing of the project and saw only pictures solved seven tasks of seven, with one wrong place: they looked for the hour beside the years first. What they stumbled over is mended, but for three things that stay open: the news shows a moment of years ago as if it were now, the four distances have no words, and a question of "What if" shows its answer only once the years pass.
