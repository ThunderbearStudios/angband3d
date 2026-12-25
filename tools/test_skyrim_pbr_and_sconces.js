#!/usr/bin/env node
/**
 * tools/test_skyrim_pbr_and_sconces.js
 *
 * Deterministic unit tests for AC-P1-SCONCE and AC-P1-PBR (Skyrim-tier Lighting & PBR Foundation):
 *   - _getEffectiveFeatAndGlyph / collectActiveWallSconces (flag bit 0x2 => _sconceLights activation, 0 => off)
 *   - getLightsAccumGlsl GGX microfacet + zero backface wrap + tight FoW gate + applyDynamicLightsHook
 *   - loadKitPbrAsset / syncSanctuaryProps preserving embedded GLB PBR maps + fitted fountain water
 *   - getUvRedefines includes vAoMapUv; foliage & Town ARM maps preserved without stubs; Ultra preset works
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const JS_DIR = path.join(ROOT, 'server', 'public', 'js');

function makeThreeMock() {
    class Color {
        constructor(hex = 0xffffff) { this.r = 1; this.g = 1; this.b = 1; this.setHex(hex); }
        setHex(hex) { this.r = ((hex >> 16) & 255) / 255; this.g = ((hex >> 8) & 255) / 255; this.b = (hex & 255) / 255; return this; }
        setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; }
    }
    class Vector2 { constructor(x = 0, y = 0) { this.x = x; this.y = y; } }
    class Vector3 {
        constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
        set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
        applyMatrix4() { return this; }
        applyMatrix3() { return this; }
        normalize() { return this; }
    }
    class Vector4 { constructor(x = 0, y = 0, z = 0, w = 0) { this.x = x; this.y = y; this.z = z; this.w = w; } set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; } }
    class Matrix3 { getNormalMatrix() { return this; } }
    class BufferAttribute {
        constructor(arr, itemSize) { this.array = arr; this.itemSize = itemSize; this.count = arr.length / itemSize; }
        getX(i) { return this.array[i * this.itemSize]; }
        getY(i) { return this.array[i * this.itemSize + 1]; }
        getZ(i) { return this.array[i * this.itemSize + 2]; }
    }
    class BufferGeometry {
        constructor() { this.attributes = {}; this.boundingBox = { min: { x: -0.5, y: 0, z: -0.5 }, max: { x: 0.5, y: 0.8, z: 0.5 } }; }
        setAttribute(k, v) { this.attributes[k] = v; return this; }
        rotateX() { return this; }
        translate(dx, dy, dz) {
            const p = this.attributes.position;
            if (p) for (let i = 0; i < p.count; i++) { p.array[i * 3] += dx; p.array[i * 3 + 1] += dy; p.array[i * 3 + 2] += dz; }
            return this;
        }
        computeBoundingBox() {
            const p = this.attributes.position;
            let maxY = -Infinity;
            let minY = Infinity;
            if (p) for (let i = 0; i < p.count; i++) { maxY = Math.max(maxY, p.array[i * 3 + 1]); minY = Math.min(minY, p.array[i * 3 + 1]); }
            this.boundingBox = { min: { x: -0.54, y: minY, z: -0.54 }, max: { x: 0.54, y: maxY, z: 0.54 } };
        }
        computeBoundingSphere() {}
        dispose() {}
    }
    const makeSimpleGeo = (verts) => {
        const g = new BufferGeometry();
        const n = verts.length / 3;
        g.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3));
        g.setAttribute('normal', new BufferAttribute(new Float32Array(n * 3), 3));
        g.setAttribute('uv', new BufferAttribute(new Float32Array(n * 2), 2));
        return g;
    };
    return {
        REVISION: '187',
        IS_THREE_V2: true,
        SRGBColorSpace: 'srgb',
        NoColorSpace: '',
        Color, Vector2, Vector3, Vector4, Matrix3,
        BufferAttribute, BufferGeometry,
        CircleGeometry: class extends BufferGeometry { constructor() { super(); const g = makeSimpleGeo([0,0,0, 0.5,0,0, 0,0,0.5]); this.attributes = g.attributes; } },
        CylinderGeometry: class extends BufferGeometry { constructor() { super(); const g = makeSimpleGeo([0,-0.14,0, 0.04,0.14,0, -0.04,0.14,0]); this.attributes = g.attributes; } },
        TorusGeometry: class extends BufferGeometry { constructor() { super(); const g = makeSimpleGeo([0.24,0,0, -0.24,0,0, 0,0,0.24]); this.attributes = g.attributes; } }
    };
}

function loadModuleIntoCtx(ctx, relPath) {
    vm.runInNewContext(fs.readFileSync(path.join(JS_DIR, relPath), 'utf8'), ctx);
}

function test_sconce_inview_and_ggx() {
    const THREE = makeThreeMock();
    const ctx = {
        window: { THREE, YASD_FLAGS: { RENDERER_THREE_V2: true, DYNAMIC_LIGHT_ARRAY_16: true } },
        self: null, THREE, Math, Float32Array, Uint16Array, Uint8Array, Uint32Array, Map, Set, Array, Promise, Object, Number, Boolean, String, console
    };
    ctx.window.window = ctx.window;
    ctx.self = ctx.window;
    loadModuleIntoCtx(ctx, 'dungeon3d-three-compat.js');
    loadModuleIntoCtx(ctx, 'dungeon3d-lights.js');
    loadModuleIntoCtx(ctx, 'dungeon3d-tactical.js');

    const tac = ctx.window.Dungeon3DTactical;
    const lights = ctx.window.Dungeon3DLights;
    const compat = ctx.window.Dungeon3DCompat;

    assert(compat.getUvRedefines('#include <map_fragment>').includes('#define vAoMapUv yasdUv'), 'getUvRedefines must map vAoMapUv');
    const glsl = lights.getLightsAccumGlsl();
    assert(glsl.includes('max(0.0, dot(yasdN, ld))') && !glsl.includes('max(0.06, dot(yasdN, ld))'), 'GGX loop must remove 0.06 backface wrap glow');
    assert(glsl.includes('dGgx') && glsl.includes('fSchlick'), 'Light accumulation must use GGX + Schlick Fresnel');

    // Hook must attach cleanly without overriding vMapUv
    const hookMat = { userData: {} };
    const hooked = lights.applyDynamicLightsHook({ cellSize: 2.0 }, hookMat);
    assert.strictEqual(hooked, true);
    const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <project_vertex>', fragmentShader: '#include <common>\n#include <lights_fragment_end>' };
    hookMat.onBeforeCompile(shader);
    assert(!shader.fragmentShader.includes('#define vMapUv yasdUv'), 'Dynamic lights hook must preserve native GLB vMapUv');
    assert(shader.fragmentShader.includes('uYasdLightCount'), 'Dynamic lights hook must inject 16-light loop');

    // Map with 1 wall (21) at (6,6) facing floor (1) at (6,7), flag bit 0x2 = inView set on floor (6,7)
    const d3d = {
        realm: 'angband', cellSize: 2.0, currentBiome: { torchColor: 0xffaa44 },
        renderBudget: { gpuTier: 'ultra' },
        _sconceLights: [{ color: new THREE.Color(), position: new THREE.Vector3(), intensity: 0, baseIntensity: 0 }, { color: new THREE.Color(), position: new THREE.Vector3(), intensity: 0, baseIntensity: 0 }],
        getFeatAt: (m, x, y) => (x === 6 && y === 6 ? 21 : (x === 6 && y === 7 ? 1 : 21)),
        getGlyphAt: () => '#',
        getFlagAt: (m, x, y) => (x === 6 && y === 7 ? 0x2 : 0x1),
        isFloorAt: (m, x, y) => (x === 6 && y === 7)
    };
    const sconces = tac.collectActiveWallSconces(d3d, { w: 16, h: 16, rows: [] }, 16, 16, 4, 9, 4, 9, 6, 7, 1, false, d3d.currentBiome);
    assert(sconces.length >= 1 && sconces[0].inView === true, 'Wall sconce facing visible floor tile must be marked inView');
    assert(d3d._sconceLights[0].intensity > 0, '_sconceLights[0] must activate with intensity > 0');
}

function test_sconce_hidden_behind_unseen_wall() {
    const THREE = makeThreeMock();
    const ctx = {
        window: { THREE, YASD_FLAGS: { RENDERER_THREE_V2: true, DYNAMIC_LIGHT_ARRAY_16: true } },
        self: null, THREE, Math, Float32Array, Map, Set, Array, Object, Number, Boolean, String, console
    };
    ctx.window.window = ctx.window;
    ctx.self = ctx.window;
    loadModuleIntoCtx(ctx, 'dungeon3d-three-compat.js');
    loadModuleIntoCtx(ctx, 'dungeon3d-lights.js');
    loadModuleIntoCtx(ctx, 'dungeon3d-tactical.js');

    const tac = ctx.window.Dungeon3DTactical;
    const d3d = {
        realm: 'angband', cellSize: 2.0, currentBiome: { torchColor: 0xffaa44 },
        renderBudget: { gpuTier: 'ultra' },
        _sconceLights: [{ color: new THREE.Color(), position: new THREE.Vector3(), intensity: 99, baseIntensity: 99 }, { color: new THREE.Color(), position: new THREE.Vector3(), intensity: 99, baseIntensity: 99 }],
        getFeatAt: (m, x, y) => (x === 6 && y === 6 ? 21 : (x === 6 && y === 7 ? 1 : 21)),
        getGlyphAt: () => '#',
        getFlagAt: () => 0x1, // known only, NOT inView (0x2)
        isFloorAt: (m, x, y) => (x === 6 && y === 7)
    };
    tac.collectActiveWallSconces(d3d, { w: 16, h: 16, rows: [] }, 16, 16, 4, 9, 4, 9, 6, 7, 1, false, d3d.currentBiome);
    assert.strictEqual(d3d._sconceLights[0].intensity, 0, 'Unseen wall sconce must keep _sconceLights[0].intensity === 0');
}

async function test_sanctuary_pbr_and_fitted_water() {
    const THREE = makeThreeMock();
    const glbMat = {
        map: { isTexture: true },
        normalMap: { isTexture: true },
        roughnessMap: { isTexture: true },
        vertexColors: true,
        clone() { return Object.assign({}, this); }
    };
    const glbPos = new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0.5, 0.76, 0, -0.5, 0.5, 0.5]), 3);
    const fakeScene = {
        updateMatrixWorld() {},
        traverse(cb) {
            cb({ isMesh: true, matrixWorld: null, material: glbMat, geometry: { attributes: { position: glbPos } } });
        }
    };
    const ctx = {
        window: { THREE, YASD_FLAGS: { RENDERER_THREE_V2: true, DYNAMIC_LIGHT_ARRAY_16: true } },
        self: null, THREE, Math, Float32Array, Map, Set, Array, Promise, Object, Number, Boolean, String, console
    };
    ctx.window.window = ctx.window;
    ctx.self = ctx.window;
    loadModuleIntoCtx(ctx, 'dungeon3d-lights.js');
    loadModuleIntoCtx(ctx, 'dungeon3d-realm-kits.js');

    const Kits = ctx.window.Dungeon3DRealmKits;
    const d3d = {
        realm: 'nethack', _lastOutdoors: false, _enableDynamicShadows: true,
        altarMesh: { geometry: { orig: 1 }, material: { orig: 1 } },
        fountainMesh: { geometry: { orig: 2 }, material: { orig: 2 } },
        fountainWaterMesh: { geometry: { orig: 3 } },
        _getGltfLoader: () => ({ load: (url, onLoad) => onLoad({ scene: fakeScene }) })
    };
    await Kits.syncForRealm(d3d, 'nethack', false, '');
    assert.strictEqual(d3d.altarMesh.material.map, glbMat.map, 'Altar must preserve embedded GLB diffuse map');
    assert.strictEqual(d3d.altarMesh.material.roughnessMap, glbMat.roughnessMap, 'Altar must preserve embedded GLB roughnessMap');
    assert.strictEqual(d3d.altarMesh.material.vertexColors, false, 'Preserved GLB material must set vertexColors=false');
    assert.strictEqual(d3d.fountainMesh.material.normalMap, glbMat.normalMap, 'Fountain must preserve embedded GLB normalMap');
    d3d.fountainWaterMesh.geometry.computeBoundingBox();
    assert(d3d.fountainWaterMesh.geometry.boundingBox.max.y < 0.90, `Fountain water must fit stone basin (<0.90m), got ${d3d.fountainWaterMesh.geometry.boundingBox.max.y}`);

    // Verify dispose() frees _kitOwned textures and clears _dynLightHookedMaterials
    let disposedTexCount = 0;
    const ownedTex = { isTexture: true, _kitOwned: true, dispose() { disposedTexCount++; } };
    const hookedSet = new Set();
    const disposMat = { map: ownedTex, normalMap: ownedTex, dispose() {} };
    hookedSet.add(disposMat);
    d3d._dynLightHookedMaterials = hookedSet;
    d3d._realmKitState.cache.set('test:owned', { geo: { dispose() {} }, mat: disposMat });
    Kits.dispose(d3d);
    assert.strictEqual(disposedTexCount, 1, 'Kits.dispose must dispose each _kitOwned texture exactly once');
    assert.strictEqual(hookedSet.has(disposMat), false, 'Kits.dispose must remove disposed mat from _dynLightHookedMaterials');
}

function test_outdoor_shared_roughness_and_atmosphere_caps() {
    const outSrc = fs.readFileSync(path.join(JS_DIR, 'dungeon3d-outdoor-props.js'), 'utf8');
    assert(outSrc.includes('keepTexSet') && outSrc.includes('!keepTexSet.has(tx)'), 'outdoor-props must protect shared metallicRoughnessTexture via keepTexSet');
    const atmSrc = fs.readFileSync(path.join(JS_DIR, 'dungeon3d-atmosphere.js'), 'utf8');
    assert(!atmSrc.includes('lowTier ? 12 : MAX_INSECTS'), 'atmosphere must not overflow MAX_INSECTS=10 on lowTier');
    assert(atmSrc.includes('f: wc.f'), 'atmosphere dripPool must preserve f: wc.f to exclude fountains');
    assert(atmSrc.includes('canvas.width = 256'), 'ecology atlas must render at 256x256');
}

function test_no_lambert_foliage_or_arm_stub() {
    const outSrc = fs.readFileSync(path.join(JS_DIR, 'dungeon3d-outdoor-props.js'), 'utf8');
    assert(!outSrc.includes('MeshLambertMaterial'), 'Outdoor foliage must not downgrade to MeshLambertMaterial');
    const townSrc = fs.readFileSync(path.join(JS_DIR, 'dungeon3d-town.js'), 'utf8');
    assert(townSrc.includes('arm.jpg') && !townSrc.includes('const pArm = Promise.resolve('), 'Town architecture must load real ARM map instead of stubbing null');

    const d3dSrc = fs.readFileSync(path.join(JS_DIR, 'dungeon3d.js'), 'utf8');
    const startIdx = d3dSrc.indexOf('window.GRAPHICS_CONFIG =');
    const endIdx = d3dSrc.indexOf('// 1. Angband 32-Color Palette');
    const bootCtx = { window: {} };
    vm.runInNewContext(d3dSrc.slice(startIdx, endIdx), bootCtx);
    bootCtx.window.setGraphicsPreset('ultra');
    assert.strictEqual(bootCtx.window.GRAPHICS_CONFIG.preset, 'ultra', "setGraphicsPreset('ultra') must keep preset==='ultra'");
    assert.strictEqual(bootCtx.window.GRAPHICS_CONFIG.gtao, true, "setGraphicsPreset('ultra') must enable gtao");
    assert.strictEqual(bootCtx.window.GRAPHICS_CONFIG.postFx, true, "setGraphicsPreset('ultra') must enable postFx");
}

(async function main() {
    test_sconce_inview_and_ggx();
    test_sconce_hidden_behind_unseen_wall();
    await test_sanctuary_pbr_and_fitted_water();
    test_outdoor_shared_roughness_and_atmosphere_caps();
    test_no_lambert_foliage_or_arm_stub();
    console.log('[test_skyrim_pbr_and_sconces] PASS (sconce 0x2 activation + GGX + sanctuary PBR + fitted water + foliage/ARM + Ultra preset)');
})().catch((err) => {
    console.error('[test_skyrim_pbr_and_sconces] FAIL:', err);
    process.exit(1);
});
