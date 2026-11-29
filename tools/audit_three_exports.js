#!/usr/bin/env node
/**
 * tools/audit_three_exports.js
 * Scans all ENGINE3D_APP_FILES + vendor GLTFLoader/OBJLoader/KTX2Loader/PostFX consumers
 * for THREE.<Symbol> property accesses so three-v2-entry.js can use tree-shakeable named imports.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const jsDir = path.join(ROOT, 'server', 'public', 'js');
const FILES = fs.existsSync(jsDir)
    ? fs.readdirSync(jsDir).filter((f) => f.endsWith('.js')).map((f) => `server/public/js/${f}`)
    : [];

const ADDON_SYNTH = new Set([
    'GLTFLoader', 'OBJLoader', 'KTX2Loader', 'EffectComposer',
    'RenderPass', 'UnrealBloomPass', 'GTAOPass', 'OutputPass',
    'IS_THREE_V2', 'sRGBEncoding', 'LinearEncoding', 'RGBAIntegerFormat', 'luminance'
]);

const symbols = new Set();
const patterns = [/\bTHREE\.([A-Za-z0-9_]+)/g, /\bT\.([A-Za-z0-9_]+)/g];
for (const rel of FILES) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) continue;
    const src = fs.readFileSync(abs, 'utf8');
    for (const re of patterns) {
        let m;
        while ((m = re.exec(src)) !== null) {
            if (!ADDON_SYNTH.has(m[1])) symbols.add(m[1]);
        }
    }
}

const THREE = require('three');
const valid = [];
const missing = [];
for (const sym of Array.from(symbols).sort()) {
    if (sym in THREE) valid.push(sym);
    else missing.push(sym);
}

console.log(`[audit_three_exports] Found ${symbols.size} THREE.* symbols (${valid.length} valid in three@${THREE.REVISION}, ${missing.length} non-core/legacy):`);
if (missing.length) console.log('  non-core/legacy:', missing.join(', '));
console.log(valid.join(', '));
