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

b.ops.wm.open_mainfile(
    filepath=str(out.parents[2] / "blender/SmarTer_Wash.blend"), use_scripts=False
)
dg = b.context.evaluated_depsgraph_get()
parts = collections.defaultdict(list)
colors = {}


def extract(o):
    if o.type not in ["MESH", "CURVE", "FONT"]:
        return
    if o.users_collection[0].name.startswith("18"):
        return
    g = o.get("batch", "fixed")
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
    me.calc_loop_triangles()

    def get(src, k, d, ty):
        a = np.empty(len(src) * d, ty)
        src.foreach_get(k, a)
        return a.reshape(-1, d)

    vs = v[get(me.loop_triangles, "vertices", 3, "i").ravel()]
    ns = get(me.corner_normals, "vector", 3, "f")[
        get(me.loop_triangles, "loops", 3, "i").ravel()
    ] @ np.linalg.inv(mat[:3, :3])
    ns /= np.maximum(1e-8, np.linalg.norm(ns, axis=1, keepdims=True))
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
required = {
    "pit",
    "liftPump",
    "bay",
    "fixed",
    "mixer",
    "scraper",
    "layer1",
    "layer2",
    "layer3",
    "layer4",
}
missing = required - {g for g, k, n in groups}
if missing:
    raise ValueError(f"Missing mesh groups: {sorted(missing)}. Check collection names.")
# Replace the asset only after the complete payload has been validated and compressed.
payload = struct.pack("<I", len(head)) + head + data
tmp = out.with_suffix(".bin.tmp")
tmp.write_bytes(gzip.compress(payload, compresslevel=6, mtime=0))
tmp.replace(out)
print("Exported", out, len(groups), "batches", len(data), "bytes before compression")
