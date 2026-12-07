#!/usr/bin/env node
/**
 * tools/asset_factory/stitch_contact_sheet.js
 *
 * Stitches 4-view Blender turntable PNGs into a labeled grid contact sheet
 * using the cached `sharp` package so every Wave 2 batch can be visually
 * audited in one read_file inspection.
 *
 * Usage:
 *   node tools/asset_factory/stitch_contact_sheet.js <out.png> <cols> <label=path.png> ...
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');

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

function escapeXml(s) {
    return String(s).replace(/[<>&'"]/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[ch]));
}

async function main() {
    const [, , outPng, colsArg, ...items] = process.argv;
    if (!outPng || !colsArg || items.length === 0) {
        console.error('Usage: node stitch_contact_sheet.js <out.png> <cols> <label=path.png> ...');
        process.exit(1);
    }

    const sharp = resolveCachedPkg('sharp');
    const cols = Math.max(1, parseInt(colsArg, 10) || 4);
    const cellW = 384;
    const cellH = 288;
    const labelH = 30;
    const tileH = cellH + labelH;
    const pad = 8;

    const entries = items
        .map((arg) => {
            const eq = arg.indexOf('=');
            const label = eq === -1 ? path.basename(arg, '.png') : arg.slice(0, eq);
            const imgPath = eq === -1 ? arg : arg.slice(eq + 1);
            return { label, imgPath: path.resolve(imgPath) };
        })
        .filter((e) => fs.existsSync(e.imgPath));

    if (entries.length === 0) {
        console.error('No existing turntable PNGs to stitch.');
        process.exit(1);
    }

    const rows = Math.ceil(entries.length / cols);
    const canvasW = cols * (cellW + pad) + pad;
    const canvasH = rows * (tileH + pad) + pad;

    const composites = [];
    for (let i = 0; i < entries.length; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = pad + col * (cellW + pad);
        const y = pad + row * (tileH + pad);

        const resized = await sharp(entries[i].imgPath)
            .resize(cellW, cellH, { fit: 'contain', background: { r: 24, g: 27, b: 34, alpha: 1 } })
            .png()
            .toBuffer();

        const svgLabel = Buffer.from(
            `<svg width="${cellW}" height="${labelH}" xmlns="http://www.w3.org/2000/svg">` +
            `<rect width="${cellW}" height="${labelH}" fill="#14171f"/>` +
            `<text x="10" y="21" font-family="Consolas,monospace" font-size="15" font-weight="bold" fill="#f3d28a">${escapeXml(entries[i].label)}</text>` +
            `</svg>`
        );

        composites.push({ input: svgLabel, left: x, top: y });
        composites.push({ input: resized, left: x, top: y + labelH });
    }

    fs.mkdirSync(path.dirname(path.resolve(outPng)), { recursive: true });
    await sharp({
        create: {
            width: canvasW,
            height: canvasH,
            channels: 4,
            background: { r: 12, g: 14, b: 18, alpha: 1 }
        }
    })
        .composite(composites)
        .png()
        .toFile(path.resolve(outPng));

    console.log(`✓ Stitched ${entries.length} turntables (${canvasW}x${canvasH}) -> ${outPng}`);
}

main().catch((err) => {
    console.error('[stitch_contact_sheet] FAIL:', err);
    process.exit(1);
});
