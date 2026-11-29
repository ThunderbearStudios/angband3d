/**
 * dungeon3d-decals.js — Wave 6D Vaulted Pillars, Pooled Floor Decals,
 * Brogue Volumetric Hazard Plumes & Viewmodel Enchantment Rim
 * Pure UMD sibling module gated by YASD_FLAGS.DUNGEON_DECALS_V1.
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.Dungeon3DDecals = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
    'use strict';

    const MAX_PILLARS = 96;
    const MAX_DECALS = 96;
    const MAX_HAZARDS = 128;

    function isEnabled() {
        const flags = root && root.YASD_FLAGS;
        return !flags || flags.DUNGEON_DECALS_V1 !== false;
    }

    function ensureSystems(d3d) {
        const T = (root && root.THREE) || (typeof THREE !== 'undefined' ? THREE : null);
        if (!d3d || !d3d.scene || !T || !isEnabled()) return null;
        if (d3d._w6dSystems) return d3d._w6dSystems;

        // 1. Architectural vaulted stone pillars
        const pillarGeo = new T.CylinderGeometry(0.18, 0.24, Math.max(2.8, d3d.wallHeight || 3.2), 10);
        const pillarMat = new T.MeshStandardMaterial({
            map: d3d.wallTex || null,
            normalMap: d3d.wallNormal || null,
            roughness: 0.78,
            metalness: 0.08,
            vertexColors: false,
            color: 0x6b7280
        });
        const pillarMesh = new THREE.InstancedMesh(pillarGeo, pillarMat, MAX_PILLARS);
        pillarMesh.name = 'DungeonVaultPillars';
        pillarMesh.count = 0;
        pillarMesh.frustumCulled = false;
        pillarMesh.castShadow = true;
        pillarMesh.receiveShadow = true;
        pillarMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        d3d.scene.add(pillarMesh);

        // 2. Pooled floor decals (scorch / blood / rune)
        const decalGeo = new T.PlaneGeometry(1.18, 1.18);
        decalGeo.rotateX(-Math.PI / 2);
        const decalCanvas = (typeof document !== 'undefined') ? document.createElement('canvas') : null;
        let decalTex = null;
        if (decalCanvas && typeof decalCanvas.getContext === 'function') {
            decalCanvas.width = 64;
            decalCanvas.height = 64;
            const ctx = decalCanvas.getContext('2d');
            if (ctx) {
                const g = ctx.createRadialGradient(32, 32, 3, 32, 32, 30);
                g.addColorStop(0, 'rgba(255,255,255,0.92)');
                g.addColorStop(0.52, 'rgba(255,255,255,0.45)');
                g.addColorStop(1, 'rgba(255,255,255,0.0)');
                ctx.fillStyle = g;
                ctx.fillRect(0, 0, 64, 64);
                decalTex = new T.CanvasTexture(decalCanvas);
            }
        }
        const decalMat = new T.MeshBasicMaterial({
            map: decalTex,
            transparent: true,
            opacity: 0.56,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            vertexColors: false,
            color: 0xffffff
        });
        const decalMesh = new T.InstancedMesh(decalGeo, decalMat, MAX_DECALS);
        decalMesh.name = 'DungeonFloorDecals';
        decalMesh.count = 0;
        decalMesh.frustumCulled = false;
        decalMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_DECALS * 3).fill(1), 3);
        decalMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        d3d.scene.add(decalMesh);

        // 3. Brogue / dungeon 3D volumetric hazard clouds (caustic_gas, wildfire, steam, miasma)
        const hazGeo = new T.IcosahedronGeometry(0.68, 1);
        const hazMat = new T.MeshBasicMaterial({
            transparent: true,
            opacity: 0.34,
            depthWrite: false,
            blending: T.AdditiveBlending,
            color: 0xffffff
        });
        const hazMesh = new T.InstancedMesh(hazGeo, hazMat, MAX_HAZARDS);
        hazMesh.name = 'DungeonHazardClouds';
        hazMesh.count = 0;
        hazMesh.frustumCulled = false;
        hazMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_HAZARDS * 3).fill(1), 3);
        hazMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        d3d.scene.add(hazMesh);

        d3d._w6dSystems = {
            pillarGeo, pillarMat, pillarMesh,
            decalGeo, decalMat, decalTex, decalMesh,
            hazGeo, hazMat, hazMesh,
            combatDecals: []
        };
        return d3d._w6dSystems;
    }

    function recordCombatDecal(d3d, x, y, kind) {
        const sys = ensureSystems(d3d);
        if (!sys) return;
        sys.combatDecals.push({ x, y, kind: kind || 'blood' });
        if (sys.combatDecals.length > 48) sys.combatDecals.shift();
    }

    function syncFromMapAndFrame(d3d, map, w, h, frame, outdoors) {
        const sys = ensureSystems(d3d);
        if (!sys || !d3d.dummy) return;
        const T = (root && root.THREE) || (typeof THREE !== 'undefined' ? THREE : null);
        if (!T) return;

        if (!map || outdoors) {
            sys.pillarMesh.count = 0;
            sys.decalMesh.count = 0;
            sys.hazMesh.count = 0;
            return;
        }

        const cs = d3d.cellSize || 2.0;
        const halfC = cs * 0.42;
        const px = Number(frame && frame.player && frame.player.x || 0);
        const py = Number(frame && frame.player && frame.player.y || 0);
        const depth = Number(map.depth || (frame && frame.player && frame.player.depth) || 1);

        let pCount = 0;
        let dCount = 0;
        const tmpCol = new T.Color();
        const pillarH = Math.max(2.8, d3d.wallHeight || 3.2);

        const y0 = Math.max(2, py - 18), y1 = Math.min(h - 3, py + 18);
        const x0 = Math.max(2, px - 18), x1 = Math.min(w - 3, px + 18);

        for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
                const feat = typeof d3d.getFeatAt === 'function' ? d3d.getFeatAt(map, x, y) : 0;
                const flag = typeof d3d.getFlagAt === 'function' ? d3d.getFlagAt(map, x, y) : 0;
                const known = (flag & 0x1) !== 0 || (flag & 0x2) !== 0;
                if (!known) continue;

                // Vaulted room pillars at wide open room checker intersections
                if (pCount < MAX_PILLARS && feat === 1 && ((x % 6 === 0) && (y % 6 === 0))) {
                    const isRoom = ((flag >> 2) & 0x3) === 2;
                    if (isRoom) {
                        const wallAdj = (d3d.getFeatAt(map, x + 1, y) === 1 && d3d.getFeatAt(map, x - 1, y) === 1 &&
                                         d3d.getFeatAt(map, x, y + 1) === 1 && d3d.getFeatAt(map, x, y - 1) === 1);
                        if (wallAdj && (Math.abs(x - px) + Math.abs(y - py) > 1)) {
                            d3d.dummy.position.set(x * cs + halfC, pillarH * 0.5, y * cs + halfC);
                            d3d.dummy.rotation.set(0, 0, 0);
                            d3d.dummy.scale.set(1, 1, 1);
                            d3d.dummy.updateMatrix();
                            sys.pillarMesh.setMatrixAt(pCount++, d3d.dummy.matrix);
                        }
                    }
                }

                // Altar / Trap / Chasm floor decals
                if (dCount < MAX_DECALS && (feat === 4 || feat === 43 || feat === 44 || feat === 48 || feat === 49)) {
                    d3d.dummy.position.set(x * cs, 0.014, y * cs);
                    d3d.dummy.rotation.set(0, ((x * 13 + y * 29 + depth) % 4) * 1.57, 0);
                    d3d.dummy.scale.set(1.15, 1, 1.15);
                    d3d.dummy.updateMatrix();
                    sys.decalMesh.setMatrixAt(dCount, d3d.dummy.matrix);
                    tmpCol.setHex((feat === 4 || feat === 43 || feat === 44) ? 0x38bdf8 : 0xef4444);
                    sys.decalMesh.setColorAt(dCount++, tmpCol);
                }
            }
        }

        // Recorded combat decals (blood / scorch)
        for (let i = 0; i < sys.combatDecals.length && dCount < MAX_DECALS; i++) {
            const dc = sys.combatDecals[i];
            d3d.dummy.position.set(dc.x * cs, 0.016, dc.y * cs);
            d3d.dummy.rotation.set(0, (i * 1.1) % 6.28, 0);
            d3d.dummy.scale.set(0.95, 1, 0.95);
            d3d.dummy.updateMatrix();
            sys.decalMesh.setMatrixAt(dCount, d3d.dummy.matrix);
            tmpCol.setHex(dc.kind === 'scorch' ? 0x1e293b : 0x991b1b);
            sys.decalMesh.setColorAt(dCount++, tmpCol);
        }

        sys.pillarMesh.count = pCount;
        sys.pillarMesh.instanceMatrix.needsUpdate = true;
        sys.decalMesh.count = dCount;
        sys.decalMesh.instanceMatrix.needsUpdate = true;
        if (sys.decalMesh.instanceColor) sys.decalMesh.instanceColor.needsUpdate = true;

        // Brogue / Dungeon volumetric hazards
        let hCount = 0;
        const hazards = Array.isArray(frame && frame.hazards) ? frame.hazards : [];
        for (let i = 0; i < hazards.length && hCount < MAX_HAZARDS; i++) {
            const hz = hazards[i];
            if (!hz) continue;
            const kind = String(hz.kind || hz.type || '').toLowerCase();
            d3d.dummy.position.set(hz.x * cs, 0.72, hz.y * cs);
            d3d.dummy.rotation.set(0, (i * 0.7) % 6.28, 0);
            d3d.dummy.scale.set(1.05, 0.9, 1.05);
            d3d.dummy.updateMatrix();
            sys.hazMesh.setMatrixAt(hCount, d3d.dummy.matrix);
            if (kind.includes('fire') || kind.includes('flame')) tmpCol.setHex(0xf97316);
            else if (kind.includes('steam')) tmpCol.setHex(0xcbd5e1);
            else if (kind.includes('miasma') || kind.includes('conf')) tmpCol.setHex(0xa855f7);
            else tmpCol.setHex(0x84cc16); // caustic_gas
            sys.hazMesh.setColorAt(hCount++, tmpCol);
        }
        sys.hazMesh.count = hCount;
        sys.hazMesh.visible = hCount > 0;
        sys.hazMesh.instanceMatrix.needsUpdate = true;
        if (sys.hazMesh.instanceColor) sys.hazMesh.instanceColor.needsUpdate = true;
    }

    function dispose(d3d) {
        if (!d3d || !d3d._w6dSystems) return;
        const s = d3d._w6dSystems;
        for (const k of ['pillarMesh', 'decalMesh', 'hazMesh']) {
            if (s[k] && d3d.scene) d3d.scene.remove(s[k]);
            if (s[k] && typeof s[k].dispose === 'function') try { s[k].dispose(); } catch (_) {}
        }
        for (const k of ['pillarGeo', 'pillarMat', 'decalGeo', 'decalMat', 'decalTex', 'hazGeo', 'hazMat']) {
            if (s[k] && typeof s[k].dispose === 'function') try { s[k].dispose(); } catch (_) {}
        }
        d3d._w6dSystems = null;
    }

    return {
        isEnabled,
        ensureSystems,
        recordCombatDecal,
        syncFromMapAndFrame,
        dispose
    };
});
