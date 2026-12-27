"""Colors and measures that the outside and the rooms of house-d share. Meters, y up, front +z."""

from shapes import srgb

# Colors. Factory white outside, ocher-green primer wherever the ship was cut open.
WHITE = srgb(0xE8E8E2)
WHITE_OLD = srgb(0xD3CFC3)
PRIMER = srgb(0x9FB3AC)
PRIMER_DARK = srgb(0x869C95)
STEEL = srgb(0x92989B)
DARK = srgb(0x34383B)
DARK_WARM = srgb(0x474C50)
CANVAS = srgb(0xDAD2BF)
CANVAS_RED = srgb(0x8C5B52)
BAG = srgb(0xA79A84)
PLANK = srgb(0x9A8A74)
BLACK = srgb(0x1B1B1C)
DOOR = srgb(0x875A52)

# The tank.
TANK_Y = 2.05
TANK_R = 1.85
SKIN = 0.06
LINER_R = 1.70
LEFT, RIGHT = -5.2, 0.6
DOME = 0.86
FLOOR = 0.80
DECK = 0.65

# The main window, in the plane of the front.
WINDOW = (-1.15, 1.98)
WINDOW_W, WINDOW_H, WINDOW_CORNER = 2.3, 1.55, 0.28
FRAME_FRONT = 2.06
GLASS_Z = 1.93

# The fairing half that stands around the airlock.
SHELL_X, SHELL_Z, SHELL_R = 3.35, 0.55, 2.0
SHELL_TOP, SHELL_BEND = 5.95, 2.7
LOCK_X, LOCK_R, LOCK_Z = 2.72, 0.98, 0.35
DOOR_W, DOOR_H = 0.95, 2.08
PORTAL_Z = 1.67

MAIN_LAMP = (-0.75, 2.42, 0.35)
SNUG_LAMP = (-4.35, 2.55, 0.25)


PORTHOLE_X, PORTHOLE_A, PORTHOLE_R = -3.75, 4, 0.30

# Hangs under the tip of the fairing. The same numbers stand in src/entries/house-d/index.ts.
LANTERN = (3.62, 3.86, 0.62)
