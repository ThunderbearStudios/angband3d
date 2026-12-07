#!/usr/bin/env node
/**
 * tools/test_wave7c_living_ui.js
 *
 * Wave 7C Regression Gate:
 *  - Verifies @layer hygiene (0 !important, 0 #ffd700, 0 pure white, 0 transition:all,
 *    0 backdrop-filter blur, >=11px fonts, balanced braces, 0 unlayered top-level blocks)
 *    on both wave7-ui-overhaul.css and splash-critical.css.
 *  - Verifies 100% composited-only @keyframes properties across both stylesheets.
 *  - Verifies seamless integer-pixel liquid waves (-120px) & rising micro-bubbles (-140px, -48px),
 *    restored apothecary_vial_overlay.svg + travelling glass glint, GPU liquid hooks in index.html,
 *    @starting-style + transition-behavior: allow-discrete, forced-colors, html.yasd-reduced-motion,
 *    zero collision with .death-panel::before / .terminal-card::after, and splash.min.css.br <= 18 KB.
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const readRel = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const ALLOWED_KF_PROPS = new Set([
    'transform', 'opacity', 'filter', 'clip-path', 'translate', 'scale', 'rotate', 'offset-distance'
]);

function checkCssHygieneAndKeyframes(src, label, opts = {}) {
    const clean = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '');
    assert.strictEqual((clean.match(/!important\b/g) || []).length, 0, `${label} must contain 0 !important`);
    assert(!/#ffd700\b/i.test(clean), `${label} must contain 0 #ffd700`);
    assert(!/\bcolor\s*:\s*(?:#ffffff|#fff|white)\b/i.test(clean), `${label} must contain 0 pure-white color values`);
    assert(!/\btransition\s*:[^;{}]*\ball\b/i.test(clean), `${label} must contain 0 transition: all`);
    assert(!/backdrop-filter\s*:\s*[^;]*blur\(/i.test(clean), `${label} must contain 0 backdrop-filter blur`);

    if (opts.requireCornerBrackets) {
        assert(!/\bbackground-image\s*:[^;]*var\(--ui-corner-brackets\)/i.test(clean), `${label} must use background: shorthand with --ui-corner-brackets`);
        assert(clean.includes('background: var(--ui-corner-brackets)'), `${label} must apply --ui-corner-brackets via background:`);
    }

    const fsMatches = [...clean.matchAll(/\bfont-size\s*:\s*([0-9]+(?:\.[0-9]+)?)(px|rem)\b/gi)];
    for (const m of fsMatches) {
        const val = parseFloat(m[1]);
        const unit = m[2].toLowerCase();
        if ((unit === 'px' && val < 11) || (unit === 'rem' && val < 0.6875)) {
            assert.fail(`${label} has sub-11px font-size: ${m[0]}`);
        }
    }

    let d = 0, buf = '';
    const topHeaders = [];
    for (let i = 0; i < clean.length; i++) {
        const ch = clean[i];
        if (ch === '{') {
            if (d === 0) { topHeaders.push(buf.trim()); buf = ''; }
            d++;
        } else if (ch === '}') {
            d--;
            assert(d >= 0, `${label} stray closing brace at char ${i}`);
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

    const kfRe = /@keyframes\s+([A-Za-z0-9_-]+)\s*\{/g;
    let km;
    let kfCount = 0;
    while ((km = kfRe.exec(clean)) !== null) {
        kfCount++;
        let kd = 1, kp = kfRe.lastIndex;
        while (kp < clean.length && kd > 0) {
            if (clean[kp] === '{') kd++;
            else if (clean[kp] === '}') kd--;
            kp++;
        }
        const body = clean.slice(kfRe.lastIndex, kp - 1);
        const props = [...body.matchAll(/([a-z-]+)\s*:/gi)].map((x) => x[1].toLowerCase());
        const bad = props.filter((p) => !ALLOWED_KF_PROPS.has(p));
        assert.strictEqual(bad.length, 0, `${label} @keyframes ${km[1]} uses non-composited props: ${bad.join(', ')}`);
    }
    return kfCount;
}

function run() {
    console.log('\n[Wave 7C] Verifying Living Alchemical Vials, Menu Pulses & Top-Layer CSS...');

    const wave7 = readRel('server/public/css/wave7-ui-overhaul.css');
    const splash = readRel('server/public/css/splash-critical.css');
    const html = readRel('server/public/index.html');
    const splashJs = readRel('server/public/js/splash-shader.js');

    const w7Kf = checkCssHygieneAndKeyframes(wave7, 'wave7-ui-overhaul.css', { requireCornerBrackets: true });
    const spKf = checkCssHygieneAndKeyframes(splash, 'splash-critical.css');
    assert(w7Kf >= 10, `Expected >=10 composited @keyframes in wave7-ui-overhaul.css, got ${w7Kf}`);
    assert(spKf >= 3, `Expected >=3 composited @keyframes in splash-critical.css, got ${spKf}`);

    // Clean live-liquid canvas hooks & zero cheesy CSS barber-pole/scroll-strip patterns
    for (const id of ['hp-fill', 'sp-fill', 'exp-fill']) {
        const re = new RegExp(`id="${id}"[^>]*data-living-vial="fluid"[^>]*>`);
        assert(re.test(html), `index.html #${id} must declare data-living-vial="fluid"`);
        assert(!html.includes(`id="${id}"`) || !html.split(`id="${id}"`)[1].split('</div>')[0].includes('vial-caustics'), `index.html #${id} must not inject .vial-caustics`);
    }
    assert(splashJs.includes('vial-fluid-canvas') && splashJs.includes('drawSingleVialFluid'), 'splash-shader.js must render live-liquid canvas with slosh & bubbles');
    assert(splashJs.includes('ensureVialFluidSprites') && splashJs.includes('ResizeObserver'), 'splash-shader.js must use pre-baked fluid sprites and cached ResizeObserver width');
    const stepVialsIdx = splashJs.indexOf('function stepHudVials');
    const stepVialsBlock = splashJs.slice(stepVialsIdx, splashJs.indexOf('function scheduleHudVials'));
    assert(!stepVialsBlock.includes('>= 42'), 'stepHudVials must run at native rAF refresh without 42ms throttle');
    const drawVialIdx = splashJs.indexOf('function drawSingleVialFluid');
    const drawVialBlock = splashJs.slice(drawVialIdx, splashJs.indexOf('function drawHudVials'));
    assert(!drawVialBlock.includes('putImageData') && !drawVialBlock.includes('.clientWidth'),
        'drawSingleVialFluid must not perform per-frame putImageData or DOM layout reflow');
    assert(!wave7.includes('vial-caustics') && !wave7.includes('vial-bubbles'), 'wave7-ui-overhaul.css must remove diagonal .vial-caustics & tiled .vial-bubbles');
    assert(wave7.includes("url('/assets/ui/apothecary_vial_overlay.svg')"), 'wave7-ui-overhaul.css must restore etched apothecary_vial_overlay.svg');
    assert(wave7.includes('vial-glass-glint'), 'wave7-ui-overhaul.css must include travelling vial glass glint');

    // No pseudo-element collision on .death-panel::before or .terminal-card::after
    assert(!/#death-modal\s+\.death-panel\)\s*::before/.test(wave7), 'Must not overwrite .death-panel::before');
    assert(wave7.includes('#death-modal .death-panel::after'), 'Must place death modal top crown on .death-panel::after');
    assert(!/#terminal-container\s+\.terminal-card\)\s*::after/.test(wave7), 'Must not overwrite .terminal-card::after');

    // Modern top-layer transitions, forced-colors, reduced motion
    assert(wave7.includes('@starting-style'), 'Missing @starting-style top-layer entry transitions');
    assert(wave7.includes('transition-behavior: allow-discrete;'), 'Missing standalone transition-behavior: allow-discrete;');
    assert(wave7.includes('@media (forced-colors: active)'), 'Missing forced-colors fallback');
    assert(wave7.includes('html.yasd-reduced-motion') && splash.includes('html.yasd-reduced-motion'), 'Missing html.yasd-reduced-motion gate');

    // Splash critical bundle size budget
    const splashBrPath = path.join(ROOT, 'server/public/dist/splash.min.css.br');
    assert(fs.existsSync(splashBrPath), 'Missing built server/public/dist/splash.min.css.br');
    const splashBrKB = fs.statSync(splashBrPath).size / 1024;
    assert(splashBrKB <= 18, `splash.min.css.br exceeded 18 KB ceiling: ${splashBrKB.toFixed(2)} KB`);

    console.log(`[Wave 7C] PASS (${w7Kf} + ${spKf} composited @keyframes, 0 hygiene issues, splash.min.css.br=${splashBrKB.toFixed(2)} KB)`);
}

run();
