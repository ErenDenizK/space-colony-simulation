"""The room behind the main window of house-e: one table, one lamp, four beds, and their things.

Everything here uses the `room` materials, whose light the browser computes from the pendant lamp.
Shadows of that lamp are baked into the vertex colors by build.py.
"""

from __future__ import annotations

import math
import random

import meshkit as kit
from mathutils import Matrix, Vector
from meshkit import beam, box, cushion, emit, lathe, loft, rounded_rectangle, shade, tube, turned

rng = random.Random(21)

PLASTER = (0.66, 0.56, 0.42)
PALE_WOOD = (0.46, 0.29, 0.15)
WARM_WOOD = (0.30, 0.16, 0.075)
DARK_WOOD = (0.13, 0.068, 0.036)
LEAF = (0.075, 0.17, 0.05)
CLAY = (0.42, 0.16, 0.075)
CREAM = (0.72, 0.66, 0.54)
RUST = (0.46, 0.12, 0.045)
OCHRE = (0.56, 0.31, 0.07)
SAGE = (0.17, 0.24, 0.17)
INK = (0.05, 0.075, 0.09)

LEFT, RIGHT, BACK, FRONT, TOP = -2.1, 2.6, -1.95, 1.24, 3.22


def vary(color: kit.Color, amount: float) -> kit.Color:
    return shade(color, 1 + rng.uniform(-amount, amount))


def grid(origin, u, v, nu: int, nv: int, color, facing, material: str = 'room') -> None:
    """A flat patch with enough vertices to hold a baked shadow."""
    o, du, dv = Vector(origin), Vector(u), Vector(v)
    points = [o + du * (i / nu) + dv * (j / nv) for j in range(nv + 1) for i in range(nu + 1)]
    faces = [
        (j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i)
        for j in range(nv)
        for i in range(nu)
    ]
    emit(material, points, faces, color, facing=facing)


def build(lamp: Vector, floor: float) -> None:
    build_shell(floor)
    build_window_reveal()
    build_kitchen(floor)
    build_bunks(floor)
    build_table(lamp, floor)
    build_pendant(lamp)
    build_plants(floor)
    build_left_wall(floor)


def build_shell(floor: float) -> None:
    depth = FRONT - BACK
    width = RIGHT - LEFT
    # Floor boards run toward the window.
    boards = 17
    for i in range(boards):
        x0 = LEFT + width * i / boards
        grid((x0 + 0.003, floor, BACK), (width / boards - 0.006, 0, 0), (0, 0, depth), 2, 20,
             vary(PALE_WOOD, 0.13), (0, 1, 0))  # fmt: skip
    # Back wall, rounded corner, ceiling, rounded corner: the inside of a pressure vessel.
    outline: list[tuple[float, float]] = []
    r = 0.42
    wainscot = floor + 0.0
    outline += [(BACK, wainscot + (TOP - r - wainscot) * k / 13) for k in range(14)]
    outline += [
        (BACK + r - r * math.cos(a), TOP - r + r * math.sin(a))
        for a in (math.pi / 2 * k / 6 for k in range(1, 7))
    ]
    outline += [(BACK + r + (depth - 2 * r) * k / 16, TOP) for k in range(1, 17)]
    outline += [
        (FRONT - r + r * math.sin(a), TOP - r + r * math.cos(a))
        for a in (math.pi / 2 * k / 6 for k in range(1, 7))
    ]
    columns = 22
    loops = [
        [(LEFT + width * c / columns, y, z) for z, y in outline] for c in range(columns + 1)
    ]
    loft('room', loops, PLASTER, closed=False, facing=(0, -0.2, 1))
    for x, facing in ((LEFT, (1, 0, 0)), (RIGHT, (-1, 0, 0))):
        grid((x, floor, BACK), (0, 0, depth), (0, TOP - floor, 0), 20, 16, PLASTER, facing)
    # The front wall is four patches around the window; a frame covers the joints.
    half_w, half_h, cy = 1.16, 0.70, 2.36
    y1 = TOP - r + 0.02
    for x0, x1, y0, y2 in (
        (LEFT, -half_w, floor, y1), (half_w, RIGHT, floor, y1),
        (-half_w, half_w, floor, cy - half_h), (-half_w, half_w, cy + half_h, TOP),
    ):  # fmt: skip
        grid((x0, y0, FRONT), (x1 - x0, 0, 0), (0, y2 - y0, 0), 8, 6, PLASTER, (0, 0, -1))
    # Three slim ribs under the ceiling carry the vessel; they also hold hooks.
    for x in (-1.25, 0.9):
        path = [(x, y - 0.0, z + 0.02) for z, y in outline[1:-2:2]]
        path = [
            (x, y - (0.03 if y > TOP - 0.02 else 0.015), z + (0.02 if z < BACK + 0.2 else -0.02))
            for _, y, z in path
        ]
        beam('room', path, 0.075, 0.06, WARM_WOOD, chamfer=0.01)
    box('room', ((LEFT + RIGHT) / 2, floor + 0.05, BACK + 0.012), (width, 0.1, 0.024), 0.006, WARM_WOOD)


def build_window_reveal() -> None:
    """Deep, because the wall is: glass, vessel, coat. The bottom is a sill for small things."""
    place = lambda a, b, d: (a, 2.36 + b, d)
    loops = []
    for grow, depth in ((-0.008, 1.695), (-0.008, 1.55), (-0.008, 1.4), (-0.006, 1.3), (0.012, 1.215), (0.03, 1.2), (0.13, 1.2),
                        (0.145, 1.21), (0.145, 1.25)):  # fmt: skip
        points = rounded_rectangle(1.12 + grow, 0.66 + grow, 0.26 + grow * 0.6, 9)
        dense = []
        for a, b in zip(points, points[1:] + points[:1]):
            steps = 9 if math.dist(a, b) > 0.3 else 1
            dense += [
                (a[0] + (b[0] - a[0]) * k / steps, a[1] + (b[1] - a[1]) * k / steps) for k in range(steps)
            ]
        loops.append([place(a, b, depth) for a, b in dense])
    loft('room', loops, shade(PALE_WOOD, 0.95), caps=(False, False), inward=True)


def mug(at, color, turn: float = 0, radius: float = 0.042) -> None:
    r = radius
    lathe('room-gloss', [(0, 0), (r * 0.85, 0), (r, 0.01), (r, 0.092), (r - 0.004, 0.096), (r - 0.008, 0.09),
                         (r - 0.008, 0.03), (0, 0.03)], at, 12, color)  # fmt: skip
    a = math.radians(turn)
    out = Vector((math.cos(a), 0, math.sin(a)))
    base = Vector(at)
    tube('room-gloss', [base + out * (r - 0.004) + Vector((0, 0.075, 0)), base + out * (r + 0.026) + Vector((0, 0.07, 0)),
                        base + out * (r + 0.028) + Vector((0, 0.035, 0)), base + out * (r - 0.004) + Vector((0, 0.022, 0))],
         0.006, 6, color)  # fmt: skip


def jar(at, radius: float, height: float, color, lid=WARM_WOOD) -> None:
    r = radius
    lathe('room-gloss', [(0, 0), (r * 0.92, 0), (r, 0.01), (r, height * 0.8), (r * 0.78, height * 0.9), (r * 0.78, height)],
          at, 12, color)  # fmt: skip
    lathe('room', [(0, height), (r * 0.86, height), (r * 0.86, height + 0.02), (0, height + 0.025)], at, 12, lid)


def bowl(at, radius: float, color) -> None:
    r = radius
    lathe('room-gloss', [(0, 0), (r * 0.45, 0), (r * 0.5, 0.012), (r * 0.85, r * 0.35), (r, r * 0.62), (r * 0.96, r * 0.63),
                         (r * 0.8, r * 0.36), (r * 0.4, 0.03), (0, 0.025)], at, 18, color)  # fmt: skip


def ball(at, radius: float, color, material: str = 'room-gloss', flat: float = 1) -> None:
    # Knobs and buds are a few pixels wide.
    steps, around = (6, 12) if radius > 0.04 else (4, 6)
    profile = [
        (radius * math.sin(math.pi * k / steps), -radius * flat * math.cos(math.pi * k / steps))
        for k in range(steps + 1)
    ]
    lathe(material, profile, at, around, color)


def books(x: float, y: float, z: float, count: int, lean_last: bool = True) -> float:
    tones = [RUST, OCHRE, SAGE, CREAM, INK, (0.24, 0.17, 0.12), (0.5, 0.42, 0.3)]
    for i in range(count):
        thick = rng.uniform(0.018, 0.042)
        tall = rng.uniform(0.17, 0.25)
        deep = rng.uniform(0.13, 0.17)
        lean = 13 if lean_last and i == count - 1 else 0
        turn = turned('z', lean)
        extra = 0.025 if lean else 0
        box('room', (x + thick / 2 + extra, y + tall / 2 + 0.002, z + deep / 2), (thick, tall, deep), 0.004,
            vary(rng.choice(tones), 0.15), turn)  # fmt: skip
        x += thick + 0.003 + extra
    return x


def leaf(base, yaw: float, length: float, width: float, rise: float, droop: float, color,
         rows: int = 8) -> None:  # fmt: skip
    """A blade with a folded middle rib. It is emitted twice, because it is seen from both sides."""
    a = math.radians(yaw)
    ahead = Vector((math.cos(a), 0, math.sin(a)))
    across = Vector((-math.sin(a), 0, math.cos(a)))
    points = []
    for k in range(rows + 1):
        t = k / rows
        spine = Vector(base) + ahead * (length * (t - 0.18 * droop * t * t)) + Vector(
            (0, length * (rise * t - droop * t * t), 0)
        )
        w = width * math.sin(math.pi * min(t * 0.93 + 0.05, 1) ** 0.85) ** 0.9
        fold = 0.35 * w
        for side in (-1, -0.5, 0, 0.5, 1):
            points.append(spine + across * (w * side) + Vector((0, fold * abs(side) - 0.12 * w * side * side, 0)))
    faces = [
        (r * 5 + i, r * 5 + i + 1, (r + 1) * 5 + i + 1, (r + 1) * 5 + i) for r in range(rows) for i in range(4)
    ]
    emit('room', points, faces, color, facing=(0, 1, 0.01))
    below = [p - Vector((0, 0.003, 0)) for p in points]
    emit('room', below, faces, shade(color, 0.8), facing=(0, -1, -0.01))


def build_plants(floor: float) -> None:
    # A large plant on a stool, close to the glass: its shadow falls on the ground outside.
    x, z = -0.56, 0.98
    stool(x, z, floor, 0.40, 0.17)
    top = floor + 0.40
    lathe('room', [(0, 0), (0.1, 0), (0.115, 0.02), (0.145, 0.2), (0.16, 0.2), (0.162, 0.24), (0.148, 0.24),
                   (0.14, 0.215), (0, 0.215)], (x, top, z), 20, CLAY)  # fmt: skip
    soil = top + 0.21
    for i in range(11):
        yaw = i * 137.5 + 20
        high = 0.18 + 0.062 * i
        lean = 0.12 - 0.006 * i
        a = math.radians(yaw)
        tip = Vector((x + math.cos(a) * lean, soil + high, z + math.sin(a) * lean))
        tube('room', [(x + math.cos(a) * 0.02, soil - 0.01, z + math.sin(a) * 0.02),
                      (x + math.cos(a) * lean * 0.5, soil + high * 0.6, z + math.sin(a) * lean * 0.5), tip],
             [0.009, 0.007, 0.005], 6, shade(LEAF, 1.3))  # fmt: skip
        size = 0.36 - 0.012 * i
        leaf(tip, yaw, size, size * 0.27, 0.75 + 0.03 * i, 0.85 - 0.03 * i, vary(LEAF, 0.25))
    # Seedlings and small things on the sill.
    sill = 1.702
    for i, sx in enumerate((0.62, 0.78)):
        pz = 1.42
        lathe('room', [(0, 0), (0.038, 0), (0.05, 0.075), (0.054, 0.075), (0.054, 0.09), (0.046, 0.09), (0.042, 0.08),
                       (0, 0.08)], (sx, sill, pz), 14, vary(CLAY, 0.15))  # fmt: skip
        for k in range(6):
            leaf((sx, sill + 0.08, pz), k * 137 + i * 40, 0.1, 0.022, 1.5 - 0.1 * k, 1.0, vary(shade(LEAF, 1.7), 0.2), 5)
    mug((0.36, sill, 1.45), RUST, 200)
    build_cat(Vector((-0.1, sill, 1.46)))


def build_cat(at: Vector) -> None:
    """It sits on the sill and looks out. At night its shadow is the first thing on the ground."""
    fur = (0.075, 0.068, 0.062)
    loops = []
    for y, wide, deep, forward in (
        (0.0, 0.075, 0.1, -0.02), (0.02, 0.088, 0.115, -0.02), (0.07, 0.092, 0.115, -0.02), (0.13, 0.08, 0.092, -0.004),
        (0.19, 0.064, 0.068, 0.014), (0.235, 0.05, 0.052, 0.024), (0.275, 0.038, 0.04, 0.03), (0.3, 0.03, 0.03, 0.032),
    ):  # fmt: skip
        loops.append([at + Vector((wide * math.cos(a), y, forward + deep * math.sin(a))) for a in
                      (2 * math.pi * i / 18 for i in range(18))])  # fmt: skip
    loft('room', loops, fur)
    head = at + Vector((0.006, 0.318, 0.045))
    rows = []
    for k in range(9):
        t = math.pi * k / 8
        r = math.sin(t)
        rows.append([head + Vector((0.052 * r * math.cos(a), -0.045 * math.cos(t), 0.05 * r * math.sin(a)
                                    + 0.014 * max(math.sin(a), 0) ** 4 * math.exp(-(((t - 1.2) / 0.45) ** 2))))
                     for a in (2 * math.pi * i / 16 for i in range(16))])  # fmt: skip
    loft('room', rows, fur)
    for side in (-1, 1):
        base = head + Vector((side * 0.03, 0.03, -0.004))
        corners = [base + Vector(p) for p in ((-0.02, 0, 0.012), (0.02, 0, 0.012), (0.018, -0.002, -0.012), (-0.018, -0.002, -0.012))]
        tip = base + Vector((side * 0.012, 0.045, 0.002))
        emit('room', [*corners, tip], [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (3, 2, 1, 0)], fur)
        tube('room', [at + Vector((side * 0.028, 0.2, 0.05)), at + Vector((side * 0.03, 0.1, 0.075)),
                      at + Vector((side * 0.03, 0.02, 0.08)), at + Vector((side * 0.03, 0.012, 0.105))],
             [0.026, 0.02, 0.017, 0.016], 8, fur)  # fmt: skip
    for side in (-1, 1):
        kit.lathe('room-gloss', [(0, 0), (0.0085, 0), (0.006, 0.004), (0, 0.005)],
                  tuple(head + Vector((side * 0.02, 0.008, 0.0445))), 8, (0.62, 0.5, 0.12),
                  turned('y', side * 24) @ turned('x', 84))  # fmt: skip
    tail = [(-0.05 - 0.075 * math.sin(math.pi * t), 0.018, -0.11 + 0.21 * t) for t in (k / 8 for k in range(9))]
    tube('room', [at + Vector(p) for p in tail], [0.021, 0.02, 0.019, 0.018, 0.018, 0.017, 0.016, 0.014, 0.008], 8, fur)


def stool(x: float, z: float, floor: float, height: float, radius: float) -> None:
    lathe('room', [(0, height - 0.035), (radius - 0.01, height - 0.035), (radius, height - 0.025),
                   (radius, height - 0.008), (radius - 0.012, height), (0, height - 0.006)], (x, floor, z), 20, WARM_WOOD)  # fmt: skip
    for k in range(3):
        a = math.radians(120 * k + 35)
        d = Vector((math.cos(a), 0, math.sin(a)))
        base = Vector((x, floor, z))
        tube('room', [base + d * (radius * 0.6) + Vector((0, height - 0.03, 0)), base + d * (radius * 1.05)],
             [0.017, 0.012], 8, WARM_WOOD)  # fmt: skip


def build_table(lamp: Vector, floor: float) -> None:
    x, z = lamp.x, lamp.z + 0.05
    top = floor + 0.74
    r = 0.56
    lathe('room', [(0, -0.034), (r - 0.04, -0.034), (r - 0.004, -0.018), (r, -0.01), (r - 0.006, 0.0), (r * 0.8, 0.0),
                   (r * 0.6, 0), (r * 0.4, 0), (r * 0.2, 0), (0, 0)], (x, top, z), 36, shade(PALE_WOOD, 1.1))  # fmt: skip
    lathe('room', [(0, 0), (0.22, 0), (0.22, 0.02), (0.06, 0.05), (0.04, 0.12), (0.04, 0.6), (0.09, 0.71), (0, 0.71)],
          (x, floor, z), 18, WARM_WOOD)  # fmt: skip
    # Teapot
    at = (x - 0.05, top, z - 0.1)
    lathe('room-gloss', [(0, 0), (0.06, 0), (0.088, 0.035), (0.092, 0.07), (0.07, 0.11), (0.035, 0.125), (0.034, 0.133),
                         (0.012, 0.14), (0.014, 0.155), (0, 0.162)], at, 20, SAGE)  # fmt: skip
    p = Vector(at)
    tube('room-gloss', [p + Vector((0.075, 0.045, 0.02)), p + Vector((0.12, 0.07, 0.03)), p + Vector((0.15, 0.115, 0.036))],
         [0.018, 0.013, 0.009], 8, SAGE)  # fmt: skip
    tube('room', [p + Vector((-0.06, 0.11, -0.01)), p + Vector((-0.05, 0.19, -0.01)), p + Vector((0, 0.22, 0)),
                  p + Vector((0.05, 0.19, 0.01)), p + Vector((0.06, 0.11, 0.01))], 0.006, 6, WARM_WOOD)  # fmt: skip
    mug((x - 0.27, top, z + 0.12), CREAM, 150)
    mug((x + 0.2, top, z + 0.22), OCHRE, 30)
    mug((x + 0.33, top, z - 0.12), CREAM, 280)
    bowl((x - 0.2, top, z - 0.32), 0.12, CREAM)
    for dx, dz, dy in ((-0.05, 0, 0.06), (0.045, 0.02, 0.062), (0, -0.05, 0.065), (0.0, 0.02, 0.115)):
        ball((x - 0.2 + dx, top + dy + 0.01, z - 0.32 + dz), 0.036, (0.55, 0.075, 0.025), flat=0.9)
    # An open book, left face up.
    for side in (-1, 1):
        rows = []
        for k in range(6):
            t = k / 5
            rows.append([(side * 0.115 * t, 0.012 + 0.018 * math.sin(math.pi * min(t * 1.1, 1)) + e, d)
                         for d in (-0.085, 0.085) for e in (0,)])  # fmt: skip
        turn = Matrix.Translation((x + 0.02, top, z + 0.31)) @ turned('y', 24)
        loft('room', [[a, b, (b[0], 0.0, b[2]), (a[0], 0.0, a[2])] for a, b in rows], (0.78, 0.72, 0.6), transform=turn)
    stool(x - 0.72, z - 0.1, floor, 0.45, 0.17)
    stool(x + 0.66, z + 0.28, floor, 0.45, 0.17)
    cushion('room', (x + 0.66, floor + 0.485, z + 0.28), (0.33, 0.075, 0.33), RUST, turned('y', 25))
    # Rug
    for k, (radius, tone) in enumerate(((1.05, RUST), (0.92, OCHRE), (0.84, RUST))):
        rings = 5 if k == 2 else 1
        profile = [(0 if i == 0 else radius * i / rings, 0.012 + 0.003 * k) for i in range(rings + 1)]
        profile += [(radius + 0.004, 0.0)]
        lathe('room', profile, (x, floor, z), 32, shade(tone, 0.75), facing=(0, 1, 0))


def build_pendant(lamp: Vector) -> None:
    y = lamp.y + 0.03
    lathe('room-gloss', [(0.21, 0.0), (0.205, 0.03), (0.188, 0.062), (0.16, 0.092), (0.122, 0.118), (0.075, 0.138), (0.034, 0.15), (0.03, 0.2), (0.0, 0.2)],
          (lamp.x, y, lamp.z), 32, (0.10, 0.25, 0.20), facing=(0, 1, 0))  # fmt: skip
    # The inside is a lamp-lit white. It glows softly, because the bulb is a few centimeters away.
    lathe('glow-port', [(0.207, 0.001), (0.198, 0.03), (0.18, 0.06), (0.152, 0.088), (0.115, 0.112), (0.0, 0.135)], (lamp.x, y, lamp.z), 32,
          facing=(0, -1, 0))  # fmt: skip
    lathe('glow-lamp', [(0, -0.045), (0.03, -0.035), (0.045, 0), (0.03, 0.035), (0, 0.045)],
          (lamp.x, y + 0.012, lamp.z), 14)  # fmt: skip
    tube('room', [(lamp.x, y + 0.19, lamp.z), (lamp.x, TOP, lamp.z)], 0.005, 6, INK)


def build_kitchen(floor: float) -> None:
    x0, x1, depth, high = LEFT + 0.02, 0.62, 0.58, 0.9
    z1 = BACK + depth
    box('room', ((x0 + x1) / 2, floor + high - 0.02, BACK + depth / 2 + 0.01), (x1 - x0, 0.04, depth + 0.03), 0.008,
        shade(PALE_WOOD, 1.05))  # fmt: skip
    grid((x0, floor + high + 0.001, BACK + 0.03), (x1 - x0 - 0.02, 0, 0), (0, 0, depth - 0.02), 24, 6,
         shade(PALE_WOOD, 1.05), (0, 1, 0))  # fmt: skip
    doors = 5
    width = (x1 - x0) / doors
    box('room', ((x0 + x1) / 2, floor + 0.43, BACK + depth / 2 - 0.02), (x1 - x0, 0.86, depth - 0.02), 0.005, DARK_WOOD)
    for i in range(doors):
        cx = x0 + width * (i + 0.5)
        box('room', (cx, floor + 0.47, z1 - 0.018), (width - 0.014, 0.74, 0.024), 0.006, vary(SAGE, 0.06))
        ball((cx + width * 0.34 * (1 if i % 2 else -1), floor + 0.76, z1 + 0.012), 0.016, WARM_WOOD)
    counter = floor + high + 0.002
    # Kettle, board, jars, and a pot
    ball((-1.52, counter + 0.095, BACK + 0.3), 0.105, (0.38, 0.34, 0.28), flat=0.85)
    tube('room', [(-1.60, counter + 0.16, BACK + 0.3), (-1.58, counter + 0.25, BACK + 0.3), (-1.46, counter + 0.25, BACK + 0.3),
                  (-1.44, counter + 0.16, BACK + 0.3)], 0.008, 6, DARK_WOOD)  # fmt: skip
    lathe('room-gloss', [(0, 0), (0.12, 0), (0.125, 0.012), (0.125, 0.14), (0.132, 0.146), (0.12, 0.15), (0.03, 0.165),
                         (0.02, 0.19), (0, 0.192)], (-1.1, counter, BACK + 0.3), 20, RUST)  # fmt: skip
    box('room', (-0.74, counter + 0.17, BACK + 0.07), (0.24, 0.34, 0.022), 0.01, WARM_WOOD, turned('x', -9))
    box('room', (-0.6, counter + 0.13, BACK + 0.1), (0.18, 0.26, 0.018), 0.01, PALE_WOOD, turned('x', -11))
    for i, (r, h, c) in enumerate(((0.05, 0.17, OCHRE), (0.045, 0.14, (0.5, 0.42, 0.3)), (0.05, 0.12, RUST))):
        jar((-0.32 + i * 0.13, counter, BACK + 0.14), r, h, c)
    bowl((0.3, counter, BACK + 0.32), 0.13, CREAM)
    bowl((0.3, counter + 0.03, BACK + 0.32), 0.125, SAGE)
    # Two shelves on wooden pegs
    for y, a, b in ((floor + 1.38, LEFT + 0.14, 0.55), (floor + 1.76, LEFT + 0.14, 0.05)):
        box('room', ((a + b) / 2, y, BACK + 0.13), (b - a, 0.03, 0.24), 0.007, WARM_WOOD)
        for px in (a + 0.15, (a + b) / 2, b - 0.15):
            tube('room', [(px, y - 0.028, BACK), (px, y - 0.028, BACK + 0.2)], 0.013, 8, DARK_WOOD)
    low, high_y = floor + 1.396, floor + 1.776
    end = books(-1.9, low, BACK + 0.05, 9)
    mug((end + 0.13, low, BACK + 0.13), CREAM, 40)
    mug((end + 0.26, low, BACK + 0.13), SAGE, 70)
    mug((end + 0.38, low, BACK + 0.12), RUST, 60)
    jar((0.02, low, BACK + 0.13), 0.06, 0.19, (0.22, 0.3, 0.2))
    jar((0.16, low, BACK + 0.13), 0.05, 0.15, CREAM)
    end = books(-0.78, high_y, BACK + 0.05, 8)
    jar((-1.75, high_y, BACK + 0.13), 0.075, 0.2, CREAM)
    jar((-1.57, high_y, BACK + 0.13), 0.06, 0.16, OCHRE)
    # A carved whale: somebody misses the sea.
    build_whale(Vector((-1.2, high_y + 0.075, BACK + 0.14)))
    # Trailing plant at the end of the lower shelf
    x, y, z = 0.4, low, BACK + 0.13
    lathe('room', [(0, 0), (0.055, 0), (0.075, 0.12), (0.08, 0.12), (0.08, 0.135), (0.066, 0.135), (0.06, 0.12), (0, 0.12)],
          (x, y, z), 16, CREAM)  # fmt: skip
    for k in range(9):
        a = math.radians(k * 137.5)
        reach = 0.1 + 0.02 * (k % 3)
        drop = 0.18 + 0.33 * rng.random()
        path = [Vector((x, y + 0.12, z)), Vector((x + math.cos(a) * reach, y + 0.15, z + abs(math.sin(a)) * reach * 0.7)),
                Vector((x + math.cos(a) * reach * 1.3, y - drop * 0.4, z + abs(math.sin(a)) * reach * 0.8)),
                Vector((x + math.cos(a) * reach * 1.25, y - drop, z + abs(math.sin(a)) * reach * 0.8))]  # fmt: skip
        tube('room', path, 0.003, 4, LEAF)
        for m in range(5):
            t = 0.3 + 0.7 * m / 4
            seg = min(int(t * 3), 2)
            q = path[seg].lerp(path[seg + 1], t * 3 - seg)
            leaf(q, k * 71 + m * 137, 0.062, 0.024, 0.4, 0.9, vary(shade(LEAF, 1.5), 0.25), 2)
    # A framed picture: a horizon with a pale sun.
    fx, fy = 1.08, floor + 1.5
    box('room', (fx, fy, BACK + 0.02), (0.4, 0.5, 0.03), 0.006, DARK_WOOD)
    grid((fx - 0.17, fy - 0.22, BACK + 0.0365), (0.34, 0, 0), (0, 0.18, 0), 2, 2, (0.12, 0.17, 0.17), (0, 0, 1))
    grid((fx - 0.17, fy - 0.04, BACK + 0.0365), (0.34, 0, 0), (0, 0.26, 0), 2, 2, (0.62, 0.42, 0.22), (0, 0, 1))
    lathe('room', [(0, 0), (0.05, 0), (0.05, 0.002), (0, 0.002)], (fx + 0.04, fy + 0.06, BACK + 0.0375), 20, CREAM,
          turned('x', 90))  # fmt: skip


def build_whale(at: Vector) -> None:
    loops = []
    for k in range(11):
        t = k / 10
        size = 0.062 * math.sin(math.pi * min(t * 0.92 + 0.06, 1)) ** 0.65 * (1.25 - 0.9 * t) + 0.004
        rise = 0.055 * max(t - 0.55, 0) ** 1.4 * 4
        loops.append(
            [
                at + Vector((-0.16 + 0.34 * t, rise + size * 0.85 * math.sin(a), size * math.cos(a)))
                for a in (2 * math.pi * i / 12 for i in range(12))
            ]
        )
    loft('room', loops, (0.2, 0.25, 0.26))
    tail = at + Vector((0.18, 0.066, 0))
    for side in (-1, 1):
        kit.hexahedron('room', [tail + Vector((dx, dy, dz * side)) for dy in (0,) for dx, dy, dz in (
            (-0.02, 0, 0), (0.02, 0, 0), (0.0, 0.012, 0), (0.02, 0.012, 0),
            (0.03, 0.03, 0.06), (0.05, 0.03, 0.06), (0.03, 0.038, 0.06), (0.05, 0.038, 0.06))], 0.002, (0.2, 0.25, 0.26))  # fmt: skip


def build_bunks(floor: float) -> None:
    x0, x1, z0, z1 = 1.62, RIGHT, BACK, 0.12
    for x, z in ((x0, z1), (x0, z0 + 0.05)):
        box('room', (x, (floor + TOP) / 2 - 0.1, z), (0.06, TOP - floor - 0.25, 0.06), 0.008, WARM_WOOD)
    for i, y in enumerate((floor + 0.42, floor + 1.38)):
        box('room', (x0, y, (z0 + z1) / 2), (0.045, 0.2, z1 - z0), 0.008, WARM_WOOD)
        box('room', ((x0 + x1) / 2, y, z1), (x1 - x0, 0.2, 0.045), 0.008, WARM_WOOD)
        cushion('room', ((x0 + x1) / 2, y + 0.1, (z0 + z1) / 2), (x1 - x0 - 0.05, 0.16, z1 - z0 - 0.06), CREAM)
        # Blanket with soft folds
        rows = []
        for k in range(15):
            t = k / 14
            z = z0 + 0.62 + (z1 - z0 - 0.66) * t
            row = []
            for j in range(9):
                s = j / 8
                fold = 0.012 * math.sin(7 * t + 5 * s + i * 2) + 0.012 * math.sin(3 * s + 11 * t)
                drop = 0.16 * max(0.12 - s, 0) / 0.12
                row.append((x0 - 0.03 + (x1 - x0 - 0.0) * s, y + 0.2 + fold - drop, z))
            rows.append(row)
        loft('room', [row + [(p[0], p[1] - 0.05, p[2]) for p in reversed(row)] for row in rows],
             (OCHRE, SAGE)[i])  # fmt: skip
        cushion('room', ((x0 + x1) / 2 + 0.05, y + 0.24, z0 + 0.3), (0.66, 0.15, 0.42), (0.78, 0.72, 0.6),
                turned('x', -10))  # fmt: skip
    # Drawers under the lower bed
    for k in range(3):
        cz = z0 + 0.36 + k * 0.66
        box('room', (x0 - 0.005, floor + 0.17, cz), (0.03, 0.26, 0.62), 0.006, vary(PALE_WOOD, 0.08))
        ball((x0 - 0.028, floor + 0.2, cz), 0.016, DARK_WOOD)
    # Ladder at the window end
    for dz in (0.1, 0.42):
        tube('room', [(x0 - 0.06, floor, z1 - dz), (x0 - 0.035, floor + 1.75, z1 - dz)], 0.016, 8, PALE_WOOD)
    for k in range(5):
        y = 0.28 + 0.29 * k
        tube('room', [(x0 - 0.055, floor + y, z1 - 0.1), (x0 - 0.055, floor + y, z1 - 0.42)], 0.013, 8, PALE_WOOD)
    # Curtain of the upper bed, half drawn
    top = floor + 2.12
    tube('room', [(x0 - 0.03, top, z0), (x0 - 0.03, top, z1 + 0.05)], 0.009, 8, DARK_WOOD)
    rows = []
    for k in range(6):
        t = k / 5
        row = []
        for j in range(41):
            s = j / 40
            wave = math.sin(j * math.pi / 2.5) * (0.022 + 0.014 * t)
            row.append((x0 - 0.035 + wave, top - 0.01 - 0.74 * t, z0 + 0.03 + 0.62 * s))
        rows.append(row)
    loft('room', rows, shade(RUST, 0.9), closed=False, facing=(-1, 0, 0))


def build_left_wall(floor: float) -> None:
    """The inner door of the airlock, and the hooks beside it."""
    x = LEFT + 0.002
    cy, cz = floor + 1.0, 0.0
    outline = lambda w, h, r, d: [(x + d, cy + b, cz - a) for a, b in rounded_rectangle(w, h, r)]
    loft('room-gloss', [outline(0.5, 0.98, 0.24, 0), outline(0.5, 0.98, 0.24, 0.05), outline(0.48, 0.96, 0.22, 0.06),
                        outline(0.41, 0.89, 0.16, 0.06), outline(0.405, 0.885, 0.155, 0.03), outline(0.4, 0.88, 0.15, 0.03),
                        outline(0.36, 0.84, 0.13, 0.05), outline(0.3, 0.78, 0.1, 0.05)], (0.11, 0.24, 0.19))  # fmt: skip
    tube('room-gloss', [(x + 0.05, cy, cz + 0.27), (x + 0.1, cy, cz + 0.27), (x + 0.1, cy, cz + 0.02)], 0.014, 8, CREAM)
    # Coats on pegs
    rail_y = floor + 1.72
    box('room', (LEFT + 0.02, rail_y, 0.82), (0.03, 0.09, 0.62), 0.008, WARM_WOOD)
    for k, (z, tone) in enumerate(((0.68, OCHRE), (0.96, INK))):
        tube('room', [(LEFT + 0.03, rail_y, z), (LEFT + 0.1, rail_y + 0.02, z)], 0.011, 8, DARK_WOOD)
        loops = []
        for y, wide, thick in ((-0.86, 0.17, 0.05), (-0.8, 0.175, 0.06), (-0.4, 0.15, 0.065), (-0.16, 0.16, 0.07),
                               (-0.08, 0.13, 0.055), (-0.03, 0.05, 0.035), (0.02, 0.045, 0.03)):  # fmt: skip
            loops.append(
                [
                    (LEFT + 0.09 + thick * math.cos(a) * (1 + 0.12 * math.sin(5 * a + k)), rail_y + y, z + wide * math.sin(a))
                    for a in (2 * math.pi * i / 20 for i in range(20))
                ]
            )
        loft('room', loops, tone)
        for side in (-1, 1):
            tube('room', [(LEFT + 0.1, rail_y - 0.1, z + side * 0.12), (LEFT + 0.11, rail_y - 0.3, z + side * 0.17),
                          (LEFT + 0.12, rail_y - 0.62, z + side * 0.165)], [0.045, 0.045, 0.04], 10, tone)  # fmt: skip
