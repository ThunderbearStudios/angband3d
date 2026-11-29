# Execution State (Read First, Update Last)

## Active Task
**v14.0.1 — Wave 6 Hotfix: 360° Wall/Floor/Vein Frustum Culling, Vein Continuity & Nearest-Tile GPU FoW — COMPLETE**

- **Checklist** (`v14.0.1`):
  - [x] **Waves 0–4C**: Rootless Podman (`yasd3d.service` in `yasd3d.slice` CPUs `4-5,12-13`, off `games.slice`), `vault.db` SQLite WAL, Cloudflare Edge Worker + Cloud Run failover, Protocol v1.3, `@layer` CSS, Three.js `r187` default (`?flag_RENDERER_THREE_V2=0` `r128` fallback), HRTF SFX, Opus `.ogg` Jukebox, HDR PostFX.
  - [x] **Wave 6 (`v14.0.0`)**: Perf Loop (`row.t`, GPU FoW `DataTexture`, binary heap A* & Dijkstra Explore), `.ktx2.glb` sidecars (`36.03 MB` Town VRAM), `splash-critical.css` (`1.92 KB .br`), HTTP `103` Early Hints, `fcb.wasm`, `16-light` shader array, `targetxy`, R2 `v14.0.0` + Edge Worker live.
  - [x] **Wave 6 Hotfix (`v14.0.1`)**: Fixed `InstancedMesh` `frustumCulled = false` across world/vein (`dungeon3d-chunks.js`) and pillar/decal/hazard (`dungeon3d-decals.js`) meshes, stopped mutating shared `geometry.boundingBox`/`Sphere`, removed 40% vein-wall hole thinning (`keepVeinDetail`), switched `dungeon3d-fow-tex.js` to `NearestFilter` + `0.45*cs` wall inset + dimension-change clear, respected outdoors/blind state in `tickSmoothVisibility`, and added 360° wall-visibility guards to `verify_visual_and_perf_gate.js` + `test_9realm_soak_wave6.js`.

## Completed Workstreams
| WS | Scope | Status |
| :--- | :--- | :--- |
| WS0–Wave 4C | 9 Realms, OVH/Edge, Protocol v1.3, `@layer` CSS, Three.js `r187` Default | `[x]` |
| Wave 6A–6F | `v14.0.0` Perf Loop, KTX2/GLB VRAM, Cold Boot, FCB WASM, Visuals/Audio, `targetxy` | `[x]` |
| Wave 6.1 | `v14.0.1` 360° Wall Frustum Culling, Vein Continuity & GPU FoW Fix | `[x]` |

## Mandatory Verification Gate (`v14.0.1`)
1. `node tools/build_client.js && node tools/precompress_assets.js`
2. `node tools/check_loc_budget.js && node tools/check_version_sync.js`
3. `node tools/run_tests.js --tier fast` | `node server/test/server_test.js`
4. `node tools/verify_visual_and_perf_gate.js` | `node tools/test_9realm_soak_wave6.js` | `node tools/pre_push_ci_gate.js`
