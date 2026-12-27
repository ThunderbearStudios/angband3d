"""Procedural Blender 5.3 Sculpted 4-Family Architecture & Mechanism Kit Generator.

Generates 19 ultra-compact, Float32, beveled, box-UV-mapped, vertex-AO-baked GLB
meshes across all 4 architectural families + 7 shared dungeon mechanisms (<1.8 MB total,
0 embedded textures — runtime attaches existing KTX2 PBR materials), plus a Cycles
contact sheet PNG in assets_src/qa/arch_kits_contact_sheet.png.

Usage:
  blender.exe --background --python tools/asset_factory/build_realm_arch_kits.py
"""
from __future__ import annotations

import json
import math
import struct
import zlib
from pathlib import Path
from typing import Callable

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

REPO_ROOT = Path(__file__).resolve().parents[2]
KITS_ROOT = REPO_ROOT / "server" / "public" / "assets" / "models" / "kits"
QA_PNG = REPO_ROOT / "assets_src" / "qa" / "arch_kits_contact_sheet.png"
QA_JSON = REPO_ROOT / "assets_src" / "qa" / "arch_kits_qa.json"


def to_blender(tx: float, ty: float, tz: float) -> Vector:
    """Map Three.js local (x, y_up, z_fwd) -> Blender Z-up so glTF Y-up export lands at (tx, ty, tz)."""
    return Vector((tx, -tz, ty))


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


class KitBuilder:
    """Accumulates tagged bmesh parts with metric UVs, edge bevels, and baked vertex AO."""

    def __init__(self, name: str, y_min: float = 0.0, y_max: float = 3.0, uv_scale: float = 0.5, rotate_uv_90: bool = False) -> None:
        self.name = name
        self.y_min = y_min
        self.y_max = y_max
        self.uv_scale = uv_scale
        self.rotate_uv_90 = rotate_uv_90
        self.bm = bmesh.new()
        self.col_layer = self.bm.loops.layers.color.new("Col")
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")
        self._face_colors: list[tuple[bmesh.types.BMFace, tuple[float, float, float]]] = []

    def _tag_new_faces(self, prev_count: int, color: tuple[float, float, float]) -> list[bmesh.types.BMFace]:
        faces = list(self.bm.faces)[prev_count:]
        for f in faces:
            self._face_colors.append((f, color))
        return faces

    def add_box(
        self,
        pos: tuple[float, float, float],
        size: tuple[float, float, float],
        color: tuple[float, float, float],
        rot_deg: tuple[float, float, float] = (0.0, 0.0, 0.0),
        bevel: float = 0.014,
    ) -> None:
        prev_faces = len(self.bm.faces)
        ret = bmesh.ops.create_cube(self.bm, size=1.0)
        verts = ret["verts"]
        sx, sy, sz = size
        smat = Matrix.Diagonal((sx, sz, sy, 1.0))
        rx, ry, rz = [math.radians(a) for a in rot_deg]
        rmat = Euler((rx, -rz, ry), "XYZ").to_matrix().to_4x4()
        tmat = Matrix.Translation(to_blender(*pos))
        xform = tmat @ rmat @ smat
        bmesh.ops.transform(self.bm, matrix=xform, verts=verts)

        if bevel > 0.001:
            edges = list({e for v in verts for e in v.link_edges})
            bmesh.ops.bevel(
                self.bm,
                geom=edges,
                offset=min(bevel, min(sx, sy, sz) * 0.28),
                segments=1,
                affect="EDGES",
                clamp_overlap=True,
            )
        self._tag_new_faces(prev_faces, color)

    def add_frustum(
        self,
        pos: tuple[float, float, float],
        r_bottom: float,
        r_top: float,
        height: float,
        segs: int,
        color: tuple[float, float, float],
        rot_deg: tuple[float, float, float] = (0.0, 0.0, 0.0),
        bevel: float = 0.0,
    ) -> None:
        prev_faces = len(self.bm.faces)
        n_segs = max(4, int(segs))
        ret = bmesh.ops.create_cone(
            self.bm,
            cap_ends=True,
            cap_tris=False,
            segments=n_segs,
            radius1=max(0.002, r_bottom),
            radius2=max(0.002, r_top),
            depth=max(0.005, height),
        )
        verts = ret["verts"]
        rx, ry, rz = [math.radians(a) for a in rot_deg]
        rmat = Euler((rx, -rz, ry), "XYZ").to_matrix().to_4x4()
        tmat = Matrix.Translation(to_blender(*pos))
        bmesh.ops.transform(self.bm, matrix=tmat @ rmat, verts=verts)
        if bevel > 0.001:
            cap_edges = list({e for v in verts for e in v.link_edges if len(e.link_faces) == 2})
            bmesh.ops.bevel(
                self.bm,
                geom=cap_edges,
                offset=min(bevel, min(r_bottom, r_top, height) * 0.25),
                segments=1,
                affect="EDGES",
                clamp_overlap=True,
            )
        self._tag_new_faces(prev_faces, color)

    def add_lathe(
        self,
        profile_ry: list[tuple[float, float]],
        segs: int,
        pos: tuple[float, float, float],
        color: tuple[float, float, float],
        rot_deg: tuple[float, float, float] = (0.0, 0.0, 0.0),
    ) -> None:
        """Revolve (radius, y_threejs) profile around vertical axis."""
        n_segs = max(6, int(segs))
        prev_faces = len(self.bm.faces)
        rx, ry, rz = [math.radians(a) for a in rot_deg]
        rmat = Euler((rx, -rz, ry), "XYZ").to_matrix().to_4x4()
        tmat = Matrix.Translation(to_blender(*pos))
        xform = tmat @ rmat

        lathe_rows = []
        for r, ty in profile_ry:
            if r <= 1e-4:
                v = self.bm.verts.new(xform @ to_blender(0.0, ty, 0.0))
                lathe_rows.append([v])
            else:
                row_verts = []
                for i in range(n_segs):
                    ang = (float(i) / float(n_segs)) * math.pi * 2.0
                    v = self.bm.verts.new(xform @ to_blender(math.cos(ang) * r, ty, math.sin(ang) * r))
                    row_verts.append(v)
                lathe_rows.append(row_verts)

        for k in range(len(lathe_rows) - 1):
            a = lathe_rows[k]
            b = lathe_rows[k + 1]
            if len(a) == 1 and len(b) == n_segs:
                for i in range(n_segs):
                    try:
                        self.bm.faces.new((a[0], b[(i + 1) % n_segs], b[i]))
                    except ValueError:
                        pass
            elif len(a) == n_segs and len(b) == 1:
                for i in range(n_segs):
                    try:
                        self.bm.faces.new((a[i], a[(i + 1) % n_segs], b[0]))
                    except ValueError:
                        pass
            elif len(a) == n_segs and len(b) == n_segs:
                for i in range(n_segs):
                    ni = (i + 1) % n_segs
                    try:
                        self.bm.faces.new((a[i], a[ni], b[ni], b[i]))
                    except ValueError:
                        pass
        self._tag_new_faces(prev_faces, color)

    def add_boulder(
        self,
        pos: tuple[float, float, float],
        scale: tuple[float, float, float],
        seed: int,
        color: tuple[float, float, float],
        subdiv: int = 1,
    ) -> None:
        prev_faces = len(self.bm.faces)
        ret = bmesh.ops.create_icosphere(self.bm, subdivisions=subdiv, radius=0.5)
        verts = ret["verts"]
        sx, sy, sz = scale
        tmat = Matrix.Translation(to_blender(*pos))
        for v in verts:
            p = v.co
            n1 = math.sin(p.x * 7.3 + seed * 1.7) * math.cos(p.y * 6.1 - seed * 0.9)
            n2 = math.sin(p.z * 8.7 + seed * 2.3)
            disp = 0.84 + 0.20 * n1 + 0.12 * n2
            v.co = tmat @ Vector((p.x * sx * disp, p.y * sz * disp, p.z * sy * disp))
        self._tag_new_faces(prev_faces, color)

    def add_strand(
        self,
        p0: tuple[float, float, float],
        p1: tuple[float, float, float],
        sag: float,
        thickness: float,
        segs: int,
        color: tuple[float, float, float],
    ) -> None:
        """Build a thin 3-sided triangular catenary silk ribbon between p0 and p1."""
        n_segs = max(2, int(segs))
        prev_faces = len(self.bm.faces)
        a = Vector(p0)
        b = Vector(p1)
        strand_rows = []
        for s in range(n_segs + 1):
            t = float(s) / float(n_segs)
            pt = a.lerp(b, t)
            pt.y -= sag * 4.0 * t * (1.0 - t)
            row_verts = []
            for k in range(3):
                ang = (float(k) / 3.0) * math.pi * 2.0
                ox = math.cos(ang) * thickness
                oy = math.sin(ang) * thickness
                row_verts.append(self.bm.verts.new(to_blender(pt.x + ox, pt.y + oy, pt.z + ox * 0.4)))
            strand_rows.append(row_verts)
        for s in range(n_segs):
            r0, r1 = strand_rows[s], strand_rows[s + 1]
            for k in range(3):
                nk = (k + 1) % 3
                try:
                    self.bm.faces.new((r0[k], r0[nk], r1[nk], r1[k]))
                except ValueError:
                    pass
        self._tag_new_faces(prev_faces, color)

    def finalize_object(self, max_tris: int = 1800) -> bpy.types.Object:
        bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        self.bm.faces.ensure_lookup_table()
        span_y = max(0.25, self.y_max - self.y_min)

        for f, rgb in self._face_colors:
            if not f.is_valid:
                continue
            f.smooth = True
            n = f.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for loop in f.loops:
                co = loop.vert.co
                if az >= ax and az >= ay:
                    u, v = co.x * self.uv_scale, co.y * self.uv_scale
                elif ax >= ay:
                    u, v = co.y * self.uv_scale, co.z * self.uv_scale
                else:
                    u, v = co.x * self.uv_scale, co.z * self.uv_scale
                if self.rotate_uv_90:
                    u, v = v, -u
                loop[self.uv_layer].uv = (u, v)

                ty = co.z
                norm_y = max(0.0, min(1.0, (ty - self.y_min) / span_y))
                ao = 0.62 + 0.38 * (norm_y ** 0.65)
                if n.z < -0.35:
                    ao *= 0.80
                r = max(0.0, min(1.0, rgb[0] * ao))
                g = max(0.0, min(1.0, rgb[1] * ao))
                b = max(0.0, min(1.0, rgb[2] * ao))
                loop[self.col_layer] = (r, g, b, 1.0)

        bmesh.ops.triangulate(self.bm, faces=list(self.bm.faces))
        mesh = bpy.data.meshes.new(f"{self.name}_Mesh")
        self.bm.to_mesh(mesh)
        self.bm.free()

        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        tris = sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)
        if tris > max_tris > 0:
            bpy.ops.object.select_all(action="DESELECT")
            obj.select_set(True)
            bpy.context.view_layer.objects.active = obj
            mod = obj.modifiers.new(name="BudgetDecimate", type="DECIMATE")
            mod.ratio = max(0.05, min(0.99, float(max_tris) / float(tris)))
            bpy.ops.object.modifier_apply(modifier=mod.name)
        for p in obj.data.polygons:
            p.use_smooth = True
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        es = obj.modifiers.new(name="EdgeSplitSharp", type="EDGE_SPLIT")
        es.use_edge_angle = True
        es.split_angle = math.radians(38.0)
        es.use_edge_sharp = True
        bpy.ops.object.modifier_apply(modifier=es.name)
        return obj


def build_door_frame(family: str) -> KitBuilder:
    kb = KitBuilder(f"{family}_door_frame", 0.0, 3.06, 0.48)
    stone = (0.82, 0.80, 0.76)
    trim = (0.70, 0.68, 0.65)
    iron = (0.24, 0.24, 0.26)
    wood = (0.62, 0.44, 0.28)
    gold = (0.86, 0.70, 0.34)

    if family == "iron_gothic":
        for sx in (-1, 1):
            kb.add_box((sx * 0.85, 0.14, 0.0), (0.34, 0.28, 0.96), trim, bevel=0.018)
            kb.add_box((sx * 0.85, 1.24, 0.0), (0.28, 1.94, 0.88), stone, bevel=0.016)
            kb.add_box((sx * 0.84, 2.26, 0.0), (0.34, 0.14, 0.94), trim, bevel=0.016)
        kb.add_box((0.0, 2.74, 0.0), (2.00, 0.62, 0.86), trim, bevel=0.014)
        kb.add_box((-0.44, 2.48, 0.0), (0.76, 0.30, 0.94), stone, (0, 0, 20), bevel=0.016)
        kb.add_box((0.44, 2.48, 0.0), (0.76, 0.30, 0.94), stone, (0, 0, -20), bevel=0.016)
        kb.add_box((0.0, 2.62, 0.0), (0.28, 0.36, 0.98), (0.90, 0.88, 0.84), bevel=0.018)
        kb.add_box((0.0, -0.01, 0.0), (1.46, 0.08, 0.92), trim, bevel=0.012)
        for hy in (0.55, 1.75):
            kb.add_box((-0.71, hy, 0.04), (0.10, 0.14, 0.16), iron, bevel=0.008)

    elif family == "first_age_delve":
        for sx in (-1, 1):
            kb.add_box((sx * 0.86, 0.16, 0.0), (0.36, 0.32, 0.96), (0.60, 0.62, 0.65), bevel=0.020)
            kb.add_box((sx * 0.84, 1.32, 0.0), (0.30, 2.02, 0.88), (0.64, 0.66, 0.68), (0, 0, sx * 2.0), bevel=0.018)
            kb.add_box((sx * 0.80, 2.24, 0.0), (0.34, 0.16, 0.94), (0.62, 0.64, 0.66), bevel=0.016)
        kb.add_box((0.0, 2.70, 0.0), (2.00, 0.72, 0.92), (0.62, 0.64, 0.66), bevel=0.020)
        kb.add_box((0.0, 2.38, 0.0), (1.36, 0.16, 0.95), (0.68, 0.70, 0.72), bevel=0.016)
        kb.add_box((0.0, -0.01, 0.0), (1.46, 0.08, 0.92), (0.60, 0.62, 0.65), bevel=0.014)

    elif family == "sengoku_shogunate":
        for sx in (-1, 1):
            kb.add_box((sx * 0.84, 0.14, 0.0), (0.34, 0.28, 0.92), stone, bevel=0.018)
            kb.add_frustum((sx * 0.84, 1.34, 0.0), 0.15, 0.135, 2.16, 12, wood, bevel=0.010)
            kb.add_box((sx * 0.84, 2.28, 0.0), (0.28, 0.18, 0.86), iron, bevel=0.012)
        kb.add_box((0.0, 2.40, 0.0), (1.96, 0.18, 0.42), wood, bevel=0.014)
        kb.add_box((0.0, 2.74, 0.0), (1.98, 0.46, 0.84), (0.48, 0.44, 0.42), bevel=0.016)
        kb.add_box((-0.56, 2.66, 0.0), (0.92, 0.20, 0.66), (0.42, 0.24, 0.18), (0, 0, -6.5), bevel=0.014)
        kb.add_box((0.56, 2.66, 0.0), (0.92, 0.20, 0.66), (0.42, 0.24, 0.18), (0, 0, 6.5), bevel=0.014)
        kb.add_box((0.0, 2.60, 0.0), (0.24, 0.26, 0.56), gold, bevel=0.010)
        kb.add_box((0.0, -0.01, 0.0), (1.44, 0.08, 0.90), stone, bevel=0.012)

    else:
        for sx in (-1, 1):
            kb.add_box((sx * 0.85, 0.15, 0.0), (0.34, 0.30, 0.94), (0.86, 0.84, 0.78), bevel=0.022)
            kb.add_box((sx * 0.84, 0.84, 0.02), (0.30, 0.96, 0.88), (0.78, 0.80, 0.75), bevel=0.024)
            kb.add_box((sx * 0.85, 1.76, -0.02), (0.31, 0.90, 0.90), (0.82, 0.82, 0.76), bevel=0.024)
            kb.add_box((sx * 0.82, 2.26, 0.0), (0.36, 0.16, 0.96), (0.88, 0.86, 0.80), bevel=0.018)
        kb.add_box((0.0, 2.74, 0.0), (2.00, 0.62, 0.88), (0.76, 0.78, 0.72), bevel=0.020)
        kb.add_box((-0.42, 2.46, 0.0), (0.74, 0.28, 0.94), (0.84, 0.82, 0.76), (0, 0, 14), bevel=0.020)
        kb.add_box((0.42, 2.46, 0.0), (0.74, 0.28, 0.94), (0.84, 0.82, 0.76), (0, 0, -14), bevel=0.020)
        kb.add_box((0.0, 2.58, 0.0), (0.30, 0.32, 0.96), gold, bevel=0.014)
        kb.add_box((0.0, -0.01, 0.0), (1.46, 0.08, 0.92), (0.80, 0.78, 0.74), bevel=0.014)

    return kb


def build_door_leaf(family: str) -> KitBuilder:
    """Hinge-pivoted at local x = 0.0, spanning x in [0.0, 1.42], y in [0.01, 2.31]."""
    kb = KitBuilder(f"{family}_door_leaf", 0.0, 2.32, 0.55, rotate_uv_90=True)
    oak = (0.86, 0.72, 0.56)
    oak_alt = (0.78, 0.64, 0.49)
    dark_wood = (0.54, 0.40, 0.28)
    iron = (0.18, 0.18, 0.20)
    rivet = (0.30, 0.29, 0.30)
    brass = (0.52, 0.40, 0.20)

    if family == "iron_gothic":
        for p in range(5):
            px = 0.15 + p * 0.28
            kb.add_box((px, 1.16, 0.0), (0.284, 2.28, 0.10), oak if p % 2 == 0 else oak_alt, bevel=0.008)
        for sx in (0.04, 1.38):
            kb.add_box((sx, 1.16, 0.0), (0.08, 2.28, 0.118), dark_wood, bevel=0.008)
        for hy in (0.38, 1.16, 1.94):
            kb.add_box((0.68, hy, 0.0), (1.36, 0.095, 0.132), iron, bevel=0.007)
            for rx in (0.18, 0.48, 0.78, 1.12):
                kb.add_frustum((rx, hy, 0.0), 0.022, 0.015, 0.156, 8, rivet, (90, 0, 0))
        for hy in (0.38, 1.94):
            kb.add_frustum((0.05, hy, 0.0), 0.036, 0.036, 0.155, 8, iron)
        for sz in (-0.075, 0.075):
            kb.add_frustum((1.16, 1.12, sz), 0.056, 0.056, 0.022, 12, iron, (90, 0, 0))
            kb.add_box((1.16, 1.04, sz * 1.16), (0.085, 0.095, 0.018), brass, bevel=0.004)

    elif family == "first_age_delve":
        matte_iron = (0.14, 0.14, 0.16)
        frame_oak = (0.44, 0.36, 0.30)
        for p in range(4):
            px = 0.19 + p * 0.347
            kb.add_box((px, 1.16, 0.0), (0.352, 2.18, 0.104), (0.56, 0.46, 0.38) if p % 2 == 0 else (0.50, 0.41, 0.34), bevel=0.008)
        # Top and bottom horizontal oak frame rails so planks seat cleanly inside the doorway
        kb.add_box((0.71, 2.23, 0.0), (1.40, 0.12, 0.118), frame_oak, bevel=0.008)
        kb.add_box((0.71, 0.09, 0.0), (1.40, 0.12, 0.118), frame_oak, bevel=0.008)
        for hy in (0.34, 1.16, 1.98):
            kb.add_box((0.71, hy, 0.0), (1.40, 0.115, 0.136), matte_iron, bevel=0.007)
            for rx in (0.18, 0.52, 0.88, 1.22):
                kb.add_frustum((rx, hy, 0.0), 0.022, 0.015, 0.158, 8, rivet, (90, 0, 0))
        for hy in (0.34, 1.98):
            kb.add_frustum((0.05, hy, 0.0), 0.036, 0.036, 0.158, 8, matte_iron)
        for sz in (-0.078, 0.078):
            kb.add_frustum((1.18, 1.10, sz), 0.052, 0.052, 0.022, 12, matte_iron, (90, 0, 0))
            kb.add_box((1.18, 1.03, sz * 1.18), (0.068, 0.068, 0.018), rivet, bevel=0.004)

    elif family == "sengoku_shogunate":
        kb.add_box((0.71, 0.58, 0.0), (1.40, 1.14, 0.09), dark_wood, bevel=0.010)
        kb.add_box((0.10, 1.16, 0.0), (0.16, 2.28, 0.12), (0.44, 0.30, 0.20), bevel=0.008)
        kb.add_box((1.32, 1.16, 0.0), (0.16, 2.28, 0.12), (0.44, 0.30, 0.20), bevel=0.008)
        kb.add_box((0.71, 2.20, 0.0), (1.40, 0.16, 0.12), (0.44, 0.30, 0.20), bevel=0.008)
        kb.add_box((0.71, 1.18, 0.0), (1.40, 0.13, 0.125), iron, bevel=0.007)
        for sx in range(5):
            kb.add_box((0.30 + sx * 0.20, 1.70, 0.0), (0.055, 0.88, 0.075), oak, bevel=0.006)
        for sz in (-0.075, 0.075):
            kb.add_frustum((1.16, 1.08, sz), 0.050, 0.050, 0.024, 10, brass, (90, 0, 0))

    else:
        for p in range(4):
            px = 0.19 + p * 0.347
            kb.add_box((px, 1.16, 0.0), (0.352, 2.28, 0.10), oak if p % 2 == 0 else oak_alt, bevel=0.008)
        kb.add_box((0.71, 1.16, 0.0), (1.18, 2.04, 0.114), dark_wood, bevel=0.009)
        for hy in (0.46, 1.86):
            kb.add_box((0.71, hy, 0.0), (1.36, 0.088, 0.134), iron, bevel=0.007)
        kb.add_frustum((0.71, 1.16, 0.0), 0.18, 0.18, 0.132, 16, brass, (90, 0, 0))

    return kb


def build_pillar(family: str) -> KitBuilder:
    kb = KitBuilder(f"{family}_pillar", -1.60, 1.60, 0.52)
    stone = (0.82, 0.80, 0.76)
    trim = (0.72, 0.70, 0.66)

    if family == "iron_gothic":
        profile = [
            (0.0, -1.60), (0.35, -1.60), (0.35, -1.44), (0.28, -1.34),
            (0.22, -1.24), (0.25, -1.16), (0.20, -1.08), (0.19, 0.0),
            (0.23, 0.04), (0.19, 0.08), (0.17, 1.12), (0.24, 1.20),
            (0.19, 1.28), (0.30, 1.44), (0.36, 1.52), (0.36, 1.60), (0.0, 1.60),
        ]
        kb.add_lathe(profile, 12, (0.0, 0.0, 0.0), stone)
        kb.add_box((0.0, -1.52, 0.0), (0.66, 0.16, 0.66), trim, bevel=0.016)
        kb.add_box((0.0, 1.52, 0.0), (0.68, 0.16, 0.68), trim, bevel=0.016)

    elif family == "first_age_delve":
        kb.add_frustum((0.0, -1.42, 0.0), 0.36, 0.28, 0.36, 8, (0.52, 0.56, 0.62), bevel=0.015)
        kb.add_frustum((0.0, 0.0, 0.0), 0.22, 0.18, 2.52, 8, (0.62, 0.66, 0.72))
        kb.add_frustum((0.0, 1.42, 0.0), 0.20, 0.35, 0.36, 8, (0.52, 0.56, 0.62), bevel=0.015)
        kb.add_box((0.0, 0.0, 0.0), (0.48, 0.12, 0.48), (0.28, 0.30, 0.34), bevel=0.012)

    elif family == "sengoku_shogunate":
        kb.add_box((0.0, -1.48, 0.0), (0.62, 0.24, 0.62), stone, bevel=0.020)
        kb.add_frustum((0.0, -0.04, 0.0), 0.21, 0.17, 2.66, 14, (0.56, 0.36, 0.22))
        kb.add_box((0.0, 1.30, 0.0), (0.46, 0.12, 0.46), (0.42, 0.24, 0.16), bevel=0.012)
        kb.add_box((0.0, 1.42, 0.0), (0.58, 0.10, 0.58), (0.48, 0.28, 0.18), bevel=0.012)
        kb.add_box((0.0, 1.54, 0.0), (0.68, 0.12, 0.68), (0.42, 0.24, 0.16), bevel=0.014)

    else:
        profile = [
            (0.0, -1.60), (0.35, -1.60), (0.35, -1.46), (0.30, -1.36),
            (0.26, -1.26), (0.21, -1.16), (0.195, 0.0), (0.175, 1.16),
            (0.24, 1.28), (0.34, 1.44), (0.36, 1.60), (0.0, 1.60),
        ]
        kb.add_lathe(profile, 16, (0.0, 0.0, 0.0), (0.88, 0.86, 0.80))
        kb.add_box((0.0, -1.52, 0.0), (0.68, 0.16, 0.68), (0.82, 0.80, 0.74), bevel=0.016)
        kb.add_box((0.0, 1.52, 0.0), (0.70, 0.16, 0.70), (0.84, 0.82, 0.76), bevel=0.016)

    return kb


def build_trap_jaws() -> KitBuilder:
    kb = KitBuilder("trap_jaws", 0.0, 0.16, 0.90)
    iron = (0.38, 0.38, 0.42)
    steel = (0.72, 0.74, 0.78)
    brass = (0.82, 0.66, 0.30)

    kb.add_frustum((0.0, 0.018, 0.0), 0.52, 0.50, 0.036, 16, iron, bevel=0.006)
    kb.add_box((0.0, 0.042, 0.0), (0.96, 0.028, 0.10), iron, bevel=0.006)
    kb.add_box((0.0, 0.042, 0.0), (0.10, 0.028, 0.96), iron, bevel=0.006)
    kb.add_frustum((0.0, 0.056, 0.0), 0.22, 0.20, 0.024, 14, brass, bevel=0.004)
    for sz in (-1, 1):
        kb.add_box((0.0, 0.075, sz * 0.24), (0.64, 0.036, 0.055), steel, (sz * 24.0, 0.0, 0.0), bevel=0.006)
        for tx in (-0.22, -0.07, 0.07, 0.22):
            kb.add_frustum((tx, 0.115, sz * 0.19), 0.020, 0.003, 0.068, 4, (0.90, 0.92, 0.96))
    return kb


def build_trap_pit() -> KitBuilder:
    kb = KitBuilder("trap_pit", 0.0, 0.10, 0.65)
    dark = (0.05, 0.05, 0.07)
    coping = (0.70, 0.68, 0.64)
    iron = (0.32, 0.33, 0.36)

    kb.add_box((0.0, 0.008, 0.0), (1.14, 0.016, 1.14), dark, bevel=0.0)
    kb.add_box((0.0, 0.042, -0.60), (1.32, 0.068, 0.14), coping, bevel=0.012)
    kb.add_box((0.0, 0.042, 0.60), (1.32, 0.068, 0.14), coping, bevel=0.012)
    kb.add_box((-0.60, 0.042, 0.0), (0.14, 0.068, 1.08), coping, bevel=0.012)
    kb.add_box((0.60, 0.042, 0.0), (0.14, 0.068, 1.08), coping, bevel=0.012)
    for gx in (-0.34, 0.34):
        kb.add_box((gx, 0.032, -0.34), (0.03, 0.025, 0.38), iron, (8.0, 12.0, 0.0), bevel=0.004)
    return kb


def build_cobweb_drape() -> KitBuilder:
    kb = KitBuilder("cobweb_drape", 0.20, 2.15, 0.80)
    silk = (0.90, 0.92, 0.96)
    anchors = [
        ((-0.88, 1.92, -0.86), (0.88, 0.72, 0.86), 0.30),
        ((0.88, 1.94, -0.86), (-0.88, 0.68, 0.86), 0.32),
        ((-0.86, 1.88, 0.0), (0.86, 1.72, 0.0), 0.36),
        ((0.0, 1.96, -0.86), (0.0, 1.66, 0.86), 0.34),
        ((-0.78, 1.25, -0.78), (0.76, 0.92, 0.78), 0.22),
        ((0.78, 1.22, -0.78), (-0.76, 0.88, 0.78), 0.22),
    ]
    for p0, p1, sag in anchors:
        kb.add_strand(p0, p1, sag, 0.012, 8, silk)
    for ring_idx, r in enumerate((0.26, 0.50, 0.74)):
        y_base = 1.48 - ring_idx * 0.14
        pts = 8
        for i in range(pts):
            a0 = (float(i) / float(pts)) * math.pi * 2.0
            a1 = (float(i + 1) / float(pts)) * math.pi * 2.0
            p0 = (math.cos(a0) * r, y_base, math.sin(a0) * r)
            p1 = (math.cos(a1) * r, y_base, math.sin(a1) * r)
            kb.add_strand(p0, p1, 0.09, 0.008, 3, (0.86, 0.88, 0.94))
    return kb


def build_rubble_cluster() -> KitBuilder:
    kb = KitBuilder("rubble_cluster", 0.0, 1.35, 0.55)
    specs = [
        ((0.04, 0.58, -0.04), (1.06, 1.12, 0.98), 11, (0.78, 0.76, 0.72), 2),
        ((-0.48, 0.38, 0.24), (0.84, 0.76, 0.82), 23, (0.72, 0.70, 0.68), 1),
        ((0.50, 0.36, -0.22), (0.82, 0.72, 0.78), 37, (0.74, 0.72, 0.69), 1),
        ((-0.18, 0.24, 0.54), (0.78, 0.48, 0.68), 53, (0.70, 0.68, 0.65), 1),
        ((0.22, 0.26, -0.52), (0.74, 0.52, 0.66), 67, (0.75, 0.72, 0.68), 1),
        ((0.64, 0.16, 0.42), (0.56, 0.34, 0.52), 83, (0.68, 0.66, 0.63), 1),
        ((-0.62, 0.15, -0.44), (0.52, 0.30, 0.56), 97, (0.68, 0.66, 0.64), 1),
    ]
    for pos, scale, seed, col, sub in specs:
        kb.add_boulder(pos, scale, seed, col, sub)
    kb.add_box((-0.12, 0.88, 0.12), (0.54, 0.34, 0.46), (0.82, 0.80, 0.75), (14, 34, 18), bevel=0.024)
    kb.add_box((0.30, 0.62, 0.28), (0.44, 0.28, 0.38), (0.78, 0.76, 0.72), (-18, -26, 12), bevel=0.022)
    return kb


def build_forge_hearth() -> KitBuilder:
    kb = KitBuilder("forge_hearth", 0.0, 1.15, 0.60)
    stone = (0.46, 0.44, 0.42)
    wood = (0.48, 0.32, 0.18)
    iron = (0.34, 0.36, 0.40)
    steel = (0.48, 0.52, 0.56)
    ember = (1.00, 0.42, 0.10)

    kb.add_frustum((0.0, 0.06, 0.0), 0.78, 0.72, 0.12, 8, stone, bevel=0.015)
    kb.add_box((-0.34, 0.34, -0.10), (0.48, 0.44, 0.48), (0.40, 0.38, 0.36), bevel=0.018)
    kb.add_boulder((-0.34, 0.56, -0.10), (0.32, 0.14, 0.32), 7, ember, 1)
    kb.add_frustum((0.22, 0.34, 0.08), 0.30, 0.27, 0.44, 12, wood, bevel=0.010)
    kb.add_frustum((0.22, 0.50, 0.08), 0.285, 0.285, 0.05, 12, iron)
    kb.add_box((0.22, 0.63, 0.08), (0.40, 0.16, 0.26), iron, bevel=0.014)
    kb.add_box((0.22, 0.77, 0.08), (0.54, 0.14, 0.22), steel, bevel=0.012)
    kb.add_frustum((0.58, 0.78, 0.08), 0.10, 0.018, 0.28, 10, steel, (0.0, 0.0, -90.0))
    kb.add_box((-0.08, 0.78, 0.08), (0.16, 0.10, 0.20), steel, bevel=0.010)
    return kb


def build_stairs_down() -> KitBuilder:
    kb = KitBuilder("stairs_down", -1.94, 0.24, 0.50)
    curb = (0.84, 0.82, 0.78)
    bollard = (0.88, 0.86, 0.82)
    pit = (0.54, 0.52, 0.50)
    back = (0.16, 0.16, 0.20)

    for sx in (-0.86, 0.86):
        kb.add_box((sx, 0.04, 0.0), (0.28, 0.22, 2.00), curb, bevel=0.018)
        kb.add_box((sx, -0.98, 0.0), (0.26, 1.94, 1.96), pit, bevel=0.0)
        kb.add_box((sx, 0.12, -0.89), (0.32, 0.28, 0.24), bollard, bevel=0.020)
        kb.add_box((sx, 0.09, 0.89), (0.32, 0.22, 0.24), bollard, bevel=0.020)
    kb.add_box((0.0, -0.08, 0.89), (1.46, 0.08, 0.22), bollard, bevel=0.014)
    kb.add_box((0.0, 0.05, -0.90), (1.46, 0.24, 0.20), curb, bevel=0.016)
    kb.add_box((0.0, -0.98, -0.90), (1.48, 1.94, 0.18), back, bevel=0.0)
    kb.add_box((0.0, -1.02, 0.87), (1.48, 1.86, 0.18), (0.46, 0.44, 0.42), bevel=0.0)
    kb.add_box((0.0, -1.94, 0.0), (1.52, 0.06, 1.86), (0.10, 0.10, 0.13), bevel=0.0)
    for i in range(8):
        step_top = -0.15 - i * (1.70 / 7.0)
        h_step = step_top - (-1.94)
        z_step = 0.70 - i * 0.18
        shade = 0.86 - i * 0.085
        kb.add_box((0.0, -1.94 + h_step * 0.5, z_step), (1.44, h_step, 0.20), (shade, shade * 0.98, shade * 0.95), bevel=0.014)
    return kb


def build_stairs_up() -> KitBuilder:
    kb = KitBuilder("stairs_up", 0.0, 2.75, 0.50)
    for i in range(9):
        step_h = 0.28 + i * ((2.55 - 0.28) / 8.0)
        z_step = 0.80 - i * 0.20
        shade = 0.80 + (float(i) / 8.0) * 0.12
        kb.add_box((0.0, step_h * 0.5, z_step), (1.50, step_h, 0.22), (shade, shade * 0.98, shade * 0.94), bevel=0.014)
        str_h = step_h + 0.18
        for sx in (-0.85, 0.85):
            kb.add_box((sx, str_h * 0.5, z_step), (0.22, str_h, 0.22), (0.72, 0.70, 0.66), bevel=0.014)
    return kb


def _export_kit_glb(builder_fn: Callable[[], KitBuilder], out_path: Path, max_tris: int) -> dict[str, object]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    kb = builder_fn()
    obj = kb.finalize_object(max_tris=max_tris)
    tris = sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        use_selection=True,
        export_format="GLB",
        export_normals=True,
        export_texcoords=True,
        export_materials="NONE",
        export_apply=True,
    )
    return {"file": str(out_path.relative_to(REPO_ROOT)), "tris": tris, "bytes": out_path.stat().st_size}


def _render_contact_sheet(jobs: list[tuple[Callable[[], KitBuilder], Path, int]]) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 6
    try:
        scene.cycles.use_denoising = True
    except Exception:
        pass
    scene.render.image_settings.file_format = "PNG"
    scene.render.resolution_x = 240
    scene.render.resolution_y = 200

    world = bpy.data.worlds.new("KitSheetWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.09, 0.11, 0.15, 1.0)
        bg.inputs["Strength"].default_value = 1.6

    key_d = bpy.data.lights.new(name="Key", type="SUN")
    key_d.energy = 2.8
    key_o = bpy.data.objects.new(name="Key", object_data=key_d)
    key_o.rotation_euler = Euler((math.radians(52), 0.0, math.radians(-36)), "XYZ")
    scene.collection.objects.link(key_o)

    fill_d = bpy.data.lights.new(name="Fill", type="SUN")
    fill_d.energy = 1.1
    fill_o = bpy.data.objects.new(name="Fill", object_data=fill_d)
    fill_o.rotation_euler = Euler((math.radians(65), 0.0, math.radians(145)), "XYZ")
    scene.collection.objects.link(fill_o)

    cam_d = bpy.data.cameras.new(name="SheetCam")
    cam_d.lens = 36.0
    cam_o = bpy.data.objects.new(name="SheetCam", object_data=cam_d)
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o

    mat = bpy.data.materials.new(name="VertexColorPreview")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    attr = nt.nodes.new("ShaderNodeAttribute")
    attr.attribute_name = "Col"
    if bsdf:
        nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = 0.58

    tmp_dir = QA_PNG.parent / ".sheet_tmp"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    panels: list[np.ndarray] = []

    for idx, (fn, _, max_tris) in enumerate(jobs):
        kb = fn()
        obj = kb.finalize_object(max_tris=max_tris)
        obj.data.materials.append(mat)
        pts = [obj.matrix_world @ v.co for v in obj.data.vertices]
        vmin = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        vmax = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        center = (vmin + vmax) * 0.5
        dist = max(0.55, (vmax - vmin).length * 1.15)
        eye = center + Vector((dist * 0.72, -dist * 0.82, dist * 0.42))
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
        md = obj.data
        bpy.data.objects.remove(obj, do_unlink=True)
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
    families = ("iron_gothic", "first_age_delve", "sengoku_shogunate", "grotto_sanctum")
    jobs: list[tuple[Callable[[], KitBuilder], Path, int]] = []
    for fam in families:
        jobs.append((lambda f=fam: build_door_frame(f), KITS_ROOT / fam / "door_frame.glb", 1600))
        jobs.append((lambda f=fam: build_door_leaf(f), KITS_ROOT / fam / "door_leaf.glb", 1400))
        jobs.append((lambda f=fam: build_pillar(f), KITS_ROOT / fam / "pillar.glb", 1400))

    shared_specs: list[tuple[str, Callable[[], KitBuilder], int]] = [
        ("trap_jaws", build_trap_jaws, 1400),
        ("trap_pit", build_trap_pit, 1200),
        ("cobweb_drape", build_cobweb_drape, 1600),
        ("rubble_cluster", build_rubble_cluster, 1800),
        ("forge_hearth", build_forge_hearth, 1600),
        ("stairs_down", build_stairs_down, 1600),
        ("stairs_up", build_stairs_up, 1600),
    ]
    for slot, fn, max_tris in shared_specs:
        jobs.append((fn, KITS_ROOT / "shared" / f"{slot}.glb", max_tris))

    receipts = []
    for fn, out_p, max_tris in jobs:
        receipts.append(_export_kit_glb(fn, out_p, max_tris))

    _render_contact_sheet(jobs)
    total_bytes = sum(int(r["bytes"]) for r in receipts)
    summary = {
        "count": len(receipts),
        "total_bytes": total_bytes,
        "total_kb": round(total_bytes / 1024.0, 1),
        "contact_sheet": str(QA_PNG.relative_to(REPO_ROOT)),
        "assets": receipts,
    }
    QA_JSON.parent.mkdir(parents=True, exist_ok=True)
    QA_JSON.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
