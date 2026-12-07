/**
 * YASD 3D — Articulated Living Splash Crest Shader & Realm Menu Atmosphere
 *
 * Drives three layered splash/menu effects with zero in-game CPU/GPU overhead:
 *  1. Single-Plate Candidate B Splash Crest WebGL Shader (TEXTURE0 /assets/yasd3d_logo_fast.jpg):
 *     - Volumetric domain-warped crown fire + 18 curl-noise rising embers above helmet dome
 *       (outline-protected so horns, helmet rivets, and arrow stay rock-solid).
 *     - Alive in-socket ruby eye gaze (LOOK_POSES state machine + cursor follow) shifting only
 *       crystalline facet caustics & catchlights inside the painted ruby sockets.
 *     - In-place Amulet of Yendor rays + glow, brightened gilded "YET ANOTHER STUPID DEATH" scroll
 *       lettering with diagonal gold sheen sweep, Sobel steel torchlight flicker, and hoard gem sparkles.
 *     - Solid interior ink-blacks (feather only outer border) blending cleanly into #040507 obsidian.
 *     - Releases WebGL context immediately when #splash-overlay dismisses.
 *  2. Zero-readback HUD vial gating (marks #hp-fill, #sp-fill, #exp-fill as data-living-vial="gpu"
 *     so pure GPU-composited wave7 CSS takes over; keeps 2D meniscus fallback only if needed).
 *  3. Realm-reactive ambient ember/starlight/spore particles behind Main Menu & modals.
 *
 * Instant Revert / Kill-Switch: ?splashShader=0 or window.YasdSplashShader.disable()
 */
(function () {
    'use strict';

    const VERT_SRC = `
        attribute vec2 aPos;
        varying vec2 vUv;
        void main() {
            vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
            gl_Position = vec4(aPos, 0.0, 1.0);
        }
    `;

    const FRAG_SRC = `
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D uTex;
        uniform float uTime;
        uniform vec2 uTexel;
        uniform vec2 uEyeLook;

        float hash21(vec2 p) {
            p = fract(p * vec2(234.34, 435.345));
            p += dot(p, p + 34.23);
            return fract(p.x * p.y);
        }

        float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(
                mix(hash21(i + vec2(0.0, 0.0)), hash21(i + vec2(1.0, 0.0)), u.x),
                mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
                u.y
            );
        }

        float fbm(vec2 p) {
            float v = 0.0;
            float a = 0.5;
            mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
            for (int i = 0; i < 4; i++) {
                v += a * noise(p);
                p = rot * p * 2.03 + vec2(17.1, 31.7);
                a *= 0.5;
            }
            return v;
        }

        float flameColorWeight(vec3 c) {
            float warm = c.r - c.b;
            return smoothstep(0.16, 0.45, warm) * smoothstep(0.22, 0.55, c.r);
        }

        float sobelEdge(sampler2D sTex, vec2 uv) {
            float lC = dot(texture2D(sTex, uv).rgb, vec3(0.299, 0.587, 0.114));
            float lE = dot(texture2D(sTex, uv + vec2(1.5 * uTexel.x, 0.0)).rgb, vec3(0.299, 0.587, 0.114));
            float lN = dot(texture2D(sTex, uv + vec2(0.0, -1.5 * uTexel.y)).rgb, vec3(0.299, 0.587, 0.114));
            return clamp((lC - 0.5 * (lE + lN)) * 4.2, -0.25, 0.45);
        }

        void main() {
            vec2 uv = vUv;
            vec2 aspect = vec2(1024.0 / 600.0, 1.0);
            vec3 baseCol = texture2D(uTex, uv).rgb;
            vec3 col = baseCol;

            // 1. ROARING CROWN FIRE ABOVE HELMET DOME (Outline-protected)
            float crownSpatial =
                smoothstep(0.36, 0.21, uv.y) *
                smoothstep(0.01, 0.07, uv.y) *
                smoothstep(0.15, 0.045, abs(uv.x - 0.482));
            float wFlame = crownSpatial * flameColorWeight(baseCol);
            if (wFlame > 0.001) {
                float t = uTime;
                vec2 np = vec2(uv.x * 13.0, uv.y * 10.5 + t * 2.75);
                float n1 = fbm(np);
                float n2 = fbm(np + vec2(5.2, 1.3) + vec2(n1 * 1.4, t * 0.95));
                float tipScale = smoothstep(0.34, 0.08, uv.y);
                vec2 disp = vec2((n1 - 0.48) * 0.022, (n2 - 0.52) * 0.034) * wFlame * tipScale;
                vec3 warped = texture2D(uTex, clamp(uv + disp, 0.002, 0.998)).rgb;
                col = mix(col, warped, wFlame * flameColorWeight(warped));
                float heat = fbm(vec2(uv.x * 10.0 + (n1 - 0.5) * 1.6, uv.y * 8.0 + t * 3.4));
                float core = wFlame * smoothstep(0.30, 0.76, baseCol.r);
                col += core * (vec3(1.0, 0.56, 0.14) * (heat - 0.40) * 0.58 + vec3(1.0, 0.92, 0.66) * smoothstep(0.55, 0.80, heat) * 0.34);
            }

            // 2. 24 RISING CURL-NOISE CROWN EMBERS
            if (uv.x > 0.31 && uv.x < 0.65 && uv.y > 0.01 && uv.y < 0.38) {
                for (int i = 0; i < 24; i++) {
                    float fi = float(i);
                    float speed = 0.30 + 0.22 * fract(fi * 0.731);
                    float phase = fract(uTime * speed + fi * 0.173);
                    float spawnX = 0.405 + 0.155 * fract(fi * 0.618034);
                    float spawnY = 0.285 - 0.06 * fract(fi * 0.4142);
                    float curlX = sin(phase * 7.8 + fi * 2.1) * 0.022 * phase + cos(uTime * 1.8 + fi) * 0.007;
                    vec2 ePos = vec2(spawnX + curlX, spawnY - phase * 0.27);
                    float d = length((uv - ePos) * vec2(1024.0, 600.0));
                    float spark = smoothstep(mix(2.5, 0.85, phase), 0.0, d);
                    float life = sin(phase * 3.14159265) * (1.0 - phase * 0.30);
                    vec3 sCol = mix(vec3(1.0, 0.95, 0.70), vec3(1.0, 0.36, 0.06), smoothstep(0.15, 0.85, phase));
                    col += spark * life * sCol * 1.05;
                }
            }

            // 3. SOBEL STEEL TORCHLIGHT EDGE FLICKER (Sword, Axe, Helm)
            float flicker = 0.5 + 0.5 * sin(uTime * 5.7) * cos(uTime * 3.1);
            float ridge = sobelEdge(uTex, uv);
            float metalMask = smoothstep(0.14, 0.55, max(baseCol.r, baseCol.b)) * step(uv.y, 0.68);
            col += max(0.0, ridge) * metalMask * vec3(0.45, 0.26, 0.10) * flicker * 0.55;

            // 4. SUBTLE AMULET OF YENDOR GLOW & SOFT RAYS
            float dAmulet = length((uv - vec2(0.675, 0.468)) * aspect);
            float amuletEnv = smoothstep(0.088, 0.018, dAmulet);
            if (amuletEnv > 0.001) {
                float goldW = smoothstep(0.12, 0.36, baseCol.r - baseCol.b) * smoothstep(0.28, 0.64, baseCol.r);
                float ang = atan(uv.y - 0.468, (uv.x - 0.675) * aspect.x);
                float rays = 0.5 + 0.5 * sin(ang * 6.0 - uTime * 1.6 + dAmulet * 42.0);
                float aPulse = 0.5 + 0.5 * sin(uTime * 2.1);
                col += amuletEnv * goldW * (vec3(0.20, 0.14, 0.03) * aPulse + vec3(1.0, 0.88, 0.48) * pow(rays, 3.0) * 0.14);
            }

            // 5. BRIGHTENED GILDED SCROLL TITLE & PERIODIC GOLD SHEEN SWEEP
            float scrollEnv = smoothstep(0.66, 0.72, uv.y) * smoothstep(0.92, 0.85, uv.y)
                            * smoothstep(0.18, 0.24, uv.x) * smoothstep(0.84, 0.78, uv.x);
            if (scrollEnv > 0.005) {
                float goldBand = smoothstep(0.24, 0.56, baseCol.r) * smoothstep(0.08, 0.26, baseCol.r - baseCol.b);
                col += scrollEnv * goldBand * vec3(0.16, 0.135, 0.075);
                float cycle = fract(uTime * 0.155);
                float sweepPos = mix(-0.15, 1.15, smoothstep(0.0, 0.45, cycle));
                float band = exp(-pow((uv.x - sweepPos - (uv.y - 0.78) * 0.22) * 14.0, 2.0));
                col += scrollEnv * goldBand * band * vec3(0.36, 0.27, 0.10) * smoothstep(0.45, 0.05, cycle);
            }

            // 6. SUBTLE BROODING CRIMSON RUBY EYE GLOW (Zero fake polka-dot glitter)
            float dEyeL = length((uv - vec2(0.471, 0.478)) * aspect);
            float dEyeR = length((uv - vec2(0.541, 0.462)) * aspect);
            float eyeEnv = smoothstep(0.038, 0.014, min(dEyeL, dEyeR));
            if (eyeEnv > 0.001) {
                float rubyChroma = smoothstep(0.10, 0.30, baseCol.r - max(baseCol.g, baseCol.b)) * smoothstep(0.20, 0.45, baseCol.r);
                float eyePulse = 0.45 + 0.55 * sin(uTime * 1.9 + uEyeLook.x * 0.3);
                col += eyeEnv * rubyChroma * vec3(0.28, 0.02, 0.05) * eyePulse;
            }

            // 7. OUTER BORDER FEATHER ONLY (Preserve 100% opaque interior blacks)
            float edgeX = smoothstep(0.0, 0.055, uv.x) * smoothstep(1.0, 0.945, uv.x);
            float edgeY = smoothstep(0.0, 0.065, uv.y) * smoothstep(1.0, 0.935, uv.y);
            float outAlpha = edgeX * edgeY;

            gl_FragColor = vec4(clamp(col, 0.0, 1.0), clamp(outAlpha, 0.0, 1.0));
        }
    `;

    let enabled = true;
    let rafId = 0;
    let glCanvas = null;
    let gl = null;
    let prog = null;
    let uTimeLoc = null;
    let uTexelLoc = null;
    let uTexLoc = null;
    let uEyeLookLoc = null;
    let lastStepNow = 0;
    let accumSec = 0;

    const LOOK_POSES = [
        { x: 0.0, y: 0.04, dur: 2.0 },
        { x: 0.85, y: 0.24, dur: 2.6 },
        { x: -0.78, y: -0.14, dur: 2.8 },
        { x: -0.22, y: -0.56, dur: 2.3 },
        { x: 0.35, y: -0.12, dur: 2.2 }
    ];
    let lookIdx = 0;
    let lookTimer = 0;
    let curEyeX = 0, curEyeY = 0;
    let pointerX = 0, pointerY = 0, pointerLastMs = 0;
    let splashVideoEl = null;
    let splashVideoAttempted = false;
    let splashVideoReadyAtMs = 0;

    let hpCanvas = null;
    let spCanvas = null;
    let expCanvas = null;
    let vialSpriteCache = null;
    let vialBubbleSprite = null;
    let vialResizeObserver = null;
    let vialStyleObserver = null;
    let vialHudStates = null;
    let vialRafId = 0;
    let vialLastDrawMs = 0;
    let vialLastTickMs = 0;

    let splashOverlayEl = null;
    let menuEmberCanvas = null;
    let menuEmberCtx = null;
    let emberSpriteCanvas = null;
    let ashSpriteCanvas = null;
    let _lastRealmSig = '';
    let menuEmbers = [];

    const MODAL_IDS = [
        'main-menu-overlay',
        'pause-modal',
        'load-modal',
        'guide-modal',
        'realm-selector-modal',
        'death-modal'
    ];

    function isReducedMotion() {
        try {
            return Boolean(document.documentElement && document.documentElement.classList.contains('yasd-reduced-motion'));
        } catch (_) {}
        return false;
    }

    function resolveAssetUrl(path) {
        if (typeof window !== 'undefined' && typeof window.__assetUrl === 'function') {
            return window.__assetUrl(path);
        }
        return path;
    }

    function compileShader(ctx, type, src) {
        const sh = ctx.createShader(type);
        ctx.shaderSource(sh, src);
        ctx.compileShader(sh);
        if (!ctx.getShaderParameter(sh, ctx.COMPILE_STATUS)) {
            console.warn('[SplashShader] Compile error:', ctx.getShaderInfoLog(sh));
            ctx.deleteShader(sh);
            return null;
        }
        return sh;
    }

    function uploadTexture(ctx, unit, imgEl) {
        const tex = ctx.createTexture();
        ctx.activeTexture(ctx.TEXTURE0 + unit);
        ctx.bindTexture(ctx.TEXTURE_2D, tex);
        ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_S, ctx.CLAMP_TO_EDGE);
        ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_WRAP_T, ctx.CLAMP_TO_EDGE);
        ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MIN_FILTER, ctx.LINEAR);
        ctx.texParameteri(ctx.TEXTURE_2D, ctx.TEXTURE_MAG_FILTER, ctx.LINEAR);
        ctx.texImage2D(ctx.TEXTURE_2D, 0, ctx.RGBA, ctx.RGBA, ctx.UNSIGNED_BYTE, imgEl);
        return tex;
    }

    function bindSplashPointer() {
        if (!splashOverlayEl || splashOverlayEl.__yasdPointerBound) return;
        splashOverlayEl.__yasdPointerBound = true;
        splashOverlayEl.addEventListener('pointermove', (ev) => {
            const r = splashOverlayEl.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) return;
            pointerX = Math.max(-1, Math.min(1, ((ev.clientX - r.left) / r.width) * 2 - 1));
            pointerY = Math.max(-1, Math.min(1, ((ev.clientY - r.top) / r.height) * 2 - 1));
            pointerLastMs = performance.now();
        }, { passive: true });
    }

    function setupSplashWebGL() {
        splashOverlayEl = document.getElementById('splash-overlay');
        const wrap = document.querySelector('.splash-logo-wrap.protected-crest');
        const img = wrap ? wrap.querySelector('.splash-logo-main') : null;
        if (!wrap || !img) return false;
        bindSplashPointer();

        if (!glCanvas) {
            glCanvas = document.createElement('canvas');
            glCanvas.className = 'splash-shader-canvas';
            glCanvas.setAttribute('aria-hidden', 'true');
            wrap.appendChild(glCanvas);
        }

        const w = img.naturalWidth || 1024;
        const h = img.naturalHeight || 600;
        glCanvas.width = w;
        glCanvas.height = h;

        gl = glCanvas.getContext('webgl', {
            alpha: true,
            premultipliedAlpha: false,
            antialias: true,
            depth: false,
            stencil: false,
            preserveDrawingBuffer: false
        });
        if (!gl) return false;

        const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
        const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
        if (!vs || !fs) return false;

        prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            console.warn('[SplashShader] Link error:', gl.getProgramInfoLog(prog));
            return false;
        }

        gl.useProgram(prog);

        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

        const aPos = gl.getAttribLocation(prog, 'aPos');
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

        uploadTexture(gl, 0, img);

        uTimeLoc = gl.getUniformLocation(prog, 'uTime');
        uTexelLoc = gl.getUniformLocation(prog, 'uTexel');
        uTexLoc = gl.getUniformLocation(prog, 'uTex');
        uEyeLookLoc = gl.getUniformLocation(prog, 'uEyeLook');

        gl.uniform1i(uTexLoc, 0);
        gl.uniform2f(uTexelLoc, 1.0 / w, 1.0 / h);
        gl.viewport(0, 0, w, h);

        return true;
    }

    function getSplashVideoConfig() {
        try {
            const params = new URLSearchParams(window.location.search);
            const sv = params.get('splashVideo');
            if (sv === '0') return { webm: false, mp4: false };
            if (sv === '1') return { webm: true, mp4: true };
        } catch (_) {}
        const avail = (typeof window !== 'undefined' && window.__YASD_SPLASH_LOOP) || null;
        return {
            webm: Boolean(avail && avail.webm),
            mp4: Boolean(avail && avail.mp4)
        };
    }

    function disposeSplashVideo() {
        const wrap = document.querySelector('.splash-logo-wrap.protected-crest');
        if (wrap) wrap.classList.remove('splash-video-ready');
        splashVideoAttempted = false;
        splashVideoReadyAtMs = 0;
        if (splashVideoEl) {
            try { splashVideoEl.pause(); } catch (_) {}
            try {
                while (splashVideoEl.firstChild) splashVideoEl.removeChild(splashVideoEl.firstChild);
                splashVideoEl.removeAttribute('src');
                splashVideoEl.load();
            } catch (_) {}
            if (splashVideoEl.parentNode) splashVideoEl.parentNode.removeChild(splashVideoEl);
            splashVideoEl = null;
        }
    }

    function ensureSplashVideoMounted() {
        if (splashVideoAttempted || !splashOverlayEl || splashOverlayEl.classList.contains('hidden')) return;
        const cfg = getSplashVideoConfig();
        if (!cfg.webm && !cfg.mp4) return;
        const wrap = document.querySelector('.splash-logo-wrap.protected-crest');
        if (!wrap) return;
        const img = wrap.querySelector('.splash-logo-main');
        splashVideoAttempted = true;

        const video = document.createElement('video');
        video.className = 'splash-loop-video';
        video.setAttribute('aria-hidden', 'true');
        video.setAttribute('muted', '');
        video.setAttribute('loop', '');
        video.setAttribute('playsinline', '');
        video.setAttribute('webkit-playsinline', '');
        video.muted = true;
        video.defaultMuted = true;
        video.loop = true;
        video.playsInline = true;
        video.autoplay = !isReducedMotion();
        video.preload = 'auto';
        video.disablePictureInPicture = true;
        video.poster = (img && img.getAttribute('src')) || resolveAssetUrl('/assets/yasd3d_logo_fast.jpg');

        const markReady = () => {
            if (!splashVideoEl || splashVideoReadyAtMs > 0) return;
            splashVideoReadyAtMs = performance.now();
            wrap.classList.add('splash-video-ready');
        };
        video.addEventListener('playing', markReady, { once: true });
        video.addEventListener('loadeddata', () => {
            if (isReducedMotion()) markReady();
        }, { once: true });

        const sources = [];
        if (cfg.webm) sources.push({ src: resolveAssetUrl('/assets/yasd3d_logo_loop.webm'), type: 'video/webm' });
        if (cfg.mp4) sources.push({ src: resolveAssetUrl('/assets/yasd3d_logo_loop.mp4'), type: 'video/mp4' });
        for (let i = 0; i < sources.length; i++) {
            const srcEl = document.createElement('source');
            srcEl.src = sources[i].src;
            srcEl.type = sources[i].type;
            if (i === sources.length - 1) {
                srcEl.addEventListener('error', disposeSplashVideo, { once: true });
            }
            video.appendChild(srcEl);
        }
        video.addEventListener('error', () => {
            if (typeof HTMLMediaElement !== 'undefined' && video.networkState === HTMLMediaElement.NETWORK_NO_SOURCE) {
                disposeSplashVideo();
            }
        });

        splashVideoEl = video;
        wrap.appendChild(video);
        if (!isReducedMotion()) {
            const p = video.play();
            if (p && typeof p.catch === 'function') p.catch(() => {});
        }
    }

    function syncSplashVideoMotion(reduced) {
        if (!splashVideoEl) return;
        if (reduced && !splashVideoEl.paused) {
            try { splashVideoEl.pause(); } catch (_) {}
        } else if (!reduced && splashVideoEl.paused && splashOverlayEl && !splashOverlayEl.classList.contains('hidden')) {
            const p = splashVideoEl.play();
            if (p && typeof p.catch === 'function') p.catch(() => {});
        }
    }

    function disposeSplashShaderCanvasOnly() {
        if (gl) {
            try {
                const lose = gl.getExtension('WEBGL_lose_context');
                if (lose) lose.loseContext();
            } catch (_) {}
            gl = null;
            prog = null;
            uTimeLoc = null;
            uTexelLoc = null;
            uTexLoc = null;
            uEyeLookLoc = null;
        }
        if (glCanvas && glCanvas.parentNode) {
            glCanvas.parentNode.removeChild(glCanvas);
        }
        glCanvas = null;
    }

    function disposeSplashWebGL() {
        disposeSplashVideo();
        disposeSplashShaderCanvasOnly();
    }

    function paintStaticVial2D(ctx, stops) {
        if (!ctx) return;
        const grad = ctx.createLinearGradient(0, 0, 0, 20);
        for (let i = 0; i < stops.length; i++) {
            grad.addColorStop(stops[i][0], stops[i][1]);
        }
        ctx.clearRect(0, 0, 128, 20);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 128, 20);
        const sheen = ctx.createLinearGradient(0, 0, 128, 0);
        sheen.addColorStop(0, 'rgba(255,255,255,0.04)');
        sheen.addColorStop(0.5, 'rgba(255,255,255,0.16)');
        sheen.addColorStop(1, 'rgba(255,255,255,0.06)');
        ctx.fillStyle = sheen;
        ctx.fillRect(0, 1, 128, 4);
    }

    const VIAL_PALETTES = {
        hp:       { deep: [68, 10, 18], mid: [168, 30, 44], glow: [246, 102, 114], hi: [255, 224, 228] },
        caution:  { deep: [72, 34, 6],  mid: [188, 114, 22], glow: [248, 188, 66],  hi: [254, 243, 199] },
        critical: { deep: [58, 4, 8],   mid: [172, 16, 28], glow: [250, 74, 84],   hi: [255, 214, 218] },
        sp:       { deep: [9, 28, 66],  mid: [24, 82, 166], glow: [78, 168, 236],  hi: [224, 244, 255] },
        exp:      { deep: [64, 40, 8],  mid: [186, 136, 36], glow: [244, 208, 104], hi: [254, 249, 210] }
    };

    function estimateBarWidthPx(el) {
        if (!el) return 0;
        const pct = parseFloat(el.style && el.style.width);
        if (Number.isFinite(pct)) {
            const pEl = el.parentElement;
            const trackW = (pEl && pEl.offsetWidth) || 240;
            return Math.max(0, Math.min(240, (pct * 0.01) * trackW));
        }
        return 240;
    }

    function ensureVialFluidSprites() {
        if (vialSpriteCache && vialBubbleSprite) return true;
        if (typeof document === 'undefined') return false;
        const sw = 256, sh = 20;
        const cache = {};
        const palKeys = Object.keys(VIAL_PALETTES);
        for (let k = 0; k < palKeys.length; k++) {
            const key = palKeys[k];
            const pal = VIAL_PALETTES[key];
            const makeStrip = (phaseShift, brightScale) => {
                const c = document.createElement('canvas');
                c.width = sw;
                c.height = sh;
                const sctx = c.getContext('2d');
                if (!sctx) return null;
                const img = sctx.createImageData(sw, sh);
                const data = img.data;
                const tau = Math.PI * 2;
                for (let py = 0; py < sh; py++) {
                    const ny = py / (sh - 1);
                    const depthShade = Math.sin(ny * Math.PI);
                    const topRim = ny < 0.16 ? 1.0 : 0.0;
                    for (let px = 0; px < sw; px++) {
                        const nx = px / sw;
                        const theta = nx * tau;
                        const eddyA = Math.sin(theta * 2 + phaseShift + Math.sin(ny * 4.2) * 0.9);
                        const eddyB = Math.cos(theta * 3 - ny * 3.4 - phaseShift * 1.4);
                        const eddyC = Math.sin(theta * 5 + Math.cos(theta * 2 + ny * 5.1) + phaseShift * 0.7);
                        const swirl = 0.5 + 0.24 * eddyA + 0.16 * eddyB + 0.10 * eddyC;
                        const baseLum = 0.22 + depthShade * 0.50 + (swirl - 0.5) * 0.48 * brightScale;
                        const lum = Math.max(0, Math.min(1, baseLum));
                        let r, g, b;
                        if (lum < 0.5) {
                            const f = lum * 2.0;
                            r = pal.deep[0] + (pal.mid[0] - pal.deep[0]) * f;
                            g = pal.deep[1] + (pal.mid[1] - pal.deep[1]) * f;
                            b = pal.deep[2] + (pal.mid[2] - pal.deep[2]) * f;
                        } else {
                            const f = (lum - 0.5) * 2.0;
                            r = pal.mid[0] + (pal.glow[0] - pal.mid[0]) * f;
                            g = pal.mid[1] + (pal.glow[1] - pal.mid[1]) * f;
                            b = pal.mid[2] + (pal.glow[2] - pal.mid[2]) * f;
                        }
                        if (topRim > 0.5) {
                            r = r * 0.74 + pal.hi[0] * 0.26;
                            g = g * 0.74 + pal.hi[1] * 0.26;
                            b = b * 0.74 + pal.hi[2] * 0.26;
                        }
                        const idx = (py * sw + px) * 4;
                        data[idx] = r;
                        data[idx + 1] = g;
                        data[idx + 2] = b;
                        data[idx + 3] = 255;
                    }
                }
                sctx.putImageData(img, 0, 0);
                return c;
            };
            cache[key] = { stripA: makeStrip(0.4 + k * 0.9, 1.0), stripB: makeStrip(2.8 + k * 1.3, 1.25) };
        }
        const bCan = document.createElement('canvas');
        bCan.width = 24;
        bCan.height = 24;
        const bCtx = bCan.getContext('2d');
        if (!bCtx) return false;
        const rad = bCtx.createRadialGradient(9.2, 9.2, 0.8, 12, 12, 10.5);
        rad.addColorStop(0, 'rgba(255, 255, 255, 0.82)');
        rad.addColorStop(0.28, 'rgba(255, 255, 255, 0.34)');
        rad.addColorStop(0.72, 'rgba(255, 255, 255, 0.20)');
        rad.addColorStop(0.92, 'rgba(255, 255, 255, 0.62)');
        rad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        bCtx.fillStyle = rad;
        bCtx.beginPath();
        bCtx.arc(12, 12, 10.5, 0, Math.PI * 2);
        bCtx.fill();

        vialSpriteCache = cache;
        vialBubbleSprite = bCan;
        return true;
    }

    function applyVialWidthUpdate(st, nextW) {
        if (!st || !Number.isFinite(nextW)) return;
        const delta = Math.abs(nextW - st.curW);
        if (delta >= 1.5) {
            st.sloshAmp = Math.min(2.6, st.sloshAmp + Math.min(1.8, delta * 0.04));
            st.curW = nextW;
        }
    }

    function makeVialState(el, canvas, kind, seed) {
        const bubbles = [];
        const bCount = kind === 'exp' ? 10 : 12;
        for (let i = 0; i < bCount; i++) {
            const h1 = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453;
            const f1 = h1 - Math.floor(h1);
            const h2 = Math.sin((i + 7) * 39.3468 + seed * 19.17) * 23421.631;
            const f2 = h2 - Math.floor(h2);
            const h3 = Math.sin((i + 13) * 73.156 + seed * 51.31) * 19283.417;
            const f3 = h3 - Math.floor(h3);
            bubbles.push({
                x: 6 + f1 * 224,
                y: 2 + f2 * 16,
                r: 0.95 + f3 * 1.15,
                vy: (kind === 'sp' ? 7.8 : (kind === 'exp' ? 5.2 : 6.4)) * (0.72 + f2 * 0.58),
                phase: f1 * 6.283,
                wobble: 0.6 + f3 * 1.2,
                alpha: 0.42 + f2 * 0.42
            });
        }
        return {
            el,
            canvas,
            ctx: canvas.getContext('2d'),
            kind,
            seed,
            curW: estimateBarWidthPx(el),
            sloshAmp: 0,
            bubbles
        };
    }

    function bindVialWidthObservers(states) {
        if (vialResizeObserver) { try { vialResizeObserver.disconnect(); } catch (_) {} }
        if (vialStyleObserver) { try { vialStyleObserver.disconnect(); } catch (_) {} }
        if (!Array.isArray(states) || states.length === 0) return;
        const byEl = new Map();
        for (let i = 0; i < states.length; i++) {
            if (states[i] && states[i].el) byEl.set(states[i].el, states[i]);
        }
        if (typeof ResizeObserver === 'function') {
            vialResizeObserver = new ResizeObserver((entries) => {
                for (let i = 0; i < entries.length; i++) {
                    const entry = entries[i];
                    const st = byEl.get(entry.target);
                    const w = entry.contentRect ? entry.contentRect.width : 0;
                    if (st && Number.isFinite(w)) applyVialWidthUpdate(st, w);
                }
            });
            for (const el of byEl.keys()) vialResizeObserver.observe(el);
        } else if (typeof MutationObserver === 'function') {
            vialStyleObserver = new MutationObserver((muts) => {
                for (let i = 0; i < muts.length; i++) {
                    const st = byEl.get(muts[i].target);
                    if (st) applyVialWidthUpdate(st, estimateBarWidthPx(st.el));
                }
            });
            for (const el of byEl.keys()) vialStyleObserver.observe(el, { attributes: true, attributeFilter: ['style', 'class'] });
        }
    }

    function setupHudVialsWebGL() {
        const hpFill = document.getElementById('hp-fill');
        const spFill = document.getElementById('sp-fill');
        const expFill = document.getElementById('exp-fill');
        if (!hpFill || !spFill) return false;

        const spritesReady = ensureVialFluidSprites();

        const mountFluidCanvas = (el) => {
            if (!el) return null;
            el.setAttribute('data-living-vial', 'fluid');
            for (const staleSel of ['.vial-caustics', '.vial-bubbles', '.vial-fluid-canvas']) {
                const stale = el.querySelector(staleSel);
                if (stale && stale.parentNode) stale.parentNode.removeChild(stale);
            }
            const c = document.createElement('canvas');
            c.width = 240;
            c.height = 20;
            c.className = 'vial-fluid-canvas';
            c.setAttribute('aria-hidden', 'true');
            el.appendChild(c);
            return c;
        };

        hpCanvas = mountFluidCanvas(hpFill);
        spCanvas = mountFluidCanvas(spFill);
        expCanvas = expFill ? mountFluidCanvas(expFill) : null;

        if (!spritesReady || !vialSpriteCache) {
            paintStaticVial2D(hpCanvas.getContext('2d'), [[0, '#ef4444'], [0.35, '#b91c1c'], [0.8, '#7f1d1d'], [1, '#450a0a']]);
            paintStaticVial2D(spCanvas.getContext('2d'), [[0, '#38bdf8'], [0.35, '#0284c7'], [0.8, '#075985'], [1, '#082f49']]);
            if (expCanvas) paintStaticVial2D(expCanvas.getContext('2d'), [[0, '#fde047'], [0.35, '#d97706'], [0.8, '#92400e'], [1, '#451a03']]);
            return true;
        }

        vialHudStates = [
            makeVialState(hpFill, hpCanvas, 'hp', 1.13),
            makeVialState(spFill, spCanvas, 'sp', 2.71)
        ];
        if (expFill && expCanvas) {
            vialHudStates.push(makeVialState(expFill, expCanvas, 'exp', 4.37));
        }
        bindVialWidthObservers(vialHudStates);
        drawHudVials(0, 0.016);
        scheduleHudVials();
        return true;
    }

    function drawBlittedStrip(ctx, strip, offsetPx, dy) {
        if (!strip) return;
        const sw = 256;
        const ox = ((offsetPx % sw) + sw) % sw;
        const firstW = Math.min(240, sw - ox);
        if (firstW > 0) ctx.drawImage(strip, ox, 0, firstW, 20, 0, dy, firstW, 20);
        if (firstW < 240) ctx.drawImage(strip, 0, 0, 240 - firstW, 20, firstW, dy, 240 - firstW, 20);
    }

    function drawSingleVialFluid(st, timeSec, dt) {
        if (!st || !st.el || !st.ctx || !vialSpriteCache || !vialBubbleSprite) return;
        st.sloshAmp *= Math.exp(-dt * 2.6);
        if (st.sloshAmp < 0.02) st.sloshAmp = 0;

        let palKey = st.kind;
        let pulseGain = 0;
        if (st.kind === 'hp') {
            if (st.el.classList.contains('hp-critical')) {
                palKey = 'critical';
                pulseGain = 0.5 + 0.5 * Math.sin(timeSec * 4.4);
            } else if (st.el.classList.contains('hp-caution')) {
                palKey = 'caution';
            }
        }
        const pal = VIAL_PALETTES[palKey] || VIAL_PALETTES.hp;
        const sprites = vialSpriteCache[palKey] || vialSpriteCache.hp;
        const ctx = st.ctx;
        const flowSpeed = st.kind === 'sp' ? 1.18 : (st.kind === 'exp' ? 0.68 : 0.88);
        const driftA = timeSec * 15.0 * flowSpeed + st.seed * 41.0;
        const driftB = -timeSec * 10.2 * flowSpeed + st.seed * 19.0;

        ctx.clearRect(0, 0, 240, 20);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1.0;
        drawBlittedStrip(ctx, sprites.stripA, driftA, 0);

        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.26 + pulseGain * 0.16;
        drawBlittedStrip(ctx, sprites.stripB, driftB, Math.sin(timeSec * 1.4 + st.seed) * 0.55);

        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1.0;

        // Smooth curved top capillary meniscus shimmer (slosh-reactive, zero per-frame PutImageData)
        ctx.beginPath();
        ctx.moveTo(0, 1.5);
        const amp = 0.45 + st.sloshAmp * 0.78;
        for (let x = 0; x <= 240; x += 12) {
            const ripple = Math.sin(x * 0.055 - timeSec * 2.2 + st.seed) * amp + Math.cos(x * 0.092 + timeSec * 1.6) * 0.26;
            ctx.lineTo(x, 1.6 + ripple);
        }
        ctx.strokeStyle = `rgba(${pal.hi[0]},${pal.hi[1]},${pal.hi[2]},0.42)`;
        ctx.lineWidth = 1.05;
        ctx.stroke();

        // Independent buoyant rising micro-bubbles blitted via pre-baked sprite (zero arc/stroke allocations)
        const curW = st.curW > 0 ? st.curW : estimateBarWidthPx(st.el);
        const maxBubX = curW > 8 ? Math.min(236, curW - 2) : 236;
        const reduced = isReducedMotion();
        for (let i = 0; i < st.bubbles.length; i++) {
            const b = st.bubbles[i];
            if (!reduced) {
                b.y -= (b.vy + st.sloshAmp * 4.5) * dt;
                b.phase += dt * b.wobble * 2.4;
                if (b.y < 1.2) {
                    b.y = 18.6 + (i % 3) * 0.6;
                    b.x = 6 + ((b.x * 1.37 + i * 29.3 + timeSec * 17.0) % Math.max(24, maxBubX - 10));
                }
            }
            const bx = b.x + Math.sin(b.phase) * (1.2 + st.sloshAmp * 0.6);
            if (bx > maxBubX) continue;
            const topFade = Math.max(0, Math.min(1, (b.y - 1.2) / 4.2));
            const botFade = Math.max(0, Math.min(1, (19.5 - b.y) / 2.6));
            const a = b.alpha * topFade * botFade;
            if (a < 0.04) continue;
            const r = b.r * 1.65;
            ctx.globalAlpha = a;
            ctx.drawImage(vialBubbleSprite, bx - r, b.y - r, r * 2, r * 2);
        }
        ctx.globalAlpha = 1.0;

        // Physical right-edge liquid meniscus inside crystal tube when partially filled
        if (curW >= 6 && curW <= 232) {
            const mx = curW - 1.4;
            const mg = ctx.createLinearGradient(mx - 6, 0, mx + 2, 0);
            mg.addColorStop(0, `rgba(${pal.glow[0]},${pal.glow[1]},${pal.glow[2]},0.0)`);
            mg.addColorStop(0.68, `rgba(${pal.hi[0]},${pal.hi[1]},${pal.hi[2]},0.28)`);
            mg.addColorStop(1, `rgba(${pal.hi[0]},${pal.hi[1]},${pal.hi[2]},0.72)`);
            ctx.fillStyle = mg;
            ctx.fillRect(Math.max(0, mx - 6), 1, 7, 18);
        }
    }

    function drawHudVials(timeSec = 0, dtOverride = null) {
        if (!vialHudStates || vialHudStates.length === 0) return;
        const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        const dt = dtOverride !== null ? dtOverride : Math.min(0.05, Math.max(0.001, (nowMs - (vialLastTickMs || nowMs)) * 0.001));
        vialLastTickMs = nowMs;
        for (let i = 0; i < vialHudStates.length; i++) {
            drawSingleVialFluid(vialHudStates[i], Number(timeSec) || 0, dt);
        }
    }

    function stepHudVials(now) {
        vialRafId = 0;
        if (!enabled || (typeof document !== 'undefined' && document.hidden)) return;
        const splashVisible = Boolean(splashOverlayEl && !splashOverlayEl.classList.contains('hidden'));
        const activeModal = splashVisible ? null : getActiveModalOverlay();
        const charPanel = typeof document !== 'undefined' ? document.getElementById('char-panel') : null;
        if (splashVisible || activeModal || !charPanel || charPanel.classList.contains('hidden')) return;
        const dt = vialLastDrawMs ? Math.min(0.05, Math.max(0.001, (now - vialLastDrawMs) * 0.001)) : 0.016;
        vialLastDrawMs = now;
        drawHudVials(now * 0.001, dt);
        if (!isReducedMotion()) {
            vialRafId = requestAnimationFrame(stepHudVials);
        }
    }

    function scheduleHudVials() {
        if (!enabled || vialRafId || (typeof document !== 'undefined' && document.hidden)) return;
        const splashVisible = Boolean(splashOverlayEl && !splashOverlayEl.classList.contains('hidden'));
        const activeModal = splashVisible ? null : getActiveModalOverlay();
        if (!splashVisible && !activeModal && vialHudStates) {
            vialRafId = requestAnimationFrame(stepHudVials);
        }
    }

    const REALM_EMBER_RGB = {
        angband: [245, 175, 55],
        brogue: [251, 125, 45],
        nethack: [52, 211, 153],
        frogcomposband: [192, 132, 252],
        silq: [168, 213, 229],
        dcss: [250, 204, 45],
        hengband: [242, 123, 102],
        rogue: [245, 158, 11],
        ryod: [235, 72, 108]
    };

    const REALM_PARTICLE_STYLE = {
        angband: { vyScale: 1.0, sway: 1.4, twinkle: 3.2 },
        silq: { vyScale: 0.35, sway: 0.7, twinkle: 1.9 },
        frogcomposband: { vyScale: 0.65, sway: 1.1, twinkle: 2.5 },
        hengband: { vyScale: 0.85, sway: 1.8, twinkle: 2.8 },
        nethack: { vyScale: 0.45, sway: 0.9, twinkle: 2.1 },
        dcss: { vyScale: 0.72, sway: 1.2, twinkle: 2.9 },
        brogue: { vyScale: 0.95, sway: 1.5, twinkle: 3.4 },
        rogue: { vyScale: 0.88, sway: 1.3, twinkle: 3.0 },
        ryod: { vyScale: 1.08, sway: 1.6, twinkle: 3.6 }
    };

    function ensureEmberSprite(realm) {
        if (_lastRealmSig === realm && emberSpriteCanvas) return;
        _lastRealmSig = realm;
        if (!emberSpriteCanvas) {
            emberSpriteCanvas = document.createElement('canvas');
            emberSpriteCanvas.width = 32;
            emberSpriteCanvas.height = 32;
        }
        const sctx = emberSpriteCanvas.getContext('2d');
        sctx.clearRect(0, 0, 32, 32);
        const [r, g, b] = REALM_EMBER_RGB[realm] || REALM_EMBER_RGB.angband;
        const grad = sctx.createRadialGradient(16, 16, 0, 16, 16, 15);
        grad.addColorStop(0, 'rgba(255, 248, 220, 1)');
        grad.addColorStop(0.38, `rgba(${r}, ${g}, ${b}, 0.85)`);
        grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
        sctx.fillStyle = grad;
        sctx.beginPath();
        sctx.arc(16, 16, 15, 0, Math.PI * 2);
        sctx.fill();
    }

    function ensureAshSprite() {
        if (ashSpriteCanvas) return;
        ashSpriteCanvas = document.createElement('canvas');
        ashSpriteCanvas.width = 24;
        ashSpriteCanvas.height = 24;
        const actx = ashSpriteCanvas.getContext('2d');
        const grad = actx.createRadialGradient(12, 12, 0, 12, 12, 11);
        grad.addColorStop(0, 'rgba(218, 212, 198, 0.75)');
        grad.addColorStop(0.45, 'rgba(148, 142, 132, 0.35)');
        grad.addColorStop(1, 'rgba(90, 86, 80, 0)');
        actx.fillStyle = grad;
        actx.beginPath();
        actx.arc(12, 12, 11, 0, Math.PI * 2);
        actx.fill();
    }

    function setupMenuAtmosphere() {
        const mainMenu = document.getElementById('main-menu-overlay');
        if (!mainMenu) return;

        if (!menuEmberCanvas) {
            menuEmberCanvas = document.createElement('canvas');
            menuEmberCanvas.className = 'menu-ember-backdrop-canvas';
            menuEmberCanvas.setAttribute('aria-hidden', 'true');
            mainMenu.insertBefore(menuEmberCanvas, mainMenu.firstChild);
            menuEmberCtx = menuEmberCanvas.getContext('2d');
        }

        const resize = () => {
            if (!menuEmberCanvas) return;
            menuEmberCanvas.width = window.innerWidth || 1280;
            menuEmberCanvas.height = window.innerHeight || 720;
        };
        resize();
        window.addEventListener('resize', resize, { passive: true });
        ensureAshSprite();

        menuEmbers = [];
        for (let i = 0; i < 34; i++) {
            const isAsh = i >= 22; // 22 warm rising embers + 12 slow-drifting dungeon ash motes
            menuEmbers.push({
                x: Math.random(),
                y: Math.random(),
                r: isAsh ? (2.2 + Math.random() * 3.2) : (3.2 + Math.random() * 5.8),
                vy: isAsh ? (0.00010 + Math.random() * 0.00018) : (0.00024 + Math.random() * 0.00046),
                vxPhase: Math.random() * Math.PI * 2,
                vxAmp: isAsh ? (0.00025 + Math.random() * 0.00035) : (0.00016 + Math.random() * 0.00028),
                alpha: isAsh ? (0.14 + Math.random() * 0.26) : (0.22 + Math.random() * 0.52),
                isAsh
            });
        }
    }

    let cachedModalEls = null;
    function getModalEls() {
        if (!cachedModalEls) {
            cachedModalEls = MODAL_IDS.map((id) => document.getElementById(id)).filter(Boolean);
        }
        return cachedModalEls;
    }

    function getActiveModalOverlay() {
        const els = getModalEls();
        for (let i = 0; i < els.length; i++) {
            if (!els[i].classList.contains('hidden')) {
                return els[i];
            }
        }
        return null;
    }

    function drawMenuEmbers(nowSec, hostModal) {
        if (!menuEmberCtx || !menuEmberCanvas || !hostModal) return;
        if (menuEmberCanvas.parentElement !== hostModal) {
            hostModal.insertBefore(menuEmberCanvas, hostModal.firstChild);
        }

        const w = menuEmberCanvas.width;
        const h = menuEmberCanvas.height;
        menuEmberCtx.clearRect(0, 0, w, h);
        if (isReducedMotion()) return;

        const realm = (document.body && document.body.getAttribute('data-realm')) || 'angband';
        const style = REALM_PARTICLE_STYLE[realm] || REALM_PARTICLE_STYLE.angband;
        ensureEmberSprite(realm);
        ensureAshSprite();

        for (let i = 0; i < menuEmbers.length; i++) {
            const p = menuEmbers[i];
            p.y -= p.vy * (p.isAsh ? 1.0 : style.vyScale);
            p.x += Math.sin(nowSec * (p.isAsh ? 0.85 : style.sway) + p.vxPhase) * p.vxAmp;
            if (p.y < -0.02) {
                p.y = 1.02;
                p.x = Math.random();
            }
            if (p.x < -0.02) p.x = 1.02;
            if (p.x > 1.02) p.x = -0.02;

            const px = p.x * w;
            const py = p.y * h;
            const flicker = p.isAsh
                ? (0.78 + 0.22 * Math.sin(nowSec * 1.7 + p.vxPhase))
                : (0.60 + 0.40 * Math.sin(nowSec * style.twinkle + p.vxPhase * 2.0));
            const a = p.alpha * flicker * Math.min(1, (1 - Math.abs(p.y - 0.5) * 1.75));
            if (a <= 0.02) continue;

            menuEmberCtx.globalAlpha = a;
            const sprite = p.isAsh ? ashSpriteCanvas : emberSpriteCanvas;
            menuEmberCtx.drawImage(sprite, px - p.r, py - p.r, p.r * 2, p.r * 2);
        }
        menuEmberCtx.globalAlpha = 1;
    }

    function updateEyeGaze(dt, elapsedSec) {
        if (isReducedMotion()) {
            curEyeX = 0; curEyeY = 0;
            return;
        }
        const pose = LOOK_POSES[lookIdx];
        lookTimer += dt;
        if (lookTimer >= pose.dur) {
            lookTimer = 0;
            lookIdx = (lookIdx + 1) % LOOK_POSES.length;
        }
        const nextPose = LOOK_POSES[lookIdx];
        const ptrWeight = (performance.now() - pointerLastMs) < 3500 ? 0.35 : 0.0;
        const idleBreathY = Math.sin(elapsedSec * 1.15) * 0.06;
        const tx = nextPose.x * 0.85 + pointerX * 0.45 * ptrWeight;
        const ty = nextPose.y * 0.85 + idleBreathY + pointerY * 0.35 * ptrWeight;

        const eyeK = 1.0 - Math.exp(-dt * 4.8);
        curEyeX += (tx - curEyeX) * eyeK;
        curEyeY += (ty - curEyeY) * eyeK;
    }

    function drawSplashAt(elapsedSec, dt = 0.016) {
        const reduced = isReducedMotion();
        ensureSplashVideoMounted();
        syncSplashVideoMotion(reduced);
        const videoReady = Boolean(splashVideoEl && splashVideoReadyAtMs > 0);
        const skip2d = videoReady && (performance.now() - splashVideoReadyAtMs) > 450;

        if (skip2d && gl) {
            disposeSplashShaderCanvasOnly();
        }
        if (!skip2d && gl && prog) {
            updateEyeGaze(dt, elapsedSec);
            const t = reduced ? 0.0 : elapsedSec;
            gl.useProgram(prog);
            gl.clearColor(0.0, 0.0, 0.0, 0.0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.uniform1f(uTimeLoc, t);
            gl.uniform2f(uEyeLookLoc, curEyeX, curEyeY);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }
    }

    function stepFrame(now) {
        if (!enabled) {
            rafId = 0;
            return;
        }
        if (typeof document !== 'undefined' && document.hidden) {
            rafId = 0;
            return;
        }
        const splashVisible = Boolean(splashOverlayEl && !splashOverlayEl.classList.contains('hidden'));
        const activeModal = splashVisible ? null : getActiveModalOverlay();

        if (!splashVisible && (gl || splashVideoEl)) {
            disposeSplashWebGL();
        }

        if (!splashVisible && !activeModal) {
            lastStepNow = 0;
            rafId = 0;
            return;
        }

        const rawDt = lastStepNow > 0 ? (now - lastStepNow) * 0.001 : 0.016;
        lastStepNow = now;
        const dt = Math.min(0.033, Math.max(0.001, rawDt));
        accumSec += dt;

        if (splashVisible) {
            if (!gl && !(splashVideoEl && splashVideoReadyAtMs > 0)) setupSplashWebGL();
            drawSplashAt(accumSec, dt);
        } else if (activeModal) {
            drawMenuEmbers(accumSec, activeModal);
        }

        rafId = requestAnimationFrame(stepFrame);
    }

    function wakeIfOverlayVisible() {
        if (!enabled || (typeof document !== 'undefined' && document.hidden)) return;
        const splashVisible = Boolean(splashOverlayEl && !splashOverlayEl.classList.contains('hidden'));
        if (splashVisible || getActiveModalOverlay()) {
            if (!rafId) {
                lastStepNow = 0;
                rafId = requestAnimationFrame(stepFrame);
            }
        } else {
            scheduleHudVials();
        }
    }

    function boot() {
        try {
            const params = new URLSearchParams(window.location.search);
            if (params.get('splashShader') === '0' || localStorage.getItem('yasd_splash_shader') === '0') {
                enabled = false;
            }
        } catch (_) {}

        splashOverlayEl = document.getElementById('splash-overlay');
        setupHudVialsWebGL();
        setupMenuAtmosphere();

        if (typeof MutationObserver !== 'undefined') {
            const obs = new MutationObserver(() => {
                const realm = (document.body && document.body.getAttribute('data-realm')) || 'angband';
                if (realm !== _lastRealmSig) ensureEmberSprite(realm);
                wakeIfOverlayVisible();
            });
            if (splashOverlayEl) obs.observe(splashOverlayEl, { attributes: true, attributeFilter: ['class'] });
            for (const el of getModalEls()) {
                obs.observe(el, { attributes: true, attributeFilter: ['class'] });
            }
            const charPanelEl = document.getElementById('char-panel');
            if (charPanelEl) obs.observe(charPanelEl, { attributes: true, attributeFilter: ['class'] });
            if (document.body) obs.observe(document.body, { attributes: true, attributeFilter: ['data-realm'] });
        }
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) wakeIfOverlayVisible();
        });

        const img = document.querySelector('.splash-logo-main');
        const startWhenLoaded = () => {
            if (splashOverlayEl && !splashOverlayEl.classList.contains('hidden')) {
                setupSplashWebGL();
            }
            wakeIfOverlayVisible();
        };

        if (img && img.complete && img.naturalWidth > 0) {
            startWhenLoaded();
        } else if (img) {
            img.addEventListener('load', startWhenLoaded, { once: true });
        } else if (enabled && !rafId) {
            rafId = requestAnimationFrame(stepFrame);
        }
    }

    window.YasdSplashShader = {
        enable() {
            enabled = true;
            try { localStorage.removeItem('yasd_splash_shader'); } catch (_) {}
            if (glCanvas) glCanvas.style.display = 'block';
            if (menuEmberCanvas) menuEmberCanvas.style.display = 'block';
            if (!rafId) rafId = requestAnimationFrame(stepFrame);
            scheduleHudVials();
        },
        disable() {
            enabled = false;
            try { localStorage.setItem('yasd_splash_shader', '0'); } catch (_) {}
            if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
            if (vialRafId) { cancelAnimationFrame(vialRafId); vialRafId = 0; }
            if (glCanvas) glCanvas.style.display = 'none';
            if (menuEmberCanvas) menuEmberCanvas.style.display = 'none';
        },
        isEnabled() {
            return enabled;
        },
        renderFrame(sec) {
            const t = Number(sec) || 0;
            drawSplashAt(t, 0.016);
            drawHudVials(t, 0.016);
        },
        hasVideo() {
            return Boolean(splashVideoEl);
        },
        isVideoReady() {
            return Boolean(splashVideoEl && splashVideoReadyAtMs > 0);
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot, { once: true });
    } else {
        boot();
    }
})();
