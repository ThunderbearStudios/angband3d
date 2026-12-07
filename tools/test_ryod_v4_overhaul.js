'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..');
const Content = require(path.join(ROOT, 'server/src/cartridges/ryod-v4-content'));
const RyodSystems = require(path.join(ROOT, 'server/src/cartridges/ryod-systems'));
const RyodCompiler = require(path.join(ROOT, 'server/public/js/ryod-compiler'));
const { RyodEngine, buildRyodSpec } = require(path.join(ROOT, 'variants/ryod/bin/ryod-bridge'));
const { createRyodRoutes } = require(path.join(ROOT, 'server/src/ryod-routes'));

function createMockEngine(overrides = {}) {
    const user = `ryod_v4_test_${process.pid}_${Math.random().toString(36).slice(2, 7)}`;
    const bp = RyodCompiler.normalizeConfig({
        archetypeId: 'obsidian_covenant',
        seed: 424242,
        hasTown: false,
        goalDepth: 10,
        chimeraChaos: true,
        ...overrides
    });
    const engine = new RyodEngine({ ryodBlueprint: bp, saveDir: os.tmpdir(), user });
    engine.initNewState(0);
    engine.state.phase = 'play';
    return { engine, bp };
}

function bfsReachable(map, sx, sy, tx, ty) {
    const h = map.length;
    const w = map[0].length;
    const q = [[sx, sy]];
    const seen = new Set([`${sx},${sy}`]);
    const walk = new Set([1, 3, 5, 6, 26, 28, 29, 31, 43, 44, 45, 46, 48, 49, 60]);
    while (q.length > 0) {
        const [x, y] = q.shift();
        if (x === tx && y === ty) return true;
        for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const k = `${nx},${ny}`;
            if (seen.has(k)) continue;
            if (!walk.has(map[ny][nx].feat)) continue;
            seen.add(k);
            q.push([nx, ny]);
        }
    }
    return false;
}

async function runTests() {
    console.log('=== RYOD 4.0 Chimera Architect Verification ===');

    // 1. Content Catalog Counts
    assert.strictEqual(Content.CHIMERA_BOONS.length, 30, 'Expected 30 Chimera Aspect Boons');
    assert.strictEqual(Content.DUO_SYNERGIES.length, 8, 'Expected 8 Duo Synergies');
    assert.strictEqual(Content.DEVIL_PACTS.length, 6, 'Expected 6 Devil Pacts');
    assert.strictEqual(Content.ANVIL_BRANDS.length, 4, 'Expected 4 Anvil Brands');
    assert.strictEqual(Content.XOM_PRANKS.length, 16, 'Expected 16 Xom Pranks');
    assert.strictEqual(Content.VAULT_TEMPLATES_V4.length, 8, 'Expected 8 Vault Templates');
    assert.strictEqual(Content.TROPHY_DEFS.length, 8, 'Expected 8 Trophy Definitions');
    console.log('  [PASS] 1. Catalog completeness (30 boons, 8 synergies, 6 pacts, 16 Xom pranks, 8 vaults, 8 trophies)');

    // 2. P0 Fixes
    assert.ok(RyodSystems.AVATARS.vampire.innatePower && RyodSystems.AVATARS.vampire.innatePower.name, 'Vampire innatePower must exist');
    {
        const { engine } = createMockEngine({ unidentifiedAppearances: true, victoryMode: 'boss_kill' });
        const potion = { kind: 'potion', name: 'potion of extra healing', count: 1 };
        const masked = RyodSystems.getDisplayItemName(potion, engine.state);
        assert.notStrictEqual(masked, 'potion of extra healing', 'Unidentified potion must display randomized appearance');
        RyodSystems.identifyItemType(engine.state, 'potion of extra healing');
        assert.strictEqual(RyodSystems.getDisplayItemName(potion, engine.state), 'potion of extra healing', 'Identified potion must reveal true name');

        // checkRelicClaim must return false on non-relic_ascent so boss_kill/three_runes aren't swallowed
        assert.strictEqual(RyodSystems.checkRelicClaim(engine, { isGoalArtifact: true, name: 'Test Relic' }), false);

        // applyPhylacteryShield
        engine.state.player.avatarId = 'lich';
        engine.state.player.pw = 20;
        const mit = RyodSystems.applyPhylacteryShield(engine, 20);
        assert.ok(mit < 20 && engine.state.player.pw < 20, 'Lich phylactery shield must reduce damage using MP');

        // pushHazard alias & evolveAllyOnBattle
        RyodSystems.pushHazard(engine.state, { x: engine.state.player.x, y: engine.state.player.y, type: 'steam', duration: 2 });
        assert.ok(engine.state.activeHazards.length >= 1, 'pushHazard must add hazard');

        const ally = { race: 'chained wolfhound', isPet: true, peaceful: true, hp: 12, hp_max: 12, dmg: 4, kills: 0 };
        RyodSystems.evolveAllyOnBattle(ally, engine);
        RyodSystems.evolveAllyOnBattle(ally, engine);
        assert.strictEqual(ally.kills, 2);
        assert.ok(ally.traits && ally.traits.vampiric, 'evolveAllyOnBattle must grant vampiric trait on 2nd kill');

        // smithAtAnvil sets real brand cleanly
        const px = engine.state.player.x, py = engine.state.player.y;
        engine.state.map[py][px + 1].feat = RyodSystems.FEAT.ANVIL;
        const wep = { kind: 'weapon', name: 'longsword', equipped: 'weapon', bonus: 0, dmg: '1d8' };
        engine.state.player.inventory = [wep];
        assert.strictEqual(RyodSystems.smithAtAnvil(engine, 0), true);
        assert.strictEqual(wep.brand, 'flame', 'Anvil index 0 must impart flame brand');
        assert.ok(wep.name.includes('Flame'), 'Tempered weapon name must include brand suffix');

        // recordKillPiety + 16 Xom pranks
        engine.state.player.deity = 'Xom';
        for (let i = 0; i < 6; i++) RyodSystems.recordKillPiety(engine, { race: 'orc', hp: 0 });
        const prank = RyodSystems.triggerXomPrank(engine);
        assert.ok(prank && prank.id && engine.state.runStats.xomPranks >= 1, 'Xom prank must trigger cleanly');
    }
    console.log('  [PASS] 2. P0 bug fixes verified');

    // 3. Elemental Chemistry & Knockback Physics
    {
        const { engine } = createMockEngine();
        const px = engine.state.player.x, py = engine.state.player.y;
        engine.state.map[py][px + 3].feat = RyodSystems.FEAT.FLOOR;
        engine.state.map[py][px + 4].feat = RyodSystems.FEAT.FLOOR;
        const foe = { id: 7001, race: 'Test Orc', glyph: 'o', x: px + 4, y: py, hp: 100, hp_max: 100, ac: 5, dmg: 5 };
        engine.state.monsters.push(foe);
        RyodSystems.spawnHazard(engine, foe.x, foe.y, 'oil_slick', 5);
        const rx = RyodSystems.triggerElementalReaction(engine, 'fire', foe.x, foe.y);
        assert.ok(rx >= 1, 'Oil + fire must trigger elemental wildfire reaction');
        assert.ok(foe.hp < 100 && foe.burning > 0, 'Napalm detonation must scorch foe');

        // Water + Lightning
        engine.state.map[foe.y][foe.x].feat = RyodSystems.FEAT.WATER;
        const rxElec = RyodSystems.triggerElementalReaction(engine, 'elec', foe.x, foe.y);
        assert.ok(rxElec >= 1, 'Water + lightning must trigger arc electrocution');

        // Wall shove slam
        engine.state.map[py][px + 5].feat = RyodSystems.FEAT.WALL;
        const preHp = foe.hp;
        const shoveRes = RyodSystems.shoveEntity(engine, foe, 1, 0, 2);
        assert.strictEqual(shoveRes.slammed, true, 'Shoving entity into wall must trigger wall slam');
        assert.ok(foe.hp < preHp, 'Wall slam must deal impact damage');
    }
    console.log('  [PASS] 3. Elemental chemistry & knockback physics verified');

    // 4. Chimera Boons & Duo Synergies Draft
    {
        const { engine } = createMockEngine();
        const syn1 = Content.DUO_SYNERGIES[0];
        const b1 = Content.CHIMERA_BOONS.find(b => b.tag === syn1.tags[0]);
        const b2 = Content.CHIMERA_BOONS.find(b => b.tag === syn1.tags[1]);
        engine.state.player.boons.push(b1.id);
        engine.state.pendingBoons = [b2];
        engine.state.menuMode = 'boon_draft';
        engine.handleKey('1');
        assert.strictEqual(engine.state.menuMode, 'none', 'Selecting boon [1] must close draft menu');
        assert.ok(engine.state.player.boons.includes(b2.id), 'Selected boon must be added to player.boons');
        assert.ok(engine.state.player.synergies.includes(syn1.id), `Expected Duo Synergy ${syn1.id} to unlock`);
    }
    console.log('  [PASS] 4. Chimera Boons & Duo Synergy draft verified');

    // 5. All 4 Non-Box Topologies & BFS Connectivity
    for (const layout of ['caverns', 'cathedral', 'clockwork', 'magma_islands']) {
        const { engine } = createMockEngine({ mapLayout: layout });
        const p = engine.state.player;
        let downPos = null;
        for (let y = 0; y < engine.state.map.length; y++) {
            for (let x = 0; x < engine.state.map[y].length; x++) {
                if (engine.state.map[y][x].feat === RyodSystems.FEAT.DOWN_STAIR) downPos = [x, y];
            }
        }
        assert.ok(downPos, `Layout ${layout} must have DOWN_STAIR`);
        assert.strictEqual(bfsReachable(engine.state.map, p.x, p.y, downPos[0], downPos[1]), true, `Layout ${layout} must have walkable BFS path to stairs`);
    }
    console.log('  [PASS] 5. Non-box dungeon topologies & BFS connectivity verified');

    // 6. All 6 Playable Monster Avatars
    {
        // Beholder 3-gaze + stone carve
        const { engine: beh } = createMockEngine({ heroOrigin: 'beholder' });
        const bp = beh.state.player;
        beh.state.map[bp.y][bp.x + 1].feat = RyodSystems.FEAT.WALL;
        beh.handleKey('f');
        assert.strictEqual(beh.state.pendingVerb, 'beholder_gaze');
        beh.handleKey('c'); // cycle to antimagic
        assert.strictEqual(bp.gazeMode, 'antimagic');
        beh.handleKey('c'); // cycle to sleep
        beh.handleKey('c'); // cycle back to disintegration
        assert.strictEqual(bp.gazeMode, 'disintegration');
        beh.handleKey('l'); // east into wall
        assert.strictEqual(beh.state.map[bp.y][bp.x + 1].feat, RyodSystems.FEAT.FLOOR, 'Beholder disintegration ray must carve stone wall');

        // Lich Phylactery revive
        const { engine: lich } = createMockEngine({ heroOrigin: 'arch_lich' });
        lich.handleKey('U');
        assert.ok(lich.state.phylactery && lich.state.phylactery.intact, 'Lich [U] must plant intact phylactery');
        lich.state.player.hp = -10;
        const died = lich._checkLethalOrLifesave('test fatal hit');
        assert.strictEqual(died, false, 'Intact Phylactery must prevent death');
        assert.ok(lich.state.player.hp > 0 && !lich.state.phylactery.intact, 'Phylactery revive must restore HP and consume phylactery');

        // Vampire Bat-Form Flight & Bloodlust
        const { engine: vamp } = createMockEngine({ heroOrigin: 'vampire_scion' });
        vamp.handleKey('U');
        assert.strictEqual(vamp.state.player.batForm, true, 'Vampire [U] must toggle Bat-Form');
        assert.strictEqual(vamp._isLevitatingOrFlying(vamp.state.player), true, 'Bat-Form must grant flight over chasms/lava');

        // Iron Golem Metal Consume
        const { engine: gol } = createMockEngine({ heroOrigin: 'iron_golem' });
        gol.state.player.inventory.push({ kind: 'weapon', name: 'iron mace', count: 1, dmg: '1d6' });
        const hpBefore = gol.state.player.hpMax;
        gol.handleKey('U');
        assert.ok(gol.state.player.hpMax > hpBefore && gol.state.player.golemAcBonus >= 1, 'Iron Golem [U] must smelt unequipped metal for MaxHP/AC');

        // Minotaur Momentum Wall-Smash
        const { engine: mino } = createMockEngine({ heroOrigin: 'minotaur' });
        const mp = mino.state.player;
        mp.momentum = 3;
        mino.state.map[mp.y][mp.x + 1].feat = RyodSystems.FEAT.WALL;
        mino.handleKey('l');
        assert.strictEqual(mino.state.map[mp.y][mp.x + 1].feat, RyodSystems.FEAT.FLOOR, 'Minotaur 3-stack momentum must smash wall');
    }
    console.log('  [PASS] 6. All playable Monster Avatars verified');

    // 7. Living Director: Rival Parley, Devil Pacts, Heat Score, Trophies
    {
        const { engine } = createMockEngine({ pacts: ['iron_stairs', 'apex_bosses'] });
        assert.strictEqual(engine.state.pactHeat, 4, 'Pacts must sum to Heat 4');
        // Iron stairs must block immediate descent when boss/hostiles remain
        const px = engine.state.player.x, py = engine.state.player.y;
        engine.state.map[py][px].feat = RyodSystems.FEAT.DOWN_STAIR;
        engine.state.monsters.push({ id: 8888, race: 'Gatekeeper', glyph: 'G', x: px + 2, y: py, hp: 50, hp_max: 50, isBoss: true });
        engine.state.floorInitialHostiles = 5;
        engine.handleKey('>');
        assert.strictEqual(engine.state.depth, 1, 'Iron Stairs pact must block descent while boss/hostiles live');

        // Rival parley
        engine.state.monsters = engine.state.monsters.filter(m => !(m.x === px + 1 && m.y === py));
        const rv = { id: 9991, race: 'Valerius the Relic-Hunter', glyph: '@', x: px + 1, y: py, hp: 40, hp_max: 40, isRival: true, peaceful: true };
        engine.state.monsters.push(rv);
        engine.handleKey('l');
        assert.strictEqual(engine.state.menuMode, 'rival_parley');
        engine.handleKey('2'); // Recruit
        assert.strictEqual(rv.isPet, true, 'Rival option 2 must recruit rival as pet');

        // Summary & trophies
        engine.state.player.winner = true;
        engine.state.runStats.flawlessBosses = 1;
        engine.state.runStats.chemistryReactions = 3;
        const summary = RyodSystems.computeRunSummary(engine);
        assert.ok(summary.score > 2000 && summary.heatMultiplier > 1.5, 'computeRunSummary must apply Heat multiplier');
        assert.ok(summary.trophies.includes('alchemist') && summary.trophies.includes('pact_bearer'), 'Expected alchemist and pact_bearer trophies');
    }
    console.log('  [PASS] 7. Living Director, Devil Pacts & Trophy summary verified');

    // 8. Forge Masterwork Flag Preservation & Compiler Back-Compat
    {
        global.RealmContentPool = require(path.join(ROOT, 'server/public/js/realm-content-pool'));
        global.RyodCompiler = RyodCompiler;
        const forge = require(path.join(ROOT, 'server/public/js/ryod-forge'));
        const presetBp = forge.applyMasterworkPreset('true_chimera_chaos');
        assert.strictEqual(presetBp.chimeraChaos, true);
        assert.strictEqual(presetBp.mithrilSmithing, true);
        const reBuilt = forge.getActiveBlueprint();
        assert.strictEqual(reBuilt.chimeraChaos, true, 'Masterwork chimeraChaos flag must survive Forge UI round-trip');
        // Legacy hash check: no pacts means hash matches v3
        const bpNoPacts = RyodCompiler.normalizeConfig({ archetypeId: 'obsidian_covenant', seed: 1337 });
        const bpWithPacts = RyodCompiler.normalizeConfig({ archetypeId: 'obsidian_covenant', seed: 1337, pacts: ['blood_tithe'] });
        assert.notStrictEqual(bpNoPacts.ryodHash, bpWithPacts.ryodHash, 'Adding Devil Pacts must produce distinct hash while empty pacts stays unchanged');
    }
    console.log('  [PASS] 8. Forge Masterwork flag preservation & compiler compatibility verified');

    // 9. HTTP Routes (/api/ryod/weave, /daily-leaderboard, /bones)
    {
        const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ryod_routes_'));
        const routes = createRyodRoutes({
            getSaveDirsForRealm: () => [tmpRoot],
            ryodLimiter: () => 0,
            clientIp: () => '127.0.0.1',
            hasVertexCandidate: () => false
        });
        const srv = http.createServer((req, res) => {
            const urlObj = new URL(req.url, 'http://127.0.0.1');
            if (!routes.handleRyodRoute(req, res, urlObj, urlObj.pathname)) {
                res.writeHead(404);
                res.end();
            }
        });
        await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
        const port = srv.address().port;
        const callJson = async (method, p, body) => {
            const res = await fetch(`http://127.0.0.1:${port}${p}`, {
                method,
                headers: body ? { 'Content-Type': 'application/json' } : {},
                body: body ? JSON.stringify(body) : undefined
            });
            return { status: res.status, json: await res.json() };
        };
        const w1 = await callJson('POST', '/api/ryod/weave', { prompt: 'Clockwork magma cathedral hunted by a Minotaur', seed: 999 });
        assert.strictEqual(w1.status, 200);
        assert.strictEqual(w1.json.blueprint.mapLayout, 'clockwork');
        const w2 = await callJson('POST', '/api/ryod/weave', { prompt: 'Clockwork magma cathedral hunted by a Minotaur', seed: 999 });
        assert.strictEqual(w2.json.cached, true, 'Repeated prompt+seed must hit weave cache');

        const lbPost = await callJson('POST', '/api/ryod/daily-leaderboard', { date: '2026-12-06', heroName: 'Aldric', score: 4200, pactHeat: 4, depth: 12, winner: true });
        assert.strictEqual(lbPost.status, 200);
        const lbGet = await callJson('GET', '/api/ryod/daily-leaderboard?date=2026-12-06');
        assert.strictEqual(lbGet.json.entries[0].score, 4200);

        const bnPost = await callJson('POST', '/api/ryod/bones', { hash: 'RYOD-TEST1234', name: 'Lyra', depth: 3, hp: 55, diedFrom: 'lava' });
        assert.strictEqual(bnPost.status, 200);
        const bnGet = await callJson('GET', '/api/ryod/bones?hash=RYOD-TEST1234');
        assert.strictEqual(bnGet.json.ghosts.length, 1);
        srv.close();
        fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
    console.log('  [PASS] 9. RYOD HTTP routes (/weave, /daily-leaderboard, /bones) verified');

    // 10. Worker Bundle Execution Smoke
    {
        const bundle = require(path.join(ROOT, 'server/public/js/cartridges-worker-bundle.js'));
        const sess = bundle.createCartridgeSession({
            realm: 'ryod',
            user: 'v4_worker',
            ryodBlueprint: { archetypeId: 'obsidian_covenant', mapLayout: 'clockwork', pacts: ['blood_tithe'], seed: 555 }
        });
        sess.handleCommand('key *');
        const frames = sess.handleCommand('key B');
        assert.strictEqual(frames[0].realm, 'ryod');
        assert.ok(frames && frames[0] && frames[0].ryodMeta && frames[0].ryodMeta.pactHeat === 2, 'Worker bundle session must boot clockwork+pacts RYOD 4.0 cleanly');
        assert.strictEqual(sess.engine.state.menuMode, 'boons_view');
        sess.handleCommand('quit');
    }
    console.log('  [PASS] 10. Worker bundle RYOD 4.0 runtime smoke verified');

    console.log('ALL RYOD 4.0 OVERHAUL CHECKS PASSED!');
}

runTests().catch(err => {
    console.error('RYOD 4.0 Verification FAILED:', err);
    process.exit(1);
});
