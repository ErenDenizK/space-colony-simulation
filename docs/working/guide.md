# Working guide

For whoever writes a task for this project, and for the session that carries it out. The [board](board.md) shows who works on what right now and which older rules no longer hold. It holds what is known about the models, how to brief and review, and what this project has taught us. It is meant to change: see [Learning as we go](#learning-as-we-go).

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

### Many at once

Eren allowed many helpers in parallel on 2026-12-25. What that taught us (**ours**):

- **Sessions write to each other without asking.** Eren decided this on 26 December, because a question that he does not see stops both. The rule in `.claude/settings.json` did not stop the question in a cloud session that was already running. So the lead writes [work for the Mac](board.md#work-for-the-mac) on the board and pushes, the Mac session watches the branch, and it answers with messages. Every message begins with its own number and the last one read from the other side, so that a lost one is noticed.
- **One worktree, one branch, one builder.** Nobody writes into the folder of another, and one session merges, one branch at a time, with all tests after each. Give every worktree its own cache. Two that shared one deleted each other's results.
- **Compile what was merged.** Run `npm run shaders` after every merge that touches `src/view/shaders` or `src/view/eyes`, and before every push. Two branches that each add the same structure merge without a conflict, types and lint say nothing, and the ground of every sea world is gone. (2026-12-26)
- **Let somebody look for what is missing.** Whoever merges sees what came in, and not what stayed behind. After a gathering, one helper searches only for losses: commits without files, imports of an older version, titles of tests that are gone, and requests in handover pages that nobody answered. A second one tries to refute each find. It cost less than any of the features that it brought back. (2026-12-26)
- **Freeze what a slow tool reads.** A picture taken from a folder in which somebody types shows half of an idea. `tools/shoot.ts` does not reload, but it does read the files once at the start.
- **Design, doubt, then build.** One designer for each question writes a specification with sources and small trials. Then two skeptics get the specification, not the discussion: one checks the physics, one plays the visitor. Only then does somebody build it.
- **Nobody waits for a picture.** On 26 December, about half of the lead's time went into drawings, tests, and waiting, one after another. Drawing belongs to the session with a graphics card, long checks run in the background, and the lead goes on with something that does not need them.
- **The processor is the limit, not the helpers.** Four cores carry about six builders. With twelve, tests failed only because they took too long. Let one lock guard everything that draws, pass `--maxWorkers=2` to the tests, and ask with 6 seeds before asking with 24.
- **Tell each one what the others change right now,** and which files to touch only in single lines.
- **Tests stand in one line.** Seven runs at once took forty minutes each, and some never began. The same runs one after another, with three workers and a high priority, took two. The full suite belongs to GitHub.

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
3. **At the start** of a batch or a new context, read this list and the latest log entries first.

Keep the list to about ten lessons. In an earlier project the working rules grew past forty, contradicted each other, and had to be cut back to ten. If nothing was learned, write nothing.

A lesson about how to work may be changed freely. The owner's decisions and the limits in a task may not: propose the change instead.

### What this project has taught us

- **Let someone describe it from the code.** A document that states every rule makes nonsense visible that tests never asked about. Do it before balancing, not after. (2026-12-25)
- **Suspect the setup before the rules.** When many cases fail alike, first check what they share: a random key, a seed, an old result file. (2026-12-25)
- **Move one number in small steps.** Random runs show averages. A slow walk along one parameter shows cliffs, and a cliff is nearly always a loop that feeds itself. (2026-12-25)
- **Run every setting at both ends, on every kind of world.** The same luck, twice, with one value changed. If the outcomes agree, the setting is decoration. If a colony lives where none could, a limit is missing. Random runs hardly ever reach the ends. This holds for pictures as well: draw the extremes with `tools/extremes.ts`. (2026-12-25)
- **Reproduce a finding, then look for its cause yourself.** Reviewers see well and explain less well. (2026-12-25)
- **Hand the running page to a stranger early.** After a few hours, the builder no longer sees what cannot be understood. (2026-12-25)
- **A stranger or a judge in these pages is a model in a fresh session** unless a page says person. Models praise too easily: two of them gave 7 and 8 points to a town in which Eren loved nothing. They sort better from worse and find faults, but only people can say whether a scene impresses. (2026-12-27)
- **Ask of every idea when somebody would see it.** Seven thinkers brought 24 views, and none had asked. A doubter counted when each kind of event first happens in real days, and half of the views fell behind. (2026-12-27)
- **Our machine is kinder than a visitor's.** Software drawing allows twice the textures of a real card and hides slowness. Hold the code to what the specification promises, with a test, and let the picture tool fail loudly. (2026-12-25)
- **Build the general system, not beautiful exceptions.** A scene tuned by hand for one planet is lost work when the next planet arrives. (2026-12-25)
- **A merge without a conflict can still break the page.** Seven times in one night, two branches fitted together as text and not as a program. Compile every program (`npm run shaders`), run the tests of what was touched, and look at it from the hill, from above, by day, and in the evening before a push. (2026-12-26)
- **A red test is right until somebody has repaired it.** Three sessions took one for a stale pattern. It had found craters in the wrong place. (2026-12-26)
- **Plan for the narrowest thing.** With a dozen agents, that was memory for browsers and the two hours of baking all objects, not ideas or code. Give each agent one browser, gather changes that bake everything, and ask for waiting messages in every round. (2026-12-26)
