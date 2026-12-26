# 0054: All readings are one small instrument with four questions

- **Status:** accepted
- **Date:** 2026-12-26

## Context

There are 62 readings now, and the window that listed them was made for 13. It showed 47 rows in one column, cut their units, and said some facts twice. The owner wants the calm of the tools that show processor, memory, and network, and as little as possible on the screen.

## Decision

- **Four questions instead of one list:** how do they fare, what keeps them alive, what works, what is it like out there. `FIELDS` in `play/measures.ts` holds the readings of each, in the order in which people ask.
- **One reading stands in full, and the others are cells.** A cell has a name, a value, and its past as a line of eight pixels. A touch puts it in full, below the cells, so that no cell moves under the hand. The same piece opens under a reading in the corner (`detail.ts`).
- **Trouble shows in the number.** It stands on a light ground, and on a white one where people die. The one color stays free for what is chosen.
- **Nothing moves while the years pass.** A storm, an illness, or a strike has its cell from the first day on. A number in the corner keeps room for one digit more than it needs.
- **A past that goes up and down with the seasons is drawn as its mean on a band** from the coldest to the warmest day. A line of fifty winters could not be read.

## What was tried and left out

- The past as a filled ground behind the words of each cell: 16 of them looked like stains.
- The past as a filled strip below the words: full stores looked like underlined words.
- A row that folds open: everything below it moved.
- The facts of the old page, such as "Under 16", because all of them are readings now.
