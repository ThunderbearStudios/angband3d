#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const readRel = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function createMockThree() {
    class StubAttr {
        constructor(arr, itemSize) {
            this.array = arr;
            this.itemSize = itemSize;
            this.count = Math.floor((arr ? arr.length : 0) / itemSize);
        }
    }
    class StubGeo {
        constructor() {
            this.attributes = {};
            this.index = null;
        }
        setAttribute(k, v) { this.attributes[k] = v; }
        setIndex(arr) { this.index = { array: arr, count: Array.isArray(arr) ? arr.length : 0 }; }
        computeBoundingSphere() { this.boundingSphere = { radius: 10 }; }
        dispose() {}
    }
    class StubTex {
        constructor(data) { this.data = data; this.needsUpdate = false; this.wrapS = 0; this.wrapT = 0; }
        dispose() {}
    }
    class StubVec2 {
        constructor(x = 0, y = 0) { this.x = x; this.y = y; }
        set(x, y) { this.x = x; this.y = y; return this; }
    }
    class StubVec3 {
        constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
        set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
        subVectors(a, b) { this.x = a.x - b.x; this.y = a.y - b.y; this.z = a.z - b.z; return this; }
        normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; }
        applyMatrix4() { return this; }
    }
    class StubVec3Apply extends StubVec3 {
        applyMatrix3() { return this; }
    }
    class StubColor {
        constructor(r = 1, g = 1, b = 1) {
            if (arguments.length === 1 && typeof r === 'number') { this.setHex(r); }
            else { this.r = r; this.g = g; this.b = b; }
        }
        setHex(h) { this.r = ((h >> 16) & 255) / 255; this.g = ((h >> 8) & 255) / 255; this.b = (h & 255) / 255; return this; }
        setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; }
        copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
        lerp() { return this; }
    }
    class StubMat4 {
        constructor() { this.elements = new Float32Array(16); this.elements[0] = 1; this.elements[5] = 1; this.elements[10] = 1; this.elements[15] = 1; }
        copy() { return this; }
    }
    class StubMat3 { getNormalMatrix() { return this; } }
    class StubMat {
        constructor(o) { Object.assign(this, o); this.userData = this.userData || {}; }
        clone() { return new StubMat(this); }
        dispose() {}
    }
    class StubObj {
        constructor() {
            this.children = [];
            this.position = new StubVec3Apply();
            this.rotation = new StubVec3();
            this.scale = new StubVec3(1, 1, 1);
            this.matrix = new StubMat4();
            this.userData = {};
            this.visible = true;
        }
        add(...items) {
            for (const c of items) { if (c) { c.parent = this; this.children.push(c); } }
        }
        remove(c) {
            const idx = this.children.indexOf(c);
            if (idx >= 0) this.children.splice(idx, 1);
        }
        updateMatrix() {}
        traverse(fn) {
            fn(this);
            for (const c of this.children) if (c && typeof c.traverse === 'function') c.traverse(fn);
        }
    }
    class StubMesh extends StubObj {
        constructor(geo, mat) { super(); this.isMesh = true; this.geometry = geo; this.material = mat; }
    }
    class StubInst extends StubMesh {
        constructor(geo, mat, count) { super(geo, mat); this.count = count; this.instanceMatrix = {}; }
        setMatrixAt() {}
        setColorAt() {}
    }
    class StubBatch extends StubMesh {
        constructor(maxInst, v, i, mat) { super(null, mat); this._maxInst = maxInst; }
        addGeometry() { return 0; }
        addInstance() { return 0; }
        setMatrixAt() {}
        setColorAt() {}
        computeBoundingSphere() {}
        dispose() {}
    }
    return {
        REVISION: '187',
        DoubleSide: 2,
        RepeatWrapping: 1000,
        ClampToEdgeWrapping: 1001,
        RGBAFormat: 1023,
        LinearFilter: 1006,
        LinearMipmapLinearFilter: 1008,
        SRGBColorSpace: 'srgb',
        RGBADepthPacking: 3201,
        LessEqualDepth: 3,
        BufferGeometry: StubGeo,
        BoxGeometry: class extends StubGeo {},
        BufferAttribute: StubAttr,
        Float32BufferAttribute: StubAttr,
        DataTexture: StubTex,
        CanvasTexture: StubTex,
        Texture: StubTex,
        Vector2: StubVec2,
        Vector3: StubVec3Apply,
        Color: StubColor,
        Matrix3: StubMat3,
        Matrix4: StubMat4,
        Object3D: StubObj,
        Scene: StubObj,
        Group: StubObj,
        Mesh: StubMesh,
        InstancedMesh: StubInst,
        BatchedMesh: StubBatch,
        MeshStandardMaterial: StubMat,
        MeshBasicMaterial: StubMat,
        MeshDepthMaterial: StubMat
    };
}

function makeSyntheticTownMap(w, h, withWilderness) {
    const rows = [];
    for (let y = 0; y < h; y++) {
        let f = '', g = '';
        for (let x = 0; x < w; x++) {
            let feat = withWilderness ? 26 : 1;
            let ch = withWilderness ? '"' : '.';
            if (x === 0 || x === w - 1 || y === 0 || y === h - 1) {
                feat = 22; ch = '#';
            } else if (x >= 4 && x <= 14 && y >= 4 && y <= 6) {
                feat = (x === 7 && y === 6) ? 7 : 21; ch = feat === 7 ? '1' : '#';
            } else if (x === 18 && y === 8) {
                feat = 21; ch = '#'; // Standalone 1x1 pavilion
            } else if (x === 15 && y === 5) {
                feat = 21; ch = '#'; // Adjacent 1x1 annex bay
            } else if (x === 10 && y === 12) {
                feat = 6; ch = '>'; // Descent stairs
            } else if (withWilderness && x === 18 && y === 14) {
                feat = 25; ch = 'T'; // Outdoor tree
            }
            f += feat.toString(16).padStart(2, '0');
            g += ch;
        }
        rows.push({ f, g });
    }
    return { width: w, height: h, rows };
}

async function run() {
    // 1. Sky dome + GTAO static contracts
    const d3dSrc = readRel('server/public/js/dungeon3d.js');
    const v2pSrc = readRel('server/public/js/dungeon3d-v2-pipeline.js');
    const tacSrc = readRel('server/public/js/dungeon3d-tactical.js');
    assert(d3dSrc.includes('clipPos.xyww'), 'Sky dome vertex shader must use xyww far-plane projection');
    assert(d3dSrc.includes('LessEqualDepth'), 'Sky dome material must use LessEqualDepth');
    assert(v2pSrc.includes('starGroup'), 'GTAO pass must hide starGroup to avoid depth crease');
    assert(tacSrc.includes('_propTrimTexCache'), 'initDungeonSetDressing must deduplicate prop trim-sheet textures');

    // 2. PolyHaven 4 new KTX2 asset sets on disk
    for (const setId of ['roof_slates_02', 'clay_roof_tiles_02', 'weathered_brown_planks', 'stone_tiles_02']) {
        for (const mapKind of ['diff', 'nor_gl', 'arm']) {
            const p = path.join(ROOT, 'server/public/assets/polyhaven/textures', setId, `${mapKind}.ktx2`);
            assert(fs.existsSync(p) && fs.statSync(p).size > 256, `Missing encoded KTX2 asset: ${p}`);
        }
    }

    // 3. Dungeon3DOutdoor terrain flatness in town, wilderness relief bounds, unused splat guard & vista facing
    const THREE = createMockThree();
    const compatCtx = { window: {}, globalThis: null, module: { exports: {} }, THREE };
    compatCtx.window = compatCtx; compatCtx.globalThis = compatCtx;
    vm.runInNewContext(readRel('server/public/js/dungeon3d-three-compat.js'), compatCtx);

    const outCtx = {
        window: { THREE, Dungeon3DCompat: compatCtx.Dungeon3DCompat },
        self: null, globalThis: null, module: { exports: {} },
        THREE, Math, console, Uint8Array, Float32Array, Set
    };
    outCtx.self = outCtx.window; outCtx.globalThis = outCtx.window;
    vm.runInNewContext(readRel('server/public/js/dungeon3d-outdoor.js'), outCtx);
    const Outdoor = outCtx.window.Dungeon3DOutdoor;

    const w = 24, h = 18;
    const townMap = makeSyntheticTownMap(w, h, false);
    const d3dTown = {
        scene: new THREE.Scene(),
        realm: 'angband',
        cellSize: 2.0,
        lastFrame: { is_town: true },
        floorTex: new THREE.Texture(),
        floorNormal: new THREE.Texture(),
        _neutralRoughnessTex: new THREE.Texture(),
        grassTex: new THREE.Texture(),
        dirtTex: new THREE.Texture()
    };
    assert.strictEqual(Outdoor.updateOutdoorMap(d3dTown, townMap, w, h, true, {}), true);
    assert.strictEqual(d3dTown._outdoorLayerFlags.grass, false, 'Pure stone town must report zero grass splat tiles');
    assert.strictEqual(d3dTown._outdoorLayerFlags.dirt, false, 'Pure stone town must report zero dirt splat tiles');
    assert.strictEqual(d3dTown._outdoorTerrainMat.userData.outdoorUniforms.uTex1Diff.value, d3dTown.floorTex, 'Unused grass splat texture must not be bound in cobble town');
    assert(Math.abs(Outdoor.sampleReliefY(d3dTown, 10 * 2.0, 12 * 2.0)) < 1e-6, 'Town street/stair reliefY must be locked at 0.000m');

    const wildMap = makeSyntheticTownMap(w, h, true);
    const d3dWild = {
        scene: new THREE.Scene(),
        realm: 'frogcomposband',
        cellSize: 2.0,
        lastFrame: { is_town: false },
        floorTex: new THREE.Texture(),
        grassTex: new THREE.Texture()
    };
    assert.strictEqual(Outdoor.updateOutdoorMap(d3dWild, wildMap, w, h, true, {}), true);
    assert.strictEqual(d3dWild._outdoorLayerFlags.grass, true);
    assert(!d3dTown._outdoorGroundTexCache, 'Pure stone town must allocate ZERO lazy outdoor ground texture sets');

    // Same-dimension outdoor transition must NOT collide on _outdoorSig and fallback mountain material must track _ownedMat
    const sigBefore = d3dWild._outdoorSig;
    const altWildMap = { rows: wildMap.rows.map((r) => ({ g: r.g, f: r.f })) };
    const putAltFeat = (m, tx, ty, featHex) => {
        m.rows[ty].f = m.rows[ty].f.slice(0, tx * 2) + featHex + m.rows[ty].f.slice(tx * 2 + 2);
    };
    putAltFeat(altWildMap, 6, 8, '1c');
    Outdoor.updateOutdoorMap(d3dWild, altWildMap, w, h, true, {});
    assert.notStrictEqual(d3dWild._outdoorSig, sigBefore, 'Same-dimension outdoor transition with changed features must produce distinct _outdoorSig');
    const mtnNode = d3dWild._outdoorGroup && d3dWild._outdoorGroup.getObjectByName && d3dWild._outdoorGroup.getObjectByName('OutdoorMacroMountains');
    if (mtnNode) assert.ok(mtnNode.userData && mtnNode.userData._ownedMat, 'Fallback OutdoorMacroMountains material must set _ownedMat for disposal');

    // Curb contract: road tiles bordered only by grass/trees must NEVER trigger urban stone curb; water-adjacent roads still do
    const curbMap = { rows: wildMap.rows.map((r) => ({ g: r.g, f: r.f })) };
    const putFeat = (m, tx, ty, featHex) => {
        m.rows[ty].f = m.rows[ty].f.slice(0, tx * 2) + featHex + m.rows[ty].f.slice(tx * 2 + 2);
    };
    putFeat(curbMap, 2, 11, '01'); // road tile (1) surrounded by grass (26)
    d3dWild._hasTrueTown = true;
    assert.strictEqual(Outdoor.hasOutdoorUrbanWater(d3dWild, curbMap, w, h, 2, 11), false, 'Road tile bordering grass must return false from hasOutdoorUrbanWater');
    putFeat(curbMap, 3, 11, '1c'); // shallow water (28) next to road at (2, 11)
    assert.strictEqual(Outdoor.hasOutdoorUrbanWater(d3dWild, curbMap, w, h, 2, 11), true, 'Road tile bordering water must still keep embankment curb');

    const outdoorSrc = readRel('server/public/js/dungeon3d-outdoor.js');
    assert(outdoorSrc.includes('yasdOFbm2') && outdoorSrc.includes('seamWarp') && outdoorSrc.includes('yRotUv'), 'Dungeon3DOutdoor must include FBM domain-warp and rotated dual-scale anti-tiling shader');

    for (let ty = 1; ty < h - 1; ty++) {
        for (let tx = 1; tx < w - 1; tx++) {
            const ry = Outdoor.sampleReliefY(d3dWild, tx * 2.0, ty * 2.0);
            assert(ry >= -0.105 && ry <= 0.285, `Wilderness reliefY (${ry}) out of [-0.10, +0.28] at (${tx},${ty})`);
        }
    }
    const vistaDir = Outdoor.pickInitialVistaFacing(d3dWild, wildMap, 10, 11, w, h, true);
    assert(vistaDir >= 0 && vistaDir <= 3, 'pickInitialVistaFacing must return valid cardinal direction');

    // 4. Dungeon3DTown parcelization, gable non-mutation, Meshy kit & non-box smoke
    const townCtx = {
        window: { THREE, Dungeon3DCompat: compatCtx.Dungeon3DCompat, Dungeon3DOutdoor: Outdoor },
        self: null, globalThis: null, module: { exports: {} },
        THREE, Math, Map, Set, console
    };
    townCtx.self = townCtx.window; townCtx.globalThis = townCtx.window;
    vm.runInNewContext(readRel('server/public/js/dungeon3d-town.js'), townCtx);
    const Town = townCtx.window.Dungeon3DTown;
    const rawClusters = Town.computeTownClusters(townMap, w, h);
    assert(rawClusters.some((c) => c.spanX === 11), 'computeTownClusters must remain un-mutated before render parcelization');
    assert.strictEqual(Town.resolveTownKitFamily('angband'), 'angband');
    assert.strictEqual(Town.resolveTownKitFamily('ryod'), 'angband');
    assert.strictEqual(Town.resolveTownKitFamily('nethack'), 'angband');
    assert.strictEqual(Town.resolveTownKitFamily('dcss'), 'angband');
    assert.strictEqual(Town.resolveTownKitFamily('rogue'), 'angband');
    assert.strictEqual(Town.resolveTownKitFamily('silq'), 'angband');
    assert.strictEqual(Town.resolveTownKitFamily('frogcomposband'), 'frontier');
    assert.strictEqual(Town.resolveTownKitFamily('brogue'), 'frontier');
    assert.strictEqual(Town.resolveTownKitFamily('hengband'), null);
    assert.strictEqual(Town.buildTownArchitecture(d3dTown, townMap, w, h, 0, 'angband'), true);
    const townSrc = readRel('server/public/js/dungeon3d-town.js');
    assert(townSrc.includes('occupiedWallFaces'), 'Dungeon3DTown must deconflict window & lantern wall faces');
    assert(townSrc.includes('gatehouseTransforms'), 'Dungeon3DTown must emit Descent Gatehouse Arch over stairs');
    assert(townSrc.includes('parcelSeamStart'), 'Dungeon3DTown must subdivide elongated blocks into architectural parcels');
    assert(townSrc.includes('town_angband_atlas') && townSrc.includes('town_frontier_atlas'), 'Dungeon3DTown must wire single-atlas Meshy kits for Angband & Frontier');
    assert(townSrc.includes('TownMeshyArchBatch') && typeof Town.disposeTownKitState === 'function', 'Dungeon3DTown must export disposeTownKitState and build TownMeshyArchBatch');
    assert(townSrc.includes('IcosahedronGeometry'), 'Dungeon3DTown must use smooth IcosahedronGeometry chimney smoke instead of BoxGeometry cubes');
    assert(!townSrc.includes('THREE.CylinderGeometry'), 'Dungeon3DTown must preserve zero CylinderGeometry usage');

    // 5. Dungeon3DOutdoorProps zero-phantom spatial honesty & KTX2 resolution
    const propLoadedUrls = [];
    const propManifest = JSON.parse(readRel('server/public/assets/ktx2-glb-manifest.json'));
    const propCtx = {
        window: { THREE, Dungeon3DCompat: Object.assign({}, compatCtx.Dungeon3DCompat, { isV2: () => true }), Dungeon3DOutdoor: Outdoor },
        self: null, globalThis: null, module: { exports: {} },
        THREE, Math, Map, Set, Promise, console
    };
    propCtx.self = propCtx.window; propCtx.globalThis = propCtx.window;
    vm.runInNewContext(readRel('server/public/js/dungeon3d-outdoor-props.js'), propCtx);
    const OutdoorProps = propCtx.window.Dungeon3DOutdoorProps;

    assert.strictEqual(OutdoorProps.update(d3dTown, townMap, w, h, true, 0, 10, 12, 576), false, 'Feature-free cobble town must never load outdoor props');
    const propMap = { rows: wildMap.rows.map((r) => ({ g: r.g, f: r.f })) };
    putFeat(propMap, 4, 4, '2a'); // feat 42 bush
    putFeat(propMap, 6, 4, '19'); // feat 25 tree
    putFeat(propMap, 8, 4, '10'); // feat 16 rubble
    putFeat(propMap, 5, 5, '1a'); // feat 26 open grass (walkable -> must remain empty!)
    putFeat(propMap, 6, 5, '1b'); // feat 27 dirt (walkable -> must remain empty!)
    const mockD3dProps = {
        scene: new THREE.Scene(),
        realm: 'frogcomposband',
        cellSize: 2.0,
        bushMesh: { visible: true },
        _ktx2Loader: {},
        _ktx2GlbManifest: propManifest,
        _getGltfLoader: () => ({
            load(url, onLoad) {
                propLoadedUrls.push(url);
                const g = new THREE.BoxGeometry(0.4, 0.8, 0.4);
                g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array([0, 0, 0, 0.2, 0.4, 0.2, -0.2, 0.8, 0]), 3));
                g.computeBoundingBox = () => {};
                const m = { map: new THREE.Texture(), roughness: 0.8 };
                const scene = new THREE.Group();
                const mesh = new THREE.Mesh(g, m);
                mesh.isMesh = true;
                mesh.matrixWorld = new THREE.Matrix4();
                scene.updateMatrixWorld = () => {};
                scene.add(mesh);
                onLoad({ scene });
            }
        })
    };
    OutdoorProps.update(mockD3dProps, propMap, w, h, true, 0, 6, 6, 576);
    await new Promise((r) => setTimeout(r, 20));
    assert.strictEqual(propLoadedUrls.length, OutdoorProps.SPEC_LIST.length, 'OutdoorProps must load all 6 photogrammetry specs lazily when features exist');
    assert(propLoadedUrls.every((u) => u.endsWith('.ktx2.glb')), 'OutdoorProps must resolve V2 loads via ktx2-glb-manifest.json');
    assert.strictEqual(OutdoorProps.update(mockD3dProps, propMap, w, h, true, 0, 6, 6, 576), true);
    assert.strictEqual(mockD3dProps.bushMesh.visible, false, 'OutdoorProps must hide procedural bushMesh once photogrammetry bushes activate');
    // Verify spatial honesty: no prop matrix sits inside walkable grass (5,5), dirt (6,5), or road tiles
    const checkPosSafe = (wx, wz) => {
        const tx = Math.round(wx / 2.0), ty = Math.round(wz / 2.0);
        const f = parseInt(propMap.rows[ty].f.substr(tx * 2, 2), 16);
        assert(f === 42 || f === 25 || f === 16, `Phantom prop detected at (${tx},${ty}) feat=${f}`);
    };
    const origSetMat = THREE.InstancedMesh.prototype.setMatrixAt;
    THREE.InstancedMesh.prototype.setMatrixAt = function (i, m) {
        origSetMat.call(this, i, m);
        if (this.name && this.name.startsWith('OutdoorProp_')) checkPosSafe(mockD3dProps.dummy.position.x, mockD3dProps.dummy.position.z);
    };
    mockD3dProps.dummy = new THREE.Object3D();
    mockD3dProps._outdoorPropsSig = '';
    OutdoorProps.update(mockD3dProps, propMap, w, h, true, 0, 6, 6, 576);
    THREE.InstancedMesh.prototype.setMatrixAt = origSetMat;

    // 5. Dungeon3DFoliage lazy zero-alloc in town + >= 2.30m clearance & reduced motion freeze
    const fakeDoc = {
        createElement: () => ({
            width: 0, height: 0,
            getContext: () => ({
                clearRect() {}, save() {}, restore() {}, translate() {}, rotate() {},
                beginPath() {}, ellipse() {}, fill() {}, moveTo() {}, quadraticCurveTo() {}, closePath() {},
                createLinearGradient: () => ({ addColorStop() {} })
            })
        })
    };
    const folCtx = {
        window: { THREE, Dungeon3DCompat: compatCtx.Dungeon3DCompat, Dungeon3DOutdoor: Outdoor, matchMedia: () => ({ matches: true }) },
        self: null, globalThis: null, module: { exports: {} },
        document: fakeDoc, THREE, Math, console
    };
    folCtx.self = folCtx.window; folCtx.globalThis = folCtx.window;
    vm.runInNewContext(readRel('server/public/js/dungeon3d-foliage.js'), folCtx);
    const Foliage = folCtx.window.Dungeon3DFoliage;
    assert(Foliage.MIN_CANOPY_CLEARANCE_M >= 2.30, 'Tree canopy skirt clearance must stay >= 2.30m');

    assert.strictEqual(Foliage.updateOutdoorFoliage(d3dTown, townMap, w, h, true, {}, 10, 12, 2500), false, 'Pure stone town must return false');
    assert(!d3dTown._foliageAtlasTex && !d3dTown._foliageGroup, 'Tree-less/grass-less town must allocate ZERO foliage textures or meshes');

    assert.strictEqual(Foliage.updateOutdoorFoliage(d3dWild, wildMap, w, h, true, {}, 10, 12, 2500), true, 'Wilderness map with trees must activate Dungeon3DFoliage');
    assert(d3dWild._foliageAtlasTex && d3dWild._foliageGroup, 'Wilderness foliage must build atlas & group');
    Foliage.updateWind(d3dWild, 42.5);
    assert.strictEqual(d3dWild._foliageMats.uTime.value, 0.0, 'prefers-reduced-motion: reduce must freeze foliage wind time at 0');

    // 6. Outdoor -> Indoor teardown, shader uniform reset & Town re-entry regression guards
    const transMap = makeSyntheticTownMap(w, h, true);
    putFeat(transMap, 4, 8, '1c'); // shallow water so _outdoorHasWater === true
    const makeOutdoorUniMat = () => {
        const m = new THREE.MeshStandardMaterial({});
        m.userData.ws81Uniforms = {
            uOutdoorTex: { value: null },
            uOutdoorMapInvSpan: { value: new THREE.Vector2(1 / 128, 1 / 128) },
            uOutdoorActive: { value: 1.0 }
        };
        return m;
    };
    const matFloor = makeOutdoorUniMat();
    const matWall = makeOutdoorUniMat();
    const matWater = new THREE.MeshStandardMaterial({});
    matWater.userData.outdoorUniforms = { uOutdoorActive: { value: 1.0 } };
    const matDeepWater = new THREE.MeshStandardMaterial({});
    matDeepWater.userData.outdoorUniforms = { uOutdoorActive: { value: 1.0 } };
    const d3dTrans = {
        scene: new THREE.Scene(),
        realm: 'nethack',
        cellSize: 2.0,
        _isOutdoorsMode: true,
        lastFrame: { is_town: false },
        floorTex: new THREE.Texture(),
        grassTex: new THREE.Texture(),
        _ws81PbrMaterials: [matFloor, matWall],
        waterMaterial: matWater,
        deepWaterMaterial: matDeepWater,
        waterMesh: new THREE.InstancedMesh(new THREE.BufferGeometry(), matWater, 3),
        deepWaterMesh: new THREE.InstancedMesh(new THREE.BufferGeometry(), matDeepWater, 3),
        swampMesh: new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({}), 3)
    };
    assert.strictEqual(Outdoor.updateOutdoorMap(d3dTrans, transMap, w, h, true, {}), true);
    assert.strictEqual(d3dTrans._outdoorGroup.visible, true);
    assert.strictEqual(d3dTrans._outdoorActive, true);
    assert.strictEqual(d3dTrans._outdoorHasWater, true);
    assert.strictEqual(d3dTrans.waterMesh.visible, false, 'Legacy waterMesh must be hidden when outdoor water is active');
    assert.strictEqual(matFloor.userData.ws81Uniforms.uOutdoorActive.value, 1.0);

    // Transition indoors (e.g. Menu Diorama -> NetHack Dlvl 1 or Town -> Dungeon)
    d3dTrans._isOutdoorsMode = false;
    assert.strictEqual(Outdoor.updateOutdoorMap(d3dTrans, transMap, w, h, false, {}), false);
    assert.strictEqual(d3dTrans._outdoorGroup.visible, false, 'OutdoorWorldGroup MUST be hidden indoors');
    assert.strictEqual(d3dTrans._outdoorActive, false, '_outdoorActive MUST reset to false indoors');
    assert.strictEqual(d3dTrans._outdoorHasWater, false, '_outdoorHasWater MUST reset to false indoors');
    assert.strictEqual(d3dTrans.waterMesh.visible, true, 'Indoor waterMesh must re-enable after outdoor->indoor transition');
    assert.strictEqual(d3dTrans.deepWaterMesh.visible, true, 'Indoor deepWaterMesh must re-enable after outdoor->indoor transition');
    assert.strictEqual(d3dTrans.swampMesh.visible, true, 'Indoor swampMesh must re-enable after outdoor->indoor transition');
    assert.strictEqual(matFloor.userData.ws81Uniforms.uOutdoorActive.value, 0.0, 'floorMaterial uOutdoorActive must reset to 0 indoors');
    assert.strictEqual(matWall.userData.ws81Uniforms.uOutdoorActive.value, 0.0, 'wallMaterial uOutdoorActive must reset to 0 indoors');
    assert.strictEqual(matWater.userData.outdoorUniforms.uOutdoorActive.value, 0.0, 'waterMaterial uOutdoorActive must reset to 0 indoors');
    assert.strictEqual(matDeepWater.userData.outdoorUniforms.uOutdoorActive.value, 0.0, 'deepWaterMaterial uOutdoorActive must reset to 0 indoors');

    // Re-entering same outdoor town hits _outdoorSig cache & preserves _outdoorLayerFlags
    d3dTrans._isOutdoorsMode = true;
    assert.strictEqual(Outdoor.updateOutdoorMap(d3dTrans, transMap, w, h, true, {}), true);
    assert.strictEqual(d3dTrans._outdoorGroup.visible, true);
    assert.strictEqual(d3dTrans._outdoorActive, true);
    assert(d3dTrans._outdoorLayerFlags && d3dTrans._outdoorLayerFlags.grass === true, 'Re-entering Town must preserve _outdoorLayerFlags');
    assert.strictEqual(matFloor.userData.ws81Uniforms.uOutdoorActive.value, 1.0);

    // clearOutdoorGroup removes group and resets flags + uniforms
    d3dTrans._isOutdoorsMode = false;
    Outdoor.clearOutdoorGroup(d3dTrans);
    assert.strictEqual(d3dTrans._outdoorGroup, null);
    assert.strictEqual(d3dTrans._outdoorActive, false);
    assert.strictEqual(d3dTrans._outdoorHasWater, false);
    assert.strictEqual(d3dTrans._outdoorLayerFlags, null);
    assert.strictEqual(matFloor.userData.ws81Uniforms.uOutdoorActive.value, 0.0);

    // Source-level regression guards on dungeon3d.js
    assert(!/outdoors\s*&&\s*outMod\s*&&\s*outMod\.updateOutdoorMap/.test(d3dSrc), 'dungeon3d.js must NOT short-circuit updateOutdoorMap behind outdoors &&');
    const idxOutMode = d3dSrc.indexOf('this._isOutdoorsMode = Boolean(outdoors);');
    const idxApplyEnv = d3dSrc.indexOf('this.applyEnvironmentTextures(outdoors, biome, this.realm, depth, levelSeed);');
    assert(idxOutMode > 0 && idxApplyEnv > idxOutMode, '_isOutdoorsMode must be updated BEFORE applyEnvironmentTextures');
    assert(d3dSrc.includes('Dungeon3DOutdoor.clearOutdoorGroup(this)'), 'resetSessionState must clear OutdoorWorldGroup');
    assert(d3dSrc.includes('this.floorMesh.visible = !(outdoors && outdoorActive) && (floorCount > 0)'), 'dungeon3d.js must explicitly update floorMesh.visible');

    // 7. FoW indoor -> outdoor uniform sync (uFowEnabled transitions 1.0 -> 0.0 immediately when active=false)
    const fowThree = Object.assign({}, THREE, { RedFormat: 1028, UnsignedByteType: 1009, NearestFilter: 1003 });
    const fowCtx = {
        window: { THREE: fowThree },
        self: null, globalThis: null, module: { exports: {} },
        THREE: fowThree, Uint8Array, Math, console
    };
    fowCtx.self = fowCtx.window; fowCtx.globalThis = fowCtx.window;
    vm.runInNewContext(readRel('server/public/js/dungeon3d-fow-tex.js'), fowCtx);
    const FowTex = fowCtx.window.Dungeon3DFowTex;
    const fowMat = new THREE.MeshStandardMaterial({});
    const fowD3d = { cellSize: 2.0, _ws81PbrMaterials: [fowMat] };
    fowMat.userData.ws81Uniforms = FowTex.createUniforms(fowD3d);
    const smoothVis = new Float32Array(12);
    smoothVis.fill(1.0);
    FowTex.syncFromSmooth(fowD3d, smoothVis, 4, 3, true);
    assert.strictEqual(fowMat.userData.ws81Uniforms.uFowEnabled.value, 1.0, 'uFowEnabled must be 1.0 indoors');
    FowTex.syncFromSmooth(fowD3d, smoothVis, 4, 3, false);
    assert.strictEqual(fowMat.userData.ws81Uniforms.uFowEnabled.value, 0.0, 'uFowEnabled must drop to 0.0 immediately when switching outdoors');

    console.log('[OutdoorFidelity] PASS (sky dome, outdoor terrain, PolyHaven 4 KTX2 sets, town parcelizer & gatehouse, foliage clearance & reduced-motion freeze, outdoor->indoor teardown)');
}

run().catch((err) => { console.error(err); process.exit(1); });
