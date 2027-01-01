/**
 * dungeon3d-lights.js — Wave 6D 16-Light Dynamic Uniform Array & IEEE-754 Float16 HDR PMREM Helper
 * Pure UMD sibling module gated by YASD_FLAGS.DYNAMIC_LIGHT_ARRAY_16.
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.Dungeon3DLights = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
    'use strict';

    const MAX_LIGHTS = 16;

    const REALM_SCONCE_COLORS = Object.freeze({
        angband:        [1.12, 0.64, 0.24],
        silq:           [0.80, 0.96, 1.24],
        hengband:       [1.15, 0.46, 0.26],
        frogcomposband: [0.96, 0.56, 1.12],
        nethack:        [1.04, 0.72, 0.34],
        dcss:           [1.12, 0.86, 0.48],
        brogue:         [0.46, 1.38, 1.18],
        rogue:          [1.16, 0.78, 0.26],
        ryod:           [0.98, 0.64, 1.05]
    });

    function isEnabled() {
        const flags = root && root.YASD_FLAGS;
        return !flags || flags.DYNAMIC_LIGHT_ARRAY_16 !== false;
    }

    // Encode IEEE 754 float32 to float16 bits (for WebGL2 HalfFloatType HDR DataTextures)
    function floatToHalf(val) {
        const f32 = floatToHalf._f32 || (floatToHalf._f32 = new Float32Array(1));
        const u32 = floatToHalf._u32 || (floatToHalf._u32 = new Uint32Array(f32.buffer));
        f32[0] = val;
        const x = u32[0];
        const sign = (x >>> 16) & 0x8000;
        let exp = ((x >>> 23) & 0xff) - 127 + 15;
        let mant = (x >>> 13) & 0x3ff;
        if (exp <= 0) {
            if (exp < -10) return sign;
            mant = (mant | 0x400) >>> (1 - exp);
            return sign | mant;
        }
        if (exp >= 31) return sign | 0x7bff;
        return sign | (exp << 10) | mant;
    }

    function createHdrEquirectData(pal, T, isWebGL2) {
        const ew = 128;
        const eh = 64;
        const useHalf = Boolean(isWebGL2 && T && T.HalfFloatType !== undefined);
        const data = useHalf ? new Uint16Array(ew * eh * 4) : new Uint8Array(ew * eh * 4);
        const peakBoost = useHalf ? 2.8 : 1.0;

        for (let y = 0; y < eh; y++) {
            const v = y / (eh - 1);
            const skyMix = Math.max(0, 1.0 - v * 2.0);
            const gndMix = Math.max(0, (v - 0.5) * 2.0);
            const eqBand = Math.exp(-Math.pow((v - 0.5) * 4.2, 2));
            for (let x = 0; x < ew; x++) {
                const u = x / ew;
                const theta = u * Math.PI * 2.0;
                const warmLobe = Math.pow(Math.max(0, Math.cos(theta - 0.7)), 8.0) * Math.exp(-Math.pow((v - 0.48) * 4.2, 2));
                const softKey = Math.pow(Math.max(0, Math.cos(theta - 0.7)), 2.5) * Math.exp(-Math.pow((v - 0.50) * 3.0, 2));
                const coolLobe = Math.pow(Math.max(0, Math.cos(theta + 2.4)), 2.5) * Math.exp(-Math.pow((v - 0.44) * 3.6, 2));
                const overheadBand = Math.exp(-Math.pow((v - 0.16) * 4.0, 2)) * 0.28;
                const floorBounce = Math.exp(-Math.pow((v - 0.84) * 4.0, 2)) * 0.22;
                const idx = (y * ew + x) * 4;
                for (let c = 0; c < 3; c++) {
                    const base = pal.horizon[c] * eqBand + pal.skyTop[c] * (skyMix + overheadBand) + pal.ground[c] * (gndMix + floorBounce);
                    const hdrVal = base + pal.keyWarm[c] * (warmLobe * 1.15 * peakBoost + softKey * 0.32) + pal.fillCool[c] * coolLobe * 0.56;
                    if (useHalf) {
                        data[idx + c] = floatToHalf(Math.max(0, hdrVal));
                    } else {
                        data[idx + c] = Math.min(255, Math.max(0, Math.round(hdrVal * 255)));
                    }
                }
                data[idx + 3] = useHalf ? 0x3c00 : 255; // 1.0 in float16
            }
        }
        return { data, ew, eh, type: useHalf ? T.HalfFloatType : (T ? T.UnsignedByteType : undefined), useHalf };
    }

    function ensureState(d3d) {
        const T = (root && root.THREE) || (typeof THREE !== 'undefined' ? THREE : null);
        if (!d3d || !T || typeof T.Vector4 !== 'function' || typeof T.Vector3 !== 'function') return null;
        if (d3d._dynLightArrayState) return d3d._dynLightArrayState;

        const posArr = [];
        const colArr = [];
        const topCands = new Array(MAX_LIGHTS);
        for (let i = 0; i < MAX_LIGHTS; i++) {
            posArr.push(new T.Vector4(0, 0, 0, 0));
            colArr.push(new T.Vector3(0, 0, 0));
            topCands[i] = { x: 0, y: 0, z: 0, invR2: 0, r: 0, g: 0, b: 0, distSq: Infinity };
        }
        d3d._dynLightArrayState = {
            posArr,
            colArr,
            topCands,
            vfxExtrasPool: null,
            fallbackPlayer: { x: 0, y: 0 },
            syncMatCb: null,
            countUniform: { value: 0 },
            posUniform: { value: posArr },
            colUniform: { value: colArr }
        };
        return d3d._dynLightArrayState;
    }

    function createUniforms(d3d) {
        const st = ensureState(d3d);
        if (!st) {
            return {
                uYasdLightCount: { value: 0 },
                uYasdLightPos: { value: [] },
                uYasdLightCol: { value: [] }
            };
        }
        return {
            uYasdLightCount: st.countUniform,
            uYasdLightPos: st.posUniform,
            uYasdLightCol: st.colUniform
        };
    }

    function syncMaterialUniforms(mat, d3d) {
        const u = mat && mat.userData && (mat.userData.yasdDynLightUniforms || mat.userData.ws81Uniforms);
        if (!u || !u.uYasdLightCount) return;
        const st = ensureState(d3d);
        if (!st || !isEnabled()) {
            u.uYasdLightCount.value = 0;
            return;
        }
        u.uYasdLightCount.value = st.countUniform.value;
        u.uYasdLightPos.value = st.posUniform.value;
        u.uYasdLightCol.value = st.colUniform.value;
    }

    function untrackHookedMaterial(d3d, mat) {
        const col = d3d && d3d._dynLightHookedMaterials;
        if (!col || !mat) return;
        if (typeof col.delete === 'function') {
            col.delete(mat);
        } else if (Array.isArray(col)) {
            const idx = col.indexOf(mat);
            if (idx >= 0) col.splice(idx, 1);
        }
    }

    function pruneHookedMaterials(d3d, clearAll = false) {
        const col = d3d && d3d._dynLightHookedMaterials;
        if (!col) return 0;
        let removed = 0;
        if (typeof col.delete === 'function') {
            if (clearAll) {
                removed = col.size;
                col.clear();
                return removed;
            }
            for (const m of col) {
                if (!m || m._disposed === true || !m._yasdDynLightHooked) {
                    col.delete(m);
                    removed++;
                }
            }
            return removed;
        }
        if (Array.isArray(col)) {
            if (clearAll) {
                removed = col.length;
                col.length = 0;
                return removed;
            }
            for (let i = col.length - 1; i >= 0; i--) {
                const m = col[i];
                if (!m || m._disposed === true || !m._yasdDynLightHooked) {
                    col.splice(i, 1);
                    removed++;
                }
            }
        }
        return removed;
    }

    function insertTopCand(topCands, tierCap, candCount, x, y, z, invR2, r, g, b, distSq) {
        if (candCount >= tierCap && distSq >= topCands[tierCap - 1].distSq) return candCount;
        let ins;
        if (candCount < tierCap) {
            ins = candCount;
            candCount++;
        } else {
            ins = tierCap - 1;
        }
        const slot = topCands[ins];
        while (ins > 0 && topCands[ins - 1].distSq > distSq) {
            topCands[ins] = topCands[ins - 1];
            ins--;
        }
        slot.x = x;
        slot.y = y;
        slot.z = z;
        slot.invR2 = invR2;
        slot.r = r;
        slot.g = g;
        slot.b = b;
        slot.distSq = distSq;
        topCands[ins] = slot;
        return candCount;
    }

    function syncFromScene(d3d, player, sconces, extras, extrasCount) {
        if (!d3d || !isEnabled()) return 0;
        const st = ensureState(d3d);
        if (!st) return 0;
        if (Array.isArray(sconces)) d3d._lastSconcesRef = sconces;
        else sconces = d3d._lastSconcesRef || null;

        const cs = d3d.cellSize || 2.0;
        const hasCam = d3d.camera && d3d.camera.position && Number.isFinite(d3d.camera.position.x) && Number.isFinite(d3d.camera.position.z);
        const refX = hasCam ? d3d.camera.position.x : (player && typeof player.x === 'number' ? player.x * cs : 0);
        const refZ = hasCam ? d3d.camera.position.z : (player && typeof player.y === 'number' ? player.y * cs : 0);

        const realmKey = String((d3d && d3d.realm) || 'angband').toLowerCase();
        const baseRgb = Object.hasOwn(REALM_SCONCE_COLORS, realmKey) ? REALM_SCONCE_COLORS[realmKey] : REALM_SCONCE_COLORS.angband;
        const btHex = d3d && d3d.currentBiome && typeof d3d.currentBiome.torchColor === 'number' ? d3d.currentBiome.torchColor : null;
        const sconceRgb = st._sconceRgb || (st._sconceRgb = [1, 1, 1]);
        if (btHex !== null) {
            const br = ((btHex >> 16) & 255) / 255;
            const bg = ((btHex >> 8) & 255) / 255;
            const bb = (btHex & 255) / 255;
            sconceRgb[0] = baseRgb[0] * 0.5 + br * 0.6;
            sconceRgb[1] = baseRgb[1] * 0.5 + bg * 0.6;
            sconceRgb[2] = baseRgb[2] * 0.5 + bb * 0.6;
        } else {
            sconceRgb[0] = baseRgb[0]; sconceRgb[1] = baseRgb[1]; sconceRgb[2] = baseRgb[2];
        }

        const gpuTier = d3d.renderBudget && String(d3d.renderBudget.gpuTier || '').toLowerCase();
        const tierCap = (gpuTier === 'integrated' || gpuTier === 'mobile-saver') ? 8 : MAX_LIGHTS;
        const topCands = st.topCands;
        let count = 0;

        if (Array.isArray(sconces)) {
            const sr = sconceRgb[0], sg = sconceRgb[1], sb = sconceRgb[2];
            const sconceInvR2 = realmKey === 'brogue' ? (1.0 / 68.0) : (1.0 / 54.0);
            for (let i = 0; i < sconces.length; i++) {
                const s = sconces[i];
                if (!s) continue;
                const lx = Number.isFinite(s.lightX) ? s.lightX : (Number.isFinite(s.mountX) ? s.mountX : s.x);
                const ly = Number.isFinite(s.lightY) ? s.lightY : (Number.isFinite(s.mountY) ? s.mountY : (Number.isFinite(s.y) ? s.y : 1.96));
                const lz = Number.isFinite(s.lightZ) ? s.lightZ : (Number.isFinite(s.mountZ) ? s.mountZ : s.z);
                if (!Number.isFinite(lx) || !Number.isFinite(lz)) continue;
                const distSq = (lx - refX) * (lx - refX) + (lz - refZ) * (lz - refZ);
                count = insertTopCand(topCands, tierCap, count, lx, ly, lz, sconceInvR2, sr, sg, sb, distSq);
            }
        }
        if (Array.isArray(extras)) {
            const exLen = (typeof extrasCount === 'number' && extrasCount >= 0)
                ? Math.min(extrasCount, extras.length)
                : extras.length;
            for (let i = 0; i < exLen; i++) {
                const e = extras[i];
                if (!e || !Number.isFinite(e.x) || !Number.isFinite(e.z)) continue;
                const distSq = (e.x - refX) * (e.x - refX) + (e.z - refZ) * (e.z - refZ);
                const radius = (Number.isFinite(e.radius) && e.radius > 0) ? e.radius : 5.0;
                const er = Number.isFinite(e.r) ? e.r : 1.0;
                const eg = Number.isFinite(e.g) ? e.g : 0.5;
                const eb = Number.isFinite(e.b) ? e.b : 0.2;
                const ey = Number.isFinite(e.y) ? e.y : 1.1;
                const invR2 = 1.0 / Math.max(4.0, radius * radius);
                count = insertTopCand(topCands, tierCap, count, e.x, ey, e.z, invR2, er, eg, eb, distSq);
            }
        }

        st.countUniform.value = count;
        for (let i = 0; i < count; i++) {
            const c = topCands[i];
            st.posArr[i].set(c.x, c.y, c.z, c.invR2);
            st.colArr[i].set(c.r, c.g, c.b);
        }
        if (Array.isArray(d3d._ws81PbrMaterials)) {
            for (let i = 0; i < d3d._ws81PbrMaterials.length; i++) {
                syncMaterialUniforms(d3d._ws81PbrMaterials[i], d3d);
            }
        }
        const hooked = d3d._dynLightHookedMaterials;
        if (hooked) {
            if (typeof hooked.forEach === 'function' && !Array.isArray(hooked)) {
                const syncCb = st.syncMatCb || (st.syncMatCb = (mat) => {
                    if (!mat || mat._disposed === true) {
                        if (d3d._dynLightHookedMaterials && typeof d3d._dynLightHookedMaterials.delete === 'function') {
                            d3d._dynLightHookedMaterials.delete(mat);
                        }
                        return;
                    }
                    syncMaterialUniforms(mat, d3d);
                });
                hooked.forEach(syncCb);
            } else if (Array.isArray(hooked)) {
                for (let i = hooked.length - 1; i >= 0; i--) {
                    const mat = hooked[i];
                    if (!mat || mat._disposed === true) {
                        hooked.splice(i, 1);
                    } else {
                        syncMaterialUniforms(mat, d3d);
                    }
                }
            }
        }
        return count;
    }

    function updateDynamicVfxLights(d3d) {
        const st = d3d && d3d._dynLightArrayState;
        if (!st) return 0;
        const projs = d3d.activeProjectiles;
        const hasProjs = Array.isArray(projs) && projs.length > 0;
        const sceneExtras = Array.isArray(d3d._sceneExtraLights) ? d3d._sceneExtraLights : null;
        const sceneExtrasLen = sceneExtras ? sceneExtras.length : 0;
        if (!hasProjs && sceneExtrasLen === 0 && !d3d._hadVfxLightsLastFrame) return 0;

        let refP = d3d.lastFrame && d3d.lastFrame.player;
        if (!refP) {
            refP = st.fallbackPlayer || (st.fallbackPlayer = { x: 0, y: 0 });
            refP.x = d3d.playerGridX || 0;
            refP.y = d3d.playerGridY || 0;
        }
        const scLen = d3d._lastSconcesRef ? d3d._lastSconcesRef.length : 0;
        if (!hasProjs && !d3d._hadVfxLightsLastFrame && !d3d._sceneExtraLightsDirty &&
            d3d._lastDynX === refP.x && d3d._lastDynY === refP.y &&
            d3d._lastDynExLen === sceneExtrasLen && d3d._lastDynScLen === scLen) {
            return 0;
        }
        d3d._lastDynX = refP.x;
        d3d._lastDynY = refP.y;
        d3d._lastDynExLen = sceneExtrasLen;
        d3d._lastDynScLen = scLen;
        d3d._sceneExtraLightsDirty = false;

        let pool = st.vfxExtrasPool;
        if (!pool) {
            pool = new Array(20);
            for (let i = 0; i < 20; i++) {
                pool[i] = { x: 0, y: 0, z: 0, radius: 5.0, r: 1.0, g: 0.5, b: 0.2 };
            }
            st.vfxExtrasPool = pool;
        }
        let exCount = 0;
        const copyCap = sceneExtrasLen < 14 ? sceneExtrasLen : 14;
        for (let i = 0; i < copyCap; i++) {
            const se = sceneExtras[i];
            if (!se) continue;
            const dst = pool[exCount++];
            dst.x = se.x;
            dst.y = se.y;
            dst.z = se.z;
            dst.radius = se.radius;
            dst.r = se.r;
            dst.g = se.g;
            dst.b = se.b;
        }
        if (hasProjs) {
            for (let i = 0; i < projs.length && exCount < 20; i++) {
                const pr = projs[i];
                if (!pr || !pr.group || !pr.group.position) continue;
                const c = pr.colorHex != null ? pr.colorHex : 0xff7722;
                const boost = (pr.kind === 'detonation' || pr.kind === 'beam') ? 1.45 : 1.05;
                const dst = pool[exCount++];
                dst.x = pr.group.position.x;
                dst.y = pr.group.position.y;
                dst.z = pr.group.position.z;
                dst.radius = pr.kind === 'detonation' ? 7.2 : 5.4;
                dst.r = (((c >> 16) & 255) / 255) * boost;
                dst.g = (((c >> 8) & 255) / 255) * boost;
                dst.b = ((c & 255) / 255) * boost;
            }
        }
        d3d._hadVfxLightsLastFrame = hasProjs;
        return syncFromScene(d3d, refP, d3d._lastSconcesRef || null, pool, exCount);
    }

    function getFragHeaderGlsl() {
        return [
            `#ifndef YASD_DL_SAFE_NORM`,
            `#define YASD_DL_SAFE_NORM`,
            `vec3 yasdDlSafeNorm(vec3 v, vec3 fb) { float l2 = dot(v, v); return l2 > 1e-8 ? v * inversesqrt(l2) : fb; }`,
            `#endif`,
            `uniform int uYasdLightCount;`,
            `uniform vec4 uYasdLightPos[${MAX_LIGHTS}];`,
            `uniform vec3 uYasdLightCol[${MAX_LIGHTS}];`
        ].join('\n');
    }

    function getLightsAccumGlsl() {
        return [
            '#include <lights_fragment_end>',
            'vec3 yasdViewDir = yasdDlSafeNorm(cameraPosition - vWorldPos, vec3(0.0, 0.0, 1.0));',
            'float yasdFowBase = max(yasdInstShade.r, max(yasdInstShade.g, yasdInstShade.b));',
            '#ifdef YASD_HAS_FOW_RAW',
            '    yasdFowBase = min(yasdFowBase, yasdFowRaw);',
            '#endif',
            'float yasdLightFow = smoothstep(0.06, 0.34, yasdFowBase);',
            'float yasdSconceFow = smoothstep(0.06, 0.22, yasdFowBase) * max(yasdLightFow, 0.38);',
            'if (uYasdLightCount > 0) {',
            '    vec3 yasdDynSum = vec3(0.0);',
            '    vec3 yasdSpecSum = vec3(0.0);',
            '    float yasdRough = clamp(roughnessFactor, 0.08, 1.0);',
            '    // GGX NDF uses yasdA2 (replaces Blinn-Phong yasdSpecPow)',
            '    float yasdA = yasdRough * yasdRough;',
            '    float yasdA2 = yasdA * yasdA;',
            '    float yasdNdv = max(0.05, dot(yasdN, yasdViewDir));',
            '    vec3 yasdF0 = mix(vec3(0.04), diffuseColor.rgb, clamp(metalnessFactor, 0.0, 1.0));',
            `    for (int li = 0; li < ${MAX_LIGHTS}; li++) {`,
            '        if (li >= uYasdLightCount) break;',
            '        vec4 lp = uYasdLightPos[li];',
            '        vec3 toL = lp.xyz - vWorldPos;',
            '        float d2 = dot(toL, toL);',
            '        if (d2 * lp.w >= 1.0) continue;',
            '        float att = clamp(1.0 - d2 * lp.w, 0.0, 1.0);',
            '        att = (att * att) / (1.0 + d2 * 0.28);',
            '        if (att > 0.002) {',
            '            vec3 ld = toL * inversesqrt(max(0.001, d2));',
            '            float ndl = max(0.0, dot(yasdN, ld));',
            '            float ndlWrap = max(0.0, (dot(yasdN, ld) + 0.16) / 1.16);',
            '            if (ndlWrap > 0.0005) {',
            '                yasdDynSum += uYasdLightCol[li] * (att * ndlWrap * 0.38);',
            '                if (ndl > 0.0005) {',
            '                    vec3 halfV = yasdDlSafeNorm(ld + yasdViewDir, yasdN);',
            '                    float ndh = max(0.0, dot(yasdN, halfV));',
            '                    float vdh = clamp(dot(yasdViewDir, halfV), 0.0, 1.0);',
            '                    float denom = (ndh * ndh) * (yasdA2 - 1.0) + 1.0;',
            '                    float dGgx = yasdA2 / max(0.001, 3.14159265 * denom * denom);',
            '                    vec3 fSchlick = yasdF0 + (vec3(1.0) - yasdF0) * pow(max(1e-4, 1.0 - vdh), 5.0);',
            '                    float specVis = 0.25 / max(0.08, ndl * yasdNdv + 0.18);',
            '                    yasdSpecSum += uYasdLightCol[li] * fSchlick * (att * ndl * min(1.6, dGgx * specVis) * 0.36);',
            '                }',
            '            }',
            '        }',
            '    }',
            '    reflectedLight.directDiffuse += diffuseColor.rgb * min(yasdDynSum, vec3(12.0)) * yasdSconceFow;',
            '    reflectedLight.directSpecular += min(yasdSpecSum, vec3(12.0)) * yasdSconceFow;',
            '}'
        ].join('\n');
    }

    /** Idempotent native-UV 16-light GGX shader hook for sculpted GLBs (never overrides vMapUv). */
    function applyDynamicLightsHook(d3d, mat, opts = {}) {
        if (!d3d || !mat || mat._yasdDynLightHooked || mat._ws81PbrApplied) return false;
        mat._yasdDynLightHooked = true;
        const useMonsterRim = Boolean(opts && opts.monsterRim === true);
        const cacheTag = useMonsterRim ? 'yasd_dl16_v1_rim' : 'yasd_dl16_v1';
        const uniforms = createUniforms(d3d);
        if (!mat.userData) mat.userData = {};
        mat.userData.yasdDynLightUniforms = uniforms;
        if (!d3d._dynLightHookedMaterials) d3d._dynLightHookedMaterials = new Set();
        if (typeof d3d._dynLightHookedMaterials.add === 'function') {
            d3d._dynLightHookedMaterials.add(mat);
        } else if (Array.isArray(d3d._dynLightHookedMaterials) && !d3d._dynLightHookedMaterials.includes(mat)) {
            d3d._dynLightHookedMaterials.push(mat);
        }
        if (typeof mat.addEventListener === 'function' && !mat._yasdDynLightDisposeBound) {
            mat._yasdDynLightDisposeBound = true;
            mat.addEventListener('dispose', () => {
                mat._disposed = true;
                untrackHookedMaterial(d3d, mat);
            });
        }

        const prevCacheKey = typeof mat.customProgramCacheKey === 'function' ? mat.customProgramCacheKey.bind(mat) : null;
        mat.customProgramCacheKey = () => (prevCacheKey ? `${prevCacheKey()}|${cacheTag}` : cacheTag);

        const prevCompile = typeof mat.onBeforeCompile === 'function' ? mat.onBeforeCompile : null;
        mat.onBeforeCompile = (shader, renderer) => {
            if (prevCompile) prevCompile(shader, renderer);
            Object.assign(shader.uniforms, uniforms);
            if (!shader.vertexShader.includes('vYasdDlWp')) {
                shader.vertexShader = shader.vertexShader
                    .replace('#include <common>', '#include <common>\n#ifndef YASD_DL_SAFE_NORM\n#define YASD_DL_SAFE_NORM\nvec3 yasdDlSafeNorm(vec3 v, vec3 fb) { float l2 = dot(v, v); return l2 > 1e-8 ? v * inversesqrt(l2) : fb; }\n#endif\nvarying vec3 vYasdDlWp;\nvarying vec3 vYasdDlWn;')
                    .replace('#include <project_vertex>', [
                        '#include <project_vertex>',
                        'vec4 yDlPos = vec4(transformed, 1.0);',
                        'vec3 yDlNorm = objectNormal;',
                        '#ifdef USE_BATCHING',
                        '    yDlPos = batchingMatrix * yDlPos;',
                        '    mat3 yDlBm = mat3(batchingMatrix);',
                        '    yDlNorm = mat3(cross(yDlBm[1], yDlBm[2]), cross(yDlBm[2], yDlBm[0]), cross(yDlBm[0], yDlBm[1])) * yDlNorm;',
                        '#endif',
                        '#ifdef USE_INSTANCING',
                        '    yDlPos = instanceMatrix * yDlPos;',
                        '    mat3 yDlIm = mat3(instanceMatrix);',
                        '    yDlNorm = mat3(cross(yDlIm[1], yDlIm[2]), cross(yDlIm[2], yDlIm[0]), cross(yDlIm[0], yDlIm[1])) * yDlNorm;',
                        '#endif',
                        'yDlPos = modelMatrix * yDlPos;',
                        'vYasdDlWp = yDlPos.xyz;',
                        'vYasdDlWn = yasdDlSafeNorm(mat3(modelMatrix) * yDlNorm, vec3(0.0, 1.0, 0.0));'
                    ].join('\n'));
            }
            if (!shader.fragmentShader.includes('uYasdLightCount')) {
                const glslBody = getLightsAccumGlsl()
                    .replace(/vWorldPos/g, 'vYasdDlWp')
                    .replace(/\byasdN\b/g, 'yDlN')
                    .replace(/\byasdInstShade\b/g, 'yDlShade');
                const rimGlsl = useMonsterRim ? [
                    'float yRimDist = clamp(1.0 - length(cameraPosition - vYasdDlWp) / 26.0, 0.0, 1.0);',
                    'float yRimF = pow(max(1e-5, 1.0 - max(0.0, dot(yDlN, yasdViewDir))), 2.8);',
                    'vec3 yRimCol = min(vec3(0.28), mix(vec3(0.085, 0.095, 0.115), max(diffuseColor.rgb * 1.25, vec3(0.05)), 0.45));',
                    'reflectedLight.indirectDiffuse += yRimCol * (yRimF * 0.42 * yRimDist * yasdSconceFow);'
                ].join('\n') : '';
                const glslInject = [
                    'vec3 yDlN = yasdDlSafeNorm(vYasdDlWn, vec3(0.0, 1.0, 0.0));',
                    'vec3 yDlShade = vec3(1.0);',
                    '#if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)',
                    '    yDlShade = vColor.rgb;',
                    '#endif',
                    glslBody,
                    rimGlsl
                ].join('\n');
                shader.fragmentShader = shader.fragmentShader
                    .replace('#include <common>', `#include <common>\nvarying vec3 vYasdDlWp;\nvarying vec3 vYasdDlWn;\n${getFragHeaderGlsl()}`)
                    .replace('#include <lights_fragment_end>', glslInject);
            }
        };
        mat.needsUpdate = true;
        return true;
    }

    return {
        MAX_LIGHTS,
        REALM_SCONCE_COLORS,
        isEnabled,
        createHdrEquirectData,
        ensureState,
        createUniforms,
        syncMaterialUniforms,
        syncFromScene,
        updateDynamicVfxLights,
        applyDynamicLightsHook,
        pruneHookedMaterials,
        getFragHeaderGlsl,
        getLightsAccumGlsl
    };
});
