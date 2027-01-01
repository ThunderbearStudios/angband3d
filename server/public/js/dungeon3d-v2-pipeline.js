/**
 * dungeon3d-v2-pipeline.js
 *
 * Wave 4B Three.js v2 (r187+) GPU pipeline helpers behind YASD_FLAGS.RENDERER_THREE_V2:
 *   1. GPU-compressed KTX2 / BasisU PolyHaven PBR loader with automatic r128/JPG fallback
 *   2. Per-biome 128x64 PMREM IBL reflection generator (bounded 8-entry LRU + .dispose())
 *   3. Restored physical glTF extensions (KHR_materials_specular / emissive_strength / ior / clearcoat)
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.Dungeon3DV2Pipeline = api;
})(typeof window !== 'undefined' ? window : globalThis, function (root) {
    'use strict';

    const POLYHAVEN_KTX2_RE = /\/assets\/polyhaven\/textures\/([^/?#]+)\/(diff|nor_gl|arm)\.(?:jpg|webp|png)(?:\?([^#]*))?$/i;
    const SPRITE_ATLAS_KTX2_RE = /\/assets\/sprites\/(?:monsters|items)\/(?:monster|item)_(?:atlas|normal)\.(?:webp|png)(?:\?([^#]*))?$/i;
    const LOCAL_PBR_KTX2_RE = /\/assets\/textures\/T_Plaster_(?:BaseColor|Normal|ORM)\.(?:webp|png|jpg)(?:\?([^#]*))?$/i;
    const PMREM_LRU_CAP = 8;
    const SAFE_NORM_GLSL = '#ifndef YASD_V2_SAFE_NORM\n#define YASD_V2_SAFE_NORM\nvec3 yasdV2Norm(vec3 v, vec3 fb) { float l2 = dot(v, v); return l2 > 1e-8 ? v * inversesqrt(l2) : fb; }\n#endif\n';

    const BIOME_PMREM_PRESETS = Object.freeze({
        town_western:  { skyTop: [0.22, 0.42, 0.76], horizon: [0.78, 0.64, 0.52], ground: [0.20, 0.17, 0.14], keyWarm: [1.18, 0.92, 0.62], fillCool: [0.48, 0.68, 1.02] },
        town_eastern:  { skyTop: [0.24, 0.34, 0.66], horizon: [0.80, 0.54, 0.46], ground: [0.20, 0.16, 0.14], keyWarm: [1.15, 0.82, 0.54], fillCool: [0.56, 0.58, 0.96] },
        town_frost:    { skyTop: [0.20, 0.36, 0.60], horizon: [0.60, 0.70, 0.82], ground: [0.16, 0.20, 0.26], keyWarm: [1.08, 1.15, 1.30], fillCool: [0.46, 0.68, 1.02] },
        town_verdant:  { skyTop: [0.18, 0.40, 0.62], horizon: [0.62, 0.72, 0.60], ground: [0.16, 0.22, 0.15], keyWarm: [1.16, 1.02, 0.68], fillCool: [0.44, 0.72, 0.92] },
        town_night:    { skyTop: [0.05, 0.11, 0.26], horizon: [0.22, 0.26, 0.40], ground: [0.10, 0.08, 0.07], keyWarm: [1.05, 0.74, 0.40], fillCool: [0.42, 0.62, 1.02] },
        catacombs:     { skyTop: [0.05, 0.08, 0.16], horizon: [0.16, 0.19, 0.27], ground: [0.09, 0.07, 0.06], keyWarm: [1.15, 0.72, 0.28], fillCool: [0.28, 0.42, 0.70] },
        volcanic:      { skyTop: [0.16, 0.03, 0.02], horizon: [0.48, 0.14, 0.04], ground: [0.26, 0.06, 0.02], keyWarm: [1.32, 0.48, 0.10], fillCool: [0.48, 0.18, 0.12] },
        frost:         { skyTop: [0.06, 0.16, 0.34], horizon: [0.26, 0.48, 0.70], ground: [0.09, 0.16, 0.24], keyWarm: [0.84, 0.94, 1.12], fillCool: [0.24, 0.68, 1.08] },
        swamp:         { skyTop: [0.04, 0.12, 0.09], horizon: [0.16, 0.30, 0.18], ground: [0.07, 0.10, 0.06], keyWarm: [0.82, 0.96, 0.44], fillCool: [0.18, 0.58, 0.46] },
        sanctuary:     { skyTop: [0.08, 0.10, 0.22], horizon: [0.36, 0.33, 0.28], ground: [0.16, 0.13, 0.09], keyWarm: [1.22, 0.92, 0.48], fillCool: [0.48, 0.64, 0.94] },
        abyss:         { skyTop: [0.07, 0.03, 0.16], horizon: [0.24, 0.09, 0.36], ground: [0.09, 0.03, 0.12], keyWarm: [1.05, 0.36, 1.05], fillCool: [0.28, 0.54, 0.98] }
    });

    function getThree() {
        return (root && root.THREE) || (typeof THREE !== 'undefined' ? THREE : null);
    }

    function getCompat() {
        return (root && root.Dungeon3DCompat) || (typeof Dungeon3DCompat !== 'undefined' ? Dungeon3DCompat : null);
    }

    function toKtx2Url(url) {
        if (!url || typeof url !== 'string') return null;
        if (!POLYHAVEN_KTX2_RE.test(url) && !SPRITE_ATLAS_KTX2_RE.test(url) && !LOCAL_PBR_KTX2_RE.test(url)) return null;
        return url.replace(/\.(jpg|jpeg|png|webp)(\?[^#]*)?$/i, '.ktx2$2');
    }

    function ensureKtx2Loader(d3d) {
        const T = getThree();
        const compat = getCompat();
        if (!T || !compat || !compat.isV2(T) || typeof T.KTX2Loader !== 'function') return null;
        if (!d3d || !d3d.renderer) return null;
        if (d3d._ktx2Loader) return d3d._ktx2Loader;
        if (d3d._ktx2LoaderFailed) return null;

        try {
            const mgr = (typeof d3d._getAssetLoadingManager === 'function') ? d3d._getAssetLoadingManager() : undefined;
            const loader = new T.KTX2Loader(mgr);
            const basisPath = (root && typeof root.__assetUrl === 'function') ? '/assets/basis/' : '/assets/basis/';
            loader.setTranscoderPath(basisPath);
            loader.detectSupport(d3d.renderer);
            d3d._ktx2Loader = loader;
            return loader;
        } catch (err) {
            d3d._ktx2LoaderFailed = true;
            return null;
        }
    }

    function loadTexture(d3d, fallbackLoader, url, onLoad, isColorHint) {
        const resolvedUrl = (root && typeof root.__assetUrl === 'function') ? root.__assetUrl(url) : url;
        const isColor = (isColorHint !== undefined) ? Boolean(isColorHint) : /\/diff\.(?:jpg|png|webp|ktx2)|BaseColor|_atlas\.(?:webp|png|ktx2)/i.test(url);
        const ktxUrl = toKtx2Url(resolvedUrl);
        const ktxLoader = ktxUrl ? ensureKtx2Loader(d3d) : null;

        const runFallback = (resolve) => {
            if (!fallbackLoader || typeof fallbackLoader.load !== 'function') {
                resolve(null);
                return;
            }
            fallbackLoader.load(resolvedUrl, (tex) => {
                try { if (onLoad) onLoad(tex); } catch (_) {}
                resolve(tex);
            }, undefined, () => resolve(null));
        };

        return new Promise((resolve) => {
            if (!ktxLoader || !ktxUrl) {
                runFallback(resolve);
                return;
            }
            ktxLoader.load(ktxUrl, (tex) => {
                if (!tex) {
                    runFallback(resolve);
                    return;
                }
                tex._isKtx2 = true;
                tex._sharedTexture = true;
                const compat = getCompat();
                if (compat) compat.setTextureColorSpace(tex, isColor);
                try { if (onLoad) onLoad(tex); } catch (_) {}
                resolve(tex);
            }, undefined, () => {
                runFallback(resolve);
            });
        });
    }

    function resolveBiomePmremKey(biome, outdoors, realm, depth, isNight) {
        const r = String(realm || '').toLowerCase();
        const name = String((biome && (biome.id || biome.ryodBiome || biome.biomeId || biome.name)) || '').toLowerCase();
        if (outdoors) {
            if (isNight) return 'town_night';
            if (r === 'hengband' || /eastern|sengoku/.test(name)) return 'town_eastern';
            if (r === 'silq' || /frost|ice|winter|thangorodrim/.test(name)) return 'town_frost';
            if (r === 'brogue' || r === 'frogcomposband' || /meadow|glade|forest/.test(name)) return 'town_verdant';
            return 'town_western';
        }
        if (/volcan|magma|lava|gehennom|hell|angband_deep|morgoth|inferno|obsidian|shadow_keep|sengoku|eastern|chaos|abyss/.test(name) || Number(depth) >= 65) return /abyss|void|pandemonium|chaos|zot|astral/.test(name) ? 'abyss' : (/shadow_keep|sengoku|eastern/.test(name) ? 'sanctuary' : 'volcanic');
        if (/frost|ice|glacier|cocytus|winter|frozen|glacial|silq/.test(name) || (r === 'silq' && Number(depth) <= 6)) return 'frost';
        if (/bioluminescent|cavern|fung|swamp|mire|bog|lair|marsh/.test(name) || r === 'brogue' || (r === 'dcss' && Number(depth) <= 6)) return 'swamp';
        if (/gilded|marble|cathedral|holy|sanct|temple|hall|vault|palace|silq|sengoku|onmyo/.test(name) || r === 'silq' || r === 'hengband') return 'sanctuary';
        if (/abyss|void|pandemonium|chaos|zot|astral/.test(name) || Number(depth) >= 40) return 'abyss';
        return 'catacombs';
    }

    function syncBiomePmrem(d3d, biome, outdoors, realm, depth) {
        const T = getThree();
        if (!d3d || !d3d.scene || !d3d.renderer || !T || typeof T.PMREMGenerator !== 'function') return null;
        const lf = d3d.lastFrame;
        const isNight = Boolean(lf && (lf.is_night || (lf.player && lf.player.is_night)));
        const key = resolveBiomePmremKey(biome, outdoors, realm, depth, isNight);
        if (d3d._activePmremKey === key && d3d.scene.environment) return key;

        if (!d3d._biomePmremCache) d3d._biomePmremCache = new Map();
        const cache = d3d._biomePmremCache;
        let envRT = cache.get(key);
        if (!envRT) {
            if (cache.size >= PMREM_LRU_CAP) {
                const oldestKey = cache.keys().next().value;
                const evicted = cache.get(oldestKey);
                cache.delete(oldestKey);
                if (evicted && typeof evicted.dispose === 'function') {
                    try { evicted.dispose(); } catch (_) {}
                }
            }
            const pal = BIOME_PMREM_PRESETS[key] || BIOME_PMREM_PRESETS.catacombs;
            const T_compat = getCompat();
            const isWebGL2 = Boolean(d3d.renderer && d3d.renderer.capabilities && d3d.renderer.capabilities.isWebGL2);
            const Lights = (root && root.Dungeon3DLights) || (typeof Dungeon3DLights !== 'undefined' ? Dungeon3DLights : null);
            let eqTex;
            if (Lights && typeof Lights.createHdrEquirectData === 'function') {
                const hdr = Lights.createHdrEquirectData(pal, T, isWebGL2);
                eqTex = hdr.type !== undefined
                    ? new T.DataTexture(hdr.data, hdr.ew, hdr.eh, T.RGBAFormat, hdr.type)
                    : new T.DataTexture(hdr.data, hdr.ew, hdr.eh, T.RGBAFormat);
                eqTex.mapping = T.EquirectangularReflectionMapping;
                if (hdr.useHalf && T.LinearSRGBColorSpace !== undefined) eqTex.colorSpace = T.LinearSRGBColorSpace;
                else if (T_compat) T_compat.setTextureColorSpace(eqTex, true);
                else if (typeof T.sRGBEncoding !== 'undefined') eqTex.encoding = T.sRGBEncoding;
            } else {
                const ew = 128;
                const eh = 64;
                const envData = new Uint8Array(ew * eh * 4);
                for (let y = 0; y < eh; y++) {
                    const v = y / (eh - 1);
                    const skyMix = Math.max(0, 1.0 - v * 2.0);
                    const gndMix = Math.max(0, (v - 0.5) * 2.0);
                    const eqBand = Math.exp(-Math.pow((v - 0.5) * 4.2, 2));
                    for (let x = 0; x < ew; x++) {
                        const u = x / ew;
                        const theta = u * Math.PI * 2.0;
                        const warmLobe = Math.pow(Math.max(0, Math.cos(theta - 0.7)), 3.0) * Math.exp(-Math.pow((v - 0.48) * 3.4, 2));
                        const coolLobe = Math.pow(Math.max(0, Math.cos(theta + 2.4)), 2.5) * Math.exp(-Math.pow((v - 0.44) * 3.6, 2));
                        const idx = (y * ew + x) * 4;
                        for (let c = 0; c < 3; c++) {
                            const base = pal.horizon[c] * eqBand + pal.skyTop[c] * skyMix + pal.ground[c] * gndMix;
                            const val = base + pal.keyWarm[c] * warmLobe * 0.72 + pal.fillCool[c] * coolLobe * 0.44;
                            envData[idx + c] = Math.min(255, Math.max(0, Math.round(val * 255)));
                        }
                        envData[idx + 3] = 255;
                    }
                }
                eqTex = new T.DataTexture(envData, ew, eh, T.RGBAFormat);
                eqTex.mapping = T.EquirectangularReflectionMapping;
                if (T_compat) T_compat.setTextureColorSpace(eqTex, true);
                else if (typeof T.sRGBEncoding !== 'undefined') eqTex.encoding = T.sRGBEncoding;
            }
            eqTex.needsUpdate = true;

            try {
                const pmremGen = new T.PMREMGenerator(d3d.renderer);
                if (typeof pmremGen.compileEquirectangularShader === 'function') pmremGen.compileEquirectangularShader();
                envRT = pmremGen.fromEquirectangular(eqTex);
                if (envRT && envRT.texture) envRT.texture._sharedTexture = true;
                eqTex.dispose();
                pmremGen.dispose();
                cache.set(key, envRT);
            } catch (_) {
                eqTex.dispose();
                return null;
            }
        } else {
            // Refresh LRU order
            cache.delete(key);
            cache.set(key, envRT);
        }

        if (envRT && envRT.texture) {
            d3d.scene.environment = envRT.texture;
            d3d._activePmremKey = key;
            const compat = getCompat();
            if (compat && compat.isV2(T) && 'environmentIntensity' in d3d.scene) {
                d3d.scene.environmentIntensity = outdoors ? 0.34 : 0.22;
            }
        }
        return key;
    }

    function preservePhysicalMaterial(m) {
        if (!m) return;
        const compat = getCompat();
        const isV2 = Boolean(compat && compat.isV2());
        const hasPhysicalExt = Boolean(
            (m.ior !== undefined && m.ior > 1.52) ||
            (m.clearcoat !== undefined && m.clearcoat > 0.05) ||
            (m.specularIntensity !== undefined && m.specularIntensity > 0.5 && isV2) ||
            (m.emissiveIntensity !== undefined && m.emissiveIntensity > 1.0)
        );
        if (!hasPhysicalExt && m.roughness !== undefined && m.roughness < 0.24) {
            m.roughness = 0.28;
        }
        if (isV2 && m.isMeshPhysicalMaterial) {
            if (m.envMapIntensity === undefined || m.envMapIntensity === 0) m.envMapIntensity = 1.0;
        }
    }

    function disposePostFx(d3d) {
        if (!d3d || !d3d._postFx) return;
        const pfx = d3d._postFx;
        for (const k of ['gtaoPass', 'bloomPass', 'outputPass', 'renderPass', 'hdrTarget', 'composer']) {
            if (pfx[k] && typeof pfx[k].dispose === 'function') {
                try { pfx[k].dispose(); } catch (_) {}
            }
        }
        d3d._postFx = null;
    }

    function initPostFx(d3d) {
        const T = getThree();
        const compat = getCompat();
        if (!d3d || !T || !compat || !compat.isV2(T)) return null;
        if (!d3d.renderer || !d3d.scene || !d3d.camera) return null;
        if (typeof T.EffectComposer !== 'function' || typeof T.RenderPass !== 'function' || typeof T.UnrealBloomPass !== 'function' || typeof T.OutputPass !== 'function') return null;

        disposePostFx(d3d);
        const budget = d3d.renderBudget || {};
        const gpuTier = String(budget.gpuTier || 'integrated').toLowerCase();
        const cfg = (root && root.GRAPHICS_CONFIG) || null;
        const isAllowedTier = Boolean(
            d3d._forcePostFx ||
            ((gpuTier === 'discrete' || gpuTier === 'performance' || gpuTier === 'ultra') && budget.tier !== 'phone') ||
            (gpuTier === 'integrated' && budget.tier !== 'phone' && cfg && cfg.preset === 'ultra' && cfg.postFx === true)
        );
        const userEnabled = !(cfg && cfg.postFx === false);
        if (!isAllowedTier || !userEnabled) {
            d3d._postFx = { enabled: false, tier: gpuTier, bloomPass: null, gtaoPass: null, composer: null };
            return d3d._postFx;
        }

        const sizeVec = (typeof d3d.renderer.getSize === 'function' && typeof T.Vector2 === 'function')
            ? d3d.renderer.getSize(new T.Vector2())
            : { x: 1280, y: 720 };
        const w = Math.max(1, Math.round(sizeVec.x || 1280));
        const h = Math.max(1, Math.round(sizeVec.y || 720));
        const dpr = (typeof d3d.renderer.getPixelRatio === 'function') ? (d3d.renderer.getPixelRatio() || 1) : 1;
        const isWebGL2 = Boolean(d3d.renderer.capabilities && d3d.renderer.capabilities.isWebGL2);
        const rtType = (isWebGL2 && T.HalfFloatType !== undefined) ? T.HalfFloatType : T.UnsignedByteType;
        const rtSamples = isWebGL2 ? Math.min(gpuTier === 'ultra' ? 4 : 2, (d3d.renderer.capabilities && d3d.renderer.capabilities.maxSamples) || 4) : 0;
        const hdrTarget = (typeof T.WebGLRenderTarget === 'function')
            ? new T.WebGLRenderTarget(Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr)), {
                type: rtType,
                samples: rtSamples
            })
            : undefined;

        const composer = new T.EffectComposer(d3d.renderer, hdrTarget);
        if (typeof composer.setPixelRatio === 'function') composer.setPixelRatio(dpr);
        if (typeof composer.setSize === 'function') composer.setSize(w, h);

        const renderPass = new T.RenderPass(d3d.scene, d3d.camera);
        composer.addPass(renderPass);

        let gtaoPass = null;
        const wantGtao = Boolean(gpuTier === 'ultra' || d3d._forceGtao || (cfg && cfg.gtao === true && budget.tier !== 'phone' && gpuTier !== 'integrated' && gpuTier !== 'mobile-saver'));
        if (wantGtao && typeof T.GTAOPass === 'function') {
            gtaoPass = new T.GTAOPass(d3d.scene, d3d.camera, Math.max(1, w >> 1), Math.max(1, h >> 1));
            if (typeof gtaoPass.updateGtaoMaterial === 'function') {
                gtaoPass.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.8, samples: 8 });
            }
            if ('blendIntensity' in gtaoPass) gtaoPass.blendIntensity = 0.65;
            if (typeof gtaoPass.render === 'function') {
                const origGtaoRender = gtaoPass.render.bind(gtaoPass);
                gtaoPass.render = function wrappedGtaoRender(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
                    const prevStarVis = d3d.starGroup ? d3d.starGroup.visible : false;
                    if (d3d.starGroup) d3d.starGroup.visible = false;
                    try {
                        return origGtaoRender(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
                    } finally {
                        if (d3d.starGroup) d3d.starGroup.visible = prevStarVis;
                    }
                };
            }
            composer.addPass(gtaoPass);
        }

        const halfRes = (typeof T.Vector2 === 'function') ? new T.Vector2(Math.max(1, w >> 1), Math.max(1, h >> 1)) : { x: Math.max(1, w >> 1), y: Math.max(1, h >> 1) };
        const bloomPass = new T.UnrealBloomPass(halfRes, 0.24, 0.42, 0.84);
        if (bloomPass && bloomPass.materialHighPassFilter && typeof bloomPass.materialHighPassFilter.fragmentShader === 'string') {
            const hpSrc = bloomPass.materialHighPassFilter.fragmentShader;
            if (hpSrc.includes('texture2D( tDiffuse, vUv )')) {
                bloomPass.materialHighPassFilter.fragmentShader = hpSrc.replace(
                    'vec4 texel = texture2D( tDiffuse, vUv );',
                    'vec4 texel = texture2D( tDiffuse, vUv );\n\t\t\ttexel = vec4(\n\t\t\t\t(texel.r >= 0.0 && texel.r <= 64.0) ? texel.r : 0.0,\n\t\t\t\t(texel.g >= 0.0 && texel.g <= 64.0) ? texel.g : 0.0,\n\t\t\t\t(texel.b >= 0.0 && texel.b <= 64.0) ? texel.b : 0.0,\n\t\t\t\t(texel.a >= 0.0 && texel.a <= 1.0) ? texel.a : 1.0\n\t\t\t);'
                );
                bloomPass.materialHighPassFilter.needsUpdate = true;
            }
        }
        composer.addPass(bloomPass);

        const outputPass = new T.OutputPass();
        composer.addPass(outputPass);

        d3d._postFx = {
            enabled: true,
            tier: gpuTier,
            hdrTarget: hdrTarget || null,
            composer,
            renderPass,
            gtaoPass,
            bloomPass,
            outputPass
        };
        return d3d._postFx;
    }

    function updatePostFxBiome(d3d, outdoors, isNight) {
        if (!d3d || !d3d._postFx || !d3d._postFx.bloomPass) return;
        const bp = d3d._postFx.bloomPass;
        if (outdoors) {
            bp.threshold = isNight ? 0.86 : 1.65;
            bp.strength = isNight ? 0.24 : 0.06;
        } else {
            bp.threshold = 0.84;
            bp.strength = 0.24;
        }
    }

    function resizePostFx(d3d, w, h, dpr) {
        const pfx = d3d && d3d._postFx;
        if (!pfx || !pfx.enabled || !pfx.composer) return;
        const ww = Math.max(1, Math.round(w || 1));
        const hh = Math.max(1, Math.round(h || 1));
        if (dpr && typeof pfx.composer.setPixelRatio === 'function') pfx.composer.setPixelRatio(dpr);
        if (typeof pfx.composer.setSize === 'function') pfx.composer.setSize(ww, hh);
        if (pfx.bloomPass && pfx.bloomPass.resolution && typeof pfx.bloomPass.resolution.set === 'function') {
            pfx.bloomPass.resolution.set(Math.max(1, ww >> 1), Math.max(1, hh >> 1));
        }
        if (pfx.gtaoPass && typeof pfx.gtaoPass.setSize === 'function') {
            pfx.gtaoPass.setSize(Math.max(1, ww >> 1), Math.max(1, hh >> 1));
        }
    }

    function renderWorldPass(d3d) {
        const pfx = d3d && d3d._postFx;
        if (!pfx || !pfx.enabled || !pfx.composer) return false;
        pfx.composer.render();
        return true;
    }

    function patchWaterShader(mat, timeUniform, isDeep, skyTintUniform) {
        if (!mat || mat._yasdFresnelWaterPatched) return;
        mat._yasdFresnelWaterPatched = true;
        mat.customProgramCacheKey = () => (isDeep ? 'yasd_fresnel_water_deep_v1' : 'yasd_fresnel_water_shallow_v1');
        const outMod = (root && root.Dungeon3DOutdoor) || null;
        if (outMod) {
            mat.userData = mat.userData || {};
            mat.userData.outdoorUniforms = Object.assign(mat.userData.outdoorUniforms || {}, outMod.createUniforms(null));
        }
        const prevCompile = mat.onBeforeCompile;
        mat.onBeforeCompile = (shader, renderer) => {
            if (typeof prevCompile === 'function') prevCompile.call(mat, shader, renderer);
            shader.uniforms.uYasdLiquidTime = timeUniform;
            shader.uniforms.uYasdWaterSkyTint = skyTintUniform || { value: new (getThree() ? getThree().Color : Object)(isDeep ? 0x265e8a : 0x569dc4) };
            if (mat.userData && mat.userData.outdoorUniforms) Object.assign(shader.uniforms, mat.userData.outdoorUniforms);
            shader.vertexShader = [
                'uniform float uYasdLiquidTime;',
                SAFE_NORM_GLSL + 'varying vec3 vYasdWaterWorldPos;',
                'varying vec3 vYasdWaterTanX;',
                'varying vec3 vYasdWaterTanZ;',
                'varying vec2 vYasdWaterUv;',
                'varying vec2 vYasdWaterUv2;'
            ].join('\n') + '\n' + shader.vertexShader.replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
#ifdef USE_INSTANCING
vec4 yasdWwp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
#else
vec4 yasdWwp = modelMatrix * vec4(transformed, 1.0);
#endif
transformed.y += sin(yasdWwp.x * 1.9 + uYasdLiquidTime * 2.15) * 0.011 + cos(yasdWwp.z * 2.35 - uYasdLiquidTime * 1.75) * 0.009;
vYasdWaterWorldPos = yasdWwp.xyz;
vYasdWaterTanX = yasdV2Norm((viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz, vec3(1.0, 0.0, 0.0));
vYasdWaterTanZ = yasdV2Norm((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz, vec3(0.0, 0.0, 1.0));
vYasdWaterUv = yasdWwp.xz * 0.42 + vec2(uYasdLiquidTime * 0.042, uYasdLiquidTime * 0.026);
vYasdWaterUv2 = yasdWwp.xz * 0.58 + vec2(-uYasdLiquidTime * 0.036, uYasdLiquidTime * 0.044);`
            );
            let frag = [
                SAFE_NORM_GLSL + 'uniform float uYasdLiquidTime;',
                'uniform vec3 uYasdWaterSkyTint;',
                'varying vec3 vYasdWaterWorldPos;',
                'varying vec3 vYasdWaterTanX;',
                'varying vec3 vYasdWaterTanZ;',
                'varying vec2 vYasdWaterUv;',
                'varying vec2 vYasdWaterUv2;',
                outMod ? outMod.getArchWallUniformDecls() : ''
            ].join('\n') + '\n' + shader.fragmentShader;
            const compat = getCompat();
            if (frag.includes('#include <uv_pars_fragment>')) {
                const uvRedef = (compat ? compat.getUvRedefines(frag) : '#define vUv yasdUv').replace(/yasdUv/g, 'vYasdWaterUv');
                frag = frag.replace('#include <uv_pars_fragment>', `#include <uv_pars_fragment>\n${uvRedef}`);
            }
            if (frag.includes('#include <normal_fragment_maps>')) {
                frag = frag.replace(
                    '#include <normal_fragment_maps>',
                    `#include <normal_fragment_maps>
{
    vec2 wpN = vYasdWaterWorldPos.xz;
    float tN = uYasdLiquidTime;
    float dHx = 0.12 * cos(wpN.x * 3.1 + wpN.y * 1.4 + tN * 2.1) - 0.09 * sin(wpN.x * 5.2 - wpN.y * 3.1 - tN * 1.8);
    float dHz = 0.11 * sin(wpN.y * 3.4 - wpN.x * 1.7 + tN * 1.9) + 0.09 * cos(wpN.y * 5.4 + wpN.x * 2.4 - tN * 2.2);
    #ifdef USE_NORMALMAP
    vec3 nm2 = texture2D(normalMap, vYasdWaterUv2).xyz * 2.0 - 1.0;
    dHx += nm2.x * 0.22;
    dHz += nm2.y * 0.22;
    #endif
    normal = yasdV2Norm(normal + vYasdWaterTanX * dHx + vYasdWaterTanZ * dHz, vec3(0.0, 0.0, 1.0));
}`
                );
            }
            if (frag.includes('#include <emissivemap_fragment>')) {
                frag = frag.replace(
                    '#include <emissivemap_fragment>',
                    `#include <emissivemap_fragment>
{
    vec2 yasdWp = vYasdWaterWorldPos.xz;
    float tW = uYasdLiquidTime;
    float yasdC1 = sin(yasdWp.x * 2.7 + tW * 1.9 + cos(yasdWp.y * 2.1 - tW * 1.4));
    float yasdC2 = cos(yasdWp.y * 3.1 - tW * 1.6 + sin(yasdWp.x * 1.8 + tW * 1.2));
    float yasdCaustic = smoothstep(0.60, 1.0, (yasdC1 * 0.54 + yasdC2 * 0.46) * 0.5 + 0.5);
    float yasdFoam = smoothstep(0.84, 0.99, yasdC1 * yasdC2 * 0.5 + 0.5) * 0.16;
    vec3 yasdN = yasdV2Norm(normal, vec3(0.0, 0.0, 1.0));
    vec3 yasdV = yasdV2Norm(vViewPosition, vec3(0.0, 0.0, 1.0));
    float fresPow = pow(max(1e-5, 1.0 - clamp(abs(dot(yasdN, yasdV)), 0.0, 1.0)), 4.0);
    float yasdFresnel = 0.04 + 0.96 * fresPow;
    vec3 yasdTint = ${isDeep ? 'vec3(0.05, 0.24, 0.40)' : 'vec3(0.11, 0.44, 0.56)'};
    vec3 skyRefl = mix(yasdTint, uYasdWaterSkyTint * 0.78, 0.62);
    float crestSpec = pow(max(0.0, dot(yasdN, normalize(vec3(0.35, 0.82, 0.45)))), 28.0) * 0.44;
    totalEmissiveRadiance += skyRefl * (yasdFresnel * 0.36) + yasdTint * (yasdCaustic * 0.22) + vec3(0.92, 0.97, 1.0) * (yasdFoam * 0.20 + crestSpec);
    ${outMod ? outMod.getWaterShoreGlsl() : ''}
}`
                );
            }
            shader.fragmentShader = frag;
        };
        mat.needsUpdate = true;
    }

    function patchLavaShader(mat, timeUniform, isCooled) {
        if (!mat || mat._yasdVoronoiLavaPatched) return;
        mat._yasdVoronoiLavaPatched = true;
        mat.customProgramCacheKey = () => (isCooled ? 'yasd_voronoi_lava_cooled_v1' : 'yasd_voronoi_lava_v1');
        const prevCompile = mat.onBeforeCompile;
        mat.onBeforeCompile = (shader, renderer) => {
            if (typeof prevCompile === 'function') prevCompile.call(mat, shader, renderer);
            shader.uniforms.uYasdLiquidTime = timeUniform;
            shader.vertexShader = 'uniform float uYasdLiquidTime;\nvarying vec3 vYasdLavaWorldPos;\n' + shader.vertexShader.replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
#ifdef USE_INSTANCING
vec4 yasdLwp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
#else
vec4 yasdLwp = modelMatrix * vec4(transformed, 1.0);
#endif
transformed.y += sin(yasdLwp.x * 1.3 + uYasdLiquidTime * 0.9) * cos(yasdLwp.z * 1.1 - uYasdLiquidTime * 0.7) * ${isCooled ? '0.006' : '0.018'};
vYasdLavaWorldPos = yasdLwp.xyz;`
            );
            let frag = `uniform float uYasdLiquidTime;
varying vec3 vYasdLavaWorldPos;
vec2 yasdHash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
}
float yasdLavaVoronoi(vec2 x) {
    vec2 n = floor(x);
    vec2 f = fract(x);
    float f1 = 8.0, f2 = 8.0;
    for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = 0.5 + 0.42 * sin(uYasdLiquidTime * 0.45 + 6.2831 * yasdHash22(n + g));
            vec2 r = g + o - f;
            float d = dot(r, r);
            if (d < f1) { f2 = f1; f1 = d; }
            else if (d < f2) { f2 = d; }
        }
    }
    return sqrt(f2) - sqrt(f1);
}
` + shader.fragmentShader;
            if (frag.includes('#include <roughnessmap_fragment>')) {
                frag = frag.replace(
                    '#include <roughnessmap_fragment>',
                    `#include <roughnessmap_fragment>
vec2 yasdLpR = vYasdLavaWorldPos.xz * 1.15 + vec2(uYasdLiquidTime * 0.12, -uYasdLiquidTime * 0.09);
float yasdEdgeR = yasdLavaVoronoi(yasdLpR + 0.22 * vec2(sin(yasdLpR.y * 1.7 + uYasdLiquidTime * 0.4), cos(yasdLpR.x * 1.9 - uYasdLiquidTime * 0.3)));
float yasdCrackR = 1.0 - smoothstep(0.03, 0.28, yasdEdgeR);
diffuseColor.rgb *= mix(${isCooled ? '0.24' : '0.30'}, 1.0, yasdCrackR);
roughnessFactor = mix(0.92, ${isCooled ? '0.45' : '0.24'}, yasdCrackR);`
                );
            }
            frag = frag.replace(
                '#include <emissivemap_fragment>',
                `#include <emissivemap_fragment>
{
    vec2 yasdLp = vYasdLavaWorldPos.xz * 1.15 + vec2(uYasdLiquidTime * 0.12, -uYasdLiquidTime * 0.09);
    float yasdEdge = yasdLavaVoronoi(yasdLp + 0.22 * vec2(sin(yasdLp.y * 1.7 + uYasdLiquidTime * 0.4), cos(yasdLp.x * 1.9 - uYasdLiquidTime * 0.3)));
    float yasdCrack = 1.0 - smoothstep(0.03, 0.26, yasdEdge);
    float yasdHot = 1.0 - smoothstep(0.01, 0.09, yasdEdge);
    float yasdPulse = 0.85 + 0.18 * sin(uYasdLiquidTime * 2.5 + vYasdLavaWorldPos.x * 1.2 + vYasdLavaWorldPos.z * 0.9);
    vec3 magmaRamp = mix(vec3(0.85, 0.16, 0.02), vec3(1.75, 0.95, 0.22), yasdHot);
    totalEmissiveRadiance *= (0.35 + 0.65 * yasdCrack);
    totalEmissiveRadiance += magmaRamp * (yasdCrack * ${isCooled ? '0.42' : '1.05'} * yasdPulse);
}`
            );
            shader.fragmentShader = frag;
        };
        mat.needsUpdate = true;
    }

    function patchOutdoorSurfaceShader(mat, timeUniform, kind) {
        if (!mat || !mat.isMeshStandardMaterial || mat._yasdOutdoorSurfacePatched) return;
        mat._yasdOutdoorSurfacePatched = true;
        mat.customProgramCacheKey = () => `yasd_outdoor_${kind}_v2`;
        const prevCompile = mat.onBeforeCompile;
        mat.onBeforeCompile = (shader, renderer) => {
            if (typeof prevCompile === 'function') prevCompile.call(mat, shader, renderer);
            shader.uniforms.uYasdLiquidTime = timeUniform;
            const useTriplanar = (kind === 'mountain' || kind === 'rubble');
            const useGroundUv = (kind === 'grass' || kind === 'dirt' || kind === 'swamp');
            const needWorldUv = useTriplanar || useGroundUv;
            const gScale = (kind === 'dirt') ? '0.48' : '0.40';
            shader.vertexShader = SAFE_NORM_GLSL + 'uniform float uYasdLiquidTime;\nvarying vec3 vYasdTerrWp;\nvarying vec3 vYasdTerrWn;\nvarying float vYasdTerrH;\nvarying vec2 vYasdWorldUv;\n' + shader.vertexShader.replace(
                '#include <begin_vertex>',
                `#include <begin_vertex>
vYasdTerrH = position.y;
#ifdef USE_INSTANCING
vec4 yasdTwp = instanceMatrix * vec4(transformed, 1.0);
mat3 yIMat = mat3(instanceMatrix);
vec3 yasdTwn = mat3(cross(yIMat[1], yIMat[2]), cross(yIMat[2], yIMat[0]), cross(yIMat[0], yIMat[1])) * normal;
#else
vec4 yasdTwp = vec4(transformed, 1.0);
vec3 yasdTwn = normal;
#endif
yasdTwp = modelMatrix * yasdTwp;
vYasdTerrWp = yasdTwp.xyz;
vYasdTerrWn = yasdV2Norm(mat3(modelMatrix) * yasdTwn, vec3(0.0, 1.0, 0.0));
vYasdWorldUv = yasdTwp.xz * ${gScale};`
            );
            let frag = [
                SAFE_NORM_GLSL + 'uniform float uYasdLiquidTime;',
                'varying vec3 vYasdTerrWp;',
                'varying vec3 vYasdTerrWn;',
                'varying float vYasdTerrH;',
                'varying vec2 vYasdWorldUv;',
                'float yasdTNoise(vec2 p) {',
                '    return sin(p.x * 0.47 + cos(p.y * 0.39)) * 0.5 + cos(p.y * 0.61 - sin(p.x * 0.53)) * 0.5;',
                '}'
            ].join('\n') + '\n' + shader.fragmentShader;
            const compat = getCompat();
            if (useGroundUv && frag.includes('#include <uv_pars_fragment>')) {
                const uvRedef = (compat ? compat.getUvRedefines(frag) : '#define vUv yasdUv').replace(/yasdUv/g, 'vYasdWorldUv');
                frag = frag.replace('#include <uv_pars_fragment>', `#include <uv_pars_fragment>\n${uvRedef}`);
            } else if (useTriplanar && frag.includes('#include <uv_pars_fragment>') && frag.includes('#include <logdepthbuf_fragment>')) {
                const uvRedef = compat ? compat.getUvRedefines(frag) : '#define vUv yasdUv';
                frag = frag.replace('#include <uv_pars_fragment>', `#include <uv_pars_fragment>\nvec2 yasdUv;\n${uvRedef}`);
                const uvExpr = `vec3 tN = yasdV2Norm(vYasdTerrWn, vec3(0.0, 1.0, 0.0));
if (abs(tN.y) > 0.72) yasdUv = vYasdTerrWp.xz * 0.42;
else {
    vec2 hN = yasdV2Norm(vec3(tN.x, 0.0, tN.z), vec3(0.0, 0.0, 1.0)).xz;
    vec2 tXZ = vec2(-hN.y, hN.x);
    yasdUv = vec2(dot(vYasdTerrWp.xz, tXZ), vYasdTerrWp.y) * 0.42;
}`;
                frag = frag.replace('#include <logdepthbuf_fragment>', `#include <logdepthbuf_fragment>\n${uvExpr}`);
            }
            if (frag.includes('#include <color_fragment>')) {
                let colPatch = '';
                if (kind === 'grass') {
                    colPatch = `float nA = yasdTNoise(vYasdTerrWp.xz * 0.52);
float nB = yasdTNoise(vYasdTerrWp.xz * 1.95 + vec2(3.1, 7.4));
float breeze = yasdTNoise(vYasdTerrWp.xz * 0.18 + vec2(uYasdLiquidTime * 0.25, 0.0)) * 0.04;
diffuseColor.rgb *= mix(vec3(0.84, 0.90, 0.82), vec3(1.14, 1.12, 0.96), clamp(0.5 + 0.34 * nA + 0.16 * nB + breeze, 0.0, 1.0));`;
                } else if (kind === 'dirt') {
                    colPatch = `float nD = yasdTNoise(vYasdTerrWp.xz * 0.85);
float nP = yasdTNoise(vYasdTerrWp.xz * 2.9 + vec2(1.7, 5.2));
diffuseColor.rgb *= mix(vec3(0.84, 0.80, 0.76), vec3(1.14, 1.10, 1.04), clamp(0.5 + 0.36 * nD + 0.14 * nP, 0.0, 1.0));`;
                } else if (kind === 'swamp') {
                    colPatch = `float nS = yasdTNoise(vYasdTerrWp.xz * 0.95);
float puddle = smoothstep(0.15, 0.55, nS);
diffuseColor.rgb = mix(diffuseColor.rgb * 1.08, diffuseColor.rgb * vec3(0.58, 0.66, 0.60), puddle);`;
                } else if (kind === 'mountain') {
                    colPatch = `float strata = sin(vYasdTerrWp.y * 4.4 + yasdTNoise(vYasdTerrWp.xz * 0.65) * 1.8) * 0.5 + 0.5;
diffuseColor.rgb *= mix(0.74, 1.12, strata * 0.65 + 0.35);
float snowBand = smoothstep(3.85, 5.10, vYasdTerrH + yasdTNoise(vYasdTerrWp.xz * 0.9) * 0.45);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.92, 0.97), snowBand * 0.44);`;
                } else if (kind === 'rubble') {
                    colPatch = `float strata = sin(vYasdTerrWp.y * 5.2 + yasdTNoise(vYasdTerrWp.xz * 0.9) * 1.4) * 0.5 + 0.5;
diffuseColor.rgb *= mix(0.76, 1.10, strata * 0.60 + 0.40);`;
                } else if (kind === 'leaves') {
                    colPatch = `float leafCrevice = yasdTNoise(vYasdTerrWp.xz * 4.6 - vec2(vYasdTerrH * 3.1, 1.7));
float canopyPatch = clamp(0.5 + 0.34 * yasdTNoise(vYasdTerrWp.xz * 1.25) + 0.24 * leafCrevice, 0.0, 1.0);
float crownTop = smoothstep(0.95, 2.85, vYasdTerrH);
diffuseColor.rgb *= mix(vec3(0.56, 0.64, 0.52), vec3(1.24, 1.22, 1.02), canopyPatch * (0.48 + 0.52 * crownTop));`;
                }
                if (colPatch) {
                    frag = frag.replace('#include <color_fragment>', `#include <color_fragment>\n${colPatch}`);
                }
            }
            if (frag.includes('#include <roughnessmap_fragment>')) {
                const armChunk = needWorldUv ? `\n#ifdef USE_ROUGHNESSMAP\ndiffuseColor.rgb *= mix(1.0, clamp(texelRoughness.r, 0.14, 1.0), 0.60);\n#endif` : '';
                const swampRough = (kind === 'swamp') ? `\nroughnessFactor = mix(0.86, 0.14, smoothstep(0.15, 0.55, yasdTNoise(vYasdTerrWp.xz * 0.95)));` : '';
                if (armChunk || swampRough) {
                    frag = frag.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>${armChunk}${swampRough}`);
                }
            }
            if (kind === 'swamp' && frag.includes('#include <normal_fragment_maps>')) {
                frag = frag.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nvec3 yTdndu = dFdx(normal); vec3 yTdndv = dFdy(normal);\nroughnessFactor = clamp(sqrt(roughnessFactor * roughnessFactor + min(0.28, dot(yTdndu, yTdndu) + dot(yTdndv, yTdndv))), 0.08, 1.0);`);
            }
            if (kind === 'leaves' && frag.includes('#include <emissivemap_fragment>')) {
                frag = frag.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
    float sssRim = pow(max(1e-5, 1.0 - clamp(abs(dot(yasdV2Norm(normal, vec3(0.0, 0.0, 1.0)), yasdV2Norm(vViewPosition, vec3(0.0, 0.0, 1.0)))), 0.0, 1.0)), 2.2);
    float crownHi = smoothstep(1.25, 2.75, vYasdTerrH);
    float litScale = 1.0;
    #ifdef USE_COLOR
    litScale = smoothstep(0.12, 0.55, max(vColor.r, max(vColor.g, vColor.b)));
    #endif
    totalEmissiveRadiance += diffuseColor.rgb * (sssRim * 0.14 + crownHi * 0.06) * litScale;
}`);
            }
            shader.fragmentShader = frag;
        };
        mat.needsUpdate = true;
    }

    function patchTownArchShader(mat, kind) {
        if (!mat || !mat.isMeshStandardMaterial || mat._yasdTownArchPatched) return;
        mat._yasdTownArchPatched = true;
        mat.customProgramCacheKey = () => `yasd_town_arch_${kind}_v2`;
        const prevCompile = mat.onBeforeCompile;
        mat.onBeforeCompile = (shader, renderer) => {
            if (typeof prevCompile === 'function') prevCompile.call(mat, shader, renderer);
            const vHdr = SAFE_NORM_GLSL + 'varying vec3 vYasdArchWp;\nvarying vec3 vYasdArchWn;\nvarying vec2 vYasdArchUv;\n';
            const uvV = (kind === 'roof') ? `vec2 hN = vYasdArchWn.xz;
float hL = length(hN);
if (hL > 0.15) {
    vec2 hDir = hN / hL;
    vec3 ridgeDir = vec3(-hDir.y, 0.0, hDir.x);
    vec3 slopeDir = vec3(-hDir.x * vYasdArchWn.y, hL, -hDir.y * vYasdArchWn.y);
    vYasdArchUv = vec2(dot(vYasdArchWp, ridgeDir) * 0.42, dot(vYasdArchWp, slopeDir) * 0.52);
} else {
    vYasdArchUv = vYasdArchWp.xz * 0.45;
}` : `float aSc = ${kind === 'stone' ? '0.76' : '0.78'};
if (abs(vYasdArchWn.y) > 0.78) vYasdArchUv = vYasdArchWp.xz * aSc;
else if (abs(vYasdArchWn.x) > abs(vYasdArchWn.z)) vYasdArchUv = vec2(vYasdArchWp.z, vYasdArchWp.y) * aSc;
else vYasdArchUv = vec2(vYasdArchWp.x, vYasdArchWp.y) * aSc;`;
            const vBody = `vec4 yasdArchPos = vec4(transformed, 1.0);
vec3 yasdArchNorm = objectNormal;
#ifdef USE_BATCHING
yasdArchPos = batchingMatrix * yasdArchPos;
mat3 yBMat = mat3(batchingMatrix);
yasdArchNorm = mat3(cross(yBMat[1], yBMat[2]), cross(yBMat[2], yBMat[0]), cross(yBMat[0], yBMat[1])) * yasdArchNorm;
#endif
#ifdef USE_INSTANCING
yasdArchPos = instanceMatrix * yasdArchPos;
mat3 yIMat = mat3(instanceMatrix);
yasdArchNorm = mat3(cross(yIMat[1], yIMat[2]), cross(yIMat[2], yIMat[0]), cross(yIMat[0], yIMat[1])) * yasdArchNorm;
#endif
yasdArchPos = modelMatrix * yasdArchPos;
vYasdArchWp = yasdArchPos.xyz;
vYasdArchWn = yasdV2Norm(mat3(modelMatrix) * yasdArchNorm, vec3(0.0, 1.0, 0.0));
${uvV}`;
            if (shader.vertexShader.includes('#include <project_vertex>')) {
                shader.vertexShader = vHdr + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n${vBody}`);
            } else if (shader.vertexShader.includes('#include <begin_vertex>')) {
                shader.vertexShader = vHdr + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvec3 objectNormal = normal;\n${vBody}`);
            }
            let frag = [
                'varying vec3 vYasdArchWp;',
                'varying vec3 vYasdArchWn;',
                'varying vec2 vYasdArchUv;',
                'float yasdArchNoise(vec2 p) {',
                '    return sin(p.x * 0.53 + cos(p.y * 0.41)) * 0.5 + cos(p.y * 0.59 - sin(p.x * 0.49)) * 0.5;',
                '}'
            ].join('\n') + '\n' + shader.fragmentShader;
            const compat = getCompat();
            if (frag.includes('#include <uv_pars_fragment>')) {
                const uvRedef = (compat ? compat.getUvRedefines(frag) : '#define vUv yasdUv').replace(/yasdUv/g, 'vYasdArchUv');
                frag = frag.replace('#include <uv_pars_fragment>', `#include <uv_pars_fragment>\n${uvRedef}`);
            }
            if (frag.includes('#include <roughnessmap_fragment>')) {
                let extra = `\n#ifdef USE_ROUGHNESSMAP\nfloat yArchAo = clamp(texelRoughness.r, 0.12, 1.0);\ndiffuseColor.rgb *= mix(1.0, yArchAo, ${kind === 'stone' ? '0.68' : '0.62'});\n#endif`;
                if (kind === 'gable') {
                    extra += `\nfloat yTone = yasdArchNoise(vYasdArchWp.xz * 0.35 + vYasdArchWp.y * 0.42);\nfloat yMicro = sin(vYasdArchWp.x * 24.0 + vYasdArchWp.y * 19.0) * cos(vYasdArchWp.z * 21.0 - vYasdArchWp.y * 17.0);\nfloat yPlasterBand = smoothstep(0.4, 3.2, vYasdArchWp.y);\nfloat yEaveAo = smoothstep(2.35, 3.05, vYasdArchWp.y) * (1.0 - abs(vYasdArchWn.y));\nfloat yIsTrim = 0.0;\n#if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)\nyIsTrim = step(vColor.r, 0.34) * step(vColor.b, 0.22);\n#endif\ndiffuseColor.rgb *= mix((0.88 + 0.14 * yPlasterBand) * (1.0 + yTone * 0.08 + yMicro * 0.03), 0.94 + 0.14 * (0.5 + 0.5 * sin(vYasdArchWp.x * 38.0 + vYasdArchWp.z * 38.0)), yIsTrim);\ndiffuseColor.rgb *= mix(1.0, 0.78, yEaveAo * 0.55);\nroughnessFactor = mix(roughnessFactor, 0.88, yIsTrim);`;
                } else if (kind === 'stone') {
                    extra += `\nfloat yDamp = (1.0 - smoothstep(0.05, 0.42, vYasdArchWp.y)) * clamp(0.5 + 0.5 * yasdArchNoise(vYasdArchWp.xz * 0.75), 0.25, 1.0);\nfloat yAshlar = yasdArchNoise(vYasdArchWp.xz * 1.4 + vYasdArchWp.y * 1.8) * 0.08;\ndiffuseColor.rgb = mix(diffuseColor.rgb * (1.0 + yAshlar), diffuseColor.rgb * vec3(0.64, 0.75, 0.62), yDamp * 0.46);`;
                } else if (kind === 'roof') {
                    extra += `\nfloat ySlate = yasdArchNoise(vYasdArchWp.xz * 0.58 + vYasdArchWp.y * 0.7);\nfloat yEaveMoss = (1.0 - smoothstep(2.9, 3.8, vYasdArchWp.y)) * max(0.0, yasdArchNoise(vYasdArchWp.xz * 1.1));\ndiffuseColor.rgb *= mix(0.84, 1.12, 0.5 + 0.5 * ySlate);\ndiffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.76, 0.88, 0.72), yEaveMoss * 0.26);`;
                }
                frag = frag.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>${extra}`);
            }
            shader.fragmentShader = frag;
        };
        mat.needsUpdate = true;
    }

    function upgradeLiquidShaders(d3d) {
        if (!d3d) return false;
        const budget = d3d.renderBudget || {};
        if (String(budget.gpuTier || '').toLowerCase() === 'mobile-saver') return false;
        const T = getThree();
        if (!d3d._liquidTimeUniform) d3d._liquidTimeUniform = { value: 0 };
        if (!d3d._waterSkyTintUniform) {
            const Ctor = (T && T.Color) ? T.Color : function (hex) { this.hex = hex; this.setHex = (h) => { this.hex = h; return this; }; };
            d3d._waterSkyTintUniform = { value: new Ctor(0x6fa8d6) };
        }
        patchWaterShader(d3d.waterMaterial, d3d._liquidTimeUniform, false, d3d._waterSkyTintUniform);
        patchWaterShader(d3d.deepWaterMaterial, d3d._liquidTimeUniform, true, d3d._waterSkyTintUniform);
        if (d3d.fountainWaterMaterial) patchWaterShader(d3d.fountainWaterMaterial, d3d._liquidTimeUniform, false, d3d._waterSkyTintUniform);
        patchLavaShader(d3d.lavaMaterial, d3d._liquidTimeUniform, false);
        if (d3d.lavaCooledMaterial) patchLavaShader(d3d.lavaCooledMaterial, d3d._liquidTimeUniform, true);
        patchOutdoorSurfaceShader(d3d.grassMaterial, d3d._liquidTimeUniform, 'grass');
        patchOutdoorSurfaceShader(d3d.dirtMaterial, d3d._liquidTimeUniform, 'dirt');
        patchOutdoorSurfaceShader(d3d.swampMaterial, d3d._liquidTimeUniform, 'swamp');
        patchOutdoorSurfaceShader(d3d.mountainMaterial, d3d._liquidTimeUniform, 'mountain');
        patchOutdoorSurfaceShader(d3d.rubbleMaterial, d3d._liquidTimeUniform, 'rubble');
        patchOutdoorSurfaceShader(d3d.treeLeavesMat, d3d._liquidTimeUniform, 'leaves');
        d3d._liquidShadersUpgraded = Boolean(d3d.waterMaterial || d3d.lavaMaterial);
        return d3d._liquidShadersUpgraded;
    }

    function tickLiquidShaders(d3d, timeSec) {
        if (d3d && d3d._liquidTimeUniform) {
            d3d._liquidTimeUniform.value = Number(timeSec) || 0;
        }
        if (d3d && d3d._waterSkyTintUniform && d3d._waterSkyTintUniform.value && typeof d3d._waterSkyTintUniform.value.setHex === 'function') {
            if (d3d.lastDepth === 0) {
                const skies = root && root.Dungeon3DAtmosphere && root.Dungeon3DAtmosphere.REALM_TOWN_SKIES;
                const r = String(d3d.realm || 'angband').toLowerCase();
                const sk = skies && skies[r];
                d3d._waterSkyTintUniform.value.setHex(sk ? sk.horizon : 0x8bb8e0);
            } else {
                d3d._waterSkyTintUniform.value.setHex(0x285678);
            }
        }
    }

    function probeWebGPUCapability(d3d) {
        const flags = (root && root.YASD_FLAGS) || {};
        const experimentalEnabled = Boolean(flags.WEBGPU_EXPERIMENTAL);
        const nav = (typeof navigator !== 'undefined') ? navigator : null;
        const hasGpuApi = Boolean(nav && nav.gpu && typeof nav.gpu.requestAdapter === 'function');
        const status = {
            enabled: experimentalEnabled,
            supported: hasGpuApi,
            active: false,
            backend: 'webgl2'
        };
        if (d3d) d3d._webgpuStatus = status;
        if (experimentalEnabled && hasGpuApi) {
            Promise.resolve(nav.gpu.requestAdapter()).then((adapter) => {
                if (adapter) {
                    status.adapterFound = true;
                    status.maxTexture2D = adapter.limits ? adapter.limits.maxTextureDimension2D : 0;
                    status.backend = 'webgl2-fallback';
                }
            }).catch(() => {});
        }
        return status;
    }

    async function resolveGlbUrlAsync(d3d, url) {
        const rawUrl = String(url || '');
        if (!rawUrl) return rawUrl;
        const wrap = (u) => (root && typeof root.__assetUrl === 'function') ? root.__assetUrl(u) : u;
        const compat = getCompat();
        if (!d3d || !compat || typeof compat.isV2 !== 'function' || !compat.isV2(getThree())) {
            return wrap(rawUrl);
        }
        try {
            if (!d3d._ktx2GlbManifest && d3d._ktx2GlbManifestReady) {
                await d3d._ktx2GlbManifestReady;
            }
            const ktxLoader = d3d._ktx2Loader || ensureKtx2Loader(d3d);
            const manifest = d3d._ktx2GlbManifest || (root && root.__ktx2GlbManifest) || null;
            if (ktxLoader && manifest && typeof manifest === 'object') {
                const cleanPath = rawUrl.split(/[?#]/)[0];
                const sidecar = manifest[cleanPath];
                if (sidecar && typeof sidecar === 'string') {
                    return wrap(sidecar);
                }
            }
        } catch (_) {}
        return wrap(rawUrl);
    }

    /**
     * Await asset promises with a per-task timeout so one stalled KTX2/GLB never hangs loading.
     * Clears every timeout in .finally() and attaches onLateResolve if a timed-out task settles later.
     */
    function awaitTasksWithTimeout(tasks, opts) {
        const list = Array.isArray(tasks) ? tasks : [];
        if (list.length === 0) return Promise.resolve([]);
        const o = opts || {};
        const timeoutMs = (typeof o.timeoutMs === 'number' && o.timeoutMs > 0) ? o.timeoutMs : 8000;
        const onProgress = typeof o.onProgress === 'function' ? o.onProgress : null;
        const total = list.length;
        let done = 0;
        const wrapped = list.map((entry, idx) => {
            const isRaw = entry && typeof entry.then === 'function';
            const rawPromise = isRaw ? entry : (entry && entry.promise);
            const name = (!isRaw && entry && entry.name) ? String(entry.name) : `task-${idx}`;
            const onLateResolve = (!isRaw && entry && typeof entry.onLateResolve === 'function') ? entry.onLateResolve : null;
            if (!rawPromise || typeof rawPromise.then !== 'function') {
                done++;
                if (onProgress) onProgress(done, total, name, false);
                return Promise.resolve(entry);
            }
            let timedOut = false;
            let finished = false;
            let timer = null;
            const guardedTask = Promise.resolve(rawPromise).then((res) => {
                if (timedOut && onLateResolve) {
                    try { onLateResolve(res); } catch (err) { console.warn(`[V2Pipeline] Late resolve error (${name}):`, err); }
                }
                finished = true;
                return res;
            }, (err) => {
                finished = true;
                console.warn(`[V2Pipeline] Task rejected (${name}):`, err);
                return null;
            });
            const timeoutPromise = new Promise((resolve) => {
                timer = setTimeout(() => {
                    if (!finished) {
                        timedOut = true;
                        console.warn(`[V2Pipeline] Asset task timed out after ${timeoutMs}ms: ${name}`);
                    }
                    resolve(null);
                }, timeoutMs);
            });
            return Promise.race([guardedTask, timeoutPromise]).finally(() => {
                if (timer !== null) {
                    clearTimeout(timer);
                    timer = null;
                }
                done++;
                if (onProgress) onProgress(done, total, name, timedOut);
            });
        });
        return Promise.all(wrapped);
    }

    function dispose(d3d) {
        if (!d3d) return;
        disposePostFx(d3d);
        if (d3d._biomePmremCache && typeof d3d._biomePmremCache.values === 'function') {
            for (const rt of d3d._biomePmremCache.values()) {
                if (rt && typeof rt.dispose === 'function') {
                    try { rt.dispose(); } catch (_) {}
                }
            }
            d3d._biomePmremCache.clear();
        }
        if (d3d.scene && d3d.scene.environment) {
            d3d.scene.environment = null;
        }
        if (d3d._ktx2Loader && typeof d3d._ktx2Loader.dispose === 'function') {
            try { d3d._ktx2Loader.dispose(); } catch (_) {}
        }
        d3d._ktx2Loader = null;
        d3d._activePmremKey = null;
        d3d._liquidShadersUpgraded = false;
    }

    return {
        POLYHAVEN_KTX2_RE,
        PMREM_LRU_CAP,
        BIOME_PMREM_PRESETS,
        toKtx2Url,
        resolveGlbUrlAsync,
        ensureKtx2Loader,
        loadTexture,
        resolveBiomePmremKey,
        syncBiomePmrem,
        preservePhysicalMaterial,
        initPostFx,
        updatePostFxBiome,
        resizePostFx,
        renderWorldPass,
        patchWaterShader,
        patchLavaShader,
        patchTownArchShader,
        upgradeLiquidShaders,
        tickLiquidShaders,
        probeWebGPUCapability,
        awaitTasksWithTimeout,
        dispose
    };
});
