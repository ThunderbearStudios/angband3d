"""Headless Blender 5.3 Mixamo rig/animation transfer + decimation helper for A-pose humanoids.

Decimates and normalizes a static textured humanoid GLB (`--max-tris`, `--height-m`, `--max-tex-dim 512`),
transfers bone vertex weights from a canonical Mixamo donor GLB (`characters/guard.glb`) via Closest-Surface
Nearest Interpolated Data Transfer, copies Idle/Walk/Run/Attack/Death actions, exports Float32 GLB, and
renders a 4-view posed QA turntable PNG so deformation quality can be verified before keeping the rig.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Euler, Matrix, Vector


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", type=Path, required=True)
    ap.add_argument("--donor", type=Path, required=True)
    ap.add_argument("--name", required=True)
    ap.add_argument("--glb-out", type=Path, required=True)
    ap.add_argument("--turntable-out", type=Path, required=True)
    ap.add_argument("--height-m", type=float, default=1.82)
    ap.add_argument("--max-tris", type=int, default=3600)
    ap.add_argument("--max-tex-dim", type=int, default=512)
    ap.add_argument("--samples", type=int, default=4)
    return ap.parse_args(argv)


def _world_bounds(meshes: list[bpy.types.Object]) -> tuple[Vector, Vector, Vector]:
    depsgraph = bpy.context.evaluated_depsgraph_get()
    xs, ys, zs = [], [], []
    for obj in meshes:
        ev = obj.evaluated_get(depsgraph)
        me = ev.to_mesh()
        m = ev.matrix_world
        for v in me.vertices:
            p = m @ v.co
            xs.append(p.x); ys.append(p.y); zs.append(p.z)
        ev.to_mesh_clear()
    if not xs:
        return Vector(), Vector(), Vector()
    vmin = Vector((min(xs), min(ys), min(zs)))
    vmax = Vector((max(xs), max(ys), max(zs)))
    return vmin, vmax, vmax - vmin


def main() -> int:
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    # 1. Import target static humanoid, merge, normalize to canonical donor height_m @ bottom_center
    bpy.ops.import_scene.gltf(filepath=str(args.input.resolve()))
    target_meshes = [o for o in list(bpy.data.objects) if o.type == "MESH" and len(o.data.polygons) > 0]
    for o in list(bpy.data.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)
    for o in target_meshes:
        bpy.ops.object.select_all(action="DESELECT")
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in target_meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = target_meshes[0]
    if len(target_meshes) > 1:
        bpy.ops.object.join()
    target = bpy.context.view_layer.objects.active
    target.name = args.name

    # Decimate before rigging so vertex weight transfer is clean and fast
    tris_in = sum(max(1, len(p.vertices) - 2) for p in target.data.polygons)
    if args.max_tris > 0 and tris_in > args.max_tris:
        mod = target.modifiers.new(name="BudgetDecimate", type="DECIMATE")
        mod.ratio = max(0.01, min(0.99, float(args.max_tris) / float(tris_in)))
        bpy.ops.object.modifier_apply(modifier=mod.name)
    for poly in target.data.polygons:
        poly.use_smooth = True

    vmin, vmax, size = _world_bounds([target])
    s = args.height_m / max(1e-5, size.z)
    target.scale = (s, s, s)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    vmin, vmax, size = _world_bounds([target])
    target.location = Vector((-0.5 * (vmin.x + vmax.x), -0.5 * (vmin.y + vmax.y), -vmin.z))
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    # 2. Import donor Mixamo rig + mesh
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(args.donor.resolve()))
    donor_objs = [o for o in bpy.data.objects if o not in before]
    donor_arm = next((o for o in donor_objs if o.type == "ARMATURE"), None)
    donor_meshes = [o for o in donor_objs if o.type == "MESH" and len(o.data.polygons) > 0]
    if donor_arm is None or not donor_meshes:
        raise RuntimeError("Donor missing armature or mesh")

    donor_arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    dvmin, dvmax, dsize = _world_bounds(donor_meshes)
    dscale = args.height_m / max(1e-5, dsize.z)
    donor_arm.scale = (donor_arm.scale.x * dscale, donor_arm.scale.y * dscale, donor_arm.scale.z * dscale)
    bpy.context.view_layer.update()
    dvmin2, dvmax2, _ = _world_bounds(donor_meshes)
    donor_arm.location += Vector((-0.5 * (dvmin2.x + dvmax2.x), -0.5 * (dvmin2.y + dvmax2.y), -dvmin2.z))
    bpy.context.view_layer.update()

    # Merge donor meshes temporarily so Data Transfer reads one clean surface
    bpy.ops.object.select_all(action="DESELECT")
    for dm in donor_meshes:
        dm.select_set(True)
    bpy.context.view_layer.objects.active = donor_meshes[0]
    if len(donor_meshes) > 1:
        bpy.ops.object.join()
    donor_surf = bpy.context.view_layer.objects.active

    # 3. Create vertex groups on target matching donor bones and transfer weights
    for bone in donor_arm.data.bones:
        if bone.name not in target.vertex_groups:
            target.vertex_groups.new(name=bone.name)
    bpy.ops.object.select_all(action="DESELECT")
    target.select_set(True)
    bpy.context.view_layer.objects.active = target
    dt = target.modifiers.new(name="TransferWeights", type="DATA_TRANSFER")
    dt.object = donor_surf
    dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}
    dt.vert_mapping = "POLYINTERP_NEAREST"
    bpy.ops.object.modifier_apply(modifier=dt.name)

    # Remove donor mesh & stray empties; parent target cleanly to donor_arm
    bpy.data.objects.remove(donor_surf, do_unlink=True)
    for o in list(donor_objs):
        if o != donor_arm and o in set(bpy.data.objects):
            try:
                bpy.data.objects.remove(o, do_unlink=True)
            except Exception:
                pass
    target.parent = donor_arm
    arm_mod = target.modifiers.new(name="Armature", type="ARMATURE")
    arm_mod.object = donor_arm

    # 4. Clamp textures to 512px
    for img in bpy.data.images:
        w, h = int(img.size[0]), int(img.size[1])
        if w > args.max_tex_dim or h > args.max_tex_dim:
            sc = float(args.max_tex_dim) / float(max(w, h))
            img.scale(max(4, int(round(w * sc))), max(4, int(round(h * sc))))
        try:
            img.pack()
        except Exception:
            pass

    donor_arm.data.pose_position = "POSE"
    bpy.context.view_layer.update()

    # Export GLB with NLA tracks intact
    out_p = args.glb_out.resolve()
    out_p.parent.mkdir(parents=True, exist_ok=True)
    rna_props = bpy.ops.export_scene.gltf.get_rna_type().properties
    kw = {
        "filepath": str(out_p),
        "export_format": "GLB",
        "export_normals": True,
        "export_texcoords": True,
        "export_materials": "EXPORT",
        "export_animations": True,
        "export_apply": False,
    }
    if "export_image_format" in rna_props:
        kw["export_image_format"] = "JPEG"
    if "export_jpeg_quality" in rna_props:
        kw["export_jpeg_quality"] = 85
    if "export_animation_mode" in rna_props:
        kw["export_animation_mode"] = "NLA_TRACKS"
    bpy.ops.export_scene.gltf(**kw)

    # Render posed Idle frame turntable to visually verify deformation
    scene.frame_set(12)
    bpy.context.view_layer.update()
    from yasd_ingest import _render_turntable
    _render_turntable([target], args.turntable_out.resolve(), args.samples)

    tris_out = sum(max(1, len(p.vertices) - 2) for p in target.data.polygons)
    print(json.dumps({"name": args.name, "tris_out": tris_out, "bones": len(donor_arm.data.bones), "anims": [a.name for a in bpy.data.actions], "glb_bytes": out_p.stat().st_size}))
    return 0


if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    raise SystemExit(main())
