/**
 * dungeon3d-chunks.js — Wave 6D 16x16 Spatial Chunk Culling, Exposed-Face Culling & Split Shadows
 * Pure UMD sibling module gated by YASD_FLAGS.CHUNKED_WORLD_CULLING.
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.Dungeon3DChunks = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
    'use strict';

    const CHUNK_SIZE = 16;

    function isEnabled() {
        const flags = root && root.YASD_FLAGS;
        return !flags || flags.CHUNKED_WORLD_CULLING !== false;
    }

    function computeChunkGrid(w, h) {
        const cols = Math.max(1, Math.ceil((w || 1) / CHUNK_SIZE));
        const rows = Math.max(1, Math.ceil((h || 1) / CHUNK_SIZE));
        return { cols, rows, size: CHUNK_SIZE };
    }

    function getVisibleChunkMask(d3d, w, h, camX, camZ, radiusTiles) {
        const grid = computeChunkGrid(w, h);
        const mask = new Uint8Array(grid.cols * grid.rows);
        if (!isEnabled() || !d3d || !d3d.camera || typeof THREE === 'undefined') {
            mask.fill(1);
            return { grid, mask };
        }
        const cs = d3d.cellSize || 2.0;
        const maxDistSq = Math.pow((radiusTiles || 28) * cs + CHUNK_SIZE * cs, 2);
        const frustum = d3d._chunkFrustum || (d3d._chunkFrustum = new THREE.Frustum());
        const projScreen = d3d._chunkProjScreen || (d3d._chunkProjScreen = new THREE.Matrix4());
        const box = d3d._chunkBox || (d3d._chunkBox = new THREE.Box3());

        let hasFrustum = false;
        try {
            if (d3d.camera.projectionMatrix && d3d.camera.matrixWorldInverse) {
                d3d.camera.updateMatrixWorld();
                projScreen.multiplyMatrices(d3d.camera.projectionMatrix, d3d.camera.matrixWorldInverse);
                frustum.setFromProjectionMatrix(projScreen);
                hasFrustum = true;
            }
        } catch (_) {}

        for (let cy = 0; cy < grid.rows; cy++) {
            for (let cx = 0; cx < grid.cols; cx++) {
                const minWx = cx * CHUNK_SIZE * cs - cs;
                const minWz = cy * CHUNK_SIZE * cs - cs;
                const maxWx = Math.min(w, (cx + 1) * CHUNK_SIZE) * cs + cs;
                const maxWz = Math.min(h, (cy + 1) * CHUNK_SIZE) * cs + cs;
                const midX = (minWx + maxWx) * 0.5;
                const midZ = (minWz + maxWz) * 0.5;
                const dx = midX - camX;
                const dz = midZ - camZ;
                if (dx * dx + dz * dz > maxDistSq) continue;
                if (hasFrustum) {
                    box.min.set(minWx, -2.5, minWz);
                    box.max.set(maxWx, (d3d.wallHeight || 3.2) + 4.5, maxWz);
                    // Always keep player's local 1-chunk neighborhood visible for reflections/shadows
                    const nearPlayer = (dx * dx + dz * dz) <= Math.pow(CHUNK_SIZE * cs * 1.4, 2);
                    if (!nearPlayer && !frustum.intersectsBox(box)) continue;
                }
                mask[cy * grid.cols + cx] = 1;
            }
        }
        return { grid, mask };
    }

    function updateMeshWorldBounds(d3d, minX, maxX, minY, maxY, meshes) {
        if (!d3d || typeof THREE === 'undefined' || !Array.isArray(meshes)) return;
        const cs = d3d.cellSize || 2.0;
        const wallH = (d3d.wallHeight || 3.2) + 5.0;
        const minWx = (minX - 1) * cs;
        const maxWx = (maxX + 1) * cs;
        const minWz = (minY - 1) * cs;
        const maxWz = (maxY + 1) * cs;
        for (let i = 0; i < meshes.length; i++) {
            const m = meshes[i];
            if (!m) continue;
            // Never overwrite m.geometry.boundingBox/Sphere (shared unit primitives) or cull dynamic InstancedMesh by stale r=-1 sphere
            if (!m.boundingBox) m.boundingBox = new THREE.Box3();
            m.boundingBox.min.set(minWx - (m.position ? m.position.x : 0), -4.0, minWz - (m.position ? m.position.z : 0));
            m.boundingBox.max.set(maxWx - (m.position ? m.position.x : 0), wallH, maxWz - (m.position ? m.position.z : 0));
            if (!m.boundingSphere) m.boundingSphere = new THREE.Sphere();
            m.boundingBox.getBoundingSphere(m.boundingSphere);
            m.frustumCulled = false;
        }
        if (d3d._outdoorActive && d3d._outdoorHasWater) {
            if (d3d.waterMesh) d3d.waterMesh.visible = false;
            if (d3d.deepWaterMesh) d3d.deepWaterMesh.visible = false;
            if (d3d.swampMesh) d3d.swampMesh.visible = false;
        } else {
            for (const wm of [d3d.waterMesh, d3d.deepWaterMesh, d3d.swampMesh]) {
                if (wm) wm.visible = (wm.count || 0) > 0;
            }
        }
    }

    function keepVeinDetail() {
        return true;
    }

    function applySplitShadows(d3d, canSunShadow) {
        if (!d3d) return;
        const gpuTier = d3d.renderBudget && String(d3d.renderBudget.gpuTier || '').toLowerCase();
        const tier = d3d.renderBudget && String(d3d.renderBudget.tier || '').toLowerCase();
        if (d3d.sunLight && d3d.sunLight.shadow && d3d.sunLight.shadow.normalBias !== undefined) {
            d3d.sunLight.shadow.normalBias = 0.035;
        }
        if (d3d.camera && tier !== 'phone') {
            const targetFar = Math.max(220, (d3d.renderBudget && d3d.renderBudget.farDistance) || 220);
            if (d3d.camera.far < targetFar) {
                d3d.camera.far = targetFar;
                if (typeof d3d.camera.updateProjectionMatrix === 'function') d3d.camera.updateProjectionMatrix();
            }
        }
        const indoorSpotShadow = Boolean(!canSunShadow && d3d._enableDynamicShadows && d3d.torchSpotLight && d3d.torchSpotLight.castShadow && gpuTier !== 'mobile-saver');
        const wallCast = Boolean((canSunShadow || indoorSpotShadow) && (!isEnabled() || gpuTier !== 'mobile-saver'));
        const highTreeCast = Boolean(canSunShadow && gpuTier === 'ultra');
        if (d3d.wallMesh) { d3d.wallMesh.castShadow = wallCast; d3d.wallMesh.receiveShadow = true; }
        if (d3d.permWallMesh) { d3d.permWallMesh.castShadow = wallCast; d3d.permWallMesh.receiveShadow = true; }
        for (const m of [d3d.doorMesh, d3d.doorFrameMesh, d3d.altarMesh, d3d.fountainMesh, d3d.forgeMesh]) {
            if (m) { m.castShadow = wallCast; m.receiveShadow = true; }
        }
        if (d3d.treeTrunkMesh) d3d.treeTrunkMesh.castShadow = highTreeCast;
        if (d3d.treeLeavesMesh) d3d.treeLeavesMesh.castShadow = highTreeCast;
        if (d3d.upperWallMesh) d3d.upperWallMesh.castShadow = false;
        if (d3d.upperPermWallMesh) d3d.upperPermWallMesh.castShadow = false;
        if (d3d.floorMesh) d3d.floorMesh.castShadow = false;
        if (d3d.ceilingMesh) d3d.ceilingMesh.castShadow = false;
        for (const vm of [d3d.magmaMesh, d3d.quartzMesh, d3d.goldVeinMesh, d3d.gemVeinMesh]) {
            if (vm) vm.castShadow = false;
        }
    }

    return {
        CHUNK_SIZE,
        isEnabled,
        computeChunkGrid,
        getVisibleChunkMask,
        updateMeshWorldBounds,
        keepVeinDetail,
        applySplitShadows
    };
});
