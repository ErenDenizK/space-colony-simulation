# 0008: A home stays in a family

- **Status:** accepted
- **Date:** 2026-12-25

## Context

People moved every three to six years for no reason that anyone could see. Most of those moves came from breakdowns: a household left the moment its house broke, usually for one month, and did not go back. The page also never said that somebody was widowed, because a death cleared the partner's record.

## Decision

- People move only to marry, to take an empty house as a grown child, out of a crowded house, or out of a house that is gone or has stayed broken.
- A household stays through 60 days of a breakdown. After that it lodges elsewhere, keeps a claim on the house (`Person.claim`), and goes back first when the house works.
- When the last adult of a household is gone, a grown child without a house of its own gets it.
- `Person.partners` keeps every partnership with its dates. `partner` still means the partner now.

## Consequences

- In colonies that hold, the median stay is well over 15 years. The pull request states the measurements.
- Results of runs change, because who is behind a wall decides who a breach catches, and homeless people lose morale. `RULES_VERSION` has to rise with the release.
- A blended family with many children can have more than eight people in one house, because it moves as one.
- People wait in a broken house for up to 60 days, also behind a damaged wall where the air is thin. The model does not tell a failed pump from a hole after the day it happens.
