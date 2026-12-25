# Board: who works on what

Several sessions work on this project at the same time, each on its own machine. This page says who owns which files, what each one does now, and what holds today where older pages say something else. Only the lead session edits it.

If a session breaks off, somebody else continues from three things: this page, the branch, and the handover page of that session.

## Sessions

| Session | Branch | Owns | Now |
|---|---|---|---|
| Lead | `claude/clever-keller-fah63r` | Everything that is not listed below, all merging, the rules in `src/core/`, the picture in `src/view/` | Merges, transitions of the ground, towns at sea and above the clouds, windows of far homes, clouds |
| Objects | `claude/youthful-sagan-fspb3n` | `objects/` | Homes, bodies, and things of this world |
| Interface | `claude/interface` | `src/app/` and `index.html` | A new interface beside the old one |
| Eyes | `claude/eyes` | `src/view/eyes/`, `tools/sweep.ts` and its results | Seeing heat, supplies, and what lies underground; long runs of numbers |

## How sessions work together

- **Start from the lead's branch, not from `main`.** `main` is almost empty until Eren approves the first pull request. Merge the lead's branch at the start of each job and again before you hand over. Merge, never rebase or force-push.
- **Push to your own branch only,** often. The lead merges it. Never open a pull request.
- **Do not write into files of others.** If you need a hook there, make it one or two lines, name it in your handover, and tell the lead before you build on it.
- **Hand over tested parts:** types, lint, formatting, the tests of what you touched, and a picture or a number from a real run. Say what you did not run. The full suite runs on GitHub after a push to the lead's pull request.
- **Keep a handover page,** `docs/working/handover-<name>.md`, short and up to date at every push: what is done, what is half done and where, what comes next, what surprised you. The lead deletes it at the end.
- **The next job comes as a message from the lead session.** That is how the work is meant to go on. When a job is finished, write to the lead, and take the next one from your own list if no answer has come yet. Nobody waits for Eren.
- **Leave a picture at every finished step,** under `output/` for the lead and in the conversation for Eren, who looks in from time to time.

## What holds today

Some pages were written for a stage that is over. Where they disagree with this list, the list is right.

- [Batch 1](../batches/01-foundation.md), [batch 1b](../batches/01b-objects.md), and [batch 2](../batches/02-depth.md) tell the story of finished tasks. Their hours, their numbers of helpers, and "no ultracode" no longer apply. Their limits do: nothing goes to `main`, nothing is published, no money is spent, nothing personal is written down, and nobody claims what was not run.
- `CONTRIBUTING.md` says that branches are cut from `main` and are named after their type. Until the first pull request is merged, they start from the lead's branch and carry the names in the table above. Everything else in it holds.
- The look is settled: [docs/look/choice.md](../look/choice.md) wins over [the art directions](../art-directions.md) and the three directions in [visual-direction](../visual-direction/README.md).
- `docs/plan.md` and the states in `docs/opportunities.md` lag behind the code. `docs/model.md`, `docs/architecture.md`, and `docs/decisions/` are up to date.
- The numbers of decisions 0001 to 0034 are taken. The interface uses 0040 to 0049, the eyes use 0050 to 0059, so that two sessions never take the same one.
- There is no closing hour. Work goes on as long as it makes the result better.
