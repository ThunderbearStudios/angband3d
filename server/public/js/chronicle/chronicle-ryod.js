/**
 * chronicle-ryod.js — Living Chronicle & Sketch Director Integration for RYOD 5.0
 * Connects active Story Bibles (`bp.storyBible`), 5-Act milestones, Lore Steles,
 * True Name lore, Persistent Rivals, and Monster Avatar silhouettes into the
 * Living Chronicle Grounder, Story Weaver, LLM Prompt Compiler, and Sketch Artist.
 * Contract: Pure UMD module, 100% English-clean (test_chronicle_voice_isolation.js).
 */
(function (root, factory) {
    'use strict';
    const api = factory(root);
    if (typeof module === 'object' && module.exports) module.exports = api;
    if (root) root.ChronicleRyod = api;
})(typeof self !== 'undefined' ? self : this, function (root) {
    'use strict';

    const BIOME_PALETTES = Object.freeze({
        obsidian: 'molten volcanic obsidian pillars, amber forge-glow, rising cinders',
        bioluminescent: 'luminous cyan-emerald subterranean flora,misty underground pools, glowing spores',
        catacombs: 'moonlit gothic ossuary arches, tallow candles, moss-draped sepulchers',
        shadow_keep: 'lacquered ebony timber halls, paper lanterns, mist-shrouded stone courtyards',
        chaos_rift: 'prismatic planar fractures, floating monoliths, iridescent arcane mist',
        frozen_wastes: 'translucent azure glacier caverns, rime-crusted monoliths, pale aurora haze',
        gilded_treasury: 'gold-inlaid basalt vaults, gleaming braziers, monumental brass filigree'
    });

    const AVATAR_SILHOUETTES = Object.freeze({
        dragon: 'a winged crimson drake protagonist with scaled silhouette and glowing ember eyes',
        beholder: 'a floating eldritch multi-eyed orb protagonist trailing writhing eyestalks and magic rings',
        lich: 'a sovereign crowned arch-lich draped in ancient funerary vestments wielding an arcane scepter',
        vampire: 'an aristocratic crimson-cloaked scion in moonlit shadowplate bearing a silvered blade',
        golem: 'a towering riveted bronze and iron automaton gleaming with amber furnace runes',
        minotaur: 'a horned labyrinthine minotaur champion gripping a heavy twin-headed battleaxe'
    });

    function resolveBlueprintStory(bp) {
        if (!bp || typeof bp !== 'object') {
            return {
                title: 'The Forged Sanctuary',
                subtitle: 'An improvised dungeon forged beyond the nine realms.',
                tradition: 'westmarch',
                lorekeeperName: 'The Sovereign Architect',
                lorekeeperTitle: 'Keeper of the Forged Realm & World-Spine',
                nemesisName: 'The Vault Overlord',
                nemesisTitle: 'Tyrant of the Deep',
                trueName: null,
                rivalName: 'Corin Nightblade',
                biome: 'obsidian',
                avatarId: null,
                acts: []
            };
        }
        const sb = bp.storyBible || {};
        const s = bp.story || {};
        const lk = sb.lorekeeper || {};
        const tc = sb.townCast || {};
        const elder = tc.elder || {};
        const nem = sb.nemesis || {};
        return {
            title: sb.title || bp.title || 'The Forged Sanctuary',
            subtitle: sb.subtitle || bp.subtitle || '',
            tradition: lk.tradition || sb.tradition || s.tradition || bp.traditionKey || 'westmarch',
            lorekeeperName: lk.name || elder.name || s.lorekeeperName || 'The Sovereign Architect',
            lorekeeperTitle: lk.title || elder.roleTitle || s.lorekeeperTitle || 'Keeper of the Forged Realm & World-Spine',
            nemesisName: nem.name || bp.nemesisName || 'The Vault Overlord',
            nemesisTitle: nem.title || 'Tyrant of the Deep',
            trueName: nem.trueName || null,
            rivalName: (sb.rival && sb.rival.name) || 'Corin Nightblade',
            biome: bp.biome || 'obsidian',
            avatarId: bp.avatarId || null,
            acts: Array.isArray(sb.acts) ? sb.acts : []
        };
    }

    function buildLlmStorySupplement(bp, ctx) {
        const info = resolveBlueprintStory(bp);
        const rs = (ctx && ctx.ryodStory) || (root && root.__lastRyodStorySummary) || null;
        const bits = [`[RYOD_STORY_BIBLE: Realm="${info.title}", Nemesis="${info.nemesisName}"`];
        if (rs) {
            bits.push(`, Act="${rs.actRoman || 'I'}: ${rs.actTitle || ''}"`);
            bits.push(`, Tablets=${Array.isArray(rs.discoveredTablets) ? rs.discoveredTablets.length : 0}/${rs.totalTablets || 6}`);
            if (rs.trueNameUnlocked && rs.nemesisTrueName) {
                bits.push(`, TrueNameUnlocked="${rs.nemesisTrueName}"${rs.trueNameInvoked ? ' (SPOKEN)' : ''}`);
            }
            if (rs.rivalName && rs.rivalState && rs.rivalState !== 'unmet') {
                bits.push(`, Rival="${rs.rivalName} (${rs.rivalState})"`);
            }
            if (Array.isArray(rs.dilemmasResolved) && rs.dilemmasResolved.length > 0) {
                const lastD = rs.dilemmasResolved[rs.dilemmasResolved.length - 1];
                bits.push(`, RecentChoice="${lastD.choiceLabel || lastD.title}"`);
            }
        }
        bits.push(']');
        return bits.join('');
    }

    function buildSceneSketchDirective(bp, frame) {
        const info = resolveBlueprintStory(bp);
        const parts = [];
        if (BIOME_PALETTES[info.biome]) parts.push(`Biome setting: ${BIOME_PALETTES[info.biome]}.`);
        const av = (frame && frame.player && frame.player.avatarId) || info.avatarId;
        if (av && AVATAR_SILHOUETTES[av]) parts.push(`Protagonist form: ${AVATAR_SILHOUETTES[av]}.`);
        if (frame && frame.ryodStory && frame.ryodStory.actTitle) {
            parts.push(`Narrative chapter tone: Act ${frame.ryodStory.actRoman || 'I'} — ${frame.ryodStory.actTitle}.`);
        }
        return parts.join(' ');
    }

    function extractRyodStoryEvents(frame, prevSeq) {
        const ev = frame && frame.ryodStory && frame.ryodStory.pendingStoryEvent;
        if (!ev || !ev.type) return null;
        const seq = Number(ev.seq || 0);
        if (Number.isFinite(prevSeq) && seq <= prevSeq) return null;
        return {
            seq,
            type: `RYOD_${String(ev.type).toUpperCase()}`,
            priority: (ev.type === 'true_name_unlocked' || ev.type === 'true_name_invoked' || ev.type === 'act_chapter') ? 'critical' : 'high',
            isChapter: ev.type === 'act_chapter' || ev.type === 'true_name_unlocked',
            data: { ...ev }
        };
    }

    return {
        BIOME_PALETTES,
        AVATAR_SILHOUETTES,
        resolveBlueprintStory,
        buildLlmStorySupplement,
        buildSceneSketchDirective,
        extractRyodStoryEvents
    };
});
