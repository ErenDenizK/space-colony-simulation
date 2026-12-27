"""The two rooms of house-d. Everything here is lit by the room lamp in the material, with baked shade."""

import math

import numpy as np
from dimensions import *  # noqa: F403
from shapes import *  # noqa: F403

WALL = srgb(0xE6D8BE)
WOOD = srgb(0xB08F69)
WOOD_DARK = srgb(0x7E5A3A)
CREAM = srgb(0xDCD0B8)
TEAL = srgb(0x4F7470)
RUST = srgb(0x9A4F3E)
OCHER = srgb(0xC79A4B)
LEAF = srgb(0x5C7F45)
LEAF_DARK = srgb(0x47683A)
CLAY = srgb(0xB06A47)

random = np.random.default_rng(23)


def wall_z(y, inset=0.0):
    """Depth of the curved back wall at a height, so that furniture can be fitted to it."""
    r = LINER_R - inset
    return -math.sqrt(max(r * r - (y - TANK_Y) ** 2, 0))


def build_rooms():
    build_lining("room", -3.05, 0.8)
    build_lining("snug", -5.3, -3.15)
    build_sofa()
    build_shelves()
    build_table()
    build_plants()
    build_partition()
    build_inner_hatch()
    build_window_seat()
    build_snug()


def build_lining(name, x0, x1):
    angles = np.radians(np.linspace(-46, 226, 40 if name == "room" else 26))
    columns = np.linspace(x0, x1, 18 if name == "room" else 10)
    hole = math.asin(TANK_R * math.sin(math.radians(PORTHOLE_A)) / LINER_R)
    if name == "snug":
        columns = np.sort(np.append(columns, [PORTHOLE_X - 0.34, PORTHOLE_X + 0.34]))
        angles = np.sort(np.append(angles, [hole - 0.34 / LINER_R, hole + 0.34 / LINER_R]))
    verts = [(x, TANK_Y + LINER_R * math.sin(t), LINER_R * math.cos(t)) for x in columns for t in angles]
    faces, count = [], len(angles)
    for i in range(len(columns) - 1):
        for j in range(count - 1):
            x, t = (columns[i] + columns[i + 1]) / 2, (angles[j] + angles[j + 1]) / 2
            y = TANK_Y + LINER_R * math.sin(t)
            if math.cos(t) > 0 and name == "room" and abs(x - WINDOW[0]) < WINDOW_W / 2 + 0.1 and abs(y - WINDOW[1]) < WINDOW_H / 2 + 0.08:
                continue
            if math.cos(t) > 0 and name == "snug" and max(abs(x - PORTHOLE_X), abs(t - hole) * LINER_R) < 0.34:
                continue
            faces.append([i * count + j, i * count + j + 1, (i + 1) * count + j + 1, (i + 1) * count + j])
    # Boards up to the shoulder, plain lining above.
    add(verts, faces, name, flip=False, group=name, occlusion=0.8,
        paint=lambda c: np.where((c[:, 1:2] < 1.66), WOOD * 1.05, WALL))
    for x in np.arange(x0 + 0.42, x1, 0.86):
        lathe([(LINER_R + 0.01, x - 0.028), (LINER_R - 0.05, x - 0.024), (LINER_R - 0.055, x - 0.018), (LINER_R - 0.055, x + 0.018), (LINER_R - 0.05, x + 0.024), (LINER_R + 0.01, x + 0.028)],
              (0, TANK_Y, 0), name, axis="x", segments=22 if name == "room" else 12, start=38, end=222, color=WOOD, group=name, occlusion=0.4)
    path = [(x, 1.62, wall_z(1.62) + 0.012) for x in np.linspace(x0, x1, 8)]
    ribbon(path, [(0, 0, 1)] * 8, 0.05, 0.02, name, side_axis=(0, 1, 0), color=WOOD_DARK, group=name)
    boards = 11 if name == "room" else 5
    for i in range(boards):
        z = -1.2 + 2.4 * (i + 0.5) / boards
        box(((x0 + x1) / 2, FLOOR - 0.02, z), (x1 - x0, 0.04, 2.4 / boards - 0.008), name, bevel=0, cuts=(12 if name == "room" else 5, 1, 1), group=name, occlusion=0.8,
            color=WOOD * float(random.uniform(0.62, 0.78)))
    for x in (x0, x1):
        if name == "snug" and x == x0:
            # The end wall leaves the manhole open: rings from the round hole out to walls and floor.
            rays = np.linspace(0, math.tau, 48, endpoint=False)
            reach = [min(LINER_R, (TANK_Y - FLOOR) / max(-math.sin(a), 1e-6)) for a in rays]
            rings = [[(x, TANK_Y + (0.44 + (far - 0.44) * t) * math.sin(a), (0.44 + (far - 0.44) * t) * math.cos(a)) for a, far in zip(rays, reach)]
                     for t in (0, 0.33, 0.66, 1)]
            loft(rings, name, color=WALL * np.array([0.94, 0.9, 0.82]), flip=False, group=name, occlusion=0.8)
            continue
        rows = []
        for y in np.linspace(FLOOR, TANK_Y + LINER_R - 0.001, 16):
            half = math.sqrt(max(LINER_R**2 - (y - TANK_Y) ** 2, 0))
            rows.append([(x, y, z) for z in np.linspace(-half, half, 18)])
        loft(rows, name, close_points=False, color=WALL * np.array([0.94, 0.9, 0.82]), flip=(x == x0), group=name, occlusion=0.8)


def build_sofa():
    """A bed-sofa fitted to the curve of the back wall."""
    x0, x1 = -2.55, -0.05
    seat = FLOOR + 0.40
    mid, long_ = (x0 + x1) / 2, x1 - x0
    box((mid, FLOOR + 0.15, -0.86), (long_, 0.30, 0.62), "room", color=WOOD, bevel=0.012, group="room", occlusion=0.7, cuts=(10, 2, 2))
    for i in range(3):
        box((x0 + long_ * (i + 0.5) / 3, FLOOR + 0.15, -0.545), (long_ / 3 - 0.05, 0.22, 0.02), "room", color=WOOD * 1.1, bevel=0.006, group="room")
        box((x0 + long_ * (i + 0.5) / 3, FLOOR + 0.20, -0.53), (0.12, 0.018, 0.02), "room", color=WOOD_DARK, bevel=0.004, group="room")
    for i in range(2):
        pillow((x0 + long_ * (i + 0.5) / 2, seat, -0.84), (long_ / 2 + 0.01, 0.21, 0.70), "room", color=TEAL * (1 + 0.06 * i), group="room", occlusion=0.6, across=14, along=10, seed=i)
    for i, (dx, tone, roll, width) in enumerate(((0.32, OCHER, 0.10, 0.46), (0.78, CREAM, -0.06, 0.50), (1.72, RUST, 0.05, 0.44), (2.16, CREAM * 0.9, -0.12, 0.48))):
        pillow((x0 + dx, seat + 0.29, -1.13), (width, 0.42, 0.17), "room", color=tone, pitch=-0.28, roll=roll, group="room", occlusion=0.6, seed=i + 3, across=14, along=10)
    # A blanket thrown over the edge.
    rows = []
    for u in np.linspace(0, 1, 16):
        x = x0 + 1.12 + 0.52 * u
        fold = 0.012 * math.sin(u * 17)
        profile = [(seat + 0.115, -1.05), (seat + 0.122, -0.85), (seat + 0.118, -0.62), (seat + 0.10, -0.52), (seat + 0.03, -0.475), (seat - 0.10, -0.47), (seat - 0.24 + 0.02 * math.sin(u * 5), -0.46)]
        rows.append([(x, y + fold, z + fold * (1 if i > 3 else 0)) for i, (y, z) in enumerate(profile)])
    loft(rows, "room", close_points=False, group="room", angle=80,
         paint=lambda c: np.where(np.floor((c[:, 0:1] - x0 - 1.12) / 0.52 * 15) % 5 == 2, CREAM, RUST))


def books(x, y, z, width, seed):
    """A short run of books, some leaning."""
    rng = np.random.default_rng(seed)
    tones = [TEAL, RUST, CREAM * 0.85, OCHER, WOOD_DARK, srgb(0x6D7F8A), srgb(0x8E8468)]
    end = x + width
    while x < end:
        thick = float(rng.uniform(0.022, 0.05))
        tall = float(rng.uniform(0.17, 0.25))
        lean = 0.16 if rng.random() > 0.86 else 0.0
        box((x + thick / 2 + lean * tall / 2, y + tall / 2, z), (thick - 0.003, tall, 0.15), "room", color=tones[int(rng.integers(len(tones)))] * float(rng.uniform(0.8, 1.05)),
            bevel=0, roll=-lean, group="room")
        x += thick + lean * tall


def build_shelves():
    for y, x0, x1, deep in ((2.20, -2.72, 0.45, 0.25), (2.66, -2.72, -0.72, 0.24)):
        back = wall_z(y + 0.12)
        box(((x0 + x1) / 2, y, back + deep / 2), (x1 - x0, 0.035, deep), "room", color=WOOD, bevel=0.006, segments=1, cuts=(16, 1, 2), group="room", occlusion=0.7)
        for x in (x0 + 0.3, (x0 + x1) / 2, x1 - 0.3):
            box((x, y - 0.07, back + deep * 0.36), (0.025, 0.11, deep * 0.6), "room", color=WOOD_DARK, bevel=0.005, segments=1, group="room")
    z1, z2 = wall_z(2.32) + 0.14, wall_z(2.78) + 0.13
    books(-2.62, 2.22, z1, 0.62, 4)
    books(-0.62, 2.22, z1, 0.42, 9)
    books(-1.75, 2.68, z2, 0.55, 14)
    jar = lambda x, y, z, r, h, tone: lathe([(0.001, y), (r * 0.92, y), (r, y + 0.012), (r, y + h * 0.75), (r * 0.8, y + h * 0.86), (r * 0.82, y + h * 0.88), (r * 0.82, y + h), (0.001, y + h)],
                                            (x, 0, z), "room", segments=16, color=tone, group="room")
    for i, (x, tone, r, h) in enumerate(((-1.72, OCHER, 0.055, 0.15), (-1.58, CREAM, 0.05, 0.17), (-1.44, RUST, 0.055, 0.13), (0.02, CREAM, 0.06, 0.18), (0.16, OCHER * 0.8, 0.05, 0.14))):
        jar(x, 2.218, z1 + 0.01, r, h, tone)
    # A small radio, and storage bins from the cargo hold above.
    box((-1.12, 2.31, z1 + 0.02), (0.30, 0.17, 0.13), "room", color=WOOD_DARK, bevel=0.02, group="room")
    lathe([(0.055, 0.0), (0.05, 0.012), (0.001, 0.014)], (-1.19, 2.31, z1 + 0.085), "room", axis="z", segments=18, color=CREAM, group="room")
    tube([(-1.0, 2.39, z1), (-0.92, 2.60, z1 - 0.01)], 0.004, "room", sides=5, color=STEEL, group="room")
    for x in (-2.52, -2.18):
        box((x, 2.78, z2), (0.29, 0.20, 0.20), "room", color=CREAM * 0.8, bevel=0.02, group="room")
    # A framed picture of a sea, between the shelves and the galley end.
    px, py = 0.28, 2.72
    pz = wall_z(py) + 0.06
    lean_back = 0.38
    box((px, py, pz), (0.44, 0.34, 0.025), "room", color=WOOD_DARK, bevel=0.006, pitch=lean_back, group="room")
    grid = turn([(-0.19 + 0.38 * i / 1, -0.14 + 0.28 * j / 6, 0.016) for j in range(7) for i in range(2)], pitch=lean_back) + np.array([px, py, pz])
    add(grid, [[j * 2, j * 2 + 1, j * 2 + 3, j * 2 + 2] for j in range(6)], "room", flip=False, group="room", flat=True,
        paint=lambda c: np.where(c[:, 1:2] > py - 0.02, srgb(0xC9D3CC), srgb(0x3F6F7C)))


def mug(x, y, z, tone):
    lathe([(0.001, y), (0.034, y), (0.038, y + 0.008), (0.040, y + 0.085), (0.036, y + 0.087), (0.034, y + 0.02), (0.001, y + 0.018)], (x, 0, z), "room", segments=16, color=tone, group="room")
    tube([(x + 0.038, y + 0.07, z), (x + 0.062, y + 0.064, z), (x + 0.066, y + 0.042, z), (x + 0.054, y + 0.024, z), (x + 0.037, y + 0.02, z)], 0.006, "room", sides=6, color=tone, group="room")


def stool(x, z, turn_=0.0):
    lathe([(0.001, FLOOR + 0.45), (0.15, FLOOR + 0.45), (0.17, FLOOR + 0.44), (0.17, FLOOR + 0.415), (0.15, FLOOR + 0.405), (0.001, FLOOR + 0.405)], (x, 0, z), "room", segments=24, color=WOOD, group="room")
    for k in range(3):
        a = turn_ + k * math.tau / 3
        tube([(x + 0.10 * math.cos(a), FLOOR + 0.41, z + 0.10 * math.sin(a)), (x + 0.17 * math.cos(a), FLOOR, z + 0.17 * math.sin(a))], 0.014, "room", sides=8, color=WOOD_DARK, group="room")


def build_table():
    x, z, top = -0.42, 0.42, FLOOR + 0.73
    outline = rounded_rect(1.12, 0.74, 0.2, 5, 3)
    loops = []
    for inset, y in ((0.02, top - 0.035), (0.0, top - 0.028), (0.0, top - 0.007), (0.008, top)):
        loops.append([(x + px * (1 - inset), y, z + pz * (1 - inset)) for px, pz in outline])
    loops += [[(x + px * k, top, z + pz * k) for px, pz in outline] for k in (0.8, 0.5, 0.2)]
    loft(loops, "room", caps=True, color=WOOD * 1.1, group="room", occlusion=0.6)
    for sx in (-0.42, 0.42):
        for sz in (-0.24, 0.24):
            tube([(x + sx, top - 0.03, z + sz), (x + sx * 1.1, FLOOR, z + sz * 1.12)], [0.024, 0.016], "room", sides=10, color=WOOD_DARK, group="room")
    mug(x + 0.22, top, z + 0.12, CREAM)
    mug(x - 0.10, top, z - 0.19, TEAL)
    # Teapot.
    px, pz = x + 0.10, z - 0.06
    lathe([(0.001, top), (0.055, top), (0.085, top + 0.035), (0.088, top + 0.07), (0.065, top + 0.115), (0.038, top + 0.125), (0.036, top + 0.135), (0.012, top + 0.142), (0.014, top + 0.158), (0.001, top + 0.162)],
          (px, 0, pz), "room", segments=20, color=RUST, group="room")
    tube([(px - 0.07, top + 0.05, pz), (px - 0.12, top + 0.085, pz), (px - 0.145, top + 0.125, pz)], [0.018, 0.012, 0.009], "room", sides=8, color=RUST, group="room")
    tube([(px + 0.07, top + 0.105, pz), (px + 0.12, top + 0.105, pz), (px + 0.135, top + 0.07, pz), (px + 0.115, top + 0.035, pz), (px + 0.082, top + 0.03, pz)], 0.008, "room", sides=6, color=RUST, group="room")
    # A bowl with the first harvest.
    bx, bz = x - 0.33, z + 0.02
    lathe([(0.001, top), (0.05, top), (0.055, top + 0.01), (0.12, top + 0.065), (0.125, top + 0.07), (0.115, top + 0.068), (0.05, top + 0.02), (0.001, top + 0.018)], (bx, 0, bz), "room", segments=22, color=CREAM, group="room")
    for dx, dz, dy, tone in ((-0.035, 0.02, 0.055, RUST), (0.04, 0.03, 0.055, OCHER), (0.0, -0.045, 0.055, LEAF), (0.005, 0.005, 0.095, RUST)):
        pillow((bx + dx, top + dy, bz + dz), (0.075, 0.07, 0.075), "room", color=tone, across=10, along=8, group="room")
    # An open book, face up.
    sheet = []
    for u in np.linspace(-1, 1, 9):
        lift = 0.016 * (1 - abs(u)) ** 0.5 * (1 if u else 0.2) + 0.006
        sheet.append(turn([(0.13 * u, lift, -0.09), (0.13 * u, lift, 0.09)], yaw=0.35) + np.array([x + 0.36, top + 0.002, z - 0.14]))
    loft(sheet, "room", close_points=False, color=CREAM * 1.08, group="room", flip=True)
    stool(x - 0.85, z + 0.02, 0.4)
    stool(x + 0.12, z - 0.62, 1.1)
    # The lamp over the table: a shade of parachute cloth. The room is lit from its middle.
    lx, ly, lz = MAIN_LAMP
    lathe([(0.055, ly + 0.17), (0.19, ly - 0.02), (0.193, ly - 0.03), (0.187, ly - 0.03), (0.055, ly + 0.16)], (lx, 0, lz), "glow_shade", segments=32, flip=False, group="lamp")
    lathe([(0.001, ly + 0.045), (0.035, ly + 0.035), (0.048, ly), (0.035, ly - 0.035), (0.001, ly - 0.048)], (lx, 0, lz), "glow_lamp", segments=18, group="lamp")
    ceiling = TANK_Y + math.sqrt(LINER_R**2 - lz * lz)
    tube([(lx, ly + 0.15, lz), (lx, ceiling, lz)], 0.008, "room", sides=6, color=DARK_WARM, group="lamp")
    lathe([(0.001, ly + 0.19), (0.03, ly + 0.185), (0.056, ly + 0.165), (0.05, ly + 0.15)], (lx, 0, lz), "room", segments=16, color=DARK_WARM, group="lamp")
    # Rug.
    rug = rounded_rect(2.2, 1.0, 0.06, 3, 8)
    loft([[(-1.1 + px * k, FLOOR + 0.012, 0.35 + pz * k) for px, pz in rug] for k in (1.0, 0.93, 0.86, 0.5, 0.001)], "room", group="room", occlusion=0.7, flip=False,
         paint=lambda c: np.where((np.maximum(np.abs(c[:, 0:1] + 1.1) / 1.1, np.abs(c[:, 2:3] - 0.35) / 0.5) > 0.86), CREAM * 0.9, RUST * 0.9))


def leaf(base, direction, length, width, droop, tone, material="room", group="room"):
    """A single arched leaf with a folded middle."""
    direction = np.asarray(direction, dtype=float) / np.linalg.norm(direction)
    side = np.cross(direction, [0, 1, 0])
    side = side / max(np.linalg.norm(side), 1e-6)
    rows, spine = [], np.asarray(base, dtype=float)
    steps, heading = 5, direction.copy()
    for i in range(steps + 1):
        t = i / steps
        half = width / 2 * math.sin(math.pi * min(t * 0.94 + 0.06, 1)) ** 0.8
        up = np.cross(side, heading)
        rows.append([spine - side * half + up * half * 0.35, spine, spine + side * half + up * half * 0.35])
        heading = heading + np.array([0, -droop / steps, 0])
        heading = heading / np.linalg.norm(heading)
        spine = spine + heading * length / steps
    loft(rows, material, close_points=False, color=tone, group=group, angle=80, flip=False)


def pot(x, y, z, r, h, tone):
    lathe([(0.001, y), (r * 0.72, y), (r * 0.74, y + 0.01), (r * 0.95, y + h * 0.8), (r * 1.06, y + h * 0.8), (r * 1.08, y + h * 0.84), (r * 1.08, y + h), (r * 0.95, y + h), (r * 0.92, y + h * 0.88), (0.001, y + h * 0.88)],
          (x, 0, z), "room", segments=24, color=tone, group="room", occlusion=0.4)


def build_plants():
    # The tall one by the window. At night its leaves are what moves over the ground outside.
    x, z = -1.62, 0.98
    pot(x, FLOOR, z, 0.17, 0.30, CLAY)
    for i in range(13):
        a = i * 2.39996 + 0.4
        tall = 0.50 + 0.072 * i
        lean = 0.30 - 0.016 * i
        base = np.array([x, FLOOR + 0.28, z])
        tip = base + np.array([math.cos(a) * lean, tall, math.sin(a) * lean * 0.75])
        middle = (base + tip) / 2 + np.array([math.cos(a) * -0.03, 0.04, math.sin(a) * -0.03])
        tube([base, middle, tip], [0.011, 0.009, 0.006], "room", sides=5, color=LEAF_DARK, group="room")
        leaf(tip, (math.cos(a), 0.55, math.sin(a) * 0.8), 0.38 - 0.006 * i, 0.20, 1.3, (LEAF if i % 3 else LEAF_DARK) * float(random.uniform(0.9, 1.15)))
    # A small one on the sill, and one that hangs from the upper shelf.
    x, y, z = -0.28, WINDOW[1] - WINDOW_H / 2 + 0.012, 1.66
    pot(x, y, z, 0.075, 0.12, CREAM)
    for i in range(5):
        a = i * 2.39996 + 0.9
        tip = np.array([x + 0.09 * math.cos(a), y + 0.27 + 0.055 * i, z + 0.05 * math.sin(a)])
        tube([(x, y + 0.10, z), tip], [0.005, 0.003], "room", sides=4, color=LEAF_DARK, group="room")
        leaf(tip, (math.cos(a), 0.5, math.sin(a) * 0.6), 0.16, 0.085, 1.3, LEAF * float(random.uniform(0.95, 1.2)))
    for i in range(9):
        a = i * 2.39996
        leaf((x, y + 0.11, z), (math.cos(a), 0.9 + 0.5 * (i % 2), math.sin(a) * 0.8), 0.17 + 0.03 * (i % 3), 0.045, 1.6, LEAF * float(random.uniform(0.95, 1.2)))
    x, y = -0.92, 2.68
    z = wall_z(2.78) + 0.14
    pot(x, y, z, 0.085, 0.13, CLAY)
    for i in range(9):
        a = -0.5 + i * 0.52
        start = np.array([x + 0.05 * math.cos(a), y + 0.12, z + 0.05 * abs(math.sin(a))])
        length = 0.28 + 0.13 * (i % 3)
        path = [start, start + np.array([0.09 * math.cos(a), 0.03, 0.10]), start + np.array([0.13 * math.cos(a), -length * 0.5, 0.13]), start + np.array([0.14 * math.cos(a), -length, 0.12])]
        tube(path, 0.004, "room", sides=4, color=LEAF_DARK, group="room")
        for t in np.linspace(0.25, 1, 6):
            p = np.array([np.interp(t * 3, range(4), [q[k] for q in path]) for k in range(3)])
            leaf(p, (math.cos(a + t * 9), -0.2, 0.8), 0.07, 0.05, 0.6, LEAF * float(random.uniform(0.9, 1.2)))


def build_partition():
    """The wall to the bedroom: a doorway with a curtain, and hooks for what hangs by the door."""
    x = -3.05
    z0, wide, tall = -0.15, 0.80, 1.92
    outline = rounded_rect(wide, tall, 0.18, 6)
    def flat(points, depth):
        return [(x + depth, FLOOR + tall / 2 + py, z0 + pz) for pz, py in points]
    loft([flat(outline * 1.0, 0.0), flat(outline, 0.045), flat(outline + np.sign(outline) * 0.055, 0.045), flat(outline + np.sign(outline) * 0.06, 0.0)], "room", color=WOOD, group="room")
    add(flat(outline, 0.006), [list(range(len(outline)))], "room", color=srgb(0x6A5136), group="room", flip=True)
    rows = []
    for y in np.linspace(FLOOR + 0.03, FLOOR + tall - 0.03, 8):
        gather = 1 - 0.10 * math.sin(math.pi * (y - FLOOR) / tall)
        rows.append([(x + 0.045 + 0.022 * math.sin(i * 1.25 + 0.3 * y), y, z0 - wide / 2 + 0.02 + 0.44 * gather * i / 24) for i in range(25)])
    loft(rows, "room", close_points=False, color=srgb(0x93A29A), group="room", occlusion=0.4, angle=80, flip=False)
    # Hooks, a jacket, and a hat.
    box((x + 0.02, 2.52, 0.86), (0.03, 0.07, 0.72), "room", color=WOOD_DARK, bevel=0.008, group="room")
    for z in (0.62, 0.86, 1.10):
        tube([(x + 0.03, 2.52, z), (x + 0.085, 2.51, z), (x + 0.095, 2.55, z)], 0.008, "room", sides=6, color=STEEL, group="room")
    rows = []
    for k, (y, wide_, deep) in enumerate(((2.50, 0.05, 0.03), (2.46, 0.13, 0.05), (2.40, 0.20, 0.07), (2.2, 0.215, 0.085), (1.95, 0.21, 0.085), (1.72, 0.235, 0.095), (1.70, 0.225, 0.08))):
        ring = []
        for i in range(20):
            a = math.tau * i / 20
            fold = 1 + 0.10 * math.sin(a * 5 + k * 0.4) * min(k / 3, 1)
            ring.append((x + 0.10 + deep * math.cos(a) * fold * 0.9, y, 0.70 + wide_ * math.sin(a) * fold))
        rows.append(ring)
    loft(rows, "room", caps=True, color=RUST * 0.95, group="room", occlusion=0.5, angle=80)


def build_inner_hatch():
    """The inner door of the airlock, always shut while the outer one is in use."""
    x, z0, wide, tall = 0.8, 0.12, 0.86, 1.86
    outline = rounded_rect(wide, tall, 0.22, 6)

    def flat(inset, depth):
        grown = rounded_rect(wide - 2 * inset, tall - 2 * inset, 0.22 - inset * 0.8, 6)
        return [(x - depth, FLOOR + 0.06 + tall / 2 + py, z0 + pz) for pz, py in grown]

    loft([flat(-0.09, 0.0), flat(-0.085, 0.05), flat(-0.07, 0.06), flat(0.0, 0.06), flat(0.012, 0.05), flat(0.012, 0.03), flat(0.05, 0.03), flat(0.06, 0.042), flat(0.14, 0.042), flat(0.15, 0.03)],
         "room", color=CREAM * 0.9, group="room", occlusion=0.4)
    add(flat(0.15, 0.03), [list(range(len(outline)))], "room", color=CREAM * 0.82, group="room", flip=True)
    lathe([(0.14, x - 0.03), (0.14, x - 0.07), (0.10, x - 0.075), (0.10, x - 0.045), (0.001, x - 0.045)], (0, FLOOR + 1.52, z0), "room", axis="x", segments=20, color=DARK_WARM, group="room")
    tube([(x - 0.04, FLOOR + 1.0, z0 - 0.26), (x - 0.10, FLOOR + 1.0, z0 - 0.26), (x - 0.10, FLOOR + 1.0, z0 - 0.06)], 0.014, "room", sides=7, color=STEEL, group="room")


def build_window_seat():
    """The reveal is as deep as a bench, so it is one."""
    y = WINDOW[1] - WINDOW_H / 2
    box((-1.66, y - 0.02, 1.45), (1.18, 0.05, 0.42), "room", color=WOOD, bevel=0.012, group="room", occlusion=0.5, cuts=(8, 1, 3))
    pillow((-1.60, y + 0.045, 1.60), (1.10, 0.11, 0.40), "room", color=OCHER, group="room", occlusion=0.5, across=14, along=10)
    pillow((-2.03, y + 0.24, 1.60), (0.36, 0.34, 0.15), "room", color=CREAM, yaw=math.pi / 2 - 0.25, pitch=-0.35, group="room", across=14, along=10, seed=4)


def build_snug():
    """The bedroom: a bunk under the porthole and a small lamp."""
    x0, x1 = -5.15, -3.2
    box(((x0 + x1) / 2, FLOOR + 0.22, -0.72), (x1 - x0, 0.44, 0.9), "snug", color=WOOD, bevel=0.012, group="snug", occlusion=0.6, cuts=(6, 2, 3))
    pillow(((x0 + x1) / 2, FLOOR + 0.50, -0.72), (x1 - x0, 0.20, 0.92), "snug", color=CREAM, group="snug", occlusion=0.5, across=14, along=10)
    pillow(((x0 + x1) / 2 + 0.25, FLOOR + 0.58, -0.70), (x1 - x0 - 0.5, 0.17, 0.95), "snug", color=RUST, group="snug", occlusion=0.5, across=14, along=10, seed=2)
    pillow((x0 + 0.25, FLOOR + 0.68, -0.72), (0.34, 0.18, 0.60), "snug", color=CREAM * 1.05, group="snug", across=14, along=10, seed=5)
    y = 2.3
    box((-4.1, y, wall_z(y + 0.1) + 0.12), (1.5, 0.03, 0.22), "snug", color=WOOD, bevel=0.005, group="snug", occlusion=0.5, cuts=(6, 1, 1))
    for i, (x, tone, h) in enumerate(((-4.6, TEAL, 0.20), (-4.55, RUST, 0.22), (-4.5, CREAM, 0.18), (-4.45, OCHER, 0.21), (-3.8, TEAL, 0.14), (-3.62, CLAY, 0.12))):
        box((x, y + 0.015 + h / 2, wall_z(y + 0.1) + 0.12), (0.045 if i < 4 else 0.12, h, 0.14), "snug", color=tone, bevel=0.004, group="snug")
    lx, ly, lz = SNUG_LAMP
    lathe([(0.001, ly + 0.09), (0.06, ly + 0.07), (0.09, ly), (0.06, ly - 0.07), (0.001, ly - 0.09)], (lx, 0, lz), "glow_shade", segments=20, group="lamp")
    tube([(lx, ly + 0.08, lz), (lx, TANK_Y + math.sqrt(LINER_R**2 - lz * lz), lz)], 0.008, "snug", sides=6, color=DARK_WARM, group="lamp")
