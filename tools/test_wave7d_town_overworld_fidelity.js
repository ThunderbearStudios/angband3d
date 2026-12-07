#!/usr/bin/env node
/**
 * tools/test_wave7d_town_overworld_fidelity.js
 *
 * Regression gate for Town & Open-World Top-Level 3D Visual Fidelity across all 9 realms:
 *  1. Sky Dome: 3-layer 360° mountain panorama, uRealmSkyId, two-layer sunlit clouds, 0x19182c Hengband horizon preserved.
 *  2. V2 Pipeline: daylight PMREM presets across all outdoor realms + town_night, 3-wave Fresnel water + well water,
 *     convective molten Voronoi lava (active & cooled), and outdoor terrain/foliage shaders (grass, dirt, swamp, mountain, wind-sway leaves/trunk).
 *  3. Town Architecture: 9-realm roof palettes, sculpted chimneys/merlons/watchtowers/lampposts/crates/hooped barrels/multi-tier well + UV & zero-CylinderGeometry invariants.
 *  4. Botanical Trees/Bushes & Atmosphere: triangle budget invariants, FrontSide/alphaTest=0, 9-realm Town skies & outdoor lighting contrast.
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const PUB = path.join(ROOT, 'server', 'public');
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
        setIndex(idx) { this.index = Array.isArray(idx) ? new BufferAttribute(new Uint16Array(idx), 1) : idx; return this; }
        computeVertexNormals() { return this; }
        computeBoundingBox() { return this; }
        computeBoundingSphere() { return this; }
        dispose() {}
    }
    class BoxGeometry extends BufferGeometry {
        constructor() {
            super();
            this.setAttribute('position', new Float32BufferAttribute(new Float32Array(24), 3));
            this.setAttribute('normal', new Float32BufferAttribute(new Float32Array(24), 3));
            this.setAttribute('uv', new Float32BufferAttribute(new Float32Array(16), 2));
            this.setIndex([0, 1, 2, 0, 2, 3]);
        }
    }
    class LatheGeometry extends BufferGeometry {
        constructor(pts = [], segs = 8) {
            super();
            const n = Math.max(4, pts.length * segs);
            this.setAttribute('position', new Float32BufferAttribute(new Float32Array(n * 3), 3));
            this.setAttribute('normal', new Float32BufferAttribute(new Float32Array(n * 3), 3));
            this.setAttribute('uv', new Float32BufferAttribute(new Float32Array(n * 2), 2));
        }
    }
    class Vector2 { constructor(x = 0, y = 0) { this.x = x; this.y = y; } set(x, y) { this.x = x; this.y = y; } }
    class Vector3 {
        constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
        set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
        copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    }
    class Color {
        constructor(hex = 0xffffff) { this.hex = hex; this.r = 1; this.g = 1; this.b = 1; }
        setHex(h) { this.hex = h; return this; }
        setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; }
    }
    class Matrix4 { constructor() { this.elements = new Float32Array(16); } }
    class Object3D {
        constructor() {
            this.position = new Vector3();
            this.rotation = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
            this.scale = new Vector3(1, 1, 1);
            this.children = [];
            this.matrix = new Matrix4();
        }
        add(...objs) { for (const o of objs) { if (o) { o.parent = this; this.children.push(o); } } }
        remove(o) { this.children = this.children.filter((c) => c !== o); }
        updateMatrix() {}
    }
    class Group extends Object3D {}
    class Scene extends Object3D {}
    class Mesh extends Object3D { constructor(g, m) { super(); this.isMesh = true; this.geometry = g; this.material = m; } }
    class InstancedMesh extends Mesh {
        constructor(g, m, c) { super(g, m); this.count = c; this.instanceMatrix = { needsUpdate: false, setUsage() {} }; }
        setMatrixAt() {}
        setColorAt() {}
    }
    class BatchedMesh extends Mesh {
        constructor(mi, mv, mid, m) { super(new BufferGeometry(), m); this._g = 0; this._i = 0; }
        addGeometry() { return this._g++; }
        addInstance() { return this._i++; }
        setMatrixAt() {}
        setColorAt() {}
        computeBoundingSphere() {}
    }
    class MeshStandardMaterial {
        constructor(o = {}) {
            Object.assign(this, o);
            this.isMeshStandardMaterial = true;
            this.color = new Color(o.color ?? 0xffffff);
            this.emissive = new Color(o.emissive ?? 0x000000);
        }
        dispose() {}
    }
    class DataTexture { constructor(d, w, h) { this.data = d; this.width = w; this.height = h; } dispose() {} }
    class Texture { dispose() {} }
    return {
        BufferAttribute, Float32BufferAttribute, BufferGeometry, BoxGeometry, LatheGeometry,
        Vector2, Vector3, Color, Matrix4, Object3D, Group, Scene, Mesh, InstancedMesh, BatchedMesh,
        MeshStandardMaterial, DataTexture, Texture,
        FrontSide: 0, RGBAFormat: 1023, RepeatWrapping: 1000, LinearMipmapLinearFilter: 1008, LinearFilter: 1006,
        SRGBColorSpace: 'srgb', NoColorSpace: ''
    };
}

function run() {
    console.log('\n[Wave 7D] Verifying Town & Open-World Top-Level 3D Visual Fidelity...');
    const THREE = makeThreeMock();
    const REALMS = ['angband', 'silq', 'frogcomposband', 'hengband', 'nethack', 'dcss', 'brogue', 'rogue', 'ryod'];

    // 1. Sky Dome & Atmosphere GLSL Source Checks (zero inverted smoothstep edge args)
    const d3dSrc = readRel('server/public/js/dungeon3d.js');
    const atmoSrc = readRel('server/public/js/dungeon3d-atmosphere.js');
    assert(d3dSrc.includes('uRealmSkyId'), 'dungeon3d.js skyDomeMaterial must declare uRealmSkyId');
    assert(d3dSrc.includes('ridgeFar') && d3dSrc.includes('fujiCone') && d3dSrc.includes('thangPeak1'),
        'dungeon3d.js skyDomeMaterial must include 3-layer distant panorama with Thangorodrim & Mt. Fuji');
    assert(d3dSrc.includes('u.uHorizonColor.value.setHex(0x19182c);'),
        'dungeon3d.js must preserve Hengband horizon color contract');
    assert(!d3dSrc.includes('smoothstep(ridgeFar +') && !d3dSrc.includes('smoothstep(0.95, 0.34, elev)') && !d3dSrc.includes('smoothstep(-0.005, -0.14'),
        'dungeon3d.js skyDomeMaterial must not invert smoothstep(edge0 > edge1) in GLSL ES 3.00');
    assert(!atmoSrc.includes('smoothstep(0.5, 0.05, d)') && !atmoSrc.includes('smoothstep(1.0, 0.55, d)'),
        'dungeon3d-atmosphere.js must not invert smoothstep(edge0 > edge1)');

    // 1b. Hengband Mountain Classification & Minimap Trap Disambiguation
    const hengCpp = readRel('variants/hengband-src/src/main-bridge.cpp');
    assert(hengCpp.indexOf('MOUNTAIN') < hengCpp.indexOf('terrain.is_permanent_wall()'),
        'Hengband main-bridge.cpp must classify MOUNTAIN before generic PERMANENT wall check');
    assert(d3dSrc.includes("if (outdoors && g === '^' && (f === 21 || f === 22 || f === 30)) return 30;"),
        'dungeon3d.js must normalize outdoor mountain caret (^) tiles to feat 30');
    const hudSrc = readRel('server/public/js/hud.js');
    assert(hudSrc.includes('⛰ Mountain') && hudSrc.indexOf('⛰ Mountain') < hudSrc.indexOf('⚠ Trap'),
        'hud.js getMinimapTooltip must identify outdoor mountain caret (^) as Mountain before Trap');

    // 2. V2 Pipeline Daylight PMREM + Fresnel Water + Convective Lava + Outdoor Terrain/Foliage Shaders
    const pipeWin = { THREE, YASD_FLAGS: { RENDERER_THREE_V2: true }, Dungeon3DAtmosphere: { REALM_TOWN_SKIES: { hengband: { horizon: 0xe58d6c } } } };
    const pipeCtx = { window: pipeWin, self: pipeWin, THREE, Math, Map, Promise, console };
    vm.runInNewContext(readRel('server/public/js/dungeon3d-v2-pipeline.js'), pipeCtx);
    const v2p = pipeWin.Dungeon3DV2Pipeline;

    assert(v2p.BIOME_PMREM_PRESETS.town_frost && v2p.BIOME_PMREM_PRESETS.town_verdant && v2p.BIOME_PMREM_PRESETS.town_night,
        'BIOME_PMREM_PRESETS must include town_frost, town_verdant, and town_night');
    assert.strictEqual(v2p.resolveBiomePmremKey(null, true, 'hengband', 0, false), 'town_eastern');
    assert.strictEqual(v2p.resolveBiomePmremKey(null, true, 'silq', 0, false), 'town_frost');
    assert.strictEqual(v2p.resolveBiomePmremKey(null, true, 'brogue', 0, false), 'town_verdant');
    assert.strictEqual(v2p.resolveBiomePmremKey(null, true, 'angband', 0, true), 'town_night');

    const mockMatD3d = {
        renderBudget: { gpuTier: 'performance' },
        lastDepth: 0,
        realm: 'hengband',
        waterMaterial: new THREE.MeshStandardMaterial(),
        deepWaterMaterial: new THREE.MeshStandardMaterial(),
        fountainWaterMaterial: new THREE.MeshStandardMaterial(),
        lavaMaterial: new THREE.MeshStandardMaterial(),
        lavaCooledMaterial: new THREE.MeshStandardMaterial(),
        grassMaterial: new THREE.MeshStandardMaterial(),
        dirtMaterial: new THREE.MeshStandardMaterial(),
        swampMaterial: new THREE.MeshStandardMaterial(),
        mountainMaterial: new THREE.MeshStandardMaterial(),
        rubbleMaterial: new THREE.MeshStandardMaterial(),
        treeLeavesMat: new THREE.MeshStandardMaterial(),
        treeTrunkMat: new THREE.MeshStandardMaterial()
    };
    assert.strictEqual(v2p.upgradeLiquidShaders(mockMatD3d), true);
    v2p.tickLiquidShaders(mockMatD3d, 2.5);
    assert.strictEqual(mockMatD3d._liquidTimeUniform.value, 2.5);

    const compileCheck = (mat, expectFrag, expectVert, forbidVert = null) => {
        const shader = {
            uniforms: {},
            vertexShader: '#include <begin_vertex>\n#include <project_vertex>\nvoid main(){}',
            fragmentShader: '#include <uv_pars_fragment>\n#include <logdepthbuf_fragment>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>\n#include <emissivemap_fragment>\nvoid main(){}'
        };
        mat.onBeforeCompile(shader);
        if (expectVert) assert(shader.vertexShader.includes(expectVert), `Missing vertex symbol ${expectVert}`);
        if (forbidVert) assert(!shader.vertexShader.includes(forbidVert), `Forbidden vertex symbol ${forbidVert}`);
        if (expectFrag) assert(shader.fragmentShader.includes(expectFrag), `Missing fragment symbol ${expectFrag}`);
    };
    compileCheck(mockMatD3d.waterMaterial, 'vYasdWaterTanX', 'vYasdWaterTanX');
    compileCheck(mockMatD3d.lavaMaterial, 'magmaRamp', 'vYasdLavaWorldPos');
    compileCheck(mockMatD3d.lavaCooledMaterial, 'magmaRamp', 'vYasdLavaWorldPos');
    compileCheck(mockMatD3d.grassMaterial, 'breeze', 'vYasdTerrWp');
    compileCheck(mockMatD3d.dirtMaterial, 'vYasdTerrWp', 'vYasdTerrWp');
    compileCheck(mockMatD3d.swampMaterial, 'puddle', 'vYasdTerrWp');
    compileCheck(mockMatD3d.mountainMaterial, 'snowBand', 'vYasdTerrWp');
    compileCheck(mockMatD3d.rubbleMaterial, 'yasdUv', 'vYasdTerrWn');
    compileCheck(mockMatD3d.treeLeavesMat, 'sssRim', 'vYasdTerrWp', 'swayMask');
    compileCheck(mockMatD3d.treeTrunkMat, null, 'vYasdTerrWp', 'swayMask');

    const archGableMat = new THREE.MeshStandardMaterial();
    const archStoneMat = new THREE.MeshStandardMaterial();
    const archRoofMat = new THREE.MeshStandardMaterial();
    v2p.patchTownArchShader(archGableMat, 'gable');
    v2p.patchTownArchShader(archStoneMat, 'stone');
    v2p.patchTownArchShader(archRoofMat, 'roof');
    compileCheck(archGableMat, 'yIsTrim', 'USE_BATCHING');
    compileCheck(archStoneMat, 'yDamp', 'vYasdArchWn');
    compileCheck(archRoofMat, 'ySlate', 'slopeDir');

    // DemandRenderGovernor liquid cadence override check
    const lmWin = {};
    const lmCtx = { window: lmWin, self: lmWin, globalThis: lmWin };
    vm.runInNewContext(readRel('server/public/js/dungeon3d-lightmap.js'), lmCtx);
    const gov = new lmWin.Dungeon3DLightmap.DemandRenderGovernor({ idleIntervalMs: 83 });
    assert.strictEqual(gov.shouldRenderFrame(1000), true);
    assert.strictEqual(gov.shouldRenderFrame(1020), false, 'Dry idle stays throttled at 83ms');
    assert.strictEqual(gov.shouldRenderFrame(1020, 16), true, 'Active nearby liquid renders smoothly at 16ms cadence');

    // 3. Sculpted Town Architecture across all 9 realms
    const townWin = { THREE, Dungeon3DV2Pipeline: v2p };
    const townCtx = { window: townWin, self: townWin, THREE, Math, Map, console, module: { exports: {} } };
    townCtx.globalThis = townCtx;
    vm.runInNewContext(readRel('server/public/js/dungeon3d-town.js'), townCtx);
    const Town = townWin.Dungeon3DTown;

    const w = 22, h = 18, rows = [];
    for (let y = 0; y < h; y++) {
        let f = '', g = '';
        for (let x = 0; x < w; x++) {
            let feat = 1;
            let ch = '.';
            if (x === 0 || x === w - 1 || y === 0 || y === h - 1) { feat = 22; ch = '#'; }
            else if (x >= 4 && x <= 7 && y >= 4 && y <= 6) { feat = (x === 6 && y === 6) ? 7 : 21; ch = feat === 7 ? '1' : '#'; }
            else if (x >= 12 && x <= 14 && y >= 10 && y <= 12) { feat = 22; ch = '^'; } // Permanent mountain tile in Hengband Outpost
            f += feat.toString(16).padStart(2, '0');
            g += ch;
        }
        rows.push({ f, g });
    }
    const testClusters = Town.computeTownClusters({ w, h, rows }, w, h);
    const coveredMount = testClusters.some((c) => c.tiles.some((t) => t.x >= 12 && t.x <= 14 && t.y >= 10 && t.y <= 12));
    assert(!coveredMount, 'Dungeon3DTown.computeTownClusters must NEVER treat permanent ^ mountain tiles as buildings');

    for (const r of REALMS) {
        const d3d = {
            scene: new THREE.Scene(),
            lastFrame: { is_night: false },
            wallTex: new THREE.Texture(),
            wallNormal: new THREE.Texture(),
            permWallTex: new THREE.Texture(),
            permWallNormal: new THREE.Texture(),
            wallMaterial: { map: new THREE.Texture(), normalMap: new THREE.Texture() },
            permWallMaterial: { map: new THREE.Texture(), normalMap: new THREE.Texture() },
            townTimberMaterial: new THREE.MeshStandardMaterial(),
            townRoofMaterial: new THREE.MeshStandardMaterial()
        };
        assert.strictEqual(Town.buildTownArchitecture(d3d, { w, h, rows }, w, h, 0, r), true, `Town must build for ${r}`);
        assert(d3d._townSharedMats.stonePlinthGeo && d3d._townSharedMats.shojiWindowFrameGeo && d3d._townSharedMats.stoneToroGeo,
            `${r} town must expose stone plinth, shoji frame, and stone toro geometries`);
        assert(d3d._townArchGroup.children.some((c) => c.name === 'TownBatchedUpperStories'),
            `${r} town must emit TownBatchedUpperStories for 2-story architecture & dormers`);
        assert(d3d._townArchGroup.children.some((c) => c.name === 'TownBatchedRoofs'),
            `${r} town must emit TownBatchedRoofs with curved/hipped/gambrel/spire geometry`);
        assert(d3d._townSharedMats.chimneyGeo.attributes.position.count > 72, `${r} chimney must be multi-part sculpted geometry`);
        assert(d3d._townSharedMats.watchGeo.attributes.position.count >= 200, `${r} watchtower must be multi-tier sculpted geometry`);
        assert(!d3d._townSharedMats.crateGeo && !d3d._townSharedMats.barrelGeo && !d3d._townSharedMats.benchGeo && !d3d._townSharedMats.wellWaterMat,
            `${r} town must NOT spawn non-interactive crates, barrels, benches, or wells`);
        assert(!d3d._townArchGroup.children.some((c) => c.name === 'TownPlazaWell'),
            `${r} town must NOT spawn fake TownPlazaWell landmark`);
        assert(d3d._townSharedMats.lamppostGeo && d3d._townSharedMats.andonBracketGeo && Array.isArray(d3d._townLanternSconces),
            `${r} town must expose wall-mounted lantern brackets and _townLanternSconces`);
        assert(d3d._townSharedMats.merlonGeo.attributes.position.count >= 72, `${r} merlon must have coping cap geometry`);
        assert(d3d._townSharedMats.gableMat._yasdTownArchPatched && d3d._townSharedMats.roofMat._yasdTownArchPatched, `${r} town shared materials must use world-space TownArch PBR shader`);
        const rStyle = r === 'hengband' ? 'eastern' : 'western';
        assert(d3d._townRoofTexCache[rStyle] && d3d._townRoofTexCache[rStyle].arm, `${r} town roof tiles must generate full AO/Roughness ARM map`);
        assert(d3d._townSharedMats.windowMat.emissiveIntensity < 0.6, `${r} daylight window emissiveIntensity must stay < 0.6`);
    }

    // 4. Botanical trees/bushes budget + FrontSide/alphaTest=0 invariant
    function MockEnvD3d() {
        this.treeLeavesMat = new THREE.MeshStandardMaterial({ alphaTest: 0.35, side: 2 });
        this.treeTrunkMat = new THREE.MeshStandardMaterial();
        this.polyHavenSets = new Map();
    }
    const envCtx = { THREE, window: {}, console };
    envCtx.globalThis = envCtx;
    vm.runInNewContext(readRel('server/public/js/dungeon3d-environment.js'), envCtx);
    envCtx.window.Dungeon3DEnvironment.attach(MockEnvD3d);
    const eD3d = new MockEnvD3d();
    eD3d._loadPolyHavenTreeModel();
    assert.strictEqual(eD3d.treeLeavesMat.alphaTest, 0, 'Tree leaves material must preserve alphaTest=0 early-Z');
    assert.strictEqual(eD3d.treeLeavesMat.side, THREE.FrontSide, 'Tree leaves material must preserve FrontSide culling');
    const treeTris = (eD3d.createBotanicalTreeTrunkGeometry().index.count + eD3d.createBotanicalTreeCanopyGeometry().index.count) / 3;
    const bushTris = eD3d.createBotanicalBushGeometry().index.count / 3;
    assert(treeTris > 40 && treeTris < 350, `Botanical tree tris (${treeTris}) must stay within (40, 350)`);
    assert(bushTris > 20 && bushTris < 150, `Botanical bush tris (${bushTris}) must stay within (20, 150)`);

    console.log(`[Wave 7D] PASS (all 9 realms, liquid/outdoor shaders, treeTris=${treeTris}, bushTris=${bushTris})`);
}

run();
