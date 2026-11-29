#!/usr/bin/env node
'use strict';

/**
 * tools/upload_r2_assets.js
 * Uploads static /assets/* and /wasm/* from server/public into a Cloudflare R2 bucket
 * under a versioned release prefix (e.g. v13.3.0/assets/...).
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'server', 'public');
const TARGET_SUBDIRS = ['assets', 'wasm'];

const MIME_MAP = {
    '.glb': 'model/gltf-binary',
    '.gltf': 'model/gltf+json',
    '.bin': 'application/octet-stream',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.ktx2': 'image/ktx2',
    '.svg': 'image/svg+xml',
    '.json': 'application/json; charset=utf-8',
    '.wasm': 'application/wasm',
    '.js': 'application/javascript; charset=utf-8',
    '.mp3': 'audio/mpeg',
    '.ogg': 'audio/ogg',
    '.webm': 'video/webm',
    '.mp4': 'video/mp4',
    '.woff2': 'font/woff2',
    '.ico': 'image/x-icon',
    '.md': 'text/markdown; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8'
};

function parseArgs(argv) {
    let bucket = 'yasd3d-assets';
    let prefix = '';
    let dryRun = false;
    let concurrency = 6;
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--dry-run') dryRun = true;
        else if (a === '--bucket' && argv[i + 1]) bucket = argv[++i];
        else if (a === '--prefix' && argv[i + 1]) prefix = argv[++i];
        else if (a === '--concurrency' && argv[i + 1]) {
            const parsed = parseInt(argv[++i], 10);
            if (!isNaN(parsed)) concurrency = Math.max(1, Math.min(12, parsed));
        }
    }
    if (!prefix) {
        try {
            const verJson = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'version.json'), 'utf8'));
            prefix = `v${verJson.v || verJson.version || '13.3.0'}`;
        } catch (_) {
            prefix = 'v13.3.0';
        }
    }
    prefix = prefix.replace(/^\/+|\/+$/g, '');
    return { bucket, prefix, dryRun, concurrency };
}

function collectFiles() {
    const out = [];
    function walk(dir) {
        if (!fs.existsSync(dir)) return;
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                walk(full);
            } else if (entry.isFile()) {
                const rel = path.relative(PUBLIC_DIR, full).replace(/\\/g, '/');
                if (rel.endsWith('.br') || rel.endsWith('.gz')) continue;
                out.push({
                    fullPath: full,
                    relPath: rel,
                    size: fs.statSync(full).size,
                    contentType: MIME_MAP[path.extname(rel).toLowerCase()] || 'application/octet-stream'
                });
            }
        }
    }
    for (const sub of TARGET_SUBDIRS) {
        walk(path.join(PUBLIC_DIR, sub));
    }
    out.sort((a, b) => a.relPath.localeCompare(b.relPath));
    return out;
}

function runWrangler(args) {
    const localWrangler = path.join(ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
    const npxCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js');
    let bin;
    let cmdArgs;
    if (fs.existsSync(localWrangler)) {
        bin = process.execPath;
        cmdArgs = [localWrangler, ...args];
    } else if (fs.existsSync(npxCli)) {
        bin = process.execPath;
        cmdArgs = [npxCli, '--yes', 'wrangler', ...args];
    } else {
        bin = 'npx';
        cmdArgs = ['--yes', 'wrangler', ...args];
    }
    return new Promise((resolve) => {
        const child = spawn(bin, cmdArgs, { cwd: ROOT, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
        let stderr = '';
        let stdout = '';
        child.stdout.on('data', (d) => { stdout += d.toString(); });
        child.stderr.on('data', (d) => { stderr += d.toString(); });
        child.on('error', (err) => resolve({ status: 1, stdout, stderr: err.message || String(err) }));
        child.on('close', (code) => resolve({ status: code === null ? 1 : code, stdout, stderr }));
    });
}

async function uploadOne(opts, f) {
    const key = `${opts.prefix}/${f.relPath}`;
    const cacheCtrl = /\.(mp3|wav|ogg)$/i.test(f.relPath)
        ? 'public,max-age=604800,no-transform'
        : 'public,max-age=31536000,immutable';
    const args = [
        'r2', 'object', 'put',
        `${opts.bucket}/${key}`,
        '--file', f.fullPath,
        '--content-type', f.contentType,
        '--cache-control', cacheCtrl,
        '--remote'
    ];
    let res = await runWrangler(args);
    if (res.status !== 0) {
        await new Promise((r) => setTimeout(r, 400));
        res = await runWrangler(args);
    }
    if (res.status !== 0) {
        throw new Error(`Failed uploading ${key}: ${res.stderr || res.stdout}`);
    }
}

async function main() {
    const opts = parseArgs(process.argv.slice(2));
    const files = collectFiles();
    const totalMb = (files.reduce((s, f) => s + f.size, 0) / (1024 * 1024)).toFixed(2);
    console.log(`[upload_r2_assets] bucket=${opts.bucket} prefix=${opts.prefix} files=${files.length} size=${totalMb}MB dryRun=${opts.dryRun}`);

    if (opts.dryRun) {
        console.log('[upload_r2_assets] Sample keys:', files.slice(0, 5).map(f => `${opts.prefix}/${f.relPath}`));
        process.exit(0);
    }

    let nextIdx = 0;
    let uploaded = 0;
    const workerCount = Math.min(opts.concurrency, Math.max(1, files.length));
    const workers = Array.from({ length: workerCount }, async () => {
        while (true) {
            const idx = nextIdx++;
            if (idx >= files.length) return;
            await uploadOne(opts, files[idx]);
            uploaded++;
            if (uploaded % 50 === 0 || uploaded === files.length) {
                console.log(`[upload_r2_assets] Uploaded ${uploaded}/${files.length}...`);
            }
        }
    });
    await Promise.all(workers);
    console.log(`[upload_r2_assets] Complete: ${uploaded} objects uploaded to ${opts.bucket}/${opts.prefix}/`);
}

main().catch((err) => {
    console.error(`[upload_r2_assets] ${err && err.message ? err.message : err}`);
    process.exit(1);
});
