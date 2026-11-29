#!/usr/bin/env node
/**
 * tools/build_frogcomposband_wasm.js
 *
 * Compiles FrogComposBand 7.1 (pure C + Headless JSON Bridge) into lazy-loadable Emscripten WASM
 * under server/public/wasm/fcb.{js,wasm,data} behind YASD_FLAGS.FCB_WASM_LOCAL.
 * Stages minimal runtime /lib/{edit,pref,file,info} + empty save/data/apex/user dirs.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const zlib = require('zlib');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const FCB_DIR = path.join(ROOT, 'variants', 'frogcomposband-src');
const SRC_DIR = path.join(FCB_DIR, 'src');
const LIB_DIR = path.join(FCB_DIR, 'lib');
const OUT_DIR = path.join(ROOT, 'server', 'public', 'wasm');

function findEmcc() {
    const candidates = ['emcc'];
    if (process.platform === 'win32') {
        candidates.unshift('C:\\emsdk\\upstream\\emscripten\\emcc.exe');
        candidates.push('C:\\emsdk\\upstream\\emscripten\\emcc.bat');
    } else if (fs.existsSync('/opt/emsdk/upstream/emscripten/emcc')) {
        candidates.unshift('/opt/emsdk/upstream/emscripten/emcc');
    }
    for (const cmd of candidates) {
        try {
            if (path.isAbsolute(cmd) && !fs.existsSync(cmd)) continue;
            execFileSync(cmd, ['--version'], { stdio: 'pipe' });
            return cmd;
        } catch (_) {}
    }
    throw new Error('emcc not found on PATH or C:\\emsdk');
}

function copyDirRecursive(src, dst) {
    fs.mkdirSync(dst, { recursive: true });
    for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
        if (ent.name === 'Makefile' || ent.name.startsWith('Makefile.')) continue;
        const s = path.join(src, ent.name);
        const d = path.join(dst, ent.name);
        if (ent.isDirectory()) copyDirRecursive(s, d);
        else if (ent.isFile()) fs.copyFileSync(s, d);
    }
}

function parseMakefileSources() {
    const raw = fs.readFileSync(path.join(SRC_DIR, 'Makefile.src'), 'utf8')
        .replace(/\\\r?\n/g, ' ');
    const extractList = (name) => {
        const m = raw.match(new RegExp(`^${name}\\s*=\\s*([^\\n]+)`, 'm'));
        return m ? m[1].trim().split(/\s+/).filter(Boolean).map((o) => o.replace(/\.o$/, '.c')) : [];
    };
    const files = new Set([
        ...extractList('CFILES'),
        ...extractList('ZFILES'),
        ...extractList('ANGFILES'),
        'main.c',
        'main-bridge.c',
        'bridge-json.c'
    ]);
    return Array.from(files).filter((f) => fs.existsSync(path.join(SRC_DIR, f)));
}

function main() {
    const emcc = findEmcc();
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const cFiles = parseMakefileSources();

    const stageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fcb-wasm-'));
    const stageLib = path.join(stageRoot, 'lib');
    try {
        for (const sub of ['edit', 'pref', 'file', 'info']) {
            const subPath = path.join(LIB_DIR, sub);
            if (fs.existsSync(subPath)) copyDirRecursive(subPath, path.join(stageLib, sub));
        }
        for (const emptySub of ['apex', 'bone', 'data', 'help', 'save', 'script', 'user', 'xtra']) {
            fs.mkdirSync(path.join(stageLib, emptySub), { recursive: true });
        }

        const outJs = path.join(OUT_DIR, 'fcb.js');
        const args = [
            '-O2',
            '-std=gnu99',
            '-Wno-everything',
            `-I${SRC_DIR}`,
            '-DUSE_BRIDGE',
            '-DHAVE_MKSTEMP',
            '-DDEFAULT_PATH="/lib/"',
            ...cFiles.map((f) => path.join(SRC_DIR, f)),
            '-s', 'ASYNCIFY=1',
            '-s', 'ASYNCIFY_STACK_SIZE=65536',
            '-s', 'MODULARIZE=1',
            '-s', 'EXPORT_NAME=createFcbModule',
            '-s', 'EXPORTED_RUNTIME_METHODS=["FS","IDBFS","stringToUTF8"]',
            '-lidbfs.js',
            '-s', 'ALLOW_MEMORY_GROWTH=1',
            '-s', 'INITIAL_MEMORY=33554432',
            '-s', 'EXIT_RUNTIME=0',
            '-s', 'ENVIRONMENT=web,worker,node',
            '--preload-file', `${stageLib}@/lib`,
            '-o', outJs
        ];

        console.log(`[build_frogcomposband_wasm] Compiling ${cFiles.length} C translation units via emcc...`);
        execFileSync(emcc, args, { stdio: 'inherit', cwd: ROOT });

        for (const f of ['fcb.js', 'fcb.wasm', 'fcb.data']) {
            const p = path.join(OUT_DIR, f);
            if (!fs.existsSync(p)) throw new Error(`Expected output missing: ${f}`);
            const raw = fs.readFileSync(p);
            const br = zlib.brotliCompressSync(raw, {
                params: { [zlib.constants.BROTLI_PARAM_QUALITY]: zlib.constants.BROTLI_MAX_QUALITY }
            });
            console.log(`  ✓ ${f}: ${(raw.length / 1024).toFixed(1)} KB (br ${(br.length / 1024).toFixed(1)} KB)`);
        }
    } finally {
        try { fs.rmSync(stageRoot, { recursive: true, force: true }); } catch (_) {}
    }
}

main();
