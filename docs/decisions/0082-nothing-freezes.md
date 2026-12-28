# 0082: Nothing freezes

- **Status:** proposed. Nothing of it is built yet, except the tool that measures
- **Date:** 2026-12-28
- **Belongs to:** all scenes. The plan is [builds that one can enter](../working/builds.md)

## Context

Eren begins to enter the simulation himself, on a MacBook Pro with M1 Pro and on an iPad Pro. He accepts a lower frame rate and, at times, a coarser picture. He does not accept that the page freezes, or a build with known problems. He is in no hurry.

`npm run flow` visits the built page as a person would. On the M1 Pro, with other work running beside it, the page stood still for 4.3 s after "Settle here" and for up to 0.8 s on the way to a window. In a town it drew about 6 pictures a second. A visit with nothing else running found the same order. The first live picture came after 6.9 s, and until then the page was black, without a word.

Most of these stops have one form: a small cause makes everything new, in one go, on the page. An arriving mesh lets all footprints be computed again. One new house sends all images of contacts to the card. A town is laid out for a hundred years in one step. That explains the stops, and not the slow pace of a town: there, the card needs 70 ms and more for a picture, most of it for pixels. Several parts already work in pieces, each with its own timer and its own budget, and none knows of the others.

## Decision

**A freeze is a fault, like a failing test.** `tools/flow/limits.json` gets limits for the longest gap, the answer to a click, the first picture, and memory. A build that breaks one does not go out, and the visitor keeps the last good one. The first limit for any gap is 250 ms, and the goal is 100 ms on the Mac.

**Costly work goes through one place.** Whatever can take longer than 4 ms on the page becomes work with a rank: now, soon, or idle. Each picture has a budget for it, as a share of its time, pieces are short, and work that nobody needs any more is called off. This is the loop that already reads a growing colony in pieces, with ranks. `Programs` keeps its own for now, because it mostly waits for the card. What needs no object of the page goes to a worker.

**A small cause has a small effect.** Whoever marks something as stale says what and where. `forget()` for everything is only right when the card has lost everything.

**What will be needed is prepared while nothing else happens,** and the page never shows an empty screen: first a still picture of the same world with one true line, then the live one from the same eye.

**Quality gives way before the frame does.** First work that can wait, then how often things are renewed, then the size of the picture. The pace that follows the card came with the first build after all, because the cause of its dots was found ([decision 0036](0036-small-pictures-that-add-up.md)). It also chooses the size with which a town begins.

**A build has a name, a record of its numbers, and a way back.** Finished builds lie side by side on GitHub Pages, each in its own folder, and the start page leads to the current one. A new build is tried at its real address before the start page leads there. There is at most one a day, and none while Eren is inside.

**A first visit on a new card and a later one have limits of their own** (since 2026-12-28, the one time that a limit was raised). They are two different things. A card builds each program once, and that takes an M1 Pro about 25 s, whatever the page does. One number for both was either broken by every first visit or let every later one get slower without a word. So the walk has two kinds of visitor. The first live picture may take 35 s on a new card, with a count that moves at least every 3 s, and 9 s for whoever comes back. **Whatever happens in the live picture has the same limit for both: 250 ms.** Gaps behind the still picture are written down, and no longer count as gaps of the picture, because nothing moves there that could stand still. The limit for a sign of life covers them.

**What the browser draws for itself is prepared as well** (since 2026-12-28). On a Mac, Chrome draws glass, words, shadows, and masks with small programs of its own. It builds one for 0.05 to 0.2 s when a picture first needs it, and the land waits, because one process draws both. The browser keeps the programs, so a visitor meets each of them once. That was the stop at a random moment of a deed, at "Step in", and at the first eye. The opening now lets the glass do most of what it does once, below the still picture (`src/app/edges/rehearsal.ts`). A few programs are still missing there. On a first visit, stops of 0.2 to 0.3 s remain when the years begin after a landing and when a hundred years pass. Two attempts to rehearse those changed nothing, and were not kept. Whoever gives a pane another filter, mask, or shadow adds it there, and a test asks for it.

**The net may carry 35 MB for the whole walk,** because the walk now lands on three worlds, and nothing in it comes twice. A single landing keeps its 13 MB. From here on, limits only become stricter again.

## What else was considered

- **Repairing the worst stops one by one, without a rule.** It would make the first build good, and the next feature would bring them back.
- **Drawing in a worker,** so that the page always answers. The picture would still stand still, and all tools and clicks would have to cross over.
- **Worlds as finished files,** to save the building at the start. Maren takes 46.5 MB, 23.8 MB packed, which is slower than building it on many lines.
- **Only lowering the quality.** The longest stops come from the processor, and fewer pixels do not shorten them. A steady town needs both.
- **A private page on claude.ai.** It sits in a frame, passes no query, and takes at most 256 files in a call. Eren prefers GitHub Pages. The page is then public, which does not matter to him at this stage, and nobody is told about it.

## Consequences

- New features carry a cost: whoever adds one writes its long work as a generator and walks through the build before it is merged.
- Things may appear a little later than today, in order of nearness, and coarse before fine.
- The workshop on the Mac has to stop while Eren is inside, because it is the same machine.
- The branch `pages` holds only finished files and is replaced each time. It is about 120 MB, and whoever fetches all branches gets it too.

## What is not known

- Which programs a browser builds for the glass was read from traces of Chrome on an M1 Pro. Safari and the iPad draw in another way, and nobody has looked there.
- Nothing was measured on Safari or on an iPad. How much memory a page may take there is not published, so the limits for the iPad are chosen, not found. No walk on the Mac can show whether Safari closes the page.
- The estimate for the memory of the card is about 800 MB with a town, while the Mac reports 282 MB for that process. The estimate only serves to compare builds.
- Whether the first repairs bring a town to ten pictures a second is a guess until the walk after them. The card alone allows 10 to 14 at today's size.
- What GitHub Pages allows (a site of 1 GB, files kept by browsers for ten minutes) is from memory and has to be checked before the first build.
