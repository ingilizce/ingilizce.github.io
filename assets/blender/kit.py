"""Shared modelling helpers for the build scripts. Runs inside Blender."""
import json
import math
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


def join(name, parts, pivot=(0, 0, 0), parent=None, gloss=False, mat=None):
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
    obj.data.materials.append(material(mat or ("gloss" if gloss else "matte"), 0.28 if gloss else 0.78))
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


def ramp(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def limb(stations, color, n=10):
    """A smooth limb along Z through rings of (z, x radius, y radius, y offset). Rings, not a reduced
    sculpt, so that there is an even row of them where the joint bends."""
    return skin([[(x * rx, y * ry + dy, z) for x, y in circle(1, n)] for z, rx, ry, dy in stations], color)


def bind(obj, weights):
    """Ties a part to bones: one name, or f(points in model space) -> {bone: weight per vertex}."""
    points = np.array([obj.matrix_world @ v.co for v in obj.data.vertices])
    for bone, amounts in ({weights: np.ones(len(points))} if isinstance(weights, str) else weights(points)).items():
        group = obj.vertex_groups.new(name=bone)
        for i, amount in enumerate(amounts):
            if amount > 0.004:
                group.add([i], float(amount), "REPLACE")
    return obj


def skeleton(bones, body, riders=(), rise=0.0):
    """Hangs the bound `body` on bones {name: (place, parent)}; riders [(object, bone)] stay whole.
    `rise` lifts everything. All bones point up, so a bone at rest has no rotation in the scene."""
    lift = Vector((0, 0, rise))
    rig = bpy.data.objects.new("rig", bpy.data.armatures.new("rig"))
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (place, parent) in bones.items():
        bone = rig.data.edit_bones.new(name)
        bone.head = Vector(place) + lift
        bone.tail = bone.head + Vector((0, 0, 0.05))
        bone.align_roll((0, -1, 0))
        if parent:
            bone.parent = rig.data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    assert {g.name for g in body.vertex_groups} <= set(bones), "bound to a bone that is not there"
    assert all(v.groups for v in body.data.vertices), "a vertex without a bone"
    body.data.transform(Matrix.Translation(lift))
    body.parent = rig
    body.modifiers.new("Rig", "ARMATURE").object = rig
    for obj, bone in riders:
        place = Matrix.Translation(obj.matrix_world.translation + lift)
        obj.parent, obj.parent_type, obj.parent_bone = rig, "BONE", bone
        bpy.context.view_layer.update()
        obj.matrix_world = place
    bpy.context.view_layer.update()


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
        # Read once: writing colours makes Blender compute them again on every access.
        corner_normals = np.empty(len(mesh.loops) * 3, np.float32)
        mesh.corner_normals.foreach_get("vector", corner_normals)
        corner_normals = corner_normals.reshape(-1, 3).tolist()
        layer = mesh.color_attributes["Col"].data
        for loop in mesh.loops:
            normal = Vector(corner_normals[loop.index])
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
    for o in bpy.data.objects:
        if o.type == "MESH":
            assert all(v.co.length < 100 for v in o.data.vertices), f"{o.name} has a vertex far away"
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
