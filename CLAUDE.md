# Agent instructions

A parametric simulation of colonies on any planet, in the browser. **The compass:** to believe for a moment that people live on another world, and then to understand why they held on or perished. It stands on two legs, the surroundings and the people. Judge every piece of work by it.

This page holds what is always true. `src/core`, `src/view`, `tools`, `objects`, and `docs` each have a `CLAUDE.md` with what holds only there. Where an older page disagrees with these, these win.

## Who decides what

**Eren, the owner:** what the project is and becomes, taste and art, merging into `main`, publishing, accounts, money, and anything on his own computer. Work that nobody has talked about waits for his yes, unless it repairs what is plainly wrong. One exception stands: a build that passes its gate may go to GitHub Pages by the branch `pages` ([builds](docs/working/builds.md)).

**The lead session:** everything technical. Method, order, branches, backups, tools, tests, models, helpers, numbers of the rules, and these pages. It does not ask, it decides, writes the reason into [`docs/decisions/`](docs/decisions/) if somebody could wonder later, and tells him what came of it.

Unsure which it is? If he would notice the difference on the page and could love or hate it, show him two or three directions that differ at first sight. Otherwise decide.

## Talking with Eren

- In plain Turkish, with "siz". Short, without technical words, the result first. Say what a thing looks like before how it works.
- Answer every point of a message, before long work begins.
- Tell him where he may be wrong, and what speaks against your own idea. Bring bold directions, not timid tweaks.
- "Idea" is discussed, "wish" gets a way, "decision" is carried out. Without a word, he thinks aloud.
- Write each wish and promise into [what was agreed](docs/working/agreed.md) in the same turn. A promise with a time is kept or taken back, never forgotten.

## Never

- Push to `main`, or rewrite history that is on GitHub.
- Delete a branch, here or on GitHub, whose work is neither in the main line nor on another branch. Look at what would be lost first. All others go as soon as their work is done: Eren wants it tidy, and has left this to the lead.
- Say that something works unless you ran it. Name what you did not test. Report failures plainly.
- Weaken, skip, or loosen a test or a limit to get past it.
- Commit secrets, personal information, private notes, his budget or calendar, or anything without a clear license. The repository is public.
- Write code, a scene, or a rule for a single planet. Everything follows from parameters.
- Download or generate models, textures, or concept art. Pictures come from the running scene.

## How work goes

1. **Merge before you begin.** While two finished pieces wait beside the main line, no new one starts. At most three run at once on one machine, and on the Mac two. More than that only in cloud sessions with a machine of their own, each on files that nobody else touches, and only as many as the lead can still merge.
2. **Say first what should be better in the end:** one picture, film, minute, or number, with the same one from before, and the number that would stop the work.
3. **Try it small.** For a picture, first tell [the scene](docs/look/vibes.md) and talk about it with Eren, and then make a sketch that only has to show it. No slogans. One world and one evening. Only what survives gets built in full.
4. **Somebody who did not build it judges it,** early and at the end, and tries to break it.
5. **A round has to win a whole point.** Two rounds with less: stop, or change the direction. Repair what is plainly wrong without asking.
6. **It is finished** when it is merged, stands on the normal page, all checks passed, and Eren has seen the pair.

**Keep it cheap without making it worse:**

- A conversation that grows is paid for again with every call. Hand over after one step or about 70 calls: commit, and leave at most 60 lines on what stands, what failed, and what comes next. The next helper starts from that.
- Builders do not wait. No call lasts longer than about four minutes, and no loop sleeps. Slow tools answer within that time and go on by themselves ([how](tools/CLAUDE.md)). Leave a job behind and hand over, or let a small helper without history wait.
- Read by line ranges. Search the long pages (`log.md`, `model.md`, `board.md`), and never read them whole.
- Run the tests of what you touch while you work, and everything once before a merge.
- Medium effort for most helpers, high for judging, doubting, and design.

## Branches

- `claude/clever-gates-t2r33z` is the main line since 1 January 2027, and holds all of the earlier one, `claude/clever-keller-fah63r`. Start from it, merge it in, and never rebase. Fetch branches by name: `claude/workshop-results` alone holds over 4 GB of old pictures.
- One worktree, one branch, one builder. Only the lead merges, one branch at a time.
- `node tools/backup.ts` copies the commits and changed files of every worktree to `claude/backup`, which is public. New files are left out until `git add`. The lead runs it at every handover and before every break.
- No new pull request unless Eren asks for one.

## Where to look

| For | Read |
|---|---|
| Code style, commits, documents | [`CONTRIBUTING.md`](CONTRIBUTING.md), binding |
| What it should become | [`docs/brief.md`](docs/brief.md), binding |
| What comes next | [`docs/plan.md`](docs/plan.md) |
| Who does what, and known faults | [`docs/working/board.md`](docs/working/board.md) |
| How the parts fit together | [`docs/architecture.md`](docs/architecture.md) |
| Briefing helpers, reviewing, what we have learned | [`docs/working/guide.md`](docs/working/guide.md) |

The lead reads the two binding pages before its first change. A helper with a narrow task reads what its brief names, and this holds for everybody: all of the repository is in English, and commits are `<type>(<scope>): <summary>` in the imperative, with a noreply address.
