"""Headless Blender 5.3 asset ingestor, normalizer, decimation, pivot alignment,
texture downscaler, GLB exporter, and 4-view turntable QA renderer for YASD 3D.

Usage:
  blender.exe --background --python tools/asset_factory/yasd_ingest.py -- \
    --input path/to/model.glb --name Arch_Door_Leaf \
    --glb-out out.glb --turntable-out turntable.png --qa-json out_qa.json \
    --height-m 2.30 --max-tris 2000 --pivot-mode hinge_left --max-tex-dim 1024
"""
from __future__ import annotations

import argparse
import json
import math
import struct
import sys
import zlib
from pathlib import Path
from typing import Any

import bpy
import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector


def _write_png_rgba(path: Path, width: int, height: int, rgba_bytes: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    stride = width * 4
    raw = bytearray()
    for y in range(height):
        raw.append(0)
        start = y * stride
        raw.extend(rgba_bytes[start : start + stride])

    def _chunk(tag: bytes, payload: bytes) -> bytes:
        return (
            struct.pack(">I", len(payload))
            + tag
            + payload
            + struct.pack(">I", zlib.crc32(tag + payload) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw), level=6)
    png = b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", ihdr) + _chunk(b"IDAT", idat) + _chunk(b"IEND", b"")
    path.write_bytes(png)


def _read_blender_render_rgba(png_path: Path) -> tuple[int, int, np.ndarray]:
    img = bpy.data.images.load(str(png_path), check_existing=False)
    try:
        w, h = int(img.size[0]), int(img.size[1])
        arr = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
        arr = np.flipud(arr)
        rgba = np.clip(np.rint(arr * 255.0), 0, 255).astype(np.uint8)
        return w, h, rgba
    finally:
        bpy.data.images.remove(img)


def parse_args() -> argparse.Namespace:
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []
    ap = argparse.ArgumentParser(description="YASD 3D Headless Blender 5.3 Asset Ingestor")
    ap.add_argument("--input", type=Path, required=True)
    ap.add_argument("--name", required=True)
    ap.add_argument("--glb-out", type=Path, required=True)
    ap.add_argument("--tex-out-dir", type=Path, default=None)
    ap.add_argument("--turntable-out", type=Path, default=None)
    ap.add_argument("--qa-json", type=Path, default=None)
    ap.add_argument("--height-m", type=float, default=None, help="Target vertical height (Blender Z / glTF Y)")
    ap.add_argument("--width-m", type=float, default=None, help="Target horizontal width (Blender X / glTF X)")
    ap.add_argument("--length-m", type=float, default=None, help="Target depth (Blender Y / glTF Z)")
    ap.add_argument("--fit-box", type=str, default=None, help="Target W,H,D in glTF meters (X,Y_up,Z_depth)")
    ap.add_argument("--rot-xyz", type=str, default=None, help="Euler degrees RX,RY,RZ applied before scale/pivot")
    ap.add_argument("--yaw-offset-deg", type=float, default=0.0, help="Rotate around vertical axis before alignment")
    ap.add_argument(
        "--pivot-mode",
        choices=["bottom_center", "center", "hinge_left", "hinge_back"],
        default="bottom_center",
    )
    ap.add_argument("--max-tris", type=int, default=2000)
    ap.add_argument("--preserve-rig", action="store_true", help="Keep armatures, vertex groups, and animations intact")
    ap.add_argument("--bake-vcol-strip-mats", action="store_true", help="Bake Base Color + vertical AO into Col vertex color and strip materials")
    ap.add_argument("--merge-anim", action="append", default=[], help="Append animated glTF clip as NAME=PATH")
    ap.add_argument("--max-tex-dim", type=int, default=1024, help="Clamp max texture width/height (512 or 1024)")
    # ROOT-CAUSE: Exporting uncompressed 1024px PNG base GLBs bloated fallback assets; adding --base-tex-format JPEG shrinks base GLBs while preserving high-res KTX2 sidecars.
    ap.add_argument("--base-tex-format", choices=["AUTO", "JPEG", "WEBP"], default="AUTO", help="Embedded base GLB image format")
    ap.add_argument("--ensure-pbr-normal", action="store_true", help="Synthesize compact 256x256 tangent normal map if Base Color exists without Normal map")
    ap.add_argument("--samples", type=int, default=8)
    return ap.parse_args(argv)


def _reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def _import_asset(path: Path) -> None:
    ext = path.suffix.lower()
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=str(path))
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=str(path))
    elif ext == ".obj":
        if hasattr(bpy.ops.wm, "obj_import"):
            bpy.ops.wm.obj_import(filepath=str(path))
        else:  # pragma: no cover
            bpy.ops.import_scene.obj(filepath=str(path))
    elif ext == ".blend":
        bpy.ops.wm.open_mainfile(filepath=str(path))
    else:
        raise ValueError(f"Unsupported asset extension: {ext}")


def _mesh_tri_count(obj: bpy.types.Object) -> int:
    return sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)


def _world_mesh_bounds(meshes: list[bpy.types.Object]) -> tuple[Vector, Vector, Vector]:
    depsgraph = bpy.context.evaluated_depsgraph_get()
    xs: list[float] = []
    ys: list[float] = []
    zs: list[float] = []
    for obj in meshes:
        eval_obj = obj.evaluated_get(depsgraph)
        me = eval_obj.to_mesh()
        mat = eval_obj.matrix_world
        for v in me.vertices:
            p = mat @ v.co
            xs.append(p.x)
            ys.append(p.y)
            zs.append(p.z)
        eval_obj.to_mesh_clear()
    if not xs:
        return Vector((0, 0, 0)), Vector((0, 0, 0)), Vector((0, 0, 0))
    vmin = Vector((min(xs), min(ys), min(zs)))
    vmax = Vector((max(xs), max(ys), max(zs)))
    return vmin, vmax, vmax - vmin


def _parse_vec3(spec: str | None) -> tuple[float, float, float] | None:
    if not spec:
        return None
    parts = [float(p.strip()) for p in spec.split(",")]
    if len(parts) != 3:
        raise ValueError(f"Expected 3 comma-separated floats, got: {spec}")
    return (parts[0], parts[1], parts[2])


def _is_excluded_helper(obj: bpy.types.Object) -> bool:
    return any(c.name == "glTF_not_exported" for c in getattr(obj, "users_collection", ()))


def _set_armatures_pose_position(mode: str) -> None:
    for obj in bpy.data.objects:
        if obj.type == "ARMATURE" and getattr(obj, "data", None) is not None:
            obj.data.pose_position = mode
    bpy.context.view_layer.update()


def _prepare_static_mesh(name: str, yaw_offset_deg: float, rot_xyz: tuple[float, float, float] | None) -> list[bpy.types.Object]:
    to_delete = [o for o in list(bpy.data.objects) if o.type != "MESH" or _is_excluded_helper(o)]
    meshes = [o for o in list(bpy.data.objects) if o.type == "MESH" and not _is_excluded_helper(o) and len(o.data.polygons) > 0]
    if not meshes:
        raise RuntimeError("No non-empty MESH objects found after import")

    for obj in meshes:
        if obj.data.users > 1:
            obj.data = obj.data.copy()
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    for obj in to_delete:
        bpy.data.objects.remove(obj, do_unlink=True)

    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()

    merged = bpy.context.view_layer.objects.active
    merged.name = name
    merged.data.name = f"{name}_Mesh"
    merged.rotation_mode = "XYZ"
    if rot_xyz is not None:
        rmat = Euler(tuple(math.radians(a) for a in rot_xyz), "XYZ").to_matrix().to_4x4()
        merged.data.transform(rmat)
        merged.data.update()
    if abs(yaw_offset_deg) > 1e-4:
        merged.data.transform(Matrix.Rotation(math.radians(yaw_offset_deg), 4, "Z"))
        merged.data.update()
    return [merged]


def _prepare_rigged_hierarchy(yaw_offset_deg: float, rot_xyz: tuple[float, float, float] | None) -> tuple[list[bpy.types.Object], list[bpy.types.Object]]:
    meshes = [o for o in list(bpy.data.objects) if o.type == "MESH" and not _is_excluded_helper(o) and len(o.data.polygons) > 0]
    if not meshes:
        raise RuntimeError("No non-empty MESH objects found after import")
    roots = [o for o in list(bpy.data.objects) if o.parent is None and not _is_excluded_helper(o) and o.type in ("ARMATURE", "EMPTY", "MESH")]
    if rot_xyz is not None:
        for r in roots:
            r.rotation_mode = "XYZ"
            r.rotation_euler.x += math.radians(rot_xyz[0])
            r.rotation_euler.y += math.radians(rot_xyz[1])
            r.rotation_euler.z += math.radians(rot_xyz[2])
    if abs(yaw_offset_deg) > 1e-4:
        for r in roots:
            r.rotation_mode = "XYZ"
            r.rotation_euler.z += math.radians(yaw_offset_deg)
    bpy.context.view_layer.update()
    return roots, meshes


def _find_material_base_color(mat: bpy.types.Material | None) -> tuple[bpy.types.Image | None, tuple[float, float, float]]:
    if mat is None:
        return None, (0.75, 0.75, 0.75)
    fallback_rgb = tuple(float(c) for c in getattr(mat, "diffuse_color", (0.75, 0.75, 0.75))[:3])
    if not mat.use_nodes or mat.node_tree is None:
        return None, fallback_rgb
    nodes = mat.node_tree.nodes
    bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is not None and "Base Color" in bsdf.inputs:
        bc_in = bsdf.inputs["Base Color"]
        if bc_in.is_linked:
            src_node = bc_in.links[0].from_node
            if src_node.type == "TEX_IMAGE" and getattr(src_node, "image", None) is not None:
                return src_node.image, fallback_rgb
        fallback_rgb = tuple(float(c) for c in bc_in.default_value[:3])
    for n in nodes:
        if n.type == "TEX_IMAGE" and getattr(n, "image", None) is not None:
            nm = n.image.name.lower()
            if not any(tag in nm for tag in ("normal", "rough", "metal", "_arm", "_orm", "bump")):
                return n.image, fallback_rgb
    return None, fallback_rgb


def _bake_vcol_and_strip_materials(meshes: list[bpy.types.Object], vmin: Vector, vmax: Vector) -> None:
    img_cache: dict[str, np.ndarray] = {}
    z_span = max(1e-4, float(vmax.z - vmin.z))
    for obj in meshes:
        me = obj.data
        uv_layer = me.uv_layers.active
        for ca in list(me.color_attributes):
            me.color_attributes.remove(ca)
        col_attr = me.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
        loop_count = len(me.loops)
        rgba = np.ones((loop_count, 4), dtype=np.float32)

        mat_sources: dict[int, tuple[np.ndarray | None, tuple[float, float, float]]] = {}
        mats = list(me.materials) if len(me.materials) > 0 else [None]
        for mi, mat in enumerate(mats):
            img, flat_rgb = _find_material_base_color(mat)
            arr = None
            if img is not None and img.size[0] > 0 and img.size[1] > 0:
                if img.name not in img_cache:
                    w, h = int(img.size[0]), int(img.size[1])
                    img_cache[img.name] = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
                arr = img_cache[img.name]
            mat_sources[mi] = (arr, flat_rgb)

        v_z = np.array([(obj.matrix_world @ v.co).z for v in me.vertices], dtype=np.float32)
        v_ao = 0.78 + 0.22 * np.clip((v_z - float(vmin.z)) / z_span, 0.0, 1.0)
        uvs = uv_layer.data if uv_layer is not None else None

        for poly in me.polygons:
            arr, flat_rgb = mat_sources.get(poly.material_index, mat_sources[0])
            for li in range(poly.loop_start, poly.loop_start + poly.loop_total):
                ao = float(v_ao[me.loops[li].vertex_index])
                if arr is not None and uvs is not None:
                    uv = uvs[li].uv
                    u = float(uv[0]) % 1.0
                    v = float(uv[1]) % 1.0
                    ih, iw, _ = arr.shape
                    px = min(iw - 1, max(0, int(u * iw)))
                    py = min(ih - 1, max(0, int(v * ih)))
                    c = arr[py, px]
                    rgba[li, 0] = min(1.0, float(c[0]) * ao)
                    rgba[li, 1] = min(1.0, float(c[1]) * ao)
                    rgba[li, 2] = min(1.0, float(c[2]) * ao)
                else:
                    rgba[li, 0] = min(1.0, flat_rgb[0] * ao)
                    rgba[li, 1] = min(1.0, flat_rgb[1] * ao)
                    rgba[li, 2] = min(1.0, flat_rgb[2] * ao)

        col_attr.data.foreach_set("color", rgba.reshape(-1))
        me.materials.clear()
        me.update()

    for img in list(bpy.data.images):
        try:
            bpy.data.images.remove(img)
        except Exception:
            pass


def _merge_extra_animations(specs: list[str]) -> None:
    if not specs:
        return
    arm = next((o for o in bpy.data.objects if o.type == "ARMATURE"), None)
    if arm is None:
        raise RuntimeError("--merge-anim requires an ARMATURE in the primary input")
    arm.animation_data_create()
    if arm.animation_data.action is not None:
        arm.animation_data.action = None
    for tr in list(arm.animation_data.nla_tracks):
        arm.animation_data.nla_tracks.remove(tr)
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)

    for spec in specs:
        if "=" not in spec:
            raise ValueError(f"Expected NAME=PATH for --merge-anim, got: {spec}")
        clip_name, path_str = spec.split("=", 1)
        clip_name = clip_name.strip()
        anim_path = Path(path_str.strip()).resolve()
        before_objs = set(bpy.data.objects)
        before_actions = set(bpy.data.actions)
        before_mats = set(bpy.data.materials)
        before_images = set(bpy.data.images)
        _import_asset(anim_path)
        new_objs = [o for o in bpy.data.objects if o not in before_objs]
        new_actions = [a for a in bpy.data.actions if a not in before_actions]
        new_mats = [m for m in bpy.data.materials if m not in before_mats]
        new_images = [i for i in bpy.data.images if i not in before_images]
        new_arm = next((o for o in new_objs if o.type == "ARMATURE" and o.animation_data and o.animation_data.action), None)
        src_act = new_arm.animation_data.action if new_arm is not None else (new_actions[0] if new_actions else None)
        if src_act is not None:
            for existing in list(bpy.data.actions):
                if existing.name == clip_name:
                    existing.name = f"__stale_{clip_name}_{existing.as_pointer()}"
            src_act.name = f"__tmp_src_{clip_name}"
            act = src_act.copy()
            act.name = clip_name
            act.use_fake_user = True
            track = arm.animation_data.nla_tracks.new()
            track.name = clip_name
            start_frame = int(round(act.frame_range[0])) if hasattr(act, "frame_range") else 1
            strip = track.strips.new(clip_name, start_frame, act)
            strip.name = clip_name
        for o in new_objs:
            bpy.data.objects.remove(o, do_unlink=True)
        for a in new_actions:
            if a.users == 0:
                bpy.data.actions.remove(a)
        for m in new_mats:
            if m.users == 0:
                bpy.data.materials.remove(m)
        for im in new_images:
            if im.users == 0:
                bpy.data.images.remove(im)
    bpy.context.view_layer.update()


def _compute_uniform_scale(size: Vector, height_m: float | None, width_m: float | None, length_m: float | None) -> float:
    if height_m and size.z > 1e-6:
        return height_m / size.z
    if width_m and size.x > 1e-6:
        return width_m / size.x
    if length_m and size.y > 1e-6:
        return length_m / size.y
    return 1.0


def _compute_pivot_shift(vmin: Vector, vmax: Vector, pivot_mode: str) -> Vector:
    cx = 0.5 * (vmin.x + vmax.x)
    cy = 0.5 * (vmin.y + vmax.y)
    cz = 0.5 * (vmin.z + vmax.z)
    if pivot_mode == "center":
        return Vector((-cx, -cy, -cz))
    if pivot_mode == "hinge_left":
        return Vector((-vmin.x, -cy, -vmin.z))
    if pivot_mode == "hinge_back":
        return Vector((-cx, -vmin.y, -vmin.z))
    return Vector((-cx, -cy, -vmin.z))


def _decimate_meshes(meshes: list[bpy.types.Object], max_tris: int, preserve_rig: bool) -> tuple[int, int]:
    tris_in = sum(_mesh_tri_count(m) for m in meshes)
    if not preserve_rig:
        for obj in meshes:
            bm = bmesh.new()
            bm.from_mesh(obj.data)
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
            bm.to_mesh(obj.data)
            bm.free()
            obj.data.update()
    if max_tris > 0:
        for _pass in range(4):
            cur_tris = sum(_mesh_tri_count(m) for m in meshes)
            if cur_tris <= int(max_tris * 1.12):
                break
            ratio = max(0.08, min(0.95, float(max_tris) / float(cur_tris)))
            for obj in meshes:
                bpy.ops.object.select_all(action="DESELECT")
                obj.select_set(True)
                bpy.context.view_layer.objects.active = obj
                mod = obj.modifiers.new(name="BudgetDecimate", type="DECIMATE")
                mod.ratio = ratio
                bpy.ops.object.modifier_apply(modifier=mod.name)

    for obj in meshes:
        for poly in obj.data.polygons:
            poly.use_smooth = True
        if not preserve_rig:
            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            try:
                wn = obj.modifiers.new(name="WeightedNormals", type="WEIGHTED_NORMAL")
                wn.keep_sharp = True
                bpy.ops.object.modifier_apply(modifier=wn.name)
            except Exception:
                pass
    tris_out = sum(_mesh_tri_count(m) for m in meshes)
    return tris_in, tris_out


def _clamp_textures(max_tex_dim: int, tex_out_dir: Path | None, asset_name: str) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    if tex_out_dir is not None:
        tex_out_dir.mkdir(parents=True, exist_ok=True)
    for img in bpy.data.images:
        w, h = int(img.size[0]), int(img.size[1])
        if w <= 0 or h <= 0:
            continue
        if max_tex_dim > 0 and (w > max_tex_dim or h > max_tex_dim):
            scale = float(max_tex_dim) / float(max(w, h))
            nw = max(4, int(round(w * scale)))
            nh = max(4, int(round(h * scale)))
            img.scale(nw, nh)
            w, h = nw, nh
        if tex_out_dir is not None:
            safe_name = "".join(c if c.isalnum() or c in "-_" else "_" for c in img.name)
            out_img = tex_out_dir / f"{asset_name}_{safe_name}.png"
            try:
                arr = np.array(img.pixels[:], dtype=np.float32).reshape((h, w, 4))
                arr = np.flipud(arr)
                rgba = np.clip(np.rint(arr * 255.0), 0, 255).astype(np.uint8)
                _write_png_rgba(out_img, w, h, rgba.tobytes())
            except Exception:
                pass
        try:
            img.pack()
        except Exception:
            pass
        records.append({"name": img.name, "width": w, "height": h})
    return records


def _ensure_pbr_normal_maps(meshes: list[bpy.types.Object], asset_name: str, target_dim: int = 256) -> None:
    seen_mats: set[str] = set()
    for obj in meshes:
        for mat in obj.data.materials:
            if mat is None or mat.name in seen_mats:
                continue
            seen_mats.add(mat.name)
            if not mat.use_nodes or mat.node_tree is None:
                continue
            nodes = mat.node_tree.nodes
            links = mat.node_tree.links
            bsdf = next((n for n in nodes if n.type == "BSDF_PRINCIPLED"), None)
            if bsdf is None or "Normal" not in bsdf.inputs or bsdf.inputs["Normal"].is_linked:
                continue
            base_img, _ = _find_material_base_color(mat)
            if base_img is None or base_img.size[0] <= 0 or base_img.size[1] <= 0:
                continue
            w, h = int(base_img.size[0]), int(base_img.size[1])
            arr = np.array(base_img.pixels[:], dtype=np.float32).reshape((h, w, 4))
            while w > target_dim or h > target_dim:
                arr = arr[::2, ::2, :]
                h, w = arr.shape[0], arr.shape[1]
            lum = 0.2126 * arr[:, :, 0] + 0.7152 * arr[:, :, 1] + 0.0722 * arr[:, :, 2]
            dx = (np.roll(lum, -1, axis=1) - np.roll(lum, 1, axis=1)) * 2.2
            dy = (np.roll(lum, -1, axis=0) - np.roll(lum, 1, axis=0)) * 2.2
            nx = -dx
            ny = -dy
            nz = np.ones_like(lum)
            inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
            rgba = np.ones((h, w, 4), dtype=np.float32)
            rgba[:, :, 0] = np.clip(0.5 + 0.5 * nx * inv_len, 0.0, 1.0)
            rgba[:, :, 1] = np.clip(0.5 + 0.5 * ny * inv_len, 0.0, 1.0)
            rgba[:, :, 2] = np.clip(0.5 + 0.5 * nz * inv_len, 0.0, 1.0)
            nimg = bpy.data.images.new(name=f"{asset_name}_normal_{w}", width=w, height=h, alpha=False)
            nimg.colorspace_settings.name = "Non-Color"
            nimg.pixels.foreach_set(rgba.reshape(-1))
            nimg.pack()
            tex_node = nodes.new("ShaderNodeTexImage")
            tex_node.image = nimg
            tex_node.interpolation = "Linear"
            nmap = nodes.new("ShaderNodeNormalMap")
            nmap.inputs["Strength"].default_value = 0.65
            links.new(tex_node.outputs["Color"], nmap.inputs["Color"])
            links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])


def _look_at(cam_obj: bpy.types.Object, eye: Vector, target: Vector) -> None:
    cam_obj.location = eye
    direction = (target - eye).normalized()
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def _render_turntable(meshes: list[bpy.types.Object], out_png: Path, samples: int) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = max(4, samples)
    try:
        scene.cycles.use_denoising = True
    except Exception:
        pass
    scene.render.image_settings.file_format = "PNG"
    scene.render.resolution_x = 384
    scene.render.resolution_y = 288

    world = bpy.data.worlds.new("YasdQaStudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.12, 0.14, 0.18, 1.0)
        bg.inputs["Strength"].default_value = 1.6

    key_data = bpy.data.lights.new(name="KeyLight", type="SUN")
    key_data.energy = 2.8
    key_obj = bpy.data.objects.new(name="KeyLight", object_data=key_data)
    key_obj.rotation_euler = Euler((math.radians(50), 0.0, math.radians(-38)), "XYZ")
    scene.collection.objects.link(key_obj)

    fill_data = bpy.data.lights.new(name="FillLight", type="SUN")
    fill_data.energy = 1.2
    fill_obj = bpy.data.objects.new(name="FillLight", object_data=fill_data)
    fill_obj.rotation_euler = Euler((math.radians(65), 0.0, math.radians(145)), "XYZ")
    scene.collection.objects.link(fill_obj)

    cam_data = bpy.data.cameras.new(name="StudioCam")
    cam_data.lens = 38.0
    cam_obj = bpy.data.objects.new(name="StudioCam", object_data=cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    vmin, vmax, size = _world_mesh_bounds(meshes)
    center = (vmin + vmax) * 0.5
    radius = max(0.35, size.length * 0.5)
    dist = radius * 2.35

    views = [
        ("front34", center + Vector((dist * 0.72, -dist * 0.72, dist * 0.34))),
        ("rear34", center + Vector((-dist * 0.72, dist * 0.72, dist * 0.34))),
        ("side", center + Vector((dist * 1.05, 0.0, dist * 0.14))),
        ("top34", center + Vector((0.0, -dist * 0.35, dist * 1.05))),
    ]

    tmp_dir = out_png.parent / f".{out_png.stem}_views"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    panels: list[np.ndarray] = []
    for label, eye in views:
        _look_at(cam_obj, eye, center)
        vp = tmp_dir / f"{label}.png"
        scene.render.filepath = str(vp)
        bpy.ops.render.render(write_still=True)
        _, _, rgba = _read_blender_render_rgba(vp)
        panels.append(rgba)
        vp.unlink(missing_ok=True)
    try:
        tmp_dir.rmdir()
    except OSError:
        pass

    grid = np.vstack([np.hstack([panels[0], panels[1]]), np.hstack([panels[2], panels[3]])])
    gh, gw, _ = grid.shape
    _write_png_rgba(out_png, gw, gh, grid.tobytes())


def main() -> int:
    args = parse_args()
    _reset_scene()
    _import_asset(args.input.resolve())
    rot_xyz = _parse_vec3(args.rot_xyz)
    fit_box = _parse_vec3(args.fit_box)

    if args.preserve_rig:
        _merge_extra_animations(args.merge_anim)
        roots, meshes = _prepare_rigged_hierarchy(args.yaw_offset_deg, rot_xyz)
        _set_armatures_pose_position("REST")
    else:
        meshes = _prepare_static_mesh(args.name, args.yaw_offset_deg, rot_xyz)
        roots = meshes

    _, _, size0 = _world_mesh_bounds(meshes)
    if fit_box is not None:
        fw, fh, fd = fit_box
        sx = fw / max(1e-6, size0.x)
        sy = fd / max(1e-6, size0.y)
        sz = fh / max(1e-6, size0.z)
        for r in roots:
            r.scale = (r.scale.x * sx, r.scale.y * sy, r.scale.z * sz)
        if not args.preserve_rig:
            bpy.ops.object.select_all(action="DESELECT")
            for r in roots:
                r.select_set(True)
            bpy.context.view_layer.objects.active = roots[0]
            bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        bpy.context.view_layer.update()
    else:
        scale_f = _compute_uniform_scale(size0, args.height_m, args.width_m, args.length_m)
        if abs(scale_f - 1.0) > 1e-5:
            for r in roots:
                r.scale = (r.scale.x * scale_f, r.scale.y * scale_f, r.scale.z * scale_f)
            if not args.preserve_rig:
                bpy.ops.object.select_all(action="DESELECT")
                for r in roots:
                    r.select_set(True)
                bpy.context.view_layer.objects.active = roots[0]
                bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
            bpy.context.view_layer.update()

    vmin, vmax, _ = _world_mesh_bounds(meshes)
    shift = _compute_pivot_shift(vmin, vmax, args.pivot_mode)
    for r in roots:
        r.location = r.location + shift
    if not args.preserve_rig:
        bpy.ops.object.select_all(action="DESELECT")
        for r in roots:
            r.select_set(True)
        bpy.context.view_layer.objects.active = roots[0]
        bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
    bpy.context.view_layer.update()

    tris_in, tris_out = _decimate_meshes(meshes, args.max_tris, args.preserve_rig)
    vmin_f, vmax_f, size_f = _world_mesh_bounds(meshes)
    if args.bake_vcol_strip_mats:
        _bake_vcol_and_strip_materials(meshes, vmin_f, vmax_f)
        textures = []
    else:
        textures = _clamp_textures(args.max_tex_dim, args.tex_out_dir.resolve() if args.tex_out_dir else None, args.name)
        if args.ensure_pbr_normal:
            _ensure_pbr_normal_maps(meshes, args.name)
            textures = [
                {"name": img.name, "width": int(img.size[0]), "height": int(img.size[1])}
                for img in bpy.data.images
                if int(img.size[0]) > 0 and int(img.size[1]) > 0
            ]

    # ROOT-CAUSE: Applying --base-tex-format JPEG and export_jpeg_quality=85 keeps base fallback GLBs compact on disk.
    glb_p = args.glb_out.resolve()
    glb_p.parent.mkdir(parents=True, exist_ok=True)
    rna_props = bpy.ops.export_scene.gltf.get_rna_type().properties
    export_kwargs: dict[str, Any] = {
        "filepath": str(glb_p),
        "export_format": "GLB",
        "export_normals": True,
        "export_texcoords": True,
        "export_materials": "NONE" if args.bake_vcol_strip_mats else "EXPORT",
        "export_animations": bool(args.preserve_rig),
        "export_apply": not bool(args.preserve_rig),
    }
    if not args.bake_vcol_strip_mats and args.base_tex_format != "AUTO":
        if "export_image_format" in rna_props:
            export_kwargs["export_image_format"] = args.base_tex_format
        if args.base_tex_format == "JPEG" and "export_jpeg_quality" in rna_props:
            export_kwargs["export_jpeg_quality"] = 85
    if args.preserve_rig and args.merge_anim:
        if "export_animation_mode" in rna_props:
            export_kwargs["export_animation_mode"] = "NLA_TRACKS"
        elif "export_nla_strips" in rna_props:
            export_kwargs["export_nla_strips"] = True
        if "export_anim_single_armature" in rna_props:
            export_kwargs["export_anim_single_armature"] = True
    if args.preserve_rig:
        _set_armatures_pose_position("POSE")
    bpy.ops.export_scene.gltf(**export_kwargs)

    if args.turntable_out is not None:
        if args.preserve_rig:
            _set_armatures_pose_position("REST")
        if args.bake_vcol_strip_mats:
            mat = bpy.data.materials.new(name="VColPreview")
            mat.use_nodes = True
            nt = mat.node_tree
            bsdf = nt.nodes.get("Principled BSDF")
            attr = nt.nodes.new("ShaderNodeAttribute")
            attr.attribute_name = "Col"
            if bsdf is not None:
                nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
                bsdf.inputs["Roughness"].default_value = 0.55
            for m in meshes:
                m.data.materials.append(mat)
        _render_turntable(meshes, args.turntable_out.resolve(), args.samples)
        if args.bake_vcol_strip_mats:
            for m in meshes:
                m.data.materials.clear()

    bones = sum(len(o.data.bones) for o in bpy.data.objects if o.type == "ARMATURE")
    anims = [a.name for a in bpy.data.actions]
    receipt: dict[str, Any] = {
        "input": str(args.input),
        "name": args.name,
        "tris_in": tris_in,
        "tris_out": tris_out,
        "bounds_min_m": [round(v, 4) for v in vmin_f],
        "bounds_max_m": [round(v, 4) for v in vmax_f],
        "size_m": [round(v, 4) for v in size_f],
        "pivot_mode": args.pivot_mode,
        "preserve_rig": bool(args.preserve_rig),
        "bones": bones,
        "animations": anims,
        "textures": textures,
        "glb_out": str(glb_p),
        "glb_bytes": glb_p.stat().st_size if glb_p.is_file() else 0,
    }
    if args.qa_json is not None:
        args.qa_json.parent.mkdir(parents=True, exist_ok=True)
        args.qa_json.write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(receipt))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
