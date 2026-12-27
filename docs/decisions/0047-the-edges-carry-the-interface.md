# 0047: The edges carry the interface

- **Status:** accepted. The owner saw pictures of all three on 26 December, called the edges the best, and wants to go on from there. He has not yet used any of them.
- **Date:** 2026-12-26

## Context

Three layouts were built from the same material. Three judges saw stills and films of all of them and knew nothing else: a stranger, a designer, and somebody who judged with the owner's words.

| Layout | Stranger | Designer | With the owner's words |
|---|---|---|---|
| `?ui=island`, one row in the middle that turns into whatever is asked for | 7.3 | 7.1 | 6.7 |
| `?ui=edges`, small pieces at the edges | 6.2 | 5.6 | 7 |
| `?ui=near`, a corner that tells and a ring at the hand that does | 6.6 | 6.6 | 5.3 |

## Decision

- **The edges are finished first,** although two of three judges put the island first. What they held against the edges could be mended: gray stand-ins for the planets, signs without words, words that were cut while glass grew, tools that did not say what they do. What was held against the island lies in its structure. Everything opens in the lower middle, and that is where the town lies. The owner had refused a sketch for hiding what is behind it.
- **What the others did better was taken over:** planets drawn as themselves, a word on each tool, one line that says what a deed will do, and a past that bends into the next one.
- **`island/` and `near/` stayed as they were judged,** with panes and cards of their own, until the owner had chosen. They were deleted on 27 December. The last commit that holds them is `62e36c8`.

## Consequences

- The scores are older than the finished edges. Nobody who judged has seen them since.
- One thing could only be done in the island: find a person, a building, or a told moment by a few letters. Its logic is kept in `play/find.ts`, and it has no place in the edges yet.
