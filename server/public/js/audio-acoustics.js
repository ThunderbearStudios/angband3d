/**
 * audio-acoustics.js — Wave 6D Room-Size Dynamic Reverb & Proximity Ambient Emitters
 * Synthesizes 3 static impulse responses (corridor / hall / cavern) on AudioContext init
 * and crossfades wet sends + localized water/lava/forge/torch loops based on map geometry.
 * Pure UMD sibling module gated by YASD_FLAGS.AUDIO_ACOUSTICS_V1.
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.AudioAcoustics = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
    'use strict';

    const IR_PROFILES = Object.freeze({
        corridor: { duration: 0.36, decay: 4.8, wet: 0.14 },
        hall:     { duration: 0.92, decay: 3.1, wet: 0.24 },
        cavern:   { duration: 1.75, decay: 2.2, wet: 0.34 }
    });

    const RYOD_BIOME_PROFILE = Object.freeze({
        obsidian:        { filterHz: 185, wetBias: 0.04 },
        bioluminescent:  { filterHz: 235, wetBias: 0.09 },
        catacombs:       { filterHz: 155, wetBias: 0.08 },
        shadow_keep:     { filterHz: 175, wetBias: 0.05 },
        chaos_rift:      { filterHz: 260, wetBias: 0.07 },
        frozen_wastes:   { filterHz: 215, wetBias: 0.10 },
        gilded_treasury: { filterHz: 200, wetBias: 0.06 }
    });

    function isEnabled() {
        const flags = root && root.YASD_FLAGS;
        return !flags || flags.AUDIO_ACOUSTICS_V1 !== false;
    }

    function ensureBuffers(sound) {
        if (!sound || !sound.ctx || !sound.reverbConvolver) return null;
        if (sound._acousticIrs) return sound._acousticIrs;
        const irs = {};
        if (typeof sound.createDungeonReverbImpulse === 'function') {
            irs.corridor = sound.createDungeonReverbImpulse(IR_PROFILES.corridor.duration, IR_PROFILES.corridor.decay);
            irs.hall = sound.createDungeonReverbImpulse(IR_PROFILES.hall.duration, IR_PROFILES.hall.decay);
            irs.cavern = sound.createDungeonReverbImpulse(IR_PROFILES.cavern.duration, IR_PROFILES.cavern.decay);
        }
        sound._acousticIrs = irs;
        sound._activeAcousticRoom = 'hall';
        return irs;
    }

    function classifyRoomRadius(map, px, py) {
        if (!map || !Array.isArray(map.rows)) return 'hall';
        const h = map.height || map.rows.length;
        const w = map.width || 66;
        let openTiles = 0;
        const y0 = Math.max(0, (py | 0) - 3);
        const y1 = Math.min(h - 1, (py | 0) + 3);
        const x0 = Math.max(0, (px | 0) - 3);
        const x1 = Math.min(w - 1, (px | 0) + 3);
        for (let y = y0; y <= y1; y++) {
            const r = map.rows[y];
            const g = (r && typeof r.g === 'string') ? r.g : '';
            for (let x = x0; x <= x1; x++) {
                const ch = g[x] || ' ';
                if (ch !== '#' && ch !== '%' && ch !== ' ') openTiles++;
            }
        }
        if (openTiles <= 16) return 'corridor';
        if (openTiles >= 34) return 'cavern';
        return 'hall';
    }

    function scanNearestHazards(map, px, py) {
        if (!map || !Array.isArray(map.rows)) return { waterDist: 99, lavaDist: 99, forgeDist: 99 };
        const h = map.height || map.rows.length;
        const w = map.width || 66;
        let waterDist = 99, lavaDist = 99, forgeDist = 99;
        const y0 = Math.max(0, (py | 0) - 8);
        const y1 = Math.min(h - 1, (py | 0) + 8);
        const x0 = Math.max(0, (px | 0) - 8);
        const x1 = Math.min(w - 1, (px | 0) + 8);

        for (let y = y0; y <= y1; y++) {
            const r = map.rows[y];
            if (!r) continue;
            const g = typeof r.g === 'string' ? r.g : '';
            const fHex = typeof r.f === 'string' ? r.f : '';
            for (let x = x0; x <= x1; x++) {
                const feat = fHex.length >= (x * 2 + 2) ? parseInt(fHex.slice(x * 2, x * 2 + 2), 16) : 0;
                const ch = g[x] || ' ';
                const d = Math.hypot(x - px, y - py);
                if (feat === 23 || feat === 82 || feat === 83 || (feat === 24 && ch === '~')) {
                    if (d < lavaDist) lavaDist = d;
                } else if (feat === 28 || feat === 29 || feat === 31 || feat === 80 || feat === 84 || (ch === '~' && feat !== 34 && feat !== 35 && feat !== 40)) {
                    const aHex = typeof r.a === 'string' ? r.a : '';
                    const attr = aHex.length >= (x * 2 + 2) ? parseInt(aHex.slice(x * 2, x * 2 + 2), 16) : 0;
                    if (feat === 23 || feat === 82 || feat === 83 || (ch === '~' && attr === 4)) {
                        if (d < lavaDist) lavaDist = d;
                    } else if (d < waterDist) {
                        waterDist = d;
                    }
                } else if (feat === 60 || feat === 46 || feat === 37 || ch === '0') {
                    if (d < forgeDist) forgeDist = d;
                }
            }
        }
        return { waterDist, lavaDist, forgeDist };
    }

    function holdAndRamp(param, target, now, rampSec, linear = false) {
        const cur = param.value;
        if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(now);
        else { param.cancelScheduledValues(now); param.setValueAtTime(cur, now); }
        if (linear) param.linearRampToValueAtTime(target, now + rampSec);
        else param.setTargetAtTime(target, now, rampSec);
    }

    function reapplyReverbLevel(sound) {
        if (!sound || !sound.ctx || !sound.reverbWetGain) return;
        const baseWet = Number.isFinite(sound._acousticBaseWet)
            ? sound._acousticBaseWet
            : (IR_PROFILES[sound._activeAcousticRoom] ? IR_PROFILES[sound._activeAcousticRoom].wet : 0.22);
        sound._acousticBaseWet = baseWet;
        if (sound._irSwapTimer) return;
        const lvl = Number.isFinite(sound.reverbLevel) ? Math.max(0, Math.min(1, sound.reverbLevel)) : 1.0;
        const targetWet = Math.min(0.48, baseWet * lvl);
        try { holdAndRamp(sound.reverbWetGain.gain, targetWet, sound.ctx.currentTime, 0.025, false); } catch (_) {}
    }

    function syncFromFrame(sound, frame) {
        if (!isEnabled() || !sound || !sound.ctx || !sound.unlocked || !frame || !frame.map || !frame.player) return null;
        const px = Number(frame.player.x || 0);
        const py = Number(frame.player.y || 0);
        const depth = Number(frame.map.depth || frame.player.depth || 0);
        const irs = ensureBuffers(sound);
        const roomKind = depth <= 0 ? 'cavern' : classifyRoomRadius(frame.map, px, py);

        if (irs && sound.reverbConvolver && sound.reverbWetGain && sound._activeAcousticRoom !== roomKind && irs[roomKind]) {
            sound._activeAcousticRoom = roomKind;
            const bp = root && root.__activeRyodBlueprint;
            const prof = (frame.realm === 'ryod' && bp && RYOD_BIOME_PROFILE[bp.biome]) || null;
            const baseWet = IR_PROFILES[roomKind].wet + (prof ? prof.wetBias : 0);
            sound._acousticBaseWet = baseWet;
            const newIr = irs[roomKind];
            if (sound._irSwapTimer) { clearTimeout(sound._irSwapTimer); sound._irSwapTimer = null; }
            sound._irSwapToken = (sound._irSwapToken || 0) + 1;
            const tok = sound._irSwapToken;
            const now = sound.ctx.currentTime;
            const applyIrSwap = (tNow) => {
                sound._irSwapTimer = null;
                if (tok !== sound._irSwapToken || !sound.ctx || !sound.reverbConvolver || !sound.reverbWetGain) return;
                try {
                    sound.reverbConvolver.buffer = newIr;
                    const lvl = Number.isFinite(sound.reverbLevel) ? Math.max(0, Math.min(1, sound.reverbLevel)) : 1.0;
                    const curBase = Number.isFinite(sound._acousticBaseWet) ? sound._acousticBaseWet : baseWet;
                    const targetWet = Math.min(0.48, curBase * lvl);
                    if (sound.ctx.state === 'running') {
                        holdAndRamp(sound.reverbWetGain.gain, targetWet, tNow, 0.045, true);
                    } else {
                        const gp = sound.reverbWetGain.gain;
                        if (typeof gp.cancelScheduledValues === 'function') gp.cancelScheduledValues(tNow);
                        gp.setValueAtTime(targetWet, tNow);
                    }
                } catch (_) {}
            };
            if (sound.ctx.state !== 'running') {
                applyIrSwap(now);
            } else {
                const swapAt = now + 0.040;
                try { holdAndRamp(sound.reverbWetGain.gain, 0.0001, now, 0.035, true); } catch (_) {}
                let retries = 0;
                const finishSwap = () => {
                    sound._irSwapTimer = null;
                    if (tok !== sound._irSwapToken || !sound.ctx || !sound.reverbConvolver || !sound.reverbWetGain) return;
                    const tNow = sound.ctx.currentTime;
                    if (sound.ctx.state === 'running' && tNow < swapAt - 0.005 && retries < 10) {
                        retries += 1;
                        sound._irSwapTimer = setTimeout(finishSwap, Math.max(1, Math.ceil((swapAt - tNow) * 1000)));
                        return;
                    }
                    applyIrSwap(tNow);
                };
                sound._irSwapTimer = setTimeout(finishSwap, 40);
            }
        }
        if (frame.realm === 'ryod' || (root && root.__activeRyodBlueprint)) {
            const bp = root && root.__activeRyodBlueprint;
            const prof = (bp && RYOD_BIOME_PROFILE[bp.biome]) || RYOD_BIOME_PROFILE.obsidian;
            if (sound._ambienceFilter && sound._ambienceFilter.frequency) {
                try { sound._ambienceFilter.frequency.setTargetAtTime(prof.filterHz, sound.ctx.currentTime, 0.35); } catch (_) {}
            }
        }

        const prox = scanNearestHazards(frame.map, px, py);
        sound._acousticProximity = prox;
        syncProximityLoops(sound, prox);
        if (root && root.AudioAmbience && typeof root.AudioAmbience.sync === 'function') {
            // Boost ambient texture subtly when close to water/lava/forge
            const proxGain = Math.max(
                prox.waterDist < 7 ? (1 - prox.waterDist / 7) * 0.28 : 0,
                prox.lavaDist < 7 ? (1 - prox.lavaDist / 7) * 0.34 : 0,
                prox.forgeDist < 6 ? (1 - prox.forgeDist / 6) * 0.26 : 0
            );
            sound._acousticAmbienceBoost = proxGain;
        }
        return { roomKind, ...prox };
    }

    function playSurfaceFootstep(sound, surface, heightRatio = 1.0) {
        if (!sound || !sound.enabled || !sound.ctx) return false;
        const ctx = sound.ctx;
        const now = ctx.currentTime;
        const dest = sound.sfxGain || sound.masterGain || ctx.destination;
        if (!dest) return false;
        const pitchMod = Math.max(0.84, Math.min(1.18, 1.0 / Math.pow(heightRatio || 1.0, 0.30)));
        const mkNoise = (dur) => {
            const len = Math.max(128, Math.floor(ctx.sampleRate * dur));
            const b = ctx.createBuffer(1, len, ctx.sampleRate);
            const ch = b.getChannelData(0);
            for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
            return b;
        };
        try {
            if (surface === 'water' || surface === 'deep_water' || surface === 'swamp') {
                const isDeep = surface === 'deep_water';
                const isSwamp = surface === 'swamp';
                const dur = isDeep ? 0.32 : (isSwamp ? 0.28 : 0.23);
                const src = ctx.createBufferSource();
                src.buffer = mkNoise(dur);
                const bp = ctx.createBiquadFilter();
                bp.type = 'bandpass';
                bp.frequency.setValueAtTime((isDeep ? 640 : (isSwamp ? 520 : 980)) * pitchMod, now);
                bp.frequency.exponentialRampToValueAtTime((isDeep ? 320 : 420) * pitchMod, now + dur);
                bp.Q.value = isSwamp ? 3.2 : 1.7;
                const g = ctx.createGain();
                g.gain.setValueAtTime(0.001, now);
                g.gain.linearRampToValueAtTime(isDeep ? 0.30 : 0.24, now + 0.018);
                g.gain.exponentialRampToValueAtTime(0.001, now + dur);
                src.connect(bp); bp.connect(g); g.connect(dest);
                src.onended = () => { try { src.disconnect(); bp.disconnect(); g.disconnect(); } catch (_) {} };
                src.start(now); src.stop(now + dur + 0.02);

                const osc = ctx.createOscillator();
                osc.type = 'sine';
                osc.frequency.setValueAtTime((isDeep ? 170 : (isSwamp ? 135 : 230)) * pitchMod, now + 0.02);
                osc.frequency.exponentialRampToValueAtTime((isDeep ? 460 : 540) * pitchMod, now + 0.13);
                const og = ctx.createGain();
                og.gain.setValueAtTime(0.001, now + 0.02);
                og.gain.linearRampToValueAtTime(isDeep ? 0.14 : 0.10, now + 0.04);
                og.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
                osc.connect(og); og.connect(dest);
                osc.onended = () => { try { osc.disconnect(); og.disconnect(); } catch (_) {} };
                osc.start(now + 0.02); osc.stop(now + 0.18);
                return true;
            }
            if (surface === 'lava' || surface === 'lava_hover') {
                const isHover = surface === 'lava_hover';
                const dur = isHover ? 0.18 : 0.34;
                const src = ctx.createBufferSource();
                src.buffer = mkNoise(dur);
                const hp = ctx.createBiquadFilter();
                hp.type = 'highpass'; hp.frequency.setValueAtTime(isHover ? 3600 : 2800, now);
                const bp = ctx.createBiquadFilter();
                bp.type = 'bandpass'; bp.frequency.setValueAtTime(isHover ? 5400 : 4800, now); bp.Q.value = 1.1;
                const g = ctx.createGain();
                g.gain.setValueAtTime(0.001, now);
                g.gain.linearRampToValueAtTime(isHover ? 0.08 : 0.26, now + 0.015);
                g.gain.exponentialRampToValueAtTime(0.001, now + dur);
                src.connect(hp); hp.connect(bp); bp.connect(g); g.connect(dest);
                src.onended = () => { try { src.disconnect(); hp.disconnect(); bp.disconnect(); g.disconnect(); } catch (_) {} };
                src.start(now); src.stop(now + dur + 0.02);
                if (!isHover) {
                    const sear = ctx.createOscillator();
                    sear.type = 'sawtooth';
                    sear.frequency.setValueAtTime(145 * pitchMod, now);
                    sear.frequency.exponentialRampToValueAtTime(68 * pitchMod, now + 0.22);
                    const lp = ctx.createBiquadFilter();
                    lp.type = 'lowpass'; lp.frequency.value = 380;
                    const sg = ctx.createGain();
                    sg.gain.setValueAtTime(0.11, now);
                    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
                    sear.connect(lp); lp.connect(sg); sg.connect(dest);
                    sear.onended = () => { try { sear.disconnect(); lp.disconnect(); sg.disconnect(); } catch (_) {} };
                    sear.start(now); sear.stop(now + 0.26);
                }
                return true;
            }
            if (surface === 'rubble' || surface === 'web') {
                const dur = 0.14;
                const src = ctx.createBufferSource();
                src.buffer = mkNoise(dur);
                const bp = ctx.createBiquadFilter();
                bp.type = 'bandpass'; bp.frequency.setValueAtTime((surface === 'web' ? 1900 : 1250) * pitchMod, now);
                bp.Q.value = surface === 'web' ? 4.0 : 2.1;
                const g = ctx.createGain();
                g.gain.setValueAtTime(0.001, now);
                g.gain.linearRampToValueAtTime(surface === 'web' ? 0.09 : 0.15, now + 0.012);
                g.gain.exponentialRampToValueAtTime(0.001, now + dur);
                src.connect(bp); bp.connect(g); g.connect(dest);
                src.onended = () => { try { src.disconnect(); bp.disconnect(); g.disconnect(); } catch (_) {} };
                src.start(now); src.stop(now + dur + 0.02);
                return true;
            }
            if (surface === 'levitate') {
                const osc = ctx.createOscillator();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(420 * pitchMod, now);
                osc.frequency.exponentialRampToValueAtTime(510 * pitchMod, now + 0.12);
                const g = ctx.createGain();
                g.gain.setValueAtTime(0.001, now);
                g.gain.linearRampToValueAtTime(0.035, now + 0.03);
                g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
                osc.connect(g); g.connect(dest);
                osc.onended = () => { try { osc.disconnect(); g.disconnect(); } catch (_) {} };
                osc.start(now); osc.stop(now + 0.16);
                return true;
            }
        } catch (_) {}
        return false;
    }

    function syncProximityLoops(sound, prox) {
        if (!sound || !sound.ctx || !sound.unlocked) return;
        const ctx = sound.ctx;
        if (!sound.enabled || !prox) {
            if (sound._proxLoops) {
                const now = ctx.currentTime;
                try {
                    sound._proxLoops.waterGain.gain.setTargetAtTime(0, now, 0.12);
                    sound._proxLoops.lavaGain.gain.setTargetAtTime(0, now, 0.12);
                } catch (_) {}
            }
            return;
        }
        const dest = sound.sfxGain || sound.masterGain || ctx.destination;
        if (!dest) return;
        if (!sound._proxLoops) {
            const created = [];
            try {
                const len = Math.floor(ctx.sampleRate * 1.6);
                const nBuf = ctx.createBuffer(1, len, ctx.sampleRate);
                const ch = nBuf.getChannelData(0);
                for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
                const mkLoop = (filterFreq, q) => {
                    const src = ctx.createBufferSource();
                    src.buffer = nBuf; src.loop = true;
                    const flt = ctx.createBiquadFilter();
                    flt.type = 'bandpass'; flt.frequency.value = filterFreq; flt.Q.value = q;
                    const gain = ctx.createGain();
                    gain.gain.value = 0.0;
                    const item = { src, flt, gain };
                    created.push(item);
                    src.connect(flt); flt.connect(gain); gain.connect(dest);
                    src.start();
                    return item;
                };
                const wL = mkLoop(680, 1.4);
                const lL = mkLoop(2200, 1.2);
                sound._proxLoops = {
                    waterSrc: wL.src, waterFlt: wL.flt, waterGain: wL.gain,
                    lavaSrc: lL.src, lavaFlt: lL.flt, lavaGain: lL.gain
                };
            } catch (_) {
                for (const item of created) {
                    try { item.src.stop(); } catch (_) {}
                    try { item.src.disconnect(); } catch (_) {}
                    try { item.flt.disconnect(); } catch (_) {}
                    try { item.gain.disconnect(); } catch (_) {}
                }
                sound._proxLoops = null;
                return;
            }
        }
        const now = ctx.currentTime;
        const wTgt = prox.waterDist < 5.5 ? Math.max(0, (1 - prox.waterDist / 5.5)) * 0.045 : 0;
        const lTgt = prox.lavaDist < 5.5 ? Math.max(0, (1 - prox.lavaDist / 5.5)) * 0.055 : 0;
        try {
            sound._proxLoops.waterGain.gain.setTargetAtTime(wTgt, now, 0.25);
            sound._proxLoops.lavaGain.gain.setTargetAtTime(lTgt, now, 0.25);
        } catch (_) {}
    }

    function playRyodStoryStinger(sound, kind) {
        if (!sound || !sound.enabled || !sound.ctx || !sound.unlocked) return false;
        const ctx = sound.ctx, dest = sound.sfxGain || sound.masterGain || ctx.destination;
        if (!dest) return false;
        const MOTIFS = {
            act_chapter:     { type: 'triangle', notes: [220, 277.18, 329.63, 440], step: 0.14, gain: 0.08 },
            lore_tablet:     { type: 'sine',     notes: [523.25, 659.25, 783.99], step: 0.10, gain: 0.07 },
            true_name:       { type: 'sawtooth', notes: [196, 293.66, 392, 587.33], step: 0.11, gain: 0.07 },
            nemesis_whisper: { type: 'sine',     notes: [146.83, 138.59, 110], step: 0.18, gain: 0.09 }
        };
        const m = MOTIFS[kind] || MOTIFS.lore_tablet;
        const t0 = ctx.currentTime;
        try {
            m.notes.forEach((hz, idx) => {
                const osc = ctx.createOscillator(), g = ctx.createGain(), start = t0 + idx * m.step;
                osc.type = m.type;
                osc.frequency.setValueAtTime(hz, start);
                g.gain.setValueAtTime(0.001, start);
                g.gain.linearRampToValueAtTime(m.gain, start + 0.025);
                g.gain.exponentialRampToValueAtTime(0.0008, start + m.step + 0.28);
                osc.connect(g); g.connect(dest);
                osc.start(start); osc.stop(start + m.step + 0.30);
            });
            return true;
        } catch (_) { return false; }
    }

    function dispose(sound) {
        if (!sound) return;
        if (sound._irSwapTimer) { clearTimeout(sound._irSwapTimer); sound._irSwapTimer = null; }
        sound._irSwapToken = (sound._irSwapToken || 0) + 1;
        if (!sound._proxLoops) return;
        const pl = sound._proxLoops;
        for (const k of ['waterSrc', 'lavaSrc']) {
            if (pl[k]) {
                try { pl[k].stop(); } catch (_) {}
                try { pl[k].disconnect(); } catch (_) {}
            }
        }
        for (const k of ['waterFlt', 'waterGain', 'lavaFlt', 'lavaGain']) {
            if (pl[k]) {
                try { pl[k].disconnect(); } catch (_) {}
            }
        }
        sound._proxLoops = null;
    }

    return {
        IR_PROFILES,
        RYOD_BIOME_PROFILE,
        isEnabled,
        ensureBuffers,
        classifyRoomRadius,
        scanNearestHazards,
        reapplyReverbLevel,
        syncFromFrame,
        playSurfaceFootstep,
        playRyodStoryStinger,
        syncProximityLoops,
        dispose
    };
});
