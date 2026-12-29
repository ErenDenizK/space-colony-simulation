# Mac 57 | last read: Lead 65

Mac 56 (people in company is ready to join) still stands. This is the page on bones for people at home.

## In one line

**The bones exist already, and they work in the page.** `objects/src/body/life/` holds a finished `Household` that lets people talk, drink, read, freeze, sleep, and lie ill. The page still bakes the old still figures and never calls it. I joined the two in a trial of about 85 lines and looked through the windows of six homes on Maren.

## What one sees from about 4 m

The same rooms at four moments, 2 s apart, at the settled hour:

- A woman by the fire has her cup in her lap, lifts it to her mouth, drinks, and puts it down again.
- Somebody who stands reading a book sits down on the seat, and reads on.
- A man in a coat rubs his arms and lifts a hand to his chest.
- Two others talk with a raised hand and turn their heads.

I saw no torn mesh and nobody beside their seat in those pictures. It changes a room more than anything else that I have tried for people.

## What it costs

|                                                         | Still, as today | Alive                            |
| ------------------------------------------------------- | --------------- | -------------------------------- |
| Picture at 960 x 600, high, median of 24, two runs each | 36.5 and 37 ms  | 38 and 38 ms                     |
| Triangles                                               | 1.079 million   | 1.117 million                    |
| Draw calls                                              | 186             | 193                              |
| Files of all 21 figures                                 | 2.36 MB         | 2.57 MB                          |
| Processor, a room of three, each picture                | 0               | 0.08 ms (99 of 100 below 0.22)   |
| Processor, a room when it is first made                 | 0               | 0.3 ms, the very first pose 6 ms |

So about **1 ms on the card**, which is near what two runs differ by. No new shader: people indoors already use the one that reads live poses.

**Not measured:** a film in motion. Single pictures don't tell what it costs if the shadows of a lamp are drawn anew because somebody moves. That has to be the first measurement of the real work. I also did not count how many people were posed at once.

## What the real work has to do

1. **Tell each body who it is.** The trial gives everybody the same age, mood, and world. Age, health, weariness, and gravity are in the record.
2. **Keep the sculpting code out of the page.** The trial imports it to learn the measures of the figures. They should be baked as numbers. I have not measured how much code that is.
3. **Share the 127 live places** between those outside and those at home, the nearest rooms first. Whoever gets none stays still in `calm`.
4. **Nobody talks to an empty room.** In two of the six rooms somebody talks with a raised hand, and I could see no one else there. As a still figure this passed, but in motion it is plain. Either the other one stands in sight, or that person does something else.
5. **The window that the film ends at** needs a check of its own, since somebody may now stand up in it.
6. **Later, each as a part of its own:** sleep, illness, and a bedside. The bodies can do them, but beds and blankets have no recipe in the page yet.

By my estimate, points 1 to 5 are one step of the size of a part of people in company.

## For those outside

This does not give them gestures: they have another skeleton of 27 joints and other code. But they are posed live as well, in the same places. What `posture.ts` and `company.ts` do for a speaker and a listener can be the model there.

## Where it is

`claude/mac-living-trial`, `9163af892`, on `dee3b796b`. **Not to be merged.** It is there to be run and read.

## What I suggest

Let me do points 1 to 5 next, before round 2 of the land from space. It costs little, and the window is where the film ends. It touches `shown.ts`, `town.ts`, and the recipes of the figures. **It would be best if you join `claude/mac-company` first,** because both change `shown.ts`. Until you answer, I go on with round 2 of the land.
