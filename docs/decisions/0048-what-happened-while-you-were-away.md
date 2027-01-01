# 0048: What happened while you were away

- **Status:** proposed. It is built and tested, and the interface was looked at without the land behind it
- **Date:** 2027-01-01
- **Belongs to:** the new interface (`?ui=edges`) with [the shared colony](0027-the-shared-colony.md)

## Context

The old page greets whoever comes back to a living colony. The new one opened it without a word, offered keys that can never do anything there, and its film jumped to today from a day in the past.

## Decision

- **The account stands in the corner of the news**, two seconds after the eye has arrived. So the land comes first, and nothing has to be learned: it has the years and the thread of the story. While it stands there, no other news is told.
- **The outcome is the line whose event weighs most**, and the closest to the visitor among equals. Under it stand at most four steps of the same chain that the report follows. Only one event gets a chain, or nobody would know what had led to what.
- **Every line with a moment is a key that leads there.** A plain reason, such as why the ground shakes, has no day of its own and stays plain, as in the story. A line about somebody alive leads to them today.
- **Whoever follows a line keeps the account**, and the key of play leads back to today. The speeds let the years go on from the shown day. Once the years pass, or after Close or Escape, the account is gone for this absence. As long as no step has passed, loading the page brings it back.
- **The last two days run as a film**, with the same passage and the same way out as the film of all years, and end with today.
- **Nothing that changes a colony can be used there.** The keys for stepping in and for other futures are gone, the world can only be read, and no end offers another colony.

## Consequences

`greet` now gives the moment of each line as well. The old page does not use it. A first visitor reads the same greeting in the same place.
