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

    function safeUnitNormal(nx, ny, nz) {
        const len = Math.hypot(nx, ny, nz);
        return len > 1e-6 ? [nx / len, ny / len, nz / len] : [0, 1, 0];
    }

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
        const gxW = spanW * 0.5 + 0.02;
        const gxD = spanD * 0.5 + 0.02;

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
            const [nx, ny, nz] = safeUnitNormal(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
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
        const gableBot = -0.15;
        const darkSoffit = [roofRGB[0] * 0.36, roofRGB[1] * 0.33, roofRGB[2] * 0.30];
        const fasciaCol = [roofRGB[0] * 0.34, roofRGB[1] * 0.31, roofRGB[2] * 0.28];
        const ridgeCapCol = [Math.min(1, roofRGB[0] * 0.58), Math.min(1, roofRGB[1] * 0.58), Math.min(1, roofRGB[2] * 0.62)];

        const pushWatertightFasciaAndSoffit = (uMaxVal, vExtVal, topY = 0) => {
            // Vertical fascia skirt around all 4 eaves (closes roof overhang volume cleanly up to eaveLift)
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, fasciaBot, hd], [hw, fasciaBot, hd], [hw, topY, hd], [-hw, topY, hd], fasciaCol, [0, 0], [uMaxVal, 0], [uMaxVal, 0.28], [0, 0.28]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, fasciaBot, -hd], [-hw, fasciaBot, -hd], [-hw, topY, -hd], [hw, topY, -hd], fasciaCol, [0, 0], [uMaxVal, 0], [uMaxVal, 0.28], [0, 0.28]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, fasciaBot, -hd], [-hw, fasciaBot, hd], [-hw, topY, hd], [-hw, topY, -hd], fasciaCol, [0, 0], [vExtVal, 0], [vExtVal, 0.28], [0, 0.28]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, fasciaBot, hd], [hw, fasciaBot, -hd], [hw, topY, -hd], [hw, topY, hd], fasciaCol, [0, 0], [vExtVal, 0], [vExtVal, 0.28], [0, 0.28]);
            // Closed bottom soffit plate with explicit (0, -1, 0) downward normals
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, fasciaBot, hd], [-hw, fasciaBot, -hd], [hw, fasciaBot, -hd], [hw, fasciaBot, hd], darkSoffit, [0, 0], [0, vExtVal], [uMaxVal, vExtVal], [uMaxVal, 0]);
        };

        const timberCol = [0.24, 0.17, 0.12];
        const pushTimberBarGable = (a, b, halfT, axis, dirSign) => {
            const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
            const len = Math.hypot(dx, dy, dz) || 1;
            const out = 0.055 * dirSign;
            if (axis === 'X') {
                const py = dz / len * halfT, pz = -dy / len * halfT;
                const nx = a[0] + out;
                const p0 = [nx, a[1] - py, a[2] - pz], p1 = [nx, b[1] - py, b[2] - pz], p2 = [nx, b[1] + py, b[2] + pz], p3 = [nx, a[1] + py, a[2] + pz];
                if (dirSign < 0) pushQuad(roofPos, roofNorm, roofCol, roofUv, p0, p3, p2, p1, timberCol, [0, 0], [0, 0.25], [1, 0.25], [1, 0]);
                else pushQuad(roofPos, roofNorm, roofCol, roofUv, p0, p1, p2, p3, timberCol, [0, 0], [1, 0], [1, 0.25], [0, 0.25]);
            } else {
                const px = -dy / len * halfT, py = dx / len * halfT;
                const nz = a[2] + out;
                const p0 = [a[0] - px, a[1] - py, nz], p1 = [b[0] - px, b[1] - py, nz], p2 = [b[0] + px, b[1] + py, nz], p3 = [a[0] + px, a[1] + py, nz];
                if (dirSign < 0) pushQuad(roofPos, roofNorm, roofCol, roofUv, p0, p3, p2, p1, timberCol, [0, 0], [0, 0.25], [1, 0.25], [1, 0]);
                else pushQuad(roofPos, roofNorm, roofCol, roofUv, p0, p1, p2, p3, timberCol, [0, 0], [1, 0], [1, 0.25], [0, 0.25]);
            }
        };

        if (ridgeAlongX) {
            const uMax = (hw * 2) * uScale;
            const vMax = Math.hypot(hd, ridgeH) * vScale;
            const t = 0.22;
            const soriK = isEastern ? [0.0, 0.28, 0.58, 0.84, 1.0] : [0.0, 0.34, 0.68, 1.0];
            const eaveLift = isEastern ? 0.12 : 0.0;
            const profileY = (k) => isEastern
                ? (Math.pow(1 - k, 1.45) * ridgeH + eaveLift * Math.pow(k, 2.2))
                : Math.pow(1 - k, 1.05) * ridgeH;
            for (let si = 0; si < soriK.length - 1; si++) {
                const k0 = soriK[si], k1 = soriK[si + 1];
                const y0 = profileY(k0);
                const y1 = profileY(k1);
                const z0 = hd * k0, z1 = hd * k1;
                const v0 = vMax * k0, v1 = vMax * k1;
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, y1, z1], [hw, y1, z1], [hw, y0, z0], [-hw, y0, z0], roofRGB, [0, v1], [uMax, v1], [uMax, v0], [0, v0]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, y1, -z1], [-hw, y1, -z1], [-hw, y0, -z0], [hw, y0, -z0], roofRGB, [0, v1], [uMax, v1], [uMax, v0], [0, v0]);
                // Watertight per-segment sloped underside & rake bargeboard fascia (zero sky-slivers)
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, y1 - t, z1], [-hw, y0 - t, z0], [hw, y0 - t, z0], [hw, y1 - t, z1], darkSoffit, [0, v1], [0, v0], [uMax, v0], [uMax, v1]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, y1 - t, -z1], [hw, y0 - t, -z0], [-hw, y0 - t, -z0], [-hw, y1 - t, -z1], darkSoffit, [0, v1], [0, v0], [uMax, v0], [uMax, v1]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, y1, z1], [hw, y1 - t, z1], [hw, y0 - t, z0], [hw, y0, z0], fasciaCol, [v1, 0.15], [v1, 0], [v0, 0], [v0, 0.15]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, y0, -z0], [hw, y0 - t, -z0], [hw, y1 - t, -z1], [hw, y1, -z1], fasciaCol, [v0, 0.15], [v0, 0], [v1, 0], [v1, 0.15]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, y0, z0], [-hw, y0 - t, z0], [-hw, y1 - t, z1], [-hw, y1, z1], fasciaCol, [v0, 0.15], [v0, 0], [v1, 0], [v1, 0.15]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, y1, -z1], [-hw, y1 - t, -z1], [-hw, y0 - t, -z0], [-hw, y0, -z0], fasciaCol, [v1, 0.15], [v1, 0], [v0, 0], [v0, 0.15]);
            }
            pushWatertightFasciaAndSoffit(uMax, (hd * 2) * uScale, eaveLift);
            if (isEastern) {
                const capW = 0.10, capBot = ridgeH - 0.04, capH = ridgeH + 0.11, cExt = hw;
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-cExt, capBot, capW], [cExt, capBot, capW], [cExt, capH, capW * 0.65], [-cExt, capH, capW * 0.65], ridgeCapCol, [0, 0], [uMax, 0], [uMax, 0.25], [0, 0.25]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [cExt, capBot, -capW], [-cExt, capBot, -capW], [-cExt, capH, -capW * 0.65], [cExt, capH, -capW * 0.65], ridgeCapCol, [0, 0], [uMax, 0], [uMax, 0.25], [0, 0.25]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-cExt, capH, capW * 0.65], [cExt, capH, capW * 0.65], [cExt, capH, -capW * 0.65], [-cExt, capH, -capW * 0.65], ridgeCapCol, [0, 0], [uMax, 0], [uMax, 0.2], [0, 0.2]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-cExt - 0.16, capH + 0.16, -capW], [-cExt - 0.16, capH + 0.16, capW], [-cExt, capH, capW * 0.65], [-cExt, capH, -capW * 0.65], ridgeCapCol, [0, 0], [0.2, 0], [0.2, 0.2], [0, 0.2]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [cExt + 0.16, capH + 0.16, capW], [cExt + 0.16, capH + 0.16, -capW], [cExt, capH, -capW * 0.65], [cExt, capH, capW * 0.65], ridgeCapCol, [0, 0], [0.2, 0], [0.2, 0.2], [0, 0.2]);
            }
            // Outward-facing Gable end-walls at -X and +X (strictly 2 triangles / 6 verts for test contract) + sculpted timber truss framework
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
            const t = 0.22;
            const soriK = isEastern ? [0.0, 0.28, 0.58, 0.84, 1.0] : [0.0, 0.34, 0.68, 1.0];
            const eaveLift = isEastern ? 0.12 : 0.0;
            const profileY = (k) => isEastern
                ? (Math.pow(1 - k, 1.45) * ridgeH + eaveLift * Math.pow(k, 2.2))
                : Math.pow(1 - k, 1.05) * ridgeH;
            for (let si = 0; si < soriK.length - 1; si++) {
                const k0 = soriK[si], k1 = soriK[si + 1];
                const y0 = profileY(k0);
                const y1 = profileY(k1);
                const x0 = hw * k0, x1 = hw * k1;
                const v0 = vMax * k0, v1 = vMax * k1;
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-x1, y1, hd], [-x0, y0, hd], [-x0, y0, -hd], [-x1, y1, -hd], roofRGB, [0, v1], [0, v0], [uMax, v0], [uMax, v1]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [x1, y1, -hd], [x0, y0, -hd], [x0, y0, hd], [x1, y1, hd], roofRGB, [0, v1], [0, v0], [uMax, v0], [uMax, v1]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-x1, y1 - t, -hd], [-x0, y0 - t, -hd], [-x0, y0 - t, hd], [-x1, y1 - t, hd], darkSoffit, [0, v1], [0, v0], [uMax, v0], [uMax, v1]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [x1, y1 - t, hd], [x0, y0 - t, hd], [x0, y0 - t, -hd], [x1, y1 - t, -hd], darkSoffit, [0, v1], [0, v0], [uMax, v0], [uMax, v1]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-x1, y1 - t, hd], [-x0, y0 - t, hd], [-x0, y0, hd], [-x1, y1, hd], fasciaCol, [v1, 0], [v0, 0], [v0, 0.15], [v1, 0.15]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [x0, y0 - t, hd], [x1, y1 - t, hd], [x1, y1, hd], [x0, y0, hd], fasciaCol, [v0, 0], [v1, 0], [v1, 0.15], [v0, 0.15]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [-x1, y1, -hd], [-x0, y0, -hd], [-x0, y0 - t, -hd], [-x1, y1 - t, -hd], fasciaCol, [v1, 0.15], [v0, 0.15], [v0, 0], [v1, 0]);
                pushQuad(roofPos, roofNorm, roofCol, roofUv, [x0, y0, -hd], [x1, y1, -hd], [x1, y1 - t, -hd], [x0, y0 - t, -hd], fasciaCol, [v0, 0.15], [v1, 0.15], [v1, 0], [v0, 0]);
            }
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
            const [nx, ny, nz] = safeUnitNormal(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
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
            const [nx, ny, nz] = safeUnitNormal(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
            for (const [p, uv] of [[a, ua], [b, ub], [c, uc]]) {
                pA.push(p[0], p[1], p[2]); nA.push(nx, ny, nz); cA.push(rgb[0], rgb[1], rgb[2]); uA.push(uv[0], uv[1]);
            }
        };
        const pushQuad = (pA, nA, cA, uA, p0, p1, p2, p3, rgb, u0, u1, u2, u3) => {
            pushTri(pA, nA, cA, uA, p0, p1, p2, rgb, u0, u1, u2);
            pushTri(pA, nA, cA, uA, p0, p2, p3, rgb, u0, u2, u3);
        };
        const uM = hw * 0.9, vL = 0.7, vU = 1.4, t = 0.20;
        const fasciaCol = [roofRGB[0] * 0.44, roofRGB[1] * 0.40, roofRGB[2] * 0.36];
        const darkSoffit = [roofRGB[0] * 0.35, roofRGB[1] * 0.32, roofRGB[2] * 0.29];
        const ridgeCapCol = [Math.min(1, roofRGB[0] * 0.58), Math.min(1, roofRGB[1] * 0.58), Math.min(1, roofRGB[2] * 0.62)];
        // Steep lower gambrel slopes, gentler upper slopes, sloped underside soffits & rake bargeboards (watertight)
        const segs = [[hd, 0, kZ, kY, 0, vL], [kZ, kY, 0, ridgeH, vL, vU]];
        for (const [z0, y0, z1, y1, va, vb] of segs) {
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, y0, z0], [hw, y0, z0], [hw, y1, z1], [-hw, y1, z1], roofRGB, [0, vb], [uM, vb], [uM, va], [0, va]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, y0, -z0], [-hw, y0, -z0], [-hw, y1, -z1], [hw, y1, -z1], roofRGB, [0, vb], [uM, vb], [uM, va], [0, va]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, y0 - t, z0], [-hw, y1 - t, z1], [hw, y1 - t, z1], [hw, y0 - t, z0], darkSoffit, [0, vb], [0, va], [uM, va], [uM, vb]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, y0 - t, -z0], [hw, y1 - t, -z1], [-hw, y1 - t, -z1], [-hw, y0 - t, -z0], darkSoffit, [0, vb], [0, va], [uM, va], [uM, vb]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, y0, z0], [hw, y0 - t, z0], [hw, y1 - t, z1], [hw, y1, z1], fasciaCol, [vb, 0.15], [vb, 0], [va, 0], [va, 0.15]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, y1, -z1], [hw, y1 - t, -z1], [hw, y0 - t, -z0], [hw, y0, -z0], fasciaCol, [va, 0.15], [va, 0], [vb, 0], [vb, 0.15]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, y1, z1], [-hw, y1 - t, z1], [-hw, y0 - t, z0], [-hw, y0, z0], fasciaCol, [va, 0.15], [va, 0], [vb, 0], [vb, 0.15]);
            pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, y0, -z0], [-hw, y0 - t, -z0], [-hw, y1 - t, -z1], [-hw, y1, -z1], fasciaCol, [vb, 0.15], [vb, 0], [va, 0], [va, 0.15]);
        }
        const fb = -0.15;
        pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, fb, hd], [hw, fb, hd], [hw, 0, hd], [-hw, 0, hd], fasciaCol, [0, 0], [uM, 0], [uM, 0.15], [0, 0.15]);
        pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, fb, -hd], [-hw, fb, -hd], [-hw, 0, -hd], [hw, 0, -hd], fasciaCol, [0, 0], [uM, 0], [uM, 0.15], [0, 0.15]);
        pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, fb, -hd], [-hw, fb, hd], [-hw, 0, hd], [-hw, 0, -hd], fasciaCol, [0, 0], [uM, 0], [uM, 0.15], [0, 0.15]);
        pushQuad(roofPos, roofNorm, roofCol, roofUv, [hw, fb, hd], [hw, fb, -hd], [hw, 0, -hd], [hw, 0, hd], fasciaCol, [0, 0], [uM, 0], [uM, 0.15], [0, 0.15]);
        pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, fb, hd], [-hw, fb, -hd], [hw, fb, -hd], [hw, fb, hd], darkSoffit, [0, 0], [0, 1], [1, 1], [1, 0]);
        pushQuad(roofPos, roofNorm, roofCol, roofUv, [-hw, ridgeH + 0.06, 0.05], [hw, ridgeH + 0.06, 0.05], [hw, ridgeH + 0.06, -0.05], [-hw, ridgeH + 0.06, -0.05], ridgeCapCol, [0, 0], [uM, 0], [uM, 0.2], [0, 0.2]);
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
                    const [nx, ny, nz] = safeUnitNormal(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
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

    function loadArchPolyHavenSet(d3d, THREE, setId, onReady) {
        if (!d3d || !THREE || !setId || typeof THREE.TextureLoader !== 'function') return null;
        const v2p = (typeof root !== 'undefined' && root.Dungeon3DV2Pipeline) || null;
        if (!v2p || typeof v2p.loadTexture !== 'function') return null;
        if (!d3d._townPhTexCache) d3d._townPhTexCache = {};
        const existing = d3d._townPhTexCache[setId];
        if (existing) {
            if (existing.loaded && onReady) onReady(existing);
            return existing;
        }
        const compat = (typeof root !== 'undefined' && root.Dungeon3DCompat) || null;
        const isV2 = Boolean(compat && typeof compat.isV2 === 'function' && compat.isV2(THREE));
        if (!isV2) return null;
        const base = `/assets/polyhaven/textures/${setId}`;
        const mgr = (typeof d3d._getAssetLoadingManager === 'function') ? d3d._getAssetLoadingManager() : undefined;
        const texLoader = new THREE.TextureLoader(mgr);
        const entry = { id: setId, loaded: false, loading: true, diff: null, nor: null, arm: null };
        d3d._townPhTexCache[setId] = entry;
        const prep = (t, isNor) => {
            if (!t) return null;
            if (THREE.RepeatWrapping !== undefined) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
            if (THREE.LinearMipmapLinearFilter !== undefined) t.minFilter = THREE.LinearMipmapLinearFilter;
            if (d3d.renderer && d3d.renderer.capabilities && typeof d3d.renderer.capabilities.getMaxAnisotropy === 'function') {
                const budgetAniso = (d3d.renderBudget && d3d.renderBudget.anisotropy) || 8;
                const aniso = isNor ? Math.min(4, budgetAniso) : budgetAniso;
                t.anisotropy = Math.min(aniso, Math.max(1, d3d.renderer.capabilities.getMaxAnisotropy()));
            }
            t._sharedTexture = true;
            if (isV2 && d3d.renderer && typeof d3d.renderer.initTexture === 'function') {
                try { d3d.renderer.initTexture(t); } catch (_) {}
            }
            return t;
        };
        const pDiff = v2p.loadTexture(d3d, texLoader, `${base}/diff.jpg`, (t) => prep(t, false), true);
        const pNor = v2p.loadTexture(d3d, texLoader, `${base}/nor_gl.jpg`, (t) => prep(t, true), false);
        const pArm = v2p.loadTexture(d3d, texLoader, `${base}/arm.jpg`, (t) => prep(t, true), false);
        Promise.all([pDiff, pNor, pArm]).then(([diff, nor, arm]) => {
            if (!diff) { entry.loading = false; return; }
            entry.diff = diff;
            entry.nor = nor;
            entry.arm = arm || d3d._neutralRoughnessTex || null;
            entry.loaded = true;
            entry.loading = false;
            if (onReady) onReady(entry);
        }).catch(() => { entry.loading = false; });
        return entry;
    }

    const TOWN_KIT_SPECS = {
        angband: {
            atlasId: 'town_angband_atlas',
            models: {
                facade: '/assets/models/kits/town/angband/angband_facade_bay.glb',
                buttress: '/assets/models/kits/town/angband/angband_corner_buttress.glb',
                shop: '/assets/models/kits/town/angband/angband_shop_portico.glb',
                gatehouse: '/assets/models/kits/town/angband/angband_descent_gatehouse.glb',
                chimney: '/assets/models/kits/town/shared/chimney_stack.glb',
                dormer: '/assets/models/kits/town/shared/dormer_gable.glb',
                eaveRafter: '/assets/models/kits/town/shared/eave_rafter_strip.glb'
            }
        },
        frontier: {
            atlasId: 'town_frontier_atlas',
            models: {
                facade: '/assets/models/kits/town/frontier/frontier_cabin_bay.glb',
                shop: '/assets/models/kits/town/frontier/frontier_shop_porch.glb',
                logCorner: '/assets/models/kits/town/frontier/frontier_log_corner.glb',
                chimney: '/assets/models/kits/town/shared/chimney_stack.glb',
                dormer: '/assets/models/kits/town/shared/dormer_gable.glb',
                eaveRafter: '/assets/models/kits/town/shared/eave_rafter_strip.glb'
            }
        }
    };

    function extractMergedKitGeo(THREE, sceneRoot, includeColor) {
        if (!THREE || !sceneRoot || typeof sceneRoot.traverse !== 'function') return null;
        if (typeof sceneRoot.updateMatrixWorld === 'function') sceneRoot.updateMatrixWorld(true);
        const parts = [];
        let totalVerts = 0;
        sceneRoot.traverse((node) => {
            if (!node || !node.isMesh || !node.geometry || !node.geometry.attributes || !node.geometry.attributes.position) return;
            const g = (node.geometry.index && typeof node.geometry.toNonIndexed === 'function')
                ? node.geometry.toNonIndexed()
                : node.geometry;
            const cnt = g.attributes.position.count || 0;
            if (cnt > 0) {
                parts.push({ geo: g, temp: g !== node.geometry, matrix: node.matrixWorld });
                totalVerts += cnt;
            }
        });
        if (!parts.length || totalVerts <= 0) return null;

        const posArr = new Float32Array(totalVerts * 3);
        const normArr = new Float32Array(totalVerts * 3);
        const uvArr = new Float32Array(totalVerts * 2);
        const colArr = includeColor ? new Float32Array(totalVerts * 3) : null;
        const tmpV = new THREE.Vector3();
        const tmpN = new THREE.Vector3();
        const nMat = typeof THREE.Matrix3 === 'function' ? new THREE.Matrix3() : null;

        let vOff = 0;
        for (const p of parts) {
            const g = p.geo;
            const pos = g.attributes.position;
            const norm = g.attributes.normal;
            const uv = g.attributes.uv;
            const col = g.attributes.color;
            const vc = pos.count;
            if (nMat && p.matrix && typeof nMat.getNormalMatrix === 'function') nMat.getNormalMatrix(p.matrix);

            for (let i = 0; i < vc; i++) {
                const vx = typeof pos.getX === 'function' ? pos.getX(i) : pos.array[i * 3];
                const vy = typeof pos.getY === 'function' ? pos.getY(i) : pos.array[i * 3 + 1];
                const vz = typeof pos.getZ === 'function' ? pos.getZ(i) : pos.array[i * 3 + 2];
                tmpV.set(vx, vy, vz);
                if (p.matrix && typeof tmpV.applyMatrix4 === 'function') tmpV.applyMatrix4(p.matrix);
                const d3 = (vOff + i) * 3;
                posArr[d3] = tmpV.x;
                posArr[d3 + 1] = tmpV.y;
                posArr[d3 + 2] = tmpV.z;

                if (norm) {
                    const nx = typeof norm.getX === 'function' ? norm.getX(i) : norm.array[i * 3];
                    const ny = typeof norm.getY === 'function' ? norm.getY(i) : norm.array[i * 3 + 1];
                    const nz = typeof norm.getZ === 'function' ? norm.getZ(i) : norm.array[i * 3 + 2];
                    tmpN.set(nx, ny, nz);
                    if (nMat && typeof tmpN.applyMatrix3 === 'function') tmpN.applyMatrix3(nMat);
                    if (typeof tmpN.normalize === 'function') tmpN.normalize();
                    normArr[d3] = tmpN.x;
                    normArr[d3 + 1] = tmpN.y;
                    normArr[d3 + 2] = tmpN.z;
                } else {
                    normArr[d3 + 1] = 1.0;
                }

                const d2 = (vOff + i) * 2;
                if (uv) {
                    let uVal = typeof uv.getX === 'function' ? uv.getX(i) : uv.array[i * 2];
                    let vVal = typeof uv.getY === 'function' ? uv.getY(i) : uv.array[i * 2 + 1];
                    if (includeColor) {
                        uVal = uVal < 0.5 ? Math.min(0.4975, Math.max(0.0025, uVal)) : Math.min(0.9975, Math.max(0.5025, uVal));
                        vVal = vVal < 0.5 ? Math.min(0.4975, Math.max(0.0025, vVal)) : Math.min(0.9975, Math.max(0.5025, vVal));
                    }
                    uvArr[d2] = uVal;
                    uvArr[d2 + 1] = vVal;
                }

                if (colArr) {
                    if (col) {
                        colArr[d3] = typeof col.getX === 'function' ? col.getX(i) : col.array[i * 3];
                        colArr[d3 + 1] = typeof col.getY === 'function' ? col.getY(i) : col.array[i * 3 + 1];
                        colArr[d3 + 2] = typeof col.getZ === 'function' ? col.getZ(i) : col.array[i * 3 + 2];
                    } else {
                        colArr[d3] = 1.0;
                        colArr[d3 + 1] = 1.0;
                        colArr[d3 + 2] = 1.0;
                    }
                }
            }
            vOff += vc;
            if (p.temp && typeof g.dispose === 'function') g.dispose();
        }

        // Dispose original GLTF mesh resources immediately
        sceneRoot.traverse((node) => {
            if (node && node.isMesh && node.geometry && typeof node.geometry.dispose === 'function') {
                try { node.geometry.dispose(); } catch (_) {}
            }
            const mList = node && node.material ? (Array.isArray(node.material) ? node.material : [node.material]) : [];
            for (const m of mList) {
                if (!m) continue;
                for (const tk of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
                    if (m[tk] && typeof m[tk].dispose === 'function') {
                        try { m[tk].dispose(); } catch (_) {}
                    }
                }
                if (typeof m.dispose === 'function') {
                    try { m.dispose(); } catch (_) {}
                }
            }
        });

        const out = new THREE.BufferGeometry();
        out.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
        out.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
        if (colArr) out.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
        out.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
        if (typeof out.computeBoundingBox === 'function') out.computeBoundingBox();
        if (typeof out.computeBoundingSphere === 'function') out.computeBoundingSphere();
        return out;
    }

    function disposeTownKitState(d3d) {
        if (!d3d || !d3d._townKitState) return;
        const st = d3d._townKitState;
        if (st.geos) {
            for (const g of Object.values(st.geos)) {
                if (g && typeof g.dispose === 'function') {
                    try { g.dispose(); } catch (_) {}
                }
            }
        }
        if (st.mat && typeof st.mat.dispose === 'function') {
            try { st.mat.dispose(); } catch (_) {}
        }
        if (d3d._townAccentCache instanceof Map) {
            for (const ent of d3d._townAccentCache.values()) {
                if (!ent || !Array.isArray(ent.disposables)) continue;
                for (const item of ent.disposables) {
                    if (item && typeof item.dispose === 'function') {
                        try { item.dispose(); } catch (_) {}
                    }
                }
            }
            d3d._townAccentCache.clear();
        }
        d3d._townAccentPromises = null;
        d3d._townKitState = null;
        d3d._townKitActive = null;
    }

    function syncTownAccentGlbs(d3d, THREE, grp, placements) {
        if (!d3d || !THREE || !grp || !Array.isArray(placements) || placements.length === 0) return;
        const loader = (typeof d3d._getGltfLoader === 'function') ? d3d._getGltfLoader() : null;
        if (!loader || typeof loader.load !== 'function') return;
        if (!d3d._townAccentCache) d3d._townAccentCache = new Map();
        if (!d3d._townAccentPromises) d3d._townAccentPromises = new Map();
        const toUrl = (u) => (typeof window !== 'undefined' && typeof window.__assetUrl === 'function') ? window.__assetUrl(u) : u;

        const attachForUrl = (url, entry) => {
            if (!entry || !entry.sceneRoot || !d3d._townArchGroup || d3d._townArchGroup !== grp) return;
            const list = placements.filter((p) => p.url === url);
            for (const p of list) {
                const clone = entry.sceneRoot.clone(true);
                clone.position.set(p.x, p.y || 0, p.z);
                clone.rotation.set(0, p.yaw || 0, 0);
                const s = p.scale || 1.0;
                clone.scale.set(s, s, s);
                grp.add(clone);
            }
            if (d3d.renderGovernor && typeof d3d.renderGovernor.wake === 'function') {
                d3d.renderGovernor.wake(180);
            }
        };

        const uniqueUrls = Array.from(new Set(placements.map((p) => p.url)));
        for (const url of uniqueUrls) {
            const cached = d3d._townAccentCache.get(url);
            if (cached) {
                attachForUrl(url, cached);
                continue;
            }
            if (!d3d._townAccentPromises.has(url)) {
                const v2p = (typeof root !== 'undefined' && root.Dungeon3DV2Pipeline) || null;
                const urlPromise = (v2p && typeof v2p.resolveGlbUrlAsync === 'function')
                    ? v2p.resolveGlbUrlAsync(d3d, url)
                    : Promise.resolve(toUrl(url));
                const p = urlPromise.then((resolvedUrl) => new Promise((resolve) => {
                    loader.load(resolvedUrl, (gltf) => {
                        const sc = gltf && (gltf.scene || (gltf.scenes && gltf.scenes[0]));
                        if (!sc || typeof sc.traverse !== 'function') { resolve(null); return; }
                        const disposables = [];
                        sc.traverse((node) => {
                            if (!node || !node.isMesh) return;
                            if (node.geometry) {
                                node.geometry._sharedGeometry = true;
                                disposables.push(node.geometry);
                            }
                            if (node.material) {
                                const mats = Array.isArray(node.material) ? node.material : [node.material];
                                for (const m of mats) {
                                    if (!m) continue;
                                    m._sharedMaterial = true;
                                    disposables.push(m);
                                    for (const tk of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) {
                                        if (m[tk]) { m[tk]._sharedTexture = true; disposables.push(m[tk]); }
                                    }
                                }
                            }
                        });
                        const ent = { sceneRoot: sc, disposables };
                        d3d._townAccentCache.set(url, ent);
                        resolve(ent);
                    }, undefined, () => resolve(null));
                })).catch(() => null);
                d3d._townAccentPromises.set(url, p);
            }
            d3d._townAccentPromises.get(url).then((ent) => attachForUrl(url, ent));
        }
    }

    function resolveTownKitFamily(realm) {
        const rLow = String(realm || 'angband').toLowerCase();
        if (rLow === 'hengband') return null; // Authentic Eastern curved-roof & Shoji architecture
        if (rLow === 'frogcomposband' || rLow === 'brogue') return 'frontier';
        return 'angband'; // Gothic Stone Masonry kit for Angband, RYOD Sanctuary Town, Sil-Q, NetHack, DCSS, Rogue
    }

    function ensureTownArchKit(d3d, THREE, realm) {
        const compat = (typeof root !== 'undefined' && root.Dungeon3DCompat) || null;
        if (!compat || typeof compat.isV2 !== 'function' || !compat.isV2(THREE)) return null;
        const rLow = String(realm || (d3d && d3d.realm) || 'angband').toLowerCase();
        const family = resolveTownKitFamily(rLow);
        if (!family || !d3d || !THREE) return null;
        const loader = (typeof d3d._getGltfLoader === 'function') ? d3d._getGltfLoader() : null;
        if (!loader || typeof loader.load !== 'function') return null;

        if (d3d._townKitState && d3d._townKitState.family !== family) {
            disposeTownKitState(d3d);
        }
        if (d3d._townKitState) return d3d._townKitState;

        const spec = TOWN_KIT_SPECS[family];
        const state = { family, loading: true, ready: false, mat: null, geos: {}, texSet: null };
        d3d._townKitState = state;

        const atlasPromise = new Promise((resolve) => {
            const setRef = loadArchPolyHavenSet(d3d, THREE, spec.atlasId, (entry) => resolve(entry));
            if (!setRef) resolve(null);
        });

        const toUrl = (u) => (typeof window !== 'undefined' && typeof window.__assetUrl === 'function') ? window.__assetUrl(u) : u;
        const colorRoles = new Set(['facade', 'buttress', 'shop', 'gatehouse', 'dormer', 'logCorner']);
        const modelEntries = Object.entries(spec.models);
        const modelPromise = Promise.all(modelEntries.map(([key, url]) => new Promise((resolve) => {
            loader.load(toUrl(url), (gltf) => {
                const geo = extractMergedKitGeo(THREE, gltf && gltf.scene, colorRoles.has(key));
                if (geo) {
                    geo._sharedGeometry = true;
                    state.geos[key] = geo;
                }
                resolve(Boolean(geo));
            }, undefined, () => resolve(false));
        })));

        Promise.all([atlasPromise, modelPromise]).then(([texEntry]) => {
            if (d3d._townKitState !== state) return;
            state.loading = false;
            if (!texEntry || !texEntry.diff) return;
            state.texSet = texEntry;
            if (THREE.ClampToEdgeWrapping !== undefined) {
                texEntry.diff.wrapS = THREE.ClampToEdgeWrapping;
                texEntry.diff.wrapT = THREE.ClampToEdgeWrapping;
                texEntry.diff.needsUpdate = true;
                if (texEntry.nor) {
                    texEntry.nor.wrapS = THREE.ClampToEdgeWrapping;
                    texEntry.nor.wrapT = THREE.ClampToEdgeWrapping;
                    texEntry.nor.needsUpdate = true;
                }
                if (texEntry.arm && texEntry.arm !== d3d._neutralRoughnessTex) {
                    texEntry.arm.wrapS = THREE.ClampToEdgeWrapping;
                    texEntry.arm.wrapT = THREE.ClampToEdgeWrapping;
                    texEntry.arm.needsUpdate = true;
                }
            }
            const hasRealArm = Boolean(texEntry.arm && texEntry.arm !== d3d._neutralRoughnessTex);
            const nVec = (typeof THREE.Vector2 === 'function') ? new THREE.Vector2(1.0, 1.0) : undefined;
            state.mat = new THREE.MeshStandardMaterial({
                color: 0xffffff,
                map: texEntry.diff,
                normalMap: texEntry.nor || null,
                normalScale: nVec,
                roughnessMap: hasRealArm ? texEntry.arm : null,
                aoMap: hasRealArm ? texEntry.arm : null,
                aoMapIntensity: hasRealArm ? 0.65 : 0.0,
                roughness: hasRealArm ? 1.0 : 0.92,
                metalness: 0.03,
                envMapIntensity: 0.36,
                vertexColors: true
            });
            state.mat._sharedMaterial = true;
            state.ready = true;
            d3d._townKitActive = family;
            d3d._townArchSig = null;
            d3d._lastTerrainSig = null;
            if (d3d.lastFrame && d3d.lastFrame.map && typeof d3d.update === 'function') {
                d3d.update(Object.assign({}, d3d.lastFrame, { events: [] }));
            }
            if (d3d.renderGovernor && typeof d3d.renderGovernor.wake === 'function') {
                d3d.renderGovernor.wake(180);
            }
        }).catch(() => {
            if (d3d._townKitState === state) state.loading = false;
        });

        return state;
    }

    function disposeReplacedProcTex(d3d, set) {
        if (!set || !set._isProcTownTex) return;
        for (const k of ['diff', 'nor', 'arm']) {
            const t = set[k];
            if (t && t !== (d3d && d3d._neutralRoughnessTex) && typeof t.dispose === 'function') {
                t._sharedTexture = false;
                try { t.dispose(); } catch (_) {}
            }
        }
    }

    function syncTownSharedMaterials(d3d, THREE, realm) {
        if (!d3d || !THREE) return null;
        const mats = ensureSharedMaterials(d3d, THREE);
        const rLow = String(realm || d3d.realm || 'angband').toLowerCase();
        const isEastern = (rLow === 'hengband');
        const styleKey = isEastern ? 'eastern' : 'western';
        const isNightTown = Boolean(d3d && d3d.lastFrame && (d3d.lastFrame.is_night || (d3d.lastFrame.player && d3d.lastFrame.player.is_night)));
        if (mats.windowMat) {
            mats.windowMat.emissiveIntensity = isNightTown ? 0.94 : 0.22;
            if (mats.windowMat.color && typeof mats.windowMat.color.setHex === 'function') {
                mats.windowMat.color.setHex(isNightTown ? 0x4a2a12 : 0x1c2633);
            }
            mats.windowMat.roughness = isNightTown ? 0.24 : 0.12;
            mats.windowMat.metalness = isNightTown ? 0.28 : 0.55;
            if (mats.windowMat.envMapIntensity !== undefined) mats.windowMat.envMapIntensity = isNightTown ? 0.85 : 1.25;
        }
        if (mats.lanternMat) mats.lanternMat.emissiveIntensity = isNightTown ? 1.35 : 0.40;

        const v2p = (typeof root !== 'undefined' && root.Dungeon3DV2Pipeline) || null;
        const patchArch = (m, kind) => {
            if (m && v2p && typeof v2p.patchTownArchShader === 'function') v2p.patchTownArchShader(m, kind);
        };
        if (!d3d._townRoofTexCache) d3d._townRoofTexCache = {};
        if (!d3d._townRoofTexCache[styleKey]) {
            const procSet = createTownRoofTileTextures(THREE, isEastern);
            if (procSet) procSet._isProcTownTex = true;
            d3d._townRoofTexCache[styleKey] = procSet;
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
                    pm.normalScale = new THREE.Vector2(0.85, 0.85);
                }
                patchArch(pm, 'roof');
                pm._sharedMaterial = true;
                return pm;
            });
        }
        mats.roofPaletteMats = mats._roofPaletteCache[realmPalKey];

        const applyRoofTexSet = (rSet, tagKey) => {
            if (!rSet) return;
            if (mats.roofMat && mats.roofMat._roofStyle !== tagKey) {
                const needRecompile = (mats.roofMat.map === null) !== (rSet.diff === null);
                mats.roofMat.map = rSet.diff;
                mats.roofMat.normalMap = rSet.nor;
                if (rSet.arm) mats.roofMat.roughnessMap = rSet.arm;
                if (typeof THREE.Vector2 === 'function') {
                    mats.roofMat.normalScale = new THREE.Vector2(0.85, 0.85);
                }
                mats.roofMat.roughness = isEastern ? 0.82 : 0.90;
                mats.roofMat._roofStyle = tagKey;
                patchArch(mats.roofMat, 'roof');
                if (needRecompile || tagKey.startsWith('ph:')) mats.roofMat.needsUpdate = true;
            }
            if (mats._roofPaletteCache) {
                for (const pList of Object.values(mats._roofPaletteCache)) {
                    for (const pm of pList) {
                        if (pm && pm._roofStyle !== tagKey) {
                            pm.map = rSet.diff;
                            pm.normalMap = rSet.nor;
                            if (rSet.arm) pm.roughnessMap = rSet.arm;
                            pm._roofStyle = tagKey;
                            pm.needsUpdate = true;
                        }
                    }
                }
            }
            if (d3d.townRoofMaterial && d3d.townRoofMaterial._roofStyle !== tagKey) {
                d3d.townRoofMaterial.map = rSet.diff;
                d3d.townRoofMaterial.normalMap = rSet.nor;
                if (rSet.arm) d3d.townRoofMaterial.roughnessMap = rSet.arm;
                d3d.townRoofMaterial._roofStyle = tagKey;
                d3d.townRoofMaterial.needsUpdate = true;
            }
            if (d3d.shopAwningMaterial && d3d.shopAwningMaterial._roofStyle !== tagKey) {
                d3d.shopAwningMaterial.map = rSet.diff;
                d3d.shopAwningMaterial.normalMap = rSet.nor;
                if (rSet.arm) d3d.shopAwningMaterial.roughnessMap = rSet.arm;
                if (typeof THREE.Vector2 === 'function') {
                    d3d.shopAwningMaterial.normalScale = new THREE.Vector2(0.85, 0.85);
                }
                d3d.shopAwningMaterial.roughness = 0.84;
                d3d.shopAwningMaterial._roofStyle = tagKey;
                d3d.shopAwningMaterial.needsUpdate = true;
            }
        };

        const roofPhId = (isEastern || rLow === 'frogcomposband') ? 'clay_roof_tiles_02' : 'roof_slates_02';
        applyRoofTexSet(roofSet, roofSet && roofSet._isProcTownTex ? styleKey : `ph:${roofPhId}`);
        loadArchPolyHavenSet(d3d, THREE, roofPhId, (phSet) => {
            const old = d3d._townRoofTexCache[styleKey];
            d3d._townRoofTexCache[styleKey] = phSet;
            applyRoofTexSet(phSet, `ph:${roofPhId}`);
            if (old && old !== phSet) disposeReplacedProcTex(d3d, old);
        });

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

        const applyStoneTexSet = (stDiff, stNor, stArm) => {
            if (mats.battlementMat) {
                patchArch(mats.battlementMat, 'stone');
                if (mats.battlementMat.color && typeof mats.battlementMat.color.setHex === 'function') {
                    mats.battlementMat.color.setHex(0x6e6c68);
                }
                if (mats.battlementMat.map !== stDiff || mats.battlementMat.normalMap !== stNor || mats.battlementMat.roughnessMap !== stArm) {
                    mats.battlementMat.map = stDiff;
                    mats.battlementMat.normalMap = stNor;
                    mats.battlementMat.roughnessMap = stArm;
                    mats.battlementMat.needsUpdate = true;
                }
            }
            if (d3d.shopStoneMaterial && stDiff && d3d.shopStoneMaterial._permMapSynced !== stDiff) {
                d3d.shopStoneMaterial.map = stDiff;
                if (stNor) d3d.shopStoneMaterial.normalMap = stNor;
                if (stArm) d3d.shopStoneMaterial.roughnessMap = stArm;
                if (typeof THREE.Vector2 === 'function') {
                    d3d.shopStoneMaterial.normalScale = new THREE.Vector2(0.85, 0.85);
                }
                d3d.shopStoneMaterial._permMapSynced = stDiff;
                d3d.shopStoneMaterial.needsUpdate = true;
            }
        };

        const compat = (typeof root !== 'undefined' && root.Dungeon3DCompat) || null;
        const isV2 = Boolean(compat && typeof compat.isV2 === 'function' && compat.isV2(THREE));
        const permMap = (d3d.permWallMaterial && d3d.permWallMaterial.map) || d3d.permWallTex || wallMap;
        const permNor = (d3d.permWallMaterial && d3d.permWallMaterial.normalMap) || d3d.permWallNormal || wallNor;
        const permArm = (d3d.permWallMaterial && d3d.permWallMaterial.roughnessMap) || d3d.townPermWallRoughness || wallArm;
        if (d3d._townStoneTexSet && d3d._townStoneTexSet.diff) {
            applyStoneTexSet(d3d._townStoneTexSet.diff, d3d._townStoneTexSet.nor, d3d._townStoneTexSet.arm);
        } else {
            applyStoneTexSet(permMap, permNor, permArm);
        }
        if (isV2) {
            loadArchPolyHavenSet(d3d, THREE, 'stone_tiles_02', (phStone) => {
                d3d._townStoneTexSet = phStone;
                applyStoneTexSet(phStone.diff, phStone.nor, phStone.arm);
                if (root && root.Dungeon3DOutdoor && typeof root.Dungeon3DOutdoor.syncTerrainUniformsOnly === 'function') {
                    root.Dungeon3DOutdoor.syncTerrainUniformsOnly(d3d);
                }
            });
        }

        if (d3d.townTimberMaterial) {
            mats.windowFrameMat = d3d.townTimberMaterial;
            if (isV2) {
                loadArchPolyHavenSet(d3d, THREE, 'weathered_brown_planks', (phWood) => {
                    if (d3d.townTimberMaterial && d3d.townTimberMaterial._woodSetId !== 'weathered_brown_planks') {
                        const prevMap = d3d.townTimberMaterial.map;
                        const prevNor = d3d.townTimberMaterial.normalMap;
                        const prevRough = d3d.townTimberMaterial.roughnessMap;
                        d3d.townTimberMaterial.map = phWood.diff;
                        d3d.townTimberMaterial.normalMap = phWood.nor;
                        if (phWood.arm) d3d.townTimberMaterial.roughnessMap = phWood.arm;
                        if (typeof THREE.Vector2 === 'function') d3d.townTimberMaterial.normalScale = new THREE.Vector2(0.85, 0.85);
                        if (d3d.townTimberMaterial.color && typeof d3d.townTimberMaterial.color.setHex === 'function') {
                            d3d.townTimberMaterial.color.setHex(0xb8a088);
                        }
                        d3d.townTimberMaterial._woodSetId = 'weathered_brown_planks';
                        d3d.townTimberMaterial.needsUpdate = true;
                        for (const oldTex of [prevMap, prevNor, prevRough]) {
                            if (oldTex && oldTex !== phWood.diff && oldTex !== phWood.nor && oldTex !== phWood.arm && oldTex !== d3d._neutralRoughnessTex && (oldTex._isProcTownTex || !oldTex._sharedTexture) && typeof oldTex.dispose === 'function') {
                                try { oldTex.dispose(); } catch (_) {}
                            }
                        }
                    }
                });
            }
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
            vertexColors: true,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1
        });
        roofMat._sharedMaterial = true;

        const gableMat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: (d3d && d3d.wallMaterial && d3d.wallMaterial.map) || (d3d && d3d.wallTex) || null,
            normalMap: (d3d && d3d.wallMaterial && d3d.wallMaterial.normalMap) || (d3d && d3d.wallNormal) || null,
            roughnessMap: (d3d && d3d.wallMaterial && d3d.wallMaterial.roughnessMap) || (d3d && d3d._neutralRoughnessTex) || null,
            normalScale: typeof THREE.Vector2 === 'function' ? new THREE.Vector2(1.18, 1.18) : undefined,
            roughness: 0.86,
            metalness: 0.04,
            vertexColors: true,
            side: THREE.FrontSide
        });
        gableMat._sharedMaterial = true;

        const isNightTown = Boolean(d3d && d3d.lastFrame && (d3d.lastFrame.is_night || (d3d.lastFrame.player && d3d.lastFrame.player.is_night)));
        const windowMat = new THREE.MeshStandardMaterial({
            color: isNightTown ? 0x4a2a12 : 0x1d2530,
            map: windowTex,
            emissive: new THREE.Color(0xe67e22),
            emissiveMap: windowTex,
            emissiveIntensity: isNightTown ? 0.92 : 0.03,
            roughness: isNightTown ? 0.28 : 0.16,
            metalness: isNightTown ? 0.24 : 0.38
        });
        windowMat._sharedMaterial = true;

        const battlementMat = new THREE.MeshStandardMaterial({
            color: 0x6e6c68,
            map: (d3d && d3d.permWallMaterial && d3d.permWallMaterial.map) || (d3d && d3d.wallTex) || null,
            normalMap: (d3d && d3d.permWallMaterial && d3d.permWallMaterial.normalMap) || (d3d && d3d.wallNormal) || null,
            roughnessMap: (d3d && d3d.permWallMaterial && d3d.permWallMaterial.roughnessMap) || (d3d && d3d._neutralRoughnessTex) || null,
            normalScale: typeof THREE.Vector2 === 'function' ? new THREE.Vector2(0.85, 0.85) : undefined,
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
            emissiveIntensity: isNightTown ? 1.35 : 0.08,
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
        // Battered tapered dressed-stone octagonal foundation skirt (chamfered corners + beveled water-table drip course)
        const stonePlinthGeo = mergeBoxDescriptors(THREE, [
            { lathe: [[1.15, 0.0], [1.12, 0.42], [1.08, 0.62], [1.11, 0.66], [1.11, 0.72]], segs: 8, x: 0, y: 0, z: 0, rotY: Math.PI / 8 }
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
                            pushTri(a, b, c, safeUnitNormal(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx), ua, ub, uc);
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
        const rows = map.rows;
        for (let y = 0; y < h; y++) {
            const row = rows[y];
            const fStr = row && row.f;
            if (!fStr) continue;
            const gStr = row.g;
            const maxX = Math.min(w, fStr.length >> 1);
            for (let x = 0; x < maxX; x++) {
                const c0 = fStr.charCodeAt(x * 2);
                const c1 = fStr.charCodeAt(x * 2 + 1);
                const feat = (((c0 & 15) + (c0 > 64 ? 9 : 0)) << 4) | ((c1 & 15) + (c1 > 64 ? 9 : 0));
                if (feat === 30 || ((feat === 21 || feat === 22) && gStr && gStr.charCodeAt(x) === 94)) continue;
                const bldg = (feat === 21 || feat === 22 || (feat >= 7 && feat <= 14) || (feat >= 32 && feat <= 40)) ? 1 : 0;
                const openSt = (feat === 1 || (feat >= 25 && feat <= 29) || feat === 31) ? 2 : 0;
                if (bldg || openSt) mix(((y & 255) << 12) | ((x & 255) << 4) | bldg | openSt | (isStoreFeat(feat) ? 4 : 0) | (feat === 22 ? 8 : 0));
            }
        }
        return `${rStr}:${depth}:${w}x${h}:${hVal.toString(16)}`;
    }

    function prepareTownFacadeCache(d3d, map, w, h, depth, realm) {
        if (!d3d || depth !== 0 || !map || !map.rows || w <= 4 || h <= 4) return null;
        if (d3d._townFacadeMapRef === map && d3d._townFacadeMapDepth === depth && d3d._townFacadeMapRealm === realm && d3d._townClusterCache) {
            return d3d._townClusterCache;
        }
        const staticKey = computeTownStaticLayoutKey(map, w, h, d3d, depth, realm);
        d3d._townFacadeMapRef = map;
        d3d._townFacadeMapDepth = depth;
        d3d._townFacadeMapRealm = realm;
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

    function mergeTransformedGeos(THREE, items) {
        if (!Array.isArray(items) || items.length === 0) return null;
        const pos = [], norm = [], col = [], uv = [];
        const hasV2Attr = (g, n) => g && g.attributes && g.attributes[n];
        for (let i = 0; i < items.length; i++) {
            const it = items[i];
            const g = it && it.geo;
            if (!g || !hasV2Attr(g, 'position')) continue;
            const pArr = g.attributes.position.array;
            const nArr = hasV2Attr(g, 'normal') ? g.attributes.normal.array : null;
            const uArr = hasV2Attr(g, 'uv') ? g.attributes.uv.array : null;
            const cArr = hasV2Attr(g, 'color') ? g.attributes.color.array : null;
            const idx = g.index ? g.index.array : null;
            const count = idx ? idx.length : (pArr.length / 3);
            const sx = it.sx !== undefined ? it.sx : 1, sy = it.sy !== undefined ? it.sy : 1, sz = it.sz !== undefined ? it.sz : 1;
            const isx = Math.abs(sx) > 1e-4 ? 1 / sx : 1, isy = Math.abs(sy) > 1e-4 ? 1 / sy : 1, isz = Math.abs(sz) > 1e-4 ? 1 / sz : 1;
            const cy = Math.cos(it.yaw || 0), siny = Math.sin(it.yaw || 0);
            const px = it.x || 0, py = it.y || 0, pz = it.z || 0;
            const tint = it.rgb || null;
            for (let k = 0; k < count; k++) {
                const vi = idx ? idx[k] : k;
                const x0 = pArr[vi * 3] * sx, y0 = pArr[vi * 3 + 1] * sy, z0 = pArr[vi * 3 + 2] * sz;
                pos.push(px + x0 * cy + z0 * siny, py + y0, pz - x0 * siny + z0 * cy);
                if (nArr) {
                    const nx0 = nArr[vi * 3] * isx, ny0 = nArr[vi * 3 + 1] * isy, nz0 = nArr[vi * 3 + 2] * isz;
                    const rx = nx0 * cy + nz0 * siny, ry = ny0, rz = -nx0 * siny + nz0 * cy;
                    const sn = safeUnitNormal(rx, ry, rz);
                    norm.push(sn[0], sn[1], sn[2]);
                } else {
                    norm.push(0, 1, 0);
                }
                if (uArr) uv.push(uArr[vi * 2], uArr[vi * 2 + 1]);
                else uv.push(0, 0);
                if (cArr) {
                    col.push(cArr[vi * 3] * (tint ? tint[0] : 1), cArr[vi * 3 + 1] * (tint ? tint[1] : 1), cArr[vi * 3 + 2] * (tint ? tint[2] : 1));
                } else {
                    col.push(tint ? tint[0] : 1, tint ? tint[1] : 1, tint ? tint[2] : 1);
                }
            }
        }
        if (pos.length === 0) return null;
        const out = new THREE.BufferGeometry();
        if (typeof out.setAttribute === 'function' && typeof THREE.Float32BufferAttribute === 'function') {
            out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            out.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
            out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
            out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        }
        return out;
    }

    function syncTownKitVisibility(d3d, kitActive) {
        if (!d3d) return;
        const signSource = d3d.terrainLabelsGroup || d3d.scene;
        if (signSource && typeof signSource.traverse === 'function') {
            const signY = kitActive ? 3.22 : 2.65;
            const signZ = kitActive ? 1.46 : 1.045;
            signSource.traverse((obj) => {
                if (obj && obj.name === 'StorefrontFasciaSign' && obj.position && typeof obj.position.set === 'function') {
                    obj.position.set(0, signY, signZ);
                }
            });
        }
        const hideUnderKit = Boolean(kitActive);
        if (d3d.townTimberMesh) d3d.townTimberMesh.visible = !hideUnderKit && (d3d.townTimberMesh.count || 0) > 0;
        if (d3d.townTimberPostMesh) d3d.townTimberPostMesh.visible = !hideUnderKit && (d3d.townTimberPostMesh.count || 0) > 0;
        if (d3d.shopAwningMesh) d3d.shopAwningMesh.visible = !hideUnderKit && (d3d.shopAwningMesh.count || 0) > 0;
        if (d3d.shopStoneMesh) d3d.shopStoneMesh.visible = !hideUnderKit && (d3d.shopStoneMesh.count || 0) > 0;
        if (d3d.shopStoneOccupiedMesh) d3d.shopStoneOccupiedMesh.visible = !hideUnderKit && (d3d.shopStoneOccupiedMesh.count || 0) > 0;
        if (d3d.shopFrameMesh) d3d.shopFrameMesh.visible = !hideUnderKit && (d3d.shopFrameMesh.count || 0) > 0;
    }

    function syncOutdoorProps(d3d, map, w, h, depth) {
        const propsMod = (typeof root !== 'undefined' && root.Dungeon3DOutdoorProps) || null;
        if (propsMod && typeof propsMod.update === 'function') {
            propsMod.update(d3d, map, w, h, Boolean(d3d && d3d._isOutdoorsMode), depth, d3d && d3d.playerGridX, d3d && d3d.playerGridY, 400);
        }
    }

    function syncTownOccupancyVisibility(d3d, curPx, curPy, curFeat) {
        const grp = d3d && d3d._townArchGroup;
        if (!grp || !Array.isArray(grp._occupancyEntries) || grp._occupancyEntries.length === 0) return;
        const occKey = `${curPx},${curPy}:${curFeat === 6 ? 1 : 0}`;
        if (grp._lastOccKey === occKey) return;
        grp._lastOccKey = occKey;
        const entries = grp._occupancyEntries;
        let touched = false;
        for (let i = 0; i < entries.length; i++) {
            const e = entries[i];
            const shouldHide = (e.gx === curPx && e.gy === curPy) && (e.kind === 'gatehouse' ? curFeat === 6 : isStoreFeat(curFeat));
            const vis = !shouldHide;
            if (e.visible === vis) continue;
            e.visible = vis;
            if (e.batch && typeof e.batch.setVisibleAt === 'function') {
                e.batch.setVisibleAt(e.iid, vis);
                touched = true;
            } else if (e.obj) {
                e.obj.visible = vis;
            }
        }
        if (touched && d3d.renderGovernor && typeof d3d.renderGovernor.wake === 'function') {
            d3d.renderGovernor.wake(180);
        }
    }

    function buildTownArchitecture(d3d, map, w, h, depth, realm, px, py, maxTileDist) {
        if (!d3d || !d3d.scene || typeof THREE === 'undefined') return false;
        if (d3d.treeTrunkMesh) {
            d3d.treeTrunkMesh.visible = !(d3d._foliageGroup && d3d._foliageHasTrees) && (d3d.treeTrunkMesh.count || 0) > 0;
        }
        if (d3d.floorMesh) {
            d3d.floorMesh.visible = !(depth === 0 && d3d._outdoorActive) && (d3d.floorMesh.count || 0) > 0;
        }
        if (depth !== 0 || !map || !map.rows || w <= 4 || h <= 4) {
            d3d._townKitActive = null;
            syncTownKitVisibility(d3d, false);
            disposeTownArchitecture(d3d);
            syncOutdoorProps(d3d, map, w, h, depth);
            return false;
        }

        const rLow = String(realm || d3d.realm || 'angband').toLowerCase();
        const kitFamily = resolveTownKitFamily(rLow);
        if (kitFamily) ensureTownArchKit(d3d, THREE, realm);
        const kit = (kitFamily && d3d._townKitState && d3d._townKitState.ready && d3d._townKitState.family === kitFamily)
            ? d3d._townKitState
            : null;
        d3d._townKitActive = kit ? kitFamily : null;

        const curPx = Number.isFinite(d3d.playerGridX) ? d3d.playerGridX : px;
        const curPy = Number.isFinite(d3d.playerGridY) ? d3d.playerGridY : py;
        const curFeat = (Number.isFinite(curPx) && Number.isFinite(curPy)) ? readRawFeat(d3d, map, curPx, curPy) : 0;
        const useKitRadius = Boolean(kit && Number.isFinite(curPx) && Number.isFinite(curPy) && (w > 70 || h > 40));
        if (useKitRadius) {
            const kaKey = `${rLow}:${depth}:${w}x${h}`;
            if (d3d._townKitAnchorKey !== kaKey || !Number.isFinite(d3d._townKitAnchorX) || !Number.isFinite(d3d._townKitAnchorY) ||
                Math.abs(curPx - d3d._townKitAnchorX) > 16 || Math.abs(curPy - d3d._townKitAnchorY) > 16) {
                d3d._townKitAnchorX = curPx;
                d3d._townKitAnchorY = curPy;
                d3d._townKitAnchorKey = kaKey;
            }
        }
        const kitQpx = useKitRadius ? d3d._townKitAnchorX : curPx;
        const kitQpy = useKitRadius ? d3d._townKitAnchorY : curPy;
        const kitRadiusSig = useKitRadius ? `:kr${kitQpx},${kitQpy}` : '';
        const hasCull = Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(maxTileDist) && maxTileDist > 0;
        const cache = prepareTownFacadeCache(d3d, map, w, h, depth, realm);
        const staticKey = cache ? cache.key : computeTownStaticLayoutKey(map, w, h, d3d, depth, realm);
        const qpx = hasCull ? (Math.floor(px / 24) * 24 + 12) : px;
        const qpy = hasCull ? (Math.floor(py / 24) * 24 + 12) : py;
        const effMaxDist = hasCull ? (maxTileDist + 22) : Infinity;
        const maxDistSq = hasCull ? (effMaxDist * effMaxDist) : Infinity;
        const cullSig = hasCull ? `:${qpx},${qpy}@${Math.round(maxTileDist)}` : '';
        const sig = `${staticKey}${cullSig}${kitRadiusSig}:${kit ? kit.family : 'proc'}`;
        if (d3d._townArchSig === sig && d3d._townArchGroup) {
            syncTownOccupancyVisibility(d3d, curPx, curPy, curFeat);
            syncTownSharedMaterials(d3d, THREE, realm);
            syncTownKitVisibility(d3d, Boolean(kit));
            syncOutdoorProps(d3d, map, w, h, depth);
            return true;
        }
        disposeTownArchitecture(d3d);

        const clusters = cache ? cache.clusters : [];
        if (clusters.length === 0) {
            syncOutdoorProps(d3d, map, w, h, depth);
            return false;
        }

        const grp = new THREE.Group();
        grp.name = 'TownMedievalArchitecture';
        grp._ownedDisposables = [];

        const mats = syncTownSharedMaterials(d3d, THREE, realm);
        const cs = d3d.cellSize || DEFAULT_CELL_SIZE;
        const wallH = d3d.wallHeight || DEFAULT_WALL_HEIGHT;
        const dummy = new THREE.Object3D();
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
        const pilasterTransforms = [];
        const gatehouseTransforms = [];
        const extraPropTransforms = [];
        const bladeSignTransforms = [];
        const pilasterGeo = mergeBoxDescriptors(THREE, [
            { lathe: [[0.23, 0.0], [0.21, 0.34], [0.16, 0.44], [0.155, 2.74], [0.21, 2.86], [0.23, 3.02]], segs: 8, x: 0, y: 0, z: 0, rotY: Math.PI / 8 }
        ]);
        const gatehouseGeo = mergeBoxDescriptors(THREE, [
            [-0.96, 1.45, 0, 0.42, 2.90, 0.56],
            [0.96, 1.45, 0, 0.42, 2.90, 0.56],
            [-1.02, 2.96, 0, 0.54, 0.18, 0.68],
            [1.02, 2.96, 0, 0.54, 0.18, 0.68],
            [0, 3.22, 0, 2.52, 0.52, 0.62],
            [0, 3.64, 0, 2.74, 0.34, 0.78]
        ]);
        const pavilionPostGeo = mergeBoxDescriptors(THREE, [[0, 1.45, 0, 0.22, 2.90, 0.22]]);
        const bannerStripGeo = mergeBoxDescriptors(THREE, [
            [0, 0, 0, 1.72, 0.42, 0.05],
            [0, 0.24, 0, 1.88, 0.06, 0.08]
        ]);
        const roofCache = new Map();
        const getCanonicalPair = (ridgeX) => {
            const rk = ridgeX ? 1 : 0;
            if (!roofCache.has(rk)) {
                const pair = createGableRoofGeometry(THREE, 6.0, 6.0, 1.2, 0.0, ridgeX, [1, 1, 1], gableCol, isEastern);
                roofCache.set(rk, pair);
            }
            return roofCache.get(rk);
        };
        const hippedGeo = createHippedRoofGeometry(THREE, 6.0, 6.0, 1.2, 0.0, [1, 1, 1], isEastern);
        const gambrelPair = createGambrelRoofGeometry(THREE, 6.0, 6.0, 1.2, 0.0, [1, 1, 1], gableCol);
        const spirePair = createSpireTurretGeometry(THREE, [1, 1, 1], gableCol);
        const upperStoryGeo = createUpperStoryGeometry(THREE, isEastern);
        const dormerGeo = createDormerGeometry(THREE, isEastern);
        const shopBackGeo = mergeBoxDescriptors(THREE, [
            [0, wallH * 0.5, -0.53, 1.98, wallH, 0.94],
            [-0.88, wallH * 0.5, 0.08, 0.24, wallH, 0.28],
            [0.88, wallH * 0.5, 0.08, 0.24, wallH, 0.28],
            [0, wallH - 0.34, 0.08, 1.98, 0.68, 0.28]
        ]);
        const shopBackTransforms = [];
        const shopInteriorTransforms = [];
        const activeChimneyGeo = (kit && kit.geos.chimney) || mats.chimneyGeo;
        const activeDormerGeo = (kit && kit.geos.dormer) || dormerGeo;
        const eaveRafterGeo = (kit && kit.geos.eaveRafter) || null;
        const logCornerGeo = (kit && kit.geos.logCorner) || null;
        const meshyPlacements = [];
        const eaveRafterTransforms = [];
        const logCornerTransforms = [];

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
        const isSolidTile = (tx, ty) => {
            if (tx < 2 || tx >= w - 2 || ty < 2 || ty >= h - 2) return false;
            const f = readRawFeat(d3d, map, tx, ty);
            const g = (d3d && typeof d3d.getGlyphAt === 'function') ? d3d.getGlyphAt(map, tx, ty) : ((map.rows[ty] && map.rows[ty].g) ? map.rows[ty].g[tx] : ' ');
            return isTownRoofClusterTile(f, g);
        };

        // Render-time parcelization & 1x1 annex/pavilion differentiation (clusters array remains untouched)
        const renderParcels = [];
        for (let ci = 0; ci < clusters.length; ci++) {
            const cl = clusters[ci];
            if (cl.kind !== 'building') {
                renderParcels.push(cl);
                continue;
            }
            const maxD = Math.max(cl.spanX, cl.spanY);
            const minD = Math.min(cl.spanX, cl.spanY);
            if (maxD > 7 && minD >= 2) {
                const horiz = cl.spanX >= cl.spanY;
                let cursor = horiz ? cl.minX : cl.minY;
                const end = horiz ? cl.maxX : cl.maxY;
                let subIdx = 0;
                while (cursor <= end) {
                    const rem = end - cursor + 1;
                    let segLen = rem <= 6 ? rem : (3 + (((cl.hash >> (subIdx * 3)) + subIdx) % 3));
                    if (rem - segLen > 0 && rem - segLen < 3) segLen = rem;
                    const px0 = horiz ? cursor : cl.minX;
                    const px1 = horiz ? (cursor + segLen - 1) : cl.maxX;
                    const py0 = horiz ? cl.minY : cursor;
                    const py1 = horiz ? cl.maxY : (cursor + segLen - 1);
                    const pSpanX = px1 - px0 + 1, pSpanY = py1 - py0 + 1;
                    const subHash = (cl.hash ^ (subIdx * 2654435761)) >>> 0;
                    const pTiles = cl.tiles.filter((t) => t.x >= px0 && t.x <= px1 && t.y >= py0 && t.y <= py1);
                    const pHasStore = pTiles.some((t) => isStoreFeat(t.feat));
                    const pPick = (subHash >> 4) % 10;
                    let pRoofKind = (subIdx & 1) === 0 ? 'gable' : (pSpanX >= 3 && pSpanY >= 3 && pPick < 4 ? 'hipped' : 'gable');
                    if (pHasStore && pSpanX >= 3 && pSpanY >= 3 && (subHash % 3 === 0)) pRoofKind = 'gambrel';
                    renderParcels.push(Object.assign({}, cl, {
                        minX: px0, maxX: px1, minY: py0, maxY: py1,
                        spanX: pSpanX, spanY: pSpanY,
                        tiles: pTiles,
                        hasStore: pHasStore,
                        hasUpperStory: pHasStore || ((subHash % 5) < 3),
                        roofKind: pRoofKind,
                        ridgeAlongX: horiz ? ((subIdx & 1) === 0) : ((subIdx & 1) !== 0),
                        roofPaletteIdx: (cl.roofPaletteIdx + subIdx) % 3,
                        storyVar: ((subIdx % 3) - 1) * 0.22 + (pHasStore ? 0.24 : 0),
                        parcelSeamStart: subIdx > 0,
                        parcelHoriz: horiz
                    }));
                    cursor += segLen;
                    subIdx++;
                }
            } else {
                let parcelKind = null;
                if (cl.spanX === 1 && cl.spanY === 1 && !cl.hasStore) {
                    const tx = cl.minX, ty = cl.minY;
                    const adj = isSolidTile(tx - 1, ty) || isSolidTile(tx + 1, ty) || isSolidTile(tx, ty - 1) || isSolidTile(tx, ty + 1);
                    parcelKind = adj ? 'annex_bay' : 'plaza_pier';
                }
                renderParcels.push(Object.assign({}, cl, { parcelKind }));
            }
        }

        // RYOD / enclosed hollow sanctuary interior cap (caps 4-wall bounded floor rooms cleanly at render time)
        if (rLow === 'ryod' && w <= 96 && h <= 96) {
            const roomSeen = new Uint8Array(w * h);
            for (let sy = 3; sy < h - 3; sy++) {
                for (let sx = 3; sx < w - 3; sx++) {
                    const idx0 = sy * w + sx;
                    if (roomSeen[idx0] || readRawFeat(d3d, map, sx, sy) !== 1) continue;
                    const q = [[sx, sy]];
                    const comp = [];
                    roomSeen[idx0] = 1;
                    let escaped = false;
                    for (let qi = 0; qi < q.length; qi++) {
                        const [cx0, cy0] = q[qi];
                        comp.push([cx0, cy0]);
                        if (comp.length > 64 || cx0 <= 2 || cx0 >= w - 3 || cy0 <= 2 || cy0 >= h - 3) {
                            escaped = true;
                            break;
                        }
                        for (const [nx, ny] of [[cx0 + 1, cy0], [cx0 - 1, cy0], [cx0, cy0 + 1], [cx0, cy0 - 1]]) {
                            const nIdx = ny * w + nx;
                            if (roomSeen[nIdx]) continue;
                            const nf = readRawFeat(d3d, map, nx, ny);
                            if (nf === 1 || nf === 6) {
                                roomSeen[nIdx] = 1;
                                q.push([nx, ny]);
                            }
                        }
                    }
                    if (!escaped && comp.length >= 2 && comp.length <= 64) {
                        let rx0 = w, rx1 = 0, ry0 = h, ry1 = 0;
                        for (const [cx0, cy0] of comp) {
                            if (cx0 < rx0) rx0 = cx0;
                            if (cx0 > rx1) rx1 = cx0;
                            if (cy0 < ry0) ry0 = cy0;
                            if (cy0 > ry1) ry1 = cy0;
                        }
                        const rSpanX = rx1 - rx0 + 1, rSpanY = ry1 - ry0 + 1;
                        renderParcels.push({
                            kind: 'building',
                            minX: rx0, maxX: rx1, minY: ry0, maxY: ry1,
                            spanX: rSpanX, spanY: rSpanY,
                            hasStore: false, hasUpperStory: false, hasSpire: false,
                            roofKind: 'gable',
                            ridgeAlongX: rSpanX >= rSpanY,
                            roofPaletteIdx: 1,
                            storyVar: 0.45,
                            tiles: [],
                            parcelKind: 'sanctuary_cap'
                        });
                    }
                }
            }
        }

        // Carved Stone Descent Gatehouse Arch flanking town dungeon stairs (feat === 6; omit open meadow stairs in FrogComposband)
        if (rLow !== 'frogcomposband') {
            for (let gy = 1; gy < h - 1 && gatehouseTransforms.length < 2; gy++) {
                for (let gx = 1; gx < w - 1 && gatehouseTransforms.length < 2; gx++) {
                    if (readRawFeat(d3d, map, gx, gy) !== 6) continue;
                    if (!withinCullTile(gx, gy)) continue;
                    const openNS = isOpenStreet(gx, gy + 1) || isOpenStreet(gx, gy - 1);
                    gatehouseTransforms.push({ gx, gy, x: gx * cs, y: 0, z: gy * cs, yaw: openNS ? 0 : (Math.PI * 0.5) });
                }
            }
        }

        for (let ci = 0; ci < renderParcels.length; ci++) {
            const cl = renderParcels[ci];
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
            const isAnnex = cl.parcelKind === 'annex_bay';
            const isPavilion = cl.parcelKind === 'plaza_pier';
            const upperH = (!isAnnex && !isPavilion && cl.hasUpperStory) ? (isEastern ? 1.85 : 2.10) : 0.0;
            const roofBaseY = (isAnnex ? (eaveY - 0.35) : (cl.hasUpperStory && !isPavilion ? (eaveY + upperH) : eaveY)) + (cl.parcelKind === 'sanctuary_cap' ? 0.55 : 0.0);
            const overhang = isEastern ? 0.86 : 0.74;
            const baseRidgeH = isEastern
                ? Math.min(2.25, Math.max(1.24, (cl.ridgeAlongX ? spanD : spanW) * 0.34 + (cl.storyVar || 0)))
                : Math.min(2.48, Math.max(1.42, (cl.ridgeAlongX ? spanD : spanW) * 0.40 + (cl.storyVar || 0)));
            const ridgeH = isAnnex ? baseRidgeH * 0.65 : baseRidgeH;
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

            if (cl.parcelSeamStart) {
                const sPos = cl.parcelHoriz ? (cl.minX * cs - cs * 0.5) : (cl.minY * cs - cs * 0.5);
                if (cl.parcelHoriz) {
                    pilasterTransforms.push({ x: sPos, y: 0, z: czWorld + spanD * 0.5 + 0.07 });
                    pilasterTransforms.push({ x: sPos, y: 0, z: czWorld - spanD * 0.5 - 0.07 });
                } else {
                    pilasterTransforms.push({ x: cxWorld + spanW * 0.5 + 0.07, y: 0, z: sPos });
                    pilasterTransforms.push({ x: cxWorld - spanW * 0.5 - 0.07, y: 0, z: sPos });
                }
            }
            if (cl.kind === 'building' && !isPavilion && cl.spanX >= 2 && cl.spanY >= 2 && !(kit && (kit.geos.buttress || kit.geos.logCorner))) {
                const cornerSpecs = [
                    [cl.minX, cl.minY, -1, -1, cxWorld - spanW * 0.5 + 0.02, czWorld - spanD * 0.5 + 0.02],
                    [cl.maxX, cl.minY, 1, -1, cxWorld + spanW * 0.5 - 0.02, czWorld - spanD * 0.5 + 0.02],
                    [cl.minX, cl.maxY, -1, 1, cxWorld - spanW * 0.5 + 0.02, czWorld + spanD * 0.5 - 0.02],
                    [cl.maxX, cl.maxY, 1, 1, cxWorld + spanW * 0.5 - 0.02, czWorld + spanD * 0.5 - 0.02]
                ];
                for (let ci = 0; ci < cornerSpecs.length; ci++) {
                    const [gx, gy, dx, dy, wx, wz] = cornerSpecs[ci];
                    if (isOpenStreet(gx + dx, gy) && isOpenStreet(gx, gy + dy) && isOpenStreet(gx + dx, gy + dy)) {
                        pilasterTransforms.push({ x: wx, y: 0, z: wz });
                    }
                }
            }
            if (isPavilion) {
                const pxO = spanW * 0.46, pzO = spanD * 0.46;
                extraPropTransforms.push({ geo: pavilionPostGeo, x: cxWorld - pxO, y: 0, z: czWorld - pzO, yaw: 0 });
                extraPropTransforms.push({ geo: pavilionPostGeo, x: cxWorld + pxO, y: 0, z: czWorld - pzO, yaw: 0 });
                extraPropTransforms.push({ geo: pavilionPostGeo, x: cxWorld - pxO, y: 0, z: czWorld + pzO, yaw: 0 });
                extraPropTransforms.push({ geo: pavilionPostGeo, x: cxWorld + pxO, y: 0, z: czWorld + pzO, yaw: 0 });
            }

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
                    sx: (locW + 0.10) / 6.0, sy, sz: (locD + 0.14) / 6.0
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
            if (cl.hasUpperStory && !isAnnex && !isPavilion) {
                const uYaw = cl.ridgeAlongX ? 0 : (Math.PI * 0.5);
                const uLocW = cl.ridgeAlongX ? spanW : spanD;
                const uLocD = cl.ridgeAlongX ? spanD : spanW;
                upperPlacements.push({
                    geo: upperStoryGeo,
                    x: cxWorld, y: eaveY, z: czWorld, yaw: uYaw,
                    sx: (uLocW + 0.22) / 6.0, sy: upperH / 2.0, sz: (uLocD + 0.22) / 6.0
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
                if (isStoreFeat(t.feat) && withinCullTile(t.x, t.y)) {
                    if (curPx === t.x && curPy === t.y) {
                        const occYaw = (typeof d3d.determineShopDoorOrientation === 'function')
                            ? d3d.determineShopDoorOrientation(map, t.x, t.y, w, h)
                            : 0;
                        shopInteriorTransforms.push({ x: t.x * cs, y: 0, z: t.y * cs, yaw: occYaw });
                    }
                    for (const [dx, dy, yaw] of [[0, 1, 0], [0, -1, Math.PI], [1, 0, Math.PI * 0.5], [-1, 0, -Math.PI * 0.5]]) {
                        if (isOpenStreet(t.x + dx, t.y + dy)) {
                            bladeSignTransforms.push({ x: t.x * cs + dx * 1.02 + dy * 0.78, y: 2.02, z: t.y * cs + dy * 1.02 - dx * 0.78, yaw: Math.atan2(-dy, dx) });
                            if (isEastern || (bladeSignTransforms.length & 1) === 0) {
                                extraPropTransforms.push({ geo: bannerStripGeo, x: t.x * cs + dx * 1.18, y: 2.18, z: t.y * cs + dy * 1.18, yaw });
                            }
                            break;
                        }
                    }
                }
                if (t.feat !== 21 && t.feat !== 22) continue;
                if (!withinCullTile(t.x, t.y)) continue;
                const onEdge = (t.x === cl.minX || t.x === cl.maxX || t.y === cl.minY || t.y === cl.maxY);
                if (onEdge && !(kit && kit.geos.facade)) {
                    plinthTransforms.push({ x: t.x * cs, y: 0, z: t.y * cs });
                }
            }
        }

        // Collect Meshy Kit street facades, convex corner buttresses/logs, shop porticos, gatehouse & eave rafters
        if (kit) {
            const withinKitRadius = (tx, ty, rSq) => {
                if (!useKitRadius) return true;
                const dx = tx - kitQpx, dy = ty - kitQpy;
                return (dx * dx + dy * dy) <= rSq;
            };
            for (let ci = 0; ci < renderParcels.length; ci++) {
                const cl = renderParcels[ci];
                if (cl.kind === 'fortress_wall') continue;
                if (!withinCullRect(cl.minX, cl.maxX, cl.minY, cl.maxY)) continue;
                for (let ti = 0; ti < cl.tiles.length; ti++) {
                    const t = cl.tiles[ti];
                    if (!withinCullTile(t.x, t.y)) continue;
                    if (!withinKitRadius(t.x, t.y, 1296)) continue;
                    const wx = t.x * cs, wz = t.y * cs;
                    if (isStoreFeat(t.feat) && kit.geos.shop && kit.mat) {
                        const doorYaw = (typeof d3d.determineShopDoorOrientation === 'function')
                            ? d3d.determineShopDoorOrientation(map, t.x, t.y, w, h)
                            : 0;
                        meshyPlacements.push({
                            kind: 'shop',
                            gx: t.x,
                            gy: t.y,
                            x: wx + Math.sin(doorYaw) * 0.46,
                            y: 0,
                            z: wz + Math.cos(doorYaw) * 0.46,
                            yaw: doorYaw
                        });
                        shopBackTransforms.push({ gx: t.x, gy: t.y, x: wx, y: 0, z: wz, yaw: doorYaw });
                        continue;
                    }
                    if (t.feat !== 21 && t.feat !== 22) continue;
                    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
                        if (!isOpenStreet(t.x + dx, t.y + dy)) continue;
                        const yaw = Math.atan2(dx, dy);
                        if (kit.geos.facade && kit.mat) {
                            meshyPlacements.push({
                                kind: 'facade',
                                x: wx + dx * 1.028,
                                y: 0,
                                z: wz + dy * 1.028,
                                yaw
                            });
                        }
                        if (eaveRafterGeo && withinKitRadius(t.x, t.y, 900)) {
                            eaveRafterTransforms.push({
                                x: wx + dx * 1.00,
                                y: wallH - 0.14,
                                z: wz + dy * 1.00,
                                yaw
                            });
                        }
                    }
                    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
                        if (isSolidTile(t.x + sx, t.y) || isSolidTile(t.x, t.y + sy)) continue;
                        if (!isOpenStreet(t.x + sx, t.y + sy)) continue;
                        const cYaw = Math.atan2(sx, sy);
                        if (kit.geos.buttress && kit.mat) {
                            meshyPlacements.push({
                                kind: 'buttress',
                                x: wx + sx * 1.00,
                                y: 0,
                                z: wz + sy * 1.00,
                                yaw: cYaw
                            });
                        } else if (logCornerGeo && withinKitRadius(t.x, t.y, 900)) {
                            logCornerTransforms.push({
                                x: wx + sx * 0.98,
                                y: 0,
                                z: wz + sy * 0.98,
                                yaw: cYaw
                            });
                        }
                    }
                }
            }
            if (kit.geos.gatehouse && kit.mat && gatehouseTransforms.length > 0) {
                for (const gh of gatehouseTransforms) {
                    meshyPlacements.push({ kind: 'gatehouse', gx: gh.gx, gy: gh.gy, x: gh.x, y: 0, z: gh.z, yaw: gh.yaw });
                }
                gatehouseTransforms.length = 0;
            }
        }

        if (roofPlacements.length > 0 && useBatch) {
            const canon = getCanonicalPair(true);
            const roofVertCount = vCount(canon.roofGeo) + vCount(hippedGeo) + vCount(gambrelPair.roofGeo) + vCount(spirePair.roofGeo);
            const batchedRoofs = new THREE.BatchedMesh(roofPlacements.length, Math.max(64, roofVertCount), Math.max(64, roofVertCount * 2), mats.roofMat);
            batchedRoofs.name = 'TownBatchedRoofs';
            batchedRoofs.castShadow = true;
            batchedRoofs.receiveShadow = true;
            batchedRoofs.sortObjects = false;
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
            const miscRoofItems = [];
            for (let i = 0; i < roofPlacements.length; i++) {
                const rp = roofPlacements[i];
                const pal = palettes[rp.paletteSlot] || palettes[0];
                if (rp.roofKind === 'gable') {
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
                } else {
                    miscRoofItems.push({ geo: rp.geo, x: rp.x, y: rp.y, z: rp.z, yaw: rp.yaw, sx: rp.sx, sy: rp.sy, sz: rp.sz, rgb: pal });
                }
            }
            const mergedMiscRoofGeo = mergeTransformedGeos(THREE, miscRoofItems);
            if (mergedMiscRoofGeo) {
                const miscGrp = new THREE.Group();
                const miscMesh = new THREE.Mesh(mergedMiscRoofGeo, mats.roofMat);
                miscMesh.castShadow = true;
                miscMesh.receiveShadow = true;
                miscGrp.add(miscMesh);
                grp.add(miscGrp);
                grp._ownedDisposables.push(mergedMiscRoofGeo);
            }
            const mergedUpperItems = [];
            for (const gp of gablePlacements) {
                if (gp.gableKind !== 'gable') mergedUpperItems.push({ geo: gp.geo, x: gp.x, y: gp.y, z: gp.z, yaw: gp.yaw, sx: gp.sx, sy: gp.sy, sz: gp.sz });
            }
            for (const up of upperPlacements) {
                mergedUpperItems.push({ geo: up.geo, x: up.x, y: up.y, z: up.z, yaw: up.yaw, sx: up.sx, sy: up.sy, sz: up.sz });
            }
            for (const dp of dormerPlacements) {
                mergedUpperItems.push({ geo: activeDormerGeo, x: dp.x, y: dp.y, z: dp.z, yaw: dp.yaw, sx: 1, sy: 1, sz: 1 });
            }
            const mergedUpperGeo = mergeTransformedGeos(THREE, mergedUpperItems);
            if (mergedUpperGeo) {
                const upGrp = new THREE.Group();
                upGrp.add(new THREE.Mesh(mergedUpperGeo, mats.gableMat));
                grp.add(upGrp);
                grp._ownedDisposables.push(mergedUpperGeo);
            }
        }

        // Layer 3: Ground + Upper-Story Windows (Shoji Lattice in Hengband, Shuttered Mullions + Flowerboxes in Western Realms)
        const activeWinFrameGeo = isEastern ? mats.shojiWindowFrameGeo : mats.windowFrameGeo;
        const occupiedWallFaces = new Set();
        for (let ci = 0; ci < renderParcels.length; ci++) {
            const cl = renderParcels[ci];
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
                    occupiedWallFaces.add(`${t.x},${t.y},${dx},${dy}`);
                    if (!kit || !kit.geos.facade) {
                        winPlacements.push({ x: wx + ox, y: 1.76, z: wz + oz, yaw, sx: 1, sy: 1, sz: 1, isDormer: false });
                    }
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
            if (!useBatch && (wallWinOnly.length > 0 || extraPropTransforms.length > 0 || bladeSignTransforms.length > 0)) {
                const fItems = wallWinOnly.map((wp) => ({ geo: activeWinFrameGeo, x: wp.x, y: wp.y, z: wp.z, yaw: wp.yaw, sx: 1, sy: 1, sz: 1 }));
                for (const ep of extraPropTransforms) fItems.push({ geo: ep.geo, x: ep.x, y: ep.y, z: ep.z, yaw: ep.yaw || 0, sx: 1, sy: 1, sz: 1 });
                for (const bs of bladeSignTransforms) fItems.push({ geo: bannerStripGeo, x: bs.x, y: bs.y, z: bs.z, yaw: bs.yaw + Math.PI * 0.5, sx: 0.32, sy: 0.72, sz: 1.0 });
                const frameMerged = mergeTransformedGeos(THREE, fItems);
                if (frameMerged) {
                    const frameGrp = new THREE.Group();
                    frameGrp.add(new THREE.Mesh(frameMerged, mats.windowFrameMat));
                    grp.add(frameGrp);
                    grp._ownedDisposables.push(frameMerged);
                }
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

        // Layer 5: Wall-Mounted Forged Lantern Sconces / Cedar Eave Andons (skipping window-occupied faces!)
        const lampPlacements = [];
        for (let ci = 0; ci < renderParcels.length; ci++) {
            const cl = renderParcels[ci];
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
                    if (occupiedWallFaces.has(`${t.x},${t.y},${dx},${dy}`)) continue;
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

        // Batched Stone Masonry Assembly (Plinths, Battlements, Watchtowers, Chimneys, Pilasters, Shop Backs & Descent Gatehouse)
        const stoneCount = plinthTransforms.length + merlonPositions.length + chimneyTransforms.length + towerPlacements.length + pilasterTransforms.length + gatehouseTransforms.length + shopBackTransforms.length;
        if (stoneCount > 0 && useBatch) {
            const sVerts = vCount(mats.stonePlinthGeo) + vCount(mats.merlonGeo) + vCount(activeChimneyGeo) + vCount(mats.watchGeo) + vCount(pilasterGeo) + vCount(gatehouseGeo) + vCount(shopBackGeo);
            const batchedStone = new THREE.BatchedMesh(stoneCount, Math.max(64, sVerts), Math.max(64, sVerts * 2), mats.battlementMat);
            batchedStone.name = 'TownBatchedStone';
            batchedStone.castShadow = false;
            batchedStone.receiveShadow = true;
            batchedStone.sortObjects = false;
            const pGid = batchedStone.addGeometry(mats.stonePlinthGeo);
            const mGid = batchedStone.addGeometry(mats.merlonGeo);
            const cGid = batchedStone.addGeometry(activeChimneyGeo);
            const tGid = batchedStone.addGeometry(mats.watchGeo);
            const pilGid = batchedStone.addGeometry(pilasterGeo);
            const gateGid = batchedStone.addGeometry(gatehouseGeo);
            const sbGid = batchedStone.addGeometry(shopBackGeo);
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
            for (const pil of pilasterTransforms) addS(pilGid, pil.x, pil.y, pil.z, 0, 1, 1, 1);
            grp._occupancyEntries = grp._occupancyEntries || [];
            for (const gh of gatehouseTransforms) {
                const iid = batchedStone.addInstance(gateGid);
                dummy.position.set(gh.x, gh.y, gh.z); dummy.rotation.set(0, gh.yaw, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
                batchedStone.setMatrixAt(iid, dummy.matrix);
                grp._occupancyEntries.push({ kind: 'gatehouse', gx: gh.gx, gy: gh.gy, batch: batchedStone, iid, visible: true });
            }
            for (const sb of shopBackTransforms) {
                const iid = batchedStone.addInstance(sbGid);
                dummy.position.set(sb.x, sb.y, sb.z); dummy.rotation.set(0, sb.yaw, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
                batchedStone.setMatrixAt(iid, dummy.matrix);
                if (Number.isFinite(sb.gx)) grp._occupancyEntries.push({ kind: 'shop', gx: sb.gx, gy: sb.gy, batch: batchedStone, iid, visible: true });
            }
            batchedStone.computeBoundingSphere();
            grp.add(batchedStone);
            grp._ownedDisposables.push(batchedStone);
        } else {
            const stoneItems = [];
            for (const p of plinthTransforms) stoneItems.push({ geo: mats.stonePlinthGeo, x: p.x, y: p.y, z: p.z, yaw: 0, sx: 1, sy: 1, sz: 1 });
            for (const mp of merlonPositions) stoneItems.push({ geo: mats.merlonGeo, x: mp.x, y: mp.y, z: mp.z, yaw: 0, sx: 1, sy: 1, sz: 1 });
            for (const c of chimneyTransforms) stoneItems.push({ geo: activeChimneyGeo, x: c.x, y: c.y, z: c.z, yaw: 0, sx: 1, sy: 1, sz: 1 });
            for (const tw of towerPlacements) stoneItems.push({ geo: mats.watchGeo, x: tw.x, y: tw.y, z: tw.z, yaw: 0, sx: watchScaleXZ, sy: 1, sz: watchScaleXZ });
            for (const pil of pilasterTransforms) stoneItems.push({ geo: pilasterGeo, x: pil.x, y: pil.y, z: pil.z, yaw: 0, sx: 1, sy: 1, sz: 1 });
            for (const gh of gatehouseTransforms) stoneItems.push({ geo: gatehouseGeo, x: gh.x, y: gh.y, z: gh.z, yaw: gh.yaw, sx: 1, sy: 1, sz: 1 });
            for (const sb of shopBackTransforms) stoneItems.push({ geo: shopBackGeo, x: sb.x, y: sb.y, z: sb.z, yaw: sb.yaw, sx: 1, sy: 1, sz: 1 });
            const mergedStoneGeo = mergeTransformedGeos(THREE, stoneItems);
            if (mergedStoneGeo) {
                const stoneGrp = new THREE.Group();
                stoneGrp.add(new THREE.Mesh(mergedStoneGeo, mats.battlementMat));
                grp.add(stoneGrp);
                grp._ownedDisposables.push(mergedStoneGeo);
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
            const upperVerts = vCount(canon.gableGeo) + vCount(gambrelPair.gableGeo) + vCount(spirePair.gableGeo) + vCount(upperStoryGeo) + vCount(activeDormerGeo);
            const batchedUpper = new THREE.BatchedMesh(upperCount, Math.max(64, upperVerts), Math.max(64, upperVerts * 2), mats.gableMat);
            batchedUpper.name = 'TownBatchedUpperStories';
            batchedUpper.castShadow = true;
            batchedUpper.receiveShadow = true;
            batchedUpper.sortObjects = false;
            const gGid = batchedUpper.addGeometry(canon.gableGeo);
            const gmGid = batchedUpper.addGeometry(gambrelPair.gableGeo);
            const spGid = batchedUpper.addGeometry(spirePair.gableGeo);
            const uGid = batchedUpper.addGeometry(upperStoryGeo);
            const dGid = batchedUpper.addGeometry(activeDormerGeo);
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

        // Batched Window Frames + Pavilion Timber Posts + Storefront Banners/Noren + Blender Eave Rafters
        const wallWinList = winPlacements.filter((w0) => !w0.isDormer);
        const totalPropCount = wallWinList.length + extraPropTransforms.length + bladeSignTransforms.length + eaveRafterTransforms.length;
        if (totalPropCount > 0 && useBatch) {
            const pVerts = vCount(activeWinFrameGeo) + vCount(pavilionPostGeo) + vCount(bannerStripGeo) +
                (eaveRafterGeo ? vCount(eaveRafterGeo) : 0);
            const batchedProps = new THREE.BatchedMesh(totalPropCount, Math.max(64, pVerts), Math.max(64, pVerts * 2), mats.windowFrameMat);
            batchedProps.name = 'TownBatchedProps';
            batchedProps.castShadow = false;
            batchedProps.receiveShadow = true;
            batchedProps.sortObjects = false;
            const wfGid = batchedProps.addGeometry(activeWinFrameGeo);
            const ppGid = batchedProps.addGeometry(pavilionPostGeo);
            const bnGid = batchedProps.addGeometry(bannerStripGeo);
            const erGid = eaveRafterGeo ? batchedProps.addGeometry(eaveRafterGeo) : -1;
            for (const wp of wallWinList) {
                const iid = batchedProps.addInstance(wfGid);
                dummy.position.set(wp.x, wp.y, wp.z);
                dummy.rotation.set(0, wp.yaw, 0);
                dummy.scale.set(1, 1, 1);
                dummy.updateMatrix();
                batchedProps.setMatrixAt(iid, dummy.matrix);
            }
            for (const ep of extraPropTransforms) {
                const gid = (ep.geo === bannerStripGeo) ? bnGid : ppGid;
                const iid = batchedProps.addInstance(gid);
                dummy.position.set(ep.x, ep.y, ep.z);
                dummy.rotation.set(0, ep.yaw || 0, 0);
                dummy.scale.set(1, 1, 1);
                dummy.updateMatrix();
                batchedProps.setMatrixAt(iid, dummy.matrix);
            }
            for (const bs of bladeSignTransforms) {
                const iid = batchedProps.addInstance(bnGid);
                dummy.position.set(bs.x, bs.y, bs.z);
                dummy.rotation.set(0, bs.yaw + Math.PI * 0.5, 0);
                dummy.scale.set(0.32, 0.72, 1.0);
                dummy.updateMatrix();
                batchedProps.setMatrixAt(iid, dummy.matrix);
            }
            if (erGid >= 0) {
                for (const er of eaveRafterTransforms) {
                    const iid = batchedProps.addInstance(erGid);
                    dummy.position.set(er.x, er.y, er.z);
                    dummy.rotation.set(0, er.yaw, 0);
                    dummy.scale.set(1, 1, 1);
                    dummy.updateMatrix();
                    batchedProps.setMatrixAt(iid, dummy.matrix);
                }
            }
            batchedProps.computeBoundingSphere();
            grp.add(batchedProps);
            grp._ownedDisposables.push(batchedProps);
        } else if (!useBatch && eaveRafterTransforms.length > 0 && eaveRafterGeo) {
            const supItems = eaveRafterTransforms.map((er) => ({ geo: eaveRafterGeo, x: er.x, y: er.y, z: er.z, yaw: er.yaw, sx: 1, sy: 1, sz: 1 }));
            const supMerged = mergeTransformedGeos(THREE, supItems);
            if (supMerged) {
                grp.add(new THREE.Mesh(supMerged, mats.windowFrameMat));
                grp._ownedDisposables.push(supMerged);
            }
        }

        // Warm weathered cedar notched log corners on FrogComposband cabins (matches frontier_cabin_bay palette)
        if (logCornerGeo && logCornerTransforms.length > 0 && typeof THREE.InstancedMesh === 'function') {
            if (!d3d._townFrontierCedarMat) {
                const cm = new THREE.MeshStandardMaterial({
                    color: 0xa68966,
                    map: d3d.doorTex || d3d.wallTex || null,
                    normalMap: d3d.treeBarkNormal || d3d.wallNormal || null,
                    roughness: 0.88,
                    metalness: 0.02,
                    vertexColors: true
                });
                cm._sharedMaterial = true;
                d3d._townFrontierCedarMat = cm;
            }
            const cedarMat = d3d._townFrontierCedarMat;
            const logInst = new THREE.InstancedMesh(logCornerGeo, cedarMat, logCornerTransforms.length);
            logInst.name = 'TownFrontierLogCorners';
            logInst.castShadow = false;
            logInst.receiveShadow = true;
            for (let i = 0; i < logCornerTransforms.length; i++) {
                const lc = logCornerTransforms[i];
                dummy.position.set(lc.x, lc.y, lc.z);
                dummy.rotation.set(0, lc.yaw, 0);
                dummy.scale.set(0.74, 1.0, 0.74);
                dummy.updateMatrix();
                logInst.setMatrixAt(i, dummy.matrix);
            }
            logInst.instanceMatrix.needsUpdate = true;
            grp.add(logInst);
            grp._ownedDisposables.push(logInst);
        }

        // Warm Textured Timber Shop Interior Alcove & Counter when standing inside a store
        if (shopInteriorTransforms.length > 0 && typeof THREE.BoxGeometry === 'function') {
            const intMat = d3d.shopFrameMaterial || mats.windowFrameMat || d3d.townTimberMaterial;
            if (intMat) {
                const intParts = [];
                const addAlcoveBox = (bx, by, bz, sx, sy, sz, rgb) => {
                    const bg = new THREE.BoxGeometry(sx, sy, sz);
                    bg.translate(bx, by, bz);
                    const g = bg.index ? bg.toNonIndexed() : bg;
                    if (g !== bg) bg.dispose();
                    const vc = g.attributes.position.count;
                    const cArr = new Float32Array(vc * 3);
                    for (let vi = 0; vi < vc; vi++) {
                        cArr[vi * 3] = rgb[0];
                        cArr[vi * 3 + 1] = rgb[1];
                        cArr[vi * 3 + 2] = rgb[2];
                    }
                    g.setAttribute('color', new THREE.BufferAttribute(cArr, 3));
                    intParts.push(g);
                };
                // Warm oak plank floor, paneled walls, ceiling coffer, left merchant counter, right display shelf & far-edge street portal
                addAlcoveBox(0, 0.015, 0, 1.92, 0.03, 1.92, [0.76, 0.60, 0.42]);
                addAlcoveBox(-0.92, wallH * 0.5, -0.02, 0.14, wallH, 1.88, [0.84, 0.70, 0.52]);
                addAlcoveBox(0.92, wallH * 0.5, -0.02, 0.14, wallH, 1.88, [0.84, 0.70, 0.52]);
                addAlcoveBox(0, wallH * 0.5, -0.92, 1.96, wallH, 0.14, [0.78, 0.64, 0.46]);
                addAlcoveBox(0, wallH - 0.14, 0, 1.96, 0.24, 1.94, [0.68, 0.54, 0.38]);
                addAlcoveBox(-0.68, 0.45, -0.10, 0.32, 0.90, 1.18, [0.74, 0.56, 0.38]);
                addAlcoveBox(-0.66, 0.93, -0.10, 0.38, 0.06, 1.24, [0.94, 0.80, 0.58]);
                addAlcoveBox(0.72, 0.44, -0.10, 0.24, 0.88, 1.16, [0.76, 0.58, 0.40]);
                addAlcoveBox(0.70, 0.90, -0.10, 0.28, 0.05, 1.20, [0.92, 0.78, 0.56]);
                addAlcoveBox(-0.84, 1.32, 0.89, 0.24, 2.64, 0.20, [0.82, 0.66, 0.46]);
                addAlcoveBox(0.84, 1.32, 0.89, 0.24, 2.64, 0.20, [0.82, 0.66, 0.46]);
                addAlcoveBox(0, 2.58, 0.89, 1.92, 0.36, 0.22, [0.80, 0.64, 0.44]);
                const alcoveGeo = typeof d3d._mergeBufferGeometries === 'function'
                    ? d3d._mergeBufferGeometries(intParts)
                    : intParts[0];
                for (const g of intParts) { if (g !== alcoveGeo && typeof g.dispose === 'function') g.dispose(); }
                if (alcoveGeo) {
                    const alcoveItems = shopInteriorTransforms.map((st) => ({ geo: alcoveGeo, x: st.x, y: st.y, z: st.z, yaw: st.yaw, sx: 1, sy: 1, sz: 1 }));
                    const mergedAlcoveGeo = mergeTransformedGeos(THREE, alcoveItems);
                    if (typeof alcoveGeo.dispose === 'function') alcoveGeo.dispose();
                    if (mergedAlcoveGeo) {
                        const alcoveMesh = new THREE.Mesh(mergedAlcoveGeo, intMat);
                        alcoveMesh.name = 'ShopInteriorAlcove';
                        alcoveMesh.receiveShadow = true;
                        grp.add(alcoveMesh);
                        grp._ownedDisposables.push(mergedAlcoveGeo);
                    }
                }
            }
            for (const st of shopInteriorTransforms) {
                d3d._townLanternSconces.push({ mountX: st.x, mountY: 2.15, mountZ: st.z, x: st.x, y: 2.15, z: st.z });
            }
        }

        // Single-Atlas Meshy Photoreal Town Architecture Batch (Angband Masonry & Frontier Log Cabins)
        if (kit && kit.mat && meshyPlacements.length > 0) {
            if (useBatch) {
                const usedKinds = new Set(meshyPlacements.map((p) => p.kind));
                let mVerts = 0;
                for (const k of usedKinds) {
                    if (kit.geos[k]) mVerts += vCount(kit.geos[k]);
                }
                if (mVerts > 0) {
                    const meshyBatch = new THREE.BatchedMesh(meshyPlacements.length, Math.max(64, mVerts), Math.max(64, mVerts * 2), kit.mat);
                    meshyBatch.name = 'TownMeshyArchBatch';
                    meshyBatch.castShadow = false;
                    meshyBatch.receiveShadow = true;
                    meshyBatch.perObjectFrustumCulled = true;
                    meshyBatch.sortObjects = false;
                    meshyBatch.renderOrder = -2;
                    const gids = {};
                    for (const k of usedKinds) {
                        if (kit.geos[k]) gids[k] = meshyBatch.addGeometry(kit.geos[k]);
                    }
                    const instCol = new THREE.Color();
                    for (const mp of meshyPlacements) {
                        const gid = gids[mp.kind];
                        if (gid === undefined) continue;
                        const iid = meshyBatch.addInstance(gid);
                        const instSx = (mp.kind === 'buttress') ? 0.76 : 1.0;
                        const instSy = (mp.kind === 'buttress') ? 0.80 : 1.0;
                        dummy.position.set(mp.x, mp.y, mp.z);
                        dummy.rotation.set(0, mp.yaw, 0);
                        dummy.scale.set(instSx, instSy, instSx);
                        dummy.updateMatrix();
                        meshyBatch.setMatrixAt(iid, dummy.matrix);
                        if (typeof meshyBatch.setColorAt === 'function') {
                            if (mp.kind === 'buttress') instCol.setRGB(0.68, 0.66, 0.62);
                            else if (mp.kind === 'shop') instCol.setRGB(0.88, 0.86, 0.82);
                            else if (mp.kind === 'gatehouse') instCol.setRGB(0.84, 0.83, 0.79);
                            else instCol.setRGB(0.88, 0.86, 0.83);
                            meshyBatch.setColorAt(iid, instCol);
                        }
                        if ((mp.kind === 'gatehouse' || mp.kind === 'shop') && Number.isFinite(mp.gx)) {
                            grp._occupancyEntries = grp._occupancyEntries || [];
                            grp._occupancyEntries.push({ kind: mp.kind, gx: mp.gx, gy: mp.gy, batch: meshyBatch, iid, visible: true });
                        }
                    }
                    meshyBatch.computeBoundingSphere();
                    grp.add(meshyBatch);
                    grp._ownedDisposables.push(meshyBatch);
                }
            } else {
                const mItems = [];
                for (const mp of meshyPlacements) {
                    if (kit.geos[mp.kind]) {
                        mItems.push({ geo: kit.geos[mp.kind], x: mp.x, y: mp.y, z: mp.z, yaw: mp.yaw, sx: 1, sy: 1, sz: 1 });
                    }
                }
                const mergedMeshy = mergeTransformedGeos(THREE, mItems);
                if (mergedMeshy) {
                    const meshyMesh = new THREE.Mesh(mergedMeshy, kit.mat);
                    meshyMesh.name = 'TownMeshyArchBatch';
                    meshyMesh.receiveShadow = true;
                    grp.add(meshyMesh);
                    grp._ownedDisposables.push(mergedMeshy);
                }
            }
        }

        // Living details on r187 (useBatch): Chimney smoke wisps & distant sky birds (0 textures; frozen when prefers-reduced-motion)
        const chimneyTopH = (kit && kit.geos.chimney) ? 1.40 : 0.85;
        d3d._townChimneyTops = chimneyTransforms.map((c) => ({ x: c.x, y: c.y + chimneyTopH, z: c.z }));
        d3d._townSmokeMesh = null;
        d3d._skyBirdsMesh = null;
        if (useBatch && typeof THREE.InstancedMesh === 'function' && d3d._townChimneyTops.length > 0 && typeof THREE.MeshBasicMaterial === 'function') {
            const smokeCount = Math.min(24, d3d._townChimneyTops.length * 3);
            const smokeGeo = (typeof THREE.IcosahedronGeometry === 'function')
                ? new THREE.IcosahedronGeometry(0.22, 1)
                : new THREE.BoxGeometry(0.28, 0.24, 0.28);
            const smokeMat = new THREE.MeshBasicMaterial({ color: 0xd8dce4, transparent: true, opacity: 0.24, depthWrite: false });
            const smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, smokeCount);
            smokeMesh.name = 'TownChimneySmoke';
            smokeMesh.frustumCulled = false;
            grp.add(smokeMesh);
            grp._ownedDisposables.push(smokeMesh, smokeGeo, smokeMat);
            d3d._townSmokeMesh = smokeMesh;
        }

        // Dispose temporary source geometries (BatchedMesh clones internally; !useBatch only keeps used gable roofCache entries).
        const usedGableGeos = new Set();
        if (!useBatch) {
            for (const rp of roofPlacements) {
                if (rp.roofKind === 'gable') {
                    usedGableGeos.add(rp.geo);
                    if (rp.gable && rp.gable.geo) usedGableGeos.add(rp.gable.geo);
                }
            }
        }
        const tempArchGeos = [hippedGeo, gambrelPair.roofGeo, gambrelPair.gableGeo, spirePair.roofGeo, spirePair.gableGeo, upperStoryGeo, (typeof createDormerGeometry === 'function' ? dormerGeo : null), pilasterGeo, gatehouseGeo, pavilionPostGeo, bannerStripGeo, shopBackGeo];
        for (const pair of roofCache.values()) {
            tempArchGeos.push(pair.roofGeo, pair.gableGeo);
        }
        for (const tg of tempArchGeos) {
            if (!tg) continue;
            if (usedGableGeos.has(tg)) grp._ownedDisposables.push(tg);
            else if (typeof tg.dispose === 'function') tg.dispose();
        }

        d3d.scene.add(grp);
        d3d._townArchGroup = grp;
        d3d._townArchSig = sig;
        grp._lastOccKey = '';
        syncTownOccupancyVisibility(d3d, curPx, curPy, curFeat);
        syncTownKitVisibility(d3d, Boolean(kit));
        syncOutdoorProps(d3d, map, w, h, depth);
        if (d3d.renderer && d3d.renderer.shadowMap && d3d.renderer.shadowMap.enabled) {
            d3d.renderer.shadowMap.needsUpdate = true;
        }
        syncTownKitVisibility(d3d, Boolean(kit));
        if (d3d._townSmokeMesh || d3d._skyBirdsMesh) {
            updateTownAmbientDetails(d3d, 0);
        }
        // Optional sculpted town street accents (market stalls in western towns; torii gates & stone lanterns in Hengband town)
        const townAccents = [];
        const nearPlayerOrStair = (tx, ty) => {
            if (Math.abs(tx - curPx) <= 2 && Math.abs(ty - curPy) <= 2) return true;
            return readRawFeat(d3d, map, tx, ty) === 6;
        };
        if (isEastern) {
            for (let gy = 1; gy < h - 1; gy++) {
                for (let gx = 1; gx < w - 1; gx++) {
                    if (readRawFeat(d3d, map, gx, gy) !== 6) continue;
                    const entryDir = [[0, 1, 0], [0, -1, Math.PI], [1, 0, Math.PI * 0.5], [-1, 0, -Math.PI * 0.5]].find(([dx, dy]) => isOpenStreet(gx + dx, gy + dy) && readRawFeat(d3d, map, gx + dx, gy + dy) !== 6);
                    if (entryDir) {
                        townAccents.push({
                            url: '/assets/models/kits/sengoku_shogunate/torii_arch.glb',
                            x: (gx + entryDir[0]) * cs, y: 0, z: (gy + entryDir[1]) * cs,
                            yaw: entryDir[2], scale: 0.72
                        });
                    }
                }
            }
            let lanternCount = 0;
            for (let ci = 0; ci < renderParcels.length && lanternCount < 10; ci++) {
                const cl = renderParcels[ci];
                if (cl.kind === 'fortress_wall') continue;
                for (let ti = 0; ti < cl.tiles.length && lanternCount < 10; ti++) {
                    const t = cl.tiles[ti];
                    if ((t.feat !== 21 && t.feat !== 22) || ((t.x + t.y) % 5) !== 0) continue;
                    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
                        const nx = t.x + sx, ny = t.y + sy;
                        if (isOpenStreet(nx, ny) && !nearPlayerOrStair(nx, ny) && !isSolidTile(t.x + sx, t.y) && !isSolidTile(t.x, t.y + sy)) {
                            townAccents.push({
                                url: '/assets/models/kits/fixtures/sengoku_stone_lantern.glb',
                                x: t.x * cs + sx * 1.12, y: 0, z: t.y * cs + sy * 1.12,
                                yaw: Math.atan2(sx, sy), scale: 0.92
                            });
                            lanternCount++;
                            break;
                        }
                    }
                }
            }
        } else {
            let stallCount = 0;
            for (let ci = 0; ci < renderParcels.length && stallCount < 8; ci++) {
                const cl = renderParcels[ci];
                if (cl.kind === 'fortress_wall') continue;
                for (let ti = 0; ti < cl.tiles.length && stallCount < 8; ti++) {
                    const t = cl.tiles[ti];
                    if ((t.feat !== 21 && t.feat !== 22) || ((t.x * 7 + t.y * 13) % 9) !== 0) continue;
                    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
                        const nx = t.x + dx, ny = t.y + dy;
                        if (readRawFeat(d3d, map, nx, ny) === 1 && !nearPlayerOrStair(nx, ny) && !isStoreFeat(t.feat)) {
                            townAccents.push({
                                url: '/assets/models/kits/town/shared/market_stall.glb',
                                x: t.x * cs + dx * 1.24, y: 0, z: t.y * cs + dy * 1.24,
                                yaw: Math.atan2(dx, dy), scale: 0.72
                            });
                            stallCount++;
                            break;
                        }
                    }
                }
            }
        }
        if (townAccents.length > 0) syncTownAccentGlbs(d3d, THREE, grp, townAccents);
        return true;
    }

    function updateTownAmbientDetails(d3d, timeSec) {
        if (!d3d || typeof THREE === 'undefined') return;
        if (d3d._townKitActive && d3d.terrainLabelsGroup && typeof d3d.terrainLabelsGroup.traverse === 'function') {
            d3d.terrainLabelsGroup.traverse((obj) => {
                if (obj && obj.name === 'StorefrontFasciaSign' && obj.position && obj.position.y < 3.0) {
                    obj.position.set(0, 3.24, 1.44);
                }
            });
        }
        const reduced = (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        const t = reduced ? 0.0 : (Number(timeSec) || 0.0);
        if (!d3d._townAmbDummy) d3d._townAmbDummy = new THREE.Object3D();
        const dummy = d3d._townAmbDummy;

        if (d3d._townSmokeMesh && Array.isArray(d3d._townChimneyTops) && d3d._townChimneyTops.length > 0) {
            const sm = d3d._townSmokeMesh;
            const tops = d3d._townChimneyTops;
            const cnt = sm.count;
            for (let i = 0; i < cnt; i++) {
                const ch = tops[i % tops.length];
                const ph = ((t * 0.22) + (i * 0.37)) % 1.0;
                const s = 0.75 + ph * 1.65;
                dummy.position.set(
                    ch.x + Math.sin(t * 0.7 + i) * 0.14 * ph + ph * 0.28,
                    ch.y + ph * 2.1,
                    ch.z + Math.cos(t * 0.6 + i) * 0.14 * ph
                );
                dummy.rotation.set(ph * 0.6, t * 0.3 + i, 0);
                dummy.scale.set(s * (1 - ph * 0.35), s * 0.85, s * (1 - ph * 0.35));
                dummy.updateMatrix();
                sm.setMatrixAt(i, dummy.matrix);
            }
            sm.instanceMatrix.needsUpdate = true;
        }
        if (d3d._skyBirdsMesh && d3d._skyBirdsMesh.visible !== false && d3d._skyBirdCenter) {
            const bm = d3d._skyBirdsMesh;
            const ctr = d3d._skyBirdCenter;
            const cnt = bm.count;
            for (let i = 0; i < cnt; i++) {
                const ang = t * (0.14 + (i % 3) * 0.03) + i * 0.92;
                const rad = 16.0 + (i % 4) * 5.5;
                const alt = 18.0 + (i % 3) * 3.5 + Math.sin(t * 0.5 + i) * 0.8;
                dummy.position.set(ctr.x + Math.cos(ang) * rad, alt, ctr.z + Math.sin(ang) * rad);
                dummy.rotation.set(0, -ang, Math.sin(t * 5.5 + i * 2.1) * 0.22);
                dummy.scale.set(1.0, 1.0, 1.0);
                dummy.updateMatrix();
                bm.setMatrixAt(i, dummy.matrix);
            }
            bm.instanceMatrix.needsUpdate = true;
        }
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
            { pos: [0, 0.03, 0.88], size: [1.56, 0.06, 0.24], color: trimStone },
            { pos: [0, 0.04, -0.46], size: [1.62, 0.10, 0.88], color: stoneCol },
            { pos: [-0.86, 1.24, 0.88], size: [0.24, 2.48, 0.22], color: trimStone },
            { pos: [0.86, 1.24, 0.88], size: [0.24, 2.48, 0.22], color: trimStone },
            { pos: [0, 2.54, 0.88], size: [1.96, 0.34, 0.24], color: keyCol },
            { pos: [0, 1.22, -0.95], size: [1.72, 2.44, 0.08], color: [0.76, 0.66, 0.54] }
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
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;
        ctx.scale(0.5, 0.5);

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
        rimGrad.addColorStop(0, '#cfa258');
        rimGrad.addColorStop(0.45, '#8f6629');
        rimGrad.addColorStop(1, '#4c3415');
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

    function ensureSignAtlas(d3d, THREE) {
        if (!d3d || !THREE) return null;
        if (d3d._storeSignAtlasCache) return d3d._storeSignAtlasCache;
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 1024;
        const ctx = canvas.getContext('2d');
        const tex = new THREE.CanvasTexture(canvas);
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        if (d3d.renderer && d3d.renderer.capabilities && typeof d3d.renderer.capabilities.getMaxAnisotropy === 'function') {
            const anisoCap = (d3d.renderBudget && d3d.renderBudget.anisotropy) || 4;
            tex.anisotropy = Math.min(anisoCap, Math.max(1, d3d.renderer.capabilities.getMaxAnisotropy()));
        }
        if (typeof THREE.SRGBColorSpace !== 'undefined') tex.colorSpace = THREE.SRGBColorSpace;
        else if (typeof THREE.sRGBEncoding !== 'undefined') tex.encoding = THREE.sRGBEncoding;
        const frameGeo = mergeColoredBoxDescriptors(THREE, [
            [0, 0, 0, 2.20, 0.32, 0.034, [0.49, 0.38, 0.15]],
            [0, 0, 0.008, 2.14, 0.28, 0.028, [0.15, 0.09, 0.05]]
        ]);
        frameGeo._sharedGeometry = true;
        const faceGeo = new THREE.PlaneGeometry(2.08, 0.26);
        faceGeo._sharedGeometry = true;
        const frameMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.38 });
        frameMat._sharedMaterial = true;
        d3d._storeSignAtlasCache = { canvas, ctx, tex, frameGeo, faceGeo, frameMat, rows: new Array(16).fill('') };
        return d3d._storeSignAtlasCache;
    }

    function createStorefrontSignGroup(d3d, THREE, text, pos, colorHex, storeIdx, subTitle, iconChar) {
        const atlas = ensureSignAtlas(d3d, THREE);
        if (!atlas || !atlas.ctx) return null;
        const row = Math.abs(Number(storeIdx) || 0) % 16;
        const rowKey = `${text}|${colorHex || ''}|${subTitle || ''}|${iconChar || ''}`;
        if (atlas.rows[row] !== rowKey) {
            atlas.rows[row] = rowKey;
            const ctx = atlas.ctx;
            ctx.save();
            ctx.clearRect(0, row * 64, 512, 64);
            ctx.translate(0, row * 64);
            ctx.scale(0.5, 0.5);
            const w = 1004, h = 116, x0 = 10, y0 = 6;
            const woodGrad = ctx.createLinearGradient(0, y0, 0, y0 + h);
            woodGrad.addColorStop(0, '#2c1c11');
            woodGrad.addColorStop(0.5, '#1d120a');
            woodGrad.addColorStop(1, '#120b06');
            ctx.fillStyle = woodGrad;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(x0, y0, w, h, 10);
            else ctx.rect(x0, y0, w, h);
            ctx.fill();
            ctx.strokeStyle = '#c89b3c';
            ctx.lineWidth = 4;
            ctx.strokeRect(x0 + 2, y0 + 2, w - 4, h - 4);
            ctx.strokeStyle = colorHex || '#f3d078';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(x0 + 8, y0 + 8, w - 16, h - 16);
            const cx = x0 + 60, cy = y0 + h / 2;
            ctx.fillStyle = '#150d08';
            ctx.beginPath();
            ctx.arc(cx, cy, 40, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = colorHex || '#e5b85c';
            ctx.lineWidth = 3;
            ctx.stroke();
            ctx.font = '38px "Segoe UI Symbol", "Noto Sans Symbols", serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = colorHex || '#ffd866';
            ctx.fillText(iconChar || '\u269c', cx, cy + 2);
            ctx.font = '700 44px "Cinzel", "Georgia", serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.96)';
            ctx.lineWidth = 6;
            ctx.strokeText(text, 558, y0 + 42, 810);
            ctx.fillStyle = '#fff9e6';
            ctx.fillText(text, 558, y0 + 42, 810);
            ctx.font = '600 22px "Cinzel", "Georgia", serif';
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.88)';
            ctx.lineWidth = 4;
            ctx.strokeText(subTitle || 'MERCHANT GUILD', 558, y0 + 88, 810);
            ctx.fillStyle = colorHex || '#ffd873';
            ctx.fillText(subTitle || 'MERCHANT GUILD', 558, y0 + 88, 810);
            ctx.restore();
            atlas.tex.needsUpdate = true;
        }
        const signGroup = new THREE.Group();
        signGroup.position.set(pos.x, 0, pos.z);
        signGroup.rotation.set(0, pos.yaw || 0, 0);
        signGroup.maxDist = 90.0;
        const signFaceMat = new THREE.MeshStandardMaterial({
            map: atlas.tex,
            color: 0xfff8eb,
            emissive: 0xffdf9e,
            emissiveMap: atlas.tex,
            emissiveIntensity: 0.72,
            roughness: 0.52,
            transparent: true,
            depthTest: true,
            depthWrite: true
        });
        signFaceMat.customProgramCacheKey = () => 'yasd_store_sign_atlas_v2';
        signFaceMat.onBeforeCompile = (shader) => {
            shader.uniforms.uSignRow = { value: row };
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nuniform float uSignRow;\nvarying vec2 vSignAtlasUv;')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSignAtlasUv = vec2(uv.x, ((15.0 - uSignRow) + uv.y) * 0.0625);');
            shader.fragmentShader = 'varying vec2 vSignAtlasUv;\n' + shader.fragmentShader
                .replace('#include <map_fragment>', '#ifdef USE_MAP\ndiffuseColor *= texture2D(map, vSignAtlasUv);\n#endif')
                .replace('#include <emissivemap_fragment>', '#ifdef USE_EMISSIVEMAP\ntotalEmissiveRadiance *= texture2D(emissiveMap, vSignAtlasUv).rgb;\n#endif');
        };
        signGroup._ownedSignMaterial = signFaceMat;
        signGroup._sharedAtlasTexture = true;
        const fasciaMount = new THREE.Group();
        fasciaMount.name = 'StorefrontFasciaSign';
        fasciaMount.position.set(0, (d3d && d3d._townKitActive) ? 3.22 : 2.65, (d3d && d3d._townKitActive) ? 1.46 : 1.045);
        fasciaMount.rotation.x = 0.02;
        const frameMesh = new THREE.Mesh(atlas.frameGeo, atlas.frameMat);
        const faceMesh = new THREE.Mesh(atlas.faceGeo, signFaceMat);
        faceMesh.position.set(0, 0, 0.024);
        fasciaMount.add(frameMesh, faceMesh);
        signGroup.add(fasciaMount);
        signGroup._ensureWayfinderLabel = () => {
            if (signGroup._wayfinderSprite) return signGroup._wayfinderSprite;
            const wfCanvas = document.createElement('canvas');
            wfCanvas.width = 512;
            wfCanvas.height = 96;
            const wfCtx = wfCanvas.getContext('2d');
            wfCtx.clearRect(0, 0, 512, 96);
            wfCtx.scale(0.5, 0.5);
            wfCtx.font = '800 84px "Cinzel", "Outfit", "Segoe UI", sans-serif';
            wfCtx.textAlign = 'center';
            wfCtx.textBaseline = 'middle';
            wfCtx.lineJoin = 'round';
            wfCtx.miterLimit = 2;
            wfCtx.strokeStyle = '#05070d';
            wfCtx.lineWidth = 11;
            wfCtx.strokeText(text, 512, 98, 980);
            wfCtx.strokeStyle = colorHex || '#f5d77f';
            wfCtx.lineWidth = 3.5;
            wfCtx.strokeText(text, 512, 98, 980);
            wfCtx.fillStyle = '#fffdf5';
            wfCtx.fillText(text, 512, 98, 980);
            const wfTex = new THREE.CanvasTexture(wfCanvas);
            wfTex.generateMipmaps = true;
            wfTex.minFilter = THREE.LinearMipmapLinearFilter;
            wfTex.magFilter = THREE.LinearFilter;
            if (typeof THREE.SRGBColorSpace !== 'undefined') wfTex.colorSpace = THREE.SRGBColorSpace;
            else if (typeof THREE.sRGBEncoding !== 'undefined') wfTex.encoding = THREE.sRGBEncoding;
            const wfMat = new THREE.SpriteMaterial({ map: wfTex, color: 0xffffff, transparent: true, depthTest: true, depthWrite: false, fog: false, opacity: 1.0 });
            const wfSprite = new THREE.Sprite(wfMat);
            wfSprite.name = 'StorefrontFloatingLabel';
            wfSprite.userData = { isFloatingStoreText: true };
            wfSprite.position.set(0, 4.10, 0.55);
            wfSprite.scale.set(3.8, 3.8 * 0.1875, 1.0);
            signGroup._wayfinderSprite = wfSprite;
            signGroup._wayfinderMat = wfMat;
            signGroup._ownedWayfinderTexture = wfTex;
            signGroup.add(wfSprite);
            return wfSprite;
        };
        if (typeof window !== 'undefined' && window.GRAPHICS_CONFIG && window.GRAPHICS_CONFIG.floatingStoreLabels === true) {
            signGroup._ensureWayfinderLabel();
        }
        return signGroup;
    }

    const FACADE_PALETTE_HEX = Object.freeze([0xc2b8a8, 0xb8ad9c, 0xa89f92, 0x9e9a94]);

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
        resolveTownKitFamily,
        computeTownClusters,
        prepareTownFacadeCache,
        buildTownArchitecture,
        disposeTownArchitecture,
        disposeTownKitState,
        syncTownSharedMaterials,
        updateTownAmbientDetails,
        createStorefrontSignGroup,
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
