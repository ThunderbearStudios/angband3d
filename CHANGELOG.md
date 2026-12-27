# Changelog & Release Notes

All notable changes to `angband3d` are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [v14.5.1] — 2026-12-26

### Model Texture Tearing Fix, World Lookdev & Contact AO, Action/Spell VFX Overhaul, 9-Realm Source-Aware Dispatch & r128 VRAM Cut

- **Model Texture Tearing & Hero/Boss KTX2 Upgrade (`dungeon3d.js`, `dungeon3d-proc-textures.js`, `dungeon3d-model-governor.js`, `optimize_wave6b_glbs.js`)**:
  - Stopped injecting unnormalized procedural normal maps onto textured UV-packed character/monster GLBs, normalized `procNormToRgb` + periodic scale/chitin/fur normals, enforced `ClampToEdgeWrapping` + texture `anisotropy` on packed character/monster atlases, removed synthetic `aoMap` noise injection and `1.25` crush on Puglin/Imp, moved countershade & wraith rim before tonemapping with safe normalize and `depthWrite: true`, guarded `!m.map.isCompressedTexture`, and replaced blind LRU `_sharedTexture` skips with live ref scanning across `_tintedMatPool` and `monsters[*]._heldAttachments`.
  - Upgraded 16 hero character & boss `.ktx2.glb` sidecars (`characters/*`, `lich_king`, `balrog_lord`, `morgoth`, `clockwork_owl`, `Dragon`, `demon_skull`) from ETC1S `qualityLevel: 140` to `qualityLevel: 245` / `compressionLevel: 3`.
  - Scoped legacy r128 `disp.jpg` loads strictly to vein/cliff sets, reused `medieval_blocks_05` for `angband_crypts` ceilings, detached `OutdoorWorldGroup` indoors (`dungeon3d-outdoor.js`), skipped `bark_willow_02` on treeless Angband Town (`dungeon3d-environment.js`, `dungeon3d-proc-textures.js`), and dropped speculative r128 Tier-2 PolyHaven sets, cutting legacy r128 Dungeon L1 VRAM from `141.19 MB` to **`59.13–64.38 MB`** (`-54%` to `-58%`).
- **World Graphics & Intel UHD 620 Lookdev (`dungeon3d-outdoor.js`, `dungeon3d-foliage.js`, `dungeon3d-town.js`, `dungeon3d-atmosphere.js`, `dungeon3d-environment.js`, `dungeon3d-tactical.js`, `dungeon3d-v2-pipeline.js`)**:
  - Added single-draw `InstancedMesh` soft radial Contact AO discs grounding trees & boulders/rubble, lifted crag/boulder vertex AO floors and removed redundant `0.68x` outdoor mountain darkening, softened foliage canopy contrast, widened outdoor height-blend margin (`-0.16` → `-0.36`), collapsed redundant `yasdOFbm2` terrain calls, added damp cobblestone gutter darkening & puddle roughness variation, declared `uOutdoorHorizonCol`, switched `OutdoorHorizonSkirt` to `MeshBasicMaterial` + `FrontSide`, improved warm-key / cool-sky contrast, reduced wilderness fog (`0.0076` → `0.0048`), restored daytime glossy/warm town windows & lanterns, removed gable `DoubleSide`, cached `cedarMat`, and sharpened town plaster/stone UV tiling.
- **Action & Spell VFX Overhaul (`dungeon3d-vfx.js`, `dungeon3d-tactical.js`, `dungeon3d.js`)**:
  - Purged `_activeCastSignatures` and `trailBeeds` on reset/purge with `_shared*` guards, capped active arrays (`floatingTexts: 32`, `activeProjectiles: 28`, `_activeCastSignatures: 12`), ticked `uTime` on all 9 realm cast signatures, restored floating-text pop-in bounce (`baseScaleX`/`baseScaleY`), fixed UVs on beam sheath, Hengband ofuda cards, and `chaos_rift` tori, shared unit beam cylinders, wired animated `yasd_vfx_slash_arc_v2` onto melee slashes, removed dead `outerLineMat`, and wired scroll/rod fallback teleport VFX.
- **9-Realm Source-Aware Menu & Item Dispatch (`sanctum-ui.js`, `item-sheet.js`, `command-dispatcher.js`, `prompt-mirror.js`, `screen-context.js`, `entity-menu.js`, `test_command_dispatcher.js`)**:
  - Tagged `ItemSheet` view-models with `source` (`equip`/`pack`/`floor`/`quiver`), propagated `source` from Sanctum/ItemSheet/EntityMenu, added dynamic one-shot `/`, `-`, `|` container switching in `CommandDispatcher` for Angband-family realms (skipping `takeoff`/`remove`/`pickup`), added floor scoping in `ScreenContext`, updated dynamic `PromptMirror` chip labels, and locked the fix in `test_command_dispatcher.js` (`77/77`).
- **Verification Receipts (`⊢ PROVED`)**: `pre_push_ci_gate.js` PASS (`70/70` fast + `0001-bridge-frontend.patch` clean apply & parity + server boot), `24/24` server tests, `11/11` engine smoke tests, `10/10` 9-realm menu E2E, `test_outdoor_fidelity.js` PASS, `test_command_dispatcher.js` `77/77` PASS, `test_wave2b_3d_world.js` PASS, dual 7-viewport visual/perf gate PASS (`r187` Town VRAM `25.83 MB` / `ktx2=33` / `batched=2` / DL1 `15.38 MB` + `r128` x2 Town `58.08–60.33 MB` / DL1 `59.13–64.38 MB`, WCAG `8.76–18.32:1`, `0` blurs/overlaps/emojis), `check_loc_budget.js` (`21` within budget, `0` exceeded), `check_version_sync.js` (`14.5.1`), `boot+game.min.js.br` `277,410 B / 286,720 B`, `assets` `231.60 MB / 250 MB`.

## [v14.5.0] — 2026-12-25

### 🌌 Ambient Dungeon Ecology, Skyrim PBR & Sconces, PoE2 Sanctum Polish, Security/Ironman Hardening & VRAM/Asset Optimization

- **Ambient Dungeon Ecology & Skyrim-Tier PBR/Lighting (`dungeon3d-atmosphere.js`, `dungeon3d-lights.js`, `dungeon3d-tactical.js`, `dungeon3d-realm-kits.js`, `dungeon3d-town.js`, `dungeon3d-outdoor-props.js`, `dungeon3d-v2-pipeline.js`)**:
  - Added instanced subterranean & outdoor ecology (ceiling stalactites/drips/puddles with fountain `f !== 44` exclusion, crevice beetles, fluttering moths/fireflies, birds, corner cobwebs, light shafts, lava embers, floor drafts, falling leaves, death vignette) with cached reduced-motion handling, `256×256` ecology atlas, `lowTier` bounds guarding `MAX_INSECTS = 10`, floor-swap `stalMat` rebinding, and full `dispose()` cleanup (`_sconceHaloSystem`, `_heightMistMesh`, `_ambientParticles`).
  - Upgraded to GGX + Schlick Fresnel 16-light shader, `0x2` `inView` wall-sconce activation, preserved native GLB PBR/ARM maps (`keepTexSet` protecting shared `metallicRoughnessTexture` on outdoor foliage), watertight gambrel town roofs, Ultra preset support, and `Dungeon3DV2Pipeline.resolveGlbUrlAsync()` routing town accents, realm kits, and Paperdoll props to KTX2 `.ktx2.glb` sidecars.
  - Re-encoded 24 PolyHaven ARM KTX2 maps to `512px` (`JPG 22.15 MB -> KTX2 11.27 MB`), pruned redundant `.glb.br` sidecars where sibling `.ktx2.glb` exists (`precompress_assets.js`), reducing Town `r187` GPU texture VRAM to **`29.78 MB`** (`textures = 123 < 128`, `ktx2 = 39`, DL1 `16.50 MB`) and disk assets to **`229.66 MB / 250 MB`**.
- **PoE2 Character Sanctum, Live 3D Paperdoll Studio & 9-Realm Frame Normalization (`realm-frame-normalizer.js`, `sanctum-ui.js`, `sanctum-merchant.js`, `sanctum-paperdoll.js`, `sanctum-ui.css`, `screen-context.js`, `hud.js`)**:
  - Added `RealmFrameNormalizer` with prototype-pollution scrubbing, `18/xx` stat formatting (`STR 18/20`, `LOC Town`), and 9-realm play/dead/force-terminal Sanctum guards; fixed FrogComposBand `ui.cursor.active` inventory routing in `screen-context.js` (`needsTerminal === true` on `i`/`e`).
  - Refined `SanctumPaperdoll` studio lighting and framing for `ColorManagement.enabled = false` (`mkStudioDarkColor` true scotopic obsidian backdrop, unclipped brass pedestal, aspect-adaptive camera Z, removed clipping pillars, isolated from outdoor daylight skybox IBL, aligned right-hand melee grip), widened `.sanctum-brand`, wrapped `.sanctum-pack-head`/`.sanctum-search`, and replaced `hud.js` Unicode crest emojis with inline SVG `<use href="#ico-..."/>` (`UI-DARK-01`).
- **Security, Ironman, 9-Realm, Audio & LOC Headroom (`save-vault-routes.js`, `server.js`, `session-staging.js`, `domain-config.js`, `cartridge-core.js`, `nethack-bridge.js`, `rogue-bridge.js`, `audio-acoustics.js`)**:
  - Hardened `handleRestoreCheckpoint` (`sanitizeFilename`/`isReservedFilename`, case-insensitive `readdir`, unconditional `.ironman` & owner-token checks including `.living.sav`), upload/sync (pre-kill owner check, Ironman dead-resurrection `403`, exclusive `.owner.json` before rename), strict host/redirect validation, single-token WS `vaultHash`, persisted `.ironman` enforcement, Hengband EN/JP binary selection, Rogue frozen/held `phase === 'play' && menuMode === 'none'` guard + `'a'` collision fix, NetHack spell/deity/piety exposure, and WebAudio node/loop cleanup (`audio-acoustics.js:dispose()`).
  - Extracted `server/src/session-staging.js` from `server.js` (**`4,408 / 4,700` LOC**, `292` lines headroom reclaimed).
- **Verification Receipts (`⊢ PROVED`)**: `70/70` fast suites (`node tools/run_tests.js --tier fast`, incl. `test_skyrim_pbr_and_sconces.js`), `24/24` server tests, `11/11` C bridge smoke tests, `10/10` 9-realm menu E2E, `test_poe2_sanctum_9realm_e2e.js` PASS, `verify_cross_realm_menus.js` PASS, `20/20` headless 9-realm playtest soak (`0` bugs), dual 7-viewport visual/perf oracle PASS (`r187` Town VRAM `29.78 MB` / `textures=123` + `r128` rollback `71.61 MB` / `textures=59`, WCAG `8.76–18.32:1`, `0` blurs/overlaps/emojis), `check_loc_budget.js` (`0` exceeded), `check_version_sync.js` (`14.5.0`), `boot+game.min.js.br` `275,502 B / 286,720 B`, `assets` `229.66 MB / 250 MB`.

## [v14.4.0] — 2026-12-17

### ⚔️ PoE Character Sanctum, Live 3D Equipped Paperdoll Studio, In-3D Merchant Sanctum & 23-Model Graphics Overhaul

- **Character Sanctum & Live 3D Equipped Paperdoll Studio (`sanctum-ui.js`, `sanctum-paperdoll.js`, `sanctum-ui.css`, lazy `sanctum-ui.min.js/.css`)**:
  - Added a scotopic obsidian-and-brass 3-column **Character Sanctum** (Pack/Quiver/Floor filtering, item stat compare deltas, `ItemSheet` real verbs & 1–4 quickbar binding, 9-realm Spells/Songs/Forge abilities, and searchable Unified Command Compendium) gated behind `YASD_FLAGS.SANCTUM_UI_V1` with zero eager bundle impact (`boot+game <= 286,720 B`) and zero `.innerHTML`/emoji (`CWE-79` / `UI-DARK-01` clean).
  - Implemented `SanctumPaperdoll` single-renderer WebGL `setScissor()`/`setViewport()` studio pass (`try ... finally` state restore) rendering the hero's class/race GLB (`dwarf`, `dark_elf`, `sorceress`, `valkyrie`, `samurai`, `priest`, `rogue`, `ranger`, `guard`) with Mixamo bone weapon/lantern/helm/cloak attachment, PBR armor finish, orbiting ring/amulet gems, PMREM IBL reflections, and orbit/zoom turntable controls.
- **In-3D Merchant Sanctum & Settings Switchability (`sanctum-merchant.js`, `merchant-overlay.js`, `settings-modal.js`, `input.js`)**:
  - Built dual-pane Shop & Home vault Sanctum (`Stock` vs. `Pack`) parsing canonical `frame.term.rows` across all 9 realms with live affordability colors, equip compare deltas, contextual footer quick-actions, and instant `[Tab]` / `[Alt+T]` switch to Classic 80×24 CRT mode (plus persistent **Classic 80x24 CRT Menus** toggle in Settings).
  - Fixed `merchant-overlay.js` `.kind === 'store'` -> `.mode === 'store'` classification and wired lazy escalation in `item-sheet.js`, `command-palette.js`, `input.js`, and `boot.js`.
- **Stage A Graphics, Lighting, Kit Architecture & 23-Model Bestiary Overhaul**:
  - Ingested **23 new/remastered Float32 Meshopt GLBs** (zero `libmeshy`/`tripo` leaks, normalized idle/walk/run/attack/death 5-clip rigs on `dwarf.glb`, `sorceress.glb`, `mummy.glb`, `ogre.glb`, `skeleton_knight.glb`, plus `archangel`, `lich_king`, `vampire_lord`, `dark_elf_warrior`, `samurai_red_mask`, `gargoyle`, `siren_banshee`, `mimic_chest`, architectural arches/stalls/altars/fountains/lanterns, and hero equipment props) wired across `master-bestiary.js`, `master-item-registry.js`, `dungeon3d-realm-kits.js`, `dungeon3d-town.js`, and `dungeon3d-tactical.js`.
  - Upgraded dungeon & town lighting (`dungeon3d-lights.js`, `dungeon3d-atmosphere.js`, `dungeon3d-v2-pipeline.js`, `dungeon3d-model-governor.js`) with warm hero lantern wash, cool blue-slate rim lighting, de-voxelized architectural arches, and `sw.js` `angband3d-assets-v6` cache bump.
- **Verification Receipts (`⊢ PROVED`)**: `69/69` fast suites (`node tools/run_tests.js --tier fast`), `24/24` server tests (`node server/test/server_test.js`), `11/11` engine smoke (`python tools/smoke_test.py`), `10/10` 9-realm menu E2E (`node tools/test_9realm_menu_prompts_e2e.js`), `verify_visual_and_perf_gate.js` PASS (`234.21 MB < 250 MB` assets, Cold Load `28` reqs / `0` errors, Town `r187` VRAM `31.39 MB`, `ktx2=27`, `batched=2`, `pmrem=town_western`, DL1 `transferKB=6982`, WCAG contrast `8.76–18.32:1`, `0` blurs/overlaps), `pre_push_ci_gate.js` PASS, `check_loc_budget.js` (`21` within budget, `0` exceeded), `check_version_sync.js` (`14.4.0`), `boot.min.js.br` `28,169 B` + `game.min.js.br` `242,681 B` = `270,850 B` (`<= 286,720 B`), lazy `sanctum-ui.min.js.br` `15,020 B` + `sanctum-ui.min.css.br` `2,380 B`.

## [v13.3.4] — 2026-11-26

### 🌌 Waves 0–4C, 9-Realm Menu & PromptMirror Parity, Visual Remediation & Wire/Edge Performance

- **9-Realm Menu, `PromptMirror`, Spell Study & Live Settings Toggle (`screen-context.js`, `prompt-mirror.js`, `input.js`, `boot.js`, `settings-modal.js`, `hud-skin.css`, `server.js`)**:
  - Added `extractSpellItems()` (`screen-context.js`) and prioritized `'spell'`, `'string'`, and `'screen'` prompts ahead of `'item-list'`, fixing spell Study/Cast/Use Power menus (`G`/`m`/`p`/`U`/`Z`/`E`) across Vanilla Angband, FrogComposBand, Hengband (EN & JP), and NetHack.
  - Scoped `resolveScreenModelItems()` to active container headers (`Equip` vs `Inven` vs `Quiver`) and `(Inven: a-b)` ranges, eliminating equipment slot `a)` vs inventory slot `a)` collisions (`Rapier` vs `Spellbook`) and Sil-Q duplicate `a:` entries.
  - Added `{` / `}` and column-`>= 50` right-column action verb extraction (`{) Inscribe`, `k) Ignore`), item lore captions in `.prompt-mirror-desc`, zero-empty-overlay safety fallback to CRT, `input.js` direct key forwarding when a 3D prompt overlay is active, and a persistent live **`Prompt & Menu Style`** selector (`3D Prompt Overlays` vs `Classic 80x24 CRT Menus`) powered by `window.__setYasdFlag`.
  - Fixed a P0 Sil-Q `>8`-character owner-token parity split (`server.js:3763-3797`): mirrored `.owner.json` sidecars onto truncated 8-char Sil-Q disk slots and aligned WS owner verification (`4403` guard + reload parity).
- **9-Realm Expert-Panel Visual, Bestiary & Playtest Remediation (`v13.3.3`)**:
  - Auto-oriented initial camera spawn sightlines (`_pickInitialVistaFacing`), added daylight/nighttime `skyDomeMaterial` (`uDayFactor`), refined melee weapon viewmodel yaw & sculpted dragon hands, sized dungeon doors flush (`0.92m`), opened walk-in RYOD storefronts with plaza tie-breaker (`determineShopDoorOrientation`), skipped closed-door frontier shadow veils, replaced heavy Hengband town boulders with sculpted low-poly `rock_07` crags (`706,848 -> 12–5,977` tris), oriented `spear.glb` upright, wired cartridge store traversal pickup (`input-autonav.js`), normalized `kitten` scale (`0.34`), tightened D:1 non-town stair/CTA labels (`[<] Exit Dungeon`), compacted HUD pills (`11px` floor), and built `tools/playtest/` multi-realm muted headless + Chrome CDP harness (`--mute-audio` enforced).
- **Wire, Service Worker & Cloudflare Edge Performance (`precompress_assets.js`, `server.js`, `sw.js`, `edge/worker.js`, `edge/wrangler.yasd3d.toml`)**:
  - Added build-time **Brotli-11 (`.br`)** sidecar precompression for `.glb`, `.ktx2`, and `.bin` 3D assets (`71.29 MB -> br 42.90 MB`, `-39.8%`; e.g., `guard.glb` `771,280 -> 547,331` bytes, `-29.0%`) served directly by `server.js` with zero runtime CPU compression.
  - Updated `sw.js` `SHELL_ASSETS` to match exact `?v=` bundle URLs (removing redundant install double-downloads while keeping unversioned asset cache-miss revalidation) and raised `ASSET_CACHE` LRU capacity from `180` to `300`.
  - Enabled 7-day Cloudflare Edge PoP caching (`max-age=604800, stale-while-revalidate=86400`) on `/assets/*` and `/wasm/*` and `X-Edge-Cache` / `X-YASD-Origin` telemetry on `/api/realms` hits in `edge/worker.js`.
- **Infrastructure, Protocol, Renderer & UI Waves (`Waves 0–4C`)**:
  - **Wave 0–1 (ResonantOVH & Edge Failover)**: Deployed `ResonantOVH` rootless Podman primary (`yasd3d.service` isolated in `yasd3d.slice`, `MemoryMax=8G`, zero overlap with `games.slice`) behind Cloudflare Worker `yasd3d-edge` with automatic Cloud Run failover, `perMessageDeflate` WebSockets, NVMe media cache, and `vault.db` SQLite WAL metadata index.
  - **Wave 2 (C/C++ Bridges, Meshopt GLBs, 3D HRTF Audio, Opus Music & Sil-Q WASM)**: Added Protocol v1.3 dirty-row `map_delta`/`term_delta`, `128 KiB` `setvbuf`, deterministic `--seed`; `+8px` UV dilation + Float32 Meshopt GLB compression (`-54.8%` model disk); 3D HRTF audio (`AUDIO_HRTF_3D`) + `57` Opus `.ogg` music tracks (`-32.3%`); Splash boot split (`boot.min.js.br` `22.2 KB`); lazy **Sil-Q C-WASM** (`395.2 KB .br`); and Tier-2 mechanical fidelity upgrades for Brogue, DCSS, and Rogue 5.4.
  - **Wave 3 (CSS `@layer`, Native `<dialog>`/`popover`, AAA Ergonomics)**: Unified stylesheets under `@layer` (`!important` `3,814 -> 44`, `-98.9%`), migrated 10 modals to native `<dialog>`/`popover`/Container Queries, collapsed the top-right bar to 4 controls with an 8-slot SVG hotbar, and expanded mobile 3D viewport share.
  - **Wave 4 (Three.js `r187`, KTX2/BasisU, `BatchedMesh` & HDR PostFX)**: Shipped `three@0.187.0` ESM (`RENDERER_THREE_V2: true` default with `?flag_RENDERER_THREE_V2=0` `r128` rollback), 45 GPU-compressed KTX2 PBR textures (`-38.3%+` Town GPU VRAM), `BatchedMesh` town roofs/props, per-biome PMREM IBL, tier-gated half-res HDR `EffectComposer` (`GTAOPass` + `UnrealBloomPass` + `OutputPass`), and Schlick Fresnel Water + 2D Voronoi `F2-F1` Lava shaders.
- **Verification Receipts (`⊢ PROVED`)**: `61/61` fast suites (`node tools/run_tests.js --tier fast`), `24/24` server tests (`node server/test/server_test.js`), `11/11` engine smoke (`python tools/smoke_test.py`), `10/10` 9-realm menu E2E (`node tools/test_9realm_menu_prompts_e2e.js`), `7`-viewport visual/contrast/perf oracle PASS (`189.39 MB < 250 MB` disk, Cold load `25` reqs / `0` errors, Town `r187` VRAM `43.52 MB`, `ktx2=12`, `batched=2`, DL1 `transferKB=5727`, WCAG contrast `8.7–18.32:1`, `0` blurs/overlaps), `10/10` L1 + `10/10` L2 40-turn playtest soak (`0` bugs), `check_loc_budget.js` PASS (`21` within budget, `server.js` `4691/4700`), `check_version_sync.js` PASS (`13.3.4`).

## [v13.1.4] — 2026-11-18

### ⚡ Reddit Launch Traffic, Linux `0.<slot>` Save Parity, `tmpfs` Staging & Cloudflare Edge Hardening

- **Linux `SET_UID` (`0.<slot>`) Save Split-Brain Fixed (`domain-config.js`, `save-vault-routes.js`, `server.js`)**:
  - Unified `stripUnixUidPrefix` and `0.<slot>` fallback across `getOwnerRecordAsync`, `verifyOwnerToken`, `scanRealmSaveEntriesAsync` (`GET /api/saves`), `handleDownloadSingleSave`, `handleRestoreCheckpoint`, `handleDeleteSave`, `resolveSavefileNameAsync`, `hydrateSlotToDirAsync` (hydrating both `<slot>` and `0.<slot>` into `stageDir`), and `mirrorStagedSavesToPersistent` (canonicalizing mirrored paths back to `<slot>`).
  - Restores immediate visibility, download, and Lazarus Checkpoint `[R]` recovery for `frogcomposband` and `silq` saves created on Linux containers.
- **Zero-Stall Server & GCS FUSE Offload (`server.js`, `save-vault-routes.js`, `domain-config.js`, `app.js`)**:
  - Added `'angband'` to `STAGED_NATIVE_REALMS` (`angband`, `frogcomposband`, `silq`, `hengband` all run against local `/tmp` staging with `15s` non-forced mirror throttling and `12`-command autosave cadence), added `stageDir` short-circuiting on `GET /api/saves/:name`, restricted `.F00..F99` floor-sidecar scans via `hasFloorSidecarsForRealm`, and switched `/api/saves/sync` living snapshots + metadata indexing to zero-reread in-memory `saveBuf` paths.
  - Raised `/api/saves` cache TTL from `2.5s` to `30s` with singleflight `savesListInFlight` deduplication, memoized `resolveRealmEngine`/`getSaveDirsForRealm`/`/api/realms`, converted WS reconnect/save checks (`wss.on('connection')`, `spawnGameSession`) from `fs.*Sync` to `async`/`fs.promises`, added a bounded `staticHotMap` + RAM `.br` cache, tightened idle disconnect reaping to `90s` (`20s` in `setup`/dead), and throttled client `snapshotClientSaveToIndexedDB` background polling to `25s`.
- **Cloudflare Edge Static Cache Hardening (`edge/worker.js`)**:
  - Expanded `isCacheableStatic` (`/manifest.json`, `/robots.txt`, `/favicon.ico`, `?v=` JS/CSS, `/wasm/`, `/assets/`) and restored `Cache-Control: public, max-age=31536000, immutable` on versioned `?v=` assets after `GAESA` sticky-cookie stripping.

## [v13.1.3] — 2026-11-18

### 🛡️ 9-Realm Pre-Embark Character Review, Cold-Cache 2K PBR Buffer Gate & Mobile Menu Scroll

- **9-Realm Pre-Embark Character Review & Clean Realm Switcher (`birth-review.js`, `app.js`, `input.js`, `cartridge-core.js`, `nethack-bridge.js`, `engine-worker.js`, `local_bridge.js`, `network.js`, `save-vault-client.js`, `save-vault-routes.js`, `server.js`)**:
  - Quick-Play / Random Hero now pauses on the complete hero stats & equipment review sheet (`phase === 'setup'`, `isBirthReviewActive() === true`) across all 9 realms (`angband`, `silq`, `frogcomposband`, `hengband`, `nethack`, `dcss`, `brogue`, `rogue`, `ryod`), presenting **Start Adventure `[Enter]`**, **Reroll `[R]`**, **Realm Switcher dropdown**, **Custom `[C]`**, and **Main Menu `[Esc]`**.
  - Switching realms inside the pre-embark sheet rerolls cleanly in the chosen realm with zero state cross-contamination (`__activeRyodBlueprint` cleared when leaving `ryod`) and purges unstarted setup saves via `cleanupUnstartedSaveArtifacts`.
  - Fixed `LocalGameBridge.sendKey` tracking (`lastSentKey`/`sentKeyCount`), synced `SaveVaultClient` TOFU owner tokens to eliminate `HTTP 403` on Sil-Q initial snapshots, added `&optional=1` (`204 No Content`) on Turn-0 cloud save-mirroring checks (`snapshotClientSaveToIndexedDB` -> `handleDownloadSingleSave`) so C engines that defer initial `.sav` flushes never emit `404` console noise, and aligned Sil-Q `generateHeroName` to the C 8-char limit.
- **Cold-Cache 2K PBR Pre-Buffering, GPU Upload Gate & Native `<progress>` (`dungeon3d-proc-textures.js`, `dungeon3d.js`, `index.html`, `hud-skin.css`)**:
  - Added per-file texture load progress tracking (`_loadedCount`/`_totalCount`), `<progress id="loading-native-progress" class="yasd-progress-bar">` with explicit texture-buffering `role="status"` announcements, and `_suppressMenuPbrLoads` so background menu dioramas never starve dungeon textures.
  - Staged core room >=1024px PBR surfaces (`tier1Tasks`) and `renderer.initTexture(tex)` GPU uploads inside `awaitSceneAssetsReady` before dropping `#loading-overlay` on frame 1 (deferring non-critical background prewarm until after `gateDone`), and removed the inline `oncontextmenu` CSP violation in `index.html`.
- **Mobile Main Menu Touch-Scroll Restoration (`hud-skin.css`)**:
  - Restored vertical touch-panning scroll on `#main-menu-overlay:not(.hidden)` in mobile portrait (`390×844`) and landscape (`844×390`) via `touch-action: manipulation !important`, flex scroll column layout (`align-items: safe center`), `overflow: visible` on `.main-menu-card`, and multi-line wrapping on `.menu-daily-wide-btn`.

## [v13.1.1] — 2026-11-17

### 📖 2-Pane Adventurer's Codex, Novice Roguelike Primer, Corrected 3D Controls & Live Global Search

- **2-Pane `1440px` Adventurer's Codex (`#guide-modal`, `adventurer-guide.js`, `hud-skin.css`)**:
  - Replaced the cramped `900px` guide modal and multi-row wrapped button bar with a `1440px` Scotopic Obsidian & Warm Brass 2-Pane Codex (`z-index: 960`), featuring single-row `focusgroup="tablist nomemory"` scrollable tabs (`1..8`), a `268px` sticky 9-realm switcher rail grouped into Canonical C/C++ Engines and Instant Worker/Forge realms, and responsive breakpoints down to `390×844` mobile.
  - Resolved the `.guide-card` CSS class collision where inner mechanic/branch cards inherited the outer tattered-scroll/920px rules (`class="guide-entry-card"`), styled every keybind table row, callout, numbered tip, starter card, and era card cleanly, and verified `WEB-VISUAL-GATE-05` (`minTextRatio: 5.24–7.15`, `maxBodyTextRatio: 10.37`, `maxHeadingRatio: 13.17`, `halationViolations: 0`, `minControlBorderRatio: 3.96`, `horizontalOverflowPx: 0`) across `1440×900`, `1366×768`, and `390×844`.
- **Novice "What Is a Classic Roguelike?" Onboarding Tab & 1980–2026 Lineage**:
  - Added Tab `1. New to Roguelikes?` explaining classic turn-based roguelikes vs real-time action roguelites, the 4 Pillars of Fun (`0`-Turn Look, Emergent "Everything Works" simulation, YASD vs **Adventure Checkpoints**, and `Alt+T` Dual-Reality CRT terminal), an interactive **"Where Should You Start?"** Quick-Play/Manual picker, and a clickable 9-era **1980–2026 Roguelike History Grid**.
- **Corrected Controls, Live Cross-Guide Search & Input-Focus Fix (`input.js`, `app.js`)**:
  - Updated Tab `4. 3D Controls` with accurate `v13.1.1` bindings (`↑/↓`, `←/→`/mouse `0`-turn look, `Shift+←/→` strafe, `Home/PgUp/End/PgDn` diagonals, `Ctrl+PgUp/PgDn/Home` camera pitch, `Alt+W` opt-in WASD mode, `Alt+T`/`Shift+Tab` 3D↔Terminal, `Tab` Skills & Grimoire Deck, `Alt+E` Auto-Explore, `F11`/`Alt+Enter` Fullscreen, `Ctrl+K`, `Alt+L`).
  - Fixed `#guide-modal` key handlers in `input.js` (`closest('input, select, textarea')` guard) so typing into `#guide-global-search` and `#guide-helpfile-filter` never triggers guide navigation hotkeys, added live cross-guide instant search with clickable jump cards and `hidden="until-found"` find-in-page activation, and modularized ~660 LOC out of `app.js` into `server/public/js/adventurer-guide.js`.

## [v13.1.0] — 2026-11-17

### 🎨 Photogrammetry 3D Mineral Veins, Rigged 3rd-Party Bestiary Overhaul, Grid-Free Floors, Broad-Face Steel Blades & Zero Floor Clutter

- **Photogrammetry 3D Mineral Veins & Zero Decorative Floor Clutter**:
  - Replaced protruding procedural wall vein clusters with watertight `14×18` subdivided craggy rock wall geometry (`createCraggyVeinWallGeometry` in `dungeon3d-tactical.js`) using edge-pinned 3D heightmap vertex displacement (`sin(πu)·sin(πv)`) and crevice-locked `MAGMA`, `QUARTZ`, `GOLD SEAM` (`metalness = 0.96` strictly in seams), and `GEM SEAM` shaders bound to CC0 Poly Haven photogrammetry sets `marble_cliff_01` and `marble_cliff_02` (`emissiveMap = null`, Fog-of-War gated).
  - Enforced zero walkable-floor decorative clutter (`initDungeonSetDressing` / `emitDungeonSetDressing`, `_setDressingMeshes = []`) so no fake barrels, crates, cages, or non-item objects ever appear on empty floor tiles.
- **Dark-Fantasy 3rd-Party Rigged Bestiary Overhaul & Post-Yaw Skinned Centering**:
  - Upgraded `29` bestiary GLBs and `2` item GLBs (`staff.glb`, `rod.glb`) with curated CC-BY 4.0 / CC0 1.0 sculpted & rigged 3D models (`<= 512×512` embedded PNGs via `tools/upgrade_v13_1_visual_overhaul.js` and `tools/test_bestiary_no_aislop.js`), paired with volumetric translucent Green Ooze (`env_ooze_mound`), animated Storm Vortex (`bestiary_vortex`), and craggy `rock_07` rubble boulders.
  - Fixed `normalizeWrapper` (`dungeon3d.js`) to parent content inside `pivot` and apply `yawOffset` prior to `_computeTrueSkinnedBoundingBox(pivot)` so off-origin skinned rigs (`Grizzly Bear`, `Hydra`) center cleanly at `(0, y, 0)`.
- **Grid-Free Seamless Floors, Raised Stairwell Parapets & Broad-Face First-Person Blades**:
  - Switched floor tiles to exact `cellSize` abutment with uniform vertex AO (`colors.fill(1.0)`), restricted range-grid overlays strictly to active directional targeting cursors (`showRangeGrid = isCursorActive`), removed passive mouse-hover breadcrumb circles (`navBreadcrumbsMesh.count = 0`), raised descending stairwell stone parapets (`+0.15m`), and aligned broad-face first-person blade presentation (`+0.68` yaw) with brushed tamahagane steel tuning on `ph_katana` (`antique_katana_01`, preserving canonical `rotY = π/2` for world drops).
- **Verification & GPU Performance**: `45/45` fast suites (`node tools/run_tests.js --tier fast`), `23/23` server unit tests, `11/11` C bridge smoke tests, clean-checkout CI gate (`node tools/pre_push_ci_gate.js`), and `1.11ms..2.47ms` dungeon P50 GPU draw frame time (`Intel UHD Graphics 620`, `1920×1080`).

## [v13.0.2] — 2026-11-17

### ⚔️ 9-Realm Source-Code Parity, 100% 3rd-Party Sculpted Bestiary, Always-Readable Storefront Text & 2-Step Full-Viewport Main Menu (`v13.0.0` – `v13.0.2`)

- **Authoritative 9-Realm Mechanical & Manual Parity (`v13.0.0`)**:
  - **Rogue 5.4**: Authentic descending Armor Class (`recalcPlayerDefenses`, `swing()` combat formula, `arm` HUD telemetry), Aquator `0`-HP rust attacks (`+1` worse AC unless leather/rustproof), *Scroll of Scare Monster* floor sanctuary and 2nd-pickup crumble, secret door detection (`s`), Amulet of Yendor stairs-up gate on Depth 1, and restored `e` (Eat), `E` (Equip), and `D` (Discoveries) keybinds.
  - **NetHack 3.6.7**: Full 13-role roster (`a..m`), `stats.cha` / `align` / `hunger_state` telemetry, cursed item weld-locks until *Remove Curse*, `e` / `[` / `E` (Elbereth) key routing, and atomic extended commands (`#pray`, `#chat`) in `cartridges-worker-bundle.js`.
  - **DCSS 0.31 & Brogue CE 1.14**: Live `AC / EV / SH`, Octopode 8-ring slots (torso armor prohibited), `m`/`^`/`A`/`V`/`v`/`e`/`E` keybinds; Brogue authentic `level = 0 / exp = 0` strength-potion progression, `strReq`, and `split` / `caustic_bloat` / `corrode` specials.
  - **All 4 C/C++ Engine Bridges & `RealmCartridge v3`**: Emitted `melee_to_h`, `melee_to_d`, `blows`, `total_weight`, and formatted stat `disp` across Vanilla Angband, Sil-Q (`skills`, `melee_mod`, `song2`), FrogComposBand, and Hengband (`ac_base`, `ac_to_a`, real `max_depth`); wired `statSchema`, `defenseSchema`, `progressionSchema`, `capabilities`, descending-AC `ItemSheet.compareWithEquipped`, and realm-aware `YasdAutopsy`.
- **100% 3rd-Party Sculpted & Rigged Bestiary Overhaul (`v13.0.1`)**:
  - Replaced all procedural monster geometry with genuine 3rd-party sculpted/rigged GLBs (`<=512x512` PBR albedo + normal maps via `tools/restore_3rdparty_bestiary.js`), added `cockatrice.glb` and glacial `frost_construct.glb`, restored canine/werewolf/wolf/yeti/hellhound silhouettes with `+Z` forward `yawOffset` alignment, and fixed Brogue Bloat (`bestiary_quylthulg`), Sil-Q Wolf/Grimhawk/Nessa, Rogue Ice Monster/Yeti/Emu, and Angband named uniques.
  - Exhaustively audited `5,174` monster entries across all 9 realms (`tools/audit_9realm_bestiary_exhaustive.js`, zero unexpected `bestiary_horror` fallbacks).
- **Sil-Q Quick Start, HUD Clarity & Universal Fullscreen (`v13.0.1`)**:
  - Pre-spends Quick Birth Sil-Q XP cleanly (`4,800 / 5,000`), prevents turn-0 spawn damage, binds `Tab` -> Skills and `Alt+T` -> Classic Terminal across all 9 realms, displays full-width `EVN / PROT` when gold is absent, docks `#message-feed-window` center-bottom, and wires `F11` / `Alt+Enter` universal Fullscreen across splash, HUD, terminal, and mobile handheld console.
- **Flush Storefront Fascia + Always-Readable Floating Store Text & 2-Step Full-Viewport Main Menu (`v13.0.2`)**:
  - Mounted flush wooden `StorefrontFasciaSign` plaques directly on town lintels (`y = 2.65m`, zero door obstruction) paired with fog-immune `StorefrontFloatingLabel` (`1024x192` transparent floating text at `0..64m` with distance-adaptive scaling) and explicit GPU texture disposal.
  - Redesigned the title experience into a `1480px` responsive **2-Step Main Menu** (`Step 1`: `3x3` visual Realm Showcase + `Compare All 9 [R]` + `Play Today's Daily Seeded Challenge`; `Step 2`: Realm Dossier, New Hero Stakes selector, `[1]–[4]` Action Launchpad, `checkSavesReqSeq` race guard, and `#btn-menu-fullscreen`).
- **Verification**: `44/44` fast suites (`node tools/run_tests.js --tier fast`), `23/23` server tests, `11/11` C bridge smoke tests, `128/128` UI surface checks, and CDP visual verification.

## [v12.0.0 – v12.3.8] — 2026-11-10 to 2026-11-16

- **Canonical `yasd3d.com` Domain & Multi-Realm Architecture**: Consolidated web release on `https://yasd3d.com`; integrated 9 playable realms (4 native C/C++ engines + 5 offline browser cartridges), **RYOD Chimera Forge** deterministic seeds & Monster Avatars, **58-Track Interactive Jukebox** + `AudioDirector` threat-weighted hysteresis, `SaveVaultClient` dual local/cloud sync, Vertex AI sketches + `Enceladus` neural voice matrix, bilingual Hengband EN/Kanji/JP translation, solid-rect town roofs, rocky bottomless chasm cliffs, and chamfered 3D masonry.

## [v11.5.0] — 2026-11-05

### 🌟 8-Realm Mastery, 4-Model Canine & PBR Bestiary Overhaul, 48-Track Jukebox & Contextual Music Director, Chargen Helper Bar & Zero-Memorization HUD (WS48–WS50)

- **Web-Only Focus, Green CI & Incremental Multi-Stage Cloud Build (Pillars 1 & 2)**: Retired Windows .exe, Linux Godot C#, and Android .apk CI/release workflows to focus 100% on the web client (yasd3d.com) and installable Web PWA; reclaimed 7.05 GB of local build/music bloat and added .dockerignore + multi-stage server/Dockerfile layer caching.
- **Intelligent, Varied & Obvious 8-Realm Character Generation (Pillar 3)**: Added RealmCartridge.createRandomBirthPlanner(realmId, rngOrPreset) (`random`, melee, `ranged`, magic) handling point-buy allocation (Sil-Q, FrogComposBand, Hengband, Angband), Hengband realm-book/patron screens, and cartridge birth choices (NetHack, DCSS, Brogue, Rogue), plus #terminal-birth-helper-bar.
- **Authentic 8-Realm Mechanics, Equipment AC/EV & Hunger Clock (Pillar 4)**: Wired dynamic equipment AC/EV and weapon-dice combat formulas, nutrition decay (`food`) with HUD status badges (Hungry, Weak, Starving), Brogue **Scroll of Enchantment** item upgrades, and signature monster mechanics.
- **High-Craft 3D Bestiary, 4-Model Canine Overhaul, Stranded Asset Promotion & 8-Realm PBR Biomes (Pillar 5)**: Promoted 33 stranded 3D models and PBR textures; replaced single-mesh canines with a 4-model canine pack (_resolveCanine3DConfig: Husky.glb, ShibaInu.glb, Fox.glb, Wolf.glb); preserved multi-material arrays on multi-slot GLBs; added _enhanceCreatureStandardMaterial() with Albedo-AO micro-grain, anatomical bump/normal maps, dorsal/ventral countershading, and breath-element emissive veins; disambiguated Town Stores (`feat 7..14`) and closed doors (`feat 4`); added Sil-Q Anvil Forges (`feat 60`), randomized mountain peaks (`feat 30`), fixed the hafted-weapon shovel overwrite, and added dual-scrolling water/lava shaders.
- **Zero-Memorization HUD, Restored Target Card & Minimap Landmark Beacons (Pillar 6)**: Restored #reticle-target-card with 1-click contextual actions and status badges (👑 UNIQUE, 💤 ASLEEP, 💨 FLEEING); upgraded the 2D Minimap with high-contrast landmark beacons for <, >, 0 Forge, _ Altar, { Fountain, 1–8 Stores, and Unique/Boss crowns.
- **48-Track Jukebox, Contextual Music Director & 101-File Studio Foley (Pillar 7)**: Promoted 48 curated music tracks and 23 WAV action SFX; added interactive Jukebox inside #quick-volume-popover, SoundEngine.updateContextualMusic(frame, activeRealm), and 8 realm SFX methods.
## [v9.9.5] — 2026-10-20

### 👑 Master-Class Overhaul: Diegetic Grimoire & Armory Deck, Multi-Column Variant Menu Routing, 4-Realm Heraldic HUD, Mythic Crossroads, 60fps Allocation Zeroing & Security Hardening (`WS23–WS30`)

- **Multi-Column Terminal Hit-Testing & Variant Menu Routing (`WS25`, `screen-context.js`, `terminal.js`, `menu-router.js`, `Overlay.cs`)**:
  - Added `extractRowRegions(line)`, `extractMultiColumnItems(rows, isHeng, decode)`, and `detectRealmSubmenu(frame, realm, decode)` (`silq_ability_tree`, `silq_smithing_anvil`, `heng_char_sheet_p1/p2/p3`, `fcb_chaos_patron_contract`) so clicking columns 2 and 3 of character birth tables, Sil-Q `Tab` ability grids, Hengband `C` page 2, and FCB power menus dispatches the exact option key across both Web and Godot 4 C#.
  - Added `buildInventoryVerbSequence(verb, slotKey, options)` to emit `['Escape', verb, slotKey]` when executing action verbs (`w`, `d`, `k`, `I`) from Vanilla Angband's passive `i`/`e` screens (`MENU-02`).
  - Added a `6px` drag-threshold guard (`_mouseDidDrag`) on terminal `mouseup`, Shift-JIS decoding in `executeTouchAction` (`MENU-07`), and atomic `keys ` store purchases (`MENU-08`).
- **Diegetic Dark-Fantasy Grimoire & Armory Deck (`WS26`, `grimoire-deck.js`, `index.html`, `app.js`)**:
  - Built `RealmGrimoireDeck` with dirty-signature gating (`_lastSig`), rendering interactive rarity-bordered item cards, spell/ability tiles, Pack/Equipped/Quiver tabs, Sil-Q 7-Pillar Ability Tapestry & Anvil Forge controls, and a `Classic / Hybrid` toggle.
- **4-Realm Heraldic HUD Crests & Illuminated Obsidian-Vellum Terminal (`WS27`, `dungeon.css`, `hud.js`, `terminal.js`)**:
  - Replaced retro sci-fi CRT scanlines and `crtTurnOn` tube squash with `grimoireUnfurl` and an illuminated obsidian-vellum frame.
  - Added dynamic `body[data-realm]` heraldic palettes and crests (`#char-realm-crest`) for Morgoth's Iron Crown (`angband`), the Three Silmarils (`silq`), the Sign of the Logrus & Unicorn (`fcb`), and the Five Elemental Rings (`hengband`).
- **Non-Modal 3D Entity Inspection Popover, 4-Realm Story Architectures, Mythic Crossroads & Creature Parley (`WS24 & WS28`, `chronicle-grounder.js`, `chronicle-manager.js`, `chronicle.css`)**:
  - Clicking 3D creatures or floor items opens a non-modal popover (`#entity-inspect-popover`, `popover="manual"`) with zero keyboard focus stealing (`L51`), preempted immediately on any gameplay input (`preemptForGameplay`).
  - Added realm-authentic narrative divisions (*Books of the Siege*, *Cantos of the Lay of Leithian*, *Shadow Walks & Arcana Readings*, *Scrolls of the Five Rings*), interactive **Mythic Crossroads** vows (`swearMythicVow`), and **Creature Parley** (`triggerCreatureParley`).
- **Authentic Open-License Artist 3D Bestiary, 60fps Zero-Allocation Loops, Acoustic Foley & Server Hardening (`WS23, WS29, WS30`)**:
  - Upgraded bestiary and arcane item `.glb` models from curated open-license (`CC0`/`CC-BY`) artist sculptures via non-destructive `upgradeGlbBuffer` (`L50`).
  - Reused `_tmpLightningVec` in the 60fps lightning loop, cached `entity._emissiveMaterials` on monster hit flashes, and added 6 procedural WebAudio foley cues (`playParchmentTurn`, `playIronLatch`, `playAnvilStrike`, `playHarpChord`, `playTrumpSnap`, `playKotoPluck`).
  - Replaced synchronous `Atomics.wait` and `fs.readFileSync` on hot server paths with async `setTimeout` / `fs.promises.readFile`, upgraded `sketchCache` keys to full SHA-256 digests, and enforced `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, and `Referrer-Policy: strict-origin-when-cross-origin`.

## [v9.9.0] — 2026-10-19

### 🏰 Complete 4-Realm 3D Bestiary Overhaul, Studio Foley & Convolution Reverb, Next-Gen 3D Action VFX, Vertical Apothecary Medicine Vials & Tattered-Scroll / Charred-Wood HUD (`Waves 19–21`)

- **Complete 4-Realm 3D Bestiary Taxonomy & 16 Dedicated `.glb` Models (`Wave 19`, `tools/build_bestiary_glbs.js`, `dungeon3d.js`, `MonsterModelResolver.cs`)**:
  - Built 16 anatomically unmistakable, UV-mapped, multi-material binary glTF 2.0 (`.glb`) bestiary models (`centipede.glb`, `beetle.glb`, `ant.glb`, `scorpion.glb`, `floating_eye.glb`, `worm_mass.glb`, `jelly_ooze.glb`, `mushroom_cluster.glb`, `vortex_elemental.glb`, `quylthulg.glb`, `hydra.glb`, `naga.glb`, `bat.glb`, `bear.glb`, `lizard.glb`, `aquatic.glb`) and welded smooth vertex normals + box-projected `TEXCOORD_0` UVs into `giant_spider.glb`, `snake.glb`, `wasp.glb`, and `frog.glb`.
  - Eliminated cross-realm glyph collisions across `angband`, `silq`, `frogcomposband`, and `hengband` (including Sil-Q `&` thorns, `s`/`S` serpents vs spiders, `G` giants, `v` vampires, `w` phantoms, `N` nameless horrors, and animated coin/weapon/potion/scroll mimics).
- **78-File Open-Source Studio Audio Bank, Non-Vocal Combat Foley & Stereo Dungeon Convolution Reverb (`Waves 20–21`, `tools/fetch_open_sfx.js`, `audio.js`, `AudioManager.cs`)**:
  - Bundled 78 clean, non-vocal studio sound recordings from **Kenney RPG Audio & Impact Sounds (`CC0 1.0`)** and **The Battle for Wesnoth Core Sound Library (`GPL-2.0+`)** for medieval steel blades, axes, maces, flails, spears, heavy plate/shield blocks, bows/crossbows, stone/grass/wood footsteps, doors, chests, coins, scrolls, potions, and elemental spells/breaths.
  - Added a 2-channel **Stereo Stone-Dungeon Convolution Reverb Bus** (`createDungeonReverbImpulse` + `reverbConvolver`) with early stone reflections (`11ms..61ms`) and lowpass-damped acoustic decay.
  - Sanitized combat audio (`L41`): purged all guttural/groaning humanoid and monster vocal files (`orc_hit`, `goblin_hit`, `troll_hit`, `zombie_hit`, `lich_hit`, `squishy_hit`, `wail`, etc.) so melee exchanges sound like crisp medieval steel, armor deflection, and bone clatter.
- **Zero-Leak Singleton 3D Action & Spell VFX (`Wave 20`, `dungeon3d.js`)**:
  - Eliminated per-hit `SphereGeometry` GPU VBO allocation in `spawnHitSparks` by pre-allocating 11 shared singleton VFX geometries (`_ensureSharedVfxResources`).
  - Upgraded 3D combat & spell graphics with weapon-specific crescent blade cleaves (`slash`), blazing X-cleaves (`crit_slash`), dual seismic shockwave rings (`blunt`), high-velocity thrust lances (`pierce`), volumetric dragon breath cones (`breath`), multi-branch forked lightning (`lightning`), impact detonation domes (`spawnDetonationDome`), and runic ascension pillars (`aura`).
- **Vertical Apothecary Medicine Vials & Tattered-Scroll / Charred-Wood HUD & Menus (`Wave 21`, `tools/build_hud_textures.js`, `dungeon.css`, `Overlay.cs`)**:
  - Replaced the round HP/Mana globes with graduated **Twin Vertical Apothecary Medicine Vials** featuring hammered brass & cork neck collars (`.vial-neck-collar`), etched glass graduation ticks (`apothecary_vial_overlay.svg`), vertical liquid meniscus columns (`#hp-fill`, `#sp-fill`), and side-mounted tabular telemetry readouts across both Web and Godot 4 C#.
  - Styled structural HUD docks (`#char-panel`, `#action-bar`, `#hud-footer`, `#minimap-container`, `#touch-controls`) in **Charred Iron-Bound Wood** (`charred_wood.png`) and lore windows/menus (`#message-feed-window`, `#chronicle-window`, `.splash-card`, `.main-menu-card`, `.pause-card`, `.terminal-card`, `.load-card`, `.guide-card`, `.cmd-palette-card`, `.death-panel`) in **Tattered Parchment Scrolls** (`tattered_scroll.png`).
- **158.9 MB Bloat Reduction & Bulletproof Android/Release CI (`Wave 21`, `L43–L44`)**:
  - Purged 158.9 MB of unreferenced legacy demo audio/video frame caches from `server/public/assets/`.
  - Fixed Android `assembleRelease` CI signing fallback (`signingConfigs.release.storeFile != null ? signingConfigs.release : signingConfigs.debug` in `android/app/build.gradle`) so GitHub Actions releases build and publish cleanly even when custom keystore secrets are absent.

## [v9.4.3] — 2026-10-12

### Android Signing Key Rotation & Save Migration (WS10.2 / D14 / G-F)
- **Key Rotation**: Rotated release signing configuration out of the repository; hard-coded credentials removed from `build.gradle` in favor of environment variables (`ANDROID_KEYSTORE_PATH`) or local gitignored `keystore.properties`.
- **Save Portability Notice**: Because the Android APK is distributed standalone (outside Google Play), rotating the signing certificate prevents in-place APK upgrades. Existing players must export their saves (`Esc` -> `Export Save`), uninstall the older build, install the new APK, then import their saves.
- **Android Version Bump**: Updated `versionCode` to 90403 and `versionName` to `9.4.3` to match canonical versioning.

## [v2.0.0] — 2026-10-01

### 👑 Production Major Release: Modern Windows Desktop Standalone, Multi-Platform Parity & ThunderbearStudios Organization Home
The landmark `v2.0.0` major release delivers full multi-platform parity across Windows, Android, Web, and Godot, completes the official migration to the **ThunderbearStudios** organization, introduces the high-performance native Windows Standalone Desktop application, and establishes 100% universal save game portability across all supported environments.

### Added & Enhanced
- **Official Organization Home (`ThunderbearStudios`)**:
  - Migrated the primary project repository, documentation, download endpoints, and issue tracker to [https://github.com/ThunderbearStudios/angband3d](https://github.com/ThunderbearStudios/angband3d).
  - Fully scrubbed all legacy personal handles, broken URLs, and local compiler paths across all client, engine, and server assets.
- **Modern Windows Standalone Desktop Host (`desktop/Angband3D.csproj`)**:
  - Engineered a native Windows executable (`Angband3D.exe`, ~154MB self-contained) powered by .NET 8 WinForms and Microsoft Edge WebView2.
  - Zero installation requirements or dependencies: embeds the complete WebGL 2.0 3D renderer and runs the Angband 4.2.6 C WebAssembly engine 100% offline with 0ms input latency.
  - Seamless borderless fullscreen toggle via `F11` / `Alt+Enter`, native window icon, dark fantasy window framing (`#030407`), and DevTools diagnostics (`F12`).
  - Secure virtual scheme mapping `https://angband3d.local` with isolated, persistent IndexedDB player saves stored in `%LOCALAPPDATA%\Angband3D\UserData`.
- **Full Platform Parity & Dual-Engine Architecture**:
  - Complete parity across Windows Desktop, Android APK, Web Browser, and Godot C# client.
  - Includes baked Contact Ambient Occlusion (AO), calm subterranean living torchlight (no dust motes or distracting strobing), dynamic procedural viewmodel weapon rigs (swords, whips, maces, staves), responsive glassmorphic HUD, real-time combat message window (`#message-feed-window`), Tolkien hero review cards, and five-tab legacy death screen.
- **100% Universal Save Game Portability (`SaveVNLA`)**:
  - Standardized authentic Angband binary save format across all engines and platforms.
  - Players can export their `.sav` binary from the web browser at any time and immediately resume play on the Windows standalone desktop application, Godot client, or Android APK with zero data loss or translation artifacts.
- **Community Server Capacity Advisory & Standalone Recommendation**:
  - Integrated humble server capacity notices on the web splash screen, main menu header, and download dialogs.
  - Transparently explains community server limits and provides immediate, one-click access to download standalone desktop and mobile apps for the optimal latency-free experience.
- **Technical Manifesto & Contributor Blueprint**:
  - Elevated `README.md` into an inspiring architectural manifesto detailing "Preservation Over Reimplementation"—how 35 years of authentic C game mechanics are preserved through zero-allocation decoupling rather than shallow rewrites.
  - Documented Section 14 in `BEST_PRACTICES_AND_LESSONS_LEARNED.md` with complete zero-turn contributor checklists and architectural invariants.
- **Live Cloud Production Deployment**:
  - Containerized headless C bridge engine and WebSocket relay deployed to Google Cloud Run (`angband3d-cloud-00089-psf`), serving 100% live traffic at `https://yasd3d.com`.
  - Built-in automatic fallback redirects for `/download/Angband3D-Windows-x64.zip` and `/download/Angband3D-Android.apk` directly to GitHub Releases.

## [v1.2.0] — 2026-09-30

### ⚡ 100% Offline WebAssembly Engine, Standalone Android APK & Universal Save Portability
The `v1.2.0` release completes Route A: bringing the full upstream Angband 4.2.6 C engine directly into the browser and mobile devices via WebAssembly (Asyncify + IDBFS), creating a native standalone Android APK package, and enabling universal `.sav` save file portability across all platforms.

### Added & Enhanced
- **Angband 4.2.6 WebAssembly Engine (`angband.wasm`, `angband.js`, `angband.data`)**:
  - Compiled the complete upstream C engine with the JSON Bridge frontend into WebAssembly using Emscripten.
  - Emscripten Asyncify allows the engine to yield asynchronously to the JavaScript event loop when awaiting input, eliminating thread locking while keeping 100% authentic C game loop execution.
  - Excluded unneeded retro tiles and audio files from the preloaded package, shrinking the total gamedata footprint to just 1.5MB for instantaneous sub-100ms loading.
- **IndexedDB (`IDBFS`) Local Save Persistence**:
  - Mounted `/lib/save` directly to browser IndexedDB with `autoPersist: true`.
  - Save files are automatically flushed to persistent device storage whenever the game is saved, surviving browser restarts and page reloads.
- **Web Worker Background Execution (`engine-worker.js`)**:
  - Runs the WebAssembly runtime in a dedicated background Web Worker thread, ensuring the 60fps/120fps Three.js 3D render loop remains fluid with zero micro-stuttering.
- **Universal Save Portability (`LocalSaveManager`, `local_bridge.js`)**:
  - Universal binary compatibility: import and export identical `SaveVNLA` savefiles between Windows, Linux, Godot desktop client, Cloud Realm, and Android.
  - Integrated local save listing, download, upload, and deletion into the Load Game modal.
- **Standalone Native Android Package (`android/`)**:
  - Initialized Capacitor native Android project targeting Android 8.0+ (API 26–34).
  - Bundled WebAssembly engine and responsive 3D WebGL client directly into APK assets (`android/app/src/main/assets/public/`).
  - Immersive fullscreen gaming with dark theme (`#05070f`), custom application manifest, and hardware back button handling.
  - Automated release pipeline: GitHub Actions `release.yml` now compiles Wasm and builds `Angband3D-Android.apk` on every release.
- **Main Menu Dual-Engine Selector & APK Download Hub**:
  - Added an interactive pill toggle in the Main Menu to switch between `⚡ Local Engine (Offline / 0ms)` and `☁ Cloud Realm`.
  - Added direct `.apk` package download link to the PWA & Installation Modal.
  - Service worker `sw.js` upgraded to `v7.0` with full offline caching for Wasm binaries and worker scripts.

## [v1.1.4] — 2026-09-30

### 🧱 Realistic Dungeon Texturing, Calm Subterranean Torch Draft & Direct Mobile Get Action
The `v1.1.4` release addresses visual realism, lighting serenity, and mobile ergonomics: completely eliminating distracting screen dust motes, replacing rapid torch strobing with a gentle, immersive subterranean draft, breaking up repetitive wall and floor brick patterns via multi-aspect UV scaling, deterministic quarter-turn tile rotations, and per-stone mineral variegation, and bringing the `Get [g]` pickup command directly into the primary mobile touch action cluster with smart item detection.

### Fixed & Enhanced
- **Eliminated Dust Motes & Screen Smudges**:
  - Completely removed camera-bound dust particles and ember simulations, restoring a crystal-clear, distraction-free view into 3D dungeon depths.
- **Calm, Immersive Living Torch Draft**:
  - Replaced rapid, high-frequency torch flickering with a slow, soothing subterranean draft ($0.3\text{Hz}$ ambient breath with a subtle $\pm 2.2\%$ intensity variance).
  - Preserved a stable, warm lantern gold palette (`#ffd28e`) free of harsh chromatic strobing or distracting flashes.
- **Realistic Masonry Scaling, Rotation & Variegation**:
  - **Multi-Aspect Ratio UV Scaling**: Scaled wall textures to `repX=2, repY=3` ($1.4\text{m} \times 2.4\text{m}$ grid), rendering naturally proportioned square masonry blocks instead of stretched giant wallpaper, and floors/ceilings to `repX=2, repY=2` for crisp flagstone pavers.
  - **Deterministic Quarter-Turn Tile Rotations**: Applied deterministic $0^\circ, 90^\circ, 180^\circ, 270^\circ$ rotation hashes (`(x * 73 + y * 37) % 4`) to walls, floors, and ceilings across instanced geometry, completely breaking up identical mortar seams without altering dungeon collision or LOS bounds.
  - **Per-Tile Mineral Variegation**: Integrated stone luminance and mineral warmth modulation into `computeTileShade(..., x, y)` for natural instance-to-instance color variation.
  - **Deepened Grounding & Relief**: Extended Contact Ambient Occlusion gradient (bottom 28% darkens to 0.58) and increased normal map relief (`(1.35, 1.35)` walls, `(1.25, 1.25)` floors).
- **Direct Mobile & Tablet "Get" Action (`#btn-pickup`)**:
  - Moved `#btn-pickup` (`💎 Get [g]`) directly into the primary visible tactile thumb action cluster across phone portrait, phone landscape, and tablet viewports, eliminating the need to open the `⋯ More` drawer to collect loot.
  - Added `.smart-item-active` pulsing emerald highlight (`@keyframes smartPulseEmerald`) that lights up dynamically whenever the hero is standing on a tile containing items.
- **Cache Invalidation & Versioning**:
  - Bumped server status version to `1.1.4` and asset cache-busting queries to `v=6.8` across CSS, JavaScript, and Service Worker.

## [v1.1.3] — 2026-09-30

### 🎨 High-Impact, Performance-Neutral & Gameplay-Safe Graphics Upgrade
The `v1.1.3` release elevates the visual atmosphere and depth perception of Angband3D through baked Contact Ambient Occlusion (AO), living multi-frequency torchlight dynamics with thermodynamic temperature shifts and hand-held inertial sway, environmental adaptive perimeter vignetting, camera-bound subterranean atmospheric dust motes & volcanic embers, and organic surface breathing on in-view molten lava—while preserving 100% of upstream Angband 4.2.6 rules, zero light bleed across fog-of-war, and zero decorative noise.

### Added
- **Contact Ambient Occlusion (AO) Grounding**:
  - Implemented `applyWallVertexAO`, `applyFloorVertexAO`, and `applyCeilingVertexAO` in `dungeon3d.js`.
  - Darkens the bottom 22% and top 18% of walls where geometry meets floors and ceilings, and adds subtle edge contact shadows to floors.
  - Enabled `vertexColors: true` on dungeon materials, multiplying contact shadows directly into existing PBR textures with **0 additional draw calls**.
  - Merged geometries (`doorFrameGeo`, `shopFrameGeo`, `rubbleGeo`, `stairsGeo`) supply neutral `color` attributes, ensuring full shader safety.
- **Living Torch Dynamics & Inertial Hand-Held Sway**:
  - Upgraded torchlight from static illumination to an organic multi-frequency flame equation (12-15Hz micro-jitter + 0.5-1Hz draft breathing).
  - Smooth thermodynamic color temperature modulation between ember amber (`#ffaa55`) during dips and bright lantern gold (`#ffdc99`) during swells.
  - Inertial sway: torch position lags behind camera turns and walking step bob, simulating a hand-held torch rather than a static headlamp.
  - Light reach is strictly bounded by the Angband engine's `torchRadius`.
- **Atmospheric Subterranean Dust Motes & Embers**:
  - Camera-bound particle volume (`THREE.Points`) containing 54 particles on desktop and 24 particles on mobile phones.
  - Gentle Brownian drift in camera local space, wrapping smoothly within a 4.5m x 2.8m x 4.5m view volume.
  - Contextual color and density: warm candlelit dust in dungeons, volcanic crimson embers in Hellish Magma depths, bioluminescent spores in Overgrown Catacombs, and faint air motes in Town.
  - Fully depth-tested with additive blending, non-clickable, and visually distinct from ground item pickups.
- **Environmental Adaptive Vignette (`#dungeon-vignette`)**:
  - Zero-cost CSS vignette placed on a separate layer (`z-index: 2`) behind all HUD and terminal overlays.
  - Automatically adapts: 0% in daylight Town, 18% in lit rooms, 34% in dark corridors, and triggers `@keyframes vignette-danger-pulse` when player HP drops below 20%.
- **Breathing In-View Molten Lava**:
  - Applied smooth 0.5Hz emissive intensity breath (1.9 to 2.5) strictly to in-view molten lava tiles, while unrevealed or memorized fog-of-war lava remains pitch-black cooled basalt (`lavaCooledMaterial`).
- **Centralized Configuration & Instant Reversibility**:
  - All visual enhancements are gated under `window.GRAPHICS_CONFIG` with hot-toggle helper `window.setGraphicsPreset('classic' | 'enhanced')`.
  - Bumped server status version to `1.1.3` and asset cache-busting queries to `v=6.7`.

## [v1.1.2] — 2026-09-30

### ⏳ Cloud Realm Traffic Queue System & Minimap Drag vs. Resize Decoupling
The `v1.1.2` release adds a dedicated player capacity queue system with real-time FIFO position telemetry, keep-alive proxy heartbeats, rotating tactical lore tips, and automated admission into active gameplay, and resolves a window interaction bug where dragging the minimap accidentally resized it.

### Added
- **Cloud Realm Player Capacity Queue System (`#queue-modal`)**:
  - Replaced hard capacity disconnects with a real-time FIFO queue (`waitingQueue` in `server/src/server.js`).
  - Themed glassmorphic modal (`#queue-modal`): *"The Gates of Angband Are Full"* with glowing embers spinner, dynamic position badge (`#1 of 2 waiting`), and active player capacity readout (`50 / 50 Max`).
  - Real-time server telemetry frames (`{ t: 'queue', status: 'waiting', position, totalInQueue, maxCapacity, activeCount }`) pushed instantly upon enqueue and promoted automatically as active adventurers disconnect or save.
  - Active keep-alive heartbeat (5-second intervals) preventing Cloudflare proxy or Cloud Run idle connection terminations while waiting in line.
  - Rotating tactical lore & strategy tips cycling every 7 seconds (Corridor Funneling, Speed Multiplication, Emergency Escapes, Darkness & Torches, Stair Resets, and Zero-Turn Camera Navigation).
  - Seamless auto-launch transition: automatically closes queue modal, spawns isolated C engine process, and launches the player into the 3D world with sound effect cue upon admission.
  - 1-click / 1-tap "Leave Queue" button to cleanly cancel waiting and return to the main menu without orphan connections.
  - Public REST status telemetry endpoint `/api/status` exposing `activeSessions`, `maxCapacity`, `waitingQueue`, and `version`.

### Fixed
- **Minimap Drag vs. Resize Conflict Resolution**:
  - Removed accidental `click` event listener on `#minimap-header` in `hud.js` that previously triggered `cycleMinimapSize(1)` whenever the header was clicked or released during drag operations.
  - Updated window drag controller in `app.js` to strictly freeze window dimensions (`fixedW`, `fixedH`) upon `mousedown`/`touchstart`, guaranteeing dragging only modifies position coordinates (`left`, `top`) and never alters width or height.
  - Added full mobile touch drag support to window headers.
  - Corrected cursor states across `dungeon.css`: header uses `cursor: grab` and `:active { cursor: grabbing }`.
  - Resizing is strictly reserved for `[` / `]` hotkeys, the dedicated `#btn-map-toggle-size` button, or dragging the bottom-right corner grip (`#map-resize-handle`).
  - Bumped asset cache-busting queries to `v=6.6`.

---

## [v1.1.1] — 2026-09-30

### 🛡️ Legal Protection, Asset Provenance, Server Resource Bounds & Cloud Compute Cap
The `v1.1.1` release establishes complete legal notices and trademark safe-harbor protections, comprehensive CC0 asset and typography provenance documentation, server-side idle session reaping, and strict Cloud Run compute bounds to guarantee cost containment and server resilience under public release.

### Added
- **Legal & Trademark Protection (`LEGAL.md`)**:
  - Formal Middle-earth Enterprises, LLC and The Tolkien Estate trademark disclaimer and non-commercial fan tribute disclosure.
  - Strict zero-monetization policy: 100% free of charge, zero advertisements, zero microtransactions, no paywalls, and zero donations or commercial monetization.
  - GNU General Public License v2 (GPL-2.0) terms, upstream maintainer credits (Koeneke, Wilson, Harrison, and the Angband development team), and public source availability.
  - Dedicated in-game Adventurer's Guide Tab 6 (`7. 📜 Credits & Legal`) in `index.html` displaying legal and trademark notices directly inside the game.
  - Prominent Legal and Trademarks section added to `README.md`.
- **Comprehensive Asset Provenance & Attribution (`CREDITS.md`)**:
  - Detailed catalog of all CC0 3D models and textures (KayKit Dungeon Remastered, Characters, Skeletons, Halloween, and City Builder packs by Kay Lousberg, Quaternius, Kenney).
  - Open-source typography attribution for Cinzel, Outfit, and Fira Code under SIL Open Font License 1.1.
  - Full documentation of the 100% procedural mathematical Web Audio API and C# dynamic PCM acoustic synthesis engines.
- **Server Concurrency Limits & Idle Session Reaper (`server/src/server.js`)**:
  - 20-minute idle session timeout: automatically commits clean `save\n`, terminates child `angband` engine process, and closes the WebSocket for abandoned browser tabs to release container RAM and CPU.
  - Reconnection safety: client recognizes idle timeouts, prevents automatic reconnect loops, and provides a 1-click / 1-key banner to instantly reload and resume saved gameplay.
  - Per-container session cap (`MAX_CONCURRENT_GAMES = 50`) to guarantee memory stability within 512MiB bounds.
- **Cloud Run Compute & Billing Cap (Risk 1)**:
  - Capped maximum Cloud Run container instances from 20 down to 2 (`--max-instances 2`), strictly bounding potential monthly compute expenditure.
  - Scale-to-zero verified: scales down to 0 instances when no active players are connected, costing $0.00.
  - Bumped Service Worker cache to `angband3d-v6.5` and stylesheet/script queries to `v=6.5`.

---

## [v1.1.0] — 2026-09-30

### 📱 Mobile Touch Architecture Overhaul, Classic Menus & Cloud WebGL Edition
The `v1.1.0` release introduces a first-class mobile and tablet web experience, complete gesture-safe touch controls, interactive classic menu navigation, PWA offline asset caching, and zero-disruption Google Cloud Run deployment.

### Added
- **Mobile & Tablet Touch Controls**:
  - Full tactile 8-way directional D-pad with 3D camera forward indicators.
  - Contextual Letter Ribbon for direct 1-tap item, spell, and choice selection.
  - Touch-action bar drawer with quick buttons for Attack, Cast, Throw, Fire, Quaff, Read, Rest, Doors, Inventory, and Equipment.
  - Integrated PWA support with standalone full-screen home screen installation and Service Worker asset caching (`angband3d-v6.4`).
- **Decoupled Touch & Click Suppression Architecture**:
  - Displacement tracking across `touchstart` and `touchmove`: dragging $>10\text{px}$ cancels activation, enabling silky smooth ribbon and menu scrolling without accidental triggers.
  - Strict synthetic click suppression window ($<500\text{ms}$ after `touchend`) to permanently eliminate double-actions and duplicate keystrokes across iOS Safari and Android Chrome.
  - Independent action debounce timers (`lastActionTime`) decoupled from click suppression timestamps (`lastTouchEndTime`).
- **Classic Menu & Prompt Overhaul**:
  - Permanent 8-way D-Pad retention in character creation birth wizard (Race, Class) and item prompts (Inventory, Equipment, Quiver, Spells) for highlight navigation and Enter confirmation.
  - Universal tactile `[y/n]` prompt shortcuts (`[y] ✓ Yes`, `[n] ✕ No`, `[Esc] ⎋ Cancel`).
  - Tactile Quantity prompt pickers (`[⏎] All (Default)`, `[1] Just 1`, `[5] 5`, `[Esc] ⎋ Cancel`).
  - Store sub-state isolation and item context action menus (`Buy All`, `Buy One`, `Examine`, `Cancel`).
  - CSS `touch-action: pan-x` on letter ribbons for native horizontal touch scrolling.
- **Sensed & Invisible 3D Creature Visualization**:
  - Sensed and invisible monsters in dark or out-of-LOS areas rendered as ethereal, foggy glowing volumetric auras with `👁 SENSED` billboard badges.
- **Save Management & Audio Controls**:
  - In-browser save download and drag-and-drop save upload compatible with native desktop `SaveVNLA` binary format.
  - Master volume slider and instant mute toggle in HUD header and pause modal.

---

## [v1.0.0] — 2026-09-14

### 🌟 Comprehensive Release & Dark Fantasy Visual Overhaul
The `v1.0.0` milestone transforms Angband3D into a full-featured, standalone first-person dark fantasy dungeon crawler running atop a 100% faithful, unmodified Angband 4.2.6 engine core.

### Added
- **Dynamic Character Height & Racial Scale**:
  - Character race and rolled physical height (`ht`) dynamically modulate camera eye height ($0.70\text{m} - 2.35\text{m}$), field-of-view perspective ($82^\circ - 86^\circ$), and acoustic footstep pitch.
  - Viewmodel hand scale, forearm reach, and weapon proportions scale proportionally to player race.
- **First-Person Viewmodel & Articulated Hand Rigs**:
  - Sculpted 3D player arms featuring tapered cloth sleeves, metallic wrist bracers, articulated palms, opposable thumbs, and four-finger grips.
  - Race-tailored skin tones and class-tailored sleeve fabric shaders.
  - Real-time weapon and shield matching for 1H/2H swords, daggers, battleaxes, polearms, bows, crossbows, wands, staves, spellbooks, torches, or martial bare fists.
  - Natural walk bobbing, inertia yaw/pitch sway, attack slash/thrust kinematics, spellcast surges, and hit recoil.
- **Procedural 3D Creature Tokens & Living Bestiary**:
  - Hundreds of non-humanoid monsters (dragons, hydras, giant spiders, centipedes, beholders, slimes, basilisks, demons, elementals, kobolds, imps, yeeks, yetis) feature procedural anatomical 3D models with undulating segments, skittering legs, flapping wings, glowing irises, and pulsating nuclei.
  - Fallback rigging system to prevent static T-pose artifacts on unrigged humanoid meshes.
  - Humanoid equipment matching (guards hold swords/shields, archers hold crossbows, mages hold glowing staves).
  - Depth-tested nameplates, status badges (`💤 Sleep`, `⚠ Fleeing`, `🌀 Confused`), and target reticles (`[ ⌖ TARGET ⌖ ]`) with line-of-sight gating.
- **Procedural PBR Materials & 6 Subterranean Depth Biomes**:
  - Multi-octave PBR limestone masonry, flagstone floors, cavern ceilings, and glowing magma/crystal veins with calibrated roughness and normal maps.
  - 6 distinct depth zones: Town (0), Upper Crypts (1-15), Overgrown Catacombs (16-35), Crystal Caverns (36-60), Magma Underworld (61-85), and Abyssal Throne (86-100+).
  - Dynamic `WorldEnvironment` with biome-specific volumetric fog, ambient lighting, and environmental particles (dust motes, glowing spores, crystal shimmers, volcanic embers).
  - Solid boundary rock synthesis and wall-neighbor lighting inheritance to eliminate void gaps.
- **Atmospheric Death Experience & Full Post-Mortem Revelation**:
  - Solemn funeral toll audio bells (`PlayerDeath` SFX) and dedicated memorial UI.
  - Full rune and property identification unmasking across Equipment, Backpack Inventory, and Quiver Missiles upon death.
  - Integrated high score recording and one-click quick restart/re-roll actions.
- **Zero-Latency Positional 3D Audio Engine**:
  - Pure procedural 16-bit PCM sound synthesis for spatialized footsteps, weapon impacts, spell zaps, door creaks, funeral death tolls, and staircase transitions.
  - Pre-allocated zero-allocation sound pools.
- **Decoupled Dual-Mode Minimap**:
  - Independent physical HUD window scaling (`Ctrl+PgUp/PgDn` or `[`/`]`) and grid zoom radius (`PgUp/PgDn` or `+`/`-`).
  - Full-screen 2D tactical map overlay (`Shift-M`).
- **Standalone Distribution & Packaging Pipeline**:
  - Automated `package.ps1` script creating clean, self-contained Windows bundles (`Angband3D-Windows-x64.zip`) containing standalone `Angband3D.exe`, `.pck` gamedata, engine binaries, and launcher scripts with zero Godot installation requirement.

### Changed
- Refactored `BridgeClient.cs` to utilize non-blocking async IO streams with robust backpressure handling.
- Optimized multi-mesh batching to render up to 12,000 dungeon tiles in $\le 10$ draw calls.
- Improved directional numpad controls to always align with the camera's current cardinal facing.

---

## [v0.3.0] — 2026-08-28

### Added
- Standalone `Angband3D.exe` export support via Godot headless packaging toolchain.
- `package.cmd` one-click packaging utility for Windows.
- Runtime path discovery for embedded gamedata libraries (`lib/save/`, `lib/scores/`, `lib/user/`).

### Fixed
- Fixed process exit hang when closing the client while engine process is active.
- Fixed terminal overlay focus clipping on wide aspect ratio monitors.

---

## [v0.2.0] — 2026-08-15

### Added
- Automated GitHub Releases workflow in `.github/workflows/release.yml`.
- Reusable packaging scripts and automated MSYS2 MinGW-w64 toolchain bootstrapping (`tools/bootstrap.ps1`).
- Dynamic 3D item pickup models with continuous floating rotation and emissive color accents.
- Screen shake / trauma feedback on physical melee hits.

### Changed
- Standardized documentation structure (`ARCHITECTURE.md`, `PROTOCOL.md`, `CONTRIBUTING.md`).
- Extended smoke test suite with 11 automated acceptance test cases.

---

## [v0.1.0] — 2026-07-20

### Added
- Initial working prototype of `angband3d`.
- High-performance C JSON bridge frontend in `engine/src/main-bridge.c` communicating over stdio.
- Godot 4 (.NET C#) 3D frontend with first-person perspective, multi-mesh wall rendering, and dynamic torchlight.
- Seamless 80x24 terminal overlay for text menus, stores, prompts, and character birth.
- 100% binary savefile compatibility with upstream Angband 4.2.6.
