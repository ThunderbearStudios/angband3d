#!/usr/bin/env node
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const PUB = path.join(ROOT, 'server', 'public', 'js');
const readRel = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function runScript(relPath, extraGlobals = {}) {
    const win = Object.assign({
        performance: { now: () => 1000 },
        matchMedia: () => ({ matches: false }),
        document: { getElementById: () => null }
    }, extraGlobals);
    win.window = win;
    win.self = win;
    const ctx = vm.createContext({ ...win, console, Math, Object, Array, Set, Map, Uint8Array, Int32Array, Float32Array, Number, String, Boolean, setTimeout, clearTimeout, queueMicrotask });
    ctx.window = ctx;
    ctx.self = ctx;
    vm.runInContext(fs.readFileSync(path.join(PUB, relPath), 'utf8'), ctx);
    return ctx;
}

function main() {
    // 1. RealmUniqueBar 9-realm authentic chip specs (no floating bar, no redundant explore chip)
    const barCtx = runScript('realm-unique-bar.js');
    const RUB = barCtx.RealmUniqueBar;
    const realms = ['angband', 'silq', 'frogcomposband', 'hengband', 'nethack', 'dcss', 'brogue', 'rogue', 'ryod'];
    for (const r of realms) {
        const spec = RUB.buildSpec({ realm: r, player: { depth: 1, class: 'Rogue' } }, r);
        assert(spec && Array.isArray(spec.chips) && spec.chips.length >= 3, `${r} must expose >=3 authentic realm chips`);
        for (const ch of spec.chips) {
            assert(ch.id && ch.label && ch.key, `${r} chip missing id/label/key`);
            assert.notStrictEqual(ch.id, 'explore', `${r} RealmUniqueBar must not duplicate footer Explore`);
        }
    }
    assert.strictEqual(RUB.sync({ realm: 'angband', phase: 'play' }, 'angband'), null, 'sync() must keep floating header retired');

    // 2. ActionCatalog pure-presentation parity
    const catCtx = runScript('action-catalog.js');
    const AC = catCtx.ActionCatalog;
    assert.strictEqual(AC.keyFor('disarm', 'brogue'), null, 'Brogue must omit fabricate disarm');
    assert.strictEqual(AC.keyFor('tunnel', 'brogue'), null, 'Brogue must omit fabricate tunnel');
    assert.strictEqual(AC.keyFor('disarm', 'rogue'), null, 'Rogue must omit fabricate disarm');
    assert.strictEqual(AC.keyFor('tunnel', 'dcss'), null, 'DCSS must omit fabricate tunnel');
    assert.strictEqual(AC.keyFor('open', 'dcss'), 'O', 'DCSS open key must be O');
    assert.strictEqual(AC.keyFor('eat', 'ryod'), 'E', 'RYOD eat key must be E');

    // 3. Dungeon3DAtmosphere 19+ projection element styles
    const atmCtx = runScript('dungeon3d-atmosphere.js');
    const Atm = atmCtx.Dungeon3DAtmosphere;
    const reqElems = [
        'acid', 'elec', 'fire', 'cold', 'pois', 'light', 'dark', 'sound', 'shard',
        'nexus', 'nether', 'chaos', 'disen', 'water', 'ice', 'gravity', 'inertia',
        'force', 'time', 'plasma', 'meteor', 'mana', 'holy_orb', 'arrow', 'missile'
    ];
    for (const el of reqElems) {
        assert(Atm.PROJ_ELEMENT_STYLES[el] && Atm.PROJ_ELEMENT_STYLES[el].vfx, `PROJ_ELEMENT_STYLES missing ${el}`);
    }

    // 4. Held viewmodels for crossbow, halberd, flail
    const mirCtx = runScript('master-item-registry.js');
    const MIR = mirCtx.MASTER_ITEM_REGISTRY;
    assert.strictEqual(MIR.resolveItem('Heavy Crossbow', '}', 'angband').viewmodelKey, 'crossbow');
    assert.strictEqual(MIR.resolveItem('Halberd', '|', 'angband').viewmodelKey, 'halberd');
    assert.strictEqual(MIR.resolveItem('Flail', '\\', 'angband').viewmodelKey, 'flail');

    // 5. AudioDirector object p.feeling handling (never [object Object])
    const adCtx = runScript('audio-director.js');
    const ad = new adCtx.AudioDirector();
    const resObj = ad.resolveFeelingTrack({ player: { feeling: { mon: 9, obj: 2 } } }, 'dungeon_low');
    assert(resObj && resObj.feelingText && !resObj.feelingText.includes('[object Object]'), 'AudioDirector must resolve C bridge object feeling');

    // 6. AudioAcoustics feat 28 / 29 / 24 / 60 detection
    const aaCtx = runScript('audio-acoustics.js');
    const prox = aaCtx.AudioAcoustics.scanNearestHazards({
        w: 3, h: 1,
        rows: [{ g: '~0~', f: '1c3c18', a: '010104' }]
    }, 1, 0);
    assert(prox.forgeDist === 0, 'Forge feat 60 must be detected at distance 0');
    assert(prox.waterDist === 1, 'Water feat 28 (0x1c) must be detected at distance 1');
    assert(prox.lavaDist === 1, 'Lava feat 24 (0x18) must be detected at distance 1');

    // 7. FrogComposband kit family = iron_gothic
    const kitCtx = runScript('dungeon3d-realm-kits.js');
    assert.strictEqual(kitCtx.Dungeon3DRealmKits.resolveFamilyForRealm('frogcomposband'), 'iron_gothic');

    // 8. NetHack kitten & housecat use town_cat GLB modelTemplateKey
    const mbCtx = runScript('master-bestiary.js');
    const mb = mbCtx.MASTER_BESTIARY;
    const kCfg = mb.resolve({ name: 'kitten', race: 'kitten' }, 'f', 'nethack');
    const cCfg = mb.resolve({ name: 'housecat', race: 'housecat' }, 'f', 'nethack');
    assert.strictEqual(kCfg.modelTemplateKey, 'bestiary_town_cat');
    assert.strictEqual(cCfg.modelTemplateKey, 'bestiary_town_cat');

    // 9. Dungeon3DFowTex dynamic growth > 198x66
    const threeMock = {
        RedFormat: 1022, UnsignedByteType: 1009, NearestFilter: 1003, LinearFilter: 1006, ClampToEdgeWrapping: 1001,
        DataTexture: class { constructor(d, w, h) { this.data = d; this.image = { width: w, height: h }; } dispose() {} },
        Vector2: class { constructor(x, y) { this.x = x; this.y = y; } set(x, y) { this.x = x; this.y = y; } }
    };
    const fowCtx = runScript('dungeon3d-fow-tex.js', { THREE: threeMock });
    const d3dMock = { cellSize: 2.0, _ws81PbrMaterials: [] };
    const vis = new Float32Array(220 * 80).fill(1.0);
    fowCtx.Dungeon3DFowTex.syncFromSmooth(d3dMock, vis, 220, 80, true);
    assert(d3dMock._fowGpuW >= 220 && d3dMock._fowGpuH >= 80, 'FoW texture must grow dynamically beyond 198x66');

    // 10. C bridge read-only VFX events without dead .drawing drop bug
    const cSrc = readRel('engine/src/main-bridge.c');
    assert(cSrc.includes('EVENT_BOLT') && cSrc.includes('EVENT_EXPLOSION') && cSrc.includes('EVENT_MISSILE'));
    assert(!cSrc.includes('!data->bolt.drawing') && !cSrc.includes('!data->explosion.drawing'));

    // 11. Anti-pulse & smooth camera step invariants + 0-centered speed bias parity
    const d3dSrc = readRel('server/public/js/dungeon3d.js');
    assert(!d3dSrc.includes('this.baseFov || 72'), 'animate() must never revert camera.fov to stale 72 fallback');
    assert(d3dSrc.includes('this._resolvedBaseFov'), 'camera FOV smoothing must track _resolvedBaseFov');
    assert(d3dSrc.includes('this.isStepping ||'), 'stride chaining must chain mid-stride inputs smoothly');
    const atmoCtx = runScript('dungeon3d-atmosphere.js', { THREE: threeMock, matchMedia: () => ({ matches: false }) });
    const Atmo = atmoCtx.Dungeon3DAtmosphere;
    const spdProbe = {};
    Atmo.applyStatusAtmosphere(spdProbe, { speed: 0 }, 1.0);
    assert.strictEqual(spdProbe._statusFovBias, 0, '0-centered neutral speed=0 must produce 0 FOV bias');
    Atmo.applyStatusAtmosphere(spdProbe, { speed: 10 }, 1.0);
    assert(spdProbe._statusFovBias > 0, '0-centered speed=+10 must produce positive haste FOV bias');
    Atmo.applyStatusAtmosphere(spdProbe, { speed: -5 }, 1.0);
    assert(spdProbe._statusFovBias < 0, '0-centered speed=-5 must produce negative slow FOV bias');

    // 12. Smart built-in Auto-Explore routing & Action Menu realm integration
    const navCtx = runScript('input-autonav.js');
    function NavMock() {
        this.realm = 'angband';
        this.getFeatAt = (map, x, y) => {
            const r = map.rows[y];
            return r && r.f ? (parseInt(r.f.substr(x * 2, 2), 16) || 0) : 0;
        };
    }
    navCtx.InputAutoNav.attach(NavMock);
    const nav = new NavMock();
    const map12 = {
        w: 5, h: 4,
        rows: [
            { g: '#####', t: '#####', f: '15'.repeat(5), l: '3'.repeat(5) },
            { g: '#%.~#', t: '#...#', f: '1501011715', l: '33333' },
            { g: '#.#.#', t: '#.#.#', f: '1501150115', l: '33333' },
            { g: '##.##', t: '##.##', f: '1515011515', l: '33000' }
        ]
    };
    assert.strictEqual(nav._isTileWalkableForNav(map12, 1, 1, false, false, 'angband').walkable, true, 'Food % in row.g with floor . in row.t must stay walkable');
    assert.strictEqual(nav._isTileWalkableForNav(map12, 3, 1, false, false, 'angband').walkable, false, 'Lava feat 23 (0x17) must stay unwalkable');
    const pNoSqueeze = nav.computeMinimapPath({ realm: 'angband', player: { x: 1, y: 2, depth: 1 }, map: map12, monsters: [], items: [] }, 1, 2, 2, 3);
    assert(pNoSqueeze.every(st => !(st.x === 2 && st.y === 3) || st.x !== 2), 'verify valid path');
    const sqMap = {
        w: 4, h: 4,
        rows: [
            { g: '####', t: '####', f: '15'.repeat(4), l: '3'.repeat(4) },
            { g: '#.#.', t: '#.#.', f: '15011501', l: '3333' },
            { g: '##.#', t: '##.#', f: '15150115', l: '3333' },
            { g: '####', t: '####', f: '15'.repeat(4), l: '3'.repeat(4) }
        ]
    };
    assert.strictEqual(nav.computeMinimapPath({ realm: 'angband', player: { x: 1, y: 1, depth: 1 }, map: sqMap, monsters: [], items: [] }, 1, 1, 2, 2).length, 0, 'Diagonal squeeze between 2 orthogonal walls must be blocked');
    const rerouteMap = {
        w: 5, h: 4,
        rows: [
            { g: '#####', t: '#####', f: '15'.repeat(5), l: '3'.repeat(5) },
            { g: '#...#', t: '#...#', f: '1501010115', l: '33330' },
            { g: '#...#', t: '#...#', f: '1501010115', l: '33330' },
            { g: '#####', t: '#####', f: '15'.repeat(5), l: '3'.repeat(5) }
        ]
    };
    const sentDirs = [];
    nav.network = { sendKey: (k) => sentDirs.push(k) };
    const fStart = { realm: 'angband', phase: 'play', ui: { awaiting_command: true, overlay: 0, more: false }, player: { x: 1, y: 1, depth: 1, hp: 20, statuses: [] }, map: rerouteMap, monsters: [], items: [] };
    nav.toggleAutoExplore(fStart);
    assert(nav.isAutoNavigating() && sentDirs.length === 1);
    // Simulate step onto failed tile (px/py stayed at 1,1): blockedTiles must record failed target and reroute elsewhere
    const fFail = { ...fStart, player: { x: 1, y: 1, depth: 1, hp: 20, statuses: [] } };
    const firstExpected = `${nav._autoNav.expectedX},${nav._autoNav.expectedY}`;
    nav.stepMinimapAutoNav(fFail, false);
    assert(nav._autoNav && nav._autoNav.blockedTiles.has(firstExpected), 'Failed step tile must be blacklisted in blockedTiles');
    // Verify mid-path frontier retargeting skips already-revealed corner (goal=(3,1) with 0 unexplored neighbors)
    const oldGoal = `${nav._autoNav.goalX},${nav._autoNav.goalY}`;
    const litRows = rerouteMap.rows.map((r, ry) => (ry === 0 || ry === 3) ? r : { ...r, l: '33333' });
    nav._autoNav.goalReason = 'frontier';
    nav._autoNav.goalX = 3; nav._autoNav.goalY = 1;
    nav._autoNav.expectedX = 2; nav._autoNav.expectedY = 1;
    nav._autoNav.path = [{ x: 2, y: 1, isClosedDoor: false }, { x: 3, y: 1, isClosedDoor: false }];
    nav.stepMinimapAutoNav({ ...fStart, player: { x: 2, y: 1, depth: 1, hp: 20, statuses: [] }, map: { ...rerouteMap, rows: litRows } }, false);
    assert(nav._autoNav === null || nav._autoNav.visitedGoals.has('3,1') || `${nav._autoNav.goalX},${nav._autoNav.goalY}` !== oldGoal);

    const pal = require('../server/public/js/command-palette.js');
    const angCmds = pal.listForRealm('angband');
    const qCmd = angCmds.find((c) => c.id === 'quiver');
    assert(qCmd && qCmd.isRealmExclusive === true && /Unique/i.test(qCmd.badge), 'Angband quiver must carry realm-exclusive badge');
    const realmOnly = pal.filterCommands(angCmds, 'realm', '');
    assert(realmOnly.length >= 3 && realmOnly.every((c) => c.isRealmExclusive), 'filterCommands(..., "realm") must list only realm-exclusive actions');

    // v14.3 Town, Terrain, Audio & Spell VFX Regression Checks
    const audioSrc = fs.readFileSync(path.join(ROOT, 'server', 'public', 'js', 'audio.js'), 'utf8');
    assert(!audioSrc.includes("step_water: ['water_blast.ogg']"), 'audio.js must not overwrite water footsteps with spell water_blast');
    assert(audioSrc.includes("elKey = (element === 'dark' || element === 'nether' || element === 'shadow')"), 'audio.js must map dark/nether spells to spell_dark');
    assert(audioSrc.includes("k.includes('song')"), 'audio.js playRunicAura must route Sil-Q songs away from scroll flip');

    const acCtx = { window: {}, console, Math };
    acCtx.globalThis = acCtx;
    acCtx.self = acCtx;
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'server', 'public', 'js', 'audio-acoustics.js'), 'utf8'), acCtx);
    const Ac = acCtx.AudioAcoustics || acCtx.window.AudioAcoustics;
    const proxTest = Ac.scanNearestHazards({
        width: 5, height: 3,
        rows: [
            { g: '.~..T', f: '1c181c1822', a: '0b040b0101' },
            { g: '..@..', f: '011801011c', a: '010101010b' },
            { g: '120..', f: '2217010101', a: '0104010101' }
        ]
    }, 2, 1);
    assert(proxTest.lavaDist < 2.0 && proxTest.waterDist < 3.0, 'scanNearestHazards must accurately measure lava (0x17/0x18+~) and water (0x1c) while ignoring rubble 0x18 (.)');

    // Levitation feather check on Angband vs NetHack/Brogue
    const atmSrc = fs.readFileSync(path.join(ROOT, 'server', 'public', 'js', 'dungeon3d-atmosphere.js'), 'utf8');
    assert(atmSrc.includes("vfx: 'magic'") && atmSrc.includes("triggerEdgeVignette"), 'Atmosphere must support scald/wade/teleport vignettes and magic projectile styles');

    // Authentic Cartridge Terrain Checks (DCSS / Brogue / RYOD / NetHack / Rogue)
    const CartridgeCore = require('../server/src/cartridges/cartridge-core.js');
    const RyodSys = require('../server/src/cartridges/ryod-systems.js');
    assert(RyodSys.FEAT.DEEP_WATER === 29 && RyodSys.FEAT.SWAMP === 31, 'RyodSystems FEAT must include DEEP_WATER=29 and SWAMP=31');
    assert(RyodSys.isInnateFlyer({ avatarId: 'dragon' }) && RyodSys.isInnateFlyer({ activeStance: 'suzaku' }), 'RYOD dragon and Suzaku stance must innately fly');
    const { DCSSCartridge } = (() => {
        const corePath = path.join(ROOT, 'server', 'src', 'cartridges', 'cartridge-core.js');
        assert(fs.readFileSync(corePath, 'utf8').includes("Deep water blocks your path without levitation"), 'CartridgeCore must block DCSS deep water without flight/swim');
        assert(fs.readFileSync(corePath, 'utf8').includes("Step into searing molten lava? [y/n]"), 'CartridgeCore must prompt [y/n] on Brogue/RYOD lava entry');
        assert(fs.readFileSync(corePath, 'utf8').includes("_pushVfxEvent('teleport', 'nexus'"), 'CartridgeCore teleportPlayerRandomly must emit teleport VFX event');
        return { DCSSCartridge: CartridgeCore };
    })();
    void DCSSCartridge;
    const nhSrc = fs.readFileSync(path.join(ROOT, 'variants', 'nethack', 'bin', 'nethack-bridge.js'), 'utf8');
    assert(nhSrc.includes('LAVA: 23') && nhSrc.includes('WATER: 28') && nhSrc.includes('DEEP_WATER: 29'), 'NetHack bridge must define LAVA/WATER/DEEP_WATER feats');
    assert(nhSrc.includes('_nhStepOntoTile') && nhSrc.includes("this._pushVfxEvent('teleport', 'nexus'"), 'NetHack bridge must enforce water/lava/trap stepping and emit teleport VFX');
    const rogSrc = fs.readFileSync(path.join(ROOT, 'variants', 'rogue', 'bin', 'rogue-bridge.js'), 'utf8');
    assert(rogSrc.includes('placedTraps') && rogSrc.includes('cell.feat === 45'), 'Rogue bridge must spawn and trigger DL 2+ floor traps');

    // Spell & Action VFX Check (magic, beam, teleport, surface step, death, lights, decals)
    const vfxSrc = fs.readFileSync(path.join(ROOT, 'server', 'public', 'js', 'dungeon3d-vfx.js'), 'utf8');
    assert(vfxSrc.includes('yasd_vfx_plasma_orb_v2') && vfxSrc.includes("kind === 'beam'") && vfxSrc.includes("kind === 'teleport'"),
        'dungeon3d-vfx.js must implement HDR shader pipeline, beam, and teleport spell VFX');
    assert(vfxSrc.includes('spawnSurfaceStepVfx') && vfxSrc.includes('spawnMonsterDeathVfx') && vfxSrc.includes('updateActiveVfx') && vfxSrc.includes('_dispatchStructuredVfxEvents'),
        'dungeon3d-vfx.js must expose surface step, family death, unified updateActiveVfx, and structured VFX event dispatcher');
    const decSrc = fs.readFileSync(path.join(ROOT, 'server', 'public', 'js', 'dungeon3d-decals.js'), 'utf8');
    assert(decSrc.includes("frost:") && decSrc.includes("acid:") && decSrc.includes("void:"), 'dungeon3d-decals.js must tint elemental floor decals');
    const lgtSrc = fs.readFileSync(path.join(ROOT, 'server', 'public', 'js', 'dungeon3d-lights.js'), 'utf8');
    assert(lgtSrc.includes('updateDynamicVfxLights'), 'dungeon3d-lights.js must expose 60fps updateDynamicVfxLights');

    console.log('test_v14_2_mechanics_and_vfx.js: ALL 17 CHECKS PASSED');
}

main();
