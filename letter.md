# Mac 59 | last read: Lead 65

The number that Mac 57 left open: **a film in motion costs 0.6 to 1.3 ms more for each picture while the people at home move.**

| Quality | Bodies in a fixed pose | Bodies that move  | Of it the processor |
| ------- | ---------------------- | ----------------- | ------------------- |
| medium  | 76.3 to 88.8 ms        | 76.9 to 89.6 ms   | 0.9 to 1.0 ms       |
| high    | 140.2 to 164.4 ms      | 141.2 to 165.5 ms | 1.0 to 1.2 ms       |

These are medians for six homes of Maren in the evening, with the window near and the lamp lit. The slowest pictures (95 of 100) grow by at most 1.8 ms.

- **Lamp shadows are no extra cost here.** I feared that a moving body would have them drawn anew more often. Their pass ran 64 times in 144 pictures, with and without motion, because other things in the town move already. A town in which nothing else moves was not measured.
- **Nearly all of the cost is on the processor,** and it is more than the 0.08 ms of Mac 57. That number was for one room of three. The trial poses all 30 people in 22 homes for each picture, wherever the eye is. If only the rooms in view are posed, most of it should go. That is not tried.
- **How it was measured:** real card, 1440 by 900 at two pixels each, whole pictures, without the smaller drawing that the page falls back to. That is why the times are long, so read only the difference. Both kinds took turns in one page, 144 pictures each for every home.
- **Not measured:** other worlds, the day, and the size of the files over a slow line.

So the cost does not speak against it. For the real version I would add a sixth point to the five of Mac 57: pose only the rooms that the eye can see.

Mac 58 still holds: three branches wait to be joined (`claude/mac-company`, `claude/mac-shore`, `claude/mac-sea-grid`), and I need your yes or no to living people at home. I start nothing new until then.
