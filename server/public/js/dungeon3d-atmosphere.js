/**
 * dungeon3d-atmosphere.js — Subterranean Atmosphere, GPU Ambient Particles,
 * Instanced Sconce Glow Halos, Staircase Fade & Combat Edge Vignette.
 *
 * Strictly zero EffectComposer / zero backdrop-filter / 1-draw-call GPU shaders.
 * Contract: Pure UMD module, 100% IP-clean (IP-CLEAN-01).
 */
(function (root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) module.exports = factory(root);
    else root.Dungeon3DAtmosphere = factory(root);
})(typeof self !== 'undefined' ? self : this, function (root) {
    'use strict';

    const REALM_SLATE_FOG = Object.freeze({
        angband: 0x08090b,
        silq: 0x090a0c,
        frogcomposband: 0x08070f,
        hengband: 0x090609,
        nethack: 0x09090b,
        dcss: 0x07090b,
        brogue: 0x050a0c,
        rogue: 0x090705,
        ryod: 0x08060d
    });

    const REALM_TOWN_SKIES = Object.freeze({
        angband:        { horizon: 0xc9d2de, zenith: 0x163d7a, fog: 0xaab9cb, sun: 0xffd28c, hemiSky: 0x86b2e8, hemiGround: 0x3b3025, fogDensity: 0.0036, moteColor: 0xffd599, sunPos: [-28, 14, 18] },
        silq:           { horizon: 0x94acc4, zenith: 0x14294a, fog: 0x7e96b0, sun: 0xffc694, hemiSky: 0x84aad6, hemiGround: 0x262e3e, fogDensity: 0.0048, moteColor: 0xdbeafe, sunPos: [-28, 13, 18] },
        hengband:       { horizon: 0xd8bab8, zenith: 0x19376e, fog: 0xb0a9be, sun: 0xffc47e, hemiSky: 0xc8b8d4, hemiGround: 0x362a2e, fogDensity: 0.0036, moteColor: 0xff9eb8, sunPos: [28, 14, 18] },
        frogcomposband: { horizon: 0xb8d4e8, zenith: 0x154484, fog: 0x9bb7c8, sun: 0xffdca0, hemiSky: 0x8abbe8, hemiGround: 0x323d28, fogDensity: 0.0034, moteColor: 0xf5d0fe, sunPos: [-26, 15, 18] },
        nethack:        { horizon: 0xc2d0de, zenith: 0x173f72, fog: 0xa0b7cc, sun: 0xffd092, hemiSky: 0x8cb5e4, hemiGround: 0x362e28, fogDensity: 0.0038, moteColor: 0xfde68a, sunPos: [-28, 14, 18] },
        dcss:           { horizon: 0xbecdde, zenith: 0x173a6b, fog: 0x9ab0c8, sun: 0xffd092, hemiSky: 0x8bb0e0, hemiGround: 0x352e2b, fogDensity: 0.0038, moteColor: 0xfef08a, sunPos: [-28, 14, 18] },
        brogue:         { horizon: 0xa4cec4, zenith: 0x143e46, fog: 0x82aca8, sun: 0xffdfa8, hemiSky: 0x88c8b8, hemiGround: 0x26362b, fogDensity: 0.0042, moteColor: 0x7ef2d4, sunPos: [-26, 14, 19] },
        rogue:          { horizon: 0xc5ceda, zenith: 0x1d4270, fog: 0xa8b5c8, sun: 0xffcfa0, hemiSky: 0xb8c8e2, hemiGround: 0x302b28, fogDensity: 0.0039, moteColor: 0xfcd34d, sunPos: [-24, 18, 20] },
        ryod:           { horizon: 0xc0bad6, zenith: 0x1a2f64, fog: 0xa0a6c4, sun: 0xffd0a0, hemiSky: 0xbeb8dc, hemiGround: 0x2b2438, fogDensity: 0.0042, moteColor: 0xe9d5ff, sunPos: [-23, 17, 22] }
    });

    const REALM_HEMI_PROFILES = Object.freeze({
        angband:        { sky: 0x626c8e, ground: 0x2d1e15, intensity: 0.24 },
        silq:           { sky: 0x6c8cb8, ground: 0x1d2534, intensity: 0.26 },
        frogcomposband: { sky: 0x7a549e, ground: 0x2b1734, intensity: 0.26 },
        hengband:       { sky: 0x8e4c50, ground: 0x331915, intensity: 0.26 },
        nethack:        { sky: 0x578094, ground: 0x1f2620, intensity: 0.25 },
        dcss:           { sky: 0x7b6a56, ground: 0x2c2218, intensity: 0.25 },
        brogue:         { sky: 0x3f8f82, ground: 0x202b24, intensity: 0.28 },
        rogue:          { sky: 0x806a48, ground: 0x2d2214, intensity: 0.26 },
        ryod:           { sky: 0x73569e, ground: 0x271934, intensity: 0.26 }
    });

    const REALM_SCONCE_HALO_COLORS = Object.freeze({
        angband:        0xff9b3d,
        silq:           0x9bd0ff,
        frogcomposband: 0xd977ff,
        hengband:       0xff6842,
        nethack:        0xffb454,
        dcss:           0xffcc66,
        brogue:         0x4ef5d6,
        rogue:          0xffbe3d,
        ryod:           0xc084fc
    });

    function prefersReducedMotion() {
        try {
            return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        } catch (_) {
            return false;
        }
    }

    function applySubterraneanAtmosphere(d3d, biome, depth, outdoors) {
        if (!d3d || !d3d.scene || typeof THREE === 'undefined') return;
        const realm = String(d3d.realm || 'angband').toLowerCase();
        if (outdoors) {
            const lf = d3d.lastFrame;
            const isNight = Boolean(lf && (lf.is_night || (lf.player && lf.player.is_night)));
            const isDiorama = Boolean(lf && lf._isMenuDiorama);
            const isDaylight = !isNight && !isDiorama;
            const skyProf = REALM_TOWN_SKIES[realm] || REALM_TOWN_SKIES.angband;
            const isWilderness = outdoors && Boolean(d3d._outdoorLayerFlags && d3d._outdoorLayerFlags.grass);
            const skyColor = isDaylight ? skyProf.horizon : ((biome && biome.bgColor !== undefined) ? biome.bgColor : 0x121b2d);
            const fogColor = isDaylight ? skyProf.fog : ((biome && biome.fogColor !== undefined) ? biome.fogColor : 0x121b2d);
            const baseDayDensity = isWilderness ? Math.max(skyProf.fogDensity, 0.0048) : skyProf.fogDensity;
            const density = isDaylight ? baseDayDensity : ((biome && biome.fogDensity) ? biome.fogDensity : 0.012);
            if (d3d.scene.background) d3d.scene.background.setHex(skyColor);
            if (!(d3d.scene.fog instanceof THREE.FogExp2)) {
                d3d.scene.fog = new THREE.FogExp2(fogColor, density);
            } else {
                d3d.scene.fog.color.setHex(fogColor);
                d3d.scene.fog.density = density;
            }
            if (d3d.hemiLight) {
                d3d.hemiLight.color.setHex(isDaylight ? skyProf.hemiSky : 0x5c7098);
                d3d.hemiLight.groundColor.setHex(isDaylight ? skyProf.hemiGround : 0x1e1820);
                const hemiTarget = isDaylight ? 0.34 : 0.22;
                if (window.Dungeon3DCompat) window.Dungeon3DCompat.setLightIntensity(d3d.hemiLight, 'hemi', hemiTarget);
                else d3d.hemiLight.intensity = hemiTarget;
            }
            if (d3d._heightMistMesh) d3d._heightMistMesh.visible = false;
            return;
        }

        const baseSlate = REALM_SLATE_FOG[realm] || 0x161822;
        const fogCol = new THREE.Color(baseSlate);
        if (biome && biome.fogColor !== undefined && biome.fogColor !== 0x000000) {
            fogCol.lerp(new THREE.Color(biome.fogColor), 0.35);
        }
        const rawDensity = (biome && biome.fogDensity) ? biome.fogDensity : 0.012;
        const dungeonDensity = Math.min(0.026, Math.max(0.015, rawDensity * 1.25));

        if (d3d.scene.background) d3d.scene.background.copy(fogCol);
        if (!(d3d.scene.fog instanceof THREE.FogExp2)) {
            d3d.scene.fog = new THREE.FogExp2(fogCol.getHex(), dungeonDensity);
        } else {
            d3d.scene.fog.color.copy(fogCol);
            d3d.scene.fog.density = dungeonDensity;
        }
        if (d3d.hemiLight) {
            const hp = REALM_HEMI_PROFILES[realm] || REALM_HEMI_PROFILES.angband;
            d3d.hemiLight.color.setHex(hp.sky);
            d3d.hemiLight.groundColor.setHex(hp.ground);
            if (window.Dungeon3DCompat) window.Dungeon3DCompat.setLightIntensity(d3d.hemiLight, 'hemi', hp.intensity);
            else d3d.hemiLight.intensity = hp.intensity;
        }
        if (d3d._sconceHaloSystem && d3d._sconceHaloSystem.mat && d3d._sconceHaloSystem.mat.uniforms && d3d._sconceHaloSystem.mat.uniforms.uColor) {
            d3d._sconceHaloSystem.mat.uniforms.uColor.value.setHex(REALM_SCONCE_HALO_COLORS[realm] || 0xff9b3d);
        }
        if (typeof window !== 'undefined' && window.AudioAmbience && typeof window.AudioAmbience.sync === 'function') {
            window.AudioAmbience.sync(d3d.audio, realm, outdoors ? 0 : depth);
        }
        if (!outdoors && (!root.YASD_FLAGS || root.YASD_FLAGS.REALM_ATMOSPHERE_V2 !== false)) {
            syncHeightMistAndShafts(d3d, realm, depth);
        } else if (d3d._heightMistMesh) {
            d3d._heightMistMesh.visible = false;
        }
    }

    const REALM_PARTICLE_PROFILES = Object.freeze({
        rogue:         { color: 0xffbb55, opacity: 0.28, drift: 0.14 },
        ryod:          { color: 0xc084fc, opacity: 0.32, drift: 0.16 },
        hengband:      { color: 0xff7052, opacity: 0.34, drift: 0.20 },
        dcss:          { color: 0x7be0b4, opacity: 0.28, drift: 0.13 },
        brogue:        { color: 0x5eead4, opacity: 0.34, drift: 0.18 },
        nethack:       { color: 0x86efac, opacity: 0.26, drift: 0.12 },
        silq:          { color: 0x93c5fd, opacity: 0.28, drift: 0.12 },
        frogcomposband:{ color: 0xd8b4fe, opacity: 0.30, drift: 0.15 },
        angband:       { color: 0xffa860, opacity: 0.28, drift: 0.14 }
    });

    function ensureHeightMist(d3d) {
        if (!d3d || !d3d.scene || typeof THREE === 'undefined') return null;
        if (d3d._heightMistMesh) return d3d._heightMistMesh;
        const geo = new THREE.PlaneGeometry(34, 34);
        geo.rotateX(-Math.PI / 2);
        const mat = new THREE.ShaderMaterial({
            uniforms: {
                uTime: { value: 0 },
                uCameraXZ: { value: new THREE.Vector2(0, 0) },
                uColor: { value: new THREE.Color(0x28364d) },
                uOpacity: { value: 0.24 }
            },
            vertexShader: [
                'varying vec2 vUv;',
                'varying vec2 vWorldXZ;',
                'void main() {',
                '  vUv = uv;',
                '  vec4 wp = modelMatrix * vec4(position, 1.0);',
                '  vWorldXZ = wp.xz;',
                '  gl_Position = projectionMatrix * viewMatrix * wp;',
                '}'
            ].join('\n'),
            fragmentShader: [
                'uniform float uTime; uniform vec2 uCameraXZ; uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv; varying vec2 vWorldXZ;',
                'void main() {',
                '  vec2 p = vUv * 2.0 - 1.0;',
                '  float rad = clamp(1.0 - dot(p, p), 0.0, 1.0);',
                '  vec2 w = vWorldXZ * 0.38;',
                '  float waveA = sin(w.x * 1.4 + uTime * 0.35) * cos(w.y * 1.3 - uTime * 0.28);',
                '  float waveB = sin((w.x + w.y) * 2.1 - uTime * 0.42) * cos((w.x - w.y) * 1.7 + uTime * 0.22);',
                '  float wave = clamp(0.62 + 0.24 * waveA + 0.16 * waveB, 0.15, 1.0);',
                '  float a = rad * rad * wave * uOpacity;',
                '  if (a < 0.004) discard;',
                '  gl_FragColor = vec4(uColor, a);',
                '}'
            ].join('\n'),
            transparent: true,
            depthWrite: false
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = 'DungeonHeightMist';
        mesh.position.set(0, 0.18, 0);
        mesh.frustumCulled = false;
        d3d.scene.add(mesh);
        d3d._heightMistMesh = mesh;
        return mesh;
    }

    function syncHeightMistAndShafts(d3d, realm, depth) {
        if (prefersReducedMotion() || (d3d.renderBudget && d3d.renderBudget.gpuTier === 'mobile-saver')) {
            if (d3d._heightMistMesh) d3d._heightMistMesh.visible = false;
            return;
        }
        const mist = ensureHeightMist(d3d);
        if (!mist) return;
        mist.visible = Number(depth || 0) > 0;
        const baseHex = REALM_SLATE_FOG[realm] || 0x1a2232;
        mist.material.uniforms.uColor.value.setHex(baseHex).multiplyScalar(1.35);
    }

    function ensureAmbientParticles(d3d) {
        if (!d3d || !d3d.scene || typeof THREE === 'undefined') return null;
        if (d3d._ambientParticles) return d3d._ambientParticles;

        const isPhone = d3d.renderBudget && (d3d.renderBudget.tier === 'phone' || d3d.renderBudget.gpuTier === 'mobile-saver');
        const count = isPhone ? 42 : 85;
        const boxSize = 20.0;

        const seeds = new Float32Array(count * 3);
        const phases = new Float32Array(count);
        for (let i = 0; i < count; i++) {
            seeds[i * 3] = Math.random() * boxSize;
            seeds[i * 3 + 1] = Math.random() * 6.0;
            seeds[i * 3 + 2] = Math.random() * boxSize;
            phases[i] = Math.random() * 6.283185;
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
        geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
        geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

        const mat = new THREE.ShaderMaterial({
            uniforms: {
                uTime: { value: 0 },
                uCameraPos: { value: new THREE.Vector3() },
                uBoxSize: { value: boxSize },
                uColor: { value: new THREE.Color(0xc8d2e6) },
                uSize: { value: isPhone ? 28.0 : 38.0 },
                uOpacity: { value: 0.56 },
                uDriftSpeed: { value: 0.14 }
            },
            vertexShader: [
                'attribute float aPhase;',
                'uniform float uTime;',
                'uniform vec3 uCameraPos;',
                'uniform float uBoxSize;',
                'uniform float uSize;',
                'uniform float uDriftSpeed;',
                'varying float vAlpha;',
                'void main() {',
                '  float halfB = uBoxSize * 0.5;',
                '  vec3 drift = vec3(',
                '    sin(uTime * 0.45 + aPhase) * 0.45,',
                '    uTime * uDriftSpeed + cos(uTime * 0.3 + aPhase) * 0.25,',
                '    cos(uTime * 0.41 + aPhase * 1.3) * 0.45',
                '  );',
                '  vec3 p = position + drift;',
                '  p.x = mod(p.x - uCameraPos.x + halfB, uBoxSize) - halfB + uCameraPos.x;',
                '  p.z = mod(p.z - uCameraPos.z + halfB, uBoxSize) - halfB + uCameraPos.z;',
                '  p.y = mod(p.y, 4.4) - 0.15;',
                '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
                '  float dist = max(1.0, -mv.z);',
                '  vAlpha = clamp((1.0 - smoothstep(2.0, halfB, length(p.xz - uCameraPos.xz))) * smoothstep(0.6, 1.4, dist), 0.0, 1.0);',
                '  gl_PointSize = clamp(uSize / dist, 1.5, 6.5);',
                '  gl_Position = projectionMatrix * mv;',
                '}'
            ].join('\n'),
            fragmentShader: [
                'uniform vec3 uColor;',
                'uniform float uOpacity;',
                'varying float vAlpha;',
                'void main() {',
                '  float d = length(gl_PointCoord - vec2(0.5));',
                '  float a = (1.0 - smoothstep(0.05, 0.5, d)) * uOpacity * vAlpha;',
                '  if (a < 0.01) discard;',
                '  gl_FragColor = vec4(uColor, a);',
                '}'
            ].join('\n'),
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending
        });

        const points = new THREE.Points(geo, mat);
        points.name = 'DungeonAmbientParticles';
        points.frustumCulled = false;
        d3d.scene.add(points);
        d3d._ambientParticles = { points, geo, mat };
        return d3d._ambientParticles;
    }

    function ensureSconceHaloMesh(d3d) {
        if (!d3d || !d3d.scene || typeof THREE === 'undefined') return null;
        if (d3d._sconceHaloSystem) return d3d._sconceHaloSystem;

        const maxHalos = 64;
        const bloomOn = Boolean(d3d._postFx && d3d._postFx.enabled && d3d._postFx.bloomPass);
        const geo = new THREE.PlaneGeometry(0.42, 0.42);
        const mat = new THREE.ShaderMaterial({
            uniforms: {
                uColor: { value: new THREE.Color(0xff8a24) },
                uTime: { value: 0 },
                uOpacity: { value: bloomOn ? 0.085 : 0.104 },
                uScale: { value: bloomOn ? 1.0 : 1.18 }
            },
            vertexShader: [
                'uniform float uTime;',
                'uniform float uScale;',
                'varying vec2 vUv;',
                'varying float vSeed;',
                'void main() {',
                '  vUv = uv;',
                '  #ifdef USE_INSTANCING',
                '    vec4 worldOrigin = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
                '    vSeed = fract(sin(dot(worldOrigin.xz, vec2(12.9898, 78.233))) * 43758.5453);',
                '    vec4 mvPos = modelViewMatrix * worldOrigin;',
                '  #else',
                '    vSeed = 0.5;',
                '    vec4 mvPos = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
                '  #endif',
                '  float pulse = 0.92 + 0.08 * sin(uTime * 5.2 + vSeed * 19.0);',
                '  mvPos.xy += position.xy * (pulse * uScale);',
                '  mvPos.z += 0.16;',
                '  gl_Position = projectionMatrix * mvPos;',
                '}'
            ].join('\n'),
            fragmentShader: [
                'uniform vec3 uColor;',
                'uniform float uOpacity;',
                'varying vec2 vUv;',
                'void main() {',
                '  float d = length(vUv - vec2(0.5)) * 2.0;',
                '  float core = exp(-d * d * 5.8);',
                '  float rim = (1.0 - smoothstep(0.0, 1.0, d)) * 0.25;',
                '  float alpha = (core * 0.78 + rim) * uOpacity * (1.0 - smoothstep(0.52, 1.0, d));',
                '  if (alpha < 0.006) discard;',
                '  vec3 tint = mix(uColor, vec3(1.0, 0.88, 0.58), core * 0.45);',
                '  gl_FragColor = vec4(tint, alpha);',
                '}'
            ].join('\n'),
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending
        });

        const mesh = new THREE.InstancedMesh(geo, mat, maxHalos);
        mesh.name = 'WallSconceGlowHalos';
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        d3d.scene.add(mesh);
        d3d._sconceHaloSystem = { mesh, geo, mat, maxHalos, matrix: new THREE.Matrix4() };
        return d3d._sconceHaloSystem;
    }

    function syncSconceHalos(d3d, sconces, outdoors) {
        if (outdoors) {
            if (d3d._sconceHaloSystem && (!Array.isArray(sconces) || sconces.length === 0)) {
                d3d._sconceHaloSystem.mesh.count = 0;
                d3d._sconceHaloSystem.mesh.visible = false;
                return;
            }
        } else if (!Array.isArray(sconces) || sconces.length === 0) {
            if (d3d._sconceHaloSystem) {
                d3d._sconceHaloSystem.mesh.count = 0;
                d3d._sconceHaloSystem.mesh.visible = false;
            }
            return;
        }
        const sys = ensureSconceHaloMesh(d3d);
        if (!sys) return;
        sys.mesh.visible = true;
        const limit = Math.min(sys.maxHalos, sconces.length);
        let emitted = 0;
        for (let i = 0; i < limit; i++) {
            const s = sconces[i];
            if (!s) continue;
            const yaw = Number.isFinite(s.yaw) ? s.yaw : 0;
            const mx = Number.isFinite(s.mountX) ? s.mountX : s.x;
            const my = Number.isFinite(s.mountY) ? s.mountY : (Number.isFinite(s.y) ? s.y : 1.82);
            const mz = Number.isFinite(s.mountZ) ? s.mountZ : s.z;
            const sx = Number.isFinite(s.lightX) ? s.lightX : (Number.isFinite(mx) ? mx + Math.sin(yaw) * 0.22 : NaN);
            const sy = (Number.isFinite(s.lightY) ? s.lightY : my) + 0.22;
            const sz = Number.isFinite(s.lightZ) ? s.lightZ : (Number.isFinite(mz) ? mz + Math.cos(yaw) * 0.22 : NaN);
            if (!Number.isFinite(sx) || !Number.isFinite(sz)) continue;
            sys.matrix.makeTranslation(sx, sy, sz);
            sys.mesh.setMatrixAt(emitted++, sys.matrix);
        }
        sys.mesh.count = emitted;
        sys.mesh.visible = emitted > 0;
        sys.mesh.instanceMatrix.needsUpdate = true;
    }

    function updateAtmosphere(d3d, timeSec) {
        if (!d3d || !d3d.camera) return;
        const depth = Number(d3d.lastDepth || 0);
        const realm = String(d3d.realm || 'angband').toLowerCase();
        if (depth <= 0) {
            if (d3d._enableDynamicShadows && d3d._lastShadowSnap && d3d.camera && d3d.camera.position) {
                const sd = Math.hypot(d3d.camera.position.x - d3d._lastShadowSnap.x, d3d.camera.position.z - d3d._lastShadowSnap.z);
                if (sd <= 7.5) {
                    d3d._lastShadowCamX = d3d.camera.position.x;
                    d3d._lastShadowCamZ = d3d.camera.position.z;
                }
            }
            if (d3d._heightMistMesh) {
                d3d._heightMistMesh.visible = false;
            }
            const sys = ensureAmbientParticles(d3d);
            if (sys && sys.points && sys.mat && sys.mat.uniforms) {
                const lf = d3d.lastFrame;
                const isDiorama = Boolean(lf && lf._isMenuDiorama);
                const isNight = Boolean(lf && (lf.is_night || (lf.player && lf.player.is_night)));
                const isDaylight = !isNight && !isDiorama;
                const skyProf = REALM_TOWN_SKIES[realm] || REALM_TOWN_SKIES.angband;
                sys.points.visible = !isDiorama;
                const u = sys.mat.uniforms;
                u.uTime.value = timeSec;
                u.uCameraPos.value.copy(d3d.camera.position);
                if (isDaylight) {
                    if (sys.mat.blending !== THREE.NormalBlending) {
                        sys.mat.blending = THREE.NormalBlending;
                        sys.mat.needsUpdate = true;
                    }
                    u.uColor.value.setHex(realm === 'hengband' ? 0xff9eb8 : (skyProf.moteColor || 0xe8d5a8));
                    u.uSize.value = realm === 'hengband' ? 18.0 : 10.5;
                    u.uOpacity.value = realm === 'hengband' ? 0.24 : 0.07;
                    u.uDriftSpeed.value = realm === 'hengband' ? -0.10 : (realm === 'silq' ? -0.08 : 0.06);
                } else {
                    if (sys.mat.blending !== THREE.AdditiveBlending) {
                        sys.mat.blending = THREE.AdditiveBlending;
                        sys.mat.needsUpdate = true;
                    }
                    u.uColor.value.setHex(skyProf.moteColor || 0xffd599);
                    u.uSize.value = (d3d.renderBudget && (d3d.renderBudget.tier === 'phone' || d3d.renderBudget.gpuTier === 'mobile-saver')) ? 22.0 : 28.0;
                    u.uOpacity.value = 0.13;
                    u.uDriftSpeed.value = realm === 'silq' ? -0.08 : 0.07;
                }
            }
            if (typeof root !== 'undefined' && root.Dungeon3DTown && typeof root.Dungeon3DTown.updateTownAmbientDetails === 'function') {
                root.Dungeon3DTown.updateTownAmbientDetails(d3d, timeSec);
            }
            if (typeof root !== 'undefined' && root.Dungeon3DFoliage && typeof root.Dungeon3DFoliage.updateWind === 'function') {
                root.Dungeon3DFoliage.updateWind(d3d, timeSec);
            }
        } else {
            const sys = ensureAmbientParticles(d3d);
            if (sys && sys.points) sys.points.visible = true;
            if (sys && sys.mat && sys.mat.uniforms) {
                if (sys.mat.blending !== THREE.AdditiveBlending) {
                    sys.mat.blending = THREE.AdditiveBlending;
                    sys.mat.needsUpdate = true;
                }
                const u = sys.mat.uniforms;
                u.uTime.value = timeSec;
                u.uCameraPos.value.copy(d3d.camera.position);
                u.uSize.value = (d3d.renderBudget && (d3d.renderBudget.tier === 'phone' || d3d.renderBudget.gpuTier === 'mobile-saver')) ? 22.0 : 28.0;
                const prof = REALM_PARTICLE_PROFILES[realm] || REALM_PARTICLE_PROFILES.angband;
                const biomeTorchHex = (realm === 'ryod' && d3d.currentBiome && typeof d3d.currentBiome.torchColor === 'number') ? d3d.currentBiome.torchColor : null;
                if (depth >= 50 && (realm === 'angband' || realm === 'nethack' || realm === 'dcss')) {
                    u.uColor.value.setHex(0xff8e42);
                    u.uOpacity.value = Math.min(0.32, prof.opacity + 0.04);
                    u.uDriftSpeed.value = Math.max(prof.drift, 0.18);
                } else {
                    u.uColor.value.setHex(biomeTorchHex !== null ? biomeTorchHex : prof.color);
                    u.uOpacity.value = prof.opacity;
                    u.uDriftSpeed.value = prof.drift;
                }
            }
            if (d3d._heightMistMesh && d3d._heightMistMesh.visible) {
                d3d._heightMistMesh.position.set(d3d.camera.position.x, 0.16, d3d.camera.position.z);
                if (d3d._heightMistMesh.material && d3d._heightMistMesh.material.uniforms) {
                    if (d3d._heightMistMesh.material.uniforms.uTime) {
                        d3d._heightMistMesh.material.uniforms.uTime.value = timeSec;
                    }
                    if (d3d._heightMistMesh.material.uniforms.uCameraXZ && d3d._heightMistMesh.material.uniforms.uCameraXZ.value && typeof d3d._heightMistMesh.material.uniforms.uCameraXZ.value.set === 'function') {
                        d3d._heightMistMesh.material.uniforms.uCameraXZ.value.set(d3d.camera.position.x, d3d.camera.position.z);
                    }
                }
            }
        }
        if (d3d._sconceHaloSystem && d3d._sconceHaloSystem.mat && d3d._sconceHaloSystem.mat.uniforms) {
            const haloU = d3d._sconceHaloSystem.mat.uniforms;
            const bloomOn = Boolean(d3d._postFx && d3d._postFx.enabled && d3d._postFx.bloomPass);
            haloU.uTime.value = timeSec;
            if (haloU.uOpacity) haloU.uOpacity.value = bloomOn ? 0.085 : 0.104;
            if (haloU.uScale) haloU.uScale.value = bloomOn ? 1.0 : 1.18;
            if (haloU.uColor) {
                const haloHex = (realm === 'ryod' && d3d.currentBiome && typeof d3d.currentBiome.torchColor === 'number')
                    ? d3d.currentBiome.torchColor
                    : (REALM_SCONCE_HALO_COLORS[realm] || 0xff9b3d);
                haloU.uColor.value.setHex(haloHex);
            }
        }
        tickAmbientEcology(d3d, timeSec);
    }

    function ensureOverlayEl(id, cssText) {
        if (typeof document === 'undefined' || !document.body) return null;
        let el = document.getElementById(id);
        if (!el) {
            el = document.createElement('div');
            el.id = id;
            el.style.cssText = cssText;
            document.body.appendChild(el);
        }
        return el;
    }

    let _stairFadeTimer = null;
    function triggerStairFade(descending) {
        if (prefersReducedMotion()) return;
        const grad = descending
            ? 'radial-gradient(circle at 50% 50%, rgba(8,10,16,0.72), rgba(4,6,10,0.92))'
            : 'radial-gradient(circle at 50% 50%, rgba(220,210,185,0.28), rgba(10,12,18,0.84))';
        const el = ensureOverlayEl(
            'yasd-stair-fade',
            `position:fixed;inset:0;pointer-events:none;z-index:9990;opacity:0;transition:opacity 180ms ease-out;background:${grad};`
        );
        if (!el) return;
        el.style.background = grad;
        clearTimeout(_stairFadeTimer);
        el.style.opacity = '0.92';
        _stairFadeTimer = setTimeout(() => {
            el.style.opacity = '0';
        }, 120);
    }

    let _vignetteTimer = null;
    function triggerEdgeVignette(kind) {
        if (prefersReducedMotion()) return;
        const VIGNETTES = {
            levelup:  'radial-gradient(ellipse at center, transparent 50%, rgba(245, 200, 75, 0.42) 100%)',
            crit:     'radial-gradient(ellipse at center, transparent 46%, rgba(235, 68, 52, 0.52) 100%)',
            scald:    'radial-gradient(ellipse at center, transparent 48%, rgba(255, 92, 16, 0.48) 100%)',
            wade:     'radial-gradient(ellipse at center, transparent 52%, rgba(32, 148, 224, 0.36) 100%)',
            heal:     'radial-gradient(ellipse at center, transparent 52%, rgba(52, 211, 153, 0.36) 100%)',
            haste:    'radial-gradient(ellipse at center, transparent 52%, rgba(56, 189, 248, 0.36) 100%)',
            ward:     'radial-gradient(ellipse at center, transparent 50%, rgba(250, 204, 21, 0.38) 100%)',
            teleport: 'radial-gradient(ellipse at center, transparent 48%, rgba(139, 92, 246, 0.42) 100%)',
            freeze:   'radial-gradient(ellipse at center, transparent 50%, rgba(96, 165, 250, 0.42) 100%)'
        };
        const bg = VIGNETTES[kind] || 'radial-gradient(ellipse at center, transparent 48%, rgba(196, 36, 36, 0.44) 100%)';
        const el = ensureOverlayEl(
            'yasd-edge-vignette',
            'position:fixed;inset:0;pointer-events:none;z-index:9989;opacity:0;transition:opacity 160ms ease-out;'
        );
        if (!el) return;
        clearTimeout(_vignetteTimer);
        if (el.dataset.vKind !== kind) { el.dataset.vKind = kind; el.style.background = bg; }
        el.style.opacity = '1';
        _vignetteTimer = setTimeout(() => {
            el.style.opacity = '0';
        }, kind === 'levelup' ? 420 : 210);
    }

    function setPlayerDeathVignette(active) {
        const el = ensureOverlayEl(
            'yasd-death-vignette',
            'position:fixed;inset:0;pointer-events:none;z-index:24;opacity:0;transition:opacity 550ms ease-out;background:radial-gradient(ellipse at center, rgba(20,4,4,0.18) 38%, rgba(120,14,18,0.62) 100%);'
        );
        if (!el) return;
        const nextOp = active ? '1' : '0';
        if (el.style.opacity !== nextOp) el.style.opacity = nextOp;
    }

    function createBudgetMaterial(d3d, params) {
        if (typeof THREE === 'undefined') return null;
        const p = params || {};
        const preferLambert = Boolean(d3d && d3d.renderBudget && d3d.renderBudget.preferLambert);
        if (preferLambert && !p.requirePbr) {
            const lambertOpts = {};
            for (const k of ['name', 'color', 'map', 'emissive', 'emissiveMap', 'emissiveIntensity', 'transparent', 'opacity', 'depthWrite', 'depthTest', 'side', 'vertexColors', 'alphaTest', 'fog']) {
                if (p[k] !== undefined) lambertOpts[k] = p[k];
            }
            return new THREE.MeshLambertMaterial(lambertOpts);
        }
        return new THREE.MeshStandardMaterial(p);
    }

    function applyEntityHitFlash(entity, delta) {
        if (!entity) return;
        if (entity._hitFlashTimer > 0) {
            entity._hitFlashTimer -= delta;
            const flashAmt = Math.max(0, entity._hitFlashTimer / 0.18);
            if (!entity._cachedFlashMats) {
                entity._cachedFlashMats = [];
                entity.traverse((c) => {
                    if (!c.isMesh || !c.material) return;
                    if (!c._origPooledMat) c._origPooledMat = c.material;
                    if (Array.isArray(c._origPooledMat)) {
                        c._flashMat = c._origPooledMat.map((m) => {
                            if (m && m.emissive && !m._isInstanceFlashClone) {
                                const cloned = m.clone();
                                if (m.onBeforeCompile) cloned.onBeforeCompile = m.onBeforeCompile;
                                if (m.customProgramCacheKey) cloned.customProgramCacheKey = m.customProgramCacheKey;
                                cloned._isInstanceFlashClone = true;
                                entity._cachedFlashMats.push(cloned);
                                return cloned;
                            }
                            return m;
                        });
                    } else if (c._origPooledMat.emissive && !c._origPooledMat._isInstanceFlashClone) {
                        const origMat = c._origPooledMat;
                        const cloned = origMat.clone();
                        if (origMat.onBeforeCompile) cloned.onBeforeCompile = origMat.onBeforeCompile;
                        if (origMat.customProgramCacheKey) cloned.customProgramCacheKey = origMat.customProgramCacheKey;
                        cloned._isInstanceFlashClone = true;
                        c._flashMat = cloned;
                        entity._cachedFlashMats.push(cloned);
                    }
                });
            }
            entity.traverse((c) => {
                if (c.isMesh && c._flashMat && c.material !== c._flashMat) {
                    c.material = c._flashMat;
                }
            });
            for (let i = 0; i < entity._cachedFlashMats.length; i++) {
                const m = entity._cachedFlashMats[i];
                if (m && m.emissive) {
                    m.emissive.setRGB(flashAmt * 0.85, flashAmt * 0.08, flashAmt * 0.08);
                }
            }
        } else if (entity._hitFlashTimer !== undefined && entity._hitFlashTimer <= 0 && entity._hitFlashTimer > -1) {
            entity._hitFlashTimer = -1;
            entity.traverse((c) => {
                if (c.isMesh && c._origPooledMat && c.material !== c._origPooledMat) {
                    c.material = c._origPooledMat;
                }
            });
        }
    }

    const PROJ_ELEMENT_STYLES = Object.freeze({
        acid:     { vfx: 'acid',       audio: 'acid',      color: 0x84cc16, hex: '#bef264' },
        elec:     { vfx: 'lightning',  audio: 'lightning', color: 0x66f0ff, hex: '#66f0ff' },
        fire:     { vfx: 'fireball',   audio: 'fire',      color: 0xff5500, hex: '#ff9944' },
        cold:     { vfx: 'frost',      audio: 'cold',      color: 0x38bdf8, hex: '#7dd3fc' },
        pois:     { vfx: 'poison',     audio: 'poison',    color: 0x22c55e, hex: '#4ade80' },
        poison:   { vfx: 'poison',     audio: 'poison',    color: 0x22c55e, hex: '#4ade80' },
        light:    { vfx: 'invocation', audio: 'magic',     color: 0xfef08a, hex: '#fef08a' },
        dark:     { vfx: 'nether',     audio: 'dark',      color: 0x4c1d95, hex: '#a78bfa' },
        sound:    { vfx: 'song',       audio: 'magic',     color: 0xf59e0b, hex: '#fcd34d' },
        shard:    { vfx: 'pierce',     audio: 'magic',     color: 0xcbd5e1, hex: '#e2e8f0' },
        shards:   { vfx: 'pierce',     audio: 'magic',     color: 0xcbd5e1, hex: '#e2e8f0' },
        nexus:    { vfx: 'chaos',      audio: 'magic',     color: 0xd946ef, hex: '#f0abfc' },
        nether:   { vfx: 'nether',     audio: 'dark',      color: 0x7e22ce, hex: '#c084fc' },
        chaos:    { vfx: 'chaos',      audio: 'magic',     color: 0xe879f9, hex: '#f5d0fe' },
        disen:    { vfx: 'magic',      audio: 'magic',     color: 0x6366f1, hex: '#a5b4fc' },
        water:    { vfx: 'frost',      audio: 'cold',      color: 0x0ea5e9, hex: '#7dd3fc' },
        ice:      { vfx: 'frost',      audio: 'cold',      color: 0x7dd3fc, hex: '#e0f2fe' },
        gravity:  { vfx: 'magic',      audio: 'magic',     color: 0x94a3b8, hex: '#cbd5e1' },
        inertia:  { vfx: 'frost',      audio: 'magic',     color: 0x64748b, hex: '#94a3b8' },
        force:    { vfx: 'magic',      audio: 'magic',     color: 0xf8fafc, hex: '#f8fafc' },
        time:     { vfx: 'chaos',      audio: 'magic',     color: 0x14b8a6, hex: '#5eead4' },
        plasma:   { vfx: 'fireball',   audio: 'fire',      color: 0xfb7185, hex: '#fda4af' },
        hellfire: { vfx: 'fireball',   audio: 'fire',      color: 0xdc2626, hex: '#f87171' },
        meteor:   { vfx: 'fireball',   audio: 'fire',      color: 0xf97316, hex: '#fdba74' },
        mana:     { vfx: 'magic',      audio: 'magic',     color: 0x8b5cf6, hex: '#c4b5fd' },
        holy_orb: { vfx: 'invocation', audio: 'magic',     color: 0xfde047, hex: '#fef9c3' },
        arrow:    { vfx: 'arrow',      audio: 'arrow',     color: 0xdbeafe, hex: '#dbeafe' },
        bolt:     { vfx: 'arrow',      audio: 'arrow',     color: 0xcbd5e1, hex: '#f1f5f9' },
        missile:  { vfx: 'arrow',      audio: 'arrow',     color: 0xe2e8f0, hex: '#e2e8f0' },
        drain:    { vfx: 'nether',     audio: 'dark',      color: 0x9333ea, hex: '#c084fc' },
        curse:    { vfx: 'nether',     audio: 'dark',      color: 0x991b1b, hex: '#f87171' },
        conf:     { vfx: 'chaos',      audio: 'magic',     color: 0xf472b6, hex: '#fbcfe8' },
        fear:     { vfx: 'nether',     audio: 'dark',      color: 0x4338ca, hex: '#818cf8' },
        sleep:    { vfx: 'frost',      audio: 'magic',     color: 0x38bdf8, hex: '#bae6fd' },
        slow:     { vfx: 'frost',      audio: 'magic',     color: 0x64748b, hex: '#94a3b8' },
        poly:     { vfx: 'chaos',      audio: 'magic',     color: 0xec4899, hex: '#f9a8d4' },
        teleport: { vfx: 'teleport',   audio: 'magic',     color: 0xa78bfa, hex: '#ddd6fe' }
    });

    function applyStatusAtmosphere(d3d, player, nowSec) {
        if (!d3d || !player || prefersReducedMotion()) return;
        const pStatus = player.status || {};
        const isBlind = Boolean(player.blind || pStatus.blind);
        const isConfused = Boolean(player.confused || pStatus.confused);
        const isHalluc = Boolean(player.hallucinating || pStatus.hallucinating || pStatus.image);
        const isPoison = Boolean(player.poisoned || pStatus.poisoned);
        const rawSpd = typeof player.speed === 'number' ? player.speed : null;
        const isHasted = Boolean(player.hasted || pStatus.hasted || pStatus.fast || (rawSpd !== null && (rawSpd > 115 || (rawSpd >= 5 && rawSpd <= 60))));
        const isSlowed = Boolean(player.slowed || pStatus.slowed || (rawSpd !== null && (rawSpd < 0 || (rawSpd >= 70 && rawSpd < 105))));
        const isAngband = String(d3d.realm || '').toLowerCase() === 'angband';
        d3d._statusConfused = isConfused;
        d3d._statusHallucinating = isHalluc;
        d3d._statusLevitating = Boolean(player.levitating || player.flying || pStatus.levitating || pStatus.flying || (!isAngband && player.flags && player.flags.feather));
        d3d._statusFovBias = isHasted ? 3.5 : (isSlowed ? -2.5 : 0);
        if (d3d.scene && d3d.scene.fog && isHalluc) {
            const hue = ((nowSec || (performance.now() * 0.001)) * 0.14) % 1.0;
            d3d.scene.fog.color.setHSL(hue, 0.38, isBlind ? 0.05 : 0.14);
        }
        const vig = typeof document !== 'undefined' ? document.getElementById('dungeon-vignette') : null;
        if (vig) {
            if (isBlind) vig.style.setProperty('--vignette-color', 'rgba(4,4,8,0.92)');
            else if (isPoison) vig.style.setProperty('--vignette-color', 'rgba(18,52,24,0.68)');
            else if (isHalluc) vig.style.setProperty('--vignette-color', 'rgba(64,16,78,0.52)');
            else vig.style.removeProperty('--vignette-color');
        }
    }

    function disposeEntityFlashMats(entity) {
        if (!entity || !Array.isArray(entity._cachedFlashMats)) return;
        for (let i = 0; i < entity._cachedFlashMats.length; i++) {
            const m = entity._cachedFlashMats[i];
            if (m && m._isInstanceFlashClone && typeof m.dispose === 'function') {
                m.dispose();
            }
        }
        entity._cachedFlashMats = null;
    }

    function setPlaneQuadrantUv(geo, uMin, vMin, uMax, vMax) {
        const uv = geo && geo.attributes && geo.attributes.uv;
        if (!uv) return geo;
        for (let i = 0; i < uv.count; i++) {
            uv.setXY(
                i,
                uMin + uv.getX(i) * (uMax - uMin),
                vMin + uv.getY(i) * (vMax - vMin)
            );
        }
        uv.needsUpdate = true;
        return geo;
    }

    function buildEcologyAtlas() {
        if (typeof document === 'undefined' || typeof THREE === 'undefined' || typeof THREE.CanvasTexture !== 'function') return null;
        const canvas = document.createElement('canvas');
        const ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
        if (!ctx) return null;
        canvas.width = 256;
        canvas.height = 256;
        ctx.clearRect(0, 0, 256, 256);
        if (typeof ctx.scale === 'function') ctx.scale(0.5, 0.5);

        // --- Q(0,0) Top-Left (0..256, 0..256) [UV u:0..0.5, v:0.5..1.0]: Feathered Swept Flight Bird ---
        ctx.save();
        ctx.translate(128, 134);
        // Swept gull/raven wing silhouette with individual primary feather tips
        for (const sx of [-1, 1]) {
            ctx.save();
            ctx.scale(sx, 1);
            const wingGrad = ctx.createLinearGradient(0, -14, 118, 22);
            wingGrad.addColorStop(0.0, '#1e242e');
            wingGrad.addColorStop(0.55, '#2b3342');
            wingGrad.addColorStop(1.0, '#12161d');
            ctx.fillStyle = wingGrad;
            ctx.beginPath();
            ctx.moveTo(6, -18);
            ctx.bezierCurveTo(38, -42, 78, -38, 116, -8);
            // Primary notched feather tips (5 distinct fingered feathers)
            ctx.lineTo(106, -1); ctx.lineTo(114, 6);
            ctx.lineTo(98, 8);  ctx.lineTo(105, 16);
            ctx.lineTo(88, 15); ctx.lineTo(93, 22);
            ctx.lineTo(74, 18);
            ctx.quadraticCurveTo(40, 20, 8, 14);
            ctx.closePath();
            ctx.fill();
            // Subtle feather covert highlight rib
            ctx.strokeStyle = 'rgba(130, 148, 172, 0.28)';
            ctx.lineWidth = 2.0;
            ctx.beginPath();
            ctx.moveTo(10, -10);
            ctx.bezierCurveTo(44, -26, 76, -24, 102, -4);
            ctx.stroke();
            ctx.restore();
        }
        // Tapered torso, neck/beak (-Y), & fanned tail (+Y)
        ctx.fillStyle = '#171b23';
        ctx.beginPath();
        ctx.moveTo(0, -56);
        ctx.bezierCurveTo(10, -34, 11, 2, 7, 28);
        ctx.lineTo(18, 66);
        ctx.lineTo(6, 59); ctx.lineTo(0, 68); ctx.lineTo(-6, 59);
        ctx.lineTo(-18, 66);
        ctx.lineTo(-7, 28);
        ctx.bezierCurveTo(-11, 2, -10, -34, 0, -56);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // --- Q(1,0) Top-Right (256..512, 0..256) [UV u:0.5..1.0, v:0.5..1.0]: Painted Cave Beetle ---
        ctx.save();
        ctx.translate(384, 128);
        // Soft ground contact shadow
        const shGrad = ctx.createRadialGradient(0, 4, 8, 0, 4, 72);
        shGrad.addColorStop(0, 'rgba(0,0,0,0.52)');
        shGrad.addColorStop(0.65, 'rgba(0,0,0,0.22)');
        shGrad.addColorStop(1, 'rgba(0,0,0,0.0)');
        ctx.fillStyle = shGrad;
        ctx.beginPath();
        ctx.ellipse(0, 4, 62, 68, 0, 0, Math.PI * 2);
        ctx.fill();
        // 6 jointed curved legs + 2 whip antennae
        ctx.strokeStyle = '#241a13';
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const sx of [-1, 1]) {
            ctx.save();
            ctx.scale(sx, 1);
            ctx.lineWidth = 3.2;
            const legCurves = [
                [[14, -22], [38, -36], [56, -54]],
                [[18, -2],  [46, -4],  [66, 12]],
                [[15, 18],  [42, 34],  [58, 62]]
            ];
            for (const [p0, p1, p2] of legCurves) {
                ctx.beginPath();
                ctx.moveTo(p0[0], p0[1]);
                ctx.lineTo(p1[0], p1[1]);
                ctx.lineTo(p2[0], p2[1]);
                ctx.stroke();
            }
            ctx.lineWidth = 2.0;
            ctx.beginPath();
            ctx.moveTo(7, -44);
            ctx.quadraticCurveTo(22, -74, 42, -88);
            ctx.stroke();
            ctx.restore();
        }
        // Glossy chitin carapace + pronotum
        const shellGrad = ctx.createRadialGradient(-8, -8, 4, 0, 4, 46);
        shellGrad.addColorStop(0.0, '#6a4d38');
        shellGrad.addColorStop(0.45, '#3b281c');
        shellGrad.addColorStop(1.0, '#18110c');
        ctx.fillStyle = shellGrad;
        ctx.beginPath();
        ctx.ellipse(0, 10, 22, 34, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#241912';
        ctx.beginPath();
        ctx.ellipse(0, -28, 16, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, -41, 9, 0, Math.PI * 2);
        ctx.fill();
        // Elytra center seam & subtle specular dot
        ctx.strokeStyle = 'rgba(12, 8, 6, 0.85)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(0, -18);
        ctx.lineTo(0, 43);
        ctx.stroke();
        ctx.fillStyle = 'rgba(218, 188, 148, 0.36)';
        ctx.beginPath();
        ctx.ellipse(-7, -2, 4, 11, 0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // --- Q(0,1) Bottom-Left (0..256, 256..512) [UV u:0..0.5, v:0..0.5]: Delicate Winged Moth / Firefly ---
        ctx.save();
        ctx.translate(128, 384);
        for (const sx of [-1, 1]) {
            ctx.save();
            ctx.scale(sx, 1);
            const wGrad = ctx.createRadialGradient(34, -8, 4, 42, 0, 74);
            wGrad.addColorStop(0.0, 'rgba(222, 206, 174, 0.92)');
            wGrad.addColorStop(0.65, 'rgba(168, 146, 112, 0.82)');
            wGrad.addColorStop(1.0, 'rgba(104, 88, 68, 0.0)');
            ctx.fillStyle = wGrad;
            // Forewing
            ctx.beginPath();
            ctx.moveTo(4, -14);
            ctx.bezierCurveTo(38, -54, 92, -46, 98, -10);
            ctx.bezierCurveTo(96, 12, 52, 20, 4, 10);
            ctx.closePath();
            ctx.fill();
            // Hindwing
            ctx.beginPath();
            ctx.moveTo(4, 6);
            ctx.bezierCurveTo(44, 10, 74, 34, 54, 58);
            ctx.bezierCurveTo(30, 62, 10, 44, 4, 24);
            ctx.closePath();
            ctx.fill();
            // Delicate wing veins
            ctx.strokeStyle = 'rgba(78, 62, 44, 0.42)';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(6, -6); ctx.quadraticCurveTo(48, -24, 84, -12);
            ctx.moveTo(6, 0);  ctx.quadraticCurveTo(42, 4, 72, 6);
            ctx.moveTo(6, 14); ctx.quadraticCurveTo(34, 30, 44, 48);
            ctx.stroke();
            ctx.restore();
        }
        ctx.fillStyle = '#3a2f24';
        ctx.beginPath();
        ctx.ellipse(0, 6, 6, 30, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // --- Q(1,1) Bottom-Right (256..512, 256..512) [UV u:0.5..1.0, v:0..0.5]: Corner-Spanning Draped Cobweb ---
        ctx.save();
        ctx.translate(384, 256);
        // Symmetric catenary web draped across a 90-degree corner (top edge anchored to ceiling & side walls)
        const spokes = 9;
        ctx.lineCap = 'round';
        for (let s = 0; s < spokes; s++) {
            const ang = (s / (spokes - 1)) * Math.PI;
            const len = 104 + (s === 0 || s === spokes - 1 ? 18 : 0);
            const ex = -Math.cos(ang) * len;
            const ey = Math.sin(ang) * len * 1.65;
            const gSpoke = ctx.createLinearGradient(0, 0, ex, ey);
            gSpoke.addColorStop(0.0, 'rgba(218, 224, 234, 0.56)');
            gSpoke.addColorStop(0.7, 'rgba(196, 204, 218, 0.30)');
            gSpoke.addColorStop(1.0, 'rgba(180, 190, 206, 0.0)');
            ctx.strokeStyle = gSpoke;
            ctx.lineWidth = 1.05;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(ex, ey);
            ctx.stroke();
        }
        const rings = [24, 42, 62, 84, 108, 134];
        for (let rIdx = 0; rIdx < rings.length; rIdx++) {
            const rad = rings[rIdx];
            const fade = Math.max(0.08, 0.42 - rIdx * 0.05);
            ctx.strokeStyle = `rgba(210, 218, 230, ${fade.toFixed(2)})`;
            ctx.lineWidth = 1.0;
            for (let s = 0; s < spokes - 1; s++) {
                const a0 = (s / (spokes - 1)) * Math.PI;
                const a1 = ((s + 1) / (spokes - 1)) * Math.PI;
                const am = (a0 + a1) * 0.5;
                const sag = rad * 0.86;
                ctx.beginPath();
                ctx.moveTo(-Math.cos(a0) * rad, Math.sin(a0) * rad * 1.55);
                ctx.quadraticCurveTo(-Math.cos(am) * sag, Math.sin(am) * sag * 1.65, -Math.cos(a1) * rad, Math.sin(a1) * rad * 1.55);
                ctx.stroke();
            }
        }
        ctx.restore();

        const tex = new THREE.CanvasTexture(canvas);
        tex.needsUpdate = true;
        return tex;
    }

    const MAX_DRIPS = 12;
    const MAX_BUGS = 8;
    const MAX_INSECTS = 10;
    const MAX_BIRDS = 3;
    const MAX_WEBS = 20;
    const MAX_SHAFTS = 8;
    const MAX_DRAFTS = 6;
    const MAX_LEAVES = 8;
    const MAX_EMBERS = 24;

    function ensureAmbientEcology(d3d) {
        if (!d3d || !d3d.scene || typeof THREE === 'undefined') return null;
        if (d3d._ambientEcology) return d3d._ambientEcology;
        if (typeof THREE.InstancedMesh !== 'function') return null;

        const atlasTex = buildEcologyAtlas();
        const ecoGroup = (d3d.ambientEcologyGroup && d3d.ambientEcologyGroup.parent === d3d.scene)
            ? d3d.ambientEcologyGroup
            : new THREE.Group();
        ecoGroup.name = 'AmbientEcologyGroup';
        if (ecoGroup.parent !== d3d.scene) d3d.scene.add(ecoGroup);
        d3d.ambientEcologyGroup = ecoGroup;

        // 1a. Wet Stone Seepage & Meniscus Splash Ripples (subtle dark obsidian stain, faint cool catchlight)
        const puddleGeo = new THREE.PlaneGeometry(1.18, 1.18);
        puddleGeo.rotateX(-Math.PI / 2);
        const puddleMeta = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DRIPS * 3), 3);
        puddleMeta.setUsage(THREE.DynamicDrawUsage);
        puddleGeo.setAttribute('aRippleMeta', puddleMeta);

        const puddleMat = new THREE.ShaderMaterial({
            uniforms: {
                uTime: { value: 0 },
                uTint: { value: new THREE.Color(0x88b4cc) }
            },
            vertexShader: [
                'attribute vec3 aRippleMeta;',
                'varying vec2 vUv;',
                'varying vec3 vMeta;',
                'void main() {',
                '  vUv = uv;',
                '  vMeta = aRippleMeta;',
                '  #ifdef USE_INSTANCING',
                '    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);',
                '  #else',
                '    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
                '  #endif',
                '}'
            ].join('\n'),
            fragmentShader: [
                'uniform float uTime;',
                'uniform vec3 uTint;',
                'varying vec2 vUv;',
                'varying vec3 vMeta;',
                'void main() {',
                '  vec2 p = vUv * 2.0 - 1.0;',
                '  float ang = atan(p.y, p.x);',
                '  float lobe = 0.14 * sin(ang * 3.0 + vMeta.y * 17.0) + 0.08 * cos(ang * 5.0 - vMeta.y * 11.0);',
                '  float r = length(p);',
                '  float edgeR = 0.78 + lobe;',
                '  if (r > edgeR) discard;',
                '  float stain = 1.0 - smoothstep(edgeR * 0.35, edgeR, r);',
                '  float cyc = fract(uTime * vMeta.x + vMeta.y);',
                '  float age = clamp(cyc / 0.42, 0.0, 1.0);',
                '  float activeRip = step(cyc, 0.42);',
                '  float ring1 = exp(-pow((r - age * 0.56) * 26.0, 2.0)) * (1.0 - smoothstep(0.18, 1.0, age)) * activeRip;',
                '  float age2 = clamp((cyc - 0.08) / 0.36, 0.0, 1.0);',
                '  float ring2 = exp(-pow((r - age2 * 0.40) * 28.0, 2.0)) * (1.0 - smoothstep(0.18, 1.0, age2)) * step(0.08, cyc) * step(cyc, 0.44) * 0.45;',
                '  float wetMode = vMeta.z;',
                '  float darkAlpha = mix(stain * 0.44, 0.0, wetMode);',
                '  float ripVal = (ring1 + ring2) * mix(0.28, 0.36, wetMode);',
                '  float alpha = clamp(darkAlpha + ripVal, 0.0, 0.58);',
                '  if (alpha < 0.01) discard;',
                '  float specSpot = smoothstep(0.55, 0.0, length(p - vec2(-0.16, 0.14))) * stain * 0.08;',
                '  vec3 wetStone = vec3(0.018, 0.024, 0.032) + uTint * specSpot;',
                '  vec3 glint = mix(uTint * 0.65, vec3(0.76, 0.88, 0.96), 0.55);',
                '  vec3 col = mix(wetStone, glint, clamp(ripVal * 2.2, 0.0, 1.0));',
                '  gl_FragColor = vec4(col, alpha);',
                '}'
            ].join('\n'),
            transparent: true,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -2
        });
        const puddleMesh = new THREE.InstancedMesh(puddleGeo, puddleMat, MAX_DRIPS);
        puddleMesh.name = 'AmbientWaterPuddles';
        puddleMesh.count = 0;
        puddleMesh.frustumCulled = false;
        puddleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        ecoGroup.add(puddleMesh);

        // 1b. Rock-Textured Ceiling Stalactites (matched to d3d.wallTex + damp dark slate tint, anchored near walls)
        const stalGeo = new THREE.ConeGeometry(0.115, 0.34, 7);
        stalGeo.rotateX(Math.PI);
        stalGeo.translate(0, -0.15, 0);
        const stalMat = createBudgetMaterial(d3d, {
            map: d3d.wallTex || null,
            normalMap: d3d.wallNormal || null,
            color: 0x3b4248,
            roughness: 0.42,
            metalness: 0.04
        });
        const stalMesh = new THREE.InstancedMesh(stalGeo, stalMat, MAX_DRIPS);
        stalMesh.name = 'AmbientCeilingStalactites';
        stalMesh.count = 0;
        stalMesh.frustumCulled = false;
        stalMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        ecoGroup.add(stalMesh);

        // 1c. Falling Motion-Blurred Water Streaks (vertical cylindrical billboard shader)
        const dripGeo = new THREE.PlaneGeometry(0.024, 0.24);
        const dripMat = new THREE.ShaderMaterial({
            uniforms: { uTint: { value: new THREE.Color(0xc4e8f8) } },
            vertexShader: [
                'varying vec2 vUv;',
                'void main() {',
                '  vUv = uv;',
                '  #ifdef USE_INSTANCING',
                '    vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
                '  #else',
                '    vec4 mvPos = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
                '  #endif',
                '  mvPos.xy += position.xy;',
                '  gl_Position = projectionMatrix * mvPos;',
                '}'
            ].join('\n'),
            fragmentShader: [
                'uniform vec3 uTint;',
                'varying vec2 vUv;',
                'void main() {',
                '  float xFade = 1.0 - smoothstep(0.0, 0.5, abs(vUv.x - 0.5));',
                '  float head = exp(-pow((vUv.y - 0.14) * 8.5, 2.0));',
                '  float tail = smoothstep(0.05, 0.20, vUv.y) * (1.0 - smoothstep(0.20, 0.98, vUv.y)) * 0.42;',
                '  float alpha = xFade * (head * 0.72 + tail);',
                '  if (alpha < 0.01) discard;',
                '  gl_FragColor = vec4(mix(uTint, vec3(1.0), head * 0.65), alpha);',
                '}'
            ].join('\n'),
            transparent: true,
            depthWrite: false
        });
        const dripMesh = new THREE.InstancedMesh(dripGeo, dripMat, MAX_DRIPS);
        dripMesh.name = 'AmbientWaterDrops';
        dripMesh.count = 0;
        dripMesh.frustumCulled = false;
        dripMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        ecoGroup.add(dripMesh);

        // 2. Painted Baseboard-Hugging Shadow Bugs (Q(1,0) of atlas)
        const bugGeo = setPlaneQuadrantUv(new THREE.PlaneGeometry(0.145, 0.145, 2, 2), 0.52, 0.52, 0.98, 0.98);
        bugGeo.rotateX(-Math.PI / 2);
        const bugMat = new THREE.MeshBasicMaterial({
            map: atlasTex,
            transparent: true,
            alphaTest: 0.08,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            color: 0xd8d0c8
        });
        const bugMesh = new THREE.InstancedMesh(bugGeo, bugMat, MAX_BUGS);
        bugMesh.name = 'AmbientScurryingBugs';
        bugMesh.count = 0;
        bugMesh.frustumCulled = false;
        bugMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        ecoGroup.add(bugMesh);

        // 3. Painted Wing-Fluttering Moths & Twilight Fireflies (Q(0,1) of atlas)
        const insectGeo = setPlaneQuadrantUv(new THREE.PlaneGeometry(0.12, 0.095, 6, 2), 0.02, 0.02, 0.48, 0.48);
        insectGeo.rotateX(-Math.PI / 2);
        const insectMeta = new THREE.InstancedBufferAttribute(new Float32Array(MAX_INSECTS * 2), 2);
        const insectCol = new THREE.InstancedBufferAttribute(new Float32Array(MAX_INSECTS * 3).fill(1.0), 3);
        insectMeta.setUsage(THREE.DynamicDrawUsage);
        insectCol.setUsage(THREE.DynamicDrawUsage);
        insectGeo.setAttribute('aInsectMeta', insectMeta);
        insectGeo.setAttribute('aInsectColor', insectCol);

        const insectMat = new THREE.ShaderMaterial({
            uniforms: { uTime: { value: 0 }, uMap: { value: atlasTex } },
            vertexShader: [
                'attribute vec2 aInsectMeta;',
                'attribute vec3 aInsectColor;',
                'uniform float uTime;',
                'varying vec2 vUv;',
                'varying vec3 vColor;',
                'varying float vGlow;',
                'void main() {',
                '  vUv = uv;',
                '  vColor = aInsectColor;',
                '  vGlow = aInsectMeta.y;',
                '  vec3 p = position;',
                '  float flap = sin(uTime * 34.0 + aInsectMeta.x * 41.0) * 1.15;',
                '  p.y += flap * abs(p.x) * 0.92;',
                '  #ifdef USE_INSTANCING',
                '    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);',
                '  #else',
                '    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);',
                '  #endif',
                '}'
            ].join('\n'),
            fragmentShader: [
                'uniform float uTime;',
                'uniform sampler2D uMap;',
                'varying vec2 vUv;',
                'varying vec3 vColor;',
                'varying float vGlow;',
                'void main() {',
                '  vec4 tex = texture2D(uMap, vUv);',
                '  if (tex.a < 0.08) discard;',
                '  float pulse = mix(0.88, 0.72 + 0.55 * sin(uTime * 4.2 + vColor.r * 23.0), vGlow);',
                '  gl_FragColor = vec4(tex.rgb * vColor * pulse, tex.a * mix(0.88, 0.96, vGlow));',
                '}'
            ].join('\n'),
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide
        });
        const insectMesh = new THREE.InstancedMesh(insectGeo, insectMat, MAX_INSECTS);
        insectMesh.name = 'AmbientBuzzingInsects';
        insectMesh.count = 0;
        insectMesh.frustumCulled = false;
        insectMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        ecoGroup.add(insectMesh);

        // 4. Cambered Feathered Flying Birds (Q(0,0) of atlas — zero boxes!)
        const birdGeo = setPlaneQuadrantUv(new THREE.PlaneGeometry(1.06, 0.62, 12, 2), 0.02, 0.52, 0.48, 0.98);
        birdGeo.rotateX(-Math.PI / 2);
        const birdPos = birdGeo.attributes.position;
        for (let vi = 0; vi < birdPos.count; vi++) {
            const bx = Math.abs(birdPos.getX(vi));
            birdPos.setY(vi, birdPos.getY(vi) + Math.sin(Math.min(1.0, bx / 0.53) * Math.PI * 0.85) * 0.045);
        }
        birdPos.needsUpdate = true;
        const birdMeta = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BIRDS * 2), 2);
        birdGeo.setAttribute('aBirdMeta', birdMeta);
        const birdMat = new THREE.ShaderMaterial({
            uniforms: { uTime: { value: 0 }, uMap: { value: atlasTex }, uTint: { value: new THREE.Color(0xc8d0dc) } },
            vertexShader: [
                'attribute vec2 aBirdMeta;',
                'uniform float uTime;',
                'varying vec2 vUv;',
                'void main() {',
                '  vUv = uv;',
                '  vec3 p = position;',
                '  float spanT = clamp(abs(p.x) * 1.9, 0.0, 1.0);',
                '  float cycle = uTime * aBirdMeta.y + aBirdMeta.x * 19.0;',
                '  float glideMix = smoothstep(-0.35, 0.55, sin(uTime * 0.38 + aBirdMeta.x * 11.0));',
                '  float amp = mix(0.18, 1.0, glideMix);',
                '  p.y += sin(cycle - spanT * 1.1) * amp * pow(spanT, 1.35) * 0.19;',
                '  #ifdef USE_INSTANCING',
                '    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);',
                '  #else',
                '    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);',
                '  #endif',
                '}'
            ].join('\n'),
            fragmentShader: [
                'uniform sampler2D uMap;',
                'uniform vec3 uTint;',
                'varying vec2 vUv;',
                'void main() {',
                '  vec4 tex = texture2D(uMap, vUv);',
                '  if (tex.a < 0.12) discard;',
                '  gl_FragColor = vec4(tex.rgb * uTint, tex.a);',
                '}'
            ].join('\n'),
            transparent: true,
            depthWrite: true,
            side: THREE.DoubleSide
        });
        const birdMesh = new THREE.InstancedMesh(birdGeo, birdMat, MAX_BIRDS);
        birdMesh.name = 'AmbientFlyingBirds';
        birdMesh.count = 0;
        birdMesh.frustumCulled = false;
        birdMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        ecoGroup.add(birdMesh);

        // 5. High Corner Gossamer Cobwebs (Q(1,1) of atlas)
        const webGeo = setPlaneQuadrantUv(new THREE.PlaneGeometry(0.95, 0.95, 4, 4), 0.52, 0.02, 0.98, 0.48);
        const webMat = new THREE.ShaderMaterial({
            uniforms: { uTime: { value: 0 }, uMap: { value: atlasTex } },
            vertexShader: [
                'uniform float uTime;',
                'varying vec2 vUv;',
                'void main() {',
                '  vUv = uv;',
                '  vec3 p = position;',
                '  float flex = (1.0 - uv.y) * smoothstep(0.5, 0.98, uv.x);',
                '  #ifdef USE_INSTANCING',
                '    vec4 wo = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
                '    float sd = fract(sin(dot(wo.xz, vec2(12.9898, 78.233))) * 43758.5453);',
                '    p.z += sin(uTime * 1.4 + sd * 14.0) * flex * 0.045;',
                '    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);',
                '  #else',
                '    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);',
                '  #endif',
                '}'
            ].join('\n'),
            fragmentShader: [
                'uniform sampler2D uMap;',
                'varying vec2 vUv;',
                'void main() {',
                '  vec4 tex = texture2D(uMap, vUv);',
                '  if (tex.a < 0.03) discard;',
                '  gl_FragColor = vec4(tex.rgb * 0.78, tex.a * 0.68);',
                '}'
            ].join('\n'),
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide
        });
        const webMesh = new THREE.InstancedMesh(webGeo, webMat, MAX_WEBS);
        webMesh.name = 'AmbientCornerCobwebs';
        webMesh.count = 0;
        webMesh.frustumCulled = false;
        webMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        ecoGroup.add(webMesh);

        // 6. Slanting Volumetric Light Shafts (striated dusty sunbeams & crypt vents)
        const shaftGeo = new THREE.PlaneGeometry(1.65, 5.8);
        const shaftMat = new THREE.ShaderMaterial({
            uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0xffe0a4) }, uOpacity: { value: 0.11 } },
            vertexShader: [
                'varying vec2 vUv;',
                'varying float vSeed;',
                'void main() {',
                '  vUv = uv;',
                '  #ifdef USE_INSTANCING',
                '    vec4 wo = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
                '    vSeed = fract(sin(dot(wo.xz, vec2(12.9898, 78.233))) * 43758.5453);',
                '    vec4 mv = modelViewMatrix * wo;',
                '  #else',
                '    vSeed = 0.5;',
                '    vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
                '  #endif',
                '  vec2 q = position.xy;',
                '  q.x += position.y * 0.34;',
                '  mv.xy += q;',
                '  gl_Position = projectionMatrix * mv;',
                '}'
            ].join('\n'),
            fragmentShader: [
                'uniform float uTime;',
                'uniform vec3 uColor;',
                'uniform float uOpacity;',
                'varying vec2 vUv;',
                'varying float vSeed;',
                'void main() {',
                '  float xEnv = pow(max(0.0, 1.0 - abs(vUv.x - 0.5) * 2.0), 1.65);',
                '  float yEnv = smoothstep(0.0, 0.28, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));',
                '  float rays = 0.72 + 0.28 * sin(vUv.x * 18.0 + vSeed * 9.0);',
                '  float dust = 0.80 + 0.20 * sin(vUv.y * 9.0 - uTime * 0.45 + vSeed * 12.0);',
                '  float a = xEnv * yEnv * rays * dust * uOpacity;',
                '  if (a < 0.004) discard;',
                '  gl_FragColor = vec4(uColor, a);',
                '}'
            ].join('\n'),
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending
        });
        const shaftMesh = new THREE.InstancedMesh(shaftGeo, shaftMat, MAX_SHAFTS);
        shaftMesh.name = 'AmbientLightShafts';
        shaftMesh.count = 0;
        shaftMesh.frustumCulled = false;
        shaftMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        ecoGroup.add(shaftMesh);

        // 7. Rising Torch & Hearth Embers (1-draw-call GPU particle shader anchored to sconces/lava)
        const emberGeo = new THREE.BufferGeometry();
        const emberPos = new Float32Array(MAX_EMBERS * 3);
        const emberSeed = new Float32Array(MAX_EMBERS);
        emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
        emberGeo.setAttribute('aSeed', new THREE.BufferAttribute(emberSeed, 1));
        emberGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
        const emberMat = new THREE.ShaderMaterial({
            uniforms: { uTime: { value: 0 }, uColorHot: { value: new THREE.Color(0xffcf6e) }, uColorCool: { value: new THREE.Color(0xe64818) } },
            vertexShader: [
                'attribute float aSeed;',
                'uniform float uTime;',
                'varying float vLife;',
                'void main() {',
                '  float cyc = fract(uTime * (0.34 + fract(aSeed * 7.3) * 0.22) + aSeed);',
                '  vLife = cyc;',
                '  vec3 p = position;',
                '  float swirl = cyc * 6.283 + aSeed * 19.0;',
                '  p.x += sin(swirl) * (0.06 + cyc * 0.26);',
                '  p.z += cos(swirl * 1.15) * (0.06 + cyc * 0.26);',
                '  p.y += cyc * 1.45;',
                '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
                '  float dist = max(1.0, -mv.z);',
                '  gl_PointSize = clamp((1.0 - cyc * 0.55) * 24.0 / dist, 1.5, 5.5);',
                '  gl_Position = projectionMatrix * mv;',
                '}'
            ].join('\n'),
            fragmentShader: [
                'uniform vec3 uColorHot;',
                'uniform vec3 uColorCool;',
                'varying float vLife;',
                'void main() {',
                '  float d = length(gl_PointCoord - vec2(0.5));',
                '  float core = 1.0 - smoothstep(0.05, 0.5, d);',
                '  float fade = smoothstep(0.0, 0.14, vLife) * (1.0 - smoothstep(0.45, 1.0, vLife));',
                '  float a = core * fade * 0.88;',
                '  if (a < 0.01) discard;',
                '  gl_FragColor = vec4(mix(uColorHot, uColorCool, vLife), a);',
                '}'
            ].join('\n'),
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending
        });
        const emberPoints = new THREE.Points(emberGeo, emberMat);
        emberPoints.name = 'AmbientTorchEmbers';
        emberPoints.frustumCulled = false;
        emberPoints.visible = false;
        ecoGroup.add(emberPoints);

        // 8. Low Floor Cold Draft Wisps (PoE crypt/town rolling wisps)
        const draftGeo = new THREE.PlaneGeometry(3.6, 3.6);
        draftGeo.rotateX(-Math.PI / 2);
        const draftMat = new THREE.ShaderMaterial({
            uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0x88a4be) }, uOpacity: { value: 0.075 } },
            vertexShader: [
                'varying vec2 vUv;',
                'varying float vSeed;',
                'void main() {',
                '  vUv = uv;',
                '  #ifdef USE_INSTANCING',
                '    vec4 wo = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
                '    vSeed = fract(sin(dot(wo.xz, vec2(12.9898, 78.233))) * 43758.5453);',
                '    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);',
                '  #else',
                '    vSeed = 0.5;',
                '    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
                '  #endif',
                '}'
            ].join('\n'),
            fragmentShader: [
                'uniform float uTime;',
                'uniform vec3 uColor;',
                'uniform float uOpacity;',
                'varying vec2 vUv;',
                'varying float vSeed;',
                'void main() {',
                '  vec2 p = vUv * 2.0 - 1.0;',
                '  float rad = 1.0 - smoothstep(0.15, 0.96, length(p));',
                '  if (rad <= 0.005) discard;',
                '  float t = uTime * 0.42 + vSeed * 15.0;',
                '  float n1 = sin(p.x * 3.1 + t) * cos(p.y * 2.7 - t * 0.7);',
                '  float n2 = sin((p.x + p.y) * 4.8 - t * 1.1) * 0.5;',
                '  float wisp = clamp(0.45 + 0.35 * n1 + 0.25 * n2, 0.0, 1.0);',
                '  float a = rad * rad * wisp * uOpacity;',
                '  if (a < 0.005) discard;',
                '  gl_FragColor = vec4(uColor, a);',
                '}'
            ].join('\n'),
            transparent: true,
            depthWrite: false
        });
        const draftMesh = new THREE.InstancedMesh(draftGeo, draftMat, MAX_DRAFTS);
        draftMesh.name = 'AmbientGroundDrafts';
        draftMesh.count = 0;
        draftMesh.frustumCulled = false;
        draftMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        ecoGroup.add(draftMesh);

        // 9. Outdoor Wind-Swept Leaves & Blossoms (soft diamond leaf cards)
        const leafGeo = new THREE.BufferGeometry();
        leafGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
            0.0, 0.0, -0.036,
            0.020, 0.005, 0.0,
            0.0, 0.0,  0.036,
           -0.020, 0.005, 0.0
        ]), 3));
        leafGeo.setIndex([0, 1, 2, 0, 2, 3]);
        const leafCol = new THREE.InstancedBufferAttribute(new Float32Array(MAX_LEAVES * 3).fill(1.0), 3);
        leafCol.setUsage(THREE.DynamicDrawUsage);
        leafGeo.setAttribute('aLeafColor', leafCol);
        const leafMat = new THREE.ShaderMaterial({
            vertexShader: [
                'attribute vec3 aLeafColor;',
                'varying vec3 vColor;',
                'void main() {',
                '  vColor = aLeafColor;',
                '  #ifdef USE_INSTANCING',
                '    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);',
                '  #else',
                '    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
                '  #endif',
                '}'
            ].join('\n'),
            fragmentShader: [
                'varying vec3 vColor;',
                'void main() { gl_FragColor = vec4(vColor, 0.68); }'
            ].join('\n'),
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide
        });
        const leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, MAX_LEAVES);
        leafMesh.name = 'AmbientWindLeaves';
        leafMesh.count = 0;
        leafMesh.frustumCulled = false;
        leafMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        ecoGroup.add(leafMesh);

        d3d._ambientEcology = {
            atlasTex,
            puddleGeo, puddleMat, puddleMesh, puddleMeta,
            stalGeo, stalMat, stalMesh,
            dripGeo, dripMat, dripMesh,
            bugGeo, bugMat, bugMesh,
            insectGeo, insectMat, insectMesh, insectMeta, insectCol,
            birdGeo, birdMat, birdMesh, birdMeta,
            webGeo, webMat, webMesh,
            shaftGeo, shaftMat, shaftMesh,
            emberGeo, emberMat, emberPoints, emberPos, emberSeed,
            draftGeo, draftMat, draftMesh,
            leafGeo, leafMat, leafMesh, leafCol,
            drips: [],
            bugs: [],
            insects: [],
            birds: [],
            leaves: [],
            emberCount: 0,
            dummy: new THREE.Object3D()
        };
        return d3d._ambientEcology;
    }

    function ecoHash(x, y, salt) {
        let h = ((x * 73856093) ^ (y * 19349663) ^ ((salt || 1) * 83492791)) >>> 0;
        h ^= h >>> 13;
        h = (Math.imul(h, 0x5bd1e995)) >>> 0;
        return (h ^ (h >>> 15)) >>> 0;
    }

    let _cachedReducedMotionStorage = null;
    let _storageListenerBound = false;
    function readReducedMotionStorage() {
        if (_cachedReducedMotionStorage === null) {
            try {
                _cachedReducedMotionStorage = (typeof localStorage !== 'undefined' && localStorage.getItem('yasd3d_reduced_motion') === 'on');
            } catch (_) {
                _cachedReducedMotionStorage = false;
            }
        }
        if (!_storageListenerBound && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
            _storageListenerBound = true;
            window.addEventListener('storage', (ev) => {
                if (!ev || ev.key === 'yasd3d_reduced_motion' || ev.key === null) {
                    try { _cachedReducedMotionStorage = (typeof localStorage !== 'undefined' && localStorage.getItem('yasd3d_reduced_motion') === 'on'); } catch (_) { _cachedReducedMotionStorage = false; }
                }
            });
        }
        return Boolean(_cachedReducedMotionStorage);
    }

    function isEcologyPaused() {
        if (prefersReducedMotion()) return true;
        try {
            if (typeof document !== 'undefined' && document.documentElement && document.documentElement.classList.contains('yasd-reduced-motion')) return true;
        } catch (_) {}
        return readReducedMotionStorage();
    }

    function syncAmbientEcology(d3d, map, w, h, frame, outdoors) {
        if (!d3d || !map || !d3d.scene) return;
        const sys = ensureAmbientEcology(d3d);
        if (!sys) return;

        if (sys.stalMat && d3d.wallTex && sys.stalMat.map !== d3d.wallTex) {
            sys.stalMat.map = d3d.wallTex;
            sys.stalMat.normalMap = d3d.wallNormal || null;
            sys.stalMat.needsUpdate = true;
        }

        const reduced = isEcologyPaused();
        const lowTier = Boolean(d3d.renderBudget && (d3d.renderBudget.tier === 'phone' || d3d.renderBudget.gpuTier === 'mobile-saver'));
        const isDiorama = Boolean(frame && frame._isMenuDiorama);
        if (reduced || isDiorama) {
            d3d._hasActiveAmbientEcology = false;
            for (const mk of ['puddleMesh', 'stalMesh', 'dripMesh', 'bugMesh', 'insectMesh', 'birdMesh', 'webMesh', 'shaftMesh', 'draftMesh', 'leafMesh']) {
                if (sys[mk]) { sys[mk].count = 0; sys[mk].visible = false; }
            }
            sys.emberPoints.visible = false;
            return;
        }

        const cs = d3d.cellSize || 2.0;
        const px = Number(frame && frame.player && frame.player.x || 0);
        const py = Number(frame && frame.player && frame.player.y || 0);
        const realm = String(d3d.realm || (frame && frame.realm) || 'angband').toLowerCase();
        const isNight = Boolean(frame && (frame.is_night || (frame.player && frame.player.is_night)));
        const biomeId = String((d3d.currentBiome && d3d.currentBiome.id) || '');
        const dryVolcanic = /volcanic|forge|lava/.test(biomeId) || (realm === 'ryod' && biomeId === 'ryod_volcanic_forge');
        const ceilY = Math.max(2.6, (d3d.wallHeight || 3.4) - 0.14);
        const ecoDepth = Number(frame && frame.player && frame.player.depth || 0);
        const evalTileCeilY = (tx, ty) => {
            if (!outdoors && typeof d3d._evalIndoorCeilH === 'function') {
                const hTile = d3d._evalIndoorCeilH(map, w, h, tx, ty, ecoDepth);
                if (hTile > 2.2) return hTile - 0.10;
            }
            return ceilY;
        };

        const y0 = Math.max(2, py - 14), y1 = Math.min(h - 3, py + 14);
        const x0 = Math.max(2, px - 14), x1 = Math.min(w - 3, px + 14);

        const dripCands = [];
        const waterCands = [];
        const lavaEmbers = [];
        const wallCreviceBugs = [];
        const cornerWebs = [];
        const stairShafts = [];
        const floorSpots = [];
        const foliageAnchors = [];

        const getFeat = typeof d3d.getFeatAt === 'function' ? (gx, gy) => d3d.getFeatAt(map, gx, gy) : () => 0;
        const getFlag = typeof d3d.getFlagAt === 'function' ? (gx, gy) => d3d.getFlagAt(map, gx, gy) : () => 0;
        const isWalkableFloor = (f) => f === 1 || f === 41 || (outdoors && (f === 26 || f === 27 || f === 42));
        const isWallFeat = (nf) => (nf >= 15 && nf <= 22) || nf === 30 || (nf >= 7 && nf <= 14);
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

        for (let y = y0; y <= y1; y++) {
            for (let x = x0; x <= x1; x++) {
                const flag = getFlag(x, y);
                const known = (flag & 0x1) !== 0 || (flag & 0x2) !== 0;
                if (!known && !outdoors) continue;
                const f = getFeat(x, y);
                const hVal = ecoHash(x, y, 29);

                if (f === 28 || f === 29 || f === 31 || f === 44) {
                    waterCands.push({ x, y, f, h: hVal });
                    foliageAnchors.push({ x: x * cs, y: 0.45, z: y * cs, glow: isNight || !outdoors, h: hVal });
                } else if (!outdoors && (f === 23 || f === 82 || f === 83 || f === 60)) {
                    lavaEmbers.push({ x: x * cs, y: 0.16, z: y * cs, h: hVal });
                } else if ((f === 5 || (realm === 'silq' && f === 25)) && !outdoors) {
                    stairShafts.push({ x: x * cs, z: y * cs, sunlight: f === 25 });
                } else if (outdoors && (f === 25 || f === 42)) {
                    foliageAnchors.push({
                        x: x * cs + (((hVal >> 4) % 100) / 100 - 0.5) * 0.9,
                        y: f === 25 ? 1.3 : 0.72,
                        z: y * cs + (((hVal >> 11) % 100) / 100 - 0.5) * 0.9,
                        glow: true,
                        h: hVal
                    });
                } else if (isWalkableFloor(f)) {
                    floorSpots.push({ x, y, h: hVal });
                    const nWallVecs = [];
                    for (let di = 0; di < 4; di++) {
                        const [dx, dy] = dirs[di];
                        if (isWallFeat(getFeat(x + dx, y + dy))) nWallVecs.push([dx, dy]);
                    }
                    // Bugs strictly hug shadowed wall baseboards & rubble crevices
                    if (nWallVecs.length > 0 && (hVal % 9 === 0) && !(x === px && y === py)) {
                        const [wxDir, wzDir] = nWallVecs[hVal % nWallVecs.length];
                        const perpX = wzDir !== 0 ? 1 : 0;
                        const perpZ = wxDir !== 0 ? 1 : 0;
                        const baseOff = 0.76; // hug within ~0.24m of wall face
                        const sx = x * cs + wxDir * baseOff;
                        const sz = y * cs + wzDir * baseOff;
                        // Slide along the wall baseboard corridor if neighboring cell along perp is walkable
                        const slideSign = (hVal & 8) ? 1 : -1;
                        const nx = x + perpX * slideSign;
                        const ny = y + perpZ * slideSign;
                        const canSlide = isWalkableFloor(getFeat(nx, ny));
                        const ex = canSlide ? (nx * cs + wxDir * baseOff) : (sx + perpX * 0.42 * slideSign);
                        const ez = canSlide ? (ny * cs + wzDir * baseOff) : (sz + perpZ * 0.42 * slideSign);
                        wallCreviceBugs.push({ ax: sx, az: sz, ex, ez, h: hVal });
                    }
                    // Corner Cobwebs tucked flush into upper dungeon L-corners
                    if (!outdoors && nWallVecs.length >= 2 && (hVal % 3 === 0)) {
                        const hasN = isWallFeat(getFeat(x, y - 1));
                        const hasS = isWallFeat(getFeat(x, y + 1));
                        const hasE = isWallFeat(getFeat(x + 1, y));
                        const hasW = isWallFeat(getFeat(x - 1, y));
                        let cxDir = 0, czDir = 0;
                        if (hasN && hasE) { cxDir = 1; czDir = -1; }
                        else if (hasE && hasS) { cxDir = 1; czDir = 1; }
                        else if (hasS && hasW) { cxDir = -1; czDir = 1; }
                        else if (hasW && hasN) { cxDir = -1; czDir = -1; }
                        if (cxDir !== 0 && czDir !== 0) {
                            const yaw = Math.atan2(-cxDir, -czDir);
                            cornerWebs.push({
                                gx: x, gy: y,
                                x: x * cs + cxDir * 0.62,
                                z: y * cs + czDir * 0.62,
                                yaw,
                                h: hVal
                            });
                        }
                    }
                    if (!outdoors && !dryVolcanic && f === 1) {
                        if (nWallVecs.length > 0 && (hVal % 11 === 0)) {
                            dripCands.push({ x, y, prio: 1, wallDir: nWallVecs[0] || [0, 0], h: hVal });
                        } else if (waterCands.length > 0 || (hVal % 23 === 0)) {
                            dripCands.push({ x, y, prio: 2, wallDir: nWallVecs[0] || [0, 0], h: hVal, needWaterCheck: true });
                        }
                    }
                    if ((f === 26 || f === 27 || f === 41 || f === 42) && (hVal % 7 === 0)) {
                        foliageAnchors.push({ x: x * cs, y: 0.52, z: y * cs, glow: isNight || !outdoors, h: hVal });
                    }
                }
            }
        }

        // 1. Anchored Ceiling Stalactites, Water Streaks & Dark Glossy Seepage Puddles
        sys.drips.length = 0;
        const dripPool = [];
        const dripCap = lowTier ? 8 : MAX_DRIPS;
        for (let i = 0; i < waterCands.length && dripPool.length < Math.min(8, dripCap); i++) {
            const wc = waterCands[i];
            if (wc.h % 2 === 0 || waterCands.length <= 6) {
                dripPool.push({ x: wc.x, y: wc.y, f: wc.f, wetMode: 1.0, h: wc.h, scale: wc.f === 44 ? 0.54 : 0.76, hasStal: false });
            }
        }
        const filteredDripCands = [];
        for (let i = 0; i < dripCands.length; i++) {
            const dc = dripCands[i];
            const nearW = waterCands.some((wc) => Math.abs(wc.x - dc.x) <= 2 && Math.abs(wc.y - dc.y) <= 2);
            if (nearW) { dc.prio = 0; filteredDripCands.push(dc); }
            else if (!dc.needWaterCheck) { filteredDripCands.push(dc); }
        }
        filteredDripCands.sort((a, b) => a.prio - b.prio || (a.h - b.h));
        for (let i = 0; i < filteredDripCands.length && dripPool.length < dripCap; i++) {
            const dc = filteredDripCands[i];
            dripPool.push({ x: dc.x, y: dc.y, wetMode: 0.0, wallDir: dc.wallDir || [0, 0], h: dc.h, scale: 0.62 + ((dc.h % 35) / 100), hasStal: !outdoors });
        }

        const dummy = sys.dummy;
        let stalCount = 0;
        for (let i = 0; i < dripPool.length; i++) {
            const dp = dripPool[i];
            const tileCeilY = evalTileCeilY(dp.x, dp.y);
            const wd = dp.wallDir || [0, 0];
            const ox = wd[0] !== 0 ? (wd[0] * 0.62) : ((((dp.h >> 3) % 100) / 100 - 0.5) * 0.62);
            const oz = wd[1] !== 0 ? (wd[1] * 0.62) : ((((dp.h >> 10) % 100) / 100 - 0.5) * 0.62);
            const wx = dp.x * cs + ox;
            const wz = dp.y * cs + oz;
            const freq = 0.22 + ((dp.h >> 17) % 18) * 0.015;
            const phase = ((dp.h & 0xff) / 255);
            const dropStartY = dp.hasStal ? (tileCeilY - 0.36) : (outdoors ? 2.6 : tileCeilY);
            const hasDrop = (!outdoors) || (dp.wetMode > 0.5 && dp.f !== 44 && (dp.h % 3 === 0));
            sys.drips.push({ wx, wz, ceilY: dropStartY, freq, phase, hasDrop });

            if (dp.hasStal && stalCount < MAX_DRIPS) {
                dummy.position.set(wx, tileCeilY + 0.04, wz);
                dummy.rotation.set(((dp.h % 5) - 2) * 0.03, phase * 6.283, (((dp.h >> 4) % 5) - 2) * 0.03);
                const ss = 0.72 + ((dp.h >> 6) % 40) * 0.012;
                dummy.scale.set(ss, ss * 1.15, ss);
                dummy.updateMatrix();
                sys.stalMesh.setMatrixAt(stalCount++, dummy.matrix);
            }
            dummy.position.set(wx, dp.wetMode > 0.5 ? 0.025 : 0.015, wz);
            dummy.rotation.set(0, phase * 6.283, 0);
            dummy.scale.set(dp.scale, 1.0, dp.scale);
            dummy.updateMatrix();
            sys.puddleMesh.setMatrixAt(i, dummy.matrix);
            sys.puddleMeta.setXYZ(i, freq, phase, dp.wetMode);
        }
        sys.stalMesh.count = stalCount;
        sys.stalMesh.visible = stalCount > 0;
        sys.stalMesh.instanceMatrix.needsUpdate = true;
        sys.puddleMesh.count = dripPool.length;
        sys.puddleMesh.visible = dripPool.length > 0;
        sys.puddleMesh.instanceMatrix.needsUpdate = true;
        sys.puddleMeta.needsUpdate = true;
        sys.dripMesh.count = sys.drips.length;
        sys.dripMesh.visible = sys.drips.length > 0;

        // 2. Shadow-Hugging Crevice Bugs
        sys.bugs.length = 0;
        const bugCap = lowTier ? 4 : MAX_BUGS;
        for (let i = 0; i < wallCreviceBugs.length && sys.bugs.length < bugCap; i++) {
            const bg = wallCreviceBugs[i];
            sys.bugs.push({
                ax: bg.ax, az: bg.az,
                cx: bg.ex, cz: bg.ez,
                speed: 0.28 + ((bg.h >> 12) % 20) * 0.014,
                seed: ((bg.h & 0x3ff) / 1024) * 6.283185,
                scale: 0.72 + ((bg.h >> 18) % 35) * 0.01
            });
        }
        sys.bugMesh.count = sys.bugs.length;
        sys.bugMesh.visible = sys.bugs.length > 0;

        // 3. Corner Gossamer Cobwebs (dungeons only)
        let webCount = 0;
        if (!outdoors) {
            const webCap = lowTier ? 14 : MAX_WEBS;
            for (let i = 0; i < cornerWebs.length && webCount < webCap; i++) {
                const cw = cornerWebs[i];
                const sc = 0.78 + ((cw.h >> 6) % 28) * 0.01;
                const webCeilY = evalTileCeilY(cw.gx, cw.gy);
                dummy.position.set(cw.x, webCeilY - 0.42 * sc, cw.z);
                dummy.rotation.set(0, cw.yaw, 0);
                dummy.scale.set(sc, sc, sc);
                dummy.updateMatrix();
                sys.webMesh.setMatrixAt(webCount++, dummy.matrix);
            }
        }
        sys.webMesh.count = webCount;
        sys.webMesh.visible = webCount > 0;
        sys.webMesh.instanceMatrix.needsUpdate = true;

        // 4. Lantern & Foliage Fluttering Insects / Fireflies
        sys.insects.length = 0;
        const sconceList = outdoors ? (d3d._townLanternSconces || []) : (d3d._activeWallSconces || []);
        const insectAnchors = [];
        for (let i = 0; i < sconceList.length && insectAnchors.length < 10; i++) {
            const sc = sconceList[i];
            if (!sc) continue;
            const sx = Number.isFinite(sc.mountX) ? sc.mountX : sc.x;
            const sy = Number.isFinite(sc.mountY) ? sc.mountY : (Number.isFinite(sc.y) ? sc.y : 1.85);
            const sz = Number.isFinite(sc.mountZ) ? sc.mountZ : sc.z;
            if (Number.isFinite(sx) && Number.isFinite(sz)) {
                insectAnchors.push({ x: sx, y: Math.min(2.2, sy + 0.12), z: sz, glow: true, h: i * 97 + 13 });
            }
        }
        for (let i = 0; i < foliageAnchors.length && insectAnchors.length < MAX_INSECTS; i++) {
            insectAnchors.push(foliageAnchors[i]);
        }
        const insCap = Math.min(lowTier ? 6 : MAX_INSECTS, insectAnchors.length * 2);
        for (let i = 0; i < insCap && insectAnchors.length > 0; i++) {
            const a = insectAnchors[i % insectAnchors.length];
            const seed = (((a.h + i * 313) & 0xfff) / 4096);
            const isGlow = Boolean(a.glow) ? 1.0 : 0.0;
            sys.insects.push({
                ax: a.x, ay: a.y, az: a.z,
                rx: 0.22 + (i % 5) * 0.08,
                ry: 0.14 + (i % 4) * 0.05,
                rz: 0.24 + ((i + 2) % 5) * 0.07,
                f1: 1.7 + (i % 7) * 0.35,
                f2: 2.1 + ((i + 3) % 6) * 0.38,
                phase: seed * 6.283185
            });
            sys.insectMeta.setXY(i, seed, isGlow);
            if (isGlow > 0.5) {
                if (realm === 'brogue' || realm === 'nethack') sys.insectCol.setXYZ(i, 0.56, 0.94, 0.78);
                else if (realm === 'ryod' || realm === 'frogcomposband') sys.insectCol.setXYZ(i, 0.80, 0.66, 0.98);
                else sys.insectCol.setXYZ(i, 1.0, 0.88, 0.54);
            } else {
                sys.insectCol.setXYZ(i, 0.78, 0.74, 0.66);
            }
        }
        sys.insectMesh.count = sys.insects.length;
        sys.insectMesh.visible = sys.insects.length > 0;
        sys.insectMeta.needsUpdate = true;
        sys.insectCol.needsUpdate = true;

        // 5. Outdoor Soaring Feathered Birds (swept gull/raven arcs across town & wilderness skies)
        sys.birds.length = 0;
        if (outdoors) {
            if (d3d._skyBirdsMesh) d3d._skyBirdsMesh.visible = false;
            const centerX = px * cs;
            const centerZ = py * cs;
            const birdCap = lowTier ? 2 : MAX_BIRDS;
            for (let i = 0; i < birdCap; i++) {
                const radX = 16.0 + (i % 3) * 6.5;
                const radZ = 14.0 + ((i + 1) % 3) * 5.5;
                const alt = 12.5 + (i % 3) * 2.2;
                const spd = (i % 2 === 0 ? 1 : -1) * (0.085 + (i % 3) * 0.018);
                const phase = (i / birdCap) * 6.283185;
                sys.birds.push({ cx: centerX, cz: centerZ, radX, radZ, alt, spd, phase, scale: 0.72 + (i % 3) * 0.14 });
                sys.birdMeta.setXY(i, (i + 1) / birdCap, 6.4 + (i % 3) * 0.9);
            }
            sys.birdMesh.count = sys.birds.length;
            sys.birdMesh.visible = true;
            sys.birdMeta.needsUpdate = true;
            if (sys.birdMat.uniforms && sys.birdMat.uniforms.uTint) {
                sys.birdMat.uniforms.uTint.value.setHex(isNight ? 0x5c687c : 0xd0d8e4);
            }
        } else {
            sys.birdMesh.count = 0;
            sys.birdMesh.visible = false;
        }

        // 6. Slanting Volumetric Light Shafts (town plazas & dungeon stair fissures)
        let shaftCount = 0;
        const shaftCap = lowTier ? 5 : MAX_SHAFTS;
        if (outdoors && !isNight && floorSpots.length > 0) {
            const stride = Math.max(1, Math.floor(floorSpots.length / shaftCap));
            for (let i = 0; i < floorSpots.length && shaftCount < shaftCap; i += stride) {
                const fs = floorSpots[i];
                dummy.position.set(fs.x * cs, 2.9, fs.y * cs);
                dummy.rotation.set(0, 0, 0);
                dummy.scale.set(1.0, 1.0, 1.0);
                dummy.updateMatrix();
                sys.shaftMesh.setMatrixAt(shaftCount++, dummy.matrix);
            }
            if (sys.shaftMat.uniforms) {
                sys.shaftMat.uniforms.uColor.value.setHex((REALM_TOWN_SKIES[realm] || REALM_TOWN_SKIES.angband).sun);
                sys.shaftMat.uniforms.uOpacity.value = 0.095;
            }
        } else if (!outdoors && stairShafts.length > 0) {
            for (let i = 0; i < stairShafts.length && shaftCount < shaftCap; i++) {
                const st = stairShafts[i];
                dummy.position.set(st.x, 2.5, st.z);
                dummy.rotation.set(0, 0, 0);
                dummy.scale.set(0.95, 0.95, 0.95);
                dummy.updateMatrix();
                sys.shaftMesh.setMatrixAt(shaftCount++, dummy.matrix);
            }
            if (sys.shaftMat.uniforms) {
                sys.shaftMat.uniforms.uColor.value.setHex(stairShafts[0].sunlight ? 0xb8d4f0 : 0x8eb8dc);
                sys.shaftMat.uniforms.uOpacity.value = 0.09;
            }
        }
        sys.shaftMesh.count = shaftCount;
        sys.shaftMesh.visible = shaftCount > 0;
        sys.shaftMesh.instanceMatrix.needsUpdate = true;

        // 7. Rising Torch & Forge Embers
        const emberSources = [];
        for (let i = 0; i < sconceList.length; i++) {
            const sc = sconceList[i];
            if (!sc) continue;
            const sx = Number.isFinite(sc.mountX) ? sc.mountX : sc.x;
            const sy = Number.isFinite(sc.mountY) ? sc.mountY : (Number.isFinite(sc.y) ? sc.y : 1.75);
            const sz = Number.isFinite(sc.mountZ) ? sc.mountZ : sc.z;
            if (Number.isFinite(sx) && Number.isFinite(sz)) emberSources.push({ x: sx, y: sy, z: sz });
        }
        for (let i = 0; i < lavaEmbers.length && emberSources.length < 18; i++) emberSources.push(lavaEmbers[i]);
        let emCount = 0;
        const emCap = lowTier ? 10 : MAX_EMBERS;
        for (let i = 0; i < emCap && emberSources.length > 0; i++) {
            const src = emberSources[i % emberSources.length];
            sys.emberPos[emCount * 3] = src.x;
            sys.emberPos[emCount * 3 + 1] = src.y;
            sys.emberPos[emCount * 3 + 2] = src.z;
            sys.emberSeed[emCount] = ((i * 0.6180339887) % 1.0);
            emCount++;
        }
        sys.emberCount = emCount;
        sys.emberGeo.setDrawRange(0, emCount);
        sys.emberGeo.attributes.position.needsUpdate = true;
        sys.emberGeo.attributes.aSeed.needsUpdate = true;
        sys.emberPoints.visible = emCount > 0;

        // 8. Low Floor Rolling Cold Draft Wisps
        let draftCount = 0;
        const draftCap = lowTier ? 0 : MAX_DRAFTS;
        if (floorSpots.length > 0 && (!outdoors || isNight || realm === 'silq' || realm === 'brogue')) {
            const stride = Math.max(1, Math.floor(floorSpots.length / draftCap));
            for (let i = 0; i < floorSpots.length && draftCount < draftCap; i += stride) {
                const fs = floorSpots[i];
                dummy.position.set(fs.x * cs, 0.08, fs.y * cs);
                dummy.rotation.set(0, ((fs.h & 0xff) / 255) * 6.283, 0);
                dummy.scale.set(0.95, 1.0, 0.95);
                dummy.updateMatrix();
                sys.draftMesh.setMatrixAt(draftCount++, dummy.matrix);
            }
            if (sys.draftMat.uniforms) {
                sys.draftMat.uniforms.uColor.value.setHex(
                    realm === 'brogue' ? 0x5ab8b0 : (realm === 'ryod' ? 0x9b7cc4 : 0x8498b0)
                );
                sys.draftMat.uniforms.uOpacity.value = outdoors ? 0.035 : 0.05;
            }
        }
        sys.draftMesh.count = draftCount;
        sys.draftMesh.visible = draftCount > 0;
        sys.draftMesh.instanceMatrix.needsUpdate = true;

        // 9. Outdoor Wind-Swept Leaves & Sakura Petals
        sys.leaves.length = 0;
        if (outdoors) {
            const leafCap = lowTier ? 4 : MAX_LEAVES;
            for (let i = 0; i < leafCap; i++) {
                sys.leaves.push({
                    ox: ((i * 37) % 100) / 100 * 26.0 - 13.0,
                    oz: ((i * 61) % 100) / 100 * 26.0 - 13.0,
                    alt: 0.8 + ((i * 29) % 100) / 100 * 3.8,
                    spd: 0.42 + (i % 4) * 0.10,
                    phase: i * 1.37
                });
                if (realm === 'hengband') sys.leafCol.setXYZ(i, 0.95, 0.68, 0.78);
                else if (realm === 'brogue' || realm === 'silq') sys.leafCol.setXYZ(i, 0.56, 0.72, 0.46);
                else sys.leafCol.setXYZ(i, 0.72 + (i % 3) * 0.08, 0.46 + (i % 2) * 0.12, 0.24);
            }
            sys.leafMesh.count = sys.leaves.length;
            sys.leafMesh.visible = true;
            sys.leafCol.needsUpdate = true;
        } else {
            sys.leafMesh.count = 0;
            sys.leafMesh.visible = false;
        }

        d3d._hasActiveAmbientEcology = true;
    }

    function tickAmbientEcology(d3d, timeSec) {
        const sys = d3d && d3d._ambientEcology;
        if (!sys || isEcologyPaused()) return;

        const t = Number(timeSec) || 0;
        const dummy = sys.dummy;

        if (sys.puddleMesh.visible && sys.puddleMat.uniforms && sys.puddleMat.uniforms.uTime) {
            sys.puddleMat.uniforms.uTime.value = t;
        }
        if (sys.webMesh.visible && sys.webMat.uniforms && sys.webMat.uniforms.uTime) {
            sys.webMat.uniforms.uTime.value = t;
        }
        if (sys.shaftMesh.visible && sys.shaftMat.uniforms && sys.shaftMat.uniforms.uTime) {
            sys.shaftMat.uniforms.uTime.value = t;
        }
        if (sys.draftMesh.visible && sys.draftMat.uniforms && sys.draftMat.uniforms.uTime) {
            sys.draftMat.uniforms.uTime.value = t;
        }
        if (sys.emberPoints.visible && sys.emberMat.uniforms && sys.emberMat.uniforms.uTime) {
            sys.emberMat.uniforms.uTime.value = t;
        }

        if (sys.dripMesh.visible && sys.drips.length > 0) {
            for (let i = 0; i < sys.drips.length; i++) {
                const dr = sys.drips[i];
                if (!dr.hasDrop) {
                    dummy.position.set(dr.wx, -10, dr.wz);
                    dummy.scale.set(0.001, 0.001, 0.001);
                    dummy.updateMatrix();
                    sys.dripMesh.setMatrixAt(i, dummy.matrix);
                    continue;
                }
                const cyc = (t * dr.freq + dr.phase) % 1.0;
                if (cyc < 0.25) {
                    const swell = 0.25 + (cyc / 0.25) * 0.65;
                    dummy.position.set(dr.wx, dr.ceilY, dr.wz);
                    dummy.rotation.set(0, 0, 0);
                    dummy.scale.set(swell, swell * 0.45, swell);
                } else {
                    const fall = (cyc - 0.25) / 0.75;
                    const y = dr.ceilY - (fall * fall) * (dr.ceilY - 0.05);
                    dummy.position.set(dr.wx, y, dr.wz);
                    dummy.rotation.set(0, 0, 0);
                    dummy.scale.set(1.0, 0.65 + fall * 1.15, 1.0);
                }
                dummy.updateMatrix();
                sys.dripMesh.setMatrixAt(i, dummy.matrix);
            }
            sys.dripMesh.instanceMatrix.needsUpdate = true;
        }

        if (sys.bugMesh.visible && sys.bugs.length > 0) {
            for (let i = 0; i < sys.bugs.length; i++) {
                const b = sys.bugs[i];
                const cyc = (t * b.speed + b.seed) % 2.0;
                const ping = cyc <= 1.0 ? cyc : (2.0 - cyc);
                // Nervous burst-freeze along baseboard shadow paths
                const seg = ping * 4.0;
                const segIdx = Math.floor(seg);
                const segFrac = seg - segIdx;
                const moving = segFrac < 0.48;
                const step = moving ? (segFrac / 0.48) : 1.0;
                const u = (segIdx + (step * step * (3.0 - 2.0 * step))) / 4.0;
                const x = b.ax + (b.cx - b.ax) * u;
                const z = b.az + (b.cz - b.az) * u;
                const sign = cyc <= 1.0 ? 1.0 : -1.0;
                const yaw = Math.atan2((b.cx - b.ax) * sign, (b.cz - b.az) * sign) + (moving ? Math.sin(t * 28.0 + b.seed) * 0.10 : 0);
                dummy.position.set(x, 0.015, z);
                dummy.rotation.set(0, yaw, 0);
                dummy.scale.set(b.scale, b.scale, b.scale);
                dummy.updateMatrix();
                sys.bugMesh.setMatrixAt(i, dummy.matrix);
            }
            sys.bugMesh.instanceMatrix.needsUpdate = true;
        }

        if (sys.insectMesh.visible && sys.insects.length > 0) {
            if (sys.insectMat.uniforms && sys.insectMat.uniforms.uTime) sys.insectMat.uniforms.uTime.value = t;
            for (let i = 0; i < sys.insects.length; i++) {
                const ins = sys.insects[i];
                const ph = ins.phase;
                const x = ins.ax + Math.sin(t * ins.f1 + ph) * ins.rx + Math.cos(t * ins.f2 * 1.6 + ph) * 0.06;
                const z = ins.az + Math.cos(t * ins.f2 + ph * 1.3) * ins.rz + Math.sin(t * ins.f1 * 1.4 + ph) * 0.06;
                const y = ins.ay + Math.sin(t * (ins.f1 + ins.f2) * 0.55 + ph) * ins.ry;
                const vx = Math.cos(t * ins.f1 + ph) * ins.rx * ins.f1;
                const vz = -Math.sin(t * ins.f2 + ph * 1.3) * ins.rz * ins.f2;
                dummy.position.set(x, y, z);
                dummy.rotation.set(0.18, Math.atan2(vx, vz), Math.sin(t * 7.5 + ph) * 0.22);
                dummy.scale.set(1, 1, 1);
                dummy.updateMatrix();
                sys.insectMesh.setMatrixAt(i, dummy.matrix);
            }
            sys.insectMesh.instanceMatrix.needsUpdate = true;
        }

        if (sys.birdMesh.visible && sys.birds.length > 0) {
            if (sys.birdMat.uniforms && sys.birdMat.uniforms.uTime) sys.birdMat.uniforms.uTime.value = t;
            for (let i = 0; i < sys.birds.length; i++) {
                const bd = sys.birds[i];
                const ang = t * bd.spd + bd.phase;
                const x = bd.cx + Math.cos(ang) * bd.radX + Math.sin(ang * 2.0) * 1.6;
                const z = bd.cz + Math.sin(ang) * bd.radZ;
                const y = bd.alt + Math.sin(t * 0.65 + bd.phase) * 0.75;
                const vx = -Math.sin(ang) * bd.radX * bd.spd + Math.cos(ang * 2.0) * 3.2 * bd.spd;
                const vz = Math.cos(ang) * bd.radZ * bd.spd;
                const yaw = Math.atan2(-vx, -vz);
                const bank = (bd.spd > 0 ? 0.24 : -0.24) + Math.sin(t * 0.9 + bd.phase) * 0.12;
                dummy.position.set(x, y, z);
                dummy.rotation.set(0.05, yaw, bank);
                dummy.scale.set(bd.scale, bd.scale, bd.scale);
                dummy.updateMatrix();
                sys.birdMesh.setMatrixAt(i, dummy.matrix);
            }
            sys.birdMesh.instanceMatrix.needsUpdate = true;
        }

        if (sys.leafMesh.visible && sys.leaves.length > 0 && d3d.camera && d3d.camera.position) {
            const cam = d3d.camera.position;
            for (let i = 0; i < sys.leaves.length; i++) {
                const lf = sys.leaves[i];
                let px = ((((lf.ox + t * lf.spd * 0.85 - cam.x) % 28.0) + 42.0) % 28.0) - 14.0 + cam.x;
                let pz = ((((lf.oz + t * lf.spd * 0.55 - cam.z) % 28.0) + 42.0) % 28.0) - 14.0 + cam.z;
                const dx = px - cam.x, dz = pz - cam.z;
                if (dx * dx + dz * dz < 9.0) { px += dx >= 0 ? 3.2 : -3.2; pz += dz >= 0 ? 3.2 : -3.2; }
                const py = 1.6 + ((((lf.alt - t * 0.24) % 3.4) + 3.4) % 3.4);
                dummy.position.set(px, py, pz);
                dummy.rotation.set(Math.sin(t * 2.4 + lf.phase) * 0.7, t * 1.6 + lf.phase, Math.cos(t * 2.1 + lf.phase) * 0.8);
                dummy.scale.set(0.58, 0.58, 0.58);
                dummy.updateMatrix();
                sys.leafMesh.setMatrixAt(i, dummy.matrix);
            }
            sys.leafMesh.instanceMatrix.needsUpdate = true;
        }
    }

    function dispose(d3d) {
        if (!d3d) return;
        if (d3d._sconceHaloSystem) {
            const sh = d3d._sconceHaloSystem;
            if (sh.mesh && sh.mesh.parent) sh.mesh.parent.remove(sh.mesh);
            if (sh.mesh && typeof sh.mesh.dispose === 'function') try { sh.mesh.dispose(); } catch (_) {}
            if (sh.geo && typeof sh.geo.dispose === 'function') try { sh.geo.dispose(); } catch (_) {}
            if (sh.mat && typeof sh.mat.dispose === 'function') try { sh.mat.dispose(); } catch (_) {}
            d3d._sconceHaloSystem = null;
        }
        if (d3d._heightMistMesh) {
            const hm = d3d._heightMistMesh;
            if (hm.parent) hm.parent.remove(hm);
            if (hm.geometry && typeof hm.geometry.dispose === 'function') try { hm.geometry.dispose(); } catch (_) {}
            if (hm.material && typeof hm.material.dispose === 'function') try { hm.material.dispose(); } catch (_) {}
            d3d._heightMistMesh = null;
        }
        if (d3d._ambientParticles) {
            const ap = d3d._ambientParticles;
            if (ap.points && ap.points.parent) ap.points.parent.remove(ap.points);
            if (ap.geo && typeof ap.geo.dispose === 'function') try { ap.geo.dispose(); } catch (_) {}
            if (ap.mat && typeof ap.mat.dispose === 'function') try { ap.mat.dispose(); } catch (_) {}
            d3d._ambientParticles = null;
        }
        if (!d3d._ambientEcology) return;
        const sys = d3d._ambientEcology;
        for (const k of ['puddleMesh', 'stalMesh', 'dripMesh', 'bugMesh', 'insectMesh', 'birdMesh', 'webMesh', 'shaftMesh', 'emberPoints', 'draftMesh', 'leafMesh']) {
            if (sys[k] && sys[k].parent) sys[k].parent.remove(sys[k]);
            if (sys[k] && typeof sys[k].dispose === 'function') try { sys[k].dispose(); } catch (_) {}
        }
        if (d3d.ambientEcologyGroup && d3d.scene) {
            d3d.scene.remove(d3d.ambientEcologyGroup);
            d3d.ambientEcologyGroup = null;
        }
        for (const k of ['atlasTex', 'puddleGeo', 'puddleMat', 'stalGeo', 'stalMat', 'dripGeo', 'dripMat', 'bugGeo', 'bugMat', 'insectGeo', 'insectMat', 'birdGeo', 'birdMat', 'webGeo', 'webMat', 'shaftGeo', 'shaftMat', 'emberGeo', 'emberMat', 'draftGeo', 'draftMat', 'leafGeo', 'leafMat']) {
            if (sys[k] && !sys[k]._sharedGeometry && !sys[k]._sharedMaterial && !sys[k]._sharedTexture && typeof sys[k].dispose === 'function') {
                try { sys[k].dispose(); } catch (_) {}
            }
        }
        d3d._ambientEcology = null;
    }

    return {
        REALM_SLATE_FOG,
        REALM_TOWN_SKIES,
        REALM_HEMI_PROFILES,
        REALM_PARTICLE_PROFILES,
        REALM_SCONCE_HALO_COLORS,
        PROJ_ELEMENT_STYLES,
        applySubterraneanAtmosphere,
        applyStatusAtmosphere,
        ensureAmbientParticles,
        ensureSconceHaloMesh,
        syncSconceHalos,
        syncAmbientEcology,
        updateAtmosphere,
        triggerStairFade,
        triggerEdgeVignette,
        setPlayerDeathVignette,
        createBudgetMaterial,
        applyEntityHitFlash,
        disposeEntityFlashMats,
        dispose
    };
});
