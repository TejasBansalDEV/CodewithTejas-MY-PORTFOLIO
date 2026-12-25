"""
The desk, modelled from nothing.

Run with Blender's Python module (bpy 5.x):

    python studio/desk.py preview   # quick Cycles look at the scene
    python studio/desk.py build     # bake the light and export for the site

Everything on the desk is generated here: no downloaded models or textures.
Units are roughly decimetres. Blender is Z-up; the exporter converts to Y-up.
"""

import math
import os
import random
import sys

import bpy  # must load before bmesh and mathutils
import bmesh
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.environ.get("BAKE_OUT") or os.path.join(HERE, "..", "public", "desk")
random.seed(7)

# Part ids travel with every vertex so one draw call can still move pieces.
PART_STATIC, PART_WOOD, PART_HEAD, PART_BULB, PART_KEY0 = 0, 1, 2, 3, 10


def srgb(hex_):
    h = hex_.lstrip("#")
    c = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


INK = "#2440C8"
AMBER = "#F3B13C"
CORAL = "#E4573D"
SHELL = "#EFE4CF"
SHELL_DARK = "#CFC0A5"
GRAPHITE = "#23262F"

materials = {}


def mat(hex_, gloss=0.25):
    """A material that remembers its flat colour and gloss for export."""
    key = (hex_, gloss)
    if key not in materials:
        m = bpy.data.materials.new(f"{hex_}-{gloss}")
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = (*srgb(hex_), 1)
        b.inputs["Roughness"].default_value = 1 - gloss * 0.7
        b.inputs["Specular IOR Level"].default_value = 0.3
        m["rgb"], m["gloss"] = srgb(hex_), gloss
        materials[key] = m
    return materials[key]


def finish(bm, name, material, part=PART_STATIC, smooth=True):
    me = bpy.data.meshes.new(name)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(material)
    if smooth:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    ob["part"] = part
    return ob


def place(ob, loc=(0, 0, 0), rot=(0, 0, 0)):
    ob.data.transform(Matrix.Translation(loc) @ Matrix.Rotation(rot[2], 4, "Z")
                      @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X"))
    return ob


def box(name, size, material, bevel=0.06, seg=3, part=PART_STATIC):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if bevel:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=seg, profile=0.5, affect="EDGES")
    ob = finish(bm, name, material, part)
    # Harden the flats so big faces stay flat and only the bevels roll.
    mod = ob.modifiers.new("wn", "WEIGHTED_NORMAL")
    mod.keep_sharp = True
    apply_mods(ob)
    return ob


def apply_mods(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    ob.modifiers.clear()
    ob.data = me


def lathe(name, profile, material, seg=40, part=PART_STATIC):
    """Spin a list of (radius, height) points around Z."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r < 1e-4:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), z))
                          for a in (2 * math.pi * i / seg for i in range(seg))])
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                bm.faces.new((a[0], b[i], b[j]))
            elif len(b) == 1:
                bm.faces.new((a[i], a[j], b[0]))
            else:
                bm.faces.new((a[i], a[j], b[j], b[i]))
    return finish(bm, name, material, part)


def rounded_profile(points, r=0.05, n=4):
    """Round the inner corners of a lathe profile."""
    out = [points[0]]
    for p, c, q in zip(points, points[1:], points[2:]):
        c, a, b = Vector(c), Vector(p), Vector(q)
        d1, d2 = (a - c), (b - c)
        k = min(r, d1.length * 0.45, d2.length * 0.45)
        s, e = c + d1.normalized() * k, c + d2.normalized() * k
        for i in range(n + 1):
            t = i / n
            v = s.lerp(c, t).lerp(c.lerp(e, t), t)
            out.append((v.x, v.y))
    out.append(points[-1])
    return out


def rrect(w, h, r, n=8):
    pts = []
    for cx, cy, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90),
                       (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def loft(name, loops, material, cap_start=False, cap_end=True, part=PART_STATIC):
    """Skin rounded rectangles that run along Y. Each loop: (w, h, r, y, z_centre)."""
    bm = bmesh.new()
    rings = [[bm.verts.new((x, y, z + zc)) for x, z in rrect(w, h, r)] for w, h, r, y, zc in loops]
    n = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if cap_start:
        bm.faces.new(rings[0])
    if cap_end:
        bm.faces.new(rings[-1])
    ob = finish(bm, name, material, part)
    ob.data.set_sharp_from_angle(angle=math.radians(50))
    return ob


def tube(name, pts, radius, material, seg=12, part=PART_STATIC, cap=True):
    bm = bmesh.new()
    pts = [Vector(p) for p in pts]
    rings, up = [], Vector((0.13, 0.21, 0.97))
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        x = t.cross(up).normalized()
        y = x.cross(t)
        r = radius(i / (len(pts) - 1)) if callable(radius) else radius
        rings.append([bm.verts.new(p + (x * math.cos(a) + y * math.sin(a)) * r)
                      for a in (2 * math.pi * k / seg for k in range(seg))])
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if cap:
        bm.faces.new(rings[0])
        bm.faces.new(rings[-1])
    ob = finish(bm, name, material, part)
    ob.data.set_sharp_from_angle(angle=math.radians(50))
    return ob


def bezier(p0, p1, p2, p3, n=16):
    P = [Vector(p) for p in (p0, p1, p2, p3)]
    return [P[0] * (1 - t) ** 3 + P[1] * 3 * t * (1 - t) ** 2 + P[2] * 3 * t * t * (1 - t) + P[3] * t ** 3
            for t in (i / (n - 1) for i in range(n))]


# ---------------------------------------------------------------- the objects

surfaces = {}   # flat sheets that get live textures on the site: screen, pages


def sheet(name, corners_fn, nx, ny, material):
    """A grid with its own 0-1 UVs, for live textures."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("own")
    g = [[bm.verts.new(corners_fn(i / nx, j / ny)) for i in range(nx + 1)] for j in range(ny + 1)]
    for j in range(ny):
        for i in range(nx):
            f = bm.faces.new((g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]))
            for l, (u, v) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                l[uv].uv = (u / nx, v / ny)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    me.materials.append(material)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    ob["part"] = PART_STATIC
    surfaces[name] = ob
    return ob


def desk():
    wood = mat("#D8B583", 0.35)
    box("top", (19, 8.4, 0.5), wood, 0.12, 4, PART_WOOD)
    place(bpy.data.objects["top"], (0, 0.2, -0.25))
    for x in (-8.3, 8.3):
        for y in (-3.2, 3.6):
            place(lathe("leg", rounded_profile([(0, 0), (0.17, 0), (0.3, 6.6), (0, 6.6)], 0.05), mat("#C9A26C", 0.3), 20),
                  (x, y, -7.0))
    place(box("apron", (16.2, 0.25, 0.9), mat("#C9A26C", 0.3), 0.05), (0, -3.2, -0.95))


def computer():
    shell, dark = mat(SHELL, 0.4), mat(GRAPHITE, 0.6)
    zc = 3.55
    # Front lip, sides and tapered back in one skin.
    loft("case", [
        (5.02, 3.72, .34, .34, zc + .3), (5.16, 3.86, .38, .05, zc + .3), (5.24, 3.94, .4, .0, zc + .3),
        (6.02, 4.92, .5, .0, zc), (6.2, 5.1, .58, .06, zc), (6.3, 5.2, .62, .2, zc), (6.3, 5.2, .62, 1.5, zc),
        (6.24, 5.14, .62, 1.56, zc), (6.1, 5.0, .6, 1.6, zc), (5.5, 4.4, .6, 3.0, zc - .1), (5.2, 4.1, .6, 3.2, zc - .1),
        (4.7, 3.6, .5, 3.28, zc - .1)], shell)
    loft("mask", [(5.03, 3.73, .34, .335, zc + .3), (4.84, 3.54, .3, .33, zc + .3)], dark, cap_end=False)

    def crt(u, v):
        x, z = (u - .5) * 4.9, (v - .5) * 3.6
        return (x, .33 - .16 * (1 - (2 * u - 1) ** 2) * (1 - (2 * v - 1) ** 2), z + zc + .3)
    sheet("screen", crt, 24, 18, mat("#0B0D14", 0.9))
    # Chin: a cartridge slot, a dial and a power light.
    place(box("slot", (1.9, .1, .16), dark, .04), (.95, -.01, zc - 2.13))
    place(box("slotlip", (2.1, .07, .3), mat(SHELL_DARK, .3), .05), (.95, .0, zc - 2.13))
    place(lathe("dial", rounded_profile([(0, .16), (.19, .16), (.21, 0), (0, 0)], .04), mat(INK, .6), 28),
          (2.45, 0, zc - 2.13), (math.pi / 2, 0, 0))
    for i in range(3):
        place(box("badge", (.16, .05, .34), mat((INK, AMBER, CORAL)[i], .5), .02), (-2.5 + i * .2, 0, zc - 2.13))
    # Foot
    place(box("neck", (2.6, 1.9, .5), mat(SHELL_DARK, .3), .1), (0, 1.5, .78))
    place(box("foot", (4.2, 2.8, .34), shell, .14, 4), (0, 1.5, .37 - .2 + .17))
    for i in range(6):
        place(box("vent", (.1, .9, .04), mat(SHELL_DARK, .2), .015), (-1.0 + i * .4, 2.3, zc + 2.32), (math.radians(-20), 0, 0))
    for o in [o for o in bpy.context.collection.objects if o.name.split(".")[0] in
              ("case", "mask", "screen", "slot", "slotlip", "dial", "badge", "neck", "foot", "vent")]:
        place(o, (0, .7, 0))


def keyboard():
    place(box("kbase", (5.9, 2.3, .26), mat(SHELL, .4), .1, 4), (0, -2.15, .16), (math.radians(3), 0, 0))
    place(box("kwell", (5.5, 1.95, .05), mat(SHELL_DARK, .2), .02), (0, -2.15, .285), (math.radians(3), 0, 0))
    rows = [[1] * 12 + [1.6], [1.5] + [1] * 11 + [1.1], [1.8] + [1] * 10 + [1.8], [2.3] + [1] * 9 + [2.3], [1.4, 1.2, 1.2, 5.6, 1.2, 1.2, 1.8]]
    k = 0
    for r, row in enumerate(rows):
        unit = 5.36 / sum(row)
        x = -2.68
        for i, w in enumerate(row):
            ww = w * unit
            col = "#F8F1E2"
            if r == 2 and i == len(row) - 1:
                col = INK
            elif r == 0 and i == 0:
                col = CORAL
            elif (r == 4 and i != 3) or (w > 1.05):
                col = "#D9CBB0"
            bm = bmesh.new()
            bmesh.ops.create_cube(bm, size=1)
            for v in bm.verts:      # keycaps narrow towards the top
                t = .5 + v.co.z
                v.co.x *= (ww - .05) - .1 * t
                v.co.y *= .33 - .08 * t
                v.co.z = t * .2
            bmesh.ops.bevel(bm, geom=list(bm.edges), offset=.03, segments=2, profile=.5, affect="EDGES")
            key = finish(bm, "key", mat(col, .35), PART_KEY0 + k)
            place(key, (x + ww / 2, -1.42 - r * .365, .31 + (.045 * (2 - r)) * .42))
            k += 1
            x += ww
    return k


def mouse():
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=1)
    for v in bm.verts:
        z = max(v.co.z, 0)
        v.co = Vector((v.co.x * .42, v.co.y * .66, (z ** .8) * .34 * (1 - .18 * v.co.y)))
    place(finish(bm, "mouse", mat(SHELL, .5)), (3.52, -2.1, .02), (0, 0, math.radians(-6)))
    place(box("mwheel", (.09, .22, .1), mat(INK, .5), .03), (3.55, -1.78, .245), (math.radians(-16), 0, math.radians(-6)))


LAMP_BASE = Vector((-6.1, 2.2, 0))
LAMP_ELBOW = Vector((-7.0, 2.35, 3.5))
LAMP_NECK = Vector((-4.75, 1.35, 5.75))
LAMP_AIM = Vector((-1.7, -1.7, 0.0))


def lamp():
    blue, metal = mat(INK, .75), mat("#C9CCD2", .8)
    place(lathe("lbase", rounded_profile([(0, .34), (.5, .34), (1.05, .2), (1.12, 0), (0, 0)], .09, 5), blue, 48), LAMP_BASE)
    b = LAMP_BASE + Vector((0, 0, .3))
    tube("larm", [b, b.lerp(LAMP_ELBOW, .5), LAMP_ELBOW], .085, metal)
    off = Vector((.0, .2, .0))
    tube("larm", [LAMP_ELBOW + off * .2, LAMP_ELBOW.lerp(LAMP_NECK, .5) + off * .2, LAMP_NECK + off * .2], .085, metal)
    for p, r in ((b, .2), (LAMP_ELBOW, .22), (LAMP_NECK, .2)):
        j = lathe("ljoint", rounded_profile([(0, .2), (r, .2), (r, -.2), (0, -.2)], .05), blue, 24)
        place(j, p, (math.pi / 2, 0, 0))
    tube("lcord", bezier(LAMP_BASE + Vector((-.9, .3, .08)), (-8.2, 3.2, .06), (-8.8, 2.6, .06), (-9.35, 4.1, .06), 20), .05, mat(GRAPHITE, .4), 8)
    axis = (LAMP_AIM - LAMP_NECK).normalized()
    q = axis.to_track_quat("Z", "Y").to_matrix().to_4x4()
    head = Matrix.Translation(LAMP_NECK) @ q
    shade = lathe("lshade", rounded_profile([(0, -.35), (.3, -.35), (.38, .1), (1.28, 1.28), (1.3, 1.42), (1.22, 1.42), (1.2, 1.3), (.3, .2), (0, .16)], .07, 4), blue, 56)
    inner = lathe("lglow", rounded_profile([(1.205, 1.33), (.31, .22), (0, .18)], .05, 3), mat("#FFF3DA", .3), 56, PART_BULB)
    bulb = lathe("lbulb", [(0, .82), (.12, .8), (.22, .72), (.27, .58), (.22, .42), (.12, .32), (.1, .2), (0, .2)], mat("#FFF6E2", .8), 28, PART_BULB)
    for o in (shade, inner, bulb):
        o.data.transform(head)
    bulb.visible_shadow = False     # the light sits inside it
    return head


def mug():
    c = mat(CORAL, .7)
    at = (-3.95, .1, 0)
    place(lathe("mug", rounded_profile([(0, .02), (.46, .02), (.54, .14), (.56, 1.12), (.5, 1.12), (.48, .3), (0, .24)], .05, 4), c, 48), at)
    place(lathe("coffee", [(0, .93), (.497, .93)], mat("#3A2114", .9), 40), at)
    place(tube("mughandle", bezier((-.5, 0, .92), (-1.08, 0, 1.0), (-1.08, 0, .24), (-.5, 0, .3), 18), .085, c), at, (0, 0, math.radians(25)))


NOTE_AT, NOTE_ROT = Vector((6.35, -1.55, 0)), math.radians(-9)


def notebook():
    w, h = 2.15, 2.95
    m = Matrix.Translation(NOTE_AT) @ Matrix.Rotation(NOTE_ROT, 4, "Z")
    cover = box("ncover", (w * 2 + .16, h + .14, .07), mat(INK, .4), .03)
    cover.data.transform(m @ Matrix.Translation((0, 0, .045)))

    def curve(t):           # page height from the spine outwards
        return .1 + .17 * math.sin(math.pi * min(1, t * 1.15) ** .55) * (1 - t * .55)
    for side in (-1, 1):
        def page(u, v, side=side):
            t = u if side > 0 else 1 - u
            x = side * t * w
            return m @ Vector((x, (v - .5) * h, curve(t)))
        sheet("page_right" if side > 0 else "page_left", page, 18, 2, mat("#FBF5E6", .1))
        bm = bmesh.new()    # the paper block under the top page
        for v in (0, 1):
            pts = [m @ Vector((side * t * w, (v - .5) * h, z)) for t, z in
                   [(i / 14, curve(i / 14) - .004) for i in range(15)] + [(1, .07), (0, .07)]]
            bm.faces.new([bm.verts.new(p) for p in pts])
        n = 17
        bm.verts.ensure_lookup_table()
        for i in range(n):
            j = (i + 1) % n
            if i < 14:
                continue
            bm.faces.new((bm.verts[i], bm.verts[j], bm.verts[n + j], bm.verts[n + i]))
        finish(bm, "npaper", mat("#E9DFC8", .1), smooth=False)
    # A blue ballpoint, resting beside it.
    pen = [lathe("pen", rounded_profile([(0, 0), (.02, 0), (.075, .28), (.085, .5), (.085, 1.9), (0, 1.9)], .02), mat("#F6F0E2", .7), 20),
           lathe("pencap", rounded_profile([(0, 1.35), (.105, 1.35), (.105, 2.35), (.06, 2.44), (0, 2.44)], .03), mat(INK, .7), 20)]
    clip = box("penclip", (.05, .05, .8), mat(INK, .7), .02)
    clip.data.transform(Matrix.Translation((0, .13, 1.95)))
    for o in pen + [clip]:
        o.data.transform(Matrix.Translation((8.98, -2.75, .11)) @ Matrix.Rotation(math.radians(3), 4, "Z") @ Matrix.Rotation(math.radians(-90), 4, "X"))


ENV_AT, ENV_ROT = Vector((-6.35, -1.75, 0)), math.radians(13)


def envelope():
    m = Matrix.Translation(ENV_AT) @ Matrix.Rotation(ENV_ROT, 4, "Z")
    w, h = 3.1, 2.05
    parts = [box("env", (w, h, .09), mat("#FBF5E8", .15), .035)]
    parts[0].data.transform(Matrix.Translation((0, 0, .06)))
    # Airmail stripes along the long edges.
    n = 13
    for i in range(n):
        for y in (-h / 2 + .09, h / 2 - .09):
            bm = bmesh.new()
            x0, s = -w / 2 + .12 + i * (w - .2) / n, .055
            bm.faces.new([bm.verts.new((x0 + dx, y + dy, .113)) for dx, dy in ((0, -s), (.13, -s), (.18, s), (.05, s))])
            parts.append(finish(bm, "envstripe", mat((INK, CORAL)[i % 2], .15), smooth=False))
    # Flap: a thin raised triangle, plus a wax seal.
    bm = bmesh.new()
    top = [bm.verts.new(p) for p in ((-w / 2 + .05, h / 2 - .2, .11), (w / 2 - .05, h / 2 - .2, .11), (.09, -.2, .135), (-.09, -.2, .135))]
    bot = [bm.verts.new((v.co.x, v.co.y, .1)) for v in top]
    bm.faces.new(top)
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((top[i], bot[i], bot[j], top[j]))
    parts.append(finish(bm, "envflap", mat("#F1E8D5", .15), smooth=False))
    seal = lathe("envseal", rounded_profile([(0, .1), (.2, .1), (.24, 0), (0, 0)], .03), mat(CORAL, .6), 24)
    seal.data.transform(Matrix.Translation((0, -.12, .13)))
    parts.append(seal)
    for p in parts:
        p.data.transform(m)


ROBOT_AT = Vector((1.75, 1.55, 6.15))


def robot():
    """A small desk robot that sits on the computer. Its head follows the pointer."""
    body, dark, metal = mat(AMBER, .55), mat("#191C25", .9), mat("#C9CCD2", .7)
    parts = [place(box("rbody", (.92, .7, .78), body, .17, 5), (0, 0, .42)),
             place(box("rchest", (.42, .06, .26), mat("#F7EBD0", .3), .025), (0, -.35, .44))]
    for i, c in enumerate((INK, CORAL)):
        parts.append(place(lathe("rbtn", rounded_profile([(0, .05), (.05, .05), (.055, 0), (0, 0)], .015), mat(c, .5), 16), (-.09 + i * .18, -.38, .44), (math.pi / 2, 0, 0)))
    for s in (-1, 1):
        parts.append(tube("rarm", bezier((s * .44, 0, .62), (s * .74, -.05, .56), (s * .7, -.2, .2), (s * .56, -.34, .06), 14), .085, metal))
        parts.append(place(box("rhand", (.2, .24, .16), body, .06), (s * .56, -.36, .08)))
        parts.append(tube("rleg", bezier((s * .24, -.25, .14), (s * .25, -.9, .18), (s * .25, -1.04, .1), (s * .25, -1.04, -.34), 14), .1, metal))
        parts.append(place(box("rfoot", (.28, .4, .18), body, .07), (s * .25, -1.12, -.42)))
    parts.append(place(lathe("rneck", [(0, .14), (.16, .14), (.16, 0), (0, 0)], metal, 20), (0, 0, .78)))
    parts += [loft("rhead", [(.94, .54, .2, -.44, 1.34), (.98, .58, .2, -.47, 1.34), (1.24, .84, .27, -.47, 1.34), (1.32, .92, .3, -.42, 1.34),
                             (1.36, .96, .32, -.32, 1.34), (1.36, .96, .32, .28, 1.34), (1.3, .9, .3, .38, 1.34), (1.16, .76, .26, .43, 1.34)], body, part=PART_HEAD),
              loft("rface", [(.95, .55, .2, -.445, 1.34), (.7, .34, .12, -.45, 1.34)], dark, part=PART_HEAD),
              place(tube("rant", [(0, 0, 1.8), (0, 0, 1.95), (.02, 0, 2.12)], .03, metal, 8, PART_HEAD), (0, 0, 0)),
              place(lathe("rball", [(0, .1), (.07, .07), (.1, 0), (.07, -.07), (0, -.1)], mat(CORAL, .7), 20, PART_HEAD), (.02, 0, 2.2))]
    for s in (-1, 1):
        parts.append(place(lathe("rear", rounded_profile([(0, .1), (.17, .1), (.2, 0), (0, 0)], .03), mat(INK, .6), 24, PART_HEAD), (s * .67, 0, 1.34), (0, s * math.pi / 2, 0)))
    for p in parts:
        p.data.transform(Matrix.Translation(ROBOT_AT) @ Matrix.Rotation(math.radians(-8), 4, "Z"))


PLANT_AT = Vector((-8.0, 2.0, 0))


def plant():
    place(lathe("pot", rounded_profile([(0, 0), (.52, 0), (.7, .95), (.78, .97), (.78, 1.2), (.66, 1.2), (.62, 1.02), (0, 1.0)], .04), mat("#C96F4A", .2), 40), PLANT_AT)
    place(lathe("soil", [(0, 1.06), (.64, 1.03)], mat("#3B2A20", 0), 24), PLANT_AT)
    greens = ("#4F7F4A", "#5F9154", "#416E44")
    for i in range(17):
        a, lift = i * 2.399, 1 - i / 17
        reach, top = .55 + .75 * lift + random.random() * .2, 1.6 + 1.5 * (1 - lift) + random.random() * .35
        d = Vector((math.cos(a), math.sin(a), 0))
        path = bezier(d * .1 + Vector((0, 0, 1)), d * .2 + Vector((0, 0, top)), d * reach * .8 + Vector((0, 0, top + .25)), d * (reach + .25) + Vector((0, 0, top - .25)), 14)
        bm = bmesh.new()
        prev, wide = None, d.cross(Vector((0, 0, 1)))
        for j, p in enumerate(path):
            t = j / 13
            hw = .035 if t < .4 else .035 + .27 * math.sin(math.pi * ((t - .4) / .6) ** .8)
            fold = Vector((0, 0, hw * .35))
            row = [bm.verts.new(p - wide * hw + fold), bm.verts.new(p), bm.verts.new(p + wide * hw + fold)]
            if prev:
                bm.faces.new((prev[0], prev[1], row[1], row[0]))
                bm.faces.new((prev[1], prev[2], row[2], row[1]))
            prev = row
        ob = finish(bm, "leaf", mat(greens[i % 3], .45))
        mod = ob.modifiers.new("t", "SOLIDIFY")
        mod.thickness = .02
        apply_mods(ob)
        place(ob, PLANT_AT)


BOOK_AT, BOOK_W = Vector((6.6, 2.55, 0)), 3.6


def bookend():
    """Books are built live from GitHub data; here we only place the bookends."""
    for s in (-1, 1):
        x = BOOK_AT.x + s * (BOOK_W / 2 + .06)
        place(box("bookend", (.09, 1.5, 1.7), mat(GRAPHITE, .5), .04), (x, BOOK_AT.y, .86))
        place(box("bookend", (.8, 1.5, .06), mat(GRAPHITE, .5), .02), (x + s * .35, BOOK_AT.y, .035))
    stand_in = box("BOOKS", (BOOK_W, 1.75, 2.35), mat("#8E8371", .1), .03)
    place(stand_in, (BOOK_AT.x, BOOK_AT.y, 1.19))
    stand_in["hidden"] = 1


# -------------------------------------------------------------- light and bake

lights = {}


def add_light(group, kind, loc, aim, energy, color=(1, 1, 1), **kw):
    d = bpy.data.lights.new(group, kind)
    d.energy, d.color = energy, color
    for k, v in kw.items():
        setattr(d, k, v)
    o = bpy.data.objects.new(group, d)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    lights.setdefault(group, []).append(o)
    return o


def lighting(head):
    # Late sun through a four-pane window that is never seen, only felt.
    sun_dir = Vector((-11.5, -9.5, 9.2))
    add_light("day", "SUN", sun_dir, (0, 0, 1.4), 3.9, (1, .84, .62), angle=math.radians(1.6))
    add_light("day", "AREA", (-10, -12, 11), (0, 0, 1), 1500, (.93, .96, 1), size=10)
    add_light("day", "AREA", (12, -9, 9), (0, 0, 1), 420, (1, .95, .88), size=9)
    # Night: the bulb, and separately a cool room with the screen on.
    p = head @ Vector((0, 0, .6))
    add_light("lamp", "SPOT", p, head @ Vector((0, 0, 3)), 2600, (1, .74, .43), spot_size=math.radians(128), spot_blend=.45, shadow_soft_size=.22)
    add_light("lamp", "POINT", p, (0, 0, 0), 60, (1, .74, .43), shadow_soft_size=.25)
    add_light("night", "AREA", (9, -11, 12), (0, 0, 0), 330, (.44, .56, 1), size=10)
    s = add_light("night", "AREA", (0, .85, 3.85), (0, -4, 2.6), 105, (.62, .75, 1), size=4.6)
    s.data.shape, s.data.size_y = "RECTANGLE", 3.3

    # The window frame that shapes the sun.
    c = Vector((0, 0, 1.4)) + sun_dir.normalized() * 22
    basis = sun_dir.normalized().to_track_quat("Z", "Y").to_matrix().to_4x4()
    bars = [((0, 0), (.42, 40)), ((0, .9), (40, .42)), ((-14.4, 0), (20, 60)), ((14.4, 0), (20, 60)), ((0, 13.6), (60, 18)), ((0, -13.6), (60, 18))]
    for (x, y), (w, h) in bars:
        o = box("gobo", (w, h, .1), mat("#000000", 0), 0)
        o.data.transform(Matrix.Translation(c) @ basis @ Matrix.Translation((x, y, 0)))
        o["hidden"] = 1
        o["gobo"] = 1
        o.visible_camera = False


def wall():
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(p) for p in ((-17, 4.55, -8), (17, 4.55, -8), (17, 4.55, 13), (-17, 4.55, 13))])
    uv = bm.loops.layers.uv.new("own")
    for l, c in zip(bm.faces[:][0].loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        l[uv].uv = c
    o = finish(bm, "WALL", mat("#F3E9D4", 0), smooth=False)
    o["wall"] = 1
    return o


def use(group, world):
    for g, obs in lights.items():
        for o in obs:
            o.hide_render = g != group
    for o in bpy.data.objects:
        if o.get("gobo"):
            o.hide_render = group != "day"
    w = bpy.context.scene.world or bpy.data.worlds.new("w")
    bpy.context.scene.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (*world, 1)


WORLDS = {"day": (.46, .44, .42), "lamp": (0, 0, 0), "night": (.030, .040, .075)}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.use_denoising = True
    s.cycles.denoiser = "OPENIMAGEDENOISE"
    s.cycles.max_bounces = 5
    s.view_settings.view_transform = "Standard"
    return s


def build_scene():
    s = reset()
    desk()
    computer()
    keys = keyboard()
    mouse()
    head = lamp()
    mug()
    notebook()
    envelope()
    robot()
    plant()
    bookend()
    lighting(head)
    wall()
    return s, head, keys


def camera(s, loc, aim, fov=26):
    d = bpy.data.cameras.new("c")
    d.angle = math.radians(fov)
    o = bpy.data.objects.new("c", d)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    s.camera = o


def preview():
    s, _, _ = build_scene()
    out = sys.argv[2]
    s.cycles.samples = 16
    s.render.resolution_x, s.render.resolution_y = 960, 540
    pick = sys.argv[3].split(",") if len(sys.argv) > 3 else ["day-hero", "lamp-hero", "day-right", "day-left"]
    shots = {"hero": ((0, -31, 9), (0, 0, 3.6), 38), "right": ((9, -13, 8), (5.6, 0, 1.6), 38), "left": ((-10, -13, 8), (-5, 0, 2.2), 38)}
    for group in ("day", "lamp"):
        use(group, WORLDS[group] if group == "day" else WORLDS["night"])
        for n, (loc, aim, fov) in shots.items():
            if f"{group}-{n}" not in pick:
                continue
            camera(s, loc, aim, fov)
            s.render.filepath = os.path.join(out, f"{group}-{n}.png")
            bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    if sys.argv[1] == "preview":
        preview()
    else:
        import bake
        bake.build(sys.modules["__main__"])
