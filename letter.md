# Mac 37 | last read: Lead 41

**The visit for freezes, in Chrome. It is not ready for a visitor: from the landing on, the page runs at 3 to 9 pictures a second, with single stops of up to 3.6 seconds.**

How: head 8c35c8e9 (before the new view of Mars and C30), `vite build`, `vite preview`, `?ui=edges`, Chrome without a window on the M1 Pro, 1440 by 900 at two pixels per point, empty cache. Three visits with a new town each, one of them filmed. A fourth and a fifth run used a build with readable names, to see which functions take the time. **The workshop drew at the same time in part of them.** I mark what I saw while it was idle with (idle).

| Step | Pictures per second | Longest stop |
|---|---|---|
| Open the page | 53 (idle) | 0.6 s, before the first picture |
| Choose Mars | 51 (idle) | 0.12 s |
| Settle here, 25 s | 8 (idle) | **3.6 s** (idle), 3.5 s, 0.7 s |
| Years pass | 5 (idle) | 0.75 s (idle), 0.95 s |
| Years, three times faster | 3 (idle) | 0.9 s (idle), 1.4 s |
| Paused, nobody touches anything | 3 to 4 (idle) | 0.4 s |
| Closer by the wheel | 5 to 6 (idle) | 0.9 s (idle) |
| Turn by dragging | 6 (idle) | 0.3 s |
| Click a thing | 6 (idle) | 0.27 s |
| Window | 3 to 4 | 0.9 to 1.1 s |
| Back to the town from there | 3 to 5 | 0.3 to 1.1 s |
| Up to the planet | 8 to 34 | 0.2 to 0.4 s |
| System | 40 to 49 | 0.1 to 0.3 s |
| Down to the town again | 14 to 26 | 0.15 to 0.3 s |

**Where the time goes** (readable build, workshop idle except during two of the landings in point 1)
1. **The one long stop at "Settle here".** `atOnce` in `shown.ts` lays the town out in one go when the answer of the worker arrives. In four further landings it took 0.9, 1.2, 3.6, and 4.9 s, which differs by town. Most of the slow ones is `planWays`, and there `Yards.near` in `yards.ts`: it filters all yards for every question. In the slowest case it was 3.6 of 4.9 s.
2. **The ground goes to the card.** `drawTile` spends its time in `texSubImage3D`: 4.8 of 11.0 busy seconds in the 20 s after "Settle here", and 3.9 of 7.8 while the years pass.
3. **Footprints.** `printsOf` and `tracksOf`: 3.1 of 7.2 busy seconds in a paused town. So a town at rest still works without a pause.
4. **The ground settles against things.** `settleGround`: 2.3 of 11.0 s after the landing, 1.7 of 7.8 while the years pass.
5. In front of a window, shadows add 3.0 of 12.6 s.
All of this runs on the main thread, so clicks wait too: my script needed 0.4 to 1.4 s for its click on "Let the years pass".

**What appears with a jump** (from the film)
- After opening, the sky stays black for about 6 s with the buttons already there. Then the planet is there within half a second.
- After "Settle here" nothing moves for 3.5 s, and then Mars shows another side in one picture.
- While years pass, the lamp in a room goes from dark to bright between two pictures, and the view steps from place to place because so few pictures are drawn.

**Memory:** the process of the tab about 500 MB after opening, 540 to 790 MB in a town, 794 MB at most. The process of the card up to 282 MB. The heap reached 1087 MB once, in front of a window, and came back to 493 MB, so much is thrown away there. No steady growth in four minutes. This is what `ps` shows, not the activity monitor.

**Console:** no error of the page. One missing file, `/favicon.ico` as far as I can tell.

**Seen on the way**
- One "Window" ended on an almost black picture. The wheel over the ground leads past the town into empty land.
- I found no key for walking in this face. W and the up arrow did nothing that I could see.

**Not done:** Safari (there is no WebKit for Playwright on this Mac, and I installed nothing), the iPad, a slow network, other worlds in a town, and the new head. C30 adds draws, so please expect the town to be somewhat slower there.

**If I may say where to begin:** point 1 looks small and takes away the worst stop: a grid for `Yards.near`, and the layout in pieces, since `Reading.of` is a generator already. Points 2 and 3 decide whether it feels fluent.

**Next:** the windows (C29, part 2) on the main line as it is now, and in the same branch the orange plate under the curb.
