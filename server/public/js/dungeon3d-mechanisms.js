/**
 * dungeon3d-mechanisms.js — Zero-Steady-State-Cost Pooled 3D Articulated Mechanisms
 *
 * Keeps all idle doors/traps batched in InstancedMesh (1 draw call) and lazily spawns
 * transient hinge-pivoted door swings, slams, bash splinters, and trap trigger sparks
 * strictly on live engine state deltas.
 *
 * Pure UMD module, 100% IP-clean (IP-CLEAN-01). Zero allocations in steady-state render.
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.Dungeon3DMechanisms = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
    'use strict';

    const OPEN_YAW = -(64 * Math.PI) / 180;
    const DOOR_POOL_CAP = 4;
    const SPLINTER_POOL_CAP = 4;
    const SPLINTERS_PER_BURST = 6;
    const SCAN_RADIUS = 14;

    function getThree() {
        return (root && root.THREE) || (typeof THREE !== 'undefined' ? THREE : null);
    }

    function getState(d3d) {
        if (!d3d) return null;
        if (!d3d._mechState) {
            d3d._mechState = {
                levelKey: '',
                prevFeats: new Map(),
                prevGlyphs: new Map(),
                activeDoors: new Map(),
                doorPool: [],
                activeSplinters: [],
                splinterPool: [],
                sharedDoorGeo: null,
                externalDoorGeo: null,
                sharedSplinterGeo: null,
                sharedSplinterMat: null,
                needsSettle: false,
                ambientTime: 0
            };
        }
        return d3d._mechState;
    }

    function createHingedDoorLeafGeo(T) {
        // 1.42m wide oak door leaf pivoted cleanly on the left jamb hinge edge (local x = -0.68 -> offset +0.68)
        const geo = new T.BoxGeometry(1.42, 2.30, 0.12);
        const vCount = geo.attributes && geo.attributes.position ? geo.attributes.position.count : 0;
        if (vCount > 0 && typeof T.BufferAttribute === 'function') {
            geo.setAttribute('color', new T.BufferAttribute(new Float32Array(vCount * 3).fill(1.0), 3));
        }
        geo.translate(0.68, 1.16, 0.0);
        geo._sharedGeometry = true;
        return geo;
    }

    function setDoorLeafGeometry(d3d, hingedGeo) {
        if (!d3d || !hingedGeo) return;
        const st = getState(d3d);
        if (!st) return;
        st.externalDoorGeo = hingedGeo;
        for (const actor of st.activeDoors.values()) {
            if (actor && actor.leaf) actor.leaf.geometry = hingedGeo;
        }
        for (let i = 0; i < st.doorPool.length; i++) {
            const actor = st.doorPool[i];
            if (actor && actor.leaf) actor.leaf.geometry = hingedGeo;
        }
    }

    function ensureDoorActor(d3d, st) {
        const T = getThree();
        if (!T || !d3d || !d3d.scene) return null;
        if (st.doorPool.length > 0) return st.doorPool.pop();
        if (st.activeDoors.size >= DOOR_POOL_CAP) return null;

        if (!st.sharedDoorGeo) st.sharedDoorGeo = createHingedDoorLeafGeo(T);
        const leafGeo = st.externalDoorGeo || st.sharedDoorGeo;
        const mat = d3d.doorMaterial || new T.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.94, metalness: 0.02, envMapIntensity: 0.22 });
        if (d3d.doorMaterial) {
            if (typeof d3d.doorMaterial.roughness === 'number' && d3d.doorMaterial.roughness < 0.92) d3d.doorMaterial.roughness = 0.94;
            if (typeof d3d.doorMaterial.metalness === 'number' && d3d.doorMaterial.metalness > 0.03) d3d.doorMaterial.metalness = 0.02;
            if (typeof d3d.doorMaterial.envMapIntensity === 'number' && d3d.doorMaterial.envMapIntensity > 0.24) d3d.doorMaterial.envMapIntensity = 0.22;
        } else {
            mat._mechOwned = true;
        }

        const pivot = new T.Group();
        pivot.name = 'ArticulatedDoorPivot';
        pivot.visible = false;
        const leaf = new T.Mesh(leafGeo, mat);
        pivot.add(leaf);

        const rootGrp = new T.Group();
        rootGrp.name = 'ArticulatedDoorRoot';
        rootGrp.visible = false;
        // Hinge offset aligns with doorClosedGeo left jamb (-0.68 in door local space)
        pivot.position.set(-0.68, 0, 0);
        rootGrp.add(pivot);
        d3d.scene.add(rootGrp);

        return {
            root: rootGrp,
            pivot,
            leaf,
            tileKey: '',
            x: 0,
            y: 0,
            elapsed: 0,
            duration: 0.32,
            startAngle: 0,
            endAngle: OPEN_YAW
        };
    }

    function ensureSplinterActor(d3d, st) {
        const T = getThree();
        if (!T || !d3d || !d3d.scene) return null;
        if (st.splinterPool.length > 0) return st.splinterPool.pop();
        if (st.activeSplinters.length >= SPLINTER_POOL_CAP) return null;

        if (!st.sharedSplinterGeo) {
            st.sharedSplinterGeo = new T.BoxGeometry(0.46, 0.07, 0.09);
            st.sharedSplinterGeo._sharedGeometry = true;
        }
        if (!st.sharedSplinterMat) {
            st.sharedSplinterMat = new T.MeshStandardMaterial({
                color: 0x7c532c,
                roughness: 0.85,
                metalness: 0.06
            });
            st.sharedSplinterMat._sharedMaterial = true;
        }

        const group = new T.Group();
        group.name = 'ArticulatedDoorSplinters';
        group.visible = false;
        const shards = [];
        for (let i = 0; i < SPLINTERS_PER_BURST; i++) {
            const m = new T.Mesh(st.sharedSplinterGeo, st.sharedSplinterMat);
            group.add(m);
            shards.push({
                mesh: m,
                vx: 0, vy: 0, vz: 0,
                rx: 0, ry: 0, rz: 0
            });
        }
        d3d.scene.add(group);
        return { group, shards, elapsed: 0, duration: 0.45 };
    }

    function spawnDoorSwing(d3d, st, map, x, y, w, h, isOpening) {
        const key = `${x},${y}`;
        let actor = st.activeDoors.get(key);
        if (!actor) {
            actor = ensureDoorActor(d3d, st);
            if (!actor) return;
            st.activeDoors.set(key, actor);
        }
        const cs = d3d.cellSize || 2.0;
        const yaw = typeof d3d.determineDoorOrientation === 'function'
            ? d3d.determineDoorOrientation(map, x, y, w, h)
            : 0;
        const px = d3d.playerGridX !== undefined ? d3d.playerGridX : x;
        const py = d3d.playerGridY !== undefined ? d3d.playerGridY : y;
        const playerLocalZ = (px - x) * Math.sin(yaw) + (py - y) * Math.cos(yaw);
        const swingYaw = playerLocalZ >= 0 ? Math.abs(OPEN_YAW) : -Math.abs(OPEN_YAW);
        actor.tileKey = key;
        actor.x = x;
        actor.y = y;
        actor.elapsed = 0;
        actor.duration = isOpening ? 0.32 : 0.26;
        actor.startAngle = isOpening ? 0 : swingYaw;
        actor.endAngle = isOpening ? swingYaw : 0;

        actor.root.position.set(x * cs, 0, y * cs);
        actor.root.rotation.set(0, yaw, 0);
        actor.pivot.visible = true;
        actor.pivot.rotation.set(0, actor.startAngle, 0);
        actor.root.visible = true;

        if (d3d.renderGovernor && typeof d3d.renderGovernor.wake === 'function') {
            d3d.renderGovernor.wake(480);
        }
    }

    function spawnDoorShatter(d3d, st, x, y) {
        const cs = d3d.cellSize || 2.0;
        const wx = x * cs;
        const wz = y * cs;
        const actor = ensureSplinterActor(d3d, st);
        if (actor) {
            actor.elapsed = 0;
            actor.group.position.set(wx, 0.95, wz);
            actor.group.visible = true;
            for (let i = 0; i < actor.shards.length; i++) {
                const s = actor.shards[i];
                const ang = (i / actor.shards.length) * Math.PI * 2 + 0.35;
                const spd = 2.4 + (i % 3) * 0.9;
                s.mesh.position.set(Math.cos(ang) * 0.14, ((i % 3) - 1) * 0.28, Math.sin(ang) * 0.14);
                s.mesh.rotation.set(i * 0.6, ang, i * 0.4);
                s.vx = Math.cos(ang) * spd;
                s.vy = 1.6 + (i % 2) * 1.1;
                s.vz = Math.sin(ang) * spd;
                s.rx = (i % 2 === 0 ? 1 : -1) * 7.5;
                s.ry = 5.5;
                s.rz = (i % 2 === 0 ? -1 : 1) * 6.5;
            }
            st.activeSplinters.push(actor);
        }
        if (typeof d3d.spawnHitSparks === 'function' && getThree()) {
            const T = getThree();
            d3d.spawnHitSparks(new T.Vector3(wx, 1.0, wz), '#c48b4d', 18, { secondaryColor: '#fde68a', speedScale: 1.15 });
        }
        if (d3d.renderGovernor && typeof d3d.renderGovernor.wake === 'function') {
            d3d.renderGovernor.wake(520);
        }
    }

    function reset(d3d) {
        const st = d3d && d3d._mechState;
        if (!st) return;
        st.prevFeats.clear();
        st.prevGlyphs.clear();
        for (const actor of st.activeDoors.values()) {
            actor.root.visible = false;
            actor.pivot.visible = false;
            st.doorPool.push(actor);
        }
        st.activeDoors.clear();
        for (let i = 0; i < st.activeSplinters.length; i++) {
            const sp = st.activeSplinters[i];
            sp.group.visible = false;
            st.splinterPool.push(sp);
        }
        st.activeSplinters.length = 0;
        st.needsSettle = false;
        st.lastSyncSig = '';
    }

    function syncTransitions(d3d, map, w, h, frame, outdoors) {
        if (!d3d || !map || !map.rows) return;
        const st = getState(d3d);
        if (!st) return;

        const depth = Number((frame && frame.player && frame.player.depth) || map.depth || 0);
        const levelKey = `${String(d3d.realm || 'angband')}|${depth}|${w}x${h}`;
        if (outdoors || st.levelKey !== levelKey) {
            reset(d3d);
            st.levelKey = levelKey;
            if (outdoors) return;
        }

        const px = Number(frame && frame.player && frame.player.x || 0);
        const py = Number(frame && frame.player && frame.player.y || 0);
        const x0 = Math.max(0, px - SCAN_RADIUS), x1 = Math.min(w - 1, px + SCAN_RADIUS);
        const y0 = Math.max(0, py - SCAN_RADIUS), y1 = Math.min(h - 1, py + SCAN_RADIUS);
        let hasHexRows = true;
        let rowSum = `${levelKey}|${px},${py}`;
        for (let ry = y0; ry <= y1; ry++) {
            const r = map.rows[ry];
            if (!r || typeof r.f !== 'string') {
                hasHexRows = false;
                break;
            }
            const gs = typeof r.g === 'string' ? r.g.slice(x0, x1 + 1) : '';
            rowSum += `|${r.f.slice(x0 * 2, (x1 + 1) * 2)}:${gs}`;
        }
        if (hasHexRows && st.lastSyncSig === rowSum) return;
        st.lastSyncSig = hasHexRows ? rowSum : '';
        const hadPrev = st.prevFeats.size > 0;
        const realm = String(d3d.realm || '').toLowerCase();
        const cs = d3d.cellSize || 2.0;

        for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
                const flag = typeof d3d.getFlagAt === 'function' ? d3d.getFlagAt(map, x, y) : 0;
                const known = (flag & 0x1) !== 0 || (flag & 0x2) !== 0;
                if (!known) continue;

                const feat = typeof d3d.getFeatAt === 'function' ? d3d.getFeatAt(map, x, y) : 0;
                const glyph = typeof d3d.getGlyphAt === 'function' ? d3d.getGlyphAt(map, x, y) : ' ';
                const key = `${x},${y}`;

                if (hadPrev && st.prevFeats.has(key)) {
                    const prevF = st.prevFeats.get(key);
                    const prevG = st.prevGlyphs.get(key) || ' ';
                    if (prevF === 2 && feat === 3) {
                        spawnDoorSwing(d3d, st, map, x, y, w, h, true);
                    } else if (prevF === 3 && feat === 2) {
                        spawnDoorSwing(d3d, st, map, x, y, w, h, false);
                    } else if ((prevF === 2 || prevF === 3) && feat === 4 && glyph !== '^' && glyph !== ';' && !(realm === 'brogue' && glyph !== "'" && glyph !== '+')) {
                        const existing = st.activeDoors.get(key);
                        if (existing) {
                            existing.root.visible = false;
                            existing.pivot.visible = false;
                            st.doorPool.push(existing);
                            st.activeDoors.delete(key);
                        }
                        spawnDoorShatter(d3d, st, x, y);
                    } else if (prevG !== '^' && glyph === '^' && Math.abs(x - px) <= 2 && Math.abs(y - py) <= 2) {
                        if (typeof d3d.spawnHitSparks === 'function' && getThree()) {
                            const T = getThree();
                            d3d.spawnHitSparks(new T.Vector3(x * cs, 0.14, y * cs), '#fbbf24', 14, { shockRing: true, secondaryColor: '#ef4444' });
                        }
                    }
                }
                st.prevFeats.set(key, feat);
                st.prevGlyphs.set(key, glyph);
            }
        }
    }

    function isDoorAnimating(d3d, x, y) {
        const st = d3d && d3d._mechState;
        if (!st || st.activeDoors.size === 0) return false;
        return st.activeDoors.has(`${x},${y}`);
    }

    function triggerMessageMechanism(d3d, msgText) {
        const T = getThree();
        if (!d3d || !msgText || !T) return false;
        const lower = String(msgText).toLowerCase();
        const cs = d3d.cellSize || 2.0;
        const px = (d3d.playerGridX !== undefined ? d3d.playerGridX : 0) * cs;
        const pz = (d3d.playerGridY !== undefined ? d3d.playerGridY : 0) * cs;
        const yaw = typeof d3d.targetYaw === 'number' ? d3d.targetYaw : 0;
        const fx = px - Math.sin(yaw) * 1.1;
        const fz = pz - Math.cos(yaw) * 1.1;

        if (/\b(you open the .*chest|you unlock|you pick the lock|chest springs open|you find .* inside)\b/i.test(lower)) {
            const pos = new T.Vector3(fx, 0.55, fz);
            if (typeof d3d.spawnHitSparks === 'function') {
                d3d.spawnHitSparks(pos, '#fbbf24', 18, { shockRing: true, secondaryColor: '#fef08a', gravity: -2.2 });
            }
            if (typeof d3d._triggerVfxFlash === 'function') {
                d3d._triggerVfxFlash(pos, 0xfbbf24, 3.0, 6.5, 0.32);
            }
            if (d3d.renderGovernor && typeof d3d.renderGovernor.wake === 'function') d3d.renderGovernor.wake(420);
            return true;
        }
        if (/\b(you disarm|you trigger|you fall into|dart hits|bear trap|trapdoor opens|spikes shoot)\b/i.test(lower)) {
            const isDisarm = lower.includes('disarm');
            const pos = new T.Vector3(fx, 0.25, fz);
            if (typeof d3d.spawnHitSparks === 'function') {
                d3d.spawnHitSparks(pos, isDisarm ? '#38bdf8' : '#ef4444', 16, { shockRing: true, secondaryColor: '#fbbf24' });
            }
            if (!isDisarm && typeof d3d.addTrauma === 'function') {
                d3d.addTrauma(0.18);
            }
            if (d3d.renderGovernor && typeof d3d.renderGovernor.wake === 'function') d3d.renderGovernor.wake(420);
            return true;
        }
        return false;
    }

    function tick(d3d, delta) {
        const st = d3d && d3d._mechState;
        if (!st) return;
        const dt = Math.min(0.05, Math.max(0.001, Number(delta) || 0.016));
        st.ambientTime = (st.ambientTime || 0) + dt;

        if (d3d.forgeMesh && d3d.forgeMesh.count > 0 && d3d.forgeMaterial) {
            d3d.forgeMaterial.emissiveIntensity = 0.38 + Math.sin(st.ambientTime * 3.1) * 0.22;
        }
        if (d3d.trapRuneMesh && d3d.trapRuneMesh.count > 0 && d3d.trapRuneMaterial) {
            d3d.trapRuneMaterial.emissiveIntensity = 0.68 + Math.sin(st.ambientTime * 2.6) * 0.26;
        }

        if (st.activeDoors.size > 0) {
            for (const [key, actor] of st.activeDoors.entries()) {
                actor.elapsed += dt;
                const rawT = Math.min(1.0, actor.elapsed / actor.duration);
                // Smooth cubic ease-out with tiny mechanical latch settle at end
                const eased = 1.0 - Math.pow(1.0 - rawT, 3);
                actor.pivot.rotation.y = actor.startAngle + (actor.endAngle - actor.startAngle) * eased;
                if (rawT >= 1.0) {
                    actor.root.visible = false;
                    actor.pivot.visible = false;
                    st.doorPool.push(actor);
                    st.activeDoors.delete(key);
                    st.needsSettle = true;
                }
            }
        }

        if (st.activeSplinters.length > 0) {
            for (let i = st.activeSplinters.length - 1; i >= 0; i--) {
                const sp = st.activeSplinters[i];
                sp.elapsed += dt;
                const t = Math.min(1.0, sp.elapsed / sp.duration);
                for (let j = 0; j < sp.shards.length; j++) {
                    const sh = sp.shards[j];
                    sh.vy -= 9.8 * dt;
                    sh.mesh.position.x += sh.vx * dt;
                    sh.mesh.position.y = Math.max(-0.88, sh.mesh.position.y + sh.vy * dt);
                    sh.mesh.position.z += sh.vz * dt;
                    sh.mesh.rotation.x += sh.rx * dt;
                    sh.mesh.rotation.y += sh.ry * dt;
                    sh.mesh.rotation.z += sh.rz * dt;
                    const sc = Math.max(0.05, 1.0 - t * 0.85);
                    sh.mesh.scale.setScalar(sc);
                }
                if (t >= 1.0) {
                    sp.group.visible = false;
                    st.splinterPool.push(sp);
                    st.activeSplinters.splice(i, 1);
                }
            }
        }

        if (st.needsSettle && d3d.lastFrame && typeof d3d.updateDungeon === 'function') {
            st.needsSettle = false;
            d3d._lastTerrainSig = '';
            d3d.updateDungeon(d3d.lastFrame);
        }
    }

    function dispose(d3d) {
        const st = d3d && d3d._mechState;
        if (!st) return;
        for (const actor of st.activeDoors.values()) {
            if (d3d.scene) d3d.scene.remove(actor.root);
            if (actor.leaf && actor.leaf.material && actor.leaf.material._mechOwned && typeof actor.leaf.material.dispose === 'function') {
                actor.leaf.material.dispose();
            }
        }
        for (const actor of st.doorPool) {
            if (d3d.scene) d3d.scene.remove(actor.root);
            if (actor.leaf && actor.leaf.material && actor.leaf.material._mechOwned && typeof actor.leaf.material.dispose === 'function') {
                actor.leaf.material.dispose();
            }
        }
        for (const sp of st.activeSplinters) {
            if (d3d.scene) d3d.scene.remove(sp.group);
        }
        for (const sp of st.splinterPool) {
            if (d3d.scene) d3d.scene.remove(sp.group);
        }
        if (st.sharedDoorGeo && typeof st.sharedDoorGeo.dispose === 'function') st.sharedDoorGeo.dispose();
        if (st.sharedSplinterGeo && typeof st.sharedSplinterGeo.dispose === 'function') st.sharedSplinterGeo.dispose();
        if (st.sharedSplinterMat && typeof st.sharedSplinterMat.dispose === 'function') st.sharedSplinterMat.dispose();
        d3d._mechState = null;
    }

    return {
        syncTransitions,
        isDoorAnimating,
        setDoorLeafGeometry,
        triggerMessageMechanism,
        tick,
        reset,
        dispose
    };
});
