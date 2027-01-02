# Interface

The rules of the new face of the page. It replaces a first attempt, `?ui=lights`, which was a page over a picture. The owner refused it, and it is deleted. [Decision 0041](decisions/0041-two-faces.md) explains how several faces share one visit.

## What the owner wants

His words, translated. The Turkish stands behind those that must not get lost.

- "This interface should bring out this beauty, not smother it. So it should be small, and as minimal and plain as possible." ("arayüz bu görselliği öne çıkarmalı, bunu bastırmamalı")
- A simulation game: "An interface like a game's, that one can control." "In one place I have my tools, in one place I have my controls." "Depending on where you click, something opens." "Freer, more dynamic, but still modern."
- "More like frosted glass than glass." ("camdan daha çok hani buzlu cam gibi") "It should be able to show, to a degree, what is behind it." But: "I don't want to put glass everywhere."
- "All clicks should come with wonderful transitions." ("tüm tıklayışlar harika animasyon geçişleriyle olmalı")
- The bar: "something that feels as cared for as the simulation itself". Nothing that looks like a usual piece of CSS.
- "Because we design it for the computer, there is no need for very large keys. Let it be small, minimal, plain. It should neither tire the eye nor occupy the screen." ("Ne göz yorsun, ne işgal etsin.") The computer comes first. The phone waits, and nothing may break there.
- Transitions "spotless, flowing like oil, and fun to use" ("tertemiz, yağ gibi aksın, kullanması eğlenceli olsun").
- Two modes will come. This one is for an observer: watch, step in, try, and see what came of it. A mode with goals follows later. Nothing is built for it now, and nothing may stand in its way.
- The interface does not change with the planet, because there are endless planets.

## The idea

**The operating system of the simulation that runs behind it.** His words: "This interface could work not like the menu of a game but like an operating system. There is a simulation running behind it, and this is its operating system." As charge, sound, and the clock stand in the corner of a computer, "the weather, the last data of the wind, all the data, metrics, and parameters of the simulation" have a place. "Everything can be measured." And: "Think of each component: why is it there, what is it for. Raise the minimalism, and join parts where that is needed."

Everything can be measured, and the screen stays plain. Depth joins the two:

1. **At a glance:** a few small readings that stand there all the time. Which ones is decided by the world and the moment, because a place without air has no wind, and food comes to the front when it runs low. Their place and form never change.
2. **On a touch:** the past of one reading as a small line, and why it is so. Whoever points at a year reads its number, and a click goes there.
3. **On request:** one place where everything is measured, and nothing is missing. It asks four questions: how do they fare, what keeps them alive, what works, and what is it like out there. [Decision 0044](decisions/0044-an-instrument-with-four-questions.md) has the reasons.

What is taken from an operating system is its logic: a state that is always there, windows that are called and can be moved, a look at what is running, news. Its look is not taken. Nothing may imitate a desktop. Every number comes from the simulation, with its unit and its time (`play/measures.ts`).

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
10. **Everything works while the years stand still.** Looking at a thing stops them, and letting go lets them pass on. After a deed they pass by themselves, so that it can be seen what comes of it.
11. **It costs next to nothing.** The aim is 60 pictures a second on an ordinary laptop. Glass stays small in area, and nothing is computed while nothing changes. `?glass=off` draws the same pieces without looking through them, to measure the difference.

## What moves how fast, and why

| What | Seconds | Why |
|---|---|---|
| Glass that opens or grows, in height (`OPENING`) | 0.42 | It passes its goal by a breath, so that it feels alive |
| The same in width (`WIDENING`) | 0.24 | Glass is wide before it is high, so each line comes up whole, one after another |
| Glass that closes or draws back (`CLOSING`) | 0.28 | It has nothing more to show, so it goes straight and does not linger |
| Words in glass that opens or closes (`frost/words.ts`) | No time of their own | They stand still where they are read, and the edge of the glass passes over them. A short word waits until it is covered whole. A sentence dissolves toward the edge. So no pane is blank, and no letter is cut |
| Words that replace others | 0.24 | The old ones go in 0.16, so the glass is never empty between them, and two texts are never read at once |
| A pane that another one replaces (`yield`) | 0.1 | Two sheets of glass over the same land look like a stain |
| A key under a finger (`TOUCH`) | 0.18 | It answers before the finger has left |
| The light behind the four distances | 0.3 ahead, 0.46 behind | It stretches to where the eye goes, at once and not only when the eye is there. It never rests between two |
| The eye that turns to the north | 0.9 | The land turns with it, and nobody should feel dizzy |

Glass and words stand on whole pixels in every picture, so nothing trembles while something beside it grows. With less motion (`prefers-reduced-motion`), everything is in its place at once and only fades.

## What it costs

Measured in Chromium without a graphics card on a busy machine of 4 cores, so an ordinary laptop needs less. Script is what the face itself takes, without the world behind it.

| While | Script and style for a picture |
|---|---|
| Nothing happens | Nothing: no style is written, and nothing is laid out |
| Years pass in a large town, from its 63rd year to its 88th | 0.2 to 0.9 ms on average. Every sixth picture writes the new day and takes 1 to 3 ms |
| All readings stand open while years pass | 1.6 to 4 ms on average, with peaks over 10 ms. This is still too much |
| The eye turns beside an open card | 0.7 to 1 ms |
| A pane opens | 0.4 to 0.5 ms on average. The click itself takes 1 to 8 ms, because it writes the words and finds out where each of them is |
| The mouse moves over 5,500 things of a town | 0.7 ms for each look at what lies under it, and there are about 23 of them in a second. It was 5.8 ms |

The glass blurs 3% of a window of 1280 by 800 at rest, and 25% with everything open. A closed pane blurs nothing and has no layer of its own. What the blur costs on a real card is not known.

Whoever writes a piece keeps to this: read sizes first and write styles last, write only what differs, and never ask for something large while years pass that is only needed after a click.

## When a piece is done

A piece is done only when all three are true: somebody who knows nothing can say what it is; the land behind it is as beautiful with it as without it; and its opening, its rest, and its closing were looked at one by one, frame by frame. A few pieces, all of them finished, are better than many that are half done.

Each piece has one line here that says why it is there, what would be lost without it, and with which other it could be joined. A piece with a weak answer goes.

## The pieces at the edges

The edges are the page that everybody gets, and `?ui=old` opens the one before it. Five small pieces stand there while somebody plays. They cover about 4% of a window of 1280 by 800, and what opens out of them stays at its edge and leaves the town free.

| Piece | Why it is there | Without it | Could be joined with |
|---|---|---|---|
| Upper left: the planet and the few readings that count now (`state.ts`, `glance.ts`) | One look says how they fare | Every disaster comes as a surprise | The news. But one is a state, and the other is an event |
| Upper right: what has just happened, the story, and the search (`news.ts`, `find.ts`) | It says why anybody should look now, and leads there. Once read, it goes back into its sign. After an end it names who was last and in which house, and walks back from there to where it could still have turned (`last-lamp.ts`, [0093](decisions/0093-the-last-lamp-and-the-way-back.md)). Whoever touches an event there or in the story sees the same town without it as a second line (`second-line.ts`) | The century passes without a plot | The years, which tell the same moment when somebody points at it |
| Lower left: play, speed, film, and the line of the years (`years.ts`, `strip.ts`, `film.ts`) | Time is the first thing that somebody wants to hold. Under a hand it unfolds into one light for each person | Nobody could go back to a moment | Nothing. It is the only piece that is needed at any distance |
| Lower middle: see, with the hour (`hour.ts`), step in, what if (`dock.ts`, `trays.ts`, `in-hand.ts`). Before the landing, the worlds stand here | All tools have one place, and what is in the hand stands beside them | A visitor could touch things, and not the whole colony | The card beside a thing has the same deeds. Without the tools, nobody would find those that belong to no thing |
| Lower right: four distances (`distance.ts`) | It says where the eye is and brings it home | Whoever is lost stays lost | The wheel does the same, but shows no way back |
| Beside a thing: its name, and then its card (`about.ts`, `card.ts`) | It is the reason to touch anything | The town is only a picture | Nothing |

The three tools carry their words until somebody has used them on this device. Three judges looked at the signs alone, and none of them guessed what the hand and the fork do.

### Under fingers

`room.ts` knows the sizes, and the styles that only count here stand at the end of `css/over.css`.

- A key is 44 pixels high. Where its glass is lower, the gap around it answers as well. Only the three speeds are narrower (36), and the lines of a list are 32 to 40 high.
- **A phone held upright** has two rows below: the worlds over the keys of the landing, and later the tools over the years. The distances stand over both, and the words of the tools make room for what is in the hand. The note under the state of the world folds into its sign while something is open below it.
- **A phone on its side** has no height. The distances lie in the lowest row, trays scroll, and only the last thing that a key has called is open.
- A finger that rests on a world hears its name, and may slide on to the next. A short touch chooses, and the name then stands in the upper left corner.

## The card beside a thing

- **One piece of glass, one name.** What the mouse rests on says its name beside itself. A click lets that same name grow into the card, and closing folds the card back into it. While the thing is out of the picture, the name is left at the edge with an arrow.
- **From above to below:** the name and the verdict, one sentence, the small past of the thing as a line, everybody who belongs to it, and what can be done. What is empty is left out, and nothing stands there twice.
- **The line of the past** has a point where something came and a gap where something broke or somebody was lost. It is thinner than the line of years and has no end to pull at. Where nothing has happened, there is no line.
- **One kind of tie on each line,** the closest three first, and the others behind one word.
- **Every name leads on,** inside the same card, with one key back. The touched name travels to the place of the title. What stays the same does not blink (`edges/turning.ts`).
- **No word is seen half.** It comes once the glass reaches around it, and it is gone before the glass shrinks.
- **What nobody can make good has to be held.** The key fills for 0.8 seconds. A light deed is a click. Nothing asks "Are you sure?".
- **What was done stands at its thing** for three years, with what came of it so far (`play/came-of.ts`), "If you had not", and "Take it back". Once the card is closed, both keys stand beside the tools.

Holding a key to see the consequence in advance was considered and left out. Another future takes seconds to work out, and the comparison shows it better, on the whole picture and for as long as somebody likes.

## Keys

Space pauses. 1, 2, and 3 set the speed. C starts the film and ends it. H goes home, N turns to the north, and / opens the search. Escape lets go. W A S D, Q E, R F, plus, minus, and the arrows move the eye ([camera.md](camera.md)), so no key of the page may use them. Each key of the page shows its letter when the pointer rests on it.

## What every playable face shares

| File | What it does |
|---|---|
| `play/play-face.ts` | Turns the calls of a visit into `update` (something to read or do has changed) and `place` (once for every picture). Holds ready parts: the story, the values of the world, the crew |
| `play/play.ts` | The chosen thing, the tool in the hand, the way of seeing, and where all of them are on the screen |
| `play/things.ts` | What there is to say about a thing |
| `play/close-by.ts` | Who and what belongs to a person or a house |
| `play/past-of.ts` | The small past of one thing |
| `play/came-of.ts` | What came of a deed up to a day, out of the record |
| `play/commands.ts` | What can be done to a thing. The one place where the commands of the core are plugged in |
| `play/tools.ts` | Ways of seeing, and ways of stepping in |
| `play/measures.ts` | Every reading of a day: value, unit, when it holds, its past, and why. `atAGlance` chooses the few that count now. `FIELDS` puts them under four questions, in families. How each is read, its alarm, and its reason are in `play/measuring/` |
| `play/eye.ts` | Where the eye is and can go: window, town, planet, system |
| `frost/` | The material, the springs, the panes, the signs, and the planet itself in place of an icon |
| `frost/globe.ts` | `globe.show(planet, facts, clock, view.sideOf(planet))`. It may be called for every picture. [Decision 0049](decisions/0049-the-planet-as-its-own-sign.md) says how it is drawn and what it leaves out |
| `studio/` | Takes pictures and films of the running page |

Elements that open something carry `data-open` (`eyes`, `hands`, `compare`, `story`, `world`), tools carry `data-tool`, names that lead on carry `data-near`, and what can be done to a thing carries `data-command`, so that the studio can use every face. Where a face shows them only at a place that somebody has touched, the studio clicks on the bare land first.
