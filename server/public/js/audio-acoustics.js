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
                if (feat === 34 || feat === 35 || ch === '~') {
                    // Distinguish lava (~ red/orange vs water blue) via attr if available
                    const aHex = typeof r.a === 'string' ? r.a : '';
                    const attr = aHex.length >= (x * 2 + 2) ? parseInt(aHex.slice(x * 2, x * 2 + 2), 16) : 0;
                    if (feat === 40 || attr === 4 || attr === 11 || attr === 12) {
                        if (d < lavaDist) lavaDist = d;
                    } else if (d < waterDist) {
                        waterDist = d;
                    }
                } else if (feat === 60 || ch === '0') {
                    if (d < forgeDist) forgeDist = d;
                }
            }
        }
        return { waterDist, lavaDist, forgeDist };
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
            try {
                sound.reverbConvolver.buffer = irs[roomKind];
                const wet = IR_PROFILES[roomKind].wet;
                sound.reverbWetGain.gain.setTargetAtTime(wet, sound.ctx.currentTime, 0.25);
            } catch (_) {}
        }

        const prox = scanNearestHazards(frame.map, px, py);
        sound._acousticProximity = prox;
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

    return {
        IR_PROFILES,
        isEnabled,
        ensureBuffers,
        classifyRoomRadius,
        scanNearestHazards,
        syncFromFrame
    };
});
