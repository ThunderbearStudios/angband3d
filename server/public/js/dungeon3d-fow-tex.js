/**
 * dungeon3d-fow-tex.js — Wave 6A 198x66 R8 GPU FoW DataTexture
 * Replaces per-frame CPU instanceColor writes on terrain/wall/ceiling/vein meshes
 * with a single 13 KB GPU DataTexture sampled in applyWorldPbrShader.
 * Falls back cleanly to CPU bindVisColor when ?flag_GPU_FOW_TEXTURE=0 or r128.
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.Dungeon3DFowTex = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
    'use strict';

    const FOW_TEX_W = 198;
    const FOW_TEX_H = 66;

    function isEnabled() {
        const flags = root && root.YASD_FLAGS;
        if (flags && flags.GPU_FOW_TEXTURE === false) return false;
        const T = (root && root.THREE) || (typeof THREE !== 'undefined' ? THREE : null);
        return Boolean(T && typeof T.DataTexture === 'function' && T.RedFormat !== undefined);
    }

    function ensureTexture(d3d, reqW = FOW_TEX_W, reqH = FOW_TEX_H) {
        if (!d3d || !isEnabled()) return null;
        const needW = Math.max(FOW_TEX_W, Number(reqW) || 0);
        const needH = Math.max(FOW_TEX_H, Number(reqH) || 0);
        if (d3d._fowGpuTex && (d3d._fowGpuW || FOW_TEX_W) >= needW && (d3d._fowGpuH || FOW_TEX_H) >= needH) {
            return d3d._fowGpuTex;
        }
        const T = (root && root.THREE) || (typeof THREE !== 'undefined' ? THREE : null);
        if (!T) return null;

        if (d3d._fowGpuTex && typeof d3d._fowGpuTex.dispose === 'function') {
            try { d3d._fowGpuTex.dispose(); } catch (_) {}
        }
        const texW = Math.max(d3d._fowGpuW || FOW_TEX_W, needW);
        const texH = Math.max(d3d._fowGpuH || FOW_TEX_H, needH);
        const data = new Uint8Array(texW * texH);
        data.fill(0);
        const tex = new T.DataTexture(data, texW, texH, T.RedFormat, T.UnsignedByteType);
        tex.minFilter = T.LinearFilter !== undefined ? T.LinearFilter : (T.NearestFilter !== undefined ? T.NearestFilter : 1006);
        tex.magFilter = T.LinearFilter !== undefined ? T.LinearFilter : (T.NearestFilter !== undefined ? T.NearestFilter : 1006);
        tex.wrapS = T.ClampToEdgeWrapping;
        tex.wrapT = T.ClampToEdgeWrapping;
        tex.generateMipmaps = false;
        tex.flipY = false;
        tex.needsUpdate = true;

        d3d._fowGpuData = data;
        d3d._fowGpuTex = tex;
        d3d._fowGpuW = texW;
        d3d._fowGpuH = texH;
        d3d._fowGpuDirty = true;
        return tex;
    }

    function syncFromSmooth(d3d, smoothVis, w, h, active = true) {
        if (!d3d || !isEnabled()) return false;
        const tex = ensureTexture(d3d, w, h);
        const data = d3d._fowGpuData;
        if (!tex || !data) return false;

        d3d._fowGpuActive = Boolean(active);
        if (!active || !smoothVis || w <= 0 || h <= 0) {
            if (Array.isArray(d3d._ws81PbrMaterials)) {
                for (let i = 0; i < d3d._ws81PbrMaterials.length; i++) syncMaterialUniforms(d3d._ws81PbrMaterials[i], d3d);
            }
            return true;
        }

        const texW = d3d._fowGpuW || FOW_TEX_W;
        const texH = d3d._fowGpuH || FOW_TEX_H;
        const copyW = Math.min(w, texW);
        const copyH = Math.min(h, texH);
        let changed = Boolean(d3d._fowGpuDirty);
        if (d3d._fowLastW !== w || d3d._fowLastH !== h) {
            data.fill(0);
            d3d._fowLastW = w;
            d3d._fowLastH = h;
            changed = true;
        }
        const isBlind = Boolean(
            d3d._isBlind ||
            (typeof d3d.isPlayerBlind === 'function' && d3d.isPlayerBlind(d3d.lastFrame && d3d.lastFrame.player)) ||
            (d3d.lastFrame && d3d.lastFrame.player && (d3d.lastFrame.player.blind || Number(d3d.lastFrame.player.blind) > 0 || d3d.lastFrame.player.is_blind)) ||
            (d3d._blindFactor || 0) > 0.01
        );
        for (let y = 0; y < copyH; y++) {
            const srcBase = y * w;
            const dstBase = y * texW;
            for (let x = 0; x < copyW; x++) {
                const v = smoothVis[srcBase + x];
                const rawB = v <= 0 ? 0 : (v >= 1 ? 255 : Math.round(v * 255));
                const b = isBlind ? (rawB >= 8 ? rawB : 0) : (rawB >= 20 ? Math.max(88, rawB) : 0);
                if (data[dstBase + x] !== b) {
                    data[dstBase + x] = b;
                    changed = true;
                }
            }
        }
        if (changed) {
            tex.needsUpdate = true;
            d3d._fowGpuDirty = false;
        }
        if (Array.isArray(d3d._ws81PbrMaterials)) {
            for (let i = 0; i < d3d._ws81PbrMaterials.length; i++) syncMaterialUniforms(d3d._ws81PbrMaterials[i], d3d);
        }
        return true;
    }

    function createUniforms(d3d) {
        const T = (root && root.THREE) || (typeof THREE !== 'undefined' ? THREE : null);
        const tex = ensureTexture(d3d);
        const curW = (d3d && d3d._fowGpuW) || FOW_TEX_W;
        const curH = (d3d && d3d._fowGpuH) || FOW_TEX_H;
        return {
            uFowTex: { value: tex },
            uFowTexSize: { value: T && T.Vector2 ? new T.Vector2(curW, curH) : { x: curW, y: curH } },
            uFowCellSize: { value: (d3d && d3d.cellSize) ? d3d.cellSize : 2.0 },
            uFowEnabled: { value: (d3d && d3d._fowGpuTex && d3d._fowGpuActive) ? 1.0 : 0.0 }
        };
    }

    function syncMaterialUniforms(mat, d3d) {
        const u = mat && mat.userData && mat.userData.ws81Uniforms;
        if (!u || !u.uFowEnabled) return;
        const tex = ensureTexture(d3d);
        if (u.uFowTex) u.uFowTex.value = tex;
        if (u.uFowTexSize && u.uFowTexSize.value) {
            const curW = (d3d && d3d._fowGpuW) || FOW_TEX_W;
            const curH = (d3d && d3d._fowGpuH) || FOW_TEX_H;
            if (typeof u.uFowTexSize.value.set === 'function') u.uFowTexSize.value.set(curW, curH);
            else { u.uFowTexSize.value.x = curW; u.uFowTexSize.value.y = curH; }
        }
        if (u.uFowCellSize) u.uFowCellSize.value = (d3d && d3d.cellSize) ? d3d.cellSize : 2.0;
        u.uFowEnabled.value = (tex && d3d && d3d._fowGpuActive && isEnabled()) ? 1.0 : 0.0;
    }

    function getFragHeaderGlsl() {
        return [
            '#define YASD_HAS_FOW_RAW 1',
            'uniform sampler2D uFowTex;',
            'uniform vec2 uFowTexSize;',
            'uniform float uFowCellSize;',
            'uniform float uFowEnabled;',
            'float yasdSampleFowAt(vec2 xz) {',
            '    vec2 fUv = (xz / max(0.1, uFowCellSize) + 0.5) / uFowTexSize;',
            '    if (fUv.x < 0.0 || fUv.x > 1.0 || fUv.y < 0.0 || fUv.y > 1.0) return 0.0;',
            '    return texture2D(uFowTex, fUv).r;',
            '}',
            'float yasdSampleFowVis() {',
            '    vec2 sampleXZ = vWorldPos.xz;',
            '    float fowRes = yasdSampleFowAt(sampleXZ);',
            '    #ifdef YASD_IS_WALL',
            '        if (abs(vWorldNormal.y) < 0.8) {',
            '            vec2 hN = normalize(vWorldNormal).xz;',
            '            float visIn = yasdSampleFowAt(sampleXZ - hN * (uFowCellSize * 0.24));',
            '            float visOut = yasdSampleFowAt(sampleXZ + hN * (uFowCellSize * 0.42));',
            '            fowRes = max(visIn, visOut * 0.82);',
            '        }',
            '    #endif',
            '    return fowRes;',
            '}'
        ].join('\n');
    }

    function getColorApplyGlsl() {
        return [
            'float yasdFowRaw = 1.0;',
            'vec3 yasdFowTint = vec3(1.0);',
            'if (uFowEnabled > 0.5) {',
            '    float fVis = yasdSampleFowVis();',
            '    yasdFowRaw = fVis;',
            '    float fCool = 1.0 - clamp((fVis - 0.38) / 0.62, 0.0, 1.0);',
            '    yasdFowTint = vec3(fVis * (1.0 - fCool * 0.10), fVis * (1.0 - fCool * 0.04), fVis * (1.0 + fCool * 0.12));',
            '    diffuseColor.rgb *= yasdFowTint;',
            '}'
        ].join('\n');
    }

    return {
        FOW_TEX_W,
        FOW_TEX_H,
        isEnabled,
        ensureTexture,
        syncFromSmooth,
        createUniforms,
        syncMaterialUniforms,
        getFragHeaderGlsl,
        getColorApplyGlsl
    };
});
