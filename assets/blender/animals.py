"""The animals. All share one small body with a big head, and differ in fur, face, ears, tail and clothes.
Each is one skin on named bones, with loose eyes, brows and mouth, that src/scenes/body.ts moves; keep names and
pivots in step.
Ears and tails are modelled upright; the scene spreads and swings them."""
from kit import *

INK = "#2c2230"


def trace(field, x, z, start=-0.7):
    """Where a ray from the front meets the field. One that misses stops beside the middle, so a collar can wrap a neck."""
    p = np.array([[x, start, z]], float)
    for _ in range(90):
        p[0, 1] += float(field(p)[0]) * 0.7
        if p[0, 1] > 0:
            return 0.0
    return float(p[0, 1])


def sticker(field, outline, color, lift=0.003, thick=0.0, rings=2):
    """A flat shape of (x, z) points laid on the front of a field: crisp edges without a dense mesh."""
    bm = bmesh.new()
    layer = bm.loops.layers.float_color.new("Col")
    cx, cz = np.mean(outline, axis=0)
    loops = []
    for k in range(1, rings + 1):
        t = k / rings
        ring = [(cx + (x - cx) * t, cz + (z - cz) * t) for x, z in outline]
        loops.append([bm.verts.new((x, trace(field, x, z) - lift - thick, z)) for x, z in ring])
    middle = bm.verts.new((cx, trace(field, cx, cz) - lift - thick, cz))
    n = len(outline)
    faces = [[middle, loops[0][i], loops[0][(i + 1) % n]] for i in range(n)]
    if thick:
        loops.append([bm.verts.new((v.co.x, v.co.y + thick + lift + 0.004, v.co.z)) for v in loops[-1]])
    for a, b in zip(loops, loops[1:]):
        faces += [[a[i], b[i], b[(i + 1) % n], a[(i + 1) % n]] for i in range(n)]
    for f in faces:
        face = bm.faces.new(f)
        face.smooth = True
        for loop in face.loops:
            loop[layer] = (*rgb(color), 1)
    bm.normal_update()
    bm.faces.ensure_lookup_table()
    if bm.faces[0].normal.y > 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("part")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("part", mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def oval(x, z, rx, rz, n=12):
    return [(x + rx * math.cos(2 * math.pi * i / n), z + rz * math.sin(2 * math.pi * i / n)) for i in range(n)]



HIP, WAIST, NECK, HEAD = 0.30, 0.40, 0.605, 0.775
WHITE = "#f8f5ec"


def ball(at, r, color, verts=70, step=0.012):
    m = max(r) + 0.02
    return put(sculpt(lambda p: ell(p, (0, 0, 0), r), (-m,) * 3, (m,) * 3, step, verts, color), at)


def spike(at, along, length, r, color):
    turn = Vector(along).normalized().to_track_quat("Z", "Y").to_matrix().to_4x4()
    return put(skin([[(x, y, 0) for x, y in circle(r, 4)], [(x, y, length) for x, y in circle(1e-4, 4)]], color), at, turn)


class Animal:
    """Fields and measures that clothes, faces and tails need to fit this animal."""

    def __init__(self, girth=1.0, skull=(1, 1, 1), cheeks=1.0, muzzle=(0.066, 0.045, 0.043), snout=-0.15, **look):
        self.girth, self.muzzle, self.snout = girth, muzzle, snout
        self.size, self.cheeks = np.array(skull), cheeks
        self.look = look

    def body(self, p):
        g = self.girth
        return smin(ell(p, (0, 0, 0.385), (0.128 * g, 0.112 * g, 0.135)), cap(p, (0, 0, 0.44), (0, 0, 0.60), 0.088 * (0.6 + 0.4 * g), 0.05), 0.07)

    def cloth(self, p):
        flare = np.clip((0.46 - p[..., 2]) * 0.09, 0, 0.02)
        return smax(self.body(p) - 0.012 - flare, 0.315 - p[..., 2], 0.006)

    def jacket(self, neck, gap=0.0):
        """A second layer, open in front: a V from the height `neck`, then a gap down to the hem."""
        def field(p):
            x, y, z = np.abs(p[..., 0]), p[..., 1], p[..., 2]
            opening = np.maximum((z - neck) * 0.62, gap) - x - np.clip(y + 0.02, 0, 1) * 9
            return np.maximum(smax(self.cloth(p) - 0.013, 0.305 - z, 0.005), np.maximum(opening, z - 0.592))
        return field

    def skull(self, p):
        h = p - np.array([0, 0, HEAD])
        k, c = self.size, self.cheeks
        base = smin(ell(h, (0, 0.005, 0.015), np.array([0.185, 0.17, 0.168]) * k), ell(flip(h), (0.055 * c, -0.02, -0.055), np.array([0.145, 0.15, 0.108]) * (0.5 + 0.5 * c)), 0.06)
        return smin(base, ell(h, (0, self.snout, -0.056), self.muzzle), 0.035)

    def on_face(self, outline, color, lift=0.003, **more):
        if more.get("rings", 2) > 2:  # a large patch: dense enough to follow the skull, and clear of its facets
            pairs = list(zip(outline, [*outline[1:], outline[0]]))
            outline = [tuple(np.array(a) + (np.array(b) - a) * k / 3) for a, b in pairs for k in range(3)]
            lift, more = lift + 0.004, {**more, "rings": 5}
        return sticker(self.skull, [(x, HEAD + z) for x, z in outline], color, lift, **more)

    def mirrored(self, outline, color, lift=0.003, **more):
        return [self.on_face(outline, color, lift, **more), self.on_face([(-x, z) for x, z in reversed(outline)], color, lift, **more)]


def mouth(who, color, width=1.0, low=0.0):
    """The lip line and, hidden inside, the open mouth. One shape for each feeling."""
    n = who.look.get("nose_z", -0.052) + low
    shapes = {
        "Basis": ([(0, 0), (0.004, -0.014), (0.018, -0.022), (0.032, -0.014)], 0),
        "smile": ([(0, 0), (0.005, -0.016), (0.022, -0.026), (0.043, -0.007)], 0),
        "grin": ([(0, 0), (0.005, -0.017), (0.027, -0.028), (0.051, -0.001)], 0.55),
        "flat": ([(0, 0), (0.003, -0.012), (0.018, -0.016), (0.034, -0.016)], 0),
        "frown": ([(0, 0), (0.003, -0.010), (0.018, -0.011), (0.034, -0.029)], 0),
        "open": ([(0, 0), (0.004, -0.014), (0.018, -0.021), (0.030, -0.014)], 1),
    }
    pivot = (0, trace(who.skull, 0, HEAD + n - 0.014), HEAD + n - 0.014)
    made = []
    for name, (line, gape) in shapes.items():
        parts = []
        for s in (1, -1):
            points = [(s * x * width, HEAD + n + z) for x, z in line]
            parts.append(tube([(x, trace(who.skull, x, z) - 0.008, z) for x, z in points], 0.0036, color, n=5, per_span=2))
        g = max(gape, 0.02)
        parts.append(sticker(who.skull, oval(0, HEAD + n - 0.019 - 0.016 * gape, 0.018 * width * g, 0.018 * g, 10), "#7c2f38", -0.008 + 0.017 * min(1, gape * 2)))
        made.append((name, join("mouth" if name == "Basis" else name, parts, pivot)))
    base = made[0][1]
    for name, shape in made:
        key = base.shape_key_add(name=name)
        assert len(shape.data.vertices) == len(base.data.vertices), name
        key.value = 0
        if shape is not base:
            for i, v in enumerate(shape.data.vertices):
                key.data[i].co = v.co
            bpy.data.objects.remove(shape)
    return base


def spine(p):
    """The belly follows the hips, the shoulders follow the chest, and the waist bends between them."""
    up = ramp((p[:, 2] - 0.36) / 0.13)
    return {"torso": 1 - up, "chest": up}


def joint(upper, lower, z, soft=0.028):
    """Weights around a joint at height z of a limb that hangs down."""
    def weights(p):
        low = ramp((z + soft - p[:, 2]) / (2 * soft))
        return {upper: 1 - low, lower: low}
    return weights


def build(who, fur, light, sleeve, cuff, torso, face, ear=None, tail=None, paw=None, feet=None, shirt=WHITE, eye=(0.082, 0.004), eye_size=1.0, brow="#7d5236", lip="#8a4a45", lip_width=1.0, brow_z=0.055, spread=0.075, ear_z=0.13, ear_bend=None, loose=(), rise=0.0, foot_size=1.0):
    """torso and face are lists of finished parts; ear and tail are parts modelled around their own pivot.
    ear_bend: how far up a second ear bone sits. loose: (bone, parent, pivot, parts, weights) for what swings.
    rise: extra leg length."""
    g = who.girth
    paw, feet = paw or fur, feet or light
    bones = {"torso": ((0, 0, HIP), None), "chest": ((0, 0, WAIST), "torso"), "head": ((0, 0, NECK), "chest")}
    shaded, limbs, riders = [], [], []
    core = [
        sculpt(who.body, (-0.25, -0.25, 0.2), (0.25, 0.25, 0.7), 0.014, 200, fur),
        sculpt(who.cloth, (-0.26, -0.26, 0.26), (0.26, 0.26, 0.66), 0.012, 380, shirt),
    ]
    shaded.append(bind(join("torso", core + torso), spine))
    for name, parent, pivot, parts, weights in loose:
        bones[name] = (pivot, parent)
        shaded.append(bind(join(name, parts), weights))
    if tail:
        parts, at = tail
        bones["tail"] = (at, "torso")
        shaded.append(bind(join("tail", [put(o, at) for o in parts]), "tail"))

    shaded.append(bind(join("head", [sculpt(who.skull, (-0.30, -0.30, 0.52), (0.30, 0.28, 1.05), 0.016, 520, fur), *face]), "head"))
    if ear:
        ear = join("ear", ear)
        for s, end in ((1, "L"), (-1, "R")):
            at = Vector((s * spread, 0.01, HEAD + ear_z))
            one = ear if s == 1 else bpy.data.objects.new("ear", ear.data.copy())
            if s == -1:
                bpy.context.collection.objects.link(one)
                put(one, -before)
            put(one, at)
            before = at
            bpy.context.view_layer.update()
            bones["ear" + end] = (at, "head")
            if ear_bend:
                bones["earTip" + end] = (at + Vector((0, 0, ear_bend)), "ear" + end)
                bend = at.z + ear_bend
                weights = lambda p, end=end, bend=bend: {"ear" + end: 1 - ramp((p[:, 2] - bend + 0.08) / 0.16), "earTip" + end: ramp((p[:, 2] - bend + 0.08) / 0.16)}
            shaded.append((one, weights if ear_bend else "ear" + end))
        shaded = [o if not isinstance(o, tuple) else bind(*o) for o in shaded]
    for s, end in ((1, "L"), (-1, "R")):
        at = (s * eye[0], HEAD + eye[1])
        k = eye_size
        parts = [
            sticker(who.skull, oval(*at, 0.0165 * k, 0.025 * k, 12), INK, 0.010 if who.look.get("masked") else 0.004),
            sticker(who.skull, oval(at[0] + 0.005, at[1] + 0.0095 * k, 0.0052 * k, 0.0062 * k, 8), "#ffffff", 0.0125 if who.look.get("masked") else 0.0065, rings=1),
        ]
        riders.append((join(f"eye{end}", parts, (at[0], trace(who.skull, *at), at[1])), "head"))
        z = at[1] + brow_z
        line = [(at[0] + dx, trace(who.skull, at[0] + dx, z + dz) - 0.004, z + dz) for dx, dz in ((-0.02, 0), (0, 0.005), (0.02, 0))]
        riders.append((join(f"brow{end}", [tube(line, lambda t: 0.0045, brow, n=5, per_span=2)], line[1]), "head"))
    riders.append((mouth(who, lip, lip_width), "head"))
    occlude(shaded, 0.12, 0.38, 32)

    # Limbs hang straight down.
    sx, sz, elbow, wrist = 0.092 * (0.45 + 0.55 * g), 0.545, 0.115, 0.105
    k = 0.8 + 0.2 * g
    # A little longer than the way to the ground, so that a standing knee is never quite straight.
    hx, knee, ankle = 0.062 * (0.4 + 0.6 * g), 0.121 + rise / 2, 0.139 + rise / 2
    f = foot_size
    ball = Vector((0, -0.082 * f, -0.014))
    for s, end in ((1, "L"), (-1, "R")):
        at = Vector((s * sx, 0, sz))
        arm = [(0.040, 0.016, 0.016, 0), (0.030, 0.031, 0.031, 0), (0.008, 0.042, 0.042, 0), (-0.03, 0.042, 0.043, 0), (-0.065, 0.040, 0.041, 0)]
        arm += [(-elbow + d, 0.040, 0.041 + 0.002 * (d == 0), 0) for d in (0.026, 0.013, 0, -0.013, -0.026)]
        arm += [(-elbow - 0.055, 0.042, 0.043, 0), (-elbow - wrist + 0.012, 0.045, 0.046, 0), (-elbow - wrist - 0.004, 0.030, 0.030, 0)]
        sleeve_ = put(limb([(z, rx * k, ry * k, dy) for z, rx, ry, dy in arm], sleeve), at)
        limbs.append(bind(sleeve_, joint("upperArm" + end, "foreArm" + end, sz - elbow)))
        band = lathe([(0.047 * k, -wrist - 0.012), (0.052 * k, -wrist - 0.008), (0.052 * k, -wrist + 0.012), (0.046 * k, -wrist + 0.016)], cuff, n=10)
        limbs.append(bind(put(band, at - Vector((0, 0, elbow))), "foreArm" + end))
        hand = sculpt(lambda p: smin(ell(p, (0, 0, -0.032), (0.036, 0.034, 0.042)), ell(p, (0, -0.03, -0.018), (0.014, 0.016, 0.018)), 0.012), (-0.06, -0.07, -0.09), (0.06, 0.06, 0.04), 0.0095, 90, paw)
        limbs.append(bind(put(hand, at - Vector((0, 0, elbow + wrist))), "hand" + end))
        for name, z in (("upperArm", 0), ("foreArm", elbow), ("hand", elbow + wrist)):
            bones[name + end] = (at - Vector((0, 0, z)), None)

        at = Vector((s * hx, 0, HIP - 0.02))
        # A haunch that narrows to the knee, a calf behind the shin, a thin ankle.
        leg = [(0.058, 0.026, 0.030, 0.006), (0.044, 0.048, 0.055, 0.008), (0.012, 0.062, 0.073, 0.008), (-0.03, 0.061, 0.071, 0.004), (-0.07, 0.053, 0.059, 0)]
        leg += [(-knee + d, 0.045 - 0.05 * max(0, -d), 0.046 - 0.04 * max(0, -d), -0.003) for d in (0.026, 0.013, 0, -0.013, -0.026)]
        leg += [(-knee - ankle * 0.4, 0.041, 0.045, 0.006), (-knee - ankle * 0.7, 0.036, 0.037, 0.004), (-knee - ankle, 0.034, 0.035, 0), (-knee - ankle - 0.02, 0.020, 0.020, 0)]
        limbs.append(bind(put(limb([(z, rx * k, ry * k, dy) for z, rx, ry, dy in leg], fur), at), joint("thigh" + end, "shin" + end, at.z - knee)))
        foot = sculpt(lambda p: smax(ell(p, (0, -0.042 * f, -0.010), (0.044 * k, 0.093 * f, 0.036)), -0.028 - p[..., 2], 0.008), (-0.07, -0.18, -0.06), (0.07, 0.08, 0.05), 0.011, 130, feet)
        at_ankle = at - Vector((0, 0, knee + ankle))
        put(foot, at_ankle)

        def toes(p, end=end, y=at_ankle.y + ball.y):
            front = ramp((y + 0.018 - p[:, 1]) / 0.036)
            return {"foot" + end: 1 - front, "toe" + end: front}

        limbs.append(bind(foot, toes))
        for name, place in (("thigh", at), ("shin", at - Vector((0, 0, knee))), ("foot", at_ankle)):
            bones[name + end] = (place, None)
        bones["toe" + end] = (at_ankle + ball, "foot" + end)
    skeleton(bones, join("body", shaded + limbs), riders, rise)


# ----------------------------------------------------------------- clothes


def collar(who, color="#ffffff"):
    flap = [(0.004, 0.577), (0.055, 0.612), (0.088, 0.585), (0.052, 0.535)]
    return [sticker(who.cloth, flap, color, thick=0.010), sticker(who.cloth, [(-x, z) for x, z in reversed(flap)], color, thick=0.010)]


def coat(who, color, neck, gap=0.0, buttons=None):
    field = who.jacket(neck, gap)
    parts = [sculpt(field, (-0.27, -0.27, 0.27), (0.27, 0.27, 0.64), 0.0105, 460, color)]
    if buttons:
        for z in np.arange(0.35, neck - 0.01, 0.045):
            parts.append(sticker(who.jacket(9), oval(0.0 if gap == 0 else gap + 0.018, z, 0.0085, 0.0085, 8), buttons, 0.004, thick=0.004, rings=1))
    return parts


def scarf(color, dark):
    ring = [(0.083 * math.cos(a), 0.078 * math.sin(a) - 0.004, 0.592 + 0.008 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 9)[:-1]]
    return [tube(ring, 0.031, color, n=7, per_span=2, closed=True)]


def ear_part(shape, inner, fur, pink, low=(-0.10, -0.12, -0.06), high=(0.10, 0.09, 0.24)):
    return [sculpt(shape, low, high, 0.0125, 150, fur), sticker(shape, inner, pink, 0.003, rings=2)]


def round_ear(r, fur, pink):
    return ear_part(lambda p: smin(ell(p, (0, 0, r * 0.8), (r, r * 0.55, r)), cap(p, (0, 0, -0.02), (0, 0, 0.03), r * 0.6), 0.02), oval(0, r * 0.85, r * 0.62, r * 0.62, 10), fur, pink)


def point_ear(w, h, fur, pink, tip=None):
    def shape(p):
        t = np.clip(p[..., 2] / h, 0, 1)
        return smin(cap(p * [1, 1.7, 1], (0, 0, 0.0), (0, 0, h - 0.012), w, 0.012), cap(p, (0, 0, -0.03), (0, 0, 0.01), w * 0.6), 0.02)
    color = fur if not tip else lambda p: mix(rgb(fur)[None], rgb(tip)[None], (p[:, 2] - h * 0.62) / 0.02)
    return ear_part(shape, [(-w * 0.58, 0.008), (w * 0.58, 0.008), (w * 0.12, h * 0.7), (-w * 0.12, h * 0.7)], color, pink)


def brush(points, radii, color, tip, edge, verts=230):
    """A thick tail through the points; `edge` is where along it (0 to 1) the tip colour begins."""
    points = [np.array(p, float) for p in points]

    def field(p):
        d = np.full(p.shape[:-1], 9.0)
        for a, b, ra, rb in zip(points, points[1:], radii, radii[1:]):
            d = smin(d, cap(p, a, b, ra, rb), 0.03)
        return d

    def paint_tip(p):
        steps = np.concatenate([a + (b - a) * np.linspace(0, 1, 9)[:, None] for a, b in zip(points, points[1:])])
        near = np.linalg.norm(p[:, None] - steps[None], axis=-1).argmin(1) / (len(steps) - 1)
        return mix(rgb(color)[None], rgb(tip)[None], (near - edge) / 0.05)

    low, high = np.min(points, 0) - max(radii) - 0.03, np.max(points, 0) + max(radii) + 0.03
    return [sculpt(field, low, high, 0.016, verts, paint_tip)]


# ----------------------------------------------------------------- animals


def rabbit():
    """You."""
    fur, cream, pink, leather = "#c79a72", "#f7ead4", "#ec9d92", "#8a5636"
    who = Animal()
    torso = collar(who)
    torso.append(sticker(who.cloth, [(-0.021, 0.574), (0.021, 0.574), (0.014, 0.541), (-0.014, 0.541)], "#b93226", thick=0.024))
    tie = [sticker(who.cloth, [(-0.013, 0.543), (0.013, 0.543), (0.022, 0.49), (0.029, 0.43), (0.034, 0.385), (0, 0.345), (-0.034, 0.385), (-0.029, 0.43), (-0.022, 0.49)], "#d8402f", lift=0.006, thick=0.013, rings=4)]
    strap = []
    for i in range(12):
        a = 2 * math.pi * i / 12
        x, height = math.sin(a), 0.465 - 0.115 * math.sin(a)
        out = np.array([[x, -math.cos(a), 0]])
        q = out * 0.3 + [[0, 0, height]]  # from outside: the field is unreliable at its centre
        for _ in range(60):
            q -= out * float(who.cloth(q)[0]) * 0.7
        strap.append(tuple(q[0] + out[0] * 0.006))
    torso.append(tube(strap, 0.0085, leather, n=5, per_span=2, closed=True))
    bag = [slab((0.05, 0.13, 0.10), 0.016, 0.01, leather, at=(0.185, 0.01, 0.29), n=2, steps=1)]
    bag.append(slab((0.056, 0.136, 0.05), 0.016, 0.008, "#a56a43", at=(0.186, 0.01, 0.345), n=2, steps=1))
    bag.append(slab((0.012, 0.024, 0.024), 0.006, 0.003, "#f0c25a", at=(0.216, 0.01, 0.34), n=2, steps=1))
    face = [who.on_face(oval(0, -0.068, 0.088, 0.066, 16), cream, 0.0025, rings=3)]
    face.append(who.on_face([(-0.012, 0.155), (0.012, 0.155), (0.03, 0.03), (0.04, -0.05), (-0.04, -0.05), (-0.03, 0.03)], cream, 0.0035, rings=4))
    face += who.mirrored(oval(0.133, -0.052, 0.026, 0.015, 10), pink)
    face.append(who.on_face([(-0.017, -0.030), (0.017, -0.030), (0.009, -0.046), (0, -0.051), (-0.009, -0.046)], "#d9756d", thick=0.008))
    for x, lean, size in ((-0.03, -0.35, 0.8), (0.0, 0.05, 1.0), (0.028, 0.4, 0.75)):
        face.append(tube([(x, -0.03, HEAD + 0.16), (x + lean * 0.05, -0.045, HEAD + 0.185 + 0.02 * size), (x + lean * 0.12, -0.075, HEAD + 0.19 + 0.045 * size)], lambda t: 0.017 * (1 - t) + 0.002, cream, n=5, per_span=2))

    def ear(p):
        bend = np.stack([p[..., 0], p[..., 1] + np.clip(p[..., 2] - 0.05, 0, 1) ** 2 * 0.35, p[..., 2]], -1)
        return smin(ell(bend, (0, 0, 0.19), (0.054, 0.026, 0.185)), cap(bend, (0, 0, -0.02), (0, 0, 0.07), 0.027, 0.034), 0.03)

    inner = [(0.03 * math.sin(math.pi * t) ** 0.8 * s, 0.05 + 0.265 * t) for s, ts in ((1, np.linspace(0, 1, 8)), (-1, np.linspace(1, 0, 8)[1:-1])) for t in ts]
    build(who, fur, cream, WHITE, "#ffffff", torso, face, ear_part(ear, inner, fur, pink, high=(0.09, 0.09, 0.41)), ([ball((0, 0, 0), (0.062, 0.056, 0.06), cream)], (0, 0.158, 0.335)),
          ear_bend=0.16, rise=0.05, foot_size=1.12, loose=[
              ("tie", "chest", (0, -0.10, 0.545), tie, lambda p: {"chest": 1 - ramp((0.545 - p[:, 2]) / 0.06), "tie": ramp((0.545 - p[:, 2]) / 0.06)}),
              ("bag", "torso", (0.17, 0.01, 0.40), bag, "bag"),
          ])


def fox():
    """Maya, marketing."""
    fur, cream, dark = "#dd7f3e", "#fbf0dc", "#5a3a34"
    who = Animal(skull=(1.0, 0.98, 0.96), cheeks=1.06, muzzle=(0.052, 0.085, 0.040), snout=-0.165)
    face = who.mirrored([(0.012, -0.022), (0.075, -0.035), (0.150, -0.02), (0.165, -0.075), (0.105, -0.135), (0.012, -0.14)], cream, 0.003, rings=3)
    face.append(who.on_face([(-0.013, -0.02), (0.013, -0.02), (0.030, -0.06), (0.030, -0.135), (-0.030, -0.135), (-0.030, -0.06)], cream, 0.0034, rings=3))
    face.append(who.on_face([(-0.017, -0.030), (0.017, -0.030), (0.011, -0.046), (0, -0.050), (-0.011, -0.046)], INK, thick=0.010))
    torso = scarf("#e9ae2c", "#c98c1c")
    torso.append(sticker(who.cloth, [(0.018, 0.580), (0.070, 0.575), (0.082, 0.435), (0.040, 0.425)], "#e9ae2c", thick=0.020, rings=3))
    torso.append(sticker(who.cloth, [(0.041, 0.437), (0.083, 0.447), (0.084, 0.425), (0.040, 0.415)], "#c98c1c", thick=0.022, rings=1))
    tail = brush([(0, 0, 0), (0.02, 0.13, -0.02), (0.07, 0.24, 0.10), (0.11, 0.26, 0.26)], (0.035, 0.075, 0.095, 0.03), fur, cream, 0.72)
    build(who, fur, cream, "#4f6f8f", "#4f6f8f", torso, face, point_ear(0.062, 0.155, fur, "#6b4038", dark), (tail, (0, 0.12, 0.33)), paw=dark, feet=dark, shirt="#4f6f8f", brow="#8a4520", ear_z=0.115, spread=0.098)


def bear():
    """Victor, managing director."""
    fur, light = "#8a5d42", "#d8b48c"
    who = Animal(girth=1.32, skull=(1.06, 1.0, 0.98), cheeks=1.08, muzzle=(0.078, 0.062, 0.055))
    face = [who.on_face(oval(0, -0.062, 0.078, 0.056, 16), light, 0.003, rings=3)]
    face.append(who.on_face(oval(0, -0.030, 0.026, 0.017, 10), INK, thick=0.010))
    torso = collar(who) + coat(who, "#c4472f", 0.455, buttons="#f0c25a")
    torso.append(sticker(who.jacket(9), [(-0.034, 0.572), (0.0, 0.560), (0.034, 0.572), (0.034, 0.538), (0, 0.550), (-0.034, 0.538)], "#3a4a63", 0.006, thick=0.012))
    build(who, fur, light, WHITE, "#ffffff", torso, face, round_ear(0.058, fur, light), ([ball((0, 0, 0), (0.045, 0.04, 0.045), fur)], (0, 0.175, 0.35)), feet="#6f4833", brow="#4a3024", spread=0.125, ear_z=0.105)


def squirrel():
    """Helen, finance."""
    fur, cream = "#b55f38", "#fae6cc"
    who = Animal(girth=0.95, skull=(0.96, 0.98, 0.98), cheeks=1.14, muzzle=(0.058, 0.042, 0.040))
    face = [who.on_face(oval(0, -0.072, 0.074, 0.058, 16), cream, 0.003, rings=3)]
    face += who.mirrored(oval(0.128, -0.055, 0.024, 0.014, 10), "#e58f78")
    face.append(who.on_face([(-0.013, -0.032), (0.013, -0.032), (0.007, -0.045), (0, -0.049), (-0.007, -0.045)], "#6b3328", thick=0.007))
    # Round glasses
    for s in (1, -1):
        rim = [(s * 0.082 + 0.040 * math.cos(a), 0.004 + 0.040 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 11)[:-1]]
        face.append(tube([(x, trace(who.skull, x, HEAD + z) - 0.012, HEAD + z) for x, z in rim], 0.0036, "#3f3a46", n=4, per_span=1, closed=True))
    bridge = [(x, trace(who.skull, x, HEAD + 0.010) - 0.013, HEAD + 0.010) for x in (-0.043, 0, 0.043)]
    face.append(tube(bridge, 0.0034, "#3f3a46", n=4, per_span=2))
    torso = collar(who, "#fdf6e6") + coat(who, "#2f7a5f", 0.44, 0.012, "#f2d9a0")
    tail = brush([(0, 0, 0), (0, 0.13, 0.0), (0, 0.21, 0.16), (0, 0.18, 0.35), (0, 0.25, 0.47), (0, 0.33, 0.45)], (0.035, 0.08, 0.115, 0.125, 0.095, 0.05), fur, "#e2955f", 0.55, 280)
    ear = point_ear(0.042, 0.095, fur, "#e8b49a")
    ear += [spike((dx, 0, 0.082), (dx * 6, 0.1, 1), 0.055, 0.012, "#8d4327") for dx in (-0.012, 0.012)]
    build(who, fur, cream, "#2f7a5f", "#2f7a5f", torso, face, ear, (tail, (0, 0.10, 0.33)), shirt="#fdf6e6", brow="#6b3320", brow_z=0.062, ear_z=0.135, spread=0.085)


def badger():
    """Greta, people and burrows."""
    fur, white, dark = "#7d7a85", "#f6f1e8", "#46404f"
    who = Animal(girth=1.08, skull=(0.97, 1.0, 0.97), cheeks=0.98, muzzle=(0.054, 0.070, 0.042), snout=-0.16, masked=True)
    face = [who.on_face([(-0.026, 0.165), (0.026, 0.165), (0.034, 0.02), (0.052, -0.04), (0.045, -0.115), (-0.045, -0.115), (-0.052, -0.04), (-0.034, 0.02)], white, 0.0028, rings=4)]
    face += who.mirrored([(0.032, 0.160), (0.100, 0.135), (0.122, 0.03), (0.108, -0.05), (0.050, -0.045), (0.038, 0.02)], dark, 0.0032, rings=4)
    face += who.mirrored([(0.112, 0.115), (0.150, 0.085), (0.172, -0.03), (0.130, -0.115), (0.060, -0.115), (0.104, -0.055), (0.126, 0.03)], white, 0.0028, rings=3)
    face += who.mirrored(oval(0.080, 0.004, 0.0215, 0.030, 12), white, 0.0085)
    face.append(who.on_face([(-0.018, -0.028), (0.018, -0.028), (0.011, -0.046), (0, -0.050), (-0.011, -0.046)], INK, thick=0.010))
    torso = collar(who) + coat(who, "#8a5a83", 0.42, 0.0, "#f0c25a")
    for s in (1, -1):  # the name badge
        torso.append(sticker(who.jacket(9), [(s * 0.050, 0.575), (s * 0.062, 0.575), (s * 0.010, 0.445), (0, 0.445)][:: s], "#e9ae2c", 0.004, thick=0.004, rings=3))
    torso.append(sticker(who.jacket(9), [(-0.026, 0.448), (0.026, 0.448), (0.026, 0.385), (-0.026, 0.385)], "#ffffff", 0.008, thick=0.008))
    torso.append(sticker(who.jacket(9), [(-0.017, 0.438), (0.017, 0.438), (0.017, 0.418), (-0.017, 0.418)], "#7fb59a", 0.0175, rings=1))
    tail = brush([(0, 0, 0), (0, 0.08, -0.01), (0, 0.13, 0.03)], (0.035, 0.045, 0.02), fur, white, 0.8, 80)
    build(who, fur, white, "#8a5a83", "#ffffff", torso, face, round_ear(0.040, dark, white), (tail, (0, 0.13, 0.34)), paw=dark, feet=dark, eye=(0.080, 0.004), brow="#ffffff", brow_z=0.058, spread=0.128, ear_z=0.10)


def frog():
    """Otto, who fishes."""
    skin_, light = "#7fa848", "#e6e6a8"
    who = Animal(girth=1.1, skull=(1.05, 1.0, 0.80), cheeks=1.22, muzzle=(0.10, 0.03, 0.04), snout=-0.13, nose_z=-0.040)
    plain = who.skull
    who.skull = lambda p: smin(plain(p), ell(flip(p - np.array([0, 0, HEAD])), (0.085, -0.055, 0.125), (0.062, 0.058, 0.060)), 0.025)
    face = who.mirrored(oval(0.085, 0.132, 0.036, 0.040, 14), "#fdfbe8", 0.003)
    face.append(who.on_face(oval(0, -0.112, 0.125, 0.034, 14), light, 0.003, rings=3))
    face += who.mirrored(oval(0.150, -0.045, 0.026, 0.015, 10), "#e59a72")
    face += who.mirrored(oval(0.014, -0.012, 0.0045, 0.0045, 6), "#4c6a2c", 0.003, rings=1)
    torso = coat(who, "#e8b63a", 0.50, 0.0, "#6b4a34") + scarf("#e8b63a", "#c98c1c")
    build(who, skin_, light, "#e8b63a", "#d49f28", torso, face, shirt="#f3efe0", feet=skin_, eye=(0.085, 0.130), eye_size=1.05, brow="#5d7f33", brow_z=0.052, lip="#4c6a2c", lip_width=2.5)


def hedgehog():
    """Pip, who carries the mail."""
    fur, dark = "#e3bf94", "#6f5144"
    who = Animal(girth=1.12, skull=(0.98, 0.98, 0.96), cheeks=1.05, muzzle=(0.050, 0.080, 0.038), snout=-0.165)
    face = who.mirrored(oval(0.125, -0.050, 0.025, 0.015, 10), "#ec9d92")
    face.append(who.on_face(oval(0, -0.030, 0.019, 0.015, 10), INK, thick=0.012))
    rng = np.random.default_rng(2)
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(190):
        z = 1 - 2 * (i + 0.5) / 190
        r = math.sqrt(1 - z * z)
        d = np.array([r * math.cos(i * golden), r * math.sin(i * golden), z])
        # A hood of spines: all around the back, down to the brow in front
        if d[1] < 0.12 - 0.95 * max(0, d[2] - 0.35) or d[2] < -0.72:
            continue
        q = np.array([[0, 0, HEAD]]) + d * 0.4
        for _ in range(60):
            q -= d * float(who.skull(q)[0]) * 0.7
        lean = d + np.array([0, 0.35, 0.10]) + rng.normal(0, 0.08, 3)
        face.append(spike(q[0] - d * 0.012, lean, 0.075 + 0.02 * rng.random(), 0.024, dark if i % 3 else "#8d6a58"))
    cap_ = [lathe([(0.10, 0), (0.118, 0.012), (0.122, 0.045), (0.09, 0.066), (0.02, 0.072)], "#3f6c94", n=12, flat=False)]
    cap_.append(put(slab((0.15, 0.085, 0.012), 0.04, 0.004, "#2c4d6c", n=3, steps=1), (0, -0.115, -0.002), turned(x=14)))
    cap_.append(put(slab((0.034, 0.008, 0.026), 0.006, 0.002, "#f0c25a", n=2, steps=1), (0, -0.121, 0.016)))
    face += [put(o, (0, -0.028, HEAD + 0.142), turned(x=8)) for o in cap_]
    torso = collar(who, "#dfe8ee") + coat(who, "#3f6c94", 0.46, 0.0, "#f0c25a")
    torso.append(slab((0.15, 0.06, 0.12), 0.02, 0.012, "#a56a43", at=(0, 0.158, 0.36), n=2, steps=1))
    build(who, fur, fur, "#3f6c94", "#2c4d6c", torso, face, round_ear(0.036, fur, "#ec9d92"), feet="#b98f66", brow="#6f5144", spread=0.150, ear_z=0.055)


ANIMALS = {f.__name__: f for f in (rabbit, fox, bear, squirrel, badger, frog, hedgehog)}
