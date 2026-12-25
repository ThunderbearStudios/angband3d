#!/usr/bin/env node
/**
 * tools/build_client.js
 *
 * Concatenates classic global/IIFE client scripts & CSS sheets in exact execution order
 * and minifies via esbuild.transform (NEVER esbuild --bundle, preserving shared globals).
 * Emits code-split runtime chunks + 3 lazy feature chunks under server/public/dist/.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');
const PUB_DIR = path.join(ROOT, 'server', 'public');
const DIST_DIR = path.join(PUB_DIR, 'dist');

const ENGINE3D_APP_FILES = [
    'js/dungeon3d-three-compat.js',
    'js/dungeon3d-outdoor.js',
    'js/dungeon3d-foliage.js',
    'js/dungeon3d-v2-pipeline.js',
    'js/dungeon3d-lightmap.js',
    'js/dungeon3d-model-governor.js',
    'js/master-bestiary.js',
    'js/master-item-registry.js',
    'js/dungeon3d-proc-textures.js',
    'js/dungeon3d-environment.js',
    'js/dungeon3d-vfx.js',
    'js/dungeon3d-atmosphere.js',
    'js/monster-atlas-resolver.js',
    'js/dungeon3d.js',
    'js/dungeon3d-fow-tex.js',
    'js/dungeon3d-chunks.js',
    'js/dungeon3d-lights.js',
    'js/dungeon3d-decals.js',
    'js/dungeon3d-mechanisms.js',
    'js/dungeon3d-realm-kits.js',
    'js/dungeon3d-tactical.js',
    'js/dungeon3d-town.js',
    'js/dungeon3d-outdoor-props.js'
];

const JS_BUNDLES = {
    'boot.min.js': [
        'js/boot.js',
        'js/safe-html.js',
        'js/i18n-locale.js',
        'js/device.js',
        'js/web-primitives.js',
        'js/save-vault-client.js',
        'js/realm-carousel.js',
        'js/splash-shader.js'
    ],
    'engine3d.min.js': [
        'js/vendor/three.min.js',
        'js/vendor/meshopt_decoder.js',
        'js/vendor/OBJLoader.js',
        'js/vendor/GLTFLoader.js',
        ...ENGINE3D_APP_FILES
    ],
    'demo.min.js': [
        'js/demo-player.js'
    ],
    'game.min.js': [
        'js/realm-cartridge.js',
        'js/realm-frame-normalizer.js',
        'js/screen-modal-coordinator.js',
        'js/screen-context.js',
        'js/menu-router.js',
        'js/grimoire-renderers.js',
        'js/grimoire-deck.js',
        'js/quick-actions.js',
        'js/action-catalog.js',
        'js/realm-keys.js',
        'js/command-dispatcher.js',
        'js/command-palette.js',
        'js/prompt-mirror.js',
        'js/item-sheet-rules.js',
        'js/item-sheet.js',
        'js/entity-menu.js',
        'js/gamepad.js',
        'js/radial-menu.js',
        'js/audio-director.js',
        'js/audio.js',
        'js/audio-ambience.js',
        'js/terminal-lexer.js',
        'js/terminal.js',
        'js/hud-telemetry.js',
        'js/hud-layout.js',
        'js/hud.js',
        'js/network.js',
        'js/local_bridge.js',
        'js/input-autonav.js',
        'js/input.js',
        'js/birth-review.js',
        'js/settings-modal.js',
        'js/app.js',
        'js/mobile-console.js'
    ],
    'chronicle.min.js': [
        'js/chronicle/chronicle-store.js',
        'js/chronicle/chronicle-ryod.js',
        'js/chronicle/chronicle-grounder.js',
        'js/chronicle/chronicle-filter.js',
        'js/chronicle/chronicle-story-weaver.js',
        'js/chronicle/chronicle-audio.js',
        'js/chronicle/chronicle-llm.js',
        'js/chronicle/yasd-sketch-composer.js',
        'js/chronicle/chronicle-manager.js'
    ],
    'ryod-forge.min.js': [
        'js/realm-content-pool.js',
        'js/ryod-story-bibles.js',
        'js/ryod-compiler.js',
        'js/ryod-forge.js'
    ],
    'adventurer-guide.min.js': [
        'js/adventurer-guide.js'
    ],
    'tactical-hud.min.js': [
        'js/audio-acoustics.js',
        'js/ryod-story-ui.js',
        'js/yasd-autopsy.js',
        'js/survival-strip-adapter.js',
        'js/threat-roster.js',
        'js/merchant-overlay.js',
        'js/realm-unique-bar.js'
    ],
    'sanctum-ui.min.js': [
        'js/sanctum-paperdoll.js',
        'js/sanctum-ui.js',
        'js/sanctum-merchant.js'
    ]
};

const CSS_BUNDLES = {
    'splash.min.css': [
        'css/splash-critical.css'
    ],
    'app.min.css': [
        'css/tokens.css',
        'css/dungeon.css',
        'css/realm-cards.css',
        'css/hud-skin.css',
        'css/chronicle.css',
        'css/sightline-polish.css',
        'css/wave6-tactical.css',
        'css/wave7-ui-overhaul.css'
    ],
    'mobile-console.min.css': [
        'css/mobile-console.css'
    ],
    'sanctum-ui.min.css': [
        'css/sanctum-ui.css'
    ]
};

function readConcat(files, sep) {
    return files.map((rel) => {
        const abs = path.join(PUB_DIR, rel);
        if (!fs.existsSync(abs)) {
            throw new Error(`Missing source file for bundle: ${rel}`);
        }
        let src = fs.readFileSync(abs, 'utf8');
        if (rel === 'js/splash-shader.js') {
            src = src.replace(/`((?:(?!\$\{)[^`])*void main\(\)(?:(?!\$\{)[^`])*)`/g, (_, glsl) => {
                const compact = glsl
                    .replace(/\/\/[^\n]*/g, '')
                    .split(/\r?\n/)
                    .map((line) => line.trim())
                    .filter(Boolean)
                    .join('\n');
                return '`' + compact + '`';
            });
            const hasWebm = fs.existsSync(path.join(PUB_DIR, 'assets', 'yasd3d_logo_loop.webm'));
            const hasMp4 = fs.existsSync(path.join(PUB_DIR, 'assets', 'yasd3d_logo_loop.mp4'));
            src = `if (typeof window !== 'undefined' && !window.__YASD_SPLASH_LOOP) { window.__YASD_SPLASH_LOOP = { webm: ${hasWebm}, mp4: ${hasMp4} }; }\n` + src;
        }
        return `/* === ${rel} === */\n${src}`;
    }).join(sep);
}

async function main() {
    fs.mkdirSync(DIST_DIR, { recursive: true });
    let totalRaw = 0;
    let totalMin = 0;

    console.log('=== YASD 3D Client Asset Bundler (esbuild.transform) ===\n');
    console.log('BUNDLE'.padEnd(28) + 'RAW KB'.padStart(10) + 'MIN KB'.padStart(10) + '  SAVED');
    console.log('-'.repeat(58));

    for (const [outName, files] of Object.entries(JS_BUNDLES)) {
        const concat = readConcat(files, '\n;\n');
        const res = await esbuild.transform(concat, {
            loader: 'js',
            minify: true,
            target: 'es2020',
            legalComments: 'none'
        });
        const outPath = path.join(DIST_DIR, outName);
        fs.writeFileSync(outPath, res.code, 'utf8');
        execFileSync(process.execPath, ['--check', outPath], { stdio: 'pipe' });

        const rawBytes = Buffer.byteLength(concat, 'utf8');
        const minBytes = Buffer.byteLength(res.code, 'utf8');
        totalRaw += rawBytes;
        totalMin += minBytes;
        const pct = ((1 - minBytes / rawBytes) * 100).toFixed(1);
        console.log(`${outName.padEnd(28)}${(rawBytes / 1024).toFixed(1).padStart(10)}${(minBytes / 1024).toFixed(1).padStart(10)}  -${pct}%`);
    }

    // Wave 4A: Dual-bundle engine3d-v2.min.js (Three.js r187 ESM -> IIFE + shared ENGINE3D_APP_FILES)
    const threeV2Entry = path.join(PUB_DIR, 'js/vendor/three-v2-entry.js');
    if (fs.existsSync(threeV2Entry)) {
        const esmBuild = await esbuild.build({
            entryPoints: [threeV2Entry],
            bundle: true,
            format: 'iife',
            minify: true,
            target: 'es2020',
            define: { 'import.meta.url': '"https://yasd3d.com/dist/"' },
            write: false,
            legalComments: 'none'
        });
        const v2VendorCode = (esmBuild.outputFiles && esmBuild.outputFiles[0] && esmBuild.outputFiles[0].text) || '';
        const appConcat = readConcat(ENGINE3D_APP_FILES, '\n;\n');
        const appRes = await esbuild.transform(appConcat, {
            loader: 'js',
            minify: true,
            target: 'es2020',
            legalComments: 'none'
        });
        const combinedV2 = `${v2VendorCode}\n;\n${appRes.code}`;
        const outV2Path = path.join(DIST_DIR, 'engine3d-v2.min.js');
        fs.writeFileSync(outV2Path, combinedV2, 'utf8');
        execFileSync(process.execPath, ['--check', outV2Path], { stdio: 'pipe' });
        const rawV2Bytes = Buffer.byteLength(v2VendorCode, 'utf8') + Buffer.byteLength(appConcat, 'utf8');
        const minV2Bytes = Buffer.byteLength(combinedV2, 'utf8');
        totalRaw += rawV2Bytes;
        totalMin += minV2Bytes;
        const pctV2 = ((1 - minV2Bytes / rawV2Bytes) * 100).toFixed(1);
        console.log(`${'engine3d-v2.min.js'.padEnd(28)}${(rawV2Bytes / 1024).toFixed(1).padStart(10)}${(minV2Bytes / 1024).toFixed(1).padStart(10)}  -${pctV2}%`);
    }

    for (const [outName, files] of Object.entries(CSS_BUNDLES)) {
        const concat = readConcat(files, '\n');
        const res = await esbuild.transform(concat, {
            loader: 'css',
            minify: true,
            target: 'es2020',
            legalComments: 'none'
        });
        const outPath = path.join(DIST_DIR, outName);
        fs.writeFileSync(outPath, res.code, 'utf8');

        const rawBytes = Buffer.byteLength(concat, 'utf8');
        const minBytes = Buffer.byteLength(res.code, 'utf8');
        totalRaw += rawBytes;
        totalMin += minBytes;
        const pct = ((1 - minBytes / rawBytes) * 100).toFixed(1);
        console.log(`${outName.padEnd(28)}${(rawBytes / 1024).toFixed(1).padStart(10)}${(minBytes / 1024).toFixed(1).padStart(10)}  -${pct}%`);
    }

    console.log('-'.repeat(58));
    const totPct = ((1 - totalMin / totalRaw) * 100).toFixed(1);
    console.log(`TOTAL${' '.repeat(23)}${(totalRaw / 1024).toFixed(1).padStart(10)}${(totalMin / 1024).toFixed(1).padStart(10)}  -${totPct}%`);
    console.log('\nbuild_client.js: PASS');
}

main().catch((err) => {
    console.error('[build_client] FAIL:', err);
    process.exit(1);
});
