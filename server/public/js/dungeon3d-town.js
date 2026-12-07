/**
 * Dungeon3DTown — Procedural Town Cluster Architecture (WS-4 / v12.3.1)
 *
 * Decomposes interior Town building footprints into 100%-solid maximal
 * rectangles (never roofing streets, courtyards, or open plazas), builds
 * UV-mapped gabled roofs & plaster gables with tiled slate/kawara normal maps,
 * amber-lit mullioned windows, and crenellated stone battlements.
 *
 * Zero CylinderGeometry (L35.1 invariant safe). Dual UMD + IIFE for browser & tests.
 */
(function (root) {
    'use strict';

    const DEFAULT_CELL_SIZE = 2.0;
    const DEFAULT_WALL_HEIGHT = 3.0;

    function isPerimeterWallCoord(x, y, w, h) {
        return x <= 1 || x >= w - 2 || y <= 1 || y >= h - 2;
    }

    function readRawFeat(d3d, map, x, y) {
        if (!d3d || typeof d3d.getFeatAt !== 'function') {
            const row = map && map.rows && map.rows[y];
            if (!row || !row.f || x * 2 + 1 >= row.f.length) return 0;
            return ((parseInt(row.f[x * 2], 16) || 0) << 4) | (parseInt(row.f[x * 2 + 1], 16) || 0);
        }
        return d3d.getFeatAt(map, x, y);
    }

    function isStoreFeat(feat) {
        return (feat >= 7 && feat <= 14) || (feat >= 32 && feat <= 40);
    }

    function isTownRoofClusterTile(feat, glyph, isBuildingCheck) {
        if (glyph === '^' || feat === 30) return false; // Never treat mountains as town buildings
        if (feat === 60 || (glyph === '0' && feat === 60)) return false; // Never roof Sil-Q Forge
        if (feat === 21 || feat === 22) return true;
        if (isStoreFeat(feat)) return true;
        return typeof isBuildingCheck === 'function' ? Boolean(isBuildingCheck(feat)) : false;
    }

    /**
     * Find the highest-scoring 100%-solid unclaimed rectangle in [x0..x1] x [y0..y1]
     * using largest-rectangle-in-histogram per row. Prefers thick buildings (minDim >= 3)
     * over thin strips so adjoining wall wings never slice a rectangular building.
     */
    function findBestSolidRect(unclaimed, w, yMin, yMax, xMin, xMax) {
        const subW = xMax - xMin + 1;
        const heights = new Int32Array(subW);
        const stack = new Int32Array(subW + 1);
        let best = null;
        let bestScore = -1;

        for (let y = yMin; y <= yMax; y++) {
            const rowOff = y * w;
            for (let i = 0; i < subW; i++) {
                heights[i] = unclaimed[rowOff + xMin + i] ? (heights[i] + 1) : 0;
            }
            let top = 0;
            for (let i = 0; i <= subW; i++) {
                const curH = i < subW ? heights[i] : 0;
                while (top > 0 && heights[stack[top - 1]] > curH) {
                    const hRect = heights[stack[--top]];
                    const leftIdx = top > 0 ? stack[top - 1] + 1 : 0;
                    const wRect = i - leftIdx;
                    if (wRect > 0 && hRect > 0) {
                        const area = wRect * hRect;
                        const minD = wRect < hRect ? wRect : hRect;
                        const maxD = wRect > hRect ? wRect : hRect;
                        const thickWeight = minD >= 3 ? 4.0 : (minD === 2 ? 2.0 : 1.0);
                        const score = area * thickWeight - maxD * 0.25;
                        if (score > bestScore) {
                            bestScore = score;
                            best = {
                                minX: xMin + leftIdx,
                                maxX: xMin + i - 1,
                                minY: y - hRect + 1,
                                maxY: y
                            };
                        }
                    }
                }
                stack[top++] = i;
            }
        }
        return best;
    }

    /**
     * Decomposes interior Town building footprints into disjoint 100%-solid
     * rectangles classified as either pitched-roof `'building'` blocks or
     * unroofed crenellated `'fortress_wall'` curtain walls. Never spans across
     * streets, plazas, moats, or courtyards.
     */
    function computeTownClusters(map, w, h, d3d) {
        const clusters = [];
        if (!map || !map.rows || w <= 4 || h <= 4) return clusters;

        const unclaimed = new Uint8Array(w * h);
        const clusterable = new Uint8Array(w * h);
        const featGrid = new Uint16Array(w * h);
        const xMin = 2, xMax = w - 3, yMin = 2, yMax = h - 3;

        for (let y = yMin; y <= yMax; y++) {
            for (let x = xMin; x <= xMax; x++) {
                const feat = readRawFeat(d3d, map, x, y);
                const glyph = (d3d && typeof d3d.getGlyphAt === 'function')
                    ? d3d.getGlyphAt(map, x, y)
                    : ((map.rows[y] && map.rows[y].g) ? map.rows[y].g[x] : ' ');
                if (isTownRoofClusterTile(feat, glyph)) {
                    const idx = y * w + x;
                    unclaimed[idx] = 1;
                    clusterable[idx] = 1;
                    featGrid[idx] = feat;
                }
            }
        }

        const pushRectCluster = (bx0, bx1, by0, by1) => {
            const spanX = bx1 - bx0 + 1;
            const spanY = by1 - by0 + 1;
            const minDim = spanX < spanY ? spanX : spanY;
            const maxDim = spanX > spanY ? spanX : spanY;

            // Split overly long thick buildings (maxDim > 20, minDim >= 3) along the long axis into clean roof wings
            if (minDim >= 3 && maxDim > 20) {
                const parts = Math.ceil(maxDim / 16);
                if (spanX >= spanY) {
                    for (let p = 0; p < parts; p++) {
                        const sx0 = bx0 + Math.floor((p * spanX) / parts);
                        const sx1 = bx0 + Math.floor(((p + 1) * spanX) / parts) - 1;
                        if (sx1 >= sx0) pushRectCluster(sx0, sx1, by0, by1);
                    }
                } else {
                    for (let p = 0; p < parts; p++) {
                        const sy0 = by0 + Math.floor((p * spanY) / parts);
                        const sy1 = by0 + Math.floor(((p + 1) * spanY) / parts) - 1;
                        if (sy1 >= sy0) pushRectCluster(bx0, bx1, sy0, sy1);
                    }
                }
                return;
            }

            const tiles = [];
            let hasStore = false;
            let allPerm = true;
            for (let ty = by0; ty <= by1; ty++) {
                for (let tx = bx0; tx <= bx1; tx++) {
                    const feat = featGrid[ty * w + tx];
                    if (isStoreFeat(feat)) hasStore = true;
                    if (feat !== 22) allPerm = false;
                    tiles.push({ x: tx, y: ty, feat });
                }
            }

            let adjToCluster = false;
            if (tiles.length === 1 && !hasStore) {
                const tx = bx0, ty = by0;
                adjToCluster = Boolean(
                    clusterable[ty * w + tx - 1] || clusterable[ty * w + tx + 1] ||
                    clusterable[(ty - 1) * w + tx] || clusterable[(ty + 1) * w + tx]
                );
            }

            const touchesOuterBorder = (bx0 <= 3 || bx1 >= w - 4 || by0 <= 3 || by1 >= h - 4);
            let kind = null;
            if (allPerm && !hasStore && maxDim >= 24 && touchesOuterBorder) {
                kind = 'fortress_wall';
            } else if (tiles.length >= 1) {
                kind = 'building';
            } else {
                return;
            }

            const hash = (((bx0 * 73856093) ^ (by0 * 19349663) ^ (tiles.length * 83492791)) >>> 0);
            const storyExtra = 0;
            const ridgeAlongX = spanX >= spanY;
            const roofPaletteIdx = hash % 3;
            const hasUpperStory = (kind === 'building') && (spanX >= 2 && spanY >= 2) && (hasStore || (hash % 10) < 6);
            const storyVar = hasStore ? (0.42 + ((hash >> 3) % 3) * 0.14) : (((hash >> 5) % 3) * 0.14);
            const roofStylePick = (hash >> 7) % 10;
            let roofKind = 'gable';
            if (spanX >= 3 && spanY >= 3 && hasStore && (hash % 2 === 0)) {
                roofKind = 'gambrel';
            } else if (spanX >= 3 && spanY >= 3 && roofStylePick < 3) {
                roofKind = 'hipped';
            }
            let spireStoreFeat = 0;
            for (let ti = 0; ti < tiles.length; ti++) {
                const tf = tiles[ti].feat;
                if (tf === 10 || tf === 12 || tf === 32 || tf === 35 || tf === 38) {
                    spireStoreFeat = tf;
                    break;
                }
            }
            const hasSpire = (kind === 'building') && spanX >= 2 && spanY >= 2 && (spireStoreFeat > 0 || (hash % 11 === 0 && tiles.length >= 9));
            const halfTimbered = (kind === 'building') && !spireStoreFeat && ((hash >> 2) % 3 !== 0);
            const facadePaletteIdx = (hash >> 4) % 4;

            clusters.push({
                kind,
                minX: bx0, maxX: bx1, minY: by0, maxY: by1,
                spanX, spanY,
                hasStore,
                hasUpperStory,
                hasSpire,
                roofKind,
                halfTimbered,
                facadePaletteIdx,
                tiles,
                hash,
                storyExtra,
                storyVar,
                ridgeAlongX,
                roofPaletteIdx
            });
        };

        for (let iter = 0; iter < 2048; iter++) {
            const best = findBestSolidRect(unclaimed, w, yMin, yMax, xMin, xMax);
            if (!best) break;
            for (let y = best.minY; y <= best.maxY; y++) {
                const rowOff = y * w;
                for (let x = best.minX; x <= best.maxX; x++) {
                    unclaimed[rowOff + x] = 0;
                }
            }
            pushRectCluster(best.minX, best.maxX, best.minY, best.maxY);
        }
        return clusters;
    }

    function createGableRoofGeometry(THREE, spanW, spanD, ridgeH, overhang, ridgeAlongX, roofRGB, gableRGB, isEastern) {
        const hw = spanW * 0.5 + overhang;
        const hd = spanD * 0.5 + overhang;
        const gxW = spanW * 0.5 - 0.01;
        const gxD = spanD * 0.5 - 0.01;

        const roofPos = [];
        const roofNorm = [];
        const roofCol = [];
        const roofUv = [];
        const gablePos = [];
        const gableNorm = [];
        const gableCol = [];
        const gableUv = [];

        const pushTri = (posArr, normArr, colArr, uvArr, a, b, c, rgb, uva, uvb, uvc) => {
            const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
            const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
            let nx = uy * vz - uz * vy;
            let ny = uz * vx - ux * vz;
            let nz = ux * vy - uy * vx;
            const len = Math.hypot(nx, ny, nz) || 1;
            nx /= len; ny /= len; nz /= len;
            const pts = [a, b, c];
            const uvs = [uva, uvb, uvc];
            for (let i = 0; i < 3; i++) {
                const p = pts[i];
                const uv = uvs[i];
                posArr.push(p[0], p[1], p[2]);
                normArr.push(nx, ny, nz);
                colArr.push(rgb[0], rgb[1], rgb[2]);
                uvArr.push(uv[0], uv[1]);
            }
        };

        const pushQuad = (posArr, normArr, colArr, uvArr, p0, p1, p2, p3, rgb, uv0, uv1, uv2, uv3) => {
            pushTri(posArr, normArr, colArr, uvArr, p0, p1, p2, rgb, uv0, uv1, uv2);
            pushTri(posArr, normArr, colArr, uvArr, p0, p2, p3, rgb, uv0, uv2, uv3);
        };

        const uScale = 0.45;
        const vScale = 0.55;
        const gScale = 0.50;
        const fasciaBot = -0.13;
        const gableBot = -0.12;
        const darkSoffit = [roofRGB[0] * 0.36, roofRGB[1] * 0.33, roofRGB[2] * 0.30];
        const fasciaCol = [roofRGB[0] * 0.44, roofRGB[1] * 0.40, roofRGB[2] * 0.36];
        const ridgeCapCol = [Math.min(1, roofRGB[0] * 0.58), Math.min(1, roofRGB[1] * 0.58), Math.min(1, roofRGB[2] * 0.62)];

        const pushWatertightFasciaAndSoffit = (uMaxVal, vExtVal, topY = 0) => {
            // Vertical fascia skirt around all 4 eaves (closes roof overhang volume cleanly up to eaveLift)
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, fasciaBot, hd], [hw, fasciaBot, hd], [hw, topY, hd], [-hw, topY, hd], fasciaCol, [0, 0], [uMaxVal, 0], [uMaxVal, 0.15], [0, 0.15]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, fasciaBot, -hd], [-hw, fasciaBot, -hd], [-hw, topY, -hd], [hw, topY, -hd], fasciaCol, [0, 0], [uMaxVal, 0], [uMaxVal, 0.15], [0, 0.15]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, fasciaBot, -hd], [-hw, fasciaBot, hd], [-hw, topY, hd], [-hw, topY, -hd], fasciaCol, [0, 0], [vExtVal, 0], [vExtVal, 0.15], [0, 0.15]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, fasciaBot, hd], [hw, fasciaBot, -hd], [hw, topY, -hd], [hw, topY, hd], fasciaCol, [0, 0], [vExtVal, 0], [vExtVal, 0.15], [0, 0.15]);
            // Closed bottom soffit plate with explicit (0, -1, 0) downward normals
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, fasciaBot, hd], [-hw, fasciaBot, -hd], [hw, fasciaBot, -hd], [hw, fasciaBot, hd], darkSoffit, [0, 0], [0, vExtVal], [uMaxVal, vExtVal], [uMaxVal, 0]);
        };

        const timberCol = [0.24, 0.17, 0.12];
        const pushTimberBarGable = (a, b, halfT, axis, dirSign) => {
            const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
            const len = Math.hypot(dx, dy, dz) || 1;
            const out = 0.055 * dirSign;
            if (axis === 'X') {
                const px = -dz / len * halfT, py = dy / len * halfT;
                const nx = a[0] + out;
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [nx, a[1] - halfT, a[2] - px], [nx, b[1] - halfT, b[2] - px], [nx, b[1] + halfT, b[2] + px], [nx, a[1] + halfT, a[2] + px], timberCol, [0, 0], [1, 0], [1, 0.25], [0, 0.25]);
            } else {
                const pz = -dx / len * halfT, py = dy / len * halfT;
                const nz = a[2] + out;
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [a[0] - halfT, a[1] - py, nz], [b[0] - halfT, b[1] - py, nz], [b[0] + halfT, b[1] + py, nz], [a[0] + halfT, a[1] + py, nz], timberCol, [0, 0], [1, 0], [1, 0.25], [0, 0.25]);
            }
        };

        if (ridgeAlongX) {
            const uMax = (hw * 2) * uScale;
            const vMax = Math.hypot(hd, ridgeH) * vScale;
            const t = -fasciaBot;
            const soriK = isEastern ? [0.0, 0.28, 0.58, 0.84, 1.0] : [0.0, 0.34, 0.68, 1.0];
            const eaveLift = isEastern ? 0.12 : 0.0;
            const profileY = (k) => {
                if (isEastern) return Math.pow(1 - k, 1.85) * ridgeH + eaveLift * Math.pow(k, 2.2);
                // Bell-cast curved medieval eave flare (graceful concave swoop, never a flat wedge)
                return Math.pow(1 - k, 1.38) * ridgeH;
            };
            for (let si = 0; si < soriK.length - 1; si++) {
                const k0 = soriK[si], k1 = soriK[si + 1];
                const y0 = profileY(k0);
                const y1 = profileY(k1);
                const z0 = hd * k0, z1 = hd * k1;
                const v0 = vMax * k0, v1 = vMax * k1;
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, y1, z1], [hw, y1, z1], [hw, y0, z0], [-hw, y0, z0], roofRGB, [0, v1], [uMax, v1], [uMax, v0], [0, v0]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, y1, -z1], [-hw, y1, -z1], [-hw, y0, -z0], [hw, y0, -z0], roofRGB, [0, v1], [uMax, v1], [uMax, v0], [0, v0]);
            }
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, eaveLift - t, hd], [-hw, ridgeH - t, 0], [hw, ridgeH - t, 0], [hw, eaveLift - t, hd], darkSoffit, [0, 0], [0, vMax], [uMax, vMax], [uMax, 0]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, eaveLift - t, -hd], [hw, ridgeH - t, 0], [-hw, ridgeH - t, 0], [-hw, eaveLift - t, -hd], darkSoffit, [0, 0], [0, vMax], [uMax, vMax], [uMax, 0]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, eaveLift, hd], [hw, eaveLift - t, hd], [hw, ridgeH - t, 0], [hw, ridgeH, 0], fasciaCol, [0, 0], [0, 0.15], [vMax, 0.15], [vMax, 0]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, eaveLift - t, -hd], [hw, eaveLift, -hd], [hw, ridgeH, 0], [hw, ridgeH - t, 0], fasciaCol, [0, 0], [0, 0.15], [vMax, 0.15], [vMax, 0]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, eaveLift - t, hd], [-hw, eaveLift, hd], [-hw, ridgeH, 0], [-hw, ridgeH - t, 0], fasciaCol, [0, 0], [0, 0.15], [vMax, 0.15], [vMax, 0]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, eaveLift, -hd], [-hw, eaveLift - t, -hd], [-hw, ridgeH - t, 0], [-hw, ridgeH, 0], fasciaCol, [0, 0], [0, 0.15], [vMax, 0.15], [vMax, 0]);
            pushWatertightFasciaAndSoffit(uMax, (hd * 2) * uScale, eaveLift);
            if (isEastern) {
                const capW = 0.10, capBot = ridgeH - 0.04, capH = ridgeH + 0.11, cExt = hw;
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-cExt, capBot, capW], [cExt, capBot, capW], [cExt, capH, capW * 0.65], [-cExt, capH, capW * 0.65], ridgeCapCol, [0, 0], [uMax, 0], [uMax, 0.25], [0, 0.25]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [cExt, capBot, -capW], [-cExt, capBot, -capW], [-cExt, capH, -capW * 0.65], [cExt, capH, -capW * 0.65], ridgeCapCol, [0, 0], [uMax, 0], [uMax, 0.25], [0, 0.25]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-cExt, capH, capW * 0.65], [cExt, capH, capW * 0.65], [cExt, capH, -capW * 0.65], [-cExt, capH, -capW * 0.65], ridgeCapCol, [0, 0], [uMax, 0], [uMax, 0.2], [0, 0.2]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-cExt - 0.16, capH + 0.16, -capW], [-cExt - 0.16, capH + 0.16, capW], [-cExt, capH, capW * 0.65], [-cExt, capH, -capW * 0.65], ridgeCapCol, [0, 0], [0.2, 0], [0.2, 0.2], [0, 0.2]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [cExt + 0.16, capH + 0.16, capW], [cExt + 0.16, capH + 0.16, -capW], [cExt, capH, -capW * 0.65], [cExt, capH, capW * 0.65], ridgeCapCol, [0, 0], [0.2, 0], [0.2, 0.2], [0, 0.2]);
            }
            // Outward-facing Gable end-walls at -X and +X + sculpted timber truss framework
            const gw = (gxD * 2) * gScale, gh = ridgeH * gScale;
            pushTri(gablePos, gableNorm, gableCol, gableUv, [-gxW, gableBot, -gxD], [-gxW, gableBot, gxD], [-gxW, ridgeH, 0], gableRGB, [0, 0], [gw, 0], [gw * 0.5, gh]);
            pushTri(gablePos, gableNorm, gableCol, gableUv, [gxW, gableBot, gxD], [gxW, gableBot, -gxD], [gxW, ridgeH, 0], gableRGB, [0, 0], [gw, 0], [gw * 0.5, gh]);
            for (const ds of [-1, 1]) {
                const fx = gxW * ds;
                pushTimberBarGable([fx, gableBot + 0.04, -gxD * 0.94], [fx, gableBot + 0.04, gxD * 0.94], 0.09, 'X', ds);
                pushTimberBarGable([fx, gableBot + 0.04, 0], [fx, ridgeH * 0.94, 0], 0.08, 'X', ds);
                pushTimberBarGable([fx, gableBot + 0.08, -gxD * 0.48], [fx, ridgeH * 0.58, 0], 0.06, 'X', ds);
                pushTimberBarGable([fx, gableBot + 0.08, gxD * 0.48], [fx, ridgeH * 0.58, 0], 0.06, 'X', ds);
                // Bargeboard peak spike finial
                pushTimberBarGable([fx, ridgeH - 0.06, 0], [fx, ridgeH + 0.34, 0], 0.045, 'X', ds);
            }
            if (!isEastern) {
                const beamCol = [ridgeCapCol[0] * 0.72, ridgeCapCol[1] * 0.70, ridgeCapCol[2] * 0.68];
                const capW = 0.08, capBot = ridgeH - 0.03, capH = ridgeH + 0.07;
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, capH, capW * 0.6], [hw, capH, capW * 0.6], [hw, capH, -capW * 0.6], [-hw, capH, -capW * 0.6], beamCol, [0, 0], [uMax, 0], [uMax, 0.2], [0, 0.2]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, capBot, capW], [hw, capBot, capW], [hw, capH, capW * 0.6], [-hw, capH, capW * 0.6], beamCol, [0, 0], [uMax, 0], [uMax, 0.2], [0, 0.2]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, capBot, -capW], [-hw, capBot, -capW], [-hw, capH, -capW * 0.6], [hw, capH, -capW * 0.6], beamCol, [0, 0], [uMax, 0], [uMax, 0.2], [0, 0.2]);
            }
        } else {
            const uMax = (hd * 2) * uScale;
            const vMax = Math.hypot(hw, ridgeH) * vScale;
            const t = -fasciaBot;
            const soriK = isEastern ? [0.0, 0.28, 0.58, 0.84, 1.0] : [0.0, 0.34, 0.68, 1.0];
            const eaveLift = isEastern ? 0.12 : 0.0;
            const profileY = (k) => isEastern
                ? Math.pow(1 - k, 1.85) * ridgeH + eaveLift * Math.pow(k, 2.2)
                : Math.pow(1 - k, 1.38) * ridgeH;
            for (let si = 0; si < soriK.length - 1; si++) {
                const k0 = soriK[si], k1 = soriK[si + 1];
                const y0 = profileY(k0);
                const y1 = profileY(k1);
                const x0 = hw * k0, x1 = hw * k1;
                const v0 = vMax * k0, v1 = vMax * k1;
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-x1, y1, hd], [-x0, y0, hd], [-x0, y0, -hd], [-x1, y1, -hd], roofRGB, [0, v1], [0, v0], [uMax, v0], [uMax, v1]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [x1, y1, -hd], [x0, y0, -hd], [x0, y0, hd], [x1, y1, hd], roofRGB, [0, v1], [0, v0], [uMax, v0], [uMax, v1]);
            }
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, eaveLift - t, -hd], [0, ridgeH - t, -hd], [0, ridgeH - t, hd], [-hw, eaveLift - t, hd], darkSoffit, [0, 0], [0, vMax], [uMax, vMax], [uMax, 0]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, eaveLift - t, hd], [0, ridgeH - t, hd], [0, ridgeH - t, -hd], [hw, eaveLift - t, -hd], darkSoffit, [0, 0], [0, vMax], [uMax, vMax], [uMax, 0]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, eaveLift - t, hd], [0, ridgeH - t, hd], [0, ridgeH, hd], [-hw, eaveLift, hd], fasciaCol, [0, 0], [vMax, 0], [vMax, 0.15], [0, 0.15]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [0, ridgeH - t, hd], [hw, eaveLift - t, hd], [hw, eaveLift, hd], [0, ridgeH, hd], fasciaCol, [0, 0], [vMax, 0], [vMax, 0.15], [0, 0.15]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, eaveLift, -hd], [0, ridgeH, -hd], [0, ridgeH - t, -hd], [-hw, eaveLift - t, -hd], fasciaCol, [0, 0], [vMax, 0], [vMax, 0.15], [0, 0.15]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [0, ridgeH, -hd], [hw, eaveLift, -hd], [hw, eaveLift - t, -hd], [0, ridgeH - t, -hd], fasciaCol, [0, 0], [vMax, 0], [vMax, 0.15], [0, 0.15]);
            pushWatertightFasciaAndSoffit((hw * 2) * uScale, uMax, eaveLift);
            if (isEastern) {
                const capW = 0.10, capBot = ridgeH - 0.04, capH = ridgeH + 0.11, cExt = hd;
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-capW, capBot, -cExt], [-capW, capBot, cExt], [-capW * 0.65, capH, cExt], [-capW * 0.65, capH, -cExt], ridgeCapCol, [0, 0], [uMax, 0], [uMax, 0.25], [0, 0.25]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [capW, capBot, cExt], [capW, capBot, -cExt], [capW * 0.65, capH, -cExt], [capW * 0.65, capH, cExt], ridgeCapCol, [0, 0], [uMax, 0], [uMax, 0.25], [0, 0.25]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-capW * 0.65, capH, cExt], [capW * 0.65, capH, cExt], [capW * 0.65, capH, -cExt], [-capW * 0.65, capH, -cExt], ridgeCapCol, [0, 0], [0.2, 0], [0.2, uMax], [0, uMax]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-capW, capH + 0.16, cExt + 0.16], [capW, capH + 0.16, cExt + 0.16], [capW * 0.65, capH, cExt], [-capW * 0.65, capH, cExt], ridgeCapCol, [0, 0], [0.2, 0], [0.2, 0.2], [0, 0.2]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [capW, capH + 0.16, -cExt - 0.16], [-capW, capH + 0.16, -cExt - 0.16], [-capW * 0.65, capH, -cExt], [capW * 0.65, capH, -cExt], ridgeCapCol, [0, 0], [0.2, 0], [0.2, 0.2], [0, 0.2]);
            }
            const gw = (gxW * 2) * gScale, gh = ridgeH * gScale;
            pushTri(gablePos, gableNorm, gableCol, gableUv, [-gxW, gableBot, gxD], [gxW, gableBot, gxD], [0, ridgeH, gxD], gableRGB, [0, 0], [gw, 0], [gw * 0.5, gh]);
            pushTri(gablePos, gableNorm, gableCol, gableUv, [gxW, gableBot, -gxD], [-gxW, gableBot, -gxD], [0, ridgeH, -gxD], gableRGB, [0, 0], [gw, 0], [gw * 0.5, gh]);
            for (const ds of [-1, 1]) {
                const fz = gxD * ds;
                pushTimberBarGable([-gxW * 0.94, gableBot + 0.04, fz], [gxW * 0.94, gableBot + 0.04, fz], 0.09, 'Z', ds);
                pushTimberBarGable([0, gableBot + 0.04, fz], [0, ridgeH * 0.94, fz], 0.08, 'Z', ds);
                pushTimberBarGable([-gxW * 0.48, gableBot + 0.08, fz], [0, ridgeH * 0.58, fz], 0.06, 'Z', ds);
                pushTimberBarGable([gxW * 0.48, gableBot + 0.08, fz], [0, ridgeH * 0.58, fz], 0.06, 'Z', ds);
                pushTimberBarGable([0, ridgeH - 0.06, fz], [0, ridgeH + 0.34, fz], 0.045, 'Z', ds);
            }
            if (!isEastern) {
                const beamCol = [ridgeCapCol[0] * 0.72, ridgeCapCol[1] * 0.70, ridgeCapCol[2] * 0.68];
                const capW = 0.08, capBot = ridgeH - 0.03, capH = ridgeH + 0.07;
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-capW * 0.6, capH, hd], [capW * 0.6, capH, hd], [capW * 0.6, capH, -hd], [-capW * 0.6, capH, -hd], beamCol, [0, 0], [0.2, 0], [0.2, uMax], [0, uMax]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-capW, capBot, -hd], [-capW, capBot, hd], [-capW * 0.6, capH, hd], [-capW * 0.6, capH, -hd], beamCol, [0, 0], [uMax, 0], [uMax, 0.2], [0, 0.2]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [capW, capBot, hd], [capW, capBot, -hd], [capW * 0.6, capH, -hd], [capW * 0.6, capH, hd], beamCol, [0, 0], [uMax, 0], [uMax, 0.2], [0, 0.2]);
            }
        }

        const buildBuf = (p, n, c, u) => {
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
            g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
            g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
            g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
            return g;
        };

        return {
            roofGeo: buildBuf(roofPos, roofNorm, roofCol, roofUv),
            gableGeo: buildBuf(gablePos, gableNorm, gableCol, gableUv)
        };
    }

    function createTownRoofTileTextures(THREE, isEastern) {
        const size = 512;
        const heights = new Float32Array(size * size);
        const diffData = new Uint8Array(size * size * 4);
        const normData = new Uint8Array(size * size * 4);
        const armData = new Uint8Array(size * size * 4);

        const cols = 10;
        const rows = 10;

        for (let y = 0; y < size; y++) {
            const fy = y / size;
            const rIdx = Math.floor(fy * rows);
            const rowV = (fy * rows) - rIdx;
            const stagger = (!isEastern && (rIdx & 1)) ? 0.5 : 0.0;

            for (let x = 0; x < size; x++) {
                const fx = x / size;
                const ux = (fx * cols + stagger) % cols;
                const cIdx = Math.floor(ux);
                const colU = ux - cIdx;
                const tileHash = (((cIdx * 73 + rIdx * 137) ^ (rIdx * 31) ^ (cIdx * 19)) & 31) / 31;
                const coarseGrain = (Math.sin(x * 0.21 + cIdx * 3.1) * Math.cos(y * 0.27 + rIdx * 2.3)) * 0.055;
                const fineGrain = ((((x * 1664525 + y * 1013904223) >>> 24) & 255) / 255 - 0.5) * 0.11;
                const veinGrain = (Math.sin(x * 0.43 + y * 0.17 + tileHash * 6.28) * Math.cos(y * 0.37 - x * 0.13)) * 0.045;

                let hVal;
                let seamShade = 1.0;
                if (isEastern) {
                    const ribDist = Math.abs(colU - 0.5) * 2.0;
                    const panCurve = Math.pow(Math.max(0, 1.0 - ribDist * ribDist), 0.72) * 0.44;
                    const lipShadow = rowV < 0.15 ? (0.36 + (rowV / 0.15) * 0.64) : 1.0;
                    const valleyDark = ribDist > 0.82 ? (1.0 - (ribDist - 0.82) * 2.4) : 1.0;
                    const overlap = 0.34 + 0.66 * rowV;
                    hVal = (panCurve + overlap * 0.58 + fineGrain * 0.28) * lipShadow;
                    seamShade = lipShadow * Math.max(0.48, valleyDark) * (0.68 + tileHash * 0.22 + coarseGrain);
                } else {
                    const bevelX = (colU < 0.07 || colU > 0.93) ? 0.44 : 1.0;
                    const lipShadow = rowV < 0.13 ? (0.34 + (rowV / 0.13) * 0.66) : 1.0;
                    const subtleArc = Math.sin(colU * Math.PI) * 0.09;
                    hVal = (0.34 + 0.58 * rowV + subtleArc + veinGrain * 0.65) * bevelX * lipShadow;
                    seamShade = Math.min(bevelX, lipShadow) * (0.64 + tileHash * 0.26 + coarseGrain);
                }

                heights[y * size + x] = hVal;
                const val = Math.min(0.86, Math.max(0.16, seamShade * 0.74 + fineGrain + veinGrain * 0.5));
                const mossLichen = (!isEastern && seamShade < 0.62 && tileHash > 0.68) ? 0.08 : 0.0;
                const rVal = Math.round((val * (1.0 - mossLichen * 0.6)) * 255);
                const gVal = Math.round((val * (isEastern ? 0.99 : (0.98 + mossLichen * 0.7))) * 255);
                const bVal = Math.round((val * (isEastern ? 1.03 : 0.95)) * 255);
                const i4 = (y * size + x) * 4;
                diffData[i4] = Math.min(255, Math.max(28, rVal));
                diffData[i4 + 1] = Math.min(255, Math.max(28, gVal));
                diffData[i4 + 2] = Math.min(255, Math.max(28, bVal));
                diffData[i4 + 3] = 255;

                const ao = Math.min(1.0, Math.max(0.22, seamShade * 1.15));
                const rough = Math.min(0.97, Math.max(0.38, (isEastern ? 0.68 : 0.78) + (1.0 - seamShade) * 0.20 - tileHash * 0.10 - fineGrain * 0.45));
                armData[i4] = Math.round(ao * 255);
                armData[i4 + 1] = Math.round(rough * 255);
                armData[i4 + 2] = 0;
                armData[i4 + 3] = 255;
            }
        }

        const strength = isEastern ? 3.8 : 3.6;
        for (let y = 0; y < size; y++) {
            const ym = (y - 1 + size) % size;
            const yp = (y + 1) % size;
            for (let x = 0; x < size; x++) {
                const xm = (x - 1 + size) % size;
                const xp = (x + 1) % size;
                const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength;
                const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength;
                const len = Math.hypot(dx, dy, 1.0) || 1.0;
                const i4 = (y * size + x) * 4;
                normData[i4] = Math.min(255, Math.max(0, Math.round(((-dx / len) * 0.5 + 0.5) * 255)));
                normData[i4 + 1] = Math.min(255, Math.max(0, Math.round(((-dy / len) * 0.5 + 0.5) * 255)));
                normData[i4 + 2] = Math.min(255, Math.max(0, Math.round(((1.0 / len) * 0.5 + 0.5) * 255)));
                normData[i4 + 3] = 255;
            }
        }

        const mkTex = (data, isColor) => {
            if (typeof THREE.DataTexture !== 'function') return null;
            const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
            if (THREE.RepeatWrapping !== undefined) {
                tex.wrapS = THREE.RepeatWrapping;
                tex.wrapT = THREE.RepeatWrapping;
            }
            if (THREE.LinearMipmapLinearFilter !== undefined) {
                tex.generateMipmaps = true;
                tex.minFilter = THREE.LinearMipmapLinearFilter;
                tex.magFilter = THREE.LinearFilter;
            }
            tex.anisotropy = 8;
            if (isColor) {
                if (typeof THREE.SRGBColorSpace !== 'undefined') tex.colorSpace = THREE.SRGBColorSpace;
                else if (typeof THREE.sRGBEncoding !== 'undefined') tex.encoding = THREE.sRGBEncoding;
            } else {
                if (typeof THREE.NoColorSpace !== 'undefined') tex.colorSpace = THREE.NoColorSpace;
                else if (typeof THREE.LinearEncoding !== 'undefined') tex.encoding = THREE.LinearEncoding;
            }
            tex._sharedTexture = true;
            tex.needsUpdate = true;
            return tex;
        };

        return {
            diff: mkTex(diffData, true),
            nor: mkTex(normData, false),
            arm: mkTex(armData, false)
        };
    }

    function createHippedRoofGeometry(THREE, spanW, spanD, ridgeH, overhang, roofRGB, isEastern) {
        const hw = spanW * 0.5 + overhang;
        const hd = spanD * 0.5 + overhang;
        const ridgeHalf = Math.max(0.25, hw - hd * 0.78);
        const fasciaBot = -0.13;
        const roofPos = [], roofNorm = [], roofCol = [], roofUv = [];
        const pushTri = (a, b, c, rgb, ua, ub, uc) => {
            const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
            const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
            let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
            const len = Math.hypot(nx, ny, nz) || 1;
            nx /= len; ny /= len; nz /= len;
            for (const [p, uv] of [[a, ua], [b, ub], [c, uc]]) {
                roofPos.push(p[0], p[1], p[2]);
                roofNorm.push(nx, ny, nz);
                roofCol.push(rgb[0], rgb[1], rgb[2]);
                roofUv.push(uv[0], uv[1]);
            }
        };
        const pushQuad = (p0, p1, p2, p3, rgb, u0, u1, u2, u3) => {
            pushTri(p0, p1, p2, rgb, u0, u1, u2);
            pushTri(p0, p2, p3, rgb, u0, u2, u3);
        };
        const darkSoffit = [roofRGB[0] * 0.36, roofRGB[1] * 0.33, roofRGB[2] * 0.30];
        const fasciaCol = [roofRGB[0] * 0.44, roofRGB[1] * 0.40, roofRGB[2] * 0.36];
        const capCol = [Math.min(1, roofRGB[0] * 0.58), Math.min(1, roofRGB[1] * 0.58), Math.min(1, roofRGB[2] * 0.62)];
        const ks = [0.0, 0.38, 0.72, 1.0];
        const eaveLift = isEastern ? 0.16 : 0.0;
        const pY = (k) => isEastern ? (Math.pow(1 - k, 1.85) * ridgeH + eaveLift * Math.pow(k, 2.2)) : Math.pow(1 - k, 1.35) * ridgeH;
        const uS = 0.45, vS = 0.55;
        for (let i = 0; i < ks.length - 1; i++) {
            const k0 = ks[i], k1 = ks[i + 1];
            const y0 = pY(k0), y1 = pY(k1);
            const rx0 = ridgeHalf + (hw - ridgeHalf) * k0, rx1 = ridgeHalf + (hw - ridgeHalf) * k1;
            const rz0 = hd * k0, rz1 = hd * k1;
            pushQuad([-rx1, y1, rz1], [rx1, y1, rz1], [rx0, y0, rz0], [-rx0, y0, rz0], roofRGB, [0, k1 * 2], [rx1 * 2 * uS, k1 * 2], [rx0 * 2 * uS, k0 * 2], [0, k0 * 2]);
            pushQuad([rx1, y1, -rz1], [-rx1, y1, -rz1], [-rx0, y0, -rz0], [rx0, y0, -rz0], roofRGB, [0, k1 * 2], [rx1 * 2 * uS, k1 * 2], [rx0 * 2 * uS, k0 * 2], [0, k0 * 2]);
            pushQuad([rx1, y1, rz1], [rx1, y1, -rz1], [rx0, y0, -rz0], [rx0, y0, rz0], roofRGB, [0, k1 * 2], [rz1 * 2 * vS, k1 * 2], [rz0 * 2 * vS, k0 * 2], [0, k0 * 2]);
            pushQuad([-rx1, y1, -rz1], [-rx1, y1, rz1], [-rx0, y0, rz0], [-rx0, y0, -rz0], roofRGB, [0, k1 * 2], [rz1 * 2 * vS, k1 * 2], [rz0 * 2 * vS, k0 * 2], [0, k0 * 2]);
        }
        // Watertight fascia skirt & soffit
        pushQuad([-hw, fasciaBot, hd], [hw, fasciaBot, hd], [hw, eaveLift, hd], [-hw, eaveLift, hd], fasciaCol, [0, 0], [hw, 0], [hw, 0.15], [0, 0.15]);
        pushQuad([hw, fasciaBot, -hd], [-hw, fasciaBot, -hd], [-hw, eaveLift, -hd], [hw, eaveLift, -hd], fasciaCol, [0, 0], [hw, 0], [hw, 0.15], [0, 0.15]);
        pushQuad([-hw, fasciaBot, -hd], [-hw, fasciaBot, hd], [-hw, eaveLift, hd], [-hw, eaveLift, -hd], fasciaCol, [0, 0], [hd, 0], [hd, 0.15], [0, 0.15]);
        pushQuad([hw, fasciaBot, hd], [hw, fasciaBot, -hd], [hw, eaveLift, -hd], [hw, eaveLift, hd], fasciaCol, [0, 0], [hd, 0], [hd, 0.15], [0, 0.15]);
        pushQuad([-hw, fasciaBot, hd], [-hw, fasciaBot, -hd], [hw, fasciaBot, -hd], [hw, fasciaBot, hd], darkSoffit, [0, 0], [0, 1], [1, 1], [1, 0]);
        // Ridge beam cap
        pushQuad([-ridgeHalf, ridgeH + 0.06, 0.06], [ridgeHalf, ridgeH + 0.06, 0.06], [ridgeHalf, ridgeH + 0.06, -0.06], [-ridgeHalf, ridgeH + 0.06, -0.06], capCol, [0, 0], [1, 0], [1, 0.2], [0, 0.2]);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(roofPos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(roofNorm, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(roofCol, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(roofUv, 2));
        return g;
    }

    function createGambrelRoofGeometry(THREE, spanW, spanD, ridgeH, overhang, roofRGB, gableRGB) {
        const hw = spanW * 0.5 + overhang;
        const hd = spanD * 0.5 + overhang;
        const gxW = spanW * 0.5 - 0.01, gxD = spanD * 0.5 - 0.01;
        const kZ = hd * 0.58, kY = ridgeH * 0.66;
        const gKZ = gxD * 0.58, gKY = ridgeH * 0.66;
        const roofPos = [], roofNorm = [], roofCol = [], roofUv = [];
        const gablePos = [], gableNorm = [], gableCol = [], gableUv = [];
        const pushTri = (pA, nA, cA, uA, a, b, c, rgb, ua, ub, uc) => {
            const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
            const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
            let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
            const len = Math.hypot(nx, ny, nz) || 1;
            nx /= len; ny /= len; nz /= len;
            for (const [p, uv] of [[a, ua], [b, ub], [c, uc]]) {
                pA.push(p[0], p[1], p[2]); nA.push(nx, ny, nz); cA.push(rgb[0], rgb[1], rgb[2]); uA.push(uv[0], uv[1]);
            }
        };
        const pushQuad = (pA, nA, cA, uA, p0, p1, p2, p3, rgb, u0, u1, u2, u3) => {
            pushTri(pA, nA, cA, uA, p0, p1, p2, rgb, u0, u1, u2);
            pushTri(pA, nA, cA, uA, p0, p2, p3, rgb, u0, u2, u3);
        };
        const uM = hw * 0.9, vL = 0.7, vU = 1.4;
        // Steep lower gambrel slopes & gentler upper slopes
        pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, 0, hd], [hw, 0, hd], [hw, kY, kZ], [-hw, kY, kZ], roofRGB, [0, vL], [uM, vL], [uM, 0], [0, 0]);
        pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, kY, kZ], [hw, kY, kZ], [hw, ridgeH, 0], [-hw, ridgeH, 0], roofRGB, [0, vU], [uM, vU], [uM, vL], [0, vL]);
        pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, 0, -hd], [-hw, 0, -hd], [-hw, kY, -kZ], [hw, kY, -kZ], roofRGB, [0, vL], [uM, vL], [uM, 0], [0, 0]);
        pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, kY, -kZ], [-hw, kY, -kZ], [-hw, ridgeH, 0], [hw, ridgeH, 0], roofRGB, [0, vU], [uM, vU], [uM, vL], [0, vL]);
        const fasciaCol = [roofRGB[0] * 0.44, roofRGB[1] * 0.40, roofRGB[2] * 0.36];
        const darkSoffit = [roofRGB[0] * 0.35, roofRGB[1] * 0.32, roofRGB[2] * 0.29];
        const fb = -0.13;
        pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, fb, hd], [hw, fb, hd], [hw, 0, hd], [-hw, 0, hd], fasciaCol, [0, 0], [uM, 0], [uM, 0.15], [0, 0.15]);
        pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, fb, -hd], [-hw, fb, -hd], [-hw, 0, -hd], [hw, 0, -hd], fasciaCol, [0, 0], [uM, 0], [uM, 0.15], [0, 0.15]);
        pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, fb, hd], [-hw, fb, -hd], [hw, fb, -hd], [hw, fb, hd], darkSoffit, [0, 0], [0, 1], [1, 1], [1, 0]);
        // Polygonal gambrel end gables
        for (const ds of [-1, 1]) {
            const x = gxW * ds;
            const pts = [[-gxD, -0.10], [gxD, -0.10], [gKZ, gKY], [0, ridgeH], [-gKZ, gKY]];
            for (let k = 1; k < pts.length - 1; k++) {
                const a = [x, pts[0][1], pts[0][0]];
                const b = ds < 0 ? [x, pts[k][1], pts[k][0]] : [x, pts[k + 1][1], pts[k + 1][0]];
                const c = ds < 0 ? [x, pts[k + 1][1], pts[k + 1][0]] : [x, pts[k][1], pts[k][0]];
                pushTri(gablePos, gableNorm, gableCol, gableUv, a, b, c, gableRGB, [0, 0], [1, 0], [0.5, 1]);
            }
        }
        const mk = (p, n, c, u) => {
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
            g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
            g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
            g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
            return g;
        };
        return { roofGeo: mk(roofPos, roofNorm, roofCol, roofUv), gableGeo: mk(gablePos, gableNorm, gableCol, gableUv) };
    }

    function pushLatheRingProfile(pos, norm, col, uv, pts, segs, ox, oy, oz, rgb, smooth = false) {
        const TAU = Math.PI * 2;
        for (let s = 0; s < segs; s++) {
            const a0 = (s / segs) * TAU;
            const a1 = ((s + 1) / segs) * TAU;
            const c0 = Math.cos(a0), s0 = Math.sin(a0);
            const c1 = Math.cos(a1), s1 = Math.sin(a1);
            for (let p = 0; p < pts.length - 1; p++) {
                const [r0, y0] = pts[p], [r1, y1] = pts[p + 1];
                const v00 = [ox + c0 * r0, oy + y0, oz + s0 * r0];
                const v10 = [ox + c1 * r0, oy + y0, oz + s1 * r0];
                const v11 = [ox + c1 * r1, oy + y1, oz + s1 * r1];
                const v01 = [ox + c0 * r1, oy + y1, oz + s0 * r1];
                const addT = (a, b, c, uA, uB, uC) => {
                    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
                    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
                    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
                    const len = Math.hypot(nx, ny, nz) || 1;
                    nx /= len; ny /= len; nz /= len;
                    for (const [pt, tUv] of [[a, uA], [b, uB], [c, uC]]) {
                        pos.push(pt[0], pt[1], pt[2]);
                        if (smooth) {
                            const rdx = pt[0] - ox, rdz = pt[2] - oz, rl = Math.hypot(rdx, rdz) || 1;
                            norm.push((rdx / rl) * 0.85, ny * 0.55 + 0.2, (rdz / rl) * 0.85);
                        } else {
                            norm.push(nx, ny, nz);
                        }
                        col.push(rgb[0], rgb[1], rgb[2]);
                        uv.push(tUv[0], tUv[1]);
                    }
                };
                if (r0 > 0.002 || r1 > 0.002) {
                    const u0 = s / segs * 2, u1 = (s + 1) / segs * 2;
                    const tv0 = p / (pts.length - 1) * 2, tv1 = (p + 1) / (pts.length - 1) * 2;
                    addT(v00, v11, v10, [u0, tv0], [u1, tv1], [u1, tv0]);
                    addT(v00, v01, v11, [u0, tv0], [u0, tv1], [u1, tv1]);
                }
            }
        }
    }

    function createSpireTurretGeometry(THREE, roofRGB, gableRGB) {
        const rPos = [], rNorm = [], rCol = [], rUv = [];
        const gPos = [], gNorm = [], gCol = [], gUv = [];
        // Octagonal masonry lantern drum beneath conical slate spire
        pushLatheRingProfile(gPos, gNorm, gCol, gUv, [
            [0.98, -0.05], [0.98, 0.85], [1.10, 0.98], [1.14, 1.08], [0.85, 1.08]
        ], 8, 0, 0, 0, gableRGB, false);
        // Bell-cast flared conical slate spire + finial
        pushLatheRingProfile(rPos, rNorm, rCol, rUv, [
            [1.36, 1.02], [1.02, 1.38], [0.68, 1.98], [0.36, 2.68], [0.12, 3.25], [0.02, 3.68]
        ], 8, 0, 0, 0, roofRGB, false);
        const mk = (p, n, c, u) => {
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
            g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
            g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
            g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
            return g;
        };
        return { roofGeo: mk(rPos, rNorm, rCol, rUv), gableGeo: mk(gPos, gNorm, gCol, gUv) };
    }

    const REALM_ROOF_PALETTES = Object.freeze({
        angband:        [[0.38, 0.42, 0.50], [0.64, 0.30, 0.22], [0.34, 0.44, 0.40]],
        silq:           [[0.30, 0.36, 0.44], [0.24, 0.29, 0.36], [0.40, 0.45, 0.52]],
        hengband:       [[0.32, 0.38, 0.48], [0.58, 0.26, 0.22], [0.28, 0.33, 0.40]],
        frogcomposband: [[0.36, 0.44, 0.54], [0.60, 0.34, 0.24], [0.32, 0.46, 0.38]],
        nethack:        [[0.42, 0.38, 0.48], [0.60, 0.32, 0.22], [0.38, 0.44, 0.38]],
        dcss:           [[0.38, 0.42, 0.52], [0.56, 0.32, 0.26], [0.34, 0.42, 0.46]],
        brogue:         [[0.26, 0.42, 0.42], [0.34, 0.48, 0.36], [0.44, 0.38, 0.30]],
        rogue:          [[0.44, 0.40, 0.38], [0.62, 0.30, 0.20], [0.36, 0.40, 0.44]],
        ryod:           [[0.38, 0.36, 0.52], [0.58, 0.28, 0.34], [0.32, 0.44, 0.46]]
    });

    function mergeColoredBoxDescriptors(THREE, parts) {
        if (!Array.isArray(parts) || parts.length === 0) return new THREE.BoxGeometry(0.1, 0.1, 0.1);
        const pos = [];
        const norm = [];
        const col = [];
        const uv = [];
        const pushTri = (a, b, c, n, ua, ub, uc, rgb) => {
            pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
            norm.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
            col.push(rgb[0], rgb[1], rgb[2], rgb[0], rgb[1], rgb[2], rgb[0], rgb[1], rgb[2]);
            uv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
        };
        const pushBox = (cx, cy, cz, sx, sy, sz, rgb, uvS, rotX = 0, rotY = 0, rotZ = 0) => {
            const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
            const uS = uvS || 0.5;
            const cxR = Math.cos(rotX), sxR = Math.sin(rotX);
            const cyR = Math.cos(rotY), syR = Math.sin(rotY);
            const czR = Math.cos(rotZ), szR = Math.sin(rotZ);
            const hasRot = Boolean(rotX || rotY || rotZ);
            const xform = (lx, ly, lz) => {
                if (!hasRot) return [cx + lx, cy + ly, cz + lz];
                let x = lx, y = ly, z = lz;
                if (rotX) { const y1 = y * cxR - z * sxR, z1 = y * sxR + z * cxR; y = y1; z = z1; }
                if (rotY) { const x1 = x * cyR + z * syR, z1 = -x * syR + z * cyR; x = x1; z = z1; }
                if (rotZ) { const x1 = x * czR - y * szR, y1 = x * szR + y * czR; x = x1; y = y1; }
                return [cx + x, cy + y, cz + z];
            };
            const xformN = (nx, ny, nz) => {
                if (!hasRot) return [nx, ny, nz];
                let x = nx, y = ny, z = nz;
                if (rotX) { const y1 = y * cxR - z * sxR, z1 = y * sxR + z * cxR; y = y1; z = z1; }
                if (rotY) { const x1 = x * cyR + z * syR, z1 = -x * syR + z * cyR; x = x1; z = z1; }
                if (rotZ) { const x1 = x * czR - y * szR, y1 = x * szR + y * czR; x = x1; y = y1; }
                return [x, y, z];
            };
            const faces = [
                { n: [0, 0, 1], w: sx, h: sy, p: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
                { n: [0, 0, -1], w: sx, h: sy, p: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
                { n: [1, 0, 0], w: sz, h: sy, p: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
                { n: [-1, 0, 0], w: sz, h: sy, p: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
                { n: [0, 1, 0], w: sx, h: sz, p: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
                { n: [0, -1, 0], w: sx, h: sz, p: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] }
            ];
            for (const f of faces) {
                const u = f.w * uS, v = f.h * uS;
                const rn = xformN(f.n[0], f.n[1], f.n[2]);
                const p0 = xform(...f.p[0]), p1 = xform(...f.p[1]), p2 = xform(...f.p[2]), p3 = xform(...f.p[3]);
                pushTri(p0, p1, p2, rn, [0, 0], [u, 0], [u, v], rgb);
                pushTri(p0, p2, p3, rn, [0, 0], [u, v], [0, v], rgb);
            }
        };
        for (const p of parts) {
            if (p && p.lathe) {
                pushLatheRingProfile(pos, norm, col, uv, p.lathe, p.segs || 10, p.x || 0, p.y || 0, p.z || 0, p.rgb || [0.78, 0.75, 0.70], Boolean(p.smooth));
            } else {
                pushBox(p[0], p[1], p[2], p[3], p[4], p[5], p[6] || [0.84, 0.78, 0.68], p[7] || 0.5, p[8] || 0, p[9] || 0, p[10] || 0);
            }
        }
        const geo = new THREE.BufferGeometry();
        if (typeof geo.setAttribute === 'function' && typeof THREE.Float32BufferAttribute === 'function') {
            geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
            geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
            geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        }
        return geo;
    }

    function createUpperStoryGeometry(THREE, isEastern) {
        const wallC = isEastern ? [0.88, 0.85, 0.80] : [0.85, 0.79, 0.68];
        const trimC = isEastern ? [0.22, 0.16, 0.13] : [0.26, 0.19, 0.14];
        const parts = [
            [0, 1.0, 0, 6.26, 2.0, 6.26, wallC, 0.35],         // Jettied overhanging upper plaster body (+0.13m cantilever)
            [0, 0.08, 0, 6.34, 0.16, 6.34, trimC, 0.5],         // Heavy jetty sill beam
            [0, 1.94, 0, 6.36, 0.14, 6.36, trimC, 0.5],         // Upper wall-plate eave beam
            [0, 1.02, 0, 6.30, 0.10, 6.30, trimC, 0.5],         // Mid belt rail
            [-3.12, 1.0, 3.12, 0.18, 2.02, 0.18, trimC, 0.5],   // 4 corner timber posts
            [3.12, 1.0, 3.12, 0.18, 2.02, 0.18, trimC, 0.5],
            [-3.12, 1.0, -3.12, 0.18, 2.02, 0.18, trimC, 0.5],
            [3.12, 1.0, -3.12, 0.18, 2.02, 0.18, trimC, 0.5],
            [0, 1.0, 3.12, 0.14, 1.96, 0.12, trimC, 0.5],
            [0, 1.0, -3.12, 0.14, 1.96, 0.12, trimC, 0.5],
            [3.12, 1.0, 0, 0.12, 1.96, 0.14, trimC, 0.5],
            [-3.12, 1.0, 0, 0.12, 1.96, 0.14, trimC, 0.5],
            // Angled Tudor diagonal timber braces (45-deg craftsmanship, zero flat grid)
            [-1.56, 1.48, 3.12, 0.10, 1.24, 0.10, trimC, 0.5, 0, 0, 0.72],
            [1.56, 1.48, 3.12, 0.10, 1.24, 0.10, trimC, 0.5, 0, 0, -0.72],
            [-1.56, 1.48, -3.12, 0.10, 1.24, 0.10, trimC, 0.5, 0, 0, 0.72],
            [1.56, 1.48, -3.12, 0.10, 1.24, 0.10, trimC, 0.5, 0, 0, -0.72],
            [3.12, 1.48, -1.56, 0.10, 1.24, 0.10, trimC, 0.5, -0.72, 0, 0],
            [3.12, 1.48, 1.56, 0.10, 1.24, 0.10, trimC, 0.5, 0.72, 0, 0],
            [-3.12, 1.48, -1.56, 0.10, 1.24, 0.10, trimC, 0.5, -0.72, 0, 0],
            [-3.12, 1.48, 1.56, 0.10, 1.24, 0.10, trimC, 0.5, 0.72, 0, 0],
            // Sloped under-jetty carved knee-brace corbels (anchoring cantilever onto ground walls)
            [-1.8, -0.14, 3.00, 0.15, 0.42, 0.14, trimC, 0.5, 0.58, 0, 0],
            [1.8, -0.14, 3.00, 0.15, 0.42, 0.14, trimC, 0.5, 0.58, 0, 0],
            [-1.8, -0.14, -3.00, 0.15, 0.42, 0.14, trimC, 0.5, -0.58, 0, 0],
            [1.8, -0.14, -3.00, 0.15, 0.42, 0.14, trimC, 0.5, -0.58, 0, 0],
            [3.00, -0.14, -1.8, 0.14, 0.42, 0.15, trimC, 0.5, 0, 0, -0.58],
            [3.00, -0.14, 1.8, 0.14, 0.42, 0.15, trimC, 0.5, 0, 0, -0.58],
            [-3.00, -0.14, -1.8, 0.14, 0.42, 0.15, trimC, 0.5, 0, 0, 0.58],
            [-3.00, -0.14, 1.8, 0.14, 0.42, 0.15, trimC, 0.5, 0, 0, 0.58]
        ];
        if (isEastern) {
            // Sloped Edo hisashi pent-roof eaves skirt between floors (compact profile avoids spanning gaps)
            const eaveSlate = [0.24, 0.28, 0.34];
            parts.push(
                [0, 0.10, 3.20, 6.46, 0.07, 0.34, eaveSlate, 0.5, 0.28, 0, 0],
                [0, 0.10, -3.20, 6.46, 0.07, 0.34, eaveSlate, 0.5, -0.28, 0, 0],
                [3.20, 0.10, 0, 0.34, 0.07, 6.46, eaveSlate, 0.5, 0, 0, -0.28],
                [-3.20, 0.10, 0, 0.34, 0.07, 6.46, eaveSlate, 0.5, 0, 0, 0.28]
            );
        }
        return mergeColoredBoxDescriptors(THREE, parts);
    }

    function createDormerGeometry(THREE, isEastern) {
        const wallC = isEastern ? [0.88, 0.85, 0.80] : [0.84, 0.78, 0.68];
        const roofC = isEastern ? [0.24, 0.28, 0.34] : [0.34, 0.36, 0.42];
        const trimC = [0.25, 0.18, 0.13];
        return mergeColoredBoxDescriptors(THREE, [
            [0, 0.36, -0.18, 1.02, 0.72, 0.96, wallC, 0.5],                // Dormer cheek box
            [-0.36, 0.88, -0.14, 0.82, 0.08, 1.18, roofC, 0.5, 0, 0, 0.58], // Angled left gable roof slope
            [0.36, 0.88, -0.14, 0.82, 0.08, 1.18, roofC, 0.5, 0, 0, -0.58], // Angled right gable roof slope
            [0, 1.08, -0.14, 0.14, 0.10, 1.20, roofC, 0.5],                 // Ridge cap
            [0, 1.22, 0.36, 0.07, 0.22, 0.07, trimC, 0.5],                  // Peak spire finial
            [-0.48, 0.36, 0.31, 0.10, 0.74, 0.08, trimC, 0.5],              // Left fascia post
            [0.48, 0.36, 0.31, 0.10, 0.74, 0.08, trimC, 0.5],               // Right fascia post
            [-0.34, 0.87, 0.38, 0.76, 0.08, 0.09, trimC, 0.5, 0, 0, 0.58],  // Left angled bargeboard
            [0.34, 0.87, 0.38, 0.76, 0.08, 0.09, trimC, 0.5, 0, 0, -0.58]   // Right angled bargeboard
        ]);
    }

    function syncTownSharedMaterials(d3d, THREE, realm) {
        if (!d3d || !THREE) return null;
        const mats = ensureSharedMaterials(d3d, THREE);
        const rLow = String(realm || d3d.realm || 'angband').toLowerCase();
        const isEastern = (rLow === 'hengband');
        const styleKey = isEastern ? 'eastern' : 'western';
        const isNightTown = Boolean(d3d && d3d.lastFrame && (d3d.lastFrame.is_night || (d3d.lastFrame.player && d3d.lastFrame.player.is_night)));
        if (mats.windowMat) mats.windowMat.emissiveIntensity = isNightTown ? 0.94 : 0.46;
        if (mats.lanternMat) mats.lanternMat.emissiveIntensity = isNightTown ? 1.35 : 0.62;

        const v2p = (typeof root !== 'undefined' && root.Dungeon3DV2Pipeline) || null;
        const patchArch = (m, kind) => {
            if (m && v2p && typeof v2p.patchTownArchShader === 'function') v2p.patchTownArchShader(m, kind);
        };
        if (!d3d._townRoofTexCache) d3d._townRoofTexCache = {};
        if (!d3d._townRoofTexCache[styleKey]) {
            d3d._townRoofTexCache[styleKey] = createTownRoofTileTextures(THREE, isEastern);
        }
        const roofSet = d3d._townRoofTexCache[styleKey];
        const realmPalKey = REALM_ROOF_PALETTES[rLow] ? rLow : styleKey;
        if (!mats._roofPaletteCache) mats._roofPaletteCache = {};
        if (!mats._roofPaletteCache[realmPalKey]) {
            const palettes = REALM_ROOF_PALETTES[rLow] || REALM_ROOF_PALETTES.angband;
            mats._roofPaletteCache[realmPalKey] = palettes.map((rgb) => {
                const hex = ((Math.round(rgb[0] * 255) << 16) | (Math.round(rgb[1] * 255) << 8) | Math.round(rgb[2] * 255));
                const pm = new THREE.MeshStandardMaterial({
                    color: hex,
                    map: roofSet ? roofSet.diff : null,
                    normalMap: roofSet ? roofSet.nor : null,
                    roughnessMap: (roofSet && roofSet.arm) ? roofSet.arm : null,
                    roughness: isEastern ? 0.82 : 0.90,
                    metalness: 0.05,
                    vertexColors: true
                });
                if (typeof THREE.Vector2 === 'function') {
                    pm.normalScale = new THREE.Vector2(1.55, 1.55);
                }
                patchArch(pm, 'roof');
                pm._sharedMaterial = true;
                return pm;
            });
        }
        mats.roofPaletteMats = mats._roofPaletteCache[realmPalKey];
        if (roofSet) {
            if (mats.roofMat && mats.roofMat._roofStyle !== styleKey) {
                mats.roofMat.map = roofSet.diff;
                mats.roofMat.normalMap = roofSet.nor;
                if (roofSet.arm) mats.roofMat.roughnessMap = roofSet.arm;
                if (typeof THREE.Vector2 === 'function') {
                    mats.roofMat.normalScale = new THREE.Vector2(1.55, 1.55);
                }
                mats.roofMat.roughness = isEastern ? 0.82 : 0.90;
                mats.roofMat._roofStyle = styleKey;
                patchArch(mats.roofMat, 'roof');
                mats.roofMat.needsUpdate = true;
            }
            if (d3d.townRoofMaterial && d3d.townRoofMaterial._roofStyle !== styleKey) {
                d3d.townRoofMaterial.map = roofSet.diff;
                d3d.townRoofMaterial.normalMap = roofSet.nor;
                if (roofSet.arm) d3d.townRoofMaterial.roughnessMap = roofSet.arm;
                d3d.townRoofMaterial._roofStyle = styleKey;
                d3d.townRoofMaterial.needsUpdate = true;
            }
        }

        const fallbackRough = (d3d && d3d._neutralRoughnessTex) || null;
        const wallMap = (d3d.wallMaterial && d3d.wallMaterial.map) || d3d.wallTex || null;
        const wallNor = (d3d.wallMaterial && d3d.wallMaterial.normalMap) || d3d.wallNormal || null;
        const wallArm = (d3d.wallMaterial && d3d.wallMaterial.roughnessMap) || d3d.townWallRoughness || fallbackRough;
        if (mats.gableMat) {
            patchArch(mats.gableMat, 'gable');
            if (mats.gableMat.map !== wallMap || mats.gableMat.normalMap !== wallNor || mats.gableMat.roughnessMap !== wallArm) {
                mats.gableMat.map = wallMap;
                mats.gableMat.normalMap = wallNor;
                mats.gableMat.roughnessMap = wallArm;
                mats.gableMat.needsUpdate = true;
            }
        }

        const permMap = (d3d.permWallMaterial && d3d.permWallMaterial.map) || d3d.permWallTex || wallMap;
        const permNor = (d3d.permWallMaterial && d3d.permWallMaterial.normalMap) || d3d.permWallNormal || wallNor;
        const permArm = (d3d.permWallMaterial && d3d.permWallMaterial.roughnessMap) || d3d.townPermWallRoughness || wallArm;
        if (mats.battlementMat) {
            patchArch(mats.battlementMat, 'stone');
            if (mats.battlementMat.map !== permMap || mats.battlementMat.normalMap !== permNor || mats.battlementMat.roughnessMap !== permArm) {
                mats.battlementMat.map = permMap;
                mats.battlementMat.normalMap = permNor;
                mats.battlementMat.roughnessMap = permArm;
                mats.battlementMat.needsUpdate = true;
            }
        }
        if (d3d.townTimberMaterial) {
            mats.windowFrameMat = d3d.townTimberMaterial;
        }
        if (d3d.shopAwningMaterial && roofSet && d3d.shopAwningMaterial._roofStyle !== styleKey) {
            d3d.shopAwningMaterial.map = roofSet.diff;
            d3d.shopAwningMaterial.normalMap = roofSet.nor;
            if (roofSet.arm) d3d.shopAwningMaterial.roughnessMap = roofSet.arm;
            if (typeof THREE.Vector2 === 'function') {
                d3d.shopAwningMaterial.normalScale = new THREE.Vector2(1.45, 1.45);
            }
            d3d.shopAwningMaterial.roughness = 0.84;
            d3d.shopAwningMaterial._roofStyle = styleKey;
            d3d.shopAwningMaterial.needsUpdate = true;
        }
        if (d3d.shopStoneMaterial && permMap && d3d.shopStoneMaterial._permMapSynced !== permMap) {
            d3d.shopStoneMaterial.map = permMap;
            if (permNor) d3d.shopStoneMaterial.normalMap = permNor;
            if (permArm) d3d.shopStoneMaterial.roughnessMap = permArm;
            if (typeof THREE.Vector2 === 'function') {
                d3d.shopStoneMaterial.normalScale = new THREE.Vector2(1.40, 1.40);
            }
            d3d.shopStoneMaterial._permMapSynced = permMap;
            d3d.shopStoneMaterial.needsUpdate = true;
        }
        return mats;
    }

    function ensureSharedMaterials(d3d, THREE) {
        if (d3d._townSharedMats) return d3d._townSharedMats;

        let windowTex = null;
        if (typeof THREE.TextureLoader === 'function') {
            try {
                const mgr = (typeof THREE.LoadingManager === 'function') ? new THREE.LoadingManager() : undefined;
                if (mgr) mgr.setURLModifier((u) => (u && !u.startsWith('blob:') && !u.startsWith('data:') && typeof window !== 'undefined' && typeof window.__assetUrl === 'function') ? window.__assetUrl(u) : u);
                const loader = new THREE.TextureLoader(mgr);
                windowTex = loader.load('/assets/textures/T_WindowGradient.webp');
                windowTex._sharedTexture = true;
                if (typeof THREE.SRGBColorSpace !== 'undefined') windowTex.colorSpace = THREE.SRGBColorSpace;
            } catch (_) {
                windowTex = null;
            }
        }

        const roofMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 0.76,
            metalness: 0.06,
            vertexColors: true
        });
        roofMat._sharedMaterial = true;

        const gableMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: (d3d && d3d.wallMaterial && d3d.wallMaterial.map) || (d3d && d3d.wallTex) || null,
            normalMap: (d3d && d3d.wallMaterial && d3d.wallMaterial.normalMap) || (d3d && d3d.wallNormal) || null,
            roughnessMap: (d3d && d3d.wallMaterial && d3d.wallMaterial.roughnessMap) || (d3d && d3d._neutralRoughnessTex) || null,
            normalScale: typeof THREE.Vector2 === 'function' ? new THREE.Vector2(1.60, 1.60) : undefined,
            roughness: 0.86,
            metalness: 0.04,
            vertexColors: true
        });
        gableMat._sharedMaterial = true;

        const isNightTown = Boolean(d3d && d3d.lastFrame && (d3d.lastFrame.is_night || (d3d.lastFrame.player && d3d.lastFrame.player.is_night)));
        const windowMat = new THREE.MeshStandardMaterial({
            color: 0x4a2a12,
            map: windowTex,
            emissive: new THREE.Color(0xe67e22),
            emissiveMap: windowTex,
            emissiveIntensity: isNightTown ? 0.92 : 0.44,
            roughness: 0.28,
            metalness: 0.24
        });
        windowMat._sharedMaterial = true;

        const battlementMat = new THREE.MeshStandardMaterial({
            color: 0xb6bcc6,
            map: (d3d && d3d.permWallMaterial && d3d.permWallMaterial.map) || (d3d && d3d.wallTex) || null,
            normalMap: (d3d && d3d.permWallMaterial && d3d.permWallMaterial.normalMap) || (d3d && d3d.wallNormal) || null,
            roughnessMap: (d3d && d3d.permWallMaterial && d3d.permWallMaterial.roughnessMap) || (d3d && d3d._neutralRoughnessTex) || null,
            normalScale: typeof THREE.Vector2 === 'function' ? new THREE.Vector2(1.65, 1.65) : undefined,
            roughness: 0.88,
            metalness: 0.05
        });
        battlementMat._sharedMaterial = true;

        const ironPostMat = new THREE.MeshStandardMaterial({
            color: 0x1c1f26,
            roughness: 0.64,
            metalness: 0.40
        });
        ironPostMat._sharedMaterial = true;

        const lanternMat = new THREE.MeshStandardMaterial({
            color: 0xffc872,
            emissive: new THREE.Color(0xff8c24),
            emissiveIntensity: 0.62,
            roughness: 0.28,
            metalness: 0.08
        });
        lanternMat._sharedMaterial = true;

        const windowFrameGeo = createMullionedWindowFrameGeometry(THREE);
        windowFrameGeo._sharedGeometry = true;
        const shojiWindowFrameGeo = createShojiWindowFrameGeometry(THREE);
        shojiWindowFrameGeo._sharedGeometry = true;
        const windowPaneGeo = new THREE.BoxGeometry(0.68, 0.84, 0.06);
        windowPaneGeo._sharedGeometry = true;
        // Battered tapered dressed-stone foundation skirt (trapezoidal slope + beveled water-table drip course)
        const stonePlinthGeo = mergeBoxDescriptors(THREE, [
            { lathe: [[1.50, 0.0], [1.46, 0.42], [1.41, 0.62], [1.45, 0.66], [1.45, 0.72]], segs: 4, x: 0, y: 0, z: 0, rotY: Math.PI * 0.25 }
        ]);
        stonePlinthGeo._sharedGeometry = true;
        const merlonGeo = mergeBoxDescriptors(THREE, [
            [0, -0.26, 0, 1.12, 0.34, 0.86],
            [0, 0.04, 0, 1.04, 0.30, 0.78],
            [0, 0.26, 0, 1.24, 0.12, 0.96],
            [0, 0.36, 0, 0.92, 0.10, 0.66]
        ]);
        merlonGeo._sharedGeometry = true;
        // Tapered stone chimney stack + flared cornice + twin turned terracotta chimney pots (Lathe)
        const chimneyGeo = mergeBoxDescriptors(THREE, [
            [0, -0.10, 0, 0.56, 0.72, 0.56],
            [0, 0.28, 0, 0.48, 0.24, 0.48],
            [0, 0.43, 0, 0.62, 0.10, 0.62],
            { lathe: [[0.09, 0.48], [0.08, 0.64], [0.105, 0.72], [0.085, 0.74], [0.01, 0.74]], segs: 8, x: -0.13, y: 0, z: 0 },
            { lathe: [[0.09, 0.48], [0.08, 0.64], [0.105, 0.72], [0.085, 0.74], [0.01, 0.74]], segs: 8, x: 0.13, y: 0, z: 0 }
        ]);
        chimneyGeo._sharedGeometry = true;
        // Battered octagonal stone corner watchtower + corbeled parapet + flared conical slate spire
        const watchGeo = mergeBoxDescriptors(THREE, [
            { lathe: [[1.62, -0.78], [1.46, 0.20], [1.60, 0.36], [1.62, 0.52], [1.32, 0.52]], segs: 8, x: 0, y: 0, z: 0 },
            { lathe: [[1.34, 0.50], [1.34, 1.18], [1.74, 1.18], [1.22, 1.72], [0.68, 2.48], [0.18, 3.16], [0.02, 3.56]], segs: 8, x: 0, y: 0, z: 0 },
            [-1.12, 0.68, 1.12, 0.34, 0.34, 0.34, 0, Math.PI * 0.25, 0],
            [1.12, 0.68, 1.12, 0.34, 0.34, 0.34, 0, Math.PI * 0.25, 0],
            [-1.12, 0.68, -1.12, 0.34, 0.34, 0.34, 0, Math.PI * 0.25, 0],
            [1.12, 0.68, -1.12, 0.34, 0.34, 0.34, 0, Math.PI * 0.25, 0]
        ]);
        watchGeo._sharedGeometry = true;
        const stoneToroGeo = createStoneToroGeometry(THREE);
        stoneToroGeo._sharedGeometry = true;
        const lamppostGeo = createLamppostGeometry(THREE);
        lamppostGeo._sharedGeometry = true;
        const andonBracketGeo = createEasternAndonBracketGeometry(THREE);
        andonBracketGeo._sharedGeometry = true;
        const lanternGlobeGeo = createLanternGlobeGeometry(THREE);
        lanternGlobeGeo._sharedGeometry = true;

        d3d._townSharedMats = {
            roofMat,
            gableMat,
            windowMat,
            battlementMat,
            ironPostMat,
            lanternMat,
            windowFrameMat: (d3d && d3d.townTimberMaterial) || gableMat,
            windowFrameGeo,
            shojiWindowFrameGeo,
            windowPaneGeo,
            stonePlinthGeo,
            merlonGeo,
            chimneyGeo,
            watchGeo,
            stoneToroGeo,
            lamppostGeo,
            andonBracketGeo,
            lanternGlobeGeo
        };
        return d3d._townSharedMats;
    }

    function mergeBoxDescriptors(THREE, parts) {
        if (!Array.isArray(parts) || parts.length === 0) return new THREE.BoxGeometry(0.1, 0.1, 0.1);
        const pos = [];
        const norm = [];
        const uv = [];
        const pushTri = (a, b, c, n, ua, ub, uc) => {
            pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
            norm.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
            uv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
        };
        const pushBox = (cx, cy, cz, sx, sy, sz, rotX = 0, rotY = 0, rotZ = 0) => {
            const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
            const uS = 0.5;
            const cxR = Math.cos(rotX), sxR = Math.sin(rotX);
            const cyR = Math.cos(rotY), syR = Math.sin(rotY);
            const czR = Math.cos(rotZ), szR = Math.sin(rotZ);
            const hasRot = Boolean(rotX || rotY || rotZ);
            const xf = (lx, ly, lz) => {
                if (!hasRot) return [cx + lx, cy + ly, cz + lz];
                let x = lx, y = ly, z = lz;
                if (rotX) { const y1 = y * cxR - z * sxR, z1 = y * sxR + z * cxR; y = y1; z = z1; }
                if (rotY) { const x1 = x * cyR + z * syR, z1 = -x * syR + z * cyR; x = x1; z = z1; }
                if (rotZ) { const x1 = x * czR - y * szR, y1 = x * szR + y * czR; x = x1; y = y1; }
                return [cx + x, cy + y, cz + z];
            };
            const xfN = (nx, ny, nz) => {
                if (!hasRot) return [nx, ny, nz];
                let x = nx, y = ny, z = nz;
                if (rotX) { const y1 = y * cxR - z * sxR, z1 = y * sxR + z * cxR; y = y1; z = z1; }
                if (rotY) { const x1 = x * cyR + z * syR, z1 = -x * syR + z * cyR; x = x1; z = z1; }
                if (rotZ) { const x1 = x * czR - y * szR, y1 = x * szR + y * czR; x = x1; y = y1; }
                return [x, y, z];
            };
            const faces = [
                { n: [0, 0, 1], w: sx, h: sy, p: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
                { n: [0, 0, -1], w: sx, h: sy, p: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
                { n: [1, 0, 0], w: sz, h: sy, p: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
                { n: [-1, 0, 0], w: sz, h: sy, p: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
                { n: [0, 1, 0], w: sx, h: sz, p: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
                { n: [0, -1, 0], w: sx, h: sz, p: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] }
            ];
            for (const f of faces) {
                const u = f.w * uS, v = f.h * uS;
                const rn = xfN(f.n[0], f.n[1], f.n[2]);
                const p0 = xf(...f.p[0]), p1 = xf(...f.p[1]), p2 = xf(...f.p[2]), p3 = xf(...f.p[3]);
                pushTri(p0, p1, p2, rn, [0, 0], [u, 0], [u, v]);
                pushTri(p0, p2, p3, rn, [0, 0], [u, v], [0, v]);
            }
        };
        const dummyCol = [];
        for (const p of parts) {
            if (p && p.lathe) {
                const segs = p.segs || 8;
                const rotY = p.rotY || 0;
                const TAU = Math.PI * 2;
                const ox = p.x || 0, oy = p.y || 0, oz = p.z || 0;
                for (let s = 0; s < segs; s++) {
                    const a0 = rotY + (s / segs) * TAU, a1 = rotY + ((s + 1) / segs) * TAU;
                    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
                    for (let k = 0; k < p.lathe.length - 1; k++) {
                        const [r0, y0] = p.lathe[k], [r1, y1] = p.lathe[k + 1];
                        const v00 = [ox + c0 * r0, oy + y0, oz + s0 * r0];
                        const v10 = [ox + c1 * r0, oy + y0, oz + s1 * r0];
                        const v11 = [ox + c1 * r1, oy + y1, oz + s1 * r1];
                        const v01 = [ox + c0 * r1, oy + y1, oz + s0 * r1];
                        const addT = (a, b, c, ua, ub, uc) => {
                            const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
                            const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
                            let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
                            const l = Math.hypot(nx, ny, nz) || 1;
                            pushTri(a, b, c, [nx / l, ny / l, nz / l], ua, ub, uc);
                        };
                        if (r0 > 0.002 || r1 > 0.002) {
                            addT(v00, v11, v10, [0, 0], [1, 1], [1, 0]);
                            addT(v00, v01, v11, [0, 0], [0, 1], [1, 1]);
                        }
                    }
                }
            } else {
                pushBox(p[0], p[1], p[2], p[3], p[4], p[5], p[6] || 0, p[7] || 0, p[8] || 0);
            }
        }
        dummyCol.length = 0;
        const geo = new THREE.BufferGeometry();
        if (typeof geo.setAttribute === 'function' && typeof THREE.Float32BufferAttribute === 'function') {
            geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
            geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        }
        return geo;
    }

    function createMullionedWindowFrameGeometry(THREE) {
        return mergeBoxDescriptors(THREE, [
            [0, 0.47, 0.02, 0.94, 0.10, 0.13],                 // Molded top header lintel
            [-0.24, 0.56, 0.04, 0.54, 0.06, 0.16, 0, 0, 0.18], // Pitched left hood drip-cap
            [0.24, 0.56, 0.04, 0.54, 0.06, 0.16, 0, 0, -0.18], // Pitched right hood drip-cap
            [0, -0.46, 0.04, 0.98, 0.08, 0.18],                // Jutting windowsill ledge
            [-0.36, -0.55, 0.04, 0.12, 0.12, 0.14],            // Left under-sill corbel
            [0.36, -0.55, 0.04, 0.12, 0.12, 0.14],             // Right under-sill corbel
            [0, -0.56, 0.11, 0.84, 0.15, 0.17],                // Timber window flowerbox trough
            [-0.40, 0, 0.01, 0.09, 0.86, 0.11],                // Left casing post
            [0.40, 0, 0.01, 0.09, 0.86, 0.11],                 // Right casing post
            [0, 0, 0.056, 0.04, 0.82, 0.035],                  // Front vertical mullion
            [0, 0.14, 0.056, 0.70, 0.038, 0.035],              // Front upper muntin bar
            [0, -0.14, 0.056, 0.70, 0.038, 0.035],             // Front lower muntin bar
            [-0.56, 0, 0.055, 0.24, 0.86, 0.05, 0, 0.38, 0],   // Angled left open plank shutter (22 deg flare!)
            [0.56, 0, 0.055, 0.24, 0.86, 0.05, 0, -0.38, 0],   // Angled right open plank shutter
            [-0.56, 0.26, 0.075, 0.24, 0.06, 0.03, 0, 0.38, 0],
            [0.56, -0.26, 0.075, 0.24, 0.06, 0.03, 0, -0.38, 0]
        ]);
    }

    function createShojiWindowFrameGeometry(THREE) {
        return mergeBoxDescriptors(THREE, [
            [0, 0.50, 0.05, 1.02, 0.08, 0.22, 0.28, 0, 0],     // Sloped cedar rain hood (hisashi)
            [0, 0.58, 0.03, 0.92, 0.06, 0.15, 0.18, 0, 0],     // Upper stepped eave hood
            [0, -0.46, 0.02, 0.88, 0.08, 0.12],                // Bottom cedar sill
            [-0.38, 0, 0.01, 0.08, 0.88, 0.10],                // Left cedar stile
            [0.38, 0, 0.01, 0.08, 0.88, 0.10],                 // Right cedar stile
            [-0.13, 0, 0.054, 0.026, 0.84, 0.025],             // Kumiko lattice verticals
            [0.13, 0, 0.054, 0.026, 0.84, 0.025],
            [0, 0.21, 0.054, 0.72, 0.026, 0.025],              // Kumiko lattice horizontals
            [0, 0.0, 0.054, 0.72, 0.026, 0.025],
            [0, -0.21, 0.054, 0.72, 0.026, 0.025]
        ]);
    }

    function createStoneToroGeometry(THREE) {
        return mergeBoxDescriptors(THREE, [
            { lathe: [[0.28, 0.0], [0.24, 0.18], [0.16, 0.26], [0.12, 1.32], [0.24, 1.44], [0.16, 1.48]], segs: 6, x: 0, y: 0, z: 0 },
            [-0.12, 1.66, -0.12, 0.06, 0.34, 0.06],
            [0.12, 1.66, -0.12, 0.06, 0.34, 0.06],
            [-0.12, 1.66, 0.12, 0.06, 0.34, 0.06],
            [0.12, 1.66, 0.12, 0.06, 0.34, 0.06],
            { lathe: [[0.38, 1.84], [0.24, 1.98], [0.09, 2.08], [0.02, 2.18]], segs: 6, x: 0, y: 0, z: 0 }
        ]);
    }

    // Wall-mounted scrolled wrought-iron architectural lantern bracket (mounts flush to wall; never blocks streets!)
    function createLamppostGeometry(THREE) {
        return mergeBoxDescriptors(THREE, [
            [0.02, 0.0, 0, 0.05, 0.44, 0.12],                  // Forged wall backplate
            [0.24, 0.18, 0, 0.46, 0.05, 0.06],                 // Horizontal scroll arm (+X outward)
            [0.18, 0.04, 0, 0.36, 0.04, 0.04, 0, 0, 0.72],     // Curved diagonal wrought-iron brace
            { lathe: [[0.18, 0.02], [0.12, 0.10], [0.03, 0.18], [0.01, 0.24]], segs: 6, x: 0.42, y: 0.02, z: 0 }, // Tapered hexagonal lantern hood
            [0.42, -0.32, 0, 0.14, 0.04, 0.14]                 // Bottom lantern cage cup
        ]);
    }

    function createEasternAndonBracketGeometry(THREE) {
        return mergeBoxDescriptors(THREE, [
            [0.02, 0.06, 0, 0.06, 0.36, 0.12],                 // Cedar wall hanger cleat
            [0.24, 0.20, 0, 0.46, 0.06, 0.07],                 // Projecting cedar eave arm
            [0.17, 0.06, 0, 0.32, 0.05, 0.05, 0, 0, 0.72],     // Angled strut
            { lathe: [[0.22, 0.02], [0.14, 0.11], [0.04, 0.17], [0.01, 0.22]], segs: 4, x: 0.42, y: 0.02, z: 0, rotY: Math.PI * 0.25 },
            [0.42, -0.32, 0, 0.16, 0.04, 0.16]
        ]);
    }

    function createLanternGlobeGeometry(THREE) {
        if (typeof THREE.LatheGeometry === 'function' && typeof THREE.Vector2 === 'function') {
            return new THREE.LatheGeometry([
                new THREE.Vector2(0.01, -0.15),
                new THREE.Vector2(0.08, -0.14),
                new THREE.Vector2(0.13, 0.02),
                new THREE.Vector2(0.11, 0.13),
                new THREE.Vector2(0.01, 0.14)
            ], 6);
        }
        return mergeBoxDescriptors(THREE, [
            [0, 0, 0, 0.20, 0.26, 0.20],
            [0, -0.12, 0, 0.14, 0.04, 0.14]
        ]);
    }

    function disposeTownArchitecture(d3d) {
        if (!d3d || !d3d._townArchGroup) return;
        const grp = d3d._townArchGroup;
        const disposables = grp._ownedDisposables || [];
        for (let i = 0; i < disposables.length; i++) {
            const item = disposables[i];
            if (item && typeof item.dispose === 'function' && !item._sharedGeometry && !item._sharedMaterial && !item._sharedTexture) {
                try { item.dispose(); } catch (_) {}
            }
        }
        if (grp.parent) grp.parent.remove(grp);
        d3d._townArchGroup = null;
        d3d._townArchSig = null;
    }

    function computeTownStaticLayoutKey(map, w, h, d3d, depth, realm) {
        let hVal = 2166136261 >>> 0;
        const mix = (v) => { hVal = Math.imul(hVal ^ (v >>> 0), 16777619) >>> 0; };
        mix(w); mix(h); mix(depth);
        const rStr = String(realm || (d3d && d3d.realm) || 'angband');
        for (let i = 0; i < rStr.length; i++) mix(rStr.charCodeAt(i));
        for (let y = 0; y < h; y++) {
            const row = map.rows[y];
            const gStr = row && row.g;
            for (let x = 0; x < w; x++) {
                const feat = readRawFeat(d3d, map, x, y);
                const glyph = (gStr && x < gStr.length) ? gStr[x] : ((d3d && typeof d3d.getGlyphAt === 'function') ? d3d.getGlyphAt(map, x, y) : ' ');
                const bldg = isTownRoofClusterTile(feat, glyph) ? 1 : 0;
                const openSt = (feat === 1 || (feat >= 25 && feat <= 29) || feat === 31) ? 2 : 0;
                if (bldg || openSt) mix(((y & 255) << 12) | ((x & 255) << 4) | bldg | openSt | (isStoreFeat(feat) ? 4 : 0) | (feat === 22 ? 8 : 0));
            }
        }
        return `${rStr}:${depth}:${w}x${h}:${hVal.toString(16)}`;
    }

    function prepareTownFacadeCache(d3d, map, w, h, depth, realm) {
        if (!d3d || depth !== 0 || !map || !map.rows || w <= 4 || h <= 4) return null;
        const staticKey = computeTownStaticLayoutKey(map, w, h, d3d, depth, realm);
        if (d3d._townClusterCache && d3d._townClusterCache.key === staticKey && d3d._townClusterCache.facadeGrid) {
            return d3d._townClusterCache;
        }
        const clusters = computeTownClusters(map, w, h, d3d);
        const facadeGrid = new Uint8Array(w * h);
        facadeGrid.fill(255);
        for (let ci = 0; ci < clusters.length; ci++) {
            const cl = clusters[ci];
            if (cl.kind !== 'building') continue;
            const code = ((cl.halfTimbered ? 4 : 0) | ((cl.facadePaletteIdx || 0) & 3)) & 0x0f;
            for (let ti = 0; ti < cl.tiles.length; ti++) {
                const t = cl.tiles[ti];
                const idx = t.y * w + t.x;
                if (idx >= 0 && idx < facadeGrid.length) {
                    facadeGrid[idx] = code | (isStoreFeat(t.feat) ? 8 : 0);
                }
            }
        }
        d3d._townClusterCache = { key: staticKey, clusters, facadeGrid, w, h };
        return d3d._townClusterCache;
    }

    function buildTownArchitecture(d3d, map, w, h, depth, realm, px, py, maxTileDist) {
        if (!d3d || !d3d.scene || typeof THREE === 'undefined') return false;
        if (depth !== 0 || !map || !map.rows || w <= 4 || h <= 4) {
            disposeTownArchitecture(d3d);
            return false;
        }

        const hasCull = Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(maxTileDist) && maxTileDist > 0;
        const cache = prepareTownFacadeCache(d3d, map, w, h, depth, realm);
        const staticKey = cache ? cache.key : computeTownStaticLayoutKey(map, w, h, d3d, depth, realm);
        const qpx = hasCull ? (Math.floor(px / 24) * 24 + 12) : px;
        const qpy = hasCull ? (Math.floor(py / 24) * 24 + 12) : py;
        const effMaxDist = hasCull ? (maxTileDist + 22) : Infinity;
        const maxDistSq = hasCull ? (effMaxDist * effMaxDist) : Infinity;
        const cullSig = hasCull ? `:${qpx},${qpy}@${Math.round(maxTileDist)}` : '';
        const sig = `${staticKey}${cullSig}`;
        if (d3d._townArchSig === sig && d3d._townArchGroup) {
            syncTownSharedMaterials(d3d, THREE, realm);
            return true;
        }
        disposeTownArchitecture(d3d);

        const clusters = cache ? cache.clusters : [];
        if (clusters.length === 0) return false;

        const grp = new THREE.Group();
        grp.name = 'TownMedievalArchitecture';
        grp._ownedDisposables = [];

        const mats = syncTownSharedMaterials(d3d, THREE, realm);
        const cs = d3d.cellSize || DEFAULT_CELL_SIZE;
        const wallH = d3d.wallHeight || DEFAULT_WALL_HEIGHT;
        const dummy = new THREE.Object3D();
        const rLow = String(realm || d3d.realm || 'angband').toLowerCase();
        const isEastern = (rLow === 'hengband');
        const palettes = REALM_ROOF_PALETTES[rLow] || REALM_ROOF_PALETTES.angband;

        const gableCol = [0.80, 0.74, 0.62];
        const merlonPositions = [];
        const withinCullTile = (tx, ty) => {
            if (!hasCull) return true;
            const dx = tx - qpx, dy = ty - qpy;
            return (dx * dx + dy * dy) <= maxDistSq;
        };
        const withinCullRect = (x0, x1, y0, y1) => {
            if (!hasCull) return true;
            const cx = qpx < x0 ? x0 : (qpx > x1 ? x1 : qpx);
            const cy = qpy < y0 ? y0 : (qpy > y1 ? y1 : qpy);
            const dx = cx - qpx, dy = cy - qpy;
            return (dx * dx + dy * dy) <= maxDistSq;
        };

        // Layer 1 & 2: Sculpted Curved Gable, 4-Way Hipped & Gambrel Roofs + Corner Spire Turrets + Jettied Timber Stories + Dormers
        const useBatch = (typeof THREE.BatchedMesh === 'function');
        const vCount = (g) => (g && g.attributes && g.attributes.position ? g.attributes.position.count : 32);
        const chimneyTransforms = [];
        const plinthTransforms = [];
        const roofCache = new Map();
        const getCanonicalPair = (ridgeX) => {
            const rk = ridgeX ? 1 : 0;
            if (!roofCache.has(rk)) {
                const pair = createGableRoofGeometry(THREE, 6.0, 6.0, 1.2, 0.0, ridgeX, [1, 1, 1], gableCol, isEastern);
                roofCache.set(rk, pair);
                grp._ownedDisposables.push(pair.roofGeo, pair.gableGeo);
            }
            return roofCache.get(rk);
        };
        const hippedGeo = createHippedRoofGeometry(THREE, 6.0, 6.0, 1.2, 0.0, [1, 1, 1], isEastern);
        const gambrelPair = createGambrelRoofGeometry(THREE, 6.0, 6.0, 1.2, 0.0, [1, 1, 1], gableCol);
        const spirePair = createSpireTurretGeometry(THREE, [1, 1, 1], gableCol);
        const upperStoryGeo = createUpperStoryGeometry(THREE, isEastern);
        const dormerGeo = createDormerGeometry(THREE, isEastern);
        grp._ownedDisposables.push(hippedGeo, gambrelPair.roofGeo, gambrelPair.gableGeo, spirePair.roofGeo, spirePair.gableGeo, upperStoryGeo, dormerGeo);

        const roofPlacements = [];
        const gablePlacements = [];
        const upperPlacements = [];
        const dormerPlacements = [];
        const winPlacements = [];

        const isOpenStreet = (tx, ty) => {
            if (tx <= 0 || tx >= w - 1 || ty <= 0 || ty >= h - 1) return false;
            const f = readRawFeat(d3d, map, tx, ty);
            return f === 1 || f === 25 || f === 26 || f === 27 || f === 28 || f === 29 || f === 31;
        };

        for (let ci = 0; ci < clusters.length; ci++) {
            const cl = clusters[ci];
            if (!withinCullRect(cl.minX, cl.maxX, cl.minY, cl.maxY)) continue;
            if (cl.kind === 'fortress_wall') {
                for (let ti = 0; ti < cl.tiles.length; ti++) {
                    const t = cl.tiles[ti];
                    if (withinCullTile(t.x, t.y) && ((t.x + t.y) & 1) === 0) {
                        merlonPositions.push({ x: t.x * cs, y: wallH + 0.42, z: t.y * cs });
                    }
                }
                continue;
            }

            const spanW = cl.spanX * cs;
            const spanD = cl.spanY * cs;
            const eaveY = wallH - 0.04;
            const upperH = cl.hasUpperStory ? (isEastern ? 1.85 : 2.10) : 0.0;
            const roofBaseY = cl.hasUpperStory ? (eaveY + upperH) : eaveY;
            const overhang = isEastern ? 0.86 : 0.74;
            const ridgeH = isEastern
                ? Math.min(2.25, Math.max(1.24, (cl.ridgeAlongX ? spanD : spanW) * 0.34 + (cl.storyVar || 0)))
                : Math.min(2.48, Math.max(1.42, (cl.ridgeAlongX ? spanD : spanW) * 0.40 + (cl.storyVar || 0)));
            const cxWorld = ((cl.minX + cl.maxX) * 0.5) * cs;
            const czWorld = ((cl.minY + cl.maxY) * 0.5) * cs;
            const paletteSlot = cl.roofPaletteIdx % palettes.length;
            const rotYaw = (useBatch && !cl.ridgeAlongX) ? (Math.PI * 0.5) : 0;
            const locW = (!useBatch || cl.ridgeAlongX) ? spanW : spanD;
            const locD = (!useBatch || cl.ridgeAlongX) ? spanD : spanW;
            const rKind = cl.roofKind || 'gable';
            const sx = (locW + overhang) / 6.0;
            const sy = ridgeH / 1.2;
            const sz = (locD + overhang) / 6.0;

            if (rKind === 'hipped') {
                roofPlacements.push({
                    geo: hippedGeo,
                    roofKind: 'hipped',
                    paletteSlot,
                    x: cxWorld, y: roofBaseY, z: czWorld, yaw: cl.ridgeAlongX ? 0 : (Math.PI * 0.5),
                    sx: ((cl.ridgeAlongX ? spanW : spanD) + overhang) / 6.0,
                    sy,
                    sz: ((cl.ridgeAlongX ? spanD : spanW) + overhang) / 6.0
                });
            } else if (rKind === 'gambrel') {
                const gmGable = {
                    geo: gambrelPair.gableGeo,
                    gableKind: 'gambrel',
                    x: cxWorld, y: roofBaseY - 0.02, z: czWorld, yaw: cl.ridgeAlongX ? 0 : (Math.PI * 0.5),
                    sx: (cl.ridgeAlongX ? spanW : spanD) / 6.0,
                    sy: sy * 1.12,
                    sz: (cl.ridgeAlongX ? spanD : spanW) / 6.0
                };
                roofPlacements.push({
                    geo: gambrelPair.roofGeo,
                    roofKind: 'gambrel',
                    paletteSlot,
                    x: cxWorld, y: roofBaseY, z: czWorld, yaw: cl.ridgeAlongX ? 0 : (Math.PI * 0.5),
                    sx: ((cl.ridgeAlongX ? spanW : spanD) + overhang) / 6.0,
                    sy: sy * 1.12,
                    sz: ((cl.ridgeAlongX ? spanD : spanW) + overhang) / 6.0,
                    gable: gmGable
                });
                gablePlacements.push(gmGable);
            } else {
                const pair = getCanonicalPair(useBatch ? true : cl.ridgeAlongX);
                const gb = {
                    geo: pair.gableGeo,
                    gableKind: 'gable',
                    x: cxWorld, y: roofBaseY - 0.02, z: czWorld, yaw: rotYaw,
                    sx: locW / 6.0, sy, sz: locD / 6.0
                };
                roofPlacements.push({
                    geo: pair.roofGeo,
                    roofKind: 'gable',
                    paletteSlot,
                    x: cxWorld, y: roofBaseY, z: czWorld, yaw: rotYaw,
                    sx, sy, sz,
                    gable: gb
                });
                gablePlacements.push(gb);
            }

            if (cl.hasSpire) {
                const spX = cxWorld + (cl.maxX - cl.minX >= 2 ? spanW * 0.16 : 0);
                const spZ = czWorld + (cl.maxY - cl.minY >= 2 ? spanD * 0.16 : 0);
                const spY = roofBaseY + ridgeH * 0.42;
                const spGable = {
                    geo: spirePair.gableGeo,
                    gableKind: 'spireDrum',
                    x: spX, y: spY, z: spZ, yaw: 0, sx: 0.68, sy: 0.78, sz: 0.68
                };
                roofPlacements.push({
                    geo: spirePair.roofGeo,
                    roofKind: 'spire',
                    paletteSlot: (paletteSlot + 1) % palettes.length,
                    x: spX, y: spY, z: spZ, yaw: 0, sx: 0.68, sy: 0.78, sz: 0.68,
                    gable: spGable
                });
                gablePlacements.push(spGable);
            }
            if (cl.hasUpperStory) {
                const uYaw = cl.ridgeAlongX ? 0 : (Math.PI * 0.5);
                const uLocW = cl.ridgeAlongX ? spanW : spanD;
                const uLocD = cl.ridgeAlongX ? spanD : spanW;
                upperPlacements.push({
                    geo: upperStoryGeo,
                    x: cxWorld, y: eaveY, z: czWorld, yaw: uYaw,
                    sx: uLocW / 6.0, sy: upperH / 2.0, sz: uLocD / 6.0
                });
            }

            if (Math.max(cl.spanX, cl.spanY) >= 4 && Math.min(cl.spanX, cl.spanY) >= 2 && dormerPlacements.length < 24) {
                const dSpanD = cl.ridgeAlongX ? spanD : spanW;
                const dSlopeOff = (dSpanD * 0.5 + overhang * 0.25) * 0.44;
                const dY = roofBaseY + ridgeH * 0.28;
                if (cl.ridgeAlongX) {
                    dormerPlacements.push({ x: cxWorld, y: dY, z: czWorld + dSlopeOff, yaw: 0 });
                    dormerPlacements.push({ x: cxWorld, y: dY, z: czWorld - dSlopeOff, yaw: Math.PI });
                    winPlacements.push({ x: cxWorld, y: dY + 0.36, z: czWorld + dSlopeOff + 0.28, yaw: 0, sx: 0.74, sy: 0.64, sz: 0.85, isDormer: true });
                    winPlacements.push({ x: cxWorld, y: dY + 0.36, z: czWorld - dSlopeOff - 0.28, yaw: Math.PI, sx: 0.74, sy: 0.64, sz: 0.85, isDormer: true });
                } else {
                    dormerPlacements.push({ x: cxWorld + dSlopeOff, y: dY, z: czWorld, yaw: Math.PI * 0.5 });
                    dormerPlacements.push({ x: cxWorld - dSlopeOff, y: dY, z: czWorld, yaw: -Math.PI * 0.5 });
                    winPlacements.push({ x: cxWorld + dSlopeOff + 0.28, y: dY + 0.36, z: czWorld, yaw: Math.PI * 0.5, sx: 0.74, sy: 0.64, sz: 0.85, isDormer: true });
                    winPlacements.push({ x: cxWorld - dSlopeOff - 0.28, y: dY + 0.36, z: czWorld, yaw: -Math.PI * 0.5, sx: 0.74, sy: 0.64, sz: 0.85, isDormer: true });
                }
            }

            if (cl.tiles.length >= 6) {
                const offX = cl.ridgeAlongX ? spanW * 0.18 : -spanW * 0.10;
                const offZ = cl.ridgeAlongX ? -spanD * 0.10 : spanD * 0.18;
                chimneyTransforms.push({
                    x: cxWorld + offX,
                    y: roofBaseY + ridgeH * 0.76 + 0.12,
                    z: czWorld + offZ
                });
            }

            for (let ti = 0; ti < cl.tiles.length; ti++) {
                const t = cl.tiles[ti];
                if (t.feat !== 21 && t.feat !== 22) continue;
                if (!withinCullTile(t.x, t.y)) continue;
                const onEdge = (t.x === cl.minX || t.x === cl.maxX || t.y === cl.minY || t.y === cl.maxY);
                if (onEdge) {
                    plinthTransforms.push({ x: t.x * cs, y: 0, z: t.y * cs });
                }
            }
        }

        if (roofPlacements.length > 0 && useBatch) {
            const canon = getCanonicalPair(true);
            const roofVertCount = vCount(canon.roofGeo) + vCount(hippedGeo) + vCount(gambrelPair.roofGeo) + vCount(spirePair.roofGeo);
            const batchedRoofs = new THREE.BatchedMesh(roofPlacements.length, Math.max(64, roofVertCount), Math.max(64, roofVertCount * 2), mats.roofMat);
            batchedRoofs.name = 'TownBatchedRoofs';
            batchedRoofs.castShadow = true;
            batchedRoofs.receiveShadow = true;
            const rGid = batchedRoofs.addGeometry(canon.roofGeo);
            const hGid = batchedRoofs.addGeometry(hippedGeo);
            const gmGid = batchedRoofs.addGeometry(gambrelPair.roofGeo);
            const spGid = batchedRoofs.addGeometry(spirePair.roofGeo);
            const gidByKind = { gable: rGid, hipped: hGid, gambrel: gmGid, spire: spGid };
            const palCol = new THREE.Color();
            for (const rp of roofPlacements) {
                const gid = gidByKind[rp.roofKind] !== undefined ? gidByKind[rp.roofKind] : rGid;
                const iid = batchedRoofs.addInstance(gid);
                dummy.position.set(rp.x, rp.y, rp.z);
                dummy.rotation.set(0, rp.yaw, 0);
                dummy.scale.set(rp.sx, rp.sy, rp.sz);
                dummy.updateMatrix();
                batchedRoofs.setMatrixAt(iid, dummy.matrix);
                const pal = palettes[rp.paletteSlot] || palettes[0];
                palCol.setRGB(pal[0], pal[1], pal[2]);
                batchedRoofs.setColorAt(iid, palCol);
            }
            batchedRoofs.computeBoundingSphere();
            grp.add(batchedRoofs);
            grp._ownedDisposables.push(batchedRoofs);
        } else {
            if (d3d) d3d._townBatchedCount = 0;
            for (let i = 0; i < roofPlacements.length; i++) {
                const rp = roofPlacements[i];
                const roofMat = (mats.roofPaletteMats && mats.roofPaletteMats[rp.paletteSlot]) || mats.roofMat;
                const roofMesh = new THREE.Mesh(rp.geo, roofMat);
                roofMesh.position.set(rp.x, rp.y, rp.z);
                roofMesh.rotation.set(0, rp.yaw, 0);
                roofMesh.scale.set(rp.sx, rp.sy, rp.sz);
                roofMesh.castShadow = true;
                roofMesh.receiveShadow = true;
                grp.add(roofMesh);

                if (rp.gable) {
                    const gp = rp.gable;
                    const gableMesh = new THREE.Mesh(gp.geo, mats.gableMat);
                    gableMesh.position.set(gp.x, gp.y, gp.z);
                    gableMesh.rotation.set(0, gp.yaw, 0);
                    gableMesh.scale.set(gp.sx, gp.sy, gp.sz);
                    grp.add(gableMesh);
                }
            }
            if (upperPlacements.length > 0) {
                const upGrp = new THREE.Group();
                for (let i = 0; i < upperPlacements.length; i++) {
                    const up = upperPlacements[i];
                    const upMesh = new THREE.Mesh(up.geo, mats.gableMat);
                    upMesh.position.set(up.x, up.y, up.z);
                    upMesh.rotation.set(0, up.yaw, 0);
                    upMesh.scale.set(up.sx, up.sy, up.sz);
                    upGrp.add(upMesh);
                }
                grp.add(upGrp);
            }
        }

        // Layer 3: Ground + Upper-Story Windows (Shoji Lattice in Hengband, Shuttered Mullions + Flowerboxes in Western Realms)
        const activeWinFrameGeo = isEastern ? mats.shojiWindowFrameGeo : mats.windowFrameGeo;
        for (let ci = 0; ci < clusters.length; ci++) {
            const cl = clusters[ci];
            if (cl.kind === 'fortress_wall') continue;
            if (!withinCullRect(cl.minX, cl.maxX, cl.minY, cl.maxY)) continue;
            const upperH = cl.hasUpperStory ? (isEastern ? 1.85 : 2.10) : 0.0;
            const upperWinY = wallH - 0.04 + upperH * 0.50;
            for (let ti = 0; ti < cl.tiles.length; ti++) {
                const t = cl.tiles[ti];
                if (t.feat !== 21 && t.feat !== 22) continue;
                if (((t.x + t.y) & 1) !== 0) continue;
                if (!withinCullTile(t.x, t.y)) continue;
                const wx = t.x * cs, wz = t.y * cs;
                const faces = [
                    [0, 1, 0, 1.01, 0],
                    [0, -1, 0, -1.01, Math.PI],
                    [1, 0, 1.01, 0, Math.PI * 0.5],
                    [-1, 0, -1.01, 0, -Math.PI * 0.5]
                ];
                for (let fi = 0; fi < faces.length; fi++) {
                    const [dx, dy, ox, oz, yaw] = faces[fi];
                    if (!isOpenStreet(t.x + dx, t.y + dy)) continue;
                    const adjDoor = isStoreFeat(readRawFeat(d3d, map, t.x - dy, t.y + dx)) ||
                        isStoreFeat(readRawFeat(d3d, map, t.x + dy, t.y - dx));
                    if (adjDoor) continue;
                    winPlacements.push({ x: wx + ox, y: 1.76, z: wz + oz, yaw, sx: 1, sy: 1, sz: 1, isDormer: false });
                    if (cl.hasUpperStory) {
                        winPlacements.push({ x: wx + ox + dx * 0.14, y: upperWinY, z: wz + oz + dy * 0.14, yaw, sx: 1, sy: 1, sz: 1, isDormer: false });
                    }
                }
            }
        }

        if (winPlacements.length > 0) {
            const paneInst = new THREE.InstancedMesh(mats.windowPaneGeo, mats.windowMat, winPlacements.length);
            const wallWinOnly = winPlacements.filter((w0) => !w0.isDormer);
            for (let i = 0; i < winPlacements.length; i++) {
                const wp = winPlacements[i];
                dummy.position.set(wp.x, wp.y, wp.z);
                dummy.rotation.set(0, wp.yaw, 0);
                dummy.scale.set(wp.sx || 1, wp.sy || 1, wp.sz || 1);
                dummy.updateMatrix();
                paneInst.setMatrixAt(i, dummy.matrix);
            }
            paneInst.instanceMatrix.needsUpdate = true;
            grp.add(paneInst);
            grp._ownedDisposables.push(paneInst);
            if (!useBatch && wallWinOnly.length > 0) {
                const frameInst = new THREE.InstancedMesh(activeWinFrameGeo, mats.windowFrameMat, wallWinOnly.length);
                for (let i = 0; i < wallWinOnly.length; i++) {
                    const wp = wallWinOnly[i];
                    dummy.position.set(wp.x, wp.y, wp.z);
                    dummy.rotation.set(0, wp.yaw, 0);
                    dummy.scale.set(1, 1, 1);
                    dummy.updateMatrix();
                    frameInst.setMatrixAt(i, dummy.matrix);
                }
                frameInst.instanceMatrix.needsUpdate = true;
                grp.add(frameInst);
            }
        }

        // Layer 4: Perimeter Battlements, Watchtowers, Chimneys & Ground-Story Stone Plinths
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                if (x !== 0 && x !== w - 1 && y !== 0 && y !== h - 1) continue;
                if (!withinCullTile(x, y)) continue;
                const f = readRawFeat(d3d, map, x, y);
                const g = (d3d && typeof d3d.getGlyphAt === 'function') ? d3d.getGlyphAt(map, x, y) : ((map.rows[y] && map.rows[y].g) ? map.rows[y].g[x] : '');
                if ((f !== 22 && f !== 21) || g === '^') continue;
                if (((x + y) & 1) === 0) {
                    merlonPositions.push({ x: x * cs, y: wallH + 0.44, z: y * cs });
                }
            }
        }
        const corners = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]];
        const towerPlacements = [];
        const watchScaleXZ = cs / DEFAULT_CELL_SIZE;
        for (let ci = 0; ci < corners.length; ci++) {
            const [cx, cy] = corners[ci];
            if (!withinCullTile(cx, cy)) continue;
            const f = readRawFeat(d3d, map, cx, cy);
            const g = (d3d && typeof d3d.getGlyphAt === 'function') ? d3d.getGlyphAt(map, cx, cy) : '';
            if ((f !== 22 && f !== 21) || g === '^') continue;
            towerPlacements.push({ x: cx * cs, y: wallH + 0.78, z: cy * cs });
        }

        // Layer 5: Wall-Mounted Forged Lantern Sconces / Cedar Eave Andons (zero walkable-tile clutter or fake interactive props!)
        const lampPlacements = [];
        for (let ci = 0; ci < clusters.length; ci++) {
            const cl = clusters[ci];
            if (cl.kind === 'fortress_wall') continue;
            if (!withinCullRect(cl.minX, cl.maxX, cl.minY, cl.maxY)) continue;
            for (let ti = 0; ti < cl.tiles.length; ti++) {
                const t = cl.tiles[ti];
                if (t.feat !== 21 && t.feat !== 22) continue;
                if (!withinCullTile(t.x, t.y)) continue;
                const wx = t.x * cs, wz = t.y * cs;
                const dirs = [
                    [0, 1],
                    [0, -1],
                    [1, 0],
                    [-1, 0]
                ];
                for (let di = 0; di < dirs.length; di++) {
                    const [dx, dy] = dirs[di];
                    const stx = t.x + dx, sty = t.y + dy;
                    if (!isOpenStreet(stx, sty)) continue;
                    const adjDoor = isStoreFeat(readRawFeat(d3d, map, t.x - dy, t.y + dx)) ||
                        isStoreFeat(readRawFeat(d3d, map, t.x + dy, t.y - dx));
                    if (adjDoor) continue;
                    if (lampPlacements.length < 18 && ((t.x * 7 + t.y * 13 + di) % 7 === 0)) {
                        let nearLamp = false;
                        for (let li = 0; li < lampPlacements.length; li++) {
                            const dlx = lampPlacements[li].tx - stx, dly = lampPlacements[li].ty - sty;
                            if (dlx * dlx + dly * dly < 25) { nearLamp = true; break; }
                        }
                        if (!nearLamp) {
                            const armYaw = Math.atan2(-(dy || 0), (dx || 0));
                            const fx = wx + dx * 1.02;
                            const fz = wz + dy * 1.02;
                            const gx = fx + Math.cos(armYaw) * 0.42;
                            const gz = fz - Math.sin(armYaw) * 0.42;
                            lampPlacements.push({ tx: stx, ty: sty, x: fx, y: 2.34, z: fz, yaw: armYaw, gx, gz, gy: 2.18 });
                            break;
                        }
                    }
                }
            }
        }

        // Batched Stone Masonry Assembly (Plinths, Battlements, Watchtowers, Chimneys)
        const stoneCount = plinthTransforms.length + merlonPositions.length + chimneyTransforms.length + towerPlacements.length;
        if (stoneCount > 0 && useBatch) {
            const sVerts = vCount(mats.stonePlinthGeo) + vCount(mats.merlonGeo) + vCount(mats.chimneyGeo) + vCount(mats.watchGeo);
            const batchedStone = new THREE.BatchedMesh(stoneCount, Math.max(64, sVerts), Math.max(64, sVerts * 2), mats.battlementMat);
            batchedStone.name = 'TownBatchedStone';
            batchedStone.castShadow = false;
            batchedStone.receiveShadow = true;
            const pGid = batchedStone.addGeometry(mats.stonePlinthGeo);
            const mGid = batchedStone.addGeometry(mats.merlonGeo);
            const cGid = batchedStone.addGeometry(mats.chimneyGeo);
            const tGid = batchedStone.addGeometry(mats.watchGeo);
            const addS = (gid, x, y, z, yaw, sx, sy, sz) => {
                const iid = batchedStone.addInstance(gid);
                dummy.position.set(x, y, z);
                dummy.rotation.set(0, yaw, 0);
                dummy.scale.set(sx, sy, sz);
                dummy.updateMatrix();
                batchedStone.setMatrixAt(iid, dummy.matrix);
            };
            for (const p of plinthTransforms) addS(pGid, p.x, p.y, p.z, 0, 1, 1, 1);
            for (const mp of merlonPositions) addS(mGid, mp.x, mp.y, mp.z, 0, 1, 1, 1);
            for (const c of chimneyTransforms) addS(cGid, c.x, c.y, c.z, 0, 1, 1, 1);
            for (const tw of towerPlacements) addS(tGid, tw.x, tw.y, tw.z, 0, watchScaleXZ, 1, watchScaleXZ);
            batchedStone.computeBoundingSphere();
            grp.add(batchedStone);
            grp._ownedDisposables.push(batchedStone);
        } else {
            if (chimneyTransforms.length > 0) {
                const chimneyInst = new THREE.InstancedMesh(mats.chimneyGeo, mats.battlementMat, chimneyTransforms.length);
                for (let i = 0; i < chimneyTransforms.length; i++) {
                    dummy.position.set(chimneyTransforms[i].x, chimneyTransforms[i].y, chimneyTransforms[i].z);
                    dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
                    chimneyInst.setMatrixAt(i, dummy.matrix);
                }
                chimneyInst.instanceMatrix.needsUpdate = true;
                grp.add(chimneyInst);
            }
            if (merlonPositions.length > 0) {
                const merlonInst = new THREE.InstancedMesh(mats.merlonGeo, mats.battlementMat, merlonPositions.length);
                for (let i = 0; i < merlonPositions.length; i++) {
                    dummy.position.set(merlonPositions[i].x, merlonPositions[i].y, merlonPositions[i].z);
                    dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
                    merlonInst.setMatrixAt(i, dummy.matrix);
                }
                merlonInst.instanceMatrix.needsUpdate = true;
                grp.add(merlonInst);
            }
            if (towerPlacements.length > 0) {
                const towerInst = new THREE.InstancedMesh(mats.watchGeo, mats.battlementMat, towerPlacements.length);
                for (let i = 0; i < towerPlacements.length; i++) {
                    dummy.position.set(towerPlacements[i].x, towerPlacements[i].y, towerPlacements[i].z);
                    dummy.rotation.set(0, 0, 0); dummy.scale.set(watchScaleXZ, 1, watchScaleXZ); dummy.updateMatrix();
                    towerInst.setMatrixAt(i, dummy.matrix);
                }
                towerInst.instanceMatrix.needsUpdate = true;
                grp.add(towerInst);
            }
        }

        d3d._townLanternSconces = [];
        if (lampPlacements.length > 0) {
            const bracketGeo = isEastern ? mats.andonBracketGeo : mats.lamppostGeo;
            const bracketMat = isEastern ? mats.windowFrameMat : mats.ironPostMat;
            const postInst = new THREE.InstancedMesh(bracketGeo, bracketMat, lampPlacements.length);
            const globeInst = new THREE.InstancedMesh(mats.lanternGlobeGeo, mats.lanternMat, lampPlacements.length);
            for (let i = 0; i < lampPlacements.length; i++) {
                const lp = lampPlacements[i];
                dummy.position.set(lp.x, lp.y, lp.z);
                dummy.rotation.set(0, lp.yaw, 0);
                dummy.scale.set(1, 1, 1);
                dummy.updateMatrix();
                postInst.setMatrixAt(i, dummy.matrix);

                dummy.position.set(lp.gx, lp.gy, lp.gz);
                dummy.rotation.set(0, lp.yaw, 0);
                dummy.scale.set(1, 1, 1);
                dummy.updateMatrix();
                globeInst.setMatrixAt(i, dummy.matrix);
                d3d._townLanternSconces.push({ mountX: lp.gx, mountY: lp.gy, mountZ: lp.gz, x: lp.gx, y: lp.gy, z: lp.gz });
            }
            postInst.instanceMatrix.needsUpdate = true;
            grp.add(postInst);
            grp._ownedDisposables.push(postInst);
            globeInst.instanceMatrix.needsUpdate = true;
            grp.add(globeInst);
            grp._ownedDisposables.push(globeInst);
        }

        // Batched Gables, Spire Drums, Upper Stories & Dormers
        const upperCount = gablePlacements.length + upperPlacements.length + dormerPlacements.length;
        if (upperCount > 0 && useBatch) {
            const canon = getCanonicalPair(true);
            const upperVerts = vCount(canon.gableGeo) + vCount(gambrelPair.gableGeo) + vCount(spirePair.gableGeo) + vCount(upperStoryGeo) + vCount(dormerGeo);
            const batchedUpper = new THREE.BatchedMesh(upperCount, Math.max(64, upperVerts), Math.max(64, upperVerts * 2), mats.gableMat);
            batchedUpper.name = 'TownBatchedUpperStories';
            batchedUpper.castShadow = true;
            batchedUpper.receiveShadow = true;
            const gGid = batchedUpper.addGeometry(canon.gableGeo);
            const gmGid = batchedUpper.addGeometry(gambrelPair.gableGeo);
            const spGid = batchedUpper.addGeometry(spirePair.gableGeo);
            const uGid = batchedUpper.addGeometry(upperStoryGeo);
            const dGid = batchedUpper.addGeometry(dormerGeo);
            const gableGidByKind = { gable: gGid, gambrel: gmGid, spireDrum: spGid };
            const addUp = (gid, x, y, z, yaw, sx, sy, sz) => {
                const iid = batchedUpper.addInstance(gid);
                dummy.position.set(x, y, z);
                dummy.rotation.set(0, yaw, 0);
                dummy.scale.set(sx, sy, sz);
                dummy.updateMatrix();
                batchedUpper.setMatrixAt(iid, dummy.matrix);
            };
            for (const gp of gablePlacements) {
                const gid = gableGidByKind[gp.gableKind] !== undefined ? gableGidByKind[gp.gableKind] : gGid;
                addUp(gid, gp.x, gp.y, gp.z, gp.yaw, gp.sx, gp.sy, gp.sz);
            }
            for (const up of upperPlacements) addUp(uGid, up.x, up.y, up.z, up.yaw, up.sx, up.sy, up.sz);
            for (const dp of dormerPlacements) addUp(dGid, dp.x, dp.y, dp.z, dp.yaw, 1, 1, 1);
            batchedUpper.computeBoundingSphere();
            grp.add(batchedUpper);
            grp._ownedDisposables.push(batchedUpper);
            if (d3d) d3d._townBatchedCount = 2;
        }

        // Batched Window Frames (Architectural Facade Detail Only)
        const wallWinList = winPlacements.filter((w0) => !w0.isDormer);
        if (wallWinList.length > 0 && useBatch) {
            const pVerts = vCount(activeWinFrameGeo);
            const batchedProps = new THREE.BatchedMesh(wallWinList.length, Math.max(64, pVerts), Math.max(64, pVerts * 2), mats.windowFrameMat);
            batchedProps.name = 'TownBatchedProps';
            batchedProps.castShadow = false;
            batchedProps.receiveShadow = true;
            const wfGid = batchedProps.addGeometry(activeWinFrameGeo);
            for (const wp of wallWinList) {
                const iid = batchedProps.addInstance(wfGid);
                dummy.position.set(wp.x, wp.y, wp.z);
                dummy.rotation.set(0, wp.yaw, 0);
                dummy.scale.set(1, 1, 1);
                dummy.updateMatrix();
                batchedProps.setMatrixAt(iid, dummy.matrix);
            }
            batchedProps.computeBoundingSphere();
            grp.add(batchedProps);
            grp._ownedDisposables.push(batchedProps);
        }

        d3d.scene.add(grp);
        d3d._townArchGroup = grp;
        d3d._townArchSig = sig;
        return true;
    }

    function buildStorefrontGeometries(createMergedBoxGeometry) {
        const oakU = [0.02, 0.25, 0.08, 0.85];
        const ironU = [0.08, 0.01, 0.36, 0.055];
        const brassU = [0.64, 0.01, 0.92, 0.055];
        const stoneCol = [0.76, 0.72, 0.66];
        const trimStone = [0.84, 0.80, 0.73];
        const archCol = [0.80, 0.76, 0.69];
        const keyCol = [0.90, 0.86, 0.78];
        const darkBack = [0.58, 0.55, 0.50];

        // Sculpted Turned Stone Pedestals (yTop=0.45 at x=+-0.76, z=0.56), Stepped Stoop & 11-Voussoir Continuous Curved Stone Arch
        const ped = (sx) => [
            { type: 'lathe', points: [[0.23, 0.0], [0.22, 0.08], [0.16, 0.14], [0.15, 0.34], [0.21, 0.40], [0.21, 0.45], [0.01, 0.45]], segments: 8, pos: [sx * 0.76, 0, 0.56], color: stoneCol }
        ];
        const voussoirs = [];
        for (let vi = -5; vi <= 5; vi++) {
            const ang = (vi / 5) * 1.18;
            const isKey = vi === 0;
            voussoirs.push({
                pos: [Math.sin(ang) * 0.78, 1.66 + Math.cos(ang) * 0.68, isKey ? 0.26 : 0.24],
                size: isKey ? [0.22, 0.30, 0.26] : [0.18, 0.22, 0.22],
                rotZ: -ang,
                color: isKey ? keyCol : ((vi & 1) ? trimStone : archCol)
            });
        }
        const jambPilasters = [
            { pos: [-0.86, 1.00, 0.19], size: [0.22, 2.00, 0.30], color: stoneCol },
            { pos: [0.86, 1.00, 0.19], size: [0.22, 2.00, 0.30], color: stoneCol },
            { pos: [-0.84, 1.94, 0.22], size: [0.30, 0.11, 0.36], color: keyCol },
            { pos: [0.84, 1.94, 0.22], size: [0.30, 0.11, 0.36], color: keyCol }
        ];
        const shopStoneGeo = createMergedBoxGeometry([
            { pos: [0, 0.03, 0.56], size: [1.46, 0.06, 0.56], color: trimStone },
            { pos: [0, 0.08, 0.32], size: [1.24, 0.07, 0.42], color: keyCol },
            ...ped(-1), ...ped(1), ...jambPilasters, ...voussoirs,
            { pos: [-0.90, 1.14, -0.35], size: [0.20, 2.28, 1.28], color: darkBack },
            { pos: [0.90, 1.14, -0.35], size: [0.20, 2.28, 1.28], color: darkBack },
            { pos: [0, 1.14, -0.52], size: [1.98, 2.28, 0.92], color: darkBack }
        ]);
        const shopStoneOccupiedGeo = createMergedBoxGeometry([
            { pos: [0, 0.03, 0.56], size: [1.46, 0.06, 0.56], color: trimStone },
            { pos: [0, 0.08, 0.32], size: [1.24, 0.07, 0.42], color: keyCol },
            { pos: [0, 0.04, -0.46], size: [1.62, 0.10, 0.88], color: stoneCol },
            ...ped(-1), ...ped(1), ...voussoirs,
            { pos: [0, 1.22, -0.95], size: [1.72, 2.44, 0.08], color: [0.48, 0.45, 0.42] }
        ]);

        // Recessed Dark-Oak Portal Reveal, Arched Spandrels, Cornice Frieze & Wrought-Iron Sconce Brackets
        const timber = [0.38, 0.25, 0.14];
        const darkOak = [0.28, 0.18, 0.10];
        const ironC = [0.20, 0.19, 0.20];
        const shopFrameGeo = createMergedBoxGeometry([
            { pos: [-0.73, 1.09, 0.15], size: [0.14, 2.18, 0.28], color: timber },
            { pos: [0.73, 1.09, 0.15], size: [0.14, 2.18, 0.28], color: timber },
            { pos: [-0.65, 1.09, 0.13], size: [0.06, 2.12, 0.14], color: darkOak },
            { pos: [0.65, 1.09, 0.13], size: [0.06, 2.12, 0.14], color: darkOak },
            { pos: [0, 2.18, 0.14], size: [1.56, 0.14, 0.26], color: timber },
            { pos: [-0.52, 2.02, 0.18], size: [0.28, 0.11, 0.18], rotZ: 0.42, color: darkOak },
            { pos: [0.52, 2.02, 0.18], size: [0.28, 0.11, 0.18], rotZ: -0.42, color: darkOak },
            { pos: [0, 2.46, 0.22], size: [1.98, 0.10, 0.28], color: darkOak },
            { pos: [0, 2.775, 0.0], size: [1.992, 0.51, 1.992], color: timber },
            { pos: [0, 2.44, -0.45], size: [1.992, 0.16, 1.08], color: [0.36, 0.24, 0.13] },
            { pos: [-0.74, 1.94, 0.46], size: [0.05, 0.06, 0.30], color: ironC },
            { pos: [0.74, 1.94, 0.46], size: [0.05, 0.06, 0.30], color: ironC },
            { pos: [-0.74, 1.82, 0.40], size: [0.04, 0.24, 0.04], rotX: -0.68, color: ironC },
            { pos: [0.74, 1.82, 0.40], size: [0.04, 0.24, 0.04], rotX: -0.68, color: ironC }
        ]);

        // Curved Bell-Cast Shingled Portico Canopy with Arched Bargeboards, Carved Corbels & Hanging Wrought-Iron Sign Bracket
        const shing = [0.96, 0.94, 0.90];
        const brace = [0.36, 0.23, 0.13];
        const shopAwningGeo = createMergedBoxGeometry([
            { pos: [0, 2.52, 0.26], size: [2.04, 0.055, 0.24], rotX: 0.42, color: shing },
            { pos: [0, 2.43, 0.46], size: [2.05, 0.055, 0.24], rotX: 0.30, color: [0.91, 0.89, 0.85] },
            { pos: [0, 2.36, 0.66], size: [2.06, 0.055, 0.24], rotX: 0.18, color: shing },
            { pos: [0, 2.32, 0.85], size: [2.08, 0.055, 0.22], rotX: 0.06, color: [0.88, 0.86, 0.82] },
            { pos: [0, 2.56, 0.18], size: [2.04, 0.08, 0.10], color: brace },
            { pos: [0, 2.28, 0.96], size: [2.08, 0.08, 0.05], color: [0.84, 0.74, 0.58] },
            { pos: [-1.01, 2.41, 0.56], size: [0.05, 0.08, 0.80], rotX: 0.24, color: brace },
            { pos: [1.01, 2.41, 0.56], size: [0.05, 0.08, 0.80], rotX: 0.24, color: brace },
            { pos: [-0.72, 2.38, 0.54], size: [0.06, 0.06, 0.74], rotX: 0.24, color: brace },
            { pos: [-0.24, 2.38, 0.54], size: [0.06, 0.06, 0.74], rotX: 0.24, color: brace },
            { pos: [0.24, 2.38, 0.54], size: [0.06, 0.06, 0.74], rotX: 0.24, color: brace },
            { pos: [0.72, 2.38, 0.54], size: [0.06, 0.06, 0.74], rotX: 0.24, color: brace },
            { pos: [-0.92, 2.04, 0.42], size: [0.09, 0.56, 0.09], rotX: -0.62, color: brace },
            { pos: [0.92, 2.04, 0.42], size: [0.09, 0.56, 0.09], rotX: -0.62, color: brace }
        ]);

        // Sculpted Recessed Coffered Oak Shop Door with Beveled Stile/Rail Moldings, Tapered Forged-Iron Straps & Brass Ring Handle
        const leafCol = [0.96, 0.94, 0.92];
        const railCol = [0.78, 0.68, 0.58];
        const bevelCol = [0.64, 0.52, 0.42];
        const strapCol = [0.50, 0.50, 0.54];
        const brassCol = [0.96, 0.80, 0.36];
        const strapAt = (sy) => [
            { pos: [-0.62, sy, 0.095], size: [0.07, 0.14, 0.06], color: strapCol, uvRect: ironU },
            { pos: [-0.47, sy, 0.090], size: [0.28, 0.095, 0.035], color: strapCol, uvRect: ironU },
            { pos: [-0.30, sy, 0.088], size: [0.16, 0.06, 0.03], color: strapCol, uvRect: ironU },
            { pos: [-0.21, sy, 0.090], size: [0.08, 0.08, 0.035], rotZ: 0.785, color: strapCol, uvRect: ironU },
            { pos: [-0.54, sy, 0.112], size: [0.03, 0.03, 0.02], color: [0.68, 0.68, 0.72], uvRect: ironU },
            { pos: [-0.39, sy, 0.110], size: [0.03, 0.03, 0.02], color: [0.68, 0.68, 0.72], uvRect: ironU }
        ];
        const shopDoorGeo = createMergedBoxGeometry([
            { pos: [0, 1.12, 0.035], size: [1.32, 2.12, 0.08], color: leafCol },
            { pos: [-0.58, 1.12, 0.07], size: [0.14, 2.12, 0.045], color: railCol, uvRect: oakU },
            { pos: [0.58, 1.12, 0.07], size: [0.14, 2.12, 0.045], color: railCol, uvRect: oakU },
            { pos: [0, 0.14, 0.075], size: [1.32, 0.16, 0.05], color: bevelCol, uvRect: oakU },
            { pos: [0, 0.94, 0.07], size: [1.04, 0.11, 0.04], color: railCol, uvRect: oakU },
            { pos: [0, 2.09, 0.07], size: [1.32, 0.14, 0.045], color: railCol, uvRect: oakU },
            { pos: [0, 0.54, 0.068], size: [0.10, 0.68, 0.036], color: bevelCol, uvRect: oakU },
            ...strapAt(1.74), ...strapAt(0.48),
            { pos: [0.46, 1.00, 0.088], size: [0.085, 0.22, 0.028], color: brassCol, uvRect: brassU },
            { type: 'torus', radius: 0.048, tube: 0.013, radialSegments: 8, tubularSegments: 16, pos: [0.46, 0.96, 0.115], color: brassCol, uvRect: brassU }
        ]);

        // Twin-Leaf Coffered Special Guild / Tavern Portal
        const specialShopDoorGeo = createMergedBoxGeometry([
            { pos: [-0.35, 1.12, 0.035], size: [0.68, 2.12, 0.08], color: [0.80, 0.60, 0.42] },
            { pos: [0.35, 1.12, 0.035], size: [0.68, 2.12, 0.08], color: [0.80, 0.60, 0.42] },
            { pos: [0, 1.12, 0.07], size: [0.10, 2.14, 0.06], color: [0.46, 0.34, 0.24] },
            { pos: [0, 2.10, 0.075], size: [1.44, 0.16, 0.07], color: [0.56, 0.42, 0.26] },
            { pos: [0, 0.15, 0.075], size: [1.40, 0.16, 0.06], color: [0.46, 0.34, 0.24] },
            { pos: [0, 0.96, 0.068], size: [1.34, 0.10, 0.04], color: [0.54, 0.40, 0.28] },
            { pos: [-0.19, 1.02, 0.092], size: [0.07, 0.16, 0.04], color: brassCol },
            { pos: [0.19, 1.02, 0.092], size: [0.07, 0.16, 0.04], color: brassCol },
            { pos: [-0.52, 1.72, 0.085], size: [0.28, 0.08, 0.04], color: [0.26, 0.26, 0.28] },
            { pos: [0.52, 1.72, 0.085], size: [0.28, 0.08, 0.04], color: [0.26, 0.26, 0.28] },
            { pos: [-0.52, 0.48, 0.085], size: [0.28, 0.08, 0.04], color: [0.26, 0.26, 0.28] },
            { pos: [0.52, 0.48, 0.085], size: [0.28, 0.08, 0.04], color: [0.26, 0.26, 0.28] }
        ]);
        return { shopStoneGeo, shopStoneOccupiedGeo, shopFrameGeo, shopAwningGeo, shopDoorGeo, specialShopDoorGeo };
    }

    function createShopDoorDetailMaps(THREE) {
        if (!THREE || !THREE.DataTexture) return null;
        const size = 256;
        const norData = new Uint8Array(size * size * 4);
        const heights = new Float32Array(size * size);
        for (let y = 0; y < size; y++) {
            const py = y * 2;
            const pyTop = 511 - py;
            for (let x = 0; x < size; x++) {
                const px = x * 2;
                let h = 0.50;
                const seam = Math.min(px % 64, 63 - (px % 64));
                if (seam <= 2) h -= 0.16 * (1 - seam / 3);
                h += Math.sin(px * 0.42 + Math.sin(py * 0.06) * 1.4) * 0.035;
                // Recessed twin lower coffers & upper coffer bevels
                const inUpper = px >= 74 && px <= 438 && pyTop >= 48 && pyTop <= 278;
                const inLowL = px >= 74 && px <= 228 && pyTop >= 322 && pyTop <= 452;
                const inLowR = px >= 284 && px <= 438 && pyTop >= 322 && pyTop <= 452;
                if (inUpper || inLowL || inLowR) h -= 0.20;
                // Raised center heraldic medallion at (256, 174)
                const dx = px - 256, dy = pyTop - 174, adx = Math.abs(dx);
                const maxW = dy <= 0 ? 84 : Math.max(0, 84 - (dy * dy) / 118);
                if (dy >= -86 && dy <= 96 && adx <= maxW) {
                    const edge = Math.min(maxW - adx, dy + 86);
                    h = edge < 11 ? 0.88 : 0.72;
                }
                heights[y * size + x] = h;
            }
        }
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const hL = heights[y * size + Math.max(0, x - 1)], hR = heights[y * size + Math.min(size - 1, x + 1)];
                const hU = heights[Math.max(0, y - 1) * size + x], hD = heights[Math.min(size - 1, y + 1) * size + x];
                const nx = (hL - hR) * 3.0, ny = (hD - hU) * 3.0, nz = 1.0;
                const len = Math.hypot(nx, ny, nz);
                const idx = (y * size + x) * 4;
                norData[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
                norData[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
                norData[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
                norData[idx + 3] = 255;
            }
        }
        const nor = new THREE.DataTexture(norData, size, size, THREE.RGBAFormat);
        nor.wrapS = nor.wrapT = THREE.RepeatWrapping;
        nor.magFilter = THREE.LinearFilter;
        nor.minFilter = THREE.LinearMipmapLinearFilter;
        nor.generateMipmaps = true;
        nor._sharedTexture = true;
        nor.needsUpdate = true;
        return { nor };
    }

    function createShopDoorCanvasTexture(THREE, shopNum, heraldicColor) {
        if (typeof document === 'undefined' || typeof document.createElement !== 'function' || typeof THREE.CanvasTexture !== 'function') {
            return null;
        }
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 512;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        // 1. Rich Quarter-Sawn Dark Oak Wood Grain Base + Plank Tongue-and-Groove Joints
        const bgGrad = ctx.createLinearGradient(0, 0, 0, 512);
        bgGrad.addColorStop(0, '#5a3c24');
        bgGrad.addColorStop(0.55, '#4b311d');
        bgGrad.addColorStop(1, '#342012');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, 512, 512);

        const plankW = 64;
        for (let i = 0; i < 8; i++) {
            const x0 = i * plankW;
            const toneShift = ((i * 37 + shopNum * 13) % 11) - 5;
            ctx.fillStyle = `rgba(${toneShift > 0 ? '255,215,170' : '20,10,5'}, ${Math.abs(toneShift) * 0.012})`;
            ctx.fillRect(x0, 0, plankW, 512);
            // Fine wood grain fibers
            ctx.strokeStyle = 'rgba(24, 13, 6, 0.24)';
            ctx.lineWidth = 1;
            for (let g = 4; g < plankW - 4; g += 5) {
                ctx.beginPath();
                ctx.moveTo(x0 + g, 0);
                ctx.bezierCurveTo(x0 + g + ((i + g) % 3) - 1, 170, x0 + g - ((i + g) % 3) + 1, 340, x0 + g, 512);
                ctx.stroke();
            }
            // Plank joint shadow + highlight chamfer
            ctx.fillStyle = 'rgba(12, 7, 3, 0.68)';
            ctx.fillRect(x0, 0, 2, 512);
            ctx.fillStyle = 'rgba(210, 165, 115, 0.10)';
            ctx.fillRect(x0 + 2, 0, 1.5, 512);
        }

        // 2. Sculpted Recessed Oak Coffers (upper grand panel + twin lower panels)
        const drawPanel = (rx, ry, rw, rh) => {
            ctx.fillStyle = 'rgba(14, 8, 4, 0.46)';
            ctx.fillRect(rx, ry, rw, rh);
            ctx.strokeStyle = 'rgba(10, 5, 2, 0.85)';
            ctx.lineWidth = 4;
            ctx.strokeRect(rx, ry, rw, rh);
            ctx.strokeStyle = 'rgba(195, 148, 96, 0.30)';
            ctx.lineWidth = 2;
            ctx.strokeRect(rx + 4, ry + 4, rw - 8, rh - 8);
            const pGrad = ctx.createLinearGradient(0, ry, 0, ry + rh);
            pGrad.addColorStop(0, '#3a2414');
            pGrad.addColorStop(1, '#4c321d');
            ctx.fillStyle = pGrad;
            ctx.fillRect(rx + 7, ry + 7, rw - 14, rh - 14);
        };
        drawPanel(74, 48, 364, 230);
        drawPanel(74, 322, 154, 130);
        drawPanel(284, 322, 154, 130);

        // 3. Bottom-Strip Forged Iron & Antique Brass Swatches (covered on door face by bottom plinth rail, sampled cleanly by 3D iron/brass parts!)
        ctx.fillStyle = '#27292e';
        ctx.fillRect(40, 482, 160, 30);
        for (let k = 44; k < 196; k += 8) {
            ctx.fillStyle = ((k + shopNum) % 16 === 0) ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.22)';
            ctx.fillRect(k, 484, 4, 26);
        }
        const brassSw = ctx.createLinearGradient(320, 482, 480, 512);
        brassSw.addColorStop(0, '#f0ce74');
        brassSw.addColorStop(0.5, '#c99834');
        brassSw.addColorStop(1, '#966b1c');
        ctx.fillStyle = brassSw;
        ctx.fillRect(320, 482, 160, 30);

        // 4. Ornate Burnished-Brass & Enamel Heraldic Medallion with Crisp Engraved Serif Numeral
        const cx = 256, cy = 172;
        const traceShield = (inset) => {
            const w = 82 - inset;
            const topY = cy - (86 - inset);
            const midY = cy + 6;
            const botY = cy + (94 - inset);
            ctx.beginPath();
            ctx.moveTo(cx - w + 10, topY);
            ctx.quadraticCurveTo(cx, topY - 12, cx + w - 10, topY);
            ctx.lineTo(cx + w, topY + 10);
            ctx.lineTo(cx + w, midY);
            ctx.quadraticCurveTo(cx + w * 0.72, botY - 22, cx, botY);
            ctx.quadraticCurveTo(cx - w * 0.72, botY - 22, cx - w, midY);
            ctx.lineTo(cx - w, topY + 10);
            ctx.closePath();
        };
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
        ctx.shadowBlur = 16;
        ctx.shadowOffsetY = 6;
        traceShield(-4);
        const rimGrad = ctx.createLinearGradient(cx - 86, cy - 90, cx + 86, cy + 96);
        rimGrad.addColorStop(0, '#ffe38e');
        rimGrad.addColorStop(0.45, '#d4a33d');
        rimGrad.addColorStop(1, '#7a5415');
        ctx.fillStyle = rimGrad;
        ctx.fill();
        ctx.restore();

        const hr = Math.round((heraldicColor ? heraldicColor[0] : 0.7) * 145 + 28);
        const hg = Math.round((heraldicColor ? heraldicColor[1] : 0.5) * 145 + 22);
        const hb = Math.round((heraldicColor ? heraldicColor[2] : 0.3) * 145 + 18);
        traceShield(10);
        const enGrad = ctx.createRadialGradient(cx, cy - 20, 8, cx, cy, 92);
        enGrad.addColorStop(0, `rgb(${Math.min(255, hr + 48)}, ${Math.min(255, hg + 42)}, ${Math.min(255, hb + 36)})`);
        enGrad.addColorStop(0.75, `rgb(${hr}, ${hg}, ${hb})`);
        enGrad.addColorStop(1, `rgb(${Math.max(10, hr - 45)}, ${Math.max(8, hg - 40)}, ${Math.max(8, hb - 35)})`);
        ctx.fillStyle = enGrad;
        ctx.fill();
        traceShield(13);
        ctx.strokeStyle = 'rgba(255, 224, 130, 0.55)';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Crisp Engraved Serif Numeral (replaces blocky 5x7 pixels)
        const numGrad = ctx.createLinearGradient(0, cy - 52, 0, cy + 48);
        numGrad.addColorStop(0, '#fff4bf');
        numGrad.addColorStop(0.48, '#ffd45a');
        numGrad.addColorStop(1, '#b87f1e');
        ctx.font = '700 104px "Cinzel", "Georgia", serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.strokeStyle = 'rgba(16, 9, 4, 0.92)';
        ctx.lineWidth = 8;
        ctx.strokeText(String(shopNum), cx, cy + 4);
        ctx.fillStyle = numGrad;
        ctx.fillText(String(shopNum), cx, cy + 4);

        const tex = new THREE.CanvasTexture(canvas);
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        if (typeof THREE.SRGBColorSpace !== 'undefined') tex.colorSpace = THREE.SRGBColorSpace;
        else if (typeof THREE.sRGBEncoding !== 'undefined') tex.encoding = THREE.sRGBEncoding;
        tex.needsUpdate = true;
        return tex;
    }

    const FACADE_PALETTE_HEX = Object.freeze([0xf6f1e6, 0xeadfce, 0xded5c6, 0xd8d3cc]);

    function getTileFacadeStyle(d3d, x, y) {
        const cache = d3d && d3d._townClusterCache;
        if (!cache || !cache.facadeGrid || x < 0 || y < 0 || x >= cache.w || y >= cache.h) return null;
        const val = cache.facadeGrid[y * cache.w + x];
        if (val === 255) return null;
        const paletteIdx = val & 3;
        return {
            paletteIdx,
            tintHex: FACADE_PALETTE_HEX[paletteIdx] || 0xffffff,
            halfTimbered: Boolean(val & 4),
            isStore: Boolean(val & 8)
        };
    }

    const Dungeon3DTown = {
        computeTownClusters,
        prepareTownFacadeCache,
        buildTownArchitecture,
        disposeTownArchitecture,
        syncTownSharedMaterials,
        getTileFacadeStyle,
        buildStorefrontGeometries,
        createShopDoorCanvasTexture,
        createShopDoorDetailMaps,
        createUpperStoryGeometry,
        createDormerGeometry,
        createMullionedWindowFrameGeometry,
        createShojiWindowFrameGeometry,
        createStoneToroGeometry,
        createLamppostGeometry,
        createEasternAndonBracketGeometry,
        createLanternGlobeGeometry
    };

    if (typeof root.DungeonRenderer === 'function') {
        root.DungeonRenderer.prototype.buildTownArchitecture = function (map, w, h, depth, realm, px, py, maxTileDist) {
            return buildTownArchitecture(this, map, w, h, depth, realm, px, py, maxTileDist);
        };
        root.DungeonRenderer.prototype.disposeTownArchitecture = function () {
            return disposeTownArchitecture(this);
        };
    } else if (typeof root.Dungeon3D === 'function') {
        root.Dungeon3D.prototype.buildTownArchitecture = function (map, w, h, depth, realm, px, py, maxTileDist) {
            return buildTownArchitecture(this, map, w, h, depth, realm, px, py, maxTileDist);
        };
        root.Dungeon3D.prototype.disposeTownArchitecture = function () {
            return disposeTownArchitecture(this);
        };
    }

    root.Dungeon3DTown = Dungeon3DTown;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = Dungeon3DTown;
    }
})(typeof window !== 'undefined' ? window : globalThis);
