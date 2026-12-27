/**
 * dungeon3d-foliage.js — Stylized Painterly Leaf-Card Trees (3 Species),
 * Synchronized Wind Sway + Depth-Match Shadows, and 3D Meadow Grass Carpet.
 *
 * Dual-runtime safe (Three.js r187 BatchedMesh + r128 merged static mesh).
 * Lazy zero-alloc when map has zero outdoor trees and zero outdoor grass.
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.Dungeon3DFoliage = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
    'use strict';

    const MIN_CANOPY_CLEARANCE_M = 2.30;

    function prefersReducedMotion() {
        try {
            return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        } catch (_) {
            return false;
        }
    }

    function isV2Compat() {
        const compat = root && root.Dungeon3DCompat;
        return Boolean(compat && typeof compat.isV2 === 'function' && compat.isV2(typeof THREE !== 'undefined' ? THREE : null));
    }

    function readFeat(d3d, map, x, y, w, h) {
        if (d3d && typeof d3d.getFeatAt === 'function') return d3d.getFeatAt(map, x, y);
        if (!map || !map.rows || x < 0 || x >= w || y < 0 || y >= h) return 0;
        const row = map.rows[y];
        if (!row || !row.f || x * 2 + 1 >= row.f.length) return 0;
        return parseInt(row.f.substr(x * 2, 2), 16) || 0;
    }

    function readGlyph(d3d, map, x, y) {
        if (d3d && typeof d3d.getGlyphAt === 'function') return d3d.getGlyphAt(map, x, y);
        return (map && map.rows && map.rows[y] && map.rows[y].g) ? (map.rows[y].g[x] || ' ') : ' ';
    }

    function hash2(x, y) {
        const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
        return n - Math.floor(n);
    }

    function ensureFoliageAtlas(d3d) {
        if (!d3d || typeof THREE === 'undefined') return null;
        const realmKey = String(d3d.realm || '').toLowerCase() === 'hengband' ? 'hengband' : 'wild';
        if (d3d._foliageAtlasTex && d3d._foliageAtlasRealm === realmKey) return d3d._foliageAtlasTex;
        if (typeof document === 'undefined' || typeof document.createElement !== 'function' || typeof THREE.CanvasTexture !== 'function') {
            return null;
        }
        if (d3d._foliageAtlasTex) {
            d3d._foliageAtlasTex._sharedTexture = false;
            if (typeof d3d._foliageAtlasTex.dispose === 'function') d3d._foliageAtlasTex.dispose();
            d3d._foliageAtlasTex = null;
        }

        const isSaver = Boolean(d3d.renderBudget && (d3d.renderBudget.tier === 'phone' || d3d.renderBudget.gpuTier === 'mobile-saver'));
        const canvas = document.createElement('canvas');
        const ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
        if (!ctx) return null;
        const hasScale = typeof ctx.scale === 'function';
        const size = (isSaver || !hasScale) ? 512 : 1024;
        canvas.width = size;
        canvas.height = size;
        ctx.clearRect(0, 0, size, size);
        ctx.save();
        if (hasScale && size !== 512) ctx.scale(size / 512, size / 512);

        const drawLeafBlob = (cx, cy, rx, ry, rot, fill, hi) => {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(rot);
            ctx.fillStyle = fill;
            ctx.beginPath();
            ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
            ctx.fill();
            if (hi) {
                ctx.fillStyle = hi;
                ctx.beginPath();
                ctx.ellipse(-rx * 0.16, -ry * 0.2, rx * 0.62, ry * 0.56, 0, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.restore();
        };

        const clampTo = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
        // Quadrant (0,0) UV u:[0..0.5], v:[0.5..1.0] -> Top-left canvas (8..246, 8..246): Oak Broadleaf Sprig
        for (let i = 0; i < 46; i++) {
            const ang = (i / 46) * Math.PI * 2 + (i % 3) * 0.25;
            const rad = 14 + ((i * 37) % 68);
            const px = clampTo(128 + Math.cos(ang) * rad * 0.94, 30, 224);
            const py = clampTo(128 + Math.sin(ang) * rad * 0.88, 30, 224);
            const dNorm = rad / 82;
            const fill = dNorm < 0.38 ? '#3b5c2b' : (dNorm < 0.72 ? '#59823c' : '#7aa44e');
            const hi = dNorm > 0.52 ? '#9cc46a' : null;
            drawLeafBlob(px, py, 19 + (i % 4) * 4, 13 + (i % 3) * 3, ang + 0.5, fill, hi);
        }

        // Quadrant (1,0) UV u:[0.5..1.0], v:[0.5..1.0] -> Top-right canvas (264..504, 8..246): Dense Layered Evergreen Boughs
        for (let b = 0; b < 32; b++) {
            const a = (b / 32) * Math.PI * 2 + (b % 2) * 0.14;
            const ringR = 10 + (b % 4) * 16;
            const bx = clampTo(384 + Math.cos(a) * ringR, 290, 478);
            const by = clampTo(128 + Math.sin(a) * ringR, 34, 222);
            const inner = ringR < 30;
            drawLeafBlob(bx, by, 21 + (b % 3) * 4, 11 + (b % 3) * 3, a, inner ? '#1d3826' : '#2f5638', inner ? null : '#4d7849');
        }

        // Quadrant (0,1) UV u:[0..0.5], v:[0..0.5] -> Bottom-left canvas (8..246, 264..504): Saturated Realm-Native Crown (Sakura in Hengband, Autumn Gold/Russet elsewhere)
        const isSakura = realmKey === 'hengband';
        for (let i = 0; i < 48; i++) {
            const ang = (i / 48) * Math.PI * 2 + 0.17 * i;
            const rad = 12 + ((i * 41) % 72);
            const px = clampTo(128 + Math.cos(ang) * rad * 0.92, 30, 224);
            const py = clampTo(384 + Math.sin(ang) * rad * 0.88, 286, 480);
            const inner = rad < 36;
            const fill = isSakura ? (inner ? '#8c3d55' : '#bf627e') : (inner ? '#663a18' : '#965d29');
            const hi = inner ? null : (isSakura ? '#dc8aa4' : '#be823d');
            drawLeafBlob(px, py, 17 + (i % 4) * 3, 13 + (i % 3) * 3, ang, fill, hi);
        }

        // Quadrant (1,1) UV u:[0.5..1.0], v:[0..0.5] -> Bottom-right canvas (264..504, 264..504): Soft Meadow Grass & Clover Carpet matched to turf root tone
        for (let g = 0; g < 24; g++) {
            const bx = clampTo(274 + g * 9.4 + ((g % 3) - 1) * 3.5, 270, 496);
            const h = 86 + ((g * 37) % 108);
            const lean = ((g % 7) - 3) * 14;
            const wBase = 8 + (g % 3) * 2;
            const grad = ctx.createLinearGradient(bx, 504, bx + lean, 504 - h);
            grad.addColorStop(0.0, '#4d642e');
            grad.addColorStop(0.45, '#64803a');
            grad.addColorStop(1.0, '#8da64d');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.moveTo(bx - wBase * 0.5, 504);
            ctx.quadraticCurveTo(bx - wBase * 0.2 + lean * 0.45, 504 - h * 0.55, bx + lean, 504 - h);
            ctx.quadraticCurveTo(bx + wBase * 0.25 + lean * 0.45, 504 - h * 0.52, bx + wBase * 0.5, 504);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();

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
        tex._sharedTexture = true;
        tex.needsUpdate = true;
        if (d3d.renderer && typeof d3d.renderer.initTexture === 'function') {
            try { d3d.renderer.initTexture(tex); } catch (_) {}
        }
        d3d._foliageAtlasTex = tex;
        d3d._foliageAtlasRealm = realmKey;
        return tex;
    }

    function pushQuadWithQuadUv(pos, norm, uv, col, center, w, h, yaw, pitch, quadU0, quadV0, quadU1, quadV1, normBiasY) {
        const hw = w * 0.5, hh = h * 0.5;
        const corners = [[-hw, -hh, 0], [hw, -hh, 0], [hw, hh, 0], [-hw, hh, 0]];
        const uvs = [[quadU0, quadV0], [quadU1, quadV0], [quadU1, quadV1], [quadU0, quadV1]];
        const cp = Math.cos(pitch), sp = Math.sin(pitch);
        const cy = Math.cos(yaw), sy = Math.sin(yaw);
        const xf = (x, y, z) => {
            const y1 = y * cp - z * sp, z1 = y * sp + z * cp;
            const x2 = x * cy + z1 * sy, z2 = -x * sy + z1 * cy;
            return [center[0] + x2, center[1] + y1, center[2] + z2];
        };
        const worldPts = corners.map((c) => xf(c[0], c[1], c[2]));
        const nx0 = -Math.sin(pitch) * Math.sin(yaw);
        const ny0 = Math.cos(pitch);
        const nz0 = -Math.sin(pitch) * Math.cos(yaw);
        const bx = nx0 * 0.45, by = normBiasY + ny0 * 0.35, bz = nz0 * 0.45;
        const bl = Math.hypot(bx, by, bz) || 1;
        const fn = [bx / bl, by / bl, bz / bl];
        const tris = [0, 1, 2, 0, 2, 3];
        for (const ti of tris) {
            const p = worldPts[ti];
            const py = Math.max(MIN_CANOPY_CLEARANCE_M, p[1]);
            pos.push(p[0], py, p[2]);
            norm.push(fn[0], fn[1], fn[2]);
            uv.push(uvs[ti][0], uvs[ti][1]);
            if (col) {
                const rad = Math.min(1.0, Math.hypot(p[0], p[2]) / 1.45);
                const hMix = Math.max(0.0, Math.min(1.0, (py - MIN_CANOPY_CLEARANCE_M) / 2.2));
                const shade = Math.min(0.94, (0.66 + 0.28 * hMix) * (0.86 + 0.14 * rad));
                col.push(shade, shade, shade);
            }
        }
    }

    function buildSpeciesCanopyGeo(speciesIdx) {
        const pos = [], norm = [], uv = [], col = [];
        if (speciesIdx === 1) {
            // Pine: tiered evergreen conifer skirt >= 2.30m up to 4.95m (top-right UV)
            const tiers = [
                { y: 2.75, r: 0.72, n: 6, w: 1.55, h: 1.08, pitch: 0.45 },
                { y: 3.50, r: 0.50, n: 5, w: 1.25, h: 0.96, pitch: 0.42 },
                { y: 4.30, r: 0.24, n: 4, w: 0.92, h: 0.85, pitch: 0.35 }
            ];
            for (let t = 0; t < tiers.length; t++) {
                const tr = tiers[t];
                for (let i = 0; i < tr.n; i++) {
                    const ang = (i / tr.n) * Math.PI * 2 + t * 0.48;
                    const cx = Math.cos(ang) * tr.r;
                    const cz = Math.sin(ang) * tr.r;
                    pushQuadWithQuadUv(pos, norm, uv, col, [cx, tr.y, cz], tr.w, tr.h, ang + Math.PI * 0.5, tr.pitch, 0.53, 0.53, 0.97, 0.97, 0.72);
                }
            }
        } else if (speciesIdx === 2) {
            // Cherry / Maple: layered airy horizontal blossom clouds >= 2.30m (bottom-left UV)
            const cards = [
                [0, 3.55, 0, 1.95, 1.35, 0.2, 0.95],
                [-0.78, 3.05, 0.32, 1.65, 1.15, 0.8, 0.85],
                [0.82, 3.12, -0.24, 1.60, 1.15, 2.2, 0.85],
                [0.12, 3.02, 0.78, 1.58, 1.10, 1.5, 0.88],
                [-0.22, 2.98, -0.78, 1.55, 1.10, 3.9, 0.88],
                [-0.45, 3.45, -0.45, 1.38, 1.05, 1.1, 0.72],
                [0.48, 3.48, 0.46, 1.38, 1.05, 2.7, 0.72],
                [0, 3.92, 0, 1.35, 1.05, 0.6, 1.15]
            ];
            for (const c of cards) {
                pushQuadWithQuadUv(pos, norm, uv, col, [c[0], c[1], c[2]], c[3], c[4], c[5], c[6], 0.03, 0.03, 0.47, 0.47, 0.78);
            }
        } else {
            // Oak / Broadleaf: lush painterly umbrella crown >= 2.30m (top-left UV)
            const ringN = 8;
            for (let i = 0; i < ringN; i++) {
                const ang = (i / ringN) * Math.PI * 2;
                const r = 0.66 + (i & 1) * 0.20;
                const y = 3.02 + (i % 3) * 0.22;
                pushQuadWithQuadUv(pos, norm, uv, col, [Math.cos(ang) * r, y, Math.sin(ang) * r], 1.65, 1.28, ang + 0.4, 0.58 + (i & 1) * 0.32, 0.03, 0.53, 0.47, 0.97, 0.75);
            }
            for (let i = 0; i < 4; i++) {
                const ang = (i / 4) * Math.PI * 2 + 0.35;
                pushQuadWithQuadUv(pos, norm, uv, col, [Math.cos(ang) * 0.32, 3.72, Math.sin(ang) * 0.32], 1.50, 1.20, ang, 0.95, 0.03, 0.53, 0.47, 0.97, 0.85);
            }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        geo.computeBoundingSphere();
        return geo;
    }

    function buildFarCanopyGeo(speciesIdx) {
        const pos = [], norm = [], uv = [], col = [];
        const q = speciesIdx === 1 ? [0.53, 0.53, 0.97, 0.97] : (speciesIdx === 2 ? [0.03, 0.03, 0.47, 0.47] : [0.03, 0.53, 0.47, 0.97]);
        const cw = speciesIdx === 1 ? 2.75 : 3.05;
        const ch = speciesIdx === 1 ? 2.35 : 2.10;
        const cy = speciesIdx === 1 ? 3.50 : 3.35;
        for (let i = 0; i < 4; i++) {
            const ang = (i / 4) * Math.PI;
            pushQuadWithQuadUv(pos, norm, uv, col, [0, cy, 0], cw, ch, ang, 0.18, q[0], q[1], q[2], q[3], 0.78);
        }
        pushQuadWithQuadUv(pos, norm, uv, col, [0, cy - 0.12, 0], cw * 1.02, cw * 1.02, 0.2, 1.32, q[0], q[1], q[2], q[3], 0.80);
        pushQuadWithQuadUv(pos, norm, uv, col, [0, cy + 0.58, 0], cw * 0.82, cw * 0.82, 0.85, 1.24, q[0], q[1], q[2], q[3], 0.94);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        geo.computeBoundingSphere();
        return geo;
    }

    function pushTrunkSegment(pos, norm, uv, col, rings, segs) {
        const ringCols = [], stride = segs + 1;
        let cumV = 0;
        for (let k = 0; k < rings.length; k++) {
            const pt = rings[k], prev = rings[Math.max(0, k - 1)], next = rings[Math.min(rings.length - 1, k + 1)];
            if (k > 0) cumV += Math.hypot(pt.x - prev.x, pt.y - prev.y, pt.z - prev.z) * 1.4;
            let tx = next.x - prev.x, ty = next.y - prev.y, tz = next.z - prev.z;
            const tl = Math.hypot(tx, ty, tz) || 1;
            tx /= tl; ty /= tl; tz /= tl;
            const rxRef = Math.abs(tz) > 0.9 ? 1 : 0, rzRef = Math.abs(tz) > 0.9 ? 0 : 1;
            let ux = -rzRef * ty, uy = rzRef * tx - rxRef * tz, uz = rxRef * ty;
            const ul = Math.hypot(ux, uy, uz) || 1;
            ux /= ul; uy /= ul; uz /= ul;
            const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
            const row = [];
            for (let i = 0; i <= segs; i++) {
                const a = (i / segs) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
                const nx = ca * ux + sa * vx, ny = ca * uy + sa * vy, nz = ca * uz + sa * vz;
                row.push({ p: [pt.x + nx * pt.r, pt.y + ny * pt.r, pt.z + nz * pt.r], n: [nx, ny, nz], u: i / segs, v: cumV, ao: pt.ao });
            }
            ringCols.push(row);
        }
        for (let k = 0; k < rings.length - 1; k++) {
            for (let i = 0; i < segs; i++) {
                const a = ringCols[k][i], b = ringCols[k][i + 1], c = ringCols[k + 1][i], d = ringCols[k + 1][i + 1];
                for (const vert of [a, b, d, a, d, c]) {
                    pos.push(vert.p[0], vert.p[1], vert.p[2]);
                    norm.push(vert.n[0], vert.n[1], vert.n[2]);
                    uv.push(vert.u, vert.v);
                    col.push(vert.ao, vert.ao * 0.96, vert.ao * 0.92);
                }
            }
        }
    }

    function buildTrunkGeo(farLod) {
        const pos = [], norm = [], uv = [], col = [];
        if (farLod) {
            pushTrunkSegment(pos, norm, uv, col, [
                { x: 0, y: -0.18, z: 0, r: 0.30, ao: 0.56 },
                { x: 0, y: 1.25, z: 0, r: 0.17, ao: 0.84 },
                { x: 0, y: 2.88, z: 0, r: 0.08, ao: 0.78 }
            ], 5);
        } else {
            pushTrunkSegment(pos, norm, uv, col, [
                { x: 0.0, y: -0.18, z: 0.0, r: 0.34, ao: 0.50 },
                { x: 0.02, y: 0.42, z: 0.01, r: 0.165, ao: 0.74 },
                { x: -0.02, y: 1.25, z: 0.02, r: 0.125, ao: 0.86 },
                { x: 0.01, y: 2.08, z: -0.01, r: 0.088, ao: 0.90 },
                { x: -0.01, y: 2.95, z: 0.01, r: 0.048, ao: 0.82 }
            ], 6);
            for (let b = 0; b < 4; b++) {
                const ang = b * 1.5708 + 0.42, dx = Math.cos(ang), dz = Math.sin(ang);
                pushTrunkSegment(pos, norm, uv, col, [
                    { x: 0.0, y: 1.65 + (b % 2) * 0.14, z: 0.0, r: 0.068, ao: 0.74 },
                    { x: dx * 0.38, y: 2.20 + b * 0.04, z: dz * 0.38, r: 0.044, ao: 0.84 },
                    { x: dx * 0.70, y: 2.75 + (b % 2) * 0.08, z: dz * 0.70, r: 0.020, ao: 0.78 }
                ], 4);
            }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        geo.computeBoundingSphere();
        return geo;
    }

    function buildGrassTuftGeo() {
        const pos = [], norm = [], uv = [];
        const planes = [
            [0, 0.19, 0, 1.05, 0.38, 0.0, 0.22],
            [0, 0.19, 0, 1.05, 0.38, Math.PI * 0.52, -0.22],
            [0.14, 0.17, 0.10, 0.88, 0.34, Math.PI * 0.25, 0.24]
        ];
        const tris = [0, 1, 2, 0, 2, 3];
        for (const [cx, cy, cz, w, h, yaw, pitch] of planes) {
            const hw = w * 0.5, hh = h * 0.5;
            const corners = [[-hw, -hh, 0], [hw, -hh, 0], [hw, hh, 0], [-hw, hh, 0]];
            const uvs = [[0.52, 0.02], [0.98, 0.02], [0.98, 0.48], [0.52, 0.48]];
            const cp = Math.cos(pitch), sp = Math.sin(pitch);
            const cyw = Math.cos(yaw), syw = Math.sin(yaw);
            for (const ti of tris) {
                const c = corners[ti];
                const y1 = c[1] * cp - c[2] * sp, z1 = c[1] * sp + c[2] * cp;
                const x2 = c[0] * cyw + z1 * syw, z2 = -c[0] * syw + z1 * cyw;
                pos.push(cx + x2, cy + y1 - 0.04, cz + z2);
                norm.push(0, 1, 0);
                uv.push(uvs[ti][0], uvs[ti][1]);
            }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.computeBoundingSphere();
        return geo;
    }

    function applyWindShader(mat, uTimeObj, swayMinY, ampScale) {
        if (!mat) return;
        mat.userData = mat.userData || {};
        mat.userData.uFoliageTime = uTimeObj;
        mat.customProgramCacheKey = () => `yasd_foliage_wind_${swayMinY}`;
        mat.onBeforeCompile = (shader) => {
            shader.uniforms.uFoliageTime = uTimeObj;
            shader.vertexShader = 'uniform float uFoliageTime;\n' + shader.vertexShader.replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
                float ySwayW = clamp((position.y - ${swayMinY.toFixed(2)}) * 0.45, 0.0, 1.0);
                float yWindPh = position.x * 1.3 + position.z * 1.1;
                transformed.x += sin(uFoliageTime * 1.85 + yWindPh) * cos(uFoliageTime * 0.92 + position.z * 0.7) * ${ampScale.toFixed(4)} * ySwayW;
                transformed.z += cos(uFoliageTime * 1.50 + yWindPh) * ${(ampScale * 0.72).toFixed(4)} * ySwayW;`
            );
        };
    }

    function ensureFoliageMaterials(d3d, tex) {
        if (d3d._foliageMats) {
            if (d3d._foliageMats.treeMat && d3d._foliageMats.treeMat.map !== tex) {
                d3d._foliageMats.treeMat.map = tex;
                d3d._foliageMats.treeMat.needsUpdate = true;
            }
            if (d3d._foliageMats.treeDepthMat && d3d._foliageMats.treeDepthMat.map !== tex) {
                d3d._foliageMats.treeDepthMat.map = tex;
                d3d._foliageMats.treeDepthMat.needsUpdate = true;
            }
            if (d3d._foliageMats.grassMat && d3d._foliageMats.grassMat.map !== tex) {
                d3d._foliageMats.grassMat.map = tex;
                d3d._foliageMats.grassMat.needsUpdate = true;
            }
            return d3d._foliageMats;
        }
        const uTime = { value: 0.0 };
        const useA2C = isV2Compat() && Boolean(d3d.renderer && d3d.renderer.capabilities && d3d.renderer.capabilities.isWebGL2);
        const treeMat = new THREE.MeshStandardMaterial({
            map: tex,
            color: 0xc2c6b8,
            alphaTest: useA2C ? 0.38 : 0.45,
            alphaToCoverage: useA2C,
            side: THREE.DoubleSide,
            roughness: 0.94,
            metalness: 0.0,
            envMapIntensity: 0.25,
            vertexColors: true
        });
        applyWindShader(treeMat, uTime, 2.15, 0.085);

        let treeDepthMat = null;
        if (typeof THREE.MeshDepthMaterial === 'function') {
            treeDepthMat = new THREE.MeshDepthMaterial({
                depthPacking: THREE.RGBADepthPacking,
                map: tex,
                alphaTest: 0.45,
                side: THREE.DoubleSide
            });
            applyWindShader(treeDepthMat, uTime, 2.15, 0.085);
        }

        const trunkMat = d3d.treeTrunkMat || new THREE.MeshStandardMaterial({
            color: 0x5c4a38,
            roughness: 0.92,
            metalness: 0.0,
            vertexColors: true
        });
        trunkMat._foliageFallback = (trunkMat !== d3d.treeTrunkMat);

        const grassMat = new THREE.MeshStandardMaterial({
            map: tex,
            color: 0xc4cca8,
            alphaTest: useA2C ? 0.28 : 0.46,
            alphaToCoverage: useA2C,
            side: THREE.DoubleSide,
            roughness: 0.95,
            metalness: 0.0,
            envMapIntensity: 0.22
        });
        applyWindShader(grassMat, uTime, 0.02, 0.055);

        d3d._foliageMats = { treeMat, treeDepthMat, trunkMat, grassMat, uTime };
        return d3d._foliageMats;
    }

    function mergeTreeStaticR128(THREE, geosBySpecies, placements, useColorAttr = true) {
        const pos = [], norm = [], uv = [], col = [];
        const dummy = new THREE.Object3D();
        const mat4 = new THREE.Matrix4();
        const vec = new THREE.Vector3();
        const nVec = new THREE.Vector3();
        const nMat = new THREE.Matrix3();
        for (const tr of placements) {
            const g = geosBySpecies[tr.species];
            if (!g) continue;
            const pArr = g.attributes.position.array;
            const nArr = g.attributes.normal.array;
            const uArr = g.attributes.uv.array;
            const cArr = g.attributes.color ? g.attributes.color.array : null;
            dummy.position.set(tr.x, tr.y, tr.z);
            dummy.rotation.set(0, tr.yaw, 0);
            dummy.scale.set(tr.s, tr.s, tr.s);
            dummy.updateMatrix();
            mat4.copy(dummy.matrix);
            nMat.getNormalMatrix(mat4);
            const cnt = pArr.length / 3;
            for (let i = 0; i < cnt; i++) {
                vec.set(pArr[i * 3], pArr[i * 3 + 1], pArr[i * 3 + 2]).applyMatrix4(mat4);
                nVec.set(nArr[i * 3], nArr[i * 3 + 1], nArr[i * 3 + 2]).applyMatrix3(nMat).normalize();
                pos.push(vec.x, vec.y, vec.z);
                norm.push(nVec.x, nVec.y, nVec.z);
                uv.push(uArr[i * 2], uArr[i * 2 + 1]);
                if (useColorAttr) {
                    const cr = cArr ? cArr[i * 3] : 1, cg = cArr ? cArr[i * 3 + 1] : 1, cb = cArr ? cArr[i * 3 + 2] : 1;
                    col.push(tr.r * cr, tr.g * cg, tr.b * cb);
                }
            }
        }
        const merged = new THREE.BufferGeometry();
        merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        merged.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
        merged.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        if (useColorAttr) merged.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        merged.computeBoundingSphere();
        return merged;
    }

    function clearFoliage(d3d) {
        if (!d3d) return;
        d3d._foliageHasTrees = false;
        d3d._foliageSig = '';
        d3d._foliageAnchorKey = '';
        if (d3d.treeTrunkMesh) {
            d3d.treeTrunkMesh.visible = (d3d.treeTrunkMesh.count || 0) > 0;
        }
        if (!d3d._foliageGroup) return;
        const grp = d3d._foliageGroup;
        if (grp.parent) grp.parent.remove(grp);
        grp.traverse((c) => {
            if (c.geometry && typeof c.geometry.dispose === 'function') c.geometry.dispose();
            if (c.userData && c.userData._ownedMat && typeof c.userData._ownedMat.dispose === 'function') c.userData._ownedMat.dispose();
        });
        d3d._foliageGroup = null;
    }

    function updateOutdoorFoliage(d3d, map, w, h, outdoors, biome, px, py, maxTileDistSq) {
        if (!d3d || !d3d.scene || typeof THREE === 'undefined' || !outdoors || !map || !Array.isArray(map.rows)) {
            clearFoliage(d3d);
            return false;
        }
        const cs = d3d.cellSize || 2.0;
        const realm = String(d3d.realm || 'angband').toLowerCase();
        const isHeng = realm === 'hengband';
        const isSilq = realm === 'silq';
        const isFrog = realm === 'frogcomposband';
        const tier = (d3d.renderBudget && d3d.renderBudget.tier) || 'desktop';
        const gpuTier = String((d3d.renderBudget && d3d.renderBudget.gpuTier) || '').toLowerCase();
        const isLow = tier === 'phone' || gpuTier === 'mobile-saver';
        const effMaxDistSq = isLow ? 900 : 1600;
        const hasCenter = Number.isFinite(px) && Number.isFinite(py);
        let anchorX = px, anchorY = py;
        if (hasCenter) {
            const aKey = `${realm}|${w}x${h}`;
            if (d3d._foliageAnchorKey !== aKey ||
                !Number.isFinite(d3d._foliageAnchorX) || !Number.isFinite(d3d._foliageAnchorY) ||
                Math.abs(px - d3d._foliageAnchorX) > 16 || Math.abs(py - d3d._foliageAnchorY) > 16) {
                d3d._foliageAnchorX = Math.round(px);
                d3d._foliageAnchorY = Math.round(py);
                d3d._foliageAnchorKey = aKey;
            }
            anchorX = d3d._foliageAnchorX;
            anchorY = d3d._foliageAnchorY;
        }
        const sig = `${realm}|${w}x${h}|${hasCenter ? `${anchorX},${anchorY}` : 'all'}|${effMaxDistSq}|${isLow ? 1 : 0}|${map.rows.length}`;
        if (d3d._foliageGroup && d3d._foliageSig === sig) {
            if (d3d._foliageHasTrees && d3d.treeTrunkMesh) d3d.treeTrunkMesh.visible = false;
            return Boolean(d3d._foliageHasTrees);
        }

        const grassStep = isLow ? 2 : 1;
        const grassMax = isLow ? 160 : 800;
        const trees = [];
        const aoSpots = [];
        const grassCoords = [];
        const OutMod = (root && root.Dungeon3DOutdoor) || (typeof Dungeon3DOutdoor !== 'undefined' ? Dungeon3DOutdoor : null);

        const isTreeTile = (tx, ty) => {
            if (tx < 0 || tx >= w || ty < 0 || ty >= h) return true;
            const nf = readFeat(d3d, map, tx, ty, w, h);
            return nf === 25 || (nf === 24 && readGlyph(d3d, map, tx, ty) === 'T');
        };

        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                let d2 = 0;
                if (hasCenter) {
                    const dx = x - anchorX, dy = y - anchorY;
                    d2 = dx * dx + dy * dy;
                    if (d2 > effMaxDistSq) continue;
                }
                const f = readFeat(d3d, map, x, y, w, h);
                const g = readGlyph(d3d, map, x, y);
                if (f === 25 || (f === 24 && g === 'T')) {
                    let interiorScale = 1.0;
                    if (hasCenter && d2 > 324 && isTreeTile(x - 1, y) && isTreeTile(x + 1, y) && isTreeTile(x, y - 1) && isTreeTile(x, y + 1)) {
                        if (((x + y) & 1) !== 0) continue;
                        interiorScale = 1.16;
                    }
                    const j = hash2(x, y);
                    const ox = (j - 0.5) * 0.36;
                    const oz = (hash2(y, x) - 0.5) * 0.36;
                    const wx = x * cs + ox, wz = y * cs + oz;
                    const relY = OutMod ? OutMod.sampleReliefY(d3d, wx, wz) : 0.0;
                    const spHash = Math.abs(x * 73 + y * 137) % 100;
                    let species = 0;
                    let rgb = [0.92, 0.96, 0.86];
                    if (isHeng) {
                        species = spHash < 40 ? 2 : (spHash < 72 ? 1 : 0);
                        rgb = species === 2 ? [0.92, 0.84, 0.88] : [0.76, 0.84, 0.78];
                    } else if (isSilq) {
                        species = 1;
                        rgb = [0.66, 0.76, 0.84];
                    } else if (isFrog) {
                        species = spHash < 24 ? 2 : (spHash < 62 ? 0 : 1);
                        rgb = species === 2
                            ? ((spHash & 1) ? [0.96, 0.88, 0.76] : [0.82, 0.68, 0.56])
                            : [0.76, 0.84, 0.70];
                    } else {
                        species = spHash < 42 ? 1 : 0;
                        rgb = [0.78, 0.86, 0.72];
                    }
                    trees.push({
                        species, d2,
                        x: wx, y: relY, z: wz,
                        yaw: j * Math.PI * 2,
                        s: (0.88 + (spHash % 7) * 0.045) * interiorScale,
                        r: rgb[0], g: rgb[1], b: rgb[2]
                    });
                } else if (f === 26 && grassCoords.length < grassMax && ((x + y) % grassStep === 0)) {
                    if (hasCenter && d2 > 676) continue;
                    const wx = x * cs, wz = y * cs;
                    const relY = OutMod ? OutMod.sampleReliefY(d3d, wx, wz) : 0.0;
                    grassCoords.push({ x: wx, y: relY - 0.045, z: wz, j: hash2(x * 3, y * 5) });
                }
            }
        }

        const maxTrees = isLow ? 360 : 950;
        if (trees.length > maxTrees) {
            trees.sort((a, b) => a.d2 - b.d2);
            trees.length = maxTrees;
        }

        // Strict zero-alloc contract in tree-less & grass-less scenes (e.g. Angband Town cobbles)
        if (trees.length === 0 && grassCoords.length === 0) {
            clearFoliage(d3d);
            return false;
        }
        clearFoliage(d3d);
        if (hasCenter) {
            d3d._foliageAnchorX = Math.round(anchorX);
            d3d._foliageAnchorY = Math.round(anchorY);
            d3d._foliageAnchorKey = `${realm}|${w}x${h}`;
        }

        const tex = ensureFoliageAtlas(d3d);
        if (!tex) return false;
        const fm = ensureFoliageMaterials(d3d, tex);
        const grp = new THREE.Group();
        grp.name = 'OutdoorFoliageGroup';
        const dummy = new THREE.Object3D();
        const ultraCast = gpuTier === 'ultra';

        if (trees.length > 0) {
            const g0 = buildSpeciesCanopyGeo(0), g1 = buildSpeciesCanopyGeo(1), g2 = buildSpeciesCanopyGeo(2);
            const f0 = buildFarCanopyGeo(0), f1 = buildFarCanopyGeo(1), f2 = buildFarCanopyGeo(2);
            const tNear = buildTrunkGeo(false), tFar = buildTrunkGeo(true);
            const useBatch = isV2Compat() && typeof THREE.BatchedMesh === 'function';
            if (useBatch) {
                const canopyGeos = [g0, g1, g2, f0, f1, f2];
                const maxV = canopyGeos.reduce((acc, g) => acc + g.attributes.position.count, 0);
                const batch = new THREE.BatchedMesh(trees.length, maxV, maxV * 2, fm.treeMat);
                batch.name = 'OutdoorFoliageBatchedTrees';
                batch.castShadow = ultraCast;
                batch.receiveShadow = true;
                batch.perObjectFrustumCulled = true;
                batch.sortObjects = false;
                if (ultraCast && fm.treeDepthMat) batch.customDepthMaterial = fm.treeDepthMat;
                const gids = canopyGeos.map((g) => batch.addGeometry(g));

                const tMaxV = tNear.attributes.position.count + tFar.attributes.position.count;
                const trunkBatch = new THREE.BatchedMesh(trees.length, tMaxV, tMaxV * 2, fm.trunkMat);
                trunkBatch.name = 'OutdoorFoliageTreeTrunks';
                trunkBatch.castShadow = ultraCast;
                trunkBatch.receiveShadow = true;
                trunkBatch.perObjectFrustumCulled = true;
                trunkBatch.sortObjects = false;
                const tNearGid = trunkBatch.addGeometry(tNear);
                const tFarGid = trunkBatch.addGeometry(tFar);

                const cObj = new THREE.Color();
                const barkCol = new THREE.Color(0.32, 0.24, 0.16);
                for (const tr of trees) {
                    const isFar = hasCenter && tr.d2 > 361;
                    dummy.position.set(tr.x, tr.y, tr.z);
                    dummy.rotation.set(0, tr.yaw, 0);
                    dummy.scale.set(tr.s, tr.s, tr.s);
                    dummy.updateMatrix();

                    const iid = batch.addInstance(gids[tr.species + (isFar ? 3 : 0)]);
                    batch.setMatrixAt(iid, dummy.matrix);
                    cObj.setRGB(tr.r, tr.g, tr.b);
                    batch.setColorAt(iid, cObj);

                    const tid = trunkBatch.addInstance(isFar ? tFarGid : tNearGid);
                    trunkBatch.setMatrixAt(tid, dummy.matrix);
                    if (typeof trunkBatch.setColorAt === 'function') trunkBatch.setColorAt(tid, barkCol);
                }
                if (typeof batch.computeBoundingBox === 'function') batch.computeBoundingBox();
                batch.computeBoundingSphere();
                if (typeof trunkBatch.computeBoundingBox === 'function') trunkBatch.computeBoundingBox();
                trunkBatch.computeBoundingSphere();
                grp.add(trunkBatch);
                grp.add(batch);
                for (const g of canopyGeos) g.dispose();
                tNear.dispose(); tFar.dispose();
            } else {
                const mergedTreeGeo = mergeTreeStaticR128(THREE, [g0, g1, g2], trees, true);
                const treeMatV = fm.treeMat.clone();
                treeMatV.vertexColors = true;
                applyWindShader(treeMatV, fm.uTime, 2.15, 0.085);
                const mesh = new THREE.Mesh(mergedTreeGeo, treeMatV);
                mesh.name = 'OutdoorFoliageMergedTrees';
                mesh.castShadow = false;
                mesh.receiveShadow = true;
                mesh.userData._ownedMat = treeMatV;
                grp.add(mesh);

                const trunkPlacements = trees.map((tr) => ({ species: 0, x: tr.x, y: tr.y, z: tr.z, yaw: tr.yaw, s: tr.s, r: 0.32, g: 0.24, b: 0.16 }));
                const mergedTrunkGeo = mergeTreeStaticR128(THREE, [tNear], trunkPlacements, true);
                const trunkMesh = new THREE.Mesh(mergedTrunkGeo, fm.trunkMat);
                trunkMesh.name = 'OutdoorFoliageMergedTrunks';
                trunkMesh.castShadow = false;
                trunkMesh.receiveShadow = true;
                grp.add(trunkMesh);
                g0.dispose(); g1.dispose(); g2.dispose(); f0.dispose(); f1.dispose(); f2.dispose(); tNear.dispose(); tFar.dispose();
            }
        }

        if (grassCoords.length > 0 && typeof THREE.InstancedMesh === 'function') {
            const tuftsPerTile = isLow ? 1 : 3;
            const totalTufts = grassCoords.length * tuftsPerTile;
            const grassGeo = buildGrassTuftGeo();
            const grassInst = new THREE.InstancedMesh(grassGeo, fm.grassMat, totalTufts);
            grassInst.name = 'OutdoorMeadowGrassCarpet';
            grassInst.castShadow = false;
            grassInst.receiveShadow = true;
            const gCol = new THREE.Color();
            let gi = 0;
            for (const gc of grassCoords) {
                for (let k = 0; k < tuftsPerTile; k++) {
                    const j = (gc.j + k * 0.31) % 1.0;
                    const j2 = hash2(gc.x + k * 13.7, gc.z + k * 7.3);
                    const ox = (j - 0.5) * 1.65;
                    const oz = (j2 - 0.5) * 1.65;
                    const sc = 0.85 + j * 0.45;
                    dummy.position.set(gc.x + ox, gc.y, gc.z + oz);
                    dummy.rotation.set(0, j * Math.PI * 2, 0);
                    dummy.scale.set(sc, 0.72 + j2 * 0.33, sc);
                    dummy.updateMatrix();
                    grassInst.setMatrixAt(gi, dummy.matrix);
                    const bright = isHeng ? [0.76, 0.84, 0.72] : [0.78 + j * 0.14, 0.88 + j2 * 0.08, 0.66 + j * 0.10];
                    gCol.setRGB(bright[0], bright[1], bright[2]);
                    if (typeof grassInst.setColorAt === 'function') grassInst.setColorAt(gi, gCol);
                    gi++;
                }
            }
            grassInst.instanceMatrix.needsUpdate = true;
            if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
            grp.add(grassInst);
        }

        d3d.scene.add(grp);
        d3d._foliageGroup = grp;
        d3d._foliageSig = sig;
        d3d._foliageHasTrees = trees.length > 0;
                    if (trees.length > 0 && d3d.treeTrunkMesh) {
            d3d.treeTrunkMesh.visible = false;
        }
        // Single InstancedMesh soft radial Contact AO disc pass grounding trunks & boulders
        if (typeof THREE.InstancedMesh === 'function' && typeof THREE.PlaneGeometry === 'function') {
            for (const tr of trees) aoSpots.push({ x: tr.x, y: tr.y, z: tr.z, r: 1.55 * tr.s, a: 0.42 });
            if (aoSpots.length < 380) {
                for (let ry = 0; ry < h && aoSpots.length < 380; ry++) {
                    for (let rx = 0; rx < w && aoSpots.length < 380; rx++) {
                        const rf = readFeat(d3d, map, rx, ry, w, h);
                        if (rf !== 16 && rf !== 30 && !(rf === 24 && readGlyph(d3d, map, rx, ry) !== 'T')) continue;
                        const awx = rx * cs, awz = ry * cs;
                        const awy = (OutMod && typeof OutMod.sampleTerrainHeight === 'function') ? OutMod.sampleTerrainHeight(d3d, awx, awz) : 0;
                        aoSpots.push({ x: awx, y: awy, z: awz, r: rf === 30 ? 2.1 : (rf === 16 ? 1.15 : 1.05), a: rf === 30 ? 0.34 : 0.38 });
                    }
                }
            }
            if (aoSpots.length > 0) {
                if (!d3d._contactAoTex && typeof document !== 'undefined') {
                    const ac = document.createElement('canvas');
                    ac.width = 64; ac.height = 64;
                    const ax = ac.getContext('2d');
                    if (ax) {
                        const ag = ax.createRadialGradient(32, 32, 2, 32, 32, 31);
                        ag.addColorStop(0.0, 'rgba(8, 10, 12, 0.72)');
                        ag.addColorStop(0.45, 'rgba(10, 12, 15, 0.36)');
                        ag.addColorStop(0.78, 'rgba(12, 14, 16, 0.10)');
                        ag.addColorStop(1.0, 'rgba(12, 14, 16, 0.0)');
                        ax.fillStyle = ag;
                        ax.fillRect(0, 0, 64, 64);
                    }
                    const atex = new THREE.CanvasTexture(ac);
                    atex._sharedTexture = true;
                    d3d._contactAoTex = atex;
                }
                if (!d3d._contactAoGeo) {
                    const ag = new THREE.PlaneGeometry(1, 1);
                    ag.rotateX(-Math.PI / 2);
                    ag._sharedGeometry = true;
                    d3d._contactAoGeo = ag;
                }
                if (!d3d._contactAoMat) {
                    const am = new THREE.MeshBasicMaterial({
                        map: d3d._contactAoTex || null,
                        color: 0xffffff,
                        transparent: true,
                        opacity: 0.72,
                        depthWrite: false,
                        polygonOffset: true,
                        polygonOffsetFactor: -1,
                        polygonOffsetUnits: -1
                    });
                    am._sharedMaterial = true;
                    d3d._contactAoMat = am;
                }
                const aoInst = new THREE.InstancedMesh(d3d._contactAoGeo, d3d._contactAoMat, aoSpots.length);
                aoInst.name = 'OutdoorContactAoDiscs';
                aoInst.castShadow = false;
                aoInst.receiveShadow = false;
                aoInst.renderOrder = 1;
                for (let ai = 0; ai < aoSpots.length; ai++) {
                    const sp = aoSpots[ai];
                    dummy.position.set(sp.x, sp.y + 0.028, sp.z);
                    dummy.rotation.set(0, 0, 0);
                    dummy.scale.set(sp.r, 1.0, sp.r);
                    dummy.updateMatrix();
                    aoInst.setMatrixAt(ai, dummy.matrix);
                }
                aoInst.instanceMatrix.needsUpdate = true;
                grp.add(aoInst);
            }
        }
        return trees.length > 0;
    }

    function updateWind(d3d, timeSec) {
        if (!d3d || !d3d._foliageMats || !d3d._foliageMats.uTime) return;
        d3d._foliageMats.uTime.value = prefersReducedMotion() ? 0.0 : (Number(timeSec) || 0.0);
    }

    function dispose(d3d) {
        clearFoliage(d3d);
        if (d3d && d3d._foliageMats) {
            if (d3d._foliageMats.treeMat) d3d._foliageMats.treeMat.dispose();
            if (d3d._foliageMats.treeDepthMat) d3d._foliageMats.treeDepthMat.dispose();
            if (d3d._foliageMats.trunkMat && d3d._foliageMats.trunkMat._foliageFallback) d3d._foliageMats.trunkMat.dispose();
            if (d3d._foliageMats.grassMat) d3d._foliageMats.grassMat.dispose();
            d3d._foliageMats = null;
        }
        if (d3d && d3d._foliageAtlasTex) {
            d3d._foliageAtlasTex._sharedTexture = false;
            d3d._foliageAtlasTex.dispose();
            d3d._foliageAtlasTex = null;
        }
        if (d3d && d3d._contactAoGeo) { d3d._contactAoGeo._sharedGeometry = false; d3d._contactAoGeo.dispose(); d3d._contactAoGeo = null; }
        if (d3d && d3d._contactAoMat) { d3d._contactAoMat._sharedMaterial = false; d3d._contactAoMat.dispose(); d3d._contactAoMat = null; }
        if (d3d && d3d._contactAoTex) { d3d._contactAoTex._sharedTexture = false; d3d._contactAoTex.dispose(); d3d._contactAoTex = null; }
    }

    return {
        MIN_CANOPY_CLEARANCE_M,
        updateOutdoorFoliage,
        updateWind,
        clearFoliage,
        dispose
    };
});
