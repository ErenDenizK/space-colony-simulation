# The night audit, 2 January 2027

A hunt for real faults in the whole code, before the first build that Eren enters on a MacBook Pro and an iPad Pro.

**The goal, written down before the hunt:** every confirmed fault that could stop, freeze, lose, or falsify something for a visitor is repaired with a test that failed before, or stands on [the board](board.md) with a reproduction.

**What would end the work early:** two rounds of finders that bring nothing new, or 03:30 UTC.

**How it is done:** finders look side by side, each at one part or from one angle. Somebody else tries to refute each finding, and only what was made to happen counts as confirmed. Style, taste, and rewrites are out.

## What came of it

Three rounds with 18 angles. Each finding went to somebody else, who tried to refute it. Two rounds without anything new were **not** reached: the third one still found faults, and some finders had not ended when the night was over.

**Repaired, worst first.** Each has a test that failed before.

| What a visitor would have met | Where |
|---|---|
| The picture stands still after "Live on with this" in a paused late year, until the years pass or the page is loaded anew. Every picture threw before it was drawn | `src/view/shown.ts` |
| On a tablet, a thumb that scrolls the list of values of the world changes one of them: the town is gone, and another planet is built | `src/app/edges/dial.ts` |
| A file that did not load once, as on a train, leaves the page waiting forever for the next world or luck | `src/app/jobs.ts` |
| A colony of one's own that has ended cannot be opened any more after the next change of the rules | `src/core/own.ts` |
| A page that Safari has thrown away begins at the year of the start page, or at the first day of the life that somebody followed, and the noted place is lost | `src/app/place.ts`, `src/app/visit.ts` |
| Closing a card throws whoever watches the past of their own colony back to today | `src/app/play/play.ts` |
| "What if" about a day before one's own deed says that something saves the town, and right below that nothing does | `src/app/visit.ts`, `src/app/worker.ts` |
| A new colony gets a ship that nobody sent, and a stranger to follow, both from the address of another one | `src/app/visit.ts` |
| A third click on a dial leaves a value that the picture does not have, and the land never comes | `src/app/edges/dial.ts` |
| After a page has slept for a while, nothing waits for the card any more, and the next world stops the page | `src/view/programs.ts` |
| The arrows cannot pass a told moment on the line of years of the plain sheet | `src/app/timeline.ts` |
| More than a hundred addresses in ten seconds break off whatever is pressed next in Safari | `src/app/place.ts` |
| In the address of a named year, two futures or a followed life stand still. Years that were paused on the way down begin again. The years of a colony that ended long ago never stop | `src/app/visit.ts` |
| Space on a name starts the years. Home, End, and a screen reader move the line and not the years | `src/app/edges/face.ts`, `src/app/edges/years.ts` |
| A land or twenty other lucks that will never come are told as if they were on their way | `src/app/edges/face.ts`, `src/app/whatif.ts` |
| A window dragged to a screen of another density keeps a soft or a needlessly large picture | `src/app/visit.ts` |
| A former leader "leads the council now", the dead behind a wall read like one name, the year of the peak is one too late, "1 people", and ships can be lost after they have ended | `src/app`, `src/core/colony` |

**Left on [the board](board.md):** Safari deletes one's own colony without a word, three sentences of the rules that count one as several, and the first checkpoint of the shared colony.

**Refuted:** a pinch on the pad of a Mac in Safari (repaired too early, and taken back), and a vault that loses colonies (it does not, but no test would have noticed, and now one does).

**Found sound:** a lost graphics context came back in three of three tries, ten worlds in one visit left no textures or buffers behind, 43,723 questions and deeds came back from an address unchanged, and no extreme value gave a wrong number or an error.

**Not checked by somebody else, because the night was over:** the finger that scrolls, the year of a followed life, the arrows, Space, Home and End, the old deeds where nobody has landed, and the two things that never come. Their finders made each of them happen, each has a test that failed before, and the finger and the land of one's own colony were tried again in the built page. Nobody has judged the last repairs.

**Begun and not ended:** the features that were merged this night (the last lamp, the whole system, rivers from space, the founding by hand, hours, looks), a second look at all faces by touch and keyboard, and a visitor who does everything in odd orders.

**Nobody looked at:** a real Safari, iPad, or Mac, with its card, memory, and sleep. Firefox, apart from the check that all engines live the same colony and accept the programs. Sound, which no page plays yet. Most view tests, of which nobody knows whether they would notice a fault. `?ui=window` and `?ui=bare`.
