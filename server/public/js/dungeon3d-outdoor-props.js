/**
 * dungeon3d-outdoor-props.js — Zero-Phantom Photogrammetry Bushes, Tree-Base Roots & Outdoor Rubble.
 *
 * Strict 1-to-1 Spatial Honesty:
 *   - NEVER places any mesh on walkable floor/grass/dirt tiles (feat 1, 26, 27).
 *   - ONLY replaces existing engine obstacles/features:
 *       1. feat === 42 (BUSH): Poly Haven photogrammetry shrubs/ferns (with occupied-tile parting).
 *       2. feat === 25 (TREE): low trunk-base fern/root clusters (<= 0.38m strictly inside the tree tile).
 *       3. feat === 16 (RUBBLE, outdoors): Poly Haven rock_07 photogrammetry boulder upgrade.
 *
 * Lazy-loaded strictly on maps containing those outdoor features (0 bytes / 0 GPU textures in pure stone Town).
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.Dungeon3DOutdoorProps = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
    'use strict';

    const SPEC_LIST = [
        { id: 'shrub_02', url: '/assets/polyhaven/models/shrub_02/shrub_02.gltf', targetH: 1.05, maxCount: 384 },
        { id: 'shrub_04', url: '/assets/polyhaven/models/shrub_04/shrub_04.gltf', targetH: 0.96, maxCount: 256 },
        { id: 'shrub_sorrel', url: '/assets/polyhaven/models/shrub_sorrel_01/shrub_sorrel_01.gltf', targetH: 0.56, maxCount: 256 },
        { id: 'fern_02', url: '/assets/polyhaven/models/fern_02/fern_02.gltf', targetH: 0.62, maxCount: 512 },
        { id: 'pine_roots', url: '/assets/polyhaven/models/pine_roots/pine_roots.gltf', targetH: 0.34, maxCount: 256 },
        { id: 'rock_07', url: '/assets/polyhaven/models/rock_07/rock_07.gltf', targetH: 0.92, maxCount: 128 }
    ];

    function getThree() {
        return (root && root.THREE) || (typeof THREE !== 'undefined' ? THREE : null);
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

    function mergeNormalizedModel(T, sceneRoot, targetH, propId) {
        if (!T || !sceneRoot || typeof sceneRoot.traverse !== 'function') return null;
        if (typeof sceneRoot.updateMatrixWorld === 'function') sceneRoot.updateMatrixWorld(true);

        const parts = [];
        let totalVerts = 0;
        let firstMat = null;
        sceneRoot.traverse((node) => {
            if (!node || !node.isMesh || !node.geometry || !node.geometry.attributes || !node.geometry.attributes.position) return;
            if (!firstMat && node.material) {
                firstMat = Array.isArray(node.material) ? node.material[0] : node.material;
            }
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
        const tmpV = new T.Vector3();
        const tmpN = new T.Vector3();
        const nMat = typeof T.Matrix3 === 'function' ? new T.Matrix3() : null;

        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
        let vOff = 0;
        for (const p of parts) {
            const g = p.geo;
            const pos = g.attributes.position;
            const norm = g.attributes.normal;
            const uv = g.attributes.uv;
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
                if (tmpV.x < minX) minX = tmpV.x;
                if (tmpV.x > maxX) maxX = tmpV.x;
                if (tmpV.y < minY) minY = tmpV.y;
                if (tmpV.y > maxY) maxY = tmpV.y;
                if (tmpV.z < minZ) minZ = tmpV.z;
                if (tmpV.z > maxZ) maxZ = tmpV.z;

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

                if (uv) {
                    const d2 = (vOff + i) * 2;
                    uvArr[d2] = typeof uv.getX === 'function' ? uv.getX(i) : uv.array[i * 2];
                    uvArr[d2 + 1] = typeof uv.getY === 'function' ? uv.getY(i) : uv.array[i * 2 + 1];
                }
            }
            vOff += vc;
            if (p.temp && typeof g.dispose === 'function') g.dispose();
        }

        const cx = (minX + maxX) * 0.5;
        const cz = (minZ + maxZ) * 0.5;
        const hSpan = Math.max(0.05, maxY - minY);
        const s = targetH / hSpan;
        for (let i = 0; i < totalVerts; i++) {
            const d3 = i * 3;
            posArr[d3] = (posArr[d3] - cx) * s;
            posArr[d3 + 1] = (posArr[d3 + 1] - minY) * s;
            posArr[d3 + 2] = (posArr[d3 + 2] - cz) * s;
        }

        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.BufferAttribute(posArr, 3));
        geo.setAttribute('normal', new T.BufferAttribute(normArr, 3));
        geo.setAttribute('uv', new T.BufferAttribute(uvArr, 2));
        if (typeof geo.computeBoundingBox === 'function') geo.computeBoundingBox();
        if (typeof geo.computeBoundingSphere === 'function') geo.computeBoundingSphere();

        const isFoliage = propId === 'shrub_02' || propId === 'shrub_04' || propId === 'shrub_sorrel' || propId === 'fern_02';
        const useLambert = Boolean(isFoliage && typeof T.MeshLambertMaterial === 'function');
        const mapTex = (firstMat && firstMat.map) || null;
        const norTex = (!useLambert && firstMat && firstMat.normalMap) || null;
        const alphaTex = (firstMat && firstMat.alphaMap) || null;
        if (mapTex) mapTex._propTexOwned = true;
        if (norTex) norTex._propTexOwned = true;
        if (alphaTex) alphaTex._propTexOwned = true;

        // Dispose unused material maps cleanly (roughnessMap/metalnessMap + foliage normalMap) to save GPU sampler slots
        sceneRoot.traverse((node) => {
            if (node && node.isMesh && node.geometry && typeof node.geometry.dispose === 'function') {
                try { node.geometry.dispose(); } catch (_) {}
            }
            const mats = node && node.material ? (Array.isArray(node.material) ? node.material : [node.material]) : [];
            for (const m of mats) {
                if (!m) continue;
                const dropKeys = useLambert
                    ? ['normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']
                    : ['roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'];
                for (const k of dropKeys) {
                    if (m[k] && typeof m[k].dispose === 'function') {
                        try { m[k].dispose(); } catch (_) {}
                    }
                }
                if (typeof m.dispose === 'function') {
                    try { m.dispose(); } catch (_) {}
                }
            }
        });

        const hasAlphaCutout = Boolean(firstMat && (firstMat.alphaMap || firstMat.alphaTest > 0 || firstMat.transparent || isFoliage));
        const mat = useLambert
            ? new T.MeshLambertMaterial({
                color: 0xffffff,
                map: mapTex,
                alphaMap: alphaTex,
                alphaTest: Math.max(0.35, (firstMat && firstMat.alphaTest) || 0.42),
                side: T.DoubleSide
            })
            : new T.MeshStandardMaterial({
                color: 0xffffff,
                map: mapTex,
                normalMap: norTex,
                alphaMap: alphaTex,
                roughness: (firstMat && typeof firstMat.roughness === 'number') ? firstMat.roughness : 0.84,
                metalness: 0.02,
                alphaTest: hasAlphaCutout ? Math.max(0.35, (firstMat && firstMat.alphaTest) || 0.42) : 0.0,
                side: hasAlphaCutout ? T.DoubleSide : T.FrontSide
            });
        mat._propMatOwned = true;
        return { geo, mat };
    }

    function ensureOutdoorPropsReady(d3d) {
        const T = getThree();
        if (!d3d || !T) return Promise.resolve(false);
        const compat = (typeof window !== 'undefined' && window.Dungeon3DCompat) || (root && root.Dungeon3DCompat) || null;
        if (!compat || typeof compat.isV2 !== 'function' || !compat.isV2(T)) return Promise.resolve(false);
        if (d3d._outdoorPropsReady) return Promise.resolve(true);
        if (d3d._outdoorPropsPromise) return d3d._outdoorPropsPromise;
        const loader = (typeof d3d._getGltfLoader === 'function') ? d3d._getGltfLoader() : null;
        if (!loader || typeof loader.load !== 'function') return Promise.resolve(false);

        d3d._outdoorPropsTemplates = d3d._outdoorPropsTemplates || new Map();
        const waitManifest = (!d3d._ktx2GlbManifest && d3d._ktx2GlbManifestReady)
            ? d3d._ktx2GlbManifestReady.catch(() => null)
            : Promise.resolve(d3d._ktx2GlbManifest || null);

        d3d._outdoorPropsPromise = waitManifest.then(() => {
            const compat = (typeof window !== 'undefined' && window.Dungeon3DCompat) || null;
            const manifest = (d3d._ktx2GlbManifest || (typeof window !== 'undefined' && window.__ktx2GlbManifest)) || null;
            const canV2Ktx2 = Boolean(manifest && d3d._ktx2Loader && compat && compat.isV2());
            const useA2C = Boolean(compat && compat.isV2(T) && d3d.renderer && d3d.renderer.capabilities && d3d.renderer.capabilities.isWebGL2);
            const toAssetUrl = (u) => (typeof window !== 'undefined' && typeof window.__assetUrl === 'function') ? window.__assetUrl(u) : u;
            return Promise.all(SPEC_LIST.map((sp) => new Promise((resolve) => {
                const loadUrl = toAssetUrl((canV2Ktx2 && manifest[sp.url]) || sp.url);
                loader.load(loadUrl, (gltf) => {
                    const res = mergeNormalizedModel(T, gltf && gltf.scene, sp.targetH, sp.id);
                    if (res && d3d._outdoorPropsTemplates) {
                        if (useA2C && res.mat && (sp.id === 'shrub_02' || sp.id === 'shrub_04' || sp.id === 'shrub_sorrel' || sp.id === 'fern_02')) {
                            res.mat.alphaToCoverage = true;
                            res.mat.alphaTest = 0.30;
                        }
                        const maxAniso = (d3d.renderer && d3d.renderer.capabilities && typeof d3d.renderer.capabilities.getMaxAnisotropy === 'function')
                            ? d3d.renderer.capabilities.getMaxAnisotropy()
                            : 1;
                        const capAniso = Math.min(4, Math.max(1, maxAniso));
                        for (const tk of ['map', 'normalMap', 'alphaMap']) {
                            const tex = res.mat && res.mat[tk];
                            if (tex) {
                                if (T.LinearMipmapLinearFilter !== undefined) tex.minFilter = T.LinearMipmapLinearFilter;
                                tex.anisotropy = capAniso;
                            }
                        }
                        d3d._outdoorPropsTemplates.set(sp.id, Object.assign(res, { maxCount: sp.maxCount }));
                    }
                    resolve(Boolean(res));
                }, undefined, () => resolve(false));
            })));
        }).then((flags) => {
            const anyLoaded = flags.some(Boolean);
            d3d._outdoorPropsReady = anyLoaded;
            if (anyLoaded && d3d._outdoorPropsTemplates) {
                d3d._outdoorPhotogramBushesActive = Boolean(
                    d3d._outdoorPropsTemplates.has('shrub_02') ||
                    d3d._outdoorPropsTemplates.has('shrub_04') ||
                    d3d._outdoorPropsTemplates.has('shrub_sorrel')
                );
                d3d._outdoorPropsSig = '';
                d3d._lastTerrainSig = null;
                if (d3d.lastFrame && d3d.lastFrame.map && typeof d3d.update === 'function') {
                    d3d.update(Object.assign({}, d3d.lastFrame, { events: [] }));
                }
                if (d3d.renderGovernor && typeof d3d.renderGovernor.wake === 'function') {
                    d3d.renderGovernor.wake(180);
                }
            }
            return anyLoaded;
        }).catch(() => false);
        return d3d._outdoorPropsPromise;
    }

    function hideGroup(d3d) {
        if (d3d && d3d._outdoorPropsGroup) d3d._outdoorPropsGroup.visible = false;
    }

    function ensureGroupAndInsts(d3d) {
        const T = getThree();
        if (!d3d || !d3d.scene || !T || !d3d._outdoorPropsTemplates || d3d._outdoorPropsTemplates.size === 0) return null;
        if (!d3d._outdoorPropsGroup) {
            const grp = new T.Group();
            grp.name = 'OutdoorPhotogramProps';
            const instMap = new Map();
            for (const [id, tpl] of d3d._outdoorPropsTemplates.entries()) {
                const im = new T.InstancedMesh(tpl.geo, tpl.mat, tpl.maxCount);
                im.name = `OutdoorProp_${id}`;
                im.count = 0;
                im.castShadow = false;
                im.receiveShadow = true;
                im.frustumCulled = false;
                im.renderOrder = (id === 'rock_07' || id === 'pine_roots') ? -1 : 1;
                if (im.instanceMatrix && typeof im.instanceMatrix.setUsage === 'function' && T.DynamicDrawUsage !== undefined) {
                    im.instanceMatrix.setUsage(T.DynamicDrawUsage);
                }
                grp.add(im);
                instMap.set(id, im);
            }
            d3d.scene.add(grp);
            d3d._outdoorPropsGroup = grp;
            d3d._outdoorPropsInsts = instMap;
        }
        return d3d._outdoorPropsGroup;
    }

    function update(d3d, map, w, h, outdoors, depth, px, py, maxTileDistSq) {
        const T = getThree();
        if (!d3d || !T || !outdoors || depth !== 0 || !map || !Array.isArray(map.rows) || w <= 0 || h <= 0) {
            hideGroup(d3d);
            return false;
        }

        // Only load photogrammetry prop assets when the map actually contains outdoor bushes (42) or trees (25)!
        let hasNaturalFeatures = false;
        for (let y = 0; y < h && !hasNaturalFeatures; y++) {
            for (let x = 0; x < w; x++) {
                const f = readFeat(d3d, map, x, y, w, h);
                if (f === 42 || f === 25) {
                    hasNaturalFeatures = true;
                    break;
                }
            }
        }
        if (!hasNaturalFeatures) {
            hideGroup(d3d);
            return false;
        }

        if (!d3d._outdoorPropsReady) {
            ensureOutdoorPropsReady(d3d);
            return false;
        }

        const grp = ensureGroupAndInsts(d3d);
        const instMap = d3d._outdoorPropsInsts;
        if (!grp || !instMap) return false;
        grp.visible = true;
        if (d3d._outdoorPhotogramBushesActive && d3d.bushMesh) {
            d3d.bushMesh.visible = false;
        }

        const qx = Number.isFinite(px) ? px : Math.floor(w * 0.5);
        const qy = Number.isFinite(py) ? py : Math.floor(h * 0.5);
        const ax = Math.floor(qx / 8) * 8 + 4;
        const ay = Math.floor(qy / 8) * 8 + 4;
        const sig = `${d3d.realm || ''}:${w}x${h}:${ax},${ay}:${map.rows.length}`;
        if (d3d._outdoorPropsSig === sig && !d3d._outdoorPropsNeedsOccupiedRefresh) {
            return true;
        }

        const cs = d3d.cellSize || 2.0;
        const maxDist = Number.isFinite(maxTileDistSq) ? Math.min(Math.max(maxTileDistSq, 400), 400) : 400;
        const outMod = (root && root.Dungeon3DOutdoor) || null;
        const sampleY = (wx, wz) => (outMod && typeof outMod.sampleReliefY === 'function') ? outMod.sampleReliefY(d3d, wx, wz) : 0.0;
        const dummy = d3d.dummy || new T.Object3D();

        const counts = {};
        for (const id of instMap.keys()) counts[id] = 0;
        const emit = (id, x, y, z, yaw, sx, sy, sz) => {
            const im = instMap.get(id);
            if (!im) return;
            const c = counts[id] || 0;
            if (c >= im.instanceMatrix.count) return;
            dummy.position.set(x, y, z);
            dummy.rotation.set(0, yaw, 0);
            dummy.scale.set(sx, sy, sz);
            dummy.updateMatrix();
            im.setMatrixAt(c, dummy.matrix);
            counts[id] = c + 1;
        };

        let onBushTile = false;
        const bushVariants = ['shrub_02', 'shrub_04', 'shrub_sorrel', 'fern_02'].filter((k) => instMap.has(k));
        const x0 = Math.max(0, Math.floor(ax - 20));
        const x1 = Math.min(w - 1, Math.ceil(ax + 20));
        const y0 = Math.max(0, Math.floor(ay - 20));
        const y1 = Math.min(h - 1, Math.ceil(ay + 20));

        for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
                const dx = x - ax;
                const dy = y - ay;
                const d2 = dx * dx + dy * dy;
                if (d2 > maxDist) continue;

                const f = readFeat(d3d, map, x, y, w, h);
                const g = readGlyph(d3d, map, x, y);
                const wx = x * cs;
                const wz = y * cs;
                const h1 = hash2(x, y);
                const h2 = hash2(x + 19, y + 43);

                // 1. Actual Bush / Thicket tiles (feat === 42)
                if (f === 42 && bushVariants.length > 0) {
                    const isOcc = (x === qx && y === qy);
                    if (isOcc) {
                        onBushTile = true;
                        for (let oy = -1; oy <= 1; oy += 2) {
                            for (let ox = -1; ox <= 1; ox += 2) {
                                const bx = wx + ox * 0.62;
                                const bz = wz + oy * 0.62;
                                emit(bushVariants[Math.abs(x + y + ox + oy) % bushVariants.length] || bushVariants[0],
                                    bx, sampleY(bx, bz) - 0.04, bz, (ox * 1.1 + oy * 0.7), 0.48, 0.44, 0.48);
                            }
                        }
                    } else if (d2 <= 225 && !(d2 > 81 && ((x + y) & 1))) {
                        const vid = bushVariants[Math.floor(h1 * bushVariants.length) % bushVariants.length];
                        const ox = (h1 - 0.5) * 0.34;
                        const oz = (h2 - 0.5) * 0.34;
                        const s = 0.85 + h1 * 0.42;
                        emit(vid, wx + ox, sampleY(wx + ox, wz + oz) - 0.03, wz + oz, h2 * Math.PI * 2, s, s, s);
                    }
                    continue;
                }

                // 2. Actual Tree tiles (feat === 25, non-floor glyph): low ferns/roots strictly inside trunk radius (<= 0.38m)
                if (f === 25 && g !== '.' && g !== ',' && g !== "'" && d2 <= 100) {
                    const ang = h1 * Math.PI * 2;
                    const rad = 0.16 + h2 * 0.22; // strictly <= 0.38m inside tree tile
                    const fx = wx + Math.cos(ang) * rad;
                    const fz = wz + Math.sin(ang) * rad;
                    if (instMap.has('fern_02') && ((x * 5 + y * 9) % 5 === 0)) {
                        const fs = 0.68 + h2 * 0.36;
                        emit('fern_02', fx, sampleY(fx, fz) - 0.03, fz, ang, fs, fs * 0.9, fs);
                    }
                    if (instMap.has('pine_roots') && d2 <= 81 && ((x * 7 + y * 13) % 6 === 0)) {
                        emit('pine_roots', wx, sampleY(wx, wz) - 0.02, wz, h2 * Math.PI * 2, 0.75, 0.75, 0.75);
                    }
                    continue;
                }

                // 3. Actual Outdoor Rubble tiles (feat === 16)
                if (f === 16 && instMap.has('rock_07')) {
                    const rs = 0.86 + h1 * 0.28;
                    emit('rock_07', wx, sampleY(wx, wz) - 0.04, wz, h1 * Math.PI * 2, rs, rs * 0.85, rs);
                }
            }
        }

        for (const [id, im] of instMap.entries()) {
            im.count = counts[id] || 0;
            if (im.instanceMatrix) im.instanceMatrix.needsUpdate = true;
        }

        d3d._outdoorPropsSig = sig;
        d3d._outdoorPropsNeedsOccupiedRefresh = onBushTile;
        return true;
    }

    function dispose(d3d) {
        if (!d3d) return;
        if (d3d._outdoorPropsGroup && d3d._outdoorPropsGroup.parent) {
            d3d._outdoorPropsGroup.parent.remove(d3d._outdoorPropsGroup);
        }
        if (d3d._outdoorPropsTemplates) {
            for (const tpl of d3d._outdoorPropsTemplates.values()) {
                if (tpl && tpl.geo && typeof tpl.geo.dispose === 'function') tpl.geo.dispose();
                if (tpl && tpl.mat) {
                    if (tpl.mat.map && typeof tpl.mat.map.dispose === 'function') tpl.mat.map.dispose();
                    if (tpl.mat.normalMap && typeof tpl.mat.normalMap.dispose === 'function') tpl.mat.normalMap.dispose();
                    if (tpl.mat.alphaMap && typeof tpl.mat.alphaMap.dispose === 'function') tpl.mat.alphaMap.dispose();
                    if (typeof tpl.mat.dispose === 'function') tpl.mat.dispose();
                }
            }
            d3d._outdoorPropsTemplates.clear();
        }
        d3d._outdoorPropsInsts = null;
        d3d._outdoorPropsGroup = null;
        d3d._outdoorPropsReady = false;
        d3d._outdoorPropsPromise = null;
        d3d._outdoorPhotogramBushesActive = false;
        d3d._outdoorPropsSig = '';
    }

    return {
        SPEC_LIST,
        update,
        dispose
    };
});
