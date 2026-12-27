#!/usr/bin/env node
/**
 * tools/optimize_wave6b_glbs.js
 *
 * Wave 6B Unified 3D Asset Optimizer:
 *   Pass A (Base .glb, Float32 + EXTMeshoptCompression, r128-compatible):
 *     1. Prune Dragon.glb 1,275 bloated morph targets & weights channels (6.52 MB -> <= 450 KB, preserves 63 transform channels)
 *     2. Bake static-skin 0-anim multi-mesh (hydra.glb) + flatten + join same-material primitives (werewolf/lizard/flail/hydra/bat/centaur)
 *     3. Simplify high-poly outliers (kraken <= 8500, Imp <= 6500, horse_mount <= 6500, bear/bear_armored <= 6500) + compact unused joints
 *   Pass B (Three.js r187 .ktx2.glb sidecars + ktx2-glb-manifest.json):
 *     4. Transcode embedded textures of heavy .glb (>= 1.5 MB VRAM) + referenced multi-file .gltf props into KHR_texture_basisu .ktx2.glb sidecars
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const ASSETS_ROOT = path.join(ROOT, 'server', 'public', 'assets');
const MANIFEST_PATH = path.join(ASSETS_ROOT, 'ktx2-glb-manifest.json');
const ARCHIVE_BESTIARY_DIR = path.join(ROOT, 'archive', 'godot-client-v1', 'assets', 'models', 'monsters', 'bestiary');
const FORCE = process.argv.includes('--force');

const REFERENCED_GLTFS = [
    'polyhaven/models/rock_07/rock_07.gltf',
    'polyhaven/models/sledgehammer_01/sledgehammer_01.gltf',
    'polyhaven/models/wooden_lantern_01/wooden_lantern_01.gltf',
    'polyhaven/models/kite_shield/kite_shield.gltf',
    'polyhaven/models/decorative_book_set_01/decorative_book_set_01.gltf',
    'polyhaven/models/brass_goblets/brass_goblets.gltf',
    'polyhaven/models/gothic_statue/gothic_statue.gltf',
    'polyhaven/models/wooden_handle_saber/wooden_handle_saber.gltf',
    'polyhaven/models/antique_estoc/antique_estoc.gltf',
    'polyhaven/models/antique_katana_01/antique_katana_01.gltf',
    'polyhaven/models/ornate_medieval_dagger/ornate_medieval_dagger.gltf',
    'polyhaven/models/wooden_axe/wooden_axe.gltf',
    'polyhaven/models/hatchet/hatchet.gltf',
    'polyhaven/models/ornate_war_hammer/ornate_war_hammer.gltf',
    'polyhaven/models/ornate_medieval_mace/ornate_medieval_mace.gltf',
    'polyhaven/models/brass_candleholders/brass_candleholders.gltf',
    'polyhaven/models/rusted_spade_01/rusted_spade_01.gltf',
    'polyhaven/models/picke_dirty_01/picke_dirty_01.gltf',
    'polyhaven/models/moon_rock_02/moon_rock_02.gltf',
    'polyhaven/models/street_rat/street_rat.gltf',
    'polyhaven/models/shrub_02/shrub_02.gltf',
    'polyhaven/models/shrub_04/shrub_04.gltf',
    'polyhaven/models/shrub_sorrel_01/shrub_sorrel_01.gltf',
    'polyhaven/models/fern_02/fern_02.gltf',
    'polyhaven/models/pachira_aquatica_01/pachira_aquatica_01.gltf',
    'polyhaven/models/pine_roots/pine_roots.gltf',
    'models/items/Anvil_Log.gltf',
    'models/items/Anvil.gltf',
    'models/items/Chest_Wood.gltf',
    'models/items/shrine_candles.gltf',
    'models/items/skull.gltf',
    'models/props/Barrel.gltf',
    'models/props/Crate_Wooden.gltf',
    'models/props/CandleStick_Triple.gltf',
    'models/props/bone_A.gltf'
];

const SIMPLIFY_TARGETS = {
    'kraken.glb': 8500,
    'Imp.glb': 6500,
    'horse_mount.glb': 6500,
    'bear.glb': 6500,
    'bear_armored.glb': 6500,
    'clockwork_owl.glb': 4500
};

const JOIN_MULTI_PRIM_TARGETS = new Set([
    'werewolf.glb',
    'hydra.glb',
    'flail.glb',
    'lizard.glb',
    'zombie_model.glb',
    'floating_eye.glb',
    'bat.glb',
    'centaur.glb',
    'chest_metal.glb',
    'clockwork_owl.glb'
]);

function resolveCachedPkg(pkgName) {
    const localCandidate = path.join(ROOT, 'node_modules', pkgName);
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

function walkGlbs(dir, out = []) {
    if (!fs.existsSync(dir)) return out;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) walkGlbs(full, out);
        else if (ent.name.endsWith('.glb') && !ent.name.endsWith('.ktx2.glb')) out.push(full);
    }
    return out;
}

function parseGlbJsonAndBin(filePath) {
    const buf = fs.readFileSync(filePath);
    if (buf.length < 28 || buf.toString('ascii', 0, 4) !== 'glTF') return null;
    const jsonLen = buf.readUInt32LE(12);
    const json = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
    const bin = buf.subarray(20 + jsonLen + 8);
    return { json, bin };
}

function isSafeFloat32AndValidMeshopt(filePath, vendorDecoder) {
    const parsed = parseGlbJsonAndBin(filePath);
    if (!parsed) return false;
    const { json: j, bin } = parsed;
    const exts = new Set([...(j.extensionsUsed || []), ...(j.extensionsRequired || [])]);
    if (exts.has('KHR_mesh_quantization')) return false;
    const accs = j.accessors || [];
    let totalVerts = 0;
    for (const m of (j.meshes || [])) {
        for (const p of (m.primitives || [])) {
            const posIdx = p?.attributes?.POSITION;
            if (posIdx === undefined) continue;
            const acc = accs[posIdx];
            if (!acc || acc.componentType !== 5126 || !acc.count) return false;
            if (Array.isArray(acc.min) && acc.min.some(v => !Number.isFinite(v))) return false;
            if (Array.isArray(acc.max) && acc.max.some(v => !Number.isFinite(v))) return false;
            totalVerts += acc.count;
        }
    }
    if (totalVerts <= 0) return false;
    for (const bv of (j.bufferViews || [])) {
        const ext = bv.extensions && bv.extensions.EXT_meshopt_compression;
        if (!ext) continue;
        const dst = new Uint8Array(ext.count * ext.byteStride);
        const src = new Uint8Array(bin.buffer, bin.byteOffset + (ext.byteOffset || 0), ext.byteLength);
        try {
            vendorDecoder.decodeGltfBuffer(dst, ext.count, ext.byteStride, src, ext.mode, ext.filter);
        } catch (_) {
            return false;
        }
    }
    return true;
}

function getTriangleCount(doc) {
    let tris = 0;
    for (const m of doc.getRoot().listMeshes()) {
        for (const p of m.listPrimitives()) {
            const idx = p.getIndices();
            if (idx) tris += Math.floor(idx.getCount() / 3);
            else if (p.getAttribute('POSITION')) tris += Math.floor(p.getAttribute('POSITION').getCount() / 3);
        }
    }
    return tris;
}

function getPrimCount(doc) {
    return doc.getRoot().listMeshes().reduce((s, m) => s + m.listPrimitives().length, 0);
}

function mulMat4(a, b) {
    const out = new Float32Array(16);
    for (let c = 0; c < 4; c++) {
        for (let r = 0; r < 4; r++) {
            out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
        }
    }
    return out;
}

function invertMat4(m) {
    const inv = new Float32Array(16);
    inv[0] = m[5]*m[10]*m[15] - m[5]*m[11]*m[14] - m[9]*m[6]*m[15] + m[9]*m[7]*m[14] + m[13]*m[6]*m[11] - m[13]*m[7]*m[10];
    inv[4] = -m[4]*m[10]*m[15] + m[4]*m[11]*m[14] + m[8]*m[6]*m[15] - m[8]*m[7]*m[14] - m[12]*m[6]*m[11] + m[12]*m[7]*m[10];
    inv[8] = m[4]*m[9]*m[15] - m[4]*m[11]*m[13] - m[8]*m[5]*m[15] + m[8]*m[7]*m[13] + m[12]*m[5]*m[11] - m[12]*m[7]*m[9];
    inv[12] = -m[4]*m[9]*m[14] + m[4]*m[10]*m[13] + m[8]*m[5]*m[14] - m[8]*m[6]*m[13] - m[12]*m[5]*m[10] + m[12]*m[6]*m[9];
    inv[1] = -m[1]*m[10]*m[15] + m[1]*m[11]*m[14] + m[9]*m[2]*m[15] - m[9]*m[3]*m[14] - m[13]*m[2]*m[11] + m[13]*m[3]*m[10];
    inv[5] = m[0]*m[10]*m[15] - m[0]*m[11]*m[14] - m[8]*m[2]*m[15] + m[8]*m[3]*m[14] + m[12]*m[2]*m[11] - m[12]*m[3]*m[10];
    inv[9] = -m[0]*m[9]*m[15] + m[0]*m[11]*m[13] + m[8]*m[1]*m[15] - m[8]*m[3]*m[13] - m[12]*m[1]*m[11] + m[12]*m[3]*m[9];
    inv[13] = m[0]*m[9]*m[14] - m[0]*m[10]*m[13] - m[8]*m[1]*m[14] + m[8]*m[2]*m[13] + m[12]*m[1]*m[10] - m[12]*m[2]*m[9];
    inv[2] = m[1]*m[6]*m[15] - m[1]*m[7]*m[14] - m[5]*m[2]*m[15] + m[5]*m[3]*m[14] + m[13]*m[2]*m[7] - m[13]*m[3]*m[6];
    inv[6] = -m[0]*m[6]*m[15] + m[0]*m[7]*m[14] + m[4]*m[2]*m[15] - m[4]*m[3]*m[14] - m[12]*m[2]*m[7] + m[12]*m[3]*m[6];
    inv[10] = m[0]*m[5]*m[15] - m[0]*m[7]*m[13] - m[4]*m[1]*m[15] + m[4]*m[3]*m[13] + m[12]*m[1]*m[7] - m[12]*m[3]*m[5];
    inv[14] = -m[0]*m[5]*m[14] + m[0]*m[6]*m[13] + m[4]*m[1]*m[14] - m[4]*m[2]*m[13] - m[12]*m[1]*m[6] + m[12]*m[2]*m[5];
    let det = m[0]*inv[0] + m[1]*inv[4] + m[2]*inv[8] + m[3]*inv[12];
    if (Math.abs(det) < 1e-12) return null;
    det = 1.0 / det;
    for (let i = 0; i < 16; i++) inv[i] *= det;
    return inv;
}

function bakeZeroAnimSkin(doc) {
    if (doc.getRoot().listAnimations().length > 0) return false;
    let baked = false;
    for (const node of doc.getRoot().listNodes()) {
        const skin = node.getSkin();
        const mesh = node.getMesh();
        if (!skin || !mesh) continue;
        const joints = skin.listJoints();
        const ibm = skin.getInverseBindMatrices();
        if (!ibm || joints.length === 0) continue;
        const nodeWorld = node.getWorldMatrix();
        const nodeInv = invertMat4(nodeWorld);
        if (!nodeInv) continue;
        const boneMats = new Array(joints.length);
        const ibmArr = new Float32Array(16);
        for (let j = 0; j < joints.length; j++) {
            ibm.getElement(j, ibmArr);
            boneMats[j] = mulMat4(nodeInv, mulMat4(joints[j].getWorldMatrix(), ibmArr));
        }
        for (const prim of mesh.listPrimitives()) {
            const pos = prim.getAttribute('POSITION');
            const norm = prim.getAttribute('NORMAL');
            const jAcc = prim.getAttribute('JOINTS_0');
            const wAcc = prim.getAttribute('WEIGHTS_0');
            if (!pos || !jAcc || !wAcc) continue;
            const nVerts = pos.getCount();
            const outPos = new Float32Array(nVerts * 3);
            const outNorm = norm ? new Float32Array(nVerts * 3) : null;
            const pArr = [0, 0, 0], nArr = [0, 0, 0], jArr = [0, 0, 0, 0], wArr = [0, 0, 0, 0];
            const mBlend = new Float32Array(16);
            for (let i = 0; i < nVerts; i++) {
                pos.getElement(i, pArr);
                jAcc.getElement(i, jArr);
                wAcc.getElement(i, wArr);
                mBlend.fill(0);
                let wSum = wArr[0] + wArr[1] + wArr[2] + wArr[3];
                const scaleW = wSum > 1e-6 ? (1.0 / wSum) : 1.0;
                for (let k = 0; k < 4; k++) {
                    const wk = wArr[k] * scaleW;
                    if (wk <= 1e-6) continue;
                    const bm = boneMats[jArr[k]];
                    if (!bm) continue;
                    for (let t = 0; t < 16; t++) mBlend[t] += bm[t] * wk;
                }
                if (wSum <= 1e-6) { mBlend[0] = mBlend[5] = mBlend[10] = mBlend[15] = 1; }
                const px = pArr[0], py = pArr[1], pz = pArr[2];
                outPos[i * 3] = mBlend[0] * px + mBlend[4] * py + mBlend[8] * pz + mBlend[12];
                outPos[i * 3 + 1] = mBlend[1] * px + mBlend[5] * py + mBlend[9] * pz + mBlend[13];
                outPos[i * 3 + 2] = mBlend[2] * px + mBlend[6] * py + mBlend[10] * pz + mBlend[14];
                if (outNorm) {
                    norm.getElement(i, nArr);
                    const invM = invertMat4(mBlend) || mBlend;
                    const nx = invM[0]*nArr[0] + invM[1]*nArr[1] + invM[2]*nArr[2];
                    const ny = invM[4]*nArr[0] + invM[5]*nArr[1] + invM[6]*nArr[2];
                    const nz = invM[8]*nArr[0] + invM[9]*nArr[1] + invM[10]*nArr[2];
                    const nLen = Math.hypot(nx, ny, nz) || 1;
                    outNorm[i * 3] = nx / nLen; outNorm[i * 3 + 1] = ny / nLen; outNorm[i * 3 + 2] = nz / nLen;
                }
            }
            prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(outPos));
            if (outNorm) prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(outNorm));
            prim.setAttribute('JOINTS_0', null);
            prim.setAttribute('WEIGHTS_0', null);
        }
        node.setSkin(null);
        skin.dispose();
        baked = true;
    }
    return baked;
}

function classifyTextureSlots(doc) {
    const texRoles = new Map();
    for (const mat of doc.getRoot().listMaterials()) {
        const mark = (tex, role) => {
            if (!tex) return;
            const prev = texRoles.get(tex);
            if (role === 'normal' || !prev) texRoles.set(tex, role);
        };
        mark(mat.getNormalTexture(), 'normal');
        mark(mat.getOcclusionTexture(), 'linear');
        mark(mat.getMetallicRoughnessTexture(), 'linear');
        mark(mat.getBaseColorTexture(), 'color');
        mark(mat.getEmissiveTexture(), 'color');
    }
    return texRoles;
}

async function encodeGlbSidecarKtx2(srcPath, dstKtxPath, ioKtx, encodeToKTX2, sharp, KHRTextureBasisu, EXTMeshoptCompression) {
    const doc = await ioKtx.read(srcPath);
    const textures = doc.getRoot().listTextures();
    if (textures.length === 0) return false;

    const roles = classifyTextureSlots(doc);
    let anyEncoded = false;

    const imageDecoder512 = async (buf) => {
        const { data, info } = await sharp(Buffer.from(buf))
            .resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true })
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });
        return { width: info.width, height: info.height, data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) };
    };

    for (const tex of textures) {
        const img = tex.getImage();
        if (!img || img.byteLength === 0) continue;
        if (tex.getMimeType() === 'image/ktx2') { anyEncoded = true; continue; }

        const role = roles.get(tex) || 'color';
        const meta = await sharp(Buffer.from(img)).metadata();
        const isNormal = role === 'normal';
        const needsUastc = isNormal || Boolean(meta.hasAlpha);
        const isHeroOrBoss = /\/characters\/|(?:lich_king|balrog_lord|morgoth|clockwork_owl|Dragon|demon_skull)\.glb$/i.test(String(srcPath || '').replace(/\\/g, '/'));

        const opts = isNormal ? {
            isKTX2File: true,
            isUASTC: true,
            needSupercompression: true,
            uastcLDRQualityLevel: 1,
            enableRDO: true,
            rdoQualityLevel: 2.0,
            isNormalMap: true,
            isYFlip: false,
            generateMipmap: true,
            isPerceptual: false,
            isSetKTX2SRGBTransferFunc: false,
            imageDecoder: imageDecoder512
        } : (needsUastc ? {
            isKTX2File: true,
            isUASTC: true,
            needSupercompression: true,
            uastcLDRQualityLevel: 1,
            enableRDO: true,
            rdoQualityLevel: 1.8,
            isYFlip: false,
            generateMipmap: true,
            isPerceptual: role === 'color',
            isSetKTX2SRGBTransferFunc: role === 'color',
            imageDecoder: imageDecoder512
        } : {
            isKTX2File: true,
            isUASTC: false,
            isYFlip: false,
            generateMipmap: true,
            isPerceptual: role === 'color',
            isSetKTX2SRGBTransferFunc: role === 'color',
            qualityLevel: role === 'color' ? (isHeroOrBoss ? 245 : 140) : 192,
            compressionLevel: isHeroOrBoss ? 3 : 2,
            imageDecoder: imageDecoder512
        });

        const ktxBytes = await encodeToKTX2(new Uint8Array(img), opts);
        tex.setImage(new Uint8Array(ktxBytes.buffer, ktxBytes.byteOffset, ktxBytes.byteLength));
        tex.setMimeType('image/ktx2');
        const uri = tex.getURI();
        if (uri) tex.setURI(uri.replace(/\.(png|jpe?g|webp)$/i, '.ktx2'));
        anyEncoded = true;
    }

    if (!anyEncoded) return false;
    doc.createExtension(KHRTextureBasisu).setRequired(true);
    doc.createExtension(EXTMeshoptCompression)
        .setRequired(true)
        .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });

    fs.mkdirSync(path.dirname(dstKtxPath), { recursive: true });
    await ioKtx.write(dstKtxPath, doc);
    return true;
}

async function main() {
    const core = resolveCachedPkg('@gltf-transform/core');
    const exts = resolveCachedPkg('@gltf-transform/extensions');
    const fn = resolveCachedPkg('@gltf-transform/functions');
    const meshopt = resolveCachedPkg('meshoptimizer');
    const sharp = resolveCachedPkg('sharp');
    const { encodeToKTX2 } = await import('ktx2-encoder');

    await meshopt.MeshoptSimplifier.ready;
    await meshopt.MeshoptEncoder.ready;
    await meshopt.MeshoptDecoder.ready;

    const vendorBox = { WebAssembly, Uint8Array, ArrayBuffer, console };
    vm.createContext(vendorBox);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'server/public/js/vendor/meshopt_decoder.js'), 'utf8'), vendorBox);
    await vendorBox.MeshoptDecoder.ready;
    const vendorDecoder = vendorBox.MeshoptDecoder;

    const io = new core.NodeIO()
        .registerExtensions(exts.ALL_EXTENSIONS)
        .registerDependencies({
            'meshopt.decoder': meshopt.MeshoptDecoder,
            'meshopt.encoder': meshopt.MeshoptEncoder
        });

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'yasd-w6b-'));
    const allGlbs = walkGlbs(ASSETS_ROOT);

    console.log('=== Wave 6B Pass A: Base GLB Morph/Prim/Tri Optimization ===');
    try {
        for (const src of allGlbs) {
            const baseName = path.basename(src);
            const wantDragon = baseName === 'Dragon.glb';
            const wantJoin = JOIN_MULTI_PRIM_TARGETS.has(baseName);
            const targetTris = SIMPLIFY_TARGETS[baseName] || null;
            if (!wantDragon && !wantJoin && !targetTris) continue;

            const doc = await io.read(src);
            const beforeTris = getTriangleCount(doc);
            const beforePrims = getPrimCount(doc);
            let changed = false;

            if (wantDragon) {
                let stripped = 0;
                for (const m of doc.getRoot().listMeshes()) {
                    for (const p of m.listPrimitives()) {
                        for (const t of p.listTargets()) { p.removeTarget(t); stripped++; }
                    }
                }
                for (const anim of doc.getRoot().listAnimations()) {
                    for (const ch of anim.listChannels().slice()) {
                        if (ch.getTargetPath() === 'weights') ch.dispose();
                    }
                }
                if (stripped > 0) {
                    await doc.transform(fn.prune({ keepAttributes: true }));
                    changed = true;
                    console.log(`  [Dragon] Stripped ${stripped} morph targets & weights channels`);
                }
            }

            if (wantJoin) {
                const baked = bakeZeroAnimSkin(doc);
                await doc.transform(fn.flatten(), fn.join({ keepNamed: false }), fn.prune({ keepAttributes: true }));
                const afterPrims = getPrimCount(doc);
                if (baked || afterPrims < beforePrims) {
                    changed = true;
                    console.log(`  [Join] ${baseName}: prims ${beforePrims} -> ${afterPrims}`);
                }
            }

            if (targetTris && beforeTris > targetTris * 1.05) {
                const ratio = Math.max(0.05, Math.min(0.95, targetTris / beforeTris));
                await doc.transform(
                    fn.weld(),
                    fn.simplify({ simplifier: meshopt.MeshoptSimplifier, ratio, error: 0.02, lockBorder: true }),
                    fn.prune({ keepAttributes: true })
                );
                changed = true;
                console.log(`  [Simplify] ${baseName}: tris ${beforeTris} -> ${getTriangleCount(doc)}`);
            }

            if (changed) {
                doc.createExtension(exts.EXTMeshoptCompression)
                    .setRequired(true)
                    .setEncoderOptions({ method: exts.EXTMeshoptCompression.EncoderMethod.FILTER });
                const tmpOut = path.join(tmpRoot, baseName);
                await io.write(tmpOut, doc);
                if (isSafeFloat32AndValidMeshopt(tmpOut, vendorDecoder)) {
                    const oldKB = (fs.statSync(src).size / 1024).toFixed(1);
                    const newKB = (fs.statSync(tmpOut).size / 1024).toFixed(1);
                    fs.copyFileSync(tmpOut, src);
                    const archPath = path.join(ARCHIVE_BESTIARY_DIR, baseName);
                    if (src.replace(/\\/g, '/').includes('/assets/models/monsters/') && fs.existsSync(archPath)) {
                        fs.copyFileSync(src, archPath);
                    }
                    console.log(`  ✓ ${baseName}: ${oldKB} KB -> ${newKB} KB`);
                } else {
                    console.warn(`  ! Skipped ${baseName}: failed Float32/Meshopt round-trip check`);
                }
            }
        }

        console.log('\n=== Wave 6B Pass B: KTX2 GLB Sidecars + Manifest ===');
        const manifest = {};
        const targets = [];

        for (const fp of allGlbs) {
            const parsed = parseGlbJsonAndBin(fp);
            if (!parsed || !parsed.json.images || parsed.json.images.length === 0) continue;
            let vramBytes = 0;
            for (const img of parsed.json.images) {
                if (img.bufferView === undefined) continue;
                const bv = parsed.json.bufferViews[img.bufferView];
                const ibuf = parsed.bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
                try {
                    const meta = await sharp(ibuf).metadata();
                    vramBytes += Math.round((meta.width || 0) * (meta.height || 0) * 4 * 1.333);
                } catch (_) {}
            }
            const isPriorityKtx = /^(MountainLion|feline_predator|Skull|demon_skull|clockwork_owl|ring_signet)\.glb$/i.test(path.basename(fp));
            if (isPriorityKtx || vramBytes >= 1.5 * 1048576) targets.push({ src: fp, isGltf: false });
        }

        for (const rel of REFERENCED_GLTFS) {
            const fp = path.join(ASSETS_ROOT, rel);
            if (fs.existsSync(fp)) targets.push({ src: fp, isGltf: true });
        }

        let ktxWritten = 0, ktxFresh = 0;
        for (const item of targets) {
            const relAsset = '/' + 'assets/' + path.relative(ASSETS_ROOT, item.src).replace(/\\/g, '/');
            const dstSidecar = item.isGltf
                ? item.src.replace(/\.gltf$/i, '.ktx2.glb')
                : item.src.replace(/\.glb$/i, '.ktx2.glb');
            const dstRelAsset = '/' + 'assets/' + path.relative(ASSETS_ROOT, dstSidecar).replace(/\\/g, '/');

            const srcStat = fs.statSync(item.src);
            if (!FORCE && fs.existsSync(dstSidecar) && fs.statSync(dstSidecar).mtimeMs >= srcStat.mtimeMs && fs.statSync(dstSidecar).size > 256) {
                manifest[relAsset] = dstRelAsset;
                ktxFresh++;
                continue;
            }

            try {
                const ok = await encodeGlbSidecarKtx2(item.src, dstSidecar, io, encodeToKTX2, sharp, exts.KHRTextureBasisu, exts.EXTMeshoptCompression);
                if (ok) {
                    manifest[relAsset] = dstRelAsset;
                    ktxWritten++;
                    if (ktxWritten % 15 === 0 || ktxWritten <= 5) {
                        console.log(`  ✓ sidecar: ${path.basename(dstSidecar)} (${(fs.statSync(dstSidecar).size / 1024).toFixed(1)} KB)`);
                    }
                }
            } catch (err) {
                console.warn(`  ! Failed KTX2 sidecar for ${relAsset}: ${err.message}`);
            }
        }

        const keepSet = new Set(Object.values(manifest).map((rel) => path.resolve(ROOT, 'server', 'public', rel.replace(/^\//, ''))));
        let pruned = 0;
        const walkAll = (dir) => {
            if (!fs.existsSync(dir)) return;
            for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
                const p = path.join(dir, ent.name);
                if (ent.isDirectory()) walkAll(p);
                else if (ent.name.endsWith('.ktx2.glb') && !keepSet.has(path.resolve(p))) {
                    fs.unlinkSync(p);
                    try { if (fs.existsSync(p + '.gz')) fs.unlinkSync(p + '.gz'); } catch (_) {}
                    try { if (fs.existsSync(p + '.br')) fs.unlinkSync(p + '.br'); } catch (_) {}
                    pruned++;
                }
            }
        };
        walkAll(ASSETS_ROOT);
        fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
        console.log(`[optimize_wave6b_glbs] PASS: ${ktxWritten} written, ${ktxFresh} fresh, ${pruned} pruned | manifest entries=${Object.keys(manifest).length}`);
    } finally {
        try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch (_) {}
    }
}

main().catch((err) => {
    console.error('[optimize_wave6b_glbs] FAIL:', err);
    process.exit(1);
});
