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
        angband: 0x1e1820,
        silq: 0x152436,
        frogcomposband: 0x241634,
        hengband: 0x2b171b,
        nethack: 0x16242a,
        dcss: 0x241d29,
        brogue: 0x102826,
        rogue: 0x241b14,
        ryod: 0x221734
    });

    const REALM_TOWN_SKIES = Object.freeze({
        angband:        { horizon: 0xc2cfe0, zenith: 0x1b457d, fog: 0xa4b8ce, sun: 0xffdba4, hemiSky: 0xaec6e6, hemiGround: 0x2d3240, fogDensity: 0.0038, moteColor: 0xffd599, sunPos: [-24, 18, 22] },
        silq:           { horizon: 0x94acc4, zenith: 0x162b4d, fog: 0x7e96b0, sun: 0xffcca0, hemiSky: 0xa4bcd8, hemiGround: 0x242c3c, fogDensity: 0.0052, moteColor: 0xdbeafe, sunPos: [-26, 17, 18] },
        hengband:       { horizon: 0xd8bab8, zenith: 0x1c3a70, fog: 0xb0a9be, sun: 0xffc88a, hemiSky: 0xd8c2cc, hemiGround: 0x2f2834, fogDensity: 0.0038, moteColor: 0xff9eb8, sunPos: [24, 17, 20] },
        frogcomposband: { horizon: 0xb2d0e6, zenith: 0x1a4b8a, fog: 0xa4bcc8, sun: 0xffe0a8, hemiSky: 0xb2d0eb, hemiGround: 0x2a3629, fogDensity: 0.0036, moteColor: 0xf5d0fe, sunPos: [-22, 19, 20] },
        nethack:        { horizon: 0xbed0de, zenith: 0x1b4475, fog: 0xa0b7cc, sun: 0xffd6a5, hemiSky: 0xb4cbe6, hemiGround: 0x2e2d34, fogDensity: 0.0040, moteColor: 0xfde68a, sunPos: [-24, 18, 20] },
        dcss:           { horizon: 0xbaccde, zenith: 0x1b3f6e, fog: 0x9ab0c8, sun: 0xffd6a5, hemiSky: 0xb0c6e2, hemiGround: 0x2d2c36, fogDensity: 0.0040, moteColor: 0xfef08a, sunPos: [-24, 18, 20] },
        brogue:         { horizon: 0xa0cac2, zenith: 0x164248, fog: 0x82aca8, sun: 0xffe4b8, hemiSky: 0xa6d2be, hemiGround: 0x24342a, fogDensity: 0.0046, moteColor: 0x7ef2d4, sunPos: [-22, 18, 21] },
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
            const baseDayDensity = isWilderness ? Math.max(skyProf.fogDensity, 0.0076) : skyProf.fogDensity;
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
                const hemiTarget = isDaylight ? 0.42 : 0.22;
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
        const dungeonDensity = Math.min(0.042, Math.max(0.025, rawDensity * 2.0));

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
        rogue:         { color: 0xffbb55, opacity: 0.56, drift: 0.18 },
        ryod:          { color: 0xc084fc, opacity: 0.62, drift: 0.22 },
        hengband:      { color: 0xff7052, opacity: 0.64, drift: 0.28 },
        dcss:          { color: 0x7be0b4, opacity: 0.56, drift: 0.16 },
        brogue:        { color: 0x5eead4, opacity: 0.64, drift: 0.25 },
        nethack:       { color: 0x86efac, opacity: 0.54, drift: 0.15 },
        silq:          { color: 0x93c5fd, opacity: 0.56, drift: 0.14 },
        frogcomposband:{ color: 0xd8b4fe, opacity: 0.58, drift: 0.20 },
        angband:       { color: 0xffa860, opacity: 0.56, drift: 0.18 }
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
        const count = isPhone ? 100 : 220;
        const boxSize = 18.0;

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
        const geo = new THREE.PlaneGeometry(0.95, 0.95);
        const mat = new THREE.ShaderMaterial({
            uniforms: {
                uColor: { value: new THREE.Color(0xff9b3d) },
                uTime: { value: 0 },
                uOpacity: { value: 0.36 }
            },
            vertexShader: [
                'uniform float uTime;',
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
                '  mvPos.xy += position.xy * pulse;',
                '  gl_Position = projectionMatrix * mvPos;',
                '}'
            ].join('\n'),
            fragmentShader: [
                'uniform vec3 uColor;',
                'uniform float uOpacity;',
                'varying vec2 vUv;',
                'void main() {',
                '  float d = length(vUv - vec2(0.5)) * 2.0;',
                '  float core = exp(-d * d * 4.2);',
                '  float rim = (1.0 - smoothstep(0.0, 1.0, d)) * 0.35;',
                '  float alpha = (core * 0.78 + rim) * uOpacity * (1.0 - smoothstep(0.55, 1.0, d));',
                '  if (alpha < 0.008) discard;',
                '  vec3 tint = mix(uColor, vec3(1.0, 0.92, 0.72), core * 0.55);',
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
            const sx = Number.isFinite(s.mountX) ? s.mountX : s.x;
            const sy = Number.isFinite(s.mountY) ? s.mountY : (Number.isFinite(s.y) ? s.y : 1.98);
            const sz = Number.isFinite(s.mountZ) ? s.mountZ : s.z;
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
                    u.uSize.value = realm === 'hengband' ? 24.0 : 14.0;
                    u.uOpacity.value = realm === 'hengband' ? 0.42 : 0.14;
                    u.uDriftSpeed.value = realm === 'hengband' ? -0.14 : (realm === 'silq' ? -0.10 : 0.08);
                } else {
                    if (sys.mat.blending !== THREE.AdditiveBlending) {
                        sys.mat.blending = THREE.AdditiveBlending;
                        sys.mat.needsUpdate = true;
                    }
                    u.uColor.value.setHex(skyProf.moteColor || 0xffd599);
                    u.uSize.value = (d3d.renderBudget && (d3d.renderBudget.tier === 'phone' || d3d.renderBudget.gpuTier === 'mobile-saver')) ? 28.0 : 38.0;
                    u.uOpacity.value = 0.24;
                    u.uDriftSpeed.value = realm === 'silq' ? -0.10 : 0.09;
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
                u.uSize.value = (d3d.renderBudget && (d3d.renderBudget.tier === 'phone' || d3d.renderBudget.gpuTier === 'mobile-saver')) ? 28.0 : 38.0;
                const prof = REALM_PARTICLE_PROFILES[realm] || REALM_PARTICLE_PROFILES.angband;
                const biomeTorchHex = (realm === 'ryod' && d3d.currentBiome && typeof d3d.currentBiome.torchColor === 'number') ? d3d.currentBiome.torchColor : null;
                if (depth >= 50 && (realm === 'angband' || realm === 'nethack' || realm === 'dcss')) {
                    u.uColor.value.setHex(0xff8e42);
                    u.uOpacity.value = Math.min(0.40, prof.opacity + 0.06);
                    u.uDriftSpeed.value = Math.max(prof.drift, 0.22);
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
            d3d._sconceHaloSystem.mat.uniforms.uTime.value = timeSec;
            if (d3d._sconceHaloSystem.mat.uniforms.uColor) {
                const haloHex = (realm === 'ryod' && d3d.currentBiome && typeof d3d.currentBiome.torchColor === 'number')
                    ? d3d.currentBiome.torchColor
                    : (REALM_SCONCE_HALO_COLORS[realm] || 0xff9b3d);
                d3d._sconceHaloSystem.mat.uniforms.uColor.value.setHex(haloHex);
            }
        }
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
        const el = ensureOverlayEl(
            'yasd-stair-fade',
            'position:fixed;inset:0;pointer-events:none;z-index:9990;opacity:0;transition:opacity 180ms ease-out;background:' +
            (descending ? 'radial-gradient(circle at 50% 50%, rgba(8,10,16,0.72), rgba(4,6,10,0.92))' : 'radial-gradient(circle at 50% 50%, rgba(220,210,185,0.28), rgba(10,12,18,0.84))') + ';'
        );
        if (!el) return;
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
            levelup:  'inset 0 0 90px rgba(245, 200, 75, 0.52), inset 0 0 28px rgba(255, 232, 130, 0.36)',
            crit:     'inset 0 0 110px rgba(235, 68, 52, 0.62), inset 0 0 36px rgba(255, 160, 80, 0.35)',
            scald:    'inset 0 0 96px rgba(255, 92, 16, 0.58), inset 0 0 32px rgba(255, 180, 60, 0.34)',
            wade:     'inset 0 0 84px rgba(32, 148, 224, 0.42), inset 0 0 24px rgba(120, 215, 255, 0.24)',
            heal:     'inset 0 0 88px rgba(52, 211, 153, 0.44), inset 0 0 24px rgba(167, 243, 208, 0.28)',
            haste:    'inset 0 0 84px rgba(56, 189, 248, 0.42), inset 0 0 24px rgba(186, 230, 253, 0.26)',
            ward:     'inset 0 0 90px rgba(250, 204, 21, 0.46), inset 0 0 28px rgba(254, 249, 195, 0.30)',
            teleport: 'inset 0 0 98px rgba(139, 92, 246, 0.50), inset 0 0 30px rgba(196, 181, 253, 0.32)',
            freeze:   'inset 0 0 92px rgba(96, 165, 250, 0.50), inset 0 0 26px rgba(224, 242, 254, 0.32)'
        };
        const palette = VIGNETTES[kind] || 'inset 0 0 88px rgba(196, 36, 36, 0.48)';
        const el = ensureOverlayEl(
            'yasd-edge-vignette',
            'position:fixed;inset:0;pointer-events:none;z-index:9989;opacity:0;transition:opacity 160ms ease-out;'
        );
        if (!el) return;
        clearTimeout(_vignetteTimer);
        el.style.boxShadow = palette;
        el.style.opacity = '1';
        _vignetteTimer = setTimeout(() => {
            el.style.opacity = '0';
        }, kind === 'levelup' ? 420 : 210);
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
        updateAtmosphere,
        triggerStairFade,
        triggerEdgeVignette,
        createBudgetMaterial,
        applyEntityHitFlash,
        disposeEntityFlashMats
    };
});
