"""Blender 5.3 Meshy Town Architecture Normalizer & 0-Credit Architectural Supplement Generator.

1. Imports the 6 raw Meshy 2K PBR GLBs from `assets_src/meshy_town/*.glb`,
   normalizes orientation (+Z street-facing, +Y up in glTF), cleans doorway
   openings/corner caps, normalizes exact 2m-grid metric bounds & pivots, and
   exports normalized geometry-only Float32 GLBs to `assets_src/meshy_town/norm/`
   for single-atlas UV packing & Meshopt compression.
2. Generates 4 zero-credit sculpted Blender supplements (Float32, baked vertex AO,
   0 embedded textures — inherit runtime KTX2 town wood/stone materials):
   - `kits/town/frontier/frontier_log_corner.glb`
   - `kits/town/shared/chimney_stack.glb`
   - `kits/town/shared/dormer_gable.glb`
   - `kits/town/shared/eave_rafter_strip.glb`

Usage:
  blender.exe --background --python tools/asset_factory/build_town_arch_kits.py
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Callable

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

FACTORY_DIR = Path(__file__).resolve().parent
if str(FACTORY_DIR) not in sys.path:
    sys.path.insert(0, str(FACTORY_DIR))

import build_realm_arch_kits as arch_kits  # noqa: E402
from build_realm_arch_kits import KITS_ROOT, REPO_ROOT, KitBuilder, _write_png_rgba  # noqa: E402

MESHY_RAW_DIR = REPO_ROOT / "assets_src" / "meshy_town"
MESHY_NORM_DIR = MESHY_RAW_DIR / "norm"
TOWN_KITS_ROOT = KITS_ROOT / "town"
QA_PNG = REPO_ROOT / "assets_src" / "qa" / "town_arch_kits_contact_sheet.png"
QA_JSON = REPO_ROOT / "assets_src" / "qa" / "town_arch_kits_qa.json"


# ---------------------------------------------------------------------------
# 1. Meshy Town Module Normalization (Blender coordinate space: +X right, +Z up, -Y forward/+Z glTF)
#    After bpy.ops.export_scene.gltf:
#      Blender (x, y, z) -> glTF (x, z, -y)
#    So glTF +Z (street-facing front) = Blender -Y!
# ---------------------------------------------------------------------------

def _import_and_join_meshy(glb_path: Path) -> bpy.types.Object:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    mesh_objs = [o for o in scene.objects if o.type == "MESH" and o.data and len(o.data.vertices) > 0]
    if not mesh_objs:
        raise RuntimeError(f"No meshes in {glb_path}")

    bpy.ops.object.select_all(action="DESELECT")
    for o in mesh_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = mesh_objs[0]
    if len(mesh_objs) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def _get_bounds(obj: bpy.types.Object) -> tuple[Vector, Vector]:
    pts = [v.co for v in obj.data.vertices]
    vmin = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    vmax = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return vmin, vmax


def _carve_center_back_faces(obj: bpy.types.Object, x_abs: float, z_max_frac: float, y_min_cut: float) -> int:
    """For arch porticos where Meshy places a solid rear door/wall card near the back, open the lower central portal."""
    vmin, vmax = _get_bounds(obj)
    span_z = max(1e-4, vmax.z - vmin.z)
    span_y = max(1e-4, vmax.y - vmin.y)
    # In Blender: -Y is front (street), +Y is back. Cut faces whose centroid is inside |x|<=x_abs, height<=z_max_frac, rear y>=y_min_cut.
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    to_del = []
    for f in bm.faces:
        c = f.calc_center_median()
        h_frac = (c.z - vmin.z) / span_z
        y_frac = (c.y - vmin.y) / span_y  # 0 = front (-Y), 1 = back (+Y)
        if abs(c.x) <= x_abs and h_frac <= z_max_frac and y_frac >= y_min_cut:
            to_del.append(f)
    if to_del:
        bmesh.ops.delete(bm, geom=to_del, context="FACES")
        bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return len(to_del)


def _trim_upper_z_above(obj: bpy.types.Object, z_frac_cutoff: float, x_abs_max: float = 99.0) -> int:
    vmin, vmax = _get_bounds(obj)
    cutoff = vmin.z + (vmax.z - vmin.z) * z_frac_cutoff
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    to_del = [f for f in bm.faces if f.calc_center_median().z > cutoff and abs(f.calc_center_median().x) < x_abs_max]
    if to_del:
        bmesh.ops.delete(bm, geom=to_del, context="FACES")
        bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return len(to_del)


MESHY_TARGET_TRIS = {
    "angband_facade_bay": 800,
    "angband_corner_buttress": 700,
    "angband_shop_portico": 1150,
    "angband_descent_gatehouse": 3200,
    "frontier_cabin_bay": 750,
    "frontier_shop_porch": 1150,
}


def _normalize_meshy_part(name: str, src_glb: Path, out_glb: Path) -> dict[str, object]:
    obj = _import_and_join_meshy(src_glb)

    # Asset-specific cleanup prior to scaling:
    # 1. Remove narrow turret pinnacle cap poking above wall height on corner buttress & top chimney/finial stubs on facade bays
    removed = 0
    if name == "angband_facade_bay" or name == "frontier_cabin_bay":
        # Keep intact beveled top molding (zero open boundary cuts)
        removed = 0
    elif name == "angband_corner_buttress":
        # Keep intact sculpted corner turret cap with zero open sliced edges
        removed = 0
    elif name in ("angband_shop_portico", "frontier_shop_porch"):
        # Meshy's portico preview includes a shadowed inner wall card near the rear half; keep outer stone/log arch & roof,
        # clear any inner rear doorway panel so Three.js numbered shop door (z~+0.06) shows right inside the arch!
        vmin0, vmax0 = _get_bounds(obj)
        x_cut = (vmax0.x - vmin0.x) * 0.27
        removed = _carve_center_back_faces(obj, x_abs=x_cut, z_max_frac=0.60, y_min_cut=0.52)

    vmin, vmax = _get_bounds(obj)
    sx = max(1e-4, vmax.x - vmin.x)
    sy = max(1e-4, vmax.y - vmin.y)  # depth along Y (front is -Y -> glTF +Z)
    sz = max(1e-4, vmax.z - vmin.z)  # vertical height in Blender Z -> glTF +Y
    cx = (vmin.x + vmax.x) * 0.5
    cy = (vmin.y + vmax.y) * 0.5

    # Target dimensions in meters (glTF coordinates mapped via Blender X, Y=-glTF_Z, Z=glTF_Y)
    if name in ("angband_facade_bay", "frontier_cabin_bay"):
        tx, ty, tz = 2.04, 0.34, 3.06
        # Shift so back (+Y in Blender = -Z in glTF) sits at y = +0.04 (slightly behind tile edge) and relief projects to -Y (+Z streetward)
        scale_v = Vector((tx / sx, ty / sy, tz / sz))
        back_y_after = vmax.y * scale_v.y
        offset = Vector((-cx * scale_v.x, 0.04 - back_y_after, -0.04 - vmin.z * scale_v.z))
    elif name == "angband_corner_buttress":
        tx, ty, tz = 0.74, 0.74, 3.55
        scale_v = Vector((tx / sx, ty / sy, tz / sz))
        offset = Vector((-cx * scale_v.x, -cy * scale_v.y, -0.04 - vmin.z * scale_v.z))
    elif name in ("angband_shop_portico", "frontier_shop_porch"):
        tx, ty, tz = 2.08, 1.08, 3.10
        scale_v = Vector((tx / sx, ty / sy, tz / sz))
        # Align back at glTF z = -0.14 (Blender y = +0.14) so front canopy extends to glTF z = +0.94 and door sits at z = +0.06
        back_y_after = vmax.y * scale_v.y
        offset = Vector((-cx * scale_v.x, 0.14 - back_y_after, -0.04 - vmin.z * scale_v.z))
    elif name == "angband_descent_gatehouse":
        # Keep flanked towers tightly inside the 1-tile stair perimeter (zero encroachment onto walkable plaza tiles!)
        tx, ty, tz = 2.24, 1.04, 3.55
        scale_v = Vector((tx / sx, ty / sy, tz / sz))
        offset = Vector((-cx * scale_v.x, -cy * scale_v.y, -0.05 - vmin.z * scale_v.z))
    else:
        raise ValueError(name)

    for v in obj.data.vertices:
        v.co = Vector((v.co.x * scale_v.x, v.co.y * scale_v.y, v.co.z * scale_v.z)) + offset
    obj.data.update()

    target_tris = MESHY_TARGET_TRIS.get(name)
    cur_tris = sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)
    if target_tris and cur_tris > target_tris:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        mod = obj.modifiers.new(name="LODDecimate", type="DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = max(0.08, min(1.0, float(target_tris) / float(cur_tris)))
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
        obj.data.update()

    # Keep only active UVMap (first UV layer) and drop extra attributes
    while len(obj.data.uv_layers) > 1:
        obj.data.uv_layers.remove(obj.data.uv_layers[-1])
    for col in list(obj.data.color_attributes):
        obj.data.color_attributes.remove(col)

    out_glb.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(
        filepath=str(out_glb),
        use_selection=True,
        export_format="GLB",
        export_normals=True,
        export_texcoords=True,
        export_materials="NONE",
        export_apply=True,
    )
    nmin, nmax = _get_bounds(obj)
    tris = sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)
    return {
        "name": name,
        "tris": tris,
        "removed_faces": removed,
        "bounds_gltf": {
            "min": [round(nmin.x, 3), round(nmin.z, 3), round(-nmax.y, 3)],
            "max": [round(nmax.x, 3), round(nmax.z, 3), round(-nmin.y, 3)],
        },
        "bytes": out_glb.stat().st_size,
    }


# ---------------------------------------------------------------------------
# 2. Zero-Credit Blender Architectural Supplements
# ---------------------------------------------------------------------------

def build_frontier_log_corner() -> KitBuilder:
    """Protruding saddle-notched rough-hewn log ends + mossy river-stone plinth at frontier cabin corners."""
    kb = KitBuilder("frontier_log_corner", y_min=-0.04, y_max=3.04, uv_scale=0.55)
    stone = (0.72, 0.71, 0.68)
    wood = (0.78, 0.72, 0.64)
    wood_end = (0.64, 0.56, 0.46)

    # Mossy irregular stone footing around corner
    kb.add_boulder((0.0, 0.22, 0.0), (0.62, 0.48, 0.62), seed=11, color=stone, subdiv=0)
    kb.add_boulder((0.12, 0.44, -0.10), (0.48, 0.36, 0.48), seed=17, color=stone, subdiv=0)
    # 6 tighter courses of alternating overhanging X and Z notched log ends (y = 0.66 .. 2.76)
    for idx in range(6):
        cy = 0.66 + idx * 0.42
        jitter = ((idx * 17) % 5 - 2) * 0.015
        if idx % 2 == 0:
            kb.add_frustum((0.04, cy, 0.0), 0.160, 0.155, 0.68 + jitter, 6, wood, rot_deg=(0.0, 0.0, 90.0), bevel=0.0)
            kb.add_frustum((0.0, cy + 0.11, 0.02), 0.145, 0.140, 0.44, 6, wood_end, rot_deg=(90.0, 0.0, 0.0), bevel=0.0)
        else:
            kb.add_frustum((0.0, cy, 0.04), 0.160, 0.155, 0.68 + jitter, 6, wood, rot_deg=(90.0, 0.0, 0.0), bevel=0.0)
            kb.add_frustum((0.02, cy + 0.11, 0.0), 0.145, 0.140, 0.44, 6, wood_end, rot_deg=(0.0, 0.0, 90.0), bevel=0.0)
    return kb


def build_chimney_stack() -> KitBuilder:
    """Tapered dressed-stone medieval chimney stack + corbeled cornice + twin turned clay chimney pots."""
    kb = KitBuilder("chimney_stack", y_min=-0.25, y_max=1.35, uv_scale=0.55)
    stone = (0.76, 0.74, 0.70)
    stone_hi = (0.86, 0.84, 0.80)
    pot = (0.72, 0.48, 0.36)

    kb.add_box((0.0, 0.15, 0.0), (0.64, 0.90, 0.64), stone, bevel=0.024)
    kb.add_box((0.0, 0.72, 0.0), (0.54, 0.42, 0.54), stone, bevel=0.020)
    # Corbelled stone cap courses
    kb.add_box((0.0, 0.96, 0.0), (0.62, 0.10, 0.62), stone_hi, bevel=0.018)
    kb.add_box((0.0, 1.06, 0.0), (0.72, 0.12, 0.72), stone_hi, bevel=0.020)
    # Twin octagonal terracotta pots (Lathe, zero CylinderGeometry!)
    for px in (-0.15, 0.15):
        kb.add_lathe(
            [(0.10, 1.12), (0.088, 1.24), (0.11, 1.32), (0.095, 1.36), (0.04, 1.36)],
            8,
            (px, 0.0, 0.0),
            pot,
        )
    return kb


def build_dormer_gable() -> KitBuilder:
    """Steep beveled medieval roof dormer with overhanging bargeboards, king-post trim & window cheek."""
    kb = KitBuilder("dormer_gable", y_min=0.0, y_max=1.36, uv_scale=0.55)
    plaster = (0.86, 0.80, 0.70)
    roof_c = (0.42, 0.44, 0.50)
    trim = (0.34, 0.24, 0.16)

    kb.add_box((0.0, 0.36, -0.18), (1.02, 0.74, 0.96), plaster, bevel=0.016)
    kb.add_box((0.0, 0.74, -0.18), (0.62, 0.32, 0.92), plaster, rot_deg=(0.0, 0.0, 45.0), bevel=0.012)
    # Pitched gable roof slopes
    kb.add_box((-0.36, 0.88, -0.14), (0.86, 0.08, 1.22), roof_c, rot_deg=(0.0, 0.0, 34.0), bevel=0.014)
    kb.add_box((0.36, 0.88, -0.14), (0.86, 0.08, 1.22), roof_c, rot_deg=(0.0, 0.0, -34.0), bevel=0.014)
    kb.add_box((0.0, 1.09, -0.14), (0.14, 0.11, 1.24), roof_c, bevel=0.014)
    # Carved front bargeboards, corner stiles & finial
    kb.add_box((-0.47, 0.36, 0.31), (0.10, 0.74, 0.09), trim, bevel=0.012)
    kb.add_box((0.47, 0.36, 0.31), (0.10, 0.74, 0.09), trim, bevel=0.012)
    kb.add_box((-0.34, 0.88, 0.38), (0.78, 0.085, 0.10), trim, rot_deg=(0.0, 0.0, 34.0), bevel=0.010)
    kb.add_box((0.34, 0.88, 0.38), (0.78, 0.085, 0.10), trim, rot_deg=(0.0, 0.0, -34.0), bevel=0.010)
    kb.add_frustum((0.0, 1.24, 0.38), 0.042, 0.010, 0.28, 6, trim)
    return kb


def build_eave_rafter_strip() -> KitBuilder:
    """Sculpted overhanging timber rafter-tail & purlin bracket strip along roof eaves (2.0m wide)."""
    kb = KitBuilder("eave_rafter_strip", y_min=-0.35, y_max=0.10, uv_scale=0.60)
    oak = (0.34, 0.24, 0.16)
    kb.add_box((0.0, -0.04, 0.08), (2.02, 0.10, 0.16), oak, bevel=0.0)
    for i in range(4):
        rx = -0.75 + i * 0.50
        kb.add_box((rx, -0.06, 0.24), (0.10, 0.12, 0.44), oak, rot_deg=(12.0, 0.0, 0.0), bevel=0.0)
        kb.add_box((rx, -0.20, 0.12), (0.09, 0.28, 0.09), oak, rot_deg=(-40.0, 0.0, 0.0), bevel=0.0)
    return kb


def _render_town_qa_sheet(norm_entries: list[tuple[str, Path]]) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 8
    try:
        scene.cycles.use_denoising = True
    except Exception:
        pass
    scene.render.image_settings.file_format = "PNG"
    scene.render.resolution_x = 320
    scene.render.resolution_y = 260

    world = bpy.data.worlds.new("TownSheetWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.12, 0.15, 0.20, 1.0)
        bg.inputs["Strength"].default_value = 1.6

    key_d = bpy.data.lights.new(name="Key", type="SUN")
    key_d.energy = 3.2
    key_o = bpy.data.objects.new(name="Key", object_data=key_d)
    key_o.rotation_euler = Euler((math.radians(48), 0.0, math.radians(-35)), "XYZ")
    scene.collection.objects.link(key_o)

    fill_d = bpy.data.lights.new(name="Fill", type="SUN")
    fill_d.energy = 1.2
    fill_o = bpy.data.objects.new(name="Fill", object_data=fill_d)
    fill_o.rotation_euler = Euler((math.radians(60), 0.0, math.radians(140)), "XYZ")
    scene.collection.objects.link(fill_o)

    cam_d = bpy.data.cameras.new(name="Cam")
    cam_d.lens = 35.0
    cam_o = bpy.data.objects.new(name="Cam", object_data=cam_d)
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o

    tmp_dir = QA_PNG.parent / ".town_sheet_tmp"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    panels: list[np.ndarray] = []

    for idx, (label, glb_p) in enumerate(norm_entries):
        bpy.ops.import_scene.gltf(filepath=str(glb_p))
        objs = [o for o in scene.objects if o.type == "MESH" and not o.name.startswith("_done_")]
        pts = [o.matrix_world @ v.co for o in objs for v in o.data.vertices]
        vmin = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        vmax = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        center = (vmin + vmax) * 0.5
        dist = max(0.8, (vmax - vmin).length * 1.18)
        eye = center + Vector((dist * 0.55, -dist * 0.92, dist * 0.34))
        cam_o.location = eye
        cam_o.rotation_euler = (center - eye).normalized().to_track_quat("-Z", "Y").to_euler()

        vp = tmp_dir / f"p_{idx:02d}.png"
        scene.render.filepath = str(vp)
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(str(vp), check_existing=False)
        w, h = int(img.size[0]), int(img.size[1])
        arr = np.flipud(np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4)))
        panels.append(np.clip(np.rint(arr * 255.0), 0, 255).astype(np.uint8))
        bpy.data.images.remove(img)
        vp.unlink(missing_ok=True)
        for o in objs:
            md = o.data
            bpy.data.objects.remove(o, do_unlink=True)
            if md:
                bpy.data.meshes.remove(md)

    try:
        tmp_dir.rmdir()
    except OSError:
        pass

    cols = 5
    rows = math.ceil(len(panels) / float(cols))
    ph, pw, _ = panels[0].shape
    grid = np.zeros((rows * ph, cols * pw, 4), dtype=np.uint8)
    grid[:, :, 0] = 22
    grid[:, :, 1] = 26
    grid[:, :, 2] = 34
    grid[:, :, 3] = 255
    for idx, p in enumerate(panels):
        r, c = divmod(idx, cols)
        grid[r * ph : (r + 1) * ph, c * pw : (c + 1) * pw] = p
    _write_png_rgba(QA_PNG, cols * pw, rows * ph, grid.tobytes())


def main() -> int:
    meshy_specs = [
        ("angband_facade_bay", MESHY_RAW_DIR / "angband_facade_bay.glb", MESHY_NORM_DIR / "angband_facade_bay.glb"),
        ("angband_corner_buttress", MESHY_RAW_DIR / "angband_corner_buttress.glb", MESHY_NORM_DIR / "angband_corner_buttress.glb"),
        ("angband_shop_portico", MESHY_RAW_DIR / "angband_shop_portico.glb", MESHY_NORM_DIR / "angband_shop_portico.glb"),
        ("angband_descent_gatehouse", MESHY_RAW_DIR / "angband_descent_gatehouse.glb", MESHY_NORM_DIR / "angband_descent_gatehouse.glb"),
        ("frontier_cabin_bay", MESHY_RAW_DIR / "frontier_cabin_bay.glb", MESHY_NORM_DIR / "frontier_cabin_bay.glb"),
        ("frontier_shop_porch", MESHY_RAW_DIR / "frontier_shop_porch.glb", MESHY_NORM_DIR / "frontier_shop_porch.glb"),
    ]
    norm_receipts = []
    qa_panels: list[tuple[str, Path]] = []
    for name, src_p, dst_p in meshy_specs:
        norm_receipts.append(_normalize_meshy_part(name, src_p, dst_p))
        qa_panels.append((name, dst_p))

    supp_specs: list[tuple[str, Callable[[], KitBuilder], Path, int]] = [
        ("frontier_log_corner", build_frontier_log_corner, TOWN_KITS_ROOT / "frontier" / "frontier_log_corner.glb", 1400),
        ("chimney_stack", build_chimney_stack, TOWN_KITS_ROOT / "shared" / "chimney_stack.glb", 1000),
        ("dormer_gable", build_dormer_gable, TOWN_KITS_ROOT / "shared" / "dormer_gable.glb", 1000),
        ("eave_rafter_strip", build_eave_rafter_strip, TOWN_KITS_ROOT / "shared" / "eave_rafter_strip.glb", 800),
    ]
    supp_receipts = []
    for name, fn, out_p, max_tris in supp_specs:
        supp_receipts.append(arch_kits._export_kit_glb(fn, out_p, max_tris))
        qa_panels.append((name, out_p))

    _render_town_qa_sheet(qa_panels)
    summary = {"meshy_normalized": norm_receipts, "blender_supplements": supp_receipts, "qa_png": str(QA_PNG.relative_to(REPO_ROOT))}
    QA_JSON.parent.mkdir(parents=True, exist_ok=True)
    QA_JSON.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
