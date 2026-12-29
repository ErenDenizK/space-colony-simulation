# The simulation core

Planets, colonies, and why things happened. Plain data in, plain data out. [The architecture](../../docs/architecture.md#the-simulation) explains it, and [the model](../../docs/model.md) lists every assumption.

- **The same result everywhere.** No clock, no page, no `Math.random`, no import from `src/view` or `src/app`. Use `math.ts` instead of `Math.sin`, `Math.exp`, `**`, and the like, because browsers differ. ESLint guards this.
- **Luck is looked up by what it is for** (`random.ts`): the seed, a system, a person or thing, and a date. A new use gets a key of its own. Then a change moves only what follows from it, and two futures can be compared.
- **Stocks change only through `move()`.** Nothing appears or vanishes.
- **Every event names its causes,** and a person knows only what somebody there could know.
- **If any colony lives differently afterward, the rules have changed.** Raise `RULES_VERSION` in `colony/engine.ts`, add the way from the version before to `UPGRADES` in `colony/upgrade.ts`, and run `node tools/shared.ts fixture`. Collect such changes into one version. If nothing should change, prove it with `node tools/same.ts <worktree of the commit before>`.
- **What only the picture needs is stored, and no system reads it** (`test/core/record.test.ts`).
- **Units in names,** and each number is sourced, derived, or assumed.

**Before a new rule:** ask what it decides. The council repairs almost everything, so only what nobody there can make, buy, or repair turns a fate. Compare many lucks and never one pair, on worlds with ships and without. Write the limit down before you measure ([what five trials showed](../../docs/working/five-trials.md)). `node tools/causes.ts kinds` says which kinds of events ever cost a town its life.

**Move a number in small steps, and to both ends.** Random runs hide cliffs.
