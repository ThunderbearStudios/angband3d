/**
 * ChronicleLLMBridge — Multi-LLM BYOK Adapter for The Living Chronicle & Voiced Lorekeeper
 * Supports Google Gemini (2.5 Flash / 1.5 Flash), OpenAI (GPT-4o / GPT-4o-mini),
 * Anthropic Claude (3.5 Haiku / Sonnet), and Local/OpenRouter (Ollama / LM Studio).
 * Gracefully falls back to offline procedural Tolkien lore on any network or parsing failure.
 */

// Curated Google AI Studio Free Tier model chain for automatic failover in order of confirmed working capability
const FREE_TIER_CHAIN = [
    'gemini-3.8-flash',      // Flagship Flash (Highest intelligence, New Stable)
    'gemini-3.7-flash',      // Fast cascade tier (Stable)
    'gemini-3.6-flash',      // Balanced Flash (Stable)
    'gemini-3.5-flash',      // Foundational Flash (Stable)
    'gemini-3.5-flash-lite', // High-throughput, ultra-cost-effective skirmish/parley tier (Stable)
    'gemini-3.1-flash-lite', // Frontier-class lightweight (Stable)
    'gemini-4-hydrogen'      // Next-gen frontier reasoning & narrative model
];

function redactSecret(val, secret = '') {
    if (!val || typeof val !== 'string') return val;
    let sanitized = val;
    if (secret && secret.length > 5) {
        sanitized = sanitized.split(secret).join('[PROTECTED_KEY]');
    }
    return sanitized;
}

const getGrounder = () => (typeof ChronicleGrounder !== 'undefined')
    ? ChronicleGrounder
    : ((typeof require === 'function') ? require('./chronicle-grounder.js') : null);

const CHAPTER_RESPONSE_SCHEMA = {
    type: 'OBJECT',
    properties: {
        title: { type: 'STRING' },
        prose: { type: 'STRING' },
        summary: { type: 'STRING' },
        dialogue: {
            type: 'OBJECT',
            nullable: true,
            properties: {
                speaker: { type: 'STRING', nullable: true },
                text: { type: 'STRING', nullable: true }
            }
        }
    },
    required: ['prose']
};

const CREATURE_RESPONSE_SCHEMA = {
    type: 'OBJECT',
    properties: {
        prose: { type: 'STRING' },
        dialogue: { type: 'STRING', nullable: true }
    },
    required: ['prose']
};

const SPIN_TALE_RESPONSE_SCHEMA = {
    type: 'OBJECT',
    properties: {
        title: { type: 'STRING' },
        prose: { type: 'STRING' },
        summary: { type: 'STRING' }
    },
    required: ['title', 'prose', 'summary']
};

// 5-Tier Deterministic KV-Cache Prefix Compiler (Playbook 04 §3.1):
// Compiles 100% byte-identical static systemInstruction per (realmKey, mode, lang)
// so all dynamic/volatile per-turn telemetry lives strictly in userPrompt.
const STATIC_SYSTEM_PREFIX_CACHE = new Map();
function compileStaticSystemInstruction(realmKey, mode = 'chapter', lang = 'en', realmCtx = null, tradition = null) {
    const rk = (realmKey || 'angband').toLowerCase();
    const g = getGrounder();
    const rCtx = realmCtx || (g && typeof g.getRealmContext === 'function' ? g.getRealmContext(rk) : { chronicler: 'Master Elrond', setting: 'Angband' });
    const trad = tradition || (g && typeof g.getTraditionForRealm === 'function' ? (g.TRADITIONS[g.getTraditionForRealm(rk)] || { id: 'westmarch', name: 'The Red Book of Westmarch', style: 'Heroic Chronicle' }) : { id: 'westmarch', name: 'The Red Book of Westmarch', style: 'Heroic Chronicle' });
    const cacheKey = `${rk}:${mode}:${lang}:${trad ? trad.id || trad.name : 'default'}`;
    if (STATIC_SYSTEM_PREFIX_CACHE.has(cacheKey)) {
        return STATIC_SYSTEM_PREFIX_CACHE.get(cacheKey);
    }
    const isJpHeng = (rk === 'hengband' && lang === 'jp');
    const jpMandate = isJpHeng
        ? '\nCRITICAL JAPANESE LANGUAGE MANDATE: Write all JSON text values in 100% natural, literary Japanese (時代小説・五輪書風の簡潔な日本語のみ). Do NOT use English.'
        : '';
    const realmEndgameLore = {
        angband: 'Canonical Spine: 100-level delve beneath Thangorodrim to fell Sauron (L99) and Morgoth, Lord of Darkness (L100).',
        silq: 'Canonical Spine: First-Age Beleriand stealth/song/smithing infiltration to pass Carcharoth (950ft), wrest the Knife Angrist, pry a Silmaril from Morgoth\'s Iron Crown at 1,000ft, and survive the Hunted Ascent.',
        frogcomposband: 'Canonical Spine: Outpost of Amber & multiversal wilderness quests leading to Oberon (L99) and the Serpent of Chaos (L100).',
        hengband: 'Canonical Spine: Castle Town & Ten Realms of Bushido/Ninjutsu/Onmyo leading to Oberon and the Serpent of Chaos (Jörmungandr).',
        nethack: 'Canonical Spine: Mazes of Menace delve through Gnomish Mines, Sokoban, Medusa, the Castle, and Gehennom to wrest the Amulet of Yendor from the Wizard of Yendor and ascend to the Astral Plane.'
    }[rk] || 'Canonical Spine: Epic subterranean delve against ancient darkness.';

    let prompt = '';
    if (mode === 'flowing') {
        prompt = `Role: ${rCtx.chronicler} (${rCtx.setting}, tradition: "${trad.name}", style: ${trad.style}).
${realmEndgameLore}
Rules:
- 1 crisp sentence (12-18 words max), mid-action, zero purple prose or filler.
- Coalesce strikes into one clause. Honor exact combat weapon/method: Spells (elemental/arcane—never drawn steel), Devices (wands/staves/rods), Ranged (arrows/bolts/slingstones), Melee (blunt hammers/maces, cleaving axes, piercing daggers/spears, or bare fists—never generic "drawn steel" if unarmed/blunt/magic).
- Weave active status ailments (confused, poisoned, blind, stunned, terrified, paralyzed, bleeding) and emergent arc callbacks in 3-4 words.
- Return ONLY raw JSON: {"prose":"max 18 words","dialogue":{"speaker":"Name or null","text":"max 12 words or null"}}` + jpMandate;
    } else if (mode === 'chapter') {
        prompt = `Role: ${rCtx.chronicler} (${rCtx.setting}, tradition: "${trad.name}", style: ${trad.style}).
${realmEndgameLore}
Rules:
- 1-2 crisp sentences (max 28 words total); mythic gravitas, zero modern slang or fourth-wall breaks.
- Coalesce strikes into one tactical exchange. Honor exact combat weapon/method: Spells (arcane/elemental—never blades/drawn steel), Devices (wands/staves/rods), Ranged (arrows/bolts/slingstones), Melee (crushing hammers/maces, cleaving axes, impaling daggers/spears, or bare fists—never generic "drawn steel" if unarmed/blunt/magic).
- Weave status ailments, Nemesis grudges, signature armaments, and realm quest progression naturally.
- Return ONLY raw JSON: {"title":"3-5 words","prose":"max 28 words","summary":"8-word summary","dialogue":{"speaker":"Name or null","text":"max 12 words or null"}}` + jpMandate;
    }
    STATIC_SYSTEM_PREFIX_CACHE.set(cacheKey, prompt);
    return prompt;
}

class ChronicleLLMBridge {
    constructor() {
        this.provider = 'offline';
        this.model = '';

        // Free Tier Cost Protection & Sliding Window Rate Limiter
        this.modelTimestamps = new Map(); // model -> [timestamps]
        this.requestTimestamps = []; // backward compatibility
        this.MAX_RPM = 10; // Strict Free Tier ceiling: 10 requests / minute
        this.enforceFreeTier = true; // Permanently enforced, non-optional

        this.onStatusUpdate = null; // Status callback for UI transparent notification

        // Anti-Repetition Rolling Utterance Buffer & Story Continuity Thread
        this.recentUtterances = [];
        this.recentStoryThread = [];

        this.hasServerKey = false;
        this._serverDepletedUntil = 0;
        this.loadSettings();
        this.fetchServerKeyIfEmpty();
    }

    recordStoryBeat(title, prose) {
        if (!prose || typeof prose !== 'string') return;
        const cleanProse = prose.replace(/<[^>]*>/g, '').trim();
        if (!cleanProse) return;
        const cleanTitle = (title || 'Passage').replace(/<[^>]*>/g, '').trim();
        this.recentStoryThread.push(`${cleanTitle}: ${cleanProse.slice(0, 110)}`);
        if (this.recentStoryThread.length > 4) {
            this.recentStoryThread.shift();
        }
    }

    async fetchServerKeyIfEmpty() {
        if (typeof window === 'undefined' || typeof fetch !== 'function') return;
        try {
            const r = await fetch('/api/config/llm');
            if (r && r.ok) {
                const d = await r.json();
                if (d && (d.hasKey || d.hasServerKey)) {
                    this.hasServerKey = true;
                    this.provider = 'gemini';
                    this.model = d.defaultModel || 'gemini-3.8-flash';
                    // Clean up any stale client-side key from localStorage since server key is active
                    if (window.localStorage) {
                        try {
                            localStorage.removeItem('angband_llm_api_key');
                        } catch (_) {}
                    }
                    console.log('[ChronicleLLM] Server has protected Gemini API key configured in backend environment.');
                }
            }
        } catch (_) {}
    }

    recordUtterance(text) {
        if (!text || typeof text !== 'string') return;
        const clean = text.replace(/<[^>]*>/g, '').trim();
        if (clean.length > 5) {
            this.recentUtterances.push(clean);
            if (this.recentUtterances.length > 30) {
                this.recentUtterances.shift();
            }
        }
    }

    loadSettings() {
        if (typeof window === 'undefined' || !window.localStorage) return;
        try {
            const savedProvider = localStorage.getItem('angband_llm_provider');
            if (savedProvider) this.provider = savedProvider;

            const savedEnforce = localStorage.getItem('angband_llm_enforce_free');
            if (savedEnforce !== null) this.enforceFreeTier = (savedEnforce === 'true');

            const savedModel = localStorage.getItem('angband_llm_model');
            if (savedModel) {
                // Auto-migrate retired 404/retired models to current supported defaults
                if (savedModel === 'gemini-4-argon') {
                    this.model = 'gemini-4-hydrogen';
                    try { localStorage.setItem('angband_llm_model', this.model); } catch (_) {}
                } else if (savedModel.includes('1.5-flash') || savedModel.includes('2.0-flash')) {
                    this.model = 'gemini-3.8-flash';
                    try { localStorage.setItem('angband_llm_model', this.model); } catch (_) {}
                } else {
                    this.model = savedModel;
                }
            }
        } catch (_) {}
    }

    saveSettings(settings = {}) {
        if (settings.provider !== undefined) this.provider = settings.provider.trim();
        if (settings.apiKey !== undefined) this.apiKey = settings.apiKey.trim();
        if (settings.model !== undefined) this.model = settings.model.trim();
        // Rate limiting is permanently enforced (never optional)
        this.enforceFreeTier = true;

        if (typeof window !== 'undefined' && window.localStorage) {
            try {
                localStorage.setItem('angband_llm_provider', this.provider);
                localStorage.setItem('angband_llm_model', this.model);
                localStorage.setItem('angband_llm_enforce_free', 'true');
            } catch (_) {}
        }
    }

    getActiveModel() {
        if (this.model) {
            if (this.model === 'gemini-4-argon') return 'gemini-4-hydrogen';
            // Guard against deprecated 404 models if passed directly
            if (this.model.includes('1.5-flash') || this.model.includes('2.0-flash')) {
                return 'gemini-3.8-flash';
            }
            return this.model;
        }
        return 'gemini-3.8-flash';
    }

    notifyStatus(msg, isWarning = false) {
        if (typeof this.onStatusUpdate === 'function') {
            try { this.onStatusUpdate(msg, isWarning); } catch (_) {}
        }
    }

    pruneOldTimestamps(now = Date.now()) {
        for (const [m, timestamps] of this.modelTimestamps.entries()) {
            const valid = timestamps.filter(t => (now - t) < 60000);
            if (valid.length === 0) {
                this.modelTimestamps.delete(m);
            } else {
                this.modelTimestamps.set(m, valid);
            }
        }
    }

    getModelRPM(model) {
        const now = Date.now();
        const list = (this.modelTimestamps.get(model) || []).filter(t => (now - t) < 60000);
        this.modelTimestamps.set(model, list);
        return list.length;
    }

    recordModelRequest(model) {
        const now = Date.now();
        const list = (this.modelTimestamps.get(model) || []).filter(t => (now - t) < 60000);
        list.push(now);
        this.modelTimestamps.set(model, list);
        this.requestTimestamps = list; // backward compatibility
        this.pruneOldTimestamps(now);
    }

    /**
     * Finds the next best confirmed working model in the FREE_TIER_CHAIN.
     * Prioritizes stepping down sequentially to the next tier, wrapping back to cooled-down tiers if needed.
     */
    findAvailableFreeModel(currentModel = null) {
        const currentIndex = currentModel ? FREE_TIER_CHAIN.indexOf(currentModel) : -1;
        // Priority 1: Step down sequentially to the next best confirmed working models
        for (let i = currentIndex + 1; i < FREE_TIER_CHAIN.length; i++) {
            const m = FREE_TIER_CHAIN[i];
            if (this.getModelRPM(m) < this.MAX_RPM) {
                return m;
            }
        }
        // Priority 2: Wrap around to see if higher tiers have cooled down
        for (let i = 0; i <= currentIndex; i++) {
            const m = FREE_TIER_CHAIN[i];
            if (m !== currentModel && this.getModelRPM(m) < this.MAX_RPM) {
                return m;
            }
        }
        return null;
    }

    isConfigured() {
        if (!this.apiKey && this._serverDepletedUntil && Date.now() < this._serverDepletedUntil) {
            return false;
        }
        return this.provider !== 'offline' && (this.hasServerKey || Boolean(this.apiKey && this.apiKey.length > 5));
    }

    /**
     * Generates an atmospheric chronicle chapter or flowing narrative passage using the player's configured LLM,
     * or smoothly falls back to ChronicleGrounder procedural generation.
     */
    async generateChapter(event, player, traditionKey = 'westmarch', grounder = null) {
        const effectiveGrounder = grounder || getGrounder();
        if (!this.isConfigured()) {
            return effectiveGrounder ? effectiveGrounder.generateProceduralChapter(event, player, traditionKey) : null;
        }

        const tradition = (effectiveGrounder && effectiveGrounder.TRADITIONS && effectiveGrounder.TRADITIONS[traditionKey])
            ? effectiveGrounder.TRADITIONS[traditionKey]
            : { name: 'The Red Book of Westmarch', style: 'heroic, grounded, mortal courage' };

        const realmKey = (typeof window !== 'undefined' && window.__app && typeof window.__app.getActiveRealm === 'function') ? window.__app.getActiveRealm() : 'angband';
        const realmCtx = (effectiveGrounder && typeof effectiveGrounder.getRealmContext === 'function')
            ? effectiveGrounder.getRealmContext(realmKey)
            : { chronicler: 'The Master Chronicler', setting: 'the realm', lorekeeperName: 'Elder Lorekeeper' };

        const isJpHeng = (realmKey === 'hengband' && typeof window !== 'undefined' && window.__langMode === 'jp');
        const isFlowing = (event.isChapter === false);
        const depth = (player && typeof player.depth === 'number') ? player.depth : 0;
        const isTown = (depth === 0);
        const systemPrompt = compileStaticSystemInstruction(realmKey, isFlowing ? 'flowing' : 'chapter', isJpHeng ? 'jp' : 'en', realmCtx, tradition);

        let locationText = isTown ? 'Town of Angband (surface streets, timber eaves, cobblestones)' : `Dungeon Depth ${depth * 50}ft (subterranean vaults, Iron Hell)`;
        if (realmKey === 'silq') {
            locationText = (depth === 0) ? 'Gates of Angband beneath Thangorodrim' : `Angband Fortress Depth -${depth * 50}ft (subterranean pits of Morgoth)`;
        } else if (realmKey === 'hengband') {
            locationText = isTown ? 'Castle Town (cobbled avenues, pagodas, timber eaves)' : `Subterranean Caverns Depth ${depth * 50}ft`;
        } else if (realmKey === 'frogcomposband') {
            locationText = isTown ? 'Outpost of Amber (shifting shadows, multiversal haven)' : `Chaotic Deep Depth ${depth * 50}ft (shifting vaults, wild corridors)`;
        } else if (realmKey === 'nethack') {
            locationText = (depth <= 1) ? 'Upper Dungeons of Doom (torchlit flagstone corridors)' : `Mazes of Menace Dlvl ${depth} (subterranean altars, Gehennom approaches)`;
        } else if (realmKey === 'dcss') {
            locationText = (depth <= 1) ? 'Dungeon D:1 (the Threshold of Stone Soup)' : `Dungeon D:${depth} (branching vaults toward the Realm of Zot)`;
        } else if (realmKey === 'brogue') {
            locationText = `Bioluminescent Caverns Depth ${Math.max(1, depth)} (subterranean lakes, chasm bridges, glowing spores)`;
        } else if (realmKey === 'rogue') {
            locationText = `1980 Dungeons of Doom Level ${Math.max(1, depth)} (torchlit stone chambers and corridors)`;
        } else if (realmKey === 'ryod') {
            const bp = (typeof window !== 'undefined' && window.__activeRyodBlueprint) || null;
            const worldTitle = (bp && bp.title) ? bp.title : 'Custom Forged Realm';
            const bossName = (bp && (bp.nemesisName || (bp.story && bp.story.finalBoss && bp.story.finalBoss.name))) || 'Overlord';
            const relicName = (bp && (bp.goalItemName || (bp.story && bp.story.relicName))) || 'Crown Relic';
            const mutId = (bp && bp.mutatorId) || 'balanced';
            locationText = (depth === 0)
                ? `Sanctuary Outpost of ${worldTitle}`
                : `${worldTitle} Depth ${depth} [RYOD_WORLD: "${worldTitle}", Boss: "${bossName}", Relic: "${relicName}", Mutator: "${mutId}"]`;
            const cr = (typeof window !== 'undefined' && window.ChronicleRyod) || (typeof ChronicleRyod !== 'undefined' ? ChronicleRyod : null);
            const supp = (cr && typeof cr.buildLlmStorySupplement === 'function') ? cr.buildLlmStorySupplement(bp, { player, event }) : '';
            if (supp) locationText += ` ${supp}`;
        }
        const weaver = (typeof window !== 'undefined' && window.ChronicleStoryWeaver) ? window.ChronicleStoryWeaver : (typeof ChronicleStoryWeaver !== 'undefined' ? ChronicleStoryWeaver : null);
        let weaverSupplement = '';
        if (weaver) {
            const actFn = weaver.getActMetadata || weaver.resolveMythicAct;
            if (typeof actFn === 'function') {
                const actMeta = actFn(depth, realmKey, { hasRelic: Boolean(player && player.winner) });
                if (actMeta && actMeta.title) {
                    locationText += ` [Mythic Act ${actMeta.act}: ${actMeta.title}]`;
                }
            }
            if (typeof weaver.composeStoryDirective === 'function') {
                const hpRatio = (player && player.hp_max > 0) ? (player.hp / player.hp_max) : 1.0;
                const dir = weaver.composeStoryDirective({
                    turn: (player && player.turn) || 0,
                    depth,
                    hpRatio,
                    realm: realmKey,
                    monster: (event && event.data && (event.data.monster || event.data.killer)) || '',
                    wieldedWeapon: (player && player.weapon_item && player.weapon_item.name) || ''
                });
                if (dir && dir.promptSupplement) weaverSupplement = `\n${dir.promptSupplement}`;
            }
        }
        
        let antiRepetition = '';
        if (this.recentUtterances && this.recentUtterances.length > 0) {
            const sample = this.recentUtterances.slice(-6).map(u => `"${u.slice(0, 45)}"`).join(' | ');
            const openings = this.recentUtterances.slice(-5).map(u => `"${u.split(/\s+/).slice(0, 3).join(' ')}"`).join(', ');
            antiRepetition = `\nANTI-REPETITION: Do NOT repeat these phrases: ${sample}. Forbidden sentence openings: ${openings}.`;
        }
        if (this.recentStoryThread && this.recentStoryThread.length > 0) {
            antiRepetition += `\nPRIOR STORY THREAD (connect smoothly to these recent beats without repeating them): ${this.recentStoryThread.slice(-3).join(' -> ')}`;
        }
        if (weaverSupplement) {
            antiRepetition += weaverSupplement;
        }

        const backstory = (grounder || ChronicleGrounder).formatBackstorySummary ? (grounder || ChronicleGrounder).formatBackstorySummary(player) : '';
        const backstoryContext = backstory ? ` Backstory: ${backstory}.` : '';
        const arcSummary = event.arcSummary ? ` Emergent Arc: ${event.arcSummary}.` : '';

        let combatMediumContext = '';
        if (event.data && event.data.attackMedium) {
            const med = event.data.attackMedium;
            combatMediumContext = ` Tactical Medium: [Method: ${med.method || med.type}, Name: "${med.name || 'unarmed'}", Archetype: ${med.archetype || 'melee'}${med.element ? `, Element: ${med.element}` : ''}${med.ammo ? `, Ammo: "${med.ammo}"` : ''}].`;
        }

        const userPrompt = `Hero: ${player ? player.name : 'Hero'}, ${player ? player.race : 'Mortal'} ${player ? player.class : 'Warrior'}.${backstoryContext}${arcSummary} Location: ${locationText}.${combatMediumContext}
Event: ${event.type}. Details: ${JSON.stringify(event.data || {})}.${antiRepetition}
Compose ${isFlowing ? 'flowing passage' : 'Chapter'}.`;

        try {
            const rawText = await this.callLLM(systemPrompt, userPrompt, { expectJson: true, responseSchema: CHAPTER_RESPONSE_SCHEMA });
            const cleaned = rawText.replace(/```json\n?|\n?```/g, '').trim();
            const parsed = JSON.parse(cleaned);
            if (parsed.prose) {
                if (weaver && typeof weaver.diversifyUtterance === 'function') {
                    parsed.prose = weaver.diversifyUtterance(parsed.prose, realmKey);
                }
                this.recordUtterance(parsed.prose);
                this.recordStoryBeat(parsed.title || 'Passage', parsed.prose);
                if (parsed.dialogue && parsed.dialogue.text) {
                    this.recordUtterance(parsed.dialogue.text);
                }
                return {
                    title: parsed.title || 'Echoes in the Deep',
                    prose: parsed.prose,
                    summary: parsed.summary || parsed.title || parsed.prose.substring(0, 80),
                    dialogue: parsed.dialogue && parsed.dialogue.text ? parsed.dialogue : null,
                    llm_generated: true,
                    model: this.getActiveModel()
                };
            }
        } catch (err) {
            console.warn('[ChronicleLLM] LLM generation failed or timed out, using procedural fallback:', err.message);
        }

        const proc = (grounder || ChronicleGrounder).generateProceduralChapter(event, player, traditionKey);
        if (proc && proc.prose) {
            this.recordUtterance(proc.prose);
            this.recordStoryBeat(proc.title || 'Passage', proc.prose);
        }
        return proc;
    }

    /**
     * Talks directly with a targeted creature in 3D.
     * Takes creature state (sleeping, under attack, fleeing, hostile, townsperson) into account.
     * Fully synchronizes narrative pronouns, physical descriptions, and voices with the 3D model.
     * Generates rich scene prose even for sleeping/silent entities.
     */
    async chatWithCreature(monster, playerMessage, player = null, recentMessages = []) {
        const turn = (typeof gameState !== 'undefined' && gameState?.turn) || (monster && monster._interactTurn) || (player && player.turn) || 1;
        const activeRealm = (player && player.realm) || (typeof window !== 'undefined' && window.__activeRealm) || (typeof window !== 'undefined' && window.__app && typeof window.__app.getActiveRealm === 'function' ? window.__app.getActiveRealm() : 'angband');
        const langMode = (activeRealm === 'hengband') ? ((typeof window !== 'undefined' && window.__langMode) || 'en') : 'en';
        const groundTruth = ChronicleGrounder.resolveCreatureEncounter(monster, player, recentMessages, turn, playerMessage, activeRealm, langMode);

        const name = monster.name || monster.race || 'creature';
        // # ROOT-CAUSE: Pass activeRealm into resolveCreatureState and enforce strict non-vocal & tame-companion guardrails so non-vocal pets never speak English sentences.
        const stateObj = ChronicleGrounder.resolveCreatureState(monster, recentMessages, activeRealm);
        const gender = groundTruth.gender || (groundTruth.isFemale ? 'female' : 'male');
        const isF = (gender === 'female');
        const prSub = isF ? 'she' : 'he';
        const prCap = isF ? 'She' : 'He';
        const prPoss = isF ? 'her' : 'his';
        const prObj = isF ? 'her' : 'him';

        if (!this.isConfigured() || stateObj.isTame || !stateObj.canSpeak) {
            return groundTruth;
        }

        // Anti-repetition context
        let antiRep = '';
        if (this.recentUtterances && this.recentUtterances.length > 0) {
            const sample = this.recentUtterances.slice(-6).map(u => `"${u.slice(0, 45)}"`).join(' | ');
            antiRep = `\nANTI-REPETITION: Do not reuse: ${sample}`;
        }

        // 1. SLEEPING OR NON-VOCAL ENTITIES: Generate rich scene prose (dialogue is null)
        if (!groundTruth.isDialogue || groundTruth.text === null) {
            const stateDesc = (stateObj.state === 'sleeping')
                ? `asleep in slumber (${prSub} cannot converse)`
                : `silent (${stateObj.observation || 'cannot speak'})`;

            const realmKey = activeRealm || ((window.__app && typeof window.__app.getActiveRealm === 'function') ? window.__app.getActiveRealm() : 'angband');
            const realmCtx = (ChronicleGrounder && typeof ChronicleGrounder.getRealmContext === 'function')
                ? ChronicleGrounder.getRealmContext(realmKey)
                : { chronicler: 'The Master Chronicler', setting: 'the realm' };
            const systemPrompt = `Role: ${realmCtx.chronicler} (${realmCtx.setting}). Creature: "${name}" (${gender.toUpperCase()} 3D model; MUST use ${gender === 'female' ? 'she/her/hers' : 'he/him/his'} ONLY, never ${gender === 'female' ? 'he/him/his' : 'she/her/hers'}). Status: ${stateDesc}. Hero: "${player ? player.name : 'The traveler'}".${antiRep}
Return ONLY raw JSON (prose max 16 words using "${prSub}"/"${prPoss}", dialogue null): {"prose":"max 16 words","dialogue":null}`;

            try {
                const raw = await this.callLLM(systemPrompt, `Player observes the ${name}. Query if any: "${playerMessage || ''}"`, { expectJson: true, responseSchema: CREATURE_RESPONSE_SCHEMA });
                const cleaned = raw.replace(/```json\n?|\n?```/g, '').trim();
                const parsed = JSON.parse(cleaned);
                if (parsed.prose) {
                    this.recordUtterance(parsed.prose);
                    return {
                        prose: parsed.prose,
                        text: groundTruth.text || null,
                        isDialogue: false,
                        speaker: name,
                        recommendedVoice: groundTruth.recommendedVoice,
                        isFemale: isF,
                        gender: gender,
                        modelGender: gender
                    };
                }
            } catch (err) {
                console.warn('[ChronicleLLM] Sleeping creature scene prose failed, using ground truth:', err.message);
            }

            return groundTruth;
        }

        // 2. AWAKE VOCAL CREATURES: Roleplay in character with visual gender synchronization
        const inCombat = (stateObj.state.includes('combat') || stateObj.state.includes('wounded') || stateObj.state === 'panicked_townsperson');

        let combatGuidance = '';
        if (inCombat) {
            combatGuidance = `\nCOMBAT (HP ${monster.hp || 1}/${monster.hp_max || monster.hp || 1}, ${stateObj.observation}): Player is attacking! Townsperson/merchant: scream for guards or plead; Monster/orc: snarl combat taunt. Never offer peaceful greetings!`;
        } else if (stateObj.isPeaceful) {
            combatGuidance = `\nPEACEFUL NPC (${stateObj.observation}): Creature is friendly/peaceful toward the player. Speak in character as a peaceful merchant, priest, oracle, guard, or ally—never threaten the player!`;
        }

        const realmKey = (typeof window !== 'undefined' && window.__app && typeof window.__app.getActiveRealm === 'function') ? window.__app.getActiveRealm() : 'angband';
        const isJpHeng = (realmKey === 'hengband' && typeof window !== 'undefined' && window.__langMode === 'jp');
        const jpMandate = isJpHeng ? '\n- CRITICAL JAPANESE MANDATE: Write "prose" and "dialogue" in 100% natural literary Japanese (時代劇・武士道風の簡潔な日本語のみ).' : '';
        const grounder = getGrounder();
        const realmCtx = (grounder && typeof grounder.getRealmContext === 'function')
            ? grounder.getRealmContext(realmKey)
            : { setting: 'Middle-earth in the Third Age' };
        const dialogueStyle = realmCtx.dialogueStyle || (realmKey === 'silq' ? 'Archaic First Age Beleriand tone' : (realmKey === 'frogcomposband' ? 'Sharp, cynical Amber courtly wit' : (realmKey === 'hengband' ? 'Disciplined feudal Bushido honor or menacing folklore cadence' : 'Vintage high fantasy cadence')));
        const systemPrompt = `Roleplay creature "${name}" in ${realmCtx.setting}. 3D Model: ${gender.toUpperCase()} (MUST use ${gender === 'female' ? 'she/her/hers' : 'he/him/his'} ONLY, never ${gender === 'female' ? 'he/him/his' : 'she/her/hers'}). State: "${stateObj.state}" (${stateObj.observation}). Player: "${player ? player.name : 'Adventurer'}" (${player ? player.race : ''} ${player ? player.class : ''}).${combatGuidance}${antiRep}
Rules: prose=1 sentence (max 15 words, "${prSub}"/"${prPoss}" gesture); dialogue=1 sentence (max 14 words, ${dialogueStyle}, no quotes/slang).${jpMandate}
Return ONLY raw JSON: {"prose":"max 15 words","dialogue":"max 14 words"}`;

        try {
            const raw = await this.callLLM(systemPrompt, `Player says: "${playerMessage || 'Hail!'}"`, { expectJson: true, responseSchema: CREATURE_RESPONSE_SCHEMA });
            const cleaned = raw.replace(/```json\n?|\n?```/g, '').trim();
            const parsed = JSON.parse(cleaned);
            if (parsed.dialogue || parsed.prose) {
                if (parsed.prose) this.recordUtterance(parsed.prose);
                if (parsed.dialogue) this.recordUtterance(parsed.dialogue);
                return {
                    prose: parsed.prose || groundTruth.prose,
                    text: (parsed.dialogue || groundTruth.text).replace(/^["']|["']$/g, '').trim(),
                    isDialogue: true,
                    speaker: name,
                    recommendedVoice: groundTruth.recommendedVoice,
                    isFemale: isF,
                    gender: gender,
                    modelGender: gender
                };
            }
        } catch (err) {
            console.warn('[ChronicleLLM] Creature dialogue failed, using procedural fallback:', err.message);
        }

        return groundTruth;
    }

    /**
     * Answers player questions regarding Angband 4.2.6 survival, keybindings, and mechanics
     * while maintaining an authentic Lorekeeper persona.
     */
    async consultLorekeeper(query, player = null) {
        const realmKey = (typeof window !== 'undefined' && window.__app && typeof window.__app.getActiveRealm === 'function')
            ? window.__app.getActiveRealm()
            : 'angband';

        if (!this.isConfigured()) {
            return ChronicleGrounder.answerSurvivalQuery(query, player, realmKey);
        }
        const realmCtx = (ChronicleGrounder && typeof ChronicleGrounder.getRealmContext === 'function')
            ? ChronicleGrounder.getRealmContext(realmKey)
            : { lorekeeperName: 'Elder Lorekeeper', chronicler: 'the ancient Lorekeeper of Angband', setting: 'Middle-earth in the Third Age' };

        const liveBrief = (ChronicleGrounder && typeof ChronicleGrounder.buildRealmControlAndSituationBrief === 'function')
            ? ChronicleGrounder.buildRealmControlAndSituationBrief(realmKey, player)
            : '';

        const isJpHeng = (realmKey === 'hengband' && typeof window !== 'undefined' && window.__langMode === 'jp');
        const jpMandate = isJpHeng ? '\nCRITICAL JAPANESE MANDATE: Respond in 100% natural, literary Japanese (武士道・五輪書風の簡潔な日本語のみ). Do NOT use English.' : '';
        const systemPrompt = `You are ${realmCtx.lorekeeperName}, ${realmCtx.chronicler}.
Setting: ${realmCtx.setting}.${liveBrief ? `\n${liveBrief}` : ''}
You know the complete body of mechanics, exact keybindings, survival tactics, shop mechanics, item commands, and lore for this realm.
Rules:
- Speak directly in first person with dry, witty Dungeon Master gravitas. Never refer to yourself in the third person.
- Ground every answer in the active realm's exact controls, quest goal, and live hero situation above. Never confuse Angband/Morgoth with NetHack, DCSS, Brogue, Rogue, Sil-Q, FrogComposBand, Hengband, or RYOD.
- Extreme Brevity: Keep answers razor-sharp and direct—1 to 2 short sentences (maximum 24 words total)!${jpMandate}`;

        try {
            const answer = await this.callLLM(systemPrompt, query);
            if (answer && answer.trim()) {
                const cleaned = answer.trim();
                this.recordUtterance(cleaned);
                return cleaned;
            }
        } catch (err) {
            console.warn('[ChronicleLLM] Lorekeeper query failed, using procedural fallback:', err.message);
        }

        return ChronicleGrounder.answerSurvivalQuery(query, player, realmKey);
    }

    /**
     * Answers player questions or generates deep lorekeeper appraisal for inspected floor objects.
     */
    async chatWithObject(item, userQuery = '', hero = null, depth = 0) {
        if (!item) return null;
        const realmKey = (window.__app && typeof window.__app.getActiveRealm === 'function') ? window.__app.getActiveRealm() : 'angband';
        const realmCtx = (ChronicleGrounder && typeof ChronicleGrounder.getRealmContext === 'function')
            ? ChronicleGrounder.getRealmContext(realmKey)
            : { lorekeeperName: 'Master Elrond', chronicler: 'the ancient Lorekeeper', setting: 'Middle-earth in the Third Age', voice: 'en-GB-ThomasNeural' };

        const itemName = item.name || item.itemName || 'Mysterious Object';

        if (!this.isConfigured()) {
            return userQuery
                ? ChronicleGrounder.answerObjectQuery(item, userQuery, hero, depth, realmKey)
                : ChronicleGrounder.resolveObjectInspection(item, hero, depth, realmKey);
        }

        const isJpHeng = (realmKey === 'hengband' && typeof window !== 'undefined' && window.__langMode === 'jp');
        const jpMandate = isJpHeng ? '\nCRITICAL JAPANESE MANDATE: Respond in 100% natural, literary Japanese (武士道・五輪書風の簡潔な日本語のみ). Do NOT use English.' : '';
        const systemPrompt = `You are ${realmCtx.lorekeeperName}, ${realmCtx.chronicler}.
Setting: ${realmCtx.setting}.
The hero is inspecting an object lying in the dungeon: "${itemName}" at depth ${depth}ft.
Rules:
- Be diegetically wise, eloquent, and helpful.
- When explaining game mechanics (wielding, quaffing, identifying, curses, keybindings), speak directly to the hero with graceful fourth-wall awareness.
- Extreme Brevity: Keep answers crisp and direct—1 to 2 short sentences (maximum 24 words total)!${jpMandate}`;

        const userPrompt = userQuery
            ? `The hero asks: "${userQuery}". Appraise this ${itemName}.`
            : `Provide a diegetic lorekeeper appraisal and practical advice for this ${itemName}.`;

        try {
            const answer = await this.callLLM(systemPrompt, userPrompt);
            if (answer && answer.trim()) {
                const cleaned = answer.trim();
                this.recordUtterance(cleaned);
                return {
                    title: `Appraisal: ${itemName}`,
                    prose: `Gazing upon ${itemName}, ${hero ? hero.name : 'the hero'} consults ${realmCtx.lorekeeperName}.`,
                    appraisal: cleaned,
                    text: cleaned,
                    lorekeeperName: realmCtx.lorekeeperName,
                    recommendedVoice: realmCtx.voice,
                    isArtifact: false,
                    realm: realmKey
                };
            }
        } catch (err) {
            console.warn('[ChronicleLLM] Object inspection query failed, using procedural fallback:', err.message);
        }

        return userQuery
            ? ChronicleGrounder.answerObjectQuery(item, userQuery, hero, depth, realmKey)
            : ChronicleGrounder.resolveObjectInspection(item, hero, depth, realmKey);
    }

    /**
     * Unified Provider Dispatcher with Free Tier Rate Limiting, Automatic Failover & 10s AbortController timeout
     */
    async callLLM(systemPrompt, userPrompt, options = {}) {
        // Enforce strict Free Tier rate limit with automatic model cascade
        if (this.enforceFreeTier) {
            const currentModel = this.getActiveModel();
            const now = Date.now();

            // Backward compatibility for requestTimestamps
            this.requestTimestamps = this.requestTimestamps.filter(t => (now - t) < 60000);
            const curRpm = Math.max(this.getModelRPM(currentModel), this.requestTimestamps.length);

            if (curRpm >= this.MAX_RPM) {
                if (this.provider === 'gemini') {
                    const nextModel = this.findAvailableFreeModel(currentModel);
                    if (nextModel) {
                        this.model = nextModel;
                        this.saveSettings({ model: nextModel });
                        const notifyMsg = `⚡ Auto-switched to ${nextModel} (Rate limit protection)`;
                        console.log(`[ChronicleLLM] ${notifyMsg}`);
                        this.notifyStatus(notifyMsg, false);
                    } else {
                        const notifyMsg = `🛡️ Free tier rate limit reached (${this.MAX_RPM} RPM) across all free models. Using procedural lorekeeper.`;
                        console.warn(`[ChronicleLLM] ${notifyMsg}`);
                        this.notifyStatus(notifyMsg, true);
                        throw new Error(`Free tier rate limit ceiling reached (${this.MAX_RPM} RPM) for cost protection.`);
                    }
                } else {
                    console.warn(`[ChronicleLLM] Free Tier rate limit ceiling (${this.MAX_RPM} RPM) reached for ${this.provider}.`);
                    throw new Error(`Free tier rate limit ceiling reached (${this.MAX_RPM} RPM) for cost protection.`);
                }
            }

            this.recordModelRequest(this.getActiveModel());
        }

        const controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const signal = controller ? controller.signal : null;
        const timeoutId = controller ? setTimeout(() => controller.abort(), 10000) : null;

        try {
            return await this.callGemini(systemPrompt, userPrompt, signal, 0, options);
        } finally {
            if (timeoutId) clearTimeout(timeoutId);
        }
    }

    async callGemini(systemPrompt, userPrompt, signal, retryCount = 0, options = {}) {
        const model = this.getActiveModel();
        const isGemini3 = model.includes('gemini-3') || model.includes('gemini-4') || model.includes('3.8') || model.includes('3.7') || model.includes('3.6') || model.includes('3.5') || model.includes('3.1');

        const generationConfig = {
            maxOutputTokens: 350
        };
        if (options && options.expectJson) {
            generationConfig.responseMimeType = 'application/json';
            if (options.responseSchema && typeof options.responseSchema === 'object') {
                generationConfig.responseSchema = options.responseSchema;
            }
        }

        if (isGemini3) {
            // Gemini 3.x / 4-Argon models use thinkingConfig and deprecate temperature;
            // Per Gemini Thinking Docs: MINIMAL is supported on lite models; LOW is supported on all 3.8 / 4-Argon models
            generationConfig.thinkingConfig = {
                thinkingLevel: model.includes('lite') ? 'MINIMAL' : 'LOW'
            };
        } else {
            generationConfig.temperature = 0.7;
        }

        const payload = {
            systemInstruction: {
                parts: [{ text: systemPrompt }]
            },
            contents: [
                { role: 'user', parts: [{ text: userPrompt }] }
            ],
            generationConfig
        };

        let res;
        // Route request securely through local server backend proxy.
        const headers = { 'Content-Type': 'application/json', 'Api-Revision': '2026-05-20' };
        if (this.apiKey) {
            headers['x-goog-api-key'] = this.apiKey;
        }
        res = await fetch('/api/llm/generate', {
            method: 'POST',
            headers,
            body: JSON.stringify({ model, payload }),
            signal
        });

        if (!res.ok) {
            const errJson = await res.json().catch(() => ({}));
            const errMsg = errJson.error ? errJson.error.message : res.statusText;

            // Handle HTTP 429 Quota Exceeded or transient 503/404 with automatic transparent model failover
            if ((res.status === 429 || res.status === 503 || res.status === 404) && retryCount < FREE_TIER_CHAIN.length) {
                const currentModel = model;
                const reason = res.status === 429 ? '429 Quota Exceeded' : `${res.status} Unavailable`;
                console.warn(`[ChronicleLLM] Received ${reason} on ${currentModel}. Auto-failing over to next best confirmed model.`);
                const nextModel = this.findAvailableFreeModel(currentModel);
                if (nextModel) {
                    this.model = nextModel;
                    this.saveSettings({ model: nextModel });
                    const notifyMsg = `⚡ Auto-switched to ${nextModel} (${reason} Failover)`;
                    console.log(`[ChronicleLLM] ${notifyMsg}`);
                    this.notifyStatus(notifyMsg, false);
                    return await this.callGemini(systemPrompt, userPrompt, signal, retryCount + 1, options);
                } else {
                    this.notifyStatus('🛡️ Free Tier models quota reached — seamlessly using procedural lore', true);
                    throw new Error(`All Free Tier models currently exhausted quota (${reason}). Seamless procedural fallback.`);
                }
            }

            // Authentication / Authorization / Depleted Key / Bad Request (400, 401, 402, 403) must NOT cascade across models
            if (res.status === 402) {
                if (!this.apiKey) {
                    this._serverDepletedUntil = Date.now() + 15 * 60 * 1000;
                }
                this.notifyStatus('🛡️ Server AI credits exhausted — seamlessly using offline Chronicle lore', true);
                throw new Error(`Gemini payment/quota depleted (402): ${errMsg}`);
            }
            if (res.status === 400 || res.status === 401 || res.status === 403) {
                this.notifyStatus(`⚠️ Gemini Authentication/Request error (${res.status}): ${errMsg}`, true);
                throw new Error(`Gemini Authentication/Request error (${res.status}): ${errMsg}`);
            }

            throw new Error(`Gemini API error ${res.status}: ${errMsg}`);
        }

        const data = await res.json();
        const candidate = data.candidates && data.candidates[0];
        if (!candidate || !candidate.content || !candidate.content.parts || candidate.content.parts.length === 0) {
            throw new Error('Gemini returned empty response');
        }

        // When thinkingConfig is enabled, some parts represent thoughts (part.thought === true).
        // Strictly filter out .thought parts per Law U5 before joining text.
        const answerText = candidate.content.parts
            .filter(p => p && !p.thought && typeof p.text === 'string')
            .map(p => p.text)
            .join('')
            .trim();
        if (!answerText) {
            throw new Error('Gemini returned no text content');
        }
        return answerText;
    }



    /**
     * Synthesizes on-demand contextual saga reflections ("Spin Tale") using LLM guidance
     * deeply grounded in active realm lore, hero condition, depth, and immediate danger.
     */
    async spinTale(hero, dungeonContext = {}, recentChapters = [], realmKey = null, langMode = 'en') {
        const rk = (realmKey || (typeof window !== 'undefined' && window.__app && typeof window.__app.getActiveRealm === 'function' ? window.__app.getActiveRealm() : 'angband')).toLowerCase();
        const grounder = getGrounder();

        if (!this.isConfigured() || !grounder) {
            return grounder ? grounder.generateStoryPromptBeat(hero, dungeonContext, rk, langMode) : null;
        }

        const realmCtx = grounder.getRealmContext(rk);
        const name = (hero && hero.name) ? hero.name : 'the traveler';
        const depth = (hero && typeof hero.depth === 'number') ? hero.depth : 0;
        const depthFt = depth === 0 ? 'the surface' : `${depth * 50} feet`;
        const curHp = (hero && typeof hero.hp === 'number') ? hero.hp : 1;
        const maxHp = (hero && typeof hero.hp_max === 'number') ? hero.hp_max : 1;
        const hpRatio = maxHp > 0 ? (curHp / maxHp) : 1.0;
        const inPeril = hpRatio < 0.35;
        const monsters = dungeonContext.nearbyMonsters || [];
        const lightTurns = typeof dungeonContext.lightTurns === 'number' ? dungeonContext.lightTurns : 500;

        const isJpHeng = (rk === 'hengband' && (langMode === 'jp' || (typeof window !== 'undefined' && window.__langMode === 'jp')));
        const jpMandate = isJpHeng ? '\n- CRITICAL JAPANESE MANDATE: Write all JSON values ("title", "prose", "summary") in 100% natural literary Japanese (時代小説・五輪書風の簡潔な日本語のみ).' : '';
        const systemPrompt = `You are ${realmCtx.lorekeeperName || realmCtx.chronicler}, weaver of sagas in ${realmCtx.setting}.
Tradition & Style: ${realmCtx.style}.
Story Guidelines:
- Compose an evocative, immersive reflection on the hero's ongoing journey and current predicament.
- Exactly two sentences:
  * Sentence 1 describes the hero's immediate environment, sensory atmosphere, bearing, and visible threats.
  * Sentence 2 provides actionable, diegetically woven tactical counsel (e.g. retreating to 1-tile corridors, conserving light oil, slipping into shadows, or avoiding open swarms).
- Adhere strictly to the lore, tone, and invariants of ${realmCtx.setting}.
- For Sil-Q: Beleriand First Age, songs of power/stealth, iron gates of Angband, NEVER mention mana potions or surface shops.
- For FrogComposBand: Amber & Chaos multiverse, cynical courtly wit, shifting corridors.
- For Hengband: Sengoku Bushido discipline, feudal honor, samurai stoicism.${jpMandate}
- Return ONLY a raw JSON object (no markdown, no backticks):
{
  "title": "3-5 word poetic title",
  "prose": "Exactly 2 atmospheric sentences.",
  "summary": "1 short sentence summary."
}`;

        const monsterDesc = monsters.length > 0 ? ` Nearby threat: ${monsters[0].name} (${monsters[0].dist ?? monsters[0].distance ?? 'nearby'} paces away).` : ' No immediate monsters in sight.';
        const perilDesc = inPeril ? ' CRITICAL PERIL: Mortal wounds bleeding, health severely depleted!' : ` Vigor steady (${curHp}/${maxHp} HP).`;
        const lightDesc = (depth > 0 && lightTurns < 120) ? ' WARNING: Torchlight flickering low and dim!' : '';
        const recentEvents = (recentChapters && recentChapters.length > 0)
            ? ` Recent events: ${recentChapters.slice(-2).map(c => c.title || c.summary || '').join('; ')}.`
            : '';

        const userPrompt = `Hero: ${name}, ${hero ? hero.race : 'Mortal'} ${hero ? hero.class : 'Adventurer'}, Depth: ${depthFt}.${perilDesc}${monsterDesc}${lightDesc}${recentEvents}
Weave the saga reflection for this exact moment.`;

        try {
            const raw = await this.callLLM(systemPrompt, userPrompt, { expectJson: true, responseSchema: SPIN_TALE_RESPONSE_SCHEMA });
            const cleaned = raw.replace(/```json\n?|\n?```/g, '').trim();
            const parsed = JSON.parse(cleaned);
            if (parsed && parsed.prose) {
                this.recordUtterance(parsed.prose);
                this.recordStoryBeat(parsed.title || `Tale of ${name}`, parsed.prose);
                return {
                    title: parsed.title || `🔮 Tale of ${name}`,
                    prose: parsed.prose,
                    dialogue: null,
                    isStoryPrompt: true,
                    depth: depth,
                    recommendedVoice: grounder.getLorekeeperVoice(rk),
                    summary: parsed.summary || parsed.prose.substring(0, 160) + '...'
                };
            }
        } catch (err) {
            console.warn('[ChronicleLLM] spinTale LLM generation failed, using procedural fallback:', err.message);
        }

        return grounder.generateStoryPromptBeat(hero, dungeonContext, rk, langMode);
    }

    /**
     * Verifies API Key and model with a quick ping
     */
    async testConnection(overrideModel = null, apiKey = '', model = '') {
        if (overrideModel === 'offline' || (this.provider === 'offline' && !overrideModel)) {
            return { ok: true, message: 'Using offline procedural engine (ready).' };
        }
        const original = { model: this.model, apiKey: this.apiKey };
        try {
            if (overrideModel && overrideModel !== 'gemini') this.model = overrideModel;
            else if (model) this.model = model;
            if (apiKey) this.apiKey = apiKey;

            const reply = await this.callLLM('You are a test probe.', 'Respond with the single word: READY');
            if (reply && reply.toLowerCase().includes('ready')) {
                const note = (this.hasServerKey) ? ' (Protected Server Key)' : '';
                return { ok: true, message: `Connected to ${this.getActiveModel()} successfully!${note}` };
            }
            return { ok: true, message: `Connected! Response: "${reply.slice(0, 30)}..."` };
        } catch (err) {
            return { ok: false, error: err.message };
        } finally {
            this.model = original.model;
            this.apiKey = original.apiKey;
        }
    }
}

ChronicleLLMBridge.compileStaticSystemInstruction = compileStaticSystemInstruction;
ChronicleLLMBridge.CHAPTER_RESPONSE_SCHEMA = CHAPTER_RESPONSE_SCHEMA;
ChronicleLLMBridge.CREATURE_RESPONSE_SCHEMA = CREATURE_RESPONSE_SCHEMA;
ChronicleLLMBridge.SPIN_TALE_RESPONSE_SCHEMA = SPIN_TALE_RESPONSE_SCHEMA;

if (typeof window !== 'undefined') {
    window.ChronicleLLMBridge = ChronicleLLMBridge;
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = ChronicleLLMBridge;
}
