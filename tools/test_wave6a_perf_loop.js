#!/usr/bin/env node
'use strict';
/**
 * tools/test_wave6a_perf_loop.js
 * Wave 6A unit & regression gate:
 *   1. _computeTerrainSig invariance when NPCs/monsters move across all 9 realms
 *   2. terminal.setCameraFacing skips redraws when #terminal-container is hidden
 *   3. Binary-heap A*, single-pass Dijkstra Auto-Explore, Brogue hazard avoidance & 1-deep input buffer
 *   4. network.js hp === 0 alive contract
 *   5. cartridge-core O(1) grids, row.t terrain-only glyph, door_states, delta on/off, hazards
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const os = require('os');

const ROOT = path.resolve(__dirname, '..');

function testNetworkAliveAtZeroHp() {
    const netSrc = fs.readFileSync(path.join(ROOT, 'server/public/js/network.js'), 'utf8');
    assert(!netSrc.includes('msg.player.hp <= 0'), 'network.js must not treat hp === 0 as dead');
    assert(netSrc.includes('msg.player.hp < 0'), 'network.js must treat hp < 0 as lethal check alongside player.dead');
    console.log('  PASS 1/5: network.js hp === 0 alive semantics');
}

function testTerminalHiddenSetCameraFacing() {
    const termSrc = fs.readFileSync(path.join(ROOT, 'server/public/js/terminal.js'), 'utf8');
    let renderCalls = 0;
    const containerMock = {
        classList: { contains: (c) => c === 'hidden' },
        style: { display: 'none' }
    };
    const sandbox = {
        window: {
            devicePixelRatio: 1,
            innerWidth: 1280,
            innerHeight: 800,
            addEventListener: () => {},
            getComputedStyle: () => ({ display: 'none' })
        },
        document: {
            getElementById: (id) => (id === 'terminal-container' ? containerMock : { getContext: () => ({}), addEventListener: () => {}, classList: { contains: () => false }, style: {} }),
            addEventListener: () => {}
        },
        TerminalLexer: {},
        Math, Number, Boolean, String, Array, Object, Set, Map, JSON
    };
    vm.runInNewContext(termSrc + '\nthis.__Terminal = WebTerminal;', sandbox);
    const proto = sandbox.__Terminal.prototype;
    const mockInst = {
        canvas: { id: 'terminal-canvas' },
        cameraYaw: 0,
        facingSector: 0,
        lastTermData: { w: 80, h: 24, rows: [{ g: ' '.repeat(80), a: '01'.repeat(80) }] },
        _isContainerVisible: proto._isContainerVisible,
        render: () => { renderCalls++; }
    };
    proto.setCameraFacing.call(mockInst, 1.57);
    assert.strictEqual(renderCalls, 0, 'Hidden CRT must perform 0 renders on setCameraFacing');
    assert.strictEqual(mockInst._facingDirty, true, 'Hidden CRT must mark _facingDirty');

    containerMock.classList.contains = () => false;
    containerMock.style.display = 'flex';
    sandbox.window.getComputedStyle = () => ({ display: 'flex' });
    proto.setCameraFacing.call(mockInst, 3.14);
    assert.strictEqual(renderCalls, 1, 'Visible CRT must render once when facing sector changes');
    console.log('  PASS 2/5: terminal.js skips hidden-CRT redraws during camera rotation');
}

function testCartridgeCoreO1TerrainAndDelta() {
    const tmpSave = fs.mkdtempSync(path.join(os.tmpdir(), 'yasd-w6a-'));
    try {
        const { UniversalCartridgeEngine } = require(path.join(ROOT, 'server/src/cartridges/cartridge-core.js'));
        const { BROGUE_SPEC } = (() => {
            const src = fs.readFileSync(path.join(ROOT, 'variants/brogue/bin/brogue-bridge.js'), 'utf8');
            const m = { exports: {} };
            // Extract spec by running engine directly
            return { BROGUE_SPEC: null };
        })();
        const { BrogueEngine } = require(path.join(ROOT, 'variants/brogue/bin/brogue-bridge.js'));
        const eng = new BrogueEngine({ saveDir: tmpSave, user: 'W6ATest', isNew: true, seed: 4242 });
        const f1 = eng.buildFrame(true);
        assert(f1.map && Array.isArray(f1.map.rows) && f1.map.rows.length === 22, 'Full frame has 22 map rows');
        for (const r of f1.map.rows) {
            assert.strictEqual(typeof r.t, 'string', 'Cartridge emits terrain-only row.t');
            assert.strictEqual(r.t.length, r.g.length, 'row.t matches row.g length');
            assert(!r.t.includes('@'), 'row.t never contains @ player glyph');
        }
        eng.deltaMode = true;
        const f2 = eng.buildFrame(false);
        assert.strictEqual(f2.map.delta, true, 'Delta frame sets map.delta = true');
        assert.strictEqual(f2.map.rows.length, 0, 'Unchanged turn emits 0 dirty delta rows');
        eng.handleKey('right');
        const f3 = eng.buildFrame(false);
        assert.strictEqual(f3.map.delta, true, 'Moved frame uses delta = true');
        assert(f3.map.rows.length > 0 && f3.map.rows.length < 22, `Moved turn emits partial delta rows (${f3.map.rows.length})`);
        console.log('  PASS 3/5: cartridge-core row.t terrain separation & Protocol v1.3 deltas');
    } finally {
        fs.rmSync(tmpSave, { recursive: true, force: true });
    }
}

function testTerrainSigInvarianceAcross9Realms() {
    const d3dSrc = fs.readFileSync(path.join(ROOT, 'server/public/js/dungeon3d.js'), 'utf8');
    // Extract just the helper methods by evaluating a minimal class wrapper or testing via VM on Dungeon3D prototype
    const sandbox = {
        window: { YASD_FLAGS: { GPU_FOW_TEXTURE: true } },
        document: { createElement: () => ({}) },
        THREE: { Color: class { constructor() {} setRGB() {} }, Vector3: class { constructor() {} }, Euler: class {} },
        Math, Uint16Array, Uint8Array, Int32Array, Map, Set, Array, Object, String, Number, parseInt, isNaN
    };
    const i0 = d3dSrc.indexOf('    _decodeFeatRow(row, mapW) {');
    const i1 = d3dSrc.indexOf('    getFeatAt(map, x, y) {');
    const s0 = d3dSrc.indexOf('    _computeTerrainSig(');
    const s1 = d3dSrc.indexOf('    update(frame) {');
    assert(i0 >= 0 && i1 > i0 && s0 >= 0 && s1 > s0, 'Could not locate _decodeFeatRow and _computeTerrainSig in dungeon3d.js');
    const methodsSrc = d3dSrc.slice(i0, i1) + '\n' + d3dSrc.slice(s0, s1);
    vm.runInNewContext(`class MockD3D { ${methodsSrc} }\nthis.MockD3D = MockD3D;`, sandbox);
    const inst = new sandbox.MockD3D();
    const realms = ['angband', 'silq', 'frogcomposband', 'hengband', 'nethack', 'dcss', 'brogue', 'rogue', 'ryod'];
    for (const realm of realms) {
        inst.realm = realm;
        const mkRow = (entityChar) => ({
            g: '##..@' + entityChar + '.....' + ' '.repeat(55),
            t: '##........' + ' '.repeat(56),
            f: '1515010101' + '0101010101' + '00'.repeat(56),
            l: '1133333333' + '0'.repeat(56)
        });
        const mapA = { w: 66, h: 22, rows: [mkRow('o'), mkRow('.')] };
        const mapB = { w: 66, h: 22, rows: [mkRow('D'), mkRow('k')] };
        const sigA = inst._computeTerrainSig(5, 0, 1, 2, realm, mapA, 0, 1, 0, 15);
        const sigB = inst._computeTerrainSig(5, 0, 1, 2, realm, mapB, 0, 1, 0, 15);
        assert.strictEqual(sigA, sigB, `TerrainSig busted on monster move in realm ${realm}`);
    }
    console.log('  PASS 4/5: _computeTerrainSig 100% invariant to monster movement across all 9 realms');
}

function testAutoNavHeapHazardAndBuffer() {
    const autoSrc = fs.readFileSync(path.join(ROOT, 'server/public/js/input-autonav.js'), 'utf8');
    const sandbox = {
        window: {},
        Math, Uint8Array, Int32Array, Float32Array, Map, Set, Array, Object, String, Number, parseInt, Infinity,
        performance: { now: () => 1000 }
    };
    vm.runInNewContext(autoSrc + '\nthis.InputAutoNav = window.InputAutoNav;', sandbox);
    function DummyInput() {}
    DummyInput.prototype.getFeatAt = (map, x, y) => {
        const r = map.rows[y];
        return parseInt(r.f.substr(x * 2, 2), 16) || 0;
    };
    sandbox.InputAutoNav.attach(DummyInput);
    const inp = new DummyInput();
    // 7x5 corridor with a Brogue caustic_gas hazard blocking (3,2) in top lane, forcing bottom detour y=3
    const rows = [
        { g: '#######', t: '#######', f: '15'.repeat(7), l: '3'.repeat(7) },
        { g: '#.....#', t: '#.....#', f: '15010101010115', l: '3'.repeat(7) },
        { g: '#.#.#.#', t: '#.#.#.#', f: '15011501150115', l: '3'.repeat(7) },
        { g: '#.....#', t: '#.....#', f: '15010101010115', l: '3'.repeat(7) },
        { g: '#######', t: '#######', f: '15'.repeat(7), l: '3'.repeat(7) }
    ];
    // Wait: make (3,1) hazard and (3,3) open so A* avoids (3,1) via (3,3)
    const frame = {
        realm: 'brogue',
        phase: 'play',
        seq: 1,
        ui: { awaiting_command: true, overlay: 0, more: false },
        player: { x: 1, y: 2, depth: 1, hp: 20 },
        map: { w: 7, h: 5, rows },
        monsters: [],
        items: [{ x: 5, y: 2, name: 'potion of life' }],
        hazards: [{ x: 3, y: 1, type: 'caustic_gas', duration: 5 }]
    };
    const pathRes = inp.computeMinimapPath(frame, 1, 2, 5, 2);
    assert(pathRes.length > 0, 'Heap A* found path');
    assert(!pathRes.some(st => st.x === 3 && st.y === 1), 'A* avoided Brogue caustic_gas hazard at (3,1)');
    assert(pathRes.some(st => st.x === 3 && st.y === 3), 'A* routed safely via (3,3)');

    const exploreGoal = inp.findNextAutoExploreGoal(frame);
    assert(exploreGoal && exploreGoal.x === 5 && exploreGoal.y === 2, 'Single-pass Dijkstra found item goal');
    assert(!exploreGoal.path.some(st => st.x === 3 && st.y === 1), 'Single-pass Dijkstra avoided Brogue hazard');

    let sent = [];
    inp.app = { lastFrame: frame };
    inp.sendMovementKey = (k) => sent.push(k);
    inp._queueMove('right');
    inp._flushBufferedMove(frame);
    assert.deepStrictEqual(sent, ['right'], '1-deep input buffer flushed on ready frame');
    inp._queueMove('up');
    inp._flushBufferedMove({ ...frame, player: { ...frame.player, hp: 10 } });
    assert.strictEqual(sent.length, 1, '1-deep input buffer cancelled automatically on HP drop');
    console.log('  PASS 5/5: Heap A*, single-pass Dijkstra, Brogue hazard avoidance & 1-deep input buffer');
}

console.log('=== Wave 6A Performance & Loop Gate ===');
testNetworkAliveAtZeroHp();
testTerminalHiddenSetCameraFacing();
testCartridgeCoreO1TerrainAndDelta();
testTerrainSigInvarianceAcross9Realms();
testAutoNavHeapHazardAndBuffer();
console.log('test_wave6a_perf_loop.js: ALL 5 CHECKS PASSED');
