# 0045: One line of years, from a short row to the film

- **Status:** accepted for the layout at the edges. The look waits for the owner.
- **Date:** 2026-12-26

## Context

The time control had a line for the century, and a small curve of the people rose over it. The lights of [0040](0040-one-light-per-person.md) had no place yet, and the owner asked for a state that he calls cinematic: the land, the lights, and hardly a word.

## Decision

- **One line in three sizes.** At rest it is 116 pixels long, in a row of 30. Under a hand it rises and unfolds. For the film it grows over the whole width. It is the same drawing each time (`edges/strip.ts`), so nothing appears that was not there before.
- **The line at rest is a gauge, and the unfolded one is a tool.** The line stretches to both sides at once, and only the years in its first third stay nearly where they were. No year could stay under every hand, because the glass stands in the corner of the window and the first years would lie outside of it. So the row says a year only as it will lie at the end, and that never changes under a hand that stands still. Whoever pulls the short line goes on with the short line.
- **The lights grow out of the line.** Their height follows the glass, so its edge never cuts them. Nobody stands before the first day.
- **The glass measures itself by what it holds.** Its height follows the people who are known, and its width the years that have been seen, from 400 pixels to 569 in a window of 1280. The width is chosen on the way, and then stays.
- **The words of the row say one true thing.** A year and its sentence change together (`edges/sentence.ts`), and when the words go, their year stays until nobody can read them. A light says who it is: "Farida Horvat is born here, and dies in year 70". One such sentence explains both colors without a legend.
- **The curve of the people is gone.** How much of the strip burns says the same, and the number stands below.
- **The film is not a second player.** It uses the same strip, the same words, and the same keys. The glass thins away where it stands, and the year goes with the beginning of the line. Only then the years begin to pass. The line ends with the day that is shown, and the moments and the rest come back while a hand is on it. From far away, the page flies down to a window first. Whoever reaches into the land ends the film.
- **The film tells only what happens during the film.** A moment keeps its own year for as long as it is told.
- **Where the line ends, the story ends.** Once nobody is left, the dark rest of the century disappears, and the key offers the years once more. What else could come next already stands in the news.

## Consequences

- The film darkens the land behind the lights in the land's own colors, and only as high as the lights are. Black over 300 pixels had taken the ground away from a bright world.
- The founders stand on one side of the first day, so a large first crew looks like a block and not like a ball.
- A town of thousands stands close together on 540 pixels. The light that is pointed at is white, and those around it step back. Single lights are still easier to hit in the film.
