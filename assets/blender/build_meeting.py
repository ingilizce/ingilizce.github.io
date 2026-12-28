"""Builds the meeting room: assets/blender/<name>.blend and public/models/<name>.glb.

    blender -b --factory-startup --python-exit-code 1 --python assets/blender/build_meeting.py [-- meeting-set ...]

Without names it builds all four models. Blender space: metres, Z up, front towards -Y; the
export turns that into Y up, front +Z. People are sculpted as distance fields, like clay: shapes
melt into each other with smooth unions, then become a light mesh with normals taken from the field.
Colours and baked ambient occlusion live in vertex colours, so everything shares two materials.
src/scenes/Person.tsx moves the parts by name; keep names and pivots in step.
"""
import json
import math
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
import openvdb
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parents[2]

# ------------------------------------------------------------------ colour


def rgb(hex_color):
    s = np.array([int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5)])
    return np.where(s <= 0.04045, s / 12.92, ((s + 0.055) / 1.055) ** 2.4)


def paint(obj, color):
    """color: hex, or f(points) -> linear rgb rows."""
    mesh = obj.data
    pts = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get("co", pts)
    values = color(pts.reshape(-1, 3)) if callable(color) else np.tile(rgb(color), (len(mesh.vertices), 1))
    layer = mesh.color_attributes.get("Col") or mesh.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    corner = np.empty(len(mesh.loops), int)
    mesh.loops.foreach_get("vertex_index", corner)
    layer.data.foreach_set("color", np.c_[values, np.ones(len(values))][corner].astype(np.float32).ravel())
    return obj


def mix(a, b, t):
    t = np.clip(t, 0, 1)[:, None]
    return a * (1 - t) + b * t


# --------------------------------------------------------- distance fields


def ell(p, c, r):
    q = p - np.array(c)
    r = np.array(r)
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / r**2, axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)


def cap(p, a, b, ra, rb=None):
    a, b = np.array(a, float), np.array(b, float)
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * ab, axis=-1) - (ra + ((rb or ra) - ra) * t)


def rbox(p, c, half, r, turn=None):
    q = p - np.array(c)
    if turn is not None:
        q = q @ np.array(turn)
    q = np.abs(q) - (np.array(half) - r)
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def flip(p):
    """Left-right symmetric space: model the +X side only."""
    return p * [0, 1, 1] + np.abs(p) * [1, 0, 0]


def gradient(field, points, step):
    """Outward normals of the field."""
    g = np.stack([field(points + d) - field(points - d) for d in np.eye(3) * step * 0.6], -1)
    return g / np.maximum(np.linalg.norm(g, axis=-1, keepdims=True), 1e-9)


def sculpt(field, low, high, step, verts, color):
    """Mesh of field(points) == 0 inside the box, reduced to about `verts` vertices."""
    low = np.array(low, float)
    axes = [np.arange(a, b + step, step) for a, b in zip(low, high)]
    grid = np.stack(np.meshgrid(*axes, indexing="ij"), -1)
    vdb = openvdb.FloatGrid(1.0)
    vdb.copyFromArray(np.clip(field(grid) / step, -4, 4).astype(np.float32))
    points, quads = vdb.convertToQuads()
    mesh = bpy.data.meshes.new("part")
    mesh.from_pydata((points * step + low).tolist(), [], quads[:, ::-1].tolist())
    obj = bpy.data.objects.new("part", mesh)
    bpy.context.collection.objects.link(obj)
    if len(points) > verts:
        mod = obj.modifiers.new("Reduce", "DECIMATE")
        mod.ratio = verts / len(points)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    co = np.empty(len(mesh.vertices) * 3)
    mesh.vertices.foreach_get("co", co)
    co = co.reshape(-1, 3)
    for _ in range(2):
        co -= gradient(field, co, step) * np.clip(field(co), -step, step)[:, None]
    mesh.vertices.foreach_set("co", co.ravel())
    normals = gradient(field, co, step)
    # Triangles must face the way the field grows.
    a, b, c = (co[[list(poly.vertices)[i] for poly in mesh.polygons]] for i in range(3))
    faces = np.cross(b - a, c - a)
    if (faces * normals[[poly.vertices[0] for poly in mesh.polygons]]).sum(-1).mean() < 0:
        mesh.flip_normals()
    mesh.shade_smooth()
    mesh.normals_split_custom_set_from_vertices(normals.tolist())
    return paint(obj, color)


# ------------------------------------------------------------ hard surfaces


def rounded_rect(hx, hy, r, n):
    r = max(min(r, hx, hy), 1e-4)
    points = []
    for corner, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for i in range(n + 1):
            a = (corner + i / n) * math.pi / 2
            points.append((sx * (hx - r) + r * math.cos(a), sy * (hy - r) + r * math.sin(a)))
    return points


def circle(r, n):
    return [(r * math.cos(2 * math.pi * i / n), r * math.sin(2 * math.pi * i / n)) for i in range(n)]


def skin(rings, color, flat=False, closed=False):
    """Closed mesh through rings of points; color: one, or one per band between rings."""
    bm = bmesh.new()
    loops = [[bm.verts.new(p) for p in ring] for ring in rings]
    pairs = list(zip(loops, loops[1:] + loops[:1] if closed else loops[1:]))
    colors = color if isinstance(color, list) else [color] * len(pairs)
    layer = bm.loops.layers.float_color.new("Col")
    n = len(loops[0])

    def face(verts, c):
        for loop in bm.faces.new(verts).loops:
            loop[layer] = (*rgb(c), 1)

    for (low, high), c in zip(pairs, colors):
        for i in range(n):
            j = (i + 1) % n
            face((low[i], low[j], high[j], high[i]), c)
    if not closed:
        face(reversed(loops[0]), colors[0])
        face(loops[-1], colors[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        f.smooth = True
    mesh = bpy.data.meshes.new("part")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("part", mesh)
    bpy.context.collection.objects.link(obj)
    if flat:
        bpy.context.view_layer.objects.active = obj
        mod = obj.modifiers.new("Flat faces", "WEIGHTED_NORMAL")
        mod.weight = 100
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj


def slab(size, corner, edge, color, at=(0, 0, 0), turn=None, n=4, steps=2):
    """Rounded plate standing on `at`: `corner` rounds the outline, `edge` the rims."""
    hx, hy, top = size[0] / 2, size[1] / 2, size[2]
    quarter = [i / steps * math.pi / 2 for i in range(steps + 1)]
    profile = [(edge * (1 - math.sin(a)), edge * (1 - math.cos(a))) for a in quarter]
    profile += [(edge * (1 - math.cos(a)), top - edge * (1 - math.sin(a))) for a in quarter]
    rings = [[(x, y, z) for x, y in rounded_rect(hx - d, hy - d, corner - d, n)] for d, z in profile]
    return put(skin(rings, color, flat=True), at, turn)


def lathe(profile, color, n=24, flat=False, at=(0, 0, 0), turn=None):
    return put(skin([[(x, y, z) for x, y in circle(max(r, 1e-7), n)] for r, z in profile], color, flat), at, turn)


def tube(points, radius, color, n=8, per_span=5, closed=False):
    """Round tube through the points. radius: number or f(t)."""
    p = [Vector(q) for q in points]
    p = [p[-1], *p, p[0], p[1]] if closed else [2 * p[0] - p[1], *p, 2 * p[-1] - p[-2]]
    path = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for i in range(per_span):
            t = i / per_span
            path.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3))
    if not closed:
        path.append(p[-2])
    rad = radius if callable(radius) else lambda t: radius
    last = len(path) - 1
    side, rings = None, []
    for i, point in enumerate(path):
        ahead = path[(i + 1) % len(path)] if closed or i < last else point
        behind = path[i - 1] if closed or i > 0 else point
        tan = (ahead - behind).normalized()
        side = tan.orthogonal() if side is None else side - tan * side.dot(tan)
        side.normalize()
        up = tan.cross(side)
        ring = lambda c, r: [c + side * x + up * y for x, y in circle(max(r, 1e-7), n)]
        r = rad(i / last)
        if not closed and i == 0:
            rings += [ring(point - tan * r * math.cos(a), r * math.sin(a)) for a in (0, 0.8)]
        rings.append(ring(point, r))
        if not closed and i == last:
            rings += [ring(point + tan * r * math.sin(a), r * math.cos(a)) for a in (0.8, math.pi / 2)]
    return skin(rings, color, closed=closed)


def turned(x=0, y=0, z=0):
    return Matrix.Rotation(math.radians(z), 4, "Z") @ Matrix.Rotation(math.radians(y), 4, "Y") @ Matrix.Rotation(math.radians(x), 4, "X")


def put(obj, at, turn=None):
    obj.data.transform(Matrix.Translation(at) @ (turn or Matrix.Identity(4)))
    return obj


# ---------------------------------------------------------------- assembly


def join(name, parts, pivot=(0, 0, 0), parent=None, gloss=False):
    """Joins the parts into one named object whose origin is `pivot`, in model space."""
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    obj = parts[0]
    obj.name = obj.data.name = name
    obj.data.materials.clear()
    obj.data.materials.append(material("gloss" if gloss else "matte", 0.28 if gloss else 0.78))
    colors = obj.data.color_attributes
    colors.active_color_index = colors.render_color_index = 0
    obj.data.transform(Matrix.Translation(-Vector(pivot)))
    obj.location = pivot
    if parent:
        bpy.context.view_layer.update()
        obj.parent = parent
        obj.matrix_parent_inverse = Matrix.Identity(4)
        obj.location = Vector(pivot) - parent.matrix_world.translation
    bpy.context.view_layer.update()
    return obj


def twin(obj, name, at):
    """The same mesh again for the other side of the body; it costs no download."""
    copy = bpy.data.objects.new(name, obj.data)
    bpy.context.collection.objects.link(copy)
    copy.parent = obj.parent
    copy.location = at
    return copy


def material(name, roughness):
    mat = bpy.data.materials.get(name)
    if not mat:
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nodes = mat.node_tree.nodes
        bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Roughness"].default_value = roughness
        color = nodes.new("ShaderNodeVertexColor")
        color.layer_name = "Col"
        mat.node_tree.links.new(color.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def occlude(objects, reach, strength, rays=48):
    """Darkens vertex colours where nearby surfaces block the light."""
    verts, faces = [], []
    for obj in objects:
        base = len(verts)
        verts += [obj.matrix_world @ v.co for v in obj.data.vertices]
        faces += [[base + i for i in p.vertices] for p in obj.data.polygons]
    tree = BVHTree.FromPolygons(verts, faces)
    golden = math.pi * (3 - math.sqrt(5))
    fan = []
    for i in range(rays):
        r = math.sqrt((i + 0.5) / rays)
        fan.append(Vector((r * math.cos(i * golden), r * math.sin(i * golden), math.sqrt(1 - r * r))))
    for obj in objects:
        mesh = obj.data
        light = {}
        corner_normals = mesh.corner_normals
        layer = mesh.color_attributes["Col"].data
        for loop in mesh.loops:
            normal = Vector(corner_normals[loop.index].vector)
            key = (loop.vertex_index, *(round(c, 1) for c in normal))
            if key not in light:
                turn = normal.to_track_quat("Z", "Y")
                origin = obj.matrix_world @ mesh.vertices[loop.vertex_index].co + normal * 0.002
                blocked = 0
                for ray in fan:
                    distance = tree.ray_cast(origin, turn @ ray, reach)[3]
                    if distance is not None:
                        blocked += 1 - distance / reach
                light[key] = 1 - strength * blocked / rays
            c = layer[loop.index].color
            layer[loop.index].color = (c[0] * light[key], c[1] * light[key], c[2] * light[key], 1)


# ------------------------------------------------------------------ people

INK = "#1d2430"
HIP = 0.54  # height of the hip pivot; seats are 0.46 high

PEOPLE = {
    "colleague-left": dict(
        skin="#dba380", blush="#cf7f63", lips="#b5574c", brow="#3a2620", hair="#3b2722", iris="#5b3a22",
        cloth="#e0a526", trousers="#3d4656", shoes="#2a2422",
        shoulder=0.150, chest=0.150, belly=0.0, waist=0.118, rise=0.0, arm=0.043,
        head=1.17, face=1.0, jaw=1.12, chin=-0.006, nose=0.78, brow_size=0.0056, lash=True,
    ),
    "colleague-middle": dict(
        skin="#e3ab8b", blush="#d07a62", lips="#a9564a", brow="#77706b", hair="#8d8782", iris="#46627a",
        cloth="#c4472f", trousers="#33383f", shoes="#3b2a20",
        shoulder=0.196, chest=0.188, belly=0.055, waist=0.168, rise=0.02, arm=0.056,
        head=1.20, face=1.06, jaw=1.14, chin=0.002, nose=1.2, brow_size=0.0082, lash=False,
    ),
    "colleague-right": dict(
        skin="#99674a", blush="#8d4a38", lips="#6f2f2b", brow="#1f1614", hair="#241a18", iris="#2e1c12",
        cloth="#2f6b57", trousers="#4a4038", shoes="#1f1c1c",
        shoulder=0.158, chest=0.146, belly=0.0, waist=0.122, rise=0.055, arm=0.042,
        head=1.15, face=0.97, jaw=1.06, chin=0.002, nose=0.95, brow_size=0.0056, lash=True,
    ),
}

EYE = np.array([0.037, -0.079, 0.012])
EYE_R = 0.0205
MOUTH_Z = -0.066


def skull_field(p, who):
    q = flip(p) / [who["face"], 1, 1]
    j = who["jaw"]
    c = who["chin"]
    d = ell(q, (0, 0.016, 0.034), (0.088, 0.103, 0.096))
    d = smin(d, ell(q, (0, -0.022, -0.045), (0.068 * j, 0.072, 0.076)), 0.05)
    d = smin(d, ell(q, (0, -0.070, -0.100 - c), (0.032 * j, 0.024, 0.022)), 0.04)
    d = smin(d, ell(q, (0.046, -0.058, -0.034), (0.034, 0.032, 0.030)), 0.035)
    d = smin(d, cap(q, (0, -0.090, 0.040), (0.050, -0.074, 0.040), 0.011), 0.022)
    d = smax(d, -ell(q, EYE + [0, -0.016, 0], (0.027, 0.022, 0.021)), 0.014)
    n = who["nose"]
    d = smin(d, cap(q, (0, -0.092, 0.018), (0, -0.112 - 0.006 * n, -0.026), 0.0070 * n, 0.0118 * n), 0.017)
    return smin(d, ell(q, (0.0105 * n, -0.103, -0.031), (0.0075 * n, 0.010, 0.0065 * n)), 0.007)


def head_field(p, who):
    q = flip(p) / [who["face"], 1, 1]
    ear = ell(q, (0.093, 0.012, -0.004), (0.010, 0.021, 0.031))
    ear = smax(ear, -ell(q, (0.104, 0.006, -0.001), (0.007, 0.011, 0.018)), 0.006)
    return smin(skull_field(p, who), ear, 0.010)


def hair_field(p, who, name):
    q = flip(p)
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    around = np.arctan2(x, -y)
    if name == "colleague-left":  # chin-length bob, parted on one side
        d = ell(q, (0, 0.020, 0.036), (0.106, 0.118, 0.111))
        d = smin(d, ell(q, (0.076, 0.008, -0.045), (0.036, 0.074, 0.090)), 0.05)
        d = smin(d, ell(q, (0, 0.065, -0.040), (0.092, 0.062, 0.095)), 0.05)
        d += 0.0022 * np.sin(around * 15 + z * 20) * np.clip(1 - z * 6, 0, 1)
        d = smax(d, -0.112 + 0.10 * np.clip(y, -0.1, 0.1) - z, 0.014)
        opening = ell(p, (-0.012, -0.120, -0.036), (0.078, 0.088, 0.116))
        opening = smin(opening, ell(p, (0.022, -0.125, -0.050), (0.062, 0.080, 0.100)), 0.02)
        parting = ell(p, (0.040, -0.04, 0.150), (0.004, 0.09, 0.012))
        return smax(smax(d, -opening, 0.012), -parting, 0.010)
    # Short natural curls
    d = ell(q, (0, 0.024, 0.052), (0.103, 0.114, 0.101))
    lumps = np.sin(x * 210 + z * 60) * np.sin(y * 205 + 1) * np.sin(z * 215 + x * 40)
    d -= 0.0048 * lumps
    d = smax(d, -ell(q, (0, -0.118, -0.035), (0.082, 0.080, 0.108)), 0.012)
    return smax(d, -0.020 - 0.9 * np.clip(y - 0.02, -0.02, 0.07) - z, 0.014)


def beard_field(p, who):
    q = flip(p)
    x, y, z = q[..., 0], q[..., 1], q[..., 2]
    # The edge runs from the sideburns down round the cheeks and over the lip.
    top = -0.040 + 0.055 * np.clip((x - 0.050) / 0.040, 0, 1) ** 2 - 0.010 * np.clip(1 - np.abs(x - 0.048) / 0.03, 0, 1)
    inside = np.clip((top - z) / 0.030, 0, 1)
    d = skull_field(p, who) - 0.0115 * np.sqrt(inside) - 0.010 * np.clip((-z - 0.080) / 0.05, 0, 1) + 0.003 * (1 - inside)
    d += 0.0016 * np.sin(np.arctan2(p[..., 0], -y) * 26) * np.clip((-z - 0.085) / 0.03, 0, 1)
    d = smax(d, z - top, 0.004)
    d = smax(d, y - 0.004, 0.012)
    return smax(d, -0.150 - z, 0.01)


def face_y(field, x, z):
    """How far forward the face is at x, z."""
    y = np.full(np.shape(x), -0.19)
    for _ in range(60):
        y = y + 0.8 * field(np.stack([x, y, z], -1))
    return y


def mouth(field, who, lift):
    """Lips, teeth and the dark between them, with one shape key per expression."""
    cols = 21
    u = np.linspace(-1, 1, cols)
    lip = 0.0056 if who["lash"] else 0.0040

    def shape(width, corner, gap, teeth=0.05, skew=0.0, drop=0.0):
        """corner: how high the ends sit; gap: opening in the middle."""
        x = u * width
        line = MOUTH_Z + drop + corner * np.abs(u) ** 1.7 + skew * u
        round_off = np.sqrt(np.clip(1 - u**2, 0.004, 1))
        upper = line + gap * 0.35 * round_off
        lower = line - gap * 0.65 * round_off
        thick = lip * (0.25 + 0.75 * round_off)
        rows = [
            (upper + thick, 0.0), (upper + thick * 0.55, 0.0032), (upper, 0.0020), (upper, 0.0012),
            (upper - (upper - lower) * teeth, 0.0012), (lower, 0.0010),
            (lower, 0.0020), (lower - thick * 0.6, 0.0040), (lower - thick * 1.15, 0.0),
        ]
        return np.concatenate([np.stack([x, face_y(field, x, z) - out - lift, z], -1) for z, out in rows])

    shapes = {
        "Basis": shape(0.027, 0.0, 0.0034),
        "smile": shape(0.037, 0.0125, 0.0040, drop=-0.004),
        "grin": shape(0.043, 0.0165, 0.0230, teeth=0.52, drop=-0.004),
        "flat": shape(0.030, -0.0085, 0.0042, skew=0.0045),
        "frown": shape(0.034, -0.0165, 0.0046, drop=0.004),
        "open": shape(0.023, 0.0, 0.0190, teeth=0.22),
    }
    dark = "#3a1512"
    colors = [who["lips"]] * 2 + [dark, "#f6efe4", dark, dark] + [who["lips"]] * 2
    faces, tint = [], []
    for row, color in enumerate(colors):
        for i in range(cols - 1):
            a = row * cols + i
            faces.append((a, a + cols, a + cols + 1, a + 1))
            tint.append(rgb(color))
    mesh = bpy.data.meshes.new("mouth")
    mesh.from_pydata(shapes["Basis"].tolist(), [], faces)
    mesh.shade_smooth()
    # Lips change shape a lot; lit like the face behind them they never flicker.
    mesh.normals_split_custom_set_from_vertices(gradient(field, shapes["Basis"], 0.012).tolist())
    layer = mesh.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    layer.data.foreach_set("color", np.c_[np.repeat(tint, 4, 0), np.ones(len(faces) * 4)].astype(np.float32).ravel())
    obj = bpy.data.objects.new("mouth", mesh)
    bpy.context.collection.objects.link(obj)
    for name, points in shapes.items():
        obj.shape_key_add(name=name).data.foreach_set("co", points.astype(np.float32).ravel())
    return obj


def eyeball(who):
    """Looks along -Y. Iris and pupil are rings of the same ball."""
    angles = [0, 20, 20.01, 38, 38.01, 41, 41.01, 60, 90, 130, 180]
    profile = [(EYE_R * math.sin(math.radians(a)), EYE_R * math.cos(math.radians(a))) for a in angles]
    white = "#ece4d9"
    colors = ["#120c0a"] * 2 + [who["iris"]] * 2 + ["#2a1a14"] * 2 + [white] * 4
    ball = lathe(profile, colors, n=20, turn=turned(x=90))
    glint = lathe([(0, 0), (0.0040, 0.0003), (0, 0.0024)], "#ffffff", n=8, at=(-0.0060, -EYE_R + 0.0022, 0.0078), turn=turned(x=64))
    return [ball, glint]


def lid(who, upper):
    """Half shell around the eyeball, edge level; the rig turns it about X to open and close."""
    r = EYE_R + 0.0016
    rows = [(r - 0.0014, 0.0), (r + 0.0008, 0.0), (r + 0.0008, 0.0030)]
    rows += [(r * math.cos(a), r * math.sin(a)) for a in (0.35, 0.7, 1.05, 1.35, math.pi / 2)]
    edge = "#2b1a16" if upper and who["lash"] else "#7a4a3a" if upper else None
    shade = "#%02x%02x%02x" % tuple(int(int(who["skin"][i : i + 2], 16) * 0.93) for i in (1, 3, 5))
    colors = [edge or shade] * 2 + [shade] * 5
    return lathe(rows, colors, n=22, turn=None if upper else turned(x=180))


def hand(who, side):
    """Wrist at the origin, fingers down -Z, palm towards -Y, thumb towards side * X."""

    def field(p):
        q = p * [side, 1, 1]
        d = cap(q, (0, 0, 0.012), (0, 0, -0.03), 0.017, 0.022)
        d = smin(d, rbox(q, (0, 0.001, -0.052), (0.034, 0.0135, 0.036), 0.012), 0.02)
        for i, (x, reach) in enumerate(((0.0255, 0.052), (0.0085, 0.060), (-0.0085, 0.056), (-0.0245, 0.043))):
            knuckle, bend, tip = (x, 0.002, -0.080), (x * 1.06, -0.003, -0.080 - reach * 0.55), (x * 1.04, -0.017, -0.080 - reach)
            finger = smin(cap(q, knuckle, bend, 0.0093, 0.0088), cap(q, bend, tip, 0.0088, 0.0078), 0.003)
            d = smin(d, finger, 0.0045)
        thumb = smin(cap(q, (0.022, -0.004, -0.024), (0.045, -0.013, -0.056), 0.0125, 0.0105), cap(q, (0.045, -0.013, -0.056), (0.046, -0.018, -0.084), 0.0105, 0.0088), 0.004)
        return smin(d, thumb, 0.010)

    return sculpt(field, (-0.07, -0.05, -0.16), (0.07, 0.035, 0.05), 0.0030, 270, who["skin"])


def build_person(name):
    who = PEOPLE[name]
    cloth, size = who["cloth"], who["head"]
    sw, rise = who["shoulder"], who["rise"]
    top = 1.0 + rise
    skin_c, blush = rgb(who["skin"]), rgb(who["blush"])
    root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(root)

    # Body -------------------------------------------------------------
    def body(p):
        q = flip(p)
        d = ell(q, (0, 0.012, 0.86 + rise * 0.7), (who["chest"], 0.108, 0.20))
        d = smin(d, cap(q, (0, 0.018, top), (sw * 1.0, 0.020, top - 0.012), who["arm"] - 0.006), 0.07)
        d = smin(d, cap(q, (0, 0.024, top + 0.075), (sw * 0.75, 0.022, top + 0.012), 0.036), 0.05)
        d = smin(d, ell(q, (0, 0.0, 0.60), (who["waist"] + 0.02, 0.118, 0.13)), 0.10)
        if who["belly"]:
            d = smin(d, ell(q, (0, -0.045, 0.70), (0.140, 0.100, 0.135)), 0.08)
        return d

    neck_z = top + 0.075

    def box_around(z0, z1, r=0.30):
        return (-r, -0.20, z0), (r, 0.18, z1)

    parts = []
    if name == "colleague-left":  # roll-neck sweater
        def sweater(p):
            d = body(p) - 0.006
            d += 0.0016 * np.sin(p[..., 0] * 260) * np.clip((0.64 - p[..., 2]) / 0.02, 0, 1)
            ring = p - [0, 0.012, 0]
            radius = np.hypot(ring[..., 0], ring[..., 1] * 1.05)
            fold = np.hypot(radius - 0.056, (ring[..., 2] - neck_z + 0.004) / 1.7) - 0.013
            return smin(d, fold, 0.012)

        parts.append(sculpt(sweater, *box_around(0.48, neck_z + 0.06), 0.0065, 900, cloth))
    else:
        shirt = "#4a4f59" if name == "colleague-middle" else "#efe6d6"
        width, depth = (0.052, 0.17) if name == "colleague-middle" else (0.060, 0.27)

        def opening(p):
            """Negative inside the V where the shirt shows."""
            return np.abs(p[..., 0]) - np.clip((p[..., 2] - (neck_z + 0.02 - depth)) / depth, 0, 1.3) * width

        def jacket(p):
            d = body(p) - 0.010
            d = smax(d, -np.maximum(opening(p), p[..., 1]), 0.006)
            throat = np.hypot(p[..., 0], p[..., 1] - 0.020) - 0.056
            d = smax(d, -np.maximum(throat, top + 0.03 - p[..., 2]), 0.008)
            # The front edge overlaps below the V.
            seam = np.abs(p[..., 0] - 0.012) - 0.0016
            return np.where(p[..., 1] < 0, smax(d, -np.maximum(seam, p[..., 2] - (neck_z + 0.02 - depth)) - 0.001, 0.003), d)

        parts.append(sculpt(jacket, *box_around(0.48, neck_z + 0.05), 0.0065, 1050, cloth))
        parts.append(sculpt(lambda p: smax(body(p) - 0.003, top - depth * 0.95 - p[..., 2], 0.01), (-0.10, -0.16, top - 0.27), (0.10, 0.12, neck_z + 0.03), 0.006, 260, shirt))
        fold = "#%02x%02x%02x" % tuple(min(255, int(int(cloth[i : i + 2], 16) * 1.10)) for i in (1, 3, 5))

        def collar(p):
            q = flip(p)
            along = np.clip((neck_z + 0.02 - q[..., 2]) / depth, 0, 1.1)
            inner = (1 - along) * width
            if name == "colleague-middle":  # shirt collar: short points
                outer = inner + 0.052 - 0.05 * np.clip(along - 0.25, 0, 1)
                end = along - 0.62 + (q[..., 0] - inner) * 5
            else:  # notched lapel
                outer = inner + np.where(along < 0.30, 0.034, 0.050 * (1 - (along - 0.30) / 0.68))
                end = along - 0.98
            d = np.abs(body(q) - 0.0135) - 0.0042
            d = smax(d, inner - 0.002 - q[..., 0], 0.004)
            d = smax(d, q[..., 0] - outer, 0.004)
            d = smax(d, end * depth * 0.6, 0.004)
            return smax(d, q[..., 1] - 0.03, 0.01)

        parts.append(sculpt(collar, (-0.15, -0.18, top - 0.26), (0.15, 0.06, neck_z + 0.06), 0.0042, 420, fold))

        def neckband(p):
            radius = np.hypot(p[..., 0], p[..., 1] - 0.026)
            tall = 0.012 if name == "colleague-middle" else 0.016
            return np.hypot(radius - 0.060, np.maximum(np.abs(p[..., 2] - neck_z - 0.35 * (p[..., 1] - 0.02) - 0.002) - tall, 0)) - 0.0062

        parts.append(sculpt(lambda p: smax(neckband(p), 0.012 - p[..., 1], 0.006), (-0.09, -0.06, neck_z - 0.06), (0.09, 0.11, neck_z + 0.07), 0.0042, 160, fold))
        if name == "colleague-right":  # soft stand collar of the blouse
            stand = lambda p: np.hypot(np.hypot(p[..., 0], p[..., 1] - 0.018) - 0.053, np.maximum(np.abs(p[..., 2] - neck_z - 0.004) - 0.014, 0)) - 0.0052
            parts.append(sculpt(stand, (-0.08, -0.06, neck_z - 0.04), (0.08, 0.10, neck_z + 0.05), 0.0045, 180, shirt))
        for k in range(3 if name == "colleague-middle" else 1):
            z = neck_z + 0.02 - depth - 0.035 - 0.085 * k
            y = face_y(lambda p: body(p) - 0.010, np.array(0.026), np.array(z))
            parts.append(lathe([(0, 0), (0.0085, 0), (0.0085, 0.003), (0, 0.004)], "#2b2320", n=12, at=(0.026, float(y) + 0.001, z), turn=turned(x=90)))
    torso = join("torso", parts, (0, 0, HIP), root)

    # Legs, seated -----------------------------------------------------
    def legs(p):
        q = flip(p)
        hip, knee, ankle = (0.085, -0.02, 0.545), (0.115, -0.44, 0.535), (0.115, -0.47, 0.11)
        thick = who["waist"] / 0.118
        d = ell(q, (0, 0.0, 0.565), (who["waist"] + 0.022, 0.125, 0.095))
        d = smin(d, cap(q, hip, knee, 0.072 * thick**0.5, 0.055), 0.04)
        return smin(d, cap(q, knee, ankle, 0.054, 0.042), 0.02)

    parts = [sculpt(legs, (-0.24, -0.56, 0.06), (0.24, 0.16, 0.68), 0.012, 300, who["trousers"])]
    for s in (-1, 1):
        shoe = lambda p, s=s: smax(smin(ell(p, (s * 0.118, -0.555, 0.030), (0.044, 0.085, 0.048)), cap(p, (s * 0.115, -0.470, 0.05), (s * 0.115, -0.47, 0.10), 0.040), 0.03), 0.003 - p[..., 2], 0.004)
        parts.append(sculpt(shoe, (s * 0.118 - 0.07, -0.66, -0.02), (s * 0.118 + 0.07, -0.41, 0.15), 0.008, 110, who["shoes"]))
    legs_obj = join("legs", parts, (0, 0, 0), root)

    # Head -------------------------------------------------------------
    neck = Vector((0, 0.022, neck_z - 0.01))
    centre = Vector((0, 0.004, neck_z + 0.142 * size - 0.004))

    def flesh(p):
        """Warmer cheeks, nose and ears."""
        warm = np.zeros(len(p))
        for c, r, a in (((0.052, -0.080, -0.030), 0.034, 0.75), ((0, -0.118, -0.026), 0.020, 0.6), ((0.098, 0.010, 0), 0.030, 0.55)):
            warm = np.maximum(warm, a * np.exp(-(np.linalg.norm(flip(p) - c, axis=-1) / r) ** 2))
        return mix(skin_c, blush, warm)

    def face(p):
        return smin(head_field(p, who), cap(p, (0, 0.022, -0.06), (0, 0.022, -0.175), 0.044 * who["jaw"] ** 0.5), 0.03)

    parts = [sculpt(face, (-0.125, -0.15, -0.19), (0.125, 0.14, 0.145), 0.0042, 1300, flesh)]
    surface = face
    if name == "colleague-middle":
        surface = lambda p: np.minimum(face(p), beard_field(p, who))
        parts.append(sculpt(lambda p: beard_field(p, who), (-0.13, -0.16, -0.16), (0.13, 0.05, 0.04), 0.0040, 620, who["hair"]))
    else:
        parts.append(sculpt(lambda p: hair_field(p, who, name), (-0.14, -0.15, -0.15), (0.14, 0.16, 0.17), 0.0050, 760 if name == "colleague-left" else 820, who["hair"]))
    if name == "colleague-left":
        for s in (-1, 1):
            parts.append(lathe([(0, -0.006), (0.0045, -0.004), (0.006, 0), (0.0045, 0.004), (0, 0.006)], "#e9c46a", n=10, at=(s * 0.090, -0.012, -0.040)))
    if name == "colleague-right":
        frame = "#c79a4b"
        for s in (-1, 1):
            rim = [(s * EYE[0] * 0.98 + 0.0275 * math.cos(a) * (1 + 0.04 * math.cos(2 * a)), -0.1085 + 0.35 * abs(EYE[0] * 0.98 + s * 0.0275 * math.cos(a) - 0.02) * 0.35, 0.007 + 0.0245 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 14, endpoint=False)]
            parts.append(tube(rim, 0.0021, frame, n=6, per_span=2, closed=True))
            parts.append(tube([(s * 0.064, -0.102, 0.012), (s * 0.084, -0.075, 0.012), (s * 0.093, 0.000, 0.012)], 0.0019, frame, n=5, per_span=3))
        parts.append(tube([(-0.0095, -0.1085, 0.012), (0, -0.112, 0.0145), (0.0095, -0.1085, 0.012)], 0.0021, frame, n=6, per_span=3))
    placed = Matrix.Translation(centre) @ Matrix.Diagonal((size, size, size, 1))
    for part in parts:
        scaled_normals(part, placed)
    head = join("head", parts, neck, torso)

    eye = placed @ Vector((EYE[0] * who["face"], *EYE[1:]))
    for label, made in (("eye", eyeball(who)), ("lidTop", [lid(who, True)]), ("lidLow", [lid(who, False)])):
        for part in made:
            part.data.transform(Matrix.Translation(eye) @ Matrix.Scale(size, 4))
        left = join(label + "L", made, eye, head, gloss=label == "eye")
        twin(left, label + "R", left.location * Vector((-1, 1, 1)))
    x = np.linspace(0.013, 0.057 if who["lash"] else 0.062, 5) * who["face"]
    z = 0.046 + np.array([0.0030, 0.0052, 0.0056, 0.0030, -0.0035])
    y = face_y(surface, x, z) - who["brow_size"] * 0.45
    weight = who["brow_size"]
    for s, side in ((1, "L"), (-1, "R")):
        brow = tube([(s * a, float(b), c) for a, b, c in zip(x, y, z)], lambda t: weight * (0.95 - 0.55 * t**2), who["brow"], n=8, per_span=3)
        brow.data.transform(placed)
        join("brow" + side, [brow], placed @ Vector((s * 0.034 * who["face"], float(y[2]), 0.046)), head)
    lips = mouth(surface, who, 0.0022 if name == "colleague-middle" else 0)
    lips.data.transform(placed, shape_keys=True)
    lips_pivot = Vector(neck)
    lips.data.transform(Matrix.Translation(-lips_pivot), shape_keys=True)
    lips.data.materials.append(material("gloss", 0.28))
    lips.parent = head

    # Arms: straight down from their joints, bent by the rig -----------
    arm = who["arm"]
    upper, fore = (0.265 + rise * 0.3, 0.235 + rise * 0.3)
    cuff = cloth if name != "colleague-right" else "#efe6d6"
    joint = Vector((sw + 0.004, 0.020, top - 0.012))
    r = arm * 1.02
    sleeve = [(r * math.sin(a), r * math.cos(a)) for a in (0, 0.45, 0.9, 1.3)]
    sleeve += [(arm * 1.04, -0.03), (arm * 1.02, -upper * 0.5), (arm * 0.95, -upper)]
    sleeve += [(arm * 0.95 * math.cos(a), -upper - arm * 0.95 * math.sin(a)) for a in (0.4, 0.8, 1.2, math.pi / 2)]
    lower = [(arm * 0.95 * math.sin(a), arm * 0.95 * math.cos(a)) for a in (0, 0.4, 0.8, 1.2)]
    lower += [(arm * 0.95, -0.01), (arm * 0.86, -fore * 0.55), (arm * 0.76, -fore + 0.026)]
    lower += [(arm * 0.84, -fore + 0.022), (arm * 0.86, -fore + 0.010), (arm * 0.82, -fore - 0.004), (arm * 0.62, -fore - 0.005), (0, -fore + 0.004)]
    for label, profile, color, drop in (("upperArm", sleeve, cloth, 0), ("foreArm", lower, [cloth] * 6 + [cuff] * 5, upper)):
        left = join(label + "L", [lathe(profile, color, n=16)], (0, 0, 0), root)
        left.location = joint - Vector((0, 0, drop))
        twin(left, label + "R", left.location * Vector((-1, 1, 1)))
    for s, side in ((1, "L"), (-1, "R")):
        wrist = join("hand" + side, [hand(who, s)], (0, 0, 0), root)
        wrist.location = (s * joint.x, joint.y, joint.z - upper - fore)
        wrist.scale = [arm / 0.043 * 0.4 + 0.6] * 3
    bpy.context.view_layer.update()
    occlude([torso, legs_obj, head], 0.10, 0.75)


def scaled_normals(obj, matrix):
    """Uniform scale and move that keeps custom normals."""
    normals = [Vector(n.vector) for n in obj.data.corner_normals]
    obj.data.transform(matrix)
    obj.data.normals_split_custom_set(normals)


# --------------------------------------------------------------------- set

# Seat origins on the floor and how far each is turned towards you, in degrees.
SEATS = {"left": (-0.63, 0.92, 13), "middle": (0.0, 1.00, 0), "right": (0.63, 0.92, -13)}
TABLE_TOP = 0.74
WALNUT, WALNUT_DARK, WALNUT_LIGHT = "#6b4630", "#563724", "#7b533a"
WALL, WALL_CUT, TRIM = "#9aadb7", "#e9e4da", "#dfe0dc"
CARPET, METAL, FABRIC = "#6f7883", "#2b2f36", "#39424f"


def panel(size, at, color, cells=(1, 1), turn=None, cut=None):
    """Box whose large faces are divided, so that baked shade can fall on them. `cut` colours the narrow sides."""
    bm = bmesh.new()
    layer = bm.loops.layers.float_color.new("Col")
    sx, sy, sz = size
    nx, nz = cells

    def quad(points, c):
        for loop in bm.faces.new([bm.verts.new(p) for p in points]).loops:
            loop[layer] = (*rgb(c), 1)

    xs = [-sx / 2 + sx * i / nx for i in range(nx + 1)]
    zs = [sz * i / nz for i in range(nz + 1)]
    for x0, x1 in zip(xs, xs[1:]):
        for z0, z1 in zip(zs, zs[1:]):
            quad([(x0, -sy / 2, z0), (x1, -sy / 2, z0), (x1, -sy / 2, z1), (x0, -sy / 2, z1)], color)
    quad([(-sx / 2, sy / 2, sz), (sx / 2, sy / 2, sz), (sx / 2, sy / 2, 0), (-sx / 2, sy / 2, 0)], cut or color)
    for z, order in ((0, 1), (sz, -1)):
        quad([(-sx / 2, sy / 2, z), (sx / 2, sy / 2, z), (sx / 2, -sy / 2, z), (-sx / 2, -sy / 2, z)][::order], cut or color)
    for x, order in ((-sx / 2, 1), (sx / 2, -1)):
        quad([(x, -sy / 2, 0), (x, -sy / 2, sz), (x, sy / 2, sz), (x, sy / 2, 0)][::order], cut or color)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    mesh = bpy.data.meshes.new("part")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("part", mesh)
    bpy.context.collection.objects.link(obj)
    return put(obj, at, turn)


def chair(at, turn):
    def shell(p):
        q = flip(p)
        seat = rbox(q, (0, -0.02, 0.435), (0.235, 0.225, 0.030), 0.028)
        lean = p[..., 1] - 0.215 - 0.16 * (p[..., 2] - 0.45) + 0.35 * q[..., 0] ** 2
        back = np.maximum(np.abs(lean) - 0.004, 0)
        side = np.hypot(np.maximum(q[..., 0] - 0.155, 0), np.maximum(np.abs(p[..., 2] - 0.665) - 0.125, 0))
        return smin(seat, np.hypot(back, side * 0.9) - 0.022, 0.035)

    parts = [sculpt(shell, (-0.30, -0.30, 0.36), (0.30, 0.36, 0.88), 0.012, 420, FABRIC)]
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(tube([(sx * 0.15, sy * 0.14, 0.42), (sx * 0.215, sy * 0.215, 0.008)], lambda t: 0.013 - 0.004 * t, METAL, n=8, per_span=1))
    for part in parts:
        put(part, at, turned(z=turn))
    return parts


def mug(at, color, handle):
    profile = [(0, 0.002), (0.030, 0), (0.036, 0.004), (0.040, 0.030), (0.041, 0.088), (0.0395, 0.0905), (0.037, 0.088), (0.036, 0.070), (0, 0.069)]
    parts = [lathe(profile, [color] * 7 + ["#3a241a"], n=22), tube([(0.038, 0, 0.074), (0.063, 0, 0.070), (0.064, 0, 0.034), (0.038, 0, 0.026)], 0.0052, color, n=6, per_span=3)]
    return [put(part, at, turned(z=handle)) for part in parts]


def plant(at):
    pot = [(0, 0), (0.12, 0), (0.135, 0.01), (0.165, 0.30), (0.160, 0.315), (0.148, 0.31), (0.145, 0.28), (0, 0.28)]
    parts = [lathe(pot, ["#d9d2c5"] * 6 + ["#3b2b22"], n=24)]
    rng = np.random.default_rng(7)
    for stem, (dx, dy, h) in enumerate(((0.02, 0.02, 1.42), (-0.07, -0.04, 1.10), (0.08, -0.05, 0.88))):
        parts.append(tube([(dx * 0.4, dy * 0.4, 0.27), (dx, dy, h * 0.6), (dx * 1.8, dy * 1.8, h)], lambda t: 0.011 - 0.005 * t, "#5b4636", n=6, per_span=3))
        count = 9 - stem * 2
        for k in range(count):
            t = 0.38 + 0.62 * k / (count - 1)
            base = Vector((dx * (0.4 + 1.4 * t), dy * (0.4 + 1.4 * t), 0.27 + (h - 0.27) * t))
            yaw = k * 137.5 + stem * 50
            length = rng.uniform(0.20, 0.27) * (1.1 - 0.3 * t)
            tilt = 10 + 55 * t
            rows = []
            for u in np.linspace(0, 1, 6):
                w = length * 0.33 * math.sin(math.pi * min(u * 0.93 + 0.05, 1)) ** 0.75
                droop = -0.30 * length * u * u
                rows.append([(-w, u * length, droop + w * 0.22), (0, u * length, droop), (w, u * length, droop + w * 0.22), (0, u * length, droop - 0.004)])
            green = ["#4d7a4e", "#3f6b47", "#5b8656"][int(rng.integers(3))]
            parts.append(put(skin(rows, green), base, turned(x=tilt, z=yaw)))
    return [put(part, at) for part in parts]


def lamp(at):
    shade = [(0.10, 0.27), (0.155, 0.0), (0.150, 0.0), (0.096, 0.265)]
    parts = [
        lathe([(0, 0), (0.14, 0), (0.14, 0.012), (0.012, 0.022), (0, 0.022)], METAL, n=20),
        lathe([(0, 0.02), (0.009, 0.02), (0.009, 1.42), (0, 1.42)], METAL, n=8),
        put(skin([[(x, y, z) for x, y in circle(r, 24)] for r, z in [*shade, shade[0]]], ["#f4e3c0"] * 4), (0, 0, 1.24)),
    ]
    return [put(part, at) for part in parts]


def laptop(at, turn):
    lid_turn = Matrix.Translation((0, 0.108, 0.012)) @ turned(x=-18)
    parts = [slab((0.31, 0.215, 0.014), 0.014, 0.004, "#a9afb6"), panel((0.27, 0.10, 0.0006), (0, 0.035, 0.0141), "#3a3f47")]
    parts.append(slab((0.31, 0.008, 0.205), 0.004, 0.003, "#a9afb6", turn=lid_turn))
    parts.append(panel((0.29, 0.001, 0.185), (0, 0, 0), "#dfe9ee", turn=lid_turn @ Matrix.Translation((0, -0.0048, 0.010))))
    return [put(part, at, turned(z=turn)) for part in parts]


def build_meeting_set():
    left, right, front, back, high, thick = -2.1, 2.6, -1.5, 1.85, 2.45, 0.12
    width, depth = right - left, back - front
    shell, room, table, gloss = [], [], [], []

    # Shell: a floor and two walls, cut open like a model.
    shell.append(panel((width + thick, 0.14, depth + thick), ((left + right - thick) / 2, front, -0.07), CARPET, (22, 18), turned(x=-90), WALL_CUT))
    shell.append(panel((width + thick, thick, high), ((left + right - thick) / 2, back + thick / 2, 0), WALL, (24, 12), cut=WALL_CUT))
    sill, head, near, far = 0.80, 2.12, -0.95, 1.15
    pieces = ((front, back, 0, sill), (front, back, head, high), (front, near, sill, head), (far, back, sill, head))
    for y0, y1, z0, z1 in pieces:
        cells = (max(1, round((y1 - y0) / 0.22)), max(1, round((z1 - z0) / 0.22)))
        shell.append(panel((y1 - y0, thick, z1 - z0), (left - thick / 2, (y0 + y1) / 2, z0), WALL, cells, turned(z=90), WALL_CUT))
    shell.append(panel((width, 0.018, 0.10), ((left + right) / 2, back - 0.009, 0), TRIM))
    shell.append(panel((depth, 0.018, 0.10), (left + 0.009, (front + back) / 2, 0), TRIM, turn=turned(z=90)))

    # Window: frame, two bars, a sill and a half-drawn blind.
    middle = (near + far) / 2
    for y in (near + 0.02, near + (far - near) / 3, near + (far - near) * 2 / 3, far - 0.02):
        shell.append(panel((0.045, 0.06, head - sill), (left - 0.06, y, sill), TRIM, turn=turned(z=90)))
    for z in (sill, head - 0.045):
        shell.append(panel((far - near, 0.06, 0.045), (left - 0.06, middle, z), TRIM, turn=turned(z=90)))
    shell.append(slab((0.20, far - near + 0.12, 0.03), 0.01, 0.006, TRIM, at=(left + 0.03, middle, sill - 0.03)))
    for k in range(9):
        shell.append(panel((far - near - 0.05, 0.034, 0.003), (left + 0.012, middle, head - 0.03 - 0.042 * k), "#f0ebe0", turn=turned(z=90) @ turned(x=28)))

    # Shallow battens give the long wall some rhythm.
    for k in range(6):
        shell.append(panel((0.022, 0.014, high - 0.10), (left - thick + (width + thick) / 24 * (2.5 + 4 * k), back - 0.007, 0.10), "#8ea2ad"))

    # Screen with the launch plan.
    sx, sz, sw, sh = 0.0, 1.68, 1.30, 0.66
    gloss.append(slab((sw, 0.035, sh), 0.012, 0.006, "#20252d", at=(sx, back - 0.03, sz)))
    face = back - 0.0505
    shell.append(panel((sw - 0.05, 0.004, sh - 0.05), (sx, face, sz + 0.025), "#f3f1ec"))
    bars = [(-0.56, 0.555, 0.34, INK), (-0.56, 0.47, 0.42, "#e0a526"), (-0.20, 0.375, 0.46, "#c4472f"), (0.08, 0.28, 0.34, "#2f6b57")]
    bars += [(-0.56, 0.185, 0.22, "#b9c2ca"), (0.30, 0.09, 0.28, "#e0a526")]
    for x, z, long, color in bars:
        shell.append(panel((long, 0.003, 0.050 if z < 0.5 else 0.032), (sx + x + long / 2, face - 0.0025, sz + z), color))
    for k in range(5):
        shell.append(panel((0.004, 0.002, 0.45), (sx - 0.36 + 0.24 * k, face - 0.0015, sz + 0.07), "#d3d8dc"))
    shell.append(panel((0.007, 0.003, 0.47), (sx + 0.36, face - 0.004, sz + 0.055), "#c4472f"))

    shell += lamp((-1.36, 1.55, 0))

    # Table: three boards on two broad legs.
    ty, tw, td = 0.22, 2.46, 1.06
    rim = 0.036
    table.append(slab((tw, td, rim), 0.09, 0.010, WALNUT, at=(0, ty, TABLE_TOP - rim), n=6, steps=3))
    for k, shade in ((0, WALNUT_LIGHT), (1, WALNUT), (2, "#734c35")):
        strip = td / 3
        table.append(panel((tw - 0.19, 0.0012, strip - 0.004), (0, ty - td / 2 + strip * k + 0.002, TABLE_TOP), shade, (18, 3), turned(x=-90)))
    for s in (-1, 1):
        table.append(slab((0.07, 0.74, TABLE_TOP - rim), 0.02, 0.006, WALNUT_DARK, at=(s * 0.86, ty, 0)))
    table.append(slab((1.7, 0.05, 0.09), 0.01, 0.005, WALNUT_DARK, at=(0, ty, 0.50)))

    # On the table.
    up = TABLE_TOP + 0.001
    room += laptop((1.02, 0.30, up), 196)
    gloss += mug((-0.98, 0.34, up), "#e9e4da", 200) + mug((0.30, 0.42, up), "#39424f", -20) + mug((0.42, -0.08, up), "#c9d3d8", 10)
    room.append(slab((0.165, 0.225, 0.013), 0.008, 0.003, INK, at=(0.10, -0.12, up), turn=turned(z=-7)))
    room.append(tube([(0.235, -0.20, up + 0.005), (0.215, -0.06, up + 0.005)], 0.0042, "#c4472f", n=6, per_span=1))
    for k, (x, y, z) in enumerate(((-0.30, 0.36, 4), (-0.27, 0.35, -9))):
        sheet = turned(z=z)
        room.append(panel((0.21, 0.0008, 0.297), (x, y - 0.15, up + 0.0008 * k), "#f6f3ec", turn=sheet @ turned(x=-90)))
        if k:
            for row in range(5):
                at = Vector((x, y - 0.15, up + 0.0022)) + sheet.to_3x3() @ Vector((-0.02 * (row % 2), 0.24 - 0.045 * row, 0))
                room.append(panel((0.15 - 0.04 * (row % 2), 0.0004, 0.008), at, "#9aa3ab", turn=sheet @ turned(x=-90)))

    room += plant((1.42, 1.45, 0))
    yours = join("yourChair", chair((0, -0.98, 0), 180))
    occlude([join("shell", shell), join("room", room), join("table", table), join("shiny", gloss, gloss=True), yours], 0.45, 0.8)
    # The mesh is modelled where your chair stands; the others are turned copies of it.
    for name, (x, y, turn) in SEATS.items():
        seat = bpy.data.objects.new(f"seat-{name}", None)
        bpy.context.collection.objects.link(seat)
        seat.location, seat.rotation_euler = (x, y, 0), (0, 0, math.radians(turn))
        other = twin(yours, f"chair-{name}", (0, -0.98, 0))
        other.parent, other.rotation_euler = seat, (0, 0, math.pi)


# ------------------------------------------------------------------ output


def shrink_colors(path):
    """The exporter writes 16-bit colours; 8 bits are enough and save a tenth of the download."""
    data = path.read_bytes()
    length = int.from_bytes(data[12:16], "little")
    gltf, blob = json.loads(data[20 : 20 + length]), data[28 + length :]
    wide = set()
    for primitive in (p for m in gltf["meshes"] for p in m["primitives"]):
        accessor = gltf["accessors"][primitive["attributes"]["COLOR_0"]]
        if accessor["componentType"] == 5123:
            accessor["componentType"] = 5121
            wide.add(accessor["bufferView"])
        else:
            assert accessor["componentType"] == 5121
    out = b""
    for i, view in enumerate(gltf["bufferViews"]):
        view = view.get("extensions", {}).get("EXT_meshopt_compression", view)
        start = view.get("byteOffset", 0)
        chunk = blob[start : start + view["byteLength"]]
        if i in wide:
            chunk = (np.frombuffer(chunk, "<u2") / 257).round().astype(np.uint8).tobytes()
            view.pop("byteStride", None)
        view["byteOffset"], view["byteLength"] = len(out), len(chunk)
        out += chunk + bytes(-len(chunk) % 4)
    gltf["buffers"][0]["byteLength"] = len(out)
    text = json.dumps(gltf, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    sizes = [n.to_bytes(4, "little") for n in (28 + len(text) + len(out), len(text), len(out))]
    path.write_bytes(data[:8] + sizes[0] + sizes[1] + b"JSON" + text + sizes[2] + b"BIN\0" + out)


def save(name):
    blend = ROOT / "assets/blender" / f"{name}.blend"
    glb = ROOT / "public/models" / f"{name}.glb"
    glb.parent.mkdir(parents=True, exist_ok=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(blend), compress=True)
    bpy.ops.export_scene.gltf(
        filepath=str(glb), export_format="GLB", export_yup=True, export_apply=False, export_texcoords=False,
        export_animations=False, export_morph_normal=False, export_vertex_color="ACTIVE",
        export_meshopt_compression_enable=True, export_meshopt_extension="EXT_meshopt_compression",
    )
    shrink_colors(glb)
    print(f"{name}: {glb.stat().st_size / 1000:.1f} KB, {sum(len(o.data.vertices) for o in bpy.data.objects if o.type == 'MESH')} vertices")


MODELS = {"meeting-set": build_meeting_set, **{name: (lambda name=name: build_person(name)) for name in PEOPLE}}
names = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
for model in names or MODELS:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MODELS[model]()
    save(model)
