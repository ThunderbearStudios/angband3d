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
    }
    class Scene extends Object3D {}
    class Group extends Object3D {}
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
        dispose() { this.disposed = true; }
    }
    class Material {
        constructor(opts = {}) { Object.assign(this, opts); this.userData = {}; }
        dispose() { this.disposed = true; }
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
        PlaneGeometry: Geometry,
        CylinderGeometry: Geometry,
        TorusGeometry: Geometry,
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

console.log('=== YASD 3D v14.6 Visual & HUD Regression Suite ===');
runNamedTest(fow_wall_floor_and_monster_rim);
runNamedTest(threat_roster_non_overlap_and_paperdoll_focus);
runNamedTest(unseen_fow_stays_zero);
console.log(`ALL ${passedTests}/${totalTests} v14.6 visual & HUD checks PASSED.`);
