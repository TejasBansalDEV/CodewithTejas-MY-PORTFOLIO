"""
Bake the lighting of studio/desk.py and export it for the browser.

Three separate light maps come out (day, lamp, night), so the site can mix
them live: the sun can set and the lamp can click on without any real-time
shadows. Geometry goes to a small gzip-packed binary the site reads directly.
"""

import gzip
import json
import math
import os
import time

import bpy
import cv2
import numpy as np
from mathutils import Matrix, Vector

SIZE = int(os.environ.get("BAKE_SIZE", 2048))
SAMPLES = int(os.environ.get("BAKE_SAMPLES", 96))
CACHE = os.environ.get("BAKE_CACHE", "/tmp")
REUSE = os.environ.get("BAKE_REUSE") == "1"     # keep the big light maps, redo the rest
PART_PAGE_L, PART_PAGE_R = 4, 5


def join(objects, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    objects[0].name = name
    return objects[0]


def tag(ob):
    """Write colour, gloss and part id onto the mesh before materials are merged."""
    me = ob.data
    m = me.materials[0]
    n = len(me.polygons)
    for key, vals in (("cr", m["rgb"][0]), ("cg", m["rgb"][1]), ("cb", m["rgb"][2]), ("gl", m["gloss"]), ("part", float(ob["part"]))):
        a = me.attributes.new(key, "FLOAT", "FACE")
        a.data.foreach_set("value", [vals] * n)
    if "own" not in me.uv_layers:
        me.uv_layers.new(name="own")


def target_image(ob, name, w, h):
    img = bpy.data.images.new(name, w, h, float_buffer=True, is_data=True)
    for m in ob.data.materials:
        nt = m.node_tree
        node = nt.nodes.get("bake") or nt.nodes.new("ShaderNodeTexImage")
        node.name, node.image = "bake", img
        nt.nodes.active = node
    return img


def bake(ob, name, w, h, margin):
    img = target_image(ob, name, w, h)
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, margin=margin, use_clear=True)
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    return px.reshape(h, w, 4)[::-1, :, :3].copy()


def denoise(px):
    """Clears the grain a path tracer leaves, with a filter trained on light maps."""
    import pyoidn
    px = np.ascontiguousarray(np.nan_to_num(np.clip(px, 0, 40)).astype(np.float32))
    return np.clip(np.asarray(pyoidn.denoise(px, filter_type="RTLightmap")), 0, None)


def encode(px, cap=9e9):
    """Square-root encoding into 8 bits; returns the bytes and the range to undo it.
    The cap keeps the blazing inside of the lampshade from eating the precision."""
    top = min(float(np.percentile(px, 99.95)), cap)
    v = np.sqrt(np.clip(px / top, 0, 1))
    v = v + (np.random.default_rng(3).random(v.shape) - .5) / 255
    return (np.clip(v, 0, 1) * 255 + .5).astype(np.uint8), round(top, 4)


def save(path, rgb, quality):
    cv2.imwrite(path, rgb[..., ::-1], [cv2.IMWRITE_WEBP_QUALITY, quality])
    print(f"  {os.path.basename(path)} {os.path.getsize(path) // 1024} KB", flush=True)


def prune(ob):
    """Drop faces nobody can ever see: undersides and things pressed on the desk."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    dead = [f for f in bm.faces if f.normal.z < -.92 and f.calc_center_median().z < .12]
    bmesh.ops.delete(bm, geom=dead, context="FACES")
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()


def unwrap(ob, big, small):
    me = ob.data
    lm = me.uv_layers.new(name="light")
    me.uv_layers.active = lm
    lm.active_render = True
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    # Give more pixels to what the camera gets close to, fewer to the legs.
    lm = me.uv_layers["light"]
    uv = np.empty(len(me.loops) * 2, np.float32)
    lm.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    start = np.empty(len(me.polygons), np.int32)
    me.polygons.foreach_get("loop_start", start)
    part = np.empty(len(me.polygons), np.float32)
    me.attributes["part"].data.foreach_get("value", part)
    centre = np.empty(len(me.polygons) * 3, np.float32)
    me.polygons.foreach_get("center", centre)
    centre = centre.reshape(-1, 3)
    scale = np.full(len(part), 1.25, np.float32)
    scale[(centre[:, 2] < -.05)] = .3
    scale[part == 1] = .92
    scale[(part == 2) | (centre[:, 2] > 6.0)] = 1.5
    scale[part >= 10] = 1.0
    loops = np.repeat(scale, 3)
    order = (start[:, None] + np.arange(3)).ravel()
    uv[order] *= loops[:, None]
    lm.data.foreach_set("uv", uv.ravel())
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(margin=2.5 / SIZE, margin_method="FRACTION", rotate=True, shape_method="AABB")
    bpy.ops.object.mode_set(mode="OBJECT")


def geometry(ob, keep):
    """Collect unique (position, normal, uv, colour, part) corners for some faces."""
    me = ob.data
    nl, nf = len(me.loops), len(me.polygons)
    get = lambda coll, prop, n, t=np.float32: (lambda a: (coll.foreach_get(prop, a), a)[1])(np.empty(n, t))
    vi = get(me.loops, "vertex_index", nl, np.int32)
    co = get(me.vertices, "co", len(me.vertices) * 3).reshape(-1, 3)[vi]
    no = get(me.corner_normals, "vector", nl * 3).reshape(-1, 3)
    light = get(me.uv_layers["light"].data, "uv", nl * 2).reshape(-1, 2)
    own = get(me.uv_layers["own"].data, "uv", nl * 2).reshape(-1, 2)
    face = {k: np.repeat(get(me.attributes[k].data, "value", nf), 3) for k in ("cr", "cg", "cb", "gl", "part")}
    mask = keep(face["part"])
    # Blender Z-up to WebGL Y-up.
    pos = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1)[mask]
    nor = np.stack([no[:, 0], no[:, 2], -no[:, 1]], 1)[mask]
    lo, hi = pos.min(0), pos.max(0)
    P = np.round((pos - lo) / (hi - lo) * 65535).astype(np.uint16)
    W = face["part"][mask].astype(np.uint16)[:, None]
    N = np.round(nor * 127).astype(np.int8)
    srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.clip(c, 0, 1) ** (1 / 2.4) - .055)
    G = np.round(face["gl"][mask] * 127).astype(np.int8)[:, None]
    C = np.round(np.stack([srgb(face[k][mask]) for k in ("cr", "cg", "cb")] + [np.ones(mask.sum())], 1) * 255).astype(np.uint8)
    L = np.round(np.clip(np.stack([light[:, 0], light[:, 1]], 1)[mask], 0, 1) * 65535).astype(np.uint16)
    O = np.round(np.clip(own[mask], 0, 1) * 65535).astype(np.uint16)
    rec = np.hstack([np.hstack([P, W]).view(np.uint8).reshape(-1, 8), np.hstack([N, G]).view(np.uint8).reshape(-1, 4),
                     C, L.view(np.uint8).reshape(-1, 4), O.view(np.uint8).reshape(-1, 4)])
    uniq, inv = np.unique(np.ascontiguousarray(rec).view([("", np.uint8, rec.shape[1])]).ravel(), return_inverse=True)
    verts = uniq.view(np.uint8).reshape(-1, rec.shape[1])
    # Renumber in order of use: kinder to the GPU cache and to gzip.
    idx = inv.astype(np.uint32)
    first = np.full(len(verts), -1, np.int64)
    _, where = np.unique(idx, return_index=True)
    order = np.argsort(where)
    first[order] = np.arange(len(order))
    return verts[order], first[idx].astype(np.uint32), lo, hi


def y_up(v):
    return [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]


def build(D):
    t0 = time.time()
    os.makedirs(D.OUT, exist_ok=True)
    s, head, keys = D.build_scene()
    s.cycles.samples = SAMPLES
    s.cycles.use_denoising = False
    s.render.bake.use_selected_to_active = False

    obs = [o for o in bpy.data.objects if o.type == "MESH"]
    wall = next(o for o in obs if o.get("wall"))
    books = next(o for o in obs if o.name == "BOOKS")
    screen = D.surfaces["screen"]
    D.surfaces["page_left"]["part"], D.surfaces["page_right"]["part"] = PART_PAGE_L, PART_PAGE_R
    solid = [o for o in obs if not o.get("hidden") and o not in (wall, screen)]
    bulb = [o for o in solid if o.name.startswith("lbulb")]
    for o in solid + [screen]:
        tag(o)
    for o in bulb:          # never bake the bulb; it glows
        o.hide_render = True
    main = join([o for o in solid if o not in bulb], "desk")
    prune(main)
    unwrap(main, None, None)
    print(f"unwrapped {len(main.data.polygons)} triangles in {time.time() - t0:.0f}s", flush=True)

    # The screen is a light source of its own, so keep its mesh out of the bakes.
    screen.visible_diffuse = False
    meta = {"range": {}, "size": SIZE}
    wall_px, book_px = {}, {}
    flat = books.data
    if "own" not in flat.uv_layers:
        flat.uv_layers.new(name="own")
    for f in flat.polygons:
        for li in f.loop_indices:
            c = flat.vertices[flat.loops[li].vertex_index].co
            front = f.normal.y < -.5
            flat.uv_layers["own"].data[li].uv = (((c.x - D.BOOK_AT.x) / D.BOOK_W + .5) if front else 0, (c.z / 2.37) if front else 0)
    for group in ("day", "lamp", "night"):
        t = time.time()
        D.use(group, D.WORLDS[group])
        for o in bulb:
            o.hide_render = True
        kept = os.path.join(CACHE, f"bake-{group}.npy")
        if REUSE and os.path.exists(kept):
            px = np.load(kept).astype(np.float32)
        else:
            raw = bake(main, group, SIZE, SIZE, 12)
            np.save(os.path.join(CACHE, f"raw-{group}.npy"), raw.astype(np.float16))
            px = denoise(raw)
            np.save(kept, px.astype(np.float16))
        rgb, meta["range"][group] = encode(px, 2.6)
        save(os.path.join(D.OUT, f"light-{group}.webp"), rgb, 82)
        save(os.path.join(D.OUT, f"light-{group}-sm.webp"), cv2.resize(rgb, (SIZE // 2, SIZE // 2), interpolation=cv2.INTER_AREA), 78)
        s.cycles.samples = SAMPLES * 6
        wall_px[group] = cv2.GaussianBlur(denoise(bake(wall, "w" + group, 680, 420, 0)), (0, 0), 2.6).mean(-1)
        book_px[group] = denoise(bake(books, "b" + group, 256, 160, 0)).mean(-1)
        s.cycles.samples = SAMPLES
        print(f"{group} baked in {time.time() - t:.0f}s", flush=True)
    for name, maps in (("wall", wall_px), ("books", book_px)):
        rgb = []
        for g in ("day", "lamp", "night"):
            e, r = encode(maps[g])
            rgb.append(e)
            meta["range"][f"{name}-{g}"] = r
        save(os.path.join(D.OUT, f"{name}.webp"), np.stack(rgb, -1), 90)
    # What an unshadowed, unlit stretch of wall reads as, so it can match the page colour.
    meta["wallRef"] = {g: round(float(np.median(wall_px[g][:, :60])), 4) for g in wall_px}

    # Everything back in one buffer: solid parts, then live surfaces.
    for o in bulb + [screen]:
        o.data.uv_layers.new(name="light")
        o.hide_render = False
        prune(o)
    screen["part"] = 6
    screen.data.attributes["part"].data.foreach_set("value", [6.0] * len(screen.data.polygons))
    groups = [("solid", main, lambda p: (p < 4) | (p >= 10)), ("bulb", join(bulb, "bulb"), lambda p: p > -1),
              ("pageLeft", main, lambda p: p == 4), ("pageRight", main, lambda p: p == 5), ("screen", screen, lambda p: p > -1)]
    blob, meta["meshes"] = b"", {}
    for name, ob, keep in groups:
        v, i, lo, hi = geometry(ob, keep)
        wide = len(v) > 65535
        ib = (i if wide else i.astype(np.uint16)).tobytes()
        ib += b"\0" * (-len(ib) % 4)
        meta["meshes"][name] = dict(verts=len(v), index=len(i), wide=bool(wide), vb=len(blob), ib=len(blob) + v.size,
                                    lo=[round(float(x), 5) for x in lo], hi=[round(float(x), 5) for x in hi])
        blob += v.tobytes() + ib
        print(f"  {name}: {len(v)} vertices, {len(i) // 3} triangles", flush=True)
    meta["keys"] = keys
    meta["lamp"] = dict(bulb=y_up(head @ Vector((0, 0, .6))), mouth=y_up(head @ Vector((0, 0, 1.35))),
                        aim=y_up((head.to_3x3() @ Vector((0, 0, 1)))))
    meta["robot"] = dict(neck=y_up(D.ROBOT_AT + Vector((0, 0, .9))), face=y_up(D.ROBOT_AT + Matrix.Rotation(math.radians(-8), 3, "Z") @ Vector((0, -.46, 1.34))), yaw=round(math.radians(-8), 4))
    meta["books"] = dict(at=y_up(D.BOOK_AT), width=D.BOOK_W, front=round(-(D.BOOK_AT.y - .875), 4), height=2.37)
    meta["mug"] = [-3.95, 1.0, -.1]
    meta["wall"] = dict(z=-4.55, x=[-17, 17], y=[-8, 13])
    with open(os.path.join(D.OUT, "desk.bin"), "wb") as f:
        f.write(gzip.compress(blob, 9, mtime=0))
    with open(os.path.join(D.OUT, "desk.json"), "w") as f:
        json.dump(meta, f, separators=(",", ":"))
    print(f"desk.bin {os.path.getsize(os.path.join(D.OUT, 'desk.bin')) // 1024} KB; all done in {time.time() - t0:.0f}s", flush=True)
