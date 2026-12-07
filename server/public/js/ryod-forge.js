/**
 * ryod-forge.js — "Roll Your Own Dungeon" (RYOD) Tactile Dice-Table Forge UI & Blueprint Manager
 *
 * Designed for instant, tabletop-style fun that fits 100% on a single screen without scrolling:
 *   1. Big d20 "Roll the Bones" Dice Tray (rolls all unlocked dice with tumble animation + d20 fate roll)
 *   2. 4 Tactile Dice Cards in a 2x2 Grid (with per-card 🎲 Roll, ◀/▶ nudge, and 🔒 Lock toggle):
 *        • d8 REALM & FOES (3D Biome + Bestiary Faction + 1-click Sanctuary Town toggle)
 *        • d8 MYTHIC PLOT (5-Act Story Spine + Overlord + 1-click Victory Mode toggle)
 *        • d12 HERO OR MONSTER AVATAR (7 Mortal Classes + 5 3D Creature Avatars + 1-click Pet roll)
 *        • d6 STAKES & TWIST (Standard 15F / Sprint 10F / Brogue Purist / Story 12F / Nightmare 20F / Immortal God Mode)
 *   3. Optional 1-line Vision Prompt + Portable .ryod.json Save/Load & Shareable URL Permalink.
 *
 * Zero-Bloat Compliance: Injects its own scoped stylesheet (#ryod-forge-styles) so 0 lines are added to dungeon.css.
 */
(function (root, factory) {
    'use strict';
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.RyodForge = factory();
    }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const STORAGE_KEY_ACTIVE = 'angband3d_ryod_active_blueprint';
    const STORAGE_KEY_LIBRARY = 'angband3d_ryod_saved_blueprints';

    const STAKES_PRESETS = [
        {
            id: 'standard_quest',
            label: '⚔️ Standard Quest (15 Floors)',
            sub: 'Balanced 1.0x Foes • Classic XP + Enchanting • Altars & Captive Allies',
            goalDepth: 15,
            progressionMode: 'hybrid',
            difficulty: 'standard',
            godMode: false,
            beatitude: true,
            captiveAllies: true,
            hazardDensity: 'tactical'
        },
        {
            id: 'sprint_heist',
            label: '⚡ Fast Delve Sprint (10 Floors)',
            sub: 'Quick 10-Floor Blitz • Fast Pacing • Treasure Vaults & Traps',
            goalDepth: 10,
            progressionMode: 'xp',
            difficulty: 'standard',
            godMode: false,
            beatitude: true,
            captiveAllies: true,
            hazardDensity: 'tactical'
        },
        {
            id: 'brogue_purist',
            label: '🔥 Brogue Purist (15 Floors • Zero XP)',
            sub: 'No XP Levels • Empower Gear via Enchant Scrolls, Strength Potions & Allies',
            goalDepth: 15,
            progressionMode: 'brogue_item',
            difficulty: 'standard',
            godMode: false,
            beatitude: false,
            captiveAllies: true,
            hazardDensity: 'abundant'
        },
        {
            id: 'story_explorer',
            label: '🛡️ Story & Exploration (10 Floors)',
            sub: 'Forgiving 0.72x Foes • +50% Hero Vigor • Ideal for Sightseeing & Lore',
            goalDepth: 10,
            progressionMode: 'hybrid',
            difficulty: 'story',
            godMode: false,
            beatitude: true,
            captiveAllies: true,
            hazardDensity: 'minimal'
        },
        {
            id: 'nightmare_doom',
            label: '💀 Nightmare Doom (25 Floors)',
            sub: 'Brutal 1.35x Apex Foes • 25 Deep Floors • Abundant Traps & Vaults',
            goalDepth: 25,
            progressionMode: 'hybrid',
            difficulty: 'nightmare',
            godMode: false,
            beatitude: true,
            captiveAllies: true,
            hazardDensity: 'abundant'
        },
        {
            id: 'god_sandbox',
            label: '⚡ Immortal God Mode (15 Floors)',
            sub: 'Never Die (999 HP/Mana, +9 Gear) • Press [G] Anytime to Warp Floors!',
            goalDepth: 15,
            progressionMode: 'hybrid',
            difficulty: 'standard',
            godMode: true,
            beatitude: true,
            captiveAllies: true,
            hazardDensity: 'tactical'
        }
    ];

    let _currentBlueprint = null;
    let _savedLibrary = [];
    let _modalEl = null;
    let _lastFocusedEl = null;
    let _hasImportedBlueprint = false;
    let _activeArcadeAdvId = null;

    // 6-Die Hybrid Roll-or-Pick + Stackable Wild Twists State
    const _diceState = {
        biomeIdx: 0,
        bestiaryIdx: 0,
        storyIdx: 0,
        heroIdx: 0,
        disciplineIdx: 0,
        mutatorIdx: 0,
        mutators: [],
        petIdx: 0,
        mapLayout: 'classic',
        hasTown: true,
        captiveAllies: true,
        beatitude: true,
        victoryMode: 'boss_kill',
        progressionMode: 'hybrid',
        goalDepth: 15,
        difficulty: 'standard',
        d20Roll: 18,
        customTitle: '',
        customNemesisName: '',
        seed: 133742,
        pacts: [],
        presetId: undefined,
        chimeraChaos: false,
        mithrilSmithing: false,
        wovenSongs: false,
        martialStances: false,
        wantedBounties: false,
        pantheonAltars: false,
        livingPhysics: false,
        evolvingAllies: false,
        unidentifiedAppearances: false,
        stampedVaults: true,
        wovenStory: undefined,
        bonesEnabled: true,
        bonesGhosts: undefined,
        locks: { biome: false, bestiary: false, story: false, hero: false, discipline: false, mutator: false }
    };

    const RYOD_PACTS_UI = [
        { id: 'iron_stairs', name: 'Iron-Sealed Descent', heat: 2, desc: 'Boss + 60% floor kills before descending; +25% Score' },
        { id: 'blood_tithe', name: 'Pact of the Crimson Gate', heat: 2, desc: 'Blood cost per strike, +25% Melee & Power Damage' },
        { id: 'apex_bosses', name: 'Crown of Tyrants', heat: 2, desc: '+35% Boss HP & faster telegraphs; +Bonus Boon & Relic' },
        { id: 'rival_hunter', name: "Hunter's Mark", heat: 1, desc: 'Rival Adventurer stalks Act II+ floors (+80g & Scrolls)' },
        { id: 'shrouded_delve', name: 'Veil of Cinders', heat: 1, desc: 'Tighter torch sightline, +30% Ambush Crit Chance' },
        { id: 'volatile_alchemy', name: 'Volatile Alchemy', heat: 2, desc: 'Unidentified items, +30% potion & wand power' }
    ];

    const AVATAR_BADGES_UI = {
        red_dragon: '🐉 Avatar: Wyrm Scales (+AC/Gold) & [U] Hoard-Fueled Dragon Breath + Lava Melt',
        beholder: '👁️ Avatar: 6 Rings (No Armor) & [U]/[f] 3-Mode Eye Gaze + Wall Vaporize',
        arch_lich: '💀 Avatar: Mana-Shield Ward & [U] Phylactery Soul Anchor Death-Defy',
        vampire_scion: '🧛 Avatar: Combat Bloodlust & [U] Swift Bat-Form (Flies over Chasms/Lava)',
        iron_golem: '🗿 Avatar: Inorganic +AC & [U] Consume Metal Gear (+HP/+STR/+AC) or Ground Slam',
        minotaur: '🐂 Avatar: Bull Charge & 3-Step Momentum Stone Wall-Smash'
    };

    function loadTrophies() {
        try {
            if (typeof localStorage === 'undefined') return [];
            const raw = localStorage.getItem('yasd_ryod_trophies_v1');
            return raw ? JSON.parse(raw) : [];
        } catch (_) { return []; }
    }

    function saveTrophies(list) {
        try {
            if (typeof localStorage === 'undefined') return;
            localStorage.setItem('yasd_ryod_trophies_v1', JSON.stringify(Array.from(new Set(list || []))));
        } catch (_) {}
    }

    async function fetchDailyLeaderboard() {
        try {
            const res = await fetch('/api/ryod/daily-leaderboard');
            if (!res.ok) return { entries: [] };
            return await res.json();
        } catch (_) { return { entries: [] }; }
    }

    async function fetchBonesGhosts(hash) {
        try {
            if (!hash) return [];
            const res = await fetch(`/api/ryod/bones?hash=${encodeURIComponent(hash)}`);
            if (!res.ok) return [];
            const data = await res.json();
            return Array.isArray(data && data.ghosts) ? data.ghosts : [];
        } catch (_) { return []; }
    }

    async function recordCompletedRun(summary = {}) {
        if (!summary) return null;
        if (Array.isArray(summary.trophies) && summary.trophies.length > 0) {
            saveTrophies([...loadTrophies(), ...summary.trophies]);
        }
        try {
            if ((summary.score || 0) > 0) {
                await fetch('/api/ryod/daily-leaderboard', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        heroName: summary.heroName || 'Wanderer',
                        score: summary.score,
                        pactHeat: summary.pactHeat || 0,
                        depth: summary.depth || 1,
                        turns: summary.turns || 0,
                        winner: Boolean(summary.winner),
                        trophies: summary.trophies || [],
                        avatarId: summary.avatarId || null,
                        ryodHash: summary.ryodHash || ''
                    })
                });
            }
            if (!summary.winner && summary.ryodHash) {
                await fetch('/api/ryod/bones', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        hash: summary.ryodHash,
                        name: summary.heroName || 'Fallen Hero',
                        depth: summary.depth || 1,
                        hp: summary.hpMax || 40,
                        dmg: 12,
                        diedFrom: summary.diedFrom || 'the depths'
                    })
                });
            }
        } catch (_) {}
        renderLegendsDrawer().catch(() => {});
        return summary;
    }

    function getPool() {
        return (typeof window !== 'undefined' && window.RealmContentPool) ||
               (typeof global !== 'undefined' && global.RealmContentPool) || null;
    }

    function getCompiler() {
        return (typeof window !== 'undefined' && window.RyodCompiler) ||
               (typeof global !== 'undefined' && global.RyodCompiler) || null;
    }

    function esc(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function playDiceSfx() {
        try {
            if (typeof window !== 'undefined' && window.__app && window.__app.audio) {
                if (typeof window.__app.audio.playMenuSelect === 'function') {
                    window.__app.audio.playMenuSelect();
                }
            }
        } catch (_) {}
    }

    // # ROOT-CAUSE: Unlayered <style id="ryod-forge-styles"> and flat HTML clashed with Wave 7 @layer modals CSS tokens.
    function cleanLabel(str) {
        return String(str || '')
            .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\uFE0F]/gu, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function injectStyles() {
        return;
    }

    function getLists() {
        const pool = getPool();
        const biomes = pool ? Object.values(pool.BIOMES || {}) : [];
        const factionEntries = pool ? Object.values(pool.BESTIARY_FACTIONS || {}) : [];
        const bestiaries = [
            { id: 'theme_matched', label: '🎯 Theme-Matched Foes (Auto-Synergy)', desc: 'Matches your 3D Biome automatically' },
            ...factionEntries,
            { id: 'omni_pantheon', label: '🌌 Omni-Pantheon (All 8 Realms)', desc: 'Cross-realm icons from every roguelike' }
        ];
        const stories = pool ? Object.values(pool.STORY_ARCS || {}) : [];
        const heroes = pool ? Object.values(pool.HERO_ORIGINS || {}) : [];
        if (!heroes.some(h => h.id === 'beholder')) {
            heroes.push({
                id: 'beholder',
                label: '👁️ Eldritch Beholder Eye (Creature Avatar)',
                isMonsterAvatar: true,
                avatarMonsterName: 'floating eye',
                avatarId: 'beholder',
                race: 'Aberration',
                roleName: 'Beholder Eye'
            });
        }
        const discEntries = pool ? Object.values(pool.POWER_DISCIPLINES || {}) : [];
        const disciplines = [
            { id: 'auto', label: '✨ Hero Signature Discipline (Auto)', resourceLabel: 'AUTO', verbLabel: 'Signature Power' },
            ...discEntries
        ];
        const mutators = pool && pool.WORLD_MUTATORS ? Object.values(pool.WORLD_MUTATORS) : [
            { id: 'balanced', label: '⚖️ Balanced Realm (Classic Rules)', desc: 'Standard tactical challenge' }
        ];
        const petKeys = pool && pool.PET_COMPANIONS ? Object.keys(pool.PET_COMPANIONS) : ['war_hound', 'shadow_panther', 'fire_drake', 'clockwork_scarab', 'barrow_hound', 'none'];
        return {
            worlds: pool ? (pool.WORLD_ARCHETYPES || []) : [],
            biomes,
            bestiaries,
            stories,
            heroes,
            disciplines,
            mutators,
            pets: petKeys,
            petSpecs: pool ? (pool.PET_COMPANIONS || {}) : {},
            layouts: ['classic', 'caverns', 'labyrinth', 'arena'],
            layoutSpecs: (pool && pool.MAP_LAYOUTS) || {}
        };
    }

    function loadSavedLibrary() {
        try {
            if (typeof localStorage !== 'undefined') {
                const raw = localStorage.getItem(STORAGE_KEY_LIBRARY);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed)) _savedLibrary = parsed.slice(0, 8);
                }
            }
        } catch (_) {}
        return _savedLibrary;
    }

    function saveBlueprintToLibrary(bp) {
        if (!bp || !bp.ryodHash) return;
        loadSavedLibrary();
        _savedLibrary = _savedLibrary.filter(item => item && item.ryodHash !== bp.ryodHash);
        _savedLibrary.unshift(bp);
        if (_savedLibrary.length > 8) _savedLibrary.length = 8;
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(STORAGE_KEY_LIBRARY, JSON.stringify(_savedLibrary));
            }
        } catch (_) {}
    }

    function syncDiceStateFromBlueprint(bp) {
        if (!bp) return;
        const lists = getLists();
        const bIdx = lists.biomes.findIndex(b => b.id === bp.biome);
        if (bIdx >= 0) _diceState.biomeIdx = bIdx;
        const fIdx = lists.bestiaries.findIndex(f => f.id === (bp.bestiary || 'theme_matched'));
        if (fIdx >= 0) _diceState.bestiaryIdx = fIdx;
        const sIdx = lists.stories.findIndex(s => s.id === bp.storyArc);
        if (sIdx >= 0) _diceState.storyIdx = sIdx;
        const hIdx = lists.heroes.findIndex(h => h.id === bp.heroOrigin);
        if (hIdx >= 0) _diceState.heroIdx = hIdx;
        const dIdx = lists.disciplines.findIndex(d => d.id === (bp.powerDiscipline || 'auto'));
        if (dIdx >= 0) _diceState.disciplineIdx = dIdx;
        const rawMuts = Array.isArray(bp.mutators)
            ? bp.mutators.filter(m => m && m !== 'balanced')
            : (bp.mutatorId && bp.mutatorId !== 'balanced' ? [bp.mutatorId] : (bp.godMode ? ['god_sandbox'] : []));
        _diceState.mutators = Array.from(new Set(rawMuts)).slice(0, 3);
        const primaryMutId = _diceState.mutators[0] || bp.mutatorId || (bp.godMode ? 'god_sandbox' : 'balanced');
        const mIdx = lists.mutators.findIndex(m => m.id === primaryMutId);
        if (mIdx >= 0) _diceState.mutatorIdx = mIdx;
        const pIdx = lists.pets.indexOf(bp.pet || 'war_hound');
        if (pIdx >= 0) _diceState.petIdx = pIdx;

        _diceState.mapLayout = bp.mapLayout || 'classic';
        _diceState.hasTown = bp.hasTown !== false;
        _diceState.captiveAllies = bp.captiveAllies !== false;
        _diceState.beatitude = bp.beatitude !== false;
        _diceState.victoryMode = bp.victoryMode || 'boss_kill';
        _diceState.progressionMode = bp.progressionMode || 'hybrid';
        _diceState.goalDepth = bp.goalDepth || 15;
        _diceState.difficulty = bp.difficulty || 'standard';
        _diceState.d20Roll = bp.d20Fate || 18;
        _diceState.customTitle = bp.customTitle || '';
        _diceState.customNemesisName = bp.customNemesisName || '';
        _diceState.seed = bp.seed || 133742;
        _diceState.pacts = Array.isArray(bp.pacts) ? bp.pacts.slice() : [];
        _diceState.presetId = bp.presetId || undefined;
        _diceState.chimeraChaos = Boolean(bp.chimeraChaos || bp.presetId === 'true_chimera_chaos');
        _diceState.mithrilSmithing = Boolean(bp.mithrilSmithing);
        _diceState.wovenSongs = Boolean(bp.wovenSongs);
        _diceState.martialStances = Boolean(bp.martialStances);
        _diceState.wantedBounties = Boolean(bp.wantedBounties);
        _diceState.pantheonAltars = Boolean(bp.pantheonAltars);
        _diceState.livingPhysics = Boolean(bp.livingPhysics);
        _diceState.evolvingAllies = Boolean(bp.evolvingAllies);
        _diceState.unidentifiedAppearances = Boolean(bp.unidentifiedAppearances);
        _diceState.stampedVaults = bp.stampedVaults !== false;
        _diceState.wovenStory = bp.wovenStory || undefined;
        _diceState.storyModuleId = bp.storyModuleId || undefined;
        _diceState.storyBible = bp.storyBible || undefined;
        _diceState.bonesGhosts = Array.isArray(bp.bonesGhosts) ? bp.bonesGhosts.slice(0, 3) : undefined;
    }

    function buildConfigFromDiceState() {
        const lists = getLists();
        const biome = lists.biomes[_diceState.biomeIdx] || lists.biomes[0] || { id: 'obsidian' };
        const bestiary = lists.bestiaries[_diceState.bestiaryIdx] || lists.bestiaries[0] || { id: 'theme_matched' };
        const story = lists.stories[_diceState.storyIdx] || lists.stories[0] || { id: 'shattered_covenant' };
        const hero = lists.heroes[_diceState.heroIdx] || lists.heroes[0] || { id: 'warrior' };
        const disc = lists.disciplines[_diceState.disciplineIdx] || lists.disciplines[0] || { id: 'auto' };
        const mutator = lists.mutators[_diceState.mutatorIdx] || lists.mutators[0] || { id: 'balanced' };
        const pet = lists.pets[_diceState.petIdx] || 'war_hound';
        const matchingArch = lists.worlds.find(w => w.biome === biome.id) || lists.worlds[0] || { id: 'obsidian_covenant' };

        const activeMutators = (Array.isArray(_diceState.mutators) && _diceState.mutators.length > 0)
            ? _diceState.mutators.slice(0, 3)
            : (mutator.id && mutator.id !== 'balanced' ? [mutator.id] : []);
        const primMut = activeMutators[0] || 'balanced';

        return {
            seed: _diceState.seed || 133742,
            customTitle: _diceState.customTitle || undefined,
            customNemesisName: _diceState.customNemesisName || undefined,
            archetypeId: matchingArch.id,
            presetId: _diceState.presetId || undefined,
            chimeraChaos: Boolean(_diceState.chimeraChaos),
            mithrilSmithing: Boolean(_diceState.mithrilSmithing),
            wovenSongs: Boolean(_diceState.wovenSongs),
            martialStances: Boolean(_diceState.martialStances),
            wantedBounties: Boolean(_diceState.wantedBounties),
            pantheonAltars: Boolean(_diceState.pantheonAltars),
            livingPhysics: Boolean(_diceState.livingPhysics),
            evolvingAllies: Boolean(_diceState.evolvingAllies),
            unidentifiedAppearances: Boolean(_diceState.unidentifiedAppearances),
            stampedVaults: _diceState.stampedVaults !== false,
            pacts: Array.isArray(_diceState.pacts) ? _diceState.pacts.slice() : [],
            ...( _diceState.wovenStory ? { wovenStory: _diceState.wovenStory } : {} ),
            ...( _diceState.storyModuleId ? { storyModuleId: _diceState.storyModuleId } : {} ),
            ...( _diceState.storyBible ? { storyBible: _diceState.storyBible } : {} ),
            ...( _diceState.bonesEnabled && Array.isArray(_diceState.bonesGhosts) ? { bonesGhosts: _diceState.bonesGhosts } : {} ),
            biome: biome.id,
            mapLayout: _diceState.mapLayout || 'classic',
            storyArc: story.id,
            bestiary: bestiary.id,
            heroOrigin: hero.id,
            powerDiscipline: disc.id,
            mutatorId: primMut,
            mutators: activeMutators,
            d20Fate: _diceState.d20Roll || 15,
            pet: activeMutators.includes('packmaster') && pet === 'none' ? 'war_hound' : pet,
            hasTown: _diceState.hasTown,
            victoryMode: _diceState.victoryMode,
            goalDepth: _diceState.goalDepth || (activeMutators.includes('boss_rush') ? 8 : 15),
            progressionMode: _diceState.progressionMode || 'hybrid',
            difficulty: _diceState.difficulty || 'standard',
            godMode: activeMutators.includes('god_sandbox'),
            beatitude: _diceState.beatitude,
            captiveAllies: _diceState.captiveAllies,
            hazardDensity: activeMutators.includes('cataclysm') ? 'abundant' : 'tactical'
        };
    }

    function initDefaultBlueprint() {
        const compiler = getCompiler();
        if (!compiler) return null;
        try {
            if (typeof window !== 'undefined' && window.location && window.location.search) {
                const params = new URLSearchParams(window.location.search);
                const bpParam = params.get('bp');
                const seedParam = params.get('seed');
                if (bpParam) {
                    const decoded = compiler.decodePermalink(bpParam);
                    if (decoded) {
                        const bp = compiler.normalizeConfig(decoded);
                        _hasImportedBlueprint = true;
                        syncDiceStateFromBlueprint(bp);
                        applyBlueprintToRuntime(bp);
                        return bp;
                    }
                } else if (seedParam) {
                    const seed = compiler.parseSeed ? compiler.parseSeed(seedParam) : (Number(seedParam) || 133742);
                    const bp = compiler.rollCoherentBlueprint({ seed });
                    _hasImportedBlueprint = true;
                    syncDiceStateFromBlueprint(bp);
                    applyBlueprintToRuntime(bp);
                    return bp;
                }
            }
            if (typeof localStorage !== 'undefined') {
                const saved = localStorage.getItem(STORAGE_KEY_ACTIVE);
                if (saved) {
                    const bp = compiler.normalizeConfig(JSON.parse(saved));
                    syncDiceStateFromBlueprint(bp);
                    applyBlueprintToRuntime(bp);
                    return bp;
                }
            }
        } catch (_) {}
        const fallback = compiler.normalizeConfig({ archetypeId: 'obsidian_covenant' });
        syncDiceStateFromBlueprint(fallback);
        applyBlueprintToRuntime(fallback);
        return fallback;
    }

    function applyBlueprintToRuntime(bp) {
        const compiler = getCompiler();
        const normalized = (compiler && bp && !bp.ryodHash) ? compiler.normalizeConfig(bp) : bp;
        if (!normalized) return null;
        _currentBlueprint = normalized;
        if (typeof window !== 'undefined') {
            window.__activeRyodBlueprint = normalized;
            try {
                localStorage.setItem(STORAGE_KEY_ACTIVE, JSON.stringify(normalized));
            } catch (_) {}
            if (typeof window.updateRyodRealmMetadata === 'function') {
                window.updateRyodRealmMetadata(normalized);
            }
        }
        return normalized;
    }

    function triggerRollAnimation() {
        if (!_modalEl) return;
        const card = _modalEl.querySelector('.ryod-forge-card');
        if (!card) return;
        card.classList.remove('ryod-rolling');
        void card.offsetWidth;
        card.classList.add('ryod-rolling');
        playDiceSfx();
    }

    function rollSingleDie(slot) {
        const lists = getLists();
        _diceState.seed = Math.floor(Math.random() * 899999) + 100000;
        _diceState.d20Roll = Math.floor(Math.random() * 20) + 1;
        const pickDiff = (cur, len) => {
            if (len <= 1) return 0;
            let n = Math.floor(Math.random() * len);
            return n === cur ? (n + 1) % len : n;
        };
        if (slot === 'biome' || slot === 'world') {
            _diceState.biomeIdx = pickDiff(_diceState.biomeIdx, lists.biomes.length);
            const layouts = lists.layouts;
            _diceState.mapLayout = layouts[Math.floor(Math.random() * layouts.length)];
        } else if (slot === 'bestiary') {
            _diceState.bestiaryIdx = pickDiff(_diceState.bestiaryIdx, lists.bestiaries.length);
        } else if (slot === 'story') {
            _diceState.storyIdx = pickDiff(_diceState.storyIdx, lists.stories.length);
        } else if (slot === 'hero') {
            _diceState.heroIdx = pickDiff(_diceState.heroIdx, lists.heroes.length);
            _diceState.petIdx = Math.floor(Math.random() * (lists.pets.length - 1));
        } else if (slot === 'discipline') {
            _diceState.disciplineIdx = pickDiff(_diceState.disciplineIdx, lists.disciplines.length);
        } else if (slot === 'mutator' || slot === 'stakes') {
            _diceState.mutatorIdx = pickDiff(_diceState.mutatorIdx, lists.mutators.length);
            const chosenMut = lists.mutators[_diceState.mutatorIdx];
            _diceState.mutators = chosenMut && chosenMut.id !== 'balanced' ? [chosenMut.id] : [];
        }
        triggerRollAnimation();
        recompileFromDice();
    }

    function rollAllUnlockedDice(promptText = '') {
        _activeArcadeAdvId = null;
        const lists = getLists();
        const compiler = getCompiler();
        _diceState.seed = Math.floor(Math.random() * 899999) + 100000;
        _diceState.d20Roll = Math.floor(Math.random() * 20) + 1;

        if (promptText && compiler) {
            const woven = compiler.rollCoherentBlueprint({ prompt: promptText, seed: _diceState.seed });
            syncDiceStateFromBlueprint(woven);
        } else {
            if (!_diceState.locks.biome && lists.biomes.length > 0) {
                _diceState.biomeIdx = Math.floor(Math.random() * lists.biomes.length);
                _diceState.mapLayout = Math.random() < 0.55 ? 'classic' : lists.layouts[Math.floor(Math.random() * lists.layouts.length)];
            }
            const activeBiome = lists.biomes[_diceState.biomeIdx] || lists.biomes[0];
            if (!_diceState.locks.bestiary && lists.bestiaries.length > 0) {
                if (Math.random() < 0.55) {
                    const defIdx = lists.bestiaries.findIndex(b => b.id === activeBiome.defaultBestiary);
                    _diceState.bestiaryIdx = defIdx >= 0 ? defIdx : 0;
                } else {
                    _diceState.bestiaryIdx = Math.floor(Math.random() * lists.bestiaries.length);
                }
            }
            if (!_diceState.locks.story && lists.stories.length > 0) {
                const sigIdx = lists.stories.findIndex(s => s.id === activeBiome.defaultStory);
                _diceState.storyIdx = (sigIdx >= 0 && Math.random() < 0.55) ? sigIdx : Math.floor(Math.random() * lists.stories.length);
            }
            if (!_diceState.locks.hero && lists.heroes.length > 0) {
                _diceState.heroIdx = Math.floor(Math.random() * lists.heroes.length);
                _diceState.petIdx = Math.floor(Math.random() * (lists.pets.length - 1));
            }
            if (!_diceState.locks.discipline && lists.disciplines.length > 0) {
                _diceState.disciplineIdx = Math.random() < 0.5 ? 0 : Math.floor(Math.random() * lists.disciplines.length);
            }
            if (!_diceState.locks.mutator && lists.mutators.length > 0) {
                _diceState.mutatorIdx = Math.random() < 0.10 ? (lists.mutators.length - 1) : Math.floor(Math.random() * Math.max(1, lists.mutators.length - 1));
                const chosenMut = lists.mutators[_diceState.mutatorIdx];
                _diceState.mutators = chosenMut && chosenMut.id !== 'balanced' ? [chosenMut.id] : [];
            }
        }
        triggerRollAnimation();
        return recompileFromDice();
    }

    function stepDie(slot, delta) {
        const lists = getLists();
        const step = (cur, len) => len ? (cur + delta + len) % len : 0;
        if (slot === 'biome' || slot === 'world') _diceState.biomeIdx = step(_diceState.biomeIdx, lists.biomes.length);
        else if (slot === 'bestiary') _diceState.bestiaryIdx = step(_diceState.bestiaryIdx, lists.bestiaries.length);
        else if (slot === 'story') _diceState.storyIdx = step(_diceState.storyIdx, lists.stories.length);
        else if (slot === 'hero') _diceState.heroIdx = step(_diceState.heroIdx, lists.heroes.length);
        else if (slot === 'discipline') _diceState.disciplineIdx = step(_diceState.disciplineIdx, lists.disciplines.length);
        else if (slot === 'mutator' || slot === 'stakes') {
            _diceState.mutatorIdx = step(_diceState.mutatorIdx, lists.mutators.length);
            const chosenMut = lists.mutators[_diceState.mutatorIdx];
            _diceState.mutators = chosenMut && chosenMut.id !== 'balanced' ? [chosenMut.id] : [];
        }
        playDiceSfx();
        recompileFromDice();
    }

    function recompileFromDice() {
        const compiler = getCompiler();
        if (!compiler) return _currentBlueprint;
        const cfg = buildConfigFromDiceState();
        const bp = compiler.normalizeConfig(cfg);
        applyBlueprintToRuntime(bp);
        renderDiceUI();
        return bp;
    }

    function buildModalDOM() {
        if (typeof document === 'undefined') return null;
        injectStyles();
        let existing = document.getElementById('ryod-forge-modal');
        if (existing) return existing;

        const lists = getLists();
        const makeOpts = (arr, labelFn) => arr.map((item, i) => `<option value="${i}">${esc(labelFn(item))}</option>`).join('');

        const compiler = getCompiler();
        const advs = (compiler && compiler.ARCADE_ADVENTURES) || [];
        const storyMods = (typeof window !== 'undefined' && window.RyodStoryBibles && Array.isArray(window.RyodStoryBibles.FLAGSHIP_STORY_MODULES))
            ? window.RyodStoryBibles.FLAGSHIP_STORY_MODULES : [];
        const dailyBp = (compiler && typeof compiler.rollDailyBlitzBlueprint === 'function')
            ? compiler.rollDailyBlitzBlueprint()
            : null;
        const twistList = lists.mutators.filter(m => m && m.id && m.id !== 'balanced');
        const shortName = (lbl) => cleanLabel(String(lbl || '').replace(/\s*\([^)]*\)/g, ''));
        const indexedHeroes = lists.heroes.map((h, i) => ({ h, i }));
        const mortalHeroes = indexedHeroes.filter(x => !x.h.isMonsterAvatar);
        const monsterAvatars = indexedHeroes.filter(x => x.h.isMonsterAvatar);

        const overlay = document.createElement('div');
        overlay.id = 'ryod-forge-modal';
        overlay.className = 'ryod-forge-overlay hidden';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-label', 'Roll Your Own Dungeon Workshop');

        overlay.innerHTML = `
            <div class="ryod-forge-card">
                <div class="ryod-forge-header">
                    <div>
                        <h2 class="ryod-forge-title">Roll Your Own Dungeon 5.0</h2>
                        <div class="ryod-forge-subtitle">Living Myth Engine &mdash; 5-Act Campaigns, Bespoke AI Worlds &amp; Custom Covenants</div>
                    </div>
                    <div class="ryod-btn-row">
                        <button type="button" id="btn-ryod-close" class="ryod-btn-outline" title="Close [Esc]">&times;</button>
                    </div>
                </div>

                <div class="ryod-tab-bar" role="tablist" aria-label="Workshop Sections">
                    <button type="button" class="ryod-tab-btn active" role="tab" aria-selected="true" data-ryod-tab="stories">Stories &amp; Blitz</button>
                    <button type="button" class="ryod-tab-btn" role="tab" aria-selected="false" data-ryod-tab="configure">Configure World</button>
                    <button type="button" class="ryod-tab-btn" role="tab" aria-selected="false" data-ryod-tab="chronicles">Chronicles &amp; Hall</button>
                </div>

                <div class="ryod-workspace">
                    <div class="ryod-tab-panels">
                        <!-- TAB 1: STORIES & BLITZ -->
                        <section class="ryod-tab-panel active" data-ryod-panel="stories" role="tabpanel">
                            <div class="ryod-zone-title">
                                <span>Daily &amp; Quick Drop-In</span>
                                <span class="ryod-zone-meta">Immediate 3D Launch</span>
                            </div>
                            <div class="ryod-hero-strip">
                                <button type="button" id="btn-ryod-daily-blitz" class="ryod-blitz-card" title="Same deterministic dungeon seed worldwide today">
                                    <div>
                                        <div class="ryod-blitz-kicker">Today&rsquo;s Daily Blitz</div>
                                        <div id="ryod-daily-blitz-sub" class="ryod-blitz-sub">${dailyBp ? `${esc(cleanLabel(dailyBp.title))} &bull; ${esc(dailyBp.goalDepth)}F &bull; ${esc((dailyBp.mutators || ['balanced']).join(' + '))}` : 'Deterministic daily seeded gauntlet'}</div>
                                    </div>
                                    <span class="ryod-blitz-cta">Play Blitz</span>
                                </button>
                                <button type="button" id="btn-ryod-quick-dropin" class="ryod-surprise-card" title="Generate a fresh coherent run and drop straight in">
                                    <div>
                                        <div class="ryod-surprise-kicker">Surprise Covenant</div>
                                        <div class="ryod-surprise-sub">Coherent random hero, arena &amp; twists</div>
                                    </div>
                                    <span class="ryod-surprise-cta">Embark</span>
                                </button>
                            </div>

                            ${storyMods.length ? `
                            <div class="ryod-zone-title">
                                <span>Flagship Story Modules</span>
                                <span class="ryod-zone-meta">Select to Inspect in Dossier &bull; Double-Click to Embark</span>
                            </div>
                            <div class="ryod-story-modules-grid">
                                ${storyMods.map(m => {
                                    const ov = m.blueprintOverrides || {};
                                    const sb = m.storyBible || m;
                                    const nem = (sb.nemesis && sb.nemesis.name) || 'Nemesis';
                                    return `
                                    <div class="ryod-story-mod-card" data-story-module="${esc(m.id)}" role="button" tabindex="0" title="${esc(m.tagline || (sb && sb.subtitle) || '')}">
                                        <div class="ryod-adv-head">
                                            <span class="ryod-story-mod-title">${esc(cleanLabel(m.title))}</span>
                                            <span class="ryod-mod-depth">${esc(ov.goalDepth || 10)}F</span>
                                        </div>
                                        <div class="ryod-story-mod-sub">${esc(cleanLabel(m.tagline || (sb && sb.subtitle) || `${ov.biome || 'obsidian'} • ${nem}`))}</div>
                                        <div class="ryod-story-mod-meta">
                                            <span>Nemesis: ${esc(nem)}</span>
                                            <button type="button" class="ryod-story-play" data-play-story="${esc(m.id)}">Embark</button>
                                        </div>
                                    </div>`;
                                }).join('')}
                            </div>` : ''}

                            <div class="ryod-zone-title">
                                <span>Quick-Strike Scenarios</span>
                                <span class="ryod-zone-meta">Click to Preview &bull; Play to Embark</span>
                            </div>
                            <div class="ryod-adv-grid">
                                ${advs.map(a => `
                                    <div class="ryod-adv-card" data-arcade-adv="${esc(a.id)}" role="button" tabindex="0" title="${esc(a.tagline)}">
                                        <div class="ryod-adv-head">
                                            <span>${esc(cleanLabel(a.title))}</span>
                                            <span class="ryod-adv-tag" data-play-adv="${esc(a.id)}">Play</span>
                                        </div>
                                        <div class="ryod-adv-sub">${esc(cleanLabel(a.tagline))}</div>
                                    </div>
                                `).join('')}
                            </div>
                        </section>

                        <!-- TAB 2: CONFIGURE WORLD -->
                        <section class="ryod-tab-panel" data-ryod-panel="configure" role="tabpanel">
                            <div class="ryod-cfg-section ryod-weaver-box">
                                <div class="ryod-zone-title">
                                    <span>Gemini World-Weaver</span>
                                    <span class="ryod-zone-meta">Generate Story Bible, Boss &amp; Shrines from Prompt</span>
                                </div>
                                <div class="ryod-weaver-row">
                                    <input type="text" id="ryod-weave-prompt" class="ryod-prompt-mini" maxlength="220" placeholder="Describe a campaign (e.g. 'Clockwork volcano cathedral hunted by a Minotaur')...">
                                    <button type="button" id="btn-ryod-ai-weave" class="ryod-btn-outline">Weave World</button>
                                </div>
                            </div>

                            <div class="ryod-cfg-section">
                                <div class="ryod-die-top">
                                    <span class="ryod-die-label">1. Arena (3D Biome)</span>
                                    <span class="ryod-zone-meta">Architecture &amp; Lighting</span>
                                </div>
                                <div class="ryod-pill-grid" id="ryod-pick-biomes">
                                    ${lists.biomes.map((b, i) => `<button type="button" class="ryod-pick-pill" data-pick-biome="${esc(b.id)}" data-pick-idx="${i}">${esc(shortName(b.label))}</button>`).join('')}
                                </div>
                            </div>

                            <div class="ryod-cfg-section">
                                <div class="ryod-die-top">
                                    <span class="ryod-die-label">2. Protagonist</span>
                                    <span class="ryod-zone-meta">Mortal Origins vs Monster Avatars</span>
                                </div>
                                <div class="ryod-hero-groups" id="ryod-pick-heroes">
                                    <div class="ryod-hero-subgroup">
                                        <div class="ryod-subhead">Mortal Origins</div>
                                        <div class="ryod-pill-grid">
                                            ${mortalHeroes.map(({ h, i }) => `<button type="button" class="ryod-pick-pill" data-pick-hero="${esc(h.id)}" data-pick-idx="${i}" title="${esc(h.roleName || h.id)}">${esc(shortName(h.label))}</button>`).join('')}
                                        </div>
                                    </div>
                                    <div class="ryod-hero-subgroup">
                                        <div class="ryod-subhead">Creature Avatars</div>
                                        <div class="ryod-pill-grid">
                                            ${monsterAvatars.map(({ h, i }) => `<button type="button" class="ryod-pick-pill" data-pick-hero="${esc(h.id)}" data-pick-idx="${i}" title="${esc(h.roleName || h.id)}">${esc(shortName(h.label))}</button>`).join('')}
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div class="ryod-cfg-section">
                                <div class="ryod-die-top">
                                    <span class="ryod-die-label">3. World Twists <span id="ryod-twist-count" class="ryod-gold-count">(0/3)</span></span>
                                    <button type="button" id="btn-ryod-clear-mutators" class="ryod-mini-btn" title="Clear all active twists">Clear</button>
                                </div>
                                <div class="ryod-pill-grid" id="ryod-pick-mutators">
                                    ${twistList.map(m => `<button type="button" class="ryod-twist-chip" data-toggle-mutator="${esc(m.id)}" title="${esc(cleanLabel(m.desc))}">${esc(shortName(m.label))}</button>`).join('')}
                                </div>
                            </div>

                            <details class="ryod-tinker-drawer" id="ryod-pacts-drawer" open>
                                <summary>
                                    <span id="ryod-heat-summary">Devil Pacts &amp; Heat (Heat 0 &bull; 1.00x Score Multiplier)</span>
                                    <span class="ryod-zone-meta">Stack Risk for +Score</span>
                                </summary>
                                <div class="ryod-pill-grid ryod-drawer-body" id="ryod-pick-pacts">
                                    ${RYOD_PACTS_UI.map(pt => `<button type="button" class="ryod-twist-chip" data-toggle-pact="${esc(pt.id)}" title="${esc(pt.desc)}">${esc(pt.name)} (+${pt.heat})</button>`).join('')}
                                </div>
                            </details>

                            <details class="ryod-tinker-drawer" id="ryod-tinker-drawer">
                                <summary>
                                    <span>Advanced 6-Die Workshop (Disciplines, Locks, Depth &amp; Naming)</span>
                                    <span class="ryod-zone-meta">Click to Expand</span>
                                </summary>
                                <div class="ryod-tinker-inner">
                                    <div class="ryod-masterwork-strip">
                                        <span class="ryod-masterwork-label">Disciplines:</span>
                                        <button type="button" class="ryod-masterwork-pill" data-masterwork="first_age_anvil" title="Sil-Q Woven Songs &amp; Mithril Smithing">Mithril Anvil</button>
                                        <button type="button" class="ryod-masterwork-pill" data-masterwork="mazes_of_alchemy" title="NetHack Unidentified Draughts, BUC &amp; Fountains">Alchemical Mazes</button>
                                        <button type="button" class="ryod-masterwork-pill" data-masterwork="luminous_crucible" title="Brogue Living Gases, Wildfire &amp; Evolving Allies">Spore Crucible</button>
                                        <button type="button" class="ryod-masterwork-pill" data-masterwork="pantheon_gauntlet" title="DCSS 6-Deity Pantheon, Piety &amp; Gifts">Pantheon Gauntlet</button>
                                        <button type="button" class="ryod-masterwork-pill" data-masterwork="wyrm_beholder_ascendant" title="Playable Beholder Avatar: 6 Rings &amp; Disintegration">Beholder Chaos</button>
                                        <button type="button" class="ryod-masterwork-pill" data-masterwork="bushido_bounty_tower" title="Hengband Martial Stances &amp; Wanted Bounties">Bushido Bounties</button>
                                        <button type="button" class="ryod-masterwork-pill" data-masterwork="yendor_relic_ascent" title="Rogue Relic Ascent Pursuit &amp; Apex Hunters">Relic Ascent</button>
                                        <button type="button" class="ryod-masterwork-pill" data-masterwork="true_chimera_chaos" title="All 8 Canonical Disciplines Simultaneously">True Chimera</button>
                                    </div>
                                    <div class="ryod-preset-bar">
                                        ${STAKES_PRESETS.map(p => `<button type="button" class="ryod-preset-pill" data-preset-id="${p.id}" title="${esc(cleanLabel(p.sub))}">${esc(cleanLabel(p.label))}</button>`).join('')}
                                    </div>
                                    <div class="ryod-dice-tray">
                                        <button type="button" class="ryod-d20-badge" id="ryod-d20-display" title="Click to reroll your d20 Starting Fate Boon">d20: 18</button>
                                        <button type="button" id="btn-ryod-reroll-spine" class="ryod-btn-roll-all" title="Roll all unlocked dice">Roll Unlocked</button>
                                        <input type="text" id="ryod-architect-prompt" class="ryod-prompt-mini" maxlength="160" placeholder="Dice seed theme (e.g. 'frozen vampire heist')...">
                                        <button type="button" id="btn-ryod-weave-prompt" class="ryod-btn-outline" title="Roll dice weighted to your theme">Weave Seed</button>
                                    </div>
                                    <div class="ryod-dice-grid">
                                        <div class="ryod-die-card" id="ryod-card-biome">
                                            <div class="ryod-die-top">
                                                <span class="ryod-die-label">d8 Biome &amp; Layout</span>
                                                <div class="ryod-die-actions">
                                                    <button type="button" class="ryod-mini-btn" data-roll-die="biome">Roll</button>
                                                    <button type="button" class="ryod-mini-btn" data-lock-die="biome">Keep</button>
                                                </div>
                                            </div>
                                            <div class="ryod-stepper-row">
                                                <button type="button" class="ryod-step-arrow" data-step-die="biome" data-dir="-1">&#9664;</button>
                                                <select id="ryod-select-biome" class="ryod-select-input" data-select-die="biome" aria-label="Select 3D Biome">
                                                    ${makeOpts(lists.biomes, b => cleanLabel(b.label))}
                                                </select>
                                                <button type="button" class="ryod-step-arrow" data-step-die="biome" data-dir="1">&#9654;</button>
                                            </div>
                                            <div class="ryod-die-subRow">
                                                <button type="button" class="ryod-sub-pill" id="btn-ryod-cycle-layout">Classic Rooms</button>
                                                <button type="button" class="ryod-sub-pill" id="btn-ryod-toggle-town">Town: ON</button>
                                            </div>
                                        </div>
                                        <div class="ryod-die-card" id="ryod-card-bestiary">
                                            <div class="ryod-die-top">
                                                <span class="ryod-die-label">d10 Bestiary &amp; Allies</span>
                                                <div class="ryod-die-actions">
                                                    <button type="button" class="ryod-mini-btn" data-roll-die="bestiary">Roll</button>
                                                    <button type="button" class="ryod-mini-btn" data-lock-die="bestiary">Keep</button>
                                                </div>
                                            </div>
                                            <div class="ryod-stepper-row">
                                                <button type="button" class="ryod-step-arrow" data-step-die="bestiary" data-dir="-1">&#9664;</button>
                                                <select id="ryod-select-bestiary" class="ryod-select-input" data-select-die="bestiary" aria-label="Select Bestiary Faction">
                                                    ${makeOpts(lists.bestiaries, f => cleanLabel(f.label))}
                                                </select>
                                                <button type="button" class="ryod-step-arrow" data-step-die="bestiary" data-dir="1">&#9654;</button>
                                            </div>
                                            <div class="ryod-die-subRow">
                                                <span class="ryod-die-desc" id="ryod-desc-bestiary">Coherent 3D Monster Faction</span>
                                                <button type="button" class="ryod-sub-pill" id="btn-ryod-toggle-allies">Allies: ON</button>
                                            </div>
                                        </div>
                                        <div class="ryod-die-card" id="ryod-card-story">
                                            <div class="ryod-die-top">
                                                <span class="ryod-die-label">d8 Mythic Plot &amp; Goal</span>
                                                <div class="ryod-die-actions">
                                                    <button type="button" class="ryod-mini-btn" data-roll-die="story">Roll</button>
                                                    <button type="button" class="ryod-mini-btn" data-lock-die="story">Keep</button>
                                                </div>
                                            </div>
                                            <div class="ryod-stepper-row">
                                                <button type="button" class="ryod-step-arrow" data-step-die="story" data-dir="-1">&#9664;</button>
                                                <select id="ryod-select-story" class="ryod-select-input" data-select-die="story" aria-label="Select 5-Act Mythic Plot">
                                                    ${makeOpts(lists.stories, s => cleanLabel(s.title))}
                                                </select>
                                                <button type="button" class="ryod-step-arrow" data-step-die="story" data-dir="1">&#9654;</button>
                                            </div>
                                            <div class="ryod-die-subRow">
                                                <span class="ryod-die-desc" id="ryod-desc-story">Boss: Preceptor Malakor</span>
                                                <button type="button" class="ryod-sub-pill" id="btn-ryod-toggle-victory">Slay Boss</button>
                                            </div>
                                        </div>
                                        <div class="ryod-die-card" id="ryod-card-hero">
                                            <div class="ryod-die-top">
                                                <span class="ryod-die-label">d12 Hero / Avatar &amp; Pet</span>
                                                <div class="ryod-die-actions">
                                                    <button type="button" class="ryod-mini-btn" data-roll-die="hero">Roll</button>
                                                    <button type="button" class="ryod-mini-btn" data-lock-die="hero">Keep</button>
                                                </div>
                                            </div>
                                            <div class="ryod-stepper-row">
                                                <button type="button" class="ryod-step-arrow" data-step-die="hero" data-dir="-1">&#9664;</button>
                                                <select id="ryod-select-hero" class="ryod-select-input" data-select-die="hero" aria-label="Select Hero Class or Monster Avatar">
                                                    ${makeOpts(lists.heroes, h => cleanLabel(String(h.label).replace(/\s*\((Mortal Class|Creature Avatar)\)/i, '')))}
                                                </select>
                                                <button type="button" class="ryod-step-arrow" data-step-die="hero" data-dir="1">&#9654;</button>
                                            </div>
                                            <div class="ryod-die-subRow">
                                                <span class="ryod-die-desc" id="ryod-desc-hero">[m] Shield Bash Surge</span>
                                                <button type="button" class="ryod-sub-pill" id="btn-ryod-cycle-pet">War Hound</button>
                                            </div>
                                        </div>
                                        <div class="ryod-die-card" id="ryod-card-discipline">
                                            <div class="ryod-die-top">
                                                <span class="ryod-die-label">d6 Power &amp; Leveling</span>
                                                <div class="ryod-die-actions">
                                                    <button type="button" class="ryod-mini-btn" data-roll-die="discipline">Roll</button>
                                                    <button type="button" class="ryod-mini-btn" data-lock-die="discipline">Keep</button>
                                                </div>
                                            </div>
                                            <div class="ryod-stepper-row">
                                                <button type="button" class="ryod-step-arrow" data-step-die="discipline" data-dir="-1">&#9664;</button>
                                                <select id="ryod-select-discipline" class="ryod-select-input" data-select-die="discipline" aria-label="Select Power Discipline">
                                                    ${makeOpts(lists.disciplines, d => cleanLabel(d.label))}
                                                </select>
                                                <button type="button" class="ryod-step-arrow" data-step-die="discipline" data-dir="1">&#9654;</button>
                                            </div>
                                            <div class="ryod-die-subRow">
                                                <button type="button" class="ryod-sub-pill" id="btn-ryod-cycle-prog">Hybrid XP+Gear</button>
                                                <button type="button" class="ryod-sub-pill" id="btn-ryod-toggle-beatitude">Altars: ON</button>
                                            </div>
                                        </div>
                                        <div class="ryod-die-card" id="ryod-card-mutator">
                                            <div class="ryod-die-top">
                                                <span class="ryod-die-label">Mutator, Depth &amp; Stakes</span>
                                                <div class="ryod-die-actions">
                                                    <button type="button" class="ryod-mini-btn" data-roll-die="mutator">Roll</button>
                                                    <button type="button" class="ryod-mini-btn" data-lock-die="mutator">Keep</button>
                                                </div>
                                            </div>
                                            <div class="ryod-stepper-row">
                                                <button type="button" class="ryod-step-arrow" data-step-die="mutator" data-dir="-1">&#9664;</button>
                                                <select id="ryod-select-mutator" class="ryod-select-input" data-select-die="mutator" aria-label="Select World Mutator">
                                                    ${makeOpts(lists.mutators, m => cleanLabel(m.label))}
                                                </select>
                                                <button type="button" class="ryod-step-arrow" data-step-die="mutator" data-dir="1">&#9654;</button>
                                            </div>
                                            <div class="ryod-die-subRow">
                                                <span class="ryod-die-desc" id="ryod-desc-mutator">Standard tactical rules</span>
                                                <button type="button" class="ryod-sub-pill" id="btn-ryod-cycle-depth">15 Floors</button>
                                                <button type="button" class="ryod-sub-pill" id="btn-ryod-cycle-diff">Standard</button>
                                            </div>
                                        </div>
                                    </div>
                                    <div class="ryod-naming-row">
                                        <input type="text" id="ryod-custom-title" class="ryod-prompt-mini" maxlength="60" placeholder="Custom Dungeon Title (e.g. 'Citadel of the Wyrm Sovereign')...">
                                        <input type="text" id="ryod-custom-nemesis" class="ryod-prompt-mini" maxlength="60" placeholder="Custom Nemesis Name (e.g. 'Malakor the Undying')...">
                                    </div>
                                </div>
                            </details>
                        </section>

                        <!-- TAB 3: CHRONICLES & HALL -->
                        <section class="ryod-tab-panel" data-ryod-panel="chronicles" role="tabpanel">
                            <details class="ryod-tinker-drawer" id="ryod-hall-drawer" open>
                                <summary>
                                    <span>Hall of Forged Worlds</span>
                                    <span class="ryod-zone-meta">Completed Chronicles &amp; Replay Seeds</span>
                                </summary>
                                <div id="ryod-hall-list" class="ryod-drawer-list">No completed Chronicles yet &mdash; finish a run to record its epilogue here.</div>
                            </details>

                            <details class="ryod-tinker-drawer" id="ryod-legends-drawer" open>
                                <summary>
                                    <span>Daily Blitz Standings &amp; Mastery Trophies</span>
                                    <span class="ryod-zone-meta">Async Bones &amp; Server Records</span>
                                </summary>
                                <div class="ryod-legends-body">
                                    <div class="ryod-legends-top">
                                        <span id="ryod-trophy-shelf">Trophies: None unlocked yet</span>
                                        <button type="button" id="btn-ryod-toggle-bones" class="ryod-sub-pill">Bones Ghosts: ON</button>
                                    </div>
                                    <div id="ryod-daily-board" class="ryod-daily-board">Loading Today&rsquo;s Blitz standings...</div>
                                </div>
                            </details>
                        </section>
                    </div>

                    <!-- PERSISTENT RIGHT-HAND LIVE DOSSIER -->
                    <aside class="ryod-dossier-col" aria-label="Campaign Dossier">
                        <div class="ryod-dossier-card">
                            <div class="ryod-dossier-head">
                                <span class="ryod-dossier-kicker">Campaign Dossier</span>
                                <span class="ryod-hash-pill" id="ryod-preview-hash" title="Save-World Handshake ID">RYOD-00000000</span>
                            </div>
                            <h3 class="ryod-preview-title" id="ryod-preview-title">The Shattered Covenant</h3>
                            <div class="ryod-manifest">
                                <div class="ryod-man-row"><span class="ryod-man-k">Protagonist</span><span class="ryod-man-v" id="ryod-man-hero">&mdash;</span></div>
                                <div class="ryod-man-row"><span class="ryod-man-k">Realm</span><span class="ryod-man-v" id="ryod-man-realm">&mdash;</span></div>
                                <div class="ryod-man-row"><span class="ryod-man-k">Nemesis</span><span class="ryod-man-v" id="ryod-man-nemesis">&mdash;</span></div>
                                <div class="ryod-man-row"><span class="ryod-man-k">Relic &amp; Craft</span><span class="ryod-man-v" id="ryod-man-keeper">&mdash;</span></div>
                                <div class="ryod-man-row"><span class="ryod-man-k">Stakes</span><span class="ryod-man-v" id="ryod-man-stakes">&mdash;</span></div>
                            </div>
                            <p class="ryod-preview-premise" id="ryod-preview-premise"></p>
                            <div class="ryod-avatar-badge" id="ryod-avatar-badge"></div>
                            <div class="ryod-dossier-cta">
                                <button type="button" id="btn-ryod-launch" class="ryod-btn-primary">Embark (15F)</button>
                                <button type="button" id="btn-ryod-customize" class="ryod-btn-outline">Customize Configuration</button>
                            </div>
                            <div class="ryod-dossier-utils">
                                <button type="button" id="btn-ryod-save-lib" class="ryod-btn-outline" title="Pin this run to your browser">Pin</button>
                                <button type="button" id="btn-ryod-export-json" class="ryod-btn-outline" title="Download .ryod.json blueprint file">Export</button>
                                <label for="ryod-file-import" class="ryod-btn-outline ryod-file-label" role="button" tabindex="0" title="Load a .ryod.json blueprint file">Import</label>
                                <input type="file" id="ryod-file-import" accept=".json,.ryod.json" class="ryod-hidden-input">
                                <button type="button" id="btn-ryod-copy-link" class="ryod-btn-outline" title="Copy shareable URL permalink">Share</button>
                            </div>
                            <div id="ryod-saved-shelf" class="ryod-saved-shelf"></div>
                            <div id="ryod-status-msg" class="ryod-status-msg"></div>
                        </div>
                    </aside>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);
        _modalEl = overlay;
        bindModalEvents(overlay);
        return overlay;
    }

    function setStatus(msg) {
        const el = typeof document !== 'undefined' && document.getElementById('ryod-status-msg');
        if (el) {
            el.textContent = msg;
            if (msg) setTimeout(() => { if (el.textContent === msg) el.textContent = ''; }, 3500);
        }
    }

    function renderDiceUI() {
        if (typeof document === 'undefined' || !_modalEl) return;
        const lists = getLists();
        const bp = _currentBlueprint || initDefaultBlueprint();

        const setTxt = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
        const setSel = (id, idx) => { const el = document.getElementById(id); if (el) el.value = String(idx); };

        const d20Quality = _diceState.d20Roll === 20 ? 'NAT 20! ★ (Relic Boon + Blessing)' : (_diceState.d20Roll >= 15 ? 'Boon! (+45 Au & Map)' : (_diceState.d20Roll === 1 ? 'NAT 1! 💀 (Shade Hunt + 2× Score)' : (_diceState.d20Roll <= 7 ? 'Hardscrabble (Rations)' : 'Adventurer (+15 Au)')));
        setTxt('ryod-d20-display', `🎲 d20: ${_diceState.d20Roll} ${d20Quality}`);

        const titleIn = document.getElementById('ryod-custom-title');
        if (titleIn && document.activeElement !== titleIn) titleIn.value = _diceState.customTitle || '';
        const nemIn = document.getElementById('ryod-custom-nemesis');
        if (nemIn && document.activeElement !== nemIn) nemIn.value = _diceState.customNemesisName || '';

        _modalEl.querySelectorAll('.ryod-preset-pill').forEach(btn => {
            const pid = btn.getAttribute('data-preset-id');
            const p = STAKES_PRESETS.find(x => x.id === pid);
            const active = p && _diceState.goalDepth === p.goalDepth && _diceState.progressionMode === p.progressionMode && _diceState.difficulty === p.difficulty && Boolean(_diceState.beatitude) === Boolean(p.beatitude);
            btn.classList.toggle('active', Boolean(active));
        });

        setSel('ryod-select-biome', _diceState.biomeIdx);
        setSel('ryod-select-bestiary', _diceState.bestiaryIdx);
        setSel('ryod-select-story', _diceState.storyIdx);
        setSel('ryod-select-hero', _diceState.heroIdx);
        setSel('ryod-select-discipline', _diceState.disciplineIdx);
        setSel('ryod-select-mutator', _diceState.mutatorIdx);

        const layoutLabels = { classic: 'Classic Rooms', caverns: 'Cavern Halls', labyrinth: 'Dense Vaults', arena: 'Boss Arenas', cathedral: 'Twin Nave', clockwork: 'Clockwork Ring', magma_islands: 'Magma Islands' };
        setTxt('btn-ryod-cycle-layout', layoutLabels[_diceState.mapLayout] || 'Classic Rooms');
        setTxt('btn-ryod-toggle-town', _diceState.hasTown ? 'Town: ON' : 'Town: OFF');

        const facSpec = lists.bestiaries[_diceState.bestiaryIdx] || {};
        const resolvedFac = lists.bestiaries.find(f => f.id === bp.resolvedBestiary);
        setTxt('ryod-desc-bestiary', facSpec.id === 'theme_matched' ? `Auto: ${cleanLabel((resolvedFac && resolvedFac.label) || bp.resolvedBestiary)}` : cleanLabel(facSpec.desc || '3D Monster Cohort'));
        setTxt('btn-ryod-toggle-allies', _diceState.captiveAllies ? 'Allies: ON' : 'Allies: OFF');

        const story = lists.stories[_diceState.storyIdx] || {};
        setTxt('ryod-desc-story', `Boss: ${(story.nemesis && story.nemesis.name) || bp.nemesisName} • ${cleanLabel(story.goalItemName || bp.goalItemName)}`);
        const vicLabels = { boss_kill: 'Slay Boss', ascension: 'Relic Heist', relic_ascent: 'Relic Ascent', three_runes: '3 Runes + Boss' };
        setTxt('btn-ryod-toggle-victory', vicLabels[_diceState.victoryMode] || 'Slay Boss');

        const hero = lists.heroes[_diceState.heroIdx] || {};
        const disc = ( getPool() && getPool().POWER_DISCIPLINES && getPool().POWER_DISCIPLINES[bp.resolvedDiscipline] ) || { verbLabel: 'Power', resourceLabel: 'MANA' };
        const powerName = (hero.innatePower && hero.innatePower.name) || disc.verbLabel;
        setTxt('ryod-desc-hero', `[m] ${cleanLabel(powerName)} • ${disc.resourceLabel || 'MANA'}`);
        const petId = lists.pets[_diceState.petIdx] || 'war_hound';
        const petSpec = lists.petSpecs[petId];
        setTxt('btn-ryod-cycle-pet', petId === 'none' ? 'Solo' : cleanLabel(petSpec ? String(petSpec.label).split('(')[0] : petId));

        const progLabels = { hybrid: 'Hybrid XP+Gear', xp: 'Classic XP', brogue_item: 'Brogue Gear-Only' };
        setTxt('btn-ryod-cycle-prog', progLabels[_diceState.progressionMode] || 'Hybrid XP+Gear');
        setTxt('btn-ryod-toggle-beatitude', _diceState.beatitude ? 'Altars: ON' : 'Altars: OFF');

        const mutSpec = lists.mutators[_diceState.mutatorIdx] || {};
        setTxt('ryod-desc-mutator', cleanLabel(mutSpec.desc || 'Standard tactical rules'));
        setTxt('btn-ryod-cycle-depth', `${_diceState.goalDepth} Floors`);
        const diffLabels = { story: 'Story 0.7x', standard: 'Standard 1.0x', nightmare: 'Nightmare 1.35x' };
        setTxt('btn-ryod-cycle-diff', diffLabels[_diceState.difficulty] || 'Standard');

        ['biome', 'bestiary', 'story', 'hero', 'discipline', 'mutator'].forEach(slot => {
            const card = document.getElementById(`ryod-card-${slot}`);
            const btn = _modalEl.querySelector(`[data-lock-die="${slot}"]`);
            const isLocked = Boolean(_diceState.locks[slot]);
            if (card) card.classList.toggle('locked', isLocked);
            if (btn) {
                btn.classList.toggle('locked', isLocked);
                btn.textContent = isLocked ? 'Locked' : 'Keep';
            }
        });

        const mutLabelMap = {};
        (lists.mutators || []).forEach(m => {
            if (m && m.id) mutLabelMap[m.id] = cleanLabel(String(m.label || m.id).replace(/\s*\([^)]*\)/g, ''));
        });
        const activeMuts = Array.isArray(_diceState.mutators) ? _diceState.mutators : [];
        const twistSummary = activeMuts.length > 0
            ? activeMuts.map(id => mutLabelMap[id] || id).join(' + ')
            : cleanLabel(mutSpec.label ? String(mutSpec.label).split('(')[0] : 'Balanced');

        // Zone 1: Highlight active Arcade Adventure or Flagship Story Module if matching
        _modalEl.querySelectorAll('.ryod-adv-card').forEach(card => {
            const advId = card.getAttribute('data-arcade-adv');
            card.classList.toggle('active', Boolean(_activeArcadeAdvId && advId === _activeArcadeAdvId));
        });
        _modalEl.querySelectorAll('[data-story-module]').forEach(card => {
            card.classList.toggle('active', Boolean(_diceState.storyModuleId && card.getAttribute('data-story-module') === _diceState.storyModuleId));
        });

        // Zone 2: Sync 3-Pick Toybox pills & twist cap counter
        const curBiomeId = (lists.biomes[_diceState.biomeIdx] || {}).id;
        _modalEl.querySelectorAll('[data-pick-biome]').forEach(btn => {
            btn.classList.toggle('active', btn.getAttribute('data-pick-biome') === curBiomeId);
        });
        const curHeroId = (lists.heroes[_diceState.heroIdx] || {}).id;
        _modalEl.querySelectorAll('[data-pick-hero]').forEach(btn => {
            btn.classList.toggle('active', btn.getAttribute('data-pick-hero') === curHeroId);
        });
        _modalEl.querySelectorAll('[data-toggle-mutator]').forEach(btn => {
            btn.classList.toggle('active', activeMuts.includes(btn.getAttribute('data-toggle-mutator')));
        });
        setTxt('ryod-twist-count', `(${activeMuts.length}/3)`);

        const curBiome = lists.biomes[_diceState.biomeIdx] || {};
        setTxt('ryod-preview-title', cleanLabel(bp.title || 'The Shattered Covenant'));
        setTxt('ryod-preview-hash', `${bp.ryodHash} • #${bp.seed}`);
        const heroDisplay = cleanLabel(hero.roleName || hero.label || hero.id);
        const petDisplay = petId === 'none' ? 'Solo' : cleanLabel(petSpec ? String(petSpec.label).split('(')[0] : petId);
        setTxt('ryod-man-hero', `${heroDisplay} • ${petDisplay}`);
        setTxt('ryod-man-realm', `${cleanLabel(String(curBiome.label || bp.biome || 'Obsidian').replace(/\s*\([^)]*\)/g, ''))} • ${bp.goalDepth || 15}F${bp.hasTown ? ' + Town' : ''}`);
        setTxt('ryod-man-nemesis', cleanLabel((story.nemesis && story.nemesis.name) || bp.nemesisName || 'Preceptor Malakor'));
        setTxt('ryod-man-keeper', `${cleanLabel(bp.goalItemName || (story && story.goalItemName) || 'Mythic Relic')} • ${cleanLabel(disc.verbLabel || bp.resolvedDiscipline || 'Martial')}`);
        setTxt('ryod-preview-premise', cleanLabel(bp.elderRumor || bp.subtitle || ''));
        setTxt('ryod-avatar-badge', cleanLabel(AVATAR_BADGES_UI[hero.id] || `Mortal Origin: ${heroDisplay} • [B] Boons, [m] ${cleanLabel(powerName)}`));
        const activePacts = Array.isArray(_diceState.pacts) ? _diceState.pacts : [];
        _modalEl.querySelectorAll('[data-toggle-pact]').forEach(btn => {
            btn.classList.toggle('active', activePacts.includes(btn.getAttribute('data-toggle-pact')));
        });
        const heatVal = bp.pactHeat || 0;
        const heatMult = bp.heatMultiplier || Number((1 + heatVal * 0.15).toFixed(2));
        setTxt('ryod-heat-summary', `Devil Pacts (${activePacts.length}) & Heat ${heatVal} • ${heatMult.toFixed(2)}x Score`);
        setTxt('ryod-man-stakes', `${twistSummary}${activePacts.length ? ` • Heat ${heatVal} (${heatMult.toFixed(2)}x)` : ''}`);
        setTxt('btn-ryod-toggle-bones', _diceState.bonesEnabled ? 'Bones Ghosts: ON' : 'Bones Ghosts: OFF');
        setTxt('btn-ryod-launch', `Embark (${bp.goalDepth || 15}F)`);

        renderSavedShelf();
    }

    async function renderLegendsDrawer() {
        if (typeof document === 'undefined') return;
        const tEl = document.getElementById('ryod-trophy-shelf');
        if (tEl) {
            const trophies = loadTrophies();
            tEl.textContent = `Trophies (${trophies.length}/8): ${trophies.length ? trophies.join(', ') : 'None unlocked yet'}`;
        }
        const bEl = document.getElementById('ryod-daily-board');
        if (bEl) {
            const data = await fetchDailyLeaderboard();
            const rows = (data && Array.isArray(data.entries)) ? data.entries.slice(0, 5) : [];
            bEl.textContent = rows.length
                ? rows.map((e, i) => `#${i + 1} ${e.heroName} — ${e.score} pts (Heat ${e.pactHeat}, DL${e.depth}${e.winner ? ' ★' : ''})`).join(' | ')
                : 'No runs recorded yet today — be the first Champion!';
        }
    }

    function renderSavedShelf() {
        const shelfEl = typeof document !== 'undefined' && document.getElementById('ryod-saved-shelf');
        if (!shelfEl) return;
        loadSavedLibrary();
        if (_savedLibrary.length === 0) {
            shelfEl.innerHTML = '';
            return;
        }
        // # ROOT-CAUSE: Remove residual pin emoji from saved shelf button label so it matches Wave 7 chrome.
        shelfEl.innerHTML = _savedLibrary.slice(0, 3).map((b, idx) =>
            `<button type="button" class="ryod-btn-outline" data-load-lib-idx="${idx}" title="Load pinned blueprint ${esc(cleanLabel(b.title))} (${esc(b.ryodHash)})">${esc(cleanLabel(b.title).slice(0, 14))}</button>`
        ).join('');
        shelfEl.querySelectorAll('[data-load-lib-idx]').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = Number(btn.getAttribute('data-load-lib-idx'));
                const target = _savedLibrary[idx];
                if (target) {
                    syncDiceStateFromBlueprint(target);
                    applyBlueprintToRuntime(target);
                    renderDiceUI();
                    setStatus(`✓ Loaded "${target.title}"`);
                }
            });
        });
    }

    async function persistBlueprintToServer(bp, charName = 'Adventurer') {
        if (!bp) return bp;
        try {
            const res = await fetch('/api/ryod/blueprint', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ saveName: charName, ryodConfig: bp })
            });
            if (res.ok) {
                const data = await res.json();
                if (data && data.blueprint) {
                    applyBlueprintToRuntime(data.blueprint);
                    return data.blueprint;
                }
            }
        } catch (_) {}
        return bp;
    }

    function launchRyodAdventure(bp, instantRandom = true) {
        const activeBp = applyBlueprintToRuntime(bp || _currentBlueprint || initDefaultBlueprint());
        close();
        const heroSlug = String((activeBp && activeBp.heroOrigin) || 'Hero').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'Hero';
        const hashSuffix = String((activeBp && activeBp.ryodHash) || 'RYOD').replace(/^RYOD[-_]/i, '').slice(0, 4);
        const randTag = Math.floor(100 + Math.random() * 900);
        const slotName = `${heroSlug}_${hashSuffix}_${randTag}`;
        persistBlueprintToServer(activeBp, slotName).catch(() => {});
        if (typeof window !== 'undefined' && window.__app && typeof window.__app.startNewRyodGame === 'function') {
            window.__app.startNewRyodGame(slotName, activeBp, instantRandom);
        }
    }

    function bindModalEvents(overlay) {
        let _renderHallDrawerFn = null;
        const switchTab = (tabId) => {
            if (!tabId) return;
            overlay.querySelectorAll('[data-ryod-tab]').forEach(btn => {
                const active = btn.getAttribute('data-ryod-tab') === tabId;
                btn.classList.toggle('active', active);
                btn.setAttribute('aria-selected', active ? 'true' : 'false');
            });
            overlay.querySelectorAll('[data-ryod-panel]').forEach(panel => {
                panel.classList.toggle('active', panel.getAttribute('data-ryod-panel') === tabId);
            });
            if (tabId === 'chronicles') {
                renderLegendsDrawer().catch(() => {});
                if (typeof _renderHallDrawerFn === 'function') _renderHallDrawerFn();
            }
        };

        overlay.querySelectorAll('[data-ryod-tab]').forEach(btn => {
            btn.addEventListener('click', () => {
                playDiceSfx();
                switchTab(btn.getAttribute('data-ryod-tab'));
            });
        });

        const custBtn = overlay.querySelector('#btn-ryod-customize');
        if (custBtn) {
            custBtn.addEventListener('click', () => {
                playDiceSfx();
                switchTab('configure');
            });
        }

        const blitzBtn = overlay.querySelector('#btn-ryod-daily-blitz');
        if (blitzBtn) {
            blitzBtn.addEventListener('click', () => launchDailyBlitz());
        }

        overlay.querySelectorAll('[data-story-module]').forEach(card => {
            const modId = card.getAttribute('data-story-module');
            card.addEventListener('click', (e) => {
                if (e && e.target && e.target.closest && e.target.closest('[data-play-story]')) return;
                if (modId) applyStoryModule(modId, false);
            });
            card.addEventListener('dblclick', () => {
                if (modId) applyStoryModule(modId, true);
            });
            card.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (modId) applyStoryModule(modId, false);
                }
            });
        });
        overlay.querySelectorAll('[data-play-story]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (e) e.stopPropagation();
                const modId = btn.getAttribute('data-play-story');
                if (modId) applyStoryModule(modId, true);
            });
        });

        overlay.querySelectorAll('[data-arcade-adv]').forEach(card => {
            const advId = card.getAttribute('data-arcade-adv');
            card.addEventListener('click', (e) => {
                if (e && e.target && e.target.closest && e.target.closest('[data-play-adv]')) return;
                if (advId) applyArcadeAdventure(advId, false);
            });
            card.addEventListener('dblclick', () => {
                if (advId) applyArcadeAdventure(advId, true);
            });
            card.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (advId) applyArcadeAdventure(advId, false);
                }
            });
        });
        overlay.querySelectorAll('[data-play-adv]').forEach(btn => {
            btn.addEventListener('click', (e) => {
                if (e) e.stopPropagation();
                const advId = btn.getAttribute('data-play-adv');
                if (advId) applyArcadeAdventure(advId, true);
            });
        });

        overlay.querySelectorAll('[data-pick-biome]').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = Number(btn.getAttribute('data-pick-idx'));
                if (!Number.isNaN(idx) && idx >= 0) {
                    _activeArcadeAdvId = null;
                    _diceState.biomeIdx = idx;
                    playDiceSfx();
                    recompileFromDice();
                }
            });
        });

        overlay.querySelectorAll('[data-pick-hero]').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = Number(btn.getAttribute('data-pick-idx'));
                if (!Number.isNaN(idx) && idx >= 0) {
                    _activeArcadeAdvId = null;
                    _diceState.heroIdx = idx;
                    playDiceSfx();
                    recompileFromDice();
                }
            });
        });

        overlay.querySelectorAll('[data-toggle-mutator]').forEach(btn => {
            btn.addEventListener('click', () => {
                const mutId = btn.getAttribute('data-toggle-mutator');
                if (!mutId) return;
                _activeArcadeAdvId = null;
                const cur = Array.isArray(_diceState.mutators) ? _diceState.mutators.slice() : [];
                const existingIdx = cur.indexOf(mutId);
                if (existingIdx >= 0) {
                    cur.splice(existingIdx, 1);
                } else {
                    if (cur.length >= 3) {
                        setStatus('⚠️ Max 3 Wild Twists can be stacked at once (clear or untoggle one first).');
                        return;
                    }
                    cur.push(mutId);
                    if (mutId === 'boss_rush' && _diceState.goalDepth === 15) {
                        _diceState.goalDepth = 8;
                    }
                }
                _diceState.mutators = cur;
                const lists = getLists();
                const primId = cur[0] || 'balanced';
                const mIdx = lists.mutators.findIndex(m => m.id === primId);
                if (mIdx >= 0) _diceState.mutatorIdx = mIdx;
                playDiceSfx();
                recompileFromDice();
            });
        });

        const clearMutBtn = overlay.querySelector('#btn-ryod-clear-mutators');
        if (clearMutBtn) {
            clearMutBtn.addEventListener('click', () => {
                _activeArcadeAdvId = null;
                _diceState.mutators = [];
                const lists = getLists();
                const balIdx = lists.mutators.findIndex(m => m.id === 'balanced');
                if (balIdx >= 0) _diceState.mutatorIdx = balIdx;
                playDiceSfx();
                recompileFromDice();
                setStatus('Cleared active Wild Twists.');
            });
        }

        overlay.querySelectorAll('[data-masterwork]').forEach(btn => {
            btn.addEventListener('click', () => {
                _activeArcadeAdvId = null;
                const presetId = btn.getAttribute('data-masterwork');
                applyMasterworkPreset(presetId);
                overlay.querySelectorAll('[data-masterwork]').forEach(b => b.classList.toggle('active', b === btn));
            });
        });

        overlay.querySelectorAll('.ryod-preset-pill').forEach(btn => {
            btn.addEventListener('click', () => {
                const presetId = btn.getAttribute('data-preset-id');
                const p = STAKES_PRESETS.find(x => x.id === presetId);
                if (p) {
                    _diceState.goalDepth = p.goalDepth;
                    _diceState.progressionMode = p.progressionMode;
                    _diceState.difficulty = p.difficulty;
                    _diceState.beatitude = p.beatitude;
                    _diceState.captiveAllies = p.captiveAllies;
                    if (p.godMode) {
                        const lists = getLists();
                        const gIdx = lists.mutators.findIndex(m => m.id === 'god_sandbox');
                        if (gIdx >= 0) _diceState.mutatorIdx = gIdx;
                    }
                    playDiceSfx();
                    recompileFromDice();
                    setStatus(`Stakes preset: ${p.label}`);
                }
            });
        });

        const titleIn = overlay.querySelector('#ryod-custom-title');
        if (titleIn) {
            titleIn.addEventListener('input', () => {
                _diceState.customTitle = titleIn.value.trim();
                recompileFromDice();
            });
        }

        const nemIn = overlay.querySelector('#ryod-custom-nemesis');
        if (nemIn) {
            nemIn.addEventListener('input', () => {
                _diceState.customNemesisName = nemIn.value.trim();
                recompileFromDice();
            });
        }

        overlay.querySelectorAll('[data-roll-die]').forEach(el => {
            el.addEventListener('click', () => rollSingleDie(el.getAttribute('data-roll-die')));
        });

        overlay.querySelectorAll('[data-step-die]').forEach(btn => {
            btn.addEventListener('click', () => {
                const slot = btn.getAttribute('data-step-die');
                const dir = Number(btn.getAttribute('data-dir')) || 1;
                stepDie(slot, dir);
            });
        });

        overlay.querySelectorAll('[data-select-die]').forEach(sel => {
            sel.addEventListener('change', () => {
                const slot = sel.getAttribute('data-select-die');
                const val = Number(sel.value) || 0;
                _activeArcadeAdvId = null;
                if (slot === 'biome') _diceState.biomeIdx = val;
                else if (slot === 'bestiary') _diceState.bestiaryIdx = val;
                else if (slot === 'story') _diceState.storyIdx = val;
                else if (slot === 'hero') _diceState.heroIdx = val;
                else if (slot === 'discipline') _diceState.disciplineIdx = val;
                else if (slot === 'mutator') {
                    _diceState.mutatorIdx = val;
                    const lists = getLists();
                    const chosenMut = lists.mutators[val];
                    _diceState.mutators = chosenMut && chosenMut.id !== 'balanced' ? [chosenMut.id] : [];
                }
                playDiceSfx();
                recompileFromDice();
            });
        });

        overlay.querySelectorAll('[data-lock-die]').forEach(btn => {
            btn.addEventListener('click', () => {
                const slot = btn.getAttribute('data-lock-die');
                _diceState.locks[slot] = !_diceState.locks[slot];
                playDiceSfx();
                renderDiceUI();
            });
        });

        const d20Btn = overlay.querySelector('#ryod-d20-display');
        if (d20Btn) {
            d20Btn.addEventListener('click', () => {
                _diceState.d20Roll = Math.floor(Math.random() * 20) + 1;
                triggerRollAnimation();
                recompileFromDice();
            });
        }

        const layoutBtn = overlay.querySelector('#btn-ryod-cycle-layout');
        if (layoutBtn) {
            layoutBtn.addEventListener('click', () => {
                const layouts = ['classic', 'caverns', 'labyrinth', 'arena', 'cathedral', 'clockwork', 'magma_islands'];
                const idx = (layouts.indexOf(_diceState.mapLayout) + 1) % layouts.length;
                _diceState.mapLayout = layouts[idx];
                playDiceSfx();
                recompileFromDice();
            });
        }

        const townBtn = overlay.querySelector('#btn-ryod-toggle-town');
        if (townBtn) {
            townBtn.addEventListener('click', () => {
                _diceState.hasTown = !_diceState.hasTown;
                playDiceSfx();
                recompileFromDice();
            });
        }

        const alliesBtn = overlay.querySelector('#btn-ryod-toggle-allies');
        if (alliesBtn) {
            alliesBtn.addEventListener('click', () => {
                _diceState.captiveAllies = !_diceState.captiveAllies;
                playDiceSfx();
                recompileFromDice();
            });
        }

        const vicBtn = overlay.querySelector('#btn-ryod-toggle-victory');
        if (vicBtn) {
            vicBtn.addEventListener('click', () => {
                const modes = ['boss_kill', 'ascension', 'relic_ascent', 'three_runes'];
                _diceState.victoryMode = modes[(modes.indexOf(_diceState.victoryMode) + 1) % modes.length];
                playDiceSfx();
                recompileFromDice();
            });
        }

        const petBtn = overlay.querySelector('#btn-ryod-cycle-pet');
        if (petBtn) {
            petBtn.addEventListener('click', () => {
                const lists = getLists();
                _diceState.petIdx = (_diceState.petIdx + 1) % lists.pets.length;
                playDiceSfx();
                recompileFromDice();
            });
        }

        const progBtn = overlay.querySelector('#btn-ryod-cycle-prog');
        if (progBtn) {
            progBtn.addEventListener('click', () => {
                const progs = ['hybrid', 'xp', 'brogue_item'];
                _diceState.progressionMode = progs[(progs.indexOf(_diceState.progressionMode) + 1) % progs.length];
                playDiceSfx();
                recompileFromDice();
            });
        }

        const beatBtn = overlay.querySelector('#btn-ryod-toggle-beatitude');
        if (beatBtn) {
            beatBtn.addEventListener('click', () => {
                _diceState.beatitude = !_diceState.beatitude;
                playDiceSfx();
                recompileFromDice();
            });
        }

        const depthBtn = overlay.querySelector('#btn-ryod-cycle-depth');
        if (depthBtn) {
            depthBtn.addEventListener('click', () => {
                const depths = [8, 10, 15, 25];
                const curIdx = depths.indexOf(_diceState.goalDepth);
                _diceState.goalDepth = depths[(curIdx >= 0 ? curIdx + 1 : 0) % depths.length];
                playDiceSfx();
                recompileFromDice();
            });
        }

        const diffBtn = overlay.querySelector('#btn-ryod-cycle-diff');
        if (diffBtn) {
            diffBtn.addEventListener('click', () => {
                const diffs = ['story', 'standard', 'nightmare'];
                _diceState.difficulty = diffs[(diffs.indexOf(_diceState.difficulty) + 1) % diffs.length];
                playDiceSfx();
                recompileFromDice();
            });
        }

        const closeBtn = overlay.querySelector('#btn-ryod-close');
        if (closeBtn) closeBtn.addEventListener('click', () => close());

        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) close();
        });

        const getFocusableControls = () => Array.from(
            overlay.querySelectorAll('button:not(:disabled), select:not(:disabled), input:not([type="hidden"]):not(:disabled), summary, [role="button"][tabindex="0"]')
        ).filter((el) => {
            if (el.offsetParent === null) return false;
            const closedDetails = el.closest('details:not([open])');
            if (closedDetails && el.tagName !== 'SUMMARY') return false;
            return true;
        });

        const moveFocusBy = (delta) => {
            const list = getFocusableControls();
            if (!list.length) return;
            const idx = list.indexOf(document.activeElement);
            const nextIdx = idx === -1 ? (delta > 0 ? 0 : list.length - 1) : (idx + delta + list.length) % list.length;
            const target = list[nextIdx];
            if (target && typeof target.focus === 'function') {
                target.focus({ preventScroll: true });
                if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'nearest' });
            }
        };

        const handleOverlayKey = (e) => {
            if (!isOpen()) return;
            const tag = e.target && e.target.tagName;
            const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
            const isBareBacktick = e.key === '`' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey;
            if (!inField && (e.key === 'Escape' || isBareBacktick)) {
                e.preventDefault();
                e.stopPropagation();
                close();
                return;
            }
            if (!inField && (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowLeft')) {
                e.preventDefault();
                e.stopPropagation();
                moveFocusBy(e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1);
                return;
            }
            if (e.key === 'Enter' || e.key === ' ') {
                const lbl = e.target && e.target.closest ? e.target.closest('label[for="ryod-file-import"]') : null;
                if (lbl && importInput) {
                    e.preventDefault();
                    importInput.click();
                }
            }
        };
        overlay.addEventListener('keydown', handleOverlayKey);
        if (typeof window !== 'undefined' && !overlay._ryodWinKeyBound) {
            overlay._ryodWinKeyBound = true;
            window.addEventListener('keydown', (e) => {
                if (!isOpen()) return;
                if (overlay.contains(e.target)) return;
                const tag = e.target && e.target.tagName;
                if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
                if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
                    e.preventDefault();
                    moveFocusBy(e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1);
                }
            });
        }

        const rerollBtn = overlay.querySelector('#btn-ryod-reroll-spine');
        if (rerollBtn) {
            rerollBtn.addEventListener('click', () => {
                const promptEl = overlay.querySelector('#ryod-architect-prompt');
                const prompt = promptEl ? promptEl.value.trim() : '';
                const bp = rollAllUnlockedDice(prompt);
                if (bp) setStatus(`🎲 Rolled d20=${_diceState.d20Roll}: "${bp.title}"!`);
            });
        }

        const runAiWeave = async (prompt) => {
            if (!prompt) return rollAllUnlockedDice('');
            setStatus('🌌 Weaving bespoke dungeon world...');
            try {
                const res = await fetch('/api/ryod/weave', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ prompt, seed: _diceState.seed })
                });
                if (res.ok) {
                    const data = await res.json();
                    if (data && data.blueprint) {
                        syncDiceStateFromBlueprint(data.blueprint);
                        const bp = applyBlueprintToRuntime(data.blueprint);
                        renderDiceUI();
                        setStatus(`🌌 Woven (${data.source || 'ai'}): "${bp.title}"!`);
                        return bp;
                    }
                }
            } catch (_) {}
            const fallback = rollAllUnlockedDice(prompt);
            if (fallback) setStatus(`✨ Rolled "${fallback.title}"!`);
            return fallback;
        };

        const aiWeaveBtn = overlay.querySelector('#btn-ryod-ai-weave');
        const aiWeaveInput = overlay.querySelector('#ryod-weave-prompt');
        if (aiWeaveInput && aiWeaveBtn) {
            aiWeaveInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') { e.preventDefault(); aiWeaveBtn.click(); }
            });
        }
        if (aiWeaveBtn) {
            aiWeaveBtn.addEventListener('click', () => runAiWeave(aiWeaveInput ? aiWeaveInput.value.trim() : ''));
        }

        overlay.querySelectorAll('[data-toggle-pact]').forEach(btn => {
            btn.addEventListener('click', () => {
                const pid = btn.getAttribute('data-toggle-pact');
                const cur = Array.isArray(_diceState.pacts) ? _diceState.pacts.slice() : [];
                const idx = cur.indexOf(pid);
                if (idx >= 0) cur.splice(idx, 1);
                else cur.push(pid);
                _diceState.pacts = cur;
                playDiceSfx();
                recompileFromDice();
            });
        });

        const bonesBtn = overlay.querySelector('#btn-ryod-toggle-bones');
        if (bonesBtn) {
            bonesBtn.addEventListener('click', () => {
                _diceState.bonesEnabled = !_diceState.bonesEnabled;
                playDiceSfx();
                recompileFromDice();
            });
        }

        const legendsDrawer = overlay.querySelector('#ryod-legends-drawer');
        if (legendsDrawer) {
            legendsDrawer.addEventListener('toggle', () => {
                if (legendsDrawer.open) renderLegendsDrawer().catch(() => {});
            });
        }

        const hallDrawer = overlay.querySelector('#ryod-hall-drawer');
        const renderHallDrawer = () => {
            const hEl = overlay.querySelector('#ryod-hall-list');
            if (!hEl) return;
            const list = (typeof window !== 'undefined' && window.RyodStoryUI && typeof window.RyodStoryUI.loadHallOfWorlds === 'function')
                ? window.RyodStoryUI.loadHallOfWorlds() : [];
            if (!list.length) {
                hEl.textContent = 'No completed Chronicles yet — finish a run to record its epilogue here.';
                return;
            }
            hEl.innerHTML = list.slice(0, 8).map(it =>
                `<div class="ryod-hall-row">` +
                    `<span>${it.winner ? '[VICTORY]' : '[FALLEN]'} <strong>${esc(cleanLabel(it.title))}</strong> (${esc(it.legacyRank)} &bull; DL ${esc(it.depth)}/${esc(it.goalDepth)})</span>` +
                    `<button type="button" class="ryod-mini-btn" data-hall-seed="${esc(it.seed || '')}" data-hall-mod="${esc(it.storyModuleId || '')}">Replay</button>` +
                `</div>`
            ).join('');
            hEl.querySelectorAll('[data-hall-seed]').forEach(btn => {
                btn.onclick = () => {
                    const seed = Number(btn.getAttribute('data-hall-seed')) || undefined;
                    const modId = btn.getAttribute('data-hall-mod');
                    if (modId) {
                        const bp = applyStoryModule(modId, false);
                        if (bp && seed && getCompiler()) {
                            const updated = getCompiler().normalizeConfig({ ...bp, seed });
                            syncDiceStateFromBlueprint(updated);
                            applyBlueprintToRuntime(updated);
                            renderDiceUI();
                        }
                    } else if (seed) {
                        _diceState.seed = seed;
                        recompileFromDice();
                    }
                    setStatus(`Restored chronicle seed #${seed || _diceState.seed}`);
                };
            });
        };
        _renderHallDrawerFn = renderHallDrawer;
        if (hallDrawer) {
            hallDrawer.addEventListener('toggle', () => { if (hallDrawer.open) renderHallDrawer(); });
        }
        renderHallDrawer();

        const weaveBtn = overlay.querySelector('#btn-ryod-weave-prompt');
        const promptInput = overlay.querySelector('#ryod-architect-prompt');
        if (promptInput && weaveBtn) {
            promptInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    weaveBtn.click();
                }
            });
        }
        if (weaveBtn) {
            weaveBtn.addEventListener('click', async () => {
                const promptEl = overlay.querySelector('#ryod-architect-prompt');
                const prompt = promptEl ? promptEl.value.trim() : '';
                await runAiWeave(prompt);
            });
        }

        const quickDropBtn = overlay.querySelector('#btn-ryod-quick-dropin');
        if (quickDropBtn) {
            quickDropBtn.addEventListener('click', () => {
                const promptEl = overlay.querySelector('#ryod-architect-prompt');
                const prompt = promptEl ? promptEl.value.trim() : '';
                const bp = rollAllUnlockedDice(prompt);
                launchRyodAdventure(bp, true);
            });
        }

        const launchBtn = overlay.querySelector('#btn-ryod-launch');
        if (launchBtn) {
            launchBtn.addEventListener('click', () => {
                const bp = recompileFromDice();
                launchRyodAdventure(bp, true);
            });
        }

        const pinBtn = overlay.querySelector('#btn-ryod-save-lib');
        if (pinBtn) {
            pinBtn.addEventListener('click', () => {
                const bp = recompileFromDice();
                saveBlueprintToLibrary(bp);
                renderSavedShelf();
                setStatus(`📌 Pinned "${bp.title}"!`);
            });
        }

        const exportBtn = overlay.querySelector('#btn-ryod-export-json');
        if (exportBtn) {
            exportBtn.addEventListener('click', () => {
                const bp = recompileFromDice();
                downloadBlueprintJSON(bp);
                setStatus(`💾 Saved ${bp.ryodHash}.ryod.json`);
            });
        }

        const importInput = overlay.querySelector('#ryod-file-import');
        if (importInput) {
            importInput.addEventListener('change', async (e) => {
                const file = e.target.files && e.target.files[0];
                if (!file) return;
                try {
                    const text = await file.text();
                    const parsed = JSON.parse(text);
                    const rawBp = parsed.blueprint || parsed.ryodConfig || parsed;
                    const compiler = getCompiler();
                    const bp = compiler ? compiler.normalizeConfig(rawBp) : rawBp;
                    _hasImportedBlueprint = true;
                    syncDiceStateFromBlueprint(bp);
                    applyBlueprintToRuntime(bp);
                    saveBlueprintToLibrary(bp);
                    renderDiceUI();
                    setStatus(`📂 Loaded "${bp.title}"!`);
                } catch (_) {
                    setStatus(`❌ Invalid .ryod.json file`);
                }
                importInput.value = '';
            });
        }

        const linkBtn = overlay.querySelector('#btn-ryod-copy-link');
        if (linkBtn) {
            linkBtn.addEventListener('click', () => {
                const bp = recompileFromDice();
                const compiler = getCompiler();
                if (!compiler) return;
                const code = compiler.encodePermalink(bp);
                const url = `${window.location.origin}${window.location.pathname}?realm=ryod&bp=${code}`;
                if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                    navigator.clipboard.writeText(url).catch(() => {});
                }
                setStatus(`🔗 Permalink Copied!`);
            });
        }
    }

    function applyStoryModule(modId, autoLaunch = false) {
        const compiler = getCompiler();
        const mod = (typeof window !== 'undefined' && window.RyodStoryBibles && typeof window.RyodStoryBibles.getFlagshipModule === 'function')
            ? window.RyodStoryBibles.getFlagshipModule(modId) : null;
        if (!compiler || !mod) return null;
        const ov = mod.blueprintOverrides || {};
        const sb = mod.storyBible || mod;
        const bp = compiler.normalizeConfig({
            ...ov,
            customTitle: mod.title,
            customNemesisName: sb.nemesis && sb.nemesis.name,
            storyModuleId: mod.id,
            storyBible: sb
        });
        _activeArcadeAdvId = null;
        _hasImportedBlueprint = true;
        syncDiceStateFromBlueprint(bp);
        applyBlueprintToRuntime(bp);
        renderDiceUI();
        setStatus(`📖 Story Module Loaded: "${bp.title}"!`);
        if (autoLaunch) launchRyodAdventure(bp, true);
        return bp;
    }

    function applyArcadeAdventure(advId, autoLaunch = false) {
        const compiler = getCompiler();
        if (!compiler || !Array.isArray(compiler.ARCADE_ADVENTURES)) return null;
        const preset = compiler.ARCADE_ADVENTURES.find(a => a.id === advId);
        if (!preset) return null;
        const cfg = { ...preset, customTitle: preset.customTitle || preset.title };
        const bp = compiler.normalizeConfig(cfg);
        _activeArcadeAdvId = advId;
        _hasImportedBlueprint = true;
        syncDiceStateFromBlueprint(bp);
        applyBlueprintToRuntime(bp);
        renderDiceUI();
        setStatus(`⚡ Loaded "${bp.title}"!`);
        if (autoLaunch) launchRyodAdventure(bp, true);
        return bp;
    }

    function launchDailyBlitz(dateStr) {
        const compiler = getCompiler();
        if (!compiler || typeof compiler.rollDailyBlitzBlueprint !== 'function') return null;
        const bp = compiler.rollDailyBlitzBlueprint(dateStr);
        _activeArcadeAdvId = null;
        _hasImportedBlueprint = true;
        syncDiceStateFromBlueprint(bp);
        applyBlueprintToRuntime(bp);
        renderDiceUI();
        setStatus(`📅 Daily Blitz Ready: "${bp.title}"!`);
        launchRyodAdventure(bp, true);
        return bp;
    }

    function applyMasterworkPreset(presetId) {
        const compiler = getCompiler();
        if (!compiler || !compiler.MASTERWORK_PRESETS) return null;
        const preset = compiler.MASTERWORK_PRESETS.find(p => p.id === presetId);
        if (!preset) return null;
        const bp = compiler.normalizeConfig(preset);
        _activeArcadeAdvId = null;
        _hasImportedBlueprint = true;
        syncDiceStateFromBlueprint(bp);
        applyBlueprintToRuntime(bp);
        renderDiceUI();
        setStatus(`✨ Preset Loaded: "${bp.title}"!`);
        return bp;
    }

    function downloadBlueprintJSON(bp) {
        const target = bp || _currentBlueprint || initDefaultBlueprint();
        if (!target || typeof document === 'undefined') return;
        const slug = String(target.title || 'custom_realm').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 36);
        const blob = new Blob([JSON.stringify(target, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${slug}_${target.ryodHash || 'ryod'}.ryod.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1500);
    }

    function open(opts = {}) {
        const modal = buildModalDOM();
        if (!modal) return;
        if (typeof document !== 'undefined') _lastFocusedEl = document.activeElement;
        if (opts.forceReroll || !_currentBlueprint) {
            rollAllUnlockedDice();
        } else {
            renderDiceUI();
        }
        modal.classList.remove('hidden');
        const focusInitial = () => {
            if (!isOpen()) return;
            const target = modal.querySelector('#btn-ryod-daily-blitz') || modal.querySelector('button:not(:disabled)');
            if (target && typeof target.focus === 'function') target.focus({ preventScroll: true });
        };
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(focusInitial);
        else focusInitial();
    }

    function close() {
        if (_modalEl) _modalEl.classList.add('hidden');
        if (_lastFocusedEl && _lastFocusedEl.isConnected && typeof _lastFocusedEl.focus === 'function') {
            try { _lastFocusedEl.focus({ preventScroll: true }); } catch (_) {}
        }
        _lastFocusedEl = null;
    }

    function isOpen() {
        return Boolean(_modalEl && !_modalEl.classList.contains('hidden'));
    }

    function quickRandomizeAndLaunch() {
        const compiler = getCompiler();
        const seed = Math.floor(Math.random() * 899999) + 100000;
        const bp = compiler ? compiler.rollCoherentBlueprint({ seed }) : initDefaultBlueprint();
        syncDiceStateFromBlueprint(bp);
        return launchRyodAdventure(bp, true);
    }

    return {
        initDefaultBlueprint,
        getActiveBlueprint: () => _currentBlueprint || initDefaultBlueprint(),
        getCurrentBlueprint: () => _currentBlueprint || initDefaultBlueprint(),
        applyBlueprintToRuntime,
        persistBlueprintToServer,
        downloadBlueprintJSON,
        saveBlueprintToLibrary,
        loadSavedLibrary,
        rollAllUnlockedDice,
        rollSingleDie,
        open,
        close,
        isOpen,
        quickRandomizeAndLaunch,
        applyArcadeAdventure,
        applyStoryModule,
        launchDailyBlitz,
        applyMasterworkPreset,
        recordCompletedRun,
        fetchDailyLeaderboard,
        fetchBonesGhosts,
        MASTERWORK_PRESETS: (getCompiler() && getCompiler().MASTERWORK_PRESETS) || [],
        ARCADE_ADVENTURES: (getCompiler() && getCompiler().ARCADE_ADVENTURES) || []
    };
});
