"""Run in Blender 5.3 with the supplied SiC membrane hall as input."""

import bpy as b, math, os, json
from pathlib import Path
from mathutils import Vector
from math import pi, sin, cos

root = Path(__file__).resolve().parents[1]
b.ops.wm.open_mainfile(
    filepath=str(root / "blender/SiC_Membrane_Hall.blend"), use_scripts=False
)
s = b.context.scene
s.use_nodes = False
s.render.use_compositing = False
s.render.use_sequencer = False
s.render.use_border = False
s.render.resolution_percentage = 100
s.render.engine = "CYCLES"
s.cycles.samples = 32
s.cycles.max_bounces = 4
s.cycles.use_denoising = True
s.cycles.use_adaptive_sampling = True
s.view_settings.view_transform = "AgX"
s.view_settings.look = "AgX - Medium High Contrast"
s.view_settings.exposure = -0.32
s.render.film_transparent = True
s.render.image_settings.file_format = "PNG"
s.render.image_settings.color_mode = "RGBA"
w = b.data.worlds.new("日光")
w.use_nodes = True
s.world = w
w.node_tree.nodes.get("Background").inputs[0].default_value = (0.69, 0.82, 1, 1)
w.node_tree.nodes.get("Background").inputs[1].default_value = 0.33
font = next(f for f in b.data.fonts if f.packed_file)
import random
from mathutils import Matrix

random.seed(13)
library = b.data.collections["构件库 · 34片式平板组件"]
b.data.batch_remove(list(s.objects))
for c in list(s.collection.children):
    s.collection.children.unlink(c)


def group(name):
    global col
    col = b.data.collections.new(name)
    s.collection.children.link(col)


def obj(n, d, loc):
    o = b.data.objects.new(n, d)
    col.objects.link(o)
    o.location = loc
    return o


def mat(n, h, m=0, r=0.34, e=0):
    a = b.data.materials.new("CW " + n)
    a.use_nodes = True
    bs = a.node_tree.nodes.get("Principled BSDF")
    rgba = tuple((int(h[i : i + 2], 16) / 255) ** 2.2 for i in [0, 2, 4]) + (1,)
    a.diffuse_color = rgba
    for k, v in [
        ("Base Color", rgba),
        ("Metallic", m),
        ("Roughness", r),
        ("Emission Color", rgba),
        ("Emission Strength", e),
    ]:
        bs.inputs[k].default_value = v
    return a


white = mat("瓷白", "e4edf5", 0.22)
blue = mat("深海", "154379", 0.35)
ocean = mat("车身蓝", "127ace", 0.34, 0.24)
teal = mat("回用水", "00b9b8", 0.24)
steel = mat("拉丝钢", "aec1d0", 0.77, 0.26)
slab = mat("混凝土", "a4b3c5", 0, 0.58)
dark = mat("钢架", "263950", 0.42)
black = mat("橡胶", "111c28", 0, 0.55)
glass = mat("前挡玻璃", "173347", 0.48, 0.12)
yellow = mat("警戒", "ffae22")
red = mat("工程车", "ef5429", 0.26, 0.23)
lamp = mat("灯带", "d2faff", 0.1, 0.25, 2)
mist = mat("天窗", "9ac7de", 0.15, 0.2, 0.42)
sea = mat("储水", "219cba", 0.08, 0.17)
gold = mat("排泥", "ac7742")
lilac = mat("废液", "8456bd")
cache = {}


def part(n, p, d, m, k=0, r=0, rot=(0, 0, 0)):
    key = (d, m, k)
    if key not in cache:
        a = b.data.meshes.new(m.name)
        x, y, z = [v / 2 for v in d]
        if k:
            vs = [
                (x * cos(2 * pi * i / k), y * sin(2 * pi * i / k), h)
                for h in [-z, z]
                for i in range(k)
            ]
            fs = [list(reversed(range(k))), list(range(k, k * 2))] + [
                (i, (i + 1) % k, (i + 1) % k + k, k + i) for i in range(k)
            ]
        else:
            vs = [
                (-x, -y, -z),
                (x, -y, -z),
                (x, y, -z),
                (-x, y, -z),
                (-x, -y, z),
                (x, -y, z),
                (x, y, z),
                (-x, y, z),
            ]
            fs = [
                (0, 3, 2, 1),
                (4, 5, 6, 7),
                (0, 1, 5, 4),
                (1, 2, 6, 5),
                (2, 3, 7, 6),
                (3, 0, 4, 7),
            ]
        a.from_pydata(vs, [], fs)
        a.materials.append(m)
        a.update()
        if k:
            for f in list(a.polygons)[2:]:
                f.use_smooth = True
        cache[key] = a
    o = obj(n, cache[key], p)
    o.rotation_euler = rot
    if r:
        mod = o.modifiers.new("倒角", "BEVEL")
        mod.width = r
        mod.segments = 3
        mod.harden_normals = True
    return o


def box(n, p, d, m, r=0, rot=(0, 0, 0)):
    return part(n, p, d, m, 0, r, rot)


def tube(n, a, bp, r, m, k=16):
    v = Vector(bp) - Vector(a)
    return part(
        n,
        (Vector(bp) + Vector(a)) / 2,
        (r * 2, r * 2, v.length),
        m,
        k,
        0,
        v.to_track_quat("Z", "Y").to_euler(),
    )


def path(n, pts, r, m):
    for a, bp in zip(pts, pts[1:]):
        tube(n, a, bp, r, m)
    for x, y, z in pts[1:-1]:
        box("弯接", (x, y, z), (r * 2.25,) * 3, m, r * 0.78)


def label(st, p, h, m):
    a = b.data.curves.new("标记", "FONT")
    a.font = font
    a.body = st
    a.align_x = "CENTER"
    a.align_y = "CENTER"
    a.size = h * 1.7
    a.extrude = 0.005
    a.materials.append(m)
    o = obj(st, a, p)
    o.rotation_euler.x = pi / 2


def disk(n, x, y, z, r, h, m):
    return part(n, (x, y, z), (r * 2, r * 2, h), m, 48, 0.014)


group("14 · 双工位冲洗车间")
z = 3.18
box("车道基板", (0, 2.68, z - 0.19), (14.72, 9.63, 0.38), slab, 0.055)
box("导向色带", (0, -2.14, z - 0.16), (14.58, 0.035, 0.12), teal)
box("后墙", (0, 7.31, 5.72), (14.55, 0.19, 5.15), white)
for i in range(18):
    box("采光窗", (-6.8 + 0.8 * i, 7.18, 6.34), (0.74, 0.09, 2.55), mist, 0.021)
for x in [-7, 0, 7]:
    for y in [-1.52, 2.56, 7]:
        box("门式钢柱", (x, y, 5.73), (0.24, 0.27, 5.1), blue, 0.018)
        for k in range(6):
            box(
                "防撞保护",
                (x, y, 3.29 + k * 0.17),
                (0.32, 0.35, 0.17),
                yellow if k % 2 else dark,
            )
    box("屋架", (x, 3.02, 8.24), (0.28, 8.58, 0.24), steel, 0.033)
for side in [-1, 1]:
    x = 7.12 * side
    box("侧墙", (x, 3, 4.1), (0.13, 8.2, 1.86), white)
    for i in range(8):
        box("百叶", (x, 3.04, 5.12 + i * 0.32), (0.13, 8.18, 0.19), steel, 0.02)
    box("屋面收边", (side * 6.14, 2.69, 8.37), (2.1, 9.55, 0.14), white, 0.04)
    for y in [-0.95, 2.4, 5.9]:
        box("工业照明", (side * 5.64, y, 8.22), (0.18, 2.2, 0.12), lamp)
box("前梁", (0, -1.58, 8.02), (14.63, 0.36, 0.75), blue, 0.045)
box("门楣灯带", (0, -1.79, 7.74), (14.49, 0.04, 0.055), lamp)
label("SmarTer     /     洗车废水回用系统", (0, -1.78, 8.08), 0.44, white)
for i in [-1, 1]:
    x = i * 3.52
    label("0" + ("1" if i < 0 else "2"), (x * 1.7, -1.78, 8.08), 0.55, white)
    for side in [-1, 1]:
        u = x + side * 1.67
        box("标线", (u, 2.53, 3.197), (0.095, 9.25, 0.026), yellow)
        box("集水沟", (u + side * 0.32, 2.53, 3.201), (0.36, 9.24, 0.032), dark)
        for j in range(68):
            box(
                "排水篦子",
                (u + side * 0.32, -1.99 + j * 0.135, 3.227),
                (0.34, 0.055, 0.03),
                steel,
            )
        for y in [-0.32, 3.7]:
            box("喷淋架", (x + side * 2.35, y, 5.25), (0.22, 0.32, 4.1), ocean, 0.048)
            box("喷淋立管", (x + side * 2.21, y, 5.25), (0.088, 0.17, 3.98), steel)
            for j in range(6):
                tube(
                    "喷头",
                    (x + side * 2.19, y, 3.6 + j * 0.57),
                    (x + side * 2.03, y, 3.6 + j * 0.57),
                    0.057,
                    yellow,
                )
    for y in [-0.32, 3.7]:
        box("喷淋横梁", (x, y, 7.29), (4.94, 0.34, 0.25), ocean, 0.04)
        box("灯条", (x, y - 0.18, 7.26), (4.19, 0.041, 0.07), lamp)
    box("横向格栅", (x, -1.41, 3.197), (3.86, 0.42, 0.024), dark)
    for j in range(49):
        box("横格栅条", (x - 1.91 + j * 0.08, -1.41, 3.217), (0.036, 0.4, 0.023), steel)

group("15 · 工程自卸车和厢式物流车")
for sign in [-1, 1]:
    x = sign * 3.52
    paint = red if sign < 0 else white

    def truck(n, y, z, w, d, h, m, r=0.02, dx=0):
        box(n, (x + dx, y, z + 3.18), (w, d, h), m, r)

    truck("底盘", 2.62, 0.77, 2.14, 6.87, 0.45, dark, 0.06)
    truck("驾驶室", 0.19, 1.76, 2.41, 2.14, 2.31, paint, 0.145)
    truck("风挡", -0.854, 2.25, 2.22, 0.15, 0.96, glass, 0.071)
    truck("遮阳板", -0.94, 2.76, 2.37, 0.29, 0.09, dark)
    truck("车顶", 0.21, 2.97, 2.29, 1.8, 0.22, paint, 0.1)
    truck("格栅", -0.89, 1.28, 1.54, 0.11, 0.72, black, 0.054)
    for j in range(5):
        truck("格栅饰条", -0.957, 1.05 + 0.123 * j, 1.48, 0.045, 0.022, steel)
    truck("保险杠", -0.935, 0.72, 2.49, 0.27, 0.35, dark, 0.065)
    truck("号牌", -1.082, 0.7, 0.58, 0.028, 0.18, yellow)
    truck("车标", -0.982, 1.4, 0.25, 0.025, 0.13, steel)
    for i in [-1, 1]:
        truck("大灯", -0.924, 1.14, 0.38, 0.08, 0.2, lamp, 0.025, 1 * i)
        truck("转向灯", -0.931, 1.33, 0.36, 0.09, 0.088, yellow, 0.02, 1 * i)
        truck("侧窗", 0.03, 2.24, 0.065, 1.57, 0.89, glass, 0.027, i * 1.198)
        truck("镜臂", -0.62, 2.5, 0.42, 0.06, 0.06, black, 0.01, i * 1.31)
        truck("反光镜", -0.61, 2.25, 0.16, 0.32, 0.58, dark, 0.062, i * 1.49)
        truck("踏板", 0.87, 0.59, 0.32, 0.73, 0.16, steel, 0.026, i * 1.11)
        truck("油箱", 2.09, 0.63, 0.54, 1.34, 0.69, steel, 0.055, i * 0.96)
        for y in [0.17, 4.11, 5.39]:
            for dr, r, h, m in [
                (0.99, 0.534, 0.45, black),
                (1.213, 0.35, 0.064, steel),
                (1.247, 0.246, 0.04, dark),
                (1.27, 0.145, 0.045, steel),
            ]:
                tube(
                    "车轮",
                    (x + i * (dr - h / 2), y, 3.72),
                    (x + i * (dr + h / 2), y, 3.72),
                    r,
                    m,
                    40,
                )
            for j in range(8):
                a = j * pi / 4
                tube(
                    "紧固件",
                    (x + i * 1.26, y + 0.19 * cos(a), 3.72 + 0.19 * sin(a)),
                    (x + i * 1.29, y + 0.19 * cos(a), 3.72 + 0.19 * sin(a)),
                    0.027,
                    steel,
                    8,
                )
    if sign < 0:
        truck("货斗底", 3.83, 1.26, 2.51, 4.91, 0.31, red)
        for i in [-1, 1]:
            truck("自卸斗", 3.83, 2.15, 0.16, 4.93, 1.78, red, 0.035, 1.16 * i)
            for j in range(8):
                truck(
                    "加强筋",
                    1.58 + j * 0.64,
                    2.15,
                    0.14,
                    0.1,
                    1.84,
                    red,
                    0.012,
                    1.25 * i,
                )
            truck("斗壁", 3.83 + i * 2.4, 2.15, 2.51, 0.15, 1.78, red)
        truck("防护顶", 1.26, 3.27, 2.56, 1.62, 0.17, red)
    else:
        truck("物流厢体", 3.95, 2.37, 2.48, 5.07, 2.56, white, 0.078)
        for i in [-1, 1]:
            for j in range(15):
                truck(
                    "箱筋",
                    1.57 + j * 0.326,
                    2.4,
                    0.038,
                    0.065,
                    2.4,
                    steel,
                    0.008,
                    i * 1.25,
                )
            truck("蓝带", 3.95, 1.56, 0.05, 5, 0.26, ocean, 0.01, i * 1.27)


def bay(p):
    return (p[0] * 0.76 - 6.1, p[1] * 0.76 - 0.8, (p[2] - 3.18) * 0.76 + 0.15)


for o in list(s.objects):
    o.location = bay(o.location)
    o.scale *= 0.76
    o["batch"] = "bay"
# Section through the slab and foundation. The open front is a drawing cut,
# not a translucent slab obscuring the below-grade pump.
group("00 · 站区地坪与局部剖口")
left, right, rear = 0.34, 2.80, 0.45
for title, width, depth, z, thickness, material in [
    ("基础", 24.9, 9.6, -0.32, 0.58, dark),
    ("地坪", 24.72, 9.42, -0.09, 0.18, slab),
]:
    for x0, x1, y0, y1 in [
        (-width / 2, left, 1 - depth / 2, 1 + depth / 2),
        (right, width / 2, 1 - depth / 2, 1 + depth / 2),
        (left, right, rear, 1 + depth / 2),
    ]:
        box(
            title,
            ((x0 + x1) / 2, (y0 + y1) / 2, z),
            (x1 - x0, y1 - y0, thickness),
            material,
            0.034,
        )
for x in range(-12, 13, 2):
    start = rear if left < x < right else -3.6
    box("分仓缝", (x, (5.6 + start) / 2, 0.002), (0.016, 5.6 - start, 0.003), steel)
for y in (-3.48, 1.26, 5.33):
    for x0, x1 in ([(0, left), (right, 12)] if y < rear else [(0, 12)]):
        box("检修线", ((x0 + x1) / 2, y, 0.007), (x1 - x0, 0.045, 0.012), yellow)
for i in range(2):
    for j in range(6):
        box(
            "导向线",
            (-11.54 + 5.35 * i + j * 0.975, -3.05, 0.01),
            (0.38, 0.81, 0.02),
            white,
            0,
            (0, 0, -0.35),
        )
for i in range(4):
    x = -10.29 + i * 2.68
    box("轮挡", (x, -2.55, 0.085), (0.62, 0.18, 0.17), dark, 0.04)
    for k in [-1, 1]:
        box("反光条", (x + 0.17 * k, -2.55, 0.173), (0.13, 0.14, 0.01), yellow)


def tag(x, y, z, w, title):
    box("工位标识", (x, y, z), (w, 0.07, 0.36), blue, 0.025)
    label(title, (x, y - 0.045, z), 0.19, white)


def key(o, prop, sequence):
    for f, value in sequence:
        setattr(o, prop, value)
        o.keyframe_insert(data_path=prop, frame=f)


def bead(name, p, r, m):
    o = part(name, p, (r * 2,) * 3, m, 8, r * 0.86)
    o["batch"] = "particles"
    return o


def pump(title, x, y, z):
    box("机座", (x, y, z / 2 - 0.09), (0.64, 0.74, z - 0.18), dark, 0.028)
    tube(title, (x, y - 0.31, z), (x, y + 0.31, z), 0.207, ocean, 32)
    for j in range(7):
        tube(
            "电机鳍片", (x, y + j * 0.045, z), (x, y + 0.02 + j * 0.045, z), 0.232, blue
        )
    disk("出水法兰", x, y - 0.21, z + 0.23, 0.124, 0.075, steel)
    box("接线盒", (x, y + 0.13, z + 0.23), (0.24, 0.22, 0.12), white, 0.016)
    label(title, (x, y - 0.325, z), 0.134, white)


def vessel(x, y, r, h, name, m=steel):
    disk(name, x, y, h / 2, r, h, m)
    for a in [0.07, 0.23, h - 0.25, h - 0.04]:
        disk("罐体包箍", x, y, a, r + 0.026, 0.06, blue)
    disk("检修口", x, y, h + 0.067, r * 0.39, 0.135, dark)
    disk("顶盖", x, y, h + 0.157, r * 0.45, 0.059, steel)
    tag(x, y - r, h * 0.64, r * 1.83, name)


water = mat("透视水体", "168dae", 0, 0.15)
bs = water.node_tree.nodes.get("Principled BSDF")
bs.inputs["Alpha"].default_value = 0.16


def basin(x, y, w, d, h, title, m):
    box("钢底座", (x, y, 0.15), (w, d, 0.28), blue, 0.04)
    box("池后壁", (x, y + d / 2 - 0.05, h / 2), (w, 0.1, h), m, 0.023)
    for a in [-1, 1]:
        u = x + a * (w / 2 - 0.05)
        box("侧壁", (u, y, h / 2), (0.1, d, h), white, 0.018)
        box("压边", (u, y, h), (0.13, d, 0.08), steel)
        for i in range(4):
            box(
                "加强筋",
                (u + 0.055 * a, y + d * (i / 3 - 0.5) * 0.95, h / 2),
                (0.064, 0.072, h),
                steel,
            )
        box("边框", (x, y + d / 2 * a, h), (w, 0.076, 0.066), steel)
    box("剖切面", (x, y - d / 2, 0.5 * h), (w - 0.21, 0.01, h - 0.14), water)
    box("液面", (x, y, h - 0.18), (w - 0.2, d - 0.15, 0.021), water)
    tag(x, y - d / 2 - 0.055, 0.255, w - 0.08, title)


group("01 · 集水沟与格栅")
for x in [-10.29, -7.26, -4.94, -1.91]:
    path(
        "集水支管",
        [(x, -1.87, 0.15), (x, -1.87, 0.065), (-0.42, -1.87, 0.065)],
        0.054,
        gold,
    )
box("格栅渠", (-0.08, -1.18, 0.087), (0.75, 1.93, 0.17), blue, 0.04)
for j in range(11):
    box(
        "拦污栅条",
        (-0.414 + j * 0.067, -1.18, 0.24),
        (0.033, 1.78, 0.064),
        steel,
        0.009,
        (-0.086, 0, 0),
    )
for j in range(9):
    box(
        "拦截杂物",
        (random.uniform(-0.37, 0.2), random.uniform(-1.8, -0.75), 0.32),
        (0.153, 0.118, 0.092),
        gold,
        0.036,
        (0.1, 0.4, j),
    )
tag(-0.08, -2.24, 0.211, 0.87, "格栅")
group("02 · 地下收集调节池")
pit_bottom = -2.05
pit_level = -0.35
y = -1.02
basin(1.57, y, 2.28, 2.77, -pit_bottom, "01   地下调节池", sea)
# Lower the whole tank as a unit. The slab is at Z=0 and the cope is flush.
for o in col.objects:
    o.location.z += pit_bottom
    o["batch"] = "pit"
    if o.name.startswith("液面"):
        o.location.z = pit_level
for side in [-1, 1]:
    x = 1.57 + side * 1.186
    box("地下挡墙", (x, -1.02, -1.04), (0.119, 2.85, 2.08), slab, 0.013)
    for i in range(9):
        box(
            "剖面标线",
            (x, -2.455, -0.117 - i * 0.224),
            (0.114, 0.016, 0.066),
            yellow,
            0.003,
            (0, -0.45, 0),
        )
    box("地坪收边", (x, -1.02, 0.018), (0.124, 2.85, 0.03), yellow, 0.004)
box("池底垫层", (1.57, -1.02, pit_bottom - 0.068), (2.5, 2.87, 0.14), slab, 0.023)
for i in range(5):
    box(
        "缓流折板",
        (0.89 + i * 0.275, y + (-1) ** i * 0.49, -1.08),
        (0.068, 1.53, 1.28),
        steel,
        0.018,
    )
for j in range(68):
    bead(
        "悬浮物",
        (
            random.uniform(0.61, 2.5),
            random.uniform(-2.27, 0.21),
            random.uniform(-1.54, -0.39),
        ),
        random.uniform(0.02, 0.055),
        gold,
    )
# P0 sits on the intact right-hand slab, beyond the cut edge at x=2.80.
# Only the inlet pipe and strainer descend below grade in the last chamber.
group("02B · P0 地面自吸提升泵")
px, py, pz = 3.18, -2.98, 0.48
sx, sy, sz = 2.33, -1.78, -1.46
box("P0 地脚基础", (3.49, py, 0.067), (1.25, 0.76, 0.134), slab, 0.02)
box("P0 底座", (3.49, py, 0.163), (1.21, 0.72, 0.058), dark, 0.012)
for x in [2.97, 4.01]:
    for y0 in [py - 0.302, py + 0.302]:
        disk("地脚螺栓", x, y0, 0.208, 0.033, 0.04, steel)
box("泵脚", (px, py, 0.247), (0.29, 0.44, 0.118), blue, 0.016)
box("电机支座", (3.77, py, 0.246), (0.42, 0.35, 0.112), blue, 0.012)
for name, x0, x1, r, m in [
    ("进水法兰", 2.825, 2.875, 0.136, steel),
    ("进水短节", 2.87, 3.06, 0.086, ocean),
    ("泵盖", 3.00, 3.055, 0.224, blue),
    ("自吸泵壳", 3.045, 3.32, 0.271, ocean),
    ("联轴器护罩", 3.32, 3.525, 0.123, yellow),
    ("电机", 3.52, 3.99, 0.183, ocean),
    ("风扇罩", 3.99, 4.055, 0.192, blue),
]:
    tube(name, (x0, py, pz), (x1, py, pz), r, m, 40)
for j in range(8):
    x = 3.554 + j * 0.053
    tube("电机散热鳍片", (x, py, pz), (x + 0.018, py, pz), 0.202, blue, 32)
box("接线盒", (3.74, py, 0.703), (0.23, 0.204, 0.105), ocean, 0.012)
disk("出水短节", px, py, 0.768, 0.102, 0.132, ocean)
disk("出水法兰", px, py, 0.835, 0.142, 0.045, steel)
disk("提升管法兰", px, py, 1.77, 0.098, 0.054, steel)
box("泵号牌", (px, py - 0.264, 0.485), (0.30, 0.038, 0.17), blue, 0.017)
label("P0", (px, py - 0.29, 0.485), 0.115, white)
for o in col.objects:
    o["batch"] = "liftPump"
group("02C · P0 吸水管滤网")
disk("滤网接头", sx, sy, sz + 0.135, 0.111, 0.058, steel)
disk("吸水滤筒", sx, sy, sz, 0.092, 0.218, dark)
for i in range(5):
    disk("滤筒格栅", sx, sy, sz - 0.097 + i * 0.047, 0.105, 0.017, steel)
group("03 · 加药搅拌及絮凝")
basin(4.09, y, 2.17, 2.77, 1.88, "02   混凝搅拌", teal)
for x in [3.4, 4.7]:
    vessel(x, 0.83, 0.395, 1.51, "药剂", white)
    disk("计量泵", x, 0.83, 1.83, 0.125, 0.259, yellow)
    path("加药", [(x, 0.83, 1.86), (x, -0.83, 1.86), (x, -0.83, 1.59)], 0.037, yellow)
box("搅拌机梁", (4.09, y, 1.96), (2.26, 0.28, 0.12), steel)
disk("电机", 4.09, y, 2.24, 0.206, 0.48, ocean)
for i in range(6):
    disk("散热环", 4.09, y, 2.14 + i * 0.054, 0.233, 0.022, blue)
disk("搅拌轴", 4.09, y, 1.33, 0.05, 1.49, steel)
for j in range(2):
    o = box("搅拌桨", (4.09, y, 0.77), (1.65, 0.161, 0.18), yellow, 0.02)
    o["batch"] = "mixer"
    key(
        o,
        "rotation_euler",
        [(1, (0, 0, j * pi / 2)), (240, (0, 0, 8 * pi + j * pi / 2))],
    )
for i in range(56):
    a = random.uniform(0, 2 * pi)
    r = random.uniform(0.28, 0.87)
    z = random.uniform(0.54, 1.65)
    o = bead(
        "絮粒长大",
        (4.09 + r * cos(a), y + r * sin(a), z),
        random.uniform(0.034, 0.089),
        gold,
    )
    key(o, "scale", [(1, (0.23,) * 3), (120, (1,) * 3), (240, (1.24,) * 3)])
group("04 · 斜板区与泥斗")
basin(6.8, y, 2.67, 2.77, 2.07, "03   斜板沉淀", sea)
for j in range(10):
    box(
        "斜板",
        (5.95 + j * 0.19, y, 1.504),
        (0.055, 2.49, 1.02),
        steel,
        0.013,
        (0, 0.54, 0),
    )
for j in [-1, 1]:
    box(
        "泥斗",
        (6.8 + j * 0.65, y, 0.734),
        (1.319, 2.51, 0.091),
        blue,
        0.026,
        (0, -j * 0.51, 0),
    )
for i in range(78):
    u = random.uniform(-1, 1)
    o = bead("下沉积泥", (6.8 + u, y, 0.7), random.uniform(0.032, 0.074), gold)
    t = random.randint(-155, 75)
    key(
        o,
        "location",
        [
            (t, (6.8 + u, -2.32, 1.93)),
            (t + 102, (6.8 + u * 0.67, -2.32, 0.96)),
            (t + 161, (6.8 + u * 0.21, -2.32, 0.54)),
        ],
    )
box("集泥层", (6.8, y, 0.482), (0.6, 2.49, 0.14), gold, 0.053)
group("05 · 溶气气浮与独立浮渣槽")
basin(9.94, y, 2.99, 2.77, 1.88, "04   溶气气浮", sea)
vessel(8.96, 0.868, 0.412, 2.157, "溶气", steel)
path(
    "减压释放",
    [(8.96, 0.868, 0.5), (8.96, -1.97, 0.5), (11.12, -1.97, 0.5)],
    0.068,
    steel,
)
for i in range(100):
    x = random.uniform(8.71, 11.14)
    v = random.uniform(-2.28, 0.09)
    f = random.randint(-95, 110)
    for dz, r, m in (
        [(0.065, 0.075, gold), (0, 0.044, lamp)] if i % 5 == 0 else [(0, 0.033, white)]
    ):
        o = bead("附着上浮", (x, v, 0.6), r, m)
        key(o, "location", [(f, (x, v, 0.57 + dz)), (f + 116, (x, v, 1.67 + dz))])
for a in [-2.31, 0.27]:
    tube("刮渣轨道", (8.44, a, 2.02), (11.74, a, 2.02), 0.046, steel)
for z, d, m in [(1.84, (0.09, 2.47, 0.36), yellow), (2.05, (0.24, 2.77, 0.14), ocean)]:
    o = box("刮渣机", (8.7, y, z), d, m, 0.022)
    o["batch"] = "scraper"
    key(
        o,
        "location",
        [
            (1, (8.7, y, z)),
            (155, (11.56, y, z)),
            (171, (11.56, y, z + 0.37)),
            (225, (8.7, y, z + 0.37)),
            (240, (8.7, y, z)),
        ],
    )
for j in range(38):
    v = random.uniform(-2.21, 0.13)
    x = random.uniform(8.93, 11.34)
    o = bead("浮渣入槽", (x, v, 1.76), 0.078, gold)
    key(
        o,
        "location",
        [
            (1, (x, v, 1.76)),
            (int(1 + (x - 8.86) * 52), (x, v, 1.76)),
            (154, (11.69, v, 2)),
            (175, (11.78, v, 1.37)),
        ],
    )
box("独立浮渣槽", (11.83, y, 0.71), (0.65, 2.71, 1.4), dark, 0.04)
box("浮渣", (11.83, y, 1.42), (0.55, 2.59, 0.09), gold, 0.04)
tag(11.82, -2.45, 0.8, 0.71, "浮渣")

group("06 · 单塔四层 SiC 平板膜")
x, y = 10.19, 3.51
basin(x, y, 2.22, 2.07, 1.45, "05   SiC 四层膜", blue)
for layer in range(4):
    group("06." + str(layer + 1) + " · 34片平板膜")
    for part0 in library.objects:
        o = part0.copy()
        col.objects.link(o)
        o.matrix_world = (
            Matrix.Translation((x, y, 0.45 + 0.16 * layer)) @ part0.matrix_world
        )
        o["batch"] = "layer" + str(layer + 1)
    for side in [-1, 1]:
        tube(
            "集水支管",
            (x + 0.32 * side, y, 0.53 + 0.16 * layer),
            (x + 0.52 * side, y, 0.53 + 0.16 * layer),
            0.031,
            ocean,
        )
for side in [-1, 1]:
    u = x + 0.52 * side
    path("产水立管", [(u, y, 0.51), (u, y, 1.64), (x, y, 1.64)], 0.048, ocean)
    for v in [y - 0.352, y + 0.352]:
        box(
            "固定支架", (x + side * 0.388, v, 0.804), (0.044, 0.044, 1.03), steel, 0.007
        )
        box("横撑", (x, v, 0.43), (0.837, 0.054, 0.064), steel, 0.009)
    disk("吊耳", u, y, 1.66, 0.063, 0.118, yellow)
for j in range(6):
    tube(
        "曝气管",
        (9.77, 3.21 + j * 0.12, 0.355),
        (10.61, 3.21 + j * 0.12, 0.355),
        0.025,
        steel,
    )
group("07 · 产水、消毒、回用与清洗")
vessel(4.25, 3.7, 1.22, 2.63, "07    回用水箱")
vessel(11.82, 4.34, 0.462, 1.83, "废液", lilac)
vessel(6.19, 3.64, 0.436, 2.18, "06 UV")
vessel(7.4, 4.47, 0.55, 1.64, "集泥", slab)
pump("P1", 7.45, 3.22, 0.57)
pump("P2", 6.79, 2.08, 0.57)
pump("P3", 2.34, 3.05, 0.57)
pump("P4", 8.48, 4.52, 0.57)
pump("C1", 8.41, 2.32, 0.57)
box("控制柜", (1.1, 4.51, 1.24), (1.62, 0.85, 2.48), white, 0.043)
box("中控屏", (1.1, 4.06, 1.58), (0.89, 0.064, 0.59), glass, 0.03)
for j, m in enumerate([red, teal, yellow, lamp]):
    tube(
        "指示灯", (0.71 + 0.26 * j, 4.01, 1.05), (0.71 + 0.26 * j, 4.09, 1.05), 0.072, m
    )
box("叠螺脱水机", (2.59, 4.69, 0.48), (1.17, 0.87, 0.93), blue, 0.045)
for j in range(20):
    tube(
        "叠螺环片",
        (2.056 + j * 0.052, 4.69, 1.12 + j * 0.018),
        (2.088 + j * 0.052, 4.69, 1.13 + j * 0.018),
        0.259,
        steel,
    )
path(
    "集泥输送",
    [
        (7.4, 4.5, 0.86),
        (7.4, 5.2, 0.86),
        (2.11, 5.2, 0.86),
        (2.11, 5.2, 1.23),
        (2.11, 4.69, 1.23),
    ],
    0.06,
    gold,
)
group("08 · 工艺管线")
lines = {
    "feed": [
        [-10.29, -1.87, 0.16],
        [-0.12, -1.87, 0.16],
        [-0.12, -1.1, 0.16],
        [-0.12, -1.1, -0.19],
        [0.696, -1.1, -0.19],
        [0.696, -1.1, -0.62],
    ],
    "lift": [
        [sx, sy, sz],
        [sx, sy, pz],
        [sx, py, pz],
        [px, py, pz],
        [px, py, 2.19],
        [px, -1.78, 2.19],
        [3.31, -1.78, 2.19],
        [3.31, -1.78, 1.56],
    ],
    "mix": [[4.71, -1.7, 1.56], [5.86, -1.7, 1.56]],
    "separate": [[7.67, -0.47, 1.82], [8.66, -0.47, 1.82], [8.66, -0.47, 0.6]],
    "inlet": [
        [10.9, -0.24, 1.09],
        [10.9, 1.55, 1.09],
        [10.9, 1.55, 1.78],
        [10.9, 3.27, 1.78],
        [10.9, 3.27, 0.54],
    ],
    "air": [
        [8.41, 2.11, 0.77],
        [8.41, 2.11, 1.02],
        [9.54, 2.11, 1.02],
        [9.54, 2.11, 0.355],
        [9.54, 3.82, 0.355],
    ],
    "product": [
        [9.67, 3.51, 1.64],
        [7.45, 3.51, 1.64],
        [7.45, 3.51, 0.57],
        [7.45, 3.01, 0.57],
        [6.19, 3.01, 0.57],
        [6.19, 3.64, 0.57],
    ],
    "uv": [
        [6.19, 3.64, 1.92],
        [6.19, 3.64, 2.98],
        [4.91, 3.64, 2.98],
        [4.91, 3.64, 2.55],
    ],
    "spray": [
        [3.39, 3.05, 0.57],
        [2.34, 3.05, 0.57],
        [2.34, 2.84, 0.57],
        [2.34, 2.84, 3.456],
        [-10.561, 2.84, 3.456],
    ],
    "backwash": [
        [4.25, 2.67, 0.57],
        [4.25, 1.87, 0.57],
        [6.79, 1.87, 0.57],
        [7.93, 1.87, 0.57],
        [7.93, 1.87, 1.64],
        [7.93, 3.51, 1.64],
        [9.67, 3.51, 1.64],
    ],
    "drain": [
        [9.85, 4.09, 0.34],
        [9.85, 4.31, 0.34],
        [8.48, 4.31, 0.34],
        [8.48, 4.31, 0.57],
        [7.4, 4.31, 0.57],
    ],
    "cip": [[10.84, 4.06, 0.48], [11.82, 4.06, 0.48]],
    "vent": [[10.19, 3.51, 1.64], [10.19, 3.51, 2.1], [9.95, 3.51, 2.1]],
}
for k, pts in lines.items():
    path(
        k,
        pts,
        0.061,
        dict(
            air=steel,
            spray=teal,
            uv=teal,
            product=ocean,
            drain=gold,
            feed=gold,
            cip=lilac,
            lift=gold,
            mix=gold,
        ).get(k, blue),
    )
path("排泥", [(6.8, -1, 0.44), (6.8, 4.47, 0.44), (7.4, 4.47, 0.44)], 0.061, gold)
for u in (-5.87, -1.17, 1.17, 5.87):
    path(
        "分配支管",
        [bay((u, -0.32, 7.28)), bay((u, -0.32, 7.53)), bay((u, 4.79, 7.53))],
        0.047,
        teal,
    )
    tube("支管", bay((u, 3.7, 7.53)), bay((u, 3.7, 7.28)), 0.047, teal)
anchors = dict(
    inlet=(10.9, 2, 1.78),
    air=(8.94, 2.11, 1.02),
    product=(8.51, 3.51, 1.64),
    backwash=(5.43, 1.87, 0.57),
    spray=(1.21, 2.84, 3.456),
    drain=(8.98, 4.31, 0.34),
    cip=(11.33, 4.06, 0.48),
    vent=(10.19, 3.51, 1.86),
)
for k, (u, v, h) in anchors.items():
    disk(k, u, v, h, 0.108, 0.14, steel)
    disk("阀杆", u, v, h + 0.1, 0.027, 0.17, steel)
    box("电动头", (u, v, h + 0.21), (0.19, 0.159, 0.14), yellow, 0.022)

group("17 · 机位和灯光")


# Named Cycles lights, matching the installation hall's window / roof / task rig.
def light(name, p, t, power, color, width=0, height=0):
    a = b.data.lights.new(name, "AREA" if width else "SUN")
    a.energy = power
    a.color = color
    if width:
        a.shape = "RECTANGLE"
        a.size = width
        a.size_y = height
    else:
        a.angle = math.radians(6)
    o = obj(name, a, p)
    o.rotation_euler = (Vector(t) - Vector(p)).to_track_quat("-Z", "Y").to_euler()
    return a


sun = light("01 西侧窗光", (-8, 3.05, 7.9), (0, 0, 0), 5.2, (1, 0.815, 0.589))
roof = light("02 漫射天窗", (-6.8, 2, 7.7), (-6, 0, 0), 760, (0.79, 0.90, 1), 8, 3)
front = light("03 正面柔光", (3, -9, 5), (3, 0, 1), 1030, (0.83, 0.92, 1), 11, 5)
edge = light("04 后窗轮廓", (5, 7, 6), (5, 1, 1), 1600, (0.68, 0.84, 1), 12, 2.45)
top = light("05 顶部照明", (8, 0, 9), (7, 0, 0), 780, (0.85, 0.95, 1), 5, 3)
pit_light = light(
    "06 调节池检修灯",
    (1.5, -2.65, -0.12),
    (1.57, -1.16, -1.45),
    44,
    (0.62, 0.88, 1),
    1.65,
    0.22,
)
light("07 车间灯带", (-6, -1.9, 3.03), (-6, 0.6, 1), 116, (0.72, 0.90, 1), 8, 0.27)


# Slider properties in Scene > Custom Properties. Simple variable drivers
# require no embedded Python or auto-execution permissions.
def control(name, value, minimum, maximum, targets):
    s[name] = float(value)
    s.id_properties_ui(name).update(min=minimum, max=maximum, default=float(value))
    for owner, field, factor in targets:
        drv = owner.driver_add(field).driver
        var = drv.variables.new()
        var.name = "v"
        var.targets[0].id_type = "SCENE"
        var.targets[0].id = s
        var.targets[0].data_path = '["' + name + '"]'
        drv.expression = f"v*{factor}"


control("窗光强度", 1, 0, 2, [(sun, "energy", sun.energy)])
control(
    "柔光强度", 1, 0.1, 2, [(a, "energy", a.energy) for a in (roof, front, edge, top)]
)
control("池内补光", 1, 0, 3, [(pit_light, "energy", pit_light.energy)])
control("窗光柔和度", 6, 0.2, 25, [(sun, "angle", pi / 180)])
views = {
    "all": [(0, 1, 0.94), (5, -27, 17), 27.4, 1800, 1020],
    "bay": [(-6.13, 1.33, 1.85), (-5, -26, 11), 13.95, 1440, 900],
    "plant": [(6, -0.5, 0.53), (0.82, -25, 10), 13.8, 1600, 920],
    "pit": [(2.16, -1.06, 0.09), (-2, -25, 9.4), 8.44, 1440, 1010],
    "film": [(10.18, 3.51, 1.02), (-2, -24, 8), 3.97, 1260, 855],
}
(root / "renders").mkdir(exist_ok=True)

cams = {}
for k, (p, delta, scale, width, height) in views.items():
    c = b.data.cameras.new(k)
    c.type = "ORTHO"
    c.ortho_scale = scale
    if k == "film":
        c.clip_start = 23.15
    o = obj(k, c, Vector(p) + Vector(delta))
    o.rotation_euler = (-Vector(delta)).to_track_quat("-Z", "Y").to_euler()
    cams[k] = o
s.camera = cams["all"]
s.render.resolution_x = 1800
s.render.resolution_y = 1020
for a in b.context.screen.areas:
    if a.type == "VIEW_3D":
        a.spaces.active.region_3d.view_perspective = "CAMERA"
        a.spaces.active.overlay.show_overlays = False
group("18 · 喷淋与液位动画 · 240 帧")
s.frame_start = 1
s.frame_end = 240
s.render.fps = 24
for x in [-3.52, 3.52]:
    for side in [-1, 1]:
        for j in range(6):
            for i in [-1, 0, 1]:
                h = 3.6 + j * 0.57
                jet = tube(
                    "冲洗水柱",
                    bay((x + side * 2.03, -0.32, h)),
                    bay((x + side * 1.14, -0.32 + i * 0.14, h - 0.32)),
                    0.007,
                    lamp,
                    6,
                )
                for frame, a in [
                    (1, 0.001),
                    (20, 1),
                    (70, 0.65),
                    (110, 1),
                    (140, 0.001),
                    (240, 0.001),
                ]:
                    jet.scale = (a, a, a)
                    jet.keyframe_insert(data_path="scale", frame=frame)
surface = box("随动液位", (10.19, 3.51, 0.34), (1.985, 1.9, 0.017), water)
key(
    surface,
    "location",
    [(1, (10.19, 3.51, 0.34)), (145, (10.19, 3.51, 1.29)), (240, (10.19, 3.51, 0.34))],
)
s.frame_set(79)
for layer in range(1, 5):
    tiles = [
        o
        for o in s.objects
        if o.get("batch") == "layer" + str(layer) and o.name.startswith("SiC 膜片")
    ]
    assert len(tiles) == 34, (layer, len(tiles))
    print(layer, len(tiles), tiles[0].location[:])
s.render.filepath = "//wash.png"
b.data.orphans_purge(do_recursive=True)
b.context.preferences.filepaths.save_version = 0
b.ops.wm.save_as_mainfile(
    filepath=str(root / "blender/SmarTer_Wash.blend"), compress=True
)
(root / "web/assets/geometry.json").write_text(
    json.dumps(
        {
            "views": views,
            "lines": lines,
            "anchors": anchors,
            "pit": {"bottom": pit_bottom, "level": pit_level, "pump": [px, py, pz]},
        }
    )
)
col.hide_render = True
for k in os.getenv("SHOTS", "all").split(","):
    if k not in views:
        continue
    factor = float(os.getenv("SIZE", "1"))
    s.cycles.samples = int(os.getenv("SPP", "8"))
    for c in b.data.collections:
        if c.name.startswith(("14", "15")):
            c.hide_render = k in ("film", "plant", "pit")
        if c.name.startswith(("01", "02", "03", "04", "05")):
            c.hide_render = k == "film"
    for o in s.objects:
        if o.get("batch") == "scraper":
            o.hide_render = True
    s.camera = cams[k]
    s.render.resolution_x = int(views[k][3] * factor)
    s.render.resolution_y = int(views[k][4] * factor)
    for variant in os.getenv("LIGHTS", "main").split(","):
        assert variant in ("main", "soft")
        s.cycles.samples = int(os.getenv("SPP", "8")) if variant == "main" else 3
        s["窗光强度"] = 1.0 if variant == "main" else 0.0
        s["柔光强度"] = 1.0 if variant == "main" else 1.65
        s.update_tag()
        s.frame_set(79)
        b.context.view_layer.update()
        print(k, variant, sun.energy, front.energy)
        assert (sun.energy > 0) == (variant == "main")
        suffix = "" if variant == "main" else "-soft"
        s.render.filepath = str(root / ("renders/" + k + suffix + ".png"))
        b.ops.render.render(write_still=True)
