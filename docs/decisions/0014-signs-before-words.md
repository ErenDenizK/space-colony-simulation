# 0014: Signs before words

- **Status:** proposed
- **Date:** 2026-12-25

## Context

The log said how a colony fared, and the picture hardly changed until people were gone. A visitor should be able to see it first, and to understand it later.

## Decision

The picture shows two things that the simulation already decides. Neither changes an outcome, and `RULES_VERSION` stays.

| What happens | What a visitor sees |
|---|---|
| Power runs short | Works and greenhouses go dark one after another, from the far end toward the homes |
| A disease in the crops | Rows turn to straw, then the beds are bare, then green again |

## Reasons for the details

- **Means over 200 days on both sides.** With 150 days, lamps still switched more than eight times in a hundred years.
- **Works face the homes.** Their gates opened away from the town, so nobody could see from the hill that they had gone dark.
- **Clinics and schools go dark with the works.** The simulation cuts their power in the same step.
- **Beds grow back in 120 days.** That is about one harvest. In 60 days, the bare beds passed too quickly to be seen.

## Limits

The delays are invented.
