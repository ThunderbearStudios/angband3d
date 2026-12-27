/**
 * dungeon3d-outdoor.js — Continuous Tile-Corner Outdoor Terrain, Baked Surface DataTex,
 * Multi-Layer World-Space Splatting, Macro Mountain Crags & Wooded Horizon Skirt.
 *
 * Dual-runtime safe (Three.js r187 WebGL2 + r128 WebGL1 fallback). Zero per-frame GC.
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.Dungeon3DOutdoor = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
    'use strict';

    const BASE_FLOOR_Y = -0.048;
    const WATER_SURFACE_Y = BASE_FLOOR_Y - 0.032;

    function getFallbackDataTex(d3d) {
        return (d3d && d3d._neutralRoughnessTex) || null;
    }

    function isV2Compat() {
        const compat = root && root.Dungeon3DCompat;
        return Boolean(compat && typeof compat.isV2 === 'function' && compat.isV2(typeof THREE !== 'undefined' ? THREE : null));
    }

    function readRawFeat(map, x, y, w, h) {
        if (!map || !map.rows || x < 0 || x >= w || y < 0 || y >= h) return 0;
        const row = map.rows[y];
        if (!row || !row.f || x * 2 + 1 >= row.f.length) return 0;
        return parseInt(row.f.substr(x * 2, 2), 16) || 0;
    }

    function isLiquidFeat(f) {
        return f === 28 || f === 29 || f === 31 || f === 80 || f === 84 || f === 23 || f === 82 || f === 83;
    }

    function isWaterBankFeat(f) {
        return f === 28 || f === 29 || f === 31 || f === 80 || f === 84;
    }

    function isStructOrRoadFeat(f) {
        if (f === 1 || (f >= 2 && f <= 6)) return true;
        if ((f >= 7 && f <= 14) || (f >= 32 && f <= 40)) return true;
        if ((f >= 17 && f <= 22) || f === 60) return true;
        return false;
    }

    function isWallOrMountainFeat(f) {
        return (f >= 17 && f <= 22) || f === 30 || f === 60 || (f >= 7 && f <= 14) || (f >= 32 && f <= 40);
    }

    function hash2(x, y) {
        let n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
        return n - Math.floor(n);
    }

    function smoothHillRelief(wx, wz) {
        const macro = Math.sin(wx * 0.085 + 0.7) * Math.cos(wz * 0.075 - 0.4);
        const mid = Math.sin(wx * 0.19 - wz * 0.14 + 1.3) * 0.55 + Math.cos(wx * 0.13 + wz * 0.21) * 0.45;
        const raw = macro * 0.13 + mid * 0.09 + 0.06;
        return Math.max(-0.10, Math.min(0.28, raw));
    }

    function createUniforms(d3d) {
        const TexCtor = typeof THREE !== 'undefined' && THREE.Vector2;
        const Vec3Ctor = typeof THREE !== 'undefined' && THREE.Vector3;
        const ColCtor = typeof THREE !== 'undefined' && THREE.Color;
        return {
            uOutdoorTex: { value: (d3d && d3d._outdoorDataTex) || getFallbackDataTex(d3d) },
            uOutdoorMapInvSpan: { value: TexCtor ? new THREE.Vector2(1 / 128, 1 / 128) : { x: 1 / 128, y: 1 / 128 } },
            uOutdoorActive: { value: (d3d && d3d._isOutdoorsMode) ? 1.0 : 0.0 },
            uOutdoorSunDir: { value: Vec3Ctor ? new THREE.Vector3(-0.62, 0.50, 0.60).normalize() : { x: -0.62, y: 0.50, z: 0.60 } },
            uOutdoorHorizonCol: { value: ColCtor ? new THREE.Color(0xc2cfe0) : { r: 0.76, g: 0.81, b: 0.88 } }
        };
    }

    function syncMaterialUniforms(mat, d3d) {
        const u = mat && mat.userData && (mat.userData.ws81Uniforms || mat.userData.outdoorUniforms);
        if (!u || !d3d) return;
        if (u.uOutdoorTex) u.uOutdoorTex.value = d3d._outdoorDataTex || getFallbackDataTex(d3d);
        if (u.uOutdoorMapInvSpan && d3d._outdoorW && d3d._outdoorH && d3d._outdoorCs) {
            u.uOutdoorMapInvSpan.value.set(1.0 / Math.max(1.0, d3d._outdoorW * d3d._outdoorCs), 1.0 / Math.max(1.0, d3d._outdoorH * d3d._outdoorCs));
        }
        if (u.uOutdoorActive) u.uOutdoorActive.value = (d3d._isOutdoorsMode && d3d._outdoorActive !== false) ? 1.0 : 0.0;
        if (u.uOutdoorSunDir && d3d.sunLight && d3d.sunLight.target) {
            u.uOutdoorSunDir.value.subVectors(d3d.sunLight.position, d3d.sunLight.target.position).normalize();
        }
        if (u.uOutdoorHorizonCol && d3d.scene && d3d.scene.fog && d3d.scene.fog.color) {
            u.uOutdoorHorizonCol.value.copy(d3d.scene.fog.color);
        }
    }

    function sampleGroundY(d3d, wx, wz) {
        if (!d3d || !d3d._outdoorCornerH || !d3d._outdoorW || !d3d._outdoorH) return 0.0;
        const cs = d3d._outdoorCs || 2.0;
        const w = d3d._outdoorW;
        const h = d3d._outdoorH;
        const fx = Math.max(0, Math.min(w - 0.001, wx / cs + 0.5));
        const fz = Math.max(0, Math.min(h - 0.001, wz / cs + 0.5));
        const ix = Math.floor(fx);
        const iz = Math.floor(fz);
        const tx = fx - ix;
        const tz = fz - iz;
        const stride = w + 1;
        const arr = d3d._outdoorCornerH;
        const h00 = arr[iz * stride + ix];
        const h10 = arr[iz * stride + ix + 1];
        const h01 = arr[(iz + 1) * stride + ix];
        const h11 = arr[(iz + 1) * stride + ix + 1];
        const top = h00 + (h10 - h00) * tx;
        const bot = h01 + (h11 - h01) * tx;
        return top + (bot - top) * tz;
    }

    function sampleReliefY(d3d, wx, wz) {
        if (!d3d || !d3d._outdoorCornerH) return 0.0;
        return sampleGroundY(d3d, wx, wz) - BASE_FLOOR_Y;
    }

    function hasOutdoorUrbanWater(d3d, map, w, h, x, y) {
        if (!d3d || !d3d._hasTrueTown) return false;
        const selfF = readRawFeat(map, x, y, w, h);
        if (selfF === 1) {
            return isWaterBankFeat(readRawFeat(map, x + 1, y, w, h)) ||
                isWaterBankFeat(readRawFeat(map, x - 1, y, w, h)) ||
                isWaterBankFeat(readRawFeat(map, x, y + 1, w, h)) ||
                isWaterBankFeat(readRawFeat(map, x, y - 1, w, h));
        }
        // Natural grassy wilderness ponds/streams use organic curved shorelines instead of protruding concrete curbs
        if (d3d._outdoorLayerFlags && d3d._outdoorLayerFlags.grass) return false;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const f = readRawFeat(map, x + dx, y + dy, w, h);
            if (f === 1 || (f >= 7 && f <= 14) || (f >= 17 && f <= 22) || (f >= 32 && f <= 40)) {
                return true;
            }
        }
        return false;
    }

    function computeFieldAndTex(d3d, map, w, h, cs) {
        const hasTownBuildings = (() => {
            if (!d3d || !d3d._isOutdoorsMode) return false;
            const rStr = String(d3d.realm || '').toLowerCase();
            if (/^(angband|hengband|frogcomposband|ryod)$/.test(rStr)) return true;
            for (let y = 1; y < h - 1; y++) {
                for (let x = 1; x < w - 1; x++) {
                    const f = readRawFeat(map, x, y, w, h);
                    if ((f >= 7 && f <= 14) || (f >= 32 && f <= 40)) return true;
                }
            }
            return false;
        })();
        d3d._hasTrueTown = Boolean((d3d.lastFrame && d3d.lastFrame.is_town) || hasTownBuildings);

        // Classify per-tile structural lock & town flags
        const featGrid = new Uint8Array(w * h);
        const flatLock = new Uint8Array(w * h);
        let stairX = Math.floor(w * 0.5), stairY = Math.floor(h * 0.5);
        let hasGrass = false, hasDirt = false, hasRubble = false;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const f = readRawFeat(map, x, y, w, h);
                const idx = y * w + x;
                featGrid[idx] = f;
                if (f === 6) { stairX = x; stairY = y; }
                if (f === 26 || f === 25 || f === 42) hasGrass = true;
                else if (f === 27) hasDirt = true;
                else if (f === 30 || isWaterBankFeat(f)) hasRubble = true;
                if (isStructOrRoadFeat(f) || f === 16 || f === 30 || f === 41) {
                    flatLock[idx] = 1;
                }
            }
        }
        d3d._outdoorLayerFlags = { grass: hasGrass, dirt: hasDirt, rubble: hasRubble };
        // Propagate 1-tile flat collar around buildings, doors, stairs & plazas
        const cornerFlat = new Uint8Array((w + 1) * (h + 1));
        const cStride = w + 1;
        for (let cy = 0; cy <= h; cy++) {
            for (let cx = 0; cx <= w; cx++) {
                let locked = 0;
                for (let oy = -1; oy <= 0 && !locked; oy++) {
                    for (let ox = -1; ox <= 0 && !locked; ox++) {
                        const tx = cx + ox, ty = cy + oy;
                        if (tx >= 0 && tx < w && ty >= 0 && ty < h) {
                            const f = featGrid[ty * w + tx];
                            if (flatLock[ty * w + tx] || (isWaterBankFeat(f) && hasOutdoorUrbanWater(d3d, map, w, h, tx, ty))) {
                                locked = 1;
                            }
                        } else {
                            locked = 1;
                        }
                    }
                }
                // Extra 1-tile margin around town structures
                if (!locked) {
                    for (let oy = -2; oy <= 1 && !locked; oy++) {
                        for (let ox = -2; ox <= 1 && !locked; ox++) {
                            const tx = cx + ox, ty = cy + oy;
                            if (tx >= 0 && tx < w && ty >= 0 && ty < h) {
                                const f = featGrid[ty * w + tx];
                                if ((f >= 7 && f <= 14) || (f >= 17 && f <= 22) || (f >= 32 && f <= 40) || f === 60 || f === 6) {
                                    locked = 1;
                                }
                            }
                        }
                    }
                }
                cornerFlat[cy * cStride + cx] = locked;
            }
        }

        const cornerH = new Float32Array((w + 1) * (h + 1));
        for (let cy = 0; cy <= h; cy++) {
            for (let cx = 0; cx <= w; cx++) {
                const cIdx = cy * cStride + cx;
                if (cornerFlat[cIdx]) {
                    cornerH[cIdx] = BASE_FLOOR_Y;
                    continue;
                }
                let touchesWater = false;
                let nearWater = false;
                for (let oy = -1; oy <= 0; oy++) {
                    for (let ox = -1; ox <= 0; ox++) {
                        const tx = cx + ox, ty = cy + oy;
                        if (tx >= 0 && tx < w && ty >= 0 && ty < h && isWaterBankFeat(featGrid[ty * w + tx])) {
                            touchesWater = true;
                        }
                    }
                }
                if (!touchesWater) {
                    for (let oy = -2; oy <= 1 && !nearWater; oy++) {
                        for (let ox = -2; ox <= 1 && !nearWater; ox++) {
                            const tx = cx + ox, ty = cy + oy;
                            if (tx >= 0 && tx < w && ty >= 0 && ty < h && isWaterBankFeat(featGrid[ty * w + tx])) {
                                nearWater = true;
                            }
                        }
                    }
                }
                if (touchesWater) {
                    cornerH[cIdx] = BASE_FLOOR_Y - 0.095;
                } else {
                    const wx = (cx - 0.5) * cs;
                    const wz = (cy - 0.5) * cs;
                    let rel = smoothHillRelief(wx, wz);
                    if (nearWater) rel *= 0.25;
                    cornerH[cIdx] = BASE_FLOOR_Y + rel;
                }
            }
        }
        d3d._outdoorCornerH = cornerH;
        d3d._outdoorW = w;
        d3d._outdoorH = h;
        d3d._outdoorCs = cs;

        // Bake RGBA DataTexture (max 256x256, usually w x h)
        const tw = Math.min(256, Math.max(2, w));
        const th = Math.min(256, Math.max(2, h));
        if (!d3d._outdoorTexBuf || d3d._outdoorTexW !== tw || d3d._outdoorTexH !== th) {
            d3d._outdoorTexBuf = new Uint8Array(tw * th * 4);
            d3d._outdoorTexW = tw;
            d3d._outdoorTexH = th;
            if (d3d._outdoorDataTex) d3d._outdoorDataTex.dispose();
            const dt = new THREE.DataTexture(d3d._outdoorTexBuf, tw, th, THREE.RGBAFormat);
            dt.minFilter = THREE.LinearFilter;
            dt.magFilter = THREE.LinearFilter;
            dt.wrapS = THREE.ClampToEdgeWrapping;
            dt.wrapT = THREE.ClampToEdgeWrapping;
            d3d._outdoorDataTex = dt;
        }
        const buf = d3d._outdoorTexBuf;
        const realmKey = String(d3d.realm || 'angband').toLowerCase();
        const realmSkies = (typeof root !== 'undefined' && root.Dungeon3DAtmosphere && root.Dungeon3DAtmosphere.REALM_TOWN_SKIES) || null;
        const sunPos = (realmSkies && realmSkies[realmKey] && realmSkies[realmKey].sunPos) || [-24, 18, 20];
        const sunHorizLen = Math.hypot(sunPos[0] || 0, sunPos[2] || 0) || 1;
        const sdx = (sunPos[0] || -24) / sunHorizLen;
        const sdz = (sunPos[2] || 20) / sunHorizLen;
        for (let py = 0; py < th; py++) {
            const ty = Math.min(h - 1, Math.floor((py / th) * h));
            for (let px = 0; px < tw; px++) {
                const tx = Math.min(w - 1, Math.floor((px / tw) * w));
                const f = featGrid[ty * w + tx];

                // R: Wall / building contact AO + baked directional sun lee & tree canopy shadows
                let ao = 255;
                if (isWallOrMountainFeat(f)) {
                    ao = 56;
                } else {
                    let cardWall = false, diagWall = false;
                    for (let oy = -1; oy <= 1; oy++) {
                        for (let ox = -1; ox <= 1; ox++) {
                            if (ox === 0 && oy === 0) continue;
                            const nx = tx + ox, ny = ty + oy;
                            if (nx >= 0 && nx < w && ny >= 0 && ny < h && isWallOrMountainFeat(featGrid[ny * w + nx])) {
                                if (ox === 0 || oy === 0) cardWall = true;
                                else diagWall = true;
                            }
                        }
                    }
                    ao = cardWall ? 152 : (diagWall ? 208 : 255);
                    let sunShadow = 255;
                    for (let step = 1; step <= 3; step++) {
                        const sx = Math.round(tx + sdx * step);
                        const sy = Math.round(ty + sdz * step);
                        if (sx < 0 || sx >= w || sy < 0 || sy >= h) continue;
                        const nf = featGrid[sy * w + sx];
                        if (isWallOrMountainFeat(nf)) {
                            sunShadow = Math.min(sunShadow, step === 1 ? 86 : (step === 2 ? 134 : 188));
                            break;
                        }
                        if (nf === 25 && step <= 2) {
                            sunShadow = Math.min(sunShadow, step === 1 ? 128 : 184);
                        }
                    }
                    ao = Math.min(ao, sunShadow);
                }

                // G: Urban plaza lane & central medallion zoning
                let plaza = 0;
                if (f === 1 || (f >= 2 && f <= 6) || (f >= 7 && f <= 14) || (f >= 32 && f <= 40)) {
                    const distStair = Math.hypot(tx - stairX, ty - stairY);
                    const ring = (distStair >= 2.2 && distStair <= 4.4) ? 255 : 210;
                    plaza = ring;
                } else if (f === 27) {
                    plaza = 110;
                }

                // B: Shoreline wetness & water proximity
                let shore = 0;
                if (isLiquidFeat(f)) {
                    shore = 255;
                } else {
                    let d1 = false, d2 = false;
                    for (let oy = -2; oy <= 2 && !d1; oy++) {
                        for (let ox = -2; ox <= 2 && !d1; ox++) {
                            const nx = tx + ox, ny = ty + oy;
                            if (nx >= 0 && nx < w && ny >= 0 && ny < h && isLiquidFeat(featGrid[ny * w + nx])) {
                                if (Math.abs(ox) <= 1 && Math.abs(oy) <= 1) d1 = true;
                                else d2 = true;
                            }
                        }
                    }
                    shore = d1 ? 185 : (d2 ? 96 : 0);
                }

                // A: Macro moss / brushwork variation
                const macroNoise = hash2(Math.floor(tx * 0.5), Math.floor(ty * 0.5)) * 0.65 + hash2(tx, ty) * 0.35;
                const alphaByte = Math.max(32, Math.min(240, Math.round(macroNoise * 220)));

                const outIdx = (py * tw + px) * 4;
                buf[outIdx] = ao;
                buf[outIdx + 1] = plaza;
                buf[outIdx + 2] = shore;
                buf[outIdx + 3] = alphaByte;
            }
        }
        d3d._outdoorDataTex.needsUpdate = true;

        return { featGrid, cornerH, cornerFlat, cStride };
    }

    function loadOutdoorGroundSet(d3d, setId, withNor, onReady) {
        if (!d3d || !setId || typeof THREE === 'undefined' || typeof THREE.TextureLoader !== 'function') return null;
        const v2p = (typeof root !== 'undefined' && root.Dungeon3DV2Pipeline) || null;
        if (!v2p || typeof v2p.loadTexture !== 'function') return null;
        if (!d3d._outdoorGroundTexCache) d3d._outdoorGroundTexCache = {};
        const existing = d3d._outdoorGroundTexCache[setId];
        if (existing) {
            if (existing.loaded && onReady) onReady(existing);
            return existing;
        }
        const compat = (typeof root !== 'undefined' && root.Dungeon3DCompat) || null;
        const isV2 = Boolean(compat && typeof compat.isV2 === 'function' && compat.isV2(THREE));
        const base = `/assets/polyhaven/textures/${setId}`;
        const mgr = (typeof d3d._getAssetLoadingManager === 'function') ? d3d._getAssetLoadingManager() : undefined;
        const texLoader = new THREE.TextureLoader(mgr);
        const entry = { id: setId, loaded: false, loading: true, diff: null, nor: null };
        d3d._outdoorGroundTexCache[setId] = entry;
        const prep = (t) => {
            if (!t) return null;
            if (THREE.RepeatWrapping !== undefined) {
                t.wrapS = THREE.RepeatWrapping;
                t.wrapT = THREE.RepeatWrapping;
            }
            if (d3d.renderer && d3d.renderer.capabilities && typeof d3d.renderer.capabilities.getMaxAnisotropy === 'function') {
                const aniso = (d3d.renderBudget && d3d.renderBudget.anisotropy) || 4;
                t.anisotropy = Math.min(aniso, Math.max(1, d3d.renderer.capabilities.getMaxAnisotropy()));
            }
            t._sharedTexture = true;
            t._outdoorOwned = true;
            if (isV2 && d3d.renderer && typeof d3d.renderer.initTexture === 'function') {
                try { d3d.renderer.initTexture(t); } catch (_) {}
            }
            return t;
        };
        const pDiff = v2p.loadTexture(d3d, texLoader, `${base}/diff.jpg`, prep, true);
        const pNor = withNor ? v2p.loadTexture(d3d, texLoader, `${base}/nor_gl.jpg`, prep, false) : Promise.resolve(null);
        Promise.all([pDiff, pNor]).then(([diff, nor]) => {
            if (!diff) { entry.loading = false; return; }
            entry.diff = diff;
            entry.nor = nor;
            entry.loaded = true;
            entry.loading = false;
            if (onReady) onReady(entry);
        }).catch(() => { entry.loading = false; });
        return entry;
    }

    function ensureOutdoorGroundSets(d3d) {
        if (!isV2Compat()) return;
        const lf = d3d && d3d._outdoorLayerFlags;
        if (!lf || (!lf.grass && !lf.dirt)) return;
        const onSetReady = () => {
            d3d._outdoorPhotogramGroundReady = Boolean(
                (d3d._outdoorGrassSet && d3d._outdoorGrassSet.loaded) ||
                (d3d._outdoorDirtSet && d3d._outdoorDirtSet.loaded) ||
                (d3d._outdoorForestSet && d3d._outdoorForestSet.loaded)
            );
            syncTerrainUniformsOnly(d3d);
            if (d3d.renderGovernor && typeof d3d.renderGovernor.wake === 'function') {
                d3d.renderGovernor.wake(180);
            }
        };
        if (lf.grass) {
            loadOutdoorGroundSet(d3d, 'leafy_grass', true, (entry) => {
                d3d._outdoorGrassSet = entry;
                onSetReady();
            });
            loadOutdoorGroundSet(d3d, 'forrest_ground_01', false, (entry) => {
                d3d._outdoorForestSet = entry;
                onSetReady();
            });
        }
        if (lf.dirt || lf.grass) {
            loadOutdoorGroundSet(d3d, 'brown_mud_dry', true, (entry) => {
                d3d._outdoorDirtSet = entry;
                onSetReady();
            });
        }
    }

    function ensureTerrainMaterial(d3d) {
        if (d3d._outdoorTerrainMat) return d3d._outdoorTerrainMat;
        const baseMap = (d3d.floorMaterial && d3d.floorMaterial.map) || d3d.floorTex || null;
        const baseNor = (d3d.floorMaterial && d3d.floorMaterial.normalMap) || d3d.floorNormal || null;
        const baseRough = (d3d.floorMaterial && d3d.floorMaterial.roughnessMap) || d3d.floorRoughness || null;
        const isV2 = isV2Compat();
        const lf = (d3d && d3d._outdoorLayerFlags) || { grass: true, dirt: true, rubble: true };
        const hasNaturalGround = Boolean(lf.grass || lf.dirt);
        const phGrass = hasNaturalGround && d3d._outdoorGrassSet && d3d._outdoorGrassSet.loaded ? d3d._outdoorGrassSet : null;
        const phDirt = hasNaturalGround && d3d._outdoorDirtSet && d3d._outdoorDirtSet.loaded ? d3d._outdoorDirtSet : null;
        const phForest = hasNaturalGround && d3d._outdoorForestSet && d3d._outdoorForestSet.loaded ? d3d._outdoorForestSet : null;
        const uniforms = Object.assign(createUniforms(d3d), {
            uTex1Diff: { value: lf.grass ? ((phGrass && phGrass.diff) || d3d.grassTex || baseMap) : baseMap },
            uTex1Nor: { value: lf.grass ? ((phGrass && phGrass.nor) || d3d.grassNormal || baseNor) : baseNor },
            uTex2Diff: { value: lf.dirt ? ((phDirt && phDirt.diff) || d3d.dirtTex || baseMap) : baseMap },
            uTex2Nor: { value: lf.dirt ? ((phDirt && phDirt.nor) || d3d.dirtNormal || baseNor) : baseNor },
            uTex3Diff: { value: (hasNaturalGround && phForest && phForest.diff) || (lf.rubble ? (d3d.rubbleTex || d3d.wallTex || baseMap) : baseMap) },
            uUseWebGl1Srgb: { value: isV2 ? 0.0 : 1.0 }
        });

        const mat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: baseMap,
            normalMap: baseNor,
            roughnessMap: isV2 ? baseRough : null,
            normalScale: typeof THREE.Vector2 === 'function' ? new THREE.Vector2(0.50, 0.50) : undefined,
            roughness: 0.96,
            metalness: 0.01,
            envMapIntensity: 0.32,
            vertexColors: true
        });
        [baseMap, baseNor, baseRough, uniforms.uTex1Diff.value, uniforms.uTex1Nor.value, uniforms.uTex2Diff.value, uniforms.uTex2Nor.value, uniforms.uTex3Diff.value].forEach((t) => {
            if (t && THREE.RepeatWrapping !== undefined) {
                t.wrapS = THREE.RepeatWrapping;
                t.wrapT = THREE.RepeatWrapping;
            }
        });
        mat.userData.outdoorUniforms = uniforms;
        mat.customProgramCacheKey = () => (isV2 ? 'yasd_outdoor_terrain_v2' : 'yasd_outdoor_terrain_v1');

        mat.onBeforeCompile = (shader) => {
            Object.assign(shader.uniforms, uniforms);
            shader.vertexShader = [
                'attribute vec4 aSplat;',
                'varying vec4 vSplat;',
                'varying vec3 vOutWp;',
                'varying vec2 vOutMapUv;',
                'varying vec3 vOutTanX;',
                'varying vec3 vOutTanZ;',
                'uniform vec2 uOutdoorMapInvSpan;'
            ].join('\n') + '\n' + shader.vertexShader.replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
                vSplat = aSplat;
                vec4 outWp4 = modelMatrix * vec4(transformed, 1.0);
                vOutWp = outWp4.xyz;
                vOutMapUv = clamp((outWp4.xz + vec2(1.0)) * uOutdoorMapInvSpan, vec2(0.002), vec2(0.998));
                vOutTanX = normalize((viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
                vOutTanZ = normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);`
            );

            let frag = [
                'varying vec4 vSplat;',
                'varying vec3 vOutWp;',
                'varying vec2 vOutMapUv;',
                'varying vec3 vOutTanX;',
                'varying vec3 vOutTanZ;',
                'uniform sampler2D uOutdoorTex;',
                'uniform sampler2D uTex1Diff;',
                'uniform sampler2D uTex1Nor;',
                'uniform sampler2D uTex2Diff;',
                isV2 ? 'uniform sampler2D uTex2Nor;\nuniform sampler2D uTex3Diff;' : '',
                'uniform float uUseWebGl1Srgb;',
                'uniform vec3 uOutdoorHorizonCol;',
                'vec3 yOutDecode(vec3 c) { return (uUseWebGl1Srgb > 0.5) ? pow(max(c, vec3(0.0)), vec3(2.2)) : c; }',
                'float yasdOHash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }',
                'float yasdOValueNoise(vec2 p) {',
                '    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
                '    return mix(mix(yasdOHash2(i), yasdOHash2(i + vec2(1.0, 0.0)), f.x), mix(yasdOHash2(i + vec2(0.0, 1.0)), yasdOHash2(i + vec2(1.0, 1.0)), f.x), f.y);',
                '}',
                'float yasdOFbm2(vec2 p) { return yasdOValueNoise(p) * 0.65 + yasdOValueNoise(p * 2.13 + vec2(17.3, 9.2)) * 0.35; }'
            ].join('\n') + '\n' + shader.fragmentShader;

            if (frag.includes('#include <map_fragment>')) {
                const mapBlock = [
                    '#include <map_fragment>',
                    'vec4 yOutSample = texture2D(uOutdoorTex, vOutMapUv);',
                    'vec2 ySplatUv = vOutWp.xz * 0.44;',
                    'vec2 yRotUv = vec2(vOutWp.x * 0.80 - vOutWp.z * 0.60, vOutWp.x * 0.60 + vOutWp.z * 0.80) * 0.19;',
                    'float yMacro = yasdOFbm2(vOutWp.xz * 0.16);',
                    'vec3 yC0 = diffuseColor.rgb;',
                    'float yDetailN = yasdOValueNoise(vOutWp.xz * 1.15 + vec2(4.7, 9.1));',
                    '#ifdef USE_MAP',
                    'if (vSplat.x > 0.015) {',
                    '    vec2 yStoneUvA = vec2(vOutWp.x * 0.94 + vOutWp.z * 0.34, -vOutWp.x * 0.34 + vOutWp.z * 0.94) * 0.25;',
                    '    vec2 yStoneUvB = yRotUv * 1.38;',
                    '    vec3 yC0A = yOutDecode(texture2D(map, yStoneUvA).rgb);',
                    '    vec3 yC0B = yOutDecode(texture2D(map, yStoneUvB).rgb);',
                    '    yC0 = mix(yC0A, yC0B, smoothstep(0.18, 0.82, yMacro));',
                    '}',
                    '#endif',
                    'yC0 *= mix(0.90, 1.09, yMacro);',
                    'vec3 yC1 = vec3(0.0);',
                    'vec3 yC2 = vec3(0.0);',
                    'vec3 yC3 = vec3(0.0);',
                    'float yStoneW = 1.0;',
                    'float maxSp = max(max(vSplat.x, vSplat.y), max(vSplat.z, vSplat.w));',
                    'if (vSplat.x < 0.985) {',
                    isV2
                        ? '    if (vSplat.y > 0.015) { yC1 = mix(yOutDecode(texture2D(uTex1Diff, ySplatUv).rgb), yOutDecode(texture2D(uTex1Diff, yRotUv).rgb), 0.32 + 0.24 * yMacro) * vec3(0.86, 1.04, 0.78); yC1 *= mix(vec3(0.88, 0.94, 0.84), vec3(1.07, 1.05, 0.93), yMacro); }'
                        : '    if (vSplat.y > 0.015 || vSplat.w > 0.015) yC1 = mix(yOutDecode(texture2D(uTex1Diff, ySplatUv).rgb), yOutDecode(texture2D(uTex1Diff, yRotUv).rgb), 0.32 + 0.24 * yMacro);',
                    '    if (vSplat.z > 0.015) yC2 = mix(yOutDecode(texture2D(uTex2Diff, ySplatUv * 1.12).rgb), yOutDecode(texture2D(uTex2Diff, yRotUv * 1.18).rgb), 0.30 + 0.22 * yMacro) * vec3(1.04, 0.98, 0.88);',
                    isV2
                        ? '    if (vSplat.w > 0.015) yC3 = mix(yOutDecode(texture2D(uTex3Diff, ySplatUv * 0.85).rgb), yOutDecode(texture2D(uTex3Diff, yRotUv * 0.92).rgb), 0.28) * vec3(0.98, 1.02, 0.90);'
                        : '    if (vSplat.w > 0.015) yC3 = yC1 * vec3(0.78, 0.86, 0.74);',
                    '    if (vSplat.y > 0.985) { diffuseColor.rgb = yC1; yStoneW = 0.0; }',
                    '    else if (vSplat.z > 0.985) { diffuseColor.rgb = yC2; yStoneW = 0.0; }',
                    '    else if (vSplat.w > 0.985) { diffuseColor.rgb = yC3; yStoneW = 0.0; }',
                    '    else {',
                    '    float h0 = (vSplat.x > 0.015) ? dot(yC0, vec3(0.3, 0.59, 0.11)) : 0.0;',
                    '    float h1 = (vSplat.y > 0.015) ? dot(yC1, vec3(0.3, 0.59, 0.11)) : 0.0;',
                    '    float h2 = (vSplat.z > 0.015) ? dot(yC2, vec3(0.3, 0.59, 0.11)) : 0.0;',
                    '    float h3 = (vSplat.w > 0.015) ? dot(yC3, vec3(0.3, 0.59, 0.11)) : 0.0;',
                    '    float warpN = yMacro * 0.58 + yDetailN * 0.42;',
                    '    float seamWarp = (maxSp < 0.985) ? ((warpN - 0.5) * 0.38 * smoothstep(0.02, 0.50, 1.0 - maxSp)) : 0.0;',
                    '    vec4 sw = max(vSplat + vec4(-seamWarp, seamWarp * 0.70, seamWarp * 0.45, -seamWarp * 0.25), vec4(0.001));',
                    '    float topH = max(max(sw.x + h0 * 0.28, sw.y + h1 * 0.28), max(sw.z + h2 * 0.28, sw.w + h3 * 0.28)) - 0.36;',
                    '    vec4 hb = max(vec4(sw.x + h0 * 0.28, sw.y + h1 * 0.28, sw.z + h2 * 0.28, sw.w + h3 * 0.28) - vec4(topH), vec4(0.001));',
                    '    hb /= (hb.x + hb.y + hb.z + hb.w);',
                    '    yStoneW = hb.x;',
                    '    vec3 blendCol = yC0 * hb.x + yC1 * hb.y + yC2 * hb.z + yC3 * hb.w;',
                    '    float gDirtEdge = smoothstep(0.08, 0.48, hb.y) * smoothstep(0.08, 0.48, hb.z);',
                    '    diffuseColor.rgb = mix(blendCol, blendCol * vec3(0.88, 0.85, 0.74), gDirtEdge * 0.38);',
                    '    }',
                    '} else {',
                    '    diffuseColor.rgb = yC0;',
                    '}',
                    'diffuseColor.rgb *= mix(0.86, 1.12, yOutSample.a);',
                    'float soilPlinth = 1.0 - smoothstep(0.0, 0.72, yOutSample.r);',
                    'diffuseColor.rgb *= mix(1.0, 0.54, soilPlinth * 0.78);',
                    'diffuseColor.rgb *= mix(vec3(0.42, 0.46, 0.56), vec3(1.0, 0.99, 0.97), clamp(yOutSample.r, 0.0, 1.0));',
                    'float medallion = smoothstep(0.78, 0.98, yOutSample.g) * yStoneW;',
                    'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.10, 1.05, 0.94), medallion * 0.42);',
                    'float gutterBand = (1.0 - smoothstep(0.50, 0.86, yOutSample.r)) * yStoneW;',
                    'float cobPuddle = smoothstep(0.58, 0.80, yMacro * 0.65 + yDetailN * 0.35) * yStoneW;',
                    'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.75, 0.80), gutterBand * 0.46);',
                    'diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * 0.76, uOutdoorHorizonCol * 0.34, 0.24), cobPuddle * 0.32);',
                    'float bankNoiseP = (yDetailN - 0.5) * 0.032;',
                    'float nearWat = smoothstep(0.18, 0.65, yOutSample.b);',
                    'float wetBank = (1.0 - smoothstep(-0.125 + bankNoiseP, -0.056 + bankNoiseP, vOutWp.y)) * nearWat;',
                    'float subBed = (1.0 - smoothstep(-0.22, -0.085, vOutWp.y)) * nearWat;',
                    'vec3 pebbleCol = mix(vec3(0.22, 0.20, 0.15), vec3(0.12, 0.12, 0.10), yDetailN);',
                    'diffuseColor.rgb = mix(diffuseColor.rgb, pebbleCol, wetBank * 0.72);',
                    'diffuseColor.rgb *= mix(1.0, 0.65, subBed);'
                ].join('\n');
                frag = frag.replace('#include <map_fragment>', mapBlock);
            }

            if (frag.includes('#include <roughnessmap_fragment>')) {
                const rBlock = [
                    '#include <roughnessmap_fragment>',
                    'float yShoreH = (1.0 - smoothstep(-0.14, -0.056, vOutWp.y)) * smoothstep(0.18, 0.65, yOutSample.b);',
                    'float yPuddleR = smoothstep(0.58, 0.80, yMacro * 0.65 + yDetailN * 0.35) * yStoneW;',
                    'float yGutterR = (1.0 - smoothstep(0.50, 0.86, yOutSample.r)) * yStoneW;',
                    'roughnessFactor = mix(roughnessFactor, 0.18, max(yPuddleR * 0.82, yGutterR * 0.42));',
                    'roughnessFactor = mix(roughnessFactor, 0.58, yShoreH * 0.65);'
                ].join('\n');
                frag = frag.replace('#include <roughnessmap_fragment>', rBlock);
            }

            if (frag.includes('#include <normal_fragment_maps>')) {
                const nBlock = [
                    '#include <normal_fragment_maps>',
                    'if (vSplat.y > 0.015 || vSplat.z > 0.015) {',
                    '    vec3 nBlend = vec3(0.0);',
                    '    if (vSplat.y > 0.015) nBlend += (texture2D(uTex1Nor, vOutWp.xz * 0.44).xyz * 2.0 - 1.0) * vSplat.y;',
                    isV2 ? '    if (vSplat.z > 0.015) nBlend += (texture2D(uTex2Nor, vOutWp.xz * 0.49).xyz * 2.0 - 1.0) * vSplat.z;' : '',
                    '    normal = normalize(normal + (vOutTanX * nBlend.x + vOutTanZ * nBlend.y) * 0.32);',
                    '}'
                ].join('\n');
                frag = frag.replace('#include <normal_fragment_maps>', nBlock);
            }

            shader.fragmentShader = frag;
        };
        mat.needsUpdate = true;
        d3d._outdoorTerrainMat = mat;
        return mat;
    }

    function buildTerrainGeometry(d3d, w, h, cs, field, biome) {
        const { featGrid, cornerH, cornerFlat, cStride } = field;
        const numVerts = (w + 1) * (h + 1);
        const visH = new Float32Array(numVerts);
        const waterFracGrid = new Float32Array(numVerts);
        const positions = new Float32Array(numVerts * 3);
        const normals = new Float32Array(numVerts * 3);
        const uvs = new Float32Array(numVerts * 2);
        const colors = new Float32Array(numVerts * 3);
        const splats = new Float32Array(numVerts * 4);

        const realm = String(d3d.realm || 'angband').toLowerCase();
        const isHeng = realm === 'hengband';
        const isSilq = realm === 'silq';
        const grassCol = (d3d.getBaseColour && d3d.getBaseColour(26, biome)) || new THREE.Color(0.32, 0.46, 0.24);
        const dirtCol = (d3d.getBaseColour && d3d.getBaseColour(27, biome)) || new THREE.Color(0.46, 0.36, 0.25);
        const floorCol = (biome && biome.floorColor) ? biome.floorColor : new THREE.Color(0.42, 0.41, 0.39);
        const shoreCol = new THREE.Color(isSilq ? 0.36 : 0.34, isSilq ? 0.40 : 0.42, isSilq ? 0.46 : 0.32);

        for (let cy = 0; cy <= h; cy++) {
            for (let cx = 0; cx <= w; cx++) {
                const vIdx = cy * cStride + cx;
                let wCnt = 0;
                for (let oy = -1; oy <= 0; oy++) {
                    for (let ox = -1; ox <= 0; ox++) {
                        const tx = cx + ox, ty = cy + oy;
                        if (tx >= 0 && tx < w && ty >= 0 && ty < h && isWaterBankFeat(featGrid[ty * w + tx])) {
                            wCnt++;
                        }
                    }
                }
                const wf = wCnt * 0.25;
                waterFracGrid[vIdx] = wf;
                if (wf >= 0.99) {
                    visH[vIdx] = BASE_FLOOR_Y - 0.32;
                } else if (wf > 0.0) {
                    if (cornerFlat && cornerFlat[vIdx]) {
                        visH[vIdx] = BASE_FLOOR_Y - (wf >= 0.5 ? 0.11 : 0.015);
                    } else {
                        const wx = (cx - 0.5) * cs;
                        const wz = (cy - 0.5) * cs;
                        const bankN = Math.sin(wx * 0.62 + Math.cos(wz * 0.54)) * 0.055 + Math.cos(wz * 0.88 - Math.sin(wx * 0.71)) * 0.04;
                        visH[vIdx] = (BASE_FLOOR_Y + 0.03) * (1.0 - wf) + (BASE_FLOOR_Y - 0.24) * wf + bankN;
                    }
                } else {
                    visH[vIdx] = cornerH[vIdx];
                }
            }
        }

        for (let cy = 0; cy <= h; cy++) {
            for (let cx = 0; cx <= w; cx++) {
                const vIdx = cy * cStride + cx;
                const wx = (cx - 0.5) * cs;
                const wz = (cy - 0.5) * cs;
                const wy = visH[vIdx];

                positions[vIdx * 3] = wx;
                positions[vIdx * 3 + 1] = wy;
                positions[vIdx * 3 + 2] = wz;
                uvs[vIdx * 2] = cx * 0.5;
                uvs[vIdx * 2 + 1] = cy * 0.5;

                // Finite difference normal from visual heights for smooth rounded banks
                const hL = visH[cy * cStride + Math.max(0, cx - 1)];
                const hR = visH[cy * cStride + Math.min(w, cx + 1)];
                const hD = visH[Math.max(0, cy - 1) * cStride + cx];
                const hU = visH[Math.min(h, cy + 1) * cStride + cx];
                const nx = hL - hR, ny = cs * 2.0, nz = hD - hU;
                const nLen = Math.hypot(nx, ny, nz) || 1.0;
                normals[vIdx * 3] = nx / nLen;
                normals[vIdx * 3 + 1] = ny / nLen;
                normals[vIdx * 3 + 2] = nz / nLen;

                // Splat weights from 4 touching tiles
                const layerFlags = d3d._outdoorLayerFlags || { grass: true, dirt: true, rubble: true };
                let wStone = 0, wGrass = 0, wDirt = 0, wShore = 0;
                for (let oy = -1; oy <= 0; oy++) {
                    for (let ox = -1; ox <= 0; ox++) {
                        const tx = cx + ox, ty = cy + oy;
                        if (tx < 0 || tx >= w || ty < 0 || ty >= h) {
                            if (layerFlags.grass) { wGrass += 0.5; wShore += 0.5; }
                            else { wStone += 1.0; }
                            continue;
                        }
                        const f = featGrid[ty * w + tx];
                        if (isWaterBankFeat(f)) {
                            wShore += 1.0;
                        } else if (f === 25) {
                            wShore += 0.65; wGrass += 0.35;
                        } else if (f === 26 || f === 42) {
                            wGrass += 1.0;
                        } else if (f === 27) {
                            wDirt += 1.0;
                        } else if (f === 30) {
                            wShore += 0.65; wGrass += 0.35;
                        } else {
                            wStone += 1.0;
                        }
                    }
                }
                const sSum = Math.max(0.001, wStone + wGrass + wDirt + wShore);
                const s0 = wStone / sSum, s1 = wGrass / sSum, s2 = wDirt / sSum, s3 = wShore / sSum;
                splats[vIdx * 4] = s0;
                splats[vIdx * 4 + 1] = s1;
                splats[vIdx * 4 + 2] = s2;
                splats[vIdx * 4 + 3] = s3;

                const hasNat = Boolean(isV2Compat() && (layerFlags.grass || layerFlags.dirt));
                const toneMod = hasNat ? (0.90 + hash2(cx * 0.5, cy * 0.5) * 0.14) : (0.88 + hash2(cx * 0.5, cy * 0.5) * 0.18);
                const gBoost = isHeng ? 0.94 : 1.0;
                const gR = hasNat ? 0.58 : grassCol.r, gG = hasNat ? 0.78 : grassCol.g, gB = hasNat ? 0.44 : grassCol.b;
                const dR = hasNat ? 0.76 : dirtCol.r, dG = hasNat ? 0.68 : dirtCol.g, dB = hasNat ? 0.56 : dirtCol.b;
                const shR = hasNat ? 0.56 : shoreCol.r, shG = hasNat ? 0.68 : shoreCol.g, shB = hasNat ? 0.46 : shoreCol.b;
                colors[vIdx * 3] = (floorCol.r * s0 + gR * s1 * gBoost + dR * s2 + shR * s3) * toneMod;
                colors[vIdx * 3 + 1] = (floorCol.g * s0 + gG * s1 + dG * s2 + shG * s3) * toneMod;
                colors[vIdx * 3 + 2] = (floorCol.b * s0 + gB * s1 + dB * s2 + shB * s3) * toneMod;
            }
        }

        const idxList = [];
        const extraPos = [];
        const extraNorm = [];
        const extraUv = [];
        const extraCol = [];
        const extraSplat = [];
        let extraCount = 0;

        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const f = featGrid[y * w + x];
                const isLava = f === 23 || f === 82 || f === 83;
                if (f === 6 || f === 41 || isLava) continue;
                const a = y * cStride + x;
                const b = y * cStride + (x + 1);
                const c = (y + 1) * cStride + x;
                const d = (y + 1) * cStride + (x + 1);
                const isW = isWaterBankFeat(f);
                if (isW || waterFracGrid[a] > 0 || waterFracGrid[b] > 0 || waterFracGrid[c] > 0 || waterFracGrid[d] > 0) {
                    const ctr = numVerts + extraCount;
                    extraCount++;
                    const avgY = (visH[a] + visH[b] + visH[c] + visH[d]) * 0.25;
                    const ctrY = isW ? Math.min(avgY, BASE_FLOOR_Y - 0.24) : avgY;
                    extraPos.push(x * cs, ctrY, y * cs);
                    extraNorm.push(0, 1, 0);
                    extraUv.push((x + 0.5) * 0.5, (y + 0.5) * 0.5);
                    for (let k = 0; k < 3; k++) {
                        extraCol.push((colors[a * 3 + k] + colors[b * 3 + k] + colors[c * 3 + k] + colors[d * 3 + k]) * 0.25);
                    }
                    for (let k = 0; k < 4; k++) {
                        extraSplat.push((splats[a * 4 + k] + splats[b * 4 + k] + splats[c * 4 + k] + splats[d * 4 + k]) * 0.25);
                    }
                    idxList.push(a, c, ctr, c, d, ctr, d, b, ctr, b, a, ctr);
                } else {
                    idxList.push(a, c, b, b, c, d);
                }
            }
        }

        const catF32 = (base, extra) => {
            if (!extra.length) return base;
            const out = new Float32Array(base.length + extra.length);
            out.set(base, 0);
            out.set(extra, base.length);
            return out;
        };

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(catF32(positions, extraPos), 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(catF32(normals, extraNorm), 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(catF32(uvs, extraUv), 2));
        geo.setAttribute('color', new THREE.BufferAttribute(catF32(colors, extraCol), 3));
        geo.setAttribute('aSplat', new THREE.BufferAttribute(catF32(splats, extraSplat), 4));
        geo.setIndex(idxList);
        geo.computeBoundingSphere();
        return geo;
    }

    function buildMacroMountainMesh(d3d, w, h, cs, field) {
        const { featGrid } = field;
        const pos = [], norm = [], col = [];
        const isSilq = d3d.realm === 'silq';
        const isHeng = d3d.realm === 'hengband';
        const baseRock = isSilq ? [0.36, 0.40, 0.48] : (isHeng ? [0.40, 0.36, 0.38] : [0.44, 0.43, 0.42]);
        const snowCol = [0.84, 0.88, 0.94];
        const mossCol = [0.28, 0.36, 0.25];

        const pushTri = (ax, ay, az, ar, ag, ab, bx, by, bz, br, bg, bb, cx, cy, cz, cr, cg, cb) => {
            const ux = bx - ax, uy = by - ay, uz = bz - az;
            const vx = cx - ax, vy = cy - ay, vz = cz - az;
            let nx = uy * vz - uz * vy;
            let ny = uz * vx - ux * vz;
            let nz = ux * vy - uy * vx;
            const nl = Math.hypot(nx, ny, nz) || 1.0;
            nx /= nl; ny /= nl; nz /= nl;
            pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
            norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
            col.push(ar, ag, ab, br, bg, bb, cr, cg, cb);
        };

        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                if (featGrid[y * w + x] !== 30) continue;
                let adjCount = 0;
                for (let oy = -1; oy <= 1; oy++) {
                    for (let ox = -1; ox <= 1; ox++) {
                        if (ox === 0 && oy === 0) continue;
                        const nx = x + ox, ny = y + oy;
                        if (nx < 0 || nx >= w || ny < 0 || ny >= h || featGrid[ny * w + nx] === 30) adjCount++;
                    }
                }
                const j1 = hash2(x, y);
                const j2 = hash2(x + 17, y + 31);
                const isPeak = adjCount >= 6;
                const peakH = (isPeak ? 6.4 : (adjCount >= 3 ? 4.4 : 2.8)) + j1 * 2.4;
                const baseR = (isPeak ? 1.55 : 1.32) + j2 * 0.24;
                const cx = x * cs + (j1 - 0.5) * 0.35;
                const cz = y * cs + (j2 - 0.5) * 0.35;
                const baseY = sampleGroundY(d3d, cx, cz) - 0.12;
                const apexX = cx + (j2 - 0.5) * 0.42;
                const apexZ = cz + (j1 - 0.5) * 0.42;
                const apexY = baseY + peakH;
                const hasSnow = peakH > 4.4;
                const midSnowMix = hasSnow ? Math.min(1.0, Math.max(0.0, (peakH - 4.0) / 3.2)) : 0.0;
                const topCol = hasSnow ? snowCol : [baseRock[0] * 1.18, baseRock[1] * 1.18, baseRock[2] * 1.18];
                const sides = 7;
                const midY = baseY + peakH * 0.56;
                const midCol = [
                    baseRock[0] * 1.08 * (1 - midSnowMix * 0.55) + snowCol[0] * (midSnowMix * 0.55),
                    baseRock[1] * 1.08 * (1 - midSnowMix * 0.55) + snowCol[1] * (midSnowMix * 0.55),
                    baseRock[2] * 1.08 * (1 - midSnowMix * 0.55) + snowCol[2] * (midSnowMix * 0.55)
                ];
                for (let i = 0; i < sides; i++) {
                    const a0 = (i / sides) * Math.PI * 2 + j1 * 1.2;
                    const a1 = ((i + 1) / sides) * Math.PI * 2 + j1 * 1.2;
                    const n0 = hash2(x + i, y);
                    const n1 = hash2(x + ((i + 1) % sides), y);
                    const r0 = baseR * (0.84 + n0 * 0.34);
                    const r1 = baseR * (0.84 + n1 * 0.34);
                    const x0 = cx + Math.cos(a0) * r0, z0 = cz + Math.sin(a0) * r0;
                    const x1 = cx + Math.cos(a1) * r1, z1 = cz + Math.sin(a1) * r1;
                    const mr0 = r0 * (0.42 + n0 * 0.14);
                    const mr1 = r1 * (0.42 + n1 * 0.14);
                    const mx0 = cx * 0.55 + apexX * 0.45 + Math.cos(a0) * mr0;
                    const mz0 = cz * 0.55 + apexZ * 0.45 + Math.sin(a0) * mr0;
                    const mx1 = cx * 0.55 + apexX * 0.45 + Math.cos(a1) * mr1;
                    const mz1 = cz * 0.55 + apexZ * 0.45 + Math.sin(a1) * mr1;
                    const my0 = midY + (n0 - 0.5) * 0.45;
                    const my1 = midY + (n1 - 0.5) * 0.45;
                    const mMix = j2 * 0.35;
                    const b0r = baseRock[0] * (1 - mMix) + mossCol[0] * mMix;
                    const b0g = baseRock[1] * (1 - mMix) + mossCol[1] * mMix;
                    const b0b = baseRock[2] * (1 - mMix) + mossCol[2] * mMix;
                    pushTri(x0, baseY, z0, b0r, b0g, b0b, mx0, my0, mz0, midCol[0], midCol[1], midCol[2], x1, baseY, z1, b0r, b0g, b0b);
                    pushTri(mx0, my0, mz0, midCol[0], midCol[1], midCol[2], mx1, my1, mz1, midCol[0], midCol[1], midCol[2], x1, baseY, z1, b0r, b0g, b0b);
                    pushTri(mx0, my0, mz0, midCol[0], midCol[1], midCol[2], apexX, apexY, apexZ, topCol[0], topCol[1], topCol[2], mx1, my1, mz1, midCol[0], midCol[1], midCol[2]);
                }
            }
        }
        if (pos.length === 0) return null;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        geo.computeBoundingSphere();
        const mat = d3d.mountainMaterial || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.04 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = 'OutdoorMacroMountains';
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        if (!d3d.mountainMaterial) mesh.userData._ownedMat = mat;
        return mesh;
    }

    function buildStairApronMesh(d3d, w, h, cs, field, mat) {
        const { featGrid } = field;
        const pos = [], norm = [], uv = [], col = [], splat = [];
        const addStrip = (x0, z0, x1, z1, y0, y1, nx, ny, nz) => {
            const pts = y0 === y1
                ? [[x0, y0, z0], [x0, y0, z1], [x1, y0, z0], [x1, y0, z0], [x0, y0, z1], [x1, y0, z1]]
                : [[x0, y0, z0], [x1, y0, z1], [x0, y1, z0], [x0, y1, z0], [x1, y0, z1], [x1, y1, z1]];
            for (const p of pts) {
                pos.push(p[0], p[1], p[2]);
                norm.push(nx, ny, nz);
                uv.push(p[0] * 0.25, p[2] * 0.25);
                col.push(0.46, 0.45, 0.43);
                splat.push(1.0, 0.0, 0.0, 0.0);
            }
        };
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                if (featGrid[y * w + x] !== 6) continue;
                const wx = x * cs, wz = y * cs;
                const topY = BASE_FLOOR_Y + 0.004;
                const botY = BASE_FLOOR_Y - 0.24;
                const o = cs * 0.53, ix = 0.72, iz = 0.80;
                // 4 flush stone collar aprons bridging full terrain edge [+-1.06] to stairwell curb [+-0.72, +-0.80]
                addStrip(wx - o, wz - o, wx + o, wz - iz, topY, topY, 0, 1, 0);
                addStrip(wx - o, wz + iz, wx + o, wz + o, topY, topY, 0, 1, 0);
                addStrip(wx - o, wz - iz, wx - ix, wz + iz, topY, topY, 0, 1, 0);
                addStrip(wx + ix, wz - iz, wx + o, wz + iz, topY, topY, 0, 1, 0);
                // Inner vertical pit skirt sealing downward
                addStrip(wx - ix, wz - iz, wx + ix, wz - iz, topY, botY, 0, 0, 1);
                addStrip(wx + ix, wz + iz, wx - ix, wz + iz, topY, botY, 0, 0, -1);
                addStrip(wx - ix, wz + iz, wx - ix, wz - iz, topY, botY, 1, 0, 0);
                addStrip(wx + ix, wz - iz, wx + ix, wz + iz, topY, botY, -1, 0, 0);
            }
        }
        if (pos.length === 0) return null;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        geo.setAttribute('aSplat', new THREE.Float32BufferAttribute(splat, 4));
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = 'OutdoorStairAprons';
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        mesh.renderOrder = 2;
        return mesh;
    }

    function ensureOutdoorWaterMaterial(d3d) {
        if (d3d._outdoorWaterMat) return d3d._outdoorWaterMat;
        if (!d3d._liquidTimeUniform) d3d._liquidTimeUniform = { value: 0 };
        if (!d3d._waterSkyTintUniform) {
            const Ctor = (typeof THREE !== 'undefined' && THREE.Color) ? THREE.Color : Object;
            d3d._waterSkyTintUniform = { value: new Ctor(0x88b4d6) };
        }
        const mat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 0.07,
            metalness: 0.02,
            envMapIntensity: 0.24,
            transparent: true,
            depthWrite: false
        });
        mat.userData = mat.userData || {};
        mat.customProgramCacheKey = () => 'yasd_outdoor_water_surface_v3';
        mat.onBeforeCompile = (shader) => {
            shader.uniforms.uYasdLiquidTime = d3d._liquidTimeUniform;
            shader.uniforms.uYasdWaterSkyTint = d3d._waterSkyTintUniform;
            shader.vertexShader = [
                'attribute float aDepth;',
                'uniform float uYasdLiquidTime;',
                'varying float vWaterDepth;',
                'varying vec3 vWaterWp;',
                'varying vec3 vWaterTanX;',
                'varying vec3 vWaterTanZ;'
            ].join('\n') + '\n' + shader.vertexShader.replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
                vWaterDepth = aDepth;
                vec4 wWp4 = modelMatrix * vec4(transformed, 1.0);
                transformed.y += (sin(wWp4.x * 1.8 + uYasdLiquidTime * 2.0) * 0.006 + cos(wWp4.z * 2.1 - uYasdLiquidTime * 1.6) * 0.005) * smoothstep(0.05, 0.45, aDepth);
                vWaterWp = (modelMatrix * vec4(transformed, 1.0)).xyz;
                vWaterTanX = normalize((viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
                vWaterTanZ = normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);`
            );
            let frag = [
                'uniform float uYasdLiquidTime;',
                'uniform vec3 uYasdWaterSkyTint;',
                'varying float vWaterDepth;',
                'varying vec3 vWaterWp;',
                'varying vec3 vWaterTanX;',
                'varying vec3 vWaterTanZ;',
                'float yasdWOHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }',
                'float yasdWONoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(yasdWOHash(i), yasdWOHash(i + vec2(1.0, 0.0)), f.x), mix(yasdWOHash(i + vec2(0.0, 1.0)), yasdWOHash(i + vec2(1.0, 1.0)), f.x), f.y); }',
                'float yasdWOFbm(vec2 p) { return yasdWONoise(p) * 0.65 + yasdWONoise(p * 2.13 + vec2(17.3, 9.2)) * 0.35; }'
            ].join('\n') + '\n' + shader.fragmentShader;
            if (frag.includes('#include <map_fragment>')) {
                frag = frag.replace(
                    '#include <map_fragment>',
                    `#include <map_fragment>
                    float edgeW = clamp(vWaterDepth + (yasdWOFbm(vWaterWp.xz * 0.65) - 0.5) * 0.40, 0.0, 1.0);
                    diffuseColor.a = smoothstep(0.06, 0.34, edgeW) * mix(0.68, 0.92, smoothstep(0.34, 0.90, edgeW));
                    if (diffuseColor.a < 0.015) discard;
                    vec3 shallowCol = vec3(0.030, 0.115, 0.135);
                    vec3 deepCol = vec3(0.008, 0.042, 0.078);
                    diffuseColor.rgb = mix(shallowCol, deepCol, smoothstep(0.32, 0.90, edgeW));`
                );
            }
            if (frag.includes('#include <normal_fragment_maps>')) {
                frag = frag.replace(
                    '#include <normal_fragment_maps>',
                    `#include <normal_fragment_maps>
                    float dHxW = 0.09 * cos(vWaterWp.x * 5.8 + vWaterWp.z * 2.6 + uYasdLiquidTime * 2.4) - 0.07 * sin(vWaterWp.x * 11.4 - vWaterWp.z * 7.2 - uYasdLiquidTime * 2.9);
                    float dHzW = 0.09 * sin(vWaterWp.z * 6.2 - vWaterWp.x * 3.1 + uYasdLiquidTime * 2.1) + 0.07 * cos(vWaterWp.z * 12.1 + vWaterWp.x * 6.4 - uYasdLiquidTime * 3.1);
                    normal = normalize(normal + vWaterTanX * dHxW + vWaterTanZ * dHzW);`
                );
            }
            if (frag.includes('#include <emissivemap_fragment>')) {
                frag = frag.replace(
                    '#include <emissivemap_fragment>',
                    `#include <emissivemap_fragment>
                    vec3 wN = normalize(normal);
                    vec3 wV = normalize(vViewPosition);
                    float wFres = 0.04 + 0.96 * pow(1.0 - clamp(abs(dot(wN, wV)), 0.0, 1.0), 4.0);
                    float edgeBand = smoothstep(0.10, 0.24, edgeW) * (1.0 - smoothstep(0.24, 0.44, edgeW));
                    float shoreLap = smoothstep(0.50, 0.95, sin(vWaterWp.x * 3.6 + vWaterWp.z * 3.2 - uYasdLiquidTime * 2.6) * 0.5 + 0.5);
                    totalEmissiveRadiance += uYasdWaterSkyTint * (wFres * 0.08) + vec3(0.45, 0.62, 0.68) * (edgeBand * shoreLap * 0.03);`
                );
            }
            if (frag.includes('#include <lights_fragment_end>')) {
                frag = frag.replace(
                    '#include <lights_fragment_end>',
                    `#include <lights_fragment_end>
                    reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(0.42));
                    reflectedLight.indirectSpecular = min(reflectedLight.indirectSpecular, vec3(0.28));`
                );
            }
            shader.fragmentShader = frag;
        };
        mat.needsUpdate = true;
        d3d._outdoorWaterMat = mat;
        return mat;
    }

    function buildOutdoorWaterMesh(d3d, w, h, cs, field) {
        const { featGrid, cStride } = field;
        let hasWater = false;
        for (let i = 0; i < featGrid.length; i++) {
            if (isWaterBankFeat(featGrid[i])) { hasWater = true; break; }
        }
        if (!hasWater) {
            d3d._outdoorHasWater = false;
            return null;
        }
        d3d._outdoorHasWater = true;
        const numVerts = (w + 1) * (h + 1);
        const positions = new Float32Array(numVerts * 3);
        const normals = new Float32Array(numVerts * 3);
        const depths = new Float32Array(numVerts);
        for (let cy = 0; cy <= h; cy++) {
            for (let cx = 0; cx <= w; cx++) {
                const vIdx = cy * cStride + cx;
                positions[vIdx * 3] = (cx - 0.5) * cs;
                positions[vIdx * 3 + 1] = WATER_SURFACE_Y;
                positions[vIdx * 3 + 2] = (cy - 0.5) * cs;
                normals[vIdx * 3 + 1] = 1.0;
                let dSum = 0;
                for (let oy = -1; oy <= 0; oy++) {
                    for (let ox = -1; ox <= 0; ox++) {
                        const tx = cx + ox, ty = cy + oy;
                        if (tx >= 0 && tx < w && ty >= 0 && ty < h) {
                            const f = featGrid[ty * w + tx];
                            if (f === 29 || f === 80) dSum += 1.0;
                            else if (f === 28 || f === 84) dSum += 0.68;
                            else if (f === 31) dSum += 0.48;
                        }
                    }
                }
                depths[vIdx] = dSum * 0.25;
            }
        }
        const idxList = [];
        const extraPos = [];
        const extraNorm = [];
        const extraDepth = [];
        let extraCount = 0;
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                let adj = false;
                for (let oy = -1; oy <= 1 && !adj; oy++) {
                    for (let ox = -1; ox <= 1; ox++) {
                        const nx = x + ox, ny = y + oy;
                        if (nx >= 0 && nx < w && ny >= 0 && ny < h && isWaterBankFeat(featGrid[ny * w + nx])) {
                            adj = true; break;
                        }
                    }
                }
                if (!adj) continue;
                const a = y * cStride + x;
                const b = y * cStride + (x + 1);
                const c = (y + 1) * cStride + x;
                const d = (y + 1) * cStride + (x + 1);
                const f = featGrid[y * w + x];
                const ctrD = (f === 29 || f === 80) ? 1.0 : ((f === 28 || f === 84) ? 0.72 : (f === 31 ? 0.50 : 0.0));
                const ctr = numVerts + extraCount;
                extraCount++;
                extraPos.push(x * cs, WATER_SURFACE_Y, y * cs);
                extraNorm.push(0, 1, 0);
                extraDepth.push(ctrD);
                idxList.push(a, c, ctr, c, d, ctr, d, b, ctr, b, a, ctr);
            }
        }
        if (idxList.length === 0) return null;
        const catF32 = (base, extra) => {
            if (!extra.length) return base;
            const out = new Float32Array(base.length + extra.length);
            out.set(base, 0);
            out.set(extra, base.length);
            return out;
        };
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(catF32(positions, extraPos), 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(catF32(normals, extraNorm), 3));
        geo.setAttribute('aDepth', new THREE.BufferAttribute(catF32(depths, extraDepth), 1));
        geo.setIndex(idxList);
        geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, ensureOutdoorWaterMaterial(d3d));
        mesh.name = 'OutdoorWaterSurface';
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        mesh.renderOrder = 3;
        return mesh;
    }

    function syncLegacyWaterVisibility(d3d) {
        if (!d3d) return;
        const hide = Boolean(d3d._outdoorActive && d3d._outdoorHasWater);
        for (const m of [d3d.waterMesh, d3d.deepWaterMesh, d3d.swampMesh]) {
            if (m) m.visible = hide ? false : ((m.count || 0) > 0);
        }
    }

    function buildHorizonSkirtMesh(d3d, w, h, cs) {
        const cx = (w - 1) * cs * 0.5;
        const cz = (h - 1) * cs * 0.5;
        const halfW = w * cs * 0.5 + 1.5;
        const halfH = h * cs * 0.5 + 1.5;
        const segs = 64;
        const pos = [], norm = [], col = [];
        const fogCol = (d3d.scene && d3d.scene.fog && d3d.scene.fog.color) ? d3d.scene.fog.color : new THREE.Color(0x88a0b8);
        const lf = d3d._outdoorLayerFlags || { grass: true };
        const groundCol = lf.grass ? new THREE.Color(0x526b36) : new THREE.Color(0x52504b);
        const midCol = lf.grass ? new THREE.Color(0x465c34) : new THREE.Color(0x4a4d4c);
        if (typeof midCol.lerp === 'function') midCol.lerp(fogCol, 0.42);
        const highCol = (fogCol && typeof fogCol.clone === 'function') ? fogCol.clone() : new THREE.Color(0x88a0b8).copy(fogCol);

        const edgePt = (ang, pad, hOff) => {
            const dirX = Math.cos(ang), dirZ = Math.sin(ang);
            const sx = Math.abs(dirX) > 1e-4 ? halfW / Math.abs(dirX) : 1e6;
            const sz = Math.abs(dirZ) > 1e-4 ? halfH / Math.abs(dirZ) : 1e6;
            const dBase = Math.min(sx, sz) + pad;
            const wx = cx + dirX * dBase, wz = cz + dirZ * dBase;
            return [wx, BASE_FLOOR_Y + hOff, wz];
        };

        for (let i = 0; i < segs; i++) {
            const t0 = (i / segs) * Math.PI * 2;
            const t1 = ((i + 1) / segs) * Math.PI * 2;
            const midH0 = 0.35 + Math.sin(t0 * 3.0) * 0.14 + Math.cos(t0 * 7.0) * 0.08;
            const midH1 = 0.35 + Math.sin(t1 * 3.0) * 0.14 + Math.cos(t1 * 7.0) * 0.08;
            const ridgeH0 = 0.85 + Math.sin(t0 * 5.0 + 1.1) * 0.25 + Math.cos(t0 * 11.0) * 0.15;
            const ridgeH1 = 0.85 + Math.sin(t1 * 5.0 + 1.1) * 0.25 + Math.cos(t1 * 11.0) * 0.15;

            const pIn0Raw = edgePt(t0, -2.5, 0.04);
            const pIn1Raw = edgePt(t1, -2.5, 0.04);
            const pIn0 = [pIn0Raw[0], BASE_FLOOR_Y + smoothHillRelief(pIn0Raw[0], pIn0Raw[2]) * 0.65, pIn0Raw[2]];
            const pIn1 = [pIn1Raw[0], BASE_FLOOR_Y + smoothHillRelief(pIn1Raw[0], pIn1Raw[2]) * 0.65, pIn1Raw[2]];
            const pMid0 = edgePt(t0, 36.0, midH0);
            const pMid1 = edgePt(t1, 36.0, midH1);
            const pOut0 = edgePt(t0, 145.0, ridgeH0);
            const pOut1 = edgePt(t1, 145.0, ridgeH1);

            pos.push(...pIn0, ...pMid0, ...pIn1, ...pIn1, ...pMid0, ...pMid1);
            pos.push(...pMid0, ...pOut0, ...pMid1, ...pMid1, ...pOut0, ...pOut1);
            for (let k = 0; k < 12; k++) norm.push(0, 1, 0);
            col.push(groundCol.r, groundCol.g, groundCol.b, midCol.r, midCol.g, midCol.b, groundCol.r, groundCol.g, groundCol.b);
            col.push(groundCol.r, groundCol.g, groundCol.b, midCol.r, midCol.g, midCol.b, midCol.r, midCol.g, midCol.b);
            col.push(midCol.r, midCol.g, midCol.b, highCol.r, highCol.g, highCol.b, midCol.r, midCol.g, midCol.b);
            col.push(midCol.r, midCol.g, midCol.b, highCol.r, highCol.g, highCol.b, highCol.r, highCol.g, highCol.b);
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        geo.computeBoundingSphere();
        const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true, side: THREE.FrontSide });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = 'OutdoorHorizonSkirt';
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.userData._ownedMat = mat;
        return mesh;
    }

    function syncWorldOutdoorUniforms(d3d) {
        if (!d3d) return;
        if (Array.isArray(d3d._ws81PbrMaterials)) {
            for (let i = 0; i < d3d._ws81PbrMaterials.length; i++) {
                syncMaterialUniforms(d3d._ws81PbrMaterials[i], d3d);
            }
        }
        if (d3d.waterMaterial) syncMaterialUniforms(d3d.waterMaterial, d3d);
        if (d3d.deepWaterMaterial) syncMaterialUniforms(d3d.deepWaterMaterial, d3d);
    }

    function clearOutdoorGroup(d3d) {
        if (d3d) {
            d3d._outdoorActive = false;
            d3d._outdoorHasWater = false;
            d3d._outdoorLayerFlags = null;
            syncLegacyWaterVisibility(d3d);
            syncWorldOutdoorUniforms(d3d);
        }
        if (!d3d || !d3d._outdoorGroup) return;
        const grp = d3d._outdoorGroup;
        if (grp.parent) grp.parent.remove(grp);
        grp.traverse((child) => {
            if (child.geometry && typeof child.geometry.dispose === 'function') child.geometry.dispose();
            if (child.userData && child.userData._ownedMat && typeof child.userData._ownedMat.dispose === 'function') {
                child.userData._ownedMat.dispose();
            }
        });
        d3d._outdoorGroup = null;
        d3d._outdoorTerrainMesh = null;
        d3d._outdoorSig = '';
    }

    function updateOutdoorMap(d3d, map, w, h, outdoors, biome) {
        if (!d3d || !d3d.scene || typeof THREE === 'undefined') return false;
        if (!outdoors || !map || !Array.isArray(map.rows) || w <= 0 || h <= 0) {
            if (d3d._outdoorGroup) {
                d3d._outdoorGroup.visible = false;
                if (d3d._outdoorGroup.parent && typeof d3d._outdoorGroup.parent.remove === 'function') {
                    d3d._outdoorGroup.parent.remove(d3d._outdoorGroup);
                    d3d._outdoorGroup._detachedFromScene = true;
                }
            }
            d3d._outdoorActive = false;
            d3d._outdoorHasWater = false;
            syncLegacyWaterVisibility(d3d);
            syncWorldOutdoorUniforms(d3d);
            return false;
        }
        d3d._outdoorActive = true;
        const cs = d3d.cellSize || 2.0;
        let fHash = 2166136261;
        for (let ry = 0; ry < map.rows.length; ry++) {
            const fs = map.rows[ry] && map.rows[ry].f;
            if (!fs) continue;
            for (let ci = 0; ci < fs.length; ci++) {
                fHash ^= fs.charCodeAt(ci);
                fHash = Math.imul(fHash, 16777619);
            }
        }
        const sig = `${d3d.realm || 'angband'}|${w}x${h}|${Boolean(d3d._hasTrueTown)}|${(fHash >>> 0).toString(36)}:${(biome && biome.name) || ''}`;
        if (d3d._outdoorGroup && d3d._outdoorSig === sig) {
            if ((d3d._outdoorGroup._detachedFromScene || !d3d._outdoorGroup.parent) && d3d.scene && typeof d3d.scene.add === 'function') {
                d3d.scene.add(d3d._outdoorGroup);
                d3d._outdoorGroup._detachedFromScene = false;
            }
            d3d._outdoorGroup.visible = true;
            d3d._outdoorHasWater = Boolean(d3d._outdoorGroup.getObjectByName && d3d._outdoorGroup.getObjectByName('OutdoorWaterSurface'));
            syncLegacyWaterVisibility(d3d);
            syncTerrainUniformsOnly(d3d);
            return true;
        }
        clearOutdoorGroup(d3d);
        d3d._outdoorActive = true;

        const field = computeFieldAndTex(d3d, map, w, h, cs);
        if (d3d._outdoorLayerFlags && (d3d._outdoorLayerFlags.grass || d3d._outdoorLayerFlags.dirt)) {
            ensureOutdoorGroundSets(d3d);
        }
        const grp = new THREE.Group();
        grp.name = 'OutdoorWorldGroup';

        const terrGeo = buildTerrainGeometry(d3d, w, h, cs, field, biome);
        const terrMat = ensureTerrainMaterial(d3d);
        syncMaterialUniforms(terrMat, d3d);
        const terrMesh = new THREE.Mesh(terrGeo, terrMat);
        terrMesh.name = 'OutdoorTerrainMesh';
        terrMesh.receiveShadow = true;
        terrMesh.castShadow = false;
        terrMesh.renderOrder = 2;
        grp.add(terrMesh);

        const waterMesh = buildOutdoorWaterMesh(d3d, w, h, cs, field);
        if (waterMesh) grp.add(waterMesh);
        syncLegacyWaterVisibility(d3d);

        const stairApronMesh = buildStairApronMesh(d3d, w, h, cs, field, terrMat);
        if (stairApronMesh) grp.add(stairApronMesh);

        const mtnMesh = buildMacroMountainMesh(d3d, w, h, cs, field);
        if (mtnMesh) grp.add(mtnMesh);

        if (isV2Compat()) {
            const skirtMesh = buildHorizonSkirtMesh(d3d, w, h, cs);
            if (skirtMesh) grp.add(skirtMesh);
        }

        d3d.scene.add(grp);
        d3d._outdoorGroup = grp;
        d3d._outdoorTerrainMesh = terrMesh;
        d3d._outdoorSig = sig;
        syncTerrainUniformsOnly(d3d);
        return true;
    }

    function syncTerrainUniformsOnly(d3d) {
        if (!d3d) return;
        const tm = d3d._outdoorTerrainMat;
        if (tm) {
            const isV2 = isV2Compat();
            const stoneSet = (d3d._hasTrueTown && d3d._townStoneTexSet && d3d._townStoneTexSet.diff) ? d3d._townStoneTexSet : null;
            const nextMap = (stoneSet && stoneSet.diff) || (d3d.floorMaterial && d3d.floorMaterial.map) || d3d.floorTex || null;
            const nextNor = (stoneSet && stoneSet.nor) || (d3d.floorMaterial && d3d.floorMaterial.normalMap) || d3d.floorNormal || null;
            const nextRough = isV2 ? ((stoneSet && stoneSet.arm) || (d3d.floorMaterial && d3d.floorMaterial.roughnessMap) || d3d.floorRoughness || null) : null;
            let nullTransition = false;
            if ((tm.map === null) !== (nextMap === null)) nullTransition = true;
            if ((tm.normalMap === null) !== (nextNor === null)) nullTransition = true;
            if (isV2 && (tm.roughnessMap === null) !== (nextRough === null)) nullTransition = true;
            tm.map = nextMap;
            tm.normalMap = nextNor;
            tm.roughnessMap = nextRough;
            const lf = d3d._outdoorLayerFlags || { grass: true, dirt: true, rubble: true };
            const hasNat = Boolean(lf.grass || lf.dirt);
            const phG = hasNat && d3d._outdoorGrassSet && d3d._outdoorGrassSet.loaded ? d3d._outdoorGrassSet : null;
            const phD = hasNat && d3d._outdoorDirtSet && d3d._outdoorDirtSet.loaded ? d3d._outdoorDirtSet : null;
            const phF = hasNat && d3d._outdoorForestSet && d3d._outdoorForestSet.loaded ? d3d._outdoorForestSet : null;
            const u = tm.userData && tm.userData.outdoorUniforms;
            if (u) {
                u.uTex1Diff.value = lf.grass ? ((phG && phG.diff) || (d3d.grassMaterial && d3d.grassMaterial.map) || d3d.grassTex || nextMap) : nextMap;
                u.uTex1Nor.value = lf.grass ? ((phG && phG.nor) || (d3d.grassMaterial && d3d.grassMaterial.normalMap) || d3d.grassNormal || nextNor) : nextNor;
                u.uTex2Diff.value = lf.dirt ? ((phD && phD.diff) || (d3d.dirtMaterial && d3d.dirtMaterial.map) || d3d.dirtTex || nextMap) : nextMap;
                u.uTex2Nor.value = lf.dirt ? ((phD && phD.nor) || (d3d.dirtMaterial && d3d.dirtMaterial.normalMap) || d3d.dirtNormal || nextNor) : nextNor;
                u.uTex3Diff.value = (hasNat && phF && phF.diff) || (lf.rubble ? ((d3d.rubbleMaterial && d3d.rubbleMaterial.map) || d3d.rubbleTex || d3d.wallTex || nextMap) : nextMap);
            }
            const maxAniso = (d3d.renderer && d3d.renderer.capabilities && typeof d3d.renderer.capabilities.getMaxAnisotropy === 'function')
                ? d3d.renderer.capabilities.getMaxAnisotropy()
                : 1;
            const tgtAniso = Math.min((d3d.renderBudget && d3d.renderBudget.anisotropy) || 8, Math.max(1, maxAniso));
            const wrapTex = (t) => {
                if (!t) return;
                if (THREE.RepeatWrapping !== undefined) {
                    t.wrapS = THREE.RepeatWrapping;
                    t.wrapT = THREE.RepeatWrapping;
                }
                if (THREE.LinearMipmapLinearFilter !== undefined) t.minFilter = THREE.LinearMipmapLinearFilter;
                t.anisotropy = tgtAniso;
            };
            wrapTex(tm.map);
            wrapTex(tm.normalMap);
            wrapTex(tm.roughnessMap);
            if (u) {
                wrapTex(u.uTex1Diff.value);
                wrapTex(u.uTex1Nor.value);
                wrapTex(u.uTex2Diff.value);
                wrapTex(u.uTex2Nor.value);
                wrapTex(u.uTex3Diff.value);
            }
            if (nullTransition) tm.needsUpdate = true;
            syncMaterialUniforms(tm, d3d);
        }
        syncWorldOutdoorUniforms(d3d);
    }

    function getArchWallUniformDecls() {
        return [
            'uniform sampler2D uOutdoorTex;',
            'uniform vec2 uOutdoorMapInvSpan;',
            'uniform float uOutdoorActive;',
            'uniform vec3 uOutdoorSunDir;',
            'uniform vec3 uOutdoorHorizonCol;'
        ].join('\n');
    }

    function getArchWallRoughnessGlsl() {
        return [
            'if (uOutdoorActive > 0.5) {',
            '    vec2 outUv = clamp((vWorldPos.xz + vec2(1.0)) * uOutdoorMapInvSpan, vec2(0.002), vec2(0.998));',
            '    vec4 outS = texture2D(uOutdoorTex, outUv);',
            '    float plinthDamp = (1.0 - smoothstep(0.08, 0.65, vWorldPos.y)) * mix(0.65, 1.0, 1.0 - outS.r);',
            '    diffuseColor.rgb *= mix(1.0, 0.66, plinthDamp * 0.72);',
            '    roughnessFactor = mix(roughnessFactor, 0.34, plinthDamp * 0.45);',
            '    float underEave = smoothstep(2.35, 2.95, vWorldPos.y) * (1.0 - abs(vWorldNormal.y));',
            '    diffuseColor.rgb *= mix(1.0, 0.76, underEave * 0.58);',
            '}'
        ].join('\n');
    }

    function getArchWallEmissiveAndFogGlsl() {
        return [
            'if (uOutdoorActive > 0.5) {',
            '    vec3 vOutDir = normalize(vViewPosition);',
            '    float rimGrazing = pow(1.0 - clamp(abs(dot(normalize(normal), vOutDir)), 0.0, 1.0), 3.0);',
            '    totalEmissiveRadiance += uOutdoorHorizonCol * (rimGrazing * 0.055 * smoothstep(0.0, 1.5, vWorldPos.y));',
            '}'
        ].join('\n');
    }

    function getArchWallFogGlsl() {
        return [
            'if (uOutdoorActive > 0.5) {',
            '    vec3 rayDirW = normalize(vWorldPos - cameraPosition);',
            '    float mieAmt = pow(max(0.0, dot(rayDirW, normalize(uOutdoorSunDir))), 6.0);',
            '    float distHaze = smoothstep(14.0, 72.0, length(vWorldPos.xz - cameraPosition.xz));',
            '    outgoingLight = mix(outgoingLight, mix(uOutdoorHorizonCol, vec3(1.0, 0.88, 0.70), mieAmt * 0.45), distHaze * 0.34);',
            '}'
        ].join('\n');
    }

    function getArchWallFogGlslR128() {
        return [
            'if (uOutdoorActive > 0.5) {',
            '    vec3 rayDirW = normalize(vWorldPos - cameraPosition);',
            '    float mieAmt = pow(max(0.0, dot(rayDirW, normalize(uOutdoorSunDir))), 6.0);',
            '    float distHaze = smoothstep(14.0, 72.0, length(vWorldPos.xz - cameraPosition.xz));',
            '    gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(uOutdoorHorizonCol, vec3(1.0, 0.88, 0.70), mieAmt * 0.45), distHaze * 0.34);',
            '}'
        ].join('\n');
    }

    function getWaterShoreGlsl() {
        return [
            'if (uOutdoorActive > 0.5) {',
            '    vec2 outWUv = clamp((vYasdWaterWorldPos.xz + vec2(1.0)) * uOutdoorMapInvSpan, vec2(0.002), vec2(0.998));',
            '    float shoreProximity = texture2D(uOutdoorTex, outWUv).b;',
            '    float lap = 0.5 + 0.5 * sin(yasdWp.x * 3.8 + yasdWp.y * 4.1 - uYasdLiquidTime * 3.1);',
            '    float bankFoam = smoothstep(0.42, 0.88, shoreProximity) * smoothstep(0.35, 0.92, lap);',
            '    totalEmissiveRadiance += vec3(0.82, 0.91, 0.96) * bankFoam * 0.24;',
            '}'
        ].join('\n');
    }

    function pickInitialVistaFacing(d3d, map, px, py, w, h, outdoors) {
        const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]];
        const isOpaque = (tx, ty) => {
            if (tx < 0 || tx >= w || ty < 0 || ty >= h) return true;
            const f = d3d && typeof d3d.getFeatAt === 'function' ? d3d.getFeatAt(map, tx, ty) : readRawFeat(map, tx, ty, w, h);
            const g = d3d && typeof d3d.getGlyphAt === 'function' ? d3d.getGlyphAt(map, tx, ty) : ((map.rows[ty] && map.rows[ty].g) ? map.rows[ty].g[tx] : ' ');
            if (!outdoors && f === 0) return true;
            if (d3d && typeof d3d.isSolidWall === 'function' && d3d.isSolidWall(f)) return true;
            return g === '#';
        };
        let bestDir = 0, bestScore = -1e9;
        for (let d = 0; d < 4; d++) {
            const [dx, dy] = dirs[d];
            let score = 0;
            let openDist = 0;
            for (let s = 1; s <= 18; s++) {
                const tx = px + dx * s, ty = py + dy * s;
                if (isOpaque(tx, ty)) {
                    if (s === 1) score -= 140;
                    else if (s <= 2) score -= 45;
                    break;
                }
                openDist = s;
                score += (outdoors ? 11 : 10);
                const f = d3d && typeof d3d.getFeatAt === 'function' ? d3d.getFeatAt(map, tx, ty) : readRawFeat(map, tx, ty, w, h);
                const g = d3d && typeof d3d.getGlyphAt === 'function' ? d3d.getGlyphAt(map, tx, ty) : ((map.rows[ty] && map.rows[ty].g) ? map.rows[ty].g[tx] : ' ');
                if ((f >= 7 && f <= 14) || (f >= 32 && f <= 40)) score += 32;
                else if (f === 6 || f === 5) score += 26;
                else if (f === 2 || f === 3 || g === '{' || g === '_') score += 20;
                if (s <= 4) {
                    const leftOpen = !isOpaque(tx - dy, ty + dx);
                    const rightOpen = !isOpaque(tx + dy, ty - dx);
                    if (leftOpen) score += (outdoors ? 8 : 4);
                    if (rightOpen) score += (outdoors ? 8 : 4);
                    if (outdoors && s <= 2 && !leftOpen && !rightOpen) score -= 38;
                }
            }
            if (outdoors && openDist >= 8) score += 28;
            if (score > bestScore) { bestScore = score; bestDir = d; }
        }
        return bestDir;
    }

    function dispose(d3d) {
        clearOutdoorGroup(d3d);
        d3d._outdoorActive = true;
        if (d3d && d3d._outdoorDataTex) {
            d3d._outdoorDataTex.dispose();
            d3d._outdoorDataTex = null;
        }
        if (d3d && d3d._outdoorTerrainMat) {
            d3d._outdoorTerrainMat.dispose();
            d3d._outdoorTerrainMat = null;
        }
        if (d3d && d3d._outdoorWaterMat) {
            d3d._outdoorWaterMat.dispose();
            d3d._outdoorWaterMat = null;
        }
        if (d3d && d3d._outdoorGroundTexCache) {
            for (const entry of Object.values(d3d._outdoorGroundTexCache)) {
                if (!entry) continue;
                for (const k of ['diff', 'nor']) {
                    if (entry[k] && entry[k]._outdoorOwned && typeof entry[k].dispose === 'function') {
                        entry[k]._sharedTexture = false;
                        try { entry[k].dispose(); } catch (_) {}
                    }
                }
            }
            d3d._outdoorGroundTexCache = null;
            d3d._outdoorGrassSet = null;
            d3d._outdoorDirtSet = null;
            d3d._outdoorForestSet = null;
            d3d._outdoorPhotogramGroundReady = false;
        }
    }

    return {
        BASE_FLOOR_Y,
        createUniforms,
        syncMaterialUniforms,
        sampleGroundY,
        sampleReliefY,
        hasOutdoorUrbanWater,
        updateOutdoorMap,
        syncTerrainUniformsOnly,
        pickInitialVistaFacing,
        clearOutdoorGroup,
        getArchWallUniformDecls,
        getArchWallRoughnessGlsl,
        getArchWallEmissiveAndFogGlsl,
        getArchWallFogGlsl,
        getArchWallFogGlslR128,
        getWaterShoreGlsl,
        dispose
    };
});
