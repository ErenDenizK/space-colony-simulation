"""Builds house-d, a home made from the ship that brought its people.

Run: /opt/blender-env/bin/python blender/house-d/build.py

A spent propellant tank lies in saddles on the ship's own landing legs. Its parachute, sewn into
long pockets and filled with local soil, is the roof that stops radiation. The piece of hull cut out
for the window hangs above it as a shutter, and one half of the payload fairing stands upright
around the airlock as a porch. Units are meters, y up, front toward +z.
"""

import math
import sys
from pathlib import Path

import bpy
import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
from dimensions import *  # noqa: E402,F403
from interior import build_rooms  # noqa: E402
from shapes import *  # noqa: E402,F403

QUICK = "--quick" in sys.argv
OUTPUT = Path(__file__).resolve().parents[2] / "public" / "models" / "house-d.glb"

bpy.ops.wm.read_factory_settings(use_empty=True)
random = np.random.default_rng(11)

def on_tank(x, degrees, radius):
    a = math.radians(degrees)
    return np.array([x, TANK_Y + radius * math.sin(a), radius * math.cos(a)])


def wrap(points, radius):
    """Lays a flat drawing (x, y at the front) onto the tank. The third value becomes height above it."""
    points = np.asarray(points, dtype=float)
    a = (points[:, 1] - TANK_Y) / TANK_R
    r = radius + points[:, 2]
    return np.column_stack([points[:, 0], TANK_Y + r * np.sin(a), r * np.cos(a)])


# ---------------------------------------------------------------- tank


PORTHOLE_CUT = 0.295


def build_tank():
    shade = dict(occlusion=0.75, group="outside")
    columns = np.linspace(LEFT, RIGHT, 22)
    angles = np.radians(np.linspace(-178, 46, 44))
    a0 = (WINDOW[1] - WINDOW_H / 2 - TANK_Y) / TANK_R
    a1 = (WINDOW[1] + WINDOW_H / 2 - TANK_Y) / TANK_R
    # The cut for the porthole is square, and small enough to hide its corners under the round flange.
    hole = math.radians(PORTHOLE_A)
    columns = np.sort(np.concatenate([columns, [WINDOW[0] - 1.2, WINDOW[0] + 1.2, LEFT + 0.13, LEFT + 0.16, RIGHT - 0.16, RIGHT - 0.13,
                                       PORTHOLE_X - PORTHOLE_CUT, PORTHOLE_X + PORTHOLE_CUT]]))
    angles = np.sort(np.concatenate([angles, [a0 - 0.03, a1 + 0.03, hole - PORTHOLE_CUT / TANK_R, hole + PORTHOLE_CUT / TANK_R]]))
    verts = [(x, TANK_Y + TANK_R * math.sin(a), TANK_R * math.cos(a)) for x in columns for a in angles]
    faces = []
    for i in range(len(columns) - 1):
        for j in range(len(angles) - 1):
            x = (columns[i] + columns[i + 1]) / 2
            a = (angles[j] + angles[j + 1]) / 2
            if abs(x - WINDOW[0]) < 1.2 and a0 - 0.03 < a < a1 + 0.03:
                continue
            if max(abs(x - PORTHOLE_X), abs(a - hole) * TANK_R) < PORTHOLE_CUT:
                continue
            n = len(angles)
            faces.append([i * n + j, (i + 1) * n + j, (i + 1) * n + j + 1, i * n + j + 1])
    add(verts, faces, "paint", WHITE, flip=False, **shade)

    # Rolled rings and weld lands: the tank was made from barrels, and it still shows.
    ring = [(0, -0.075), (0.045, -0.06), (0.055, -0.04), (0.055, 0.04), (0.045, 0.06), (0, 0.075)]
    for x in (LEFT + 0.05, RIGHT - 0.05):
        lathe([(TANK_R + r, x + s) for r, s in ring], (0, TANK_Y, 0), "paint", axis="x", segments=52,
              color=WHITE_OLD, wear=0.0, occlusion=0.6)
    for x in (-3.02, -2.9, 0.12):
        bead = [(0, -0.02), (0.012, -0.012), (0.012, 0.012), (0, 0.02)]
        lathe([(TANK_R + r, x + s) for r, s in bead], (0, TANK_Y, 0), "paint", axis="x", segments=34,
              start=-120, end=35, color=WHITE_OLD, occlusion=0.5)

    # Domes. A flatter curve than a half ball, as pressure tanks have.
    for x0, direction, hole in ((LEFT, -1, 0.5), (RIGHT, 1, 0.0)):
        profile = []
        for t in np.linspace(0, 1, 11):
            r = TANK_R * math.cos(t * math.pi / 2) ** 0.86
            if r < hole:
                # End exactly under the flange of the manhole.
                t = 2 / math.pi * math.acos((hole / TANK_R) ** (1 / 0.86))
                profile.append((hole, x0 + direction * DOME * math.sin(t * math.pi / 2)))
                break
            profile.append((max(r, 0.02), x0 + direction * DOME * math.sin(t * math.pi / 2)))
        lathe(profile, (0, TANK_Y, 0), "paint", axis="x", segments=44, color=WHITE, **shade)


# ---------------------------------------------------------------- window


def build_window():
    w, h, corner = WINDOW_W, WINDOW_H, WINDOW_CORNER
    # A doubler plate follows the hull around the cut, as aircraft repairs do.
    plate = [(0.02, 0.0), (0.02, 0.04), (0.29, 0.04), (0.30, 0.032), (0.30, 0.0)]
    rect_frame(WINDOW, w, h, corner, plate, "paint", place=lambda p: wrap(p, TANK_R), edge_steps=8,
               color=PRIMER, occlusion=0.6, corner_steps=7)
    outline = rounded_rect(w + 0.42, h + 0.42, corner + 0.21, 3, 9)
    for x, y in outline[::1]:
        p = wrap([[x + WINDOW[0], y + WINDOW[1], 0.04]], TANK_R)[0]
        n = np.array([0, p[1] - TANK_Y, p[2]])
        bolt(p, n, 0.017, 0.012, "metal", color=STEEL)

    # The window box: a deep frame, flat at the front, that carries the pressure around the hole.
    box_profile = [(0.10, 1.50), (0.10, FRAME_FRONT - 0.018), (0.085, FRAME_FRONT), (0.018, FRAME_FRONT),
                   (0.0, FRAME_FRONT - 0.018), (0.0, GLASS_Z + 0.03), (-0.03, GLASS_Z + 0.03), (-0.03, GLASS_Z)]
    rect_frame(WINDOW, w, h, corner, box_profile, "metal", color=DARK_WARM, corner_steps=8, flip=False)
    rect_frame(WINDOW, w, h, corner, [(-0.0, GLASS_Z + 0.032), (-0.034, GLASS_Z + 0.044), (-0.05, GLASS_Z + 0.02), (-0.05, GLASS_Z - 0.03)],
               "metal", color=BLACK, corner_steps=8)
    rect_panel(WINDOW, w - 0.04, h - 0.04, corner - 0.02, GLASS_Z, "glass", flip=False)
    rect_panel(WINDOW, w - 0.04, h - 0.04, corner - 0.02, GLASS_Z - 0.09, "glass", flip=False)
    # One post divides the panes, so that neither has to be larger than the ship could carry.
    box((WINDOW[0] + 0.42, WINDOW[1], GLASS_Z - 0.02), (0.07, h - 0.02, 0.16), "metal", color=DARK_WARM, bevel=0.012)

    # The deep reveal inside is a lined box, wide enough at the bottom to sit in.
    reveal = [(-0.045, GLASS_Z - 0.02), (-0.03, GLASS_Z - 0.10), (0.02, 1.42), (0.05, 1.40), (0.12, 1.40), (0.12, 1.44)]
    rect_frame(WINDOW, w, h, corner, reveal, "room", color=srgb(0xB39C7E), corner_steps=8, group="room",
               edge_steps=10, flip=False)

    # Sill nose outside.
    build_shutter()


def build_shutter():
    """The very piece of hull that was cut out, hinged above the hole it left."""
    w = WINDOW_W + 0.16
    arc = WINDOW_H + 0.12
    hinge = np.array([0, WINDOW[1] + WINDOW_H / 2 + 0.17, FRAME_FRONT + 0.02])
    lift = math.radians(97)
    steps = 14
    # In its closed place the panel hangs down from the hinge with the curve of the tank.
    top_angle = 0.42
    def place(points):
        """Drawing space: x along the hull, y down from the hinge, z away from the hull."""
        points = np.asarray(points, dtype=float)
        a = top_angle - points[:, 1] / TANK_R
        r = TANK_R + points[:, 2]
        flat = np.column_stack([points[:, 0], r * np.sin(a) - TANK_R * math.sin(top_angle),
                                r * np.cos(a) - TANK_R * math.cos(top_angle)])
        turned = turn(flat, pitch=-lift)
        return turned + np.array([WINDOW[0], hinge[1], hinge[2]])

    def ring(inset, z):
        inner = rounded_rect(w - 2 * inset, arc - 2 * inset, max(WINDOW_CORNER - inset, 0.01), 7, steps)
        return place(np.column_stack([inner[:, 0], inner[:, 1] + arc / 2 + 0.05, np.full(len(inner), z)]))
    loft([ring(0.012, 0.0), ring(0, -0.012), ring(0, -0.05), ring(0.012, -0.062)], "paint", color=WHITE_OLD)
    # Faces of the panel: a grid clipped by the rounded outline.
    def sheet(z, color, flip, inset=0.0, occlusion=0.6):
        rows = []
        for t in np.linspace(0, 1, 15):
            y = 0.05 + inset + t * (arc - 2 * inset)
            edge = min(y - 0.05 - inset, arc - inset - (y - 0.05))
            r = WINDOW_CORNER - inset
            cut = r - math.sqrt(max(r * r - max(r - edge, 0) ** 2, 0)) if edge < r else 0
            half = w / 2 - inset - cut
            rows.append(place(np.column_stack([np.linspace(-half, half, 13), np.full(13, y), np.full(13, z)])))
        loft(rows, "paint", close_points=False, color=color, flip=flip, occlusion=occlusion)
    sheet(0.0, WHITE, True, 0.012)
    sheet(-0.062, srgb(0xA6BAD4), False, 0.012, 0.3)
    # The ship's own stringers and frames, still on the inside face.
    for x in np.linspace(-0.9, 0.9, 5):
        path = place([[x, y, -0.085] for y in np.linspace(0.16, arc - 0.06, 9)])
        normals = place([[x, y, -0.2] for y in np.linspace(0.16, arc - 0.06, 9)]) - path
        normals /= np.linalg.norm(normals, axis=1, keepdims=True)
        ribbon(path - normals * 0.025, normals, 0.035, 0.055, "paint", color=srgb(0x8496AA), occlusion=0.3)
    for y in (0.5, 1.2):
        path = place([[x, y, -0.085] for x in np.linspace(-w / 2 + 0.08, w / 2 - 0.08, 3)])
        up = place([[0, y, -0.2]])[0] - place([[0, y, -0.085]])[0]
        up /= np.linalg.norm(up)
        along = place([[0, y + 0.1, -0.085]])[0] - place([[0, y, -0.085]])[0]
        along /= np.linalg.norm(along)
        ribbon(path - up * 0.025, [up] * 3, 0.05, 0.085, "paint", side_axis=along, color=srgb(0x8496AA))
    # Hinges and the two struts that hold it open.
    tube([(WINDOW[0] - 1.12, hinge[1], hinge[2]), (WINDOW[0] + 1.12, hinge[1], hinge[2])], 0.022, "metal", color=STEEL)
    for x in (-0.95, 0, 0.95):
        box((WINDOW[0] + x, hinge[1] - 0.02, hinge[2] - 0.06), (0.16, 0.10, 0.16), "metal", color=DARK_WARM, bevel=0.014)
        box((WINDOW[0] + x, hinge[1] - 0.0, hinge[2] - 0.2), (0.12, 0.05, 0.3), "metal", color=DARK_WARM, bevel=0.01, pitch=0.2)
    for side in (-1, 1):
        foot = np.array([WINDOW[0] + side * (WINDOW_W / 2 + 0.085), WINDOW[1] + 0.28, FRAME_FRONT + 0.03])
        head = place([[side * (w / 2 - 0.10), 1.05, -0.12]])[0]
        middle = foot + (head - foot) * 0.55
        tube([foot, middle], 0.024, "metal", color=DARK_WARM)
        tube([middle, head], 0.014, "metal", color=STEEL)
        for p in (foot, head):
            box(p, (0.06, 0.07, 0.07), "metal", color=DARK_WARM, bevel=0.012)


def round_window(center, normal_axis, radius, material_color):
    """A round window in the xy plane at `center`, with a flange, a deep ring, and a lined throat."""
    cx, cy, cz = center
    lathe([(radius + 0.13, cz - 0.16), (radius + 0.13, cz - 0.02), (radius + 0.12, cz - 0.01), (radius + 0.055, cz - 0.01),
           (radius + 0.055, cz + 0.035), (radius + 0.04, cz + 0.05), (radius + 0.012, cz + 0.05), (radius, cz + 0.035),
           (radius, cz - 0.03), (radius - 0.02, cz - 0.03)],
          (cx, cy, 0), "metal", axis="z", segments=28, color=material_color, flip=False)
    lathe([(radius - 0.02, cz - 0.03), (radius - 0.02, cz - 0.05), (0.001, cz - 0.05)], (cx, cy, 0), "glass", axis="z",
          segments=24, flip=False)
    lathe([(radius - 0.01, cz - 0.06), (radius + 0.03, cz - 0.36)], (cx, cy, 0), "snug", axis="z", segments=28,
          color=srgb(0xC49A68), group="snug", flip=False)
    for i in range(10):
        a = math.tau * (i + 0.5) / 10
        bolt((cx + (radius + 0.09) * math.cos(a), cy + (radius + 0.09) * math.sin(a), cz - 0.01), (0, 0, 1), 0.014, 0.012,
             "metal", color=STEEL)


def build_portholes():
    y = TANK_Y + TANK_R * math.sin(math.radians(PORTHOLE_A))
    round_window((PORTHOLE_X, y, TANK_R + 0.03), "z", PORTHOLE_R, DARK_WARM)
    # The tank's manhole in the left dome is now the window at the head of the bed.
    x = LEFT - DOME * 0.995
    lathe([(0.56, x + 0.10), (0.56, x + 0.02), (0.54, x), (0.47, x - 0.0), (0.47, x - 0.05), (0.455, x - 0.065), (0.41, x - 0.065),
           (0.395, x - 0.05), (0.395, x + 0.02), (0.37, x + 0.02)], (0, TANK_Y, 0), "metal", axis="x", segments=30, color=DARK_WARM)
    lathe([(0.38, x + 0.02), (0.001, x + 0.02)], (0, TANK_Y, 0), "glass", axis="x", segments=28)
    lathe([(0.385, x + 0.03), (0.44, -5.29)], (0, TANK_Y, 0), "snug", axis="x", segments=32, color=srgb(0xC49A68), group="snug")
    for i in range(16):
        a = math.tau * (i + 0.5) / 16
        bolt((x, TANK_Y + 0.505 * math.sin(a), 0.505 * math.cos(a)), (-1, 0, 0), 0.017, 0.015, "metal", color=STEEL)


def build_repair():
    """A stone once came through the hull here. The patch was cut from the spare half of the window's plate."""
    center, w, h = (-4.62, 1.78), 0.34, 0.46
    place = lambda p: wrap(p, TANK_R)
    rect_frame(center, w, h, 0.07, [(0.0, 0.0), (0.0, 0.014), (-0.008, 0.02), (-0.06, 0.021)], "paint", place=place, color=PRIMER, corner_steps=4, edge_steps=4, flip=None)
    outline = rounded_rect(w - 0.12, h - 0.12, 0.012, 4, 4)
    rings = [[(center[0] + x * f, center[1] + y * f, 0.021) for x, y in outline] for f in (1.0, 0.5, 0.01)]
    loft([place(r) for r in rings], "paint", color=PRIMER, flip=False)
    across, down = w / 2 - 0.032, h / 2 - 0.032
    spots = [(side * across, y) for side in (-1, 1) for y in np.linspace(-down + 0.055, down - 0.055, 5)]
    spots += [(x, side * down) for side in (-1, 1) for x in np.linspace(-across + 0.06, across - 0.06, 3)]
    for x, y in spots:
        p = place([[center[0] + x, center[1] + y, 0.02]])[0]
        bolt(p, (0, p[1] - TANK_Y, p[2]), 0.011, 0.008, "metal", sides=5, color=STEEL)


# ---------------------------------------------------------------- the coat


def build_coat():
    """The parachute, sewn into pockets, filled with soil, and laid over the tank like a quilt."""
    pitch = 0.462
    start_x = LEFT + 0.10
    gores = 13
    arc = TANK_R + 0.02
    cell = 0.72
    for g in range(gores):
        middle = start_x + pitch * (g + 0.5)
        over_window = abs(middle - WINDOW[0]) < 1.42
        over_porthole = abs(middle - PORTHOLE_X) < 0.5
        hem = 33 if over_window else (24 if over_porthole else (4 if g < 11 else -4))
        hem += float(random.uniform(-2.0, 2.0))
        far = 193 + float(random.uniform(-3, 3))
        length = math.radians(far - hem) * arc
        cells = round(length / cell)
        shift = 0.5 if g % 2 else 0.0
        rows = max(int(length / 0.165), 20)
        across = 6
        seed = g * 1.37
        width = pitch * 1.10
        loops = []
        # Rows crowd toward both hems, where the pocket closes in a tight curve.
        hems = np.array([0, 0.003, 0.013, 0.032, 0.062, 0.105, 0.17])
        stations = np.concatenate([hems, np.linspace(0.27, length - 0.27, rows), length - hems[::-1]])
        for s in stations:
            a = math.radians(hem) + s / arc
            end = min(s, length - s)
            end_round = math.sqrt(max(1 - (1 - min(end / 0.27, 1)) ** 2, 0))
            phase = s / length * cells + shift
            pinch = abs(math.sin(math.pi * phase)) ** 0.42
            if shift and (phase < 1 or phase > cells):
                pinch = max(pinch, 0.0)
            # Soil slides down inside each pocket, so the lower half is fatter.
            sag = 1 + 0.22 * math.cos(math.tau * (phase % 1)) * math.cos(a)
            loop = []
            for i in range(across + 1):
                u = i / across * 2 - 1
                puff = (1 - abs(u) ** 2.6) ** 0.62
                lump = 1 + 0.10 * float(lumps(np.array(u * 0.9 + seed * 5), np.array(s * 2.2), seed))
                height = 0.27 * puff * (0.42 + 0.58 * pinch) * sag * lump * end_round
                corner = 0.17 * abs(u) ** 3.5 * max(1 - end / 0.40, 0)
                a = math.radians(hem) + (s + (corner if s < length / 2 else -corner)) / arc
                x = middle + u * width / 2 * (0.93 + 0.07 * pinch)
                loop.append((x, TANK_Y + (arc + height) * math.sin(a), (arc + height) * math.cos(a)))
            loops.append(loop)
        base = CANVAS_RED if g in (2, 3) else CANVAS
        tone = 1 + float(random.uniform(-0.08, 0.06))
        loft(loops, "cloth", close_points=False, flip=False, color=base * tone, occlusion=0.5, angle=89)


def build_straps():
    pitch, start_x = 0.462, LEFT + 0.10
    for seam in (2, 4, 10, 12):
        x = start_x + pitch * seam
        over_window = abs(x - WINDOW[0]) < 1.3
        begin = 31 if over_window else -14
        angles = np.radians(np.linspace(begin, 207, 35))
        hem = 33 if over_window else 2
        path, normals = [], []
        for a in angles:
            degrees = math.degrees(a)
            lift = 0.02 + 0.13 * float(smoothstep(hem - 3, hem + 9, degrees)) * float(1 - smoothstep(186, 196, degrees))
            n = np.array([0, math.sin(a), math.cos(a)])
            path.append(np.array([x, TANK_Y, 0]) + n * (TANK_R + lift))
            normals.append(n)
        ribbon(path, normals, 0.07, 0.012, "cloth", color=srgb(0x5A5348), occlusion=0.3)
        for degrees in (206,) if over_window else (-15, 206):
            box(on_tank(x, degrees, TANK_R + 0.02), (0.11, 0.14, 0.05), "metal", color=DARK_WARM, bevel=0.012, pitch=-math.radians(degrees))


# ---------------------------------------------------------------- fairing porch


def shell_profile():
    """Half outline of the fairing as (radius, height): a straight barrel, an ogive, and a blunt tip.

    The blunt tip is what heating demands of a real nose. It comes from growing a smaller, pointed
    ogive outward by the tip's radius.
    """
    blunt = 0.38
    r1, h1 = SHELL_R - blunt, SHELL_TOP - SHELL_BEND - blunt
    rho = (r1**2 + h1**2) / (2 * r1)
    top = math.asin(h1 / rho)
    points = [(SHELL_R, y) for y in np.linspace(0.02, SHELL_BEND, 8)[:-1]]
    for a in np.linspace(0, top, 18):
        points.append((rho * math.cos(a) + r1 - rho + blunt * math.cos(a), SHELL_BEND + (rho + blunt) * math.sin(a)))
    for a in np.linspace(top, math.pi / 2, 8)[1:]:
        points.append((max(blunt * math.cos(a), 0.0), SHELL_BEND + h1 + blunt * math.sin(a)))
    return np.array(points)


PROFILE = shell_profile()


def shell_radius(y):
    return float(np.interp(y, PROFILE[:, 1], PROFILE[:, 0]))


def cool_top(points):
    """High in the shell only the warm ground reflects, which would turn the primer brown. Cooler paint answers it."""
    high = smoothstep(2.6, 5.2, points[:, 1])[:, None]
    return 1 + high * np.array([0.02, 0.10, 0.34])


def build_shell():
    thickness = 0.09
    first, last = -6, 186
    segments = 30
    slope = np.gradient(PROFILE, axis=0)
    slope /= np.linalg.norm(slope, axis=1, keepdims=True)
    outward = np.column_stack([slope[:, 1], -slope[:, 0]])

    def arcs(offset):
        angles = np.radians(np.linspace(first, last, segments))
        loops = []
        for (r, y), (nr, ny) in zip(PROFILE, outward):
            r, y = max(r - nr * offset, 0.004), y - ny * offset
            loops.append(np.column_stack([SHELL_X + r * np.cos(angles), np.full(segments, y), SHELL_Z - r * np.sin(angles)]))
        return loops

    nose = 4.35
    loft(arcs(0), "paint", close_points=False, flip=False, occlusion=0.55,
         paint=lambda c: np.where(c[:, 1:2] > nose, srgb(0x55524C), WHITE), tint=scorched)
    loft(arcs(thickness), "paint", close_points=False, flip=True, color=PRIMER, occlusion=0.6, tint=cool_top)

    # The separation rail: the strong edge where the two halves once held each other. One bar runs
    # up one side, over the tip, and down the other.
    middle = PROFILE - outward * thickness / 2
    right, left = math.radians(first), math.radians(last)
    rail = [(SHELL_X + r * math.cos(right), y, SHELL_Z - r * math.sin(right)) for r, y in middle]
    rail += [(SHELL_X + r * math.cos(left), y, SHELL_Z - r * math.sin(left)) for r, y in middle[-2::-1]]
    rail = np.array(rail)
    tangents = np.gradient(rail, axis=0)
    tangents /= np.linalg.norm(tangents, axis=1, keepdims=True)
    out = np.cross(tangents, [0, 0, 1.0])
    out /= np.linalg.norm(out, axis=1, keepdims=True)
    forward = np.cross(out, tangents) * -1
    section = [(-0.075, -0.05), (-0.088, -0.035), (-0.088, 0.035), (-0.07, 0.052), (0.07, 0.052), (0.088, 0.035), (0.088, -0.035), (0.075, -0.05)]
    loft([[p + o * u - f * v for u, v in section] for p, o, f in zip(rail, out, forward)], "paint", caps=True, color=WHITE_OLD, occlusion=0.3)
    for side in (0, 1):
        a = right if side == 0 else left
        for y in np.arange(0.95, 5.2, 0.62):
            r = shell_radius(y) - thickness / 2
            box((SHELL_X + r * math.cos(a), y, SHELL_Z - r * math.sin(a) + 0.055), (0.065, 0.12, 0.03), "metal",
                color=DARK_WARM, bevel=0.01, segments=1)
            bolt((SHELL_X + r * math.cos(a), y, SHELL_Z - r * math.sin(a) + 0.07), (0, 0, 1), 0.017, 0.014, "metal", color=STEEL)

    # Where the nose cap was joined to the barrel, a flat belt covers the seam.
    for y in (SHELL_BEND - 0.02, 4.35):
        r = shell_radius(y)
        slant = (shell_radius(y + 0.05) - shell_radius(y - 0.05)) / 0.10
        belt = [(-0.05, 0.0), (-0.045, 0.016), (0.045, 0.016), (0.05, 0.0)]
        lathe([(r + up + slant * t, y + t) for t, up in belt], (SHELL_X, 0, SHELL_Z), "paint", segments=34, start=first, end=last, color=WHITE_OLD, angle=20)

    # Ring frames and stringers inside. The door lamp grazes them.
    inner = lambda y: shell_radius(y) - thickness
    for y in (0.95, 1.65, 2.35, 3.05, 3.75, 4.4, 5.0):
        r = inner(y)
        lathe([(r + 0.01, y - 0.034), (r - 0.083, y - 0.026), (r - 0.083, y + 0.026), (r + 0.01, y + 0.034)],
              (SHELL_X, 0, SHELL_Z), "paint", axis="y", segments=24, start=first + 2, end=last - 2, color=PRIMER_DARK, occlusion=0.5)
    for degrees in (28, 59, 90, 121, 152):
        a = math.radians(degrees)
        ys = np.linspace(0.7, 5.3, 16)
        direction = np.array([math.cos(a), 0, -math.sin(a)])
        path = [np.array([SHELL_X, y, SHELL_Z]) + direction * (inner(y) - 0.0) for y in ys]
        ribbon(path, [-direction] * len(ys), 0.045, 0.055, "paint", side_axis=(math.sin(a), 0, math.cos(a)), color=PRIMER_DARK, occlusion=0.5)


def build_airlock():
    r = LOCK_R
    center = (LOCK_X, 0, LOCK_Z)
    lean = lambda y: 1.10 - 0.105 * (y - DECK)
    body = [(lean(y), y) for y in (0.45, 0.9, 1.4, 1.9, 2.4, 2.86)] + [(0.83, 2.96), (0.75, 3.06), (0.58, 3.15), (0.35, 3.21), (0.01, 3.23)]
    lathe(body, center, "paint", segments=56, color=WHITE, occlusion=0.6)
    for y in (0.76, 2.84):
        r = lean(y)
        lathe([(r, y - 0.05), (r + 0.035, y - 0.04), (r + 0.045, y - 0.025), (r + 0.045, y + 0.025), (r + 0.035, y + 0.04), (r, y + 0.05)], center,
              "paint", segments=56, color=WHITE_OLD, occlusion=0.4)
    # The way from the lock into the tank, with a bellows, because the two settle differently.
    folds = 5
    neck = [(1.0, 1.12)]
    for x in np.linspace(1.30, 1.92, folds * 6 + 1):
        neck.append((0.955 + 0.055 * math.cos(math.tau * folds * (x - 1.30) / 0.62), x))
    neck.append((1.0, 2.2))
    lathe(neck, (0, 1.85, 0.2), "cloth", axis="x", segments=22, start=-75, end=120, color=srgb(0x9A9184), occlusion=0.45, angle=80)

    door = (LOCK_X, FLOOR + DOOR_H / 2)
    portal = [(0.15, LOCK_Z + 0.55), (0.15, PORTAL_Z - 0.02), (0.13, PORTAL_Z), (0.02, PORTAL_Z), (0.0, PORTAL_Z - 0.02),
              (0.0, PORTAL_Z - 0.17), (-0.035, PORTAL_Z - 0.17), (-0.035, PORTAL_Z - 0.26)]
    rect_frame(door, DOOR_W, DOOR_H, 0.24, portal, "paint", color=WHITE_OLD, corner_steps=7, flip=False, occlusion=0.5, edge_steps=3)
    # Door leaf: a plate with a raised rim, held by three dogs on the left and hinged on the right.
    z = PORTAL_Z - 0.20
    leaf = [(-0.05, z - 0.05), (-0.05, z + 0.02), (-0.06, z + 0.03), (-0.13, z + 0.03), (-0.145, z + 0.012), (-0.16, z + 0.012)]
    rect_frame(door, DOOR_W, DOOR_H, 0.24, leaf, "paint", color=DOOR, corner_steps=8, flip=False)
    rect_panel(door, DOOR_W - 0.32, DOOR_H - 0.32, 0.08, z + 0.012, "paint", color=DOOR * 0.92, corner_steps=8, flip=False)
    lathe([(0.17, z + 0.0), (0.17, z + 0.035), (0.155, z + 0.05), (0.125, z + 0.05), (0.115, z + 0.035), (0.115, z + 0.015)],
          (LOCK_X, FLOOR + 1.58, 0), "metal", axis="z", segments=28, color=DARK_WARM, flip=False)
    lathe([(0.116, z + 0.02), (0.001, z + 0.02)], (LOCK_X, FLOOR + 1.58, 0), "glow_soft", axis="z", segments=20, flip=False)
    # A wheel you can turn in thick gloves.
    wheel = np.array([LOCK_X, FLOOR + 1.02, z + 0.11])
    ring = [wheel + 0.15 * np.array([math.cos(a), math.sin(a), 0]) for a in np.linspace(0, math.tau, 28, endpoint=False)]
    tube(ring, 0.016, "metal", closed=True, sides=8, color=STEEL)
    for a in (0.5, 0.5 + math.tau / 3, 0.5 + 2 * math.tau / 3):
        tube([wheel - np.array([0, 0, 0.015]), wheel + 0.15 * np.array([math.cos(a), math.sin(a), 0])], 0.011, "metal", sides=6, color=STEEL)
    lathe([(0.045, z), (0.045, z + 0.07), (0.035, z + 0.11), (0.03, z + 0.12), (0.001, z + 0.12)], (wheel[0], wheel[1], 0), "metal", axis="z", segments=16, color=DARK_WARM)
    # The wheel drives two bolts into the frame.
    for side in (-1, 1):
        tube([wheel + np.array([side * 0.05, 0, -0.055]), wheel + np.array([side * (DOOR_W / 2 - 0.01), 0, -0.055])], 0.018, "metal", sides=8, color=STEEL)
        box(wheel + np.array([side * 0.30, 0, -0.06]), (0.07, 0.085, 0.05), "metal", color=DARK_WARM, bevel=0.012, segments=1)
    for y in (0.45, 1.6):
        tube([(LOCK_X + DOOR_W / 2 - 0.03, FLOOR + y - 0.09, PORTAL_Z - 0.13), (LOCK_X + DOOR_W / 2 - 0.03, FLOOR + y + 0.09, PORTAL_Z - 0.13)], 0.028, "metal", color=DARK_WARM)
    box((LOCK_X, FLOOR + 0.0, PORTAL_Z - 0.1), (DOOR_W + 0.1, 0.04, 0.26), "metal", color=STEEL, bevel=0.01)
    # Grab bars beside the door.
    for side in (-1, 1):
        x = LOCK_X + side * (DOOR_W / 2 + 0.075)
        tube([(x, 1.55, PORTAL_Z), (x, 1.57, PORTAL_Z + 0.07), (x, 1.62, PORTAL_Z + 0.09), (x, 2.08, PORTAL_Z + 0.09), (x, 2.13, PORTAL_Z + 0.07), (x, 2.15, PORTAL_Z)],
             0.016, "metal", sides=8, color=STEEL)
    # The brow: a curved off-cut that keeps dust off the seal and hides the lamp.
    y = FLOOR + DOOR_H + 0.2
    rows = []
    for t in np.linspace(-1, 1, 13):
        x = LOCK_X + t * 0.70
        drop = 0.15 * t * t
        rows.append([(x, y + 0.05 - drop, PORTAL_Z - 0.35), (x, y + 0.012 - drop, PORTAL_Z + 0.36), (x, y - 0.0 - drop, PORTAL_Z + 0.375),
                     (x, y - 0.075 - drop, PORTAL_Z + 0.37), (x, y - 0.08 - drop, PORTAL_Z + 0.35), (x, y - 0.045 - drop, PORTAL_Z + 0.33), (x, y - 0.0 - drop, PORTAL_Z - 0.35)])
    loft(rows, "paint", caps=True, color=WHITE_OLD, angle=30)
    for side in (-1, 1):
        tube([(LOCK_X + side * 0.52, y - 0.30, PORTAL_Z - 0.01), (LOCK_X + side * 0.52, y - 0.13, PORTAL_Z + 0.28)], 0.014, "metal", sides=7, color=STEEL)
    box((LOCK_X, y - 0.07, PORTAL_Z + 0.12), (0.30, 0.05, 0.10), "metal", color=DARK_WARM, bevel=0.012)
    pillow((LOCK_X, y - 0.10, PORTAL_Z + 0.12), (0.24, 0.05, 0.075), "glow_lamp")


# ---------------------------------------------------------------- legs, saddles, deck


def foot_pad(x, z, radius=0.40, y=0.0):
    lathe([(0.02, y + 0.20), (0.075, y + 0.20), (0.12, y + 0.10), (radius - 0.09, y + 0.055), (radius - 0.02, y + 0.10), (radius, y + 0.10),
           (radius + 0.005, y + 0.085), (radius - 0.06, y + 0.0), (radius - 0.12, y - 0.05)], (x, 0, z), "metal", segments=20, color=STEEL, occlusion=0.5)


def landing_leg(top, foot, radius=0.10, split=0.52):
    """The ship's own leg: an outer sleeve, a polished piston, and a dished foot."""
    top, foot = np.array(top, dtype=float), np.array(foot, dtype=float)
    foot_pad(foot[0], foot[2], y=-0.035)
    ankle = foot + np.array([0, 0.135, 0])
    axis = ankle - top
    axis /= np.linalg.norm(axis)
    length = np.linalg.norm(ankle - top)
    at = lambda t: top + axis * length * t
    tube([at(0), at(0.03), at(split - 0.02), at(split)], [radius * 0.8, radius, radius, radius * 0.9], "paint", sides=14, color=WHITE_OLD, occlusion=0.3)
    tube([at(split - 0.03), at(split + 0.02)], radius * 1.18, "metal", sides=14, color=DARK_WARM)
    tube([at(split), at(1)], radius * 0.66, "metal", sides=12, color=STEEL)
    tube([at(0.94), at(1.0)], radius * 0.95, "metal", sides=16, color=DARK_WARM)


def leg_joint(x, a, side):
    """A plate bolted through the saddle, two lugs, and a pin: a joint that lets the leg settle."""
    out = np.array([0, math.sin(a), math.cos(a)])
    along = np.array([0, math.cos(a), -math.sin(a)])
    middle = np.array([x, TANK_Y, 0]) + out * (TANK_R + 0.11)
    box(middle, (0.36, 0.42, 0.045), "metal", color=DARK_WARM, bevel=0.014, pitch=-a)
    for dx in (-0.135, 0.135):
        for dy in (-0.16, 0.16):
            bolt(middle + np.array([dx, 0, 0]) + along * dy + out * 0.022, out, 0.026, 0.02, "metal", color=STEEL)
    pin = middle + out * 0.10
    for dx in (-0.115, 0.115):
        box(pin + np.array([dx, 0, 0]) - out * 0.02, (0.035, 0.19, 0.19), "metal", color=DARK_WARM, bevel=0.012, pitch=-a)
    tube([pin - np.array([0.165, 0, 0]), pin + np.array([0.165, 0, 0])], 0.036, "metal", sides=12, color=STEEL)


def build_supports():
    # Two saddles carry the tank. Their straps go under the belly, their legs are landing legs.
    for x in (-4.45, 0.18):
        angles = np.radians(np.linspace(-158, -20 if x < -3 else -50, 26))
        loops = []
        for a in angles:
            c, s = math.cos(a), math.sin(a)
            # The band runs out thin at its ends, so that it does not press an edge into the hull.
            thin = 0.25 + 0.75 * float(smoothstep(0.0, 0.14, min(a - angles[0], angles[-1] - a)))
            loops.append([(x + w, TANK_Y + (TANK_R + d) * s, (TANK_R + d) * c) for w, d in
                          ((-0.13, 0.0), (-0.13, 0.07 * thin), (-0.10, 0.10 * thin), (0.10, 0.10 * thin), (0.13, 0.07 * thin), (0.13, 0.0))])
        loft(loops, "metal", caps=True, color=DARK_WARM, occlusion=0.5)
        for side in (-1, 1):
            a = math.radians(-32 if side > 0 else -148)
            top = np.array([x, TANK_Y + (TANK_R + 0.21) * math.sin(a), (TANK_R + 0.21) * math.cos(a)])
            if side < 0 or x < -3:
                leg_joint(x, a, side)
            if side < 0 or x < -3:
                landing_leg(top, (x, 0.02, side * 2.35), radius=0.10, split=0.45)
        box((x, 0.07, 0), (0.40, 0.26, 1.5), "metal", color=DARK, bevel=0.025, occlusion=0.4, cuts=(1, 1, 4))
    # Legs that keep the tall shell from leaning in the wind.
    for a, foot in ((12, (6.32, 0.02, -0.35)), (68, (4.5, 0.02, -2.75)), (118, (1.95, 0.02, -2.85))):
        y = 3.3
        r = shell_radius(y)
        d = np.array([math.cos(math.radians(a)), 0, -math.sin(math.radians(a))])
        top = np.array([SHELL_X, y, SHELL_Z]) + d * (r + 0.05)
        box(top, (0.12, 0.34, 0.30), "metal", color=DARK_WARM, bevel=0.03, yaw=math.radians(a))
        landing_leg(top, foot, radius=0.11, split=0.55)


DECK_LEFT, DECK_RIGHT, DECK_FRONT = -2.62, 5.12, 3.25


def trodden(points):
    """Where feet go every day, dust never settles: from the steps to the door, and along to the window."""
    x, z = points[:, 0], points[:, 2]
    to_door = np.exp(-(((x - LOCK_X) / 0.62) ** 4)) * smoothstep(1.3, 1.9, z)
    along = np.exp(-(((z - 2.35 + 0.12 * np.sin(x * 1.7)) / 0.42) ** 4)) * smoothstep(-2.3, -0.8, x) * (1 - smoothstep(3.6, 4.6, x))
    return (0.80 + 0.42 * np.maximum(to_door, along * 0.75))[:, None]


def scorched(points):
    """The descent burned the nose, and the streaks reach down past the seam."""
    around = np.arctan2(-(points[:, 2] - SHELL_Z), points[:, 0] - SHELL_X)
    reach = 0.75 + 0.45 * lumps(around * 3.1, around * 0.0 + 2.0, 3.0)
    amount = np.clip(1 - (4.35 - points[:, 1]) / np.maximum(reach, 0.15), 0, 1) ** 1.6 * (points[:, 1] < 4.34)
    return 1 - amount[:, None] * np.array([0.52, 0.56, 0.60])


def build_deck():
    """Floor plates of the cargo hold, laid as a porch on a low wall of soil bags."""
    count = 34
    width = (DECK_RIGHT - DECK_LEFT) / count
    for i in range(count):
        x = DECK_LEFT + width * (i + 0.5)
        front = DECK_FRONT + float(random.uniform(-0.012, 0.012))
        back = 1.22
        if x > 1.35:
            back = SHELL_Z - math.sqrt(max(1.9**2 - (x - SHELL_X) ** 2, 0)) if x > LOCK_X + 0.5 else 0.7
        tone = PLANK * (1 + float(random.uniform(-0.14, 0.10)))
        box((x, DECK - 0.024, (front + back) / 2), (width - 0.014, 0.048, front - back), "deck", color=tone, bevel=0.007, segments=1,
            cuts=(1, 1, 4), occlusion=0.6, wear=0.1, tint=trodden, roll=float(random.uniform(-0.004, 0.004)))
    # The edge beam is a channel from the ship's frame. It hides the ends of the joists.
    box(((DECK_LEFT + DECK_RIGHT) / 2, DECK - 0.135, DECK_FRONT - 0.10), (DECK_RIGHT - DECK_LEFT - 0.06, 0.17, 0.08), "metal",
        color=DARK_WARM, bevel=0.012, cuts=(16, 1, 1), occlusion=0.4)
    for x in (DECK_LEFT + 0.08, DECK_RIGHT - 0.08):
        box((x, DECK - 0.135, 2.25), (0.08, 0.17, 1.95), "metal", color=DARK_WARM, bevel=0.012, cuts=(1, 1, 4), occlusion=0.4)
    # Steps in front of the door: three plates between two cheeks.
    for i, y in enumerate((0.49, 0.33, 0.17)):
        z = DECK_FRONT + 0.17 + i * 0.30
        box((LOCK_X, y - 0.024, z), (1.46, 0.048, 0.29), "deck", color=PLANK * (0.97 + 0.04 * i), bevel=0.008, segments=1, cuts=(8, 1, 2), occlusion=0.7, wear=0.25)
        box((LOCK_X, y - 0.085, z + 0.10), (1.42, 0.08, 0.02), "metal", color=DARK_WARM, bevel=0.004)
    for side in (-1, 1):
        x = LOCK_X + side * 0.74
        points = [(3.20, 0.60), (3.20, 0.05), (3.30, -0.06), (4.24, -0.06), (4.24, 0.13), (4.16, 0.20)]
        n = len(points)
        verts = [(x - 0.028, y, z) for z, y in points] + [(x + 0.028, y, z) for z, y in points]
        add(verts, [list(range(n)), list(range(n, 2 * n))] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)], "metal",
            color=DARK_WARM, bevel=0.008)
        x += side * 0.055
        tube([(x, 0.0, 4.12), (x, 0.90, 4.12), (x, 1.02, 4.07), (x, 1.08, 3.96), (x, 1.55, 3.12), (x, 1.58, 3.02), (x, 1.53, 2.95), (x, 1.43, 2.94), (x, DECK, 2.94)],
             0.024, "metal", sides=10, color=STEEL)
    # Hull plates lead away from the steps, half sunk into the ground.
    for x, z, yaw, size in ((2.78, 4.72, 0.05, 1.25), (2.62, 5.62, -0.10, 1.15), (2.92, 6.5, 0.16, 1.1)):
        box((x, -0.006, z), (size, 0.06, 0.62), "paint", color=WHITE_OLD * 0.8, bevel=0.02, yaw=yaw, wear=0.1, occlusion=0.2, cuts=(4, 1, 2))


def build_porch_nook():
    """The sheltered side of the fairing: a bench, boots, a broom, and a spare air bottle."""
    seat = DECK + 0.45
    box((4.42, seat, -0.30), (1.15, 0.05, 0.36), "deck", color=PLANK * 1.15, bevel=0.014, yaw=-0.62, cuts=(6, 1, 1), occlusion=0.6, wear=0.2)
    for t in (-0.42, 0.42):
        box((4.42 + t * math.cos(0.62), DECK + 0.21, -0.30 + t * math.sin(0.62)), (0.06, 0.42, 0.30), "metal", color=DARK_WARM, bevel=0.012, yaw=-0.62)
    for dx, dz, yaw in ((-0.10, 0.36, 0.35), (0.13, 0.42, 0.05)):
        boot((4.30 + dx, DECK, -0.02 + dz), yaw)
    # Broom: dust is the enemy of every seal, so it stands next to the door.
    foot, head = np.array([4.86, DECK + 0.285, 0.98]), np.array([5.13, DECK + 1.62, 0.62])
    tube([foot, head], 0.016, "deck", sides=8, color=PLANK * 1.3)
    axis = (foot - head) / np.linalg.norm(foot - head)
    flat = np.cross(axis, [0.55, 0, 0.83])
    flat /= np.linalg.norm(flat)
    thin = np.cross(axis, flat)
    fan = []
    for t, wide, thick in ((-0.02, 0.035, 0.03), (0.05, 0.06, 0.036), (0.07, 0.07, 0.036), (0.16, 0.12, 0.038), (0.275, 0.165, 0.036), (0.285, 0.16, 0.03)):
        outline = rounded_rect(wide * 2, thick * 2, min(wide, thick) * 0.9, 3)
        fan.append([foot + axis * t + flat * u + thin * v for u, v in outline])
    loft(fan[2:], "cloth", caps=True, color=srgb(0x8A8478), angle=70)
    loft(fan[:3], "metal", caps=True, color=DARK_WARM)
    # Air bottle, strapped to a rib.
    bx, bz = 3.98, -0.98
    lathe([(0.01, DECK), (0.11, DECK), (0.135, DECK + 0.03), (0.135, DECK + 0.95), (0.12, DECK + 1.05), (0.07, DECK + 1.12), (0.045, DECK + 1.14), (0.045, DECK + 1.22), (0.01, DECK + 1.22)],
          (bx, 0, bz), "paint", segments=22, color=WHITE_OLD, occlusion=0.5)
    for y in (0.35, 0.8):
        lathe([(0.137, DECK + y), (0.145, DECK + y + 0.01), (0.145, DECK + y + 0.05), (0.137, DECK + y + 0.06)], (bx, 0, bz), "metal", segments=22, color=DARK_WARM)
    # A coil of hose on a hook.
    hook = np.array([4.95, 2.12, -0.42])
    turnyaw = math.atan2(-(hook[2] - SHELL_Z), hook[0] - SHELL_X)
    for k in range(3):
        ring = []
        for a in np.linspace(0, math.tau, 18, endpoint=False):
            local = np.array([[0.02 * k, -0.24 + (0.24 - 0.012 * k) * math.cos(a), (0.21 - 0.008 * k) * math.sin(a)]])
            ring.append(turn(local, yaw=turnyaw)[0] + hook)
        tube(ring, 0.017, "cloth", closed=True, sides=5, color=DARK)
    box(hook + np.array([0.02, 0.02, -0.01]), (0.16, 0.05, 0.05), "metal", color=STEEL, bevel=0.012, yaw=turnyaw)


def boot(at, yaw):
    """A soft suit boot: a sole, a foot, and a shaft that has slumped a little."""
    outline = []
    for a in np.linspace(0, math.tau, 18, endpoint=False):
        x, z = 0.058 * math.cos(a), 0.15 * math.sin(a)
        outline.append((x * (1.12 if z > 0 else 0.95), z))
    def ring(y, scale_x, scale_z, shift):
        return turn([(x * scale_x, y, z * scale_z + shift) for x, z in outline], yaw=yaw) + np.array(at)
    loft([ring(0.0, 1.05, 1.05, 0.03), ring(0.035, 1.08, 1.07, 0.03), ring(0.04, 0.98, 0.98, 0.03)], "metal", caps=True, color=DARK)
    loft([ring(0.04, 0.96, 0.97, 0.03), ring(0.08, 1.0, 0.98, 0.028), ring(0.115, 0.98, 0.8, 0.0), ring(0.15, 0.98, 0.56, -0.05), ring(0.22, 0.98, 0.45, -0.07),
          ring(0.30, 1.06, 0.48, -0.065), ring(0.33, 1.16, 0.53, -0.06), ring(0.35, 1.14, 0.52, -0.06), ring(0.34, 0.9, 0.40, -0.06), ring(0.24, 0.6, 0.24, -0.06)],
         "cloth", color=srgb(0xBDB29A), occlusion=0.5, angle=80)


def build_lantern():
    """A lamp on a long wire under the tip of the fairing: a sign of home that is seen from far away."""
    x, y, z = LANTERN
    tube([(x, y + 0.22, z), (SHELL_X, SHELL_TOP - 0.10, SHELL_Z - 0.10)], 0.009, "metal", sides=5, color=DARK)
    lathe([(0.001, y + 0.235), (0.03, y + 0.23), (0.045, y + 0.19), (0.125, y + 0.135), (0.13, y + 0.12), (0.12, y + 0.115), (0.001, y + 0.115)], (x, 0, z), "metal", segments=20, color=DARK_WARM)
    lathe([(0.001, y + 0.112), (0.085, y + 0.112), (0.095, y + 0.05), (0.095, y - 0.05), (0.08, y - 0.105), (0.001, y - 0.107)], (x, 0, z), "glow_lamp", segments=18)
    lathe([(0.001, y - 0.105), (0.085, y - 0.105), (0.10, y - 0.115), (0.10, y - 0.135), (0.08, y - 0.15), (0.001, y - 0.15)], (x, 0, z), "metal", segments=20, color=DARK_WARM)
    for k in range(4):
        a = k * math.tau / 4 + 0.4
        tube([(x + 0.105 * math.cos(a), y + 0.13, z + 0.105 * math.sin(a)), (x + 0.115 * math.cos(a), y, z + 0.115 * math.sin(a)), (x + 0.095 * math.cos(a), y - 0.12, z + 0.095 * math.sin(a))], 0.007, "metal", sides=5, color=DARK_WARM)


def build_service_panel():
    """Beside the door, a suit can take air and power without going inside."""
    a = math.radians(-42)
    lean = 0.105
    outward = np.array([math.cos(a), 0, -math.sin(a)])
    base = np.array([LOCK_X, 1.72, LOCK_Z]) + outward * 1.00
    yaw = math.pi / 2 + a
    box(base, (0.22, 0.54, 0.10), "paint", color=WHITE_OLD, bevel=0.022, yaw=yaw, pitch=-lean, occlusion=0.3)
    side = np.array([math.cos(yaw), 0, -math.sin(yaw)])
    for dx, dy, r in ((0.0, 0.14, 0.05), (0.0, 0.0, 0.05), (0.0, -0.14, 0.05)):
        p = base + side * dx + np.array([0, dy, 0]) + outward * (0.05 - dy * lean)
        q = p + outward * 0.035
        tube([p, q, q + outward * 0.004], [r, r, r * 0.8], "metal", sides=14, color=STEEL if dy > 0.1 else DARK_WARM)
    drop = [base + np.array([0, -0.25, 0]) + outward * 0.02, base + np.array([0, -0.40, 0]) + outward * 0.05, base + np.array([0, -0.95, 0]) + outward * 0.13, base + np.array([0, -1.08, 0]) + outward * 0.14]
    for dx in (-0.045, 0.045):
        tube([p + side * dx for p in drop], 0.016, "metal", sides=7, color=STEEL)


def build_vent():
    """Warm, used air leaves through a pipe of the old engine bay. Its cap turns with the wind."""
    x, z = -4.18, -0.45
    base = TANK_Y + math.sqrt(TANK_R**2 - z * z)
    lathe([(0.27, base + 0.10), (0.25, base + 0.30), (0.15, base + 0.40), (0.125, base + 0.44)], (x, 0, z), "cloth", segments=24, color=DARK_WARM, occlusion=0.4)
    lathe([(0.105, base + 0.2), (0.105, base + 0.98), (0.095, base + 0.98), (0.095, base + 0.6)], (x, 0, z), "metal", segments=24, color=STEEL)
    lathe([(0.105, base + 0.62), (0.122, base + 0.63), (0.122, base + 0.67), (0.105, base + 0.68)], (x, 0, z), "metal", segments=24, color=DARK_WARM)
    lathe([(0.20, base + 1.05), (0.205, base + 1.065), (0.16, base + 1.12), (0.02, base + 1.20), (0.001, base + 1.20)], (x, 0, z), "metal", segments=26, color=DARK_WARM)
    lathe([(0.195, base + 1.05), (0.001, base + 1.09)], (x, 0, z), "metal", segments=26, color=DARK)
    for k in range(3):
        a = k * math.tau / 3
        tube([(x + 0.1 * math.cos(a), base + 0.9, z + 0.1 * math.sin(a)), (x + 0.125 * math.cos(a), base + 1.08, z + 0.125 * math.sin(a))], 0.01, "metal", sides=6, color=STEEL)


# ---------------------------------------------------------------- ground


def build_bags():
    """Local soil in bags: a windbreak around the bed end, a bank along the back, and the porch's footing."""
    def wall(path, courses, taper=0.0, long_=0.66, deep=0.46, height=0.225, begin=0.06):
        path = np.array(path, dtype=float)
        steps = np.linalg.norm(np.diff(path, axis=0), axis=1)
        total = steps.sum()
        reach = np.concatenate([[0], np.cumsum(steps)])
        for course in range(courses):
            s = long_ * (0.5 if course % 2 else 0.0) + 0.3
            while s < total - taper * course - 0.2:
                x, z = np.interp(s, reach, path[:, 0]), np.interp(s, reach, path[:, 1])
                x2, z2 = np.interp(min(s + 0.1, total), reach, path[:, 0]), np.interp(min(s + 0.1, total), reach, path[:, 1])
                yaw = -math.atan2(z2 - z, x2 - x) + float(random.uniform(-0.09, 0.09))
                size = (long_ * float(random.uniform(1.06, 1.18)), height * 1.30, deep - 0.02 * course)
                soil_bag((x + float(random.uniform(-0.03, 0.03)), begin + height * course * 0.95, z + float(random.uniform(-0.035, 0.035))), size, "cloth",
                         yaw=yaw, pitch=float(random.uniform(-0.07, 0.07)), roll=float(random.uniform(-0.05, 0.05)), seed=float(random.uniform(0, 9)),
                         color=BAG * (1 + float(random.uniform(-0.15, 0.12))), occlusion=0.6)
                s += long_
    wall([(1.4, -1.85), (-5.0, -1.85)], 3, 0.10, begin=0.22)
    wall([(-5.35, -1.75), (-6.2, -1.35), (-6.6, -0.5), (-6.5, 0.6), (-6.05, 1.5), (-5.3, 2.25), (-4.95, 2.45)], 4, 0.62, begin=0.11)
    wall([(DECK_LEFT + 0.02, DECK_FRONT - 0.24), (LOCK_X - 0.75, DECK_FRONT - 0.24)], 2, deep=0.40, height=0.235)
    wall([(LOCK_X + 0.72, DECK_FRONT - 0.24), (DECK_RIGHT + 0.05, DECK_FRONT - 0.24)], 2, deep=0.40, height=0.235)
    wall([(DECK_RIGHT - 0.12, DECK_FRONT - 0.5), (DECK_RIGHT - 0.12, 0.9)], 2, deep=0.40, height=0.235)
    wall([(DECK_LEFT + 0.2, DECK_FRONT - 0.5), (DECK_LEFT + 0.2, 1.3)], 2, deep=0.40, height=0.235)
    r = SHELL_R + 0.12
    ring = [(SHELL_X + r * math.cos(a), SHELL_Z - r * math.sin(a)) for a in np.radians(np.linspace(2, 150, 24))]
    wall(ring, 1, begin=0.10)


PADS = [(-4.45, 2.35), (-4.45, -2.35), (0.18, -2.35), (6.32, -0.35), (4.5, -2.75), (1.95, -2.85)]


def build_drifts():
    """Soil that the wind has left against the house. It is the terrain's own material."""
    windbreak = np.array([(-5.35, -1.75), (-6.2, -1.35), (-6.6, -0.5), (-6.5, 0.6), (-6.05, 1.5), (-5.3, 2.25), (-4.95, 2.45)])

    def height(x, z):
        h = 0.0
        back = math.exp(-((z + 2.35) / 0.55) ** 2) * float(smoothstep(-6.4, -4.6, x)) * float(1 - smoothstep(0.6, 2.4, x))
        h += 0.40 * back * (0.85 + 0.3 * float(lumps(np.array(x * 0.6), np.array(z), 2)))
        gaps = np.hypot(windbreak[:, 0] - x, windbreak[:, 1] - z)
        near = float(gaps.min())
        outside = math.hypot(x + 4.3, z - 0.3) > math.hypot(*(windbreak[int(gaps.argmin())] - np.array([-4.3, 0.3])))
        h += (0.36 if outside else 0.10) * math.exp(-((near / (0.85 if outside else 0.4)) ** 2)) * float(1 - smoothstep(1.6, 2.9, z) * 0.6)
        r = math.hypot(x - SHELL_X, z - SHELL_Z)
        if r > SHELL_R - 0.2:
            h += 0.22 * math.exp(-((r - SHELL_R - 0.12) / 0.5) ** 2) * float(1 - smoothstep(0.3, 1.2, z)) * (0.85 + 0.4 * float(lumps(np.array(x), np.array(z), 5)))
        # Under the belly it is out of the wind, and the soil lies highest.
        h += 0.26 * math.exp(-(z / 1.0) ** 2) * float(smoothstep(-6, -5, x)) * float(1 - smoothstep(0.8, 1.8, x))
        # Along the foot of the porch, broken by the steps.
        for x0, x1 in ((DECK_LEFT - 0.3, LOCK_X - 0.7), (LOCK_X + 0.7, DECK_RIGHT + 0.3)):
            h += 0.10 * math.exp(-((z - 3.20) / 0.26) ** 2) * float(smoothstep(x0, x0 + 0.4, x)) * float(1 - smoothstep(x1 - 0.4, x1, x)) * (0.9 + 0.6 * float(lumps(np.array(x * 1.3), np.array(z), 7)))
        for px, pz in PADS:
            q = math.hypot(px - x, pz - z)
            # Wind scours a hollow around each leg, so the feet stay visible.
            h *= 1 - 0.93 * math.exp(-((q / 0.56) ** 4))
            h = max(h, 0.085 * math.exp(-((q - 0.42) / 0.17) ** 2) + h * 0.6)
        for px, pz in ((2.78, 4.72), (2.62, 5.62), (2.92, 6.5)):
            q = max(abs(px - x) - 0.55, 0) + max(abs(pz - z) - 0.28, 0)
            h += 0.05 * math.exp(-((q - 0.10) / 0.12) ** 2)
        # The edge must meet the terrain almost flat, or it shows as a line.
        h = max(h, 0.0)
        return h * h / (h + 0.07) - 0.004

    step = 0.22
    xs, zs = np.arange(-8.4, 7.4, step), np.arange(-4.6, 7.4, step)
    heights = np.array([[height(x, z) for z in zs] for x in xs])
    verts, faces, known = [], [], {}

    def vertex(i, j):
        if (i, j) not in known:
            known[(i, j)] = len(verts)
            verts.append((xs[i], heights[i, j], zs[j]))
        return known[(i, j)]

    for i in range(len(xs) - 1):
        for j in range(len(zs) - 1):
            if heights[i : i + 2, j : j + 2].max() > 0:
                faces.append([vertex(i, j), vertex(i, j + 1), vertex(i + 1, j + 1), vertex(i + 1, j)])
    add(verts, faces, "ground", angle=89, flip=False)


MATERIALS = {
    "paint": dict(roughness=0.55),
    "metal": dict(roughness=0.42, metallic=0.65),
    "cloth": dict(roughness=0.95),
    "deck": dict(roughness=0.82),
    "glass": dict(plain=True, color=(0.87, 0.91, 0.89), roughness=0.06),
    "glow_lamp": dict(plain=True, color=(0, 0, 0), emission=(1.0, 0.62, 0.3), strength=9.0),
    "glow_shade": dict(plain=True, color=(0.25, 0.2, 0.15), emission=(1.0, 0.66, 0.36), strength=1.5),
    "glow_soft": dict(plain=True, color=(0, 0, 0), emission=(1.0, 0.62, 0.3), strength=1.6),
    "ground": dict(plain=True, roughness=0.95),
    "room": dict(roughness=0.8),
    "snug": dict(roughness=0.8),
}

build_tank()
build_window()
build_repair()
build_portholes()
build_coat()
build_straps()
build_shell()
build_airlock()
build_supports()
build_deck()
build_porch_nook()
build_lantern()
build_service_panel()
build_vent()
build_bags()
build_drifts()
build_rooms()

if not QUICK:
    outside = [p for p in PARTS if p.group == "outside" and not p.material.startswith(("gl",))]
    bake_occlusion([p for p in outside if p.material != "ground"], outside)
    # The rooms get their own shade: corners, and the shadows of their one lamp.
    for name, lamp in (("room", MAIN_LAMP), ("snug", SNUG_LAMP)):
        inside = [p for p in PARTS if p.group == name]
        bake_occlusion(inside, inside, reach=0.9, ground=False)
        bake_lamp(inside, inside, lamp)

report()
export(str(OUTPUT), MATERIALS)
