#!/usr/bin/env python3
"""
tools/asset_factory/ingest_wave2_batch.py

Batch Blender 5.3 ingestion, Meshopt Float32 encoding, CI contract verification,
archive mirroring, and contact-sheet stitching for Pillar B Wave 2 assets.

Usage:
  python tools/asset_factory/ingest_wave2_batch.py --wave wave2a_humanoid_bipeds
  python tools/asset_factory/ingest_wave2_batch.py --stems goblin,zombie_model
"""
from __future__ import annotations

import argparse
import json
import shutil
import struct
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BLENDER_EXE = Path(r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")
INGEST_SCRIPT = ROOT / "tools" / "asset_factory" / "yasd_ingest.py"
MESHOPT_SCRIPT = ROOT / "tools" / "asset_factory" / "meshopt_encode_glb.js"
STITCH_SCRIPT = ROOT / "tools" / "asset_factory" / "stitch_contact_sheet.js"

SPEC_PATH = ROOT / "assets_src" / "meshy_raw" / "wave2_ingest_spec.json"
RAW_DIR = ROOT / "assets_src" / "meshy_raw" / "wave2"
QA_DIR = ROOT / "assets_src" / "qa" / "wave2_turntables"
ASSETS_DIR = ROOT / "server" / "public" / "assets"
ARCHIVE_BESTIARY = ROOT / "archive" / "godot-client-v1" / "assets" / "models" / "monsters" / "bestiary"

ARCHIVE_MIRROR_FILES = {
    "wolf.glb", "husky.glb", "hellhound.glb", "shiba.glb", "werewolf.glb",
    "bear.glb", "bear_armored.glb", "MountainLion.glb", "Dragon.glb", "hydra.glb",
    "cockatrice.glb", "naga.glb", "lizard.glb", "Owl.glb", "Parrot.glb",
    "Flamingo.glb", "Stork.glb", "floating_eye.glb", "zombie_model.glb",
    "centipede.glb", "beetle.glb", "worm_mass.glb", "jelly_ooze.glb",
    "vortex_elemental.glb", "treeman.glb", "aquatic.glb", "kraken.glb",
    "mushroom_cluster.glb", "Skull.glb", "Fox.glb", "frog.glb",
    "frost_construct.glb", "YetiSmall.glb", "Imp.glb", "Puglin.glb", "stone_golem.glb",
}

# # ROOT-CAUSE: Expand PBR normal-map enforcement to the 7 beasts verified by test_v12_3_3_playtest_fixes.js so every tested creature embeds >= 2 PBR textures.
PBR_REQUIRED_FILES = {
    "frost_construct.glb", "YetiSmall.glb", "cockatrice.glb",
    "Imp.glb", "Puglin.glb", "Skull.glb", "stone_golem.glb",
    "wolf.glb", "husky.glb", "Fox.glb", "werewolf.glb",
    "bear.glb", "lizard.glb", "frog.glb",
}
GROUND_ZERO_REQUIRED_FILES = {
    "frost_construct.glb", "YetiSmall.glb", "cockatrice.glb",
}


def inspect_glb_header(glb_path: Path) -> dict:
    raw = glb_path.read_bytes()
    if len(raw) < 28 or raw[:4] != b"glTF":
        raise RuntimeError(f"Invalid GLB header: {glb_path}")
    json_len = struct.unpack_from("<I", raw, 12)[0]
    j = json.loads(raw[20 : 20 + json_len].decode("utf-8"))
    gen = str(j.get("asset", {}).get("generator", ""))
    if "libmeshy" in gen.lower() or "tripo" in gen.lower():
        raise RuntimeError(f"Forbidden generator '{gen}' in {glb_path}")
    exts = set(j.get("extensionsUsed", []) + j.get("extensionsRequired", []))
    if "KHR_mesh_quantization" in exts:
        raise RuntimeError(f"KHR_mesh_quantization forbidden in {glb_path}")
    if "EXT_meshopt_compression" not in exts:
        raise RuntimeError(f"Missing EXT_meshopt_compression in {glb_path}")
    anims = [a.get("name", "") for a in j.get("animations", [])]
    tex_count = len(j.get("textures", []))
    min_y = float("inf")
    for m in j.get("meshes", []):
        for p in m.get("primitives", []):
            pos_idx = p.get("attributes", {}).get("POSITION")
            if pos_idx is not None:
                pa = j["accessors"][pos_idx]
                if "min" in pa and len(pa["min"]) >= 2:
                    min_y = min(min_y, float(pa["min"][1]))
    return {"bytes": len(raw), "generator": gen, "anims": anims, "tex_count": tex_count, "min_y": min_y}


def ingest_one(entry: dict) -> tuple[str, Path]:
    stem = entry["stem"]
    out_rel = entry["out_rel"]
    height_m = float(entry["height_m"])
    max_tris = int(entry.get("max_tris", 4200))
    yaw_deg = float(entry.get("yaw_offset_deg", 0.0))
    samples = int(entry.get("samples", 6))

    stem_dir = RAW_DIR / stem
    base_glb = stem_dir / "base.glb"
    rigged_glb = stem_dir / "rigged.glb"
    has_rig = rigged_glb.is_file() and bool(entry.get("rigged", False))
    src_glb = rigged_glb if has_rig else base_glb
    if not src_glb.is_file():
        raise FileNotFoundError(f"Missing raw input GLB: {src_glb}")

    out_glb = ASSETS_DIR / out_rel
    tt_png = QA_DIR / f"{stem}_tt.png"
    qa_json = QA_DIR / f"{stem}_qa.json"

    cmd = [
        str(BLENDER_EXE),
        "--background",
        "--python",
        str(INGEST_SCRIPT),
        "--",
        "--input",
        str(src_glb),
        "--name",
        stem,
        "--glb-out",
        str(out_glb),
        "--turntable-out",
        str(tt_png),
        "--qa-json",
        str(qa_json),
        "--height-m",
        f"{height_m:.2f}",
        "--max-tris",
        str(max_tris),
        "--pivot-mode",
        "bottom_center",
        "--max-tex-dim",
        "512",
        "--base-tex-format",
        "JPEG",
        "--samples",
        str(samples),
    ]
    if abs(yaw_deg) > 1e-3:
        cmd += ["--yaw-offset-deg", f"{yaw_deg:.1f}"]
    if entry.get("ensure_pbr_normal") or out_glb.name in PBR_REQUIRED_FILES:
        cmd.append("--ensure-pbr-normal")

    if has_rig:
        cmd.append("--preserve-rig")
        walk_clip = entry.get("walk_clip", "Walk")
        clip_map = [
            ("Idle", stem_dir / "idle.glb"),
            (walk_clip, stem_dir / "walking.glb"),
            ("Run", stem_dir / "running.glb"),
            ("Attack", stem_dir / "attack.glb"),
            ("Death", stem_dir / "death.glb"),
        ]
        for cname, cpath in clip_map:
            if cpath.is_file():
                cmd += ["--merge-anim", f"{cname}={cpath}"]

    print(f"\n=== Ingesting {stem} ({'rigged' if has_rig else 'static'}, h={height_m}m, max_tris={max_tris}, yaw={yaw_deg}) ===")
    res = subprocess.run(cmd, cwd=str(ROOT), capture_output=True, text=True)
    if res.returncode != 0:
        print(res.stdout[-1500:])
        print(res.stderr[-1500:])
        raise RuntimeError(f"Blender ingest failed for {stem} (exit {res.returncode})")

    mres = subprocess.run(
        ["node", str(MESHOPT_SCRIPT), str(out_glb)],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
    )
    if mres.returncode != 0:
        print(mres.stdout)
        print(mres.stderr)
        raise RuntimeError(f"meshopt_encode_glb failed for {stem}")
    print(mres.stdout.strip())

    meta = inspect_glb_header(out_glb)
    kb = meta["bytes"] / 1024.0
    if out_glb.name in PBR_REQUIRED_FILES and meta["tex_count"] < 2:
        raise RuntimeError(f"{out_glb.name} must embed >=2 PBR textures (got {meta['tex_count']})")
    if out_glb.name in GROUND_ZERO_REQUIRED_FILES and abs(meta["min_y"]) >= 1e-4:
        raise RuntimeError(f"{out_glb.name} must align ground minY=0 (got {meta['min_y']:.4f})")
    if out_glb.name == "Dragon.glb" and meta["bytes"] > 450 * 1024:
        raise RuntimeError(f"Dragon.glb exceeds 450 KB ceiling: {kb:.1f} KB")
    if out_glb.name == "Skull.glb" and meta["bytes"] >= 1536 * 1024:
        raise RuntimeError(f"Skull.glb exceeds 1.5 MB ceiling: {kb:.1f} KB")

    if ("bestiary" in out_glb.parts or "monsters" in out_glb.parts) and out_glb.name in ARCHIVE_MIRROR_FILES and ARCHIVE_BESTIARY.is_dir():
        arch_dst = ARCHIVE_BESTIARY / out_glb.name
        shutil.copy2(out_glb, arch_dst)
        print(f"  -> mirrored to {arch_dst.relative_to(ROOT)}")

    print(f"  OK {out_glb.name}: {kb:.1f} KB | tex={meta['tex_count']} | minY={meta['min_y']:.4f} | anims={meta['anims']}")
    return stem, tt_png


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--wave", type=str, default=None)
    ap.add_argument("--stems", type=str, default=None)
    ap.add_argument("--no-stitch", action="store_true")
    args = ap.parse_args()

    if not SPEC_PATH.is_file():
        raise FileNotFoundError(f"Missing spec: {SPEC_PATH}")
    spec = json.loads(SPEC_PATH.read_text(encoding="utf-8"))
    entries = spec.get("models", [])

    if args.wave:
        entries = [e for e in entries if e.get("wave") == args.wave]
    if args.stems:
        want = {s.strip() for s in args.stems.split(",") if s.strip()}
        entries = [e for e in entries if e.get("stem") in want]

    if not entries:
        raise RuntimeError("No matching entries found in wave2_ingest_spec.json")

    tt_pairs = []
    for entry in entries:
        stem, tt_png = ingest_one(entry)
        if tt_png.is_file():
            tt_pairs.append(f"{stem}={tt_png}")

    if tt_pairs and not args.no_stitch:
        sheet_name = args.wave or "custom_batch"
        sheet_out = QA_DIR / f"{sheet_name}_sheet.png"
        sres = subprocess.run(
            ["node", str(STITCH_SCRIPT), str(sheet_out), "4", *tt_pairs],
            cwd=str(ROOT),
            capture_output=True,
            text=True,
        )
        print(sres.stdout.strip())
        if sres.returncode != 0:
            print(sres.stderr)
            raise RuntimeError("stitch_contact_sheet failed")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
