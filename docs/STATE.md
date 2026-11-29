# Execution State (Read First, Update Last)

## Active Task
**v14.0.0 — Waves 0–6 (6A–6F) Performance, KTX2/GLB VRAM, Cold Boot, 3D Visuals/Audio & 9-Realm Overhaul — COMPLETE**

- **Checklist** (`v14.0.0`):
  - [x] **Waves 0–4C**: Rootless Podman (`yasd3d.service` in `yasd3d.slice` CPUs `4-5,12-13`, off `games.slice`), `vault.db` SQLite WAL, Cloudflare Edge Worker + Cloud Run failover, Protocol v1.3, `@layer` CSS, Three.js `r187` default (`?flag_RENDERER_THREE_V2=0` `r128` fallback), HRTF SFX, Opus `.ogg` Jukebox, HDR PostFX.
  - [x] **Wave 6A (Perf Loop)**: Terrain `"t"` glyph rows across all 5 native bridges & cartridges, `Uint16Array` feat cache, `198×66` GPU FoW `DataTexture` (`dungeon3d-fow-tex.js`), CRT yaw skip, static minimap key, binary heap A*, Brogue hazard avoidance, Dijkstra Auto-Explore, 1-deep input buffer.
  - [x] **Wave 6B (VRAM & GLBs)**: KTX2 atlases, `Dragon.glb` morph-pruned (`284.93 KB`), `115` `.ktx2.glb` sidecars wired in `_loadSingleGltfScene` & `_loadGltfTemplate`, Town sign canvas 0.5× scaling, `assets` (`232.83 MB < 250 MB`), Town GPU VRAM (`35.19 MB <= 42 MB`, `ktx2=33`).
  - [x] **Wave 6C (Cold Boot & WASM)**: `splash.min.css` (`1.92 KB .br`), async `#app-main-css`, `readyState` DOM guards, HTTP `103` Early Hints (`early-hints.js`), tree-shaken `three-v2-entry.js` (`91` symbols), rebuilt `silq.wasm` & `fcb.wasm` (`8/9` local WASM/Cartridge realms), `ASSETS_R2` (`R2_ASSET_PREFIX = "v14.0.0"`).
  - [x] **Wave 6D–6F (Visuals, Acoustics & Tactics)**: `16×16` chunk culling, 16-light sconce array & float16 PMREM, realm particles & height mist, pillars/decals/hazard clouds, 3-IR acoustic convolver, 1-packet `targetxy`, lazy `tactical-hud.min.js` (`10.4 KB min`), `10`-turn `yasd-autopsy.js`, Chrome 9-realm + `r128` soak (`test_9realm_soak_wave6.js`).

## Completed Workstreams
| WS | Scope | Status |
| :--- | :--- | :--- |
| WS0–WS95 | 9 Realms, 3D Bestiary, Codex, Checkpoints, Linux `0.<slot>` (`v12.0.0–v13.1.4`) | `[x]` |
| Wave 0–4C | Security, OVH/Edge, Protocol v1.3, `@layer` CSS, Three.js `r187` (`v13.3.0–v13.3.4`) | `[x]` |
| Wave 6A–6F | Perf Loop, KTX2/GLB VRAM, Splash Split + 103 + FCB WASM, 3D VFX/Audio, `targetxy`, 9-Realm Soak (`v14.0.0`) | `[x]` |

## Mandatory Verification Gate (`v14.0.0`)
1. `node tools/check_loc_budget.js && node tools/check_version_sync.js && node tools/audit_three_exports.js`
2. `node tools/run_tests.js --tier fast` | `node server/test/server_test.js` | `python tools/smoke_test.py` | `node tools/test_9realm_menu_prompts_e2e.js`
3. `node tools/verify_visual_and_perf_gate.js` | `node tools/test_9realm_soak_wave6.js` | `node tools/pre_push_ci_gate.js`

## Remote Deploy Commands (When Deploying `v14.0.0`)
- `node tools/upload_r2_assets.js --prefix v14.0.0`
- `npx wrangler deploy -c edge/wrangler.yasd3d.toml`
- OVH (`yasd3d.service` in `yasd3d.slice`, leaving `games.slice` untouched): `git pull`, rebuild native binaries (`angband`, `silq`, `frogcomposband`, `hengband`), restart `yasd3d.service`.
