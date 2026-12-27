# The design language: arrived folded

Everything in the colony came in a crate, was opened, drawn out, and pulled tight. Each object is made of the same four parts: **a hard crate, a soft skin, a dark spine, and straps that hold them to the ground.** You can follow the force from the ridge to the anchor. The pattern is the structure; nothing is applied as decoration.

It won because it is a way of building, not a shape. Three reviewers who had built nothing chose it without dissent over four other houses.

## Rules

- **One gesture.** Each object has one asymmetric line that can be drawn from memory. The rest is calm. The house rises from 3 m at the crate to 5 m at the mast.
- **Hard against soft.** Hard parts have true verticals and horizontals, so that the swelling skin looks intended. Skin takes about two thirds, hard parts one third. Skin swells 5 to 10 cm between straps 0.9 to 1.2 m apart, and pinches at them.
- **One family of openings.** Crate, door, window, deck, and hatch are rounded rectangles nested in each other. A flap has the size and the corners of the opening it came from: the lid is the canopy, the front is the deck. Heads and feet of openings share one line.
- **Thickness.** Nothing is a sheet. A window is flange, raised lip, dark seal, glass, and a reveal of 25 to 50 cm. A door stands half a meter deep in shade, with a dark gap of 1 to 2 cm around the leaf.
- **Edges.** Every hard edge is rounded so that it catches a thin light: 1 to 2 cm on frames, 20 to 30 cm on the corners of a crate. A curve that forms an outline never shows its segments.
- **Joints answer "how is this held?"** Hinges with pins, a locking rod with guides, bolted sleeves on the spine, zigzag lacing from skin to spine, a strap that passes through its ring and folds back. Where skin meets a hard part there is one continuous clamp ring, with no open end.
- **Few materials, fixed roles.** Cream skin (about 65%), gray-green painted metal (20%), sand-colored bags and webbing (10%), and ochre only where a hand goes (under 5%). Coral, wood, and leaf green belong to the rooms. All are matt; only small fittings shine.
- **Detail at the right size.** Bolts, stitches, and buckles appear from close by and vanish from afar. The large faces between them stay empty.
- **Wear is quiet.** Dust on the lowest 40 cm, paint worn on the edges hands reach, one sewn repair, one habit such as the brush by the door.
- **Light from inside.** Each object has one place where warm light passes through the construction: in the house, the row of scallops under the ridge. A neutral light marks the entrance. By night this draws the object's own shape.
- **Contact with the ground.** Nothing lies on the sand; it lies in it. Bags sag and are flat below, plates are sunk 2 to 5 cm with a lip of soil over the edge, and there is a dark line of contact.
- **The world changes the outside, not the language.** On soil, bags of local soil and banks against the wind. On ice, blocks and quilts, and anchors screwed into the ice. On a floating deck, no ballast: straps run to rings in the deck.

## Which tool won, and why

Code in three.js won over Blender. The skill was equal: one finalist came from each. Code won on what comes next. One function builds every length, wear, and number of windows, and adapts to soil, ice, or deck. There is nothing to export, and nothing to download: the house is 23 kB of compressed code, where the Blender house is a file of 2.9 MB. Parts such as the door are shared by import. Blender stays the better choice for a single shape that code cannot describe well; the stage loads its glTF files with the same materials (`src/kit/models.ts`).
