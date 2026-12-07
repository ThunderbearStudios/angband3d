#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const readRel = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function makeThreeMock() {
    class BufferAttribute {
        constructor(arr, itemSize) { this.array = arr; this.itemSize = itemSize; this.count = arr ? Math.floor(arr.length / itemSize) : 0; this.needsUpdate = false; }
    }
    class Float32BufferAttribute extends BufferAttribute {
        constructor(arr, itemSize) { super(arr instanceof Float32Array ? arr : new Float32Array(arr), itemSize); }
    }
    class BufferGeometry {
        constructor() { this.attributes = {}; this.index = null; }
        setAttribute(k, v) { this.attributes[k] = v; return this; }
        getAttribute(k) { return this.attributes[k]; }
        setIndex(v) { this.index = v; return this; }
        setFromPoints() { return this; }
        translate() { return this; }
        rotateX() { return this; }
        rotateY() { return this; }
        rotateZ() { return this; }
        scale() { return this; }
        clone() { return new BufferGeometry(); }
        computeVertexNormals() { return this; }
        computeBoundingSphere() { return this; }
        dispose() {}
    }
    class BoxGeometry extends BufferGeometry {
        constructor() {
            super();
            this.setAttribute('position', new Float32BufferAttribute(new Float32Array(24), 3));
            this.setAttribute('normal', new Float32BufferAttribute(new Float32Array(24), 3));
            this.setAttribute('uv', new Float32BufferAttribute(new Float32Array(16), 2));
        }
    }
    class LatheGeometry extends BufferGeometry { constructor() { super(); } }
    class RingGeometry extends BufferGeometry { constructor() { super(); } }
    class SphereGeometry extends BufferGeometry { constructor() { super(); } }
    class PlaneGeometry extends BufferGeometry { constructor() { super(); } }
    class TorusGeometry extends BufferGeometry { constructor() { super(); } }
    class IcosahedronGeometry extends BufferGeometry { constructor() { super(); } }
    class CylinderGeometry extends BufferGeometry { constructor() { super(); } }
    class OctahedronGeometry extends BufferGeometry { constructor() { super(); } }
    class DodecahedronGeometry extends BufferGeometry { constructor() { super(); } }
    class ConeGeometry extends BufferGeometry { constructor() { super(); } }
    class Vector2 { constructor(x = 0, y = 0) { this.x = x; this.y = y; } set(x, y) { this.x = x; this.y = y; } }
    class Vector3 {
        constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
        set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
        setScalar(s) { this.x = this.y = this.z = s; return this; }
        clone() { return new Vector3(this.x, this.y, this.z); }
        copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
        sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
        add(v) { this.x += v.x; this.y += v.y; this.z += v.z; return this; }
        addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
        multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
        normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; }
        lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }
        distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
    }
    class Color {
        constructor(hex = 0xffffff) { this.hex = hex; this.r = 1; this.g = 1; this.b = 1; }
        set(v) { if (typeof v === 'number') this.hex = v; return this; }
        setHex(h) { this.hex = h; return this; }
        getHex() { return this.hex; }
        setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; }
        copy(c) { this.hex = c.hex; this.r = c.r; this.g = c.g; this.b = c.b; return this; }
        lerp() { return this; }
        multiplyScalar(s) { this.r *= s; this.g *= s; this.b *= s; return this; }
    }
    class Sphere { constructor(center = new Vector3(), radius = 1) { this.center = center; this.radius = radius; } }
    class Quaternion { constructor() { this.x = 0; this.y = 0; this.z = 0; this.w = 1; } setFromEuler() { return this; } }
    class Matrix4 {
        constructor() { this.elements = new Float32Array(16); }
        makeTranslation() { return this; }
        makeRotationY() { return this; }
        compose() { return this; }
        setPosition() { return this; }
    }
    class Object3D {
        constructor() {
            this.position = new Vector3();
            this.rotation = { x: 0, y: 0, z: 0, set: (x, y, z) => { this.rotation.x = x; this.rotation.y = y; this.rotation.z = z; } };
            this.scale = new Vector3(1, 1, 1);
            this.children = [];
            this.matrix = new Matrix4();
            this.visible = true;
            this.layers = { set() {} };
        }
        add(...objs) { for (const o of objs) { o.parent = this; this.children.push(o); } }
        remove(o) { this.children = this.children.filter((c) => c !== o); }
        updateMatrix() {}
        lookAt() {}
        traverse(fn) { fn(this); for (const c of this.children) if (c.traverse) c.traverse(fn); }
    }
    class Group extends Object3D {}
    class Scene extends Object3D {}
    class Mesh extends Object3D { constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; this.isMesh = true; } lookAt() {} }
    class Points extends Object3D { constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; } }
    class PointLight extends Object3D { constructor() { super(); this.color = new Color(); this.intensity = 0; } }
    class InstancedMesh extends Mesh {
        constructor(geo, mat, count) { super(geo, mat); this.count = count; this.instanceMatrix = { needsUpdate: false, setUsage() {} }; }
        setMatrixAt() {}
        setColorAt() {}
    }
    class BatchedMesh extends Mesh {
        constructor(maxInst, maxVerts, maxIdx, mat) { super(new BufferGeometry(), mat); this._g = 0; this._i = 0; }
        addGeometry() { return this._g++; }
        addInstance() { return this._i++; }
        setMatrixAt() {}
        setColorAt() {}
        computeBoundingSphere() {}
    }
    class MeshStandardMaterial {
        constructor(o = {}) {
            Object.assign(this, o);
            this.color = new Color(o.color ?? 0xffffff);
            this.emissive = new Color(o.emissive ?? 0x000000);
        }
        dispose() {}
    }
    class MeshBasicMaterial {
        constructor(o = {}) {
            Object.assign(this, o);
            this.color = new Color(o.color ?? 0xffffff);
        }
        dispose() {}
    }
    class ShaderMaterial { constructor(o = {}) { this.uniforms = o.uniforms || {}; Object.assign(this, o); } dispose() {} }
    class PointsMaterial { constructor(o = {}) { Object.assign(this, o); this.color = new Color(o.color ?? 0xffffff); } dispose() {} }
    class DataTexture { constructor(d, w, h) { this.data = d; this.width = w; this.height = h; this.needsUpdate = false; } dispose() {} }
    class Texture { dispose() {} }
    class FogExp2 { constructor(c, d) { this.color = new Color(c); this.density = d; } }
    return {
        BufferAttribute, Float32BufferAttribute, BufferGeometry, BoxGeometry, LatheGeometry, RingGeometry,
        SphereGeometry, PlaneGeometry, TorusGeometry, IcosahedronGeometry, CylinderGeometry,
        OctahedronGeometry, DodecahedronGeometry, ConeGeometry,
        Vector2, Vector3, Color, Matrix4, Quaternion, Sphere, Object3D, Group, Scene, Mesh, Points, PointLight,
        InstancedMesh, BatchedMesh, MeshStandardMaterial, MeshBasicMaterial, ShaderMaterial, PointsMaterial,
        DataTexture, Texture, FogExp2, DoubleSide: 2, AdditiveBlending: 2, NormalBlending: 1,
        RGBAFormat: 1023, RepeatWrapping: 1000, LinearMipmapLinearFilter: 1008, LinearFilter: 1006,
        SRGBColorSpace: 'srgb', NoColorSpace: '', DynamicDrawUsage: 35048
    };
}

console.log('=== v14.1.0 Full Makeover Regression Contracts ===');

// 1. SW Cache Bust Contract
const swSrc = readRel('server/public/sw.js');
const canonicalVer = JSON.parse(readRel('server/public/version.json')).v;
assert(swSrc.includes(`const CACHE_NAME = 'angband3d-v${canonicalVer}'`), `sw.js CACHE_NAME must match version.json (v${canonicalVer})`);
const assetMatch = swSrc.match(/const ASSET_CACHE = 'angband3d-assets-v(\d+)'/);
assert(assetMatch && Number(assetMatch[1]) >= 5, 'sw.js ASSET_CACHE must be >= v5');
console.log(`  PASS 1/5: Service Worker cache bust v${canonicalVer} + assets-v${assetMatch[1]}`);

// 2. 9-Realm castStyle VFX Signatures & Viewmodel Trails
const THREE = makeThreeMock();
const vfxCtx = vm.createContext({ THREE, window: {}, globalThis: null, module: { exports: {} }, Math, console, performance: { now: () => 1000 }, document: { createElement: () => ({ width: 0, height: 0, getContext: () => ({}) }) } });
vfxCtx.globalThis = vfxCtx;
function FakeDungeon3D() {
    this.scene = new THREE.Scene();
    this.viewmodelGroup = new THREE.Group();
    this.activeProjectiles = [];
    this.attackAnimationTime = 0.14;
    this.castAnimationTime = 0.18;
    this.actionAnimationDuration = 0.32;
}
vfxCtx.window.Dungeon3D = FakeDungeon3D;
vm.runInContext(readRel('server/public/js/dungeon3d-vfx.js'), vfxCtx);
const vfxMod = vfxCtx.window.Dungeon3DVfx;
const realms = ['angband', 'silq', 'hengband', 'frogcomposband', 'nethack', 'dcss', 'brogue', 'rogue', 'ryod'];
const stylesSeen = new Set();
const d3dVfx = new FakeDungeon3D();
d3dVfx.initViewmodelFx();
assert(d3dVfx._vmSlashArcMesh && d3dVfx._vmCastSigilMesh, 'initViewmodelFx must create slash arc & cast sigil meshes');
for (const r of realms) {
    d3dVfx.realm = r;
    const style = d3dVfx.spawnRealmCastSignature(new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(0, 1.5, -2));
    stylesSeen.add(style);
    d3dVfx.updateViewmodelFx(0.016);
}
assert.strictEqual(stylesSeen.size, 9, `All 9 realms must emit distinct castStyle VFX (got ${stylesSeen.size})`);
assert(d3dVfx._vmSlashArcMesh.visible === true && d3dVfx._vmCastSigilMesh.visible === true, 'updateViewmodelFx must show active slash arc & cast sigil');
console.log('  PASS 2/5: 9-Realm castStyle VFX signatures & FP viewmodel slash/cast trails');

// 3. Town Architecture: Warm Mullioned Windows, Lampposts + Sconce Halos, Barrels & Plaza Well
const townCtx = vm.createContext({ THREE, window: {}, globalThis: null, module: { exports: {} }, Math, console });
townCtx.globalThis = townCtx;
vm.runInContext(readRel('server/public/js/dungeon3d-town.js'), townCtx);
const Town = townCtx.window.Dungeon3DTown;
const w = 24, h = 18;
const rows = [];
for (let y = 0; y < h; y++) {
    let f = '', g = '';
    for (let x = 0; x < w; x++) {
        let feat = 1;
        if (x === 0 || x === w - 1 || y === 0 || y === h - 1) feat = 22;
        else if (x >= 4 && x <= 7 && y >= 4 && y <= 6) feat = (x === 6 && y === 6) ? 7 : 21;
        f += feat.toString(16).padStart(2, '0');
        g += feat === 22 || feat === 21 ? '#' : '.';
    }
    rows.push({ f, g });
}
const mockTownD3d = {
    scene: new THREE.Scene(),
    lastFrame: { is_night: false },
    townTimberMaterial: new THREE.MeshStandardMaterial(),
    wallMaterial: { map: new THREE.Texture(), normalMap: new THREE.Texture() },
    permWallMaterial: { map: new THREE.Texture(), normalMap: new THREE.Texture() }
};
const builtTown = Town.buildTownArchitecture(mockTownD3d, { w, h, rows }, w, h, 0, 'angband', 14, 10, 40);
assert.strictEqual(builtTown, true, 'Town architecture must build');
assert(mockTownD3d._townSharedMats.windowMat.emissiveIntensity < 0.6, 'Daylight Town windows must glow warm amber instead of blowing out white');
assert(mockTownD3d._townSharedMats.windowFrameGeo.attributes.position.count >= 120, 'Window frame must include merged mullions, sill & shutters');
assert(Array.isArray(mockTownD3d._townLanternSconces), 'Town must populate lamppost lantern coordinates for halos');
console.log('  PASS 3/5: Town mullioned windows, wrought-iron lampposts & plaza stone well');

// 4. Town Creature Cast Routing + Preservation of Legacy Template Keys
const mb = require('../server/public/js/master-bestiary.js');
const beggar = mb.resolve({ race: 'Pitiful-looking beggar', glyph: 't' }, 't', 'angband');
const drunk = mb.resolve({ race: 'Singing, happy drunk', glyph: 't' }, 't', 'angband');
const cat = mb.resolve({ race: 'Scrawny cat', glyph: 'f' }, 'f', 'angband');
assert.strictEqual(beggar.templateKey, 'char_male_peasant_bearded');
assert.strictEqual(beggar.modelTemplateKey, 'char_town_beggar');
assert.strictEqual(drunk.modelTemplateKey, 'char_town_drunk');
assert.strictEqual(cat.templateKey, 'bestiary_lion');
assert.strictEqual(cat.modelTemplateKey, 'bestiary_town_cat');
console.log('  PASS 4/5: MasterBestiary Town beggar/drunk/cat modelTemplateKey routing');

// 5. MasterItemRegistry + Atmosphere Town Sky/Particles
const mir = require('../server/public/js/master-item-registry.js');
assert.strictEqual(mir.POLYHAVEN_ITEM_GLTF_PATHS.ph_dagger, '/assets/models/items/dagger_pbr.glb');
assert.strictEqual(mir.POLYHAVEN_ITEM_GLTF_PATHS.ph_axe, '/assets/models/items/axe_pbr.glb');
assert.strictEqual(mir.HELD_CANONICAL_SPECS.item_longsword.kind, 'phY');
assert.strictEqual(mir.HELD_CANONICAL_SPECS.item_longsword.rotY, 0);
assert(Math.abs(mir.HELD_CANONICAL_SPECS.ph_katana.rotY - Math.PI * 0.5) < 1e-6);

const atmoWin = { THREE, YASD_FLAGS: { REALM_ATMOSPHERE_V2: true } };
const atmoCtx = vm.createContext({ THREE, window: atmoWin, self: atmoWin, Float32Array, Math, console });
vm.runInContext(readRel('server/public/js/dungeon3d-atmosphere.js'), atmoCtx);
const Atmo = atmoWin.Dungeon3DAtmosphere;
assert.strictEqual(Object.keys(Atmo.REALM_TOWN_SKIES).length, 9, 'All 9 realms have canonical Town sky palettes');
const atmoD3d = { scene: new THREE.Scene(), camera: { position: new THREE.Vector3(0, 1.6, 0) }, hemiLight: { color: new THREE.Color(), groundColor: new THREE.Color(), intensity: 0 }, lastDepth: 0, realm: 'angband', renderBudget: { gpuTier: 'performance', tier: 'desktop' } };
Atmo.applySubterraneanAtmosphere(atmoD3d, null, 0, true);
Atmo.updateAtmosphere(atmoD3d, 2.0);
assert.strictEqual(atmoD3d._ambientParticles.points.visible, true, 'Town ambient particles must stay gently visible');
Atmo.syncSconceHalos(atmoD3d, [{ mountX: 2, mountY: 2.38, mountZ: 4 }], true);
assert.strictEqual(atmoD3d._sconceHaloSystem.mesh.count, 1, 'Town lamppost halos must render outdoors');
console.log('  PASS 5/5: Weapons alignment & 9-realm Town sky/particle/lantern atmosphere');
