/**
 * dungeon3d-realm-kits.js — Hot-Swappable 4-Family Sculpted Architectural & Mechanism Kits
 *
 * Maps all 9 realms (including dynamic RYOD biomes) onto 4 canonical architectural families
 * (`iron_gothic`, `first_age_delve`, `sengoku_shogunate`, `grotto_sanctum`) + 7 shared
 * sculpted mechanisms (`trap_jaws`, `trap_pit`, `cobweb_drape`, `rubble_cluster`,
 * `forge_hearth`, `stairs_down`, `stairs_up`).
 *
 * Zero Town overhead: skips loading when outdoors === true.
 * Zero extra GPU textures: inherits existing KTX2 PBR scene materials with baked vertex AO.
 * Pure UMD module, 100% IP-clean (IP-CLEAN-01).
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.Dungeon3DRealmKits = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
    'use strict';

    const REALM_TO_FAMILY = Object.freeze({
        angband: 'iron_gothic',
        nethack: 'iron_gothic',
        rogue: 'iron_gothic',
        silq: 'first_age_delve',
        hengband: 'sengoku_shogunate',
        frogcomposband: 'iron_gothic',
        brogue: 'grotto_sanctum',
        dcss: 'grotto_sanctum'
    });

    const FAMILY_SLOTS = ['door_frame', 'door_leaf', 'pillar', 'wall_plinth', 'wall_cornice'];
    const SHARED_SLOTS = ['trap_jaws', 'trap_pit', 'cobweb_drape', 'rubble_cluster', 'forge_hearth', 'stairs_down', 'stairs_up', 'door_broken', 'door_lock'];
    const FIXTURE_SLOTS = ['iron_cresset', 'sengoku_lantern', 'bio_crystal', 'sanctuary_brass', 'abyssal_brazier'];
    const OPEN_YAW = -(64 * Math.PI) / 180;

    function getThree() {
        return (root && root.THREE) || (typeof THREE !== 'undefined' ? THREE : null);
    }

    function resolveFamilyForRealm(realm, ryodBiome) {
        const r = String(realm || 'angband').toLowerCase();
        if (REALM_TO_FAMILY[r]) return REALM_TO_FAMILY[r];
        if (r === 'ryod') {
            const b = String(ryodBiome || '').toLowerCase();
            if (/shadow_keep|chaos_rift|eastern|sengoku/.test(b)) return 'sengoku_shogunate';
            if (/frozen|frost|iron|silq/.test(b)) return 'first_age_delve';
            if (/bio|grotto|catacomb|marble|swamp/.test(b)) return 'grotto_sanctum';
        }
        return 'iron_gothic';
    }

    function extractMergedGeometry(sceneRoot) {
        const T = getThree();
        if (!T || !sceneRoot || typeof sceneRoot.traverse !== 'function') return null;
        if (typeof sceneRoot.updateMatrixWorld === 'function') sceneRoot.updateMatrixWorld(true);

        const parts = [];
        let totalVerts = 0;
        sceneRoot.traverse((node) => {
            if (!node || !node.isMesh || !node.geometry || !node.geometry.attributes || !node.geometry.attributes.position) return;
            const g = node.geometry.index && typeof node.geometry.toNonIndexed === 'function'
                ? node.geometry.toNonIndexed()
                : node.geometry;
            const posAttr = g.attributes.position;
            const count = posAttr ? posAttr.count : 0;
            if (count > 0) {
                parts.push({ geo: g, tempNonIdx: g !== node.geometry, matrix: node.matrixWorld });
                totalVerts += count;
            }
        });
        if (totalVerts <= 0) return null;

        const posArr = new Float32Array(totalVerts * 3);
        const normArr = new Float32Array(totalVerts * 3);
        const uvArr = new Float32Array(totalVerts * 2);
        const colArr = new Float32Array(totalVerts * 3);
        colArr.fill(1.0);

        const tmpV = new T.Vector3();
        const tmpN = new T.Vector3();
        let normMat = null;
        if (typeof T.Matrix3 === 'function') normMat = new T.Matrix3();

        const normScale = (attr) => {
            if (!attr || !attr.normalized) return 1.0;
            const arr = attr.isInterleavedBufferAttribute ? (attr.data && attr.data.array) : attr.array;
            if (!arr) return 1.0;
            if (arr instanceof Uint8Array || arr instanceof Uint8ClampedArray) return 1 / 255;
            if (arr instanceof Int8Array) return 1 / 127;
            if (arr instanceof Uint16Array) return 1 / 65535;
            if (arr instanceof Int16Array) return 1 / 32767;
            return 1.0;
        };
        const readAttrComp = (attr, idx, comp, scale) => {
            let raw;
            if (attr.isInterleavedBufferAttribute && attr.data && attr.data.array) {
                raw = attr.data.array[idx * attr.data.stride + attr.offset + comp];
            } else if (attr.array) {
                raw = attr.array[idx * (attr.itemSize || 3) + comp];
            } else {
                raw = comp === 0 ? attr.getX(idx) : (comp === 1 ? attr.getY(idx) : attr.getZ(idx));
                return raw;
            }
            return scale === 1.0 ? raw : Math.max(-1.0, raw * scale);
        };

        let vOff = 0;
        for (let p = 0; p < parts.length; p++) {
            const { geo, tempNonIdx, matrix } = parts[p];
            const pos = geo.attributes.position;
            const norm = geo.attributes.normal;
            const uv = geo.attributes.uv;
            const col = geo.attributes.color;
            const posScale = normScale(pos);
            const normScl = normScale(norm);
            const uvScale = normScale(uv);
            const colScale = normScale(col);
            const vc = pos.count;
            if (normMat && matrix && typeof normMat.getNormalMatrix === 'function') {
                normMat.getNormalMatrix(matrix);
            }

            for (let i = 0; i < vc; i++) {
                const vx = readAttrComp(pos, i, 0, posScale);
                const vy = readAttrComp(pos, i, 1, posScale);
                const vz = readAttrComp(pos, i, 2, posScale);
                tmpV.set(vx, vy, vz);
                if (matrix && typeof tmpV.applyMatrix4 === 'function') tmpV.applyMatrix4(matrix);
                const d3 = (vOff + i) * 3;
                posArr[d3] = tmpV.x;
                posArr[d3 + 1] = tmpV.y;
                posArr[d3 + 2] = tmpV.z;

                if (norm) {
                    const nx = readAttrComp(norm, i, 0, normScl);
                    const ny = readAttrComp(norm, i, 1, normScl);
                    const nz = readAttrComp(norm, i, 2, normScl);
                    tmpN.set(nx, ny, nz);
                    if (normMat && typeof tmpN.applyMatrix3 === 'function') tmpN.applyMatrix3(normMat);
                    if (typeof tmpN.normalize === 'function') tmpN.normalize();
                    normArr[d3] = tmpN.x;
                    normArr[d3 + 1] = tmpN.y;
                    normArr[d3 + 2] = tmpN.z;
                } else {
                    normArr[d3 + 1] = 1.0;
                }

                if (uv) {
                    const d2 = (vOff + i) * 2;
                    uvArr[d2] = readAttrComp(uv, i, 0, uvScale);
                    uvArr[d2 + 1] = readAttrComp(uv, i, 1, uvScale);
                }

                if (col) {
                    const r = readAttrComp(col, i, 0, colScale);
                    const gVal = readAttrComp(col, i, 1, colScale);
                    const b = readAttrComp(col, i, 2, colScale);
                    colArr[d3] = Number.isFinite(r) ? Math.max(0, Math.min(1, r)) : 1.0;
                    colArr[d3 + 1] = Number.isFinite(gVal) ? Math.max(0, Math.min(1, gVal)) : 1.0;
                    colArr[d3 + 2] = Number.isFinite(b) ? Math.max(0, Math.min(1, b)) : 1.0;
                }
            }
            vOff += vc;
            if (tempNonIdx && typeof geo.dispose === 'function') geo.dispose();
        }

        const merged = new T.BufferGeometry();
        merged.setAttribute('position', new T.BufferAttribute(posArr, 3));
        merged.setAttribute('normal', new T.BufferAttribute(normArr, 3));
        merged.setAttribute('uv', new T.BufferAttribute(uvArr, 2));
        merged.setAttribute('color', new T.BufferAttribute(colArr, 3));
        if (typeof merged.computeBoundingBox === 'function') merged.computeBoundingBox();
        if (typeof merged.computeBoundingSphere === 'function') merged.computeBoundingSphere();
        merged._kitOwned = true;
        merged._sharedGeometry = true;
        return merged;
    }

    function ensureState(d3d) {
        if (!d3d) return null;
        if (!d3d._realmKitState) {
            d3d._realmKitState = {
                activeFamily: '',
                sharedLoaded: false,
                sharedPromise: null,
                familyPromises: new Map(),
                fixturePromises: new Map(),
                cache: new Map(),
                origGeos: {},
                origMats: {},
                origFixtureGeos: {}
            };
        }
        return d3d._realmKitState;
    }

    function stashOrigGeo(st, slot, mesh) {
        if (mesh && mesh.geometry && !st.origGeos[slot]) {
            st.origGeos[slot] = mesh.geometry;
        }
    }

    const _KIT_TEX_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap', 'lightMap'];

    function disposeKitSourceScene(sceneRoot, preservedMat = null) {
        if (!sceneRoot || typeof sceneRoot.traverse !== 'function') return;
        const preservedTex = new Set();
        if (preservedMat) {
            for (const tk of _KIT_TEX_KEYS) {
                if (preservedMat[tk]) preservedTex.add(preservedMat[tk]);
            }
        }
        const disposedGeos = new Set();
        const disposedMats = new Set();
        const disposedTex = new Set();
        sceneRoot.traverse((node) => {
            if (!node || !node.isMesh) return;
            if (node.geometry && !node.geometry._kitOwned && !disposedGeos.has(node.geometry)) {
                disposedGeos.add(node.geometry);
                if (typeof node.geometry.dispose === 'function') node.geometry.dispose();
            }
            if (node.material) {
                const mats = Array.isArray(node.material) ? node.material : [node.material];
                for (const m of mats) {
                    if (!m || m === preservedMat || m._kitOwned || disposedMats.has(m)) continue;
                    disposedMats.add(m);
                    for (const tk of _KIT_TEX_KEYS) {
                        const t = m[tk];
                        if (t && !t._kitOwned && !preservedTex.has(t) && !disposedTex.has(t)) {
                            disposedTex.add(t);
                            if (typeof t.dispose === 'function') t.dispose();
                        }
                    }
                    if (typeof m.dispose === 'function') m.dispose();
                }
            }
        });
    }

    function disposeLateAsset(asset) {
        if (!asset) return;
        const geo = asset.geo || (typeof asset.dispose === 'function' ? asset : null);
        if (geo && typeof geo.dispose === 'function') {
            try { geo.dispose(); } catch (_) {}
        }
        const mat = asset.mat || null;
        if (mat) {
            for (const tk of _KIT_TEX_KEYS) {
                if (mat[tk] && typeof mat[tk].dispose === 'function') {
                    try { mat[tk].dispose(); } catch (_) {}
                }
            }
            if (typeof mat.dispose === 'function') {
                try { mat.dispose(); } catch (_) {}
            }
        }
    }

    function loadKitGlb(d3d, url) {
        const loader = (d3d && typeof d3d._getGltfLoader === 'function') ? d3d._getGltfLoader() : null;
        if (!loader || typeof loader.load !== 'function') return Promise.resolve(null);
        const v2p = (root && root.Dungeon3DV2Pipeline) || (typeof Dungeon3DV2Pipeline !== 'undefined' ? Dungeon3DV2Pipeline : null);
        const urlP = (v2p && typeof v2p.resolveGlbUrlAsync === 'function')
            ? v2p.resolveGlbUrlAsync(d3d, url)
            : Promise.resolve((typeof window !== 'undefined' && typeof window.__assetUrl === 'function') ? window.__assetUrl(url) : url);
        return urlP.then((resolvedUrl) => new Promise((resolve) => {
            loader.load(resolvedUrl, (gltf) => {
                const sc = gltf && (gltf.scene || (gltf.scenes && gltf.scenes[0]));
                let geo = null;
                try {
                    geo = extractMergedGeometry(sc);
                } finally {
                    disposeKitSourceScene(sc, null);
                }
                resolve(geo);
            }, undefined, () => resolve(null));
        })).catch(() => null);
    }

    function preserveKitGlbMaterial(d3d, sceneRoot) {
        const T = getThree();
        if (!T || !sceneRoot || typeof sceneRoot.traverse !== 'function') return null;
        let chosen = null;
        sceneRoot.traverse((node) => {
            if (chosen || !node || !node.isMesh || !node.material) return;
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            for (const m of mats) {
                if (m && (m.map || m.normalMap || m.roughnessMap || m.metalnessMap)) {
                    chosen = m;
                    break;
                }
            }
        });
        if (!chosen) return null;
        const mat = typeof chosen.clone === 'function' ? chosen.clone() : chosen;
        mat.vertexColors = false;
        mat._sharedMaterial = true;
        mat._kitOwned = true;
        for (const tk of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) {
            if (mat[tk]) {
                mat[tk]._sharedTexture = true;
                mat[tk]._kitOwned = true;
            }
        }
        const v2p = (root && root.Dungeon3DV2Pipeline) || (typeof Dungeon3DV2Pipeline !== 'undefined' ? Dungeon3DV2Pipeline : null);
        if (v2p && typeof v2p.preservePhysicalMaterial === 'function') v2p.preservePhysicalMaterial(mat);
        const lights = (root && root.Dungeon3DLights) || (typeof Dungeon3DLights !== 'undefined' ? Dungeon3DLights : null);
        if (lights && typeof lights.applyDynamicLightsHook === 'function') lights.applyDynamicLightsHook(d3d, mat);
        return mat;
    }

    function loadKitPbrAsset(d3d, url) {
        const loader = (d3d && typeof d3d._getGltfLoader === 'function') ? d3d._getGltfLoader() : null;
        if (!loader || typeof loader.load !== 'function') return Promise.resolve(null);
        const v2p = (root && root.Dungeon3DV2Pipeline) || (typeof Dungeon3DV2Pipeline !== 'undefined' ? Dungeon3DV2Pipeline : null);
        const urlP = (v2p && typeof v2p.resolveGlbUrlAsync === 'function')
            ? v2p.resolveGlbUrlAsync(d3d, url)
            : Promise.resolve((typeof window !== 'undefined' && typeof window.__assetUrl === 'function') ? window.__assetUrl(url) : url);
        return urlP.then((resolvedUrl) => new Promise((resolve) => {
            loader.load(resolvedUrl, (gltf) => {
                const sc = gltf && (gltf.scene || (gltf.scenes && gltf.scenes[0]));
                if (!sc) { resolve(null); return; }
                let geo = null;
                let mat = null;
                try {
                    geo = extractMergedGeometry(sc);
                    if (geo) mat = preserveKitGlbMaterial(d3d, sc);
                } finally {
                    disposeKitSourceScene(sc, mat);
                }
                resolve(geo ? { geo, mat } : null);
            }, undefined, () => resolve(null));
        })).catch(() => null);
    }

    function buildFittedFountainWaterGeo(T) {
        const Three = T || getThree();
        if (!Three || typeof Three.BufferGeometry !== 'function') return null;
        const specs = [];
        if (typeof Three.CircleGeometry === 'function') {
            const disc = new Three.CircleGeometry(0.54, 28);
            if (typeof disc.rotateX === 'function') disc.rotateX(-Math.PI / 2);
            if (typeof disc.translate === 'function') disc.translate(0, 0.56, 0);
            specs.push({ geo: disc, rgb: [0.45, 0.86, 1.0] });
        }
        if (typeof Three.CylinderGeometry === 'function') {
            const jet = new Three.CylinderGeometry(0.032, 0.060, 0.28, 12);
            if (typeof jet.translate === 'function') jet.translate(0, 0.70, 0);
            specs.push({ geo: jet, rgb: [0.76, 0.96, 1.0] });
        }
        if (typeof Three.TorusGeometry === 'function') {
            const ripple = new Three.TorusGeometry(0.24, 0.012, 8, 24);
            if (typeof ripple.rotateX === 'function') ripple.rotateX(Math.PI / 2);
            if (typeof ripple.translate === 'function') ripple.translate(0, 0.568, 0);
            specs.push({ geo: ripple, rgb: [0.85, 0.98, 1.0] });
        }
        if (!specs.length) return null;
        const parts = [];
        let totalVerts = 0;
        for (const sp of specs) {
            const g = (sp.geo.index && typeof sp.geo.toNonIndexed === 'function') ? sp.geo.toNonIndexed() : sp.geo;
            const cnt = g && g.attributes && g.attributes.position ? g.attributes.position.count : 0;
            if (cnt > 0) {
                parts.push({ geo: g, temp: g !== sp.geo, orig: sp.geo, rgb: sp.rgb, count: cnt });
                totalVerts += cnt;
            } else if (typeof sp.geo.dispose === 'function') {
                sp.geo.dispose();
            }
        }
        if (totalVerts <= 0) return null;
        const posArr = new Float32Array(totalVerts * 3);
        const normArr = new Float32Array(totalVerts * 3);
        const uvArr = new Float32Array(totalVerts * 2);
        const colArr = new Float32Array(totalVerts * 3);
        let off = 0;
        for (const pt of parts) {
            const p = pt.geo.attributes.position;
            const n = pt.geo.attributes.normal;
            const u = pt.geo.attributes.uv;
            for (let i = 0; i < pt.count; i++) {
                const i3 = (off + i) * 3;
                const i2 = (off + i) * 2;
                posArr[i3] = p.array[i * 3]; posArr[i3 + 1] = p.array[i * 3 + 1]; posArr[i3 + 2] = p.array[i * 3 + 2];
                normArr[i3] = n ? n.array[i * 3] : 0; normArr[i3 + 1] = n ? n.array[i * 3 + 1] : 1; normArr[i3 + 2] = n ? n.array[i * 3 + 2] : 0;
                uvArr[i2] = u ? u.array[i * 2] : 0.5; uvArr[i2 + 1] = u ? u.array[i * 2 + 1] : 0.5;
                colArr[i3] = pt.rgb[0]; colArr[i3 + 1] = pt.rgb[1]; colArr[i3 + 2] = pt.rgb[2];
            }
            off += pt.count;
            if (pt.temp && typeof pt.geo.dispose === 'function') pt.geo.dispose();
            if (typeof pt.orig.dispose === 'function') pt.orig.dispose();
        }
        const merged = new Three.BufferGeometry();
        merged.setAttribute('position', new Three.BufferAttribute(posArr, 3));
        merged.setAttribute('normal', new Three.BufferAttribute(normArr, 3));
        merged.setAttribute('uv', new Three.BufferAttribute(uvArr, 2));
        merged.setAttribute('color', new Three.BufferAttribute(colArr, 3));
        if (typeof merged.computeBoundingBox === 'function') merged.computeBoundingBox();
        if (typeof merged.computeBoundingSphere === 'function') merged.computeBoundingSphere();
        merged._kitOwned = true;
        merged._sharedGeometry = true;
        return merged;
    }

    function applyFamilyGeos(d3d, st, family) {
        if (!d3d || !st) return;
        const doorFrameGeo = st.cache.get(`${family}:door_frame`);
        if (doorFrameGeo && d3d.doorFrameMesh) {
            stashOrigGeo(st, 'doorFrameMesh', d3d.doorFrameMesh);
            if (typeof d3d._safeWallAttrs === 'function') d3d._safeWallAttrs(doorFrameGeo);
            d3d.doorFrameMesh.geometry = doorFrameGeo;
        }

        const doorLeafBase = st.cache.get(`${family}:door_leaf`);
        if (doorLeafBase) {
            let closedGeo = st.cache.get(`${family}:door_leaf_closed`);
            if (!closedGeo && typeof doorLeafBase.clone === 'function') {
                closedGeo = doorLeafBase.clone();
                if (typeof closedGeo.translate === 'function') closedGeo.translate(-0.71, 0, 0);
                closedGeo._kitOwned = true;
                closedGeo._sharedGeometry = true;
                st.cache.set(`${family}:door_leaf_closed`, closedGeo);
            }
            let openGeo = st.cache.get(`${family}:door_leaf_open`);
            if (!openGeo && typeof doorLeafBase.clone === 'function') {
                openGeo = doorLeafBase.clone();
                if (typeof openGeo.rotateY === 'function') openGeo.rotateY(OPEN_YAW);
                if (typeof openGeo.translate === 'function') openGeo.translate(-0.68, 0, 0.02);
                openGeo._kitOwned = true;
                openGeo._sharedGeometry = true;
                st.cache.set(`${family}:door_leaf_open`, openGeo);
            }
            if (closedGeo && d3d.doorMesh) {
                stashOrigGeo(st, 'doorMesh', d3d.doorMesh);
                d3d.doorMesh.geometry = closedGeo;
            }
            if (openGeo && d3d.doorOpenMesh) {
                stashOrigGeo(st, 'doorOpenMesh', d3d.doorOpenMesh);
                d3d.doorOpenMesh.geometry = openGeo;
            }
            const mech = (root && root.Dungeon3DMechanisms) || (typeof Dungeon3DMechanisms !== 'undefined' ? Dungeon3DMechanisms : null);
            if (mech && typeof mech.setDoorLeafGeometry === 'function') {
                mech.setDoorLeafGeometry(d3d, doorLeafBase);
            }
        }

        const pillarBase = st.cache.get(`${family}:pillar`);
        if (pillarBase) {
            const pillarH = Math.max(2.8, d3d.wallHeight || 3.2);
            const scaleKey = `${family}:pillar_${pillarH.toFixed(2)}`;
            let scaledPillar = st.cache.get(scaleKey);
            if (!scaledPillar && typeof pillarBase.clone === 'function') {
                scaledPillar = pillarBase.clone();
                if (typeof scaledPillar.scale === 'function') scaledPillar.scale(1.0, pillarH / 3.2, 1.0);
                scaledPillar._kitOwned = true;
                scaledPillar._sharedGeometry = true;
                st.cache.set(scaleKey, scaledPillar);
            }
            const pGeo = scaledPillar || pillarBase;
            d3d._activeKitPillarGeo = pGeo;
            if (d3d._w6dSystems && d3d._w6dSystems.pillarMesh) {
                stashOrigGeo(st, 'pillarMesh', d3d._w6dSystems.pillarMesh);
                d3d._w6dSystems.pillarMesh.geometry = pGeo;
            }
        }

        const plinthGeo = st.cache.get(`${family}:wall_plinth`);
        if (plinthGeo && d3d.wallPlinthMesh) {
            stashOrigGeo(st, 'wallPlinthMesh', d3d.wallPlinthMesh);
            if (typeof d3d._safeWallAttrs === 'function') d3d._safeWallAttrs(plinthGeo);
            d3d.wallPlinthMesh.geometry = plinthGeo;
        }
        const corniceGeo = st.cache.get(`${family}:wall_cornice`);
        if (corniceGeo && d3d.wallCorniceMesh) {
            stashOrigGeo(st, 'wallCorniceMesh', d3d.wallCorniceMesh);
            if (typeof d3d._safeWallAttrs === 'function') d3d._safeWallAttrs(corniceGeo);
            d3d.wallCorniceMesh.geometry = corniceGeo;
        }
    }

    function applySharedGeos(d3d, st) {
        if (!d3d || !st) return;
        const bind = (slot, meshProp, needsWallAttrs) => {
            const geo = st.cache.get(`shared:${slot}`);
            const mesh = d3d[meshProp];
            if (!geo || !mesh) return;
            stashOrigGeo(st, meshProp, mesh);
            if (needsWallAttrs && typeof d3d._safeWallAttrs === 'function') {
                d3d._safeWallAttrs(geo);
            }
            mesh.geometry = geo;
        };
        bind('trap_jaws', 'trapMesh', false);
        bind('trap_pit', 'trapPitMesh', false);
        bind('cobweb_drape', 'webMesh', false);
        bind('rubble_cluster', 'rubbleMesh', true);
        if (String(d3d.realm || '').toLowerCase() !== 'ryod') {
            bind('forge_hearth', 'forgeMesh', false);
        }
        bind('stairs_down', 'stairsMesh', false);
        bind('stairs_up', 'stairsUpMesh', false);
        bind('door_broken', 'doorBrokenMesh', false);
        bind('door_lock', 'doorLockMesh', false);
    }

    function syncSanctuaryProps(d3d, st) {
        if (!d3d || !st || d3d._lastOutdoors) return null;
        const slots = [];
        if (d3d.altarMesh) slots.push({ key: 'sanctuary:stone_altar', url: '/assets/models/kits/shared/stone_altar.glb', meshProp: 'altarMesh', hideBrassProp: 'altarBrassMesh' });
        if (d3d.fountainMesh) slots.push({ key: 'sanctuary:stone_fountain', url: '/assets/models/kits/shared/stone_fountain.glb', meshProp: 'fountainMesh', hideBrassProp: 'fountainBrassMesh', isFountain: true });
        if (!slots.length) return null;
        const tasks = [];
        for (const sl of slots) {
            const applyProp = (asset) => {
                if (!asset || !asset.geo || !d3d[sl.meshProp]) return;
                const mesh = d3d[sl.meshProp];
                stashOrigGeo(st, sl.meshProp, mesh);
                if (!st.origMats) st.origMats = {};
                if (mesh.material && !st.origMats[sl.meshProp]) st.origMats[sl.meshProp] = mesh.material;
                mesh.geometry = asset.geo;
                if (asset.mat) mesh.material = asset.mat;
                mesh.castShadow = Boolean(d3d._enableDynamicShadows);
                mesh.receiveShadow = true;
                if (sl.isFountain && d3d.fountainWaterMesh) {
                    let fittedWater = st.cache.get('sanctuary:fitted_fountain_water');
                    if (!fittedWater) {
                        fittedWater = buildFittedFountainWaterGeo(getThree());
                        if (fittedWater) st.cache.set('sanctuary:fitted_fountain_water', fittedWater);
                    }
                    if (fittedWater) {
                        stashOrigGeo(st, 'fountainWaterMesh', d3d.fountainWaterMesh);
                        d3d.fountainWaterMesh.geometry = fittedWater;
                    }
                }
                if (sl.hideBrassProp && d3d[sl.hideBrassProp]) d3d[sl.hideBrassProp].visible = false;
                if (typeof d3d.markShadowsDirty === 'function') d3d.markShadowsDirty();
                if (d3d.renderGovernor && typeof d3d.renderGovernor.wake === 'function') d3d.renderGovernor.wake(180);
            };
            if (st.cache.has(sl.key)) {
                applyProp(st.cache.get(sl.key));
            } else {
                if (!st.fixturePromises.has(sl.key)) {
                    const p = loadKitPbrAsset(d3d, sl.url).then((asset) => {
                        if (d3d._realmKitState !== st) { disposeLateAsset(asset); return false; }
                        if (asset && asset.geo) {
                            st.cache.set(sl.key, asset);
                            if (!d3d._lastOutdoors) applyProp(asset);
                        }
                        return Boolean(asset && asset.geo);
                    });
                    st.fixturePromises.set(sl.key, p);
                }
                tasks.push(st.fixturePromises.get(sl.key));
            }
        }
        return tasks.length ? Promise.all(tasks) : null;
    }

    function applyFixtureGeo(d3d, st, key, geo) {
        if (!d3d || !st || !geo) return;
        if (d3d._wallFixtureGeos && !st.origFixtureGeos[key] && d3d._wallFixtureGeos[key]) {
            st.origFixtureGeos[key] = d3d._wallFixtureGeos[key];
        }
        if (d3d._wallFixtureGeos) {
            d3d._wallFixtureGeos[key] = geo;
        }
        if (d3d.wallTorchMesh && (!d3d._activeFixtureArchetype || d3d._activeFixtureArchetype === key)) {
            stashOrigGeo(st, 'wallTorchMesh', d3d.wallTorchMesh);
            d3d.wallTorchMesh.geometry = geo;
            if (d3d.renderGovernor && typeof d3d.renderGovernor.wake === 'function') {
                d3d.renderGovernor.wake(180);
            }
        }
    }

    function syncWallFixture(d3d, archetype) {
        if (!d3d || d3d._lastOutdoors) return Promise.resolve(false);
        const key = String(archetype || 'iron_cresset');
        if (!FIXTURE_SLOTS.includes(key)) return Promise.resolve(false);
        const st = ensureState(d3d);
        if (!st) return Promise.resolve(false);

        const cKey = `fixture:${key}`;
        if (st.cache.has(cKey)) {
            applyFixtureGeo(d3d, st, key, st.cache.get(cKey));
            return Promise.resolve(true);
        }
        if (!st.fixturePromises.has(key)) {
            const p = loadKitGlb(d3d, `/assets/models/kits/fixtures/${key}.glb`).then((geo) => {
                if (d3d._realmKitState !== st) { disposeLateAsset(geo); return false; }
                if (geo) {
                    st.cache.set(cKey, geo);
                    if (!d3d._lastOutdoors) applyFixtureGeo(d3d, st, key, geo);
                }
                return Boolean(geo);
            });
            st.fixturePromises.set(key, p);
        }
        return st.fixturePromises.get(key);
    }

    function syncForRealm(d3d, realm, outdoors, ryodBiome) {
        if (d3d) d3d._lastOutdoors = Boolean(outdoors);
        if (!d3d || outdoors) return Promise.resolve(false);
        const st = ensureState(d3d);
        if (!st) return Promise.resolve(false);

        const family = resolveFamilyForRealm(realm, ryodBiome);
        const tasks = [syncWallFixture(d3d, d3d._activeFixtureArchetype || 'iron_cresset')];
        const sancPromise = syncSanctuaryProps(d3d, st);
        if (sancPromise) tasks.push(sancPromise);

        if (!st.sharedLoaded) {
            if (!st.sharedPromise) {
                st.sharedPromise = Promise.all(SHARED_SLOTS.map((slot) => {
                    const key = `shared:${slot}`;
                    if (st.cache.has(key)) return Promise.resolve(st.cache.get(key));
                    return loadKitGlb(d3d, `/assets/models/kits/shared/${slot}.glb`).then((geo) => {
                        if (d3d._realmKitState !== st) { disposeLateAsset(geo); return null; }
                        if (geo) st.cache.set(key, geo);
                        return geo;
                    });
                })).then(() => {
                    if (d3d._realmKitState !== st) return false;
                    st.sharedLoaded = true;
                    applySharedGeos(d3d, st);
                    return true;
                });
            }
            tasks.push(st.sharedPromise);
        } else {
            applySharedGeos(d3d, st);
        }

        const famReady = FAMILY_SLOTS.every((slot) => st.cache.has(`${family}:${slot}`));
        if (famReady) {
            if (st.activeFamily !== family) {
                st.activeFamily = family;
                applyFamilyGeos(d3d, st, family);
                if (typeof d3d.markShadowsDirty === 'function') d3d.markShadowsDirty();
            }
            return Promise.all(tasks).then(() => true);
        }

        if (!st.familyPromises.has(family)) {
            const p = Promise.all(FAMILY_SLOTS.map((slot) => {
                const key = `${family}:${slot}`;
                if (st.cache.has(key)) return Promise.resolve(st.cache.get(key));
                return loadKitGlb(d3d, `/assets/models/kits/${family}/${slot}.glb`).then((geo) => {
                    if (d3d._realmKitState !== st) { disposeLateAsset(geo); return null; }
                    if (geo) st.cache.set(key, geo);
                    return geo;
                });
            })).then(() => {
                if (d3d._realmKitState !== st) return false;
                const curFam = resolveFamilyForRealm(d3d.realm, ryodBiome);
                if (curFam === family) {
                    st.activeFamily = family;
                    applyFamilyGeos(d3d, st, family);
                    if (typeof d3d.markShadowsDirty === 'function') d3d.markShadowsDirty();
                    if (d3d.renderGovernor && typeof d3d.renderGovernor.wake === 'function') {
                        d3d.renderGovernor.wake(250);
                    }
                }
                return true;
            });
            st.familyPromises.set(family, p);
        }
        tasks.push(st.familyPromises.get(family));
        return Promise.all(tasks).then(() => true);
    }

    function dispose(d3d) {
        const st = d3d && d3d._realmKitState;
        if (!st) return;
        for (const [prop, origGeo] of Object.entries(st.origGeos)) {
            if (!origGeo) continue;
            if (prop === 'pillarMesh') {
                if (d3d._w6dSystems && d3d._w6dSystems.pillarMesh) d3d._w6dSystems.pillarMesh.geometry = origGeo;
            } else if (d3d[prop]) {
                d3d[prop].geometry = origGeo;
            }
        }
        for (const [fKey, origFGeo] of Object.entries(st.origFixtureGeos || {})) {
            if (origFGeo && d3d._wallFixtureGeos) {
                d3d._wallFixtureGeos[fKey] = origFGeo;
            }
        }
        for (const [prop, origMat] of Object.entries(st.origMats || {})) {
            if (origMat && d3d[prop]) d3d[prop].material = origMat;
        }
        if (d3d.altarBrassMesh) d3d.altarBrassMesh.visible = true;
        if (d3d.fountainBrassMesh) d3d.fountainBrassMesh.visible = true;
        const disposedTex = new Set();
        for (const item of st.cache.values()) {
            const geo = (item && item.geo) ? item.geo : item;
            if (geo && typeof geo.dispose === 'function') {
                try { geo.dispose(); } catch (_) {}
            }
            if (item && item.mat) {
                for (const tk of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) {
                    const tx = item.mat[tk];
                    if (tx && tx._kitOwned && !disposedTex.has(tx) && typeof tx.dispose === 'function') {
                        disposedTex.add(tx);
                        try { tx.dispose(); } catch (_) {}
                    }
                }
                if (d3d._dynLightHookedMaterials) {
                    if (typeof d3d._dynLightHookedMaterials.delete === 'function') {
                        d3d._dynLightHookedMaterials.delete(item.mat);
                    } else if (Array.isArray(d3d._dynLightHookedMaterials)) {
                        const idx = d3d._dynLightHookedMaterials.indexOf(item.mat);
                        if (idx >= 0) d3d._dynLightHookedMaterials.splice(idx, 1);
                    }
                }
                if (typeof item.mat.dispose === 'function') {
                    try { item.mat.dispose(); } catch (_) {}
                }
            }
        }
        st.cache.clear();
        st.familyPromises.clear();
        if (st.fixturePromises) st.fixturePromises.clear();
        d3d._activeKitPillarGeo = null;
        d3d._realmKitState = null;
        if (root && root.Dungeon3DOutdoorProps && typeof root.Dungeon3DOutdoorProps.dispose === 'function') {
            root.Dungeon3DOutdoorProps.dispose(d3d);
        }
        if (root && root.Dungeon3DTown && typeof root.Dungeon3DTown.disposeTownKitState === 'function') {
            root.Dungeon3DTown.disposeTownKitState(d3d);
        }
    }

    function ensureCageMesh(d3d) {
        if (!d3d || !d3d.scene || d3d.cageMesh || d3d._cagePromise) return d3d && d3d._cagePromise;
        const T = (root && root.THREE) || (typeof THREE !== 'undefined' ? THREE : null);
        if (!T) return null;
        d3d._cagePromise = loadKitGlb(d3d, '/assets/models/props/Cage_Small.gltf').then((geo) => {
            if (!geo || !d3d.scene) { disposeLateAsset(geo); return null; }
            const mat = new T.MeshStandardMaterial({ color: 0xb8bcc4, roughness: 0.48, metalness: 0.72, vertexColors: true });
            const inst = new T.InstancedMesh(geo, mat, 16);
            inst.instanceMatrix.setUsage(T.DynamicDrawUsage);
            inst.count = 0;
            inst.frustumCulled = false;
            d3d.scene.add(inst);
            d3d.cageMesh = inst;
            d3d._lastTerrainSig = null;
            if (d3d.renderGovernor && typeof d3d.renderGovernor.wake === 'function') d3d.renderGovernor.wake(180);
            return inst;
        }).catch(() => null);
        return d3d._cagePromise;
    }

    function ensureStoryLandmarks(d3d) {
        if (!d3d || !d3d.scene || (d3d.steleMesh && d3d.dilemmaMesh)) return true;
        const T = (root && root.THREE) || (typeof THREE !== 'undefined' ? THREE : null);
        if (!T) return false;
        const mk = (geo, col, em, ei, rg, mt) => {
            const m = new T.InstancedMesh(geo, new T.MeshStandardMaterial({ color: col, emissive: em, emissiveIntensity: ei, roughness: rg, metalness: mt }), 8);
            m.instanceMatrix.setUsage(T.DynamicDrawUsage);
            m.count = 0; m.frustumCulled = false;
            d3d.scene.add(m);
            return m;
        };
        if (!d3d.steleMesh) {
            const g = new T.CylinderGeometry(0.18, 0.28, 1.65, 6);
            g.translate(0, 0.825, 0);
            d3d.steleMesh = mk(g, 0x334155, 0x0ea5e9, 0.42, 0.42, 0.35);
        }
        if (!d3d.dilemmaMesh) {
            const g = new T.BoxGeometry(0.86, 1.15, 0.52);
            g.translate(0, 0.575, 0);
            d3d.dilemmaMesh = mk(g, 0x3b2f4a, 0xa855f7, 0.38, 0.46, 0.28);
        }
        return true;
    }

    return {
        REALM_TO_FAMILY,
        FAMILY_SLOTS,
        SHARED_SLOTS,
        FIXTURE_SLOTS,
        resolveFamilyForRealm,
        extractMergedGeometry,
        loadKitPbrAsset,
        buildFittedFountainWaterGeo,
        syncWallFixture,
        syncForRealm,
        ensureCageMesh,
        ensureStoryLandmarks,
        dispose
    };
});
