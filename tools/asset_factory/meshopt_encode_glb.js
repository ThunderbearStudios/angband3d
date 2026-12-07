#!/usr/bin/env node
/**
 * tools/asset_factory/meshopt_encode_glb.js
 *
 * Encodes one or more Float32 GLBs with EXT_meshopt_compression (EncoderMethod.FILTER),
 * preserving zero KHR_mesh_quantization, Float32 POSITION, skins, and animations, and
 * verifies round-trip decoding via server/public/js/vendor/meshopt_decoder.js.
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function resolveCachedPkg(pkgName) {
    const localCandidate = path.join(REPO_ROOT, 'node_modules', pkgName);
    if (fs.existsSync(localCandidate)) return require(localCandidate);
    const npxCache = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.npm'), 'npm-cache', '_npx');
    if (fs.existsSync(npxCache)) {
        for (const h of fs.readdirSync(npxCache)) {
            const p = path.join(npxCache, h, 'node_modules', pkgName);
            if (fs.existsSync(p)) return require(p);
        }
    }
    throw new Error(`Missing package ${pkgName} in node_modules or npx cache`);
}

function readGlbJsonAndBin(filePath) {
    const buf = fs.readFileSync(filePath);
    if (buf.length < 28 || buf.readUInt32LE(0) !== 0x46546c67) return null;
    const jsonLen = buf.readUInt32LE(12);
    const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
    const bin = buf.subarray(20 + jsonLen + 8);
    return { json, bin };
}

function isSafeFloat32AndValidMeshopt(glbPath, MeshoptDecoder) {
    const parsed = readGlbJsonAndBin(glbPath);
    if (!parsed) return false;
    const { json, bin } = parsed;
    const exts = new Set([...(json.extensionsUsed || []), ...(json.extensionsRequired || [])]);
    if (exts.has('KHR_mesh_quantization') || !exts.has('EXT_meshopt_compression')) return false;
    for (const m of (json.meshes || [])) {
        for (const p of (m.primitives || [])) {
            const posIdx = p.attributes && p.attributes.POSITION;
            const acc = posIdx !== undefined ? json.accessors[posIdx] : null;
            if (!acc || acc.componentType !== 5126) return false;
        }
    }
    for (const bv of (json.bufferViews || [])) {
        const ext = bv.extensions && bv.extensions.EXT_meshopt_compression;
        if (!ext) continue;
        const dst = new Uint8Array(ext.count * ext.byteStride);
        const src = new Uint8Array(bin.buffer, bin.byteOffset + (ext.byteOffset || 0), ext.byteLength);
        MeshoptDecoder.decodeGltfBuffer(dst, ext.count, ext.byteStride, src, ext.mode, ext.filter);
    }
    return true;
}

async function main() {
    const args = process.argv.slice(2);
    if (args.length === 0) {
        console.error('Usage: node tools/asset_factory/meshopt_encode_glb.js <file1.glb> [file2.glb ...]');
        process.exit(1);
    }

    const core = resolveCachedPkg('@gltf-transform/core');
    const exts = resolveCachedPkg('@gltf-transform/extensions');
    const meshopt = resolveCachedPkg('meshoptimizer');
    await meshopt.MeshoptEncoder.ready;

    const decoderSrc = fs.readFileSync(path.join(REPO_ROOT, 'server/public/js/vendor/meshopt_decoder.js'), 'utf8');
    const decCtx = { WebAssembly, Uint8Array, ArrayBuffer, console };
    vm.createContext(decCtx);
    vm.runInContext(decoderSrc, decCtx);
    await decCtx.MeshoptDecoder.ready;
    const vendorDecoder = decCtx.MeshoptDecoder;

    const io = new core.NodeIO()
        .registerExtensions(exts.ALL_EXTENSIONS)
        .registerDependencies({
            'meshopt.encoder': meshopt.MeshoptEncoder,
            'meshopt.decoder': meshopt.MeshoptDecoder
        });

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yasd-meshopt-'));
    try {
        for (const relOrAbs of args) {
            const target = path.resolve(relOrAbs);
            if (!fs.existsSync(target)) throw new Error(`Missing GLB: ${target}`);
            const beforeBytes = fs.statSync(target).size;
            const doc = await io.read(target);
            doc.createExtension(exts.EXTMeshoptCompression)
                .setRequired(true)
                .setEncoderOptions({ method: exts.EXTMeshoptCompression.EncoderMethod.FILTER });
            const tmpOut = path.join(tmpDir, path.basename(target));
            await io.write(tmpOut, doc);
            if (!isSafeFloat32AndValidMeshopt(tmpOut, vendorDecoder)) {
                throw new Error(`Float32/Meshopt validation failed on ${target}`);
            }
            fs.copyFileSync(tmpOut, target);
            const afterBytes = fs.statSync(target).size;
            console.log(`✓ meshopt: ${path.relative(REPO_ROOT, target)} (${(beforeBytes / 1024).toFixed(1)} KB -> ${(afterBytes / 1024).toFixed(1)} KB)`);
        }
    } finally {
        try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
    }
}

main().catch((err) => {
    console.error('[meshopt_encode_glb] FAIL:', err);
    process.exit(1);
});
