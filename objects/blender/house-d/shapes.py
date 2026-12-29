"""Small modeling kit for house-d.

Everything here uses the game's axes: meters, y up, front toward +z. Meshes are turned into
Blender's z-up space only when they are created, so the numbers in build.py match the stage.
"""

import inspect
import math

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

PARTS = []


def to_blender(points):
    points = np.asarray(points, dtype=float).reshape(-1, 3)
    return np.stack([points[:, 0], -points[:, 2], points[:, 1]], axis=1)


def srgb(hex_color):
    """Linear RGB from a hex color, because vertex colors are linear."""
    channels = [((hex_color >> shift) & 255) / 255 for shift in (16, 8, 0)]
    return np.array([c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in channels])


def smoothstep(low, high, value):
    t = np.clip((np.asarray(value, dtype=float) - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def lumps(x, y, seed=0.0):
    """Cheap smooth unevenness in [-1, 1] for filled cloth and drifts."""
    return (
        np.sin(x * 2.1 + seed * 1.7) * np.cos(y * 1.7 - seed)
        + np.sin(x * 4.3 - y * 3.1 + seed * 2.9) * 0.5
        + np.sin(x * 7.9 + y * 8.7 + seed * 0.7) * 0.25
    ) / 1.75


class Part:
    """One mesh with a finish, a color per face corner, and how its shading is baked."""

    def __init__(self, mesh, material, color, occlusion, wear, group, paint):
        self.material = material
        self.group = group
        self.occlusion = occlusion
        count = len(mesh.vertices)
        self.verts = np.empty(count * 3)
        mesh.vertices.foreach_get("co", self.verts)
        self.verts = self.verts.reshape(-1, 3)
        self.loop_verts = np.empty(len(mesh.loops), dtype=int)
        mesh.loops.foreach_get("vertex_index", self.loop_verts)
        self.face_sizes = np.array([p.loop_total for p in mesh.polygons], dtype=int)
        self.loop_normals = np.empty(len(mesh.loops) * 3)
        mesh.corner_normals.foreach_get("vector", self.loop_normals)
        self.loop_normals = self.loop_normals.reshape(-1, 3)
        self.loop_faces = np.repeat(np.arange(len(self.face_sizes)), self.face_sizes)
        areas = np.array([p.area for p in mesh.polygons])
        self.colors = np.tile(np.asarray(color, dtype=float), (len(mesh.loops), 1))
        if paint is not None:
            centers = np.array([p.center for p in mesh.polygons])
            centers = np.stack([centers[:, 0], centers[:, 2], -centers[:, 1]], axis=1)
            self.colors = np.asarray(paint(centers), dtype=float)[self.loop_faces]
        if wear > 0 and len(areas) > 6:
            # Hands and grit polish edges first: narrow bevel faces are lighter than the faces beside them.
            perimeter = np.array(
                [
                    min(
                        mesh.edges[mesh.loops[i].edge_index].vertices[:] and
                        (mesh.vertices[mesh.edges[mesh.loops[i].edge_index].vertices[0]].co
                         - mesh.vertices[mesh.edges[mesh.loops[i].edge_index].vertices[1]].co).length
                        for i in p.loop_indices
                    )
                    for p in mesh.polygons
                ]
            )
            narrow = (perimeter < 0.022)[self.loop_faces]
            self.colors[narrow] = self.colors[narrow] * (1 - wear) + wear * np.array([0.8, 0.77, 0.7])

    def faces(self):
        starts = np.concatenate([[0], np.cumsum(self.face_sizes)[:-1]])
        return [self.loop_verts[s : s + n].tolist() for s, n in zip(starts, self.face_sizes)]


def add(
    verts,
    faces,
    material,
    color=(1, 1, 1),
    bevel=0.0,
    segments=2,
    angle=38,
    occlusion=0.0,
    wear=0.0,
    group="outside",
    flip=None,
    paint=None,
    flat=False,
    tint=None,
):
    """Creates a mesh, bevels and shades it, and records the result.

    `flip=None` finds the outside by itself, which works for closed shapes. `paint` returns a color for
    each face center, with hard borders. `tint` returns a factor for each point, with soft ones.
    """
    mesh = bpy.data.meshes.new("part")
    mesh.from_pydata(to_blender(verts).tolist(), [], [list(map(int, f)) for f in faces])
    mesh.update()
    edit = bmesh.new()
    edit.from_mesh(mesh)
    bmesh.ops.remove_doubles(edit, verts=edit.verts, dist=1e-5)
    bmesh.ops.dissolve_degenerate(edit, edges=edit.edges, dist=1e-6)
    if flip is None:
        bmesh.ops.recalc_face_normals(edit, faces=edit.faces)
    elif flip:
        bmesh.ops.reverse_faces(edit, faces=edit.faces)
    edit.to_mesh(mesh)
    edit.free()
    thing = bpy.data.objects.new("part", mesh)
    bpy.context.scene.collection.objects.link(thing)
    if bevel:
        modifier = thing.modifiers.new("bevel", "BEVEL")
        modifier.width = bevel
        modifier.segments = segments
        modifier.limit_method = "ANGLE"
        modifier.angle_limit = math.radians(30)
        modifier.harden_normals = False
    depsgraph = bpy.context.evaluated_depsgraph_get()
    result = bpy.data.meshes.new_from_object(thing.evaluated_get(depsgraph), depsgraph=depsgraph)
    result.polygons.foreach_set("use_smooth", [not flat] * len(result.polygons))
    if not flat:
        result.set_sharp_from_angle(angle=math.radians(angle if not bevel else 62))
        finished = bpy.data.objects.new("finished", result)
        bpy.context.scene.collection.objects.link(finished)
        weighted = finished.modifiers.new("normals", "WEIGHTED_NORMAL")
        weighted.keep_sharp = True
        weighted.weight = 60
        depsgraph = bpy.context.evaluated_depsgraph_get()
        shaded = bpy.data.meshes.new_from_object(
            finished.evaluated_get(depsgraph), depsgraph=depsgraph
        )
        bpy.data.objects.remove(finished)
        result = shaded
    part = Part(result, material, color, occlusion, wear, group, paint)
    if tint is not None:
        points = part.verts[part.loop_verts]
        part.colors *= tint(np.stack([points[:, 0], points[:, 2], -points[:, 1]], axis=1))
    bpy.data.objects.remove(thing)
    callers = [f.function for f in inspect.stack(0) if f.function.startswith('build_')]
    part.origin = callers[0] if callers else ''
    PARTS.append(part)
    return part


def turn(points, yaw=0.0, pitch=0.0, roll=0.0):
    """Rotates around x (pitch), then z (roll), then y (yaw), in radians."""
    points = np.asarray(points, dtype=float).reshape(-1, 3)
    cx, sx = math.cos(pitch), math.sin(pitch)
    cz, sz = math.cos(roll), math.sin(roll)
    cy, sy = math.cos(yaw), math.sin(yaw)
    rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    return points @ (ry @ rz @ rx).T


def box(center, size, material, yaw=0.0, pitch=0.0, roll=0.0, bevel=0.01, cuts=(1, 1, 1), **options):
    """A beveled box. `cuts` splits it along x, y, z so that baked shade has points to live on."""
    nx, ny, nz = cuts
    # One bevel step is enough for small parts; nobody can see the second.
    options.setdefault("segments", 1 if max(size) < 0.25 else 2)
    verts, faces, known = [], [], {}

    def vertex(i, j, k):
        key = (i, j, k)
        if key not in known:
            known[key] = len(verts)
            verts.append((i / nx - 0.5, j / ny - 0.5, k / nz - 0.5))
        return known[key]

    for j in range(ny):
        for k in range(nz):
            for i in (0, nx):
                faces.append([vertex(i, j, k), vertex(i, j + 1, k), vertex(i, j + 1, k + 1), vertex(i, j, k + 1)])
    for i in range(nx):
        for k in range(nz):
            for j in (0, ny):
                faces.append([vertex(i, j, k), vertex(i + 1, j, k), vertex(i + 1, j, k + 1), vertex(i, j, k + 1)])
        for j in range(ny):
            for k in (0, nz):
                faces.append([vertex(i, j, k), vertex(i + 1, j, k), vertex(i + 1, j + 1, k), vertex(i, j + 1, k)])
    points = turn(np.array(verts) * np.array(size), yaw, pitch, roll) + np.array(center)
    return add(points, faces, material, bevel=min(bevel, min(size) * 0.45), **options)


def loft_faces(rings, points_per_ring, close_points=True, close_rings=False):
    faces = []
    last = rings if close_rings else rings - 1
    width = points_per_ring if close_points else points_per_ring - 1
    for r in range(last):
        for p in range(width):
            a = r * points_per_ring + p
            b = r * points_per_ring + (p + 1) % points_per_ring
            c = ((r + 1) % rings) * points_per_ring + (p + 1) % points_per_ring
            d = ((r + 1) % rings) * points_per_ring + p
            faces.append([a, b, c, d])
    return faces


def loft(loops, material, close_points=True, close_rings=False, caps=False, **options):
    """Skins a list of equal-length point loops."""
    loops = np.asarray(loops, dtype=float)
    rings, count = loops.shape[:2]
    faces = loft_faces(rings, count, close_points, close_rings)
    if caps:
        faces.append(list(range(count)))
        faces.append(list(range((rings - 1) * count, rings * count)))
    return add(loops.reshape(-1, 3), faces, material, **options)


def frame_along(path, closed=False):
    """Tangent, side, and up for every point of a path, carried along without twisting."""
    path = np.asarray(path, dtype=float)
    if closed:
        tangents = np.roll(path, -1, 0) - np.roll(path, 1, 0)
    else:
        tangents = np.gradient(path, axis=0)
    tangents /= np.linalg.norm(tangents, axis=1, keepdims=True)
    start = np.array([0, 1, 0]) if abs(tangents[0][1]) < 0.9 else np.array([1, 0, 0])
    side = np.cross(tangents[0], start)
    side /= np.linalg.norm(side)
    sides = []
    for tangent in tangents:
        side = side - tangent * np.dot(side, tangent)
        side = side / np.linalg.norm(side)
        sides.append(side)
    sides = np.array(sides)
    return tangents, sides, np.cross(sides, tangents)


def tube(path, radius, material, sides=10, closed=False, **options):
    """A round bar or pipe. `radius` may be a list with one value per point."""
    path = np.asarray(path, dtype=float)
    _, side, up = frame_along(path, closed)
    radii = np.broadcast_to(np.asarray(radius, dtype=float), (len(path),))
    angles = np.arange(sides) / sides * math.tau
    loops = [
        path[i] + radii[i] * (np.outer(np.cos(angles), side[i]) + np.outer(np.sin(angles), up[i]))
        for i in range(len(path))
    ]
    return loft(loops, material, close_rings=closed, caps=not closed, **options)


def ribbon(path, normals, width, thickness, material, side_axis=(1, 0, 0), **options):
    """A flat strap that lies on a surface: `normals` point away from what it lies on."""
    path, normals = np.asarray(path, dtype=float), np.asarray(normals, dtype=float)
    side = np.asarray(side_axis, dtype=float) * width / 2
    loops = [[p - side, p + side, p + side + n * thickness, p - side + n * thickness] for p, n in zip(path, normals)]
    return loft(loops, material, caps=True, **options)


def lathe(profile, center, material, axis="y", segments=48, start=0.0, end=360.0, closed_profile=False, **options):
    """Turns (radius, along) pairs around an axis through `center`. Angles in degrees.

    For axis y, angle 0 points to +x and 90 to -z (the back). For axis x, 0 is +z and 90 is up.
    For axis z, 0 is +x and 90 is up.
    """
    full = abs(end - start) >= 359.9
    steps = np.radians(np.linspace(start, end, segments, endpoint=not full))
    loops = []
    for radius, along in profile:
        if axis == "y":
            points = [(radius * math.cos(a), along, -radius * math.sin(a)) for a in steps]
        elif axis == "x":
            points = [(along, radius * math.sin(a), radius * math.cos(a)) for a in steps]
        else:
            points = [(radius * math.cos(a), radius * math.sin(a), along) for a in steps]
        loops.append(np.array(points) + np.array(center))
    return loft(loops, material, close_points=full, close_rings=closed_profile, **options)


def rounded_rect(width, height, radius, corner_steps=6, edge_steps=1):
    """Counterclockwise outline around the origin, starting on the right side."""
    points = []
    centers = [
        (width / 2 - radius, height / 2 - radius, 0),
        (-width / 2 + radius, height / 2 - radius, 90),
        (-width / 2 + radius, -height / 2 + radius, 180),
        (width / 2 - radius, -height / 2 + radius, 270),
    ]
    for cx, cy, begin in centers:
        for step in range(corner_steps + 1):
            a = math.radians(begin + 90 * step / corner_steps)
            points.append((cx + radius * math.cos(a), cy + radius * math.sin(a)))
    if edge_steps > 1:
        dense = []
        for index, point in enumerate(points):
            following = points[(index + 1) % len(points)]
            long_edge = math.dist(point, following) > radius
            steps = edge_steps if long_edge else 1
            dense += [
                tuple(np.array(point) + (np.array(following) - np.array(point)) * s / steps) for s in range(steps)
            ]
        points = dense
    return np.array(points)


def rect_frame(center, width, height, radius, profile, material, corner_steps=6, place=None, edge_steps=1, **options):
    """Sweeps a profile of (outward offset, depth) pairs around a rounded rectangle in the xy plane."""
    loops = []
    for offset, depth in profile:
        outline = rounded_rect(
            width + 2 * offset, height + 2 * offset, max(radius + offset, 0.004), corner_steps, edge_steps
        )
        points = np.column_stack([outline[:, 0], outline[:, 1], np.full(len(outline), depth)])
        points = points + np.array([center[0], center[1], 0])
        loops.append(place(points) if place else points)
    return loft(loops, material, **options)


def rect_panel(center, width, height, radius, depth, material, corner_steps=6, **options):
    outline = rounded_rect(width, height, radius, corner_steps)
    points = np.column_stack([outline[:, 0] + center[0], outline[:, 1] + center[1], np.full(len(outline), depth)])
    return add(points, [list(range(len(points)))], material, **options)


def bolt(center, normal, radius, height, material, sides=6, **options):
    """A low domed fastener, cheap enough for long rows."""
    normal = np.asarray(normal, dtype=float) / np.linalg.norm(normal)
    side = np.cross(normal, [0, 1, 0] if abs(normal[1]) < 0.9 else [1, 0, 0])
    side /= np.linalg.norm(side)
    up = np.cross(side, normal)
    verts = []
    for ring_radius, lift in ((1.0, 0.0), (0.92, 0.75), (0.5, 1.0)):
        for i in range(sides):
            a = math.tau * i / sides
            verts.append(
                np.asarray(center) + radius * ring_radius * (math.cos(a) * side + math.sin(a) * up) + normal * height * lift
            )
    faces = loft_faces(3, sides) + [list(range(2 * sides, 3 * sides))]
    return add(verts, faces, material, angle=80, **options)


def pillow(center, size, material, yaw=0.0, pitch=0.0, roll=0.0, seed=0.0, across=12, along=8, cinch=0.0, **options):
    """A filled bag or cushion: a squashed ball with flattened faces and uneven filling."""
    verts = []
    for j in range(along + 1):
        polar = math.pi * j / along
        for i in range(across):
            around = math.tau * i / across
            x = math.copysign(abs(math.cos(polar)) ** 0.62, math.cos(polar))
            ring = math.sin(polar) ** 0.55
            y = math.copysign(abs(math.sin(around)) ** 0.75, math.sin(around)) * ring
            z = math.copysign(abs(math.cos(around)) ** 0.7, math.cos(around)) * ring
            if cinch:
                squeeze = 1 - cinch * abs(x) ** 6
                y, z = y * squeeze, z * squeeze
            bump = 1 + 0.07 * float(lumps(np.array(x * 2 + seed * 3), np.array(z * 2 + y + seed), seed))
            verts.append((x * 0.5, y * 0.5 * bump, z * 0.5 * bump))
    faces = loft_faces(along + 1, across)
    points = turn(np.array(verts) * np.array(size), yaw, pitch, roll) + np.array(center)
    return add(points, faces, material, angle=80, **options)


def soil_bag(center, size, material, yaw=0.0, pitch=0.0, roll=0.0, seed=0.0, **options):
    """A sewn bag of soil: full in the middle, pressed flat by its neighbors, thin at the sewn ends."""
    stations = np.array([-1.0, -0.92, -0.66, 0.0, 0.66, 0.92, 1.0])
    around = 8
    verts = []
    for n, u in enumerate(stations):
        full = max(1 - abs(u) ** 3.2, 0) ** 0.62
        for i in range(around):
            a = math.tau * (i + 0.5) / around
            c, s_ = math.cos(a), math.sin(a)
            lump = 1 + 0.10 * float(lumps(np.array(u * 1.6 + seed * 3), np.array(c * 1.4 + seed), seed))
            z = math.copysign(abs(c) ** 0.72, c) * (0.80 + 0.20 * full + 0.05 * math.sin(seed * 5 + u * 2))
            y = math.copysign(abs(s_) ** 0.8, s_) * (0.07 + 0.93 * full) * lump
            verts.append((u * 0.5 * (1 + 0.03 * math.cos(a * 2 + seed)), y * 0.5 - 0.16 * (1 - full), z * 0.5))
    faces = loft_faces(len(stations), around) + [list(range(around)), list(range(len(verts) - around, len(verts)))]
    points = turn(np.array(verts) * np.array(size), yaw, pitch, roll) + np.array(center)
    return add(points, faces, material, angle=75, **options)


def bake_occlusion(parts, blockers, rays=72, reach=1.6, ground=True):
    """Darkens corners by how much of their surroundings nearby parts block."""
    all_verts, all_faces, offset = [], [], 0
    for part in blockers:
        all_verts.append(part.verts)
        all_faces += [[v + offset for v in face] for face in part.faces()]
        offset += len(part.verts)
    if ground:
        all_verts.append(np.array([[-30, -30, 0], [30, -30, 0], [30, 30, 0], [-30, 30, 0]], dtype=float))
        all_faces.append([offset, offset + 1, offset + 2, offset + 3])
    tree = BVHTree.FromPolygons(np.concatenate(all_verts).tolist(), all_faces)
    # Evenly spread directions keep the shade smooth from one point to the next.
    u, v = (np.arange(rays) + 0.5) / rays, (np.arange(rays) * 0.618034) % 1
    local = np.column_stack(
        [np.sqrt(u) * np.cos(math.tau * v), np.sqrt(u) * np.sin(math.tau * v), np.sqrt(1 - u)]
    )
    for part in parts:
        if part.occlusion <= 0:
            continue
        shade = {}
        for loop, (vertex, normal) in enumerate(zip(part.loop_verts, part.loop_normals)):
            key = (int(vertex), *np.round(normal, 1))
            if key not in shade:
                n = normal / max(np.linalg.norm(normal), 1e-6)
                side = np.cross(n, [0, 0, 1] if abs(n[2]) < 0.9 else [1, 0, 0])
                side /= np.linalg.norm(side)
                up = np.cross(n, side)
                origin = Vector(part.verts[vertex] + n * 0.012)
                blocked = 0.0
                for d in local:
                    hit = tree.ray_cast(origin, Vector(d[0] * side + d[1] * up + d[2] * n), reach)
                    if hit[0] is not None:
                        blocked += 1 - (hit[3] / reach) * 0.7
                shade[key] = 1 - part.occlusion * blocked / rays
            # Shade keeps a little blue, or warm ground light turns every corner mustard.
            part.colors[loop] *= shade[key] ** np.array([1.15, 1.0, 0.66])


def bake_lamp(parts, blockers, lamp, radius=0.14, samples=18, floor=0.4):
    """Bakes the soft shadows that furniture throws from a room's own lamp."""
    all_verts, all_faces, offset = [], [], 0
    for part in blockers:
        all_verts.append(part.verts)
        all_faces += [[v + offset for v in face] for face in part.faces()]
        offset += len(part.verts)
    tree = BVHTree.FromPolygons(np.concatenate(all_verts).tolist(), all_faces)
    rng = np.random.default_rng(5)
    spread = rng.normal(size=(samples, 3))
    spread = spread / np.linalg.norm(spread, axis=1, keepdims=True) * radius
    points = to_blender([lamp])[0] + spread
    for part in parts:
        shade = {}
        for loop, (vertex, normal) in enumerate(zip(part.loop_verts, part.loop_normals)):
            key = (int(vertex), *np.round(normal, 1))
            if key not in shade:
                origin = part.verts[vertex] + normal * 0.012
                lit = 0
                for point in points:
                    toward = point - origin
                    distance = np.linalg.norm(toward)
                    if tree.ray_cast(Vector(origin), Vector(toward / distance), distance - 0.02)[0] is None:
                        lit += 1
                shade[key] = floor + (1 - floor) * lit / samples
            part.colors[loop] *= shade[key]


def export(path, materials):
    """Joins parts by material and writes one binary glTF file."""
    for thing in list(bpy.data.objects):
        bpy.data.objects.remove(thing)
    triangles = 0
    for name, settings in materials.items():
        members = [p for p in PARTS if p.material == name]
        if not members:
            continue
        mesh = bpy.data.meshes.new(name)
        faces, offset = [], 0
        for part in members:
            faces += [[v + offset for v in face] for face in part.faces()]
            offset += len(part.verts)
        mesh.from_pydata(np.concatenate([p.verts for p in members]).tolist(), [], faces)
        mesh.update()
        triangles += sum(len(f) - 2 for f in faces)
        colors = np.concatenate([p.colors for p in members])
        if not settings.get("plain"):
            attribute = mesh.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
            rgba = np.column_stack([np.clip(colors, 0, 1), np.ones(len(colors))])
            attribute.data.foreach_set("color", rgba.astype(np.float32).ravel())
            mesh.color_attributes.active_color = attribute
            mesh.color_attributes.render_color_index = 0
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        mesh.normals_split_custom_set(np.concatenate([p.loop_normals for p in members]).tolist())
        material = bpy.data.materials.new(name)
        material.use_nodes = True
        shader = material.node_tree.nodes["Principled BSDF"]
        shader.inputs["Base Color"].default_value = (*settings.get("color", (1, 1, 1)), 1)
        shader.inputs["Roughness"].default_value = settings.get("roughness", 0.7)
        shader.inputs["Metallic"].default_value = settings.get("metallic", 0.0)
        if "emission" in settings:
            shader.inputs["Emission Color"].default_value = (*settings["emission"], 1)
            shader.inputs["Emission Strength"].default_value = settings.get("strength", 1.0)
        mesh.materials.append(material)
        thing = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(thing)
        print(f"{name}: {sum(len(f) - 2 for f in faces)} triangles")
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_texcoords=False,
        export_normals=True,
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        export_animations=False,
        export_skins=False,
        export_morph=False,
    )
    print(f"total: {triangles} triangles")


def report():
    """Prints the costliest parts, to keep the budget honest."""
    costs = {}
    for part in PARTS:
        key = (part.origin, part.material)
        costs[key] = costs.get(key, 0) + int((part.face_sizes - 2).sum())
    for (origin, material), count in sorted(costs.items(), key=lambda item: -item[1])[:46]:
        print(f"  {count:6d}  {origin} [{material}]")
