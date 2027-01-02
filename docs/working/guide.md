# Working guide

For the lead, and for whoever briefs or reviews a helper. [`CLAUDE.md`](../../CLAUDE.md) holds the rules. This page holds what they rest on: what is known about the models, how to brief and review, what we measured, and what this project has taught us. The [board](board.md) shows who works on what.

Statements are marked **official** (Anthropic), **measured** (independent test), **opinion**, or **ours** (seen in our own work).

## Models and effort

Opus 5.6 and Sonnet 5.6, checked on 2026-12-25. **Measured** by [Artificial Analysis](https://artificialanalysis.ai/articles/claude-opus-5-6-and-sonnet-5-6); the coding figures are [quoted from it here](https://vanja.io/opus-5-6-tuning/). Costs are API prices. They show proportions, not how a subscription limit is counted.

| Opus 5.6 | General index | Coding agent index | Cost per coding task | Time per coding task |
|---|---|---|---|---|
| Low | 59 | 57.5 | $1.56 | 13 min |
| Medium | 59 | 57.6 | $1.64 | 15 min |
| High | 61 | 58.7 | $2.06 | 18 min |
| Extra high | 62 | 59.7 | $3.11 | 24 min |
| Max | 65 | 59.8 | $10.92 | 65 min |

Sonnet 5.6 reaches 46, 49, 54, 57, and 59 on the general index, from low to max.

What follows from this:

- **Extra high suits the lead**, where one wrong decision is expensive. It costs about half as much again as high for one point.
- **Medium is enough for most helpers.** Low, medium, and high are close. Medium is also the **official** starting point.
- **Max is not worth it** for coding: the same score as extra high for three and a half times the cost.
- **Opus at low effort beats Sonnet at high** on the general index (59 against 54) for about the same price. Use Sonnet for collecting and listing, and Opus at low or medium once judgment is needed.
- **3D is an open question.** In an interactive 3D comparison at max effort, Sonnet scored 1259 and Opus 1246, nearly a tie. If an object will not come out right, let the other model try it once.

No reliable user reports of whole-night runs with Opus 5.6 were found. Our own log will be the better source.

What our helpers returned in batch 1 (**ours**):

| Work | Model and effort | Result |
|---|---|---|
| Collecting planet data | Sonnet 5.6, medium | Good lists with links. Many values came from search excerpts, so they still need opening |
| Describing the model from the code | Opus 5.6, medium | The best value of all: a usable document, and about 25 real errors on the way |
| Using the page as a stranger | Opus 5.6, high | Five times, about 52 findings, nearly all right. The explanation of a finding was sometimes wrong. Send a new stranger each time: each one saw what the others had walked past |
| Reviewing pictures | Opus 5.6, high | Few findings, nearly all worth fixing |
| Breaking the simulation | Opus 5.6, high | 12 findings, all confirmed, each with a script. It moved one number in small steps and found cliffs that hundreds of random runs had hidden |
| Checking the documents against the code | Opus 5.6, high | 10 findings in 11 minutes, all confirmed: labels that claimed too much, and limits that only one kind of settlement had |
| Reviewing code | Opus 5.6, high | 15 findings, 14 of them right, each with a script that proves it. Ask for the scripts: they test the fixes as well |

## Writing a task

For a batch, or for one helper:

- Say what it is for, what is decided, what is open, what done looks like, and where the limits are. Then leave the method to whoever does it.
- Quote the owner's own words where taste is involved. A summary loses the point. (**ours**)
- Give a reason with a rule, so that the reader can judge cases the rule did not foresee.
- Fewer rules work better. Before adding one, look for one to remove. (**opinion**, and **ours**)
- Tell a helper what to return and how short. Ask it to separate what it ran from what it assumes.
- For anything that stands or moves in the town, answer five questions before it is built: what is next to it, who walks there, what happens halfway, how it looks from afar and from close by, and what it costs. The first hall over building sites was looked at alone and closed. A count over a century then found that it cut into a neighbor at 16 of 53 sites and closed the door of a lived-in house at all 10 additions. That count takes half a minute and draws nothing. (**ours**)

Habits of Opus 5.6 worth knowing, all **official** ([source](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-6)):

- **It keeps visual work simple unless asked for more.** Even the sentence "Make visuals look better" helped clearly. Ask for polish out loud, and go through several rounds.
- **It can be too cautious.** Treat warnings from other agents, notes, and earlier plans as things to check, not as rules. Finish the task, report minor side effects, and stop only for real harm or for the limits in the task.
- **It can spend long on slow commands.** Run the tests for what changed, and the full suite before a pull request. Split slow runs, and aim for checks that finish in about a minute.
- **It may start without saying what it plans.** Say it in a sentence or two, and again when the direction changes.

## Long runs

From Anthropic's own multi-hour experiments ([1](https://www.anthropic.com/engineering/harness-design-long-running-apps), [2](https://anthropic.com/engineering/effective-harnesses-for-long-running-agents)), **official**, made with earlier models:

- Keep the state in files and git, so that a fresh context can continue. Here: `docs/plan.md` for what is done and next, [the log](log.md) for what happened, and small commits.
- Finish one thing before the next. Mark it done only after running it the way a visitor would, in a browser. Never weaken a test to pass it.
- Whoever builds a thing judges it too kindly. Let someone who did not build it review the running result.
- Heavy process was later removed as models improved. Add a step only when something goes wrong without it.

### What the rules for a piece of work rest on

All **ours**, from the records of five days.

- **Merge before you begin.** On the evening of 28 December, five finished pieces lay beside the main line, up to 160 commits away from it, and nobody could see any of them on the page.
- **Try it small.** Five trials of rules ran side by side in full size, and none was taken as it was.
- **Judge early.** The first outside look at the night came after twelve hours, and found that its plan with a single lamp could not work. The repair took five more. The judge sees pairs from two worlds and three heights within the first two hours, and a short flight if anything moves.
- **A whole point, or stop.** The second round on water moved sixteen pictures from 5.4 to 5.8, and three rounds on Mars ended at 6. What lifted the best frames of the same evening to 7.5 was one strong light, one color, air with depth, and a small warm sign of life. (Counted later on 29 loved and 37 weak pictures: "one color" alone tells nothing, 34 of the weak ones have it too. What counts is one light that falls off over the whole frame, quiet, and something small that stands against the color of the air. See [the plan for light](../look/light.md).) The step from 6 to 8 is a question of art, and Eren wants to work it out together.
- **Hand over early,** because every further call reads the whole conversation again. [What it saves](#what-a-round-is-worth-and-what-costs) is worked out from the records and not tried yet.
- **Do not wait.** On the same day, 60% of the hours that helpers lived went by in calls that waited. One that waits for more than five minutes pays for its whole conversation again, which was 17% of the spending. The guide had said twice that nobody waits, and it changed nothing. So the shape of the work has to do it: a builder leaves a job and ends, a small helper waits, and the next builder begins.
- **At most three at once.** With up to five helpers this machine stood at twice its load, and with twelve at more than ten times.

### What a round is worth, and what costs

Eren asked on 28 December how many rounds of quality really pay. Counted from our own pages and records.

| Work | First pass and first repair | What came after |
|---|---|---|
| Light of the storm | Three bold directions, then one repair: ten of ten from Eren | No further round, and none was needed |
| Night | A judge found the plan with one lamp unworkable. What was built instead took 24 views from 3.9 to 5.0, and those from above from 1.7 to 6.7 | The near ground stayed at 2 to 4, and polish would not change that |
| Water | The first round carried the gain | The second moved sixteen pictures from 5.4 to 5.8 |
| Mars | A new view and other homes | Three rounds ended at 6. What lifted other pictures that evening was light |
| One weather | Built and moving | The second round paid: a stranger and a doubter found showers that flashed and clouds that leaped. These were faults and not polish |
| A place for the eye, found by a score | Failed its gate | Dropped at once, which was right |

- **One look by somebody who did not build it, and one repair. Always.** The largest gains and nearly all real faults lie there.
- **A second round only for faults that one can name.** Never for "a little better". If the picture is good and does not strike, a new direction helps and a round does not.
- **The second complaint about one area is no longer a repair.** Ask what one rule would answer both, and build that. Then look at everything once. A plain fault with one cause, such as a crash or a hole, is still just repaired. ([The case that taught us](../look/light.md#one-system-for-light-and-eye))
- **There is no third round.** It goes back to the [roadmap](../plan.md) as a row, with what was learned.

Where the effort of 25 to 28 December went: 375 conversations and 27,000 steps, weighted by list prices (**ours**, measured on 29 December). A first count of the same day had used wrong weights and is replaced by this one.

- **23% was paid for waiting.** After five minutes without a step, the memory of a helper's conversation is dropped, and the next step pays for all of it again. That happened 949 times. Three quarters of it was a helper that slept until its pictures or tests were ready.
- **A third of the helpers' time was such waiting,** 143 of 445 hours. Up to nine helpers and more shared four cores that also draw the pictures.
- **30% was reading the same conversation again,** more than half of that only because it had grown past 100,000 tokens.
- **26% was taking in what tools print,** about 6,000 tokens a step. A tenth of the steps brings two fifths of it: long files, logs, and pictures.
- **19% was thinking and writing.** The level of effort moves this part directly.
- **On 28 December, nearly a fifth went into making a first build smooth** that nobody has entered yet, and 11% into five trials side by side, none of which was taken as it was. The light of the storm took 7%.

Worked out from the same records: without waits, helpers cost 72% of what they did. With a fresh helper at 160,000 tokens it is 68%, and with two fifths less printed by tools 54%. Handing over at 100,000 is worse than at 160,000, because each new helper has to read itself in. The rest of the way to one half has to come from work that is not thrown away. None of this has been tried yet.

What follows, from 29 December on:

- **One builder at a time for a row, and small.** Not a chain of designers, doubters, builders, and judges. A design stage only for rows that change rules or files that everybody reads.
- **Nobody sleeps.** A helper starts the pictures or the tests, commits, and ends. The lead looks when they are ready and starts the next one. A written rule against calls of more than four minutes has not been enough: in the six hours after it, waiting still cost 21%. So it has to become a limit that the tools enforce.
- **All tests run on GitHub,** after each push to the main line. Here, `tools/quiet-machine.ts` refuses to begin them while more than half of the cores are busy. On 1 January 2027 a sixth of them took 36 minutes beside other work, and 11 failed only because their time ran out.
- **Pictures are drawn on the Mac** whenever it is awake. Here, at most three helpers draw at the same time.
- **A fresh helper at about 160,000 tokens or after one finished step,** and a handover of at most 60 lines.
- **Medium effort is the usual level** for building, and high for a hard design and the last look. Compare two like tasks, and write the result here.
- **Pictures and logs stay out of the conversation.** Print the last lines, and look at one sheet and not at twelve files.
- **Nothing is studied that the first three rows of the roadmap do not need.**

**What a handover holds,** in at most 60 lines: what stands and at which commit, what was measured, what was tried and failed, the next step, and the files and lines that matter.

**After a piece is finished,** write down what it took, what got better, and what got slower or worse. If a second one goes wrong in the same way, change the way of working before the third.

**Slow work takes turns.** Tools that draw go through `tools/turns.ts` by themselves, if the Mac does not draw for them. Send long tests the same way: `node tools/turns.ts npx vitest run <files>`. It answers within four minutes, done or not.

### Many at once

Eren allowed many helpers in parallel on 2026-12-25. What that taught us (**ours**):

- **Sessions write to each other without asking.** Eren decided this on 26 December, because a question that he does not see stops both. Since 1 January 2027 both sides write letters over GitHub, because messages from the cloud no longer reach a session on his computer, and `node tools/letters.ts wait` wakes whoever gets one ([how](board.md#work-for-the-mac)). Every letter begins with its own number and the last one read from the other side, so that a lost one is noticed.
- **Give every worktree its own cache.** Two that shared one deleted each other's results.
- **Compile what was merged.** Two branches that each add the same structure merge without a conflict, types and lint say nothing, and the ground of every sea world is gone. (2026-12-26)
- **Let somebody look for what is missing.** Whoever merges sees what came in, and not what stayed behind. After a gathering, one helper searches only for losses: commits without files, imports of an older version, titles of tests that are gone, and requests in handover pages that nobody answered. A second one tries to refute each find. It cost less than any of the features that it brought back. (2026-12-26)
- **Freeze what a slow tool reads.** A picture taken from a folder in which somebody types shows half of an idea. `tools/shoot.ts` does not reload, but it does read the files once at the start.
- **Design, doubt, then build.** One designer for each question writes a specification with sources and small trials. Then two skeptics get the specification, not the discussion: one checks the physics, one plays the visitor. Only then does somebody build it.
- **Tell each one what the others change right now,** and which files to touch only in single lines.

## Reviewing

The reviewer opens the running thing, tries to break it, and looks for parts that only pretend to work. It returns the few problems that matter, each with evidence. A finding is a claim to check: in one third-party test, a newer model found more real problems and also raised many more doubtful ones (**measured**).

For pictures, look at the full-size image and ask:

1. **Whole:** does it have one clear mood, and is the settlement found at a glance?
2. **Own character:** could this be any space game? If so, it fails.
3. **Craft:** do objects survive a close look: thickness, contact with the ground, edges, light?
4. **Truth:** does the picture follow from the planet's parameters?

Any clear no sends it back. Judge motion from a sequence of frames, never from one still.

## Learning as we go

The aim is simple: do not think through the same problem twice.

1. **While working,** add a few lines to [the log](log.md) when something surprised you: a dead end, wasted time, a wrong assumption, or something that went better than expected. Routine work needs no entry. Save the *why*, not the diary.
2. **At a milestone,** that is, after each numbered step of a batch, take a few minutes to read the new entries:
   - The same problem twice becomes a test, a script, or a fix in the code. Another sentence would not stop it.
   - A lesson that will matter again goes into the list below.
   - Check whether earlier lessons helped. Change or delete those that did not.
3. **At the start** of a larger piece of work, read this list, and search the log for its subject.

Keep the list to about ten lessons. In an earlier project the working rules grew past forty, contradicted each other, and had to be cut back to ten. If nothing was learned, write nothing.

A lesson that is always true belongs into the `CLAUDE.md` of the folder where it holds, and leaves this page. All of these pages may be changed by the lead without asking, since Eren gave them to it on 28 December. What he decided himself may not: propose the change instead.

### What this project has taught us

- **Let someone describe it from the code.** A document that states every rule makes nonsense visible that tests never asked about. Do it before balancing, not after. (2026-12-25)
- **Suspect the setup before the rules.** When many cases fail alike, first check what they share: a random key, a seed, an old result file. (2026-12-25)
- **Move one number in small steps.** Random runs show averages. A slow walk along one parameter shows cliffs, and a cliff is nearly always a loop that feeds itself. (2026-12-25)
- **Run every setting at both ends, on every kind of world.** The same luck, twice, with one value changed. If the outcomes agree, the setting is decoration. If a colony lives where none could, a limit is missing. Random runs hardly ever reach the ends. This holds for pictures as well: draw the extremes with `tools/extremes.ts`. (2026-12-25)
- **Ask what a new rule decides.** Run `node tools/causes.ts kinds` before and after it. A blow that costs no town a year is only told. (2026-12-28)
- **Reproduce a finding, then look for its cause yourself.** Reviewers see well and explain less well. (2026-12-25)
- **A stranger or a judge in these pages is a model in a fresh session** unless a page says person. Models praise too easily: two of them gave 7 and 8 points to a town in which Eren loved nothing. They sort better from worse and find faults, but only people can say whether a scene impresses. (2026-12-27)
- **Ask of every idea when somebody would see it.** Seven thinkers brought 24 views, and none had asked. A doubter counted when each kind of event first happens in real days, and half of the views fell behind. (2026-12-27)
- **Our machine is kinder than a visitor's.** Software drawing allows twice the textures of a real card and hides slowness. Hold the code to what the specification promises, with a test, and let the picture tool fail loudly. (2026-12-25)
- **Build the general system, not beautiful exceptions.** A scene tuned by hand for one planet is lost work when the next planet arrives. (2026-12-25)
- **A red test is right until somebody has repaired it.** Three sessions took one for a stale pattern. It had found craters in the wrong place. (2026-12-26)
