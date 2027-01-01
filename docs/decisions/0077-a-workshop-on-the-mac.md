# 0077: A workshop on the Mac that takes jobs by itself

- **Status:** accepted
- **Date:** 2026-12-27

## Context

The lead works in the cloud, on four cores and without a graphics card. Six small pictures took about twelve minutes there, and the Mac drew 48 large ones in about two. Until now, the Mac session had to read a message for each drawing, start it, look at it, and write an answer. So the lead asked the Mac only for large things and drew the rest slowly itself. Eren proposed to use his MacBook up to the point where it does the most for this work, and allowed a program for it.

## Decision

A small program, `tools/workshop.ts serve`, runs on the Mac. It takes jobs from one branch, does them in worktrees of its own, and puts the results on another. `tools/shoot.ts`, `tools/lots.ts`, and `tools/look/loved.ts` ask it by themselves when a session in the cloud runs them, and draw on their own machine when it does not answer. It also runs tests, compiles the shaders, and walks through the built page.

## Reasons

- **No session has to read anything.** Drawing is work for a machine. Only looking at the result is not.
- **Git is the one road that both sides already have.** It needs no account, no open port, and no new package.
- **It runs a few things and no other.** A job names one of them, with a list of pictures or test files, or the options of a walk. It cannot hold a command.

What spoke for the other way, a second session that only starts what it is sent, is that nothing keeps running on the Mac. But each job would still wake it, and it would read its whole conversation each time.

## Consequences

- Unfinished work of the lead lies open on `claude/workshop-jobs`, as everything in this repository does. Only changed files and new ones in the folders for code travel along. Folder names of the Mac are taken out of what it sends back.
- The code of a job runs on the Mac. So whoever may push to this repository may run code there. The lead cannot see that list, so Eren checks it before the start. Close the workshop before anybody else gets that right.
- The two branches grow with each job. The cloud cannot delete branches. Delete both on GitHub now and then, while the workshop is closed. The next job makes them anew.
- Pictures from the Mac and from the cloud differ a little. Both sides of a pair come from the same machine.
- Times of frames are never measured while the workshop does something else. A walk through the built page (`tools/flow.ts`), its fourth kind of job since the night of 27 December, waits until everything before it is done, and everything after it waits for the walk. For other measurements it closes, and for up to a quarter of an hour after it has closed, jobs wait in line for it instead of being drawn in the cloud, which takes as long and slows down everybody there.
- It ends with the Mac or with `node tools/workshop.ts stop`, and does not start by itself. It takes no job below half a charge without a plug.

## What it brought

First evening, 27 December, there and back over GitHub: a small picture 18 s, all 195 programs for the graphics card 29 s, the twenty loved frames 2 to 3 minutes, and every test of the repository 4 minutes. In the cloud, the tests alone took more than twenty minutes beside other work. The shaders are now compiled on a real card too, which has twice refused what the software of the cloud let pass.

Letters from the Mac session to the lead stand on `claude/mac-letters`, one commit each, because its messages no longer reach the cloud. The lead answers with [letters of its own](../working/to-the-mac.md).
