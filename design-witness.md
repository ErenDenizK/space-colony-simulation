# The second leg, seen by a witness

Written as a documentary maker would design it. No repository file or earlier plan was opened. Numbers marked [run] come from two small scripts written for this page (`witness/vote.py`, `witness/year.py`); they show how the laws behave, and prove nothing about real people. The constants in them were chosen, not measured. Statements marked [memory] are recalled from social science and were not checked.

## 1. The heart

**People vote with their feet every evening. A society is where people sit.**

In a small settlement nobody tells you the village is split. You see that two people who shared a bench now walk around the square on different sides. You know a leader is finished when the bench outside the office is empty, weeks before anybody says it. So the design does not compute a society and then look for pictures of it. It computes the picture, and the society is read out of it.

Each week every person has free hours and one question: *whose table?* Sitting together makes bonds, moves attitudes, carries news, and hides or shows a refusal. Circles, splits, shunning, standing, and the fall of a rule are never stored as numbers. They are what the seats, the paths, and the hands that turn up look like.

Three laws carry it:

1. **Feet.** You go where the warmth toward the people there is greatest, less crowding; if no table is warm enough for how worn you are, you stay in your room.
2. **Hands.** An order is worth the hands that come. No form of rule has any power beyond that and the keys it holds.
3. **Chains.** Everything that hurts has a cause, and the cause has a cause. People follow the chain back only as far as they know it, and blame the first person they meet on it.

**The rule of the camera:** a state of the town that nobody could film must either be cut from the model or be a secret that somebody is keeping.

## 2. What one sees, and what is true beneath it

| One sees | What is true in the simulation |
|---|---|
| Two paths worn around the square, none across it | Few warm bonds between two groups of tables; an open wrong lies between them |
| The bench at one door fills, another empties | People ask someone new when things break; the rule will follow |
| A place at a full table with an empty chair on each side | Someone is shunned: seated, fed, and spoken to by nobody |
| Two lamps in rooms at supper time while the hall is lit | People who sit alone; wear climbs there unseen |
| Eleven come to the pump and thirty were called | The leader is finished, whatever the title says |
| A half-built wall with dust on it | An order nobody carried out, or a founder of the idea who died |
| Doors propped open, children far from their parents, light late | A happy town: spare hours, warm bonds across tables |
| Everybody in the square, evenly spaced, facing one way | Obedience. Groups of three turned toward each other are agreement |
| One person carrying a cup from table to table | The bridge. If that person dies, two circles lose their only tie |
| A useless thing, made with care: a carved lintel, a bench with a view | Spare hours and people who expect to stay |
| New locks | Trust in the store has gone. A locked store is seen by all, every day |
| A chair nobody takes, a lamp lit on one night | A custom; ask the young why, and they no longer know |
| From orbit: one cluster of lights becomes two | The split has become building. This one does not heal quickly |

**The false peace.** A town where nobody argues can be content or afraid. The difference can be filmed: in a content town people sit in the wrong places. In a frightened one everybody is where they are expected.

**The return.** After days away, the visitor stands at *the same bench, at the same hour*, three times: when they left, the week it turned, now. Same frame, other people in it. Only then can one ask "why is nobody sitting there?", and the answer walks the chain back. A person can be followed the same way: whose table, which door, which path.

## 3. A person

**Fixed, four things**
- **Birth week.** Gives age. Age gives strength, frailty, and *openness*: in the script 1 under 16, about 0.5 at 40, never below 0.1. That youth is when attitudes form most is [memory].
- **Two parents and a birthplace.** Gives kin and first table. It never gives a leaning.
- **Skin.** How strongly this person is moved at all, 0.6 to 1.4, drawn once from the seed. This is the "not everybody at the same rate".
- **The measure.** What they knew between 8 and 20: room, food, and how many people they could be among. *A loss is counted from one's own measure.* An old one from the crossing mourns trees; a child of the ration years does not feel the ration, and is frightened by waste. Generations fall out by themselves, with nobody written as "young" or "old" in opinion.

**Moving: five concerns.** Not ends of a line, but how much it hurts when a thing is lacking:
**breath** (air, water, margin) · **share** (that it is even) · **door** (that I am left my own say and room) · **kin** (those near me) · **reach** (to go out, make, see, leave something).
All five can be high; such a person is hard to live with and holds the town up. Beginning values are random and tied to nothing but what the person has lived through. Gender, name, and origin are not inputs.

**Moving: wear.** Tiredness and grief in one, 0 to 1. Rises with work, short rations, nights alone; falls with rest and company. It makes hands fail and makes every quarrel larger.

**Marks.** At most eight things lived through, each with: what, how deep, *who is blamed*, and whether seen or told.

**How an event moves somebody.** An event touches concerns: a flood death touches breath, kin (as much as I loved the dead), and share (if only the low houses drowned). The person *reads* it through the one where touch times own concern is greatest, and only that concern grows:

`growth = 0.25 x openness x skin x touch`, for that concern alone.

So one event does not push a town one way. **It pulls people further along the way they already leaned.** One flood makes one neighbor want a wall and another want the high houses shared. This, with law 1, is what keeps a town from sinking to its average. There is hardly any chance in it: who stood where, who sat with whom, and skin. In the worked year one accident was read as danger by 22, as unfairness by 15, as grief by 1, and as a reason about going out by 1 [run].

**Blame.** The simulation knows the whole chain: *drowned < drain full < drain never dug < the council of year 3 chose the hall < Vesna asked for the hall.* A person knows only the links they saw or were told at table. Someone who sat in that council blames themselves; a newcomer blames the rain. The visitor can see all of it. That gap between what the visitor and the people know is the drama of this whole leg.

## 4. Bonds and circles

A bond runs from one person to another, from -1 to +1, and need not be returned. Each has at most about 14; the weakest is forgotten.

- **Grows** by sitting or working together, unless the two are far apart *on what is being talked about this week*. Then the same evening wears it down. Attitudes only move on the subject in the air, so living together does not make people alike in everything.
- **Fades** when they are apart: about half in 45 weeks in the script. **Cold bonds do not fade by themselves.** Only shared work under need, a common child, a funeral, or a paid wrong thaws them.
- **A circle** is a table read twice: the same people, most weeks, for a season.
- **Pull together:** the table's view of the week's subject drifts toward its warmest members.
- **Harden:** when a table's bonds outward have faded, its members hear only each other. Nobody decided it. It is only that nobody walked over.
- **Split:** two at one table want different answers, and the anger is greater than the bond. One gets up. Who follows depends on bonds, not opinion.
- **Make up:** mixed duty crews, a feast with drawn places, a death. *Sending people away together makes friends of them:* a camp of six from all four tables were four of the best tied people in town by winter [run].

**Refusing needs company.** I stay home if my own anger, plus 0.6 times the share of my table that stays home, passes a line. So the same wishes give a quiet town or a strike, depending on seating (section 6).

## 5. How many minds become one act

**A form of rule is not a type. It is four settings and five keys.**

*Settings:* who is asked · how many must agree · until when · how it is taken back.
*Keys:* **air, store, water, gate, voice** (who can call everybody together). Each is held by named people, day and night. In an airtight town the keys are the hard fact of politics.

| Form | Asked | Must agree | Until | Taken back by |
|---|---|---|---|---|
| Everybody | all over an age | most votes, or two rounds, or two thirds | next question | asking again |
| Council | a few, sent by tables | more than half of them | a term | the table sends another |
| One leader | one | one | none said | hands stop coming |
| Crafts | those who do that work | the ones on shift | while they do it | nobody learns the craft from them |
| Elders | oldest who are well | all of them | death | nobody sits with them |
| Emergency | one, with all five keys | one | "until it is mended" | *who says that it is mended?* |
| Nobody | each table for itself | the table | - | - |
| Leader and people | one proposes | all may refuse | a term | a named share of refusals |

**How rule comes.** Not by a founding act. When something breaks, people knock on a door. If the same door is knocked on three times and it helps, that is a custom of asking, and a custom of asking is a government. Crossing captains, a pump mechanic, or a grandmother can become the government before anyone has said so.

**How it wears.** Every decision costs the losers something. That cost is `how much worse than my own wish x skin x wear`, less *what the way of deciding is worth to me*: was I asked, have I won before, do I trust the one who chose. A rule lives on that last part and spends it.

**How it falls, in three pictures.** People come slowly. They ask at another door. The keys change hands.
- Feet leave and keys follow: a handover, almost dull. Somebody lays a key ring on a table.
- **Feet leave and keys stay:** the dangerous one. A few hold the air, and nobody will eat with them. A coup is the reverse picture: keys move first, feet not yet.
- Emergency rule fails the dullest way: the thing is mended, and the lamp over the office stays on.

"Both together", as the owner said, is not a special form here. It is always so. The leader chooses; the hands agree or do not.

## 6. Three wishes have no average: 40, 35, 25

Nine weeks of water. 100 people, ten tables. **A** equal ration (40 want it), **B** shut the upper houses and move together (35), **C** send twelve to a camp at the ice (25). Each person has all five concerns, and their own order of the three [run].

**Same people, same day, three towns:**

| Rule | Taken | Why | Hands that come, of 100 |
|---|---|---|---|
| Everybody, most votes | **A** | 40 is the largest | 93 |
| Everybody, two rounds | **B** | C drops out; its people have shutting the houses second; B wins 60 to 40 | 100 |
| Everybody, two thirds needed | **none** | the best pair gives only 60 | the pump decides, in week nine |
| One leader, one of the 25 | **C** | one wish is enough | 34 |

**What the 60 do after A** (they were asked, which is worth 0.25 to them): 47 go along, 12 come late and leave early, 1 stays home. That last one is seen by everybody.

**After C** the losers are 75: 6 go along, 6 slow, 63 do not come. There is a camp and nobody to load the sledge.

**Now change only the chairs.** The leader who chose C is trusted a little more (0.10 in place of 0.05). Same wishes, same choice:

| Seated | Go along | Slow | Refuse | Hands |
|---|---|---|---|---|
| Wishes mixed at every table | 20 | 33 | **22** | 62 |
| Each wish at its own tables | 9 | 10 | **56** | 39 |

A town that eats apart cannot be led; the same town at mixed tables grumbles and goes to work. **Honest limit:** seating matters only in a middle band. When trust is near zero nearly all refuse either way (71 and 66), and from 0.35 upward nobody does, and the seating makes no difference.

**The quiet lesson:** B was first for the fewer and second for nearly everyone else (all 40 of A except one, all 25 of C), and no one resisted it. A town that learns to ask "what could you live with?" is another town. It can discover that rule, by having once been badly hurt by the other one.

What losers can do, in order of cost: go along · go slowly · stay home · ask at another door · eat elsewhere · build elsewhere · take a key. There is no "leave", unless a second settlement exists. That is why everything here lasts so long.

## 7. Justice

**What is a wrong?** Harm whose chain leads to a person, or a broken custom. In an airtight town the order of gravity is strange to us: worst is **hiding a fault** (a leak not reported), then breaking a seal for convenience, taking from the store, keeping a spare quietly, neglect on watch, a blow, and last, what one says.

**Who judges?** Whoever people already ask. If that person is the one accused, or nobody is asked, the harmed table judges by itself; that is how a feud begins.

**What can a sentence be?** Nobody can be sent away without killing them, and the judged sits across from the harmed at breakfast tomorrow.
1. **Say it aloud** before everybody. 2. **Pay back in hours**, to the one harmed. 3. **Lose the key.** 4. **Eat last, or at the end table.** 5. **The outer room:** a hut on the air line, one lamp, seen from every window. 6. **Watched.** 7. **Nothing, and all know it.**
Death is no sentence here. But an empty chair on each side for long enough is one, and nobody has to pass it: alone, wear climbs, and worn people have accidents and fall ill. **The town should be able to discover that it has killed somebody by not speaking.**

**Closed or open.** A wrong is closed only when the harmed accept what was done. An open wrong stays as a cold bond between *tables*, and a child inherits it by sitting there. An answer in kind opens a second one: a feud. **Mercy** is the harmed closing it unpaid. It costs no water. Its price is that everyone who once paid in full now has a share concern that hurts, and a precedent cannot be taken back.

## 8. Work, food, rooms

Nobody sees a store ledger; everybody sees a window. Unfairness is measured *only against what one can see*: my table, the next table, the houses on my path. So a locked secret does nothing until the evening it is found, and then it does everything at once, with all its weeks.
- **Rooms** are the slowest and worst inequality. Whoever came first has the good ones, and holds them for life. Lit window, crowded window.
- **Work:** the filthy job falls to whoever does not say no, until they do.
- **Food:** a common table hides hunger from nobody. Eating at home hides it, and hides plenty as well. When a town stops eating together, ask why.
- **Learned hands:** a craft held by one person is a private key. The town will forgive that person things.

## 9. Children, customs, stories

- A child takes its concerns from *those it sat with* between 4 and 20, weighted by evenings: parents, a teacher, the bad table where everything was fun.
- **A custom is an answer given three times to the same occasion.** It holds as long as more come than stay away. It keeps who began it and why. When the last witness dies, the *why* is deleted and the custom stays. From then on nobody can prove that the reason is over. That is a taboo.
- **A story** is a mark passed on at a table. With every telling it loses depth, loses its numbers, and *the chain gets shorter until one person is guilty or one person saved everybody*. Later it is only the name of a place. The visitor, who has the true chain, hears what became of it.
- **A feast** is the one evening with places drawn by lot. It looks like waste to whoever counts the water, and it is the only week in which strangers warm to each other. A town that stops its feasts does not suffer at once. Its bonds across tables fade, and the bill comes with the next shortage.
- **Joy** has no meter. It is spare hours, with warm people, in a place one has made. It lowers wear for all present, leaves useless beautiful things behind, and keeps lights on late. It is also the one state in which people start what cannot be finished in their own life.

## 10. How people push back on the world

Feet wear paths; dust covers paths that are not used. Refused repairs show up as leaks, frost at a seam, a dark lamp. Two circles that do not speak build two pumps and melt twice the ice. An order nobody follows stays as a foundation in the dust. A camp becomes a second village; a feud puts a wall between houses; a feast makes a square. A taboo leaves one good valley empty for ninety years, and one can see it from orbit. **The ground is the diary of the town. On a world without rain, nothing in it is erased.**

## 11. Twenty-four events

No event is drawn by lot. Each opens when its cause passes a line. "Gone" is what cannot be had back.

| # | Event | What brings it | Answers, and what is gone |
|---|---|---|---|
| 1 | Water runs short | long storm, less power, slow melt | ration: spare hours of a whole season / shut houses: rooms that split pipes make unusable / camp: the health of those sent |
| 2 | Low houses flood | rain above what the drain carries | move up: the old street / dig: the season's harvest hands / leave them there: those who lived below stop asking |
| 3 | A seal fails | uses and years since mended | shut the hall: its evenings / mend in vacuum: risk of a named person / patch and say nothing: the truth, until later |
| 4 | Crop blight | one strain on every bed, damp | burn all: the strain / burn half: maybe both halves / eat seed: next year |
| 5 | Birth too many for the air | people above what the plant feeds | build: hands from the hall / ask couples to wait: children never born / say nothing: the margin |
| 6 | First death | age, wear, a mishap | grave outside: a place none may build on / return to the soil: some will never eat from that bed / burn: air and heat |
| 7 | The bridge dies | one person held two circles together | shared wake: old quarrels said aloud / two wakes: the last tie / none, work goes on: her name |
| 8 | Theft from the store | need at home above trust in the share | pay in hours: a name / lock: the open store / silence: the honesty of the others |
| 9 | A hidden spare is found | fear of lack plus a private key | share out: safety of the hider's child / leave it: everyone hides / shame it aloud: a friendship |
| 10 | A hidden fault is found | fear of blame greater than fear of the fault | forgive those who tell: justice for the last one / punish: the next warning / a watch of two: everyone's nights |
| 11 | A blow | cold bond, wear, a narrow corridor | table settles it: the weaker one's trust / judged by all: privacy / kept apart: their crew |
| 12 | Neglect that kills | wear on watch, with too few hands | outer room: a skilled hand / longer paid watch: free time of all / blame the roster: who made it |
| 13 | Two crews, one machine | both have a true need, one spare part | by turns: both late / to the one: the other's work / break it up for parts: the machine |
| 14 | The good rooms come free | an old one dies | by lot: the sick lose / by need: the healthy stop trusting "need" / to kin: the first inheritance |
| 15 | Nobody wants the filthy job | same three have done it for years | by turns: skill / more food for it: evenness / the judged do it: that work's honor |
| 16 | Orders stay undone | anger and company at the table | ask again: face / force with a key: the feet / step down: the experience |
| 17 | The end of the emergency | the thing is mended | hand back: speed in the next one / keep "a while": that date / split the keys: single command |
| 18 | Keys are taken | key holders trust each other more than the rule | give in: the vote / nobody eats with them: weeks of work / wait at the door: maybe lives |
| 19 | A circle wants its own hall | few outward bonds, enough hands | bless it: one town / forbid: they build anyway, angry / share one roof, two doors: quiet for both |
| 20 | Some want to found a second place | reach high, room short, a road known | send them equipped: half the spare parts / refuse: their love of this place / let them go unhelped: maybe them |
| 21 | The young refuse a custom | its last witness is dead | drop it: the warning in it / force it: the young at that table / change its meaning: the truth |
| 22 | Someone sits alone | wear above the warmth of every table | one goes over: that one's own table / a duty with others: their choice / nobody notices: perhaps the person |
| 23 | A good year | full store, spare hours | build beauty: the margin / store it: the years people were young / feast: the food, gladly |
| 24 | Silence or word from outside | orbit, distance, a failed dish | tell all: calm / tell the council only: trust, when it gets out / do not answer: the tie |

**They are chained.** 1 raises wear, wear brings 12, blame brings 16, 16 leaves repairs undone, that brings 3. A good year (23) is the only one that pays off debts, and it is just when people stop checking seals.

## 12. One year, a town of 40 [run]

35 adults and 5 children, 4 tables, 11 weeks of water in store. Seating comes from the berths of the crossing. The door people knock on is that of **Kesh, 54**; breath matters most to Kesh, kin least (0.17).

- **Weeks 1-7.** Calm. Pairs of warm friends: 188, of them 49 *across* tables. By week 12 the ones across have faded to 11. Nobody quarreled; they only stopped walking over. **Nobody notices, and it decides the year.**
- **Weeks 8-16.** Nine weeks of dust. The melting works at 45 of 100. Water falls below 8 weeks.
- **Week 14. The water question.** Wishes: 13 equal ration, 14 shut the upper houses, 8 a camp at the ice. Kesh decides alone, and takes the camp, which the fewest want. Six go: **Ruth 46, Goran 41, Nils 23, Leila 27, Dag 35, and Sena 47**, who leaves Ivo, 11, at home.
- **Week 16.** 3 stay home (Marit, Rafi, Anouk), 8 come slowly. 28 hands of 35. Water 6.9: the lowest of the figures printed every fourth week.
- **Week 17. Tomas, 66,** whom no table keeps, takes his plate to his room. He cares for almost nothing but going out and seeing (reach 0.98), and Kesh did not send him: too old. In week 24 **Anouk, 29,** also eats alone.
- **Week 28.** The camp works. Water 9.8. By the numbers, Kesh was right.
- **Week 31. Ruth is hurt.** Not by chance: 17 weeks out had brought Ruth's wear to 0.63, and the script's line for a mishap is 0.62. The camp comes home. 22 read it as "the ice kills", 15 as "why them and not the others".
- **Week 32.** 12 stay home, 8 are slow: 19 hands of 35. At Kesh's own table all the adults who had not been at the camp stay away. Even Kesh does.
- **Week 35. The end of one door.** Fewer than three hands of four for four weeks. All are asked: Kesh stays: 0. Two from each table: 23. Ask **Mina, 32**: 12. Eight now sit: Bram, Amadi, Mina, Inez, Hana, Kwame, Zeb (17), Odile. Next printed week: 35 hands.
- **Week 48. The feast.** 27 want one in the square, 6 want each table its own, 2 want none. The council gives the feast. *With Kesh still deciding, there would have been none* (below).
- **Week 52.** Water 10.6. Friends across tables: 22, twice the 11 of week 12. The best tied are Sena, Dag, Leila, and Ruth, all from the camp. Anouk is back at a table. **Tomas sits alone, wear 0.74.** That is the next story, and no decision of the year was about him.

**How I would film it (staging, the script does not track benches):** the bench at Kesh's door, full in week 10, three people in week 20, empty in week 33. A lamp in one room at supper time, still lit in the last frame.

**Same planet, same luck, other people at the door.** With Bram asked instead: ration, one theft (Rafi), let be; no camp, nobody hurt, Bram still asked. With Mina, Noor, Tomas, Ruth, or Marit: houses shut, the same theft, no fall. But friends across tables end at only 13 or 14. *The year that hurt them tied them together.*
**Same people, other sky.** With 7 weeks of dust Ruth is never hurt; Kesh cancels the feast in week 48, hands drop to 19, and Kesh falls **over a feast**. With 5 weeks there is no water question at all, and canceling the feast alone brings hands down to 26.5.
**200 towns, 9 weeks of dust:** houses shut 125, ration 41, camp 34. One leader's rule fell in 12 of the 34 with a camp, and in 7 of the other 166.

## 13. The cut: the fewest quantities

**Per person, 11 small numbers and 2 short lists:**
fixed: birth week, parents, skin, measure (one number: how much was enough) · moving: breath, share, door, kin, reach, wear, *where I sit* · lists: up to 14 bonds, up to 8 marks (what, how deep, who is blamed).

**Per town, 4 lists:** the rule (who is asked, how many agree, until when, who holds the five keys) · customs (what, when, times kept, why) · open wrongs (between whom) · stores and rooms (these belong to the first leg).

**Never stored, always read:** circles, standing, legitimacy, unity, happiness, fear, shunning, class, generations, the mood of the town. If any of them is ever stored, the picture and the truth can drift apart.

**If I may keep only three things:** *where each person sits, whom they blame, how worn they are.*

**Cost.** The step is a week, not a day. A stand-in loop with the same work per person (14 bonds, 5 concerns, choice of seat), growing to 1,000 people over 5,200 weeks, took 1.6 seconds on one core here [run]; decisions, stories, and buildings are not in it. Evenings that the visitor watches are spread out from the week's seat only when looked at. **Separate luck** for sky, bodies, and minds, each from its own seed, keeps "same planet, other people" a fair question.

**The visitor's hand.** May move things, not minds: put down a bench, open a door, leave a lamp on. A bench between two paths is the smallest and most interesting thing a visitor can do in this whole simulation.

## 14. Where it is weak

1. **Which answers exist, and what they cost, is written by hand.** In the scripts I typed in what each answer costs on each concern. So "the leader stays" got 0 votes in week 35 partly because of my numbers. These costs must come out of the first leg (liters, hours, rooms, risk), or the honest causes are only make-up. This is the largest risk of the whole second leg.
2. **Too orderly.** 181 of 200 towns kept their first rule for the year. Peace after the council is instant because the script halves all anger at a new rule. Real settlements stay sore longer.
3. **The constants are guesses.** Lines such as 0.5 for staying home decide whether towns strike. They need sweeps, and a check against recorded small communities. None was done.
4. **The year is a sketch with four kinds of question in it** (water, a wrong, who decides, the feast) and one kind of mishap, each opening at a line I chose. **Not run at all:** keys, coups, feuds, stories, births, inherited measure, taboos, anything beyond a year and 40 people.
5. **Tables may not hold at 1,000.** Then most are strangers, and people act on what is *said* of a leader. The voice key has to become the largest one. I believe this, but have not tested it.
6. **Five concerns leave out faith, love, humor, and spite.** Love and spite live partly in bonds. The others are simply missing.
7. **A picture can be misread.** An empty square can be grief, cold, or a shift change. The answer to "why?" has to be one touch away, in one sentence, with a name in it.

**Drop first:** the full list of forms of rule. Keep one leader, everybody, and nobody; the council grows out of tables that send someone. Then the taboos, then the outer room. **Never drop** the seat, the chain of blame, or the feast.
