# Work that is kept but not in the page

Some branches ended in a state that nobody could merge, or that was left out on purpose. Their commits are part of the history of this branch, but their changes are not in the files: the merge that brought them here kept the tree as it was. `git show <commit>` shows each one, and `git diff <commit>~ <commit>` gives its patch.

Do not merge these branches again, because Git takes them for merged. Take a change by hand, look at it in a picture, and then remove its row here.

| Commits | What it is | Why it is not in | What to do with it |
|---|---|---|---|
| `7528282` | Waves of spray where a sea or ice meets cliffs, and ridges, bands, and domes in a deep shell of ice (`src/view/spray.ts`, `shell.ts`) | Nobody has seen a picture of it, and the ice of `f4ba825` came in between | The spray belongs to the storm at the shore. The shell of ice can wait |
| `792cf11` or `f8ee961`, `158bc60` | While years pass, only the shadows of what has changed are drawn; each copy chooses the mesh of its shadow by its own size | 16 conflicts, and no picture or measurement on a graphics card | Worth taking when the frame gets its next look on a real Mac |
| `fee7492` | People who live in their rooms: a class that gives each lit room a household (`src/view/indoors.ts`), and `letLive` in `shown.ts`, which turns power, food, and wind of the record into temperature, tiredness, and drafts | The trial tree of the 3D session, unfinished, and older than beds and acts | A start for scene 2, and not a patch. See "People at home" in `objects/HANDOVER.md` for the recipe with bones |
| `1cbc754` to `eef2385` | A fourth eye, for rays and magnetic fields (`src/view/strands.ts`, `unseen.ts`), with a test and a decision that needs a new number | Eren has not seen its new version ([picture](../look/unseen.jpg)). It needs 16 textures, and its lines are built anew in 0.1 s whenever the star moves | Wait for his look. See [the handover of the look](../look/handover.md) |
| `2534275` | A budget for each picture, 3 million triangles and 260 calls, with a test (`tools/cost/budget.ts`); a cheaper ground shader; near ground that works out only the strip that comes into view | Written on an old state, and never run on this one | Take the budget and its test. The near ground has been solved in another way since |
| `bf50b4b` | The pace chooses the size of the picture for everybody | Small pictures leave rows of dots while the eye moves | Wait for a look on a real Mac. It is one line in `src/app/visit.ts` |
| `08654da`, `e83449a` | The south pole of the Moon as a preset | There is no rule yet for a ridge that is almost always lit, nor for a planet with a home world in its sky ([decision 0028](../decisions/0028-one-entry-per-thing.md)) | Build the two rules first, then the numbers are ready |
| `eef0276` | A common hall where a town meets | It looked like a second school | Give it a design of its own if it is wanted |
| `fb82347`, `d268e07` | Fine dust in people's lungs, and a water main that freezes and bursts | Their effect was no larger than chance in 96 paired runs | Nothing. They are kept as a record |
| `d67657f`, `320547a` | Diary of the extension drill | Its findings are in decision 0028 and in `docs/opportunities.md` | Nothing |
| `21454b56`, `bfb2533e`, `731849f1`, `c2bf7836` | Four trials in the rules: a land that strikes, votes that follow from what a town lived through, loads for the ships, a sea that turns green | Each holds only in part, and three call themselves rules 21 | Take the parts named in [five trials](five-trials.md), one after the other |
