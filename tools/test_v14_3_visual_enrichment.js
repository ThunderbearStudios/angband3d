#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function readText(rel) {
    return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function run() {
    console.log('=== YASD 3D v14.3 Visual Enrichment & Bestiary Harvest Verification ===');

    const lightsSrc = readText('server/public/js/dungeon3d-lights.js');
    const v2Src = readText('server/public/js/dungeon3d-v2-pipeline.js');
    const atmoSrc = readText('server/public/js/dungeon3d-atmosphere.js');
    const itemRegSrc = readText('server/public/js/master-item-registry.js');
    const govSrc = readText('server/public/js/dungeon3d-model-governor.js');
    const d3dSrc = readText('server/public/js/dungeon3d.js');
    const tactSrc = readText('server/public/js/dungeon3d-tactical.js');
    const decalsSrc = readText('server/public/js/dungeon3d-decals.js');
    const envSrc = readText('server/public/js/dungeon3d-environment.js');
    const kitsSrc = readText('server/public/js/dungeon3d-realm-kits.js');
    const cartCoreSrc = readText('server/src/cartridges/cartridge-core.js');
    const appSrc = readText('server/public/js/app.js');
    const carSrc = readText('server/public/js/realm-carousel.js');
    const ryodCompSrc = readText('server/public/js/ryod-compiler.js');
    const mobCss = readText('server/public/css/mobile-console.css');
    const sightCss = readText('server/public/css/sightline-polish.css');
    const gateSrc = readText('tools/verify_visual_and_perf_gate.js');
    const wave7bSrc = readText('tools/test_wave7b_ui_and_crt.js');
    const creditsSrc = readText('CREDITS.md');

    // REQ-01: Dynamic lights array & fountain/hazard emitters
    assert.ok(!lightsSrc.includes('_yasdLightState'), 'REQ-01: stale _yasdLightState reference must be removed');
    assert.ok(lightsSrc.includes('_dynLightArrayState'), 'REQ-01: _dynLightArrayState must be used');
    assert.ok(lightsSrc.includes('Object.hasOwn(REALM_SCONCE_COLORS'), 'REQ-01: prototype-safe sconce lookup required');
    assert.ok(lightsSrc.includes('_sceneExtraLights'), 'REQ-01: _sceneExtraLights preservation required');
    assert.ok(d3dSrc.includes('fountainMesh') && d3dSrc.includes('frame.hazards'), 'REQ-01: fountain + hazard light emitters required');
    console.log('  [PASS] AC-01: Dynamic lights, prototype-safe lookup & fountain/hazard emitters');

    // REQ-02: Item registry, viewmodels & Lich/Golem/Minotaur sculpting
    const ItemRegistry = require(path.join(ROOT, 'server/public/js/master-item-registry.js'));
    assert.ok(itemRegSrc.includes('evening star|eveningstar'), 'REQ-02: eveningstar regex required');
    const estoc = ItemRegistry.resolveItem('Estoc', ')', 'dcss');
    assert.ok(estoc && estoc.viewmodelKey === 'estoc', 'REQ-02: Estoc resolves to estoc viewmodel');
    const evening = ItemRegistry.resolveEquippedWeaponKey('Eveningstar', '', null, 'angband');
    assert.strictEqual(evening, 'morningstar', 'REQ-02: Eveningstar resolves to morningstar');
    for (const wk of ['estoc', 'crossbow', 'halberd', 'flail']) {
        assert.ok(d3dSrc.includes(`${wk}:`) || d3dSrc.includes(`'${wk}'`), `REQ-02: viewmodel key ${wk} wired`);
    }
    assert.ok(tactSrc.includes('halberd') && tactSrc.includes('flail') && tactSrc.includes('eveningstar'), 'REQ-02: tactical resolveRightKey covers new weapons');
    const vmGroupStart = d3dSrc.indexOf('_buildAvatarViewmodelGroup');
    const vmGroupSlice = d3dSrc.slice(vmGroupStart, vmGroupStart + 3500);
    assert.ok(!vmGroupSlice.includes('BoxGeometry'), 'REQ-02: sculpted avatar viewmodels must not regress to blocky BoxGeometry');
    console.log('  [PASS] AC-02: Viewmodels, Estoc/Crossbow/Halberd/Flail & sculpted monster forms');

    // REQ-03: V2 PostFX, Bloom threshold, RYOD PMREM & Biome torchColor
    assert.ok(v2Src.includes("gpuTier === 'discrete'"), 'REQ-03: discrete GPU PostFX gate required');
    assert.ok(v2Src.includes('0.78'), 'REQ-03: bloom threshold 0.78 required');
    assert.ok(v2Src.includes('resolveBiomePmremKey') && v2Src.includes('volcanic'), 'REQ-03: RYOD biome PMREM mapping required');
    assert.ok(atmoSrc.includes('torchColor') && atmoSrc.includes("realm === 'ryod'"), 'REQ-03: RYOD atmosphere torchColor wiring required');
    console.log('  [PASS] AC-03: PostFX discrete gate, 0.78 bloom & RYOD biome atmosphere');

    // REQ-04: Barrel GLTF fix, Hybrid 3D items (preserving pinned potions), 7-prop BatchedMesh set dressing
    assert.ok(govSrc.includes('/assets/models/props/Barrel.gltf'), 'REQ-04: Barrel archival replacement path fixed');
    for (const key of ['item_book', 'ph_book', 'item_ring', 'item_mushroom', 'ph_goblet', 'ph_candle', 'item_shrine_candles']) {
        assert.ok(d3dSrc.includes(`'${key}'`), `REQ-04: promoted hybrid 3D item ${key}`);
    }
    const hybridMatch = d3dSrc.match(/this\._hybrid3DItemKeys\s*=\s*new Set\(\[([\s\S]*?)\]\)/);
    assert.ok(hybridMatch, 'REQ-04: _hybrid3DItemKeys Set must exist');
    for (const pinned of ['ph_potion_bottle', 'ph_potion_flask', 'ph_potion_urn']) {
        assert.ok(!hybridMatch[1].includes(pinned), `REQ-04: pinned billboard potion ${pinned} must stay off _hybrid3DItemKeys`);
    }
    const props = ['CandleStick_Triple.gltf', 'bone_A.gltf', 'Barrel.gltf', 'Crate_Wooden.gltf', 'Cauldron.gltf', 'BookStand.gltf', 'WeaponStand.gltf'];
    for (const p of props) {
        assert.ok(tactSrc.includes(p), `REQ-04: tactical set dressing includes ${p}`);
        assert.ok(fs.existsSync(path.join(ROOT, 'server/public/assets/models/props', p)), `REQ-04: prop ${p} exists on disk`);
    }
    console.log('  [PASS] AC-04: Barrel fix, 7 hybrid 3D items (potions preserved) & 7 on-disk set-dressing props');

    // REQ-05: HUD CSS, mobile 3-col action bar, RYOD 4.0 badge & no double parens
    assert.ok(tactSrc.includes('yasd-compass-tape'), 'REQ-05: compass tape class required');
    assert.ok(/grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/.test(sightCss + '\n' + mobCss), 'REQ-05: compact mobile 3-column action bar required');
    assert.ok(!appSrc.includes('Roll Your Own Dungeon 3.0') && !carSrc.includes('Roll Your Own Dungeon 3.0'), 'REQ-05: no stale RYOD 3.0 badge string');
    assert.ok(!ryodCompSrc.includes('(${biomeSpec.label})'), 'REQ-05: no double-paren biome label formatting');
    console.log('  [PASS] AC-05: HUD overlap CSS fixes, mobile 3-col grid & RYOD 4.0 badge');

    // REQ-06 & REQ-08: Decals & Realm Kit Props (RYOD Anvil vs Sil-Q Forge, Cages, Vents, Runes)
    assert.ok(decalsSrc.includes('DungeonGroundHazards') && decalsSrc.includes('telegraph_warn') && decalsSrc.includes('oil_slick') && decalsSrc.includes('frost_ice'), 'REQ-06: DungeonGroundHazards decals required');
    assert.ok(decalsSrc.includes('Object.hasOwn(DECAL_COLORS') && decalsSrc.includes('Number.isFinite'), 'REQ-06: decals prototype & NaN guards required');
    assert.ok(envSrc.includes('expectedRealm') && envSrc.includes('Anvil_Log.gltf'), 'REQ-08: Anvil_Log.gltf realm race guard required');
    assert.ok(envSrc.includes('x < 0 || y < 0') && envSrc.includes('46') && envSrc.includes('49') && envSrc.includes('60'), 'REQ-08: feature descriptions & bounds check required');
    assert.ok(/!==\s*'ryod'/.test(kitsSrc) && kitsSrc.includes('forge_hearth'), 'REQ-08: Sil-Q hearth skipped in RYOD');
    assert.ok(d3dSrc.includes('isCageTile') && kitsSrc.includes('Cage_Small.gltf'), 'REQ-08: Cage_Small.gltf enabled for brogue/ryod');
    console.log('  [PASS] AC-06 & AC-08: Ground hazard decals & RYOD/Sil-Q prop separation');

    // REQ-07: Monster status serialization, pills & attitude rings
    for (const f of ['burning', 'chilled', 'silenced', 'telegraph', 'isRival', 'isBonesGhost', 'bossPhase']) {
        assert.ok(cartCoreSrc.includes(f), `REQ-07: cartridge-core serializes ${f}`);
    }
    for (const pill of ['Tele', 'RIV', 'GHOST', 'BRN', 'ICE', 'SIL', 'PSN']) {
        assert.ok(tactSrc.includes(`'${pill}'`) || tactSrc.includes(`"${pill}"`), `REQ-07: tactical status pill ${pill}`);
    }
    assert.ok(tactSrc.includes("'P' + m.bossPhase"), 'REQ-07: tactical status pill bossPhase P2+');
    assert.ok(d3dSrc.includes('_syncMonsterAttitudeRing') && d3dSrc.includes('lastRyodStatusSig'), 'REQ-07: attitude rings & RYOD status signature required');
    console.log('  [PASS] AC-07: Monster status serialization, attitude rings & tactical status pills');

    // REQ-09: Gate assertions aligned
    assert.ok(gateSrc.includes('ktx2Count >= 20') && gateSrc.includes('gpuTexVramMB <= 42'), 'REQ-09: KTX2 & VRAM gate thresholds aligned');
    assert.ok(wave7bSrc.includes('closing_balance_verified >= 0'), 'REQ-09: wave7b closing balance check aligned');
    console.log('  [PASS] AC-09: Performance & Wave 7B gates aligned');

    // REQ-11: Free Meshy API & Local Bestiary Harvest
    const mb = require(path.join(ROOT, 'server/public/js/master-bestiary.js'));
    assert.ok(mb.EXTRA_GLB_SPECS, 'REQ-11: MASTER_BESTIARY.EXTRA_GLB_SPECS must be exported');
    for (const key of ['bestiary_clockwork', 'bestiary_demon_skull', 'bestiary_demon_lesser', 'bestiary_minotaur_classic']) {
        const spec = mb.EXTRA_GLB_SPECS[key];
        assert.ok(spec && spec.url, `REQ-11: EXTRA_GLB_SPECS['${key}'] defined`);
        const diskPath = path.join(ROOT, 'server/public', spec.url.replace(/^\//, ''));
        assert.ok(fs.existsSync(diskPath), `REQ-11: ${diskPath} must exist on disk`);
    }

    // Positive + negative contract preservation tests
    const rsv = (race, glyph, realm) => mb.resolve({ race, glyph, realm }, glyph, realm).templateKey;
    assert.strictEqual(rsv('Clockwork owl', 'b', 'angband'), 'bestiary_clockwork', 'REQ-11: Clockwork owl -> bestiary_clockwork');
    assert.strictEqual(rsv('Clockwork bee', 'I', 'dcss'), 'obj_wasp', 'REQ-11 negative: Clockwork bee stays obj_wasp');
    assert.strictEqual(rsv('Flaming skull', 's', 'angband'), 'bestiary_demon_skull', 'REQ-11: Flaming skull -> bestiary_demon_skull');
    assert.strictEqual(rsv('Burning skull', 's', 'ryod'), 'bestiary_demon_skull', 'REQ-11: Burning skull -> bestiary_demon_skull');
    assert.strictEqual(rsv('Skull druj', 's', 'angband'), 'bestiary_skull', 'REQ-11 negative: Skull druj stays bestiary_skull');
    assert.strictEqual(rsv('Floating skull', 's', 'dcss'), 'bestiary_skull', 'REQ-11 negative: Floating skull stays bestiary_skull');
    assert.strictEqual(rsv('Pit fiend', 'U', 'angband'), 'bestiary_demon_lesser', 'REQ-11: Pit fiend -> bestiary_demon_lesser');
    assert.strictEqual(rsv('Vrock', 'U', 'angband'), 'bestiary_demon_lesser', 'REQ-11: Vrock -> bestiary_demon_lesser');
    assert.strictEqual(rsv('Balrog', 'U', 'angband'), 'bestiary_balrog', 'REQ-11 negative: Balrog stays bestiary_balrog');
    assert.strictEqual(rsv('Gothmog, the High Captain of Balrogs', 'U', 'angband'), 'bestiary_balrog', 'REQ-11 negative: Gothmog stays bestiary_balrog');
    assert.strictEqual(rsv('Minotaur warrior', 'H', 'angband'), 'bestiary_minotaur_classic', 'REQ-11: Minotaur warrior -> bestiary_minotaur_classic');
    assert.strictEqual(rsv('Minotaur', 'H', 'dcss'), 'bestiary_minotaur', 'REQ-11 negative: Minotaur stays bestiary_minotaur');
    assert.strictEqual(rsv('Arch-Lich', 'L', 'angband'), 'bestiary_wraith', 'REQ-11 negative: Arch-Lich stays bestiary_wraith');
    assert.strictEqual(rsv('Catoblepas', 'q', 'angband'), 'bestiary_bear', 'REQ-11 negative: Catoblepas stays bestiary_bear');
    assert.ok(creditsSrc.includes('clockwork_owl.glb') && creditsSrc.includes('demon_skull.glb'), 'REQ-11: CREDITS.md attributes harvested free models');
    console.log('  [PASS] AC-11: EXTRA_GLB_SPECS, GLB disk presence, contract preservation & CREDITS.md');

    // Runtime execution assertions (VM / Node)
    const vm = require('vm');
    const makeVec3 = (x = 0, y = 0, z = 0) => ({ x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; } });
    const makeThree = () => ({
        Color: class { constructor(v = 0) { this.v = v; } setHex(h) { this.v = h; return this; } clone() { return new this.constructor(this.v); } },
        Vector3: class { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; } },
        Vector4: class { constructor(x = 0, y = 0, z = 0, w = 0) { this.x = x; this.y = y; this.z = z; this.w = w; } set(a, b, c, d) { this.x = a; this.y = b; this.z = c; this.w = d; return this; } },
        Matrix4: class { constructor() { this.elements = new Float32Array(16); } },
        Quaternion: class { setFromAxisAngle() { return this; } },
        Group: class { constructor() { this.children = []; this.position = makeVec3(); this.rotation = makeVec3(); } add(...a) { this.children.push(...a); } },
        PointLight: class { constructor(c = 0, i = 1, d = 5) { this.color = { v: c, setHex(h) { this.v = h; }, setRGB(r, g, b) { this.rgb = [r, g, b]; } }; this.intensity = i; this.distance = d; this.position = makeVec3(); this.userData = {}; } },
        PlaneGeometry: class { rotateX() { return this; } },
        CylinderGeometry: class { translate() { return this; } },
        BoxGeometry: class { translate() { return this; } },
        MeshBasicMaterial: class { constructor(o) { Object.assign(this, o); } },
        MeshStandardMaterial: class { constructor(o) { Object.assign(this, o); } },
        InstancedMesh: class { constructor(g, m, c) { this.geometry = g; this.material = m; this.count = 0; this.instanceMatrix = { array: new Float32Array(c * 16), setUsage() {}, needsUpdate: false }; this.instanceColor = { needsUpdate: false }; } setMatrixAt() {} setColorAt() {} },
        InstancedBufferAttribute: class { constructor(a, s) { this.array = a; this.itemSize = s; this.needsUpdate = false; } },
        DoubleSide: 2, DynamicDrawUsage: 1, AdditiveBlending: 2
    });

    // Runtime 1: resolveAvatarViewmodel armed monster avatars vs natural creature forms
    const vmIdx = d3dSrc.indexOf('resolveAvatarViewmodel(player)');
    assert.ok(vmIdx > 0, 'resolveAvatarViewmodel method present');
    let bi = d3dSrc.indexOf('{', vmIdx), depth = 0, endIdx = bi;
    for (; endIdx < d3dSrc.length; endIdx++) {
        if (d3dSrc[endIdx] === '{') depth++;
        else if (d3dSrc[endIdx] === '}' && --depth === 0) break;
    }
    const vmFnSrc = 'function ' + d3dSrc.slice(vmIdx, endIdx + 1);
    const resolveFn = vm.runInNewContext(`(${vmFnSrc})`, {});
    for (const id of ['lich', 'vampire', 'golem', 'minotaur']) {
        const res = resolveFn({ isMonsterAvatar: true, avatarId: id, race: id, class: id });
        assert.strictEqual(res && res.isMonsterForm, false, `Runtime: ${id} renders equipped 3D weapon (isMonsterForm=false)`);
    }
    for (const id of ['dragon', 'beholder']) {
        const res = resolveFn({ isMonsterAvatar: true, avatarId: id, race: id, class: id });
        assert.strictEqual(res && res.isMonsterForm, true, `Runtime: ${id} retains creature viewmodel (isMonsterForm=true)`);
    }

    const ThreeMock = makeThree();
    const runBrowserScript = (src) => {
        const ctx = { THREE: ThreeMock, Math, console, Float32Array };
        ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
        ctx.YASD_FLAGS = { THREE_LIGHTS_V2: true, DECALS_V1: true };
        vm.runInNewContext(src, ctx);
        return ctx;
    };

    // Runtime 2: Dungeon3DLights dynamic VFX lights & scene sync
    const lightCtx = runBrowserScript(lightsSrc);
    const mockScene = { add() {}, remove() {} };
    const d3dMock = { scene: mockScene, cellSize: 2.0, updateDynamicVfxLights: null };
    const lCount = lightCtx.Dungeon3DLights.syncFromScene(d3dMock, { x: 10, y: 10, depth: 1, light: 4 }, [{ x: 20, y: 20, z: 18 }], [{ x: 18, y: 1.1, z: 18, radius: 4.5, r: 0.25, g: 0.8, b: 0.96 }]);
    assert.ok(lCount >= 1 && Array.isArray(d3dMock._dynLightArrayState && d3dMock._dynLightArrayState.posArr), 'Runtime: _dynLightArrayState initialized with active lights');

    // Runtime 3: Dungeon3DDecals RYOD Story Landmark decals (feat 50 & 51)
    const decalCtx = runBrowserScript(decalsSrc);
    const d3dDecalMock = {
        scene: mockScene, cellSize: 2.0, wallHeight: 3.2, dummy: { position: makeVec3(), rotation: makeVec3(), scale: makeVec3(), updateMatrix() {} },
        getFeatAt(map, x, y) { return (x === 8 && y === 8) ? 50 : ((x === 9 && y === 8) ? 51 : 1); },
        getFlagAt() { return 0x1; }, isPlayerBlind() { return false; }
    };
    decalCtx.Dungeon3DDecals.syncFromMapAndFrame(d3dDecalMock, { width: 20, height: 20, depth: 1 }, 20, 20, { player: { x: 10, y: 10, depth: 1 } }, false);
    assert.ok(d3dDecalMock._w6dSystems && d3dDecalMock._w6dSystems.decalMesh.count === 2, 'Runtime: decals placed for feat 50 Stele & feat 51 Shrine');

    // Runtime 4: V2 PMREM biome resolution & AudioAcoustics biome profiles
    const v2Ctx = runBrowserScript(v2Src);
    for (const biome of ['obsidian', 'bioluminescent', 'catacombs', 'shadow_keep', 'chaos_rift', 'frozen_wastes', 'gilded_treasury']) {
        assert.ok(v2Ctx.Dungeon3DV2Pipeline.resolveBiomePmremKey(biome, 1), `Runtime: PMREM key resolves for ${biome}`);
    }
    const AudioAcoustics = require(path.join(ROOT, 'server/public/js/audio-acoustics.js'));
    for (const biome of ['obsidian', 'bioluminescent', 'catacombs', 'shadow_keep', 'chaos_rift', 'frozen_wastes', 'gilded_treasury']) {
        assert.ok(AudioAcoustics.RYOD_BIOME_PROFILE[biome], `Runtime: AudioAcoustics.RYOD_BIOME_PROFILE has ${biome}`);
    }
    assert.strictEqual(AudioAcoustics.playRyodStoryStinger(null, 'act_chapter'), false, 'Runtime negative: null sound safe');
    console.log('  [PASS] Runtime execution checks (Avatar viewmodels, Lights, Decals, PMREM, AudioAcoustics)');

    console.log('\nRESULT: ALL v14.3 VISUAL ENRICHMENT & BESTIARY HARVEST TESTS PASSED.');
}

run();
