/**
 * server/src/cartridges/ryod-systems.js
 *
 * Deterministic RYOD 4.0 ("The Chimera Architect") Signature Systems:
 * - Deterministic PRNG + Seed-scrambled Unidentified Item Appearances
 * - Elemental & Knockback Chemistry (Wildfire, Oil, Caustic Gas, Spore Mist, Frost Ice, Wall/Lava/Chasm slams)
 * - Mid-Run Chimera Aspect Boon Drafting (30 boons) & 8 Duo Synergies
 * - 4 True Dungeon Topologies (Caverns, Cathedral/Arena, Clockwork, Magma Islands) w/ BFS Connectivity
 * - 8 Set-Piece Micro-Vaults (Choice Pedestal, Alarm Wyrm Hoard, Mithril Forge, Devil Pact Chapel, etc.)
 * - Telegraphed Multi-Phase Bosses & 8 Monster Signature Traits
 * - 6 Rule-Breaking Playable Monster Avatars & Living Director (16 Real Xom Pranks, Rival, Pacts, Ghosts)
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        let V4 = null;
        let StoryEngine = null;
        try { V4 = require('./ryod-v4-content'); } catch (_) {}
        try { StoryEngine = require('./ryod-story-engine'); } catch (_) {}
        module.exports = factory(V4, StoryEngine);
    } else {
        root.RyodSystems = factory(root.RyodV4Content || null, root.RyodStoryEngine || null);
    }
})(typeof self !== 'undefined' ? self : this, function (V4, StoryEngine) {
    'use strict';

    const Content = V4 || {
        CHIMERA_BOONS: [], DUO_SYNERGIES: [], DEVIL_PACTS: [],
        ANVIL_BRANDS: [
            { id: 'flame', label: '🔥 Temper of Flame', brand: 'flame', suffix: 'of Flame', desc: '+2 Enchant, fire brand' },
            { id: 'frost', label: '❄️ Temper of Frost', brand: 'frost', suffix: 'of Frost', desc: '+2 Enchant, frost brand' },
            { id: 'lightning', label: '⚡ Temper of Lightning', brand: 'lightning', suffix: 'of Lightning', desc: '+2 Enchant, lightning brand' },
            { id: 'impact', label: '🔨 Temper of Impact', brand: 'impact', suffix: 'of Impact', desc: '+2 Enchant, knockback' }
        ],
        XOM_PRANKS: [], VAULT_TEMPLATES_V4: [], TROPHY_DEFS: []
    };

    const FEAT = Object.freeze({
        NONE: 0, FLOOR: 1, CLOSED_DOOR: 2, OPEN_DOOR: 3, UP_STAIR: 5, DOWN_STAIR: 6,
        SECRET_DOOR: 15, WALL: 21, PERM_WALL: 22, LAVA: 23, GRASS: 26, WATER: 28, DEEP_WATER: 29, SWAMP: 31, CHASM: 41,
        ALTAR: 43, FOUNTAIN: 44, TRAP: 45, ANVIL: 46, CAGE: 47, GAS_VENT: 48, RUNE_VAULT: 49
    });

    function isWalkable(feat) {
        return feat !== FEAT.NONE && feat !== FEAT.WALL && feat !== FEAT.PERM_WALL && feat !== FEAT.CLOSED_DOOR && feat !== FEAT.CHASM && feat !== FEAT.SECRET_DOOR;
    }

    function emitVfx(engine, kind, elem, ox, oy, tx, ty, r = 0) {
        if (engine && typeof engine._pushVfxEvent === 'function') {
            engine._pushVfxEvent(kind, elem, ox, oy, tx, ty, r);
        }
    }

    function getMapDims(engine) {
        const map = engine && engine.state && engine.state.map;
        const mapW = (engine && engine.MAP_W) || (map && map[0] ? map[0].length : 66);
        const mapH = (engine && engine.MAP_H) || (map ? map.length : 22);
        return { map, mapW, mapH };
    }

    function rngNextInt(engine, max) {
        if (max <= 0) return 0;
        if (engine && typeof engine.rand === 'function') return engine.rand(max);
        return Math.floor(Math.random() * max);
    }

    function isInnateFlyer(player) {
        if (!player) return false;
        const av = String(player.avatarId || '').toLowerCase();
        const race = String(player.race || '').toLowerCase();
        const st = String(player.activeStance || '').toLowerCase();
        return Boolean(
            av === 'dragon' || av === 'beholder' || st === 'suzaku' ||
            /dragon|beholder|avian|bird|tengu|sprite|fairy|fey|ethereal|ghost|wraith|spirit|suzaku/.test(race)
        );
    }

    function log(engine, msg, attr = 11) {
        if (!engine) return;
        if (typeof engine.addMessage === 'function') engine.addMessage(msg, attr);
        else if (typeof engine.logMsg === 'function') engine.logMsg(msg, attr);
        else if (typeof engine.pushMessage === 'function') engine.pushMessage(msg, attr);
    }

    function getCellFeat(map, x, y) {
        const row = map && map[y];
        const cell = row && row[x];
        if (cell == null) return FEAT.NONE;
        return typeof cell === 'object' ? cell.feat : cell;
    }

    function setCellFeat(map, x, y, feat, glyph, attr) {
        if (!map || !map[y] || map[y][x] == null) return;
        if (typeof map[y][x] === 'object') {
            map[y][x].feat = feat;
            if (glyph) map[y][x].glyph = glyph;
            if (attr != null) map[y][x].attr = attr;
        } else {
            map[y][x] = feat;
        }
    }

    function parseSeed(raw) {
        if (typeof raw === 'number' && !isNaN(raw)) return (raw >>> 0) || 0x59415344;
        const str = String(raw || '').trim();
        if (!str) return 0x59415344;
        const hexMatch = str.match(/^RYOD-([0-9a-fA-F]{1,8})$/i);
        if (hexMatch) return (parseInt(hexMatch[1], 16) >>> 0) || 0x59415344;
        if (/^\d+$/.test(str)) return (Number(str) >>> 0) || 0x59415344;
        let h = 0x811c9dc5 >>> 0;
        for (let i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 0x01000193) >>> 0;
        }
        return (h >>> 0) || 0x59415344;
    }

    function mixSeed(seed, salt) {
        const s = (Number(seed) >>> 0) || 0x59415344;
        const d = (Number(salt) >>> 0) || 0;
        let h = (s ^ Math.imul(d, 0x9E3779B9)) >>> 0;
        h = Math.imul(h ^ (h >>> 16), 0x85EBCA6B) >>> 0;
        h = Math.imul(h ^ (h >>> 13), 0xC2B2AE35) >>> 0;
        return ((h ^ (h >>> 16)) >>> 0) || 0x59415344;
    }

    function mulberry32(seed) {
        let s = (Number(seed) >>> 0) || 0x59415344;
        return function next() {
            s = (s + 0x6D2B79F5) >>> 0;
            let t = Math.imul(s ^ (s >>> 15), 1 | s);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    const POTION_APPEARANCES = ['ruby potion', 'emerald potion', 'sapphire potion', 'golden potion', 'milky potion', 'smoky potion', 'bubbling potion', 'viscous potion', 'effervescent potion', 'murky potion', 'cerulean potion', 'amber potion', 'violet potion', 'silver potion'];
    const SCROLL_APPEARANCES = ['scroll titled READ ME', 'scroll titled ZEMO', 'scroll titled FOOBAR', 'scroll titled ELBERETH', 'scroll titled XYZZY', 'scroll titled TEMPLE', 'scroll titled KLAATU', 'scroll titled BARADA', 'scroll titled NIKTO', 'scroll titled DAI SHI', 'scroll titled YENDOR', 'scroll titled PRATYAHARA'];
    const WAND_APPEARANCES = ['oak wand', 'ebony wand', 'willow wand', 'bone wand', 'copper wand', 'silver wand', 'crystal wand', 'iron wand', 'glass wand', 'brass wand', 'yew wand', 'leaden wand'];

    function shuffle(arr, rng) {
        const a = arr.slice();
        for (let i = a.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
        }
        return a;
    }

    function buildAppearanceMap(seed) {
        const rng = mulberry32(seed);
        return {
            potions: shuffle(POTION_APPEARANCES, rng),
            scrolls: shuffle(SCROLL_APPEARANCES, rng),
            wands: shuffle(WAND_APPEARANCES, rng),
            nameToAppearance: {},
            appearanceToName: {}
        };
    }

    function getDisplayItemName(item, state) {
        if (!item || !item.name) return 'nothing';
        const appMap = state && state.appearanceMap;
        const idTypes = (state && state.identifiedTypes) || {};
        if (!appMap || item.identified || idTypes[item.name] || item.isGoalArtifact || item.isRelic) return item.name;
        const kind = String(item.kind || '').toLowerCase();
        if (kind !== 'potion' && kind !== 'scroll' && kind !== 'wand') return item.name;
        if (!appMap.nameToAppearance[item.name]) {
            const pool = kind === 'potion' ? appMap.potions : (kind === 'scroll' ? appMap.scrolls : appMap.wands);
            const usedOfKind = Object.keys(appMap.nameToAppearance).filter(k => (appMap.nameToAppearance[k] || '').includes(kind)).length;
            const app = pool[usedOfKind % pool.length];
            appMap.nameToAppearance[item.name] = app;
            appMap.appearanceToName[app] = item.name;
        }
        return appMap.nameToAppearance[item.name] || item.name;
    }

    function identifyItemType(state, itemName) {
        if (!state || !itemName) return;
        state.identifiedTypes = state.identifiedTypes || {};
        state.identifiedTypes[itemName] = true;
        if (state.player && Array.isArray(state.player.inventory)) {
            for (const it of state.player.inventory) {
                if (it && it.name === itemName) it.identified = true;
            }
        }
    }

    const SONGS = {
        sharpness: { id: 'sharpness', name: 'Song of Sharpness', desc: '+Crit Penetration (scales w/ Resonance)', pwCost: 1 },
        silence: { id: 'silence', name: 'Song of Silence', desc: '+Stealth / muffled footsteps', pwCost: 1 },
        staying: { id: 'staying', name: 'Song of Staying', desc: '+AC & physical fortitude (scales w/ Resonance)', pwCost: 1 },
        slaying: { id: 'slaying', name: 'Song of Slaying', desc: '+Melee & Ranged dmg (scales w/ Resonance)', pwCost: 1 }
    };

    const STANCES = {
        genbu: { id: 'genbu', name: 'Stance of Genbu (Black Tortoise)', desc: '+8 AC, Flow: +6 HP fortify', acBonus: 8, dmgMul: 1.0, flowType: 'fortify' },
        byakko: { id: 'byakko', name: 'Stance of Byakko (White Tiger)', desc: '+50% Attack Dmg, -3 AC, Flow: next Crit', acBonus: -3, dmgMul: 1.5, flowType: 'crit' },
        seiryu: { id: 'seiryu', name: 'Stance of Seiryu (Azure Dragon)', desc: '+Lightning/Frost brand, Flow: arc cleave', elementalBrand: true, acBonus: 0, dmgMul: 1.0, flowType: 'arc' },
        suzaku: { id: 'suzaku', name: 'Stance of Suzaku (Vermilion Bird)', desc: 'Chasm/Lava safety, Flow: swiftness', chasmSafe: true, acBonus: 2, dmgMul: 1.0, flowType: 'swift' }
    };

    const DEITIES = {
        Trog: { name: 'Trog', title: 'The Wrathful', power: 'Berserk Rage', cost: 2, desc: 'Restore 20 HP and enter battle frenzy.' },
        Okawaru: { name: 'Okawaru', title: 'Iron Warrior', power: 'Heroism Boon', cost: 2, desc: 'Grant +4 all combat attributes.' },
        'Sif Muna': { name: 'Sif Muna', title: 'Keeper of Secrets', power: 'Divine Channeling', cost: 2, desc: 'Restore 24 Power points instantly.' },
        Yredelemnul: { name: 'Yredelemnul', title: 'The Shadowed', power: 'Animate Dead', cost: 2, desc: 'Raise a loyal shadow thrall.' },
        Vehumet: { name: 'Vehumet', title: 'Lord of Chaos Fire', power: 'Destructive Burst', cost: 3, desc: 'Sear all visible foes for 25 damage.' },
        Xom: { name: 'Xom', title: 'The Unpredictable', power: 'Chaos Dice', cost: 1, desc: 'Unleash one of 16 wild chaotic pranks!' }
    };

    const AVATARS = {
        dragon: { id: 'dragon', originId: 'red_dragon', label: 'Red Dragon Wyrmling', avatarMonsterName: 'red dragon', isMonsterAvatar: true, ringSlots: 2, allowBodyArmor: true, intrinsicLevitation: true, stages: ['Wyrmling', 'Young Wyrm', 'Adult Wyrm', 'Ancient Wyrm'], breathName: 'Searing Dragon Breath', breathCost: 3, breathDmg: 26 },
        beholder: { id: 'beholder', originId: 'beholder', label: 'Eldritch Beholder Eye', avatarMonsterName: 'floating eye', isMonsterAvatar: true, ringSlots: 6, allowBodyArmor: false, intrinsicLevitation: true, gazePowers: ['Disintegration Ray', 'Antimagic Ray', 'Sleep Ray'], breathName: 'Disintegration Ray', breathCost: 2, breathDmg: 24 },
        lich: { id: 'lich', originId: 'arch_lich', label: 'Arch-Lich Initiate', avatarMonsterName: 'arch-lich', isMonsterAvatar: true, ringSlots: 2, allowBodyArmor: true, intrinsicLevitation: false, phylacteryAbsorption: 0.5, drainName: 'Deploy Phylactery / Soul Drain', drainCost: 3, drainDmg: 24, drainHeal: 10 },
        vampire: {
            id: 'vampire', originId: 'vampire_scion', label: 'Vampire Scion', avatarMonsterName: 'vampire lord',
            isMonsterAvatar: true, ringSlots: 2, allowBodyArmor: true, intrinsicLevitation: false, leechRatio: 0.25,
            blinkName: 'Bat-Step Shadow Blink', blinkCost: 2,
            innatePower: { name: 'Bat-Step Shadow Blink', cost: 2, blink: true, heal: 6, desc: 'Phase through shadow or toggle swift Bat-Form.' }
        },
        golem: { id: 'golem', originId: 'iron_golem', label: 'Iron Golem Juggernaut', avatarMonsterName: 'iron golem', isMonsterAvatar: true, ringSlots: 2, allowBodyArmor: true, intrinsicLevitation: false, slamName: 'Consume Metal / Seismic Slam', slamCost: 2, slamDmg: 22 },
        minotaur: { id: 'minotaur', originId: 'minotaur', label: 'Minotaur Berserker', avatarMonsterName: 'minotaur', isMonsterAvatar: true, ringSlots: 2, allowBodyArmor: true, intrinsicLevitation: false, chargeName: 'Labyrinth Gore Charge', chargeCost: 2, chargeDmg: 24 }
    };

    function hasBoon(playerOrEngine, boonId) {
        const p = (playerOrEngine && playerOrEngine.state) ? playerOrEngine.state.player : playerOrEngine;
        return Boolean(p && Array.isArray(p.boons) && p.boons.includes(boonId));
    }

    function hasSynergy(playerOrEngine, synId) {
        const p = (playerOrEngine && playerOrEngine.state) ? playerOrEngine.state.player : playerOrEngine;
        return Boolean(p && Array.isArray(p.synergies) && p.synergies.includes(synId));
    }

    function hasPact(engineOrSpec, pactId) {
        if (!engineOrSpec || !pactId) return false;
        const statePacts = engineOrSpec.state && engineOrSpec.state.pacts;
        if (Array.isArray(statePacts) && statePacts.includes(pactId)) return true;
        const spec = engineOrSpec.spec || engineOrSpec;
        const bp = spec.ryodBlueprint || spec;
        return Boolean((Array.isArray(spec.pacts) && spec.pacts.includes(pactId)) || (Array.isArray(bp.pacts) && bp.pacts.includes(pactId)));
    }

    function getPactHeat(pacts) {
        const list = Array.isArray(pacts) ? pacts : [];
        let heat = 0;
        for (const id of list) {
            const def = Content.DEVIL_PACTS.find(p => p.id === id);
            if (def) heat += def.heat;
        }
        return heat;
    }

    function checkDuoSynergies(engine) {
        const p = engine && engine.state && engine.state.player;
        if (!p || !Array.isArray(p.boons)) return [];
        p.synergies = Array.isArray(p.synergies) ? p.synergies : [];
        const ownedTags = new Set();
        for (const bid of p.boons) {
            const def = Content.CHIMERA_BOONS.find(b => b.id === bid);
            if (def) ownedTags.add(def.tag);
        }
        const unlocked = [];
        for (const syn of Content.DUO_SYNERGIES) {
            if (p.synergies.includes(syn.id)) continue;
            if (syn.tags.every(t => ownedTags.has(t))) {
                p.synergies.push(syn.id);
                unlocked.push(syn);
                log(engine, `✨ CHIMERA SYNERGY UNLOCKED: ${syn.name} — ${syn.desc}`, 14);
                emitVfx(engine, 'impact', 'light', p.x, p.y, p.x, p.y, 2);
            }
        }
        return unlocked;
    }

    function offerBoonDraft(engine, reason = 'Chimera Shrine') {
        if (!engine || !engine.state || !engine.state.player) return [];
        const p = engine.state.player;
        p.boons = Array.isArray(p.boons) ? p.boons : [];
        const available = Content.CHIMERA_BOONS.filter(b => !p.boons.includes(b.id));
        if (available.length === 0) return [];
        const ownedTags = new Set(p.boons.map(id => {
            const b = Content.CHIMERA_BOONS.find(x => x.id === id);
            return b ? b.tag : null;
        }).filter(Boolean));
        const pool = available.slice();
        const picks = [];
        if (ownedTags.size > 0) {
            const synMatch = Content.DUO_SYNERGIES.find(s =>
                !(p.synergies || []).includes(s.id) &&
                ((ownedTags.has(s.tags[0]) && !ownedTags.has(s.tags[1])) || (ownedTags.has(s.tags[1]) && !ownedTags.has(s.tags[0])))
            );
            if (synMatch) {
                const missingTag = ownedTags.has(synMatch.tags[0]) ? synMatch.tags[1] : synMatch.tags[0];
                const candidate = pool.find(b => b.tag === missingTag);
                if (candidate) { picks.push(candidate); pool.splice(pool.indexOf(candidate), 1); }
            }
        }
        while (picks.length < 3 && pool.length > 0) {
            picks.push(pool.splice(rngNextInt(engine, pool.length), 1)[0]);
        }
        engine.state.pendingBoons = picks;
        engine.state.pendingBoonSource = reason;
        engine.state.menuMode = 'boon_draft';
        engine.state.pendingPrompt = `${reason} — Choose a Chimera Aspect Boon ([1-3/a-c] or [ESC])`;
        return picks;
    }

    function selectBoon(engine, idx) {
        if (!engine || !engine.state || !engine.state.player) return null;
        const p = engine.state.player;
        const picks = Array.isArray(engine.state.pendingBoons) ? engine.state.pendingBoons : [];
        const chosen = picks[idx];
        engine.state.pendingBoons = null;
        engine.state.menuMode = 'none';
        engine.state.pendingPrompt = '';
        if (!chosen) return null;
        p.boons = Array.isArray(p.boons) ? p.boons : [];
        if (!p.boons.includes(chosen.id)) p.boons.push(chosen.id);
        if ((chosen.id === 'juggernaut_plate' || chosen.id === 'hoarfrost_aegis') && typeof engine.recalcPlayerDefenses === 'function') {
            engine.recalcPlayerDefenses();
        }
        log(engine, `⚡ Chimera Aspect Claimed: [${chosen.tag.toUpperCase()}] ${chosen.name} — ${chosen.desc}`, 14);
        checkDuoSynergies(engine);
        return chosen;
    }

    function resolveActiveSystems(bp = {}) {
        const chaos = Boolean(bp.chimeraChaos || bp.presetId === 'true_chimera_chaos');
        const disc = bp.powerDiscipline || bp.resolvedDiscipline || 'auto';
        const preset = bp.presetId || '';
        return {
            mithrilSmithing: chaos || Boolean(bp.mithrilSmithing) || disc === 'martial' || preset === 'first_age_anvil',
            wovenSongs: chaos || Boolean(bp.wovenSongs) || disc === 'martial' || preset === 'first_age_anvil',
            martialStances: chaos || Boolean(bp.martialStances) || preset === 'bushido_bounty_tower',
            wantedBounties: chaos || Boolean(bp.wantedBounties) || preset === 'bushido_bounty_tower',
            pantheonDeities: chaos || Boolean(bp.pantheonAltars) || Boolean(bp.pantheonDeities) || disc === 'piety' || preset === 'pantheon_gauntlet',
            livingPhysics: chaos || Boolean(bp.livingPhysics) || preset === 'luminous_crucible' || preset === 'mazes_of_alchemy',
            evolvingAllies: chaos || Boolean(bp.captiveAllies) || Boolean(bp.evolvingAllies) || preset === 'luminous_crucible',
            nethackBuc: chaos || Boolean(bp.beatitude) || preset === 'mazes_of_alchemy',
            stampedVaults: chaos || bp.stampedVaults !== false,
            relicAscent: bp.victoryMode === 'relic_ascent' || preset === 'yendor_relic_ascent'
        };
    }

    function toggleSong(engine, songId) {
        const p = engine.state.player;
        if (p.activeSong === songId) {
            p.activeSong = null;
            p.songResonance = 0;
            log(engine, `You quiet your voice; the song ends.`);
            return true;
        }
        if (!SONGS[songId]) return false;
        if (p.pw < 1 && !p.godMode && !(engine.spec && engine.spec.godMode)) {
            log(engine, `You lack the power to sustain a song.`);
            return false;
        }
        p.activeSong = songId;
        p.songResonance = 1;
        log(engine, `♫ You begin singing the ${SONGS[songId].name} (Resonance 1).`, 14);
        return true;
    }

    function tickSongResonance(engine) {
        const p = engine && engine.state && engine.state.player;
        if (!p || !p.activeSong) return;
        p.songResonance = Math.min(5, (p.songResonance || 1) + 1);
        const radius = 4 + p.songResonance;
        const monsters = engine.state.monsters || [];
        let woke = 0;
        for (const m of monsters) {
            if (m && m.asleep && !m.isPet && Math.hypot(m.x - p.x, m.y - p.y) <= radius) {
                m.asleep = false;
                woke++;
            }
        }
        if (woke > 0 && p.activeSong !== 'silence') {
            log(engine, `♫ Your echoing song (Resonance ${p.songResonance}) stirs ${woke} nearby creature(s)!`, 12);
        }
    }

    function toggleStance(engine, stanceId) {
        const p = engine.state.player;
        if (p.activeStance === stanceId) {
            p.activeStance = null;
            p.stanceFlow = null;
            if (typeof engine.recalcPlayerDefenses === 'function') engine.recalcPlayerDefenses();
            log(engine, `You drop your martial stance.`);
            return true;
        }
        if (!STANCES[stanceId]) return false;
        const prev = p.activeStance;
        p.activeStance = stanceId;
        const stSpec = STANCES[stanceId];
        p.stanceFlow = { type: stSpec.flowType, turns: prev ? 2 : 1 };
        if (stSpec.flowType === 'swift') p.speedBoost = Math.max(p.speedBoost || 0, 4);
        else if (stSpec.flowType === 'fortify') p.hp = Math.min(p.hpMax, p.hp + 6);
        if (typeof engine.recalcPlayerDefenses === 'function') engine.recalcPlayerDefenses();
        log(engine, `⚔️ You assume the ${stSpec.name}! [Flow: ${stSpec.flowType.toUpperCase()}]`, 14);
        return true;
    }

    function smithAtAnvil(engine, choiceIdx = 0) {
        const s = engine.state;
        const p = s.player;
        const { map, mapW, mapH } = getMapDims(engine);
        let anvilPos = null;
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                const nx = p.x + dx, ny = p.y + dy;
                if (nx >= 0 && nx < mapW && ny >= 0 && ny < mapH) {
                    if (getCellFeat(map, nx, ny) === FEAT.ANVIL) anvilPos = { x: nx, y: ny };
                }
            }
        }
        if (!anvilPos) {
            log(engine, `You must stand next to a Mithril Anvil to smith.`);
            return false;
        }
        s.usedAnvils = s.usedAnvils || {};
        const anvilKey = `${s.depth || 1}:${anvilPos.x},${anvilPos.y}`;
        if (s.usedAnvils[anvilKey]) {
            log(engine, `This Mithril Anvil has already spent its rune-heat.`);
            return false;
        }
        const inv = Array.isArray(p.inventory) ? p.inventory : [];
        const target = inv.find(i => i.equipped === 'weapon')
            || (p.equipment && (p.equipment.weapon || p.equipment.body))
            || inv.find(i => i.equipped === 'body' || i.equipped === 'armor')
            || inv.find(i => i.kind === 'weapon' || i.kind === 'armor');
        if (!target) {
            log(engine, `You have no weapon or armor to temper on the anvil.`);
            return false;
        }
        const brands = Content.ANVIL_BRANDS;
        const chosen = brands[Math.abs(Number(choiceIdx) || 0) % brands.length];
        target.bonus = (target.bonus || 0) + 2;
        target.brand = chosen.brand;
        const baseClean = String(target.name || 'blade').replace(/\s+of\s+(Flame|Frost|Lightning|Impact|Sharpness|Protection|Speed)$/i, '');
        target.name = `${baseClean} ${chosen.suffix}`;
        if (target.equipped === 'weapon') p.weaponName = target.name;
        s.usedAnvils[anvilKey] = true;
        if (typeof engine.recalcPlayerDefenses === 'function') engine.recalcPlayerDefenses();
        emitVfx(engine, 'impact', chosen.brand === 'frost' ? 'cold' : (chosen.brand === 'lightning' ? 'elec' : 'fire'), p.x, p.y, anvilPos.x, anvilPos.y, 1);
        log(engine, `With ringing hammer-blows, you temper ${target.name}! (+2 & ${chosen.brand} brand)`, 14);
        return true;
    }

    function assignFloorBounty(engine) {
        const monsters = engine.state.monsters || [];
        const candidates = monsters.filter(m => (m.alive !== false && (m.hp == null || m.hp > 0)) && !m.isBoss && !m.isAlly && !m.isPet && !m.isWantedBounty);
        if (candidates.length === 0) return null;
        const pickIdx = typeof engine.rand === 'function' ? engine.rand(candidates.length) : Math.floor(Math.random() * candidates.length);
        const target = candidates[pickIdx];
        target.isWantedBounty = true;
        const baseName = target.name || target.race || 'foe';
        target.name = `[WANTED] ${baseName}`;
        if (target.race && !String(target.race).startsWith('[WANTED]')) target.race = `[WANTED] ${target.race}`;
        target.bountyRewardGold = (engine.state.depth || 1) * 35 + 50;
        log(engine, `A Shogunate bounty notice is posted for ${target.name}!`);
        return target;
    }

    function onBountyKilled(engine, mon) {
        if (!mon || !mon.isWantedBounty) return;
        const p = engine.state.player;
        const gold = mon.bountyRewardGold || 75;
        p.gold = (p.gold || 0) + gold;
        p.inventory.push({ kind: 'scroll', name: 'scroll of enchanting', glyph: '?', enchantGain: 1, count: 1, weight: 5, tval: 70, sval: 15 });
        if (typeof engine.reindexInventory === 'function') engine.reindexInventory();
        log(engine, `Bounty claimed! You receive ${gold} gold and a Scroll of Enchanting!`);
    }

    function recordKillPiety(engine, mon) {
        const p = engine.state.player;
        if (!p.deity) return;
        p.piety = Math.min(6, (p.piety || 0) + 1);
        if (p.piety >= 5 && !p.deityGiftGiven) {
            p.deityGiftGiven = true;
            const gift = { kind: 'weapon', name: `Blessed Blade of ${p.deity}`, dmg: '3d7', bonus: 3, beatitude: 'blessed', weight: 40, tval: 23, sval: 9 };
            p.inventory.push(gift);
            if (typeof engine.reindexInventory === 'function') engine.reindexInventory();
            log(engine, `★ ${p.deity} is well pleased and bestows upon you ${gift.name}!`);
        }
    }

    function triggerXomPrank(engine) {
        const s = engine.state;
        const p = s.player;
        const { map, mapW, mapH } = getMapDims(engine);
        const pranks = Content.XOM_PRANKS;
        const prank = pranks.length > 0 ? pranks[rngNextInt(engine, pranks.length)] : { id: 'confetti_heal', name: 'Gilded Confetti', desc: '+15 HP!' };
        s.runStats = s.runStats || {};
        s.runStats.xomPranks = (s.runStats.xomPranks || 0) + 1;
        const hostiles = (s.monsters || []).filter(m => m && m.hp > 0 && !m.isPet && !m.peaceful && !m.captive && map[m.y] && map[m.y][m.x] && map[m.y][m.x].inView);

        switch (prank.id) {
            case 'polymorph_foes':
                if (hostiles.length > 0) {
                    const m = hostiles[0];
                    m.race = rngNextInt(engine, 2) === 0 ? 'pink jelly' : 'giant frog';
                    m.glyph = 'J';
                    m.hp = Math.min(m.hp, 12);
                    emitVfx(engine, 'impact', 'chaos', p.x, p.y, m.x, m.y, 1);
                    log(engine, `🎲 [XOM: ${prank.name}] Xom giggles and polymorphs a foe into a ${m.race}!`, 13);
                    return prank;
                }
                break;
            case 'swap_vault':
                for (let attempt = 0; attempt < 20; attempt++) {
                    const rx = 2 + rngNextInt(engine, Math.max(1, mapW - 4));
                    const ry = 2 + rngNextInt(engine, Math.max(1, mapH - 4));
                    if (isWalkable(getCellFeat(map, rx, ry)) && !(s.monsters || []).some(m => m.x === rx && m.y === ry)) {
                        p.x = rx; p.y = ry;
                        s.objects.push({ kind: 'scroll', name: 'scroll of enchanting', glyph: '?', attr: 14, enchantGain: 1, x: rx, y: ry, count: 1, weight: 5, tval: 70, sval: 15 });
                        if (typeof engine.updateVisibility === 'function') engine.updateVisibility();
                        log(engine, `🎲 [XOM: ${prank.name}] Reality folds! Xom drops you beside a surprise scroll!`, 13);
                        return prank;
                    }
                }
                break;
            case 'chaos_fireworks':
                if (hostiles.length > 0) {
                    for (const h of hostiles.slice(0, 3)) {
                        h.hp -= 16; h.burning = 3;
                        emitVfx(engine, 'ball', 'chaos', p.x, p.y, h.x, h.y, 2);
                        if (h.hp <= 0 && typeof engine.handleMonsterKilled === 'function') engine.handleMonsterKilled(h);
                    }
                    log(engine, `🎲 [XOM: ${prank.name}] Shimmering chaos fireworks blast visible enemies!`, 13);
                    return prank;
                }
                break;
            case 'boon_gift': {
                const unowned = Content.CHIMERA_BOONS.filter(b => !(p.boons || []).includes(b.id));
                if (unowned.length > 0) {
                    const gift = unowned[rngNextInt(engine, unowned.length)];
                    p.boons = Array.isArray(p.boons) ? p.boons : [];
                    p.boons.push(gift.id);
                    checkDuoSynergies(engine);
                    log(engine, `🎲 [XOM: ${prank.name}] Xom tosses you the ${gift.name} boon!`, 14);
                    return prank;
                }
                break;
            }
            case 'gold_shower':
                p.gold = (p.gold || 0) + 45;
                log(engine, `🎲 [XOM: ${prank.name}] Golden coins cascade out of thin air (+45g)!`, 14);
                return prank;
            case 'curse_shuffle': {
                const wep = (p.inventory || []).find(i => i.equipped === 'weapon');
                if (wep) wep.bonus = (wep.bonus || 0) + 1;
                if (typeof engine.recalcPlayerDefenses === 'function') engine.recalcPlayerDefenses();
                log(engine, `🎲 [XOM: ${prank.name}] Xom paints your blade magenta (+1 bonus)!`, 13);
                return prank;
            }
            case 'clone_ally':
                s.monsters.push({ id: `xom_ally_${Date.now()}`, name: 'chaos doppelganger', race: 'chaos doppelganger', glyph: '@', attr: 13, x: p.x, y: p.y, hp: 32, hp_max: 32, dmg: 9, alive: true, isAlly: true, isPet: true });
                log(engine, `🎲 [XOM: ${prank.name}] A mirror-image chaos ally leaps from your shadow!`, 13);
                return prank;
            case 'gas_party':
                for (let dx = -1; dx <= 1; dx++) {
                    for (let dy = -1; dy <= 1; dy++) {
                        if (dx !== 0 || dy !== 0) spawnHazard(engine, p.x + dx, p.y + dy, 'spore_mist', 5);
                    }
                }
                p.confused = 0;
                log(engine, `🎲 [XOM: ${prank.name}] Laughing spore mist swirls around your enemies!`, 13);
                return prank;
            case 'haste_frenzy':
                p.speedBoost = Math.max(p.speedBoost || 0, 15);
                log(engine, `🎲 [XOM: ${prank.name}] Time accelerates wildly! (Fast +15 turns)`, 13);
                return prank;
            case 'drain_swap':
                p.pw = p.pwMax;
                p.hp = Math.min(p.hpMax, p.hp + 10);
                log(engine, `🎲 [XOM: ${prank.name}] Xom tops off your arcane core (+Full PW, +10 HP)!`, 13);
                return prank;
            case 'teleport_foes':
                if (hostiles.length > 0) {
                    for (const h of hostiles) {
                        const nx = Math.max(2, Math.min(mapW - 3, h.x + (rngNextInt(engine, 9) - 4)));
                        const ny = Math.max(2, Math.min(mapH - 3, h.y + (rngNextInt(engine, 7) - 3)));
                        if (isWalkable(getCellFeat(map, nx, ny))) { h.x = nx; h.y = ny; }
                    }
                    log(engine, `🎲 [XOM: ${prank.name}] Xom shuffles the dungeon like playing cards!`, 13);
                    return prank;
                }
                break;
            case 'frost_ring':
                for (const h of hostiles) {
                    h.chilled = Math.max(h.chilled || 0, 4);
                    h.hp -= 10;
                    if (h.hp <= 0 && typeof engine.handleMonsterKilled === 'function') engine.handleMonsterKilled(h);
                }
                log(engine, `🎲 [XOM: ${prank.name}] A snap-freeze chills the entire room!`, 11);
                return prank;
            case 'bounty_tag':
                assignFloorBounty(engine);
                return prank;
            case 'anvil_drop':
                s.objects.push({ kind: 'scroll', name: 'scroll of universal enchantment', glyph: '?', attr: 14, enchantGain: 1, x: p.x, y: p.y, count: 1, weight: 5, tval: 70, sval: 15 });
                log(engine, `🎲 [XOM: ${prank.name}] A glowing enchantment scroll materializes at your boots!`, 14);
                return prank;
            default:
                break;
        }
        p.hp = Math.min(p.hpMax, p.hp + 15);
        p.gold = (p.gold || 0) + 18;
        log(engine, `🎲 [XOM: ${prank.name}] Xom cackles! Shimmering confetti restores +15 HP and +18 gold!`, 13);
        return prank;
    }

    function invokeDeityPower(engine) {
        const p = engine.state.player;
        if (!p.deity || !DEITIES[p.deity]) {
            log(engine, `You worship no deity in this realm.`);
            return false;
        }
        const god = DEITIES[p.deity];
        if ((p.piety || 0) < god.cost) {
            log(engine, `${god.name} demands more piety before granting ${god.power}. (Need ${god.cost}★, have ${p.piety || 0}★)`);
            return false;
        }
        p.piety -= god.cost;
        if (p.deity === 'Trog') {
            p.hp = Math.min(p.hpMax, p.hp + 20);
            p.str = (p.str || 15) + 3;
            log(engine, `Trog roars! Berserk vigor courses through your veins! (+20 HP, +3 STR)`);
        } else if (p.deity === 'Okawaru') {
            p.bonusAc = (p.bonusAc || 0) + 4;
            p.bonusDmg = (p.bonusDmg || 0) + 4;
            if (typeof engine.recalcPlayerDefenses === 'function') engine.recalcPlayerDefenses();
            else p.ac += 4;
            log(engine, `Okawaru grants martial perfection! (+4 AC, +4 Dmg)`);
        } else if (p.deity === 'Sif Muna') {
            p.pw = Math.min(p.pwMax, (p.pw || 0) + 24);
            log(engine, `Sif Muna channels boundless arcane energy into your core! (+24 PW)`);
        } else if (p.deity === 'Yredelemnul') {
            const thrall = { id: `thrall_${Date.now()}`, name: 'shadow thrall', race: 'shadow thrall', glyph: 'Z', attr: 8, x: p.x, y: p.y, hp: 30, hpMax: 30, hp_max: 30, dmg: 8, dmgDice: '2d6', alive: true, isAlly: true, isPet: true };
            engine.state.monsters.push(thrall);
            log(engine, `Yredelemnul binds a shadow thrall to serve you!`);
        } else if (p.deity === 'Vehumet') {
            (engine.state.monsters || []).slice().filter(m => (m.alive !== false && (m.hp == null || m.hp > 0)) && !m.isAlly && !m.isPet).forEach(m => {
                m.hp -= 25;
                if (m.hp <= 0) {
                    m.alive = false;
                    if (typeof engine.handleMonsterKilled === 'function') engine.handleMonsterKilled(m);
                    else if (typeof engine.onMonsterKilled === 'function') engine.onMonsterKilled(m);
                }
            });
            log(engine, `Vehumet unleashes an apocalyptic conflagration upon all foes!`);
        } else {
            triggerXomPrank(engine);
        }
        return true;
    }

    function spawnHazard(engine, x, y, type, duration = 6, opts = {}) {
        const s = engine && engine.state;
        if (!s) return null;
        const { map, mapW, mapH } = getMapDims(engine);
        if (x <= 0 || y <= 0 || x >= mapW - 1 || y >= mapH - 1) return null;
        if (map && map[y] && map[y][x] && (map[y][x].feat === FEAT.WALL || map[y][x].feat === FEAT.PERM_WALL)) return null;
        if (!s.activeHazards) s.activeHazards = [];
        const existing = s.activeHazards.find(h => h.x === x && h.y === y && h.type === type);
        if (existing) {
            existing.duration = Math.max(existing.duration || 1, duration);
            return existing;
        }
        if (s.activeHazards.length >= 48) s.activeHazards.shift();
        const hz = { x, y, type, duration, ...opts };
        s.activeHazards.push(hz);
        return hz;
    }

    function pushHazard(state, hazard) {
        if (!state) return;
        if (!state.activeHazards) state.activeHazards = [];
        if (state.activeHazards.length >= 48) state.activeHazards.shift();
        state.activeHazards.push(hazard);
    }

    function triggerElementalReaction(engine, elem, cx, cy) {
        if (!engine || !engine.state) return 0;
        const s = engine.state;
        const p = s.player;
        const { map, mapW, mapH } = getMapDims(engine);
        const d = s.depth || 1;
        let reactions = 0;
        const normElem = String(elem || '').toLowerCase();

        if (normElem === 'fire' || normElem === 'flame') {
            const queue = [{ x: cx, y: cy }];
            const visited = new Set();
            let chains = 0;
            while (queue.length > 0 && chains < 6) {
                const cur = queue.shift();
                const key = `${cur.x},${cur.y}`;
                if (visited.has(key)) continue;
                visited.add(key);
                const hazards = s.activeHazards || [];
                const flammables = hazards.filter(h => Math.abs(h.x - cur.x) <= 1 && Math.abs(h.y - cur.y) <= 1 && (h.type === 'oil_slick' || h.type === 'oil' || h.type === 'caustic_gas' || h.type === 'spore_mist'));
                let hasVent = false;
                for (let dy = -1; dy <= 1; dy++) {
                    for (let dx = -1; dx <= 1; dx++) {
                        const nx = cur.x + dx, ny = cur.y + dy;
                        if (nx > 0 && ny > 0 && nx < mapW - 1 && ny < mapH - 1 && getCellFeat(map, nx, ny) === FEAT.GAS_VENT) {
                            setCellFeat(map, nx, ny, FEAT.FLOOR, '.');
                            hasVent = true;
                            queue.push({ x: nx, y: ny });
                        }
                    }
                }
                if (flammables.length > 0 || hasVent) {
                    chains++;
                    reactions++;
                    s.activeHazards = hazards.filter(h => !flammables.includes(h));
                    for (const fh of flammables) queue.push({ x: fh.x, y: fh.y });
                    const blastDmg = 14 + d * 2;
                    emitVfx(engine, 'ball', 'fire', cur.x, cur.y, cur.x, cur.y, 2);
                    log(engine, `💥 Wildfire detonates ${hasVent ? 'a subterranean gas vent' : 'volatile fumes'} in a 3x3 blast!`, 14);
                    for (let dy = -1; dy <= 1; dy++) {
                        for (let dx = -1; dx <= 1; dx++) spawnHazard(engine, cur.x + dx, cur.y + dy, 'wildfire', 3);
                    }
                    for (const m of (s.monsters || []).slice()) {
                        if (m.hp > 0 && !m.captive && Math.max(Math.abs(m.x - cur.x), Math.abs(m.y - cur.y)) <= 1) {
                            m.hp -= blastDmg; m.burning = Math.max(m.burning || 0, 4);
                            if (m.hp <= 0) {
                                s.runStats = s.runStats || {}; s.runStats.chemistryKills = (s.runStats.chemistryKills || 0) + 1;
                                if (typeof engine.handleMonsterKilled === 'function') engine.handleMonsterKilled(m);
                            }
                        }
                    }
                    if (!hasBoon(p, 'hearth_ward') && p.avatarId !== 'dragon' && p.avatarId !== 'golem' && !p.godMode && !(engine.spec && engine.spec.godMode) && Math.max(Math.abs(p.x - cur.x), Math.abs(p.y - cur.y)) <= 1) {
                        p.hp -= Math.max(4, Math.floor(blastDmg * 0.55));
                        if (typeof engine._checkLethalOrLifesave === 'function') engine._checkLethalOrLifesave('wildfire explosion');
                    }
                }
            }
            if (hasSynergy(p, 'thermal_shock')) {
                for (const m of (s.monsters || []).slice()) {
                    if (m.hp > 0 && m.chilled > 0 && Math.max(Math.abs(m.x - cx), Math.abs(m.y - cy)) <= 1) {
                        m.chilled = 0; m.hp -= 22; reactions++;
                        emitVfx(engine, 'ball', 'cold', m.x, m.y, m.x, m.y, 1);
                        log(engine, `❄️🔥 [THERMAL SHOCK] Steam shatter erupts on ${m.race} for 22 dmg!`, 14);
                        if (m.hp <= 0 && typeof engine.handleMonsterKilled === 'function') engine.handleMonsterKilled(m);
                    }
                }
            }
        } else if (normElem === 'elec' || normElem === 'lightning') {
            const chainRadius = hasSynergy(p, 'storm_surge') ? 5 : 3;
            const hitCenterWater = (map && map[cy] && map[cy][cx] && (map[cy][cx].feat === FEAT.WATER || map[cy][cx].feat === FEAT.DEEP_WATER))
                || (s.activeHazards || []).some(h => h.type === 'water_puddle' && Math.abs(h.x - cx) <= 1 && Math.abs(h.y - cy) <= 1);
            const arcTargets = (s.monsters || []).filter(m => {
                if (!m || m.hp <= 0 || m.isPet || m.peaceful || m.captive) return false;
                const dist = Math.hypot(m.x - cx, m.y - cy);
                if (dist > chainRadius) return false;
                const mFeat = getCellFeat(map, m.x, m.y);
                return hitCenterWater || mFeat === FEAT.WATER || mFeat === FEAT.DEEP_WATER || /golem|turret|construct|scarab|sentinel/i.test(m.race || '') || m.chilled > 0;
            });
            if (arcTargets.length > 0) {
                reactions++;
                const arcDmg = 12 + d * 2;
                for (const m of arcTargets.slice(0, 4)) {
                    m.hp -= arcDmg; m.paralyzed = Math.max(m.paralyzed || 0, 1);
                    emitVfx(engine, 'bolt', 'elec', cx, cy, m.x, m.y, 0);
                    if (m.hp <= 0) {
                        s.runStats = s.runStats || {}; s.runStats.chemistryKills = (s.runStats.chemistryKills || 0) + 1;
                        if (typeof engine.handleMonsterKilled === 'function') engine.handleMonsterKilled(m);
                    }
                }
                log(engine, `⚡ Arc lightning surges through water/metal, shocking ${Math.min(4, arcTargets.length)} foe(s)!`, 11);
            }
        } else if (normElem === 'cold' || normElem === 'frost') {
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    const f = getCellFeat(map, cx + dx, cy + dy);
                    if (f === FEAT.WATER || f === FEAT.DEEP_WATER) {
                        spawnHazard(engine, cx + dx, cy + dy, 'frost_ice', 8);
                        reactions++;
                    }
                }
            }
            if (hasSynergy(p, 'thermal_shock')) {
                for (const m of (s.monsters || []).slice()) {
                    if (m.hp > 0 && m.burning > 0 && Math.max(Math.abs(m.x - cx), Math.abs(m.y - cy)) <= 1) {
                        m.burning = 0; m.hp -= 22; reactions++;
                        emitVfx(engine, 'ball', 'cold', m.x, m.y, m.x, m.y, 1);
                        log(engine, `❄️🔥 [THERMAL SHOCK] Flash-freezing ${m.race} triggers a 22-dmg Steam Shatter!`, 14);
                        if (m.hp <= 0 && typeof engine.handleMonsterKilled === 'function') engine.handleMonsterKilled(m);
                    }
                }
            }
        }
        if (reactions > 0) {
            s.runStats = s.runStats || {};
            s.runStats.chemistryReactions = (s.runStats.chemistryReactions || 0) + reactions;
            if (hasBoon(p, 'magnet_core')) p.pw = Math.min(p.pwMax, (p.pw || 0) + 2);
        }
        return reactions;
    }

    function shoveEntity(engine, entity, dx, dy, dist = 1) {
        if (!engine || !engine.state || !entity || entity.hp <= 0) return { moved: 0, slammed: false };
        const s = engine.state;
        const p = s.player;
        const { map, mapW, mapH } = getMapDims(engine);
        const sx = Math.sign(dx), sy = Math.sign(dy);
        if (sx === 0 && sy === 0) return { moved: 0, slammed: false };
        let moved = 0, slammed = false;
        const d = s.depth || 1;
        for (let step = 0; step < dist; step++) {
            const nx = entity.x + sx, ny = entity.y + sy;
            if (nx <= 0 || ny <= 0 || nx >= mapW - 1 || ny >= mapH - 1) { slammed = true; break; }
            const feat = getCellFeat(map, nx, ny);
            if (feat === FEAT.WALL || feat === FEAT.PERM_WALL || feat === FEAT.CLOSED_DOOR) {
                const wallDmg = 6 + d;
                entity.hp -= wallDmg; entity.paralyzed = Math.max(entity.paralyzed || 0, 1); slammed = true;
                log(engine, `💥 ${entity.race || 'Target'} slams into stone masonry! (${wallDmg} dmg, Stunned)`, 14);
                if (hasSynergy(p, 'iron_cyclone')) {
                    emitVfx(engine, 'ball', 'elec', entity.x, entity.y, entity.x, entity.y, 2);
                    for (const other of (s.monsters || []).slice()) {
                        if (other !== entity && other.hp > 0 && !other.isPet && Math.hypot(other.x - entity.x, other.y - entity.y) <= 2.2) {
                            other.hp -= 14;
                            if (other.hp <= 0 && typeof engine.handleMonsterKilled === 'function') engine.handleMonsterKilled(other);
                        }
                    }
                    log(engine, `⚡ [IRON CYCLONE] Thunder shockwave blasts foes around the impact!`, 11);
                }
                if (entity.hp <= 0 && typeof engine.handleMonsterKilled === 'function') engine.handleMonsterKilled(entity);
                break;
            }
            if (feat === FEAT.CHASM) {
                const canFly = /dragon|wyrm|bat|eye|tengu|vrock|wraith|imp/i.test(entity.race || '');
                if (!canFly && !entity.isBoss) {
                    entity.x = nx; entity.y = ny; entity.hp = 0;
                    s.runStats = s.runStats || {}; s.runStats.chemistryKills = (s.runStats.chemistryKills || 0) + 1;
                    log(engine, `🕳️ You knock ${entity.race} plunging into the bottomless chasm!`, 14);
                    if (typeof engine.handleMonsterKilled === 'function') engine.handleMonsterKilled(entity);
                    return { moved: moved + 1, slammed: true, chasmKill: true };
                } else {
                    const abyssDmg = 18 + d * 2;
                    entity.hp -= abyssDmg;
                    log(engine, `⚠️ ${entity.race} reels above the chasm edge! (${abyssDmg} dmg)`, 14);
                    if (entity.hp <= 0 && typeof engine.handleMonsterKilled === 'function') engine.handleMonsterKilled(entity);
                    break;
                }
            }
            if ((s.monsters || []).some(m => m !== entity && m.hp > 0 && m.x === nx && m.y === ny) || (nx === p.x && ny === p.y)) break;
            entity.x = nx; entity.y = ny; moved++;
            if (feat === FEAT.LAVA) {
                const lavaDmg = 16 + d * 2;
                entity.hp -= lavaDmg; entity.burning = Math.max(entity.burning || 0, 4);
                s.runStats = s.runStats || {}; s.runStats.chemistryKills = (s.runStats.chemistryKills || 0) + 1;
                log(engine, `🌋 ${entity.race} is hurled into molten lava! (${lavaDmg} fire dmg)`, 14);
                if (entity.hp <= 0 && typeof engine.handleMonsterKilled === 'function') engine.handleMonsterKilled(entity);
                break;
            }
        }
        return { moved, slammed };
    }

    function tickActiveHazards(engine) {
        const s = engine && engine.state;
        if (!s) return;
        const p = s.player;
        const { map, mapW, mapH } = getMapDims(engine);

        let burningCount = 0;
        for (const m of (s.monsters || []).slice()) {
            if (!m || m.hp <= 0) continue;
            if (m.burning > 0) {
                m.burning--; burningCount++; m.hp -= 4;
                if (m.hp <= 0 && typeof engine.handleMonsterKilled === 'function') { engine.handleMonsterKilled(m); continue; }
            }
            if (m.bleeding > 0) {
                m.bleeding--; m.hp -= 4;
                if (m.hp <= 0 && typeof engine.handleMonsterKilled === 'function') { engine.handleMonsterKilled(m); continue; }
            }
            if (m.chilled > 0) m.chilled--;
            if (m.silenced > 0) m.silenced--;
        }
        if (burningCount > 0 && hasSynergy(p, 'boiling_blood')) {
            p.hp = Math.min(p.hpMax, p.hp + Math.min(9, burningCount * 3));
        }
        if (!s.activeHazards || s.activeHazards.length === 0) return;
        const nextHazards = [];
        for (const h of s.activeHazards) {
            h.duration = (h.duration || 1) - 1;
            if (h.type === 'wildfire') {
                for (let dy = -1; dy <= 1; dy++) {
                    for (let dx = -1; dx <= 1; dx++) {
                        const nx = h.x + dx, ny = h.y + dy;
                        if (nx >= 0 && nx < mapW && ny >= 0 && ny < mapH && getCellFeat(map, nx, ny) === FEAT.GAS_VENT) {
                            setCellFeat(map, nx, ny, FEAT.FLOOR, '.');
                            log(engine, `🔥 The wildfire ignites a subterranean gas vent with a deafening blast!`, 14);
                            triggerElementalReaction(engine, 'fire', nx, ny);
                        }
                    }
                }
            }
            for (const m of (s.monsters || []).slice()) {
                if (!m || m.hp <= 0 || m.captive) continue;
                if (m.x === h.x && m.y === h.y) {
                    if (h.type === 'caustic_gas' && !/golem|skeleton|lich|turret/i.test(m.race || '')) m.hp -= 5;
                    else if (h.type === 'wildfire' && !/dragon|salamander|balrog/i.test(m.race || '')) { m.hp -= 7; m.burning = Math.max(m.burning || 0, 2); }
                    else if (h.type === 'spore_mist') m.confused = Math.max(m.confused || 0, 3);
                    else if (h.type === 'frost_ice') m.chilled = Math.max(m.chilled || 0, 2);
                    if (m.hp <= 0) {
                        s.runStats = s.runStats || {}; s.runStats.chemistryKills = (s.runStats.chemistryKills || 0) + 1;
                        if (typeof engine.handleMonsterKilled === 'function') engine.handleMonsterKilled(m);
                    }
                }
            }
            if (p.x === h.x && p.y === h.y && !p.godMode && !(engine.spec && engine.spec.godMode)) {
                const fireImmune = p.avatarId === 'dragon' || p.avatarId === 'golem' || hasBoon(p, 'hearth_ward');
                const gasImmune = p.avatarId === 'golem' || hasBoon(p, 'hearth_ward');
                if (h.type === 'caustic_gas' && !gasImmune) {
                    p.hp = Math.max(1, p.hp - 3); log(engine, `Caustic fumes burn your lungs! (-3 HP)`, 12);
                } else if (h.type === 'wildfire' && !fireImmune) {
                    p.hp = Math.max(1, p.hp - 6); log(engine, `Raging wildfire scorches you! (-6 HP)`, 12);
                } else if ((h.type === 'confusion_gas' || h.type === 'spore_mist') && !p.rConf) {
                    p.confused = Math.max(p.confused || 0, 4); log(engine, `Choking spore-fumes make your head spin!`, 12);
                }
            }
            if (h.duration > 0) nextHazards.push(h);
        }
        s.activeHazards = nextHazards.slice(0, 48);
    }

    function evolveAllyOnBattle(ally, engine) {
        if (!ally || (!ally.isAlly && !ally.isPet)) return;
        ally.kills = (ally.kills || 0) + 1;
        if (ally.kills === 2 && !ally.traits?.vampiric) {
            ally.traits = ally.traits || {}; ally.traits.vampiric = true;
            ally.name = `vampiric ${ally.name || ally.race || 'ally'}`;
            if (ally.race) ally.race = ally.name;
            log(engine, `Your ally drank deep of battle and gained the Vampiric trait!`);
        } else if (ally.kills === 4 && !ally.traits?.blinking) {
            ally.traits = ally.traits || {}; ally.traits.blinking = true;
            ally.name = `shadow-blinking ${ally.name || ally.race || 'ally'}`;
            if (ally.race) ally.race = ally.name;
            log(engine, `Your ally mastered phase-stepping and gained the Blinking trait!`);
        } else if (ally.kills === 7 && !ally.traits?.flame) {
            ally.traits = ally.traits || {}; ally.traits.flame = true;
            ally.name = `flame-crested ${ally.name || ally.race || 'ally'}`;
            if (ally.race) ally.race = ally.name;
            ally.hpMax = (ally.hpMax || ally.hp_max || 30) + 15;
            ally.hp_max = ally.hpMax;
            ally.hp += 15;
            log(engine, `Your ally ascended into a Flame-Crested guardian! (+15 Max HP)`);
        }
    }

    function interactAltar(engine) {
        const p = engine.state.player;
        const { map } = getMapDims(engine);
        const cell = map && map[p.y] && map[p.y][p.x];
        if (!cell || getCellFeat(map, p.x, p.y) !== FEAT.ALTAR) {
            log(engine, `There is no altar here.`);
            return false;
        }
        if (cell.pactAltar) {
            openPactShrine(engine);
            return true;
        }
        let uncursedCount = 0;
        for (const item of p.inventory) {
            if (item.beatitude === 'cursed' || item.cursed === true || item.curse === true) {
                item.beatitude = 'uncursed';
                delete item.cursed;
                delete item.curse;
                uncursedCount++;
            }
            identifyItemType(engine.state, item.name);
        }
        p.hp = p.hpMax;
        p.pw = p.pwMax;
        log(engine, `You kneel at the consecrated altar. Radiance restores you, identifies your pack, and lifts ${uncursedCount} curses.`, 14);
        return true;
    }

    function interactFountain(engine) {
        const p = engine.state.player;
        if (getCellFeat(engine.state.map, p.x, p.y) !== FEAT.FOUNTAIN) {
            log(engine, `There is no fountain here.`);
            return false;
        }
        p.hp = Math.min(p.hpMax, p.hp + 20);
        setCellFeat(engine.state.map, p.x, p.y, FEAT.FLOOR, '.');
        log(engine, `You drink the pristine spring water (+20 HP). The fountain bubbles and dries to dry stone.`);
        return true;
    }

    function interactCage(engine) {
        const p = engine.state.player;
        const mapW = engine.MAP_W || (engine.state.map && engine.state.map[0] ? engine.state.map[0].length : 66);
        const mapH = engine.MAP_H || (engine.state.map ? engine.state.map.length : 22);
        let found = false;
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                const nx = p.x + dx, ny = p.y + dy;
                if (nx >= 0 && nx < mapW && ny >= 0 && ny < mapH && getCellFeat(engine.state.map, nx, ny) === FEAT.CAGE) {
                    setCellFeat(engine.state.map, nx, ny, FEAT.FLOOR, '.');
                    const ally = { id: `liberated_${Date.now()}`, name: 'liberated captive', race: 'liberated captive', glyph: 'h', attr: 10, x: nx, y: ny, hp: 35, hpMax: 35, hp_max: 35, dmg: 7, dmgDice: '2d5', alive: true, isAlly: true, isPet: true };
                    engine.state.monsters.push(ally);
                    log(engine, `You shatter the iron cage! A grateful captive joins your party as a loyal ally!`);
                    found = true;
                    break;
                }
            }
            if (found) break;
        }
        return found;
    }

    function ensureConnected(map, mapW, mapH, points) {
        if (!points || points.length < 2) return;
        const setFloor = (x, y) => {
            if (x <= 0 || y <= 0 || x >= mapW - 1 || y >= mapH - 1) return;
            const c = map[y][x];
            if (!c || c.feat === FEAT.WALL || c.feat === FEAT.PERM_WALL || c.feat === FEAT.CHASM || c.feat === FEAT.LAVA) {
                map[y][x] = { glyph: '.', attr: 2, feat: FEAT.FLOOR, known: false, inView: false, roomLit: false };
            }
        };
        const bfsReachable = (sx, sy) => {
            const vis = new Set([`${sx},${sy}`]);
            const q = [[sx, sy]];
            while (q.length > 0) {
                const [cx, cy] = q.shift();
                for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]) {
                    const nx = cx + dx, ny = cy + dy;
                    if (nx <= 0 || ny <= 0 || nx >= mapW - 1 || ny >= mapH - 1) continue;
                    const k = `${nx},${ny}`;
                    if (vis.has(k)) continue;
                    const c = map[ny][nx];
                    if (c && isWalkable(c.feat)) { vis.add(k); q.push([nx, ny]); }
                }
            }
            return vis;
        };
        const start = points[0];
        setFloor(start.x, start.y);
        let reach = bfsReachable(start.x, start.y);
        for (let i = 1; i < points.length; i++) {
            const pt = points[i];
            setFloor(pt.x, pt.y);
            if (reach.has(`${pt.x},${pt.y}`)) continue;
            let x = start.x, y = start.y;
            while (x !== pt.x) { x += Math.sign(pt.x - x); setFloor(x, y); }
            while (y !== pt.y) { y += Math.sign(pt.y - y); setFloor(x, y); }
            reach = bfsReachable(start.x, start.y);
        }
    }

    function generateRyodTopology(engine, map, rooms, depth, layout) {
        if (!map || !rooms || rooms.length < 2) return;
        const mapH = map.length;
        const mapW = map[0] ? map[0].length : 66;
        const rng = mulberry32(mixSeed(engine.baseSeed || 0x59415344, depth * 733 + String(layout || '').length));
        const startPt = { x: engine.state.player.x, y: engine.state.player.y };
        let downPt = { x: rooms[rooms.length - 1].cx, y: rooms[rooms.length - 1].cy };
        for (let y = 1; y < mapH - 1; y++) {
            for (let x = 1; x < mapW - 1; x++) {
                if (map[y][x].feat === FEAT.DOWN_STAIR) downPt = { x, y };
            }
        }
        const protectedSet = new Set([`${startPt.x},${startPt.y}`, `${downPt.x},${downPt.y}`]);
        if (layout === 'caverns') {
            for (let y = 2; y < mapH - 2; y++) {
                for (let x = 2; x < mapW - 2; x++) {
                    if (protectedSet.has(`${x},${y}`)) continue;
                    if (map[y][x].feat === FEAT.WALL && rng() < 0.36) {
                        map[y][x] = { glyph: '.', attr: 2, feat: FEAT.FLOOR, known: false, inView: false, roomLit: false };
                    }
                }
            }
            for (let y = 3; y < mapH - 3; y++) {
                for (let x = 3; x < mapW - 3; x++) {
                    if (protectedSet.has(`${x},${y}`)) continue;
                    if (map[y][x].feat === FEAT.FLOOR && rng() < 0.045) setCellFeat(map, x, y, FEAT.WATER, '~', 11);
                    else if (map[y][x].feat === FEAT.FLOOR && rng() < 0.025) setCellFeat(map, x, y, FEAT.GAS_VENT, '^', 10);
                }
            }
        } else if (layout === 'clockwork') {
            const mx = Math.floor(mapW / 2), my = Math.floor(mapH / 2);
            for (let x = 6; x < mapW - 6; x++) {
                for (const ry of [3, mapH - 4]) {
                    if (!protectedSet.has(`${x},${ry}`)) map[ry][x] = { glyph: '.', attr: 1, feat: FEAT.FLOOR, known: false, inView: false, roomLit: true };
                }
            }
            for (let y = 3; y < mapH - 3; y++) {
                for (const rx of [6, mx, mapW - 7]) {
                    if (!protectedSet.has(`${rx},${y}`)) map[y][rx] = { glyph: '.', attr: 1, feat: FEAT.FLOOR, known: false, inView: false, roomLit: true };
                }
            }
            for (let x = 14; x < mapW - 14; x += 9) {
                if (!protectedSet.has(`${x},${my}`)) spawnHazard(engine, x, my, 'oil_slick', 25);
            }
        } else if (layout === 'magma_islands') {
            for (let y = 2; y < mapH - 2; y++) {
                for (let x = 2; x < mapW - 2; x++) {
                    if (protectedSet.has(`${x},${y}`)) continue;
                    if (Math.abs(x - startPt.x) <= 2 && Math.abs(y - startPt.y) <= 2) continue;
                    if (Math.abs(x - downPt.x) <= 2 && Math.abs(y - downPt.y) <= 2) continue;
                    if (y === startPt.y || x === downPt.x || y === Math.floor(mapH / 2)) continue;
                    if (map[y][x].feat === FEAT.FLOOR && rng() < 0.16) {
                        const isChasm = rng() < 0.45;
                        setCellFeat(map, x, y, isChasm ? FEAT.CHASM : FEAT.LAVA, isChasm ? ' ' : '~', isChasm ? 8 : 4);
                    }
                }
            }
        } else if (layout === 'arena' || layout === 'cathedral') {
            for (let y = 4; y < mapH - 4; y++) {
                for (let x = 8; x < mapW - 8; x++) {
                    if (protectedSet.has(`${x},${y}`)) continue;
                    const pillar = (x % 6 === 0) && (y % 4 === 0);
                    map[y][x] = pillar
                        ? { glyph: '#', attr: 1, feat: FEAT.WALL, known: false, inView: false, roomLit: true }
                        : { glyph: '.', attr: 1, feat: FEAT.FLOOR, known: false, inView: false, roomLit: true };
                }
            }
        }
        ensureConnected(map, mapW, mapH, [startPt, ...rooms.map(r => ({ x: r.cx, y: r.cy })), downPt]);
    }

    function stampMicroVault(engine, rooms, depth) {
        if (!rooms || rooms.length === 0) return false;
        const seed = mixSeed(engine.baseSeed || 0x59415344, depth * 101);
        const rng = mulberry32(seed);
        const templates = Content.VAULT_TEMPLATES_V4.length > 0 ? Content.VAULT_TEMPLATES_V4 : [
            { id: 'mithril_forge', name: 'Mithril Forge', w: 5, h: 5, layout: ['#####', '#..G#', '#.A.#', '#...#', '##+##'], featMap: { 'A': FEAT.ANVIL, 'G': FEAT.GAS_VENT, '#': FEAT.WALL, '.': FEAT.FLOOR, '+': FEAT.OPEN_DOOR } }
        ];
        const candidatesFor = (v) => rooms.filter(r => {
            const rw = r.w != null ? r.w : (r.x1 - r.x0 + 1);
            const rh = r.h != null ? r.h : (r.y1 - r.y0 + 1);
            return rw >= v.w && rh >= v.h;
        });
        let vault = templates[Math.floor(rng() * templates.length)];
        let cands = candidatesFor(vault);
        if (cands.length === 0) {
            vault = templates.find(v => candidatesFor(v).length > 0) || vault;
            cands = candidatesFor(vault);
        }
        if (cands.length === 0) return false;
        const targetRoom = cands[Math.floor(rng() * cands.length)];
        const rw = targetRoom.w != null ? targetRoom.w : (targetRoom.x1 - targetRoom.x0 + 1);
        const rh = targetRoom.h != null ? targetRoom.h : (targetRoom.y1 - targetRoom.y0 + 1);
        const rx = targetRoom.x != null ? targetRoom.x : targetRoom.x0;
        const ry = targetRoom.y != null ? targetRoom.y : targetRoom.y0;
        const ox = rx + Math.floor((rw - vault.w) / 2);
        const oy = ry + Math.floor((rh - vault.h) / 2);
        const { map, mapW, mapH } = getMapDims(engine);
        const px = engine.state && engine.state.player ? engine.state.player.x : -1;
        const py = engine.state && engine.state.player ? engine.state.player.y : -1;
        const glyphForFeat = { [FEAT.ANVIL]: '0', [FEAT.GAS_VENT]: '^', [FEAT.WALL]: '#', [FEAT.FLOOR]: '.', [FEAT.OPEN_DOOR]: "'", [FEAT.CLOSED_DOOR]: '+', [FEAT.ALTAR]: '_', [FEAT.FOUNTAIN]: '{', [FEAT.CAGE]: '#', [FEAT.RUNE_VAULT]: '8', [FEAT.TRAP]: '^', [FEAT.LAVA]: '~', [FEAT.WATER]: '~' };
        engine.state._pendingVaultObjects = engine.state._pendingVaultObjects || [];
        engine.state._pendingVaultMonsters = engine.state._pendingVaultMonsters || [];
        const pedestalSpots = [];
        const vaultId = `ryod_vault_${depth}_${vault.id}`;
        for (let vy = 0; vy < vault.h; vy++) {
            for (let vx = 0; vx < vault.w; vx++) {
                const char = vault.layout[vy][vx];
                const feat = vault.featMap[char] !== undefined ? vault.featMap[char] : FEAT.FLOOR;
                const gx = ox + vx, gy = oy + vy;
                if (gx > 0 && gx < mapW - 1 && gy > 0 && gy < mapH - 1) {
                    const curFeat = getCellFeat(map, gx, gy);
                    if (curFeat === FEAT.UP_STAIR || curFeat === FEAT.DOWN_STAIR || (gx === px && gy === py)) continue;
                    setCellFeat(map, gx, gy, feat, glyphForFeat[feat] || '.');
                    if (vault.isPactChapel && char === 'P') { map[gy][gx].pactAltar = true; map[gy][gx].deity = 'The Infernal Ledger'; }
                    if (vault.isChoiceVault && char === 'R') pedestalSpots.push({ x: gx, y: gy });
                    if (char === '$') engine.state._pendingVaultObjects.push({ kind: 'gold', name: 'vault hoard', glyph: '$', attr: 14, amount: 45 + depth * 12, x: gx, y: gy, count: 1 });
                    if (vault.isWyrmHoard && char === 'D') {
                        engine.state._pendingVaultMonsters.push({
                            id: 8500 + depth * 10, race: 'sleeping hoard wyrm', glyph: 'D', attr: 4, x: gx, y: gy,
                            hp: 36 + depth * 6, hp_max: 36 + depth * 6, ac: 3, dmg: 10 + depth, exp: 60 + depth * 10,
                            speed: 105, asleep: true, wyrmHoard: true, lore: 'Slumbering dragon coiled atop glittering coins.'
                        });
                    }
                }
            }
        }
        if (vault.isChoiceVault && pedestalSpots.length > 0) {
            const choices = [
                { kind: 'weapon', name: 'runic broadsword of Flame', glyph: ')', attr: 4, bonus: 3, brand: 'flame', weight: 38, tval: 23, sval: 16 },
                { kind: 'ring', name: 'ring of speed', glyph: '=', attr: 11, speedBonus: 5, weight: 2, tval: 45, sval: 7 },
                { kind: 'wand', name: 'wand of lightning bolts [6/6]', glyph: '-', attr: 14, charges: 6, weight: 12, tval: 65, sval: 8 }
            ];
            pedestalSpots.forEach((sp, i) => {
                const tpl = choices[i % choices.length];
                engine.state._pendingVaultObjects.push({ ...tpl, x: sp.x, y: sp.y, count: 1, vaultId, vaultLocked: false, isChoicePedestal: true });
            });
        }
        return true;
    }

    function flushPendingVaultEntities(engine) {
        if (!engine || !engine.state) return;
        const s = engine.state;
        if (Array.isArray(s._pendingVaultObjects) && s._pendingVaultObjects.length > 0) {
            s.objects = s.objects || [];
            for (const o of s._pendingVaultObjects) s.objects.push(o);
            s._pendingVaultObjects = [];
        }
        if (Array.isArray(s._pendingVaultMonsters) && s._pendingVaultMonsters.length > 0) {
            s.monsters = s.monsters || [];
            for (const m of s._pendingVaultMonsters) {
                if (!s.monsters.some(ex => ex.x === m.x && ex.y === m.y)) s.monsters.push(m);
            }
            s._pendingVaultMonsters = [];
        }
    }

    function checkRelicClaim(engine, item) {
        const p = engine.state.player;
        const bp = (engine.spec && engine.spec.ryodBlueprint) || {};
        if (bp.victoryMode !== 'relic_ascent') return false;
        if (item && (item.isGoalArtifact || item.name === (engine.spec.goalItemName || 'Amulet of Yendor'))) {
            p.hasAmulet = true;
            log(engine, `You clutch the sacred ${item.name}! The dungeon shudders. Ascend to DL 1 and climb to freedom!`, 14);
            return true;
        }
        return false;
    }

    function onAscentFloorEnter(engine) {
        const p = engine.state.player;
        if (!p.hasAmulet) return;
        const map = engine.state.map;
        const mapW = engine.MAP_W || (map && map[0] ? map[0].length : 66);
        const mapH = engine.MAP_H || (map ? map.length : 22);
        let hx = Math.min(mapW - 2, Math.max(1, p.x + 2));
        let hy = Math.min(mapH - 2, Math.max(1, p.y + 2));
        if (map && getCellFeat(map, hx, hy) !== FEAT.FLOOR) {
            outer: for (let dy = -3; dy <= 3; dy++) {
                for (let dx = -3; dx <= 3; dx++) {
                    if (dx === 0 && dy === 0) continue;
                    const tx = p.x + dx, ty = p.y + dy;
                    if (tx > 0 && tx < mapW - 1 && ty > 0 && ty < mapH - 1 && getCellFeat(map, tx, ty) === FEAT.FLOOR) {
                        hx = tx; hy = ty; break outer;
                    }
                }
            }
        }
        const hpVal = 60 + ((engine.state.depth || 1) * 5);
        const hunter = {
            id: `apex_hunter_${Date.now()}`,
            name: 'Apex Relic Hunter',
            race: 'Apex Relic Hunter',
            glyph: 'A',
            attr: 14,
            x: hx,
            y: hy,
            hp: hpVal,
            hpMax: hpVal,
            hp_max: hpVal,
            dmg: 14,
            dmgDice: '3d6',
            alive: true,
            isBoss: true
        };
        engine.state.monsters.push(hunter);
        log(engine, `A relentless ${hunter.name} tracks the resonant pulse of the Relic!`);
    }

    function processMonsterTraitsAndBossPhases(engine, mon, dist, inView) {
        if (!engine || !engine.state || !mon || mon.hp <= 0) return false;
        const s = engine.state;
        const p = s.player;
        const mLower = String(mon.race || '').toLowerCase();
        if (mon.asleep) {
            if (dist <= 2.2 && p.activeSong !== 'silence') {
                mon.asleep = false;
                log(engine, `⚠️ ${mon.race} stirs awake!`, 12);
            } else { return true; }
        }
        if (mon.paralyzed > 0) { mon.paralyzed--; return true; }
        if (mon.confused > 0) { mon.confused--; if (rngNextInt(engine, 100) < 55) return true; }
        if (/troll/i.test(mLower) && !(mon.burning > 0) && mon.hp < (mon.hp_max || mon.hp)) {
            mon.hp = Math.min(mon.hp_max || mon.hp, mon.hp + 3);
        }
        if (mon.isBoss && inView) {
            const hpMax = mon.hp_max || mon.hp || 50;
            const pct = mon.hp / hpMax;
            const targetPhase = pct <= 0.34 ? 3 : (pct <= 0.67 ? 2 : 1);
            if ((mon.bossPhase || 1) < targetPhase) {
                mon.bossPhase = targetPhase;
                mon.speed = (mon.speed || 115) + 8;
                const bp = s.ryodBlueprint || (engine.spec && engine.spec.ryodBlueprint) || {};
                const taunt = (bp.wovenStory && bp.wovenStory.nemesisTaunt) || `Witness the ${targetPhase === 3 ? 'final' : 'true'} wrath of ${mon.race}!`;
                log(engine, `🔥 [BOSS PHASE ${targetPhase}] ${mon.race}: "${taunt}"`, 14);
                emitVfx(engine, 'impact', 'chaos', mon.x, mon.y, mon.x, mon.y, 2);
            }
            if (mon.bossTelegraph && Array.isArray(mon.bossTelegraph.tiles)) {
                const tiles = mon.bossTelegraph.tiles;
                const elem = mon.bossTelegraph.elem || 'fire';
                mon.bossTelegraph = null;
                const pHit = tiles.some(t => t.x === p.x && t.y === p.y);
                emitVfx(engine, 'ball', elem, mon.x, mon.y, tiles[0].x, tiles[0].y, 2);
                for (const t of tiles) spawnHazard(engine, t.x, t.y, elem === 'cold' ? 'frost_ice' : 'wildfire', 2);
                if (pHit && !p.godMode && !(engine.spec && engine.spec.godMode)) {
                    const bDmg = Math.max(8, Math.round((mon.dmg || 14) * 1.4));
                    p.hp -= bDmg;
                    s.runStats = s.runStats || {}; s.runStats.bossHitsTaken = (s.runStats.bossHitsTaken || 0) + 1;
                    log(engine, `💥 ${mon.race}'s telegraphed ${elem} surge strikes you for ${bDmg} dmg!`, 4);
                    if (typeof engine._checkLethalOrLifesave === 'function') engine._checkLethalOrLifesave(mon.race);
                }
                return true;
            }
            const teleChance = hasPact(engine, 'apex_bosses') ? 45 : 30;
            if (!(mon.silenced > 0) && dist <= 5 && rngNextInt(engine, 100) < teleChance) {
                const tiles = [];
                for (let dx = -1; dx <= 1; dx++) {
                    for (let dy = -1; dy <= 1; dy++) {
                        if (Math.abs(dx) + Math.abs(dy) <= 1) tiles.push({ x: p.x + dx, y: p.y + dy });
                    }
                }
                mon.bossTelegraph = { tiles, elem: (mon.bossPhase || 1) >= 3 ? 'chaos' : 'fire' };
                for (const t of tiles) spawnHazard(engine, t.x, t.y, 'telegraph_warn', 1);
                log(engine, `⚠️ ${mon.race} charges a devastating blast around (${p.x},${p.y}) — step clear!`, 14);
                return true;
            }
        }
        if (mLower.includes('cockatrice') && inView && !(mon.silenced > 0)) {
            if (mon.petrifyTelegraph) {
                mon.petrifyTelegraph = false;
                if (dist <= 5 && !p.godMode && !(engine.spec && engine.spec.godMode)) {
                    p.hp -= 10; p.weakened = Math.max(p.weakened || 0, 5);
                    log(engine, `🪨 The ${mon.race}'s petrifying gaze stiffens your limbs! (-10 HP, Weakened)`, 12);
                    if (typeof engine._checkLethalOrLifesave === 'function') engine._checkLethalOrLifesave(mon.race);
                    return true;
                }
            } else if (dist <= 4 && rngNextInt(engine, 100) < 35) {
                mon.petrifyTelegraph = true;
                spawnHazard(engine, p.x, p.y, 'telegraph_warn', 1);
                log(engine, `⚠️ The ${mon.race}'s eyes flare amber — break line of sight next turn!`, 14);
                return true;
            }
        }
        if (/mind flayer/i.test(mLower) && inView && dist <= 5 && !(mon.silenced > 0) && rngNextInt(engine, 100) < 30) {
            p.pw = Math.max(0, (p.pw || 0) - 2);
            if (!p.rConf) p.confused = Math.max(p.confused || 0, 2);
            log(engine, `🧠 ${mon.race} lashes your mind with a psychic tether! (-2 PW)`, 13);
            return true;
        }
        if (/turret/i.test(mLower) && inView && (mon.x === p.x || mon.y === p.y) && dist <= 7 && !(mon.silenced > 0)) {
            const beamDmg = Math.max(5, mon.dmg || 8);
            emitVfx(engine, 'bolt', 'fire', mon.x, mon.y, p.x, p.y, 0);
            if (!p.godMode && !(engine.spec && engine.spec.godMode)) p.hp -= beamDmg;
            log(engine, `🔴 ${mon.race} fires a calibrated cardinal beam! (-${beamDmg} HP)`, 12);
            if (typeof engine._checkLethalOrLifesave === 'function') engine._checkLethalOrLifesave(mon.race);
            return true;
        }
        return false;
    }

    function getAvatarHoardAcBonus(player) {
        if (!player || player.avatarId !== 'dragon') return 0;
        return Math.min(8, Math.floor((player.gold || 0) / 75));
    }

    function tryPhylacteryRevive(engine) {
        const s = engine && engine.state;
        const p = s && s.player;
        if (!p || p.avatarId !== 'lich' || !s.phylactery || !s.phylactery.intact) return false;
        s.phylactery.intact = false;
        p.hp = Math.max(10, Math.floor(p.hpMax * 0.6));
        p.pw = p.pwMax;
        if (s.phylactery.depth === s.depth) { p.x = s.phylactery.x; p.y = s.phylactery.y; }
        if (typeof engine.updateVisibility === 'function') engine.updateVisibility();
        emitVfx(engine, 'impact', 'dark', p.x, p.y, p.x, p.y, 2);
        log(engine, `💀 PHYLACTERY REFORMATION! Your soul snaps back into your hidden phylactery (60% HP)!`, 14);
        return true;
    }

    function applyPhylacteryShield(playerOrEngine, incomingDmg) {
        const player = (playerOrEngine && playerOrEngine.state && playerOrEngine.state.player) ? playerOrEngine.state.player : playerOrEngine;
        if (!player || player.avatarId !== 'lich' || player.pw <= 0) return incomingDmg;
        const absorb = Math.min(Math.floor(incomingDmg * 0.5), player.pw);
        player.pw -= absorb;
        return incomingDmg - absorb;
    }

    function applyVampireLeech(playerOrEngine, damageDealt) {
        const player = (playerOrEngine && playerOrEngine.state && playerOrEngine.state.player) ? playerOrEngine.state.player : playerOrEngine;
        if (!player || player.avatarId !== 'vampire' || damageDealt <= 0) return 0;
        const heal = Math.max(1, Math.floor(damageDealt * 0.25));
        player.hp = Math.min(player.hpMax, player.hp + heal);
        player.bloodlust = Math.min(100, (player.bloodlust || 40) + 12);
        return heal;
    }

    function cycleBeholderGaze(engine) {
        const p = engine && engine.state && engine.state.player;
        if (!p) return 'disintegration';
        const modes = ['disintegration', 'antimagic', 'sleep'];
        const next = modes[(modes.indexOf(p.gazeMode || 'disintegration') + 1) % modes.length];
        p.gazeMode = next;
        log(engine, `👁️ Central Eye calibrated to [${next.toUpperCase()} RAY].`, 13);
        return next;
    }

    function fireBeholderGaze(engine, dx = 0, dy = 0) {
        const s = engine.state;
        const p = s.player;
        const { map, mapW, mapH } = getMapDims(engine);
        const mode = p.gazeMode || 'disintegration';
        let sx = Math.sign(dx), sy = Math.sign(dy);
        if (sx === 0 && sy === 0) {
            const near = (s.monsters || []).filter(m => m.hp > 0 && !m.isPet && !m.peaceful && map[m.y] && map[m.y][m.x] && map[m.y][m.x].inView)
                .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
            if (near) { sx = Math.sign(near.x - p.x); sy = Math.sign(near.y - p.y); }
        }
        if (sx === 0 && sy === 0) sx = 1;
        for (let step = 1; step <= 6; step++) {
            const tx = p.x + sx * step, ty = p.y + sy * step;
            if (tx <= 0 || ty <= 0 || tx >= mapW - 1 || ty >= mapH - 1) break;
            const feat = getCellFeat(map, tx, ty);
            if (feat === FEAT.WALL || feat === FEAT.CLOSED_DOOR) {
                if (mode === 'disintegration') {
                    setCellFeat(map, tx, ty, FEAT.FLOOR, '.');
                    emitVfx(engine, 'bolt', 'chaos', p.x, p.y, tx, ty, 0);
                    if (typeof engine.updateVisibility === 'function') engine.updateVisibility();
                    log(engine, `👁️ Your Disintegration Ray vaporizes solid stone into open passage!`, 14);
                    return true;
                }
                break;
            }
            const mon = (s.monsters || []).find(m => m.hp > 0 && !m.isPet && m.x === tx && m.y === ty);
            if (mon) {
                if (mode === 'antimagic') {
                    mon.silenced = 4; mon.bossTelegraph = null; mon.petrifyTelegraph = false;
                    emitVfx(engine, 'bolt', 'mana', p.x, p.y, tx, ty, 0);
                    log(engine, `👁️ Antimagic Ray silences ${mon.race} for 4 turns!`, 11);
                } else if (mode === 'sleep') {
                    mon.asleep = true; mon.paralyzed = 2;
                    emitVfx(engine, 'bolt', 'cold', p.x, p.y, tx, ty, 0);
                    log(engine, `👁️ Sleep Ray lulls ${mon.race} into deep slumber!`, 11);
                } else {
                    const dmg = 24 + rngNextInt(engine, 6);
                    mon.hp -= dmg; emitVfx(engine, 'bolt', 'chaos', p.x, p.y, tx, ty, 0);
                    log(engine, `👁️ Disintegration Ray blasts ${mon.race} for ${dmg} damage!`, 14);
                    if (mon.hp <= 0 && typeof engine.handleMonsterKilled === 'function') engine.handleMonsterKilled(mon);
                }
                return true;
            }
        }
        emitVfx(engine, 'bolt', mode === 'sleep' ? 'cold' : 'chaos', p.x, p.y, p.x + sx * 4, p.y + sy * 4, 0);
        log(engine, `👁️ Your ${mode} beam crackles across the chamber.`, 11);
        return true;
    }

    function updateMinotaurMomentum(engine, dx, dy) {
        const p = engine && engine.state && engine.state.player;
        if (!p || p.avatarId !== 'minotaur') return 0;
        const dirKey = `${Math.sign(dx)},${Math.sign(dy)}`;
        if (p.lastMoveDir === dirKey) p.momentum = Math.min(4, (p.momentum || 0) + 1);
        else { p.lastMoveDir = dirKey; p.momentum = 1; }
        return p.momentum;
    }

    function activateAvatarPower(engine) {
        if (!engine || !engine.state || !engine.state.player) return false;
        const s = engine.state;
        const p = s.player;
        const { map, mapW, mapH } = getMapDims(engine);
        if (p.avatarId === 'dragon') {
            const greedMult = 1 + Math.floor((p.gold || 0) / 100) * 0.15;
            const hostiles = (s.monsters || []).filter(m => !m.isPet && !m.peaceful && !m.captive && map[m.y] && map[m.y][m.x] && map[m.y][m.x].inView);
            const dmg = Math.round((22 + rngNextInt(engine, 8)) * greedMult);
            for (const h of hostiles.slice()) {
                h.hp -= dmg; h.burning = Math.max(h.burning || 0, 3);
                emitVfx(engine, 'ball', 'fire', p.x, p.y, h.x, h.y, 1);
                if (h.hp <= 0 && typeof engine.handleMonsterKilled === 'function') engine.handleMonsterKilled(h);
            }
            for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
                const wx = p.x + dx, wy = p.y + dy;
                if (wx > 1 && wy > 1 && wx < mapW - 2 && wy < mapH - 2 && getCellFeat(map, wx, wy) === FEAT.WALL) {
                    setCellFeat(map, wx, wy, FEAT.LAVA, '~', 4); break;
                }
            }
            triggerElementalReaction(engine, 'fire', p.x, p.y);
            log(engine, `🐉 Hoard-fueled Dragon Breath (${Math.round(greedMult * 100)}%) sears ${hostiles.length} foe(s)!`, 14);
            return true;
        }
        if (p.avatarId === 'beholder') { cycleBeholderGaze(engine); fireBeholderGaze(engine, 0, 0); return true; }
        if (p.avatarId === 'lich') {
            s.phylactery = { depth: s.depth, x: p.x, y: p.y, intact: true };
            emitVfx(engine, 'impact', 'dark', p.x, p.y, p.x, p.y, 2);
            log(engine, `💀 You anchor your soul-Phylactery at DL ${s.depth} (${p.x},${p.y})!`, 14);
            return true;
        }
        if (p.avatarId === 'vampire') {
            p.batForm = !p.batForm;
            p.speedBoost = p.batForm ? Math.max(p.speedBoost || 0, 10) : 0;
            log(engine, p.batForm ? `🦇 You dissolve into swift Bat-Form! (Fly chasms/lava, +Speed, 1.75x damage taken)` : `🧛 You resume your Vampire Scion form.`, 13);
            return true;
        }
        if (p.avatarId === 'golem') {
            const metalIdx = (p.inventory || []).findIndex(it => !it.equipped && (it.kind === 'weapon' || it.kind === 'armor') && !/leather|robe|cloak|staff/i.test(it.name || ''));
            if (metalIdx >= 0) {
                const consumed = p.inventory.splice(metalIdx, 1)[0];
                if (typeof engine.reindexInventory === 'function') engine.reindexInventory();
                p.hpMax += 4; p.hp += 4; p.str += 1; p.golemAcBonus = (p.golemAcBonus || 0) + 1;
                if (typeof engine.recalcPlayerDefenses === 'function') engine.recalcPlayerDefenses();
                log(engine, `🗿 You smelt & absorb ${consumed.name} into your iron chassis! (+4 Max HP, +1 STR, +1 AC)`, 14);
                return true;
            }
            const adj = (s.monsters || []).filter(m => !m.isPet && !m.peaceful && m.hp > 0 && Math.hypot(m.x - p.x, m.y - p.y) <= 1.8);
            for (const f of adj.slice()) {
                f.hp -= 18; shoveEntity(engine, f, f.x - p.x, f.y - p.y, 2);
                if (f.hp <= 0 && typeof engine.handleMonsterKilled === 'function') engine.handleMonsterKilled(f);
            }
            emitVfx(engine, 'impact', 'elec', p.x, p.y, p.x, p.y, 2);
            log(engine, `🗿 Seismic Ground Slam rattles the dungeon, shoving ${adj.length} adjacent foe(s)!`, 14);
            return true;
        }
        if (p.avatarId === 'minotaur') {
            const near = (s.monsters || []).filter(m => !m.isPet && !m.peaceful && m.hp > 0 && Math.hypot(m.x - p.x, m.y - p.y) <= 4)
                .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
            if (near) {
                const dmg = 18 + (p.momentum || 1) * 8;
                near.hp -= dmg; shoveEntity(engine, near, near.x - p.x, near.y - p.y, 2);
                if (near.hp <= 0 && typeof engine.handleMonsterKilled === 'function') engine.handleMonsterKilled(near);
                log(engine, `🐂 Labyrinth Gore Charge slams ${near.race} for ${dmg} dmg!`, 14);
            } else {
                p.momentum = 4; log(engine, `🐂 You snort furiously, priming full 4x Gore Momentum!`, 14);
            }
            return true;
        }
        if (p.innatePower && typeof engine.castActivePower === 'function') { engine.castActivePower(p.innatePower); return true; }
        return false;
    }

    function spawnRivalAdventurer(engine, rooms, depth) {
        const s = engine && engine.state;
        if (!s || !rooms || rooms.length < 3 || depth < 2) return null;
        if (!hasPact(engine, 'rival_hunter') && depth % 3 !== 0) return null;
        const rm = rooms[rooms.length - 2];
        if ((s.monsters || []).some(m => m.x === rm.cx && m.y === rm.cy)) return null;
        const rivalNames = ['Valerius the Relic-Hunter', 'Lyra of the Silver Pact', 'Kaelen the Ash-Stalker', 'Sora the Wandering Ronin'];
        const name = (StoryEngine && typeof StoryEngine.resolvePersistentRivalIdentity === 'function')
            ? StoryEngine.resolvePersistentRivalIdentity(engine, depth)
            : rivalNames[(depth + (engine.baseSeed || 0)) % rivalNames.length];
        if (StoryEngine) {
            const st = StoryEngine.ensureStoryState(engine);
            if (st && (st.rivalState === 'slain' || st.rivalState === 'allied' || st.rivalPayoffDone)) return null;
        }
        const rival = { id: 9500 + depth, race: name, glyph: '@', attr: 11, x: rm.cx, y: rm.cy, hp: 40 + depth * 6, hp_max: 40 + depth * 6, ac: 4, dmg: 10 + depth, exp: 80 + depth * 15, speed: 115, isRival: true, peaceful: true, lore: 'A rival delver racing you for the vault relics.' };
        s.monsters.push(rival);
        log(engine, `⚔️ Rival Adventurer "${name}" has entered Floor ${depth}! Bump to parley.`, 11);
        return rival;
    }

    function resolveRivalParley(engine, choiceIdx) {
        const s = engine && engine.state;
        const p = s && s.player;
        const rival = s && s.pendingRival;
        s.pendingRival = null; s.menuMode = 'none'; s.pendingPrompt = '';
        if (!rival || !p) return false;
        if (choiceIdx === 0) {
            if (p.gold >= 40) {
                p.gold -= 40;
                p.inventory.push({ kind: 'scroll', name: 'scroll of universal enchantment', glyph: '?', attr: 14, enchantGain: 1, count: 1, weight: 5, tval: 70, sval: 15 });
                if (typeof engine.reindexInventory === 'function') engine.reindexInventory();
                log(engine, `🤝 You trade 40 gold with ${rival.race} for a Scroll of Enchanting!`, 14);
            } else { log(engine, `${rival.race} scoffs: "Bring 40 gold next time, delver."`, 11); }
        } else if (choiceIdx === 1) {
            rival.peaceful = true; rival.isPet = true; rival.isAlly = true; rival.isRival = false;
            log(engine, `🛡️ ${rival.race} clasps gauntlets with you and joins your party!`, 10);
        } else {
            rival.peaceful = false; rival.isBoss = true;
            log(engine, `⚔️ "${rival.race}" draws steel! Duel to the death for their relic stash!`, 12);
        }
        if (StoryEngine && typeof StoryEngine.applyRivalOutcome === 'function') {
            StoryEngine.applyRivalOutcome(engine, choiceIdx, rival);
        }
        return true;
    }

    function openPactShrine(engine) {
        if (!engine || !engine.state) return [];
        const s = engine.state;
        const active = Array.isArray(s.pacts) ? s.pacts : [];
        const candidates = Content.DEVIL_PACTS.filter(pt => !active.includes(pt.id));
        if (candidates.length === 0) { log(engine, `The Devil Shrine crumbles — you already bear every infernal pact.`); return []; }
        const picks = candidates.slice(0, 2);
        s.pendingPacts = picks; s.menuMode = 'pact_shrine';
        s.pendingPrompt = 'Devil Pact Shrine — Seal a Pact for Heat & Power ([1-2/a-b] or [ESC] Refuse)';
        return picks;
    }

    function acceptDevilPact(engine, idx) {
        const s = engine && engine.state;
        const p = s && s.player;
        const picks = (s && s.pendingPacts) || [];
        const chosen = picks[idx];
        s.pendingPacts = null; s.menuMode = 'none'; s.pendingPrompt = '';
        if (!chosen || !p) return null;
        s.pacts = Array.isArray(s.pacts) ? s.pacts : [];
        if (!s.pacts.includes(chosen.id)) s.pacts.push(chosen.id);
        s.pactHeat = getPactHeat(s.pacts);
        log(engine, `🔥 DEVIL PACT SEALED: ${chosen.name} (+${chosen.heat} Heat) — ${chosen.rewardDesc}!`, 14);
        offerBoonDraft(engine, 'Devil Pact Offering');
        return chosen;
    }

    function spawnBonesGhosts(engine, rooms, depth) {
        const s = engine && engine.state;
        const bp = s && (s.ryodBlueprint || (engine.spec && engine.spec.ryodBlueprint));
        if (!s || !bp || !Array.isArray(bp.bonesGhosts) || !rooms || rooms.length < 2) return 0;
        let count = 0;
        for (const ghost of bp.bonesGhosts.slice(0, 3)) {
            if (!ghost || Number(ghost.depth || 1) !== Number(depth)) continue;
            const rm = rooms[(count + 1) % rooms.length];
            if ((s.monsters || []).some(m => m.x === rm.cx && m.y === rm.cy)) continue;
            s.monsters.push({
                id: 9700 + count + depth * 10, race: `Shade of ${ghost.name || 'Fallen Hero'}`, glyph: 'G', attr: 13,
                x: rm.cx, y: rm.cy, hp: Math.max(24, Number(ghost.hp) || 38), hp_max: Math.max(24, Number(ghost.hp) || 38),
                ac: 3, dmg: Math.max(8, Number(ghost.dmg) || 12), exp: 75, speed: 115, isBonesGhost: true,
                isWantedBounty: true, bountyRewardGold: 90, lore: `Fell here to ${ghost.diedFrom || 'the depths'}. "${ghost.quote || 'Beware the dark...'}"`
            });
            log(engine, `👻 A spectral Bones Ghost (${ghost.name || 'Fallen Hero'}) haunts this floor!`, 13);
            count++;
        }
        return count;
    }

    function computeRunSummary(engine) {
        const s = (engine && engine.state) || {};
        const p = s.player || {};
        const stats = s.runStats || {};
        const pacts = Array.isArray(s.pacts) ? s.pacts : [];
        const pactHeat = getPactHeat(pacts);
        const heatMultiplier = Number((1 + pactHeat * 0.15).toFixed(2));
        const kills = Object.values(s.killLedger || {}).reduce((acc, v) => acc + (Number(v) || 0), 0);
        const depthBonus = (s.maxDepth || s.depth || 1) * 120;
        const victoryBonus = p.winner ? 2000 : 0;
        const speedBonus = p.winner ? Math.max(0, 1200 - (s.turn || 0)) : 0;
        const baseScore = depthBonus + kills * 25 + (stats.vaultsCleared || 0) * 150 + (stats.flawlessBosses || 0) * 300 + victoryBonus + speedBonus + Math.floor((p.gold || 0) / 2);
        const score = Math.round(baseScore * heatMultiplier * (s.scoreMultiplier || 1));
        const trophies = [];
        if ((stats.chemistryReactions || 0) >= 3) trophies.push('alchemist');
        if (p.winner && p.isMonsterAvatar) trophies.push('wyrm_king');
        if ((stats.xomPranks || 0) >= 3) trophies.push('xom_favorite');
        if ((stats.flawlessBosses || 0) >= 1) trophies.push('flawless_slayer');
        if (p.winner && engine.spec && (engine.spec.victoryMode === 'ascension' || engine.spec.victoryMode === 'relic_ascent')) trophies.push('relic_escapee');
        if ((stats.chemistryKills || 0) >= 1) trophies.push('chemistry_master');
        if (Array.isArray(p.synergies) && p.synergies.length >= 1) trophies.push('chimera_synergist');
        if (p.winner && pactHeat >= 3) trophies.push('pact_bearer');
        return {
            score, pactHeat, heatMultiplier, turns: s.turn || 0, depth: s.maxDepth || s.depth || 1, kills,
            vaultsCleared: stats.vaultsCleared || 0, flawlessBosses: stats.flawlessBosses || 0,
            boons: Array.isArray(p.boons) ? p.boons.slice() : [],
            synergies: Array.isArray(p.synergies) ? p.synergies.slice() : [],
            pacts: pacts.slice(), trophies, winner: Boolean(p.winner)
        };
    }

    function checkAvatarScaleEvolution(playerOrEngine, depth) {
        const player = (playerOrEngine && playerOrEngine.state && playerOrEngine.state.player) ? playerOrEngine.state.player : playerOrEngine;
        const d = depth != null ? depth : ((playerOrEngine && playerOrEngine.state) ? playerOrEngine.state.depth : 1);
        if (!player || player.avatarId !== 'dragon') return;
        const stages = AVATARS.dragon.stages;
        let stageIdx = 0;
        if (player.level >= 30 || d >= 15 || (player.enchantments || 0) >= 6) stageIdx = 3;
        else if (player.level >= 20 || d >= 10 || (player.enchantments || 0) >= 4) stageIdx = 2;
        else if (player.level >= 10 || d >= 5 || (player.enchantments || 0) >= 2) stageIdx = 1;
        const targetStage = stages[stageIdx];
        if (!player._evolvedStages) player._evolvedStages = { Wyrmling: true };
        if (player.dragonStage !== targetStage) {
            player.dragonStage = targetStage;
            player.roleName = `Red Dragon (${targetStage})`;
            if (!player._evolvedStages[targetStage]) {
                player._evolvedStages[targetStage] = true;
                player.hpMax += 15;
                player.hp += 15;
                player.bonusAc = (player.bonusAc || 0) + 2;
                player.ac += 2;
            }
        }
    }

    function hasMutator(specOrBp, id) {
        if (!specOrBp || !id) return false;
        const bp = specOrBp.ryodBlueprint || specOrBp;
        if (specOrBp.mutatorId === id || bp.mutatorId === id) return true;
        if (Array.isArray(specOrBp.mutators) && specOrBp.mutators.includes(id)) return true;
        if (Array.isArray(bp.mutators) && bp.mutators.includes(id)) return true;
        return false;
    }

    return {
        FEAT, Content, parseSeed, mixSeed, mulberry32, buildAppearanceMap, getDisplayItemName, identifyItemType,
        SONGS, STANCES, DEITIES, AVATARS, resolveActiveSystems, hasMutator,
        hasBoon, hasSynergy, hasPact, getPactHeat, offerBoonDraft, selectBoon, checkDuoSynergies,
        toggleSong, tickSongResonance, toggleStance, smithAtAnvil, assignFloorBounty, onBountyKilled,
        recordKillPiety, invokeDeityPower, triggerXomPrank, spawnHazard, pushHazard,
        triggerElementalReaction, shoveEntity, tickActiveHazards,
        evolveAllyOnBattle, interactAltar, interactFountain, interactCage,
        generateRyodTopology, stampMicroVault, flushPendingVaultEntities,
        processMonsterTraitsAndBossPhases, checkRelicClaim, onAscentFloorEnter,
        activateAvatarPower, cycleBeholderGaze, fireBeholderGaze, tryPhylacteryRevive,
        updateMinotaurMomentum, applyPhylacteryShield, applyVampireLeech,
        checkAvatarScaleEvolution, getAvatarHoardAcBonus,
        spawnRivalAdventurer, resolveRivalParley, openPactShrine, acceptDevilPact,
        spawnBonesGhosts, computeRunSummary,
        isInnateFlyer, StoryEngine
    };
});
