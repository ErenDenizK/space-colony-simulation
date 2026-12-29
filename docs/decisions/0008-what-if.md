# 0008: One change, two futures, twenty lucks

- **Status:** accepted
- **Date:** 2026-12-25

## Context

The page tells why a colony ended, but a visitor could only believe it. The first idea was two buttons, a storm and a broken machine. In 95 colonies, neither changed the end of any.

A single comparison also misleads. The smallest change leads to other rolls of the dice, and in 3 of 20 trials one pair of futures said the opposite of what twenty said together.

## Decision

- From any day of a finished run, a visitor asks "What if…?" about one thing: a ship with people or with spare parts, no more ships, half of the people gone, burned stores, or only other luck. A moment that chance or a breakdown brought can be asked about directly: what if it had not come?
- Both futures follow the same dice up to the change and after it. The picture shows them side by side on the same ground, with a border that can be moved, and one line of time moves both.
- The page then asks the same question under twenty other lucks and shows every result as a dot. It speaks of help or harm only where a sign test finds luck unlikely (p < 0.05). It also says when the pair that was seen is an exception.
- What is said about the difference comes from the two records: the first step on the way to the end that only one future took, and the store that differed most before it. The page never says "because" where the record names no cause.
- Luck in a question about a blow changes only after the blow. Otherwise the storm that the question is about would seldom come.
- Two futures at a time. Another question replaces the second one.

## Consequences

- A fork no longer needs a run from the start: it goes on from a copy of the state. A test checks that this gives the same result as a full run. This replaces a consequence of [0005](0005-run-first-then-show.md).
- Everything that a system remembers has to be in `ColonyState`, or it would be lost in the copy.
- Forty lives of a colony take a few seconds to half a minute, on all cores but one. The dots appear one by one while the two futures play.
- Where nothing can change the end, the page says that. It is a finding about the planet, not a fault.
