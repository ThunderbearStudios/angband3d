#!/usr/bin/env node
/**
 * tools/test_wave7_lookdev_and_mechanisms.js
 *
 * Wave 0 / Wave 7 Look-Dev, 9-Realm Atmosphere/VFX, Pooled Articulated Mechanisms &
 * Style-Bible Unit Verification Gate.
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const PUB = path.join(ROOT, 'server', 'public');

function makeThreeMock() {
    class Vector2 {
        constructor(x = 0, y = 0) { this.x = x; this.y = y; }
        set(x, y) { this.x = x; this.y = y; return this; }
    }
    class Vector3 {
        constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
        set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
        copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
        clone() { return new Vector3(this.x, this.y, this.z); }
        sub(v) { this.x -= v.x; this.y -= v.y; this.z -= v.z; return this; }
        addScaledVector(v, s) { this.x += v.x * s; this.y += v.y * s; this.z += v.z * s; return this; }
        normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; }
        lerpVectors(a, b, t) { this.x = a.x + (b.x - a.x) * t; this.y = a.y + (b.y - a.y) * t; this.z = a.z + (b.z - a.z) * t; return this; }
        distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
        applyMatrix4() { return this; }
        applyMatrix3() { return this; }
    }
    class Matrix3 {
        getNormalMatrix() { return this; }
    }
    class Vector4 {
        constructor(x = 0, y = 0, z = 0, w = 0) { this.x = x; this.y = y; this.z = z; this.w = w; }
        set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
    }
    class Color {
        constructor(v = 0xffffff) { this.hex = v; }
        setHex(v) { this.hex = v; return this; }
        set(v) { this.hex = v; return this; }
        copy(c) { this.hex = c.hex; return this; }
        lerp() { return this; }
        multiplyScalar() { return this; }
        getHex() { return typeof this.hex === 'number' ? this.hex : 0xffffff; }
    }
    class Matrix4 {
        makeTranslation() { return this; }
    }
    class Sphere {
        constructor(c, r) { this.c = c; this.r = r; }
    }
    class BufferGeometry {
        constructor() { this.attributes = {}; this.disposed = false; }
        setAttribute(k, v) { this.attributes[k] = v; }
        rotateX() { return this; }
        rotateY(ang) { this._rotY = (this._rotY || 0) + ang; return this; }
        translate(x, y, z) { this._tx = (this._tx || 0) + (x || 0); this._ty = (this._ty || 0) + (y || 0); this._tz = (this._tz || 0) + (z || 0); return this; }
        scale(x, y, z) { this._sx = (this._sx || 1) * (x || 1); this._sy = (this._sy || 1) * (y || 1); this._sz = (this._sz || 1) * (z || 1); return this; }
        clone() {
            const g = new BufferGeometry();
            for (const [k, v] of Object.entries(this.attributes)) {
                g.attributes[k] = new BufferAttribute(new Float32Array(v.array), v.itemSize);
            }
            return g;
        }
        computeVertexNormals() { return this; }
        dispose() { this.disposed = true; }
    }
    class BoxGeometry extends BufferGeometry {}
    class PlaneGeometry extends BufferGeometry {}
    class LatheGeometry extends BufferGeometry { constructor(pts, segs) { super(); this.pts = pts; this.segs = segs; } }
    class OctahedronGeometry extends BufferGeometry {}
    class ConeGeometry extends BufferGeometry {}
    class RingGeometry extends BufferGeometry {}
    class SphereGeometry extends BufferGeometry {}
    class IcosahedronGeometry extends BufferGeometry {}
    class TorusGeometry extends BufferGeometry {}
    class BufferAttribute { constructor(arr, itemSize) { this.array = arr; this.itemSize = itemSize; this.count = arr.length / itemSize; } }
    class InstancedBufferAttribute extends BufferAttribute {}
    class Material {
        constructor(opts = {}) { Object.assign(this, opts); this.disposed = false; }
        dispose() { this.disposed = true; }
    }
    class MeshStandardMaterial extends Material {}
    class MeshBasicMaterial extends Material {}
    class MeshLambertMaterial extends Material {}
    class ShaderMaterial extends Material {}
    class CanvasTexture { constructor() { this.disposed = false; } dispose() { this.disposed = true; } }
    class Object3D {
        constructor() { this.children = []; this.position = new Vector3(); this.rotation = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }; this.scale = { x: 1, y: 1, z: 1, set(x, y, z) { this.x = x; this.y = y; this.z = z; }, setScalar(s) { this.x = s; this.y = s; this.z = s; } }; this.visible = true; this.matrixWorld = new Matrix4(); }
        add(c) { this.children.push(c); }
        remove(c) { const i = this.children.indexOf(c); if (i !== -1) this.children.splice(i, 1); }
        updateMatrixWorld() {}
        traverse(fn) { fn(this); for (const c of this.children) if (c.traverse) c.traverse(fn); }
        lookAt() {}
    }
    class Group extends Object3D {}
    class Mesh extends Object3D { constructor(g, m) { super(); this.isMesh = true; this.geometry = g; this.material = m; } }
    class Points extends Object3D { constructor(g, m) { super(); this.geometry = g; this.material = m; } }
    class InstancedMesh extends Object3D {
        constructor(g, m, cap) {
            super();
            this.geometry = g;
            this.material = m;
            this.count = 0;
            this.instanceMatrix = { count: cap, setUsage() {}, needsUpdate: false };
            this.disposed = false;
        }
        setMatrixAt() {}
        setColorAt() {}
        dispose() { this.disposed = true; }
    }
    class PointLight extends Object3D { constructor() { super(); this.color = new Color(); this.intensity = 0; this.distance = 10; } }
    class FogExp2 { constructor(c, d) { this.color = new Color(c); this.density = d; } }
    class Scene extends Object3D { constructor() { super(); this.background = new Color(0); this.fog = null; } }

    return {
        Vector2, Vector3, Vector4, Color, Matrix3, Matrix4, Sphere,
        BufferGeometry, BoxGeometry, PlaneGeometry, LatheGeometry, OctahedronGeometry,
        ConeGeometry, RingGeometry, SphereGeometry, IcosahedronGeometry, TorusGeometry,
        BufferAttribute, InstancedBufferAttribute,
        MeshStandardMaterial, MeshBasicMaterial, MeshLambertMaterial, ShaderMaterial, CanvasTexture,
        Object3D, Group, Mesh, Points, InstancedMesh, PointLight, FogExp2, Scene,
        DynamicDrawUsage: 35048, AdditiveBlending: 2, DoubleSide: 2, HalfFloatType: 1016, UnsignedByteType: 1009
    };
}

function makeFakeCanvas() {
    return {
        width: 64,
        height: 64,
        getContext: () => ({
            createRadialGradient: () => ({ addColorStop() {} }),
            fillRect() {},
            beginPath() {},
            arc() {},
            fill() {},
            fillStyle: ''
        })
    };
}

(async function main() {
    const THREE = makeThreeMock();
    const REALMS = ['angband', 'silq', 'frogcomposband', 'hengband', 'nethack', 'dcss', 'brogue', 'rogue', 'ryod'];

    // 1. Dungeon3DLights: Specular GLSL + 9-realm sconce colors + HDR PMREM equirect data
    {
        const ctx = { window: { THREE, YASD_FLAGS: { DYNAMIC_LIGHT_ARRAY_16: true } }, THREE, Math, Uint8Array, Uint16Array, Float32Array, Uint32Array, console };
        ctx.window.window = ctx.window;
        ctx.self = ctx.window;
        vm.runInNewContext(fs.readFileSync(path.join(PUB, 'js', 'dungeon3d-lights.js'), 'utf8'), ctx);
        const Lights = ctx.window.Dungeon3DLights;
        const glsl = Lights.getLightsAccumGlsl();
        assert(glsl.includes('directSpecular') && glsl.includes('yasdSpecPow') && glsl.includes('yasdF0'),
            'getLightsAccumGlsl() must inject Blinn-Phong/GGX specular term');

        const seenColors = new Set();
        for (const r of REALMS) {
            const d3d = { realm: r, cellSize: 2.0 };
            Lights.syncFromScene(d3d, { x: 0, y: 0 }, [{ mountX: 2, mountY: 2, mountZ: 2 }]);
            const c = d3d._dynLightArrayState.colArr[0];
            seenColors.add(`${c.x.toFixed(2)},${c.y.toFixed(2)},${c.z.toFixed(2)}`);
        }
        assert(seenColors.size >= 8, `Expected distinct realm sconce colors, got ${seenColors.size}`);

        const hdr = Lights.createHdrEquirectData({
            skyTop: [0.06, 0.1, 0.2], horizon: [0.2, 0.2, 0.3], ground: [0.1, 0.1, 0.1],
            keyWarm: [1.1, 0.7, 0.3], fillCool: [0.3, 0.5, 0.9]
        }, THREE, true);
        assert.strictEqual(hdr.useHalf, true);
        assert.strictEqual(hdr.data.length, 128 * 64 * 4);
        console.log('  PASS 1/7: Dungeon3DLights specular GLSL, 9-realm sconce temps & HDR PMREM');
    }

    // 2. Dungeon3DModelGovernor: integrated keeps metallic/envMap PBR while mobile-saver stays flat
    {
        const ctx = { window: {}, console };
        ctx.self = ctx.window;
        vm.runInNewContext(fs.readFileSync(path.join(PUB, 'js', 'dungeon3d-model-governor.js'), 'utf8'), ctx);
        const Gov = ctx.window.Dungeon3DModelGovernor;
        const mkNode = () => ({ isMesh: true, material: { metalness: 0.7, roughness: 0.35, envMapIntensity: 1.0 }, children: [] });

        const intNode = mkNode();
        Gov.optimizeModelForGpuTier(intNode, 'integrated');
        assert(intNode.material.metalness > 0.5, 'integrated tier must preserve metallic PBR response');
        assert(intNode.material.envMapIntensity > 0.2, 'integrated tier must retain subtle IBL reflection');

        const mobNode = mkNode();
        Gov.optimizeModelForGpuTier(mobNode, 'mobile-saver');
        assert.strictEqual(mobNode.material.metalness, 0.0, 'mobile-saver must zero metalness');
        assert.strictEqual(mobNode.material.envMapIntensity, 0.0, 'mobile-saver must zero envMapIntensity');
        console.log('  PASS 2/7: Dungeon3DModelGovernor integrated PBR preservation vs mobile-saver');
    }

    // 3. Dungeon3DAtmosphere: 9-realm particle profiles, hemi profiles, camera-anchored mist
    {
        const ctx = {
            window: { THREE, YASD_FLAGS: { REALM_ATMOSPHERE_V2: true }, matchMedia: () => ({ matches: false }) },
            THREE, Math, Float32Array, console
        };
        ctx.self = ctx.window;
        vm.runInNewContext(fs.readFileSync(path.join(PUB, 'js', 'dungeon3d-atmosphere.js'), 'utf8'), ctx);
        const Atmo = ctx.window.Dungeon3DAtmosphere;
        const particleColors = new Set();
        const d3d = {
            scene: new THREE.Scene(),
            camera: { position: new THREE.Vector3(14, 1.6, 22) },
            hemiLight: { color: new THREE.Color(), groundColor: new THREE.Color(), intensity: 0 },
            lastDepth: 5,
            renderBudget: { gpuTier: 'performance', tier: 'desktop' }
        };
        for (const r of REALMS) {
            d3d.realm = r;
            Atmo.applySubterraneanAtmosphere(d3d, null, 5, false);
            Atmo.updateAtmosphere(d3d, 3.25);
            particleColors.add(d3d._ambientParticles.mat.uniforms.uColor.value.getHex());
        }
        assert(particleColors.size >= 8, `Expected distinct 9-realm particle colors, got ${particleColors.size}`);
        assert.strictEqual(d3d._heightMistMesh.position.x, 14, 'Height mist must track camera X');
        assert.strictEqual(d3d._heightMistMesh.position.z, 22, 'Height mist must track camera Z');
        assert.strictEqual(d3d._heightMistMesh.material.uniforms.uTime.value, 3.25, 'Height mist uTime must advance');
        console.log('  PASS 3/7: Dungeon3DAtmosphere 9-realm profiles & world-drifting ground mist');
    }

    // 4. Dungeon3DDecals: LatheGeometry gothic pillars (0 CylinderGeometry) + ShaderMaterial hazards + tick/dispose
    {
        const ctx = {
            window: { THREE, YASD_FLAGS: { DUNGEON_DECALS_V1: true } },
            THREE, document: { createElement: makeFakeCanvas }, Math, Float32Array, console
        };
        ctx.self = ctx.window;
        vm.runInNewContext(fs.readFileSync(path.join(PUB, 'js', 'dungeon3d-decals.js'), 'utf8'), ctx);
        const Decals = ctx.window.Dungeon3DDecals;
        const decalsSrc = fs.readFileSync(path.join(PUB, 'js', 'dungeon3d-decals.js'), 'utf8');
        assert(!decalsSrc.includes('CylinderGeometry'), 'dungeon3d-decals.js must never use CylinderGeometry (L35.1)');
        assert(!decalsSrc.includes('IcosahedronGeometry'), 'dungeon3d-decals.js must use animated billboard ShaderMaterial instead of IcosahedronGeometry');

        const d3d = { scene: new THREE.Scene(), wallHeight: 3.2, cellSize: 2.0, dummy: new THREE.Object3D() };
        const sys = Decals.ensureSystems(d3d);
        assert(sys.pillarGeo instanceof THREE.LatheGeometry, 'Vaulted pillars must use sculpted LatheGeometry');
        assert(sys.hazGeo instanceof THREE.PlaneGeometry, 'Hazard plumes must use billboard PlaneGeometry');
        assert(sys.hazMat instanceof THREE.ShaderMaterial, 'Hazard plumes must use animated ShaderMaterial');
        sys.hazMesh.visible = true;
        Decals.tick(d3d, 9.5);
        assert.strictEqual(sys.hazMat.uniforms.uTime.value, 9.5, 'Decals.tick must update hazard uTime');
        Decals.dispose(d3d);
        assert.strictEqual(d3d._w6dSystems, null);
        assert.strictEqual(sys.pillarGeo.disposed, true);
        console.log('  PASS 4/7: Dungeon3DDecals LatheGeometry pillars & ShaderMaterial hazard plumes');
    }

    // 5. Dungeon3DMechanisms: lazy pool, door open/close/bash transitions, settle & dispose
    {
        const ctx = {
            window: { THREE },
            THREE, Math, Map, console
        };
        ctx.self = ctx.window;
        vm.runInNewContext(fs.readFileSync(path.join(PUB, 'js', 'dungeon3d-mechanisms.js'), 'utf8'), ctx);
        const Mech = ctx.window.Dungeon3DMechanisms;

        const feats = { '5,5': 2 };
        const glyphs = { '5,5': '+' };
        let sparkCalls = 0;
        let rebuilds = 0;
        let woke = 0;
        const d3d = {
            scene: new THREE.Scene(),
            realm: 'angband',
            cellSize: 2.0,
            doorMaterial: new THREE.MeshStandardMaterial(),
            renderGovernor: { wake: () => { woke++; } },
            getFlagAt: () => 0x1,
            getFeatAt: (_m, x, y) => feats[`${x},${y}`] || 1,
            getGlyphAt: (_m, x, y) => glyphs[`${x},${y}`] || '.',
            determineDoorOrientation: () => 0,
            spawnHitSparks: () => { sparkCalls++; },
            updateDungeon: () => { rebuilds++; },
            lastFrame: { ok: true }
        };
        const map = { rows: [{}], depth: 1 };
        const frame = { player: { x: 4, y: 5, depth: 1 } };

        // Baseline scan records closed door with 0 actors allocated
        Mech.syncTransitions(d3d, map, 20, 20, frame, false);
        assert.strictEqual(Mech.isDoorAnimating(d3d, 5, 5), false);
        assert.strictEqual(d3d._mechState.activeDoors.size, 0);

        // Open door 2 -> 3
        feats['5,5'] = 3;
        glyphs['5,5'] = "'";
        Mech.syncTransitions(d3d, map, 20, 20, frame, false);
        assert.strictEqual(Mech.isDoorAnimating(d3d, 5, 5), true, 'Opening door must animate');
        assert(woke >= 1, 'Door transition must wake renderGovernor');

        for (let i = 0; i < 12; i++) Mech.tick(d3d, 0.04);
        assert.strictEqual(Mech.isDoorAnimating(d3d, 5, 5), false, 'Door animation must finish after 0.32s');
        assert.strictEqual(rebuilds, 1, 'Completed door animation must trigger single InstancedMesh settle');

        // Bash door 3 -> 4
        feats['5,5'] = 4;
        glyphs['5,5'] = "'";
        Mech.syncTransitions(d3d, map, 20, 20, frame, false);
        assert(d3d._mechState.activeSplinters.length === 1, 'Bashed door must spawn flying splinter actor');
        assert(sparkCalls >= 1, 'Bashed door must emit wood-dust sparks');
        for (let i = 0; i < 15; i++) Mech.tick(d3d, 0.04);
        assert.strictEqual(d3d._mechState.activeSplinters.length, 0, 'Splinters must recycle back to pool');

        Mech.dispose(d3d);
        assert.strictEqual(d3d._mechState, null);
        console.log('  PASS 5/7: Dungeon3DMechanisms lazy pool, swing, shatter & clean settle');
    }

    // 6. Dungeon3DVfx: 9-realm action signatures + song + invocation VFX
    {
        const ctx = {
            window: { THREE },
            THREE, Math, Map, console
        };
        ctx.window.window = ctx.window;
        vm.runInNewContext(fs.readFileSync(path.join(PUB, 'js', 'dungeon3d-vfx.js'), 'utf8'), ctx);
        const Vfx = ctx.window.Dungeon3DVfx;
        for (const r of REALMS) {
            const p = Vfx.getRealmVfxProfile(r);
            assert(p && typeof p.castStyle === 'string' && typeof p.slashColor === 'number', `Missing VFX profile for ${r}`);
        }
        class DummyD3D {
            constructor() {
                this.scene = new THREE.Scene();
                this.realm = 'silq';
                this.activeProjectiles = [];
                this.spawnHitSparks = () => {};
            }
        }
        Vfx.attach(DummyD3D);
        const inst = new DummyD3D();
        inst.spawnProjectileOrSpellVfx('song', new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 1, 0), 0x93c5fd);
        inst.realm = 'dcss';
        inst.spawnProjectileOrSpellVfx('invocation', new THREE.Vector3(0, 1, 0), new THREE.Vector3(2, 1, 2), 0xfbbf24);
        assert.strictEqual(inst.activeProjectiles.length, 2, 'song and invocation VFX must queue cleanly');
        console.log('  PASS 6/7: Dungeon3DVfx 9-realm profiles, song & invocation VFX');
    }

    // 7. Style bible & headless Blender 5.3 ingest script presence
    {
        const bible = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/asset_factory/yasd_style_bible.json'), 'utf8'));
        for (const r of REALMS) {
            assert(bible.realm_signatures[r], `Style bible missing realm ${r}`);
        }
        assert.strictEqual(Object.keys(bible.architectural_families).length, 5, '4 families + RYOD remix');
        assert(fs.existsSync(path.join(ROOT, 'tools/asset_factory/yasd_ingest.py')), 'yasd_ingest.py must exist');
        console.log('  PASS 7/10: yasd_style_bible.json (9 realms) & yasd_ingest.py verified');
    }

    // 8. 34 Architectural, Fixture & Mechanism Kit GLBs: binary integrity, Float32 POSITION, no KHR_mesh_quantization, bounds & polycount
    {
        const families = ['iron_gothic', 'first_age_delve', 'sengoku_shogunate', 'grotto_sanctum'];
        const famSlots = ['door_frame', 'door_leaf', 'pillar', 'wall_plinth', 'wall_cornice'];
        const fixtureSlots = ['iron_cresset', 'sengoku_lantern', 'bio_crystal', 'sanctuary_brass', 'abyssal_brazier'];
        const sharedSlots = ['trap_jaws', 'trap_pit', 'cobweb_drape', 'rubble_cluster', 'forge_hearth', 'stairs_down', 'stairs_up', 'door_broken', 'door_lock'];
        const expected = [];
        for (const f of families) {
            for (const s of famSlots) expected.push(path.join(PUB, 'assets/models/kits', f, `${s}.glb`));
        }
        for (const fx of fixtureSlots) expected.push(path.join(PUB, 'assets/models/kits/fixtures', `${fx}.glb`));
        for (const s of sharedSlots) expected.push(path.join(PUB, 'assets/models/kits/shared', `${s}.glb`));
        assert.strictEqual(expected.length, 34);

        let totalBytes = 0;
        for (const p of expected) {
            assert(fs.existsSync(p), `Missing kit GLB: ${p}`);
            const buf = fs.readFileSync(p);
            totalBytes += buf.length;
            assert.strictEqual(buf.slice(0, 4).toString('ascii'), 'glTF', `Bad GLB magic: ${p}`);
            const jsonLen = buf.readUInt32LE(12);
            assert.strictEqual(buf.readUInt32LE(16), 0x4E4F534A, `Missing JSON chunk: ${p}`);
            const gltf = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
            const usedExts = gltf.extensionsUsed || [];
            assert.strictEqual(usedExts.includes('KHR_mesh_quantization'), false, `Quantization forbidden in ${p}`);
            assert(gltf.meshes && gltf.meshes.length >= 1, `No meshes in ${p}`);
            const prim = gltf.meshes[0].primitives[0];
            const posIdx = prim.attributes.POSITION;
            const posAcc = gltf.accessors[posIdx];
            assert.strictEqual(posAcc.componentType, 5126, `POSITION must be Float32 (5126) in ${p}`);
            const triCount = prim.indices !== undefined
                ? gltf.accessors[prim.indices].count / 3
                : posAcc.count / 3;
            if (p.endsWith('door_leaf.glb')) {
                assert(posAcc.min[1] >= -0.05 && posAcc.max[1] >= 2.05 && posAcc.max[1] <= 2.45,
                    `Unexpected door_leaf Y bounds in ${p}: [${posAcc.min[1]}, ${posAcc.max[1]}]`);
            }
            if (p.endsWith('stairs_down.glb')) {
                assert(posAcc.min[1] < 0.05 && posAcc.max[1] <= 0.35,
                    `Unexpected stairs_down Y bounds in ${p}: [${posAcc.min[1]}, ${posAcc.max[1]}]`);
            }
            if (p.endsWith('wall_plinth.glb') || p.endsWith('wall_cornice.glb')) {
                assert(triCount <= 160, `Masonry trim ${p} exceeds 160 tris: ${triCount}`);
                assert(posAcc.min[0] >= -0.55 && posAcc.max[0] <= 0.55 && posAcc.max[2] >= 0.99,
                    `Unexpected trim bounds in ${p}: min=${JSON.stringify(posAcc.min)} max=${JSON.stringify(posAcc.max)}`);
            }
        }
        assert(totalBytes < 2.5 * 1048576, `Kit GLB total ${totalBytes} exceeds 2.5 MiB budget`);
        console.log(`  PASS 8/10: All 34 kit GLBs verified (${(totalBytes / 1024).toFixed(1)} KB total, Float32, valid bounds)`);
    }

    // 9. Dungeon3DRealmKits: 9-realm + RYOD resolution, zero Town overhead, hot-swap, door forward, triggerMessageMechanism & dispose
    {
        const ctx = {
            window: { THREE },
            THREE, Math, Map, Set, Float32Array, Object, Promise, console,
            requestAnimationFrame: (fn) => fn()
        };
        ctx.window.window = ctx.window;
        ctx.self = ctx.window;
        vm.runInNewContext(fs.readFileSync(path.join(PUB, 'js', 'dungeon3d-mechanisms.js'), 'utf8'), ctx);
        vm.runInNewContext(fs.readFileSync(path.join(PUB, 'js', 'dungeon3d-realm-kits.js'), 'utf8'), ctx);
        const Kits = ctx.window.Dungeon3DRealmKits;
        const Mech = ctx.window.Dungeon3DMechanisms;

        assert.strictEqual(Kits.resolveFamilyForRealm('angband'), 'iron_gothic');
        assert.strictEqual(Kits.resolveFamilyForRealm('silq'), 'first_age_delve');
        assert.strictEqual(Kits.resolveFamilyForRealm('hengband'), 'sengoku_shogunate');
        assert.strictEqual(Kits.resolveFamilyForRealm('frogcomposband'), 'iron_gothic');
        assert.strictEqual(Kits.resolveFamilyForRealm('brogue'), 'grotto_sanctum');
        assert.strictEqual(Kits.resolveFamilyForRealm('dcss'), 'grotto_sanctum');
        assert.strictEqual(Kits.resolveFamilyForRealm('ryod', 'shadow_keep'), 'sengoku_shogunate');
        assert.strictEqual(Kits.resolveFamilyForRealm('ryod', 'frozen_crypt'), 'first_age_delve');
        assert.strictEqual(Kits.resolveFamilyForRealm('ryod', 'bio_cavern'), 'grotto_sanctum');

        const loadedUrls = [];
        const makeUnitGeo = () => {
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
            g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
            g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1]), 2));
            return g;
        };

        const origDoorMeshGeo = makeUnitGeo();
        const origDoorFrameGeo = makeUnitGeo();
        const origPillarGeo = makeUnitGeo();
        const origPlinthGeo = makeUnitGeo();
        const origCorniceGeo = makeUnitGeo();
        const origDoorBrokenGeo = makeUnitGeo();
        const origDoorLockGeo = makeUnitGeo();
        const origIronFixtureGeo = makeUnitGeo();
        const origSengokuFixtureGeo = makeUnitGeo();
        let wallAttrCalls = 0;
        let sparkCount = 0;

        const d3d = {
            scene: new THREE.Scene(),
            realm: 'angband',
            cellSize: 2.0,
            wallHeight: 3.2,
            doorMaterial: new THREE.MeshStandardMaterial(),
            doorFrameMesh: new THREE.InstancedMesh(origDoorFrameGeo, new THREE.MeshStandardMaterial(), 4),
            doorMesh: new THREE.InstancedMesh(origDoorMeshGeo, new THREE.MeshStandardMaterial(), 4),
            doorOpenMesh: new THREE.InstancedMesh(makeUnitGeo(), new THREE.MeshStandardMaterial(), 4),
            doorBrokenMesh: new THREE.InstancedMesh(origDoorBrokenGeo, new THREE.MeshStandardMaterial(), 4),
            doorLockMesh: new THREE.InstancedMesh(origDoorLockGeo, new THREE.MeshStandardMaterial(), 4),
            wallPlinthMesh: new THREE.InstancedMesh(origPlinthGeo, new THREE.MeshStandardMaterial(), 4),
            wallCorniceMesh: new THREE.InstancedMesh(origCorniceGeo, new THREE.MeshStandardMaterial(), 4),
            wallTorchMesh: new THREE.InstancedMesh(origIronFixtureGeo, new THREE.MeshStandardMaterial(), 4),
            _wallFixtureGeos: { iron_cresset: origIronFixtureGeo, sengoku_lantern: origSengokuFixtureGeo },
            _activeFixtureArchetype: 'iron_cresset',
            trapMesh: new THREE.InstancedMesh(makeUnitGeo(), new THREE.MeshStandardMaterial(), 4),
            trapPitMesh: new THREE.InstancedMesh(makeUnitGeo(), new THREE.MeshStandardMaterial(), 4),
            webMesh: new THREE.InstancedMesh(makeUnitGeo(), new THREE.MeshStandardMaterial(), 4),
            rubbleMesh: new THREE.InstancedMesh(makeUnitGeo(), new THREE.MeshStandardMaterial(), 4),
            forgeMesh: new THREE.InstancedMesh(makeUnitGeo(), new THREE.MeshStandardMaterial(), 4),
            stairsMesh: new THREE.InstancedMesh(makeUnitGeo(), new THREE.MeshStandardMaterial(), 4),
            stairsUpMesh: new THREE.InstancedMesh(makeUnitGeo(), new THREE.MeshStandardMaterial(), 4),
            _w6dSystems: { pillarMesh: new THREE.InstancedMesh(origPillarGeo, new THREE.MeshStandardMaterial(), 4) },
            renderGovernor: { wake: () => {} },
            markShadowsDirty: () => {},
            _safeWallAttrs: (g) => { wallAttrCalls++; return g; },
            spawnHitSparks: () => { sparkCount++; },
            _getGltfLoader: () => ({
                load: (url, onLoad) => {
                    loadedUrls.push(url);
                    const sc = new THREE.Scene();
                    sc.add(new THREE.Mesh(makeUnitGeo(), new THREE.MeshStandardMaterial()));
                    onLoad({ scene: sc });
                }
            })
        };

        // Town / outdoors must trigger zero kit loads
        await Kits.syncForRealm(d3d, 'angband', true, '');
        assert.strictEqual(loadedUrls.length, 0, 'Outdoors / Town must skip all kit GLB loads');

        // Dungeon load swaps family + shared slots + active fixture & forwards door_leaf to Dungeon3DMechanisms
        await Kits.syncForRealm(d3d, 'angband', false, '');
        assert(loadedUrls.includes('/assets/models/kits/iron_gothic/door_leaf.glb'));
        assert(loadedUrls.includes('/assets/models/kits/iron_gothic/wall_plinth.glb'));
        assert(loadedUrls.includes('/assets/models/kits/iron_gothic/wall_cornice.glb'));
        assert(loadedUrls.includes('/assets/models/kits/shared/trap_jaws.glb'));
        assert(loadedUrls.includes('/assets/models/kits/shared/door_broken.glb'));
        assert(loadedUrls.includes('/assets/models/kits/shared/door_lock.glb'));
        assert(loadedUrls.includes('/assets/models/kits/fixtures/iron_cresset.glb'));
        assert.strictEqual(loadedUrls.includes('/assets/models/kits/fixtures/sengoku_lantern.glb'), false,
            'Inactive wall fixtures must load lazily on archetype demand');
        assert(wallAttrCalls >= 4, '_safeWallAttrs must run on doorFrame, wallPlinth, wallCornice & rubble');
        assert.notStrictEqual(d3d.doorFrameMesh.geometry, origDoorFrameGeo);
        assert.notStrictEqual(d3d.doorMesh.geometry, origDoorMeshGeo);
        assert.notStrictEqual(d3d.wallPlinthMesh.geometry, origPlinthGeo);
        assert.notStrictEqual(d3d.wallCorniceMesh.geometry, origCorniceGeo);
        assert.notStrictEqual(d3d.doorBrokenMesh.geometry, origDoorBrokenGeo);
        assert.notStrictEqual(d3d.doorLockMesh.geometry, origDoorLockGeo);
        assert.notStrictEqual(d3d.wallTorchMesh.geometry, origIronFixtureGeo);
        assert.strictEqual(d3d.doorMesh.geometry._kitOwned, true);
        assert.strictEqual(d3d.doorOpenMesh.geometry._rotY < 0, true);
        assert(d3d._mechState && d3d._mechState.externalDoorGeo, 'door_leaf must forward to Dungeon3DMechanisms');

        // Switch realm to hengband -> swaps 5 family slots + triggers on-demand wall fixture
        const beforeSwitch = loadedUrls.length;
        d3d.realm = 'hengband';
        await Kits.syncForRealm(d3d, 'hengband', false, '');
        assert.strictEqual(loadedUrls.length - beforeSwitch, 5, 'Realm switch must load only 5 family slots');
        assert.strictEqual(d3d._realmKitState.activeFamily, 'sengoku_shogunate');

        d3d._activeFixtureArchetype = 'sengoku_lantern';
        await Kits.syncWallFixture(d3d, 'sengoku_lantern');
        assert(loadedUrls.includes('/assets/models/kits/fixtures/sengoku_lantern.glb'));
        assert.notStrictEqual(d3d._wallFixtureGeos.sengoku_lantern, origSengokuFixtureGeo);
        assert.strictEqual(d3d.wallTorchMesh.geometry, d3d._wallFixtureGeos.sengoku_lantern);

        // triggerMessageMechanism spawns sparks on chest unlock & trap disarm
        assert.strictEqual(Mech.triggerMessageMechanism(d3d, 'You unlock the iron chest!'), true);
        assert.strictEqual(Mech.triggerMessageMechanism(d3d, 'You disarm a dart trap.'), true);
        assert(sparkCount >= 2, 'triggerMessageMechanism must emit tactile chest/trap sparks');

        // Dispose restores original meshes & clears kit state
        Kits.dispose(d3d);
        assert.strictEqual(d3d.doorFrameMesh.geometry, origDoorFrameGeo);
        assert.strictEqual(d3d.doorMesh.geometry, origDoorMeshGeo);
        assert.strictEqual(d3d.wallPlinthMesh.geometry, origPlinthGeo);
        assert.strictEqual(d3d.wallCorniceMesh.geometry, origCorniceGeo);
        assert.strictEqual(d3d.doorBrokenMesh.geometry, origDoorBrokenGeo);
        assert.strictEqual(d3d.doorLockMesh.geometry, origDoorLockGeo);
        assert.strictEqual(d3d.wallTorchMesh.geometry, origIronFixtureGeo);
        assert.strictEqual(d3d._wallFixtureGeos.iron_cresset, origIronFixtureGeo);
        assert.strictEqual(d3d._w6dSystems.pillarMesh.geometry, origPillarGeo);
        assert.strictEqual(d3d._realmKitState, null);
        Mech.dispose(d3d);
        console.log('  PASS 9/10: Dungeon3DRealmKits hot-swap, zero Town load, mechanism trigger & dispose');
    }

    // 10. Wave 1A Meshy pilot manifest + rigged bestiary integrity & local concept sheets consistency
    {
        const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/asset_factory/wave1a_meshy_manifest.json'), 'utf8'));
        assert(manifest.credits_spent_so_far <= manifest.total_estimated_credits, 'Wave 1A spend exceeded manifest cap');
        const summed = manifest.assets.reduce((acc, a) => acc + a.credits, 0);
        assert.strictEqual(summed, manifest.total_estimated_credits, 'Manifest credits sum mismatch');
        assert.strictEqual(manifest.concept_sheets.length, 4);
        if (!process.env.CI && !process.env.CI_SIMULATE_CLEAN_CHECKOUT && fs.existsSync(path.join(ROOT, 'assets_src'))) {
            for (const rel of manifest.concept_sheets) {
                assert(fs.existsSync(path.join(ROOT, rel)), `Missing concept sheet: ${rel}`);
            }
        }
        for (const charGlb of ['skeleton_knight.glb', 'ogre.glb', 'balrog_lord.glb']) {
            const p = path.join(PUB, 'assets/models/monsters/bestiary', charGlb);
            assert(fs.existsSync(p), `Missing Wave 1A rigged bestiary GLB: ${p}`);
            const buf = fs.readFileSync(p);
            const jsonLen = buf.readUInt32LE(12);
            const gltf = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
            const exts = gltf.extensionsUsed || [];
            assert.strictEqual(exts.includes('KHR_mesh_quantization'), false, `Quantization forbidden in ${charGlb}`);
            assert(gltf.skins && gltf.skins.length >= 1, `${charGlb} must preserve skin armature`);
            const posAcc = gltf.accessors[gltf.meshes[0].primitives[0].attributes.POSITION];
            assert.strictEqual(posAcc.componentType, 5126, `${charGlb} POSITION must be Float32`);
            const clipNames = (gltf.animations || []).map((a) => a.name);
            for (const reqClip of ['Idle', 'Walk', 'Attack', 'Death']) {
                assert(clipNames.includes(reqClip), `${charGlb} missing required clip "${reqClip}" in ${JSON.stringify(clipNames)}`);
            }
        }
        console.log('  PASS 10/10: Wave 1A Meshy manifest, credit cap & rigged bestiary clips verified');
    }

    console.log('test_wave7_lookdev_and_mechanisms.js: ALL 10 CHECKS PASSED');
})().catch((err) => {
    console.error(err);
    process.exit(1);
});
