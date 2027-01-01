/**
 * dungeon3d-vfx.js — Pooled 3D Combat Projectiles, Spell Detonations, Sparks & Floating Text VFX.
 * Extracted from dungeon3d.js (Wave 0) to enforce modular LOC budgets with zero behavioral drift.
 */
(function (root) {
    'use strict';

    function createLatheFrustumGeo(rTop = 0.5, rBottom = 0.5, height = 1.0, segs = 12, openEnded = false) {
        const halfH = height * 0.5;
        const pts = openEnded
            ? [new THREE.Vector2(Math.max(0.0001, rBottom), -halfH), new THREE.Vector2(Math.max(0.0001, rTop), halfH)]
            : [
                new THREE.Vector2(0, -halfH),
                new THREE.Vector2(Math.max(0.0001, rBottom), -halfH),
                new THREE.Vector2(Math.max(0.0001, rTop), halfH),
                new THREE.Vector2(0, halfH)
            ];
        const geo = new THREE.LatheGeometry(pts, Math.max(4, segs | 0));
        geo.computeVertexNormals();
        return geo;
    }

    const ELEMENT_PROFILES = Object.freeze({
        frost:    { element: 'frost',  color: 0x38bdf8, core: 0xe0f7ff, secondary: 0xbae6fd, flash: 0x7dd3fc, duration: 0.28 },
        cold:     { element: 'frost',  color: 0x38bdf8, core: 0xe0f7ff, secondary: 0xbae6fd, flash: 0x7dd3fc, duration: 0.28 },
        water:    { element: 'frost',  color: 0x0ea5e9, core: 0xe0f2fe, secondary: 0x7dd3fc, flash: 0x38bdf8, duration: 0.29 },
        ice:      { element: 'frost',  color: 0x7dd3fc, core: 0xffffff, secondary: 0xe0f2fe, flash: 0xbae6fd, duration: 0.28 },
        acid:     { element: 'acid',   color: 0x84cc16, core: 0xd9f99d, secondary: 0xa3e635, flash: 0xa3e635, duration: 0.30 },
        poison:   { element: 'poison', color: 0x9333ea, core: 0x34d399, secondary: 0x10b981, flash: 0x34d399, duration: 0.32 },
        venom:    { element: 'poison', color: 0x9333ea, core: 0x34d399, secondary: 0x10b981, flash: 0x34d399, duration: 0.32 },
        pois:     { element: 'poison', color: 0x22c55e, core: 0xbef264, secondary: 0x10b981, flash: 0x4ade80, duration: 0.31 },
        nether:   { element: 'nether', color: 0x7e22ce, core: 0xf43f5e, secondary: 0xd946ef, flash: 0xd946ef, duration: 0.29 },
        dark:     { element: 'nether', color: 0x4c1d95, core: 0xc084fc, secondary: 0x6d28d9, flash: 0xa78bfa, duration: 0.29 },
        chaos:    { element: 'chaos',  color: 0xc026d3, core: 0xf472b6, secondary: 0x38bdf8, flash: 0xe879f9, duration: 0.28 },
        disen:    { element: 'chaos',  color: 0x6366f1, core: 0xe0e7ff, secondary: 0xa5b4fc, flash: 0x818cf8, duration: 0.27 },
        nexus:    { element: 'chaos',  color: 0xd946ef, core: 0xf5d0fe, secondary: 0x38bdf8, flash: 0xf0abfc, duration: 0.28 },
        magic:    { element: 'magic',  color: 0x8b5cf6, core: 0xf5f3ff, secondary: 0x38bdf8, flash: 0xc4b5fd, duration: 0.26 },
        mana:     { element: 'magic',  color: 0x8b5cf6, core: 0xf5f3ff, secondary: 0x60a5fa, flash: 0xc4b5fd, duration: 0.26 },
        force:    { element: 'magic',  color: 0xe2e8f0, core: 0xffffff, secondary: 0x93c5fd, flash: 0xf8fafc, duration: 0.24 },
        gravity:  { element: 'magic',  color: 0x64748b, core: 0xe2e8f0, secondary: 0x818cf8, flash: 0xcbd5e1, duration: 0.28 },
        time:     { element: 'magic',  color: 0x14b8a6, core: 0xccfbf1, secondary: 0xa78bfa, flash: 0x5eead4, duration: 0.27 },
        elec:     { element: 'elec',   color: 0x38bdf8, core: 0xffffff, secondary: 0x67e8f9, flash: 0x7dd3fc, duration: 0.26 },
        lightning:{ element: 'elec',   color: 0x38bdf8, core: 0xffffff, secondary: 0x67e8f9, flash: 0x7dd3fc, duration: 0.26 },
        light:    { element: 'light',  color: 0xfde047, core: 0xffffff, secondary: 0xfef9c3, flash: 0xfef08a, duration: 0.26 },
        holy_orb: { element: 'light',  color: 0xfde047, core: 0xffffff, secondary: 0xfbbf24, flash: 0xfef9c3, duration: 0.28 },
        sound:    { element: 'sound',  color: 0xf59e0b, core: 0xfef3c7, secondary: 0xfcd34d, flash: 0xfbbf24, duration: 0.28 },
        shard:    { element: 'magic',  color: 0xcbd5e1, core: 0xffffff, secondary: 0x94a3b8, flash: 0xe2e8f0, duration: 0.22 },
        plasma:   { element: 'fire',   color: 0xfb7185, core: 0xfff1f2, secondary: 0xfdba74, flash: 0xfda4af, duration: 0.27 },
        hellfire: { element: 'fire',   color: 0xdc2626, core: 0xffedd5, secondary: 0xf97316, flash: 0xef4444, duration: 0.29 },
        meteor:   { element: 'fire',   color: 0xf97316, core: 0xfff7ed, secondary: 0xfacc15, flash: 0xfdba74, duration: 0.29 },
        fire:     { element: 'fire',   color: 0xff5500, core: 0xfff7cc, secondary: 0xffcc44, flash: 0xff7722, duration: 0.28 }
    });

    function mkHdrShaderMat(colHex, coreHex, keyName, opts = {}) {
        const additive = opts.additive !== false;
        const opacity = opts.opacity != null ? opts.opacity : 0.92;
        const hdrGain = opts.hdrGain != null ? opts.hdrGain : 1.55;
        const cCol = new THREE.Color(colHex);
        const crCol = new THREE.Color(coreHex != null ? coreHex : 0xffffff);
        if (typeof THREE.ShaderMaterial !== 'function') {
            return new THREE.MeshBasicMaterial({
                color: cCol, transparent: true, opacity,
                blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
                side: THREE.DoubleSide, depthWrite: false
            });
        }
        let frag = '';
        const vert = 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }';
        if (keyName === 'yasd_vfx_plasma_orb_v2') {
            frag = 'uniform vec3 uColor; uniform vec3 uCore; uniform float uOpacity; uniform float uTime; uniform float uGain; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float ndv=clamp(abs(dot(normalize(vN),normalize(vV))),0.0,1.0); float n=0.5+0.5*sin(vUv.x*18.84+uTime*11.0)*cos(vUv.y*12.56-uTime*8.0); vec3 col=mix(uColor,uCore,pow(ndv,2.3)*0.48+n*0.14)*uGain; float a=(0.55+0.45*ndv)*uOpacity; gl_FragColor=vec4(col,clamp(a,0.0,1.0)); }';
        } else if (keyName === 'yasd_vfx_blast_dome_v2') {
            frag = 'uniform vec3 uColor; uniform vec3 uCore; uniform float uOpacity; uniform float uTime; uniform float uGain; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float rim=1.0-clamp(abs(dot(normalize(vN),normalize(vV))),0.0,1.0); float wave=0.5+0.5*sin(vUv.y*22.0-uTime*16.0+vUv.x*9.0); vec3 col=mix(uCore,uColor,clamp(0.45+rim*0.75,0.0,1.0))*(uGain+wave*0.22); float a=clamp((0.32+pow(rim,1.25)*0.68)*uOpacity,0.0,1.0); gl_FragColor=vec4(col,a); }';
        } else if (keyName === 'yasd_vfx_rune_ring_v2') {
            frag = 'uniform vec3 uColor; uniform vec3 uCore; uniform float uOpacity; uniform float uTime; uniform float uGain; varying vec2 vUv; void main(){ vec2 p=(vUv-0.5)*2.0; float r=length(p); float ang=atan(p.y,p.x); float ring=smoothstep(0.42,0.62,r)*smoothstep(0.99,0.78,r); float inner=smoothstep(0.18,0.44,r)*smoothstep(0.70,0.44,r)*0.38; float ticks=smoothstep(0.28,0.92,0.5+0.5*cos(ang*12.0-uTime*6.0)); vec3 col=mix(uColor,uCore,ticks*0.42)*uGain; float a=clamp((ring*(0.52+0.48*ticks)+inner)*uOpacity,0.0,1.0); gl_FragColor=vec4(col,a); }';
        } else if (keyName === 'yasd_vfx_ripple_v2') {
            frag = 'uniform vec3 uColor; uniform vec3 uCore; uniform float uOpacity; uniform float uTime; uniform float uGain; varying vec2 vUv; void main(){ vec2 p=(vUv-0.5)*2.0; float r=length(p); float mask=smoothstep(1.0,0.70,r)*smoothstep(0.06,0.28,r); float w=smoothstep(0.30,0.94,0.5+0.5*sin(r*22.0-uTime*14.0)); vec3 col=mix(uColor,uCore,w*0.42)*uGain; float a=clamp(mask*(0.30+0.70*w)*uOpacity,0.0,1.0); gl_FragColor=vec4(col,a); }';
        } else if (keyName === 'yasd_vfx_energy_beam_v2') {
            frag = 'uniform vec3 uColor; uniform vec3 uCore; uniform float uOpacity; uniform float uTime; uniform float uGain; varying vec2 vUv; void main(){ float pulse=0.68+0.32*sin(vUv.y*28.0-uTime*24.0); float coreBand=sin(vUv.x*3.14159); vec3 col=mix(uColor,uCore,pow(coreBand,2.6)*0.55)*uGain*pulse; gl_FragColor=vec4(col,clamp(uOpacity*pulse,0.0,1.0)); }';
        } else if (keyName === 'yasd_vfx_slash_arc_v2') {
            frag = 'uniform vec3 uColor; uniform vec3 uCore; uniform float uOpacity; uniform float uTime; uniform float uGain; varying vec2 vUv; void main(){ float sweep=smoothstep(0.0,0.28,vUv.x)*smoothstep(1.0,0.72,vUv.x); float edge=smoothstep(0.10,0.88,vUv.y); float lead=pow(max(0.0,vUv.y),3.0)*0.55; float pulse=0.82+0.18*sin(vUv.x*14.0-uTime*22.0); vec3 col=mix(uColor,uCore,clamp(0.32+lead+0.35*sweep,0.0,1.0))*uGain*pulse; gl_FragColor=vec4(col,clamp(uOpacity*sweep*(0.40+0.60*edge),0.0,1.0)); }';
        } else {
            frag = 'uniform vec3 uColor; uniform vec3 uCore; uniform float uOpacity; uniform float uGain; varying vec2 vUv; void main(){ vec2 d=vUv-0.5; float r=length(d)*2.0; float g=exp(-r*r*3.6); vec3 col=mix(uColor,uCore,g)*uGain; gl_FragColor=vec4(col,clamp(g*uOpacity,0.0,1.0)); }';
        }
        const mat = new THREE.ShaderMaterial({
            uniforms: {
                uColor: { value: cCol },
                uCore: { value: crCol },
                uOpacity: { value: opacity },
                uTime: { value: 0 },
                uGain: { value: hdrGain }
            },
            vertexShader: vert,
            fragmentShader: frag,
            transparent: true,
            blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        mat.customProgramCacheKey = () => keyName;
        mat.color = mat.uniforms.uColor.value;
        Object.defineProperty(mat, 'opacity', {
            get() { return mat.uniforms.uOpacity.value; },
            set(v) { mat.uniforms.uOpacity.value = v; }
        });
        return mat;
    }

    function createOfudaTexture(T) {
        if (!T || typeof T.CanvasTexture !== 'function' || typeof document === 'undefined') return null;
        if (createOfudaTexture._cached) return createOfudaTexture._cached;
        try {
            const c = document.createElement('canvas');
            c.width = 64; c.height = 128;
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#fff5e1';
            ctx.fillRect(0, 0, 64, 128);
            ctx.strokeStyle = '#dc2626';
            ctx.lineWidth = 4;
            ctx.strokeRect(4, 4, 56, 120);
            ctx.fillStyle = '#b91c1c';
            ctx.fillRect(28, 16, 8, 96);
            ctx.fillRect(16, 30, 32, 7);
            ctx.fillRect(18, 60, 28, 7);
            ctx.fillRect(20, 90, 24, 7);
            const tex = new T.CanvasTexture(c);
            tex._sharedTexture = true;
            createOfudaTexture._cached = tex;
            return tex;
        } catch (_) { return null; }
    }

    function resolveElementProfile(kindOrElem, colorHex, opts) {
        const raw = (opts && opts.element) || kindOrElem || 'fire';
        const key = String(raw).toLowerCase().replace(/_bolt$/, '');
        const base = ELEMENT_PROFILES[key] || ELEMENT_PROFILES.fire;
        const primaryColor = (colorHex !== undefined && colorHex !== null) ? colorHex : base.color;
        return {
            element: base.element,
            color: primaryColor,
            core: base.core,
            secondary: base.secondary,
            flash: base.flash,
            duration: base.duration
        };
    }

    const REALM_ACTION_VFX_PROFILES = Object.freeze({
        angband:        { slashColor: 0xffaa44, critColor: 0xff5500, auraColor: 0xfbbf24, castColor: 0xff6622, castStyle: 'forge_flame' },
        silq:           { slashColor: 0x7dd3fc, critColor: 0x38bdf8, auraColor: 0x93c5fd, castColor: 0x60a5fa, castStyle: 'harmonic_song' },
        hengband:       { slashColor: 0xff4433, critColor: 0xffcc44, auraColor: 0xf97316, castColor: 0xff5733, castStyle: 'talisman_flare' },
        frogcomposband: { slashColor: 0xd946ef, critColor: 0x38bdf8, auraColor: 0xc084fc, castColor: 0xe879f9, castStyle: 'chaos_rift' },
        nethack:        { slashColor: 0x67e8f9, critColor: 0xfde047, auraColor: 0x38bdf8, castColor: 0x60a5fa, castStyle: 'arcane_zap' },
        dcss:           { slashColor: 0xfbbf24, critColor: 0xfef08a, auraColor: 0xfbbf24, castColor: 0xfde047, castStyle: 'god_pillar' },
        brogue:         { slashColor: 0x34d399, critColor: 0x5eead4, auraColor: 0x34d399, castColor: 0x2dd4bf, castStyle: 'alchemical_bloom' },
        rogue:          { slashColor: 0xfbbf24, critColor: 0xff9933, auraColor: 0xf59e0b, castColor: 0xfbbf24, castStyle: 'gilded_ward' },
        ryod:           { slashColor: 0xc084fc, critColor: 0xf472b6, auraColor: 0xa855f7, castColor: 0xd946ef, castStyle: 'sovereign_weave' }
    });

    function getRealmVfxProfile(realm) {
        const key = String(realm || 'angband').toLowerCase();
        return REALM_ACTION_VFX_PROFILES[key] || REALM_ACTION_VFX_PROFILES.angband;
    }

    function attachVfx(Dungeon3DClass) {
        if (!Dungeon3DClass || !Dungeon3DClass.prototype) return;
        const Dungeon3DProto = Dungeon3DClass.prototype;

        Dungeon3DProto.getRealmVfxProfile = function getRealmVfxProfileMethod(realm) {
            return getRealmVfxProfile(realm !== undefined ? realm : this.realm);
        };

        const FT_SCATTER_X = [0, -0.16, 0.16, -0.28, 0.28];

        Dungeon3DProto.spawnFloatingText = function spawnFloatingText(text, worldPos, colorHex = '#ffcc00', scale = 1.0, opts = null) {
            if (scale && typeof scale === 'object') {
                opts = scale;
                scale = Number(opts.scale) || 1.0;
            }
            this._floatingTextTexCache = this._floatingTextTexCache || new Map();
            const cacheKey = `${text}|${colorHex}`;
            let tex = this._floatingTextTexCache.get(cacheKey);
            if (tex) {
                this._floatingTextTexCache.delete(cacheKey);
                this._floatingTextTexCache.set(cacheKey, tex);
            } else {
                const canvas = document.createElement('canvas');
                canvas.width = 384;
                canvas.height = 96;
                const ctx = canvas.getContext('2d');
                ctx.font = '900 36px "Cinzel", serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';

                ctx.strokeStyle = 'rgba(0, 0, 0, 0.95)';
                ctx.lineWidth = 6;
                ctx.strokeText(text, 192, 48);

                ctx.fillStyle = colorHex;
                ctx.fillText(text, 192, 48);

                tex = new THREE.CanvasTexture(canvas);
                tex.minFilter = THREE.LinearFilter;
                tex._cachedFloatingTex = true;
                if (this._floatingTextTexCache.size >= 64) {
                    const oldestKey = this._floatingTextTexCache.keys().next().value;
                    const oldTex = this._floatingTextTexCache.get(oldestKey);
                    this._floatingTextTexCache.delete(oldestKey);
                    if (oldTex && typeof oldTex.dispose === 'function') {
                        oldTex._cachedFloatingTex = false;
                        oldTex.dispose();
                    }
                }
                this._floatingTextTexCache.set(cacheKey, tex);
            }

            const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            const wx = worldPos ? (Number(worldPos.x) || 0) : 0;
            const wy = worldPos ? (Number(worldPos.y) || 0) : 0;
            const wz = worldPos ? (Number(worldPos.z) || 0) : 0;
            const prevMs = this._ftLastSpawnMs || 0;
            const sameTarget = !Number.isFinite(this._ftLastTargetX) ||
                ((wx - this._ftLastTargetX) * (wx - this._ftLastTargetX) + (wz - this._ftLastTargetZ) * (wz - this._ftLastTargetZ)) < 0.64;
            if (prevMs > 0 && (nowMs - prevMs) <= 350 && sameTarget) {
                this._ftBurstIdx = ((this._ftBurstIdx || 0) + 1) % FT_SCATTER_X.length;
            } else {
                this._ftBurstIdx = 0;
            }
            this._ftLastSpawnMs = nowMs;
            this._ftLastTargetX = wx;
            this._ftLastTargetZ = wz;

            let stackCount = 0;
            if (Array.isArray(this.floatingTexts) && worldPos) {
                for (let i = 0; i < this.floatingTexts.length; i++) {
                    const ft = this.floatingTexts[i];
                    if (ft && ft.basePos && ft.elapsed < 0.35) {
                        const dx = ft.basePos.x - wx;
                        const dz = ft.basePos.z - wz;
                        if (dx * dx + dz * dz < 0.36) stackCount++;
                    }
                }
            }
            const stackedPos = (worldPos && typeof worldPos.clone === 'function')
                ? worldPos.clone()
                : new THREE.Vector3(wx, wy, wz);
            const scatterIdx = Math.max(this._ftBurstIdx || 0, stackCount);
            if (scatterIdx > 0) {
                stackedPos.x += FT_SCATTER_X[scatterIdx % FT_SCATTER_X.length];
                stackedPos.y += Math.min(4, scatterIdx) * 0.09;
            }

            const strText = String(text || '');
            const colLow = String(colorHex || '').toLowerCase();
            const isRedOrGold = colLow === '#ff3333' || colLow === '#ff4444' || colLow === '#ff9900' ||
                colLow === '#ffd700' || colLow === '#ffcc00' || colLow === '#fde047' ||
                colLow === '#ef4444' || colLow === '#f59e0b';
            const numHitMatch = /^-?(\d+)/.exec(strText);
            const dmgNum = numHitMatch ? Number(numHitMatch[1]) : 0;
            const isCrit = Boolean(
                (opts && opts.isCrit) ||
                strText.includes('!') ||
                /crit/i.test(strText) ||
                (isRedOrGold && (dmgNum >= 20 || scale >= 1.2))
            );
            const initPunch = isCrit ? 1.38 : 1.0;

            const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true });
            const sprite = new THREE.Sprite(mat);
            sprite.scale.set(1.4 * scale * initPunch, 0.35 * scale * initPunch, 1.0);
            sprite.position.copy(stackedPos);

            this.scene.add(sprite);
            if (this.floatingTexts.length >= 32) {
                const oldFt = this.floatingTexts.shift();
                if (oldFt && oldFt.sprite && this.scene) this.scene.remove(oldFt.sprite);
                if (oldFt && oldFt.material && !oldFt.material._sharedMaterial && typeof oldFt.material.dispose === 'function') oldFt.material.dispose();
            }
            this.floatingTexts.push({
                sprite: sprite,
                elapsed: 0,
                duration: 0.75,
                basePos: stackedPos,
                baseScaleX: 1.4 * scale,
                baseScaleY: 0.35 * scale,
                isCrit: isCrit,
                punchDuration: 0.16,
                _punchDone: false,
                material: mat
            });
        };

        Dungeon3DProto._buildTaperedCrescentGeo = function _buildTaperedCrescentGeo(rInner, rOuter, segs, thetaStart, thetaLength) {
            const geo = new THREE.RingGeometry(rInner, rOuter, segs, 1, thetaStart, thetaLength);
            const pos = geo.attributes && geo.attributes.position;
            if (pos) {
                const rMid = (rInner + rOuter) * 0.5;
                const halfSpan = (rOuter - rInner) * 0.5;
                for (let i = 0; i < pos.count; i++) {
                    const x = pos.getX(i);
                    const y = pos.getY(i);
                    const r = Math.hypot(x, y);
                    if (r > 0.0001) {
                        const ang = Math.atan2(y, x);
                        const normAng = Math.max(0, Math.min(1, (ang - thetaStart) / thetaLength));
                        const env = Math.sin(normAng * Math.PI);
                        const targetR = rMid + Math.sign(r - rMid) * halfSpan * Math.pow(env, 0.85);
                        const scale = targetR / r;
                        pos.setXY(i, x * scale, y * scale);
                    }
                }
                pos.needsUpdate = true;
            }
            geo._sharedGeometry = true;
            return geo;
        };

        Dungeon3DProto._ensureSharedVfxResources = function _ensureSharedVfxResources() {
            if (!this._sharedVfxInitialized) {
                this._sharedVfxInitialized = true;
                if (typeof THREE !== 'undefined') {
                    this._sharedSparkGeo = new THREE.OctahedronGeometry(0.032, 0);
                    this._sharedSparkGeo._sharedGeometry = true;

                    this._sharedStreakGeo = new THREE.ConeGeometry(0.022, 0.24, 5);
                    this._sharedStreakGeo.rotateX(Math.PI / 2);
                    this._sharedStreakGeo._sharedGeometry = true;

                    this._sharedShockRingGeo = new THREE.RingGeometry(0.18, 0.36, 28);
                    this._sharedShockRingGeo.rotateX(-Math.PI / 2);
                    this._sharedShockRingGeo._sharedGeometry = true;

                    if (typeof THREE.PlaneGeometry === 'function') {
                        this._sharedOfudaCardGeo = new THREE.PlaneGeometry(0.16, 0.34);
                        this._sharedOfudaCardGeo._sharedGeometry = true;

                        this._sharedSoftRingGeo = new THREE.PlaneGeometry(1.1, 1.1);
                        this._sharedSoftRingGeo.rotateX(-Math.PI / 2);
                        this._sharedSoftRingGeo._sharedGeometry = true;
                    }

                    this._sharedSlashArcGeo = this._buildTaperedCrescentGeo(0.28, 0.64, 24, -Math.PI * 0.42, Math.PI * 0.84);
                    this._sharedSlashCoreGeo = this._buildTaperedCrescentGeo(0.41, 0.57, 24, -Math.PI * 0.38, Math.PI * 0.76);
                    this._sharedCleaveWaveGeo = this._buildTaperedCrescentGeo(0.22, 0.76, 28, -Math.PI * 0.48, Math.PI * 0.96);

                    this._sharedThrustLanceGeo = new THREE.ConeGeometry(0.075, 0.95, 8);
                    this._sharedThrustLanceGeo.rotateX(Math.PI / 2);
                    this._sharedThrustLanceGeo.translate(0, 0, 0.475);
                    this._sharedThrustLanceGeo._sharedGeometry = true;

                    this._sharedBreathConeGeo = new THREE.ConeGeometry(0.52, 1.45, 16, 1, true);
                    this._sharedBreathConeGeo.rotateX(-Math.PI / 2);
                    this._sharedBreathConeGeo.translate(0, 0, 0.725);
                    this._sharedBreathConeGeo._sharedGeometry = true;

                    this._sharedBoltSegGeo = createLatheFrustumGeo(0.016, 0.016, 1.0, 6);
                    this._sharedBoltSegGeo.rotateX(Math.PI / 2);
                    this._sharedBoltSegGeo.translate(0, 0, 0.5);
                    this._sharedBoltSegGeo._sharedGeometry = true;

                    this._sharedDetonationDomeGeo = new THREE.SphereGeometry(0.46, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58);
                    this._sharedDetonationDomeGeo._sharedGeometry = true;

                    this._sharedOrbCoreGeo = new THREE.IcosahedronGeometry(0.11, 1);
                    this._sharedOrbCoreGeo._sharedGeometry = true;

                    this._sharedOrbShellGeo = new THREE.IcosahedronGeometry(0.19, 1);
                    this._sharedOrbShellGeo._sharedGeometry = true;

                    this._sharedAuraCylinderGeo = createLatheFrustumGeo(0.42, 0.50, 1.35, 20, true);
                    this._sharedAuraCylinderGeo._sharedGeometry = true;

                    // Elemental silhouette geometries (Frost crystals, Acid vitriol, Poison miasma, Chaos/Nether rings)
                    this._sharedFrostShardGeo = new THREE.OctahedronGeometry(0.105, 0);
                    this._sharedFrostShardGeo.scale(0.60, 1.95, 0.60);
                    this._sharedFrostShardGeo.rotateX(Math.PI / 2);
                    this._sharedFrostShardGeo._sharedGeometry = true;

                    this._sharedFrostNovaRingGeo = new THREE.RingGeometry(0.22, 0.44, 6);
                    this._sharedFrostNovaRingGeo.rotateX(-Math.PI / 2);
                    this._sharedFrostNovaRingGeo._sharedGeometry = true;

                    this._sharedAcidGlobGeo = typeof THREE.DodecahedronGeometry === 'function'
                        ? new THREE.DodecahedronGeometry(0.125, 1)
                        : new THREE.IcosahedronGeometry(0.125, 1);
                    this._sharedAcidGlobGeo._sharedGeometry = true;

                    this._sharedAcidPoolRingGeo = new THREE.RingGeometry(0.10, 0.44, 20);
                    this._sharedAcidPoolRingGeo.rotateX(-Math.PI / 2);
                    this._sharedAcidPoolRingGeo._sharedGeometry = true;

                    this._sharedMiasmaCloudGeo = new THREE.IcosahedronGeometry(0.24, 1);
                    this._sharedMiasmaCloudGeo._sharedGeometry = true;

                    this._sharedChaosTorusGeo = typeof THREE.TorusGeometry === 'function'
                        ? new THREE.TorusGeometry(0.23, 0.028, 8, 20)
                        : new THREE.RingGeometry(0.19, 0.25, 20);
                    this._sharedChaosTorusGeo._sharedGeometry = true;
                }
            }
            if (typeof THREE !== 'undefined') {
                this._initHitSparkPool();
                if (this.scene && !this.vfxFlashLight) {
                    this.vfxFlashLight = new THREE.PointLight(0xffaa44, 0, 10);
                    this.vfxFlashLight.position.set(0, -100, 0);
                    this.scene.add(this.vfxFlashLight);
                    this._vfxFlashState = { active: false, elapsed: 0, duration: 0.25, maxIntensity: 0 };
                }
            }
        };

        Dungeon3DProto._initHitSparkPool = function _initHitSparkPool(poolSize = 20, maxSparksPerBurst = 26) {
            if (this._hitSparkPoolInitialized) return;
            this._hitSparkPoolInitialized = true;
            this._hitSparkPool = this._hitSparkPool || [];
            this._activeHitSparks = this._activeHitSparks || [];
            if (typeof THREE === 'undefined') return;

            const useInstanced = (typeof THREE.InstancedMesh === 'function');
            const streakCap = Math.ceil(maxSparksPerBurst / 2);
            const sparkCap = Math.max(1, Math.floor(maxSparksPerBurst / 2));

            for (let b = 0; b < poolSize; b++) {
                const group = new THREE.Group();
                group.visible = false;

                const material = new THREE.MeshBasicMaterial({
                    color: 0xffffff,
                    transparent: true,
                    opacity: 1.0,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false
                });
                material._sharedMaterial = true;
                material._pooledHitSparkMat = true;

                const altMaterial = new THREE.MeshBasicMaterial({
                    color: 0xffffff,
                    transparent: true,
                    opacity: 1.0,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false
                });
                altMaterial._sharedMaterial = true;
                altMaterial._pooledHitSparkMat = true;

                const sparks = [];
                let streakInstMesh = null;
                let sparkInstMesh = null;

                if (useInstanced) {
                    streakInstMesh = new THREE.InstancedMesh(this._sharedStreakGeo, material, streakCap);
                    streakInstMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
                    streakInstMesh.frustumCulled = false;
                    streakInstMesh.count = 0;
                    group.add(streakInstMesh);

                    sparkInstMesh = new THREE.InstancedMesh(this._sharedSparkGeo, altMaterial, sparkCap);
                    sparkInstMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
                    sparkInstMesh.frustumCulled = false;
                    sparkInstMesh.count = 0;
                    group.add(sparkInstMesh);

                    let sIdx = 0;
                    let dIdx = 0;
                    for (let i = 0; i < maxSparksPerBurst; i++) {
                        const isStreak = (i % 2 === 0);
                        const instIdx = isStreak ? sIdx++ : dIdx++;
                        sparks.push({
                            pos: new THREE.Vector3(),
                            vel: new THREE.Vector3(),
                            scale: 1.0,
                            isStreak,
                            instIdx
                        });
                    }
                } else {
                    for (let i = 0; i < maxSparksPerBurst; i++) {
                        const isStreak = (i % 2 === 0);
                        const geo = isStreak ? this._sharedStreakGeo : this._sharedSparkGeo;
                        const mat = (i % 3 === 1) ? altMaterial : material;
                        const mesh = new THREE.Mesh(geo, mat);
                        mesh.visible = false;
                        group.add(mesh);
                        sparks.push({ mesh, vel: new THREE.Vector3(), isStreak });
                    }
                }

                const ringMat = new THREE.MeshBasicMaterial({
                    color: 0xffffff,
                    transparent: true,
                    opacity: 0.85,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false,
                    side: THREE.DoubleSide
                });
                ringMat._sharedMaterial = true;
                ringMat._pooledHitSparkMat = true;

                const shockRingMesh = new THREE.Mesh(this._sharedShockRingGeo, ringMat);
                shockRingMesh.position.y = 0.02;
                shockRingMesh.visible = false;
                group.add(shockRingMesh);

                this._hitSparkPool.push({
                    group,
                    instanced: useInstanced,
                    streakInstMesh,
                    sparkInstMesh,
                    sparks,
                    activeCount: 0,
                    elapsed: 0,
                    duration: 0.38,
                    gravity: 6.0,
                    material,
                    altMaterial,
                    shockRingMesh,
                    ringMat,
                    hasShockRing: false
                });
            }
        };

        Dungeon3DProto.recycleHitSparks = function recycleHitSparks() {
            if (Array.isArray(this._activeHitSparks) && this._activeHitSparks.length > 0) {
                this._hitSparkPool = this._hitSparkPool || [];
                for (let i = 0; i < this._activeHitSparks.length; i++) {
                    const slot = this._activeHitSparks[i];
                    if (slot) {
                        slot.elapsed = 0;
                        slot.activeCount = 0;
                        if (slot.streakInstMesh) slot.streakInstMesh.count = 0;
                        if (slot.sparkInstMesh) slot.sparkInstMesh.count = 0;
                        if (slot.group) {
                            slot.group.visible = false;
                            if (this.scene) this.scene.remove(slot.group);
                        }
                        if (slot.shockRingMesh) slot.shockRingMesh.visible = false;
                        this._hitSparkPool.push(slot);
                    }
                }
                this._activeHitSparks.length = 0;
            }
            if (Array.isArray(this.particles) && this.particles.length > 0) {
                for (let i = 0; i < this.particles.length; i++) {
                    const p = this.particles[i];
                    if (p && p.group && this.scene) this.scene.remove(p.group);
                    if (p && p.material && !p.material._sharedMaterial && typeof p.material.dispose === 'function') {
                        p.material.dispose();
                    }
                    if (p && p.ringMat && !p.ringMat._sharedMaterial && typeof p.ringMat.dispose === 'function') {
                        p.ringMat.dispose();
                    }
                }
                this.particles.length = 0;
            }
        };

        Dungeon3DProto._triggerVfxFlash = function _triggerVfxFlash(pos, colorHex = 0xffaa44, intensity = 3.5, distance = 9.0, duration = 0.26) {
            this._ensureSharedVfxResources();
            if (!this.vfxFlashLight || !pos) return;
            this.vfxFlashLight.position.copy(pos);
            this.vfxFlashLight.color.set(colorHex);
            if (window.Dungeon3DCompat) window.Dungeon3DCompat.setLightIntensity(this.vfxFlashLight, 'point', intensity);
            else this.vfxFlashLight.intensity = intensity;
            this.vfxFlashLight.distance = distance;
            this._vfxFlashState = {
                active: true,
                elapsed: 0,
                duration: Math.max(0.08, duration),
                maxIntensity: intensity
            };
        };

        Dungeon3DProto.spawnHitSparks = function spawnHitSparks(worldPos, colorHex = '#ffaa33', count = 14, opts = {}) {
            if (typeof THREE === 'undefined' || !worldPos) return;
            this._ensureSharedVfxResources();
            this._hitSparkPool = this._hitSparkPool || [];
            this._activeHitSparks = this._activeHitSparks || [];

            let slot = this._hitSparkPool.pop();
            if (!slot && this._activeHitSparks.length > 0) {
                slot = this._activeHitSparks.shift();
            }
            if (!slot) return;

            const safeColor = (colorHex !== undefined && colorHex !== null) ? colorHex : '#ffaa33';
            const secColor = (opts && opts.secondaryColor !== undefined && opts.secondaryColor !== null) ? opts.secondaryColor : safeColor;
            slot.group.position.copy(worldPos);
            slot.group.visible = true;
            slot.material.color.set(safeColor);
            slot.material.opacity = 1.0;
            if (slot.altMaterial) {
                slot.altMaterial.color.set(secColor);
                slot.altMaterial.opacity = 1.0;
            }

            const speedScale = (opts && typeof opts.speedScale === 'number') ? opts.speedScale : 1.0;
            const sparkScale = (opts && typeof opts.sparkScale === 'number') ? opts.sparkScale : 1.0;
            const upBias = (opts && typeof opts.upBias === 'number') ? opts.upBias : 1.2;
            const activeCount = Math.min(slot.sparks.length, Math.max(0, count | 0));
            const lookTarget = this._tmpSparkInitLook || (this._tmpSparkInitLook = new THREE.Vector3());

            if (slot.instanced && slot.streakInstMesh && slot.sparkInstMesh) {
                const dummy = this._sparkDummy || (this._sparkDummy = new THREE.Object3D());
                let streakCount = 0;
                let sparkCount = 0;
                for (let i = 0; i < activeCount; i++) {
                    const sp = slot.sparks[i];
                    const theta = Math.random() * Math.PI * 2;
                    const phi = (Math.random() - 0.5) * Math.PI;
                    const speed = (1.2 + Math.random() * 2.2) * speedScale;
                    sp.pos.set(0, 0, 0);
                    sp.scale = sparkScale;
                    sp.vel.set(
                        Math.cos(theta) * Math.cos(phi) * speed,
                        Math.sin(phi) * speed + upBias,
                        Math.sin(theta) * Math.cos(phi) * speed
                    );
                    dummy.position.set(0, 0, 0);
                    dummy.scale.setScalar(sparkScale);
                    if (sp.isStreak) {
                        lookTarget.copy(sp.vel);
                        dummy.lookAt(lookTarget);
                        dummy.updateMatrix();
                        slot.streakInstMesh.setMatrixAt(sp.instIdx, dummy.matrix);
                        streakCount = Math.max(streakCount, sp.instIdx + 1);
                    } else {
                        dummy.rotation.set(0, 0, 0);
                        dummy.updateMatrix();
                        slot.sparkInstMesh.setMatrixAt(sp.instIdx, dummy.matrix);
                        sparkCount = Math.max(sparkCount, sp.instIdx + 1);
                    }
                }
                slot.streakInstMesh.count = streakCount;
                slot.streakInstMesh.instanceMatrix.needsUpdate = true;
                slot.sparkInstMesh.count = sparkCount;
                slot.sparkInstMesh.instanceMatrix.needsUpdate = true;
            } else {
                for (let i = 0; i < slot.sparks.length; i++) {
                    const sp = slot.sparks[i];
                    if (i < activeCount) {
                        const theta = Math.random() * Math.PI * 2;
                        const phi = (Math.random() - 0.5) * Math.PI;
                        const speed = (1.2 + Math.random() * 2.2) * speedScale;
                        sp.mesh.position.set(0, 0, 0);
                        sp.mesh.scale.setScalar(sparkScale);
                        sp.mesh.visible = true;
                        sp.vel.set(
                            Math.cos(theta) * Math.cos(phi) * speed,
                            Math.sin(phi) * speed + upBias,
                            Math.sin(theta) * Math.cos(phi) * speed
                        );
                        if (sp.isStreak) {
                            lookTarget.copy(sp.vel);
                            sp.mesh.lookAt(lookTarget);
                        }
                    } else {
                        sp.mesh.visible = false;
                    }
                }
            }

            slot.activeCount = activeCount;
            slot.elapsed = 0;
            slot.duration = (opts && typeof opts.duration === 'number') ? opts.duration : 0.38;
            slot.gravity = (opts && typeof opts.gravity === 'number') ? opts.gravity : 6.0;
            slot.hasShockRing = Boolean(opts && opts.shockRing);

            if (slot.hasShockRing && slot.shockRingMesh && slot.ringMat) {
                slot.ringMat.color.set((opts && opts.ringColor !== undefined && opts.ringColor !== null) ? opts.ringColor : safeColor);
                slot.ringMat.opacity = 0.85;
                slot.shockRingMesh.scale.set(1, 1, 1);
                slot.shockRingMesh.visible = true;
            } else if (slot.shockRingMesh) {
                slot.shockRingMesh.visible = false;
            }

            if (this.scene && slot.group.parent !== this.scene) {
                this.scene.add(slot.group);
            }
            this._activeHitSparks.push(slot);
            if (this.renderGovernor && typeof this.renderGovernor.wake === 'function') {
                this.renderGovernor.wake(450);
            }
        };

        Dungeon3DProto.spawnDetonationDome = function spawnDetonationDome(worldPos, colorHex = 0xff6600, scale = 1.0, opts = {}) {
            this._ensureSharedVfxResources();
            this.activeProjectiles = this.activeProjectiles || [];
            const prof = resolveElementProfile(opts && opts.element, colorHex, opts);
            const elem = prof.element;
            const group = new THREE.Group();
            group.position.copy(worldPos);
            if (this.scene) this.scene.add(group);

            const col = new THREE.Color(prof.color);
            const isPoison = elem === 'poison';
            const isAcid = elem === 'acid';
            const isFrost = elem === 'frost';
            const isChaosOrNether = elem === 'chaos' || elem === 'nether';

            const createFresnelDomeMat = (baseCol, coreCol, initOpacity, additive) => {
                if (typeof THREE.ShaderMaterial === 'function') {
                    const sm = new THREE.ShaderMaterial({
                        uniforms: {
                            uColor: { value: new THREE.Color(baseCol) },
                            uCore: { value: new THREE.Color(coreCol) },
                            uOpacity: { value: initOpacity }
                        },
                        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }',
                        fragmentShader: 'uniform vec3 uColor; uniform vec3 uCore; uniform float uOpacity; varying vec3 vN; varying vec3 vV; void main(){ float rim=1.0-clamp(abs(dot(normalize(vN),normalize(vV))),0.0,1.0); float alpha=clamp((0.28+pow(rim,1.6)*0.72)*uOpacity,0.0,1.0); vec3 col=mix(uCore,uColor,clamp(rim*1.15,0.0,1.0)); gl_FragColor=vec4(col,alpha); }',
                        transparent: true,
                        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
                        depthWrite: false,
                        side: THREE.DoubleSide
                    });
                    sm.customProgramCacheKey = () => 'yasd_vfx_fresnel_v1';
                    Object.defineProperty(sm, 'opacity', {
                        get() { return sm.uniforms.uOpacity.value; },
                        set(v) { sm.uniforms.uOpacity.value = v; }
                    });
                    return sm;
                }
                return new THREE.MeshBasicMaterial({
                    color: baseCol,
                    transparent: true,
                    opacity: initOpacity,
                    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
                    depthWrite: false,
                    side: THREE.DoubleSide
                });
            };

            const domeGeo = isPoison ? (this._sharedMiasmaCloudGeo || this._sharedDetonationDomeGeo) : this._sharedDetonationDomeGeo;
            const domeOpacity = isPoison ? 0.72 : 0.88;
            const domeMat = !isPoison
                ? mkHdrShaderMat(col.getHex(), prof.core, 'yasd_vfx_blast_dome_v2', { opacity: domeOpacity, hdrGain: 1.18 })
                : createFresnelDomeMat(col, prof.core, domeOpacity, false);
            const domeMesh = new THREE.Mesh(domeGeo, domeMat);
            if (isPoison) domeMesh.scale.set(1.75, 1.35, 1.75);
            group.add(domeMesh);

            const coreGeo = isPoison ? (this._sharedMiasmaCloudGeo || this._sharedDetonationDomeGeo) : this._sharedDetonationDomeGeo;
            const coreMat = new THREE.MeshBasicMaterial({
                color: prof.core,
                transparent: true,
                opacity: 0.95,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                side: THREE.DoubleSide
            });
            const coreMesh = new THREE.Mesh(coreGeo, coreMat);
            coreMesh.scale.setScalar(isPoison ? 1.15 : 0.55);
            group.add(coreMesh);

            const ringGeo = this._sharedSoftRingGeo || (isFrost
                ? (this._sharedFrostNovaRingGeo || this._sharedShockRingGeo)
                : (isAcid ? (this._sharedAcidPoolRingGeo || this._sharedShockRingGeo) : this._sharedShockRingGeo));
            const ringMat = mkHdrShaderMat(isPoison ? prof.secondary : col.getHex(), prof.core, 'yasd_vfx_rune_ring_v2', { opacity: 0.90, hdrGain: 1.18 });
            const ringMesh = new THREE.Mesh(ringGeo, ringMat);
            ringMesh.position.y = 0.02;
            group.add(ringMesh);

            const disposables = [domeMat, coreMat, ringMat];
            let extraMeshes = null;
            let extraMat = null;
            let altDomeMat = null;

            if (isFrost && this._sharedFrostShardGeo) {
                extraMat = new THREE.MeshBasicMaterial({
                    color: 0xe0f7ff,
                    transparent: true,
                    opacity: 0.94,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false
                });
                disposables.push(extraMat);
                extraMeshes = [];
                for (let k = 0; k < 6; k++) {
                    const ang = (k / 6) * Math.PI * 2;
                    const spike = new THREE.Mesh(this._sharedFrostShardGeo, extraMat);
                    const dx = Math.cos(ang), dz = Math.sin(ang);
                    spike.position.set(dx * 0.14, 0.10, dz * 0.14);
                    spike.lookAt(dx * 1.4, 0.45, dz * 1.4);
                    spike.userData = { radialDir: new THREE.Vector3(dx, 0.25, dz).normalize() };
                    group.add(spike);
                    extraMeshes.push(spike);
                }
            } else if (isAcid && this._sharedAcidGlobGeo) {
                extraMat = new THREE.MeshBasicMaterial({
                    color: prof.secondary,
                    transparent: true,
                    opacity: 0.90,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false
                });
                disposables.push(extraMat);
                extraMeshes = [];
                for (let k = 0; k < 5; k++) {
                    const ang = (k / 5) * Math.PI * 2 + 0.3;
                    const glob = new THREE.Mesh(this._sharedAcidGlobGeo, extraMat);
                    const dx = Math.cos(ang), dz = Math.sin(ang);
                    glob.scale.setScalar(0.55);
                    glob.position.set(dx * 0.12, 0.12, dz * 0.12);
                    glob.userData = { radialDir: new THREE.Vector3(dx, 0.55, dz).normalize() };
                    group.add(glob);
                    extraMeshes.push(glob);
                }
            } else if (isPoison && this._sharedMiasmaCloudGeo) {
                altDomeMat = new THREE.MeshBasicMaterial({
                    color: prof.secondary,
                    transparent: true,
                    opacity: 0.78,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false
                });
                disposables.push(altDomeMat);
                extraMeshes = [];
                for (let k = 0; k < 3; k++) {
                    const ang = (k / 3) * Math.PI * 2;
                    const puff = new THREE.Mesh(this._sharedMiasmaCloudGeo, altDomeMat);
                    puff.position.set(Math.cos(ang) * 0.22, 0.22 + k * 0.06, Math.sin(ang) * 0.22);
                    puff.scale.setScalar(0.85);
                    puff.userData = { radialDir: new THREE.Vector3(Math.cos(ang) * 0.4, 0.65, Math.sin(ang) * 0.4) };
                    group.add(puff);
                    extraMeshes.push(puff);
                }
            } else if (isChaosOrNether && this._sharedChaosTorusGeo) {
                extraMat = new THREE.MeshBasicMaterial({
                    color: prof.secondary,
                    transparent: true,
                    opacity: 0.92,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false
                });
                disposables.push(extraMat);
                extraMeshes = [];
                for (let k = 0; k < 2; k++) {
                    const torus = new THREE.Mesh(this._sharedChaosTorusGeo, extraMat);
                    torus.position.y = 0.22;
                    torus.rotation.set(k === 0 ? 0.85 : -0.85, k * 1.1, 0);
                    torus.scale.setScalar(1.35);
                    torus.userData = { spinRate: k === 0 ? 9.0 : -9.0 };
                    group.add(torus);
                    extraMeshes.push(torus);
                }
            }

            const radMult = (opts && Number.isFinite(opts.radius) && opts.radius > 0) ? (1.0 + Math.min(4, opts.radius) * 0.42) : 1.0;
            const baseScaleEff = (scale || 1.0) * radMult;
            const duration = isPoison ? 0.44 : (isFrost ? 0.36 : (0.32 + (radMult - 1.0) * 0.08));
            this._triggerVfxFlash(worldPos, prof.flash, 4.4 * radMult, 9.5 + radMult * 2.5, duration);

                if (this.activeProjectiles.length >= 28) {
                    const oldP = this.activeProjectiles.shift();
                    if (oldP && Array.isArray(oldP.trailBeeds)) {
                        for (const tb of oldP.trailBeeds) if (this.scene && tb && tb.mesh) this.scene.remove(tb.mesh);
                    }
                    if (oldP && oldP.group && this.scene) this.scene.remove(oldP.group);
                    if (oldP && Array.isArray(oldP.disposables)) {
                        for (const d of oldP.disposables) {
                            if (d && !d._sharedGeometry && !d._sharedMaterial && !d._sharedTexture && typeof d.dispose === 'function') d.dispose();
                        }
                    }
                }
            this.activeProjectiles.push({
                kind: 'detonation',
                element: elem,
                group,
                baseScale: baseScaleEff,
                squashY: isAcid ? 0.56 : 1.0,
                domeOpacity,
                domeMat,
                coreMat,
                altDomeMat,
                ringMat,
                extraMat,
                extraMeshes,
                shaderMats: [domeMat, ringMat],
                pLight: null,
                startPos: worldPos.clone(),
                endPos: worldPos.clone(),
                colorHex: prof.color,
                elapsed: 0,
                duration,
                disposables
            });
            if (this.renderGovernor && typeof this.renderGovernor.wake === 'function') {
                this.renderGovernor.wake(1500);
            }
        };

        Dungeon3DProto._resolveCombatEndpoints = function _resolveCombatEndpoints(msgLower, isPlayerAction = true, isRangedOrSpell = false) {
            const playerPos = this._epTmpPlayer || (this._epTmpPlayer = new THREE.Vector3());
            if (this.camera) playerPos.copy(this.camera.position);
            else playerPos.set(0, 0, 0);
            const fwd = this._epTmpFwd || (this._epTmpFwd = new THREE.Vector3());
            fwd.set(0, 0, -1);
            if (this.camera) fwd.applyQuaternion(this.camera.quaternion);

            const maxDist = (isPlayerAction && !isRangedOrSpell) ? 3.8 : 14.0;
            let monsterEntity = null;
            if (this.monsters && this.monsters.size > 0) {
                if (this.targetedMonsterId && this.monsters.has(this.targetedMonsterId)) {
                    const candidate = this.monsters.get(this.targetedMonsterId);
                    if (candidate && (isRangedOrSpell || !isPlayerAction || candidate.position.distanceTo(playerPos) <= maxDist)) {
                        monsterEntity = candidate;
                    }
                }
                if (!monsterEntity) {
                    let bestNamedDist = maxDist;
                    for (const ent of this.monsters.values()) {
                        if (!ent.visible) continue;
                        const mData = ent.monsterData;
                        const mName = ((mData && mData.name) || ent.name || '').toLowerCase();
                        if (mName && msgLower.includes(mName)) {
                            const d = ent.position.distanceTo(playerPos);
                            if (d <= bestNamedDist) {
                                bestNamedDist = d;
                                monsterEntity = ent;
                            }
                        }
                    }
                    if (!monsterEntity) {
                        let bestDist = maxDist;
                        for (const ent of this.monsters.values()) {
                            if (!ent.visible) continue;
                            const d = ent.position.distanceTo(playerPos);
                            if (d < bestDist) {
                                bestDist = d;
                                monsterEntity = ent;
                            }
                        }
                    }
                }
            }
            if (!monsterEntity && Array.isArray(this._dyingMonsters) && this._dyingMonsters.length > 0) {
                let bestDist = maxDist;
                for (const ent of this._dyingMonsters) {
                    if (!ent) continue;
                    const d = ent.position.distanceTo(playerPos);
                    if (d <= bestDist) {
                        bestDist = d;
                        monsterEntity = ent;
                    }
                }
            }

            let monsterPos;
            if (monsterEntity) {
                monsterPos = monsterEntity.position.clone().add(new THREE.Vector3(0, (monsterEntity.modelHeight || 1.4) * 0.55, 0));
            } else {
                const reach = (isPlayerAction && !isRangedOrSpell) ? 1.55 : 3.2;
                monsterPos = playerPos.clone().addScaledVector(fwd, reach);
                monsterPos.y = playerPos.y - 0.15;
            }

            const rightVec = new THREE.Vector3(1, 0, 0);
            if (this.camera) rightVec.applyQuaternion(this.camera.quaternion);
            const toMonster = monsterPos.clone().sub(playerPos).normalize();
            const pan = Math.max(-0.95, Math.min(0.95, toMonster.dot(rightVec)));

            const playerHandPos = playerPos.clone().addScaledVector(fwd, 0.45).addScaledVector(rightVec, 0.18).add(new THREE.Vector3(0, -0.18, 0));
            const playerFacePos = playerPos.clone().addScaledVector(fwd, 0.55);
            const hasLos = monsterEntity ? (monsterEntity.inLos !== false && monsterEntity.visible !== false) : true;

            return {
                startPos: isPlayerAction ? playerHandPos : monsterPos,
                endPos: isPlayerAction ? monsterPos : playerFacePos,
                monsterEntity,
                pan,
                spatialAudio: {
                    worldSpace: true,
                    x: monsterPos.x,
                    y: monsterPos.y,
                    z: monsterPos.z,
                    pan,
                    hasLos,
                    occluded: !hasLos
                }
            };
        };

        Dungeon3DProto.spawnProjectileOrSpellVfx = function spawnProjectileOrSpellVfx(kind, startPos, endPos, colorHex = 0xff6600, opts = {}) {
            this._ensureSharedVfxResources();
            this.activeProjectiles = this.activeProjectiles || [];
            const group = new THREE.Group();
            group.position.copy(startPos);
            if (this.scene) this.scene.add(group);

            const disposables = [];
            let duration = 0.25;
            let onComplete = null;
            let lines = null;
            let mat = null;
            let outerMat = null;
            let innerMat = null;
            let ringMat = null;
            let segMat = null;
            let boltSegMat = null;
            let bluntRingMat = null;
            let bluntDomeMat = null;
            let lanceMat = null;
            let needleMat = null;
            let pillarMat = null;
            let pLight = null;
            let dist = null;
            let vortexRings = null;
            let spinMeshes = null;
            let trailBeeds = null;
            let shaderMats = null;
            const radiusVal = (opts && Number.isFinite(opts.radius)) ? Number(opts.radius) : 0;

            const realmVfx = getRealmVfxProfile(this.realm);
            let effColorHex = colorHex;
            if ((kind === 'slash' || kind === 'crit_slash') && (!opts || !opts.explicitColor)) {
                if (colorHex === 0xffffff || colorHex === 0xffaa00 || colorHex === 0xff6600) {
                    effColorHex = (kind === 'crit_slash') ? realmVfx.critColor : realmVfx.slashColor;
                }
            }
            const col = new THREE.Color(effColorHex);

            if (kind === 'arrow') {
                duration = 0.22;
                let arrowMesh = null;
                if (this._gltfTemplateCache && this._gltfTemplateCache.has('item_arrow')) {
                    arrowMesh = this._cloneCachedGltfTemplate(this._gltfTemplateCache.get('item_arrow'), null, 'item_arrow');
                    if (arrowMesh.children && arrowMesh.children[0]) {
                        arrowMesh.children[0].rotation.set(0, 0, 0);
                        arrowMesh.children[0].position.set(0, 0, 0);
                    }
                    arrowMesh.scale.setScalar(0.42);
                } else {
                    const shaftGeo = createLatheFrustumGeo(0.012, 0.012, 0.65, 6);
                    const shaftMat = new THREE.MeshBasicMaterial({ color: 0xdbeafe });
                    disposables.push(shaftGeo, shaftMat);
                    arrowMesh = new THREE.Mesh(shaftGeo, shaftMat);
                }
                const dir = endPos.clone().sub(startPos).normalize();
                arrowMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
                group.add(arrowMesh);
                onComplete = () => {
                    this.spawnHitSparks(endPos, 0xdbeafe, 12);
                };
            } else if (kind === 'potion') {
                duration = 0.34;
                let bottleMesh = null;
                if (this._gltfTemplateCache && this._gltfTemplateCache.has('ph_potion_bottle')) {
                    bottleMesh = this._cloneCachedGltfTemplate(this._gltfTemplateCache.get('ph_potion_bottle'), '#' + col.getHexString(), 'ph_potion_bottle');
                    bottleMesh.scale.setScalar(0.35);
                } else {
                    const botGeo = createLatheFrustumGeo(0.05, 0.07, 0.20, 8);
                    const botMat = new THREE.MeshBasicMaterial({ color: col });
                    disposables.push(botGeo, botMat);
                    bottleMesh = new THREE.Mesh(botGeo, botMat);
                }
                group.add(bottleMesh);
                onComplete = () => {
                    this.spawnHitSparks(endPos, colorHex, 16);
                };
            } else if (kind === 'slash' || kind === 'crit_slash') {
                duration = (kind === 'crit_slash') ? 0.26 : 0.20;
                group.position.copy(endPos);
                group.lookAt(startPos);

                outerMat = mkHdrShaderMat(col, 0xfff8e7, 'yasd_vfx_slash_arc_v2', { opacity: 0.96, hdrGain: kind === 'crit_slash' ? 1.48 : 1.24 });
                innerMat = new THREE.MeshBasicMaterial({
                    color: 0xffffff,
                    transparent: true,
                    opacity: 0.98,
                    blending: THREE.AdditiveBlending,
                    side: THREE.DoubleSide,
                    depthWrite: false
                });
                shaderMats = [outerMat];
                disposables.push(outerMat, innerMat);

                const blade1 = new THREE.Group();
                blade1.rotation.set(0.28, -0.22, 0.58);
                blade1.add(new THREE.Mesh(this._sharedSlashArcGeo, outerMat));
                blade1.add(new THREE.Mesh(this._sharedSlashCoreGeo, innerMat));
                group.add(blade1);

                if (kind === 'crit_slash') {
                    const blade2 = new THREE.Group();
                    blade2.scale.x = -1;
                    blade2.rotation.set(0.28, 0.22, 0.58);
                    blade2.add(new THREE.Mesh(this._sharedSlashArcGeo, outerMat));
                    blade2.add(new THREE.Mesh(this._sharedSlashCoreGeo, innerMat));
                    group.add(blade2);

                    ringMat = new THREE.MeshBasicMaterial({
                        color: col,
                        transparent: true,
                        opacity: 0.85,
                        blending: THREE.AdditiveBlending,
                        side: THREE.DoubleSide,
                        depthWrite: false
                    });
                    const ringMesh = new THREE.Mesh(this._sharedShockRingGeo, ringMat);
                    ringMesh.position.y = -0.2;
                    group.add(ringMesh);
                    disposables.push(ringMat);

                    this._triggerVfxFlash(endPos, effColorHex, 3.5, 6.0, duration);
                }

                this.spawnHitSparks(endPos, effColorHex, (kind === 'crit_slash') ? 24 : 14, { shockRing: kind === 'crit_slash' });
            } else if (kind === 'axe_cleave') {
                duration = 0.24;
                group.position.copy(endPos);
                group.lookAt(startPos);

                outerMat = new THREE.MeshBasicMaterial({
                    color: col,
                    transparent: true,
                    opacity: 0.96,
                    blending: THREE.AdditiveBlending,
                    side: THREE.DoubleSide,
                    depthWrite: false
                });
                innerMat = new THREE.MeshBasicMaterial({
                    color: 0xfff3cc,
                    transparent: true,
                    opacity: 0.98,
                    blending: THREE.AdditiveBlending,
                    side: THREE.DoubleSide,
                    depthWrite: false
                });
                ringMat = new THREE.MeshBasicMaterial({
                    color: col,
                    transparent: true,
                    opacity: 0.88,
                    blending: THREE.AdditiveBlending,
                    side: THREE.DoubleSide,
                    depthWrite: false
                });
                disposables.push(outerMat, innerMat, ringMat);

                const cleaveArc = new THREE.Group();
                cleaveArc.rotation.set(0.42, -0.15, 0.36);
                cleaveArc.add(new THREE.Mesh(this._sharedCleaveWaveGeo || this._sharedSlashArcGeo, outerMat));
                cleaveArc.add(new THREE.Mesh(this._sharedSlashCoreGeo, innerMat));
                group.add(cleaveArc);

                const shockRing = new THREE.Mesh(this._sharedShockRingGeo, ringMat);
                shockRing.position.y = -0.15;
                group.add(shockRing);

                this._triggerVfxFlash(endPos, col, 3.6, 6.5, duration);
                this.spawnHitSparks(endPos, col, 20, { shockRing: true });
            } else if (kind === 'whip_lash') {
                duration = 0.21;
                lines = [];
                const coreMat = new THREE.LineBasicMaterial({ color: 0xffe4b5, transparent: true, opacity: 0.98 });
                segMat = new THREE.MeshBasicMaterial({
                    color: col,
                    transparent: true,
                    opacity: 0.92,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false
                });
                ringMat = new THREE.MeshBasicMaterial({
                    color: col,
                    transparent: true,
                    opacity: 0.90,
                    blending: THREE.AdditiveBlending,
                    side: THREE.DoubleSide,
                    depthWrite: false
                });
                disposables.push(coreMat, segMat, ringMat);

                const segs = 12;
                const lashPts = [];
                const dxW = endPos.x - startPos.x, dzW = endPos.z - startPos.z;
                const lenW = Math.hypot(dxW, dzW) || 1.0;
                const perpX = -dzW / lenW, perpZ = dxW / lenW;
                for (let i = 0; i <= segs; i++) {
                    const frac = i / segs;
                    const pt = new THREE.Vector3().lerpVectors(startPos, endPos, frac);
                    const wave = Math.sin(frac * Math.PI * 2.5) * (1.0 - frac * 0.6) * 0.22;
                    pt.x += perpX * wave;
                    pt.z += perpZ * wave;
                    pt.y += Math.cos(frac * Math.PI * 2.0) * 0.14 * (1.0 - frac);
                    lashPts.push(pt.sub(startPos));
                }
                if (this._sharedBoltSegGeo) {
                    for (let i = 0; i < lashPts.length - 1; i++) {
                        const p0 = lashPts[i];
                        const p1 = lashPts[i + 1];
                        const segLen = p0.distanceTo(p1);
                        if (segLen > 0.005) {
                            const segMesh = new THREE.Mesh(this._sharedBoltSegGeo, segMat);
                            segMesh.position.copy(p0);
                            segMesh.lookAt(p1);
                            const thickness = 1.25 - (i / lashPts.length) * 0.65;
                            segMesh.scale.set(thickness, thickness, segLen);
                            group.add(segMesh);
                        }
                    }
                }
                const lashGeo = new THREE.BufferGeometry().setFromPoints(lashPts);
                disposables.push(lashGeo);
                const lashLine = new THREE.Line(lashGeo, coreMat);
                group.add(lashLine);
                lines.push(lashLine);

                const crackRing = new THREE.Mesh(this._sharedShockRingGeo, ringMat);
                crackRing.position.copy(endPos).sub(startPos);
                crackRing.lookAt(startPos.clone().sub(endPos));
                group.add(crackRing);

                this._triggerVfxFlash(endPos, col, 2.8, 5.5, duration);
                this.spawnHitSparks(endPos, col, 16, { shockRing: true });
            } else if (kind === 'blunt') {
                duration = 0.24;
                group.position.copy(endPos);

                bluntRingMat = new THREE.MeshBasicMaterial({
                    color: col,
                    transparent: true,
                    opacity: 0.85,
                    blending: THREE.AdditiveBlending,
                    side: THREE.DoubleSide,
                    depthWrite: false
                });
                bluntDomeMat = new THREE.MeshBasicMaterial({
                    color: col,
                    transparent: true,
                    opacity: 0.85,
                    blending: THREE.AdditiveBlending,
                    side: THREE.DoubleSide,
                    depthWrite: false
                });
                disposables.push(bluntRingMat, bluntDomeMat);

                const ring1 = new THREE.Mesh(this._sharedShockRingGeo, bluntRingMat);
                ring1.position.y = 0.02;
                group.add(ring1);

                const ring2 = new THREE.Mesh(this._sharedShockRingGeo, bluntRingMat);
                if (this.camera) {
                    ring2.quaternion.copy(this.camera.quaternion);
                } else {
                    ring2.rotation.x = Math.PI * 0.25;
                }
                group.add(ring2);

                const flashDome = new THREE.Mesh(this._sharedDetonationDomeGeo, bluntDomeMat);
                flashDome.scale.setScalar(0.55);
                group.add(flashDome);

                this._triggerVfxFlash(endPos, col, 3.0, 6.0, duration);
                this.spawnHitSparks(endPos, col, 18, { shockRing: true });
            } else if (kind === 'pierce') {
                duration = 0.19;
                group.position.copy(startPos.clone().lerp(endPos, 0.22));
                group.lookAt(endPos);

                lanceMat = new THREE.MeshBasicMaterial({
                    color: col,
                    transparent: true,
                    opacity: 0.95,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false
                });
                needleMat = new THREE.MeshBasicMaterial({
                    color: 0xffffff,
                    transparent: true,
                    opacity: 0.98,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false
                });
                disposables.push(lanceMat, needleMat);

                const lanceMesh = new THREE.Mesh(this._sharedThrustLanceGeo, lanceMat);
                group.add(lanceMesh);

                const needleMesh = new THREE.Mesh(this._sharedThrustLanceGeo, needleMat);
                needleMesh.scale.set(0.45, 0.45, 1.15);
                group.add(needleMesh);

                const pRing = new THREE.Mesh(this._sharedShockRingGeo, lanceMat);
                pRing.rotation.x = Math.PI / 2;
                group.add(pRing);

                this.spawnHitSparks(endPos, col, 15);
            } else if (kind === 'breath') {
                const prof = resolveElementProfile(opts && opts.element, colorHex, opts);
                const elem = prof.element;
                const bCol = new THREE.Color(prof.color);
                duration = 0.38;
                group.position.copy(startPos);
                group.lookAt(endPos);
                dist = Math.max(1.5, startPos.distanceTo(endPos));

                if (typeof THREE.ShaderMaterial === 'function') {
                    outerMat = new THREE.ShaderMaterial({
                        uniforms: {
                            uColor: { value: new THREE.Color(bCol) },
                            uCore: { value: new THREE.Color(prof.core) },
                            uOpacity: { value: elem === 'poison' ? 0.68 : 0.72 }
                        },
                        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }',
                        fragmentShader: 'uniform vec3 uColor; uniform vec3 uCore; uniform float uOpacity; varying vec3 vN; varying vec3 vV; void main(){ float rim=1.0-clamp(abs(dot(normalize(vN),normalize(vV))),0.0,1.0); float alpha=clamp((0.28+pow(rim,1.6)*0.72)*uOpacity,0.0,1.0); vec3 col=mix(uCore,uColor,clamp(rim*1.15,0.0,1.0)); gl_FragColor=vec4(col,alpha); }',
                        transparent: true,
                        blending: elem === 'poison' ? THREE.NormalBlending : THREE.AdditiveBlending,
                        side: THREE.DoubleSide,
                        depthWrite: false
                    });
                    outerMat.customProgramCacheKey = () => 'yasd_vfx_fresnel_v1';
                    Object.defineProperty(outerMat, 'opacity', {
                        get() { return outerMat.uniforms.uOpacity.value; },
                        set(v) { outerMat.uniforms.uOpacity.value = v; }
                    });
                } else {
                    outerMat = new THREE.MeshBasicMaterial({
                        color: bCol,
                        transparent: true,
                        opacity: elem === 'poison' ? 0.68 : 0.72,
                        blending: elem === 'poison' ? THREE.NormalBlending : THREE.AdditiveBlending,
                        side: THREE.DoubleSide,
                        depthWrite: false
                    });
                }
                innerMat = new THREE.MeshBasicMaterial({
                    color: prof.core,
                    transparent: true,
                    opacity: 0.85,
                    blending: THREE.AdditiveBlending,
                    side: THREE.DoubleSide,
                    depthWrite: false
                });
                ringMat = new THREE.MeshBasicMaterial({
                    color: elem === 'poison' ? prof.secondary : bCol,
                    transparent: true,
                    opacity: 0.80,
                    blending: THREE.AdditiveBlending,
                    side: THREE.DoubleSide,
                    depthWrite: false
                });
                disposables.push(outerMat, innerMat, ringMat);

                const outerCone = new THREE.Mesh(this._sharedBreathConeGeo, outerMat);
                group.add(outerCone);

                const innerCone = new THREE.Mesh(this._sharedBreathConeGeo, innerMat);
                innerCone.scale.set(0.55, 0.55, 0.92);
                group.add(innerCone);

                vortexRings = [];
                const ringFracs = [0.33, 0.66, 0.95];
                const vRingGeo = elem === 'frost'
                    ? (this._sharedFrostNovaRingGeo || this._sharedShockRingGeo)
                    : (elem === 'chaos' || elem === 'nether')
                        ? (this._sharedChaosTorusGeo || this._sharedShockRingGeo)
                        : this._sharedShockRingGeo;
                for (let r = 0; r < ringFracs.length; r++) {
                    const vRing = new THREE.Mesh(vRingGeo, ringMat);
                    if (vRingGeo !== this._sharedChaosTorusGeo) vRing.rotation.x = Math.PI / 2;
                    vRing.position.z = 1.45 * ringFracs[r];
                    const sc = 0.5 + ringFracs[r] * 0.8;
                    vRing.scale.set(sc, sc, sc);
                    group.add(vRing);
                    vortexRings.push(vRing);
                }

                // Element-specific silhouette inclusions inside breath cone
                const elemGeo = elem === 'frost' ? this._sharedFrostShardGeo
                    : elem === 'acid' ? this._sharedAcidGlobGeo
                    : elem === 'poison' ? this._sharedMiasmaCloudGeo
                    : null;
                if (elemGeo) {
                    const elemMat = elem === 'frost' ? innerMat : ringMat;
                    for (let k = 0; k < 4; k++) {
                        const fz = 0.35 + k * 0.28;
                        const ang = k * 1.65;
                        const rad = 0.14 + k * 0.05;
                        const piece = new THREE.Mesh(elemGeo, elemMat);
                        piece.position.set(Math.cos(ang) * rad, Math.sin(ang) * rad, fz);
                        piece.scale.setScalar(elem === 'frost' ? 0.85 : 0.65);
                        group.add(piece);
                        vortexRings.push(piece);
                    }
                }

                this._triggerVfxFlash(startPos.clone().lerp(endPos, 0.5), prof.flash, 4.5, 11.0, duration);

                onComplete = () => {
                    this.spawnDetonationDome(endPos, prof.color, 1.15, { element: elem });
                    this.spawnHitSparks(endPos, prof.color, 24, {
                        shockRing: true,
                        secondaryColor: prof.secondary,
                        gravity: elem === 'poison' ? -1.4 : (elem === 'acid' ? 8.5 : 6.0)
                    });
                };
            } else if (kind === 'fireball' || kind === 'bolt' || kind === 'frost' || kind === 'frost_bolt' || kind === 'acid' || kind === 'acid_bolt' || kind === 'poison' || kind === 'nether' || kind === 'chaos' || kind === 'magic' || kind === 'mana' || kind === 'force') {
                const elemKey = (kind === 'bolt' || kind === 'fireball' || kind === 'magic') ? ((opts && opts.element) || (kind === 'magic' ? 'magic' : 'fire')) : kind;
                const prof = resolveElementProfile(elemKey, colorHex, opts);
                const elem = prof.element;
                const eCol = new THREE.Color(prof.color);
                duration = prof.duration;
                const isBoltVariant = kind === 'bolt' || kind.endsWith('_bolt');
                const scaleMult = isBoltVariant ? 0.78 : (radiusVal >= 2 ? 1.24 : 1.0);
                const isPlasma = elem !== 'poison';

                innerMat = isPlasma
                    ? mkHdrShaderMat(prof.color, prof.core, 'yasd_vfx_plasma_orb_v2', { opacity: 0.98, hdrGain: 1.24 })
                    : new THREE.MeshBasicMaterial({ color: prof.core, transparent: true, opacity: 0.98, blending: THREE.AdditiveBlending, depthWrite: false });
                outerMat = isPlasma
                    ? mkHdrShaderMat(eCol.getHex(), prof.secondary, 'yasd_vfx_blast_dome_v2', { opacity: 0.82, hdrGain: 1.12 })
                    : new THREE.MeshBasicMaterial({ color: eCol, transparent: true, opacity: 0.74, blending: THREE.NormalBlending, depthWrite: false });
                ringMat = mkHdrShaderMat(elem === 'poison' ? prof.secondary : eCol.getHex(), prof.core, 'yasd_vfx_rune_ring_v2', { opacity: 0.88, hdrGain: 1.18 });
                disposables.push(innerMat, outerMat, ringMat);
                spinMeshes = [];
                shaderMats = [ringMat];
                if (isPlasma) shaderMats.push(innerMat, outerMat);

                if (elem === 'frost') {
                    // Crystalline ice shard cluster aimed along flight vector + hexagonal ice halo
                    group.lookAt(endPos);
                    const coreMesh = new THREE.Mesh(this._sharedOrbCoreGeo, innerMat);
                    coreMesh.scale.setScalar(scaleMult * 0.85);
                    group.add(coreMesh);

                    const shardGeo = this._sharedFrostShardGeo || this._sharedOrbShellGeo;
                    const leadShard = new THREE.Mesh(shardGeo, outerMat);
                    leadShard.scale.setScalar(scaleMult * 1.45);
                    group.add(leadShard);
                    spinMeshes.push(leadShard);

                    for (let k = 0; k < 3; k++) {
                        const ang = (k / 3) * Math.PI * 2;
                        const sat = new THREE.Mesh(shardGeo, innerMat);
                        sat.position.set(Math.cos(ang) * 0.14 * scaleMult, Math.sin(ang) * 0.14 * scaleMult, -0.05);
                        sat.scale.setScalar(scaleMult * 0.82);
                        group.add(sat);
                        spinMeshes.push(sat);
                    }

                    const hexRing = new THREE.Mesh(this._sharedFrostNovaRingGeo || this._sharedShockRingGeo, ringMat);
                    hexRing.rotation.x = Math.PI / 2;
                    hexRing.scale.setScalar(scaleMult * 0.95);
                    group.add(hexRing);
                    spinMeshes.push(hexRing);
                } else if (elem === 'acid') {
                    // Bubbling green vitriol glob + orbiting droplets
                    const globGeo = this._sharedAcidGlobGeo || this._sharedOrbShellGeo;
                    const mainGlob = new THREE.Mesh(globGeo, outerMat);
                    mainGlob.scale.setScalar(scaleMult * 1.25);
                    group.add(mainGlob);
                    spinMeshes.push(mainGlob);

                    const innerAcid = new THREE.Mesh(this._sharedOrbCoreGeo, innerMat);
                    innerAcid.scale.setScalar(scaleMult * 0.80);
                    group.add(innerAcid);

                    for (let k = 0; k < 3; k++) {
                        const ang = (k / 3) * Math.PI * 2;
                        const drop = new THREE.Mesh(globGeo, ringMat);
                        drop.position.set(Math.cos(ang) * 0.16 * scaleMult, Math.sin(ang) * 0.12 * scaleMult, (k - 1) * 0.08);
                        drop.scale.setScalar(scaleMult * 0.45);
                        group.add(drop);
                        spinMeshes.push(drop);
                    }
                } else if (elem === 'poison') {
                    // Swirling noxious purple + emerald dual-tone miasma cloud
                    const cloudGeo = this._sharedMiasmaCloudGeo || this._sharedOrbShellGeo;
                    const outerCloud = new THREE.Mesh(cloudGeo, outerMat);
                    outerCloud.scale.setScalar(scaleMult * 1.15);
                    group.add(outerCloud);
                    spinMeshes.push(outerCloud);

                    const emeraldCore = new THREE.Mesh(cloudGeo, innerMat);
                    emeraldCore.scale.setScalar(scaleMult * 0.72);
                    emeraldCore.position.set(0.05, 0.03, 0);
                    group.add(emeraldCore);
                    spinMeshes.push(emeraldCore);

                    const orbitPuff = new THREE.Mesh(cloudGeo, ringMat);
                    orbitPuff.scale.setScalar(scaleMult * 0.52);
                    orbitPuff.position.set(-0.14 * scaleMult, -0.04, 0.08);
                    group.add(orbitPuff);
                    spinMeshes.push(orbitPuff);
                } else if (elem === 'nether' || elem === 'chaos') {
                    // Singularity orb + counter-spinning tilted Chaos/Nether torus rings
                    const innerMesh = new THREE.Mesh(this._sharedOrbCoreGeo, innerMat);
                    innerMesh.scale.setScalar(scaleMult * 0.95);
                    group.add(innerMesh);

                    const outerMesh = new THREE.Mesh(this._sharedOrbShellGeo, outerMat);
                    outerMesh.scale.setScalar(scaleMult);
                    group.add(outerMesh);

                    const torusGeo = this._sharedChaosTorusGeo || this._sharedShockRingGeo;
                    for (let k = 0; k < 2; k++) {
                        const ring = new THREE.Mesh(torusGeo, ringMat);
                        ring.rotation.set(k === 0 ? 0.75 : -0.75, k * 1.1, 0);
                        ring.scale.setScalar(scaleMult * (k === 0 ? 1.05 : 0.85));
                        group.add(ring);
                        spinMeshes.push(ring);
                    }
                } else if (elem === 'magic') {
                    const innerMesh = new THREE.Mesh(this._sharedOrbCoreGeo, innerMat);
                    innerMesh.scale.setScalar(scaleMult * 0.95);
                    group.add(innerMesh);
                    const outerMesh = new THREE.Mesh(this._sharedOrbShellGeo, outerMat);
                    outerMesh.scale.setScalar(scaleMult * 1.15);
                    group.add(outerMesh);
                    spinMeshes.push(outerMesh);
                    const torusGeo = this._sharedChaosTorusGeo || this._sharedShockRingGeo;
                    for (let k = 0; k < 2; k++) {
                        const rMesh = new THREE.Mesh(torusGeo, ringMat);
                        rMesh.rotation.set(k === 0 ? 0.65 : -0.65, k * 1.3, 0);
                        rMesh.scale.setScalar(scaleMult * (1.08 - k * 0.16));
                        group.add(rMesh);
                        spinMeshes.push(rMesh);
                    }
                } else {
                    // Blazing Fireball / Fire Bolt
                    const innerMesh = new THREE.Mesh(this._sharedOrbCoreGeo, innerMat);
                    innerMesh.scale.setScalar(scaleMult);
                    group.add(innerMesh);

                    const outerMesh = new THREE.Mesh(this._sharedOrbShellGeo, outerMat);
                    outerMesh.scale.setScalar(scaleMult);
                    group.add(outerMesh);
                    spinMeshes.push(outerMesh);

                    const coronaRing = new THREE.Mesh(this._sharedSoftRingGeo || this._sharedShockRingGeo, ringMat);
                    coronaRing.scale.setScalar(scaleMult * 0.9);
                    coronaRing.lookAt(endPos);
                    group.add(coronaRing);
                    spinMeshes.push(coronaRing);
                }

                if (this._sharedOrbCoreGeo && this.scene) {
                    trailBeeds = [];
                    const trMat = mkHdrShaderMat(prof.color, prof.core, 'yasd_vfx_glow_sprite_v2', { opacity: 0.72, hdrGain: 1.4 });
                    disposables.push(trMat);
                    for (let ti = 0; ti < 6; ti++) {
                        const bead = new THREE.Mesh(this._sharedOrbCoreGeo, trMat);
                        bead.scale.setScalar(scaleMult * (0.58 - ti * 0.08));
                        bead.position.copy(startPos);
                        this.scene.add(bead);
                        trailBeeds.push({ mesh: bead, lag: (ti + 1) * 0.045 });
                    }
                }

                const trailGravity = elem === 'poison' ? -1.2 : (elem === 'acid' ? 8.5 : (elem === 'frost' ? 2.2 : 6.0));
                this.spawnHitSparks(startPos.clone().lerp(endPos, 0.35), prof.color, 12, { secondaryColor: prof.secondary, gravity: trailGravity });
                this.spawnHitSparks(startPos.clone().lerp(endPos, 0.65), prof.secondary, 12, { secondaryColor: prof.core, gravity: trailGravity });

                this._triggerVfxFlash(endPos, prof.flash, 3.8, 10.0, duration);

                onComplete = () => {
                    this.spawnDetonationDome(endPos, prof.color, isBoltVariant ? 0.72 : 1.05, { element: elem, radius: radiusVal });
                    this.spawnHitSparks(endPos, prof.color, 20 + Math.min(16, radiusVal * 4), {
                        shockRing: true,
                        secondaryColor: prof.secondary,
                        gravity: trailGravity,
                        duration: elem === 'poison' ? 0.46 : 0.38
                    });
                };
            } else if (kind === 'beam') {
                const prof = resolveElementProfile((opts && opts.element) || 'magic', colorHex, opts);
                duration = 0.30;
                const dVec = endPos.clone().sub(startPos);
                const beamLen = Math.max(0.8, dVec.length());
                group.position.copy(startPos);
                group.lookAt(endPos);
                pillarMat = mkHdrShaderMat(prof.color, prof.core, 'yasd_vfx_energy_beam_v2', { opacity: 0.94, hdrGain: 1.38 });
                const sheathMat = mkHdrShaderMat(prof.secondary, prof.core, 'yasd_vfx_energy_beam_v2', { opacity: 0.44, hdrGain: 1.18 });
                ringMat = mkHdrShaderMat(prof.secondary, prof.core, 'yasd_vfx_rune_ring_v2', { opacity: 0.88, hdrGain: 1.22 });
                disposables.push(pillarMat, sheathMat, ringMat);
                shaderMats = [pillarMat, sheathMat, ringMat];
                if (!this._sharedBeamCoreGeo) {
                    const cg = createLatheFrustumGeo(0.085, 0.085, 1.0, 8, false);
                    cg.rotateX(Math.PI * 0.5);
                    cg.translate(0, 0, 0.5);
                    cg._sharedGeometry = true;
                    this._sharedBeamCoreGeo = cg;
                }
                if (!this._sharedBeamSheathGeo) {
                    const sg = createLatheFrustumGeo(0.18, 0.14, 1.0, 10, true);
                    sg.rotateX(Math.PI * 0.5);
                    sg.translate(0, 0, 0.5);
                    sg._sharedGeometry = true;
                    this._sharedBeamSheathGeo = sg;
                }
                const coreMesh = new THREE.Mesh(this._sharedBeamCoreGeo, pillarMat);
                coreMesh.scale.set(1, 1, beamLen);
                const sheathMesh = new THREE.Mesh(this._sharedBeamSheathGeo, sheathMat);
                sheathMesh.scale.set(1, 1, beamLen);
                group.add(coreMesh);
                group.add(sheathMesh);
                spinMeshes = [];
                for (let rk = 0; rk < 3; rk++) {
                    const rg = new THREE.Mesh(this._sharedSoftRingGeo || this._sharedShockRingGeo, ringMat);
                    rg.rotation.x = Math.PI * 0.5;
                    rg.position.z = beamLen * (0.2 + rk * 0.3);
                    rg.scale.setScalar(1.1);
                    group.add(rg);
                    spinMeshes.push(rg);
                }
                this._triggerVfxFlash(endPos, prof.core, 4.4, 9.5, duration);
                this.spawnHitSparks(endPos, prof.color, 22, { shockRing: true, secondaryColor: prof.core });
                onComplete = () => {
                    this.spawnDetonationDome(endPos, prof.color, 0.85, { element: prof.element, radius: radiusVal });
                };
            } else if (kind === 'teleport') {
                const prof = resolveElementProfile((opts && opts.element) || 'magic', colorHex || 0xa78bfa, opts);
                duration = 0.52;
                pillarMat = mkHdrShaderMat(prof.color, prof.core, 'yasd_vfx_energy_beam_v2', { opacity: 0.88, hdrGain: 1.24 });
                ringMat = mkHdrShaderMat(prof.secondary, prof.core, 'yasd_vfx_rune_ring_v2', { opacity: 0.92, hdrGain: 1.20 });
                disposables.push(pillarMat, ringMat);
                shaderMats = [pillarMat, ringMat];
                group.position.copy(endPos);
                if (this._sharedAuraCylinderGeo) {
                    const colM = new THREE.Mesh(this._sharedAuraCylinderGeo, pillarMat);
                    colM.scale.set(0.85, 1.8, 0.85);
                    group.add(colM);
                }
                spinMeshes = [];
                for (let k = 0; k < 3; k++) {
                    const hRing = new THREE.Mesh(this._sharedSoftRingGeo || this._sharedShockRingGeo, ringMat);
                    hRing.position.y = -0.5 + k * 0.45;
                    hRing.scale.setScalar(1.25 - k * 0.16);
                    group.add(hRing);
                    spinMeshes.push(hRing);
                }
                this._triggerVfxFlash(endPos, prof.color, 3.8, 8.5, duration);
                this.spawnHitSparks(endPos, prof.color, 20, { shockRing: true, secondaryColor: prof.core, gravity: -3.2 });
                if (typeof window !== 'undefined' && window.Dungeon3DAtmosphere && typeof window.Dungeon3DAtmosphere.triggerEdgeVignette === 'function') {
                    window.Dungeon3DAtmosphere.triggerEdgeVignette('teleport');
                }
            } else if (kind === 'lightning') {
                duration = 0.28;
                lines = [];
                const coreMat = new THREE.LineBasicMaterial({ color: 0xeeffff, transparent: true, opacity: 1.0 });
                const outerLineMat = new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.92 });
                boltSegMat = new THREE.MeshBasicMaterial({
                    color: 0xccffff,
                    transparent: true,
                    opacity: 0.92,
                    blending: THREE.AdditiveBlending,
                    depthWrite: false
                });
                ringMat = new THREE.MeshBasicMaterial({
                    color: col,
                    transparent: true,
                    opacity: 0.85,
                    blending: THREE.AdditiveBlending,
                    side: THREE.DoubleSide,
                    depthWrite: false
                });
                disposables.push(coreMat, outerLineMat, boltSegMat, ringMat);

                const ptCount = 12;
                const corePts = [];
                for (let i = 0; i < ptCount; i++) {
                    const frac = i / (ptCount - 1);
                    const pt = new THREE.Vector3().lerpVectors(startPos, endPos, frac);
                    if (i > 0 && i < ptCount - 1) {
                        pt.x += (Math.random() - 0.5) * 0.22;
                        pt.y += (Math.random() - 0.5) * 0.22;
                        pt.z += (Math.random() - 0.5) * 0.22;
                    }
                    corePts.push(pt.clone().sub(startPos));
                }
                if (this._sharedBoltSegGeo) {
                    for (let i = 0; i < corePts.length - 1; i++) {
                        const p0 = corePts[i];
                        const p1 = corePts[i + 1];
                        const segLen = p0.distanceTo(p1);
                        if (segLen > 0.005) {
                            const segMesh = new THREE.Mesh(this._sharedBoltSegGeo, boltSegMat);
                            segMesh.position.copy(p0);
                            segMesh.lookAt(p1);
                            segMesh.scale.set(1.15, 1.15, segLen);
                            group.add(segMesh);
                        }
                    }
                }
                const coreGeo = new THREE.BufferGeometry().setFromPoints(corePts);
                disposables.push(coreGeo);
                const coreLine = new THREE.Line(coreGeo, coreMat);
                coreLine.userData = { isMainArc: true };
                group.add(coreLine);
                lines.push(coreLine);

                for (let arc = 0; arc < 3; arc++) {
                    const pts = [];
                    for (let i = 0; i < ptCount; i++) {
                        const frac = i / (ptCount - 1);
                        const pt = new THREE.Vector3().lerpVectors(startPos, endPos, frac);
                        if (i > 0 && i < ptCount - 1) {
                            pt.x += (Math.random() - 0.5) * 0.42;
                            pt.y += (Math.random() - 0.5) * 0.42;
                            pt.z += (Math.random() - 0.5) * 0.42;
                        }
                        pts.push(pt.clone().sub(startPos));
                    }
                    const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
                    disposables.push(lineGeo);
                    const line = new THREE.Line(lineGeo, outerLineMat);
                    line.userData = { isMainArc: true };
                    group.add(line);
                    lines.push(line);
                }

                const branchFractions = [0.30, 0.55, 0.75];
                for (let b = 0; b < branchFractions.length; b++) {
                    const frac = branchFractions[b];
                    const anchorPt = corePts[Math.min(corePts.length - 1, Math.round(frac * (corePts.length - 1)))] || corePts[0];
                    const branchPts = [anchorPt.clone()];
                    const curPt = anchorPt.clone();
                    const forkDir = new THREE.Vector3(
                        (Math.random() - 0.5) * 0.8,
                        (Math.random() - 0.2) * 0.6,
                        (Math.random() - 0.5) * 0.8
                    ).normalize();
                    for (let step = 1; step <= 4; step++) {
                        curPt.addScaledVector(forkDir, 0.20);
                        curPt.x += (Math.random() - 0.5) * 0.15;
                        curPt.y += (Math.random() - 0.5) * 0.15;
                        curPt.z += (Math.random() - 0.5) * 0.15;
                        branchPts.push(curPt.clone());
                    }
                    const bGeo = new THREE.BufferGeometry().setFromPoints(branchPts);
                    disposables.push(bGeo);
                    const bLine = new THREE.Line(bGeo, outerLineMat);
                    group.add(bLine);
                    lines.push(bLine);
                }

                const strikeRing = new THREE.Mesh(this._sharedShockRingGeo, ringMat);
                strikeRing.position.copy(endPos).sub(startPos);
                strikeRing.position.y += 0.02;
                group.add(strikeRing);

                this._triggerVfxFlash(endPos, colorHex, 4.5, 10.0, duration);

                onComplete = () => {
                    this.spawnDetonationDome(endPos, colorHex, 0.65, { element: 'elec' });
                    this.spawnHitSparks(endPos, colorHex, 18, { shockRing: true, secondaryColor: 0xeeffff });
                };
            } else if (kind === 'aura') {
                duration = 0.62;
                pillarMat = new THREE.MeshBasicMaterial({
                    color: col,
                    transparent: true,
                    opacity: 0.42,
                    blending: THREE.AdditiveBlending,
                    side: THREE.DoubleSide,
                    depthWrite: false
                });
                ringMat = new THREE.MeshBasicMaterial({
                    color: col,
                    transparent: true,
                    opacity: 0.85,
                    blending: THREE.AdditiveBlending,
                    side: THREE.DoubleSide,
                    depthWrite: false
                });
                disposables.push(pillarMat, ringMat);

                const pillarMesh = new THREE.Mesh(this._sharedAuraCylinderGeo, pillarMat);
                group.add(pillarMesh);

                const yOffsets = [-0.35, 0.0, 0.35];
                for (const yOff of yOffsets) {
                    const rMesh = new THREE.Mesh(this._sharedShockRingGeo, ringMat);
                    rMesh.position.y = yOff;
                    group.add(rMesh);
                }

                this._triggerVfxFlash(startPos, colorHex, 3.2, 7.0, duration);
                this.spawnHitSparks(startPos, colorHex, 16);
            } else if (kind === 'song') {
                duration = 0.72;
                const sCol = new THREE.Color(effColorHex || realmVfx.auraColor);
                ringMat = new THREE.MeshBasicMaterial({
                    color: sCol,
                    transparent: true,
                    opacity: 0.90,
                    blending: THREE.AdditiveBlending,
                    side: THREE.DoubleSide,
                    depthWrite: false
                });
                outerMat = new THREE.MeshBasicMaterial({
                    color: 0xfef3c7,
                    transparent: true,
                    opacity: 0.75,
                    blending: THREE.AdditiveBlending,
                    side: THREE.DoubleSide,
                    depthWrite: false
                });
                disposables.push(ringMat, outerMat);

                const r1 = new THREE.Mesh(this._sharedShockRingGeo, ringMat);
                r1.position.y = -0.35;
                group.add(r1);

                const r2 = new THREE.Mesh(this._sharedShockRingGeo, outerMat);
                r2.position.y = 0.08;
                r2.scale.setScalar(0.75);
                group.add(r2);

                this._triggerVfxFlash(startPos, sCol.getHex(), 2.8, 7.5, duration);
                this.spawnHitSparks(startPos, sCol.getHex(), 14, { secondaryColor: 0xfef3c7, gravity: -1.6 });
            } else if (kind === 'invocation') {
                duration = 0.68;
                const iCol = new THREE.Color(effColorHex || realmVfx.castColor);
                pillarMat = new THREE.MeshBasicMaterial({
                    color: iCol,
                    transparent: true,
                    opacity: 0.48,
                    blending: THREE.AdditiveBlending,
                    side: THREE.DoubleSide,
                    depthWrite: false
                });
                ringMat = new THREE.MeshBasicMaterial({
                    color: 0xffffff,
                    transparent: true,
                    opacity: 0.88,
                    blending: THREE.AdditiveBlending,
                    side: THREE.DoubleSide,
                    depthWrite: false
                });
                disposables.push(pillarMat, ringMat);

                const beam = new THREE.Mesh(this._sharedAuraCylinderGeo, pillarMat);
                group.add(beam);

                const wardGeo = this._sharedFrostNovaRingGeo || this._sharedShockRingGeo;
                const ward = new THREE.Mesh(wardGeo, ringMat);
                ward.position.y = -0.42;
                ward.scale.setScalar(1.25);
                group.add(ward);

                this._triggerVfxFlash(endPos || startPos, iCol.getHex(), 3.6, 8.5, duration);
                this.spawnHitSparks(endPos || startPos, iCol.getHex(), 16, { shockRing: true, secondaryColor: 0xfef3c7 });
            }

                if (this.activeProjectiles.length >= 28) {
                    const oldP = this.activeProjectiles.shift();
                    if (oldP && Array.isArray(oldP.trailBeeds)) {
                        for (const tb of oldP.trailBeeds) if (this.scene && tb && tb.mesh) this.scene.remove(tb.mesh);
                    }
                    if (oldP && oldP.group && this.scene) this.scene.remove(oldP.group);
                    if (oldP && Array.isArray(oldP.disposables)) {
                        for (const d of oldP.disposables) {
                            if (d && !d._sharedGeometry && !d._sharedMaterial && !d._sharedTexture && typeof d.dispose === 'function') d.dispose();
                        }
                    }
                }
            this.activeProjectiles.push({
                kind,
                group,
                startPos: startPos.clone(),
                endPos: endPos.clone(),
                colorHex,
                elapsed: 0,
                duration,
                lines,
                mat,
                outerMat,
                innerMat,
                ringMat,
                segMat,
                boltSegMat,
                bluntRingMat,
                bluntDomeMat,
                lanceMat,
                needleMat,
                pillarMat,
                pLight,
                dist,
                vortexRings,
                spinMeshes,
                trailBeeds,
                shaderMats,
                onComplete,
                disposables
            });
            if (kind === 'aura' || kind === 'song' || kind === 'invocation') {
                if (typeof this.spawnRealmCastSignature === 'function') {
                    this.spawnRealmCastSignature(startPos, endPos, effColorHex, opts);
                }
            } else if (kind === 'fireball' || kind === 'frost' || kind === 'acid' || kind === 'poison' || kind === 'nether' || kind === 'chaos' || kind === 'lightning' || kind === 'magic' || kind === 'beam') {
                if (!opts || opts.isPlayerSource !== false) {
                    if (typeof this.spawnRealmCastSignature === 'function') {
                        this.spawnRealmCastSignature(startPos, endPos, effColorHex, opts);
                    }
                }
            }
            if (colorHex) this._lastCastElemColor = colorHex;
            if (this.renderGovernor && typeof this.renderGovernor.wake === 'function') {
                this.renderGovernor.wake(1500);
            }
        };

        Dungeon3DProto.spawnRealmCastSignature = function spawnRealmCastSignature(startPos, endPos, colorHex, opts = {}) {
            if (typeof THREE === 'undefined' || !startPos) return null;
            this._ensureSharedVfxResources();
            this._activeCastSignatures = this._activeCastSignatures || [];
            if (this._activeCastSignatures.length >= 12) {
                const oldSig = this._activeCastSignatures.shift();
                if (this.scene && oldSig && oldSig.group) this.scene.remove(oldSig.group);
                if (oldSig && Array.isArray(oldSig.disposables)) {
                    for (const d of oldSig.disposables) {
                        if (d && !d._sharedGeometry && !d._sharedMaterial && !d._sharedTexture && typeof d.dispose === 'function') d.dispose();
                    }
                }
            }
            const rProf = getRealmVfxProfile(opts && opts.realm ? opts.realm : this.realm);
            const style = (opts && opts.castStyle) || rProf.castStyle || 'forge_flame';
            const baseCol = new THREE.Color(colorHex !== undefined && colorHex !== null ? colorHex : rProf.castColor);
            const accCol = new THREE.Color(rProf.auraColor || rProf.critColor || 0xfde68a);

            const group = new THREE.Group();
            group.position.copy(startPos);
            if (this.scene) this.scene.add(group);

            const disposables = [];
            const spinMeshes = [];
            const blendMode = THREE.AdditiveBlending;
            const ringMat = mkHdrShaderMat(baseCol.getHex(), accCol.getHex(), 'yasd_vfx_rune_ring_v2', { opacity: 0.90, hdrGain: 1.18 });
            const outerMat = new THREE.MeshBasicMaterial({
                color: accCol,
                map: style === 'talisman_flare' ? createOfudaTexture(THREE) : null,
                transparent: true,
                opacity: 0.80,
                blending: blendMode,
                side: THREE.DoubleSide,
                depthWrite: false
            });
            const pillarMat = new THREE.MeshBasicMaterial({
                color: baseCol,
                transparent: true,
                opacity: 0.44,
                blending: blendMode,
                side: THREE.DoubleSide,
                depthWrite: false
            });
            disposables.push(ringMat, outerMat, pillarMat);

            let duration = 0.52;
            const ringGeo = this._sharedSoftRingGeo || this._sharedFrostNovaRingGeo || this._sharedShockRingGeo;
            const torusGeo = this._sharedChaosTorusGeo || this._sharedShockRingGeo;

            if (style === 'talisman_flare') {
                // Hengband: 4 orbiting vermilion-gold flat paper ofuda talisman cards flaring outward
                const cardGeo = this._sharedOfudaCardGeo || this._sharedShockRingGeo;
                for (let k = 0; k < 4; k++) {
                    const ang = (k / 4) * Math.PI * 2;
                    const card = new THREE.Mesh(cardGeo, outerMat);
                    card.position.set(Math.cos(ang) * 0.28, -0.02 + (k % 2) * 0.12, Math.sin(ang) * 0.28);
                    card.scale.setScalar(1.0);
                    card.rotation.y = -ang;
                    group.add(card);
                    spinMeshes.push(card);
                }
            } else if (style === 'harmonic_song') {
                // Sil-Q: twin undulating silver-sapphire acoustic chord rings
                for (let k = 0; k < 2; k++) {
                    const wave = new THREE.Mesh(ringGeo, k === 0 ? ringMat : outerMat);
                    wave.position.y = -0.25 + k * 0.30;
                    wave.scale.setScalar(0.85 + k * 0.35);
                    group.add(wave);
                    spinMeshes.push(wave);
                }
                duration = 0.62;
            } else if (style === 'chaos_rift') {
                // FrogComposband: counter-rotating tilted chaos tori
                for (let k = 0; k < 2; k++) {
                    const tMesh = new THREE.Mesh(torusGeo, k === 0 ? outerMat : pillarMat);
                    tMesh.rotation.set(k === 0 ? 0.78 : -0.78, k * 1.1, 0);
                    tMesh.scale.setScalar(1.15);
                    group.add(tMesh);
                    spinMeshes.push(tMesh);
                }
            } else if (style === 'arcane_zap') {
                // NetHack: rotating geometric hex sigil + crackling cyan rim
                const hex = new THREE.Mesh(ringGeo, ringMat);
                hex.position.y = -0.18;
                hex.scale.setScalar(1.15);
                group.add(hex);
                spinMeshes.push(hex);
                const inner = new THREE.Mesh(ringGeo, outerMat);
                inner.rotation.x = Math.PI * 0.5;
                inner.scale.setScalar(0.75);
                group.add(inner);
                spinMeshes.push(inner);
            } else if (style === 'god_pillar') {
                // DCSS: radiant divine light column + golden ward ring
                const col = new THREE.Mesh(this._sharedAuraCylinderGeo, pillarMat);
                col.scale.set(0.65, 1.35, 0.65);
                group.add(col);
                const halo = new THREE.Mesh(ringGeo, outerMat);
                halo.position.y = -0.35;
                halo.scale.setScalar(1.3);
                group.add(halo);
                spinMeshes.push(halo);
            } else if (style === 'alchemical_bloom') {
                // Brogue: buoyant emerald-teal spore cluster + mist halo
                const ring = new THREE.Mesh(ringGeo, ringMat);
                ring.position.y = -0.32;
                group.add(ring);
                spinMeshes.push(ring);
                const cloudGeo = this._sharedMiasmaCloudGeo || this._sharedOrbShellGeo;
                for (let k = 0; k < 3; k++) {
                    const ang = (k / 3) * Math.PI * 2;
                    const spore = new THREE.Mesh(cloudGeo, outerMat);
                    spore.position.set(Math.cos(ang) * 0.22, -0.05 + k * 0.10, Math.sin(ang) * 0.22);
                    spore.scale.setScalar(0.45);
                    group.add(spore);
                    spinMeshes.push(spore);
                }
            } else if (style === 'gilded_ward') {
                // Rogue: classic golden ward crest + ember ring
                const ward = new THREE.Mesh(ringGeo, ringMat);
                ward.position.y = -0.25;
                ward.scale.setScalar(1.05);
                group.add(ward);
                spinMeshes.push(ward);
            } else if (style === 'sovereign_weave') {
                // RYOD: intersecting astral sovereign rings
                for (let k = 0; k < 3; k++) {
                    const w = new THREE.Mesh(torusGeo, k === 1 ? outerMat : ringMat);
                    w.rotation.set(0.55 * (k - 1), k * 0.9, 0.35);
                    w.scale.setScalar(0.95 + k * 0.15);
                    group.add(w);
                    spinMeshes.push(w);
                }
            } else {
                // forge_flame (Angband default): anvil-ember ring + forge spark burst
                const forgeRing = new THREE.Mesh(ringGeo, ringMat);
                forgeRing.position.y = -0.28;
                forgeRing.scale.setScalar(1.1);
                group.add(forgeRing);
                spinMeshes.push(forgeRing);
                const crown = new THREE.Mesh(torusGeo, outerMat);
                crown.rotation.x = Math.PI * 0.5;
                crown.scale.setScalar(0.95);
                group.add(crown);
                spinMeshes.push(crown);
            }

            this.spawnHitSparks(startPos, baseCol.getHex(), 10, { secondaryColor: accCol.getHex(), gravity: style === 'alchemical_bloom' ? -2.0 : 1.5 });
            this._activeCastSignatures.push({
                kind: 'realm_sig',
                castStyle: style,
                group,
                elapsed: 0,
                duration,
                ringMat,
                outerMat,
                pillarMat,
                spinMeshes,
                disposables
            });
            return style;
        };

        Dungeon3DProto.initViewmodelFx = function initViewmodelFx() {
            if (typeof THREE === 'undefined' || !this.viewmodelGroup) return;
            this._ensureSharedVfxResources();
            if (!this._vmSlashArcMesh && this._sharedSlashArcGeo) {
                const slashMat = new THREE.MeshBasicMaterial({
                    color: 0xffaa44,
                    transparent: true,
                    opacity: 0.0,
                    blending: THREE.AdditiveBlending,
                    side: THREE.DoubleSide,
                    depthWrite: false,
                    depthTest: false
                });
                const slashMesh = new THREE.Mesh(this._sharedSlashArcGeo, slashMat);
                slashMesh.name = 'ViewmodelSlashTrail';
                slashMesh.position.set(0.14, -0.04, -0.52);
                slashMesh.scale.set(0.42, 0.42, 0.42);
                slashMesh.visible = false;
                if (typeof this._tagViewmodelLayer === 'function') this._tagViewmodelLayer(slashMesh);
                this.viewmodelGroup.add(slashMesh);
                this._vmSlashArcMesh = slashMesh;
            }
            if (!this._vmCastSigilMesh && (this._sharedShockRingGeo || this._sharedChaosTorusGeo)) {
                const castGroup = new THREE.Group();
                castGroup.name = 'ViewmodelCastSigil';
                const ringMatA = new THREE.MeshBasicMaterial({
                    color: 0xff9b3d,
                    transparent: true,
                    opacity: 0.0,
                    blending: THREE.AdditiveBlending,
                    side: THREE.DoubleSide,
                    depthWrite: false,
                    depthTest: false
                });
                const ringA = new THREE.Mesh(this._sharedChaosTorusGeo || this._sharedShockRingGeo, ringMatA);
                ringA.rotation.set(0.32, 0.25, 0);
                ringA.scale.setScalar(0.18);
                castGroup.add(ringA);
                castGroup.position.set(-0.28, -0.20, -0.58);
                castGroup.visible = false;
                castGroup._ringMat = ringMatA;
                if (typeof this._tagViewmodelLayer === 'function') this._tagViewmodelLayer(castGroup);
                this.viewmodelGroup.add(castGroup);
                this._vmCastSigilMesh = castGroup;
            }
        };

        Dungeon3DProto.updateViewmodelFx = function updateViewmodelFx(delta) {
            const prof = getRealmVfxProfile(this.realm);
            if (this._vmSlashArcMesh) {
                if (this.attackAnimationTime > 0) {
                    const _ad = this.attackAnimationDuration || 0.24;
                    const prog = Math.max(0, Math.min(1, (_ad - this.attackAnimationTime) / _ad));
                    if (prog >= 0.14 && prog <= 0.72) {
                        const s = (prog - 0.14) / 0.58;
                        const mir = typeof window !== 'undefined' ? window.MASTER_ITEM_REGISTRY : null;
                        const fam = (mir && typeof mir.getWeaponAnimFamily === 'function') ? mir.getWeaponAnimFamily(this.currentRightWeapon) : 'blade';
                        const brandColMap = { fire: 0xff6622, cold: 0x38bdf8, elec: 0x67e8f9, acid: 0xa3e635, pois: 0x34d399, slay_evil: 0xfde047, nether: 0xc084fc };
                        const wBrand = (this.currentRightWeaponObj && (this.currentRightWeaponObj.brand || this.currentRightWeaponObj.ego)) || '';
                        const sColHex = brandColMap[String(wBrand).toLowerCase()] || prof.slashColor;
                        this._vmSlashArcMesh.visible = true;
                        this._vmSlashArcMesh.material.color.setHex(sColHex);
                        this._vmSlashArcMesh.material.opacity = Math.sin(s * Math.PI) * 0.92;
                        if (fam === 'pierce') {
                            this._vmSlashArcMesh.rotation.set(0.08, 0.0, -s * 0.45);
                            this._vmSlashArcMesh.scale.set(0.26, 0.56, 0.42);
                        } else if (fam === 'axe_blunt') {
                            this._vmSlashArcMesh.rotation.set(0.75 - s * 1.65, 0.0, 0.15);
                            this._vmSlashArcMesh.scale.set(0.46, 0.46, 0.46);
                        } else {
                            this._vmSlashArcMesh.rotation.set(0.24, -0.25, 0.95 - s * 2.15);
                            this._vmSlashArcMesh.scale.set(0.42, 0.42, 0.42);
                        }
                    } else {
                        this._vmSlashArcMesh.visible = false;
                    }
                } else {
                    this._vmSlashArcMesh.visible = false;
                }
            }
            if (this._vmCastSigilMesh && this._vmCastSigilMesh._ringMat) {
                if (this.castAnimationTime > 0) {
                    const dur = this.actionAnimationDuration || 0.32;
                    const prog = Math.max(0, Math.min(1, (dur - this.castAnimationTime) / dur));
                    this._vmCastSigilMesh.visible = true;
                    this._vmCastSigilMesh._ringMat.color.setHex(this._lastCastElemColor || prof.castColor);
                    this._vmCastSigilMesh._ringMat.opacity = Math.sin(prog * Math.PI) * 0.74;
                    const sc = 0.72 + Math.sin(prog * Math.PI) * 0.36;
                    this._vmCastSigilMesh.scale.setScalar(sc);
                    this._vmCastSigilMesh.rotation.z += delta * 5.4;
                } else {
                    this._vmCastSigilMesh.visible = false;
                }
            }
            const sigs = this._activeCastSignatures;
            if (Array.isArray(sigs) && sigs.length > 0) {
                for (let i = sigs.length - 1; i >= 0; i--) {
                    const sig = sigs[i];
                    sig.elapsed += delta;
                    const t = Math.min(1, sig.elapsed / Math.max(0.05, sig.duration || 0.52));
                    const fade = Math.max(0, 1 - t);
                    sig.group.rotation.y += delta * 4.5;
                    const sc = 1.0 + t * 0.72;
                    sig.group.scale.set(sc, 1.0 + t * 0.30, sc);
                    if (sig.ringMat) {
                        sig.ringMat.opacity = fade * 0.90;
                        if (sig.ringMat.uniforms && sig.ringMat.uniforms.uTime) sig.ringMat.uniforms.uTime.value = (sig.elapsed || 0);
                    }
                    if (sig.outerMat) sig.outerMat.opacity = fade * 0.78;
                    if (sig.pillarMat) sig.pillarMat.opacity = fade * 0.38;
                    if (Array.isArray(sig.spinMeshes)) {
                        for (let k = 0; k < sig.spinMeshes.length; k++) {
                            sig.spinMeshes[k].rotation.y += delta * (k % 2 === 0 ? 2.6 : -2.2);
                        }
                    }
                    if (t >= 1) {
                        if (this.scene && sig.group) this.scene.remove(sig.group);
                        if (Array.isArray(sig.disposables)) {
                            for (const d of sig.disposables) {
                                if (d && !d._sharedGeometry && !d._sharedMaterial && !d._sharedTexture && typeof d.dispose === 'function') d.dispose();
                            }
                        }
                        sigs.splice(i, 1);
                    }
                }
            }
        };

        Dungeon3DProto.spawnSurfaceStepVfx = function spawnSurfaceStepVfx(surface, wx, wz, player) {
            if (!surface || typeof THREE === 'undefined' || !this.scene) return;
            this._ensureSharedVfxResources();
            const pos = new THREE.Vector3(wx, 0.08, wz);
            const vAtm = typeof window !== 'undefined' ? window.Dungeon3DAtmosphere : null;
            const spawnRipple = (colHex, coreHex, duration, maxScale) => {
                const discGeo = this._sharedSoftRingGeo || this._sharedShockRingGeo;
                if (!discGeo) return;
                this.activeProjectiles = this.activeProjectiles || [];
                const rGroup = new THREE.Group();
                rGroup.position.set(wx, 0.06, wz);
                const rMat = mkHdrShaderMat(colHex, coreHex, 'yasd_vfx_ripple_v2', { opacity: 0.90, hdrGain: 1.18 });
                const rMesh = new THREE.Mesh(discGeo, rMat);
                rGroup.add(rMesh);
                this.scene.add(rGroup);
                    if (this.activeProjectiles.length >= 28) {
                    const oldP = this.activeProjectiles.shift();
                    if (oldP && Array.isArray(oldP.trailBeeds)) {
                        for (const tb of oldP.trailBeeds) if (this.scene && tb && tb.mesh) this.scene.remove(tb.mesh);
                    }
                    if (oldP && oldP.group && this.scene) this.scene.remove(oldP.group);
                    if (oldP && Array.isArray(oldP.disposables)) {
                        for (const d of oldP.disposables) {
                            if (d && !d._sharedGeometry && !d._sharedMaterial && !d._sharedTexture && typeof d.dispose === 'function') d.dispose();
                        }
                    }
                }
            this.activeProjectiles.push({
                    kind: 'ripple',
                    group: rGroup,
                    startPos: rGroup.position.clone(),
                    endPos: rGroup.position.clone(),
                    ringMat: rMat,
                    shaderMats: [rMat],
                    disposables: [rMat],
                    maxScale: maxScale || 1.35,
                    elapsed: 0,
                    duration: duration || 0.44
                });
            };
            if (surface === 'water' || surface === 'deep_water' || surface === 'swamp') {
                const isDeep = surface === 'deep_water';
                const col = surface === 'swamp' ? 0x65a30d : (isDeep ? 0x0284c7 : 0x38bdf8);
                spawnRipple(col, 0xe0f2fe, isDeep ? 0.52 : 0.42, isDeep ? 1.55 : 1.25);
                this.spawnHitSparks(pos, col, isDeep ? 14 : 9, { shockRing: false, secondaryColor: 0xe0f2fe, gravity: 7.5, duration: 0.34 });
                if (isDeep && vAtm && typeof vAtm.triggerEdgeVignette === 'function') vAtm.triggerEdgeVignette('wade');
            } else if (surface === 'lava') {
                spawnRipple(0xff4500, 0xfacc15, 0.48, 1.45);
                this.spawnHitSparks(pos, 0xff5500, 16, { shockRing: false, secondaryColor: 0xfacc15, gravity: -2.2, duration: 0.42 });
                this._triggerVfxFlash(pos, 0xff6600, 3.2, 6.0, 0.28);
                if (vAtm && typeof vAtm.triggerEdgeVignette === 'function') vAtm.triggerEdgeVignette('scald');
            } else if (surface === 'lava_hover') {
                this.spawnHitSparks(new THREE.Vector3(wx, 0.24, wz), 0xff8833, 5, { gravity: -1.8, duration: 0.26 });
            } else if (surface === 'rubble' || surface === 'web') {
                this.spawnHitSparks(pos, surface === 'web' ? 0xe2e8f0 : 0xa8a29e, 5, { gravity: 4.5, duration: 0.24 });
            }
        };

        Dungeon3DProto.spawnMonsterDeathVfx = function spawnMonsterDeathVfx(pos, monsterMeta) {
            if (!pos || typeof THREE === 'undefined') return;
            const nm = String((monsterMeta && (monsterMeta.race || monsterMeta.name)) || '').toLowerCase();
            const g = (monsterMeta && monsterMeta.glyph) || '';
            let col = 0x94a3b8;
            let elem = 'magic';
            if (g === 'D' || g === 'd' || /dragon|drake|balrog|hell|fire/.test(nm)) { col = 0xff6622; elem = 'fire'; }
            else if (g === 'j' || g === 'i' || g === 'M' || /jelly|ooze|mold|slime|pudding/.test(nm)) { col = 0x84cc16; elem = 'acid'; }
            else if (g === 'G' || g === 'L' || g === 'W' || g === 'z' || g === 's' || /lich|wraith|ghost|specter|skeleton|vampire|undead/.test(nm)) { col = 0x7e22ce; elem = 'nether'; }
            else if (/ice|frost|winter|cold/.test(nm)) { col = 0x38bdf8; elem = 'frost'; }
            this.spawnDetonationDome(pos, col, 0.72, { element: elem });
            this.spawnHitSparks(pos, col, 22, { shockRing: true, secondaryColor: 0xfef3c7, gravity: elem === 'nether' ? -2.2 : 5.5 });
        };

        Dungeon3DProto.updateActiveVfx = function updateActiveVfx(delta) {
            if (Array.isArray(this.floatingTexts) && this.floatingTexts.length > 0) {
                for (let fi = 0; fi < this.floatingTexts.length; fi++) {
                    const ft = this.floatingTexts[fi];
                    if (!ft || !ft.isCrit || !ft.baseScaleX || !ft.sprite || !ft.sprite.scale) continue;
                    const punchDur = ft.punchDuration || 0.16;
                    if (ft.elapsed < punchDur) {
                        const u = Math.min(1.0, Math.max(0.0, ft.elapsed / punchDur));
                        const easeOut = 1.0 - Math.pow(1.0 - u, 3);
                        const punch = 1.38 - 0.38 * easeOut;
                        ft.sprite.scale.set(ft.baseScaleX * punch, ft.baseScaleY * punch, 1.0);
                    } else if (!ft._punchDone) {
                        ft._punchDone = true;
                        ft.sprite.scale.set(ft.baseScaleX, ft.baseScaleY, 1.0);
                    }
                }
            }
            if (!this.activeProjectiles || this.activeProjectiles.length === 0) return;
            const nowSec = (typeof performance !== 'undefined' && performance.now) ? (performance.now() * 0.001) : 0;
            for (let i = this.activeProjectiles.length - 1; i >= 0; i--) {
                const proj = this.activeProjectiles[i];
                proj.elapsed += delta;
                const t = Math.min(1.0, proj.elapsed / Math.max(0.02, proj.duration || 0.25));
                if (Array.isArray(proj.shaderMats)) {
                    for (let si = 0; si < proj.shaderMats.length; si++) {
                        const sm = proj.shaderMats[si];
                        if (sm && sm.uniforms && sm.uniforms.uTime) sm.uniforms.uTime.value = nowSec;
                    }
                }
                const isTravelOrb = (proj.kind === 'fireball' || proj.kind === 'bolt' || proj.kind === 'frost' || proj.kind === 'frost_bolt' || proj.kind === 'acid' || proj.kind === 'acid_bolt' || proj.kind === 'poison' || proj.kind === 'nether' || proj.kind === 'chaos' || proj.kind === 'magic' || proj.kind === 'mana' || proj.kind === 'force');
                if (proj.kind === 'arrow') {
                    proj.group.position.lerpVectors(proj.startPos, proj.endPos, t);
                } else if (proj.kind === 'potion') {
                    proj.group.position.lerpVectors(proj.startPos, proj.endPos, t);
                    proj.group.position.y += 4 * 0.65 * t * (1.0 - t);
                    proj.group.rotation.x += delta * 12.0;
                    proj.group.rotation.z += delta * 8.0;
                } else if (isTravelOrb) {
                    proj.group.position.lerpVectors(proj.startPos, proj.endPos, t);
                    if (Array.isArray(proj.trailBeeds)) {
                        for (let bi = 0; bi < proj.trailBeeds.length; bi++) {
                            const tb = proj.trailBeeds[bi];
                            const bt = Math.max(0, t - tb.lag);
                            tb.mesh.position.lerpVectors(proj.startPos, proj.endPos, bt);
                        }
                    }
                    if (proj.spinMeshes) {
                        for (let sIdx = 0; sIdx < proj.spinMeshes.length; sIdx++) {
                            const sm = proj.spinMeshes[sIdx];
                            const dirSign = (sIdx % 2 === 0) ? 1 : -1;
                            sm.rotation.z += delta * 7.5 * dirSign;
                            sm.rotation.x += delta * 4.5 * dirSign;
                        }
                    }
                    if (proj.kind === 'acid' || proj.kind === 'acid_bolt' || proj.kind === 'poison') {
                        proj.group.scale.setScalar(1.0 + Math.sin(t * Math.PI * 4.0) * 0.14);
                    }
                } else if (proj.kind === 'beam' || proj.kind === 'teleport') {
                    const fade = Math.max(0, 1.0 - t);
                    if (proj.pillarMat) proj.pillarMat.opacity = fade * 0.92;
                    if (proj.ringMat) proj.ringMat.opacity = fade * 0.94;
                    if (proj.kind === 'teleport') {
                        proj.group.rotation.y += delta * 5.2;
                        const sc = 0.85 + Math.sin(t * Math.PI) * 0.45;
                        proj.group.scale.set(sc, 1.0 + t * 0.4, sc);
                    } else if (proj.spinMeshes) {
                        for (const rg of proj.spinMeshes) rg.rotation.z += delta * 9.0;
                    }
                } else if (proj.kind === 'breath') {
                    const dist = proj.dist || Math.max(1.5, proj.startPos.distanceTo(proj.endPos));
                    const zReach = dist * Math.min(1.0, t * 1.4);
                    proj.group.scale.set(0.65 + t * 0.75, 0.65 + t * 0.75, zReach / 1.45);
                    if (proj.vortexRings) for (const vr of proj.vortexRings) vr.rotation.z += delta * 7.5;
                    const fade = Math.max(0, 1.0 - t);
                    if (proj.outerMat) proj.outerMat.opacity = fade * 0.72;
                    if (proj.innerMat) proj.innerMat.opacity = fade * 0.85;
                    if (proj.ringMat) proj.ringMat.opacity = fade * 0.80;
                    if (proj.pLight) proj.pLight.intensity = fade * 4.5;
                } else if (proj.kind === 'detonation') {
                    const sc = (proj.baseScale || 1.0) * (0.8 + t * 1.6);
                    proj.group.scale.set(sc, proj.squashY ? sc * proj.squashY : sc, sc);
                    const fade = Math.max(0, 1.0 - t);
                    if (proj.domeMat) proj.domeMat.opacity = fade * (proj.domeOpacity || 0.86);
                    if (proj.coreMat) proj.coreMat.opacity = fade * 0.95;
                    if (proj.altDomeMat) proj.altDomeMat.opacity = fade * 0.85;
                    if (proj.ringMat) proj.ringMat.opacity = fade * 0.90;
                    if (proj.extraMat) proj.extraMat.opacity = fade * 0.92;
                    if (proj.extraMeshes) {
                        for (let eIdx = 0; eIdx < proj.extraMeshes.length; eIdx++) {
                            const em = proj.extraMeshes[eIdx];
                            if (em.userData && em.userData.spinRate) {
                                em.rotation.z += delta * em.userData.spinRate;
                                em.rotation.y += delta * em.userData.spinRate * 0.6;
                            } else if (em.userData && em.userData.radialDir) {
                                em.position.addScaledVector(em.userData.radialDir, delta * 2.2);
                            }
                        }
                    }
                    if (proj.pLight) proj.pLight.intensity = (1.0 - t) * 4.2;
                } else if (proj.kind === 'slash' || proj.kind === 'crit_slash' || proj.kind === 'axe_cleave') {
                    proj.group.rotation.z += delta * (proj.kind === 'axe_cleave' ? 8.2 : 6.5);
                    proj.group.scale.setScalar(1.0 + t * (proj.kind === 'axe_cleave' ? 0.72 : 0.55));
                    const fade = Math.max(0, 1.0 - t);
                    if (proj.outerMat) proj.outerMat.opacity = fade * 0.95;
                    if (proj.innerMat) proj.innerMat.opacity = fade * 0.98;
                    if (proj.ringMat) proj.ringMat.opacity = fade * 0.85;
                    if (proj.pLight) proj.pLight.intensity = (1.0 - t) * 3.5;
                } else if (proj.kind === 'whip_lash') {
                    const fade = Math.max(0, 1.0 - t);
                    if (proj.ringMat) proj.ringMat.opacity = fade * 0.90;
                    if (proj.segMat) proj.segMat.opacity = fade * 0.92;
                    if (proj.lines) for (const ln of proj.lines) if (ln.material) ln.material.opacity = fade * 0.98;
                } else if (proj.kind === 'blunt') {
                    proj.group.scale.setScalar(1.0 + t * 1.35);
                    const fade = Math.max(0, 1.0 - t);
                    if (proj.bluntRingMat) proj.bluntRingMat.opacity = fade * 0.85;
                    if (proj.bluntDomeMat) proj.bluntDomeMat.opacity = fade * 0.85;
                    if (proj.pLight) proj.pLight.intensity = (1.0 - t) * 3.0;
                } else if (proj.kind === 'pierce') {
                    proj.group.position.lerpVectors(proj.startPos, proj.endPos, Math.min(1.0, t * 1.35));
                    proj.group.scale.set(1.0, 1.0, 1.0 + t * 0.8);
                    const fade = Math.max(0, 1.0 - t);
                    if (proj.lanceMat) proj.lanceMat.opacity = fade * 0.95;
                    if (proj.needleMat) proj.needleMat.opacity = fade * 0.98;
                } else if (proj.kind === 'lightning') {
                    const fade = Math.max(0, 1.0 - t);
                    if (proj.boltSegMat) proj.boltSegMat.opacity = fade * 0.92;
                    if (proj.ringMat) proj.ringMat.opacity = fade * 0.85;
                    proj.jitterTimer = (proj.jitterTimer || 0) + delta;
                    if (proj.jitterTimer >= 0.035 && proj.lines) {
                        proj.jitterTimer = 0;
                        const basePt = this._tmpLightningVec || (this._tmpLightningVec = new THREE.Vector3());
                        for (const line of proj.lines) {
                            if (line.material) line.material.opacity = fade;
                            if (!line.userData || !line.userData.isMainArc) continue;
                            const posAttr = line.geometry.attributes.position;
                            const count = posAttr.count;
                            for (let pIdx = 1; pIdx < count - 1; pIdx++) {
                                basePt.lerpVectors(proj.startPos, proj.endPos, pIdx / (count - 1));
                                basePt.x += (Math.random() - 0.5) * 0.36;
                                basePt.y += (Math.random() - 0.5) * 0.36;
                                basePt.z += (Math.random() - 0.5) * 0.36;
                                posAttr.setXYZ(pIdx, basePt.x - proj.group.position.x, basePt.y - proj.group.position.y, basePt.z - proj.group.position.z);
                            }
                            posAttr.needsUpdate = true;
                        }
                    }
                } else if (proj.kind === 'ripple') {
                    const sc = 0.55 + t * (proj.maxScale || 1.35);
                    proj.group.scale.set(sc, 1.0, sc);
                    const fade = Math.max(0, 1.0 - t);
                    if (proj.ringMat) proj.ringMat.opacity = fade * 0.90;
                } else if (proj.kind === 'aura' || proj.kind === 'song' || proj.kind === 'invocation') {
                    if (proj.startPos.distanceToSquared(proj.endPos) > 0.36) {
                        proj.group.position.lerpVectors(proj.startPos, proj.endPos, t);
                    } else if (proj.kind === 'aura') {
                        proj.group.position.y = proj.startPos.y + t * 0.35;
                    }
                    proj.group.rotation.y += delta * (proj.kind === 'invocation' ? -3.4 : (proj.kind === 'song' ? 2.8 : 4.2));
                    const sc = proj.kind === 'song' ? (1.0 + t * 1.45) : (proj.kind === 'invocation' ? (1.0 + t * 0.45) : (1.0 + t * 0.3));
                    proj.group.scale.set(sc, proj.kind === 'song' ? (1.0 + t * 0.25) : (proj.kind === 'invocation' ? (1.0 + t * 0.65) : 1.0), sc);
                    const fade = Math.max(0, 1.0 - t);
                    if (proj.pillarMat) proj.pillarMat.opacity = fade * 0.48;
                    if (proj.ringMat) proj.ringMat.opacity = fade * 0.90;
                    if (proj.outerMat) proj.outerMat.opacity = fade * 0.75;
                    if (proj.pLight) proj.pLight.intensity = fade * 3.2;
                }
                if (proj.elapsed >= proj.duration) {
                    if (Array.isArray(proj.trailBeeds)) {
                        for (const tb of proj.trailBeeds) if (this.scene && tb.mesh) this.scene.remove(tb.mesh);
                    }
                    if (this.scene) this.scene.remove(proj.group);
                    if (proj.onComplete) proj.onComplete();
                    if (proj.disposables) {
                        for (const d of proj.disposables) {
                            if (d && !d._sharedGeometry && !d._sharedMaterial && !d._sharedTexture && typeof d.dispose === 'function') d.dispose();
                        }
                    }
                    this.activeProjectiles.splice(i, 1);
                }
            }
        };

        Dungeon3DProto._dispatchStructuredVfxEvents = function _dispatchStructuredVfxEvents(frame) {
            if (!frame || !Array.isArray(frame.events) || frame.events.length === 0 || !this.cellSize) return;
            const cs = this.cellSize;
            const px = frame.player ? frame.player.x : 0;
            const py = frame.player ? frame.player.y : 0;
            const styles = (typeof window !== 'undefined' && window.Dungeon3DAtmosphere && window.Dungeon3DAtmosphere.PROJ_ELEMENT_STYLES) || {};
            const dec = typeof window !== 'undefined' ? window.Dungeon3DDecals : null;
            if (!this._vfxEvStart) this._vfxEvStart = new THREE.Vector3();
            if (!this._vfxEvEnd) this._vfxEvEnd = new THREE.Vector3();
            const cats = new Set();
            const fwd = (this._vfxFwd || (this._vfxFwd = new THREE.Vector3())).set(0, 0, -1);
            if (this.camera) fwd.applyQuaternion(this.camera.quaternion).setY(0).normalize();
            const rightV = (this._vfxRight || (this._vfxRight = new THREE.Vector3())).set(-fwd.z, 0, fwd.x);
            const count = Math.min(32, frame.events.length);
            for (let i = 0; i < count; i++) {
                const ev = frame.events[i];
                if (!ev) continue;
                const elem = String(ev.elem || 'mana').toLowerCase();
                const st = styles[elem] || { vfx: 'magic', audio: 'magic', color: 0x8b5cf6, hex: '#c4b5fd' };
                let ox = ev.ox != null ? ev.ox : px, oy = ev.oy != null ? ev.oy : py;
                const ex = ev.x != null ? ev.x : px, ey = ev.y != null ? ev.y : py;
                if (ox === ex && oy === ey && (ex !== px || ey !== py) && this.monsters) {
                    let bestD = 99;
                    for (const ent of this.monsters.values()) {
                        const mg = ent.monsterData;
                        if (mg && Number.isFinite(mg.x) && Number.isFinite(mg.y)) {
                            const md = Math.hypot(mg.x - px, mg.y - py);
                            if (md > 0 && md < bestD) { bestD = md; ox = mg.x; oy = mg.y; }
                        }
                    }
                }
                const fromPlayer = (ox === px && oy === py);
                this._vfxEvStart.set(ox * cs, 1.05, oy * cs);
                if (fromPlayer) this._vfxEvStart.addScaledVector(fwd, 0.35).addScaledVector(rightV, 0.14);
                this._vfxEvEnd.set(ex * cs, 1.05, ey * cs);
                let vfxKind = st.vfx;
                if (ev.kind === 'missile') { vfxKind = 'arrow'; cats.add('arrow'); }
                else if (ev.kind === 'beam') { vfxKind = 'beam'; cats.add('spell'); }
                else if (ev.kind === 'breath') { vfxKind = 'breath'; cats.add('spell'); }
                else if (ev.kind === 'teleport') { vfxKind = 'teleport'; cats.add('teleport'); }
                else if (ev.kind === 'impact') {
                    this.spawnDetonationDome(this._vfxEvEnd, st.color, Math.max(0.7, (ev.r || 1) * 0.65), { element: elem, radius: ev.r || 0 });
                    this.spawnHitSparks(this._vfxEvEnd, st.color, 18, { shockRing: true });
                    cats.add('impact');
                    continue;
                } else {
                    if (ev.kind === 'ball' && elem === 'fire') vfxKind = 'fireball';
                    cats.add(elem === 'elec' || elem === 'lightning' ? 'lightning' : 'spell');
                }
                this.spawnProjectileOrSpellVfx(vfxKind, this._vfxEvStart, this._vfxEvEnd, st.color, { element: elem, radius: ev.r || 0, isPlayerSource: fromPlayer });
                if (fromPlayer) {
                    this.triggerActionAnimation(ev.kind === 'missile' ? 'attack' : 'aim', 0.35);
                } else if (this.monsters) {
                    for (const ent of this.monsters.values()) {
                        if (ent.monsterData && ent.monsterData.x === ex && ent.monsterData.y === ey) this.triggerMonsterHitReaction(ent, false);
                    }
                }
                if (dec && dec.recordCombatDecal && (ev.kind === 'ball' || ev.kind === 'beam' || (ev.r || 0) >= 1)) {
                    const dKind = (elem === 'cold' || elem === 'frost' || elem === 'ice') ? 'frost' : (elem === 'acid' || elem === 'pois' ? 'acid' : (elem === 'nether' || elem === 'dark' || elem === 'chaos' ? 'void' : 'scorch'));
                    dec.recordCombatDecal(this, ex, ey, dKind);
                }
                if (ev.kind === 'ball' && (ev.r || 0) >= 2) {
                    this._hitstopTime = Math.max(this._hitstopTime || 0, 0.04);
                    this.addTrauma(0.18 + Math.min(0.22, (ev.r || 0) * 0.05));
                }
                const pan = Math.max(-0.95, Math.min(0.95, (this._vfxEvEnd.clone().sub(this._vfxEvStart).normalize().dot(rightV)) || 0));
                if (this.audio) {
                    if (st.audio === 'lightning' && this.audio.playLightningCrack) this.audio.playLightningCrack(pan);
                    else if (st.audio === 'fire' && this.audio.playFireballDetonation) this.audio.playFireballDetonation((ev.r || 0) >= 2, pan);
                    else if (st.audio === 'arrow' && this.audio.playArrowLooseAndImpact) this.audio.playArrowLooseAndImpact('loose', pan);
                    else if (this.audio.playSpell) this.audio.playSpell(st.audio || 'magic', pan);
                }
            }
            if (cats.size > 0) {
                this._vfxEventsHandledKey = frame.seq != null ? frame.seq : (this._prevTurn || 0);
                this._vfxEventsHandledCats = cats;
            }
        };
    }

    root.Dungeon3DVfxProfiles = REALM_ACTION_VFX_PROFILES;
    root.Dungeon3DVfx = { attach: attachVfx, getRealmVfxProfile, REALM_ACTION_VFX_PROFILES };
    if (root.Dungeon3D) {
        attachVfx(root.Dungeon3D);
    }
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { attach: attachVfx, getRealmVfxProfile, REALM_ACTION_VFX_PROFILES };
    }
})(typeof window !== 'undefined' ? window : globalThis);
