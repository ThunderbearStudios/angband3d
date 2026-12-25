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

        // 1. Sculpted Gothic Vaulted Stone Pillars (LatheGeometry — L35.1 clean)
        const pillarH = Math.max(2.8, d3d.wallHeight || 3.2);
        const halfH = pillarH * 0.5;
        const lathePts = (typeof T.Vector2 === 'function') ? [
            new T.Vector2(0.0,    -halfH),
            new T.Vector2(0.34,   -halfH),
            new T.Vector2(0.34,   -halfH + 0.14),
            new T.Vector2(0.28,   -halfH + 0.24),
            new T.Vector2(0.22,   -halfH + 0.34),
            new T.Vector2(0.245,  -halfH + 0.40),
            new T.Vector2(0.20,   -halfH + 0.46),
            new T.Vector2(0.185,   0.0),
            new T.Vector2(0.165,   halfH - 0.44),
            new T.Vector2(0.22,    halfH - 0.38),
            new T.Vector2(0.18,    halfH - 0.32),
            new T.Vector2(0.28,    halfH - 0.18),
            new T.Vector2(0.36,    halfH - 0.08),
            new T.Vector2(0.36,    halfH),
            new T.Vector2(0.0,     halfH)
        ] : [];
        const pillarGeo = d3d._activeKitPillarGeo || (
            (typeof T.LatheGeometry === 'function' && lathePts.length > 0)
                ? new T.LatheGeometry(lathePts, 12)
                : new T.BoxGeometry(0.42, pillarH, 0.42)
        );
        if (!d3d._activeKitPillarGeo && typeof pillarGeo.computeVertexNormals === 'function') pillarGeo.computeVertexNormals();
        const pillarMat = new T.MeshStandardMaterial({
            map: d3d.wallTex || null,
            normalMap: d3d.wallNormal || null,
            roughness: 0.76,
            metalness: 0.08,
            vertexColors: true,
            color: 0xd8dce4
        });
        if (root && root.Dungeon3DLights && typeof root.Dungeon3DLights.applyDynamicLightsHook === 'function') {
            root.Dungeon3DLights.applyDynamicLightsHook(d3d, pillarMat);
        }
        const pillarMesh = new T.InstancedMesh(pillarGeo, pillarMat, MAX_PILLARS);
        pillarMesh.name = 'DungeonVaultPillars';
        pillarMesh.count = 0;
        pillarMesh.frustumCulled = false;
        pillarMesh.castShadow = true;
        pillarMesh.receiveShadow = true;
        pillarMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        d3d.scene.add(pillarMesh);

        // 2. Pooled floor decals (128x128 organic splatter + scorch/rune halo)
        const decalGeo = new T.PlaneGeometry(1.18, 1.18);
        decalGeo.rotateX(-Math.PI / 2);
        const decalCanvas = (typeof document !== 'undefined') ? document.createElement('canvas') : null;
        let decalTex = null;
        if (decalCanvas && typeof decalCanvas.getContext === 'function') {
            decalCanvas.width = 128;
            decalCanvas.height = 128;
            const ctx = decalCanvas.getContext('2d');
            if (ctx) {
                const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 58);
                g.addColorStop(0, 'rgba(255,255,255,0.92)');
                g.addColorStop(0.42, 'rgba(255,255,255,0.52)');
                g.addColorStop(0.75, 'rgba(255,255,255,0.16)');
                g.addColorStop(1, 'rgba(255,255,255,0.0)');
                ctx.fillStyle = g;
                ctx.fillRect(0, 0, 128, 128);
                // Organic irregular splatter lobes around core
                const lobes = [
                    [44, 52, 22], [84, 56, 20], [58, 86, 21],
                    [78, 82, 16], [42, 78, 14], [90, 42, 11],
                    [34, 42, 10], [66, 36, 15]
                ];
                for (let li = 0; li < lobes.length; li++) {
                    const [lx, ly, lr] = lobes[li];
                    const lg = ctx.createRadialGradient(lx, ly, 2, lx, ly, lr);
                    lg.addColorStop(0, 'rgba(255,255,255,0.75)');
                    lg.addColorStop(0.6, 'rgba(255,255,255,0.28)');
                    lg.addColorStop(1, 'rgba(255,255,255,0.0)');
                    ctx.fillStyle = lg;
                    ctx.beginPath();
                    ctx.arc(lx, ly, lr, 0, Math.PI * 2);
                    ctx.fill();
                }
                decalTex = new T.CanvasTexture(decalCanvas);
            }
        }
        const decalMat = new T.MeshStandardMaterial({
            map: decalTex,
            roughness: 0.84,
            metalness: 0.04,
            transparent: true,
            opacity: 0.68,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            vertexColors: false,
            color: 0xffffff
        });
        const decalMesh = new T.InstancedMesh(decalGeo, decalMat, MAX_DECALS);
        decalMesh.name = 'DungeonFloorDecals';
        decalMesh.count = 0;
        decalMesh.receiveShadow = true;
        decalMesh.frustumCulled = false;
        decalMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_DECALS * 3).fill(1), 3);
        decalMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        d3d.scene.add(decalMesh);

        // 3. Brogue / dungeon 3D volumetric hazard plumes (1-draw-call animated billboard shader)
        const hazGeo = new T.PlaneGeometry(1.75, 1.75);
        const groundHazGeo = new T.PlaneGeometry(1.88, 1.88);
        groundHazGeo.rotateX(-Math.PI / 2);
        const hazMat = (typeof T.ShaderMaterial === 'function')
            ? new T.ShaderMaterial({
                uniforms: {
                    uTime: { value: 0 }
                },
                vertexShader: [
                    'uniform float uTime;',
                    'varying vec2 vUv;',
                    'varying float vSeed;',
                    'varying vec3 vHazColor;',
                    'void main() {',
                    '  vUv = uv;',
                    '  #ifdef USE_INSTANCING_COLOR',
                    '    vHazColor = instanceColor;',
                    '  #else',
                    '    vHazColor = vec3(0.55, 0.85, 0.25);',
                    '  #endif',
                    '  #ifdef USE_INSTANCING',
                    '    vec4 worldOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
                    '    vSeed = fract(sin(dot(worldOrigin.xz, vec2(12.9898, 78.233))) * 43758.5453);',
                    '    vec4 mvPos = modelViewMatrix * worldOrigin;',
                    '  #else',
                    '    vSeed = 0.5;',
                    '    vec4 mvPos = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
                    '  #endif',
                    '  float swayX = sin(uTime * 1.8 + vSeed * 17.0) * 0.10;',
                    '  float swayY = cos(uTime * 1.4 + vSeed * 23.0) * 0.08;',
                    '  float pulse = 0.94 + 0.08 * sin(uTime * 2.4 + vSeed * 11.0);',
                    '  mvPos.xy += position.xy * pulse + vec2(swayX, swayY);',
                    '  gl_Position = projectionMatrix * mvPos;',
                    '}'
                ].join('\n'),
                fragmentShader: [
                    'uniform float uTime;',
                    'varying vec2 vUv;',
                    'varying float vSeed;',
                    'varying vec3 vHazColor;',
                    'void main() {',
                    '  vec2 p = vUv * 2.0 - 1.0;',
                    '  float r = length(p);',
                    '  if (r > 1.0) discard;',
                    '  float t = uTime * 1.35 + vSeed * 12.0;',
                    '  float w1 = sin(p.x * 4.2 + t) * cos(p.y * 3.9 - t * 0.85);',
                    '  float w2 = sin((p.x - p.y) * 6.5 - t * 1.2) * cos((p.x + p.y) * 5.8 + t * 0.7);',
                    '  float wisp = clamp(0.58 + 0.26 * w1 + 0.18 * w2, 0.0, 1.0);',
                    '  float radFade = pow(1.0 - r, 1.65);',
                    '  float core = exp(-r * r * 3.4);',
                    '  float alpha = (radFade * 0.52 * wisp + core * 0.28) * 0.72;',
                    '  if (alpha < 0.008) discard;',
                    '  vec3 col = mix(vHazColor * 0.72, min(vec3(1.0), vHazColor * 1.35 + vec3(0.18)), core * 0.65 + wisp * 0.20);',
                    '  gl_FragColor = vec4(col, alpha);',
                    '}'
                ].join('\n'),
                transparent: true,
                depthWrite: false,
                blending: T.AdditiveBlending
            })
            : new T.MeshBasicMaterial({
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

        // 3b. Ground-plane hazards (telegraph_warn ring, glossy oil_slick, frost_ice sheet)
        const groundHazMat = (typeof T.ShaderMaterial === 'function')
            ? new T.ShaderMaterial({
                uniforms: { uTime: { value: 0 } },
                vertexShader: [
                    'varying vec2 vUv;',
                    'varying vec3 vHazColor;',
                    'void main() {',
                    '  vUv = uv;',
                    '  #ifdef USE_INSTANCING_COLOR',
                    '    vHazColor = instanceColor;',
                    '  #else',
                    '    vHazColor = vec3(0.9, 0.25, 0.25);',
                    '  #endif',
                    '  #ifdef USE_INSTANCING',
                    '    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);',
                    '  #else',
                    '    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
                    '  #endif',
                    '}'
                ].join('\n'),
                fragmentShader: [
                    'uniform float uTime;',
                    'varying vec2 vUv;',
                    'varying vec3 vHazColor;',
                    'void main() {',
                    '  vec2 p = vUv * 2.0 - 1.0;',
                    '  float r = length(p);',
                    '  if (r > 1.0) discard;',
                    '  bool isWarn = (vHazColor.r > 0.75 && vHazColor.g < 0.35);',
                    '  bool isOil  = (vHazColor.r < 0.22 && vHazColor.g < 0.22 && vHazColor.b < 0.28);',
                    '  if (isWarn) {',
                    '    float pulse = 0.65 + 0.35 * sin(uTime * 6.0);',
                    '    float ring = smoothstep(0.62, 0.72, r) * (1.0 - smoothstep(0.88, 0.96, r));',
                    '    float fill = (1.0 - smoothstep(0.0, 0.72, r)) * 0.28;',
                    '    float a = (ring * 0.85 + fill) * pulse;',
                    '    if (a < 0.02) discard;',
                    '    gl_FragColor = vec4(vHazColor, a);',
                    '  } else if (isOil) {',
                    '    float w = 0.08 * sin(p.x * 5.0 + p.y * 4.0) + 0.05 * cos(p.y * 7.0);',
                    '    float edge = 1.0 - smoothstep(0.55 + w, 0.92 + w, r);',
                    '    float sheen = 0.14 * max(0.0, sin((p.x + p.y) * 9.0 + uTime * 1.1));',
                    '    vec3 col = vec3(0.05, 0.06, 0.09) + vec3(sheen * 0.7, sheen * 0.5, sheen * 1.1);',
                    '    if (edge < 0.02) discard;',
                    '    gl_FragColor = vec4(col, edge * 0.86);',
                    '  } else {',
                    '    float shard = abs(sin(atan(p.y, p.x) * 6.0)) * 0.12;',
                    '    float edge = 1.0 - smoothstep(0.45, 0.94 + shard * 0.2, r);',
                    '    float alpha = edge * (0.48 + 0.12 * sin(uTime * 2.2 + r * 5.0));',
                    '    if (alpha < 0.02) discard;',
                    '    gl_FragColor = vec4(mix(vHazColor, vec3(0.9, 0.98, 1.0), r * 0.35), alpha);',
                    '  }',
                    '}'
                ].join('\n'),
                transparent: true,
                depthWrite: false,
                polygonOffset: true,
                polygonOffsetFactor: -3
            })
            : new T.MeshBasicMaterial({ transparent: true, opacity: 0.65, depthWrite: false, color: 0xffffff });
        const groundHazMesh = new T.InstancedMesh(groundHazGeo, groundHazMat, MAX_HAZARDS);
        groundHazMesh.name = 'DungeonGroundHazards';
        groundHazMesh.count = 0;
        groundHazMesh.frustumCulled = false;
        groundHazMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_HAZARDS * 3).fill(1), 3);
        groundHazMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        d3d.scene.add(groundHazMesh);

        d3d._w6dSystems = {
            pillarGeo, pillarMat, pillarMesh,
            decalGeo, decalMat, decalTex, decalMesh,
            hazGeo, hazMat, hazMesh,
            groundHazGeo, groundHazMat, groundHazMesh,
            combatDecals: []
        };
        return d3d._w6dSystems;
    }

    function recordCombatDecal(d3d, x, y, kind) {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        const sys = ensureSystems(d3d);
        if (!sys) return;
        sys.combatDecals.push({ x, y, kind: kind || 'blood' });
        if (sys.combatDecals.length > 48) sys.combatDecals.shift();
    }

    function syncFromMapAndFrame(d3d, map, w, h, frame, outdoors) {
        if (!map || outdoors) {
            const existing = d3d && d3d._w6dSystems;
            if (existing) {
                existing.pillarMesh.count = 0;
                existing.decalMesh.count = 0;
                existing.hazMesh.count = 0;
                if (existing.groundHazMesh) existing.groundHazMesh.count = 0;
            }
            return;
        }
        const sys = ensureSystems(d3d);
        if (!sys || !d3d.dummy) return;
        const T = (root && root.THREE) || (typeof THREE !== 'undefined' ? THREE : null);
        if (!T) return;

        const cs = d3d.cellSize || 2.0;
        const halfC = cs * 0.42;
        const px = Number(frame && frame.player && frame.player.x || 0);
        const py = Number(frame && frame.player && frame.player.y || 0);
        const depth = Number(map.depth || (frame && frame.player && frame.player.depth) || 1);
        const isBlind = Boolean(typeof d3d.isPlayerBlind === 'function' && d3d.isPlayerBlind(frame && frame.player));

        let pCount = 0;
        let dCount = 0;
        const tmpCol = d3d._w6dTmpCol || (d3d._w6dTmpCol = new T.Color());
        const pillarH = Math.max(2.8, d3d.wallHeight || 3.2);

        const y0 = Math.max(2, py - 18), y1 = Math.min(h - 3, py + 18);
        const x0 = Math.max(2, px - 18), x1 = Math.min(w - 3, px + 18);

        for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
                const feat = typeof d3d.getFeatAt === 'function' ? d3d.getFeatAt(map, x, y) : 0;
                const flag = typeof d3d.getFlagAt === 'function' ? d3d.getFlagAt(map, x, y) : 0;
                const known = (flag & 0x1) !== 0 || (flag & 0x2) !== 0;
                if (!known || (isBlind && (Math.abs(x - px) > 1 || Math.abs(y - py) > 1))) continue;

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

                // Altar / Trap / Chasm / RYOD Story Landmark floor decals
                if (dCount < MAX_DECALS && (feat === 4 || feat === 43 || feat === 44 || feat === 48 || feat === 49 || feat === 50 || feat === 51)) {
                    d3d.dummy.position.set(x * cs, 0.014, y * cs);
                    d3d.dummy.rotation.set(0, ((x * 13 + y * 29 + depth) % 4) * 1.57, 0);
                    d3d.dummy.scale.set(1.15, 1, 1.15);
                    d3d.dummy.updateMatrix();
                    sys.decalMesh.setMatrixAt(dCount, d3d.dummy.matrix);
                    tmpCol.setHex(feat === 50 ? 0x38bdf8 : (feat === 51 ? 0xc084fc : (feat === 48 ? 0x84cc16 : (feat === 49 ? 0xf59e0b : ((feat === 4 || feat === 43 || feat === 44) ? 0x38bdf8 : 0xef4444)))));
                    sys.decalMesh.setColorAt(dCount++, tmpCol);
                }
            }
        }

        // Recorded combat decals (blood / scorch / frost / acid / void)
        const DECAL_COLORS = {
            scorch: 0x1e293b,
            frost:  0x38bdf8,
            acid:   0x65a30d,
            void:   0x581c87,
            blood:  0x991b1b
        };
        for (let i = 0; i < sys.combatDecals.length && dCount < MAX_DECALS; i++) {
            const dc = sys.combatDecals[i];
            d3d.dummy.position.set(dc.x * cs, 0.016, dc.y * cs);
            d3d.dummy.rotation.set(0, (i * 1.1) % 6.28, 0);
            d3d.dummy.scale.set(0.95, 1, 0.95);
            d3d.dummy.updateMatrix();
            sys.decalMesh.setMatrixAt(dCount, d3d.dummy.matrix);
            tmpCol.setHex(Object.hasOwn(DECAL_COLORS, dc.kind) ? DECAL_COLORS[dc.kind] : 0x991b1b);
            sys.decalMesh.setColorAt(dCount++, tmpCol);
        }

        sys.pillarMesh.count = pCount;
        sys.pillarMesh.instanceMatrix.needsUpdate = true;
        sys.decalMesh.count = dCount;
        sys.decalMesh.instanceMatrix.needsUpdate = true;
        if (sys.decalMesh.instanceColor) sys.decalMesh.instanceColor.needsUpdate = true;

        // Brogue / Dungeon volumetric & ground-plane hazards
        let hCount = 0;
        let ghCount = 0;
        const hazards = Array.isArray(frame && frame.hazards) ? frame.hazards : [];
        for (let i = 0; i < hazards.length && (hCount < MAX_HAZARDS || ghCount < MAX_HAZARDS); i++) {
            const hz = hazards[i];
            if (!hz || !Number.isFinite(hz.x) || !Number.isFinite(hz.y)) continue;
            const hzFlag = typeof d3d.getFlagAt === 'function' ? d3d.getFlagAt(map, hz.x, hz.y) : 0;
            const inSight = (hzFlag & 0x2) !== 0;
            if (!inSight || (isBlind && (Math.abs(hz.x - px) > 1 || Math.abs(hz.y - py) > 1))) continue;
            const kind = String(hz.kind || hz.type || '').toLowerCase();
            if (sys.groundHazMesh && (/telegraph|warn/.test(kind) || /oil|slick|tar/.test(kind) || /frost|ice|chill/.test(kind))) {
                if (ghCount >= MAX_HAZARDS) continue;
                const yPos = /telegraph|warn/.test(kind) ? 0.028 : (/oil|slick|tar/.test(kind) ? 0.022 : 0.024);
                d3d.dummy.position.set(hz.x * cs, yPos, hz.y * cs);
                d3d.dummy.rotation.set(0, 0, 0);
                d3d.dummy.scale.set(1, 1, 1);
                d3d.dummy.updateMatrix();
                sys.groundHazMesh.setMatrixAt(ghCount, d3d.dummy.matrix);
                if (/telegraph|warn/.test(kind)) tmpCol.setHex(0xef4444);
                else if (/oil|slick|tar/.test(kind)) tmpCol.setHex(0x14161e);
                else tmpCol.setHex(0x38bdf8);
                sys.groundHazMesh.setColorAt(ghCount++, tmpCol);
            } else {
                if (hCount >= MAX_HAZARDS) continue;
                d3d.dummy.position.set(hz.x * cs, 0.72, hz.y * cs);
                d3d.dummy.rotation.set(0, (i * 0.7) % 6.28, 0);
                d3d.dummy.scale.set(1.05, 0.9, 1.05);
                d3d.dummy.updateMatrix();
                sys.hazMesh.setMatrixAt(hCount, d3d.dummy.matrix);
                if (/fire|flame|wildfire/.test(kind)) tmpCol.setHex(0xf97316);
                else if (kind.includes('steam')) tmpCol.setHex(0xcbd5e1);
                else if (/spore|miasma|conf/.test(kind)) tmpCol.setHex(0xa855f7);
                else tmpCol.setHex(0x84cc16); // caustic_gas
                sys.hazMesh.setColorAt(hCount++, tmpCol);
            }
        }
        sys.hazMesh.count = hCount;
        sys.hazMesh.visible = hCount > 0;
        sys.hazMesh.instanceMatrix.needsUpdate = true;
        if (sys.hazMesh.instanceColor) sys.hazMesh.instanceColor.needsUpdate = true;
        if (sys.groundHazMesh) {
            sys.groundHazMesh.count = ghCount;
            sys.groundHazMesh.visible = ghCount > 0;
            sys.groundHazMesh.instanceMatrix.needsUpdate = true;
            if (sys.groundHazMesh.instanceColor) sys.groundHazMesh.instanceColor.needsUpdate = true;
        }
    }

    function tick(d3d, timeSec) {
        const s = d3d && d3d._w6dSystems;
        if (!s) return;
        const tVal = Number(timeSec) || 0;
        if (s.hazMesh && s.hazMesh.visible && s.hazMat && s.hazMat.uniforms && s.hazMat.uniforms.uTime) {
            s.hazMat.uniforms.uTime.value = tVal;
        }
        if (s.groundHazMesh && s.groundHazMesh.visible && s.groundHazMat && s.groundHazMat.uniforms && s.groundHazMat.uniforms.uTime) {
            s.groundHazMat.uniforms.uTime.value = tVal;
        }
    }

    function dispose(d3d) {
        if (!d3d || !d3d._w6dSystems) return;
        const s = d3d._w6dSystems;
        for (const k of ['pillarMesh', 'decalMesh', 'hazMesh', 'groundHazMesh']) {
            if (s[k] && d3d.scene) d3d.scene.remove(s[k]);
            if (s[k] && typeof s[k].dispose === 'function') try { s[k].dispose(); } catch (_) {}
        }
        for (const k of ['pillarGeo', 'pillarMat', 'decalGeo', 'decalMat', 'decalTex', 'hazGeo', 'hazMat', 'groundHazGeo', 'groundHazMat']) {
            if (s[k] && !s[k]._kitOwned && typeof s[k].dispose === 'function') try { s[k].dispose(); } catch (_) {}
        }
        d3d._w6dSystems = null;
    }

    return {
        isEnabled,
        ensureSystems,
        recordCombatDecal,
        syncFromMapAndFrame,
        tick,
        dispose
    };
});
