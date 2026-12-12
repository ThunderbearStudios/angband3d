#!/usr/bin/env node
/**
 * tools/asset_factory/pack_meshy_town_atlases.js
 *
 * Extracts baseColor, normal (nor_gl), and metallicRoughness maps from the 6 raw Meshy
 * 2K PBR GLBs in assets_src/meshy_town/*.glb, composites them into two compact single-atlas
 * Poly Haven-style PBR sets (KTX2-encoded via encode_polyhaven_ktx2.js):
 *   - server/public/assets/polyhaven/textures/town_angband_atlas/  (2048x2048 2x2)
 *   - server/public/assets/polyhaven/textures/town_frontier_atlas/ (2048x1024 2x1)
 * And remaps UVs + Float32 EXT_meshopt_compression onto the Blender-normalized GLBs
 * (assets_src/meshy_town/norm/*.glb -> server/public/assets/models/kits/town/{angband,frontier}/*.glb).
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const RAW_DIR = path.join(REPO_ROOT, 'assets_src', 'meshy_town');
const NORM_DIR = path.join(RAW_DIR, 'norm');
const TOWN_KITS_DIR = path.join(REPO_ROOT, 'server', 'public', 'assets', 'models', 'kits', 'town');
const PH_TEX_DIR = path.join(REPO_ROOT, 'server', 'public', 'assets', 'polyhaven', 'textures');

function resolveCachedPkg(pkgName) {
    const local = path.join(REPO_ROOT, 'node_modules', pkgName);
    if (fs.existsSync(local)) return require(local);
    const npx = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.npm'), 'npm-cache', '_npx');
    if (fs.existsSync(npx)) {
        for (const h of fs.readdirSync(npx)) {
            const p = path.join(npx, h, 'node_modules', pkgName);
            if (fs.existsSync(p)) return require(p);
        }
    }
    throw new Error(`Missing package ${pkgName}`);
}

const ATLAS_DEFS = [
    {
        atlasId: 'town_angband_atlas',
        outSubDir: 'angband',
        cols: 2,
        rows: 2,
        tilePx: 1024,
        slots: [
            { name: 'angband_facade_bay', qx: 0, qyFromBottom: 1 },
            { name: 'angband_corner_buttress', qx: 1, qyFromBottom: 1 },
            { name: 'angband_shop_portico', qx: 0, qyFromBottom: 0 },
            { name: 'angband_descent_gatehouse', qx: 1, qyFromBottom: 0 }
        ]
    },
    {
        atlasId: 'town_frontier_atlas',
        outSubDir: 'frontier',
        cols: 2,
        rows: 1,
        tilePx: 1024,
        slots: [
            { name: 'frontier_cabin_bay', qx: 0, qyFromBottom: 0 },
            { name: 'frontier_shop_porch', qx: 1, qyFromBottom: 0 }
        ]
    }
];

async function buildAtlasAndGlbs() {
    const core = resolveCachedPkg('@gltf-transform/core');
    const exts = resolveCachedPkg('@gltf-transform/extensions');
    const meshopt = resolveCachedPkg('meshoptimizer');
    const sharp = resolveCachedPkg('sharp');
    await meshopt.MeshoptEncoder.ready;
    await meshopt.MeshoptDecoder.ready;

    const io = new core.NodeIO()
        .registerExtensions(exts.ALL_EXTENSIONS)
        .registerDependencies({
            'meshopt.encoder': meshopt.MeshoptEncoder,
            'meshopt.decoder': meshopt.MeshoptDecoder
        });

    const outGlbPaths = [];

    for (const atlas of ATLAS_DEFS) {
        const W = atlas.cols * atlas.tilePx;
        const H = atlas.rows * atlas.tilePx;
        const compDiff = [];
        const compNor = [];
        const compArm = [];

        for (const sl of atlas.slots) {
            const rawDoc = await io.read(path.join(RAW_DIR, `${sl.name}.glb`));
            const mat = rawDoc.getRoot().listMaterials()[0];
            if (!mat) throw new Error(`Missing material in ${sl.name}`);

            const left = sl.qx * atlas.tilePx;
            const top = (atlas.rows - 1 - sl.qyFromBottom) * atlas.tilePx;

            const prepTile = async (tex, isMR = false) => {
                if (!tex) {
                    return sharp({
                        create: { width: atlas.tilePx, height: atlas.tilePx, channels: 3, background: isMR ? { r: 255, g: 215, b: 0 } : { r: 128, g: 128, b: 255 } }
                    }).png().toBuffer();
                }
                const imgBuf = Buffer.from(tex.getImage());
                // Convert glTF top-down orientation into bottom-up PolyHaven/TextureLoader flipY=true orientation
                let pipeline = sharp(imgBuf).flip().resize(atlas.tilePx, atlas.tilePx, { fit: 'fill', kernel: 'lanczos3' }).removeAlpha();
                if (isMR) {
                    // Meshy metallicRoughness packs roughness=G, metalness=B. Set R=255 (AO=1.0) for PolyHaven ARM parity!
                    const raw = await pipeline.raw().toBuffer();
                    for (let i = 0; i < raw.length; i += 3) raw[i] = 255;
                    return sharp(raw, { raw: { width: atlas.tilePx, height: atlas.tilePx, channels: 3 } }).png().toBuffer();
                }
                return pipeline.png().toBuffer();
            };

            compDiff.push({ input: await prepTile(mat.getBaseColorTexture(), false), left, top });
            compNor.push({ input: await prepTile(mat.getNormalTexture(), false), left, top });
            compArm.push({ input: await prepTile(mat.getMetallicRoughnessTexture(), true), left, top });

            // Remap UVs cleanly onto normalized Blender GLB and save Float32 Meshopt GLB
            const normDoc = await io.read(path.join(NORM_DIR, `${sl.name}.glb`));
            const padU = 4.0 / W;
            const padV = 4.0 / H;
            const scaleU = (1.0 / atlas.cols) - padU * 2.0;
            const scaleV = (1.0 / atlas.rows) - padV * 2.0;
            const offU = (sl.qx / atlas.cols) + padU;
            const offV = (sl.qyFromBottom / atlas.rows) + padV;

            for (const m of normDoc.getRoot().listMeshes()) {
                for (const p of m.listPrimitives()) {
                    const uv = p.getAttribute('TEXCOORD_0');
                    if (!uv) continue;
                    const xy = [0, 0];
                    for (let i = 0; i < uv.getCount(); i++) {
                        uv.getElement(i, xy);
                        const uClamped = Math.max(0.0, Math.min(1.0, xy[0]));
                        const vClamped = Math.max(0.0, Math.min(1.0, xy[1]));
                        uv.setElement(i, [offU + uClamped * scaleU, offV + vClamped * scaleV]);
                    }
                    // Add white vertex color attribute for BatchedMesh compatibility
                    const pos = p.getAttribute('POSITION');
                    if (pos && !p.getAttribute('COLOR_0')) {
                        const colArr = new Float32Array(pos.getCount() * 3).fill(1.0);
                        p.setAttribute('COLOR_0', normDoc.createAccessor().setType('VEC3').setArray(colArr));
                    }
                }
            }
            normDoc.createExtension(exts.EXTMeshoptCompression)
                .setRequired(true)
                .setEncoderOptions({ method: exts.EXTMeshoptCompression.EncoderMethod.FILTER });

            const outGlb = path.join(TOWN_KITS_DIR, atlas.outSubDir, `${sl.name}.glb`);
            fs.mkdirSync(path.dirname(outGlb), { recursive: true });
            await io.write(outGlb, normDoc);
            outGlbPaths.push(outGlb);
            console.log(`✓ Packed & remapped ${path.relative(REPO_ROOT, outGlb)} (${(fs.statSync(outGlb).size / 1024).toFixed(1)} KB)`);
        }

        const outTexDir = path.join(PH_TEX_DIR, atlas.atlasId);
        fs.mkdirSync(outTexDir, { recursive: true });
        await sharp({ create: { width: W, height: H, channels: 3, background: { r: 96, g: 96, b: 96 } } })
            .composite(compDiff).jpeg({ quality: 92 }).toFile(path.join(outTexDir, 'diff.jpg'));
        await sharp({ create: { width: W, height: H, channels: 3, background: { r: 128, g: 128, b: 255 } } })
            .composite(compNor).jpeg({ quality: 95 }).toFile(path.join(outTexDir, 'nor_gl.jpg'));
        await sharp({ create: { width: W, height: H, channels: 3, background: { r: 255, g: 215, b: 0 } } })
            .composite(compArm).jpeg({ quality: 90 }).toFile(path.join(outTexDir, 'arm.jpg'));
        console.log(`✓ Composited ${atlas.atlasId} (${W}x${H})`);
    }
}

buildAtlasAndGlbs().catch((err) => {
    console.error('[pack_meshy_town_atlases] FAIL:', err);
    process.exit(1);
});
