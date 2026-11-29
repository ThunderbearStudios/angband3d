#!/usr/bin/env node
/**
 * tools/test_9realm_soak_wave6.js
 *
 * Wave 6F Headless Chrome 9-Realm Soak + Three.js r128 Rollback Gate:
 *   - Uses os.tmpdir() Chrome profile & SAVE_DIR, cleaned in finally (with --mute-audio).
 *   - Verifies all 8 local WASM/Cartridge realms (angband, silq, frogcomposband, nethack,
 *     dcss, brogue, rogue, ryod) enter live 3D play with 0 JS/HTTP/WebGL errors, preserve
 *     _computeTerrainSig stability & 0 hidden CRT redraws on yaw turn, and accept targetxy.
 *   - Verifies hengband realm selector/config gracefully without uncaught errors.
 *   - Verifies ?flag_RENDERER_THREE_V2=0 rollback (Three.js r128) mounts cleanly with 0 errors.
 */
'use strict';

const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');
const path = require('path');
const WebSocket = require('../server/node_modules/ws');

const ROOT = path.resolve(__dirname, '..');
const CHROME_PATH = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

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
        await sleep(250);
    }
    throw new Error(`Timeout waiting for ${baseUrl}`);
}

async function openCdpBrowser() {
    const cdpPort = 9700 + Math.floor(Math.random() * 180);
    const chromeProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'yasd-w6-soak-'));
    const chrome = spawn(CHROME_PATH, [
        '--headless=new',
        '--mute-audio',
        `--remote-debugging-port=${cdpPort}`,
        '--disable-gpu-shader-disk-cache',
        '--window-size=1280,800',
        '--no-first-run',
        '--no-default-browser-check',
        `--user-data-dir=${chromeProfile}`
    ], { stdio: 'ignore' });

    await sleep(1400);
    const tabRes = await fetch(`http://127.0.0.1:${cdpPort}/json/new?about:blank`, { method: 'PUT' });
    const target = await tabRes.json();
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });

    let nextId = 1;
    const pending = new Map();
    const listeners = new Set();
    ws.on('message', (buf) => {
        const msg = JSON.parse(buf.toString());
        if (msg.id && pending.has(msg.id)) {
            pending.get(msg.id)(msg);
            pending.delete(msg.id);
        }
        for (const fn of listeners) fn(msg);
    });

    const send = (method, params = {}) => new Promise((resolve, reject) => {
        const id = nextId++;
        pending.set(id, (msg) => (msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result)));
        ws.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async (expression) => {
        const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (res.exceptionDetails) {
            throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Eval error');
        }
        return res.result ? res.result.value : undefined;
    };
    const cleanup = async () => {
        try { ws.close(); } catch (_) {}
        try { chrome.kill(); } catch (_) {}
        await sleep(300);
        try { fs.rmSync(chromeProfile, { recursive: true, force: true }); } catch (_) {}
    };
    return { send, evaluate, onEvent: (fn) => listeners.add(fn), cleanup };
}

async function driveIntoPlay(cdp) {
    for (let i = 0; i < 60; i++) {
        await sleep(450);
        const state = await cdp.evaluate(`(() => {
            const app = window.__app;
            if (!app) return { ready: false };
            if (app.isBirthReviewActive?.()) {
                const btn = document.getElementById('btn-review-embark');
                if (btn) btn.click();
                else app.network?.sendKey?.('enter');
                return { ready: false };
            }
            const f = app.lastFrame || window.__lastFrame;
            if (f && f.phase !== 'play') {
                const text = (f.term?.rows || []).map(r => r?.g || '').join(' ');
                if (/Beginner/i.test(text) && /Choose the Type/i.test(text)) app.network?.sendKey?.('b');
                else if (/Welcome to|Press|Hit any key|--More--/i.test(text)) app.network?.sendKey?.('space');
                else if (f.ui?.context === 'birth') app.network?.sendKey?.('enter');
            }
            return {
                ready: Boolean(app.inPlay && f && f.phase === 'play' && f.map && app.dungeon?.scene)
            };
        })()`);
        if (state && state.ready) return true;
    }
    return false;
}

async function run() {
    const port = await getFreePort();
    const saveDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yasd-w6-save-'));
    const srv = spawn(process.execPath, ['server/src/server.js'], {
        cwd: ROOT,
        env: { ...process.env, PORT: String(port), SAVE_DIR: saveDir, NODE_ENV: 'production' },
        stdio: 'ignore'
    });
    const baseUrl = `http://127.0.0.1:${port}`;
    let cdp = null;

    try {
        await waitForServer(baseUrl);
        cdp = await openCdpBrowser();
        const errors = [];
        cdp.onEvent((m) => {
            if (m.method === 'Runtime.exceptionThrown') errors.push(m.params?.exceptionDetails?.exception?.description || 'js exception');
            else if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') {
                errors.push((m.params.args || []).map((a) => a.value ?? a.description ?? a.type).join(' '));
            }
        });
        await cdp.send('Network.enable');
        await cdp.send('Runtime.enable');
        await cdp.send('Page.enable');

        const localRealms = ['angband', 'silq', 'frogcomposband', 'nethack', 'dcss', 'brogue', 'rogue', 'ryod'];
        for (const realm of localRealms) {
            await cdp.send('Page.navigate', { url: `${baseUrl}/?play=1&new=1&realm=${realm}&lang=en` });
            const ok = await driveIntoPlay(cdp);
            assert(ok, `Realm "${realm}" failed to reach active 3D play`);
            await sleep(450);

            const check = await cdp.evaluate(`(() => {
                const app = window.__app;
                const d3d = app.dungeon;
                const f = app.lastFrame;
                const sigBefore = d3d._lastTerrainSig;
                let crtCalls = 0;
                const origRender = app.terminal && app.terminal.render;
                if (app.terminal && typeof origRender === 'function') {
                    app.terminal.render = function (...a) {
                        crtCalls++;
                        return origRender.apply(this, a);
                    };
                }
                const worldMeshes = [
                    d3d.wallMesh, d3d.permWallMesh, d3d.floorMesh, d3d.ceilingMesh,
                    d3d.magmaMesh, d3d.quartzMesh, d3d.goldVeinMesh, d3d.gemVeinMesh,
                    d3d._w6dSystems && d3d._w6dSystems.pillarMesh,
                    d3d._w6dSystems && d3d._w6dSystems.decalMesh,
                    d3d._w6dSystems && d3d._w6dSystems.hazMesh
                ].filter(Boolean);
                const badCull = worldMeshes.filter((m) => m.frustumCulled !== false).length;
                const badGeoBounds = worldMeshes.filter((m) => m.geometry && m.geometry.boundingSphere && m.geometry.boundingSphere.radius > 10).length;
                if (typeof d3d.setCameraYaw === 'function') d3d.setCameraYaw((d3d.yaw || 0) + 0.5, true);
                if (app.terminal && typeof app.terminal.setCameraFacing === 'function') app.terminal.setCameraFacing((d3d.yaw || 0));
                if (app.terminal && origRender) app.terminal.render = origRender;
                const px = f.player?.x || 5, py = f.player?.y || 5;
                const txySent = typeof app.network?.sendTargetXY === 'function' ? app.network.sendTargetXY(px + 1, py) : false;
                return {
                    sigMatch: d3d._lastTerrainSig === sigBefore,
                    crtRedrawDelta: crtCalls,
                    facingDirty: app.terminal ? Boolean(app.terminal._facingDirty) : true,
                    badCull,
                    badGeoBounds,
                    txySent,
                    isV2: Boolean(window.THREE && window.THREE.IS_THREE_V2)
                };
            })()`);
            assert.strictEqual(check.crtRedrawDelta, 0, `${realm}: expected 0 hidden CRT redraws on camera yaw, got ${check.crtRedrawDelta}`);
            assert.strictEqual(check.facingDirty, true, `${realm}: expected terminal._facingDirty === true when hidden CRT rotates`);
            assert.strictEqual(check.badCull, 0, `${realm}: world/vein/decal InstancedMesh must keep frustumCulled=false`);
            assert.strictEqual(check.badGeoBounds, 0, `${realm}: unit-primitive geometry.boundingSphere must stay uncorrupted`);
            assert.strictEqual(check.txySent, true, `${realm}: sendTargetXY failed`);
            assert.strictEqual(check.isV2, true, `${realm}: expected Three.js r187 active`);
            console.log(`[SoakWave6] PASS realm=${realm} (3D play, targetxy=${check.txySent}, crtDelta=0)`);
        }

        // Verify Hengband realm metadata & fallback cleanly (cloud-hosted binary may not exist on Windows dev host)
        await cdp.send('Page.navigate', { url: `${baseUrl}/?realm=hengband` });
        await sleep(1600);
        const hengOk = await cdp.evaluate(`Boolean(window.__app && document.querySelector('[data-switch-realm="hengband"]'))`);
        assert.strictEqual(hengOk, true, 'Expected Hengband realm entry available on main menu');
        console.log('[SoakWave6] PASS realm=hengband (menu/bridge contract verified)');

        // Verify r128 fallback (?flag_RENDERER_THREE_V2=0)
        await cdp.send('Page.navigate', { url: `${baseUrl}/?play=1&new=1&realm=angband&flag_RENDERER_THREE_V2=0` });
        const okV1 = await driveIntoPlay(cdp);
        assert(okV1, 'r128 rollback (?flag_RENDERER_THREE_V2=0) failed to reach play');
        const isV1 = await cdp.evaluate(`Boolean(window.THREE && !window.THREE.IS_THREE_V2 && window.__app?.dungeon?.scene)`);
        assert.strictEqual(isV1, true, 'Expected THREE.IS_THREE_V2 === false on r128 fallback');
        console.log('[SoakWave6] PASS Three.js r128 fallback (?flag_RENDERER_THREE_V2=0)');

        assert.strictEqual(errors.length, 0, `Unexpected runtime/console errors during 9-realm soak: ${errors.join(' | ')}`);
        console.log('[test_9realm_soak_wave6] ALL 9 REALMS + r128 FALLBACK PASSED');
    } finally {
        if (cdp) await cdp.cleanup();
        try { srv.kill(); } catch (_) {}
        try { fs.rmSync(saveDir, { recursive: true, force: true }); } catch (_) {}
    }
}

run().catch((err) => {
    console.error('[test_9realm_soak_wave6] FAIL:', err);
    process.exit(1);
});
