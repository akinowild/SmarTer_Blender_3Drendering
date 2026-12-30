"""Export the active membrane scene from Blender. The .blend file is never saved."""

import collections
import gzip
import json
from pathlib import Path
import struct
import bpy as b
import numpy as np

out = Path(__file__).resolve().parents[1] / "web/assets/wash.bin"
out.parent.mkdir(exist_ok=True, parents=True)

b.ops.wm.open_mainfile(filepath=str(out.parent.parent/"blender/SmarTer_Wash.blend"),use_scripts=False)
dg = b.context.evaluated_depsgraph_get()
parts = collections.defaultdict(list)
colors = {}
# Use the existing hall.bin for the shared tower instances.


def extract(o):
    if o.type not in ["MESH", "CURVE", "FONT"]:
        return
    nm = o.name.split(".")[0]
    co = o.users_collection[0].name
    g = "upper" if co.startswith(("14","15")) else "fixed"
    if co.startswith("07"):
        return
    x, y, z = o.matrix_world.translation
    if co.startswith("04"):
        g = "rig"
        if z > 6:
            g = "crane" if nm == "滑轮组" or z < 6.5 else "bridge"
        elif z > 3.4:
            return
        elif z < 2.14 and nm != "起吊钩":
            return
        if nm == "吊索":
            return
    elif co.startswith(("02A", "A21")):
        g = "tower"
        if (
            z < 1.455
            and nm.startswith(("SiC 膜片", "膜片端封"))
            and abs(y + 0.48) < 0.261
        ):
            return
    elif co.startswith("08") and z > 6.1:
        return
    elif co.startswith("01") and (
        (nm in ("池壁", "压顶") and abs(y + 1.385) < 0.05)
        or (abs(y + 1.28) < 0.01 and x == 0 and z < 0)
    ):
        g = "cut"
    elif (
        co.startswith("03")
        and y < 0
        and nm in ["定位挡块", "底脚螺栓"]
        and -0.975 < x < -0.01
    ):
        g = "locator"
    if nm in ["六角螺母", "螺栓", "曝气孔", "对拉孔", "膨胀螺栓", "刻度"] and (
        y > 2 or nm == "刻度"
    ):
        return
    if g=="tower" or co.startswith("18"): return
    if o.type == "CURVE":
        o.data.bevel_resolution = 2
    ev = o.evaluated_get(dg)
    me = ev.to_mesh()
    if not len(me.polygons) or not me.materials:
        ev.to_mesh_clear()
        return
    m = me.materials[0]
    key = m.name
    if key not in colors:
        colors[key] = [
            *tuple(round(c, 4) for c in m.diffuse_color[:3]),
            round(
                m.node_tree.nodes.get("Principled BSDF")
                .inputs["Metallic"]
                .default_value,
                2,
            ),
            round(
                m.node_tree.nodes.get("Principled BSDF")
                .inputs["Roughness"]
                .default_value,
                2,
            ),
        ]
    mat = np.array(ev.matrix_world)
    v = np.empty(len(me.vertices) * 3, "f")
    me.vertices.foreach_get("co", v)
    v = v.reshape(-1, 3) @ mat[:3, :3].T + mat[:3, 3]
    center = np.array([-0.49, -0.48, 0.25])
    if g in ["tower", "bridge", "crane", "rig"]:
        v -= center
    # Small rectangular extrusions use flat faces, keeping the true bounds.
    if nm not in ("起吊钩", "标识") and (
        o.type == "MESH"
        and (me.name.startswith(key + "B") or me.name.startswith(key + "S"))
        and (g == "tower" or min(o.dimensions) < 0.042)
    ):
        mn = v.min(axis=0)
        mx = v.max(axis=0)
        if all(abs(q) > 0.999 or abs(q) < 0.001 for q in mat[:3, :3].flatten()):
            v = mn + (mx - mn) * np.array(
                [
                    (0, 0, 0),
                    (1, 0, 0),
                    (1, 1, 0),
                    (0, 1, 0),
                    (0, 0, 1),
                    (1, 0, 1),
                    (1, 1, 1),
                    (0, 1, 1),
                ]
            )
            idx = [
                [0, 3, 2, 0, 2, 1],
                [4, 5, 6, 4, 6, 7],
                [0, 1, 5, 0, 5, 4],
                [1, 2, 6, 1, 6, 5],
                [2, 3, 7, 2, 7, 6],
                [3, 0, 4, 3, 4, 7],
            ]
            vs = v[np.ravel(idx)]
            ns = np.repeat(
                [[0, 0, -1], [0, 0, 1], [0, -1, 0], [1, 0, 0], [0, 1, 0], [-1, 0, 0]],
                6,
                axis=0,
            )
            parts[g, key].append(np.column_stack([vs, ns]))
            ev.to_mesh_clear()
            return
    me.calc_loop_triangles()

    def get(src, k, d, ty):
        a = np.empty(len(src) * d, ty)
        src.foreach_get(k, a)
        return a.reshape(-1, d)

    vs = v[get(me.loop_triangles, "vertices", 3, "i").ravel()]
    ns = (
        get(me.corner_normals, "vector", 3, "f")[
            get(me.loop_triangles, "loops", 3, "i").ravel()
        ]
        @ mat[:3, :3].T
    )
    parts[g, key].append(np.column_stack([vs, ns]))
    ev.to_mesh_clear()


for o in b.context.scene.objects:
    extract(o)
data = bytearray()
groups = []
for (g, k), arrs in parts.items():
    a = np.vstack(arrs)
    coords = np.rint(a[:, :3] * 1500)
    if not np.isfinite(coords).all() or coords.min() < -32768 or coords.max() > 32767:
        raise ValueError(f"Coordinates exceed int16 range in {g}/{k}")
    data += coords.astype("<i2").tobytes()
    data += np.rint(a[:, 3:] * 126).astype("i1").tobytes()
    if len(data) % 2:
        data += b"\0"
    groups.append([g, k, len(a)])
head = json.dumps([colors, groups], ensure_ascii=False).encode()
required = {"upper","fixed"}
missing = required - {g for g, k, n in groups}
if missing:
    raise ValueError(f"Missing mesh groups: {sorted(missing)}. Check collection names.")
# Replace the asset only after the complete payload has been validated and compressed.
payload = struct.pack("<I", len(head)) + head + data
tmp = out.with_suffix(".bin.tmp")
tmp.write_bytes(gzip.compress(payload, compresslevel=6, mtime=0))
tmp.replace(out)
print("Exported", out, len(groups), "batches", len(data), "bytes before compression")
