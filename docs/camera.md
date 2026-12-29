# The camera

A visitor moves the eye by hand, at every height from a street to beyond the outermost orbit. The way down that the page flies by itself stays as a film, and each can take over from the other in the middle of a move. [Decision 0053](decisions/0053-a-hand-on-the-ground.md) has the reasons.

## For the page

`ColonyView` has one camera, `view.camera`. It is free from the first gesture on.

| Call | Does |
|---|---|
| `isFree` | Whether the visitor holds the eye. `take()` begins it without a gesture, `release()` flies back to the film |
| `slide(right, ahead)` | Slides over the ground, in heights of the picture |
| `turn(angle, tilt)` | Turns around the middle of the picture, and looks down more steeply, in radians |
| `nearer(factor, spot)` | Comes nearer by a factor, toward a spot of the picture. Below 1, it goes away |
| `goTo(target)`, `follow(target)` | Flies to something, and stays with it. Both return false if it is not here now |
| `at` | `scale`, `height`, `size`, `heading`, `followed`, `focus` |
| `focus`, `isAtRest`, `isFlying` | The place on the ground that it looks at, whether nothing moves it, and whether it is on its way to a target |
| `onChange` | Called when the camera goes free or back to the film, and when it follows somebody else |
| `steer({ right, ahead, turn, tilt, nearer })` | What held keys or buttons ask for, each from -1 to 1, until it is called again |

A target is `'town'`, `'planet'`, `'system'`, `{ person }`, `{ structure }`, or `{ x, z, size }` in meters east and south of the town. `scale` is `'window'`, `'home'`, `'town'`, `'land'`, `'planet'`, or `'system'`. `size` is the height of the picture where the eye looks, in meters.

`bindGestures(canvas, view.camera, options)` binds fingers, mouse, and keys, and returns a function that lets go of them:

| Gesture | Does |
|---|---|
| Drag | The point of the ground that was grabbed stays under the finger, and runs on softly |
| Two fingers | Come nearer, turn, and tilt at once |
| Right button, or Shift or Ctrl with a drag | Turns and tilts |
| Wheel, pinch on a pad | Comes nearer to what lies under the pointer |
| Double click | Goes to the building, goes along with the person, or comes nearer to that place |
| W A S D or arrows, Q E, R F, + - | Slide, turn, tilt, come nearer |
| Home or H | Back to the town |

`options` has `isReady`, `onTap` for whoever points without moving, `onHover`, `onMove`, and `onDouble`, which returns whether it has found something to go to. If not, the eye comes nearer to that place.

**`view.position` still works.** While the camera is free, it says from where on the way of the film one would see as much, so whatever fades or appears by it goes on doing so. Setting it gives the eye back to the film.

**The home that the hand has come to is the one that counts.** Once a free eye rests and sees less than 90 m, the nearest front window takes the place of the one that the film ended at: the lamp, the people in the rooms, and the words on the sheet belong to it. `view.isAtWindow` says whether the eye really stands there, because `position` only tells how close it is to whatever it looks at.

## How it works

`orbit.ts` holds the place that the eye looks at, a level direction, and the size of the picture. The usual tilt and the lens follow from the size: level with a person in a street, about 36 to 40 degrees through a lens of 22 degrees above a town, and straight down on the globe. The visitor's own tilt is added to that. `flight.ts` finds the way between two views, `beyond.ts` takes over where the world gets small, and `camera.ts` holds the state, the runs, and the changes to and from the film.

The eye keeps 1.6 m above the ground, the heap, and the decks, and rises over a roof before it reaches the wall. Far from the town the ground is made of large triangles, so the eye may not come as near there.

The film may be somewhere else than the eye, so nothing in the picture may ask where the film is. `EyePose.hand` has the place that a free eye looks at, which way is up there, the size of the picture, and how much closer the narrow lens brings it.

## What the light and the air make of it

`free-air.ts` turns the pose into a few numbers for `Stage.adapt` and the shaders. Without a `hand` in the pose, they are those of the film.

- **The light is that of the place in the picture.** Its own hour, and not that of the town, sets the exposure, the stars, and the colors of a low sky. The exposure depends on the pose alone. Over a town it does not change as the eye turns. In a street, where the sky is in view, it closes a little toward a low star.
- **The lens brings no additional air.** All ways through the air begin where the usual lens would stand (`uFree.y`), so haze and storms lie over a picture of 400 m as they did before. Where smog or a storm would hide the land, they begin nearer still, by the same steps by which clouds open.
- **Clouds open.** From pictures 12 km high down to 2 km, a hole grows in the clouds and the ice above them, around the line of sight. Only the picture opens: the ground keeps the shade of the clouds. Below them they close again, and over a deck of clouds they never open.
- **Low fog and dust** count from the ground that the eye sees, also on the other side of the globe. The steps through them begin right above them.
- **The sea** freezes and heaves as at the latitude in the picture. Beyond the map of the coast, waves reach only the beaches that face them. Far around the globe, their patterns are laid out along the arc.

For pictures, `tools/shoot.ts` takes `"free": { "x": 0, "z": 0, "size": 300, "heading": 30, "lean": 0 }` in a shot.
