#!/usr/bin/env node
/**
 * tools/encode_atlases_ktx2.js
 *
 * Wave 6B: Encodes 2048x2048 Shockbolt sprite & normal atlases
 * (monster_atlas.webp, monster_normal.webp, item_atlas.webp, item_normal.webp)
 * into GPU-compressed BasisU UASTC+Zstd .ktx2 sidecars (~85.2 MB -> ~21 MB VRAM, preserving crisp alpha).
 * Original .webp files stay intact for Three.js r128 fallback.
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FORCE = process.argv.includes('--force');
const KTX2_MAGIC = Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]);

const ATLAS_TARGETS = [
    { file: 'server/public/assets/sprites/monsters/monster_atlas.webp', isColor: true, isNormal: false },
    { file: 'server/public/assets/sprites/monsters/monster_normal.webp', isColor: false, isNormal: true },
    { file: 'server/public/assets/sprites/items/item_atlas.webp', isColor: true, isNormal: false },
    { file: 'server/public/assets/sprites/items/item_normal.webp', isColor: false, isNormal: true }
];

function findSharp() {
    const local = path.join(ROOT, 'node_modules', 'sharp');
    if (fs.existsSync(local)) return require(local);
    const npxRoot = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.npm'), 'npm-cache', '_npx');
    if (fs.existsSync(npxRoot)) {
        for (const h of fs.readdirSync(npxRoot)) {
            const cand = path.join(npxRoot, h, 'node_modules', 'sharp');
            if (fs.existsSync(cand)) return require(cand);
        }
    }
    throw new Error('Could not locate sharp in node_modules or npx cache');
}

async function main() {
    const sharp = findSharp();
    const { encodeToKTX2 } = await import('ktx2-encoder');

    const imageDecoder = async (buf) => {
        const { data, info } = await sharp(Buffer.from(buf))
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });
        return {
            width: info.width,
            height: info.height,
            data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        };
    };

    let encoded = 0;
    let skipped = 0;
    let totalSrc = 0;
    let totalKtx = 0;

    for (const target of ATLAS_TARGETS) {
        const srcPath = path.join(ROOT, target.file);
        if (!fs.existsSync(srcPath)) {
            console.warn(`[encode_atlases_ktx2] Skipping missing atlas: ${target.file}`);
            continue;
        }
        const ktxPath = srcPath.replace(/\.(webp|png|jpe?g)$/i, '.ktx2');
        const srcStat = fs.statSync(srcPath);
        totalSrc += srcStat.size;

        if (!FORCE && fs.existsSync(ktxPath)) {
            const ktxStat = fs.statSync(ktxPath);
            const head = fs.readFileSync(ktxPath).subarray(0, 12);
            if (ktxStat.mtimeMs >= srcStat.mtimeMs && ktxStat.size > 1024 && head.equals(KTX2_MAGIC)) {
                totalKtx += ktxStat.size;
                skipped++;
                continue;
            }
        }

        const opts = {
            isKTX2File: true,
            isUASTC: true,
            needSupercompression: true,
            uastcLDRQualityLevel: target.isNormal ? 1 : 2,
            enableRDO: true,
            rdoQualityLevel: target.isNormal ? 1.8 : 1.5,
            isNormalMap: target.isNormal,
            isYFlip: true,
            generateMipmap: true,
            isPerceptual: target.isColor,
            isSetKTX2SRGBTransferFunc: target.isColor,
            imageDecoder
        };

        const ktxBytes = await encodeToKTX2(new Uint8Array(fs.readFileSync(srcPath)), opts);
        const outBuf = Buffer.from(ktxBytes.buffer, ktxBytes.byteOffset, ktxBytes.byteLength);
        if (outBuf.length < 1024 || !outBuf.subarray(0, 12).equals(KTX2_MAGIC)) {
            throw new Error(`Invalid KTX2 magic generated for ${ktxPath}`);
        }
        fs.writeFileSync(ktxPath, outBuf);
        totalKtx += outBuf.length;
        encoded++;
        console.log(`  ✓ ${path.basename(ktxPath)}: ${(srcStat.size / 1024).toFixed(1)} KB webp -> ${(outBuf.length / 1024).toFixed(1)} KB ktx2`);
    }

    console.log(`[encode_atlases_ktx2] PASS: ${encoded} encoded, ${skipped} fresh | WebP ${(totalSrc / 1048576).toFixed(2)} MB -> KTX2 ${(totalKtx / 1048576).toFixed(2)} MB`);
}

main().catch((err) => {
    console.error('[encode_atlases_ktx2] FAIL:', err);
    process.exit(1);
});
