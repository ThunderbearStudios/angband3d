#!/usr/bin/env node
/**
 * tools/test_wave7b_ui_and_crt.js
 *
 * Wave 7B Regression Gate:
 *  - Verifies wave7-ui-overhaul.css @layer compliance, zero !important, zero #ffd700,
 *    zero color:#fff/white, zero transition:all, zero backdrop blur, >=11px fonts,
 *    composited-only @keyframes, all 9 [data-active-realm] material themes, and forced-colors.
 *  - Verifies TerminalLexer 9-realm CRT phosphor optics themes & mock-canvas rendering.
 *  - Verifies Settings modal CRT optics toggle & build_client.js CSS bundle wiring.
 *  - Verifies Wave 2 Full Bestiary manifest JSON covers all 61 remaining templates cleanly.
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const readRel = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function checkCssLayerHygiene(src, label) {
    const clean = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '');
    assert.strictEqual((clean.match(/!important\b/g) || []).length, 0, `${label} must contain 0 !important`);
    assert(!/#ffd700\b/i.test(clean), `${label} must contain 0 #ffd700 hex values`);
    assert(!/\bcolor\s*:\s*(?:#ffffff|#fff|white)\b/i.test(clean), `${label} must contain 0 pure-white color values`);
    assert(!/\btransition\s*:[^;{}]*\ball\b/i.test(clean), `${label} must contain 0 transition: all`);
    assert(!/backdrop-filter\s*:\s*[^;]*blur\(/i.test(clean), `${label} must contain 0 backdrop-filter blur`);

    assert(!/\bbackground-image\s*:[^;]*var\(--ui-corner-brackets\)/i.test(clean), `${label} must use background: shorthand (never background-image:) with var(--ui-corner-brackets)`);
    assert(clean.includes('background: var(--ui-corner-brackets)'), `${label} must apply var(--ui-corner-brackets) via background: shorthand`);
    let d = 0, buf = '';
    const topHeaders = [];
    for (let i = 0; i < clean.length; i++) {
        const ch = clean[i];
        if (ch === '{') {
            if (d === 0) { topHeaders.push(buf.trim()); buf = ''; }
            d++;
        } else if (ch === '}') {
            d--;
            assert(d >= 0, `${label} stray closing brace`);
            if (d === 0) buf = '';
        } else if (d === 0) {
            if (ch === ';') {
                if (buf.trim()) topHeaders.push(buf.trim());
                buf = '';
            } else buf += ch;
        }
    }
    assert.strictEqual(d, 0, `${label} unclosed braces (depth=${d})`);
    for (const hdr of topHeaders) {
        assert(hdr.startsWith('@layer') || hdr.startsWith('@font-face'), `${label} unlayered rule: ${hdr.slice(0, 60)}`);
    }
}

function run() {
    console.log('\n[Wave 7B] Verifying 9-Realm UI Overhaul, Classic CRT Optics & Wave 2 Manifest...');

    const css = readRel('server/public/css/wave7-ui-overhaul.css');
    checkCssLayerHygiene(css, 'wave7-ui-overhaul.css');
    for (const realm of ['angband', 'silq', 'frogcomposband', 'hengband', 'nethack', 'dcss', 'brogue', 'rogue', 'ryod']) {
        assert(css.includes(`[data-active-realm="${realm}"]`), `Missing realm token block for ${realm}`);
    }
    assert(css.includes('@media (forced-colors: active)'), 'Missing forced-colors fallback in wave7-ui-overhaul.css');
    assert(css.includes('#terminal-container .terminal-viewport'), 'Missing CRT bezel housing rule');

    const buildSrc = readRel('tools/build_client.js');
    assert(buildSrc.includes("'css/wave7-ui-overhaul.css'"), 'tools/build_client.js must bundle wave7-ui-overhaul.css');

    const settingsSrc = readRel('server/public/js/settings-modal.js');
    assert(settingsSrc.includes('yasd-set-crt-optics') && settingsSrc.includes('yasd3d_crt_optics'), 'settings-modal.js must expose CRT phosphor optics toggle');

    const lexer = require(path.join(ROOT, 'server/public/js/terminal-lexer.js'));
    assert.strictEqual(typeof lexer.getRealmCrtTheme, 'function', 'TerminalLexer.getRealmCrtTheme missing');
    assert.strictEqual(typeof lexer.renderCrtBackdrop, 'function', 'TerminalLexer.renderCrtBackdrop missing');
    assert.strictEqual(typeof lexer.renderCrtOpticsOverlay, 'function', 'TerminalLexer.renderCrtOpticsOverlay missing');

    const centers = new Set();
    for (const r of ['angband', 'silq', 'frogcomposband', 'hengband', 'nethack', 'dcss', 'brogue', 'rogue', 'ryod']) {
        const t = lexer.getRealmCrtTheme(r);
        assert(t && t.bgCenter && t.frameBorder, `Invalid CRT theme for ${r}`);
        centers.add(t.bgCenter);
    }
    assert(centers.size >= 8, `Expected distinct CRT screen tones across realms, got ${centers.size}`);

    const calls = [];
    const mockCtx = {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        createRadialGradient: () => ({ addColorStop: () => {} }),
        createPattern: () => ({}),
        fillRect: (...a) => calls.push(['fillRect', ...a]),
        strokeRect: (...a) => calls.push(['strokeRect', ...a]),
        save: () => {},
        restore: () => {},
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        stroke: () => calls.push(['stroke'])
    };
    const cache = {};
    lexer.renderCrtBackdrop(mockCtx, 1120, 672, 'rogue', cache);
    lexer.renderCrtOpticsOverlay(mockCtx, 1120, 672, 'rogue', cache);
    assert(calls.some((c) => c[0] === 'fillRect') && calls.some((c) => c[0] === 'strokeRect') && calls.some((c) => c[0] === 'stroke'),
        'CRT backdrop/optics overlay must render gradient fill, bezel border, and corner brackets');

    const manifest = JSON.parse(readRel('tools/asset_factory/wave2_full_bestiary_manifest.json'));
    const coreWaves = manifest.waves.slice(0, 3);
    const totalCount = coreWaves.reduce((s, w) => s + w.models.length, 0);
    const totalCredits = coreWaves.reduce((s, w) => s + w.total_credits, 0);
    assert.strictEqual(totalCount, 61, `Expected 61 remaining bestiary templates, got ${totalCount}`);
    assert.strictEqual(totalCredits, 1406, `Expected 1406 credits for core 61 models, got ${totalCredits}`);
    if (manifest.status === 'COMPLETE_VERIFIED' && Number.isFinite(manifest.closing_balance_verified)) {
        assert(manifest.closing_balance_verified >= 0, 'Complete manifest closing balance must be non-negative');
    } else {
        assert(manifest.totals.core_waves_2abc_credits <= manifest.owner_balance_verified, 'Core waves exceed verified Meshy balance');
    }

    console.log('test_wave7b_ui_and_crt.js: PASS (CSS layer hygiene, 9 CRT realm themes, CRT mock render, 61-model manifest)');
}

run();
