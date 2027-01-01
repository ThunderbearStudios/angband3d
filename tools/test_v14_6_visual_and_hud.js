#!/usr/bin/env node
/**
 * tools/test_v14_6_visual_and_hud.js
 *
 * Behavioral regression suite for v14.6 Visual Polish, FoW/Lighting/Rim,
 * WallSconceGlowHalos, Floating Text Scatter/Crit Punch, ThreatRoster Docking,
 * Mobile Banner CSS, and Sanctum Paperdoll Camera Presets + Audio Config.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'server', 'public');

let totalTests = 0;
let passedTests = 0;

function readPublic(relPath) {
    return fs.readFileSync(path.join(PUBLIC_DIR, relPath), 'utf8');
}

function runNamedTest(fn) {
    totalTests++;
    const name = fn.name || 'anonymous_test';
    try {
        fn();
        passedTests++;
        console.log(`  PASS: ${name}`);
    } catch (err) {
        console.error(`  FAIL: ${name}\n    ${err && err.stack ? err.stack : err}`);
        throw err;
    }
}

async function asyncRunNamedTest(fn) {
    totalTests++;
    const name = fn.name || 'anonymous_test';
    try {
        await fn();
        passedTests++;
        console.log(`  PASS: ${name}`);
    } catch (err) {
        console.error(`  FAIL: ${name}\n    ${err && err.stack ? err.stack : err}`);
        throw err;
    }
}

function loadModuleInVm(relPath, extraGlobals = {}) {
    const mod = { exports: {} };
    const ctxObj = Object.assign({
        module: mod,
        exports: mod.exports,
        console,
        Math, Number, String, Boolean, Array, Object, Map, Set, WeakMap, WeakSet,
        Float32Array, Uint8Array, Uint16Array, Uint32Array, Int32Array,
        Promise, Error, RegExp, parseInt, parseFloat, isNaN,
        setTimeout, clearTimeout, setInterval, clearInterval
    }, extraGlobals);
    ctxObj.window = extraGlobals.window || ctxObj;
    ctxObj.self = ctxObj;
    ctxObj.globalThis = ctxObj;
    const ctx = vm.createContext(ctxObj);
    vm.runInContext(readPublic(relPath), ctx, { filename: relPath });
    return { exports: mod.exports, ctx };
}

function createMockThree() {
    class Vector2 {
        constructor(x = 0, y = 0) { this.x = x; this.y = y; }
        set(x, y) { this.x = x; this.y = y; return this; }
    }
    class Vector3 {
        constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
        set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
        copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
        clone() { return new Vector3(this.x, this.y, this.z); }
        multiplyScalar(s) { this.x *= s; this.y *= s; this.z *= s; return this; }
    }
    class Vector4 {
        constructor(x = 0, y = 0, z = 0, w = 0) { this.x = x; this.y = y; this.z = z; this.w = w; }
        set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
    }
    class Color {
        constructor(v = 0) { this.v = v; }
        setStyle(s) { this.style = s; return this; }
        setHex(h) { this.v = h; return this; }
        setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; return this; }
    }
    class Matrix4 {
        constructor() { this.elements = new Float32Array(16); }
        makeTranslation(x, y, z) { this.tx = x; this.ty = y; this.tz = z; return this; }
    }
    class Object3D {
        constructor() {
            this.children = [];
            this.position = new Vector3(0, 0, 0);
            this.rotation = new Vector3(0, 0, 0);
            this.scale = new Vector3(1, 1, 1);
            this.visible = true;
            this.name = '';
        }
        add(...xs) { this.children.push(...xs); }
        remove(x) { this.children = this.children.filter((c) => c !== x); }
        traverse(fn) {
            fn(this);
            for (const c of this.children) {
                if (c && typeof c.traverse === 'function') c.traverse(fn);
            }
        }
        updateMatrixWorld() {}
        clone() {
            const c = new Object3D();
            c.name = this.name;
            c.isMesh = this.isMesh;
            return c;
        }
    }
    class Scene extends Object3D {}
    class Group extends Object3D {}
    class Box3 {
        constructor() {
            this.min = new Vector3(-0.3, 0, -0.3);
            this.max = new Vector3(0.3, 1.7, 0.3);
        }
        setFromObject() { return this; }
        getSize(out) { return out.set(0.6, 1.7, 0.6); }
        getCenter(out) { return out.set(0, 0.85, 0); }
    }
    class PerspectiveCamera extends Object3D {
        constructor(fov = 34, aspect = 1, near = 0.1, far = 25) {
            super();
            this.fov = fov;
            this.aspect = aspect;
            this.near = near;
            this.far = far;
            this.lastLookAt = null;
        }
        lookAt(x, y, z) { this.lastLookAt = new Vector3(x, y, z); }
        updateProjectionMatrix() {}
    }
    class Light extends Object3D {
        constructor(...args) { super(); this.args = args; this.intensity = 1; }
    }
    class Geometry {
        constructor() { this.disposed = false; }
        rotateX() { return this; }
        translate() { return this; }
        dispose() { this.disposed = true; }
    }
    class Material {
        constructor(opts = {}) { Object.assign(this, opts); this.userData = {}; this._listeners = new Map(); }
        addEventListener(type, fn) {
            if (!this._listeners.has(type)) this._listeners.set(type, []);
            this._listeners.get(type).push(fn);
        }
        removeEventListener(type, fn) {
            const arr = this._listeners.get(type);
            if (!arr) return;
            const idx = arr.indexOf(fn);
            if (idx >= 0) arr.splice(idx, 1);
        }
        dispatchEvent(ev) {
            const e = ev || { type: '' };
            const arr = this._listeners.get(e.type) || [];
            for (const fn of [...arr]) fn.call(this, e);
        }
        dispose() {
            this.disposed = true;
            this.dispatchEvent({ type: 'dispose', target: this });
        }
    }
    class DataTexture {
        constructor(data, width, height, format, type) {
            this.image = { data, width, height };
            this.data = data;
            this.width = width;
            this.height = height;
            this.format = format;
            this.type = type;
            this.needsUpdate = false;
        }
        dispose() { this.disposed = true; }
    }
    class CanvasTexture {
        constructor(canvas) { this.canvas = canvas; this.needsUpdate = false; }
        dispose() { this.disposed = true; }
    }
    class InstancedMesh extends Object3D {
        constructor(geo, mat, count) {
            super();
            this.geometry = geo;
            this.material = mat;
            this.count = count;
            this.matrices = [];
            this.instanceMatrix = { setUsage() {}, needsUpdate: false };
        }
        setMatrixAt(idx, mat) { this.matrices[idx] = { tx: mat.tx, ty: mat.ty, tz: mat.tz }; }
    }
    class Sprite extends Object3D {
        constructor(mat) { super(); this.material = mat; }
    }
    class Mesh extends Object3D {
        constructor(geo, mat) { super(); this.geometry = geo; this.material = mat; }
    }

    return {
        Vector2,
        Vector3,
        Vector4,
        Color,
        Matrix4,
        Object3D,
        Scene,
        Group,
        PerspectiveCamera,
        HemisphereLight: Light,
        DirectionalLight: Light,
        PointLight: Light,
        Box3,
        PlaneGeometry: Geometry,
        CylinderGeometry: Geometry,
        TorusGeometry: Geometry,
        SphereGeometry: Geometry,
        OctahedronGeometry: Geometry,
        ConeGeometry: Geometry,
        RingGeometry: Geometry,
        LatheGeometry: Geometry,
        ShaderMaterial: Material,
        MeshStandardMaterial: Material,
        MeshBasicMaterial: Material,
        SpriteMaterial: Material,
        DataTexture,
        CanvasTexture,
        InstancedMesh,
        Sprite,
        Mesh,
        RedFormat: 1023,
        UnsignedByteType: 1009,
        HalfFloatType: 1016,
        LinearFilter: 1006,
        NearestFilter: 1003,
        ClampToEdgeWrapping: 1001,
        AdditiveBlending: 2,
        NormalBlending: 1,
        DynamicDrawUsage: 35048,
        DoubleSide: 2
    };
}

function createMockElement(tagName = 'div', id = '') {
    const attrs = new Map();
    const classes = new Set();
    const listeners = new Map();
    const style = {
        setProperty(k, v) { this[k] = String(v); },
        removeProperty(k) { delete this[k]; }
    };
    const children = [];
    const dataset = {};
    let _textContent = '';
    let _value = '';
    if (id) attrs.set('id', id);

    const el = {
        tagName: String(tagName).toUpperCase(),
        get id() { return attrs.get('id') || ''; },
        set id(v) { attrs.set('id', String(v)); },
        style,
        dataset,
        children,
        parent: null,
        parentNode: null,
        isConnected: true,
        disabled: false,
        hidden: false,
        title: '',
        _rect: { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 },
        getBoundingClientRect() { return { ...this._rect }; },
        get firstChild() { return children[0] || null; },
        get value() { return _value; },
        set value(v) { _value = String(v == null ? '' : v); },
        get textContent() {
            if (children.length === 0) return _textContent;
            return _textContent + children.map((c) => c.textContent || '').join('');
        },
        set textContent(v) {
            children.length = 0;
            _textContent = String(v == null ? '' : v);
        },
        get className() { return Array.from(classes).join(' '); },
        set className(v) {
            classes.clear();
            String(v || '').split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
        },
        classList: {
            add(...cs) { cs.forEach((c) => c && classes.add(c)); },
            remove(...cs) { cs.forEach((c) => classes.delete(c)); },
            contains(c) { return classes.has(c); }
        },
        setAttribute(k, v) {
            const val = String(v);
            attrs.set(k, val);
            if (k === 'class') el.className = val;
        },
        getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
        appendChild(child) {
            if (child && child.parentNode && typeof child.parentNode.removeChild === 'function') {
                child.parentNode.removeChild(child);
            }
            children.push(child);
            if (child) { child.parentNode = el; child.parent = el; }
            return child;
        },
        append(...nodes) {
            for (const n of nodes) {
                if (n && typeof n === 'object') el.appendChild(n);
            }
        },
        removeChild(child) {
            const idx = children.indexOf(child);
            if (idx >= 0) children.splice(idx, 1);
            if (child) { child.parentNode = null; child.parent = null; }
            return child;
        },
        remove() {
            if (el.parentNode && typeof el.parentNode.removeChild === 'function') {
                el.parentNode.removeChild(el);
            }
        },
        addEventListener(type, fn) {
            if (!listeners.has(type)) listeners.set(type, []);
            listeners.get(type).push(fn);
        },
        dispatchEvent(ev) {
            const list = listeners.get(ev && ev.type) || [];
            for (const fn of list) fn(ev);
        },
        contains(node) {
            if (node === el) return true;
            return children.some((c) => c && typeof c.contains === 'function' && c.contains(node));
        },
        querySelector(sel) {
            const idSel = sel.startsWith('#') ? sel.slice(1) : null;
            const clsSel = sel.startsWith('.') ? sel.slice(1) : null;
            const tagSel = (!idSel && !clsSel) ? sel.toUpperCase() : null;
            for (const c of children) {
                if ((idSel && c.id === idSel) || (clsSel && c.classList.contains(clsSel)) || (tagSel && c.tagName === tagSel)) {
                    return c;
                }
                const nested = c && typeof c.querySelector === 'function' ? c.querySelector(sel) : null;
                if (nested) return nested;
            }
            return null;
        },
        focus() {},
        blur() {}
    };
    return el;
}

function createMockCanvas() {
    const el = createMockElement('canvas');
    el.width = 384;
    el.height = 96;
    el.getContext = () => ({
        font: '',
        textAlign: '',
        textBaseline: '',
        strokeStyle: '',
        fillStyle: '',
        lineWidth: 1,
        strokeText() {},
        fillText() {},
        fillRect() {},
        strokeRect() {},
        createRadialGradient() { return { addColorStop() {} }; }
    });
    return el;
}

function rectsOverlap(a, b) {
    return !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
}

function glslSmoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
}

function loadDungeon3dClass(MockThree) {
    const d3dSrc = readPublic('js/dungeon3d.js');
    const docStub = {
        createElement: (tag) => String(tag).toLowerCase() === 'canvas' ? createMockCanvas() : createMockElement(tag),
        getElementById: () => null
    };
    const ctx = vm.createContext({
        window: null,
        self: null,
        globalThis: null,
        document: docStub,
        THREE: MockThree,
        console,
        Math,
        Number,
        String,
        Boolean,
        Array,
        Object,
        Map,
        Set,
        Float32Array,
        Uint8Array,
        Uint16Array,
        Uint32Array,
        Int32Array,
        Promise,
        performance: { now: () => 1000 },
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: () => {},
        fetch: () => Promise.resolve({ ok: false })
    });
    ctx.window = ctx;
    ctx.self = ctx;
    ctx.globalThis = ctx;
    vm.runInContext(d3dSrc, ctx, { filename: 'dungeon3d.js' });
    return { Dungeon3D: ctx.Dungeon3D, ctx };
}

function fow_wall_floor_and_monster_rim() {
    const MockThree = createMockThree();
    const prevThree = global.THREE;
    const prevDoc = global.document;
    const prevPerf = global.performance;
    try {
        global.THREE = MockThree;

        // 1. Dungeon3DFowTex.syncFromSmooth with real Uint8Array texture buffer
        const fowPath = require.resolve(path.join(PUBLIC_DIR, 'js', 'dungeon3d-fow-tex.js'));
        delete require.cache[fowPath];
        const Dungeon3DFowTex = require(fowPath);
        const d3dFow = { cellSize: 2.0, _ws81PbrMaterials: [] };
        const smoothVis = new Float32Array([0.15, 0.50, 1.0]);
        const okFow = Dungeon3DFowTex.syncFromSmooth(d3dFow, smoothVis, 3, 1, true);
        assert.strictEqual(okFow, true, 'Dungeon3DFowTex.syncFromSmooth must succeed');
        assert.ok(d3dFow._fowGpuData instanceof Uint8Array, 'Backing FoW buffer must be Uint8Array');
        assert.strictEqual(Math.round(0.15 * 255), 38, 'Sanity check rawB=38 for v=0.15');
        assert.ok(d3dFow._fowGpuData[0] >= 88, `Explored dim tile (v=0.15, rawB=38) must lift to >=88, got ${d3dFow._fowGpuData[0]}`);
        assert.strictEqual(d3dFow._fowGpuData[0], 88, 'v=0.15 (rawB=38) must lift cleanly to floor 88');
        assert.strictEqual(d3dFow._fowGpuData[1], 128, 'v=0.50 must quantize to 128');
        assert.strictEqual(d3dFow._fowGpuData[2], 255, 'Bright tile (v=1.0) must stay 255');

        const fowHeader = Dungeon3DFowTex.getFragHeaderGlsl();
        const fowColor = Dungeon3DFowTex.getColorApplyGlsl();
        assert.ok(/0\.24/.test(fowHeader), 'Wall FoW inset must be 0.24');
        assert.ok(/float\s+yasdSampleFowAt\s*\(/.test(fowHeader), 'getFragHeaderGlsl must define yasdSampleFowAt helper');
        assert.ok(/\bvisIn\b/.test(fowHeader) && /\bvisOut\b/.test(fowHeader),
            'getFragHeaderGlsl must sample dual-side corridor wall FoW (visIn, visOut)');
        assert.ok(/0\.42/.test(fowHeader) && /0\.82/.test(fowHeader),
            'getFragHeaderGlsl must sample outward floor offset 0.42 with 0.82 wall illumination factor');
        assert.ok(/max\s*\(\s*visIn\s*,\s*visOut\s*\*\s*0\.82\s*\)/.test(fowHeader),
            'Wall FoW must combine max(visIn, visOut * 0.82) for lit corridor walls');
        assert.ok(fowHeader.includes('#define YASD_HAS_FOW_RAW 1'), 'getFragHeaderGlsl must declare #define YASD_HAS_FOW_RAW');
        assert.ok(/yasdFowRaw\s*=\s*fVis\s*;/.test(fowColor), 'getColorApplyGlsl must assign yasdFowRaw = fVis');

        // 2. Dungeon3DLights.syncFromScene & applyDynamicLightsHook (with/without monsterRim)
        const lightsPath = require.resolve(path.join(PUBLIC_DIR, 'js', 'dungeon3d-lights.js'));
        delete require.cache[lightsPath];
        const Dungeon3DLights = require(lightsPath);

        const d3dLights = {
            cellSize: 2.0,
            realm: 'angband',
            camera: { position: { x: 4, y: 1.7, z: 4 } },
            _ws81PbrMaterials: [],
            _dynLightHookedMaterials: []
        };
        const syncedCount = Dungeon3DLights.syncFromScene(d3dLights, { x: 2, y: 2 }, [
            { lightX: 6, lightY: 1.96, lightZ: 4 }
        ], []);
        assert.strictEqual(syncedCount, 1, 'Expected 1 synced sconce');
        assert.strictEqual(d3dLights._dynLightArrayState.posArr[0].w, 1.0 / 54.0, 'Sconce posArr[0].w must equal 1.0 / 54.0');

        const baseLightsGlsl = Dungeon3DLights.getLightsAccumGlsl();
        assert.ok(baseLightsGlsl.includes('#ifdef YASD_HAS_FOW_RAW') && baseLightsGlsl.includes('yasdFowRaw'),
            'getLightsAccumGlsl must guard yasdFowRaw with #ifdef YASD_HAS_FOW_RAW');

        const templateVert = '#include <common>\nvoid main(){ #include <project_vertex>\n }';
        const templateFrag = '#include <common>\nvoid main(){ vec3 diffuseColorRgb; #include <lights_fragment_end>\n }';

        // Case A: monsterRim: false (default)
        const matNoRim = new MockThree.MeshStandardMaterial();
        assert.strictEqual(Dungeon3DLights.applyDynamicLightsHook(d3dLights, matNoRim, { monsterRim: false }), true);
        assert.strictEqual(matNoRim.customProgramCacheKey(), 'yasd_dl16_v1', 'Non-rim material must use cache key yasd_dl16_v1');
        const shaderNoRim = { uniforms: {}, vertexShader: templateVert, fragmentShader: templateFrag };
        matNoRim.onBeforeCompile(shaderNoRim, null);
        assert.ok(!shaderNoRim.fragmentShader.includes('YASD_HAS_FOW_RAW\n#define') && !/#define\s+YASD_HAS_FOW_RAW/.test(shaderNoRim.fragmentShader),
            'applyDynamicLightsHook must not define YASD_HAS_FOW_RAW itself');
        const unguardedFragNoRim = shaderNoRim.fragmentShader.replace(/#ifdef YASD_HAS_FOW_RAW[\s\S]*?#endif/g, '');
        assert.ok(!unguardedFragNoRim.includes('yasdFowRaw'),
            'Non-rim shader without YASD_HAS_FOW_RAW must not emit undeclared yasdFowRaw outside #ifdef guard');
        assert.ok(!shaderNoRim.fragmentShader.includes('yRimDist') && !shaderNoRim.fragmentShader.includes('yRimCol'),
            'monsterRim: false must NOT emit monster rim code');

        // Case B: monsterRim: true
        const matRim = new MockThree.MeshStandardMaterial();
        assert.strictEqual(Dungeon3DLights.applyDynamicLightsHook(d3dLights, matRim, { monsterRim: true }), true);
        assert.strictEqual(matRim.customProgramCacheKey(), 'yasd_dl16_v1_rim', 'Rim material must use distinct cache key yasd_dl16_v1_rim');
        const shaderRim = { uniforms: {}, vertexShader: templateVert, fragmentShader: templateFrag };
        matRim.onBeforeCompile(shaderRim, null);
        assert.ok(shaderRim.fragmentShader.includes('yRimDist') && shaderRim.fragmentShader.includes('26.0'),
            'monsterRim: true must emit distance-clamped Fresnel silhouette rim (26.0)');
        assert.ok(shaderRim.fragmentShader.includes('yRimF') && shaderRim.fragmentShader.includes('yRimCol'),
            'monsterRim: true must emit Fresnel power & rim tint accumulation');

        // 3. dungeon3d.js _countershadeOnBeforeCompile ('tb_countershade_v3')
        const { Dungeon3D } = loadDungeon3dClass(MockThree);
        const creatureMat = new MockThree.MeshStandardMaterial({ name: 'orc_skin' });
        const fakeD3dInstance = Object.create(Dungeon3D.prototype);
        fakeD3dInstance._enhanceCreatureStandardMaterial(creatureMat, {});
        assert.strictEqual(typeof creatureMat.customProgramCacheKey, 'function');
        assert.strictEqual(creatureMat.customProgramCacheKey(), 'tb_countershade_v3', 'Creature countershade must use cache key tb_countershade_v3');
        assert.strictEqual(typeof fakeD3dInstance._countershadeOnBeforeCompile, 'function', '_countershadeOnBeforeCompile must be created');
        const creatureShader = {
            fragmentShader: 'varying vec3 vViewPosition;\nvoid main(){ vec3 geometryNormal = vec3(0.0,1.0,0.0);\n#include <tonemapping_fragment>\n }'
        };
        fakeD3dInstance._countershadeOnBeforeCompile(creatureShader);
        assert.ok(creatureShader.fragmentShader.includes('26.0') && creatureShader.fragmentShader.includes('rimW'),
            '_countershadeOnBeforeCompile must emit distance-clamped Fresnel rim (26.0)');

        // 4. dungeon3d-atmosphere.js WallSconceGlowHalos opacity/scale when Bloom is off vs on
        const atmoPath = require.resolve(path.join(PUBLIC_DIR, 'js', 'dungeon3d-atmosphere.js'));
        delete require.cache[atmoPath];
        const Dungeon3DAtmosphere = require(atmoPath);

        const d3dBloomOn = { scene: new MockThree.Scene(), _postFx: { enabled: true, bloomPass: {} } };
        const d3dBloomOff = { scene: new MockThree.Scene(), _postFx: { enabled: false, bloomPass: null } };
        const haloOn = Dungeon3DAtmosphere.ensureSconceHaloMesh(d3dBloomOn);
        const haloOff = Dungeon3DAtmosphere.ensureSconceHaloMesh(d3dBloomOff);
        assert.ok(haloOn && haloOff, 'WallSconceGlowHalos must initialize for both Bloom states');
        assert.strictEqual(haloOff.mesh.name, 'WallSconceGlowHalos');
        assert.ok(haloOff.mat.uniforms.uOpacity.value > haloOn.mat.uniforms.uOpacity.value,
            `Bloom-off halo uOpacity (${haloOff.mat.uniforms.uOpacity.value}) must exceed Bloom-on (${haloOn.mat.uniforms.uOpacity.value})`);
        assert.ok(haloOff.mat.uniforms.uScale.value > haloOn.mat.uniforms.uScale.value,
            `Bloom-off halo uScale (${haloOff.mat.uniforms.uScale.value}) must exceed Bloom-on (${haloOn.mat.uniforms.uScale.value})`);

        // 5. dungeon3d-vfx.js spawnFloatingText scatter & crit scale-punch
        let fakeNowMs = 1000;
        global.performance = { now: () => fakeNowMs };
        global.document = {
            createElement: (tag) => String(tag).toLowerCase() === 'canvas' ? createMockCanvas() : createMockElement(tag)
        };
        const vfxPath = require.resolve(path.join(PUBLIC_DIR, 'js', 'dungeon3d-vfx.js'));
        delete require.cache[vfxPath];
        const Dungeon3DVfx = require(vfxPath);
        class MockD3dVfx {}
        Dungeon3DVfx.attach(MockD3dVfx);
        const vfxHost = new MockD3dVfx();
        vfxHost.scene = new MockThree.Scene();
        vfxHost.floatingTexts = [];
        const hitPos = new MockThree.Vector3(4, 1.4, 6);

        vfxHost.spawnFloatingText('12', hitPos, '#cccccc', 1.0);
        fakeNowMs += 40;
        vfxHost.spawnFloatingText('15', hitPos, '#cccccc', 1.0);
        fakeNowMs += 40;
        vfxHost.spawnFloatingText('42', hitPos, '#fde047', 1.0, { isCrit: true });

        assert.strictEqual(vfxHost.floatingTexts.length, 3, 'Expected 3 spawned floating texts');
        const xs = vfxHost.floatingTexts.map((ft) => ft.basePos.x);
        assert.notStrictEqual(xs[0], xs[1], 'Rapid stacked hits within 350ms must scatter horizontally');
        assert.strictEqual(new Set(xs).size, 3, `All 3 rapid hits must have distinct X coordinates, got [${xs.join(', ')}]`);
        assert.strictEqual(vfxHost.floatingTexts[0].isCrit, false, 'Normal 12 hit must not be marked crit');
        const critFt = vfxHost.floatingTexts[2];
        assert.strictEqual(critFt.isCrit, true, 'opts.isCrit must set crit state');
        assert.ok(critFt.punchDuration > 0, 'Crit floating text must set punchDuration > 0');
        assert.ok(critFt.sprite.scale.x > critFt.baseScaleX * 1.2,
            `Crit sprite initial X scale (${critFt.sprite.scale.x}) must be punched above baseScaleX (${critFt.baseScaleX})`);
    } finally {
        if (prevThree === undefined) delete global.THREE; else global.THREE = prevThree;
        if (prevDoc === undefined) delete global.document; else global.document = prevDoc;
        if (prevPerf === undefined) delete global.performance; else global.performance = prevPerf;
    }
}

function threat_roster_non_overlap_and_paperdoll_focus() {
    const prevWin = global.window;
    const prevDoc = global.document;
    const prevThree = global.THREE;
    const prevApp = global.__app;

    try {
        // 1. ThreatRoster.computeDockRect across desktop closed, desktop chronicle-open, and mobile
        const trPath = require.resolve(path.join(PUBLIC_DIR, 'js', 'threat-roster.js'));
        delete require.cache[trPath];
        const ThreatRoster = require(trPath);

        const compassRect = { left: 550, top: 54, width: 340, height: 26, right: 890, bottom: 80 };
        const minimapRect = { left: 12, top: 54, width: 180, height: 180, right: 192, bottom: 234 };

        const deskClosed = ThreatRoster.computeDockRect({
            viewportWidth: 1440,
            viewportHeight: 900,
            isHandheld: false,
            chronicleRect: null,
            compassRect,
            minimapRect,
            charPanelRect: null,
            bannerRect: null
        });
        assert.strictEqual(deskClosed.mode, 'desktop-default', 'Desktop with chronicle closed must use default right docking');
        assert.strictEqual(deskClosed.right, 12);
        assert.strictEqual(deskClosed.top, 56);
        assert.strictEqual(deskClosed.maxRows, 6);
        assert.strictEqual(rectsOverlap(deskClosed, compassRect), false, 'Desktop default ThreatRoster must not overlap compass');
        assert.strictEqual(rectsOverlap(deskClosed, minimapRect), false, 'Desktop default ThreatRoster must not overlap minimap');

        const normalChronicleRect = { left: 984, top: 52, width: 440, height: 460, right: 1424, bottom: 512 };
        const deskChronicleUnder = ThreatRoster.computeDockRect({
            viewportWidth: 1440,
            viewportHeight: 900,
            isHandheld: false,
            chronicleRect: normalChronicleRect,
            compassRect,
            minimapRect,
            charPanelRect: null,
            bannerRect: null
        });
        assert.strictEqual(deskChronicleUnder.mode, 'desktop-under-chronicle',
            `Normal 460px Chronicle must dock ThreatRoster cleanly underneath, got ${deskChronicleUnder.mode}`);
        assert.ok(deskChronicleUnder.top >= normalChronicleRect.bottom + 10,
            `ThreatRoster top (${deskChronicleUnder.top}) must be >= ${normalChronicleRect.bottom + 10}`);
        assert.strictEqual(rectsOverlap(deskChronicleUnder, normalChronicleRect), false,
            `ThreatRoster (${JSON.stringify(deskChronicleUnder)}) must have ZERO overlap with open 460px #chronicle-window`);
        assert.strictEqual(rectsOverlap(deskChronicleUnder, compassRect), false,
            `ThreatRoster (${JSON.stringify(deskChronicleUnder)}) must have ZERO overlap with compass`);
        assert.strictEqual(rectsOverlap(deskChronicleUnder, minimapRect), false,
            `ThreatRoster (${JSON.stringify(deskChronicleUnder)}) must have ZERO overlap with minimap`);

        const tallChronicleRect = { left: 980, top: 56, width: 448, height: 780, right: 1428, bottom: 836 };
        const deskChronicleLeft = ThreatRoster.computeDockRect({
            viewportWidth: 1440,
            viewportHeight: 900,
            isHandheld: false,
            chronicleRect: tallChronicleRect,
            compassRect,
            minimapRect,
            charPanelRect: null,
            bannerRect: null
        });
        assert.strictEqual(deskChronicleLeft.mode, 'desktop-left-of-chronicle',
            `Tall 780px Chronicle must dock ThreatRoster left-of-chronicle, got ${deskChronicleLeft.mode}`);
        assert.ok(deskChronicleLeft.top >= compassRect.bottom + 10,
            `Left-of-chronicle ThreatRoster top (${deskChronicleLeft.top}) must clear compass bottom (${compassRect.bottom})`);
        assert.strictEqual(rectsOverlap(deskChronicleLeft, tallChronicleRect), false,
            `ThreatRoster (${JSON.stringify(deskChronicleLeft)}) must have ZERO overlap with tall #chronicle-window`);
        assert.strictEqual(rectsOverlap(deskChronicleLeft, compassRect), false,
            `ThreatRoster (${JSON.stringify(deskChronicleLeft)}) must have ZERO overlap with compass`);
        assert.strictEqual(rectsOverlap(deskChronicleLeft, minimapRect), false,
            `ThreatRoster (${JSON.stringify(deskChronicleLeft)}) must have ZERO overlap with minimap`);

        const mobMinimap = { left: 12, top: 54, width: 112, height: 104, right: 124, bottom: 158 };
        const mobCharPanel = { left: 12, top: 54, width: 188, height: 94, right: 200, bottom: 148 };
        const mobRect = ThreatRoster.computeDockRect({
            viewportWidth: 390,
            viewportHeight: 844,
            isHandheld: true,
            chronicleRect: null,
            compassRect: null,
            minimapRect: mobMinimap,
            charPanelRect: mobCharPanel,
            bannerRect: null
        });
        assert.strictEqual(mobRect.maxRows, 3, 'Mobile ThreatRoster must cap maxRows === 3');
        assert.ok(mobRect.top >= 166, `Mobile ThreatRoster top (${mobRect.top}) must be >= 166 below minimap (158) and char-panel (148)`);
        assert.strictEqual(rectsOverlap(mobRect, mobMinimap), false, 'Mobile ThreatRoster must not overlap #minimap-container');
        assert.strictEqual(rectsOverlap(mobRect, mobCharPanel), false, 'Mobile ThreatRoster must not overlap #char-panel');

        // 2. mobile-console.css banner clipping fix & index.html #btn-sound-config icon
        const mobCss = readPublic('css/mobile-console.css');
        const bannerRuleMatch = mobCss.match(/#top-message-banner\s*\{([^}]*)\}/);
        assert.ok(bannerRuleMatch, 'mobile-console.css must define #top-message-banner rule');
        const bannerBody = bannerRuleMatch[1];
        assert.ok(/display:\s*flex/.test(bannerBody), '#top-message-banner must use display: flex');
        assert.ok(/align-items:\s*center/.test(bannerBody), '#top-message-banner must use align-items: center');
        assert.ok(/line-height:\s*1\.3/.test(bannerBody), '#top-message-banner must use line-height: 1.3');
        assert.ok(/min-height:\s*28px/.test(bannerBody), '#top-message-banner must use min-height: 28px');

        const indexHtml = readPublic('index.html');
        const soundBtnMatch = indexHtml.match(/<button[^>]*id="btn-sound-config"[^>]*>[\s\S]*?<\/button>/);
        assert.ok(soundBtnMatch, 'index.html must contain #btn-sound-config button');
        assert.ok(soundBtnMatch[0].includes('#ico-settings'), '#btn-sound-config must use #ico-settings');
        assert.ok(!soundBtnMatch[0].includes('#ico-wrench'), '#btn-sound-config must NOT use duplicate #ico-wrench');

        // 3. SanctumPaperdoll camera presets + SanctumUI resolveSocketCameraPreset & audio button
        const MockThree = createMockThree();
        global.THREE = MockThree;
        const body = createMockElement('body');
        global.document = {
            body,
            documentElement: { classList: { contains: () => false } },
            activeElement: null,
            createElement: (tag) => createMockElement(tag),
            createElementNS: (_ns, tag) => createMockElement(tag),
            getElementById: (id) => body.querySelector('#' + id)
        };
        global.window = {
            innerWidth: 1440,
            innerHeight: 900,
            addEventListener() {},
            removeEventListener() {}
        };

        const pdPath = require.resolve(path.join(PUBLIC_DIR, 'js', 'sanctum-paperdoll.js'));
        delete require.cache[pdPath];
        const SanctumPaperdoll = require(pdPath);

        const stageEl = createMockElement('div', 'sanctum-paperdoll-stage');
        stageEl._rect = { left: 100, top: 80, width: 320, height: 420, right: 420, bottom: 500 };
        const capturedCamPositions = {};
        const renderer = {
            autoClear: true,
            domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1440, height: 900 }) },
            getScissorTest: () => false,
            getScissor: () => new MockThree.Vector4(0, 0, 1440, 900),
            getViewport: () => new MockThree.Vector4(0, 0, 1440, 900),
            getClearColor: () => new MockThree.Color(0x000000),
            getClearAlpha: () => 1.0,
            setScissorTest() {},
            setScissor() {},
            setViewport() {},
            setClearColor() {},
            clear() {},
            render(_scene, cam) {
                capturedCamPositions[SanctumPaperdoll.getCameraPreset()] = {
                    x: cam.position.x,
                    y: cam.position.y,
                    z: cam.position.z
                };
            }
        };

        SanctumPaperdoll.setActive(true, stageEl);
        const presets = ['head', 'upper', 'hands', 'feet', 'full'];
        for (const p of presets) {
            const ret = SanctumPaperdoll.setCameraPreset(p);
            assert.strictEqual(ret, p, `setCameraPreset('${p}') must return '${p}'`);
            assert.strictEqual(SanctumPaperdoll.getCameraPreset(), p, `getCameraPreset() must match '${p}'`);
            // Step scissor pass multiple times to converge camera lerp
            for (let step = 0; step < 30; step++) {
                SanctumPaperdoll.renderScissorPass({ renderer }, 0.05);
            }
            const pos = capturedCamPositions[p];
            assert.ok(pos && Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z),
                `Preset '${p}' camera position must be finite`);
        }
        const sigSet = new Set(presets.map((p) => `${capturedCamPositions[p].y.toFixed(2)}:${capturedCamPositions[p].z.toFixed(2)}`));
        assert.strictEqual(sigSet.size, presets.length, 'All 5 camera presets (head, upper, hands, feet, full) must yield distinct camera positions');

        // 4. SanctumUI resolveSocketCameraPreset & #btn-sanctum-audio-config inline SVG (0 innerHTML, 0 emoji)
        const sanctumUiSrc = readPublic('js/sanctum-ui.js');
        assert.ok(!/\.innerHTML\s*=|\.outerHTML\s*=|\.insertAdjacentHTML\s*\(/.test(sanctumUiSrc), 'sanctum-ui.js must have zero innerHTML sinks');
        assert.ok(!/[\u{1F300}-\u{1FAFF}\u2328]/u.test(sanctumUiSrc), 'sanctum-ui.js must have zero emoji');

        global.SanctumPaperdoll = SanctumPaperdoll;
        global.__app = { realm: 'angband', network: { sendKey() {} } };
        const uiPath = require.resolve(path.join(PUBLIC_DIR, 'js', 'sanctum-ui.js'));
        delete require.cache[uiPath];
        const SanctumUI = require(uiPath);

        assert.strictEqual(SanctumUI.resolveSocketCameraPreset('helm'), 'head');
        assert.strictEqual(SanctumUI.resolveSocketCameraPreset('amulet'), 'head');
        assert.strictEqual(SanctumUI.resolveSocketCameraPreset('armor'), 'upper');
        assert.strictEqual(SanctumUI.resolveSocketCameraPreset('cloak'), 'upper');
        assert.strictEqual(SanctumUI.resolveSocketCameraPreset('weapon'), 'hands');
        assert.strictEqual(SanctumUI.resolveSocketCameraPreset('gloves'), 'hands');
        assert.strictEqual(SanctumUI.resolveSocketCameraPreset('ring1'), 'hands');
        assert.strictEqual(SanctumUI.resolveSocketCameraPreset('boots'), 'feet');
        assert.strictEqual(SanctumUI.resolveSocketCameraPreset('feet'), 'feet');

        SanctumUI.show({
            phase: 'play',
            realm: 'angband',
            player: { name: 'TestHero', race: 'Human', class: 'Warrior', hp: 50, maxHp: 50, equip: [], inv: [] }
        }, 'angband');

        const audioBtn = body.querySelector('#btn-sanctum-audio-config');
        assert.ok(audioBtn, '#btn-sanctum-audio-config button must exist in SanctumUI DOM');
        const audioSvg = audioBtn.querySelector('svg');
        assert.ok(audioSvg, '#btn-sanctum-audio-config must contain an inline <svg>');
        assert.ok(audioSvg.children.length > 0, '#btn-sanctum-audio-config <svg> must contain vector path children');

        SanctumUI.hide();
        SanctumPaperdoll.dispose();
    } finally {
        if (prevWin === undefined) delete global.window; else global.window = prevWin;
        if (prevDoc === undefined) delete global.document; else global.document = prevDoc;
        if (prevThree === undefined) delete global.THREE; else global.THREE = prevThree;
        if (prevApp === undefined) delete global.__app; else global.__app = prevApp;
        delete global.SanctumPaperdoll;
    }
}

function unseen_fow_stays_zero() {
    const MockThree = createMockThree();
    const prevThree = global.THREE;
    try {
        global.THREE = MockThree;
        const fowPath = require.resolve(path.join(PUBLIC_DIR, 'js', 'dungeon3d-fow-tex.js'));
        delete require.cache[fowPath];
        const Dungeon3DFowTex = require(fowPath);

        const d3d = { cellSize: 2.0, _ws81PbrMaterials: [] };
        const unseenInputs = new Float32Array([0.0, -0.1, 0.02, 0.075]);
        assert.strictEqual(Math.round(0.02 * 255), 5, 'v=0.02 -> rawB=5 < 20');
        assert.strictEqual(Math.round(0.075 * 255), 19, 'v=0.075 -> rawB=19 < 20');
        const ok = Dungeon3DFowTex.syncFromSmooth(d3d, unseenInputs, unseenInputs.length, 1, true);
        assert.strictEqual(ok, true);
        for (let i = 0; i < unseenInputs.length; i++) {
            assert.strictEqual(d3d._fowGpuData[i], 0,
                `Unseen tile idx=${i} (v=${unseenInputs[i]}) must stay strictly 0, got ${d3d._fowGpuData[i]}`);
        }

        const lightsPath = require.resolve(path.join(PUBLIC_DIR, 'js', 'dungeon3d-lights.js'));
        delete require.cache[lightsPath];
        const Dungeon3DLights = require(lightsPath);
        const lightsGlsl = Dungeon3DLights.getLightsAccumGlsl();
        const sconceMatch = lightsGlsl.match(/float\s+yasdSconceFow\s*=\s*smoothstep\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*yasdFowBase\s*\)/);
        assert.ok(sconceMatch, 'getLightsAccumGlsl must gate yasdSconceFow with smoothstep(edge0, edge1, yasdFowBase)');

        const edge0 = Number(sconceMatch[1]);
        const edge1 = Number(sconceMatch[2]);
        assert.strictEqual(edge0, 0.06, 'yasdSconceFow smoothstep lower edge must be 0.06');
        assert.ok(edge1 > edge0, 'smoothstep upper edge must exceed lower edge');

        const lightFowMatch = lightsGlsl.match(/float\s+yasdLightFow\s*=\s*smoothstep\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*yasdFowBase\s*\)/);
        assert.ok(lightFowMatch, 'yasdLightFow smoothstep must be present');

        for (const baseVal of [0.0, 0.02, 0.059, 0.06]) {
            const lf = glslSmoothstep(Number(lightFowMatch[1]), Number(lightFowMatch[2]), baseVal);
            const sf = glslSmoothstep(edge0, edge1, baseVal) * Math.max(lf, 0.38);
            assert.strictEqual(sf, 0.0, `yasdSconceFow at yasdFowBase=${baseVal} (<= 0.06) must evaluate to strictly 0.0, got ${sf}`);
        }
        const exploredSconce = glslSmoothstep(edge0, edge1, 88 / 255);
        assert.ok(exploredSconce > 0.99, `Explored floor tile (88/255) must still receive sconce light, got ${exploredSconce}`);

        // Verify yasdSampleFowAt dual-side corridor wall sampling contract (visOut * 0.82 vs unseen 0.0)
        const fowHeader = Dungeon3DFowTex.getFragHeaderGlsl();
        assert.ok(/float\s+yasdSampleFowAt\s*\(/.test(fowHeader), 'unseen_fow_stays_zero requires yasdSampleFowAt helper');
        assert.ok(/max\s*\(\s*visIn\s*,\s*visOut\s*\*\s*0\.82\s*\)/.test(fowHeader),
            'Wall FoW must combine max(visIn, visOut * 0.82)');
        const evalDualWallFow = (visIn, visOut) => Math.max(visIn, visOut * 0.82);
        assert.strictEqual(evalDualWallFow(0.0, 1.0), 0.82,
            'Corridor wall facing lit floor (visIn=0.0, visOut=1.0) must illuminate to visOut * 0.82');
        assert.strictEqual(evalDualWallFow(0.0, 0.0), 0.0,
            'Unseen wall + unseen floor (visIn=0.0, visOut=0.0) must stay strictly 0.0');

        // Verify emitUnexploredFrontierPortals never places an opaque darkPortalMesh over a live visible monster
        const tacPath = require.resolve(path.join(PUBLIC_DIR, 'js', 'dungeon3d-tactical.js'));
        delete require.cache[tacPath];
        const Dungeon3DTactical = require(tacPath);
        const portalMatrices = [];
        const mockD3d = {
            cellSize: 2.0,
            darkPortalMesh: { setMatrixAt(idx, mat) { portalMatrices.push({ idx, tx: mat.tx, tz: mat.tz }); } },
            dummy: {
                position: new MockThree.Vector3(),
                rotation: new MockThree.Vector3(),
                scale: new MockThree.Vector3(1, 1, 1),
                matrix: new MockThree.Matrix4(),
                updateMatrix() { this.matrix.makeTranslation(this.position.x, this.position.y, this.position.z); }
            },
            lastFrame: { seq: 42, monsters: [{ x: 5, y: 4, visible: true, dead: false }, { x: 2, y: 5, visible: true, dead: false }] },
            getFeatAt: () => 1,
            getFlagAt: () => 0,
            getGlyphAt: () => ' '
        };
        const prevGetEff = Dungeon3DTactical._getEffectiveFeatAndGlyph;
        Dungeon3DTactical._getEffectiveFeatAndGlyph = () => ({ feat: 0, glyph: ' ' });
        try {
            const counts = { portal: 0 };
            Dungeon3DTactical.emitUnexploredFrontierPortals(mockD3d, { rows: [] }, 10, 10, 5, 5, 3.0, null, null, counts);
            assert.strictEqual(counts.portal, 2, 'Should emit dark portals on 2 empty unexplored neighbors and skip both adjacent monster (5,4) and dark-corridor sightline to monster (2,5)');
            assert.strictEqual(portalMatrices.some((p) => p.tx === 10 && p.tz === 8), false,
                'darkPortalMesh must NEVER occlude a tile occupied by a live visible monster');
            assert.strictEqual(portalMatrices.some((p) => p.tx === 8 && p.tz === 10), false,
                'darkPortalMesh must NEVER drop a black curtain across a dark-corridor sightline to a visible monster');
        } finally {
            Dungeon3DTactical._getEffectiveFeatAndGlyph = prevGetEff;
        }
    } finally {
        if (prevThree === undefined) delete global.THREE; else global.THREE = prevThree;
    }
}

function lights_dispose_pruning_and_zero_gc_pools() {
    const MockThree = createMockThree();
    const { exports: Dungeon3DLights } = loadModuleInVm('js/dungeon3d-lights.js', { THREE: MockThree });

    const d3d = {
        cellSize: 2.0,
        realm: 'angband',
        camera: { position: new MockThree.Vector3(10, 1.7, 10) },
        _ws81PbrMaterials: [],
        _dynLightHookedMaterials: new Set(),
        activeProjectiles: [
            { kind: 'fireball', colorHex: 0xff6622, group: { position: new MockThree.Vector3(11, 1.1, 10) } },
            { kind: 'bolt', colorHex: 0x38bdf8, group: { position: new MockThree.Vector3(13, 1.1, 10) } }
        ]
    };

    // (a) [YASD-W2-H1] dispose event removes hooked material & pruneHookedMaterials prunes stale entries
    const mat1 = new MockThree.MeshStandardMaterial({ name: 'm1' });
    const mat2 = new MockThree.MeshStandardMaterial({ name: 'm2' });
    assert.strictEqual(Dungeon3DLights.applyDynamicLightsHook(d3d, mat1), true);
    assert.strictEqual(Dungeon3DLights.applyDynamicLightsHook(d3d, mat2), true);
    assert.strictEqual(d3d._dynLightHookedMaterials.size, 2);

    mat1.dispose();
    assert.strictEqual(mat1._disposed, true, 'dispose() must mark material _disposed = true');
    assert.strictEqual(d3d._dynLightHookedMaterials.has(mat1), false, 'dispose listener must remove mat1 from _dynLightHookedMaterials');
    assert.strictEqual(d3d._dynLightHookedMaterials.size, 1);

    mat2._yasdDynLightHooked = false;
    const pruned = Dungeon3DLights.pruneHookedMaterials(d3d);
    assert.strictEqual(pruned, 1, 'pruneHookedMaterials must prune unhooked/disposed material');
    assert.strictEqual(d3d._dynLightHookedMaterials.size, 0, 'No unbounded material retention after pruning');

    // (b) [YASD-W2-H2] syncFromScene & updateDynamicVfxLights reuse topCands & vfxExtrasPool without reallocating + sort closest lights
    const sconces = [];
    for (let i = 0; i < 24; i++) {
        // Place sconces at varying distances from camera (10, 10); closest at x=10, z=10.5
        sconces.push({ lightX: 10 + (24 - i) * 1.5, lightY: 1.96, lightZ: 10 });
    }
    const c1 = Dungeon3DLights.syncFromScene(d3d, { x: 5, y: 5 }, sconces, []);
    assert.strictEqual(c1, 16, '24 sconces must cap at MAX_LIGHTS=16 closest candidates');
    const st = d3d._dynLightArrayState;
    const topCandsRef = st.topCands;
    const initialTopCandSet = new Set(topCandsRef);

    const c2 = Dungeon3DLights.updateDynamicVfxLights(d3d);
    assert.strictEqual(c2, 16, 'updateDynamicVfxLights with active projectiles + sconces must fill 16 closest lights');
    const vfxPoolRef = st.vfxExtrasPool;
    const vfxSlot0Ref = st.vfxExtrasPool[0];
    assert.ok(vfxPoolRef && vfxSlot0Ref, 'vfxExtrasPool must be initialized');

    // Closest light to camera (10, 10) is fireball at x=11 (distSq=1), then sconces starting at x=11.5 (distSq=2.25)
    assert.strictEqual(st.posArr[0].x, 11, 'Closest light (fireball at x=11) must sort into slot 0');
    assert.strictEqual(st.posArr[1].x, 11.5, 'Next closest light (sconce at x=11.5) must sort into slot 1');

    // Run 5 more frames moving projectiles and verify identical pool/slot object identity (zero GC allocations)
    for (let frame = 0; frame < 5; frame++) {
        d3d.activeProjectiles[0].group.position.x = 10.2 + frame * 0.1;
        d3d.activeProjectiles[1].group.position.z = 11.0 + frame * 0.2;
        Dungeon3DLights.updateDynamicVfxLights(d3d);
        assert.strictEqual(d3d._dynLightArrayState.topCands, topCandsRef, 'topCands array identity must be preserved across frames');
        assert.ok(d3d._dynLightArrayState.topCands.every((s) => initialTopCandSet.has(s)), 'topCands slot objects must be reused from the initial pool without fresh allocation');
        assert.strictEqual(d3d._dynLightArrayState.vfxExtrasPool, vfxPoolRef, 'vfxExtrasPool array identity must be preserved across frames');
        assert.strictEqual(d3d._dynLightArrayState.vfxExtrasPool[0], vfxSlot0Ref, 'vfxExtrasPool slot objects must be reused in place');
    }
    assert.strictEqual(st.posArr[0].x, 10.6, 'Final frame closest projectile position must be reflected in posArr[0]');
}

function threat_roster_mount_safecss_and_dispose() {
    const body = createMockElement('body');
    const appContainer = createMockElement('div', 'app-container');
    const chronicleWin = createMockElement('div', 'chronicle-window');
    appContainer.appendChild(chronicleWin);
    body.appendChild(appContainer);

    const byId = {
        'app-container': appContainer,
        'chronicle-window': chronicleWin
    };
    const doc = {
        body,
        createElement: (tag) => createMockElement(tag),
        getElementById: (id) => {
            if (byId[id]) return byId[id];
            return appContainer.querySelector('#' + id) || body.querySelector('#' + id);
        },
        querySelector: () => null
    };

    const resizeListeners = [];
    const mutObservers = [];
    const resObservers = [];
    class MockMutationObserver {
        constructor(cb) { this.cb = cb; this.observed = []; this.disconnected = 0; mutObservers.push(this); }
        observe(node, opts) { this.observed.push({ node, opts }); }
        disconnect() { this.disconnected++; }
    }
    class MockResizeObserver {
        constructor(cb) { this.cb = cb; this.observed = []; this.disconnected = 0; resObservers.push(this); }
        observe(node) { this.observed.push(node); }
        disconnect() { this.disconnected++; }
    }
    const win = {
        innerWidth: 1440,
        innerHeight: 900,
        addEventListener(type, fn) { if (type === 'resize') resizeListeners.push(fn); },
        removeEventListener(type, fn) {
            if (type === 'resize') {
                const idx = resizeListeners.indexOf(fn);
                if (idx >= 0) resizeListeners.splice(idx, 1);
            }
        }
    };

    const { exports: ThreatRoster } = loadModuleInVm('js/threat-roster.js', {
        window: win,
        document: doc,
        MutationObserver: MockMutationObserver,
        ResizeObserver: MockResizeObserver
    });

    const playFrame1 = {
        phase: 'play',
        ui: { overlay: 0 },
        map: { depth: 5 },
        player: { x: 10, y: 10, depth: 5 },
        monsters: [{ x: 12, y: 10, name: 'Snaga', glyph: 'o', hp: 10, max_hp: 20, visible: true }]
    };
    const playFrame2 = {
        phase: 'play',
        ui: { overlay: 0 },
        map: { depth: 5 },
        player: { x: 10, y: 10, depth: 5 },
        monsters: [{ x: 11, y: 10, name: 'Snaga', glyph: 'o', hp: 5, max_hp: 20, visible: true }]
    };

    // (a) Mounts inside #app-container (not document.body)
    ThreatRoster.sync(playFrame1, 0);
    const el = doc.getElementById('yasd-threat-roster');
    assert.ok(el, '#yasd-threat-roster must be created');
    assert.strictEqual(el.parentNode, appContainer, '#yasd-threat-roster must mount inside #app-container');
    assert.strictEqual(body.children.includes(el), false, '#yasd-threat-roster must NOT mount directly on document.body when #app-container exists');

    // (b) Inline positioning preserves var(--safe-top / var(--safe-right
    assert.ok(el.style.top.includes('var(--safe-top'), `el.style.top must preserve var(--safe-top (got ${el.style.top})`);
    assert.ok(el.style.right.includes('var(--safe-right'), `el.style.right must preserve var(--safe-right (got ${el.style.right})`);

    // (c) Repeated mounts/syncs do NOT leak duplicate observers or resize listeners; dispose() cleans all
    ThreatRoster.sync(playFrame2, 0.4);
    ThreatRoster.sync(playFrame1, 0.8);
    assert.strictEqual(mutObservers.length, 1, 'Repeated syncs must create exactly 1 MutationObserver');
    assert.strictEqual(resObservers.length, 1, 'Repeated syncs must create exactly 1 ResizeObserver');
    assert.strictEqual(resizeListeners.length, 1, 'Repeated syncs must attach exactly 1 resize listener');

    ThreatRoster.dispose();
    assert.strictEqual(mutObservers[0].disconnected, 1, 'dispose() must disconnect MutationObserver');
    assert.strictEqual(resObservers[0].disconnected, 1, 'dispose() must disconnect ResizeObserver');
    assert.strictEqual(resizeListeners.length, 0, 'dispose() must remove window resize listener');
    assert.strictEqual(doc.getElementById('yasd-threat-roster'), null, 'dispose() must remove #yasd-threat-roster from DOM');
}

function v2_pipeline_dispose_clears_scene_environment() {
    const MockThree = createMockThree();
    const { exports: Dungeon3DV2Pipeline } = loadModuleInVm('js/dungeon3d-v2-pipeline.js', { THREE: MockThree });

    const pmremRt = { disposed: false, texture: { isTexture: true }, dispose() { this.disposed = true; } };
    const d3d = {
        scene: { environment: pmremRt.texture },
        _biomePmremCache: new Map([['angband_indoor', pmremRt]]),
        _activePmremKey: 'angband_indoor',
        _ktx2Loader: { disposed: false, dispose() { this.disposed = true; } },
        _liquidShadersUpgraded: true
    };
    Dungeon3DV2Pipeline.dispose(d3d);
    assert.strictEqual(pmremRt.disposed, true, 'dispose() must dispose cached PMREM render target');
    assert.strictEqual(d3d._biomePmremCache.size, 0, 'dispose() must clear _biomePmremCache');
    assert.strictEqual(d3d.scene.environment, null, 'dispose() must clear d3d.scene.environment = null');
    assert.strictEqual(d3d._ktx2Loader, null);
    assert.strictEqual(d3d._activePmremKey, null);
}

async function sweep3_and_m1_fow_paperdoll_vfx_css_tactical() {
    const MockThree = createMockThree();

    // (a) Dungeon3DFowTex.syncFromSmooth: OOB texels === 0 & blind player preserves dim rawB without flattening to 88
    const { exports: Dungeon3DFowTex } = loadModuleInVm('js/dungeon3d-fow-tex.js', { THREE: MockThree });
    const d3dNormal = { cellSize: 2.0, _ws81PbrMaterials: [] };
    const smooth2x2 = new Float32Array([0.15, 0.50, 1.0, 0.0]);
    assert.strictEqual(Dungeon3DFowTex.syncFromSmooth(d3dNormal, smooth2x2, 2, 2, true), true);
    const texW = d3dNormal._fowGpuW;
    assert.ok(texW > 2, 'FoW GPU texture width must exceed 2x2 test grid');
    assert.strictEqual(d3dNormal._fowGpuData[0], 88, 'Normal explored dim tile (0.15 -> rawB=38) must lift to 88');
    assert.strictEqual(d3dNormal._fowGpuData[texW + 1], 0, 'Unseen tile (0.0) must stay 0');
    assert.strictEqual(d3dNormal._fowGpuData[2], 0, 'OOB texel (x=2, y=0) must be 0, NOT 255');
    assert.strictEqual(d3dNormal._fowGpuData[2 * texW], 0, 'OOB texel (x=0, y=2) must be 0, NOT 255');

    const d3dBlind = { cellSize: 2.0, _ws81PbrMaterials: [], lastFrame: { player: { blind: true } } };
    const smoothBlind = new Float32Array([0.15, 0.02, 0.50]);
    assert.strictEqual(Dungeon3DFowTex.syncFromSmooth(d3dBlind, smoothBlind, 3, 1, true), true);
    assert.strictEqual(d3dBlind._fowGpuData[0], 38, 'Blind player dim smoothVis (0.15 -> rawB=38) must NOT be flattened up to 88');
    assert.strictEqual(d3dBlind._fowGpuData[1], 0, 'Blind player sub-threshold unseen (0.02 -> rawB=5 < 8) must stay 0');
    assert.strictEqual(d3dBlind._fowGpuData[2], 128, 'Blind player mid smoothVis (0.50) must stay 128');

    // (b) SanctumPaperdoll: renderScissorPass clamps OOB mobile rects, skips fully OOB, & GLB cache evicts failed load so retry succeeds
    const body = createMockElement('body');
    const doc = {
        body,
        documentElement: { classList: { contains: () => false } },
        createElement: (tag) => createMockElement(tag),
        getElementById: (id) => body.querySelector('#' + id)
    };
    const win = { innerWidth: 390, innerHeight: 844, addEventListener() {}, removeEventListener() {} };
    const { exports: SanctumPaperdoll } = loadModuleInVm('js/sanctum-paperdoll.js', {
        THREE: MockThree,
        document: doc,
        window: win
    });

    const stageEl = createMockElement('div', 'sanctum-paperdoll-stage');
    stageEl._rect = { left: -40, top: 700, width: 200, height: 220, right: 160, bottom: 920 };
    const scissorCalls = [];
    const viewportCalls = [];
    let renderCalls = 0;
    const renderer = {
        autoClear: true,
        domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 844 }) },
        getScissorTest: () => false,
        getScissor: () => new MockThree.Vector4(0, 0, 390, 844),
        getViewport: () => new MockThree.Vector4(0, 0, 390, 844),
        getClearColor: () => new MockThree.Color(0),
        getClearAlpha: () => 1.0,
        setScissorTest() {},
        setScissor(x, y, w, h) { if (typeof x === 'number') scissorCalls.push({ x, y, w, h }); },
        setViewport(x, y, w, h) { if (typeof x === 'number') viewportCalls.push({ x, y, w, h }); },
        setClearColor() {},
        clear() {},
        render() { renderCalls++; }
    };

    SanctumPaperdoll.setActive(true, stageEl);
    const renderedClamped = SanctumPaperdoll.renderScissorPass({ renderer }, 0.016);
    assert.strictEqual(renderedClamped, true, 'Partially OOB mobile rect must render after clamping');
    assert.strictEqual(scissorCalls.length, 1);
    assert.deepStrictEqual(scissorCalls[0], { x: 0, y: 0, w: 160, h: 144 }, 'Scissor must clamp OOB mobile rect strictly inside canvas (390x844)');
    assert.deepStrictEqual(viewportCalls[0], { x: 0, y: 0, w: 160, h: 144 });

    stageEl._rect = { left: 450, top: 100, width: 200, height: 200, right: 650, bottom: 300 };
    const prevRenderCalls = renderCalls;
    assert.strictEqual(SanctumPaperdoll.renderScissorPass({ renderer }, 0.016), false, 'Fully OOB rect must skip renderScissorPass');
    assert.strictEqual(renderCalls, prevRenderCalls, 'Fully OOB rect must not invoke renderer.render');

    let loadAttempt = 0;
    const d3dGlbHost = {
        _getGltfLoader() {
            return {
                load(_url, onLoad, _onProg, onErr) {
                    loadAttempt++;
                    if (loadAttempt === 1) {
                        onErr(new Error('network error'));
                    } else {
                        const sc = new MockThree.Group();
                        onLoad({ scene: sc, animations: [] });
                    }
                }
            };
        }
    };
    const testPlayer = { name: 'RetryHero', race: 'Human', class: 'Warrior', equip: [], inv: [] };
    SanctumPaperdoll.sync(testPlayer, 'angband', d3dGlbHost);
    await new Promise((r) => setTimeout(r, 15));
    assert.strictEqual(loadAttempt, 1);
    assert.strictEqual(SanctumPaperdoll.isHeroLoaded(), false, 'Failed GLB load must leave isHeroLoaded() === false');

    SanctumPaperdoll.sync(testPlayer, 'angband', d3dGlbHost);
    await new Promise((r) => setTimeout(r, 15));
    assert.strictEqual(loadAttempt, 2, 'Evicted _glbPromiseCache must allow retry on second sync()');
    assert.strictEqual(SanctumPaperdoll.isHeroLoaded(), true, 'Retry after GLB cache eviction must succeed');
    SanctumPaperdoll.dispose();

    // (c) dungeon3d.js + dungeon3d-vfx.js in VM: !this.scene safety & crit vs non-crit scale punch
    const { Dungeon3D, ctx: d3dVmCtx } = loadDungeon3dClass(MockThree);
    d3dVmCtx.performance = { now: () => 2000 };
    vm.runInContext(readPublic('js/dungeon3d-vfx.js'), d3dVmCtx, { filename: 'dungeon3d-vfx.js' });
    d3dVmCtx.Dungeon3DVfx.attach(Dungeon3D);

    const hostNoScene = Object.create(Dungeon3D.prototype);
    hostNoScene.scene = null;
    hostNoScene.spawnFloatingText('10', new MockThree.Vector3(1, 1, 1), '#ffffff', 1.0); // must not throw

    const hostVfx = Object.create(Dungeon3D.prototype);
    hostVfx.scene = new MockThree.Scene();
    hostVfx.floatingTexts = [];
    hostVfx.spawnFloatingText('10', new MockThree.Vector3(2, 1, 2), '#cccccc', 1.0);
    d3dVmCtx.performance = { now: () => 2500 };
    hostVfx.spawnFloatingText('50', new MockThree.Vector3(2, 1, 2), '#fde047', 1.0, { isCrit: true });
    assert.strictEqual(hostVfx.floatingTexts.length, 2);

    const normFt = hostVfx.floatingTexts[0];
    const critFt = hostVfx.floatingTexts[1];
    assert.strictEqual(normFt.isCrit, false);
    assert.ok(Math.abs(normFt.sprite.scale.x - normFt.baseScaleX) < 1e-6, 'Non-crit initial scale must be 1.0x');
    assert.strictEqual(critFt.isCrit, true);
    assert.ok(Math.abs(critFt.sprite.scale.x - critFt.baseScaleX * 1.38) < 1e-6, 'Crit initial punch scale must be 1.38x');

    // Step floatingTexts via single authoritative _updateFloatingTexts + updateActiveVfx -> smooth ease-out 1.38 -> 1.0, zero dual-loop conflict
    const critScales = [];
    for (const dt of [0.04, 0.04, 0.04, 0.04, 0.04]) {
        hostVfx._updateFloatingTexts(dt);
        const scaleAfterFt = critFt.sprite.scale.x;
        hostVfx.updateActiveVfx(dt);
        assert.strictEqual(critFt.sprite.scale.x, scaleAfterFt, 'updateActiveVfx must not run a conflicting second floating-text scale-punch loop');
        critScales.push(critFt.sprite.scale.x / critFt.baseScaleX);
    }
    assert.ok(critScales[0] < 1.38 && critScales[0] > 1.0, `Mid-punch crit scale (${critScales[0]}) must smoothly ease between 1.38 and 1.0`);
    assert.ok(critScales[1] < critScales[0] && critScales[2] < critScales[1], 'Crit punch scale must decrease monotonically');
    assert.ok(Math.abs(critScales[4] - 1.0) < 1e-6, 'Post-punch crit scale must settle cleanly to 1.0x');
    assert.ok(Math.abs(normFt.sprite.scale.x - normFt.baseScaleX) < 1e-6, 'Non-crit scale must remain 1.0x');

    // (d) tokens.css: inside @supports not (anchor-name: --x) for #quick-volume-popover, inset: auto precedes top/bottom/right
    const tokensCss = readPublic('css/tokens.css');
    const noAnchorIdx = tokensCss.search(/@supports\s+not\s*\(anchor-name:\s*--x\)\s*\{/);
    assert.ok(noAnchorIdx >= 0, 'tokens.css must define @supports not (anchor-name: --x)');
    const blockStart = tokensCss.indexOf('{', noAnchorIdx) + 1;
    let depth = 1;
    let pos = blockStart;
    while (pos < tokensCss.length && depth > 0) {
        if (tokensCss[pos] === '{') depth++;
        else if (tokensCss[pos] === '}') depth--;
        pos++;
    }
    const noAnchorBody = tokensCss.slice(blockStart, pos - 1);
    const qvpFallbackMatch = noAnchorBody.match(/#quick-volume-popover[^{]*\{([^}]*)\}/);
    assert.ok(qvpFallbackMatch, 'tokens.css fallback block must style #quick-volume-popover');
    const qvpRule = qvpFallbackMatch[1];
    const insetIdx = qvpRule.indexOf('inset: auto');
    const topIdx = qvpRule.indexOf('top:');
    const rightIdx = qvpRule.indexOf('right:');
    assert.ok(insetIdx >= 0, '#quick-volume-popover fallback must declare inset: auto');
    assert.ok(topIdx > insetIdx && rightIdx > insetIdx, 'inset: auto must appear BEFORE top/right in #quick-volume-popover fallback');

    // (e) sightline-polish.css: #top-message-banner is NOT hard-clipped at height: 22px
    const sightlineCss = readPublic('css/sightline-polish.css');
    const topBannerMatch = sightlineCss.match(/#top-message-banner\s*\{([^}]*)\}/);
    assert.ok(topBannerMatch, 'sightline-polish.css must define #top-message-banner');
    assert.strictEqual(/\bheight:\s*22px\b/.test(topBannerMatch[1]), false, '#top-message-banner must NOT be hard-clipped at height: 22px');
    assert.ok(/\bheight:\s*auto\b/.test(topBannerMatch[1]) && /\bmin-height:\s*2[68]px\b/.test(topBannerMatch[1]),
        '#top-message-banner must use height: auto and min-height >= 26px');

    // (f) dungeon3d-tactical.js: hoisted constant dirs array outside per-tile loop + VM execution across multiple tiles
    const tacSrc = readPublic('js/dungeon3d-tactical.js');
    const emitIdx = tacSrc.indexOf('emitUnexploredFrontierPortals(');
    const dirConstIdx = tacSrc.indexOf('_FRONTIER_PORTAL_DIRS');
    assert.ok(dirConstIdx > 0 && dirConstIdx < emitIdx, '_FRONTIER_PORTAL_DIRS must be hoisted outside emitUnexploredFrontierPortals');
    const emitBody = tacSrc.slice(emitIdx, tacSrc.indexOf('}', tacSrc.indexOf('counts.portal', emitIdx)) + 1);
    assert.strictEqual(/\bconst\s+dirs\s*=\s*\[/.test(emitBody), false, 'emitUnexploredFrontierPortals must NOT allocate per-tile dirs array');

    const { exports: Dungeon3DTactical } = loadModuleInVm('js/dungeon3d-tactical.js', { THREE: MockThree });
    const portalEmits = [];
    const mockD3dTac = {
        cellSize: 2.0,
        darkPortalMesh: { setMatrixAt(idx, mat) { portalEmits.push({ idx, tx: mat.tx, tz: mat.tz }); } },
        dummy: {
            position: new MockThree.Vector3(),
            rotation: new MockThree.Vector3(),
            scale: new MockThree.Vector3(1, 1, 1),
            matrix: new MockThree.Matrix4(),
            updateMatrix() { this.matrix.makeTranslation(this.position.x, this.position.y, this.position.z); }
        },
        lastFrame: { seq: 1, monsters: [] },
        getFeatAt: () => 1,
        getFlagAt: () => 0,
        getGlyphAt: () => ' '
    };
    Dungeon3DTactical._getEffectiveFeatAndGlyph = () => ({ feat: 0, glyph: ' ' });
    const countsTac = { portal: 0 };
    Dungeon3DTactical.emitUnexploredFrontierPortals(mockD3dTac, { rows: [] }, 10, 10, 4, 4, 3.0, null, null, countsTac);
    Dungeon3DTactical.emitUnexploredFrontierPortals(mockD3dTac, { rows: [] }, 10, 10, 6, 6, 3.0, null, null, countsTac);
    assert.strictEqual(countsTac.portal, 8, 'Two isolated explored tiles must emit 4 frontier portals each using hoisted _FRONTIER_PORTAL_DIRS');
}

function wave4_r128_kit_norm_fow_x4000_toast_and_chronicle_polish() {
    const MockThree = createMockThree();
    class BufferAttribute {
        constructor(array, itemSize, normalized = false) {
            this.array = array;
            this.itemSize = itemSize;
            this.normalized = Boolean(normalized);
            this.count = Math.floor(array.length / itemSize);
        }
        // Emulate Three.js r128 unnormalized getX/Y/Z behavior (returns raw integer!)
        getX(i) { return this.array[i * this.itemSize]; }
        getY(i) { return this.array[i * this.itemSize + 1]; }
        getZ(i) { return this.array[i * this.itemSize + 2]; }
    }
    class BufferGeometry {
        constructor() { this.attributes = {}; }
        setAttribute(k, v) { this.attributes[k] = v; }
        computeBoundingBox() {}
        computeBoundingSphere() {}
    }
    MockThree.BufferAttribute = BufferAttribute;
    MockThree.BufferGeometry = BufferGeometry;
    MockThree.Matrix3 = class { getNormalMatrix() { return this; } };
    MockThree.Vector3.prototype.applyMatrix4 = function () { return this; };
    MockThree.Vector3.prototype.applyMatrix3 = function () { return this; };
    MockThree.Vector3.prototype.normalize = function () { return this; };

    // 1. Dungeon3DRealmKits.extractMergedGeometry must normalize Uint16 & Uint8 COLOR_0 even under r128 unnormalized getX()
    const { exports: RealmKits } = loadModuleInVm('js/dungeon3d-realm-kits.js', { THREE: MockThree });
    const fakeMeshU16 = {
        isMesh: true,
        matrixWorld: {},
        geometry: {
            attributes: {
                position: new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3, false),
                normal: new BufferAttribute(new Int8Array([0, 0, 127, 0, 0, 127, 0, 0, 127]), 3, true),
                uv: new BufferAttribute(new Uint16Array([0, 0, 65535, 0, 0, 65535]), 2, true),
                color: new BufferAttribute(new Uint16Array([43253, 41942, 39321, 32768, 32768, 32768, 65535, 0, 16384]), 3, true)
            }
        }
    };
    const fakeMeshU8 = {
        isMesh: true,
        matrixWorld: {},
        geometry: {
            attributes: {
                position: new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3, false),
                color: new BufferAttribute(new Uint8Array([153, 128, 102, 255, 204, 51, 0, 255, 128]), 3, true)
            }
        }
    };
    const fakeRoot = {
        updateMatrixWorld() {},
        traverse(fn) { fn(fakeMeshU16); fn(fakeMeshU8); }
    };
    const merged = RealmKits.extractMergedGeometry(fakeRoot);
    assert.ok(merged && merged.attributes && merged.attributes.color, 'extractMergedGeometry must return merged color BufferAttribute');
    const cArr = merged.attributes.color.array;
    for (let i = 0; i < cArr.length; i++) {
        assert.ok(cArr[i] >= 0 && cArr[i] <= 1.0, `Normalized vertex color[${i}]=${cArr[i]} must stay in [0, 1] (no r128 white blowout)`);
    }
    assert.ok(Math.abs(cArr[0] - 43253 / 65535) < 0.002, `Uint16 normalized R expected ~0.66, got ${cArr[0]}`);
    assert.ok(Math.abs(cArr[9] - 153 / 255) < 0.005, `Uint8 normalized R expected ~0.60, got ${cArr[9]}`);
    assert.ok(Math.abs(merged.attributes.uv.array[2] - 1.0) < 0.002, 'Uint16 normalized UV must decode to 1.0');

    // 2. Dungeon3DFowTex.getFragHeaderGlsl single-return yasdSampleFowVis (zero ANGLE HLSL X4000 warnings)
    const { exports: FowTex } = loadModuleInVm('js/dungeon3d-fow-tex.js', { THREE: MockThree });
    const fowGlsl = FowTex.getFragHeaderGlsl();
    const fnMatch = fowGlsl.match(/float yasdSampleFowVis\(\)\s*\{([\s\S]*?)\n\}/);
    assert.ok(fnMatch, 'Must find yasdSampleFowVis() in getFragHeaderGlsl()');
    const retCount = (fnMatch[1].match(/\breturn\b/g) || []).length;
    assert.strictEqual(retCount, 1, `yasdSampleFowVis() must have exactly 1 return statement to avoid HLSL X4000, got ${retCount}`);

    // 3. Mobile .realm-toast clears Hero & Minimap cards (>= 172px)
    const sightlineCss = readPublic('css/sightline-polish.css');
    const mobToastMatch = sightlineCss.match(/body\s+\.realm-toast,\s*\.realm-toast\s*\{([^}]*)\}/);
    assert.ok(mobToastMatch, 'Must find mobile .realm-toast rule in sightline-polish.css');
    const topPxMatch = mobToastMatch[1].match(/top:\s*calc\((\d+)px/);
    assert.ok(topPxMatch && Number(topPxMatch[1]) >= 172, `Mobile .realm-toast top must be >= 172px to clear Hero/Minimap, got ${mobToastMatch[1]}`);

    // 4. ChronicleGrounder Book I arrival prose has zero ",." double punctuation
    const { exports: ChronicleGrounder } = loadModuleInVm('js/chronicle/chronicle-grounder.js', {});
    const summary = ChronicleGrounder.formatBackstorySummary({
        history: 'You are the adopted child of a Serf. You have brown eyes, curly red hair, and a dark complexion.'
    });
    assert.ok(!/[.,]\s*$/.test(summary), `formatBackstorySummary must not end in punctuation: ${summary}`);
    const beat = ChronicleGrounder.generateProceduralChapter(
        { type: 'ONBOARDING_TOWN_ARRIVAL' },
        { name: 'Calir', race: 'Half-Orc', class: 'Priest', realm: 'angband', depth: 0, history: 'You are the adopted child of a Serf. You have brown eyes, curly red hair, and a dark complexion.' },
        'westmarch'
    );
    assert.ok(beat && beat.prose && beat.prose.includes('dark complexion. Visit'), `Expected clean punctuation in Book I prose: ${beat && beat.prose}`);
    assert.ok(!beat.prose.includes(',.'), `Book I arrival prose must not contain ",.": ${beat && beat.prose}`);

    // 5. ChronicleManager inspect popover & mythic vow labels contain zero UI-DARK-01 emojis
    const cmSrc = readPublic('js/chronicle/chronicle-manager.js');
    assert.ok(!/chatBtnLabel:\s*'[^']*[\u{1F300}-\u{1FAFF}]/u.test(cmSrc), 'chatBtnLabel must not contain emoji');
    const vowLines = cmSrc.split(/\r?\n/).filter((l) => /Sworn:|activeMythicVow\.epithet|swearMythicVow|inspect-popover-vow-btn/.test(l));
    assert.ok(vowLines.length > 0, 'Must locate mythic vow lines in chronicle-manager.js');
    for (const vl of vowLines) {
        assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u.test(vl), `Mythic vow / inspect vow line must not contain raw emoji: ${vl.trim()}`);
    }
    assert.ok(!cmSrc.includes('🕯️'), 'Mythic vow badges/toasts must not contain candle emoji');
}

function wave5_veins_portal_sanctum_mobile_and_emoji_polish() {
    const MockThree = createMockThree();

    // 1. Tactical PBR vein shader unlocks on uHasArmMap > 0.5 without requiring missing KTX2 disp heightMap
    const { exports: Tactical } = loadModuleInVm('js/dungeon3d-tactical.js', { THREE: MockThree });
    const fakeVeinMat = {
        roughnessMap: { _isKtx2: true },
        userData: {},
        color: { setRGB() {} },
        onBeforeCompile: null
    };
    Tactical.applyWorldPbrShader({}, fakeVeinMat, 'vein', 0);
    assert.strictEqual(typeof fakeVeinMat.onBeforeCompile, 'function', 'applyWorldPbrShader must wire onBeforeCompile for vein');
    const fakeShader = {
        uniforms: {},
        vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>',
        fragmentShader: '#include <uv_pars_fragment>\n#include <logdepthbuf_fragment>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\n#include <normal_fragment_maps>\n#include <emissivemap_fragment>\n#include <lights_fragment_end>\n#include <opaque_fragment>'
    };
    fakeVeinMat.onBeforeCompile(fakeShader);
    assert.ok(!fakeShader.fragmentShader.includes('uHasArmMap > 0.5 && uHasHeightMap > 0.5'),
        'Vein shader must not gate photorealistic basalt/seam rendering on missing uHasHeightMap');
    assert.ok(fakeShader.fragmentShader.includes('if (uHasArmMap > 0.5)'),
        'Vein shader must activate whenever KTX2 ARM map is present');
    assert.ok(fakeShader.fragmentShader.includes('uHasHeightMap > 0.5 ? texture2D(uHeightMap, yasdUv).r') || fakeShader.fragmentShader.includes('(uHasHeightMap > 0.5) ? texture2D(uHeightMap, yasdUv).r'),
        'Vein shader must safely fall back hVal when uHasHeightMap is 0');

    // 2. Brogue bioluminescent sconce palette & wider reach in Dungeon3DLights
    const { exports: Lights } = loadModuleInVm('js/dungeon3d-lights.js', { THREE: MockThree });
    const fakeD3d = {
        realm: 'brogue',
        cellSize: 2.0,
        camera: { position: new MockThree.Vector3(0, 1.5, 0) },
        _dynLightHookedMaterials: new Set()
    };
    const count = Lights.syncFromScene(fakeD3d, { x: 0, y: 0 }, [{ x: 2, y: 2, z: 0 }]);
    assert.strictEqual(count, 1, 'Brogue sconce must sync into dynamic light array');
    const pos0 = fakeD3d._dynLightArrayState.posArr[0];
    const col0 = fakeD3d._dynLightArrayState.colArr[0];
    assert.ok(Math.abs(pos0.w - (1 / 68)) < 1e-4, `Brogue sconce invR2 expected 1/68, got ${pos0.w}`);
    assert.ok(col0.y > 1.2 && col0.z > 1.0, `Brogue sconce must emit vivid cyan-emerald glow, got (${col0.x},${col0.y},${col0.z})`);

    // 3. SanctumUI Escape dismisses #quick-volume-popover first without closing Sanctum
    let qvpOpen = true;
    let hideQvpCalls = 0;
    const qvpEl = {
        classList: {
            contains: (c) => c === 'hidden' ? !qvpOpen : false,
            add: (c) => { if (c === 'hidden') qvpOpen = false; },
            remove: () => {}
        },
        matches: (sel) => sel === ':popover-open' ? qvpOpen : false,
        hidePopover: () => { qvpOpen = false; }
    };
    const mkMockEl = (tag) => {
        const cls = new Set();
        const children = [];
        const node = {
            tagName: String(tag || 'DIV').toUpperCase(),
            id: '', className: '', textContent: '', value: '', type: '', style: {}, dataset: {},
            children,
            classList: {
                add: (...a) => a.forEach((c) => cls.add(c)),
                remove: (...a) => a.forEach((c) => cls.delete(c)),
                toggle: (c, f) => (f === undefined ? (cls.has(c) ? cls.delete(c) : cls.add(c)) : (f ? cls.add(c) : cls.delete(c))),
                contains: (c) => cls.has(c)
            },
            appendChild(c) { if (c) children.push(c); return c; },
            append(...args) { for (const a of args) if (a) children.push(a); },
            replaceChildren(...args) { children.length = 0; for (const a of args) if (a) children.push(a); },
            remove() {},
            contains: (t) => t === node || children.some((c) => c && typeof c.contains === 'function' && c.contains(t)),
            addEventListener() {},
            setAttribute() {},
            getAttribute: () => null,
            focus() {},
            blur() {},
            querySelector: () => null,
            querySelectorAll: () => []
        };
        return node;
    };
    const mockBody = mkMockEl('body');
    const mockDoc = {
        activeElement: null,
        body: mockBody,
        getElementById: (id) => (id === 'quick-volume-popover' ? qvpEl : null),
        createElement: (tag) => mkMockEl(tag),
        createElementNS: (_ns, tag) => mkMockEl(tag),
        createTextNode: (t) => ({ textContent: String(t || '') }),
        querySelector: () => null,
        querySelectorAll: () => []
    };
    const { exports: Sanctum } = loadModuleInVm('js/sanctum-ui.js', {
        document: mockDoc,
        window: {
            __app: { hideQuickVolumePopover: () => { hideQvpCalls++; qvpOpen = false; } },
            addEventListener() {}
        }
    });
    Sanctum.show({ player: { name: 'Hero', hp: 10, maxHp: 10, inventory: [], equipment: [] } }, 'angband', null, 'gear', 'pack');
    assert.strictEqual(Sanctum.isOpen(), true, 'Sanctum must be open before Escape test');
    let prevented = 0;
    Sanctum.handleKeyDown({ key: 'Escape', preventDefault() { prevented++; } });
    assert.strictEqual(hideQvpCalls, 1, 'First Escape must dismiss #quick-volume-popover');
    assert.strictEqual(Sanctum.isOpen(), true, 'First Escape while popover is open must NOT close Sanctum');
    Sanctum.handleKeyDown({ key: 'Escape', preventDefault() { prevented++; } });
    assert.strictEqual(Sanctum.isOpen(), false, 'Second Escape must close Sanctum');
    assert.strictEqual(prevented, 2, 'Both Escape presses must call preventDefault');

    // 4. CSS contracts: mobile realm-pill transparent .rp-info, balanced 3-col mobile action bar (Hero 2 cols + More col 3), accessible 11px 18/xx stat fit & banner clearance
    const w7Css = readPublic('css/wave7-ui-overhaul.css');
    assert.ok(/@media\s*\(max-width:\s*960px\)[\s\S]{0,160}#main-menu-overlay\s+\.realm-pill-btn\s+\.rp-info\s*\{[^}]*background:\s*transparent/i.test(w7Css),
        'wave7-ui-overhaul.css must reset mobile .realm-pill-btn .rp-info background to transparent');
    const slCss = readPublic('css/sightline-polish.css');
    assert.ok(slCss.includes('grid-column:1 / 3') && slCss.includes('#btn-action-more') && slCss.includes('grid-column:3 / 4'),
        'sightline-polish.css mobile action bar must pair #btn-hero-action (cols 1-2) and #btn-action-more (col 3) on row 1 to eliminate orphan More row');
    assert.ok(/#char-panel\s+#stats-strip\s+\.stat-value\s*\{[^}]*font-size:\s*11px[^}]*text-overflow:\s*clip/i.test(slCss),
        'sightline-polish.css must keep accessible 11px #stats-strip .stat-value with non-truncating clip');

    // 5. #btn-pause-audio-mixer registered in index.html, app.js (AUDIO_CFG_BTN_IDS + 3 outside-dismiss guards), and input.js
    const htmlSrc = readPublic('index.html');
    const appSrc = readPublic('js/app.js');
    const inputSrc = readPublic('js/input.js');
    const hudSrc = readPublic('js/hud.js');
    assert.ok(htmlSrc.includes('id="btn-pause-audio-mixer"'), 'index.html must include #btn-pause-audio-mixer');
    assert.ok(appSrc.includes("'btn-pause-audio-mixer'"), 'app.js AUDIO_CFG_BTN_IDS must include btn-pause-audio-mixer');
    assert.ok((appSrc.match(/#btn-pause-audio-mixer/g) || []).length >= 3, 'app.js outside-dismiss guards must all include #btn-pause-audio-mixer');
    assert.ok(inputSrc.includes("'btn-pause-audio-mixer'"), 'input.js _dismissQuickVolumePopover must reset btn-pause-audio-mixer');

    // 6. Zero UI-DARK-01 raw emojis / Sil-Q tofu glyphs in app.js, hud.js, and input.js context pills
    assert.ok(!appSrc.includes('📈 Spend Skill XP') && !appSrc.includes('🌟 SIL-Q') && !appSrc.includes('🧭 3D:') && !appSrc.includes('⚡ Local [0ms]'),
        'app.js must not contain raw Sil-Q/compass/bolt emojis');
    assert.ok(!hudSrc.includes('⚡ Local [0ms]') && !hudSrc.includes('☀️ Daylight') && !hudSrc.includes('⚡ Spd'),
        'hud.js must not contain raw bolt/sun emojis in ping/footer');
    assert.ok(!inputSrc.includes("icon: '💬'") && !inputSrc.includes("icon: '⛲'") && !inputSrc.includes("icon: '🧪'"),
        'input.js context tile pills must use pure-DOM SVG icons instead of raw emojis');

    // 7. dungeon3d.js ensureLevelReady detects canonical 0x11/0x12/0x13/0x14 magma/quartz feature IDs (fixes DL1 vein preload)
    const d3dSrc = readPublic('js/dungeon3d.js');
    assert.ok(d3dSrc.includes("hx === '12' || hx === '14'") && d3dSrc.includes("hx === '11' || hx === '13'"),
        'dungeon3d.js ensureLevelReady must check canonical Angband magma (11/13) and quartz (12/14) hex feature codes');
}

async function wave6_sweep11_npc_idle_nameplates_and_kits() {
    // 1. Sweep 11 [YASD-W4-H1]: zero emojis in live ChronicleManager badges/toasts/encounter cards & JP->EN label reset
    const cmSrc = readPublic('js/chronicle/chronicle-manager.js');
    const cmLines = cmSrc.split(/\r?\n/);
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    for (const [start, end] of [[2065, 2115], [2855, 2950], [4475, 4550], [5120, 5500]]) {
        for (let ln = start; ln <= end && ln <= cmLines.length; ln++) {
            const line = cmLines[ln - 1];
            if (/^\s*\/\//.test(line)) continue;
            assert.ok(!emojiRe.test(line), `chronicle-manager.js:${ln} must not contain raw emoji: ${line.trim()}`);
        }
    }
    // Execute real ChronicleManager.prototype.showEntityPopover in jp then en modes to prove runtime JP -> EN reset
    const mockVoiceBtn = { innerHTML: '', style: {}, onclick: null };
    const mockVowBtn = { innerHTML: '', textContent: '', style: {}, onclick: null };
    const mockChatBtn = { innerHTML: '', style: {}, onclick: null };
    const mockPopover = {
        style: {},
        classList: { toggle() {}, remove() {}, add() {} },
        getBoundingClientRect: () => ({ width: 260, height: 180 })
    };
    const cmWin = { innerWidth: 1440, innerHeight: 900, __langMode: 'jp' };
    const { ctx: cmCtx } = loadModuleInVm('js/chronicle/chronicle-manager.js', {
        document: {
            getElementById(id) {
                if (id === 'inspect-popover-vow-btn') return mockVowBtn;
                if (id === 'inspect-popover-parley-btn') return { style: {} };
                return null;
            }
        },
        window: cmWin
    });
    const CMClass = vm.runInContext('ChronicleManager', cmCtx);
    const mockCm = {
        currentHero: { depth: 0, x: 5, y: 5 },
        isStandalone: false,
        visible: false,
        inspectPopover: mockPopover,
        inspectVoiceBtn: mockVoiceBtn,
        inspectChatBtn: mockChatBtn,
        escapeHtml: (s) => String(s || ''),
        getActiveRealm: () => 'hengband',
        getLanguageMode: () => cmWin.__langMode,
        _buildCoreMonsterInspection: () => ({
            badge: 'o', name: 'Orc', pillClass: 'inspect-popover-pill', pillText: 'Hostile',
            showHp: true, hpPct: 100, hpText: '10/10', prose: 'An orc.', tactics: '', chatBtnLabel: 'Chronicle'
        })
    };
    CMClass.prototype.showEntityPopover.call(mockCm, 'monster', { name: 'Orc', glyph: 'o' }, 400, 300);
    assert.ok(mockVoiceBtn.innerHTML.includes('朗読') && mockVowBtn.innerHTML.includes('誓い'),
        `JP mode must render Japanese labels, got voice=${mockVoiceBtn.innerHTML}, vow=${mockVowBtn.innerHTML}`);
    cmWin.__langMode = 'en';
    CMClass.prototype.showEntityPopover.call(mockCm, 'monster', { name: 'Orc', glyph: 'o' }, 400, 300);
    assert.ok(mockVoiceBtn.innerHTML.includes('Listen') && !mockVoiceBtn.innerHTML.includes('朗読'),
        `EN mode after JP must reset inspectVoiceBtn to Listen, got ${mockVoiceBtn.innerHTML}`);
    assert.ok(mockVowBtn.innerHTML.includes('Vow') && !mockVowBtn.innerHTML.includes('誓い') && !emojiRe.test(mockVowBtn.innerHTML),
        `EN mode after JP must reset vowBtn to emoji-free Vow, got ${mockVowBtn.innerHTML}`);
    const hudSrc = readPublic('js/hud.js');
    assert.ok(!hudSrc.includes('📜 LOG') && !hudSrc.includes('📜 ログ') && !hudSrc.includes('🎲 Reroll') && !hudSrc.includes('🛠 Custom') && !hudSrc.includes('🕹︎ D-Pad'),
        'hud.js must not contain raw scroll/die/wrench/joystick emojis in HUD chrome');

    // 2. Sweep 11 [YASD-W4-M2] + Wave 6B desktop LOG clearance in sightline-polish.css (scoped selectors, zero tautology)
    const slCss = readPublic('css/sightline-polish.css');
    const mobToastMatch = slCss.match(/body\s+\.realm-toast,\s*\.realm-toast\s*\{([^}]*)\}/);
    assert.ok(mobToastMatch, 'Must find mobile portrait .realm-toast rule');
    const portTop = Number((mobToastMatch[1].match(/top:\s*calc\((\d+)px/) || [])[1] || 0);
    assert.ok(portTop >= 188, `Mobile portrait .realm-toast top must be >= 188px to clear 182px #minimap-window, got ${portTop}`);
    assert.ok(/orientation:\s*landscape[\s\S]{0,1400}#app-container\s+\.realm-toast,\s*body\s+\.realm-toast,\s*body\s+\.realm-toast\.show,\s*\.realm-toast,\s*\.realm-toast\.show\s*\{/m.test(slCss),
        'Landscape mobile media query must include body .realm-toast.show selector to beat .realm-toast.show (0,2,0) specificity');
    const desktopLogMatches = slCss.match(/#app-container\s+#message-feed-window[^{]*\{[^}]*width:\s*clamp\([^\n;]+,\s*(\d+)px\);/g) || [];
    assert.ok(desktopLogMatches.length >= 2, `Expected scoped desktop #message-feed-window clamp rules, found ${desktopLogMatches.length}`);
    for (const rule of desktopLogMatches) {
        const maxPx = Number((rule.match(/,\s*(\d+)px\);/) || [])[1] || 999);
        assert.ok(maxPx <= 340, `Desktop #message-feed-window max width must be <= 340px to clear 1-tile nameplates, got ${maxPx}px`);
    }

    // 3. Sweep 11 [YASD-W4-M3]: Dungeon3DRealmKits disposes source gltf.scene geometries, unused materials & unused textures while preserving cloned mat textures, AND disposes late in-flight assets after dispose(d3d)
    const threeModPath = path.join(ROOT, 'node_modules', 'three', 'build', 'three.module.js');
    let RealThree;
    if (fs.existsSync(threeModPath)) {
        RealThree = await import(require('url').pathToFileURL(threeModPath).href);
    } else {
        const tCtx = { console, Math, Float32Array, Uint16Array, Uint8Array, Int16Array, Int8Array, Int32Array, Uint32Array, ArrayBuffer, DataView, Object, Array, Number, String, Boolean, Map, Set, WeakMap, Error, RegExp };
        tCtx.window = tCtx; tCtx.self = tCtx; tCtx.globalThis = tCtx;
        vm.runInNewContext(readPublic('js/vendor/three.min.js'), tCtx, { filename: 'js/vendor/three.min.js' });
        RealThree = tCtx.THREE;
    }
    const { exports: Kits } = loadModuleInVm('js/dungeon3d-realm-kits.js', { THREE: RealThree });
    let geoDisposed = 0, usedTexDisposed = 0, unusedTexDisposed = 0, srcMatDisposed = 0, unusedMatDisposed = 0;
    const sharedColorTex = { dispose() { usedTexDisposed++; } };
    const extraUnusedTex = { dispose() { unusedTexDisposed++; } };
    const srcUsedMat = {
        map: sharedColorTex,
        clone() { return { map: this.map, color: new RealThree.Color(), dispose() {} }; },
        dispose() { srcMatDisposed++; }
    };
    const srcUnusedMat = {
        map: extraUnusedTex,
        dispose() { unusedMatDisposed++; }
    };
    const srcGeo1 = new RealThree.BufferGeometry();
    srcGeo1.setAttribute('position', new RealThree.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
    const origDispose1 = srcGeo1.dispose.bind(srcGeo1);
    srcGeo1.dispose = () => { geoDisposed++; origDispose1(); };
    const srcGeo2 = new RealThree.BufferGeometry();
    srcGeo2.setAttribute('position', new RealThree.BufferAttribute(new Float32Array([0, 0, 0, 0, 1, 0, 0, 0, 1]), 3));
    const origDispose2 = srcGeo2.dispose.bind(srcGeo2);
    srcGeo2.dispose = () => { geoDisposed++; origDispose2(); };
    const fakeScene = {
        updateMatrixWorld() {},
        traverse(cb) {
            cb({ isMesh: true, geometry: srcGeo1, material: srcUsedMat, matrixWorld: new RealThree.Matrix4() });
            cb({ isMesh: true, geometry: srcGeo2, material: srcUnusedMat, matrixWorld: new RealThree.Matrix4() });
        }
    };
    const fakeD3dKit = {
        _getGltfLoader() {
            return { load(_u, onLoad) { onLoad({ scene: fakeScene }); } };
        }
    };
    const loaded = await Kits.loadKitPbrAsset(fakeD3dKit, '/assets/models/test_kit.glb');
    assert.ok(loaded && loaded.geo && loaded.mat, 'loadKitPbrAsset must return merged geo and cloned mat');
    assert.strictEqual(geoDisposed, 2, `Both source geometries must be disposed after merge, got ${geoDisposed}`);
    assert.strictEqual(srcMatDisposed, 1, `Original uncloned source material must be disposed, got ${srcMatDisposed}`);
    assert.strictEqual(unusedMatDisposed, 1, `Unused source material must be disposed, got ${unusedMatDisposed}`);
    assert.strictEqual(unusedTexDisposed, 1, `Unused source texture must be disposed, got ${unusedTexDisposed}`);
    assert.strictEqual(usedTexDisposed, 0, `Texture shared by preserved cloned material must NOT be disposed, got ${usedTexDisposed}`);

    // Verify in-flight race: if dispose(d3d) clears _realmKitState before load resolves, late merged geometry is immediately disposed
    let lateResolveCb = null;
    let lateSrcGeoDisposed = 0;
    const raceD3d = {
        _getGltfLoader() {
            return { load(_u, onLoad) { lateResolveCb = onLoad; } };
        }
    };
    const raceP = Kits.syncWallFixture(raceD3d, 'iron_cresset');
    Kits.dispose(raceD3d);
    const raceGeo = new RealThree.BufferGeometry();
    raceGeo.setAttribute('position', new RealThree.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
    raceGeo.dispose = () => { lateSrcGeoDisposed++; };
    if (lateResolveCb) {
        lateResolveCb({ scene: { updateMatrixWorld() {}, traverse(cb) { cb({ isMesh: true, geometry: raceGeo, material: null, matrixWorld: new RealThree.Matrix4() }); } } });
    }
    const raceRes = await raceP;
    assert.strictEqual(raceRes, false, 'Late-resolving fixture after dispose(d3d) must return false');
    assert.strictEqual(lateSrcGeoDisposed, 1, 'Source geometry from late-resolving fixture must be disposed');

    // 4. Wave 6A & 6B using real Three.js math (real Vector3/Quaternion/Bone/PerspectiveCamera)
    const { exports: Tactical } = loadModuleInVm('js/dungeon3d-tactical.js', {
        THREE: RealThree,
        document: {
            getElementById(id) {
                if (id !== 'message-feed-window') return null;
                return {
                    classList: { contains: () => false },
                    getBoundingClientRect: () => ({ left: 296, top: 620, right: 780, bottom: 740, width: 484, height: 120 })
                };
            }
        }
    });

    // 4a. Unarmed idle humanoid with flared A-pose arms (~45 deg out) gets smoothly relaxed downward
    const rootGroup = new RealThree.Group();
    const upperL = new RealThree.Bone(); upperL.position.set(0.18, 1.35, 0);
    const lowerL = new RealThree.Bone(); lowerL.position.set(0.22, -0.22, 0); // 45 deg outward A-pose
    const handL = new RealThree.Bone(); handL.position.set(0.18, -0.22, 0);
    upperL.add(lowerL); lowerL.add(handL);
    const upperR = new RealThree.Bone(); upperR.position.set(-0.18, 1.35, 0);
    const lowerR = new RealThree.Bone(); lowerR.position.set(-0.22, -0.22, 0);
    const handR = new RealThree.Bone(); handR.position.set(-0.18, -0.22, 0);
    upperR.add(lowerR); lowerR.add(handR);
    const spine = new RealThree.Bone();
    rootGroup.add(spine); rootGroup.add(upperL); rootGroup.add(upperR);
    rootGroup.updateMatrixWorld(true);

    const npcEntity = {
        templateKey: 'char_female_peasant',
        modelTemplateKey: 'char_female_peasant',
        _mixer: {},
        _activeAnimState: 'idle',
        _heldAttachments: [],
        _bobPhase: 0.4,
        monsterData: { race: 'Lamp-Oracle' },
        creatureMesh: rootGroup,
        _rigBones: { upperarm_l: upperL, lowerarm_l: lowerL, hand_l: handL, upperarm_r: upperR, lowerarm_r: lowerR, hand_r: handR, spine_01: spine }
    };
    const p0 = new RealThree.Vector3(), p1 = new RealThree.Vector3();
    upperL.getWorldPosition(p0); lowerL.getWorldPosition(p1);
    const beforeDirL = p1.clone().sub(p0).normalize();
    assert.ok(beforeDirL.y > -0.80, `Precondition: flared A-pose armL.y should be > -0.80, got ${beforeDirL.y}`);
    const didRelax = Tactical.relaxUnarmedHumanoidIdlePose({}, npcEntity, 1000);
    assert.strictEqual(didRelax, true, 'relaxUnarmedHumanoidIdlePose must relax flared unarmed idle humanoid');
    rootGroup.updateMatrixWorld(true);
    upperL.getWorldPosition(p0); lowerL.getWorldPosition(p1);
    const afterDirL = p1.clone().sub(p0).normalize();
    assert.ok(afterDirL.y < -0.92, `Relaxed armL.y must hang naturally below -0.92, got ${afterDirL.y}`);

    // Skip walking, attacking, sleeping, and fully armed humanoids
    npcEntity._activeAnimState = 'walk';
    assert.strictEqual(Tactical.relaxUnarmedHumanoidIdlePose({}, npcEntity, 1000), false, 'Must skip walking NPCs');
    npcEntity._activeAnimState = 'idle';
    npcEntity.isAsleep = true;
    assert.strictEqual(Tactical.relaxUnarmedHumanoidIdlePose({}, npcEntity, 1000), false, 'Must skip sleeping NPCs');
    npcEntity.isAsleep = false;
    npcEntity._heldAttachments = [{ role: 'weapon', bone: handR }, { role: 'shield', bone: handL }];
    assert.strictEqual(Tactical.relaxUnarmedHumanoidIdlePose({}, npcEntity, 1000), false, 'Must skip weapon+shield armed humanoids');

    // 4b. Wave 6B nameplate adaptive readability scaling & LOG HUD non-overlap lift
    const cam = new RealThree.PerspectiveCamera(60, 1440 / 900, 0.1, 100);
    cam.position.set(0, 1.35, 0);
    cam.lookAt(0, 1.25, -5);
    cam.updateMatrixWorld(true);
    cam.updateProjectionMatrix();
    const d3dNp = {
        camera: cam,
        renderer: { domElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1440, height: 900 }) } }
    };
    const petNp = { visible: true, _baseScaleW: 0.68, _baseScaleH: 0.19, scale: new RealThree.Vector3(0.68, 0.19, 1), position: new RealThree.Vector3(0, 0.65, 0) };
    const farNp = { visible: true, _baseScaleW: 0.68, _baseScaleH: 0.19, scale: new RealThree.Vector3(0.68, 0.19, 1), position: new RealThree.Vector3(0, 1.9, 0) };
    const petEnt = { position: new RealThree.Vector3(0, 0, -2.2), modelHeight: 0.55, nameplate: petNp };
    const farEnt = { position: new RealThree.Vector3(0, 0, -8.25), modelHeight: 1.66, nameplate: farNp };
    Tactical.updateNameplatePresentation(d3dNp, [
        { entity: petEnt, dist: 2.2 },
        { entity: farEnt, dist: 8.25 }
    ], 1000);
    // Pet nameplate overlaps logRect top=620 at y=0.76 -> must be lifted cleanly above baseY=0.76
    assert.ok(petNp.position.y > 0.85, `Short 1-tile pet nameplate colliding with LOG rect must lift cleanly above 0.85m, got ${petNp.position.y}`);
    assert.ok(petNp.scale.x <= 0.68, `Close 2.2m nameplate should clamp scale <= 1.0x (0.68), got ${petNp.scale.x}`);
    // Far 8.25m NPC nameplate must scale up adaptively for readability (> 1.6x base)
    assert.ok(farNp.scale.x > 0.68 * 1.6, `Distant 8.25m NPC nameplate must scale up > 1.6x for legibility, got ${(farNp.scale.x / 0.68).toFixed(2)}x`);
}

function sweep13_fow_vein_mobile_sanctum_and_emoji_audit() {
    // 1. [YASD-W5-H1] GPU FoW must NOT be bypassed by KTX2 vein diffuseColor.rgb overwrite in <roughnessmap_fragment>
    const MockThree = createMockThree();
    const { exports: FowTex } = loadModuleInVm('js/dungeon3d-fow-tex.js', { THREE: MockThree });
    const fowGlsl = FowTex.getColorApplyGlsl();
    assert.ok(fowGlsl.includes('vec3 yasdFowTint = vec3(1.0);') && fowGlsl.includes('diffuseColor.rgb *= yasdFowTint;'),
        'dungeon3d-fow-tex.js getColorApplyGlsl must persist vec3 yasdFowTint for downstream vein/surface passes');
    const { exports: Tactical } = loadModuleInVm('js/dungeon3d-tactical.js', {
        THREE: MockThree,
        window: { Dungeon3DFowTex: FowTex }
    });
    const fakeVeinMat = { roughnessMap: { _isKtx2: true }, userData: {}, color: { setRGB() {} }, onBeforeCompile: null };
    Tactical.applyWorldPbrShader({}, fakeVeinMat, 'vein', 0);
    const shader = {
        uniforms: {},
        vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>',
        fragmentShader: '#include <uv_pars_fragment>\n#include <logdepthbuf_fragment>\n#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\n#include <normal_fragment_maps>\n#include <emissivemap_fragment>\n#include <lights_fragment_end>\n#include <opaque_fragment>'
    };
    fakeVeinMat.onBeforeCompile(shader);
    assert.ok(shader.fragmentShader.includes('diffuseColor.rgb = veinAlbedo * mix(0.62, 1.0, borderM) * yasdInstShade * antiTileTone * yasdPomShadow * yasdFowTint;'),
        'KTX2 vein fragment shader must multiply veinAlbedo diffuseColor.rgb by yasdFowTint so unseen/remembered veins respect GPU FoW');

    // 2. [YASD-W5-M1] Collapsed mobile portrait action bar capped <= 5 buttons (<= 2 rows = 103px, top <= 109px < 114px #touch-controls & 118px #ftue-coachmark-pill)
    const slCss = readPublic('css/sightline-polish.css');
    const mobBarMatch = slCss.match(/#app-container\s+#action-bar:not\(\.drawer-open\)\s+:is\(([^)]+)\)\s*\{/);
    assert.ok(mobBarMatch, 'Must find collapsed mobile #action-bar :is(...) rule');
    const mobBtns = mobBarMatch[1].split(',').map((s) => s.trim()).filter(Boolean);
    assert.ok(mobBtns.length <= 5, `Collapsed mobile #action-bar must show <= 5 buttons (2 rows max, <=109px) to clear #touch-controls (114px) & #ftue-coachmark-pill (118px), got ${mobBtns.length}: ${mobBtns.join(', ')}`);

    // 3. [YASD-W5-M2] Broad UI-DARK-01 emoji guard on input.js context pills/tooltips/stair buttons and hud.js subMeta/footer/chrome
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    const inputLines = readPublic('js/input.js').split(/\r?\n/);
    for (let ln = 720; ln <= 815 && ln <= inputLines.length; ln++) {
        const line = inputLines[ln - 1];
        if (/^\s*\/\//.test(line)) continue;
        assert.ok(!emojiRe.test(line), `input.js:${ln} must not contain raw emoji: ${line.trim()}`);
    }
    const hudLines = readPublic('js/hud.js').split(/\r?\n/);
    for (const [s, e] of [[1500, 1605], [1970, 1985], [2120, 2165]]) {
        for (let ln = s; ln <= e && ln <= hudLines.length; ln++) {
            const line = hudLines[ln - 1];
            if (/^\s*\/\//.test(line)) continue;
            assert.ok(!emojiRe.test(line), `hud.js:${ln} must not contain raw emoji: ${line.trim()}`);
        }
    }

    // 4. [YASD-W5-L1] sanctum-ui.js guards :popover-open matches() when older browsers throw SyntaxError
    const mkEl = (tag) => {
        const cls = new Set();
        return {
            tagName: String(tag || 'div').toUpperCase(),
            style: {},
            dataset: {},
            children: [],
            classList: { add: (...a) => a.forEach((c) => cls.add(c)), remove: (...a) => a.forEach((c) => cls.delete(c)), toggle: (c, f) => (f === undefined ? (cls.has(c) ? cls.delete(c) : cls.add(c)) : (f ? cls.add(c) : cls.delete(c))), contains: (c) => cls.has(c) },
            setAttribute() {}, getAttribute: () => null, removeAttribute() {},
            addEventListener() {}, removeEventListener() {},
            appendChild(c) { this.children.push(c); return c; },
            replaceChildren(...a) { this.children = a; },
            querySelector: () => null, querySelectorAll: () => [],
            focus() {}, blur() {}, close() {}, showModal() {}
        };
    };
    const throwingQvp = mkEl('div');
    throwingQvp.matches = () => { throw new SyntaxError("Failed to execute 'matches': ':popover-open' is not a valid selector."); };
    let dismissCount = 0;
    const mockDoc = {
        activeElement: null,
        body: mkEl('body'),
        getElementById: (id) => (id === 'quick-volume-popover' ? throwingQvp : null),
        createElement: (t) => mkEl(t),
        createElementNS: (_n, t) => mkEl(t),
        createTextNode: (t) => ({ textContent: String(t || '') }),
        querySelector: () => null,
        querySelectorAll: () => []
    };
    const { exports: Sanctum } = loadModuleInVm('js/sanctum-ui.js', {
        document: mockDoc,
        window: {
            __app: { hideQuickVolumePopover: () => { dismissCount++; throwingQvp.classList.add('hidden'); } },
            addEventListener() {}
        }
    });
    Sanctum.show({ player: { name: 'Hero', hp: 10, maxHp: 10, inventory: [], equipment: [] } }, 'angband', null, 'gear', 'pack');
    assert.doesNotThrow(() => Sanctum.handleKeyDown({ key: 'Escape', preventDefault() {} }),
        'Sanctum Escape must catch SyntaxError from unsupported :popover-open selector');
    assert.strictEqual(dismissCount, 1, 'Sanctum Escape must still fall back to !hidden check and dismiss popover');
    assert.strictEqual(Sanctum.isOpen(), true, 'Sanctum must stay open on first Escape while popover was visible');
}

async function runAll() {
    console.log('=== YASD 3D v14.6 Visual & HUD Regression Suite ===');
    runNamedTest(fow_wall_floor_and_monster_rim);
    runNamedTest(threat_roster_non_overlap_and_paperdoll_focus);
    runNamedTest(unseen_fow_stays_zero);
    runNamedTest(lights_dispose_pruning_and_zero_gc_pools);
    runNamedTest(threat_roster_mount_safecss_and_dispose);
    runNamedTest(v2_pipeline_dispose_clears_scene_environment);
    await asyncRunNamedTest(sweep3_and_m1_fow_paperdoll_vfx_css_tactical);
    runNamedTest(wave4_r128_kit_norm_fow_x4000_toast_and_chronicle_polish);
    runNamedTest(wave5_veins_portal_sanctum_mobile_and_emoji_polish);
    await asyncRunNamedTest(wave6_sweep11_npc_idle_nameplates_and_kits);
    runNamedTest(sweep13_fow_vein_mobile_sanctum_and_emoji_audit);
    console.log(`ALL ${passedTests}/${totalTests} v14.6 visual & HUD checks PASSED.`);
}

runAll().catch((err) => {
    console.error('Visual & HUD test run failed:', err && err.message ? err.message : err);
    process.exit(1);
});
