# 0054: One line of years, from a short row to the film

- **Status:** accepted for the layout at the edges. The look waits for the owner.
- **Date:** 2026-12-26

## Context

The time control had a line for the century, and a small curve of the people rose over it. The lights of [0040](0040-one-light-for-every-person.md) had no place yet, and the owner asked for a state that he calls cinematic: the land, the lights, and hardly a word.

## Decision

- **One line in three sizes.** At rest it is 116 pixels long, in a row of 30. Under a hand it rises and unfolds to 540 pixels, with everybody's light over it. For the film it grows over the whole width. It is the same drawing each time (`edges/strip.ts`), so nothing appears that was not there before.
- **The line at rest is a gauge, and the unfolded one is a tool.** On the way, a year moves to another place under the hand. That is accepted, because nobody could hit a year among 116 pixels anyway. A finger therefore only unfolds the line with its first touch.
- **The words of the row say what the hand points at.** There is never a second year beside the first one. A light means the day on which that person came, because a click goes there.
- **The curve of the people is gone.** How much of the strip burns says the same, and the number stands below.
- **The film is not a second player.** It uses the same strip, the same words, and the same keys. The glass leaves over the nearest edge of the window. From far away, the page flies down to a window first, and then the years pass over the town. Whoever reaches into the land ends the film.
- **Where the line ends, the story ends.** Once nobody is left, the dark rest of the century disappears, and the key offers the years once more. What else could come next already stands in the news.

## Consequences

- The film needs a dark lower edge of 300 pixels, or nobody could see the lights over bright clouds.
- Measured on a busy machine without a graphics card, with 1,400 people at the highest speed and two pixels to a point, the strip of the film took 1 ms for a picture on average.
- A town of thousands stands close together on 540 pixels. Single lights are easier to hit in the film.
