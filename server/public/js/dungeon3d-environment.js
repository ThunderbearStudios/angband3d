/**
 * dungeon3d-environment.js — Environment Geometry Merging, PolyHaven Architectural Props & StreetView Nav (WS71).
 * Extracted from dungeon3d.js to enforce modular LOC budgets with zero behavioral drift.
 */
(function (root) {
    'use strict';

    function attachEnvironment(Dungeon3DClass) {
        if (!Dungeon3DClass || !Dungeon3DClass.prototype) return;
        const Dungeon3DProto = Dungeon3DClass.prototype;

Dungeon3DProto._mergeBufferGeometries = function _mergeBufferGeometries(geometries) {
    if (!geometries || geometries.length === 0) return new THREE.BufferGeometry();
    let totalVerts = 0;
    let totalIndices = 0;
    for (const g of geometries) {
        totalVerts += g.attributes.position ? g.attributes.position.count : 0;
        totalIndices += g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0);
    }
    const posArr = new Float32Array(totalVerts * 3);
    const normArr = new Float32Array(totalVerts * 3);
    const uvArr = new Float32Array(totalVerts * 2);
    const colArr = new Float32Array(totalVerts * 3);
    colArr.fill(1.0);
    const IndexArrayType = totalVerts > 65535 ? Uint32Array : Uint16Array;
    const indexArr = new IndexArrayType(totalIndices);

    const copyAttr = (dst, attr, itemSize, vOff, vCnt) => {
        if (!attr) return;
        const stride = (attr.data && attr.data.stride) || attr.itemSize || itemSize, off = attr.offset || 0;
        if (!attr.isInterleavedBufferAttribute && attr.array && attr.array.length === vCnt * itemSize) { dst.set(attr.array, vOff * itemSize); return; }
        for (let vi = 0; vi < vCnt; vi++) {
            const d = (vOff + vi) * itemSize;
            if (typeof attr.getX === 'function') { dst[d] = attr.getX(vi); if (itemSize > 1) dst[d + 1] = attr.getY(vi); if (itemSize > 2) dst[d + 2] = attr.getZ(vi); }
            else if (attr.array) { const s = vi * stride + off; for (let k = 0; k < itemSize; k++) dst[d + k] = attr.array[s + k] || 0; }
        }
    };
    let vOffset = 0, iOffset = 0;
    for (const g of geometries) {
        const vCount = g.attributes.position ? g.attributes.position.count : 0;
        if (vCount === 0) continue;
        copyAttr(posArr, g.attributes.position, 3, vOffset, vCount);
        copyAttr(normArr, g.attributes.normal, 3, vOffset, vCount);
        copyAttr(uvArr, g.attributes.uv, 2, vOffset, vCount);
        copyAttr(colArr, g.attributes.color, 3, vOffset, vCount);
        if (g.index) {
            const iCount = g.index.count !== undefined ? g.index.count : g.index.array.length;
            for (let i = 0; i < iCount; i++) indexArr[iOffset++] = (typeof g.index.getX === 'function' ? g.index.getX(i) : g.index.array[i]) + vOffset;
        } else {
            for (let i = 0; i < vCount; i++) indexArr[iOffset++] = i + vOffset;
        }
        vOffset += vCount;
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
    merged.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
    merged.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    merged.setIndex(new THREE.BufferAttribute(indexArr, 1));
    merged.computeBoundingBox(); merged.computeBoundingSphere();
    return merged;
};

function _createSpineLimbGeometry(spine, radialSegs, vScale = 1.6) {
    const ringCount = spine.length, stride = radialSegs + 1, vertCount = ringCount * stride;
    const pos = new Float32Array(vertCount * 3), norm = new Float32Array(vertCount * 3), uv = new Float32Array(vertCount * 2), col = new Float32Array(vertCount * 3);
    let cumV = 0;

    for (let k = 0; k < ringCount; k++) {
        const pt = spine[k], prev = spine[Math.max(0, k - 1)], next = spine[Math.min(ringCount - 1, k + 1)];
        if (k > 0) cumV += Math.hypot(pt.x - prev.x, pt.y - prev.y, pt.z - prev.z) * vScale;
        let tx = next.x - prev.x, ty = next.y - prev.y, tz = next.z - prev.z;
        const tLen = Math.hypot(tx, ty, tz) || 1;
        tx /= tLen; ty /= tLen; tz /= tLen;
        const rxRef = Math.abs(tz) > 0.9 ? 1 : 0, rzRef = Math.abs(tz) > 0.9 ? 0 : 1;
        let ux = -rzRef * ty, uy = rzRef * tx - rxRef * tz, uz = rxRef * ty;
        const uLen = Math.hypot(ux, uy, uz) || 1;
        ux /= uLen; uy /= uLen; uz /= uLen;
        const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux, ao = pt.ao !== undefined ? pt.ao : 0.85;
        for (let i = 0; i <= radialSegs; i++) {
            const ang = (i / radialSegs) * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
            const nx = ca * ux + sa * vx, ny = ca * uy + sa * vy, nz = ca * uz + sa * vz, vi = k * stride + i;
            pos[vi * 3] = pt.x + nx * pt.r; pos[vi * 3 + 1] = pt.y + ny * pt.r; pos[vi * 3 + 2] = pt.z + nz * pt.r;
            norm[vi * 3] = nx; norm[vi * 3 + 1] = ny; norm[vi * 3 + 2] = nz;
            uv[vi * 2] = i / radialSegs; uv[vi * 2 + 1] = cumV;
            col[vi * 3] = ao; col[vi * 3 + 1] = ao * 0.96; col[vi * 3 + 2] = ao * 0.92;
        }
    }
    const indices = [];
    for (let k = 0; k < ringCount - 1; k++) for (let i = 0; i < radialSegs; i++) { const a = k * stride + i, b = a + 1, c = a + stride, d = c + 1; indices.push(a, b, d, a, d, c); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(indices);
    return geo;
}

function _createFoliageLobeGeometry(rx, ry, rz, cx, cy, cz, lonSegs, latSegs, seed, crownCenterY = 2.08) {
    const stride = lonSegs + 1, vertCount = (latSegs + 1) * stride;
    const pos = new Float32Array(vertCount * 3), norm = new Float32Array(vertCount * 3), uv = new Float32Array(vertCount * 2), col = new Float32Array(vertCount * 3);
    for (let j = 0; j <= latSegs; j++) {
        const phi = (j / latSegs) * Math.PI, sinPhi = Math.sin(phi), cosPhi = Math.cos(phi);
        for (let i = 0; i <= lonSegs; i++) {
            const theta = (i / lonSegs) * Math.PI * 2, ux = -Math.cos(theta) * sinPhi, uy = cosPhi, uz = Math.sin(theta) * sinPhi;
            const lobe = 0.82 + 0.16 * Math.sin(theta * 3 + seed) * Math.sin(phi * 2 + seed * 0.5) + 0.09 * Math.cos(theta * 5 - seed * 0.7);
            const px = cx + ux * rx * lobe, py = cy + uy * ry * lobe, pz = cz + uz * rz * lobe, vi = j * stride + i;
            pos[vi * 3] = px; pos[vi * 3 + 1] = py; pos[vi * 3 + 2] = pz;
            // Transferred smooth volumetric canopy normals (72% radial crown center + 28% lifted local) eliminate low-poly facets!
            const gx = px, gy = (py - crownCenterY) * 1.15 + 0.25, gz = pz, gLen = Math.hypot(gx, gy, gz) || 1;
            const lx = ux, ly = uy * 0.65 + 0.35, lz = uz, lLen = Math.hypot(lx, ly, lz) || 1;
            const nx = (gx / gLen) * 0.72 + (lx / lLen) * 0.28, ny = (gy / gLen) * 0.72 + (ly / lLen) * 0.28, nz = (gz / gLen) * 0.72 + (lz / lLen) * 0.28;
            const nLen = Math.hypot(nx, ny, nz) || 1;
            norm[vi * 3] = nx / nLen; norm[vi * 3 + 1] = ny / nLen; norm[vi * 3 + 2] = nz / nLen;
            uv[vi * 2] = (i / lonSegs) * 2.5; uv[vi * 2 + 1] = (j / latSegs) * 2.5;
            const distCore = Math.min(1.0, Math.hypot(px, (py - crownCenterY) * 0.9, pz) / 1.35);
            const crownAo = (0.36 + 0.44 * Math.pow(0.5 + 0.5 * cosPhi, 0.78)) * (0.76 + 0.28 * distCore);
            col[vi * 3] = crownAo * 0.91; col[vi * 3 + 1] = crownAo; col[vi * 3 + 2] = crownAo * 0.80;
        }
    }
    const indices = [];
    for (let j = 0; j < latSegs; j++) for (let i = 0; i < lonSegs; i++) { const a = j * stride + i, b = a + 1, c = a + stride, d = c + 1; if (j !== 0) indices.push(a, d, b); if (j !== latSegs - 1) indices.push(a, c, d); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(indices);
    return geo;
}
Dungeon3DProto.createBotanicalTreeTrunkGeometry = function createBotanicalTreeTrunkGeometry() {
    const parts = [_createSpineLimbGeometry([
        { x: 0.0, y: 0.0, z: 0.0, r: 0.34, ao: 0.50 },
        { x: 0.02, y: 0.42, z: 0.01, r: 0.165, ao: 0.72 },
        { x: -0.02, y: 1.25, z: 0.02, r: 0.125, ao: 0.85 },
        { x: 0.01, y: 2.08, z: -0.01, r: 0.088, ao: 0.90 },
        { x: -0.01, y: 2.94, z: 0.01, r: 0.048, ao: 0.84 }
    ], 6)];
    for (let b = 0; b < 4; b++) {
        const ang = b * 1.5708 + 0.42, dx = Math.cos(ang), dz = Math.sin(ang);
        parts.push(_createSpineLimbGeometry([
            { x: 0.0, y: 1.65 + (b % 2) * 0.14, z: 0.0, r: 0.068, ao: 0.72 },
            { x: dx * 0.38, y: 2.18 + b * 0.04, z: dz * 0.38, r: 0.044, ao: 0.84 },
            { x: dx * 0.72, y: 2.68 + (b % 2) * 0.10, z: dz * 0.72, r: 0.020, ao: 0.78 }
        ], 3));
    }
    return this._mergeBufferGeometries(parts);
};
Dungeon3DProto.createBotanicalTreeCanopyGeometry = function createBotanicalTreeCanopyGeometry() {
    const parts = [_createFoliageLobeGeometry(0.92, 0.76, 0.88, 0.04, 2.42, -0.02, 10, 5, 1.1, 2.08)];
    for (let b = 0; b < 4; b++) {
        const ang = b * 1.5708 + 0.42 + (b % 2) * 0.16;
        parts.push(_createFoliageLobeGeometry(0.64, 0.48, 0.62, Math.cos(ang) * 0.56, 1.92 + (b % 2) * 0.22, Math.sin(ang) * 0.56, 6, 4, 2.3 + b * 1.4, 2.08));
    }
    return this._mergeBufferGeometries(parts);
};

Dungeon3DProto.createBotanicalBushGeometry = function createBotanicalBushGeometry() {
    return this._mergeBufferGeometries([
        _createFoliageLobeGeometry(0.52, 0.44, 0.50, 0.0, 0.30, 0.0, 9, 4, 4.2, 0.24),
        _createFoliageLobeGeometry(0.38, 0.33, 0.38, 0.30, 0.24, -0.15, 6, 3, 5.1, 0.24),
        _createFoliageLobeGeometry(0.38, 0.32, 0.36, -0.28, 0.23, 0.18, 6, 3, 6.4, 0.24),
        _createFoliageLobeGeometry(0.30, 0.30, 0.30, 0.06, 0.46, 0.12, 6, 3, 8.1, 0.24)
    ]);
};

Dungeon3DProto._loadPolyHavenTreeModel = function _loadPolyHavenTreeModel() {
    if (this._polyHavenTreeLoaded) return Promise.resolve(true);
    if (this._polyHavenTreePromise) return this._polyHavenTreePromise;

    this._hasPolyHavenTreeTex = true;
    if (!this._tanglethornTrunkGeo) this._tanglethornTrunkGeo = this.createBotanicalTreeTrunkGeometry();
    if (!this._tanglethornLeavesGeo) this._tanglethornLeavesGeo = this.createBotanicalTreeCanopyGeometry();

    if (this.treeLeavesMat) {
        this.treeLeavesMat.side = THREE.FrontSide;
        this.treeLeavesMat.alphaTest = 0;
        this.treeLeavesMat.transparent = false;
        this.treeLeavesMat.roughness = 0.72;
        if (this.treeLeavesMat.normalScale) this.treeLeavesMat.normalScale.set(1.25, 1.25);
        this.treeLeavesMat.needsUpdate = true;
    }

    const applyBark = () => {
        const ph = this.polyHavenSets || this.polyhavenSets;
        const bark = ph && ph.get('bark_willow_02');
        if (bark && this.treeTrunkMat) {
            if (bark.diff) this.treeTrunkMat.map = bark.diff;
            if (bark.nor) { this.treeTrunkMat.normalMap = bark.nor; this.treeBarkNormal = bark.nor; }
            if (bark.arm) this.treeTrunkMat.roughnessMap = bark.arm;
            this.treeTrunkMat.side = THREE.FrontSide;
            this.treeTrunkMat.needsUpdate = true;
        }
    };
    applyBark();

    this._polyHavenTreePromise = (typeof this.ensurePbrSetReady === 'function')
        ? Promise.resolve(this.ensurePbrSetReady('bark_willow_02')).then(() => { applyBark(); this._polyHavenTreeLoaded = true; return true; })
        : Promise.resolve(true).then(() => { this._polyHavenTreeLoaded = true; return true; });
    return this._polyHavenTreePromise;
};

Dungeon3DProto._loadPolyHavenEnvironmentModels = function _loadPolyHavenEnvironmentModels(opts) {
    const curRealmEarly = String(this.realm || '').toLowerCase();
    const needTrees = Boolean(opts && opts.outdoors && !(curRealmEarly === 'angband' && Number(this.lastDepth || 0) === 0));
    if (needTrees) {
        this._loadPolyHavenTreeModel();
    }
    if (this._polyHavenEnvLoaded) return Promise.resolve(true);
    if (this._polyHavenEnvPromise) return this._polyHavenEnvPromise;
    if (typeof THREE.GLTFLoader === 'undefined') {
        this._polyHavenEnvLoaded = true;
        return Promise.resolve(false);
    }

    const resolveAssetUrl = (u) => (typeof window !== 'undefined' && typeof window.__assetUrl === 'function') ? window.__assetUrl(u) : u;
    const envMgr = new THREE.LoadingManager();
    envMgr.setURLModifier(resolveAssetUrl);
    const loader = new THREE.GLTFLoader(envMgr);
    const meshopt = (typeof MeshoptDecoder !== 'undefined' && MeshoptDecoder) || (typeof window !== 'undefined' && window.MeshoptDecoder) || null;
    if (meshopt && typeof loader.setMeshoptDecoder === 'function') loader.setMeshoptDecoder(meshopt);
    const v2Pipe = (typeof window !== 'undefined' && window.Dungeon3DV2Pipeline) || null;
    const compat = (typeof window !== 'undefined' && window.Dungeon3DCompat) || null;
    if (v2Pipe && compat && compat.isV2() && typeof loader.setKTX2Loader === 'function') {
        const ktx2 = v2Pipe.ensureKtx2Loader(this);
        if (ktx2) loader.setKTX2Loader(ktx2);
    }
    const envTasks = [];
    const addGltfTask = (url, onDone) => {
        const m = (this._ktx2GlbManifest || (typeof window !== 'undefined' && window.__ktx2GlbManifest)) || null;
        const loadUrl = (m && v2Pipe && compat && compat.isV2() && this._ktx2Loader && m[url]) ? m[url] : url;
        envTasks.push(new Promise((resolve) => {
            loader.load(loadUrl, (gltf) => {
                try {
                    const maybePromise = onDone(gltf);
                    if (maybePromise && typeof maybePromise.then === 'function') {
                        maybePromise.then(() => resolve(true)).catch(() => resolve(false));
                        return;
                    }
                } catch (_) {}
                resolve(true);
            }, undefined, () => resolve(false));
        }));
    };

    const applyRockAo = (geo, maxH) => {
        const pos = geo.attributes.position;
        const col = geo.attributes.color.array;
        for (let i = 0; i < pos.count; i++) {
            const ao = 0.58 + 0.38 * Math.pow(Math.min(1, Math.max(0, pos.getY(i) / maxH)), 0.65);
            col[i * 3] = ao * 0.96; col[i * 3 + 1] = ao * 0.96; col[i * 3 + 2] = ao;
        }
        geo.attributes.color.needsUpdate = true;
    };

    const mkCrag = (rx, ry, rz, ox, oy, oz, rotY, radialSegs, heightSegs, seed, topFrac = 0.34) => {
        const g = new THREE.CylinderGeometry(rx * topFrac, rx, ry, radialSegs, heightSegs);
        g.translate(0, ry * 0.5, 0);
        const p = g.attributes.position, uvAttr = g.attributes.uv;
        const col = new Float32Array(p.count * 3);
        for (let i = 0; i < p.count; i++) {
            const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
            const t = Math.max(0, Math.min(1, vy / ry));
            const ang = Math.atan2(vz, vx);
            const jag = 0.82 + 0.22 * Math.sin(ang * 3.0 + seed) * Math.cos(t * Math.PI * 1.4 + seed * 0.5);
            const pinch = (rz / Math.max(0.01, rx));
            const sx = vx * jag, sy = vy * (0.94 + 0.08 * Math.cos(ang * 2.0 + t * 3.0 + seed)), sz = vz * jag * pinch;
            const ca = Math.cos(rotY), sa = Math.sin(rotY);
            const wx = sx * ca - sz * sa + ox, wz = sx * sa + sz * ca + oz;
            p.setXYZ(i, wx, sy + oy, wz);
            if (uvAttr) uvAttr.setXY(i, (wx + wz) * 0.45, sy * 0.55);
            const ao = 0.68 + 0.32 * Math.pow(t, 0.7);
            col[i * 3] = ao * 0.94; col[i * 3 + 1] = ao * 0.94; col[i * 3 + 2] = ao * 0.96;
        }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        return g;
    };

    // 1a. Lightweight 3-boulder collapsed masonry rubble talus + 2K PolyHaven rock_boulder_cracked PBR
    const rParts = [
        mkCrag(0.48, 0.46, 0.42, -0.18, 0.0, 0.12, 0.4, 6, 2, 1.3, 0.62),
        mkCrag(0.38, 0.34, 0.36, 0.30, 0.0, -0.18, -0.7, 6, 2, 3.7, 0.58),
        mkCrag(0.35, 0.28, 0.32, -0.34, 0.0, -0.26, 1.4, 6, 2, 5.1, 0.60)
    ];
    const rubbleGeo = this._mergeBufferGeometries(rParts);
    for (const sg of rParts) sg.dispose();
    rubbleGeo.computeVertexNormals();
    if (this.rubbleMesh && this.rubbleMesh.geometry) this.rubbleMesh.geometry.dispose();
    if (this.rubbleMesh) this.rubbleMesh.geometry = rubbleGeo;

    // 1b. Sculpted Towering Alpine Mountain Crags + 2K PolyHaven cliff_side PBR
    const mParts = [
        mkCrag(1.24, 4.15, 1.18, 0.0, 0.0, 0.0, 0.25, 7, 3, 2.1, 0.42),
        mkCrag(0.88, 2.95, 0.84, -0.46, 0.0, 0.38, -0.6, 6, 2, 4.9, 0.46),
        mkCrag(0.80, 2.35, 0.76, 0.44, 0.0, -0.34, 1.1, 6, 2, 7.3, 0.48)
    ];
    const mountainGeo = this._mergeBufferGeometries(mParts);
    for (const mg of mParts) mg.dispose();
    applyRockAo(mountainGeo, 3.85);
    mountainGeo.computeVertexNormals();
    if (this.mountainMesh && this.mountainMesh.geometry) this.mountainMesh.geometry.dispose();
    if (this.mountainMesh) this.mountainMesh.geometry = mountainGeo;
    const curEnvRealm = String(this.realm || '').toLowerCase();
    const isAngbandTown = (curEnvRealm === 'angband' && Number(this.lastDepth || 0) === 0);
    if (!isAngbandTown && typeof this.ensurePbrSetReady === 'function') {
        envTasks.push(this.ensurePbrSetReady('rock_boulder_cracked'));
        envTasks.push(this.ensurePbrSetReady('cliff_side'));
    }
    this._lastTerrainSig = null;
    if (curEnvRealm === 'ryod' && !this._forgeModelLoaded && !this._forgeModelLoading) {
        const expectedRealm = curEnvRealm;
        this._forgeModelLoading = true;
        addGltfTask('/assets/models/items/Anvil_Log.gltf', (gltf) => {
            this._forgeModelLoading = false;
            if (String(this.realm || '').toLowerCase() !== expectedRealm) return;
            if (!gltf || !gltf.scene || !this.forgeMesh) return;
            gltf.scene.updateMatrixWorld(true);
            const geos = [];
            let firstMap = null;
            gltf.scene.traverse((c) => {
                if (c.isMesh && c.geometry) {
                    const g = c.geometry.clone();
                    g.applyMatrix4(c.matrixWorld);
                    if (typeof c.geometry.dispose === 'function') c.geometry.dispose();
                    if (c.material && c.material.map && !firstMap) firstMap = c.material.map;
                    const vCount = g.attributes.position ? g.attributes.position.count : 0;
                    if (vCount > 0 && !g.attributes.color) {
                        const colors = new Float32Array(vCount * 3);
                        const mc = (c.material && c.material.color) ? c.material.color : { r: 0.72, g: 0.68, b: 0.64 };
                        for (let i = 0; i < vCount; i++) {
                            colors[i * 3] = mc.r;
                            colors[i * 3 + 1] = mc.g;
                            colors[i * 3 + 2] = mc.b;
                        }
                        g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
                    }
                    geos.push(g);
                }
            });
            if (geos.length > 0) {
                const merged = this._mergeBufferGeometries(geos);
                for (const g of geos) { if (g && typeof g.dispose === 'function') g.dispose(); }
                merged.computeBoundingBox();
                const bbox = merged.boundingBox;
                const cx = (bbox.min.x + bbox.max.x) * 0.5;
                const cz = (bbox.min.z + bbox.max.z) * 0.5;
                const span = Math.max(bbox.max.x - bbox.min.x, bbox.max.y - bbox.min.y, bbox.max.z - bbox.min.z) || 1.0;
                merged.translate(-cx, -bbox.min.y, -cz);
                merged.scale(1.10 / span, 1.10 / span, 1.10 / span);
                merged.computeVertexNormals();
                if (this.forgeMesh.geometry) this.forgeMesh.geometry.dispose();
                this.forgeMesh.geometry = merged;
                this._forgeModelLoaded = true;
                if (firstMap && this.forgeMaterial) {
                    if (window.Dungeon3DCompat) window.Dungeon3DCompat.setTextureColorSpace(firstMap, true); else if (typeof THREE.sRGBEncoding !== 'undefined') firstMap.encoding = THREE.sRGBEncoding;
                    this.forgeMaterial.map = firstMap;
                    this.forgeMaterial.needsUpdate = true;
                }
                this._lastTerrainSig = null;
            }
        });
    }

    // # ROOT-CAUSE: Preserve the 3-layer sculpted Gothic High Altar and 3-layer Tiered Marble Fountain geometries instead of overwriting them with broken shrine_candles.gltf UV merges or low-poly cartoon building_well_blue.gltf.
    // 4 & 5. Bind 2K PBR Carved Stone Normal & Roughness Maps to Sculpted High Altars (feat 43) & Magic Fountains (feat 44)
    this.loadPolyHavenSet('monastery_stone_floor', 2, 2, (stoneSet) => {
        if (stoneSet && stoneSet.nor) {
            if (this.altarMaterial) {
                this.altarMaterial.normalMap = stoneSet.nor;
                if (stoneSet.arm) this.altarMaterial.roughnessMap = stoneSet.arm;
                this.altarMaterial.normalScale = new THREE.Vector2(1.20, 1.20);
                this.altarMaterial.needsUpdate = true;
            }
            if (this.fountainMaterial) {
                this.fountainMaterial.normalMap = stoneSet.nor;
                if (stoneSet.arm) this.fountainMaterial.roughnessMap = stoneSet.arm;
                this.fountainMaterial.normalScale = new THREE.Vector2(1.15, 1.15);
                this.fountainMaterial.needsUpdate = true;
            }
        }
    });
    const isSurfaceVanillaTown = Number(this.lastDepth || 0) === 0 && (this.realm === 'angband' || this.realm === 'frogcomposband' || this.realm === 'hengband');
    if (!isSurfaceVanillaTown && typeof this.ensurePbrSetReady === 'function') {
        envTasks.push(this.ensurePbrSetReady('monastery_stone_floor'));
    }

    // Native watertight 2.00m x 3.00m doorFrameGeo, solid iron-strapped plank doorClosedGeo/doorOpenGeo,
    // sunken descending stairsDownGeo, ascending shaft stairsUpGeo, and 3-layer altar/fountain geometries
    // are preserved directly from initMeshes() without low-poly/lattice GLTF overrides.

    this._polyHavenEnvPromise = Promise.allSettled(envTasks).then(() => {
        this._polyHavenEnvLoaded = true;
        this._lastTerrainSig = null;
        return true;
    });
    return this._polyHavenEnvPromise;
};


Dungeon3DProto.initStreetViewNavigation = function initStreetViewNavigation() {
    if (this.streetViewGroup) return;

    this.streetViewGroup = new THREE.Group();
    this.streetViewGroup.name = 'StreetViewChevrons';
    this.streetViewGroup.visible = false;
    this.scene.add(this.streetViewGroup);

    const geo = new THREE.BufferGeometry();
    const positions = [];
    const addChevron = (z0) => {
        const to = [0, 0, z0 - 0.34];
        const ti = [0, 0, z0 - 0.16];
        const lo = [-0.46, 0, z0 + 0.14];
        const li = [-0.30, 0, z0 + 0.19];
        const ro = [0.46, 0, z0 + 0.14];
        const ri = [0.30, 0, z0 + 0.19];

        // Left wing: to, lo, li and to, li, ti
        positions.push(...to, ...lo, ...li);
        positions.push(...to, ...li, ...ti);
        // Right wing: to, ti, ri and to, ri, ro
        positions.push(...to, ...ti, ...ri);
        positions.push(...to, ...ri, ...ro);
    };
    addChevron(0.0);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    geo._sharedGeometry = true;
    this._sharedChevronGeo = geo;

    this._streetChevrons = [];
    const deltas = [
        { dx: 0, dy: -1 }, { dx: 1, dy: -1 }, { dx: 1, dy: 0 }, { dx: 1, dy: 1 },
        { dx: 0, dy: 1 }, { dx: -1, dy: 1 }, { dx: -1, dy: 0 }, { dx: -1, dy: -1 }
    ];

    const ring = 1;
    for (const d of deltas) {
        const mat = new THREE.MeshBasicMaterial({
            color: 0xd4af37,
            transparent: true,
            opacity: 0.0,
            depthWrite: false,
            side: THREE.DoubleSide
        });
        mat._sharedMaterial = true;
        const mesh = new THREE.Mesh(this._sharedChevronGeo, mat);
        mesh.visible = false;
        mesh.userData = { dx: d.dx, dy: d.dy, ring, passable: false };
        this.streetViewGroup.add(mesh);
        this._streetChevrons.push(mesh);
    }

    this.navCursorGroup = new THREE.Group();
    this.navCursorGroup.name = 'NavCursorGroup';
    this.navCursorGroup.visible = false;
    this.scene.add(this.navCursorGroup);

    const ringGeo = new THREE.RingGeometry(0.42, 0.52, 48);
    ringGeo.rotateX(-Math.PI / 2);
    ringGeo._sharedGeometry = true;
    const ringMat = new THREE.MeshBasicMaterial({
        color: 0xffd700,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        side: THREE.DoubleSide
    });
    ringMat._sharedMaterial = true;
    this.navCursorMesh = new THREE.Mesh(ringGeo, ringMat);
    this.navCursorMesh.name = 'NavCursorMesh';
    this.navCursorGroup.add(this.navCursorMesh);

    const crumbGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.025, 16);
    crumbGeo._sharedGeometry = true;
    const crumbMat = new THREE.MeshBasicMaterial({
        color: 0xffe066,
        transparent: true,
        opacity: 0.78,
        depthWrite: false
    });
    crumbMat._sharedMaterial = true;
    this.navBreadcrumbsMesh = new THREE.InstancedMesh(crumbGeo, crumbMat, 64);
    this.navBreadcrumbsMesh.name = 'NavBreadcrumbsMesh';
    this.navBreadcrumbsMesh.count = 0;
    this.navCursorGroup.add(this.navBreadcrumbsMesh);
};

Dungeon3DProto.canEngageStreetViewNav = function canEngageStreetViewNav(frame) {
    if (!frame || frame.phase !== 'play' || !frame.player || !frame.map) return false;
    if ((frame.ui?.overlay || 0) > 0 || (!frame.ui?.awaiting_command && !frame.ui?.more)) return false;
    return true;
};

Dungeon3DProto._isStreetViewTilePassable = function _isStreetViewTilePassable(frame, map, w, h, tx, ty) {
    if (tx < 0 || tx >= w || ty < 0 || ty >= h) return false;
    const feat = this.getFeatAt(map, tx, ty);
    const glyph = this.getGlyphAt(map, tx, ty);
    const isSolidWall = feat === 0 || (feat >= 15 && feat <= 22) || feat === 30 || glyph === '#' || glyph === '%' || glyph === '*';
    const isTree = (feat === 25 && glyph !== '.' && glyph !== ',' && glyph !== "'");
    const isLava = feat === 23;
    const isDeepWater = (feat === 29 || feat === 80);
    const isChasm = feat === 41;
    const isTrap = glyph === '^';
    if (isSolidWall || isTree || isLava || isDeepWater || isChasm || isTrap) return false;
    if (Array.isArray(frame.monsters)) {
        for (let mIdx = 0; mIdx < frame.monsters.length; mIdx++) {
            const m = frame.monsters[mIdx];
            if (m && m.visible !== false && m.x === tx && m.y === ty) return false;
        }
    }
    return true;
};

Dungeon3DProto.updateStreetViewAndCursor = function updateStreetViewAndCursor(frame) {
    if (!this.streetViewGroup) this.initStreetViewNavigation();

    if (!this.canEngageStreetViewNav(frame)) {
        if (this.streetViewGroup) this.streetViewGroup.visible = false;
        if (this.navCursorGroup) this.navCursorGroup.visible = false;
        if (this.navBreadcrumbsMesh) this.navBreadcrumbsMesh.count = 0;
        this._hoveredTile = null;
        return;
    }

    this.streetViewGroup.visible = true;
    const map = frame.map;
    const w = map.w || (map.rows && map.rows[0] && map.rows[0].f ? map.rows[0].f.length / 2 : 0);
    const h = map.h || (map.rows ? map.rows.length : 0);
    const px = frame.player.x !== undefined ? frame.player.x : 0;
    const py = frame.player.y !== undefined ? frame.player.y : 0;
    if (this._lastNavPlayerX !== px || this._lastNavPlayerY !== py) {
        this._lastNavPlayerX = px;
        this._lastNavPlayerY = py;
        const activeNav = (this._hoverInputRef && this._hoverInputRef._minimapNavPath) ||
            (typeof window !== 'undefined' && window.__app && window.__app.input && window.__app.input._minimapNavPath);
        if (!activeNav || activeNav.length === 0) {
            if (this.navBreadcrumbsMesh) this.navBreadcrumbsMesh.count = 0;
            if (this.navCursorGroup) this.navCursorGroup.visible = false;
            this._hoveredTile = null;
        }
    }

    for (let i = 0; i < this._streetChevrons.length; i++) {
        const c = this._streetChevrons[i];
        const d = c.userData;
        const tx1 = px + d.dx;
        const ty1 = py + d.dy;
        const step1Passable = this._isStreetViewTilePassable(frame, map, w, h, tx1, ty1);

        if (step1Passable) {
            d.passable = true;
            const visualDist = 1.0;
            const isHovered = Boolean(this._hoveredTile && this._hoveredTile.x === tx1 && this._hoveredTile.y === ty1);
            c.visible = isHovered;
            c.position.set((px + d.dx * visualDist) * this.cellSize, 0.042, (py + d.dy * visualDist) * this.cellSize);
            c.rotation.y = Math.atan2(-d.dx, -d.dy);
            d.tx = tx1;
            d.ty = ty1;
        } else {
            d.passable = false;
            c.visible = false;
        }
    }
};

Dungeon3DProto.setHoverScreenCoords = function setHoverScreenCoords(clientX, clientY, inputManager) {
    this._pendingHoverX = clientX;
    this._pendingHoverY = clientY;
    this._hoverInputRef = inputManager;
    this._hoverDirty = true;
};

const _STORE_NAMES = ['General Store', 'Armoury', 'Weapon Smith', 'Temple', 'Alchemy Shop', 'Magic Shop', 'Black Market', 'Home', 'Hall of Records'];
Dungeon3DProto.describeMapFeature = function describeMapFeature(frame, x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0) return null;
    const row = frame?.map?.rows?.[y];
    if (!row) return null;
    const glyph = (row.g && x >= 0 && x < row.g.length) ? row.g[x] : ' ';
    const fIdx = x * 2;
    const feat = (row.f && fIdx + 1 < row.f.length) ? (parseInt(row.f.substring(fIdx, fIdx + 2), 16) || 0) : 0;
    const depth = frame?.player?.depth || 0;
    const fname = this.featureDefs?.[feat]?.name || '';
    if ((feat >= 7 && feat <= 14) || (feat >= 32 && feat <= 40) || (depth === 0 && glyph >= '1' && glyph <= '9')) {
        const idx = (glyph >= '1' && glyph <= '9') ? (Number(glyph) - 1) : ((feat >= 7 && feat <= 14) ? feat - 7 : feat - 32);
        return { type: 'store', name: fname || _STORE_NAMES[idx] || 'Town Shop', glyph, x, y, feat };
    }
    if (feat === 60 || (this.realm === 'silq' && glyph === '0')) return { type: 'forge', name: fname || 'Forge of the First Age', glyph: '0', x, y, feat };
    if (this.realm === 'ryod' && feat === 46) return { type: 'forge', name: fname || 'Mithril Anvil (Craft / Temper)', glyph: '0', x, y, feat };
    if ((this.realm === 'ryod' || this.realm === 'brogue') && feat === 47) return { type: 'cage', name: fname || 'Captive Cage (Free Ally)', glyph, x, y, feat };
    if ((this.realm === 'ryod' || this.realm === 'brogue') && feat === 48) return { type: 'trap', name: fname || 'Pressurized Gas Vent', glyph: '^', x, y, feat };
    if (this.realm === 'ryod' && feat === 49) return { type: 'rune_vault', name: fname || 'Rune Vault Pedestal', glyph: ';', x, y, feat };
    if (this.realm === 'ryod' && feat === 50) return { type: 'lore_stele', name: fname || 'Lore Stele (Read Tablet [p])', glyph: '&', x, y, feat };
    if (this.realm === 'ryod' && feat === 51) return { type: 'dilemma_shrine', name: fname || 'Dilemma Shrine (Kneel [p])', glyph: '_', x, y, feat };
    if (feat === 2 || glyph === '+') return { type: 'door', name: fname || 'Closed Door', glyph: '+', x, y, feat };
    if (glyph === '>' || glyph === '<') return { type: 'stair', dir: glyph, name: glyph === '>' ? 'Down Stairs' : 'Up Stairs', glyph, x, y, feat };
    if (glyph === '^') return { type: 'trap', name: fname || 'Trap', glyph: '^', x, y, feat };
    if (glyph === '_') return { type: 'altar', name: fname || 'Altar', glyph: '_', x, y, feat };
    if (glyph === '{') return { type: 'fountain', name: fname || 'Fountain', glyph: '{', x, y, feat };
    if (glyph === ':' && feat !== 42) return { type: 'rubble', name: fname || 'Rubble', glyph: ':', x, y, feat };
    return null;
};

Dungeon3DProto._updateHoverAffordance = function _updateHoverAffordance(clientX, clientY, inputMgr, frame, tileHit) {
    const refs = this._hoverPillRefs || (typeof document !== 'undefined' ? (this._hoverPillRefs = {
        pill: document.getElementById('cursor-action-pill'),
        name: document.getElementById('cursor-pill-name'),
        lmb: document.getElementById('cursor-pill-lmb'),
        rmb: document.getElementById('cursor-pill-rmb')
    }) : null);
    const canvas = this.canvas;
    const hide = () => {
        if (refs?.pill && !refs.pill.classList.contains('hidden')) refs.pill.classList.add('hidden');
        if (canvas && canvas.style.cursor) canvas.style.cursor = '';
        this._lastHoverCueSig = '';
    };
    const pop = typeof document !== 'undefined' ? document.getElementById('entity-inspect-popover') : null;
    if (!refs?.pill || clientX < 0 || clientY < 0 || !frame?.player || inputMgr?.inTerminal || (pop && !pop.classList.contains('hidden'))) return hide();
    const px = frame.player.x, py = frame.player.y;
    const mon = this.getMonsterAtScreenCoords?.(clientX, clientY) ||
        (tileHit && Array.isArray(frame.monsters) ? frame.monsters.find(m => m && m.visible !== false && m.x === tileHit.x && m.y === tileHit.y) : null);
    const items = Array.isArray(frame.items) ? frame.items : (Array.isArray(frame.objects) ? frame.objects : []);
    const item = !mon ? (this.getItemAtScreenCoords?.(clientX, clientY) || (tileHit ? items.find(it => it && it.x === tileHit.x && it.y === tileHit.y) : null)) : null;
    const feat = (!mon && !item && tileHit) ? this.describeMapFeature(frame, tileHit.x, tileHit.y) : null;
    let cue = null;
    if (inputMgr?.isDirectionalTargeting?.() && (mon || tileHit)) {
        cue = { cur: 'crosshair', name: mon ? (mon.name || mon.race || 'Target') : (feat ? feat.name : 'Aim Tile'), lmb: 'LMB Fire / Confirm', rmb: 'RMB Cancel' };
    } else if (mon) {
        const hostile = inputMgr?.isHostileMonster ? inputMgr.isHostileMonster(mon, frame) : true;
        const dist = Math.max(Math.abs((mon.x ?? px) - px), Math.abs((mon.y ?? py) - py));
        const rawMonName = mon.name || mon.race || 'Creature';
        const mName = (typeof window !== 'undefined' && this.realm === 'hengband' && window.getLocalizedMonsterName) ? window.getLocalizedMonsterName(rawMonName, 'hengband', window.__langMode || 'en') : rawMonName;
        cue = hostile
            ? { cur: 'crosshair', name: dist > 1 ? `${mName} (${dist}sq)` : mName, lmb: dist <= 1 ? 'LMB Attack' : 'LMB Move', rmb: 'RMB Actions' }
            : { cur: 'pointer', name: mName, lmb: dist <= 2 ? 'LMB Talk' : 'LMB Approach', rmb: 'RMB Actions' };
    } else if (item) {
        cue = { cur: 'pointer', name: item.name || item.dname || 'Item', lmb: ((item.x === px && item.y === py) || inputMgr?.autoPickupOnClick !== false) ? 'LMB Pick Up' : 'LMB Walk', rmb: 'RMB Inspect' };
    } else if (feat) {
        const lmb = feat.type === 'store' ? 'LMB Enter' : (feat.type === 'door' ? 'LMB Open' : (feat.type === 'stair' && feat.x === px && feat.y === py ? (feat.dir === '>' ? 'LMB Descend' : 'LMB Ascend') : 'LMB Walk'));
        cue = { cur: 'pointer', name: feat.name, lmb, rmb: 'RMB Actions' };
    }
    if (!cue) return hide();
    if (canvas && canvas.style.cursor !== cue.cur) canvas.style.cursor = cue.cur;
    const sig = `${cue.name}|${cue.lmb}|${cue.rmb}`;
    if (sig !== this._lastHoverCueSig) {
        this._lastHoverCueSig = sig;
        if (refs.name) refs.name.textContent = cue.name;
        if (refs.lmb) refs.lmb.textContent = cue.lmb;
        if (refs.rmb) refs.rmb.textContent = cue.rmb;
    }
    refs.pill.classList.remove('hidden');
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280, vh = typeof window !== 'undefined' ? window.innerHeight : 720;
    const w = refs.pill.offsetWidth || 260, h = refs.pill.offsetHeight || 26;
    const tx = Math.max(8, Math.min(vw - w - 8, clientX + 16 + w > vw - 8 ? clientX - w - 12 : clientX + 16));
    const ty = Math.max(44, Math.min(vh - h - 8, clientY + 18 + h > vh - 8 ? clientY - h - 12 : clientY + 18));
    refs.pill.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
};

Dungeon3DProto.createAshlarCorniceGeometry = function createAshlarCorniceGeometry(cellSize = 2.0) {
    return this._mergeBufferGeometries([
        new THREE.BoxGeometry(cellSize, 0.20, 0.16).translate(0, 4.10, cellSize * 0.5 - 0.08),
        new THREE.BoxGeometry(cellSize, 0.14, 0.10).translate(0, 4.15, -cellSize * 0.5 + 0.05),
        new THREE.BoxGeometry(0.16, 0.20, cellSize).translate(cellSize * 0.5 - 0.08, 4.10, 0),
        new THREE.BoxGeometry(0.16, 0.20, cellSize).translate(-cellSize * 0.5 + 0.08, 4.10, 0)
    ]);
};

Dungeon3DProto.createVaultStonePillarGeometry = function createVaultStonePillarGeometry(cellSize = 2.0, pillarHeight = 6.5) {
    return this._mergeBufferGeometries([
        new THREE.BoxGeometry(0.68, 0.35, 0.68).translate(0, 0.175, 0),
        new THREE.CylinderGeometry(0.26, 0.28, pillarHeight - 0.70, 8).translate(0, pillarHeight * 0.5, 0),
        new THREE.BoxGeometry(0.64, 0.35, 0.64).translate(0, pillarHeight - 0.175, 0)
    ]);
};

Dungeon3DProto._buildThresholdAndStorefrontGeos = function _buildThresholdAndStorefrontGeos(createMergedBoxGeometry) {
    const TownMod = (typeof window !== 'undefined' && window.Dungeon3DTown) || null;
    const sf = (TownMod && typeof TownMod.buildStorefrontGeometries === 'function')
        ? TownMod.buildStorefrontGeometries(createMergedBoxGeometry)
        : {
            shopStoneGeo: createMergedBoxGeometry([{ pos: [0, 0.05, 0.46], size: [1.04, 0.12, 0.96], color: [0.76, 0.72, 0.66] }, { pos: [0, 1.14, -0.52], size: [1.98, 2.28, 0.92], color: [0.64, 0.60, 0.55] }]),
            shopStoneOccupiedGeo: createMergedBoxGeometry([{ pos: [0, 0.05, 0.46], size: [1.04, 0.12, 0.96], color: [0.76, 0.72, 0.66] }, { pos: [0, 1.22, -0.95], size: [1.72, 2.44, 0.08], color: [0.48, 0.45, 0.42] }]),
            shopFrameGeo: createMergedBoxGeometry([{ pos: [-0.86, 1.14, 0.16], size: [0.26, 2.28, 0.36], color: [0.42, 0.28, 0.16] }, { pos: [0.86, 1.14, 0.16], size: [0.26, 2.28, 0.36], color: [0.42, 0.28, 0.16] }, { pos: [0, 2.775, 0.0], size: [1.992, 0.51, 1.992], color: [0.38, 0.25, 0.14] }]),
            shopAwningGeo: createMergedBoxGeometry([{ pos: [0, 2.38, 0.48], size: [1.94, 0.07, 0.78], rotX: 0.26, color: [1.0, 1.0, 1.0] }]),
            shopDoorGeo: createMergedBoxGeometry([{ pos: [0, 1.15, 0.05], size: [1.40, 2.20, 0.10] }]),
            specialShopDoorGeo: createMergedBoxGeometry([{ pos: [0, 1.16, 0], size: [1.44, 2.30, 0.14], color: [0.76, 0.56, 0.38] }])
        };
    const { shopStoneGeo, shopStoneOccupiedGeo, shopFrameGeo, shopAwningGeo, shopDoorGeo, specialShopDoorGeo } = sf;
    // Sculpted Town Oak Sill Beam (slimmer chamfered timber), Mid-Rail & Projecting Eave Plate + Chamfered Corner Posts w/ Stone Quoins
    const townTimberGeo = createMergedBoxGeometry([
        { pos: [0, 0.70, 0], size: [2.018, 0.070, 2.018], color: [0.30, 0.25, 0.21] },
        { pos: [0, 1.06, 0], size: [2.016, 0.075, 2.016], color: [0.33, 0.28, 0.24] },
        { pos: [0, 2.86, 0], size: [2.024, 0.085, 2.024], color: [0.29, 0.25, 0.21] },
        { pos: [0, 2.96, 0], size: [2.036, 0.070, 2.036], color: [0.26, 0.22, 0.19] }
    ]);
    const townCornerPostGeo = createMergedBoxGeometry([
        { pos: [0, 1.80, 0], size: [0.15, 2.34, 0.15], rotY: 0.785, color: [0.30, 0.25, 0.21] },
        { pos: [0, 2.84, 0], size: [0.24, 0.18, 0.24], rotY: 0.785, color: [0.27, 0.23, 0.20] },
        { pos: [0, 2.58, 0], size: [0.10, 0.44, 0.18], rotX: 0.70, color: [0.28, 0.24, 0.21] },
        { pos: [0, 2.58, 0], size: [0.18, 0.44, 0.10], rotZ: -0.70, color: [0.28, 0.24, 0.21] }
    ]);
    // Occupied Up-Stair cutaway (low carved stairwell perimeter curb/plinth y <= 0.22m; ceiling shaft collar emitted at y >= tileCeilH)
    const stairsUpOccupiedGeo = createMergedBoxGeometry([
        { pos: [0, 0.03, -0.04], size: [1.54, 0.06, 1.78], color: [0.80, 0.78, 0.74] },
        { pos: [-0.86, 0.10, 0], size: [0.24, 0.20, 1.92], color: [0.72, 0.70, 0.66] },
        { pos: [0.86, 0.10, 0], size: [0.24, 0.20, 1.92], color: [0.72, 0.70, 0.66] },
        { pos: [0, 0.11, -0.88], size: [1.48, 0.22, 0.20], color: [0.74, 0.72, 0.68] },
        { pos: [0, 0.08, 0.80], size: [1.52, 0.16, 0.22], color: [0.84, 0.82, 0.78] }
    ]);
    // Occupied Walkable Monument cutaways (0 geometry above y=0.22m inside r=0.55m cylinder around lens)
    const altarOccupiedGeo = createMergedBoxGeometry([
        { pos: [0, 0.045, 0], size: [1.68, 0.09, 1.28], color: [0.76, 0.74, 0.69] },
        { pos: [0, 0.13, 0], size: [1.42, 0.08, 1.04], color: [0.86, 0.83, 0.78] },
        { pos: [0, 0.14, 0], size: [0.46, 0.09, 1.06], color: [0.64, 0.09, 0.12] },
        { type: 'cylinder', rTop: 0.05, rBottom: 0.06, height: 0.36, segments: 10, pos: [-0.66, 0.26, -0.46], color: [0.96, 0.84, 0.42] },
        { type: 'cylinder', rTop: 0.05, rBottom: 0.06, height: 0.36, segments: 10, pos: [0.66, 0.26, -0.46], color: [0.96, 0.84, 0.42] },
        { type: 'cylinder', rTop: 0.05, rBottom: 0.06, height: 0.36, segments: 10, pos: [-0.66, 0.26, 0.46], color: [0.96, 0.84, 0.42] },
        { type: 'cylinder', rTop: 0.05, rBottom: 0.06, height: 0.36, segments: 10, pos: [0.66, 0.26, 0.46], color: [0.96, 0.84, 0.42] }
    ]);
    const fountainOccupiedGeo = createMergedBoxGeometry([
        { type: 'cylinder', rTop: 0.88, rBottom: 0.92, height: 0.12, segments: 8, pos: [0, 0.06, 0], color: [0.82, 0.84, 0.86] },
        { type: 'torus', radius: 0.74, tube: 0.09, radialSegments: 8, tubularSegments: 16, rotX: Math.PI / 2, pos: [0, 0.20, 0], color: [0.90, 0.92, 0.94] },
        { type: 'cylinder', rTop: 0.68, rBottom: 0.68, height: 0.04, segments: 16, pos: [0, 0.13, 0], color: [0.28, 0.84, 0.98] }
    ]);
    return {
        shopStoneGeo, shopStoneOccupiedGeo, shopFrameGeo, shopAwningGeo, shopDoorGeo, specialShopDoorGeo,
        townTimberGeo, townCornerPostGeo, stairsUpOccupiedGeo, altarOccupiedGeo, fountainOccupiedGeo
    };
};

Dungeon3DProto._mountStorefrontClusterProps = function _mountStorefrontClusterProps(shopPropAnchor, storeIdx, storeDisplayWares) {
    const compat = (typeof window !== 'undefined' && window.Dungeon3DCompat) || null;
    const isV2 = Boolean(compat && typeof compat.isV2 === 'function' && compat.isV2());
    const rLow = String(this.realm || '').toLowerCase();
    if (!isV2 || rLow === 'angband' || rLow === 'frogcomposband') return;
    const attachStoreProp = (propKey, lx, ly, lz, targetSize = 0.34, rotY = 0) => {
        const mount = (tmpl) => {
            if (!tmpl || !shopPropAnchor.parent) return;
            const clone = this._cloneCachedGltfTemplate ? this._cloneCachedGltfTemplate(tmpl, null, propKey) : tmpl.clone(true);
            if (!clone) return;
            const innerPivot = clone.children && clone.children[0];
            if (innerPivot) {
                innerPivot.position.set(0, 0, 0);
                if (propKey === 'item_greatsword') innerPivot.rotation.set(0, 0, 1.32);
                else if (propKey === 'item_wand') innerPivot.rotation.set(0, 0, 0.88);
                else innerPivot.rotation.set(0, 0, 0);
            }
            if (propKey === 'ph_lantern') {
                clone.traverse((c) => {
                    if (c.isMesh && c.material && !Array.isArray(c.material)) {
                        const mClone = c.material.clone();
                        if (mClone.emissive) {
                            mClone.emissiveMap = mClone.map || null;
                            mClone.emissive.setHex(0xff9d2e);
                            mClone.emissiveIntensity = mClone.map ? 0.55 : 0.18;
                        }
                        c.material = mClone;
                    }
                });
            }
            clone.position.set(0, 0, 0);
            clone.scale.set(1, 1, 1);
            clone.rotation.set(0, rotY, 0);
            clone.updateMatrixWorld(true);
            const box = new THREE.Box3().setFromObject(clone);
            const sz = new THREE.Vector3();
            box.getSize(sz);
            const maxDim = Math.max(0.001, sz.x, sz.y, sz.z);
            const s = targetSize / maxDim;
            clone.scale.set(s, s, s);
            clone.updateMatrixWorld(true);
            const box2 = new THREE.Box3().setFromObject(clone);
            const center = new THREE.Vector3();
            box2.getCenter(center);
            clone.position.set(lx - center.x, ly - box2.min.y, lz - center.z);
            shopPropAnchor.add(clone);
        };
        if (this._gltfTemplateCache && this._gltfTemplateCache.has(propKey)) {
            mount(this._gltfTemplateCache.get(propKey));
        } else if (this._ensurePolyHavenFloorItem) {
            this._ensurePolyHavenFloorItem(propKey).then(mount).catch(() => {});
        }
    };

    attachStoreProp('ph_lantern', -0.74, 1.70, 0.54, 0.25, 0);
    attachStoreProp('ph_lantern', 0.74, 1.70, 0.54, 0.25, 0);
    const wares = storeDisplayWares[storeIdx] || storeDisplayWares[0];
    if (wares[0]) attachStoreProp(wares[0], -0.76, 0.45, 0.58, 0.34, 0.35);
    if (wares[1]) attachStoreProp(wares[1], 0.76, 0.45, 0.58, 0.34, -0.35);
};
    }

    root.Dungeon3DEnvironment = {
        attach: attachEnvironment
    };

    if (root.Dungeon3D) {
        attachEnvironment(root.Dungeon3D);
    }
})(typeof window !== 'undefined' ? window : globalThis);
