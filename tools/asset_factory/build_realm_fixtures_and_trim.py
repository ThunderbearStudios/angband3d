"""Procedural Blender 5.3 Sculpted Corridor Wall Fixtures, 4-Family Trim & Door Hardware Generator.

Generates 15 compact Float32 GLB meshes (0 embedded textures — inherits runtime KTX2 PBR materials
with baked vertex AO in Col and metric UVs) across:
  - 5 corridor wall sconce archetypes (`kits/fixtures/*.glb`, <= 900 tris each)
  - 8 realm-specific corridor masonry plinth & cornice profiles (`kits/<family>/wall_{plinth,cornice}.glb`, <= 120 tris each)
  - 2 shared door hardware & shattered-door kits (`kits/shared/door_{broken,lock}.glb`)

Plus a Cycles QA contact sheet in `assets_src/qa/wave06_fixtures_trim_contact_sheet.png`.

Usage:
  blender.exe --background --python tools/asset_factory/build_realm_fixtures_and_trim.py
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Callable

FACTORY_DIR = Path(__file__).resolve().parent
if str(FACTORY_DIR) not in sys.path:
    sys.path.insert(0, str(FACTORY_DIR))

import build_realm_arch_kits as arch_kits  # noqa: E402
from build_realm_arch_kits import KITS_ROOT, REPO_ROOT, KitBuilder, _export_kit_glb  # noqa: E402

QA_PNG = REPO_ROOT / "assets_src" / "qa" / "wave06_fixtures_trim_contact_sheet.png"
QA_JSON = REPO_ROOT / "assets_src" / "qa" / "wave06_fixtures_trim_qa.json"


# ---------------------------------------------------------------------------
# 1. Corridor Wall Sconce Archetypes (5 canonical archetypes)
#    Wall face sits at Z=0; fixture extends into corridor along +Z (~0.20..0.30 m).
# ---------------------------------------------------------------------------

def build_fixture_iron_cresset() -> KitBuilder:
    kb = KitBuilder("fixture_iron_cresset", y_min=-0.22, y_max=0.22, uv_scale=1.2)
    iron = (0.18, 0.18, 0.20)
    dark_iron = (0.11, 0.11, 0.13)
    rivet = (0.28, 0.27, 0.26)
    charred = (0.09, 0.07, 0.06)

    # Recessed shadow-AO backing plate flush on the wall + sculpted beveled gothic spearhead backplate at z=0.014
    kb.add_box((0.0, -0.02, 0.004), (0.14, 0.31, 0.006), (0.03, 0.03, 0.04), bevel=0.002)
    kb.add_box((0.0, -0.02, 0.014), (0.105, 0.26, 0.024), iron, bevel=0.006)
    kb.add_box((0.0, 0.125, 0.015), (0.068, 0.068, 0.022), iron, rot_deg=(0.0, 0.0, 45.0), bevel=0.005)
    kb.add_box((0.0, -0.165, 0.015), (0.056, 0.056, 0.022), iron, rot_deg=(0.0, 0.0, 45.0), bevel=0.005)
    kb.add_frustum((0.0, 0.095, 0.026), 0.012, 0.009, 0.014, 8, rivet, rot_deg=(90.0, 0.0, 0.0))
    kb.add_frustum((0.0, -0.125, 0.026), 0.012, 0.009, 0.014, 8, rivet, rot_deg=(90.0, 0.0, 0.0))

    # Curved wrought-iron scroll arm + lower volute brace projecting to z=0.22
    kb.add_box((0.0, -0.025, 0.105), (0.036, 0.034, 0.19), dark_iron, rot_deg=(-8.0, 0.0, 0.0), bevel=0.005)
    kb.add_box((0.0, -0.078, 0.088), (0.024, 0.145, 0.026), dark_iron, rot_deg=(-38.0, 0.0, 0.0), bevel=0.004)
    kb.add_box((0.0, -0.115, 0.125), (0.024, 0.065, 0.024), dark_iron, rot_deg=(12.0, 0.0, 0.0), bevel=0.004)
    kb.add_frustum((0.0, 0.002, 0.215), 0.044, 0.052, 0.034, 10, iron, bevel=0.004)

    # Flared open-rib iron cresset basket + hammered top collar ring + charred coal bed
    kb.add_frustum((0.0, 0.042, 0.215), 0.044, 0.082, 0.064, 10, dark_iron, bevel=0.004)
    kb.add_lathe(
        [(0.074, 0.0), (0.094, 0.005), (0.094, 0.020), (0.076, 0.024)],
        12,
        (0.0, 0.108, 0.215),
        iron,
    )
    bar_count = 8
    for idx in range(bar_count):
        ang = (float(idx) / float(bar_count)) * math.pi * 2.0
        bx = math.cos(ang) * 0.076
        bz = 0.215 + math.sin(ang) * 0.076
        ry_deg = -math.degrees(ang)
        kb.add_box((bx, 0.076, bz), (0.012, 0.092, 0.012), iron, rot_deg=(0.0, ry_deg, -16.0), bevel=0.002)
    kb.add_frustum((0.0, 0.078, 0.215), 0.042, 0.066, 0.028, 10, charred)
    kb.add_frustum((0.0, 0.088, 0.215), 0.032, 0.048, 0.016, 10, (0.42, 0.12, 0.02))
    return kb


def build_fixture_sengoku_lantern() -> KitBuilder:
    kb = KitBuilder("fixture_sengoku_lantern", y_min=-0.22, y_max=0.28, uv_scale=1.2)
    lacquer = (0.28, 0.15, 0.11)
    timber = (0.20, 0.13, 0.09)
    slate = (0.22, 0.23, 0.26)
    brass = (0.72, 0.56, 0.26)

    # Lacquered wall cleat + cantilevered arm (y=0.20, z=0.01..0.21)
    kb.add_box((0.0, 0.08, 0.016), (0.10, 0.30, 0.032), timber, bevel=0.007)
    kb.add_box((0.0, 0.205, 0.115), (0.048, 0.044, 0.22), lacquer, bevel=0.006)
    kb.add_box((0.0, 0.135, 0.085), (0.030, 0.13, 0.030), timber, rot_deg=(-44.0, 0.0, 0.0), bevel=0.005)
    kb.add_box((0.0, 0.195, 0.21), (0.068, 0.058, 0.058), brass, bevel=0.006)

    # Hexagonal pagoda eaves & stepped finial cap (y=0.14, z=0.20)
    kb.add_frustum((0.0, 0.138, 0.20), 0.145, 0.045, 0.075, 6, slate, bevel=0.006)
    kb.add_frustum((0.0, 0.180, 0.20), 0.032, 0.010, 0.030, 6, brass)

    # 6 slender corner cage struts + base dish + pendant brass drop around (0, 0.00, 0.20)
    strut_count = 6
    for idx in range(strut_count):
        ang = (float(idx) / float(strut_count)) * math.pi * 2.0 + math.pi / 6.0
        sx = math.cos(ang) * 0.072
        sz = 0.20 + math.sin(ang) * 0.072
        kb.add_box((sx, 0.00, sz), (0.015, 0.195, 0.015), lacquer, rot_deg=(0.0, -math.degrees(ang), 0.0), bevel=0.003)
    kb.add_frustum((0.0, -0.098, 0.20), 0.078, 0.092, 0.028, 6, lacquer, bevel=0.005)
    kb.add_frustum((0.0, -0.125, 0.20), 0.018, 0.044, 0.032, 6, brass)
    kb.add_frustum((0.0, -0.155, 0.20), 0.006, 0.018, 0.036, 6, brass)
    return kb


def build_fixture_bio_crystal() -> KitBuilder:
    kb = KitBuilder("fixture_bio_crystal", y_min=-0.18, y_max=0.18, uv_scale=1.3)
    moss_rock = (0.20, 0.26, 0.24)
    basalt = (0.16, 0.20, 0.22)
    teal_gem = (0.34, 0.88, 0.80)

    # Organic mossy limestone/basalt wall socket + faceted crystal cradle
    kb.add_boulder((0.0, -0.03, 0.042), (0.20, 0.22, 0.10), seed=31, color=moss_rock, subdiv=1)
    kb.add_boulder((-0.055, -0.055, 0.068), (0.12, 0.14, 0.09), seed=37, color=basalt, subdiv=1)
    kb.add_boulder((0.055, -0.048, 0.066), (0.12, 0.13, 0.09), seed=41, color=moss_rock, subdiv=1)
    kb.add_frustum((0.0, -0.035, 0.105), 0.052, 0.038, 0.060, 6, basalt, rot_deg=(28.0, 0.0, 0.0))
    # Subtle crystal collar facets framing (0, 0.05, 0.15), (-0.055, 0.02, 0.13), (0.055, 0.01, 0.13)
    kb.add_frustum((0.0, 0.005, 0.115), 0.036, 0.016, 0.055, 6, teal_gem, rot_deg=(28.0, 0.0, 0.0))
    kb.add_frustum((-0.055, -0.015, 0.105), 0.028, 0.012, 0.045, 5, teal_gem, rot_deg=(22.0, 0.0, 20.0))
    kb.add_frustum((0.055, -0.020, 0.105), 0.026, 0.012, 0.042, 5, teal_gem, rot_deg=(24.0, 0.0, -20.0))
    return kb


def build_fixture_sanctuary_brass() -> KitBuilder:
    kb = KitBuilder("fixture_sanctuary_brass", y_min=-0.18, y_max=0.20, uv_scale=1.2)
    brass = (0.84, 0.68, 0.30)
    gold = (0.94, 0.78, 0.38)
    ember = (0.12, 0.08, 0.07)

    # First-Age sculpted 8-point star medallion rosette at z=0.016
    kb.add_frustum((0.0, 0.0, 0.016), 0.092, 0.088, 0.028, 12, brass, rot_deg=(90.0, 0.0, 0.0), bevel=0.004)
    kb.add_box((0.0, 0.0, 0.022), (0.145, 0.145, 0.016), gold, rot_deg=(0.0, 0.0, 0.0), bevel=0.003)
    kb.add_box((0.0, 0.0, 0.022), (0.145, 0.145, 0.016), gold, rot_deg=(0.0, 0.0, 45.0), bevel=0.003)

    # Curved fluted brass arm + lotus petal basin around (0, 0.06, 0.20)
    kb.add_box((0.0, -0.022, 0.090), (0.040, 0.038, 0.135), brass, rot_deg=(-14.0, 0.0, 0.0), bevel=0.006)
    kb.add_box((0.0, 0.005, 0.168), (0.036, 0.036, 0.085), gold, rot_deg=(28.0, 0.0, 0.0), bevel=0.005)
    kb.add_lathe(
        [
            (0.0, 0.0),
            (0.036, 0.012),
            (0.056, 0.038),
            (0.098, 0.072),
            (0.112, 0.096),
            (0.096, 0.104),
            (0.068, 0.082),
            (0.0, 0.074),
        ],
        12,
        (0.0, 0.010, 0.20),
        gold,
    )
    kb.add_frustum((0.0, 0.092, 0.20), 0.054, 0.082, 0.028, 12, ember)
    return kb


def build_fixture_abyssal_brazier() -> KitBuilder:
    kb = KitBuilder("fixture_abyssal_brazier", y_min=-0.20, y_max=0.22, uv_scale=1.2)
    obsidian = (0.16, 0.14, 0.18)
    charred = (0.24, 0.18, 0.20)
    crimson = (0.14, 0.07, 0.07)

    # Horned blackened-obsidian wall crest at z=0.018
    kb.add_box((0.0, -0.01, 0.018), (0.12, 0.26, 0.032), obsidian, bevel=0.008)
    kb.add_frustum((-0.052, 0.13, 0.026), 0.022, 0.004, 0.11, 5, charred, rot_deg=(12.0, 0.0, 18.0))
    kb.add_frustum((0.052, 0.13, 0.026), 0.022, 0.004, 0.11, 5, charred, rot_deg=(12.0, 0.0, -18.0))

    # Twin claw arms clamping spiked faceted iron cauldron at (0, 0.05, 0.21)
    kb.add_box((-0.052, 0.01, 0.12), (0.030, 0.044, 0.20), charred, rot_deg=(0.0, -8.0, 0.0), bevel=0.006)
    kb.add_box((0.052, 0.01, 0.12), (0.030, 0.044, 0.20), charred, rot_deg=(0.0, 8.0, 0.0), bevel=0.006)
    kb.add_lathe(
        [(0.0, 0.0), (0.056, 0.022), (0.088, 0.068), (0.114, 0.106), (0.094, 0.112), (0.058, 0.088), (0.0, 0.082)],
        8,
        (0.0, -0.008, 0.21),
        obsidian,
    )
    spike_count = 6
    for idx in range(spike_count):
        ang = (float(idx) / float(spike_count)) * math.pi * 2.0
        sx = math.cos(ang) * 0.102
        sz = 0.21 + math.sin(ang) * 0.102
        kb.add_frustum((sx, 0.095, sz), 0.018, 0.004, 0.075, 5, charred, rot_deg=(28.0, -math.degrees(ang), 0.0))
    kb.add_frustum((0.0, 0.11, 0.305), 0.022, 0.004, 0.085, 5, charred, rot_deg=(28.0, 0.0, 0.0))
    kb.add_frustum((0.0, 0.092, 0.21), 0.056, 0.086, 0.034, 8, crimson)
    return kb


# ---------------------------------------------------------------------------
# 2. Realm-Specific Sculpted Corridor Masonry Trim (<= 120 tris each!)
#    Unit width X in [-0.5, +0.5], wall-front face on +Z in [0.998, 1.095].
# ---------------------------------------------------------------------------

def build_wall_plinth(family: str) -> KitBuilder:
    kb = KitBuilder(f"{family}_wall_plinth", y_min=0.0, y_max=0.22, uv_scale=0.5)
    if family == "first_age_delve":
        marble = (0.76, 0.74, 0.68)
        trim = (0.86, 0.83, 0.76)
        kb.add_box((0.0, 0.035, 1.036), (1.0, 0.13, 0.076), marble, bevel=0.0)
        kb.add_box((0.0, 0.118, 1.024), (1.0, 0.042, 0.052), trim, bevel=0.0)
        kb.add_box((0.0, 0.152, 1.012), (1.0, 0.030, 0.028), marble, bevel=0.0)
        kb.add_box((0.0, 0.068, 1.078), (0.22, 0.12, 0.018), trim, bevel=0.0)
    elif family == "sengoku_shogunate":
        sill = (0.34, 0.24, 0.17)
        lacquer = (0.22, 0.16, 0.13)
        gold_peg = (0.76, 0.62, 0.28)
        kb.add_box((0.0, 0.045, 1.032), (1.0, 0.13, 0.068), sill, bevel=0.0)
        kb.add_box((0.0, 0.128, 1.022), (1.0, 0.038, 0.048), lacquer, bevel=0.0)
        kb.add_box((-0.34, 0.065, 1.070), (0.09, 0.06, 0.016), gold_peg, bevel=0.0)
        kb.add_box((0.34, 0.065, 1.070), (0.09, 0.06, 0.016), gold_peg, bevel=0.0)
    elif family == "grotto_sanctum":
        limestone = (0.60, 0.64, 0.58)
        moss_edge = (0.46, 0.56, 0.44)
        kb.add_box((-0.25, 0.042, 1.036), (0.50, 0.145, 0.076), limestone, bevel=0.0)
        kb.add_box((0.25, 0.038, 1.033), (0.50, 0.135, 0.070), moss_edge, bevel=0.0)
        kb.add_box((-0.14, 0.126, 1.022), (0.36, 0.042, 0.046), moss_edge, bevel=0.0)
        kb.add_box((0.26, 0.118, 1.020), (0.38, 0.036, 0.042), limestone, bevel=0.0)
    else:  # iron_gothic
        slate = (0.64, 0.62, 0.60)
        iron = (0.48, 0.48, 0.52)
        kb.add_box((0.0, 0.040, 1.034), (1.0, 0.15, 0.072), slate, bevel=0.0)
        kb.add_box((0.0, 0.132, 1.020), (1.0, 0.038, 0.044), iron, bevel=0.0)
        for bx in (-0.33, 0.0, 0.33):
            kb.add_box((bx, 0.078, 1.073), (0.13, 0.14, 0.022), iron, bevel=0.0)
    return kb


def build_wall_cornice(family: str) -> KitBuilder:
    kb = KitBuilder(f"{family}_wall_cornice", y_min=-0.20, y_max=0.02, uv_scale=0.5)
    if family == "first_age_delve":
        marble = (0.82, 0.79, 0.72)
        trim = (0.72, 0.69, 0.62)
        kb.add_box((0.0, -0.026, 1.046), (1.0, 0.056, 0.094), marble, bevel=0.0)
        kb.add_box((0.0, -0.076, 1.030), (1.0, 0.046, 0.062), trim, bevel=0.0)
        for bx in (-0.36, -0.12, 0.12, 0.36):
            kb.add_box((bx, -0.112, 1.048), (0.09, 0.044, 0.048), marble, bevel=0.0)
    elif family == "sengoku_shogunate":
        beam = (0.30, 0.21, 0.15)
        soffit = (0.42, 0.30, 0.21)
        kb.add_box((0.0, -0.028, 1.048), (1.0, 0.058, 0.098), beam, bevel=0.0)
        kb.add_box((0.0, -0.082, 1.026), (1.0, 0.052, 0.054), soffit, bevel=0.0)
        for bx in (-0.34, 0.0, 0.34):
            kb.add_box((bx, -0.118, 1.058), (0.12, 0.054, 0.062), beam, bevel=0.0)
    elif family == "grotto_sanctum":
        limestone = (0.64, 0.66, 0.60)
        slate = (0.52, 0.56, 0.50)
        kb.add_box((0.0, -0.036, 1.042), (1.0, 0.078, 0.088), limestone, bevel=0.0)
        kb.add_box((0.0, -0.096, 1.024), (1.0, 0.048, 0.050), slate, bevel=0.0)
        kb.add_box((-0.26, -0.110, 1.048), (0.20, 0.052, 0.046), slate, bevel=0.0)
        kb.add_box((0.26, -0.110, 1.048), (0.20, 0.052, 0.046), slate, bevel=0.0)
    else:  # iron_gothic
        stone = (0.72, 0.70, 0.66)
        iron = (0.56, 0.54, 0.54)
        kb.add_box((0.0, -0.032, 1.046), (1.0, 0.070, 0.094), stone, bevel=0.0)
        kb.add_box((0.0, -0.092, 1.024), (1.0, 0.056, 0.050), iron, bevel=0.0)
        for bx in (-0.33, 0.0, 0.33):
            kb.add_box((bx, -0.118, 1.060), (0.12, 0.072, 0.054), iron, bevel=0.0)
    return kb


# ---------------------------------------------------------------------------
# 3. Shared Door Hardware & Shattered Door Kits
# ---------------------------------------------------------------------------

def build_door_broken() -> KitBuilder:
    kb = KitBuilder("shared_door_broken", y_min=0.0, y_max=2.0, uv_scale=0.8)
    wood_a = (0.64, 0.46, 0.28)
    wood_b = (0.56, 0.40, 0.24)
    iron = (0.30, 0.30, 0.33)

    # Scattered splintered oak planks across the threshold
    kb.add_box((-0.34, 0.035, 0.16), (0.86, 0.055, 0.24), wood_a, rot_deg=(0.0, 12.0, 2.0), bevel=0.010)
    kb.add_box((0.32, 0.030, -0.16), (0.76, 0.050, 0.20), wood_b, rot_deg=(0.0, -16.0, -2.0), bevel=0.010)
    kb.add_box((0.08, 0.075, 0.28), (0.58, 0.048, 0.16), wood_a, rot_deg=(6.0, 28.0, 0.0), bevel=0.009)
    kb.add_box((-0.14, 0.068, -0.26), (0.52, 0.048, 0.18), wood_b, rot_deg=(-5.0, -22.0, 0.0), bevel=0.009)
    # Bent iron strap fragments atop debris
    kb.add_box((-0.30, 0.072, 0.16), (0.52, 0.022, 0.068), iron, rot_deg=(0.0, 14.0, 5.0), bevel=0.005)
    kb.add_box((0.28, 0.062, -0.14), (0.42, 0.020, 0.064), iron, rot_deg=(0.0, -19.0, -4.0), bevel=0.005)
    # Sheared top door shard still clinging to the upper left hinge
    kb.add_box((-0.62, 1.70, 0.08), (0.26, 0.48, 0.078), wood_a, rot_deg=(0.0, -20.0, 6.0), bevel=0.010)
    kb.add_box((-0.60, 1.78, 0.08), (0.28, 0.08, 0.105), iron, rot_deg=(0.0, -20.0, 6.0), bevel=0.007)
    return kb


def build_door_lock() -> KitBuilder:
    kb = KitBuilder("shared_door_lock", y_min=0.95, y_max=1.35, uv_scale=1.2)
    backing = (0.22, 0.22, 0.24)
    padlock = (0.52, 0.47, 0.36)
    shackle = (0.48, 0.48, 0.52)

    # Compact forged medieval latch escutcheon + iron hasp + staple bar + antique padlock on latch side (x=0.34..0.52)
    for side_z in (-0.08, 0.08):
        sgn = -1.0 if side_z < 0 else 1.0
        kb.add_box((0.43, 1.15, side_z), (0.19, 0.24, 0.030), backing, bevel=0.007)
        kb.add_box((0.39, 1.18, side_z + sgn * 0.020), (0.14, 0.048, 0.018), backing, bevel=0.004)
        kb.add_box((0.43, 1.155, side_z + sgn * 0.028), (0.048, 0.064, 0.024), shackle, bevel=0.004)
        kb.add_box((0.43, 1.140, side_z + sgn * 0.036), (0.022, 0.042, 0.028), shackle, bevel=0.003)
        kb.add_box((0.43, 1.07, side_z + sgn * 0.036), (0.115, 0.130, 0.046), padlock, bevel=0.009)
        kb.add_box((0.43, 1.06, side_z + sgn * 0.060), (0.024, 0.042, 0.012), backing, bevel=0.002)
        kb.add_frustum((0.43, 1.145, side_z + sgn * 0.036), 0.042, 0.042, 0.022, 10, shackle, rot_deg=(90.0, 0.0, 0.0))
    return kb


def main() -> int:
    families = ("iron_gothic", "first_age_delve", "sengoku_shogunate", "grotto_sanctum")
    fixtures = (
        ("iron_cresset", build_fixture_iron_cresset, 900),
        ("sengoku_lantern", build_fixture_sengoku_lantern, 900),
        ("bio_crystal", build_fixture_bio_crystal, 900),
        ("sanctuary_brass", build_fixture_sanctuary_brass, 900),
        ("abyssal_brazier", build_fixture_abyssal_brazier, 900),
    )

    jobs: list[tuple[Callable[[], KitBuilder], Path, int]] = []
    for name, fn, max_tris in fixtures:
        jobs.append((fn, KITS_ROOT / "fixtures" / f"{name}.glb", max_tris))
    for fam in families:
        jobs.append((lambda f=fam: build_wall_plinth(f), KITS_ROOT / fam / "wall_plinth.glb", 120))
        jobs.append((lambda f=fam: build_wall_cornice(f), KITS_ROOT / fam / "wall_cornice.glb", 120))
    jobs.append((build_door_broken, KITS_ROOT / "shared" / "door_broken.glb", 900))
    jobs.append((build_door_lock, KITS_ROOT / "shared" / "door_lock.glb", 700))

    receipts = []
    for fn, out_p, max_tris in jobs:
        receipts.append(_export_kit_glb(fn, out_p, max_tris))

    orig_qa_png = arch_kits.QA_PNG
    try:
        arch_kits.QA_PNG = QA_PNG
        arch_kits._render_contact_sheet(jobs)
    finally:
        arch_kits.QA_PNG = orig_qa_png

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
