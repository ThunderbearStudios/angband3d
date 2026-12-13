#!/usr/bin/env node
'use strict';

const assert = require('assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function httpPost(port, reqPath, bodyObj) {
    return new Promise((resolve, reject) => {
        const data = typeof bodyObj === 'string' ? bodyObj : JSON.stringify(bodyObj || {});
        const req = http.request({
            hostname: '127.0.0.1',
            port,
            path: reqPath,
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }
        }, (res) => {
            let buf = '';
            res.on('data', d => { buf += d; });
            res.on('end', () => {
                let parsed = null;
                try { parsed = JSON.parse(buf); } catch (_) {}
                resolve({ status: res.statusCode, json: parsed, raw: buf });
            });
        });
        req.on('error', reject);
        req.write(data);
        req.end();
    });
}

async function run() {
    console.log('=== RYOD 5.0 "The Living Myth Engine" Comprehensive Verification ===');

    const StoryBibles = require(path.join(ROOT, 'server/public/js/ryod-story-bibles.js'));
    const RyodCompiler = require(path.join(ROOT, 'server/public/js/ryod-compiler.js'));
    const { UniversalCartridgeEngine } = require(path.join(ROOT, 'server/src/cartridges/cartridge-core.js'));
    const { buildRyodSpec } = require(path.join(ROOT, 'variants/ryod/bin/ryod-bridge.js'));
    const StoryEngine = require(path.join(ROOT, 'server/src/cartridges/ryod-story-engine.js'));
    const ChronicleRyod = require(path.join(ROOT, 'server/public/js/chronicle/chronicle-ryod.js'));
    const RyodStoryUI = require(path.join(ROOT, 'server/public/js/ryod-story-ui.js'));

    // AC-R01: Flagship Story Modules & StoryBible sanitization
    assert.strictEqual(StoryBibles.FLAGSHIP_STORY_MODULES.length, 6, 'AC-R01: 6 Flagship Story Modules required');
    for (const m of StoryBibles.FLAGSHIP_STORY_MODULES) {
        const sb = m.storyBible;
        assert.ok(m.id && m.title && m.blueprintOverrides && sb, `AC-R01: ${m.id} has overrides and storyBible`);
        assert.ok(Array.isArray(sb.acts) && sb.acts.length === 5, `AC-R01: ${m.id} has 5 acts`);
        assert.ok(Array.isArray(sb.loreTablets) && sb.loreTablets.length === 6, `AC-R01: ${m.id} has 6 loreTablets`);
        assert.ok(Array.isArray(sb.shrineDilemmas) && sb.shrineDilemmas.length === 3, `AC-R01: ${m.id} has 3 shrineDilemmas`);
        assert.ok(sb.townCast && sb.townCast.elder && sb.townCast.smith && sb.townCast.seer && sb.townCast.quartermaster, `AC-R01: ${m.id} has 4-role townCast`);
        assert.ok(sb.nemesis && sb.nemesis.trueName && Array.isArray(sb.nemesis.whispers) && sb.nemesis.whispers.length >= 3, `AC-R01: ${m.id} has nemesis trueName & whispers`);
        assert.ok(sb.rival && sb.rival.name, `AC-R01: ${m.id} has persistent rival`);
    }
    const dirty = StoryBibles.sanitizeStoryBible({
        title: '<script>alert(1)</script>Obsidian',
        loreTablets: [{ id: 't1', title: '<b>A</b>', text: '<img src=x onerror=alert(1)>Verse' }]
    });
    assert.ok(!dirty.title.includes('<script>') && !dirty.loreTablets[0].text.includes('<img'), 'AC-R01 negative: sanitizeStoryBible strips HTML tags');
    const procA = StoryBibles.buildProceduralStoryBible({ seed: 777, biome: 'obsidian', heroOrigin: 'arch_lich' });
    const procB = StoryBibles.buildProceduralStoryBible({ seed: 777, biome: 'obsidian', heroOrigin: 'arch_lich' });
    assert.strictEqual(procA.nemesis.trueName, procB.nemesis.trueName, 'AC-R01: procedural StoryBible is deterministic per seed');
    const epiDet = StoryBibles.composeDeterministicEpilogue({ worldTitle: 'Test', heroName: 'Vael', winner: true, depth: 10, goalDepth: 10, turns: 420 });
    assert.ok(epiDet.title && epiDet.epitaph && Array.isArray(epiDet.paragraphs) && epiDet.paragraphs.length === 3 && epiDet.badge === 'VICTORY CHRONICLE', 'AC-R01: composeDeterministicEpilogue complete');
    console.log('  [PASS] AC-R01: 6 Flagship Modules, XSS sanitization & procedural StoryBible');

    // AC-R02: /api/ryod/weave & /api/ryod/epilogue routes (including negative validation & cache)
    const { createRyodRoutes } = require(path.join(ROOT, 'server/src/ryod-routes.js'));
    const routeTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yasd-ryod-routes-'));
    const { handleRyodRoute } = createRyodRoutes({ getSaveDirsForRealm: () => [routeTmp] });
    const srv = http.createServer((req, res) => {
        const pn = String(req.url || '/').split('?')[0];
        if (!handleRyodRoute(req, res, null, pn)) { res.statusCode = 404; res.end(); }
    });
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    try {
        const port = srv.address().port;
        const wRes = await httpPost(port, '/api/ryod/weave', { prompt: 'crimson masquerade under molten spires', seed: 12345 });
        assert.strictEqual(wRes.status, 200, 'AC-R02: /api/ryod/weave returns 200');
        assert.ok(wRes.json && wRes.json.blueprint && wRes.json.blueprint.storyBible && wRes.json.blueprint.storyBible.loreTablets.length === 6, 'AC-R02: weave returns full storyBible');
        const eRes = await httpPost(port, '/api/ryod/epilogue', { worldTitle: 'Ashes of the First Covenant', heroName: 'Aldric', winner: true, depth: 10, goalDepth: 10, turns: 300, kills: 42 });
        assert.strictEqual(eRes.status, 200, 'AC-R02: /api/ryod/epilogue returns 200');
        assert.ok(eRes.json.epitaph && Array.isArray(eRes.json.paragraphs) && eRes.json.badge, 'AC-R02: epilogue payload complete');
        const eCache = await httpPost(port, '/api/ryod/epilogue', { worldTitle: 'Ashes of the First Covenant', heroName: 'Aldric', winner: true, depth: 10, goalDepth: 10, turns: 300, kills: 42 });
        assert.strictEqual(eCache.json.cached, true, 'AC-R02: second identical epilogue hits SHA-256 cache');
        const badEpi = await httpPost(port, '/api/ryod/epilogue', 'not-json');
        assert.ok(badEpi.status >= 400, 'AC-R02 negative: malformed JSON rejected');
    } finally {
        srv.close();
        fs.rmSync(routeTmp, { recursive: true, force: true });
    }
    console.log('  [PASS] AC-R02: /api/ryod/weave StoryBible & /api/ryod/epilogue routes');

    // AC-R03..AC-R07 & SaveRYOD round-trip on live UniversalCartridgeEngine
    const mod = StoryBibles.getFlagshipModule('ashes_first_covenant');
    const ov = mod.blueprintOverrides || {};
    const sb = mod.storyBible;
    const bp = RyodCompiler.normalizeConfig({
        ...ov, heroOrigin: 'arch_lich', goalDepth: 10, customTitle: mod.title,
        customNemesisName: sb.nemesis.name, storyModuleId: mod.id, storyBible: sb, seed: 55101
    });
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yasd-ryod-v5-'));
    try {
    const engine = new UniversalCartridgeEngine(buildRyodSpec(bp), { user: 'v5_story_test', saveDir: tmpDir, seed: bp.seed });
    engine.handleKey('Enter');
    assert.strictEqual(engine.state.phase, 'play', 'Engine enters play phase on Enter');
    assert.strictEqual(engine.state.depth, 0, 'Starts in Sanctuary Town');
    const roles = engine.state.monsters.map(m => m.townRole).filter(Boolean);
    for (const r of ['elder', 'quartermaster', 'smith', 'seer']) {
        assert.ok(roles.includes(r), `AC-R05: Town cast spawns ${r}`);
    }
    const elder = engine.state.monsters.find(m => m.townRole === 'elder');
    const smith = engine.state.monsters.find(m => m.townRole === 'smith');
    const seer = engine.state.monsters.find(m => m.townRole === 'seer');
    const msgBefore = engine.state.messages.length;
    StoryEngine.handleTownNpcTalk(engine, elder);
    assert.ok(engine.state.storyState._ea === true && engine.state.messages.length > msgBefore, 'AC-R05: Elder reacts uniquely once');
    engine.state.player.gold = 100;
    const wep = engine.state.player.inventory.find(i => i.equipped === 'weapon');
    const bonusBefore = wep ? wep.bonus : 0;
    StoryEngine.handleTownNpcTalk(engine, smith);
    assert.ok(engine.state.storyState.smithTemperedActs[1] === true && (!wep || wep.bonus === bonusBefore + 1), 'AC-R05: Smith tempers once in Act I');
    StoryEngine.handleTownNpcTalk(engine, seer);
    assert.strictEqual(engine.state.player.gold, 75, 'AC-R05: Seer spends 25g for clue');
    assert.strictEqual(engine.state.storyState.revealedHints.length, 1, 'AC-R05: Seer records hint');

    // Generate DL 1 -> check FEAT 50 Lore Stele & act_chapter event
    engine.generateLevel(1);
    assert.strictEqual(engine.state.storyState.pendingStoryEvent.type, 'act_chapter', 'AC-R03: Act I chapter card emitted on DL 1 entry');
    let steleCell = null;
    for (let y = 0; y < engine.state.map.length && !steleCell; y++) {
        for (let x = 0; x < engine.state.map[y].length; x++) {
            if (engine.state.map[y][x].feat === 50) { steleCell = { x, y, cell: engine.state.map[y][x] }; break; }
        }
    }
    assert.ok(steleCell, 'AC-R03: DL 1 places FEAT.LORE_STELE (50)');
    StoryEngine.readLoreStele(engine, steleCell.cell);
    assert.strictEqual(engine.state.storyState.discoveredTablets.length, 1, 'AC-R03: Reading stele discovers tablet 1');
    engine.generateLevel(2);
    let shrineCell = null;
    for (let y = 0; y < engine.state.map.length && !shrineCell; y++) {
        for (let x = 0; x < engine.state.map[y].length; x++) {
            if (engine.state.map[y][x].feat === 51) { shrineCell = engine.state.map[y][x]; break; }
        }
    }
    assert.ok(shrineCell, 'AC-R03: DL 2 places FEAT.DILEMMA_SHRINE (51)');
    assert.ok(StoryEngine.openShrineDilemma(engine, shrineCell), 'AC-R03: Dilemma shrine opens');
    assert.strictEqual(engine.state.menuMode, 'dilemma_shrine', 'AC-R03: menuMode enters dilemma_shrine');
    engine.handleKey('Escape');
    assert.strictEqual(engine.state.menuMode, 'none', 'AC-R03: Esc cancels shrine without consuming it');
    assert.strictEqual(shrineCell.dilemmaUsed, false, 'AC-R03 negative: Esc preserves unused shrine');
    StoryEngine.openShrineDilemma(engine, shrineCell);
    engine.handleKey('1');
    assert.strictEqual(engine.state.storyState.dilemmasResolved.length, 1, 'AC-R03: Choice [1] resolves dilemma');

    // Read 2 more tablets -> unlock True Name -> face Nemesis & invoke [N]
    engine.generateLevel(3);
    StoryEngine.readLoreStele(engine, null);
    engine.generateLevel(4);
    StoryEngine.readLoreStele(engine, null);
    assert.strictEqual(engine.state.storyState.trueNameUnlocked, true, 'AC-R03: 3 tablets unlock True Name');
    const nem = { id: 9999, race: sb.nemesis.name, glyph: 'U', attr: 12, x: engine.state.player.x + 1, y: engine.state.player.y, hp: 200, hp_max: 200, ac: 5, dmg: 12, exp: 500, isBoss: true, isNemesis: true, shielded: true, bossTelegraph: true };
    engine.state.monsters.push(nem);
    engine.handleKey('N');
    assert.strictEqual(engine.state.storyState.trueNameInvoked, true, 'AC-R07: [N] invokes True Name vs Nemesis');
    assert.strictEqual(nem.shielded, false, 'AC-R07: True Name strips Nemesis shield');
    assert.ok(nem.hp <= 150 && nem.stunned >= 2, 'AC-R07: True Name deals 25% HP damage & stuns');
    assert.strictEqual(StoryEngine.invokeNemesisTrueName(engine), false, 'AC-R07 negative: second True Name invocation prevented');

    // Rival & Guardian Whisper
    StoryEngine.applyRivalOutcome(engine, 1, { race: StoryEngine.resolvePersistentRivalIdentity(engine) });
    assert.strictEqual(engine.state.storyState.rivalState, 'allied', 'AC-R06: Rival allied outcome tracked');
    engine.generateLevel(7);
    assert.strictEqual(engine.state.storyState.rivalPayoffDone, true, 'AC-R06: Rival Act IV payoff fires at 70% goalDepth');
    StoryEngine.onActOrBossNarrative(engine, 'guardian_slain', { actNumber: 2 });
    assert.strictEqual(engine.state.storyState.pendingStoryEvent.type, 'nemesis_whisper', 'AC-R06: Act II guardian triggers Nemesis whisper');

    // SaveRYOD round-trip preservation
    engine.saveGame();
    const eng2 = new UniversalCartridgeEngine(buildRyodSpec(bp), { user: 'v5_story_test', saveDir: tmpDir, seed: bp.seed });
    assert.ok(eng2.state && eng2.state.storyState, 'AC-R12: SaveRYOD binary reloads cleanly');
    assert.strictEqual(eng2.state.storyState.trueNameUnlocked, true, 'AC-R12: trueNameUnlocked survives SaveRYOD');
    assert.strictEqual(eng2.state.storyState.dilemmasResolved.length, 1, 'AC-R12: dilemmasResolved survives SaveRYOD');
    assert.strictEqual(eng2.state.storyState.rivalState, 'allied', 'AC-R12: rivalState survives SaveRYOD');
    assert.strictEqual(eng2.state.storyState.smithTemperedActs[1], true, 'AC-R12: smithTemperedActs survives SaveRYOD');
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
    console.log('  [PASS] AC-R03..AC-R07 & SaveRYOD round-trip verified');

    // AC-R08..AC-R11: ChronicleRyod, RyodStoryUI & Worker Bundle runtime check
    const noSpoiler = ChronicleRyod.buildLlmStorySupplement({ storyBible: sb }, { ryodStory: { actRoman: 'I', discoveredTablets: ['t1'], totalTablets: 6, trueNameUnlocked: false, nemesisTrueName: sb.nemesis.trueName } });
    assert.ok(!noSpoiler.includes(sb.nemesis.trueName), 'AC-R08 negative: LLM supplement hides True Name before unlock');
    const dir = ChronicleRyod.buildSceneSketchDirective({ biome: 'obsidian', avatarId: 'lich', storyBible: sb }, { player: { avatarId: 'lich' } });
    assert.ok(dir.includes('arch-lich') && dir.includes('volcanic obsidian'), 'AC-R08: sketch directive embeds biome & avatar silhouette');

    const crSrc = fs.readFileSync(path.join(ROOT, 'server/public/js/chronicle/chronicle-ryod.js'), 'utf8');
    assert.ok(!/sensei|kensei|ryu|ronin|samurai/i.test(crSrc), 'AC-R08 voice isolation: zero Japanese terms in chronicle-ryod');

    // XSS & Hall cap in RyodStoryUI
    global.window = global;
    const storeMap = new Map();
    global.localStorage = { getItem: (k) => storeMap.get(k) || null, setItem: (k, v) => storeMap.set(k, v) };
    for (let i = 0; i < 25; i++) RyodStoryUI.saveHallOfWorldsEntry({ id: `r${i}`, title: `Run ${i}`, epitaph: '<img src=x onerror=alert(1)>' });
    assert.strictEqual(RyodStoryUI.loadHallOfWorlds().length, 20, 'AC-R10: Hall of Forged Worlds caps at 20');
    delete global.window;
    delete global.localStorage;

    const workerBundle = require(path.join(ROOT, 'server/public/js/cartridges-worker-bundle.js'));
    const sess = workerBundle.createCartridgeSession({ realm: 'ryod', user: 'v5_worker', ryodBlueprint: bp });
    const frames = sess.handleCommand('key .');
    assert.ok(frames && frames[0] && frames[0].ryodStory && frames[0].ryodStory.actNumber === 1, 'AC-R12: Worker bundle emits frame.ryodStory');
    console.log('  [PASS] AC-R08..AC-R12: ChronicleRyod, RyodStoryUI Hall & Worker bundle runtime');

    // Gemini thought-part filter & fenced JSON extraction in ryod-routes.js
    const { extractGeminiResponseText } = require(path.join(ROOT, 'server/src/ryod-routes.js'));
    const thoughtPayload = {
        candidates: [{
            content: {
                parts: [
                    { thought: true, text: 'Internal chain of thought...' },
                    { text: '```json\n{"title":"Obsidian Spire"}\n```' }
                ]
            }
        }]
    };
    const extracted = extractGeminiResponseText(thoughtPayload).replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
    assert.strictEqual(JSON.parse(extracted).title, 'Obsidian Spire', 'extractGeminiResponseText must ignore .thought parts');
    assert.strictEqual(extractGeminiResponseText({ candidates: [{ content: { parts: [{ thought: true, text: 'only thought' }] } }] }), '');
    console.log('  [PASS] ryod-routes extractGeminiResponseText filters .thought parts');

    console.log('\nRESULT: ALL RYOD 5.0 STORY & IMMERSION TESTS PASSED.');
}

run().catch((err) => {
    console.error('FAILED:', err);
    process.exit(1);
});
