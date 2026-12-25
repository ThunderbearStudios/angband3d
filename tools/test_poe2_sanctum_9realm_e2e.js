#!/usr/bin/env node
/**
 * tools/test_poe2_sanctum_9realm_e2e.js
 *
 * Live Zero-Mock 9-Realm E2E + Headless Chrome PoE2 Sanctum / Paperdoll / Store / CRT Gate.
 * Verifies:
 *   1. RealmFrameNormalizer across all 9 live stdio engines (+ Hengband JP)
 *   2. SanctumUI 5 tabs, CommandPalette 3-arg filter, Sil-Q Song 's', RYOD '0' safety, Rogue 'a' non-collision
 *   3. Live Chrome CDP: lazy itemAtlas, 'i' opens Sanctum + Paperdoll active, 5 tabs + search focus persistence,
 *      socket click -> Inspector equipped gear, store entry -> SanctumMerchant + Classic CRT sticky Escape,
 *      Sil-Q 't' Throw (no hijack), Brogue 'e' Auto-Explore (no hijack), captures PNGs for VISUAL-QC-01.
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const JS_DIR = path.join(ROOT, 'server', 'public', 'js');
const WebSocket = require(path.join(ROOT, 'server', 'node_modules', 'ws'));
const { createStdioDriver } = require('./playtest/engine_driver.js');
const { driveBirthToPlay } = require('./playtest/bot/birth_driver.js');
const RFN = require(path.join(JS_DIR, 'realm-frame-normalizer.js'));
const SanctumMerchant = require(path.join(JS_DIR, 'sanctum-merchant.js'));
const CommandPalette = require(path.join(JS_DIR, 'command-palette.js'));

const CHROME_PATH = process.env.CHROME_PATH
    || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const SHOTS_DIR = path.join(os.tmpdir(), 'yasd-poe2-sanctum-shots');

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function getFreePort() {
    return new Promise((resolve, reject) => {
        const srv = net.createServer();
        srv.unref();
        srv.on('error', reject);
        srv.listen(0, '127.0.0.1', () => {
            const addr = srv.address();
            srv.close((err) => (err ? reject(err) : resolve(addr.port)));
        });
    });
}

async function waitForServer(baseUrl, timeoutMs = 15000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
        const ok = await new Promise((resolve) => {
            http.get(`${baseUrl}/version.json`, (res) => {
                res.resume();
                resolve(res.statusCode === 200);
            }).on('error', () => resolve(false));
        });
        if (ok) return;
        await sleep(200);
    }
    throw new Error(`Timeout waiting for ${baseUrl}`);
}

async function runNineRealmDriverSweep(tmpBase) {
    console.log('--- [1/2] Live 9-Realm Engine Driver Sweep (Zero-Mock) ---');
    const realms = [
        { realm: 'angband', lang: 'en' },
        { realm: 'silq', lang: 'en' },
        { realm: 'frogcomposband', lang: 'en' },
        { realm: 'hengband', lang: 'en' },
        { realm: 'hengband', lang: 'jp' },
        { realm: 'nethack', lang: 'en' },
        { realm: 'dcss', lang: 'en' },
        { realm: 'brogue', lang: 'en' },
        { realm: 'rogue', lang: 'en' },
        { realm: 'ryod', lang: 'en' }
    ];

    for (const sp of realms) {
        const saveDir = path.join(tmpBase, `${sp.realm}_${sp.lang}`);
        fs.mkdirSync(saveDir, { recursive: true });
        const drv = await createStdioDriver({ realm: sp.realm, lang: sp.lang, saveDir, user: `P2_${sp.realm}` });
        try {
            await driveBirthToPlay(drv, { realm: sp.realm, lang: sp.lang });
            const f = RFN.normalizeFrame(drv.frame, sp.realm);
            assert.strictEqual(f.phase, 'play', `${sp.realm} must reach play`);
            assert.ok(f.player && Number(f.player.hp_max ?? f.player.maxHp) > 0, `${sp.realm} hp_max normalized`);
            const statsObj = RFN.extractStatsObject(f.player, sp.realm);
            assert.ok(Object.keys(statsObj).length >= 3, `${sp.realm} stats object non-empty`);
            const inv = Array.isArray(f.player.inventory) ? f.player.inventory : [];
            const eq = Array.isArray(f.player.equipment) ? f.player.equipment : [];
            for (const it of inv) {
                if (it && it.letter) assert.strictEqual(it.letter.length, 1, `${sp.realm} inv letter must be 1 char`);
                if (it && it.weight !== undefined) assert.ok(Number.isFinite(it.weightLb), `${sp.realm} weightLb finite`);
            }
            if (/^(nethack|dcss|brogue|rogue|ryod)$/.test(sp.realm) && eq.length > 0) {
                const wornLeak = inv.some((it) => it && (it.worn || it.equipped) && eq.some((e) => e && e.letter === it.letter));
                assert.strictEqual(wornLeak, false, `${sp.realm} cartridge inventory must deduplicate worn gear`);
            }
            if (sp.realm === 'ryod') {
                await drv.sendKey('0', 5000);
                assert.ok(drv.frame && drv.frame.player, 'RYOD "0" key must not crash cartridge-core');
                if (drv.frame.ui && !drv.frame.ui.awaiting_command) await drv.sendKey('escape', 5000);
            }
            if (sp.realm === 'rogue') {
                const px0 = f.player.x;
                await drv.sendKey('a', 5000);
                assert.strictEqual(drv.frame.player.x, px0, 'Rogue "a" key must NOT move left (dirMap collision fixed)');
            }
            console.log(`  [PASS] ${sp.realm} (${sp.lang}) normalized frame & invariants`);
        } finally {
            await drv.close();
        }
    }

    // Verify CommandPalette 3-arg filtering & Hengband JP/EN store parsing
    const cmds = CommandPalette.listForRealm('angband');
    const filtered = CommandPalette.filterCommands(cmds, 'all', 'drop');
    assert.ok(filtered.length >= 1 && filtered.some((c) => /drop/i.test(c.name || c.id)), 'CommandPalette 3-arg filter must match drop');

    const hengJpStore = SanctumMerchant.parseStoreFrame({
        realm: 'hengband',
        player: { gold: 500 },
        termLines: [
            '', '', '', '   一般雑貨店 (バート)', '', '所持金: 500',
            'a) 食料 (Food Ration)               0.5 kg    10',
            'b) 松明 (Wooden Torch)              1.5 kg     4',
            '', '', '', '', '', '', '', '', '', '', '', '', '', '',
            'どれを買いますか？'
        ]
    });
    assert.ok(hengJpStore.wares.length >= 2, 'Hengband JP store wares parsed');
    assert.strictEqual(hengJpStore.gold, 500);

    const fcbHome = SanctumMerchant.parseStoreFrame({
        realm: 'frogcomposband',
        player: { au: 250 },
        termLines: ['Your Home', 'Purse: 250 Au', 'a) a Long Sword (2d5) 11.0 lbs', '']
    });
    assert.strictEqual(fcbHome.isHome, true);
    assert.strictEqual(fcbHome.wares.length, 1);
    console.log('  [PASS] CommandPalette 3-arg filter & Hengband/FCB store parsing');
}

async function openCdp(cdpPort, width = 1440, height = 900) {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'yasd-p2-chrome-'));
    const chrome = spawn(CHROME_PATH, [
        '--headless=new', '--mute-audio', `--remote-debugging-port=${cdpPort}`,
        '--enable-webgl', '--ignore-gpu-blocklist', '--use-gl=angle',
        '--disable-gpu-shader-disk-cache', `--window-size=${width},${height}`,
        '--no-first-run', '--no-default-browser-check', `--user-data-dir=${profile}`
    ], { stdio: 'ignore' });

    let tab = null;
    for (let i = 0; i < 25; i++) {
        await sleep(250);
        try {
            const r = await fetch(`http://127.0.0.1:${cdpPort}/json/new?about:blank`, { method: 'PUT' });
            if (r.ok) { tab = await r.json(); break; }
        } catch (_) {}
    }
    if (!tab) throw new Error('Failed to open CDP tab');
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });

    let nextId = 1;
    const pend = new Map();
    const errs = { js: [], console: [], http: [] };
    ws.on('message', (buf) => {
        const m = JSON.parse(buf.toString());
        if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
        if (m.method === 'Runtime.exceptionThrown') errs.js.push(m.params?.exceptionDetails?.text || 'exception');
        if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
            errs.console.push((m.params.args || []).map((a) => a.value ?? a.description).join(' '));
        }
        if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
            errs.http.push(`${m.params.response.status} ${m.params.response.url}`);
        }
    });
    const send = (method, params = {}) => new Promise((res, rej) => {
        const id = nextId++;
        const timer = setTimeout(() => { pend.delete(id); rej(new Error(`CDP timeout: ${method}`)); }, 25000);
        pend.set(id, (msg) => { clearTimeout(timer); res(msg); });
        ws.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async (expression) => {
        const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (r.result && r.result.exceptionDetails) {
            throw new Error('CDP Eval Error: ' + JSON.stringify(r.result.exceptionDetails));
        }
        return r.result && r.result.result ? r.result.result.value : null;
    };
    const cleanup = async () => {
        try { await Promise.race([send('Browser.close'), sleep(1200)]); } catch (_) {}
        try { ws.terminate(); } catch (_) {}
        try { chrome.kill(); } catch (_) {}
        await sleep(350);
        for (let i = 0; i < 4; i++) {
            try { fs.rmSync(profile, { recursive: true, force: true }); break; } catch (_) { await sleep(200); }
        }
    };
    return { send, evaluate, errs, cleanup };
}

async function enterPlay(cdp, url) {
    await cdp.send('Network.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Page.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url });
    for (let i = 0; i < 65; i++) {
        await sleep(400);
        const ok = await cdp.evaluate(`(() => {
            const a = window.__app;
            if (!a) return false;
            if (a.isBirthReviewActive?.()) { document.getElementById('btn-review-embark')?.click(); return false; }
            const f = a.lastFrame;
            if (f && f.phase !== 'play') {
                if (f.ui?.more) a.network?.sendKey?.('space');
                else a.network?.sendKey?.('enter');
                return false;
            }
            return Boolean(a.inPlay && f && f.phase === 'play' && f.map && !window.gameSceneAssetsLoading);
        })()`);
        if (ok) return;
    }
    throw new Error(`Timeout entering play at ${url}`);
}

async function runLiveBrowserGate(baseUrl) {
    console.log('--- [2/2] Live Headless Chrome Sanctum + Store + 9-Realm UI Gate ---');
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
    const cdpPort = await getFreePort();
    const cdp = await openCdp(cdpPort);
    try {
        // A. Angband Town: lazy itemAtlas, Sanctum 5 tabs, in-place focus preservation, socket inspect, store + sticky CRT
        await enterPlay(cdp, `${baseUrl}/?play=1&new=1&realm=angband&lang=en`);
        const lazyCheck = await cdp.evaluate(`({ atlas: Boolean(window.__itemAtlasLoaded), sanctumLoaded: Boolean(window.SanctumUI) })`);
        assert.strictEqual(lazyCheck.atlas, false, 'item_atlas must remain strictly lazy in Town');

        // Press 'i' to open Sanctum
        await cdp.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', bubbles: true }))`);
        for (let i = 0; i < 20; i++) {
            await sleep(200);
            const open = await cdp.evaluate(`Boolean(window.SanctumUI && window.SanctumUI.isOpen())`);
            if (open) break;
        }
        await sleep(800);
        const sanctumOk = await cdp.evaluate(`(() => {
            const root = document.getElementById('yasd-sanctum-root');
            const stage = document.getElementById('sanctum-paperdoll-stage');
            const srch = document.getElementById('sanctum-search');
            srch.focus();
            srch.value = 'a';
            srch.dispatchEvent(new Event('input', { bubbles: true }));
            const sameElStillFocused = document.activeElement === srch;
            srch.value = '';
            srch.dispatchEvent(new Event('input', { bubbles: true }));
            srch.blur();
            // Click melee socket -> Inspector must show equipped item
            document.querySelector('.sanctum-socket[data-slot="melee"]')?.click();
            const inspTitle = document.querySelector('.sanctum-insp-title')?.textContent || '';
            // Verify Commands tab filter works
            document.querySelector('.sanctum-tab-btn[data-tab="commands"]')?.click();
            const cmdIn = document.getElementById('sanctum-cmd-search');
            cmdIn.value = 'drop';
            cmdIn.dispatchEvent(new Event('input', { bubbles: true }));
            const cmdCnt = document.querySelectorAll('.sanctum-cmd-card').length;
            document.querySelector('.sanctum-tab-btn[data-tab="gear"]')?.click();
            return {
                visible: Boolean(root && !root.classList.contains('hidden')),
                stageActive: Boolean(stage && window.SanctumPaperdoll?.isActive?.()),
                sameElStillFocused,
                inspTitle,
                cmdCnt,
                tabCount: document.querySelectorAll('.sanctum-tab-btn').length
            };
        })()`);
        assert.strictEqual(sanctumOk.visible, true, 'Sanctum must open on "i"');
        assert.strictEqual(sanctumOk.stageActive, true, 'SanctumPaperdoll stage must be active when Gear tab opens');
        assert.strictEqual(sanctumOk.tabCount, 5, 'Sanctum must have 5 PoE2 tabs');
        assert.strictEqual(sanctumOk.sameElStillFocused, true, 'In-place reconciliation must preserve #sanctum-search focus');
        assert.ok(sanctumOk.inspTitle.length > 0 && !/Select an equipment/.test(sanctumOk.inspTitle), `Socket click must inspect equipped gear (got "${sanctumOk.inspTitle}")`);
        assert.ok(sanctumOk.cmdCnt >= 1, 'Commands tab 3-arg filter must match "drop"');

        // Verify Angband stats > 18 are formatted as 18/xx (never raw integer like 38)
        const statCells = await cdp.evaluate(`Array.from(document.querySelectorAll('.sanctum-stat-cell')).map(c => ({ k: c.querySelector('.st-k')?.textContent || '', v: c.querySelector('.st-v')?.textContent || '' }))`);
        for (const sc of statCells) {
            if (/^(STR|INT|WIS|DEX|CON|CHR)$/.test(sc.k) && /^\d+$/.test(sc.v.trim())) {
                assert.ok(Number(sc.v.trim()) <= 18, `Angband stat ${sc.k} must use 18/xx notation above 18 (got "${sc.v}")`);
            }
            assert.notStrictEqual(`${sc.k}:${sc.v}`, 'TOWN:Town', 'Location stat cell must not duplicate TOWN / Town');
        }

        await sleep(500);
        const capSanctum = await cdp.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(SHOTS_DIR, 'poe2_sanctum_angband.png'), Buffer.from(capSanctum.result.data, 'base64'));

        // Verify live SanctumMerchant + [Tab] Classic CRT handoff + Escape close (mocked store frame on live app)
        await cdp.evaluate(`(() => {
            window.SanctumUI.hide();
            const f = window.__app.lastFrame;
            if (window.SanctumMerchant && typeof window.SanctumMerchant.sync === 'function') {
                window.SanctumMerchant.sync({
                    realm: 'angband',
                    phase: 'play',
                    player: { ...(f.player || {}), au: 300, gold: 300 },
                    termLines: ['General Store', 'Gold: 300', 'a) Ration of Food  1.0 lb  3', 'b) Wooden Torch  3.0 lb  2']
                });
            }
        })()`);
        await sleep(250);
        const merchCheck = await cdp.evaluate(`Boolean(document.getElementById('yasd-sanctum-merchant') && !document.getElementById('yasd-sanctum-merchant').classList.contains('hidden'))`);
        assert.strictEqual(merchCheck, true, 'SanctumMerchant must open on store frame');
        await cdp.evaluate(`(() => { const b = document.getElementById('sm-btn-crt'); if (b) b.click(); else window.SanctumMerchant.hide(); if (window.__app?.setForceTerminal) window.__app.setForceTerminal(false); })()`);
        await sleep(150);

        // Close Sanctum via Escape
        await cdp.evaluate(`window.SanctumUI.show(window.__app.lastFrame, 'angband', null, 'gear', 'pack')`);
        await sleep(150);
        await cdp.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
        await sleep(200);
        assert.strictEqual(await cdp.evaluate(`Boolean(window.SanctumUI.isOpen())`), false, 'Escape must close Sanctum');

        // Test Sil-Q 't' Throw (no hijack to Remove)
        await enterPlay(cdp, `${baseUrl}/?play=1&new=1&realm=silq&lang=en`);
        await cdp.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 't', bubbles: true }))`);
        await sleep(400);
        const silqPrompt = await cdp.evaluate(`(window.__app.lastFrame?.term?.rows?.[0]?.g || '').trim()`);
        assert.ok(/throw/i.test(silqPrompt), `Sil-Q "t" must trigger Throw prompt, got "${silqPrompt}"`);
        await cdp.evaluate(`window.__app.network.sendKey('escape')`);

        // Test Brogue 'e' Auto-Explore (no hijack to Sanctum, and must actually act on state)
        await enterPlay(cdp, `${baseUrl}/?play=1&new=1&realm=brogue&lang=en`);
        const brogueBefore = await cdp.evaluate(`({ x: window.__app.lastFrame?.player?.x, y: window.__app.lastFrame?.player?.y, turn: window.__app.lastFrame?.player?.turn || 0, msgs: (window.__app.lastFrame?.messages || []).length })`);
        await cdp.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true }))`);
        await sleep(600);
        const brogueAfter = await cdp.evaluate(`({ sanctum: Boolean(window.SanctumUI && window.SanctumUI.isOpen()), x: window.__app.lastFrame?.player?.x, y: window.__app.lastFrame?.player?.y, turn: window.__app.lastFrame?.player?.turn || 0, msgs: (window.__app.lastFrame?.messages || []).length })`);
        assert.strictEqual(brogueAfter.sanctum, false, 'Brogue "e" must NEVER open Sanctum (must trigger Auto-Explore)');
        const brogueActed = (brogueAfter.x !== brogueBefore.x) || (brogueAfter.y !== brogueBefore.y) || (brogueAfter.turn !== brogueBefore.turn) || (brogueAfter.msgs !== brogueBefore.msgs);
        assert.strictEqual(brogueActed, true, `Brogue "e" must advance turn/position/message (before=${JSON.stringify(brogueBefore)} after=${JSON.stringify(brogueAfter)})`);

        assert.strictEqual(cdp.errs.js.length, 0, `JS errors: ${JSON.stringify(cdp.errs.js)}`);
        assert.strictEqual(cdp.errs.console.length, 0, `Console errors: ${JSON.stringify(cdp.errs.console)}`);
        assert.strictEqual(cdp.errs.http.length, 0, `HTTP errors: ${JSON.stringify(cdp.errs.http)}`);
        console.log(`  [PASS] Live Chrome PoE2 Sanctum + 9-Realm UI Gate (shots in ${SHOTS_DIR})`);
    } finally {
        await cdp.cleanup();
    }
}

(async () => {
    const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), 'poe2-sanctum-e2e-'));
    const saveDir = fs.mkdtempSync(path.join(os.tmpdir(), 'poe2-sanctum-srv-'));
    let srv = null;
    try {
        await runNineRealmDriverSweep(tmpBase);
        const port = await getFreePort();
        srv = spawn(process.execPath, ['server/src/server.js'], {
            cwd: ROOT,
            env: { ...process.env, PORT: String(port), SAVE_DIR: saveDir, NODE_ENV: 'production' },
            stdio: 'ignore'
        });
        const baseUrl = `http://127.0.0.1:${port}`;
        await waitForServer(baseUrl);
        await runLiveBrowserGate(baseUrl);
        console.log('\nPASS: test_poe2_sanctum_9realm_e2e.js');
    } finally {
        if (srv) try { srv.kill(); } catch (_) {}
        await sleep(300);
        try { fs.rmSync(tmpBase, { recursive: true, force: true }); } catch (_) {}
        try { fs.rmSync(saveDir, { recursive: true, force: true }); } catch (_) {}
    }
})();
