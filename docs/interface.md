# Interface

The rules of the new face of the page. It replaces the first attempt, `?ui=lights`, which was a page over a picture and stays only for comparison. [Decision 0041](decisions/0041-two-faces.md) explains how several faces share one visit.

## What the owner wants

His words, translated. The Turkish stands behind those that must not get lost.

- "This interface should bring out this beauty, not smother it. So it should be small, and as minimal and plain as possible." ("arayüz bu görselliği öne çıkarmalı, bunu bastırmamalı")
- A simulation game: "An interface like a game's, that one can control." "In one place I have my tools, in one place I have my controls." "Depending on where you click, something opens." "Freer, more dynamic, but still modern."
- "More like frosted glass than glass." ("camdan daha çok hani buzlu cam gibi") "It should be able to show, to a degree, what is behind it." But: "I don't want to put glass everywhere."
- "All clicks should come with wonderful transitions." ("tüm tıklayışlar harika animasyon geçişleriyle olmalı")
- The bar: "something that feels as cared for as the simulation itself". Nothing that looks like a usual piece of CSS.
- The interface does not change with the planet, because there are endless planets.

The measure: somebody who knows nothing sees one still picture and thinks that they can play this, not watch it.

## Rules

1. **The world owns the screen.** Visitors reach into it. What a thing is, and what can be done to it, opens beside the thing and stays with it while the eye moves.
2. **Every piece has to earn its place.** Ask of each: must it be there all the time? If not, it comes when it is called and goes when it is done. Untouched, the interface nearly disappears. No piece ever covers the whole width or the whole height.
3. **Little to read, much to do.** A name, one sentence, a few actions. More only on request. The story comes as news in a corner and never covers the land.
4. **One material.** Small pieces of frosted glass (`frost/glass.css`), the same on every planet. Glass is for what can be touched. Words that only tell something may stand without it.
5. **One color.** `--lit` belongs to what is chosen and to the tool in the hand. Everything else is white, in three strengths.
6. **Everything is born where it was called.** A pane grows out of the key or the thing that opened it, and goes back into it (`frost/pane.ts`).
7. **Motion can be interrupted.** All of it runs on springs (`frost/spring.ts`), so a second click bends the first one. Opening takes about 0.4 seconds, closing 0.3, and an answer to a finger 0.2. No animation has to end before somebody may go on.
8. **Nothing moves by itself** except what stands for time while time passes.
9. **A held tool shows** in the key that is lit, in the pointer, and on everything that it can be used on. Escape, or a click on the same key, puts it back.
10. **Everything works while the years stand still.** Looking at a thing stops them, and letting go lets them pass on.
11. **It costs next to nothing.** The aim is 60 pictures a second on an ordinary laptop. Glass stays small in area, and nothing is computed while nothing changes. `?glass=off` draws the same pieces without looking through them, to measure the difference.

## Keys

Space pauses. 1, 2, and 3 set the speed. H goes home. Escape lets go. Each key of the page shows its letter when the pointer rests on it.

## What every playable face shares

| File | What it does |
|---|---|
| `play/play-face.ts` | Turns the calls of a visit into `update` (something to read or do has changed) and `place` (once for every picture). Holds ready parts: the story, the values of the world, the crew |
| `play/play.ts` | The chosen thing, the tool in the hand, the way of seeing, and where all of them are on the screen |
| `play/things.ts` | What there is to say about a thing |
| `play/tools.ts` | Ways of seeing, and ways of stepping in |
| `play/eye.ts` | Where the eye is and can go: window, town, planet, system |
| `frost/` | The material, the springs, the panes, the signs |
| `studio/` | Takes pictures and films of the running page |

Elements that open something carry `data-open` (`eyes`, `hands`, `compare`, `story`, `world`), and tools carry `data-tool`, so that the studio can use every face.
