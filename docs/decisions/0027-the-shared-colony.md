# 0027: The shared colony keeps its past as a stored state

- **Status:** accepted for the code. Publishing it and choosing the date wait for Eren.
- **Date:** 2026-12-25

## Context

The brief promises one colony that lives by the real calendar, the same for everybody, computed only from a date, with a past that no later release can change. The rules change almost daily. So the past cannot be computed again from the date, and there is no server to ask.

## Decision

- **The state is the past.** `ColonyState` holds the log, every person, every building, and all samples, each with its day. A checkpoint is that state as text, with the eras of rules that made it. Nothing before a checkpoint is ever computed again.
- **The old code finishes its part.** At a release, the code that visitors watch lives on to the last full step. Only then does the new code take over, and what it changes holds from the next step on. An era is `{from, rules, commit}`, and only the last one may go on.
- **A way from version to version.** `UPGRADES[n]` in `src/core/colony/upgrade.ts` leads from rules n to n + 1. `adopt` refuses a state in which a part is missing, a past that differs in a single value, and a colony that cannot live a year under the new rules.
- **The date is the luck.** The seed follows from `begins`. Nobody can pick a colony that turns out well, and nobody runs the chosen date ahead. Rehearsals have lucks of their own.
- **A step has eight real hours.** The ship lands at 18:00 UTC, and steps end at 18:00, 02:00, and 10:00 UTC.
- **80 people and 900 tonnes, not the 24 and 260 of the preset.** Of 12 rehearsals with 24 people, 11 lived after 30 years, but only 3 after 100. That is an end after two or three real years, for nearly every date. With 80 people, 12 of 12 lived after 100 years, with 182 to 457 people. The preset stays as it is, because an experiment may end.
- **Nobody is told what comes.** The line of years ends today, and the page shows no dangers, no "What if", and no other luck.
- **People before news.** Half of all weeks have no event worth a line. So the page first says what became of the person behind the last window. The browser keeps that visit, and it never leaves the device.
- **Room for a town that nobody knows yet.** The plan of a town used to follow from its last state, so houses jumped when somebody died. While a colony lives, the heap and the field of stones have fixed places from the first day (`ROOM` in `src/view/settlement.ts`).

## The job that would publish it

It has never run. No workflow file exists, because publishing needs Eren's word. Its truth is the live site and not a branch, so that it goes on from what visitors have really seen. It runs by hand for each release, and once a month so that a checkpoint is never far back.

1. Stop while `begins` in `shared/colony.json` is null.
2. Fetch `shared/index.json` and the file that it names from the live site into `store/`. If there is no index and this is the first release, run `node tools/shared.ts begin store`. Never do that because a request failed.
3. Check out the commit that the index names into a second folder, with the whole history at hand. In it, run `node tools/shared.ts advance <store>`. It needs no `npm ci`.
4. In the new checkout, run `node tools/shared.ts adopt <store>`.
5. `npm ci`, then `VITE_COMMIT=$(git rev-parse HEAD) npm run build`. The page goes on only with an index that names its own commit.
6. Copy `store/` to `dist/shared/`. Keep the older files, because a page that is still open may ask for them.
7. `node tools/shared.ts check store --margin 30`. It stops if the next step would come before the page is out. Then start again from step 2.
8. Deploy `dist/`, and keep a copy of `store/` as a backup.

Two runs must never overlap (`concurrency` in the workflow). A release that has to be taken back needs a higher version of the rules, because rules only go forward.

## What a drill showed

The steps were tried by hand in two checkouts with rules 13 and a made-up 14, on the store of a rehearsal.

- The tool refused a missing way, a forgotten part of the state, a way that changed one word of the log, uncommitted code, a hand-over after the next step had begun, and the old code after the hand-over.
- It accepted a hand-over, a second release on the same day, and a clock that ran behind, which changed nothing.
- After 930 more colony days under the new rules, the 47 lines of the log from before were the same, and later ones differed from a colony without the change.

## Consequences

- Every change of the results or of the shape of the state needs a step in `RULES_VERSION`. Two tests notice when somebody forgets: one compares a fingerprint, and one lives on with stored colonies of all earlier rules.
- The picture is not frozen. A better house also changes how year 5 looks, but not what happened in it. A larger `ROOM` would move the town once.
- All of 6 rehearsals with rules 13 lived for 300 years. The middle one then had 5,676 people, and the largest state had 27 MB (3.3 MB packed). The plan was 1,500 people and 10 MB. It is to be measured again once towns have their slow causes: `node tools/shared.ts rehearse --lucks 40`. The worker fetches, unpacks, and reads the file, so the page only waits for a copy of the state.
- The visitor's clock decides what "now" is. Whoever sets it ahead sees ahead.
